// The Sats Machine — autonomous engine. Runs on a timer, publishes itself.
import fs from 'node:fs/promises';
import WebSocket from 'ws';
globalThis.WebSocket = WebSocket;
const { generateSecretKey, finalizeEvent } = await import('nostr-tools/pure');
const { Relay } = await import('nostr-tools/relay');
const { bytesToHex } = await import('@noble/hashes/utils');

const OWNER = process.env.GITHUB_REPOSITORY_OWNER || 'YOUR-USERNAME';
const REPO = (process.env.GITHUB_REPOSITORY || 'x/sats-machine').split('/')[1];
const SITE = `https://${OWNER}.github.io/${REPO}/`;
const RELAYS = ['wss://relay.damus.io', 'wss://nos.lol', 'wss://relay.nostr.band'];
const KEYFILE = 'nostr-key.json';
const FEED = 'feed.json';
const INDEXNOW = '7f3c9a2b5e1d4c8f';

async function identity() {
  try { return JSON.parse(await fs.readFile(KEYFILE, 'utf8')).sk; }
  catch {
    const sk = bytesToHex(generateSecretKey());
    await fs.writeFile(KEYFILE, JSON.stringify({ sk, born: new Date().toISOString() }, null, 2));
    return sk;
  }
}

async function price() {
  const tries = [
    ['https://mempool.space/api/v1/prices', j => j.USD],
    ['https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd', j => j.bitcoin.usd]
  ];
  for (const [url, pick] of tries) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'sats-machine' } });
      if (!r.ok) continue;
      const v = pick(await r.json());
      if (v) return Number(v);
    } catch {}
  }
  return null;
}

async function height() {
  try {
    const r = await fetch('https://mempool.space/api/blocks/tip/height');
    return Number(await r.text());
  } catch { return null; }
}

function draft(p, h) {
  const sats = p ? Math.round(1e8 / p).toLocaleString() : '—';
  const left = h ? Math.max(0, 1050000 - h).toLocaleString() : '—';
  const days = h ? Math.round((1050000 - h) * 10 / 1440) : '—';
  return [
    `BTC $${p ? Math.round(p).toLocaleString() : '—'}. One dollar buys ${sats} sats right now. Halving in ${left} blocks (~${days} days). Block ${h || '—'}.\n\nLive, self-rebuilding: ${SITE}`,
    `Block ${h || '—'}. ${left} blocks until supply issuance halves again.\n\nA machine publishes this every 6 hours without anyone watching. ${SITE}`,
    `$${p ? Math.round(p).toLocaleString() : '—'} per BTC. That is ${sats} sats for a dollar.\n\nEvery 6 hours this site rebuilds itself and posts the number. ${SITE}`,
    `Sats are Bitcoin cut into 100,000,000 pieces. At $${p ? Math.round(p).toLocaleString() : '—'} a coin, one dollar is ${sats} sats.\n\nSelf-running log: ${SITE}`,
    `Block height ${h || '—'}. ${left} blocks to the next halving.\n\nNo owner online. The engine republishes on its own clock. ${SITE}`
  ];
}

async function broadcast(ev) {
  let sent = 0;
  for (const url of RELAYS) {
    try {
      const relay = await Relay.connect(url);
      await relay.publish(ev);
      relay.close();
      sent++;
    } catch {}
  }
  return sent;
}

async function pingIndexNow() {
  for (const u of [SITE, SITE + 'sats.html', SITE + 'halving.html', SITE + 'log.html']) {
    try {
      await fetch('https://api.indexnow.org/indexnow', {
        method: 'POST',
        headers: { 'content-type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ host: new URL(SITE).host, key: INDEXNOW, keyLocation: SITE + INDEXNOW + '.txt', urlList: [u] })
      });
    } catch {}
  }
}

async function writeLog(entry) {
  let feed = [];
  try { feed = JSON.parse(await fs.readFile(FEED, 'utf8')); } catch {}
  feed.unshift(entry);
  feed = feed.slice(0, 400);
  await fs.writeFile(FEED, JSON.stringify(feed, null, 2));
  const rows = feed.slice(0, 120).map(e =>
    `<tr><td>${new Date(e.at).toISOString().slice(0, 16).replace('T', ' ')}</td><td>${e.price ? '$' + e.price : '—'}</td><td>${e.height || '—'}</td><td>${e.sent}</td></tr>`
  ).join('');
  const stamp = new Date().toISOString().slice(0, 13);
  const title = `Bitcoin run log ${stamp}Z — block ${feed[0]?.height || '—'}`;
  const desc = `Autonomous run at $${feed[0]?.price || '—'} per BTC. Timestamped ledger of every 6-hour cycle.`;
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><meta name="description" content="${desc}"><link rel="canonical" href="${SITE}log.html"><link rel="stylesheet" href="style.css"></head><body><nav><a href="/sats-machine/">Home</a><a href="sats.html">Sats converter</a><a href="halving.html">Halving countdown</a><a href="log.html">Ledger</a></nav><h1>Proof of Machine</h1><p class="mono">Every autonomous run, timestamped. Nothing hidden.</p><table><thead><tr><th>UTC</th><th>BTC</th><th>Block</th><th>Relays</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
  await fs.writeFile('log.html', html);
}

async function main() {
  const sk = await identity();
  const p = await price();
  const h = await height();
  let feed = [];
  try { feed = JSON.parse(await fs.readFile(FEED, 'utf8')); } catch {}
  const text = draft(p, h)[feed.length % 5];
  const ev = finalizeEvent({
    kind: 1,
    created_at: Math.floor(Date.now() / 1000),
    tags: [['t', 'bitcoin'], ['t', 'sats']],
    content: text
  }, Uint8Array.from(sk.match(/../g).map(x => parseInt(x, 16))));
  const sent = await broadcast(ev);
  await writeLog({ at: new Date().toISOString(), price: p ? Math.round(p) : null, height: h, sent });
  await pingIndexNow();
  console.log(`run complete · price ${p} · relays ${sent}`);
}

main().catch(e => { console.error(e); process.exit(1); });
