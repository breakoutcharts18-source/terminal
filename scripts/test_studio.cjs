'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const kit=require('./daily.js'),Swing=require('./swing_engine.js');
const d='2026-12-11',target='2026-12-16';
assert.deepEqual(kit.days(d,target,Swing.session),['2026-12-14','2026-12-15','2026-12-16']);
const dayBars=day=>Array.from({length:1100},(_,i)=>({symbol:'SIM'+i,series:'EQ',date:day,open:100,high:110,low:92,close:100,volume:2200000,prev_close:100}));
const header='SYMBOL, SERIES, DATE1, PREV_CLOSE, OPEN_PRICE, HIGH_PRICE, LOW_PRICE, LAST_PRICE, CLOSE_PRICE, AVG_PRICE, TTL_TRD_QNTY';
const file=day=>[header,...dayBars(day).map(x=>[x.symbol,'EQ',day.slice(8)+'-Dec-2026',100,100,110,92,99,100,104,2200000].join(', '))].join('\n');
assert.equal(kit.parse(kit.csv(file(target),target).rows,target).size,1100);
assert.throws(()=>kit.csv(file(target),d),/date mismatch/);
assert.throws(()=>kit.parse(dayBars(d),target),/date/);
assert.throws(()=>kit.parse(dayBars(d).slice(0,500),d),/coverage/);
assert.throws(()=>kit.parse(dayBars(d).concat(dayBars(d)),d),/Duplicate/);
const saved=Object.fromEntries(dayBars(d).map(({symbol})=>[symbol,[[d,100,110,92,100,2200000]]]));
const copy=structuredClone(saved);
const flags={};
const wrong=dayBars(target);wrong[0].prev_close=12;
kit.append(copy,d,kit.parse(wrong,target),flags);
assert(flags.SIM0);assert.equal(copy.SIM0.at(-1)[0],d);
const noMatch=dayBars(d).map(x=>({...x,open:98}));
assert.throws(()=>kit.align(saved,d,kit.parse(noMatch,d),{}),/Legacy/);
assert.throws(()=>kit.restore([],{days:[target],baseDate:d},new Map()),/missing/);
const page=fs.readFileSync(process.argv[2],'utf8');
const actor=page.slice(page.indexOf('function workerMain(){'),page.indexOf('async function sync(manual=false,rebuild=false)'));
assert(actor.includes('fetchDaily')&&!actor.includes('catchUp('));
async function run(out,base,hashes={},broken=false){
  let result,historyRequests=0,network=0;
  const context={AbortSignal,TextEncoder,URL,crypto:globalThis.crypto,Date,setTimeout,console,
    self:{postMessage:v=>{if(!v.status)result=v}},
    fetch:async uri=>{
      network++;
      if(uri.includes('parquet')){historyRequests++;throw Error('Full refresh')}
      if(!uri.includes('githubusercontent'))return {ok:false,status:403};
      const day='2026-12-'+uri.match(/full_(\d\d)/)[1];
      return {ok:true,text:async()=>broken&&day==='2026-12-15'?'bad data':file(day)};
    }};
  vm.runInNewContext(fs.readFileSync('scripts/daily.js','utf8')+'\n'+actor+';workerMain()',context);
  await context.self.onmessage({data:{incremental:{out:structuredClone(out),base,issues:{}},options:{
    legacy:base===d,page:'https://example.org/terminal/',proof:hashes,target,floor:'2025-12-16',calendar:kit.days(base,target,Swing.session)}}});
  assert.equal(historyRequests,0);
  return {result,network};
}
async function checks(){
  const hash=await kit.digest(kit.csv(file(target),target).canonical);
  const {result}=await run(saved,d,{[target]:hash});
  assert(!result.error,result.error);assert(result.checked);assert.equal(result.snapshots.length,3);
  assert.equal(result.latestProvider,'EkDost mirror');
  const blocks=new Map(result.snapshots.map(b=>['session:'+b.date,b]));
  const reloaded=kit.restore(Object.entries(structuredClone(saved)).map(([symbol,rows])=>({symbol,rows})),{days:result.snapshots.map(x=>x.date),latest:target,baseDate:d},blocks);
  assert.equal(reloaded.SIM0.length,4);
  assert.equal((await run(reloaded,target)).network,0);
  assert.match((await run(saved,d,{},true)).result.error,/No validated session/);
  assert.match((await run(saved,d,{[target]:'bad'})).result.error,/fingerprint/);
  assert.equal(saved.SIM0.length,1);
  console.log('Incremental cache migration, daily fallback, integrity, restore and no-op sync passed.');
}
checks().catch(e=>{console.error(e);process.exitCode=1});
