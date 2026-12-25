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

let invBox = null;

function clearInvoice(){
  if (invBox && invBox.parentNode) invBox.parentNode.removeChild(invBox);
  invBox = null;
  if (window.QRCode && document.getElementById('qr')){
    QRCode.toCanvas(document.getElementById('qr'), 'lightning:' + LN_ADDR,
      { margin: 1, width: 150, color: { dark: '#000', light: '#fff' } });
  }
}

function showInvoice(sats, pr){
  const host = document.querySelector('.panel.zap');
  if (!host) return;

  const box = document.createElement('div');
  box.id = 'invbox';
  box.style.cssText = 'flex-basis:100%;border-top:1px solid #26262b;margin-top:14px;padding-top:14px';

  const head = document.createElement('div');
  head.style.cssText = 'font-weight:700;margin-bottom:8px';
  head.textContent = 'Invoice for ' + sats.toLocaleString() + ' sats';
  box.appendChild(head);

  const canvas = document.createElement('canvas');
  canvas.width = 220;
  canvas.height = 220;
  canvas.style.cssText = 'width:220px;height:220px';
  box.appendChild(canvas);

  const code = document.createElement('div');
  code.className = 'mono';
  code.style.cssText = 'font-size:10px;margin-top:10px;max-height:64px;overflow:hidden';
  code.textContent = pr;
  box.appendChild(code);

  const row = document.createElement('div');
  row.className = 'row';

  const openBtn = document.createElement('button');
  openBtn.textContent = 'Open wallet';
  openBtn.onclick = function(){ location.href = 'lightning:' + pr; };
  row.appendChild(openBtn);

  const copyBtn = document.createElement('button');
  copyBtn.className = 'ghost';
  copyBtn.textContent = 'Copy invoice';
  copyBtn.onclick = async function(){
    try {
      await navigator.clipboard.writeText(pr);
      zapMsg('Invoice copied — paste it into your wallet.');
    } catch (e) {
      zapMsg('Copy blocked — long-press the invoice text to copy it.');
    }
  };
  row.appendChild(copyBtn);

  const resetBtn = document.createElement('button');
  resetBtn.className = 'ghost';
  resetBtn.textContent = 'Reset';
  resetBtn.onclick = function(){
    clearInvoice();
    zapMsg('Tap an amount — an invoice appears here.');
  };
  row.appendChild(resetBtn);

  box.appendChild(row);

  const hint = document.createElement('div');
  hint.className = 'mono';
  hint.style.cssText = 'font-size:11px;margin-top:10px';
  hint.textContent = 'No wallet on this device? Scan the code with your phone, or copy the invoice into your wallet. Invoices expire after a while, so tap Reset and pick the amount again if it goes stale.';
  box.appendChild(hint);

  host.appendChild(box);

  if (window.QRCode){
    QRCode.toCanvas(canvas, 'lightning:' + pr,
      { margin: 1, width: 220, color: { dark: '#000', light: '#fff' } });
  }
}

async function zap(sats){
  zapMsg('Building invoice…');
  clearInvoice();
  try {
    const metaRes = await fetch(LN_HOST + '/.well-known/lnurlp/frayedcake430');
    const meta = await metaRes.json();
    const ms = sats * 1000;
    if (ms < meta.minSendable || ms > meta.maxSendable) throw new Error('out of range');
    const invRes = await fetch(meta.callback + '?amount=' + ms);
    const inv = await invRes.json();
    if (!inv.pr) throw new Error('no invoice');
    showInvoice(sats, inv.pr);
    zapMsg('Invoice ready. Scan the code, press Open wallet, or copy it.');
    location.href = 'lightning:' + inv.pr;
  } catch (e) {
    clearInvoice();
    zapMsg('Could not build an invoice. Use the address or the QR code below.');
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
