// The Sats Machine — autonomous engine. Runs on a timer, publishes itself.
import fs from 'node:fs/promises';
import { randomBytes } from 'node:crypto';

let nostr = null;
try {
  const { default: WebSocket } = await import('ws');
  globalThis.WebSocket = WebSocket;
  const pure = await import('nostr-tools/pure');
  const relay = await import('nostr-tools/relay');
  nostr = { finalizeEvent: pure.finalizeEvent, Relay: relay.Relay };
  console.log('nostr modules loaded');
} catch (e) {
  console.log('nostr modules unavailable:', e.message);
}

const OWNER = process.env.GITHUB_REPOSITORY_OWNER || 'mbuniversal-bitcoin';
const REPO = (process.env.GITHUB_REPOSITORY || 'x/sats-machine').split('/')[1];
const SITE = `https://${OWNER}.github.io/${REPO}/`;
const RELAYS = ['wss://relay.damus.io', 'wss://nos.lol', 'wss://relay.nostr.band'];
const KEYFILE = 'nostr-key.json';
const FEED = 'feed.json';
const INDEXNOW = '7f3c9a2b5e1d4c8f';

const toHex = (u8) => Array.from(u8, b => b.toString(16).padStart(2, '0')).join('');
const fromHex = (hex) => Uint8Array.from(hex.match(/../g).map(x => parseInt(x, 16)));
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function log(...a){ console.log(new Date().toISOString(), ...a); }

async function identity(){
  try { return JSON.parse(await fs.readFile(KEYFILE, 'utf8')).sk; }
  catch {
    const sk = toHex(randomBytes(32));
    await fs.writeFile(KEYFILE, JSON.stringify({ sk, born: new Date().toISOString() }, null, 2));
    log('new identity created');
    return sk;
  }
}

async function price(){
  const tries = [
    ['https://mempool.space/api/v1/prices', j => j.USD],
    ['https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd', j => j.bitcoin.usd]
  ];
  for (const [url, pick] of tries){
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'sats-machine' } });
      if (!r.ok){ log('price http', r.status, url); continue; }
      const v = pick(await r.json());
      if (v){ log('price ok', v); return Number(v); }
    } catch (e){ log('price fail', e.message); }
  }
  return null;
}

async function height(){
  try {
    const r = await fetch('https://mempool.space/api/blocks/tip/height', { headers: { 'user-agent': 'sats-machine' } });
    if (!r.ok) return null;
    const n = Number(await r.text());
    return isNaN(n) ? null : n;
  } catch (e){ log('height fail', e.message); return null; }
}

function draft(p, h){
  const sats = p ? Math.round(1e8 / p).toLocaleString() : '—';
  const left = h ? Math.max(0, 1050000 - h).toLocaleString() : '—';
  const days = h ? Math.round((1050000 - h) * 10 / 1440) : '—';
  const dollar = p ? Math.round(p).toLocaleString() : '—';
  return [
    `BTC $${dollar}. One dollar buys ${sats} sats right now. Halving in ${left} blocks (~${days} days). Block ${h || '—'}.\n\nLive, self-rebuilding: ${SITE}`,
    `Block ${h || '—'}. ${left} blocks until supply issuance halves again.\n\nA machine publishes this every 6 hours without anyone watching. ${SITE}`,
    `$${dollar} per BTC. That is ${sats} sats for a dollar.\n\nEvery 6 hours this site rebuilds itself and posts the number. ${SITE}`,
    `Sats are Bitcoin cut into 100,000,000 pieces. At $${dollar} a coin, one dollar is ${sats} sats.\n\nSelf-running log: ${SITE}`,
    `Block height ${h || '—'}. ${left} blocks to the next halving. Roughly ${days} days of supply left at this pace.\n\nNo owner online. The engine republishes on its own clock. ${SITE}`,
    `2,500 sats is about $${p ? (2500 * p / 1e8).toFixed(2) : '—'}. At $${dollar} per BTC, that is what a spot on the supporters wall costs.\n\n${SITE}`,
    `Supply check: block ${h || '—'}, ${left} blocks to the halving. Price $${dollar}. One dollar = ${sats} sats.\n\nThe machine does not sleep and neither does the ledger: ${SITE}`,
    `${days} days until the reward miners get is cut in half again. Block ${h || '—'} today.\n\nRepublished by a script, logged forever: ${SITE}`
  ];
}

async function broadcast(ev){
  if (!nostr) return 0;
  let sent = 0;
  for (const url of RELAYS){
    try {
      const relay = await nostr.Relay.connect(url);
      await relay.publish(ev);
      relay.close();
      sent++;
      log('published to', url);
    } catch (e){ log('relay fail', url, e.message); }
  }
  return sent;
}

