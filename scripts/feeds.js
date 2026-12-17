// Match the validated public feed schema. Ignore unknown instruments and non-exchange links.
function researchFeeds(){
  const specs={
    industry:['meta/industry.csv','symbol,industry',300],
    events:['events/events.csv','date,symbol,kind,text',1],
    pledge:['pledge/pledge.csv','symbol,date,promoter_pct,pledged_pct_of_promoter,pledged_pct_of_total',300],
    announcements:['announcements/ann.csv','date,symbol,subject,text,link',500]
  };
  const validDate=d=>/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
  const clean=v=>String(v||'').trim().replace(/\s+/g,' ').slice(0,320);
  function exchange(link){
    try{
      const url=new URL(link);
      if(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&
         /^(?:nsearchives\.|archives\.|www\.)?nseindia\.(com|in)$/.test(url.hostname))return url.href;
    }catch{}
    return '';
  }
  function parse(kind,rows,today,min=specs[kind][2]){
    const header=rows.shift();
    if(!header||header.join(',')!==specs[kind][1])throw Error('Invalid columns');
    let latest='',count=0;
    const bySymbol=new Map(),seen=new Set();
    for(const fields of rows){
      if(fields.length!==header.length)continue;
      const symbol=fields[header.indexOf('symbol')].trim();
      if(!/^[A-Z0-9&_.-]{1,40}$/.test(symbol)||['.','..','__PROTO__','CONSTRUCTOR','PROTOTYPE'].includes(symbol))continue;
      const date=kind==='industry'?'':fields[header.indexOf('date')].trim();
      if(kind!=='industry'&&(!validDate(date)||kind!=='events'&&date>today))continue;
      let row;
      if(kind==='industry'){
        if(!clean(fields[1]))continue;
        row={name:clean(fields[1]).slice(0,100)};
      }else if(kind==='pledge'){
        const pct=s=>s?.trim()!==''&&+s>=0&&+s<=100?+s:null;
        row={date,promoter:pct(fields[2]),pledged:pct(fields[3]),total:pct(fields[4])};
        if(row.pledged===null&&row.total===null)continue;
      }else if(kind==='events'){
        if(!['board','ex'].includes(fields[2])||!clean(fields[3]))continue;
        row={date,subject:fields[2]==='board'?'Board meeting':'Ex-date',text:clean(fields[3])};
      }else{
        if(!clean(fields[2])&&!clean(fields[3]))continue;
        row={date,subject:clean(fields[2])||'Filing',text:clean(fields[3]),link:exchange(fields[4])};
      }
      const key=symbol+'|'+JSON.stringify(row);
      if(seen.has(key))continue;
      seen.add(key);
      if(!bySymbol.has(symbol))bySymbol.set(symbol,[]);
      bySymbol.get(symbol).push(row);
      if(date>latest)latest=date;
      count++;
    }
    if(count<min)throw Error('Coverage too small');
    for(const a of bySymbol.values())if(kind!=='industry')a.sort((x,y)=>kind==='events'?x.date.localeCompare(y.date):y.date.localeCompare(x.date));
    return {bySymbol,latest,count};
  }
  function updateStamp(v){
    if(!/^\d{4}-\d\d-\d\d \d\d:\d\d IST$/.test(v)||!validDate(v.slice(0,10)))return '';
    const t=Date.parse(v.slice(0,16).replace(' ','T')+':00+05:30');
    return Number.isFinite(t)&&t<Date.now()+900000?v:'';
  }
  function accept(kind,old,next){
    if(!next?.count||!next.updated||!(next.bySymbol instanceof Map))return false;
    if(!old)return true;
    if(next.updated<old.updated)return false;
    if(kind!=='events'&&(next.latest<old.latest||next.count<old.count*.6))return false;
    return true;
  }
  return {specs,parse,exchange,accept,updateStamp,validDate};
}
if(typeof module!=='undefined')module.exports=researchFeeds();
