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
const files=fs.readdirSync(path.join(repo,'bhav')).flatMap(name=>{
  const m=/^sec_bhavdata_full_(\d\d)(\d\d)(\d{4})\.csv$/.exec(name);
  return m?[{name,d:m[3]+'-'+m[2]+'-'+m[1]}]:[];
}).filter(x=>x.d<='2026-12-17').sort((a,b)=>a.d.localeCompare(b.d)).slice(-405);
assert.equal(files.length,405);
let resets=0,seen=0;
function finish(x){if(x?.bars.length>=50)episodes.push(x)}
for(const {d,name} of files){
  const day=kit.parse(kit.csv(fs.readFileSync(path.join(repo,'bhav',name),'utf8'),d).rows,d);
  for(const [s,{row,prev}] of day){
    if(/ETF|BEES|REIT|INVIT|GILT|LIQUID|LOWVOL|^NIFTY|^BANKNIFTY|^FINNIFTY|^MIDCPNIFTY|^SENSEX/i.test(s))continue;
    let x=rows.get(s);
    const last=x?.bars.at(-1)?.[4];
    // Stop at a split, bonus, suspect prior-close bridge or extreme gap.
    // Preserve older observations. Never join prices across the break.
    if(x&&(splits.has(s+'/'+d)||!(prev>0)||Math.abs(prev/last-1)>.01||Math.abs(row[1]/last-1)>.35)){
      finish(x);x=null;resets++;
    }
    if(!x){x={s,bars:[]};rows.set(s,x)}
    x.bars.push(row);seen++;
  }
}
for(const x of rows.values())finish(x);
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