async function pingIndexNow(){
  const urls = [SITE, SITE + 'sats.html', SITE + 'halving.html', SITE + 'log.html'];
  for (const u of urls){
    try {
      await fetch('https://api.indexnow.org/indexnow', {
        method: 'POST',
        headers: { 'content-type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ host: new URL(SITE).host, key: INDEXNOW, keyLocation: SITE + INDEXNOW + '.txt', urlList: [u] })
      });
      log('indexnow ok', u);
    } catch (e){ log('indexnow fail', u, e.message); }
  }
}

async function refreshStatic(p, h){
  if (!p) return;
  try {
    let idx = await fs.readFile('index.html', 'utf8');
    idx = idx.replace(/<div class="price" id="px">[\s\S]*?<\/div>/,
      `<div class="price" id="px">$${Math.round(p).toLocaleString()} <small>BTC / USD</small></div>`);
    idx = idx.replace(/(<b id="spd">)[^<]*(<\/b>)/, `$1${Math.round(1e8 / p).toLocaleString()}$2`);
    if (h){
      idx = idx.replace(/(<b id="hgt">)[^<]*(<\/b>)/, `$1${h.toLocaleString()}$2`);
      idx = idx.replace(/(<b id="hlv">)[^<]*(<\/b>)/, `$1${Math.max(0, 1050000 - h).toLocaleString()} blocks$2`);
    }
    await fs.writeFile('index.html', idx);

    let st = await fs.readFile('sats.html', 'utf8');
    st = st.replace(/(<span id="px">)[^<]*(<\/span>)/, `$1${Math.round(p).toLocaleString()}$2`);
    const rows = [1, 5, 10, 50, 100, 500, 1000].map(d =>
      `<tr><td>$${d.toLocaleString()}</td><td>${Math.round(d * 1e8 / p).toLocaleString()}</td><td>${(d / p).toFixed(8)}</td></tr>`
    ).join('');
    st = st.replace(/<tbody id="tbl">[\s\S]*?<\/tbody>/, `<tbody id="tbl">${rows}</tbody>`);
    await fs.writeFile('sats.html', st);

    log('static numbers refreshed');
  } catch (e){ log('refresh fail', e.message); }
}

async function writeFeed(feed){
  const items = feed.slice(0, 40).map(e =>
    `<item><title>Block ${esc(e.height || '—')} · $${esc(e.price || '—')}</title><link>${SITE}</link><guid isPermaLink="false">${esc(e.at)}</guid><pubDate>${new Date(e.at).toUTCString()}</pubDate><description>${esc(e.note || 'Autonomous run complete.')}</description></item>`
  ).join('');
  const xml = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>The Sats Machine — run log</title><link>${SITE}</link><description>Every autonomous run, timestamped.</description><language>en</language>${items}</channel></rss>`;
  await fs.writeFile('feed.xml', xml);
  log('feed.xml written');
}

async function writeLog(entry){
  let feed = [];
  try { feed = JSON.parse(await fs.readFile(FEED, 'utf8')); } catch {}
  feed.unshift(entry);
  feed = feed.slice(0, 400);
  await fs.writeFile(FEED, JSON.stringify(feed, null, 2));
  await writeFeed(feed);

  const rows = feed.slice(0, 120).map(e =>
    `<tr><td>${esc(new Date(e.at).toISOString().slice(0, 16).replace('T', ' '))}</td><td>${e.price ? '$' + esc(e.price) : '—'}</td><td>${esc(e.height || '—')}</td><td>${esc(e.sent)}</td><td class="mono">${esc(e.note || '')}</td></tr>`
  ).join('');
  const stamp = new Date().toISOString().slice(0, 13);
  const title = `Bitcoin run log ${stamp}Z — block ${feed[0] && feed[0].height ? feed[0].height : '—'}`;
  const desc = `Autonomous run at $${feed[0] && feed[0].price ? feed[0].price : '—'} per BTC. Timestamped ledger of every 6-hour cycle.`;
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><meta name="description" content="${desc}"><link rel="canonical" href="${SITE}log.html"><link rel="alternate" type="application/rss+xml" href="${SITE}feed.xml"><link rel="stylesheet" href="${SITE}style.css"></head><body><nav><a href="${SITE}">Home</a><a href="${SITE}sats.html">Sats converter</a><a href="${SITE}halving.html">Halving countdown</a><a href="${SITE}log.html">Ledger</a><a href="${SITE}#zap">Zap</a></nav><h1>Proof of Machine</h1><p class="mono">Every autonomous run, timestamped. Nothing hidden. <a href="${SITE}feed.xml">RSS</a></p><table><thead><tr><th>UTC</th><th>BTC</th><th>Block</th><th>Relays</th><th>Note</th></tr></thead><tbody>${rows}</tbody></table><div class="foot">Data: mempool.space. <a href="${SITE}#zap">Zap the machine →</a></div></body></html>`;
  await fs.writeFile('log.html', html);
  log('log written', feed.length, 'entries');
}

async function main(){
  const sk = await identity();
  const p = await price();
  const h = await height();

  await refreshStatic(p, h);

  let sent = 0;
  let note = '';
  if (p || h){
    let feed = [];
    try { feed = JSON.parse(await fs.readFile(FEED, 'utf8')); } catch {}
    try {
      if (!nostr) throw new Error('nostr module missing');
      const ev = nostr.finalizeEvent({
        kind: 1,
        created_at: Math.floor(Date.now() / 1000),
        tags: [['t', 'bitcoin'], ['t', 'sats']],
        content: draft(p, h)[feed.length % 8]
      }, fromHex(sk));
      sent = await broadcast(ev);
      if (!sent) note = 'no relays';
    } catch (e){ note = 'nostr: ' + e.message; log('nostr fail', e.message); }
  } else {
    note = 'no price, no height';
  }

  await writeLog({ at: new Date().toISOString(), price: p ? Math.round(p) : null, height: h, sent, note });
  await pingIndexNow();
  log('run complete · price', p, '· relays', sent);
}

main().catch(async e => {
  console.error(e);
  try {
    await writeLog({ at: new Date().toISOString(), price: null, height: null, sent: 0, note: 'engine error: ' + e.message });
  } catch (e2) { console.error('log write failed', e2.message); }
});
