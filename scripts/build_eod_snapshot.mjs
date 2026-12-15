#!/usr/bin/env node
// Offline builder. No upstream requests or publication. Input must be authorised.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
const digest = x => crypto.createHash('sha256').update(x).digest('hex');
const iso = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10) === d;
const indiaToday = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kolkata'}).format(new Date());
function check(ok,msg){if(!ok)throw Error(msg)}
function readJSON(p){return JSON.parse(fs.readFileSync(p,'utf8'))}
function writeJSON(p,v){fs.writeFileSync(p,JSON.stringify(v)+'\n',{flag:'wx'})}
function metricsEngine(html,input){
  // Reuse the exact current radar formulas and cross-sectional rankings.
  // Fail closed if the HTML changes instead of silently drifting.
  const start=html.indexOf('function calc(symbol,a){');
  const end=html.indexOf('const good=pool.filter(x=>x.quality),breadth=',start);
  check(start>=0&&end>start,'Radar extraction anchors changed');
  const code=html.slice(start,end)+'return metrics;}';
  const context=vm.createContext({
    data:input.symbols,metadata:{bridgeIssues:input.historyIssues||{}},
    mode:'actual',referenceMaster:input.referenceMaster||{},instrumentMaster:input.instrumentMaster||{},
    metrics:[],rankUniverse:0,mean:a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:NaN,
    last:a=>a[a.length-1],finite:Number.isFinite
  });
  const rows=vm.runInContext(code+'\nscan()',context,{timeout:60000});
  check(Array.isArray(rows)&&rows.length===Object.keys(input.symbols).length,'Incomplete metrics');
  return {rows,rankUniverse:context.rankUniverse,engineHash:digest(code)};
}
function validate(input,minSymbols,previous){
  check(input&&input.schema===1,'Unsupported input schema');
  check(typeof input.source==='string'&&input.source.trim().length>0&&input.source.length<=200,'Missing provider');
  check(input.adjusted===true,'Only corporate-action-adjusted history accepted');
  check(iso(input.latest)&&input.latest<=indiaToday(),'Invalid trading date');
  check(input.symbols&&typeof input.symbols==='object'&&!Array.isArray(input.symbols),'Invalid symbols');
  const entries=Object.entries(input.symbols);
  check(Number.isSafeInteger(minSymbols)&&minSymbols>0&&entries.length>=minSymbols,'Insufficient universe coverage');
  if(previous){
    check(previous.source===input.source,'Provider changed; explicit migration required');
    check(input.latest>=previous.latest,'Older snapshot rejected');
    check(entries.length>=Math.ceil(previous.symbolCount*.95),'Universe coverage dropped by more than 5%');
  }
  let current=0;
  for(const [symbol,rows] of entries){
    check(/^[A-Z0-9&_.-]{1,40}$/.test(symbol)&&Array.isArray(rows)&&rows.length>0,'Invalid symbol/history: '+symbol);
    let prior='';
    for(const row of rows){
      check(Array.isArray(row)&&row.length===6&&iso(row[0])&&row[0]>prior&&row[0]<=input.latest,'Invalid/duplicate/unsorted date: '+symbol);
      const [d,o,h,l,c,v]=row;
      check([o,h,l,c,v].every(Number.isFinite)&&o>0&&h>0&&l>0&&c>0&&v>=0&&l<=Math.min(o,c)&&h>=Math.max(o,c)&&l<=h,'Invalid OHLCV: '+symbol);
      prior=d;
    }
    if(prior===input.latest)current++;
  }
  check(current>=Math.ceil(entries.length*.90),'Latest-session coverage below 90%');
  if(previous)check(current>=Math.ceil(previous.currentCount*.95),'Current-session coverage collapsed');
  return {symbolCount:entries.length,currentCount:current};
}
function build(html,input,out,minSymbols=1000){
  fs.mkdirSync(out,{recursive:true});
  const manifestFile=path.join(out,'manifest.json');
  const previous=fs.existsSync(manifestFile)?readJSON(manifestFile):null;
  const counts=validate(input,minSymbols,previous);
  const {rows,rankUniverse,engineHash}=metricsEngine(html,input);
  const id=digest(JSON.stringify({input,engineHash})).slice(0,24);
  const versions=path.join(out,'versions');
  fs.mkdirSync(versions,{recursive:true});
  const final=path.join(versions,id), temp=fs.mkdtempSync(path.join(versions,'.staging-'));
  const manifest={schema:1,version:id,source:input.source,latest:input.latest,adjusted:true,
    ...counts,rankUniverse,engineHash,radar:'versions/'+id+'/radar.json',charts:'versions/'+id+'/charts/'};
  try{
    const charts=path.join(temp,'charts');fs.mkdirSync(charts);
    for(const [s,history] of Object.entries(input.symbols)){
      writeJSON(path.join(charts,encodeURIComponent(s)+'.json'),{schema:1,symbol:s,version:id,rows:history});
    }
    writeJSON(path.join(temp,'radar.json'),{schema:1,version:id,latest:input.latest,source:input.source,rows});
    if(fs.existsSync(final)){
      check(fs.readFileSync(path.join(final,'radar.json'),'utf8')===fs.readFileSync(path.join(temp,'radar.json'),'utf8'),'Existing snapshot conflict');
    }else fs.renameSync(temp,final);
    const next=manifestFile+'.'+crypto.randomBytes(8).toString('hex')+'.tmp';
    try{writeJSON(next,manifest);fs.renameSync(next,manifestFile)}finally{fs.rmSync(next,{force:true})}
    return manifest;
  }finally{fs.rmSync(temp,{recursive:true,force:true})}
}
function selfTest(html){
  const out=fs.mkdtempSync(path.join(process.env.RUNNER_TEMP||'/tmp','radar-test-'));
  try{
    const latest=indiaToday(),d=new Date(latest+'T00:00:00Z'),dates=[];
    while(dates.length<300){if(d.getUTCDay()!==0&&d.getUTCDay()!==6)dates.unshift(d.toISOString().slice(0,10));d.setUTCDate(d.getUTCDate()-1)}
    const make=(growth)=>dates.map((date,i)=>{const c=100+i*growth;return [date,c,c+1,c-1,c,1000000]});
    const input={schema:1,source:'Synthetic fixture (not market data)',latest:dates.at(-1),adjusted:true,symbols:{TESTA:make(.1),TESTB:make(.25)}};
    const first=build(html,input,out,2);
    const radar=readJSON(path.join(out,first.radar));
    assert.equal(radar.rows.length,2);assert.equal(radar.rows[0].n,300);assert.equal(radar.rows[0].rs,1);assert.equal(radar.rows[1].rs,99);
    assert.equal(readJSON(path.join(out,first.charts,'TESTA.json')).rows.length,300);
    assert.equal(build(html,input,out,2).version,first.version);
    const before=fs.readFileSync(path.join(out,'manifest.json'),'utf8');
    assert.throws(()=>build(html,{...input,adjusted:false},out,2),/adjusted/);
    assert.throws(()=>build(html,{...input,latest:'2000-01-01'},out,2),/Older/);
    assert.throws(()=>build(html,{...input,symbols:{TESTA:input.symbols.TESTA}},out,2),/coverage/);
    const bad=structuredClone(input);bad.symbols.TESTA[0][2]=1;
    assert.throws(()=>build(html,bad,out,2),/OHLCV/);
    assert.equal(fs.readFileSync(path.join(out,'manifest.json'),'utf8'),before);
    console.log('PASS: server metrics, chart sharding, idempotence, stale and invalid input rejection, last-good manifest');
  }finally{fs.rmSync(out,{recursive:true,force:true})}
}
const args=process.argv.slice(2);
const html=fs.readFileSync(args[0]||'index.html','utf8');
if(args[1]==='--self-test')selfTest(html);
else{
  check(args.length>=3,'Usage: node scripts/build_eod_snapshot.mjs index.html authorised-input.json private-output [minSymbols]');
  const result=build(html,readJSON(args[1]),args[2],args[3]===undefined?1000:Number(args[3]));
  console.log(JSON.stringify(result,null,2));
}
