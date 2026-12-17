// Local research cache. Network requests for the batch feeds contain no portfolio or watchlist data.
(()=>{
  'use strict';
  const kit=researchFeeds(),feeds={},issues={},labels={industry:'Industry labels',announcements:'Announcements',events:'Board meetings and ex-dates',pledge:'Promoter pledges'};
  const root='https://raw.githubusercontent.com/SandeepMandhan/ekdost-nse-data/';
  const files=Object.keys(kit.specs);
  const today=()=>new Date(Date.now()+19800000).toISOString().slice(0,10);
  let checkTime=0,busy=false,manifest,cache,localOnly=false;
  const cached=async(kind,value)=>{
    try{
      cache??=await new Promise((resolve,reject)=>{
        const req=indexedDB.open('terminal-research-v1:'+location.pathname,1);
        req.onupgradeneeded=()=>req.result.createObjectStore('datasets');req.onsuccess=()=>resolve(req.result);req.onerror=reject;
      });
      return await new Promise((resolve,reject)=>{
        const tx=cache.transaction('datasets',value?'readwrite':'readonly'),store=tx.objectStore('datasets');
        const req=value?store.put(value,kind):store.get(kind);
        tx.oncomplete=()=>resolve(req.result);tx.onabort=reject;
      });
    }catch{localOnly=true}
  };
  const row=(kind,symbol)=>feeds[kind]?.bySymbol.get(symbol)||[];
  const json=async url=>{
    const r=await fetch(url,{cache:'no-cache',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(11000)});
    if(!r.ok)throw Error('HTTP '+r.status);
    return r.json();
  };
  function stale(d){return !d||Date.parse(today())-Date.parse(d.slice(0,10))>3*86400000}
  function apply(kind,f){
    feeds[kind]=f;
    if(kind==='industry'&&mode==='actual'&&metrics.length){
      // A manual mapping has priority. Preserve the original screener's sector filters.
      window.marketStudies?.market();
    }
  }
  async function loadBatch(kind,version,proof,updated){
    const url=root+version+'/'+kit.specs[kind][0];
    const r=await fetch(url,{cache:'no-cache',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(42000)});
    if(!r.ok)throw Error('HTTP '+r.status);
    const buffer=await r.arrayBuffer();
    if(buffer.byteLength>24000000)throw Error('File too large');
    if(proof){
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),b=>b.toString(16).padStart(2,'0')).join('');
      if(digest!==proof)throw Error('Checksum mismatch');
    }
    const parse=raw=>kit.parse(kind,csvRows(new TextDecoder().decode(raw)),today());
    let parsed;
    if(buffer.byteLength>500000&&typeof Worker!=='undefined'){
      const script=`${researchFeeds.toString()}\n${csvRows.toString()}\nonmessage=e=>{try{const [kind,raw,day]=e.data;postMessage(researchFeeds().parse(kind,csvRows(new TextDecoder().decode(raw)),day))}catch(err){postMessage({error:err.message})}}`;
      const uri=URL.createObjectURL(new Blob([script],{type:'text/javascript'}));
      let w;
      try{
        w=new Worker(uri);
        parsed=await new Promise((resolve,reject)=>{
          w.onmessage=e=>e.data.error?reject(Error(e.data.error)):resolve(e.data);w.onerror=()=>reject(Error('Reader unavailable'));
          w.postMessage([kind,buffer,today()],[buffer]);
        });
      }finally{w?.terminate();URL.revokeObjectURL(uri)}
    }else parsed=parse(buffer);
    return {...parsed,updated,verified:!!proof};
  }
  function paint(){
    if(mode==='actual')for(const node of document.querySelectorAll('[data-live-research]')){
      if(node.dataset.liveResearch===selected)panel(node,selected,node.dataset.scope);
    }
    if($('tp-feed')?.getAttribute('aria-pressed')==='true')window.marketStudies?.render();
  }
  async function refresh(){
    if(busy||document.hidden||mode!=='actual'||Date.now()-checkTime<30*60000)return;
    busy=true;checkTime=Date.now();
    try{
      for(const k of files)if(!feeds[k]){
        const old=await cached(k);
        if(old?.bySymbol instanceof Map&&old.count)apply(k,old);
      }
      paint();
      const [status,info]=await Promise.all([json(root+'main/status.json').catch(()=>null),json('./data/research-health.json').catch(()=>null)]);
      if(info?.schema===2)manifest=info;
      for(const kind of files){
        const meta=manifest?.feeds?.[kind];
        const fresh=kit.updateStamp(status?.updated),pinned=kit.updateStamp(manifest?.updated);
        const candidates=[];
        if(pinned&&meta?.ok&&/^[a-f0-9]{40}$/.test(manifest.revision)&&/^[a-f0-9]{64}$/.test(meta.sha256))
          candidates.push([manifest.revision,meta.sha256,pinned]);
        if(fresh&&status.parts?.[kind]==='ok')candidates.push(['main','',fresh]);
        candidates.sort((a,b)=>b[2].localeCompare(a[2]));
        issues[kind]='Feed unavailable';
        for(const [revision,proof,stamp] of candidates){
          if(feeds[kind]?.updated===stamp&&(!proof||feeds[kind].verified)){delete issues[kind];break}
          try{
            const next=await loadBatch(kind,revision,proof,stamp);
            if(!kit.accept(kind,feeds[kind],next))throw Error('Incomplete or older feed');
            apply(kind,next);await cached(kind,next);delete issues[kind];break;
          }catch(e){issues[kind]=e.message}
        }
        paint();
      }
    }finally{busy=false;paint()}
  }
  const showDate=k=>feeds[k]?.updated||'Unavailable';
  const notice=k=>issues[k]?' · Check source':stale(feeds[k]?.updated)?' · Older source':'';
  function panel(node,sym,scope='finance'){
    node.dataset.liveResearch=sym;node.dataset.scope=scope;node.className='liveResearch sw';
    const events=row('events',sym).filter(x=>x.date>=today()),posts=row('announcements',sym),pledge=row('pledge',sym)[0];
    const details=(r,full)=>`<div class="feedLine"><time>${esc(r.date)}</time> <b>${esc(r.subject)}</b> ${r.link?`<a href="${esc(r.link)}" target="_blank" rel="noopener noreferrer">NSE ↗</a>`:''}${full&&r.text?`<p>${esc(r.text)}</p>`:''}</div>`;
    const earnings=posts.filter(x=>/financial results|earnings|concall|analyst|presentation|transcript/i.test(x.subject+' '+x.text));
    const list=scope==='story'?posts:earnings;
    const state=busy?'Checking feeds…':!feeds.announcements?'Announcements unavailable':showDate('announcements')+notice('announcements');
    const val=n=>finite(n)?fmt(n,2)+'%':'—';
    node.innerHTML=`<div class="sw-row sw-between"><b class="sw-kicker">Automatic research</b><button class="sw-link" data-health>Data health</button></div>
      <small>NSE via EkDost · ${esc(state)}</small>
      ${events.length?`<h4>Upcoming · ${esc(showDate('events')+notice('events'))}</h4>${events.slice(0,3).map(r=>details(r,true)).join('')}`:''}
      ${pledge&&scope==='finance'?`<p>Promoter holding ${val(pledge.promoter)} · Pledged share of promoter stake ${val(pledge.pledged)}<br><small>Reported ${esc(pledge.date)}${esc(notice('pledge'))}</small></p>`:''}
      <h4>${scope==='story'?'Recent announcements':'Results and investor updates'}</h4>
      ${list.length?list.slice(0,2).map(r=>details(r,scope==='story')).join(''):`<p>${feeds.announcements?'No matching item in the loaded window.':'No verified feed in this browser yet.'}</p>`}
      ${list.length>2?`<details><summary>More updates (${list.length-2})</summary>${list.slice(2,32).map(r=>details(r,true)).join('')}</details>`:''}
      <p><a href="https://www.nseindia.com/companies-listing/corporate-filings-announcements?symbol=${encodeURIComponent(sym)}" target="_blank" rel="noopener noreferrer">Exchange filings ↗</a></p>`;
    node.querySelector('[data-health]').onclick=()=>window.marketStudies.open('feed');
  }
  function health(host){
    const {source,latest}=window.swingUI.session;
    const state=mode==='demo'?'Demo · enable Sync once for personal EOD prices':Swing.fresh(latest)||'Last completed session loaded';
    const line=(label,info,when)=>`<div class="dataRow"><b>${esc(label)}</b><span>${esc(info)}</span><small>${esc(when)}</small></div>`;
    host.innerHTML=`<div class="sw-call"><b>${esc(state)}</b><p>${esc(source)} · ${esc(latest||'No date')} · ${metrics.length} histories · ${metrics.filter(x=>x.unverifiedBridge).length} flagged</p></div>
      <div class="sw-row sw-between"><h3>Automatic research</h3><em>${busy?'Refreshing…':checkTime?'Checked '+new Date(checkTime).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata'})+' IST':'Starts in actual mode'}</em></div>
      ${files.map(k=>{
        const a=feeds[k],info=a?`${a.count.toLocaleString('en-IN')} rows · ${a.verified?'Checksum matched':'Schema checked'}${notice(k)}`:mode==='demo'?'Demo':busy?'Checking…':'Unavailable';
        const dates=a?'Source run '+a.updated+(a.latest?' · '+(k==='events'?'Furthest event ':'Newest item ')+a.latest:''):'';
        return line(labels[k],info,(issues[k]?issues[k]+(a?' · Retained cache · ':''):'')+dates);
      }).join('')}
      ${line('Financials','Quarterly and annual reports','Dated figures appear in Research. TradingView opens separately.')}
      ${line('Annual statements and activities','Phddata · where covered','Fetched by symbol. The fiscal year is shown on each record.')}
      ${line('MCapital tables and notes','Dated reference only','Original export dates apply. Excluded from the automatic price studies.')}
      <p>Research checks every 30 minutes while the terminal is visible in actual mode. The source publishes on its own schedule. ${localOnly?'Storage is unavailable. Data may last only for this session.':''}</p>
      <p>Announcements, dates, sectors and pledges use the <a href="https://github.com/SandeepMandhan/ekdost-nse-data" target="_blank" rel="noopener noreferrer">EkDost mirror ↗</a>. Confirm changes against the exchange filings. The scheduled build checks file integrity and never receives browser records.</p>`;
  }
  window.autoResearch={panel,health,refresh,sector:s=>row('industry',s)[0]?.name,
    reportCache:(key,value)=>key.startsWith('report:1:')?cached(key,value):Promise.resolve()};
  addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);setInterval(refresh,300000);
  setTimeout(refresh,500);
})();
