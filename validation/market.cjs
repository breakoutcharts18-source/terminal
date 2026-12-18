// Read only. Rebuild locally from a pinned NSE mirror. No individual prices or
// securities go to the Pages site. The checkout is data only, never executed.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const kit=require('../scripts/daily.js'),radar=require('../scripts/daily_radar.js');
const {studyTape}=require('../scripts/insights.js');
const repo=process.argv[2];
const rows=new Map(),episodes=[],splits=new Set();
for(const line of fs.readFileSync(path.join(repo,'meta/corpactions.csv'),'utf8').split(/\r?\n/).slice(1)){
  const [s,d]=line.split(',');if(s&&d)splits.add(s+'/'+d);
}
const available=fs.readdirSync(path.join(repo,'bhav')).flatMap(name=>{
  const m=/^sec_bhavdata_full_(\d\d)(\d\d)(\d{4})\.csv$/.exec(name);
  return m?[{name,d:m[3]+'-'+m[2]+'-'+m[1]}]:[];
}).filter(x=>x.d<='2026-12-17').sort((a,b)=>a.d.localeCompare(b.d));
// The mirror omits the Sunday budget session. Check the complete 2026
// calendar before choosing 405 sessions and require both prior-close links.
const {session}=require('../scripts/swing_engine.js');
const {execFileSync}=require('node:child_process');
for(let time=Date.parse('2026-01-01');time<=Date.parse('2026-12-17');time+=86400000){
  const d=new Date(time).toISOString().slice(0,10);
  if(!session(d)||available.some(f=>f.d===d))continue;
  const name=kit.file(d);
  let raw;
  for(const host of ['nsearchives.nseindia.com','archives.nseindia.com','nsearchives.nseindia.in']){
    try{
      const url='https://'+host+'/products/content/'+name;
      const text=execFileSync('curl',['--http1.1','--fail','--silent','--show-error','--proto','=https',
        '--max-time','15','--max-filesize','3000000','--header','Accept: text/csv',url],
        {encoding:'utf8',maxBuffer:3000000});
      kit.parse(kit.csv(text,d).rows,d);
      raw=text;
      console.log('Validated source',host);
      break;
    }catch(e){console.log('Archive unavailable',host,e.status||'invalid response')}
  }
  assert(raw,'No dated NSE input for '+d);
  const {rows:parsed,canonical}=kit.csv(raw,d);
  const fingerprint=require('node:crypto').createHash('sha256').update(canonical).digest('hex');
  console.log('NSE addition',d,kit.parse(parsed,d).size,fingerprint);
  available.push({d,name,raw});
}
const files=available.sort((a,b)=>a.d.localeCompare(b.d)).slice(-405);
assert.equal(files.length,405);
let resets=0,seen=0,previous='';
const causes={},segments=[],strict=new Map();
function stop(x){if(x?.bars.length>=50)segments.push(x)}
function finish(x){if(x?.bars.length>=50)episodes.push(x)}
for(const {d,name,raw} of files){
  const day=kit.parse(kit.csv(raw||fs.readFileSync(path.join(repo,'bhav',name),'utf8'),d).rows,d);
  if(previous){
    let overlap=0,consistent=0;
    for(const [s,{prev}] of day){
      const last=rows.get(s)?.bars.at(-1);
      if(last?.[0]!==previous)continue;
      overlap++;consistent+=+(Math.abs(prev-last[4])<=Math.max(.011,last[4]*.00005));
    }
    if(raw||previous==='2026-02-01'||consistent<overlap*.98)console.log('BRIDGE',previous,d,consistent,overlap);
    assert(overlap>=1000&&consistent>=overlap*.9,'Unreconciled session '+d);
  }
  for(const [s,{row,prev}] of day){
    if(/ETF|BEES|REIT|INVIT|GILT|LIQUID|LOWVOL|^NIFTY|^BANKNIFTY|^FINNIFTY|^MIDCPNIFTY|^SENSEX/i.test(s))continue;
    let x=rows.get(s);
    const last=x?.bars.at(-1)?.[4];
    // Stop at a split, bonus, suspect prior-close bridge or extreme gap.
    // Preserve older observations. Never join prices across the break.
    const reason=!x?'':splits.has(s+'/'+d)?'action':!(prev>0)?'missing':
      Math.abs(prev/last-1)>.01?(x.bars.at(-1)[0]===previous?'mismatch':'gap'):
      Math.abs(row[1]/last-1)>.35?'jump':'';
    let y=strict.get(s);
    if(y&&(reason||y.bars.at(-1)[0]!==previous||Math.abs(prev-last)>Math.max(.011,last*.00005))){
      stop(y);y=null;
    }
    if(!y){y={s,bars:[]};strict.set(s,y)}
    y.bars.push(row);
    if(reason){
      causes[reason]=(causes[reason]||0)+1;
      finish(x);x=null;resets++;
    }
    if(!x){x={s,bars:[]};rows.set(s,x)}
    x.bars.push(row);seen++;
  }
  previous=d;
}
for(const x of strict.values())stop(x);
for(const x of rows.values())finish(x);
console.log('RESETS',JSON.stringify(causes));
const end=files.at(-1).d,study=studyTape(episodes,end,false);
const view=radar(episodes,end,study.regimes,false);
assert(view.ranked>100);
console.log('UNIVERSE',JSON.stringify({from:files[0].d,through:end,rows:seen,symbols:rows.size,resets,ranked:view.ranked,start:view.start,split:view.split,fee:view.fee}));
for(const [name,item] of Object.entries(view.panel)){
  for(const phase of ['earlier','later']){
    const {n,days,win,mean,pf,total,dd,failed,crosses,gaps}=item[phase];
    console.log('OUTCOME',name,phase,JSON.stringify({n,days,win,mean,pf,total,dd,failed,crosses,gaps},
      (k,v)=>typeof v==='number'?+v.toFixed(3):v));
  }
}

const clean=radar(segments,end,studyTape(segments,end,false).regimes,false);
console.log('STRICT ranks',clean.ranked);
for(const [name,v] of Object.entries(clean.panel)){
  const {n,days,win,mean,pf,total,dd,gaps}=v.later;
  console.log('STRICT',name,JSON.stringify({n,days,win,mean,pf,total,dd,gaps},
    (k,v)=>typeof v==='number'?+v.toFixed(3):v));
}
