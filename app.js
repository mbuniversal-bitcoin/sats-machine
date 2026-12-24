const MEMPOOL_PRICE = 'https://mempool.space/api/v1/prices';
const MEMPOOL_HEIGHT = 'https://mempool.space/api/blocks/tip/height';
const COINGECKO = 'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd&include_24hr_change=true';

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

function wireZap(addr){
  document.getElementById('addr').textContent = addr;
  if (window.QRCode && document.getElementById('qr')){
    QRCode.toCanvas(document.getElementById('qr'), 'lightning:' + addr,
      { margin: 1, width: 150, color: { dark: '#000', light: '#fff' } });
  }
  window.copyAddr = function(){ navigator.clipboard.writeText(addr); };
  window.openLn = function(){ location.href = 'lightning:' + addr; };
}
