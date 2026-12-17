// Runs inside the existing research controller. Render local facts independently of
// optional network responses and keep third-party sites outside the terminal.
function researchBar(title,sym,business=false){
  const bar=e('div',undefined,'reportRow'),link=e('a',business?'TradingView profile ↗':'TradingView ↗');
  link.href='https://www.tradingview.com/symbols/NSE-'+encodeURIComponent(sym)+'/'+(business?'':'financials-overview/');
  link.target='_blank';link.rel='noopener noreferrer';
  link.setAttribute('aria-label',sym+(business?' company profile':' financials')+' on TradingView, opens in a new tab');
  bar.append(e('b',title),link);
  return bar;
}
function noticeRow(parent,text,action){
  const line=e('div',undefined,'reportNotice');
  line.append(e('span',text));
  if(action){
    const b=e('button','Retry');b.type='button';b.onclick=action;line.append(b);
  }
  parent.append(line);
}
function reportCard(parent,render,title){
  const part=e('div');
  try{render(part)}
  catch{part.replaceChildren();noticeRow(part,title+' unavailable.')}
  if(part.childElementCount)parent.append(part);
}
function reportStamp(record,kind){
  if(!record)return '';
  if(kind==='annual')return Number.isInteger(record.latest)&&Array.isArray(record.rows)&&record.rows.length?String(record.latest):'';
  return /^\d{4}-\d{4}$/.test(record.year)&&Array.isArray(record.items)&&record.items.length?record.year:'';
}
// Each request is bound to its original symbol, tab and mount. A late response
// cannot replace the next company's figures or revive a dismissed tab.
function loadReport(host,sym,kind,render){
  const annual=kind==='annual',section=annual?'finance':'story',map=annual?annualCache:activityCache;
  const name=annual?'Annual statements':'Business profile';
  const key='report:1:'+kind+':'+sym;
  let attempt=0;
  async function refresh(force=false){
    const run=++attempt;
    const active=()=>run===attempt&&selected===sym&&mode==='actual'&&tab===section&&host.isConnected;
    if(!active())return;
    if(force)map.delete(sym);
    host.replaceChildren();
    const body=e('div'),line=e('div');
    line.setAttribute('role','status');
    host.append(body,line);
    const retry=()=>refresh(true);
    let loading=true;
    const pending=setTimeout(()=>{
      if(active()&&loading)noticeRow(line,'Checking '+name.toLowerCase()+'…');
    },400);
    let saved=null;
    function paint(record){
      try{
        const fragment=e('div');
        if(!render(fragment,record)||!fragment.childElementCount)return false;
        body.replaceChildren(fragment);return true;
      }catch{return false}
    }
    const cache=window.autoResearch?.reportCache;
    function showSaved(x){
      if(!active()||!loading||x?.symbol!==sym||!reportStamp(x?.record,kind)||!paint(x.record))return;
      saved=x;
      clearTimeout(pending);
      line.replaceChildren();
      noticeRow(line,'Saved copy · '+x.date+' · Checking for updates…');
    }
    if(cache)cache(key).then(showSaved).catch(()=>{});
    let fresh=null;
    try{fresh=await (annual?annualLoad(sym):activityLoad(sym))}catch{}
    if(!active()){clearTimeout(pending);return}
    if(!fresh&&!saved&&cache){
      try{showSaved(await Promise.race([cache(key),new Promise(ok=>setTimeout(ok,400))]))}catch{}
    }
    loading=false;clearTimeout(pending);
    if(!active())return;
    line.replaceChildren();
    if(reportStamp(fresh,kind)&&reportStamp(fresh,kind)>=reportStamp(saved?.record,kind)&&paint(fresh)){
      const date=new Date(Date.now()+19800000).toISOString().slice(0,10);
      if(cache)cache(key,{symbol:sym,date,record:fresh}).catch(()=>{});
      return;
    }
    if(saved)noticeRow(line,'Saved copy · '+saved.date+' · Refresh unavailable.',retry);
    else noticeRow(line,name+' unavailable for '+sym+'.',retry);
  }
  refresh();
}
function profileReport(overview,sym){
  const company=mcFull.m[sym]?.[0]||referenceMaster[sym]?.name;
  const sector=instrumentMaster[sym]?.industry||window.autoResearch?.sector(sym)||referenceMaster[sym]?.sector;
  const summary=[company,sector].filter(Boolean).join(' · ');
  if(summary)overview.append(e('p',summary,'storyMeta'));
  const mount=e('div');overview.append(mount);
  loadReport(mount,sym,'profile',(parent,record)=>{
    parent.append(e('p',record.year+' · Reported activities','storyMeta'));
    for(const item of record.items)parent.append(e('p',item.description+(item.share?' · '+item.share+'% of turnover':'')));
    const credit=e('p',undefined,'annualCredit');
    for(const [label,url] of [['BRSR dataset',activityRootLink+encodeURIComponent(sym)+'.json'],['CC BY 4.0',annualLicense]]){
      const a=e('a',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';
      credit.append(a,document.createTextNode(' · '));
    }
    credit.append(document.createTextNode('Automatically extracted. Verify the original filing.'));
    parent.append(credit);return true;
  });
}
function companyReports(host,sym){
  const auto=e('div'),native=e('div',undefined,'companyReports');
  host.append(auto,native);
  window.autoResearch?.panel(auto,sym,'finance');
  native.append(researchBar(sym+' financials',sym));
  const q=qRecords.get(sym);
  if(q?.rows?.length){
    if(q.mc)native.append(e('p','MCapital export · '+q.filed,'reportSource'));
    reportCard(native,mount=>qRender(mount,sym),'Quarterly results');
  }
  reportCard(native,mount=>mcSummary(mount,sym),'Key metrics');
  const annual=e('div',undefined,'annualReport');native.append(annual);
  loadReport(annual,sym,'annual',(element,record)=>annualSummary(element,record,false));
  reportCard(native,mount=>mcOwnership(mount,sym),'Shareholding');
  reportCard(native,mount=>mcValuation(mount,sym),'Valuations');
  reportCard(native,mount=>mcStatements(mount,sym),'Reported statements');
  if(!q?.rows?.length)noticeRow(native,'No quarterly figures for '+sym+' in the current dataset.');
}
