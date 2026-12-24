async function getPrice(){try{const r=await fetch('https://mempool.space/api/v1/prices');const j=await r.json();return j.USD||null}catch(e){return null}}
async function getHeight(){try{const r=await fetch('https://mempool.space/api/blocks/tip/height');return Number(await r.text())}catch(e){return null}}
function money(n){return Math.round(n).toLocaleString()}
function wireZap(addr){
  document.getElementById('addr').textContent=addr;
  if(window.QRCode)QRCode.toCanvas(document.getElementById('qr'),'lightning:'+addr,{margin:1,width:150,color:{dark:'#000',light:'#fff'}});
  window.copyAddr=()=>navigator.clipboard.writeText(addr);
  window.openLn=()=>location.href='lightning:'+addr;
}
