// Run inside the existing private price checkout. Only aggregate statistics
// are returned. No chart, watchlist or browser universe participates here.
'use strict';
const assert=require('node:assert/strict');
const P=require('../scripts/three_patti.js');
const horizons=[5,10,20,40,60],targets=[10,20,30,50],fee=.4;
const round=v=>Number.isFinite(v)?+v.toFixed(3):null;
const rate=(n,d)=>d?round(100*n/d):null;

// Used only to audit coverage after selection. Never fed into the scanner.
const reference='SHRIPISTON JAYKAY DATAPATTNS NEULANDLAB DIFFNKG RKFORGE CRAFTSMAN BLUESTONE ROTO PARAS GALAPREC AGIIL'.split(' ');
const referenceDay='2026-12-18';
function ranks(pool){
  pool.sort((a,b)=>a.raw-b.raw);
  if(pool.length<2)return;
  for(let i=0;i<pool.length;){
    let j=i+1;
    while(j<pool.length&&pool[i].raw===pool[j].raw)j++;
    for(let k=i;k<j;k++)pool[k].rs=Math.round(1+98*(i+j-1)/2/(pool.length-1));
    i=j;
  }
}
// Validation/prices.cjs splits the histories at missing sessions, actions
// and prior-close mismatches. Split again at any rejected OHLCV row.
function select(segments,dates,regimes){
  const index=new Map(dates.map((d,i)=>[d,i]));
  const days=regimes.slice(-126).map(({d,state})=>({d,state,idx:index.get(d),pool:[],candidates:[],eligible:0}));
  assert(days.length&&days.every((d,i)=>d.d===dates[dates.length-days.length+i]),'Unaligned 3 Patti dates');
  const lookup=new Map(days.map(d=>[d.d,d]));
  for(const {s,bars} of segments){
    let start=0;
    for(let k=0;k<bars.length;k++){
      const b=bars[k];
      if(!P.valid(b)){start=k+1;continue}
      if(k&&index.get(b[0])!==index.get(bars[k-1][0])+1)start=k;
      const day=lookup.get(b[0]),i=k-start;
      if(!day||i<199)continue;
      day.eligible++;
      const row={s,a:bars,k,rs:null};
      if(i>=252){
        const ret=n=>b[4]/bars[k-n][4]-1;
        row.raw=.5*ret(63)+.3*ret(126)+.2*ret(252);
        day.pool.push(row);
      }
      // The loosest comparison must contain every possible base match.
      if(!P.pauses(bars,k,.6).length)continue;
      const prefix=bars.slice(start,k+1);
      row.signals=[.4,.5,.6].map(t=>P.inspect(prefix,i,t));
      day.candidates.push(row);
    }
  }
  for(const d of days){ranks(d.pool);delete d.pool}
  return days;
}
function referenceCheck(days){
  const d=days.find(x=>x.d===referenceDay);
  if(!d)return null;
  const matches=d.candidates.filter(x=>x.signals[1].match).map(x=>x.s);
  const hits=reference.filter(s=>matches.includes(s));
  const report={date:d.d,eligible:d.eligible,reference:reference.length,matched:hits.length,
    total:matches.length,additional:matches.length-hits.length,aplltd:matches.includes('APLLTD')};
  console.log('3 Patti reference check',JSON.stringify(report));
  for(const s of [...reference,'APLLTD']){
    const r=d.candidates.find(x=>x.s===s)?.signals[1];
    console.log('Reference check',s,!r?'Missing continuous history or no qualifying rally at 60%':
      r.match?'matched':r.checks.map((ok,i)=>ok?'':['pause','EMA','RSI','volume','pivot'][i]).filter(Boolean).join(','));
  }
  return report;
}
function outcome(row,dates,idx,h,signal){
  if(idx+h>=dates.length)return 'pending';
  const {a,k}=row;
  const entry=a[k+1]?.[1];
  let high=entry,low=entry,cross=0,failed=false;
  const level=Math.max(signal.high,signal.pauseHigh);
  for(let n=1;n<=h;n++){
    const b=a[k+n];
    if(b?.[0]!==dates[idx+n]||!P.valid(b)||((n===1||n===h)&&b[2]===b[3]))return 'missing';
    high=Math.max(high,b[2]);low=Math.min(low,b[3]);
    if(!cross&&b[4]>level)cross=n;
    if(cross&&n<=cross+5&&b[4]<level)failed=true;
  }
  return {net:100*(a[k+h][4]/entry-1)-fee,mfe:100*(high/entry-1),mae:100*(low/entry-1),
    confirmed:cross>0&&cross+5<=h,failed};
}
function summarize(points,dates,h){
  const days=new Set();
  let n=0,missing=0,pending=0,overlap=0,wins=0,net=0,mfe=0,mae=0,breaks=0,failures=0;
  const reached=targets.map(()=>0),next=new Map();
  for(const p of points){
    // Decline repeats until the planned exit, even if the eventual quote is missing.
    if((next.get(p.row.s)??0)>p.idx){overlap++;continue}
    next.set(p.row.s,p.idx+h);
    const o=outcome(p.row,dates,p.idx,h,p.signal);
    if(o==='pending'){pending++;continue}
    if(o==='missing'){missing++;continue}
    days.add(p.idx);n++;wins+=+(o.net>0);net+=o.net;mfe+=o.mfe;mae+=o.mae;
    if(o.confirmed){breaks++;failures+=+o.failed}
    targets.forEach((v,i)=>{if(o.mfe+1e-8>=v)reached[i]++});
  }
  return {h,n,days:days.size,missing,pending,overlap,win:rate(wins,n),net:round(net/n),mfe:round(mfe/n),mae:round(mae/n),
    hits:reached.map(v=>rate(v,n)),breaks,failures,failed:rate(failures,breaks)};
}
function build(segments,dates,regimes,classification=()=>null){
  const days=select(segments,dates,regimes);
  const coverage=Math.min(...days.map(d=>d.eligible));
  const buckets={base:[],pro:[],dry40:[],dry60:[]};
  const groups={regime:new Map(),rs:new Map(),sector:new Map(),cap:new Map()};
  function add(group,key,p){
    const g=groups[group];
    if(!g.has(key))g.set(key,[]);
    g.get(key).push(p);
  }
  for(const {idx,d,state,candidates} of days){
    for(const row of candidates){
      const [strict,base,loose]=row.signals;
      if(strict.match)buckets.dry40.push({row,idx,signal:strict});
      if(loose.match)buckets.dry60.push({row,idx,signal:loose});
      if(!base.match)continue;
      const p={row,idx,signal:base};
      buckets.base.push(p);
      if(!P.proFailures({...base,rs:row.rs},P.defaults).length)buckets.pro.push(p);
      add('regime',state,p);
      add('rs',row.rs==null?'Unknown':row.rs>=90?'90–99':row.rs>=80?'80–89':'1–79',p);
      // Reject present-day classifications, even if a current symbol exists.
      const c=classification(row.s,d);
      const known=c&&c.available<=d&&c.through>=d;
      add('sector',known&&c.sector||'Unknown',p);
      add('cap',known&&c.capBand||'Unknown',p);
    }
  }
  const results=Object.fromEntries(Object.entries(buckets).map(([key,items])=>
    [key,horizons.map(h=>summarize(items,dates,h))]));
  // Group the same non-overlapping 20-session base observations.
  const by={},chosen=new Set(),next=new Map();
  for(const p of buckets.base)if((next.get(p.row.s)??0)<=p.idx){chosen.add(p);next.set(p.row.s,p.idx+20)}
  for(const [key,g] of Object.entries(groups)){
    by[key]=[...g].map(([label,items])=>[label,summarize(items.filter(p=>chosen.has(p)),dates,20)]);
  }
  const r={version:1,end:days.at(-1).d,from:days[0].d,days:days.length,fee,coverage,
    comparison:referenceCheck(days),results,by};
  assert(!JSON.stringify(r).includes('"bars"'));
  return r;
}
module.exports={build,select,outcome,summarize,referenceCheck};
