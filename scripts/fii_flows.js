(() => {
'use strict';
const valid=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=100;
const quarter=d=>/^\d{4}-(03-31|06-30|09-30|12-31)$/.test(d);
const shift=(d,n)=>{const x=new Date(d+'T00:00:00Z');return new Date(Date.UTC(x.getUTCFullYear(),x.getUTCMonth()-3*n+1,0)).toISOString().slice(0,10)};
const delta=(a,b)=>valid(a)&&valid(b)?Math.round((a-b)*100)/100:null;
function ownership(h,m,period,n,filings=false){
 return Object.entries(h).flatMap(([symbol,history])=>{
  const a=history.find(r=>r[0]===period),b=history.find(r=>r[0]===shift(period,n));
  if(!valid(a?.[2]))return [];
  // Only validated filing rows have provider changes. Archive columns 5/6
  // have different meanings. Never fill a missing prior percentage by subtraction.
  const reported=(i)=>filings&&n===1&&Number.isFinite(a[i])?a[i]:null;
  const change=delta(a[2],b?.[2])??reported(5);if(change===null)return [];
  let streak=0;for(let i=0;i<40;i++){const x=history.find(r=>r[0]===shift(period,i)),y=history.find(r=>r[0]===shift(period,i+1));if(!(delta(x?.[2],y?.[2])>0))break;streak++}
  return [{symbol,name:m[symbol]?.[0]||symbol,previous:b?.[2]??null,current:a[2],change,dii:delta(a[3],b?.[3])??reported(6),streak,history:history.filter(r=>quarter(r[0])).sort((a,b)=>b[0].localeCompare(a[0]))}];
 });
}
const iso=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
function clean(row){
 if(!row||!iso(row.date)||typeof row.symbol!=='string'||!row.symbol.trim()||typeof row.investor!=='string'||!row.investor.trim()||row.classification!=='Foreign institution'||!['buy','sell'].includes(row.side)||typeof row.valueCr!=='number'||!Number.isFinite(row.valueCr)||row.valueCr<=0||!['NSE','BSE'].includes(row.exchange))return null;
 return {date:row.date,symbol:row.symbol.trim().toUpperCase(),name:String(row.name||row.symbol),investor:row.investor.trim(),classification:row.classification,side:row.side,valueCr:row.valueCr,exchange:row.exchange};
}
function mergeDeals(...sets){const map=new Map();for(const r of sets.flat()){const x=clean(r);if(!x)continue;const k=[x.date,x.symbol,x.investor.toLowerCase(),x.side,x.exchange].join('|');map.set(k,x)}return [...map.values()]}
function bounds(date){const [y,m,d]=date.split('-').map(Number),prefix=date.slice(0,7),last=new Date(Date.UTC(y,m,0)).getUTCDate();return [prefix+(d<=15?'-01':'-16'),prefix+'-'+(d<=15?'15':last)]}
function deals(rows,from,to){const map=new Map();for(const r of rows){if(r.date<from||r.date>to)continue;const x=map.get(r.symbol)||{symbol:r.symbol,name:r.name,buy:0,sell:0,days:new Set(),investors:new Set(),records:[]};x[r.side]+=r.valueCr;x.days.add(r.date);x.investors.add(r.investor);x.records.push(r);map.set(r.symbol,x)}return [...map.values()].map(x=>({...x,net:Math.round((x.buy-x.sell)*100)/100}))}
if(typeof module!=='undefined'&&module.exports){module.exports={ownership,mergeDeals,deals,bounds,shift};return}
const init=()=>{
const header=document.querySelector('#utilityMenu .utilityItems');if(!header||document.getElementById('fiiOpen'))return;
const el=(tag,txt,cls)=>{const x=document.createElement(tag);if(txt!==undefined)x.textContent=txt;if(cls)x.className=cls;return x};
const style=el('style');style.textContent='.fiiChartDock{position:sticky;top:0;z-index:30;display:flex;align-items:center;gap:10px;justify-content:space-between;padding:7px 12px;background:var(--pane,#fff);border-bottom:1px solid var(--line);box-shadow:0 2px 8px #0001}.fiiChartDock>span{font-size:11px;color:var(--muted);font-variant-numeric:tabular-nums}.fiiChartDock>div{display:flex;gap:5px}.fiiChartDock button{font-size:11px;padding:6px 9px}.fiiChartDock [data-fii-back]{font-weight:650;color:var(--green)}@media(max-width:600px){.fiiChartDock{gap:5px;padding:6px}.fiiChartDock>span{font-size:10px}.fiiChartDock button{padding:6px;font-size:10px}}#fiiDialog{width:min(1100px,calc(100% - 20px));max-width:1100px;max-height:90dvh;padding:18px;background:var(--bg);color:var(--ink);border:1px solid var(--line);overflow:auto}#fiiDialog .fiiControls{display:flex;flex-wrap:wrap;gap:7px;align-items:center;margin:12px 0}#fiiDialog .fiiHead{display:flex;align-items:center;justify-content:space-between;gap:8px}#fiiDialog h2{margin:0}#fiiDialog .fiiScroll{overflow:auto;max-height:55dvh}#fiiDialog table{white-space:nowrap;font-variant-numeric:tabular-nums}#fiiDialog th{position:sticky;top:0;background:var(--bg);z-index:1}#fiiDialog td:first-child{white-space:normal;min-width:140px}#fiiDialog .fiiNote{font-size:12px;color:var(--muted);line-height:1.5}#fiiDialog .fiiPos{color:var(--green);font-weight:650}#fiiDialog .fiiNeg{color:var(--red);font-weight:650}#fiiDialog input,#fiiDialog select,#fiiDialog button{background:var(--bg);color:var(--ink);border-color:var(--line)}#fiiDialog button[aria-pressed=true]{border-color:var(--green);color:var(--green);font-weight:700}#fiiDialog a{color:var(--green)}#fiiDialog .fiiDetail{margin:10px 0;padding:10px;border:1px solid var(--line);border-radius:6px;overflow:auto}';document.head.append(style);
const open=el('button','FII & DII ownership');open.id='fiiOpen';open.type='button';header.prepend(open);
const d=el('dialog');d.id='fiiDialog';d.setAttribute('aria-label','Quarterly institutional ownership');document.body.append(d);
const top=el('div',undefined,'fiiHead'),close=el('button','Close');
top.append(el('h2','Quarterly ownership'),close);close.onclick=()=>d.close();
const controls=el('div',undefined,'fiiControls'),note=el('p',undefined,'fiiNote'),status=el('p',undefined,'fiiNote');
const scroll=el('div',undefined,'fiiScroll'),detail=el('div',undefined,'fiiDetail'),more=el('button','Show more');
status.setAttribute('role','status');detail.hidden=true;
d.append(top,note,controls,status,scroll,detail);
const search=el('input');search.placeholder='Search stock';search.setAttribute('aria-label','Search stock');
const side=el('select');side.setAttribute('aria-label','Ownership change');
for(const [key,text] of [['up','FII increased'],['both','FII and DII increased'],['down','FII decreased'],['all','All stocks']])side.add(new Option(text,key));
controls.append(side,search);
let snapshot={},limit=100,rows=[],request=0;
try{snapshot=JSON.parse(document.getElementById('fiiOwnershipData')?.textContent||'{}')}catch{}
const names=snapshot.m||{};
const number=(n,d=2)=>n===null||n===undefined?'—':n.toLocaleString('en-IN',{maximumFractionDigits:d,minimumFractionDigits:d});
const signed=n=>n===null?'—':(n>0?'+':'')+number(n);
function table(headers,records){const t=el('table'),head=el('thead'),tr=el('tr'),body=el('tbody');for(const x of headers)tr.append(el('th',x));head.append(tr);for(const r of records){const tr=el('tr');for(const x of r){const td=el('td');if(x instanceof Node)td.append(x);else td.textContent=x;tr.append(td)}body.append(tr)}t.append(head,body);return t}
function colored(v,suffix=''){return el('span',signed(v)+suffix,v>0?'fiiPos':v<0?'fiiNeg':'')}
function stock(r){const box=el('div'),b=el('button',r.symbol);b.title='Show '+r.symbol+' details';b.onclick=()=>showDetail(r);box.append(b,el('div',r.name,'fiiNote'));return box}
function source(label,url){
  const a=el('a',label+' ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;
}
let chartQueue=[],chartIndex=0,chartDock=null;
function updateChartDock(){
  if(!chartDock)return;
  const row=chartQueue[chartIndex];
  chartDock.querySelector('[data-fii-position]').textContent=(chartIndex+1)+' / '+chartQueue.length+' · '+(row?.symbol||'');
  chartDock.querySelector('[data-fii-prev]').disabled=chartIndex<=0;
  chartDock.querySelector('[data-fii-next]').disabled=chartIndex>=chartQueue.length-1;
}
function mountChartDock(){
  if(chartDock?.isConnected){updateChartDock();return}
  const center=document.querySelector('.center'),head=center?.querySelector('.charthead');
  if(!center||!head)return;
  chartDock=el('div',undefined,'fiiChartDock');
  chartDock.innerHTML='<button type="button" data-fii-back>‹ FII &amp; DII</button><span data-fii-position></span><div><button type="button" data-fii-prev aria-label="Previous FII stock">← Prev</button><button type="button" data-fii-next aria-label="Next FII stock">Next →</button></div>';
  chartDock.querySelector('[data-fii-back]').onclick=()=>{chartDock.remove();chartDock=null;d.showModal();const row=chartQueue[chartIndex];if(row)showDetail(row)};
  chartDock.querySelector('[data-fii-prev]').onclick=()=>moveChart(-1);
  chartDock.querySelector('[data-fii-next]').onclick=()=>moveChart(1);
  center.insertBefore(chartDock,head);updateChartDock();
}
function moveChart(step){
  const next=chartIndex+step;if(next<0||next>=chartQueue.length)return;
  chartIndex=next;const row=chartQueue[chartIndex];select(row.symbol);window.studio?.view('scan');updateChartDock();
}
function showDetail(r){
  detail.hidden=false;
  detail.replaceChildren(el('b',r.symbol+' · '+r.name),table(['Quarter','FII %','DII %'],r.history.map(x=>[
    x[4]&&typeof x[4]==='string'&&x[4].startsWith('https://nsearchives.nseindia.com/')?source(x[0],x[4]):x[0],
    valid(x[2])?number(x[2]):'—',valid(x[3])?number(x[3]):'—'
  ])));
  if(mode==='actual'&&metrics.some(x=>x.symbol===r.symbol)){
    const b=el('button','Open chart');
    b.onclick=()=>{
      const q=rows.filter(x=>metrics.some(m=>m.symbol===x.symbol));
      chartQueue=q;chartIndex=Math.max(0,q.findIndex(x=>x.symbol===r.symbol));
      d.close();select(r.symbol);window.studio?.view('scan');mountChartDock();
    };
    detail.prepend(b);
  }
  detail.scrollIntoView({block:'nearest'});
}
function render(){
  detail.hidden=true;scroll.replaceChildren();more.remove();
  const q=search.value.trim().toLowerCase();
  const list=rows.filter(r=>(side.value==='all'||(side.value==='down'?r.change<0:r.change>0&&(side.value!=='both'||r.dii>0)))&&
      (r.symbol+' '+r.name).toLowerCase().includes(q));
  status.textContent=list.length.toLocaleString('en-IN')+' matches · '+rows.length.toLocaleString('en-IN')+' stocks with a quarterly change';
  if(!list.length){scroll.append(el('p','No matching stocks. Check the filter and coverage.','fiiNote'));return}
  scroll.append(table(['Stock','FII %','FII Δ (pp)','DII %','DII Δ (pp)'],list.slice(0,limit).map(r=>[
    stock(r),number(r.current),colored(r.change),valid(r.history[0][3])?number(r.history[0][3]):'—',r.dii===null?'—':colored(r.dii)
  ])));
  if(list.length>limit)scroll.after(more);
}
side.onchange=search.oninput=()=>{limit=100;render()};
more.onclick=()=>{limit+=100;render()};
async function refresh(){
  const id=++request;
  const live=await window.filingDesk?.comparison().catch(()=>null);
  if(id!==request||!d.open)return;
  let period=live?.dates[0];
  let next=period?ownership(live.h,names,period,1,true):[];
  note.replaceChildren();
  if(next.length){
    note.append(source('NSE via Fundamentals Desk','https://github.com/vs916491-maker/NSE-fundamentals-desk'),
      (live.saved?' · Includes saved data · checked from ':' · Checked ')+live.checked);
    note.append(' · Uses the provider’s quarterly change when the prior filing is missing.');
  }else{
    const archive=snapshot.h||{};
    period=Object.values(archive).flatMap(history=>history.map(r=>r[0]).filter(quarter)).sort().at(-1);
    next=period?ownership(archive,names,period,1):[];
    if(next.length)note.append('Automatic comparison unavailable · ',source('MCapital archive','https://mcapital.in/money-map'),' · '+snapshot.date);
  }
  rows=next.sort((a,b)=>b.change-a.change||a.symbol.localeCompare(b.symbol));
  controls.hidden=!rows.length;
  if(!rows.length){
    scroll.replaceChildren();detail.hidden=true;more.remove();
    status.textContent='Comparable filings unavailable. Reopen to retry.';return;
  }
  note.append(' · '+shift(period,1)+' → '+period+'. Changes are in percentage points (pp). Coverage depends on filings. Cash flows cannot be inferred.');
  render();
}
open.onclick=()=>{
  if(d.open)return;
  side.value='up';search.value='';limit=100;
  controls.hidden=detail.hidden=true;more.remove();scroll.replaceChildren();note.replaceChildren();
  status.textContent='Checking quarterly filings…';d.showModal();refresh();
};
// Do not discard prior local imports. Keep the archive separate from filing data.
try{
  const past=mergeDeals(JSON.parse(localStorage.getItem('breakouts-fii-deals-v1')||'[]'));
  if(past.length){
    const saved=el('details');saved.append(el('summary','Previously saved deals · local archive'));
    saved.ontoggle=()=>{if(saved.open&&saved.children.length===1)saved.append(table(['Date','Stock','Investor','Side','₹ cr'],past.map(r=>[r.date,r.symbol,r.investor,r.side,number(r.valueCr)])))};
    d.append(saved);
  }
}catch{}
setInterval(()=>{if(d.open&&!document.hidden)refresh()},3600000);
};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
