const MEMPOOL_PRICE = 'https://mempool.space/api/v1/prices';
const MEMPOOL_HEIGHT = 'https://mempool.space/api/blocks/tip/height';
const COINGECKO = 'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd&include_24hr_change=true';
const LN_ADDR = 'frayedcake430@walletofsatoshi.com';
const LN_HOST = 'https://walletofsatoshi.com';

async function getPrice(){
  try {
    const r = await fetch(MEMPOOL_PRICE);
    const j = await r.json();
    if (j.USD) return j.USD;
  } catch (e) {}
  try {
    const r = await fetch(COINGECKO);
    const j = await r.json();
    if (j.bitcoin && j.bitcoin.usd) return j.bitcoin.usd;
  } catch (e) {}
  return null;
}

async function getChange(){
  try {
    const r = await fetch(COINGECKO);
    const j = await r.json();
    if (j.bitcoin && typeof j.bitcoin.usd_24h_change === 'number') return j.bitcoin.usd_24h_change;
  } catch (e) {}
  return null;
}

async function getHeight(){
  try {
    const r = await fetch(MEMPOOL_HEIGHT);
    const n = Number(await r.text());
    return isNaN(n) ? null : n;
  } catch (e) { return null; }
}

function money(n){ return Math.round(n).toLocaleString(); }

function zapMsg(t){
  const m = document.getElementById('zapmsg');
  if (m) m.textContent = t;
}

async function zap(sats){
  zapMsg('Building invoice…');
  try {
    const metaRes = await fetch(LN_HOST + '/.well-known/lnurlp/frayedcake430');
    const meta = await metaRes.json();
    const ms = sats * 1000;
    if (ms < meta.minSendable || ms > meta.maxSendable) throw new Error('out of range');
    const invRes = await fetch(meta.callback + '?amount=' + ms);
    const inv = await invRes.json();
    if (!inv.pr) throw new Error('no invoice');
    location.href = 'lightning:' + inv.pr;
    zapMsg(sats.toLocaleString() + ' sats — invoice open in your wallet.');
  } catch (e) {
    location.href = 'lightning:' + LN_ADDR;
    zapMsg('Wallet opened — enter ' + sats.toLocaleString() + ' sats.');
  }
}

function wireZap(addr){
  const a = document.getElementById('addr');
  if (a) a.textContent = addr;
  if (window.QRCode && document.getElementById('qr')){
    QRCode.toCanvas(document.getElementById('qr'), 'lightning:' + addr,
      { margin: 1, width: 150, color: { dark: '#000', light: '#fff' } });
  }
  window.copyAddr = async function(){
    try {
      await navigator.clipboard.writeText(addr);
      zapMsg('Address copied.');
    } catch (e) {
      zapMsg('Copy blocked — long-press the address to copy it.');
    }
  };
  window.openLn = function(){ location.href = 'lightning:' + addr; };
  const btns = document.querySelectorAll('#zapbtns button');
  for (let i = 0; i < btns.length; i++){
    btns[i].addEventListener('click', function(){ zap(Number(btns[i].dataset.sats)); });
  }
}
