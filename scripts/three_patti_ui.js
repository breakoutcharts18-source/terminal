// Current EOD setups and the independent historical report share only the rule definitions.
(()=>{
  'use strict';
  const P=ThreePatti,keys=Object.keys(P.names),isScan=k=>k==='patti'||k==='pattiPro';
  const setting='breakouts-patti-pro-v1:'+location.pathname;
  let pro=P.defaults;
  try{const v=JSON.parse(localStorage.getItem(setting));if(v&&typeof v==='object')pro=P.rules(v)}catch{}
  const fmtN=(n,places=1,suffix='')=>finite(n)?fmt(n,places)+suffix:'—';
  const pct=(n,d=1)=>fmtN(n,d,'%'),price=v=>finite(v)?'₹'+fmt(v,2):'—';
  const modeKey=()=>window.marketStudies?.pattiReview||
    (!window.marketStudies?.browsing&&$('swingPanel').hidden?$('setup').value:'');
  const isPaused=()=>mode==='actual'&&(!day||!!Swing.fresh(day)||!!window.swingUI.session.stale);
  let day='',dates=new Map(),sector=new Map(),savedFilters=null,lastSetup=$('setup').value;
  const controls=$('search').closest('.radarControls');
  for(const k of keys)$('setup').add(new Option(P.names[k],k));
  $('swScans').insertAdjacentHTML('afterend','<div id="ppPresets" class="sw" role="group" aria-label="3 Patti setups"></div><div id="ppActions" hidden></div>');
  $('xSnapshot').insertAdjacentHTML('beforebegin','<details id="ppDetail" class="sw" hidden></details>');
  const popup=document.createElement('dialog');
  popup.id='ppDialog';popup.className='sw sw-dialog';popup.setAttribute('aria-labelledby','ppTitle');
  document.body.append(popup);
  const count=k=>isScan(k)?(isPaused()?'—':metrics.filter(x=>x[k]).length):undefined;
  function controlsView(){
    const key=modeKey();
    $('ppPresets').innerHTML=keys.map(k=>`<button type="button" data-pp-preset="${k}" title="${P.names[k]}" aria-pressed="${k===key}">${P.names[k]+(k==='pattiResearch'?' ↗':'')}${isScan(k)?' <b>'+count(k)+'</b>':''}</button>`).join('');
    $('ppActions').hidden=!isScan(key);
    if(isScan(key)){
      $('ppActions').innerHTML=`<button data-pp-open="${key}">Full results ↗</button>${key==='pattiPro'?'<button data-pp-edit>Edit Pro</button>':''}<button data-pp-copy="filtered" ${!filtered.length?'disabled':''}>Copy tickers</button>`;
      $('swHelp').textContent=isPaused()?'Sync the latest completed session.':
        (key==='patti'?'Rally over 5% · 2–5 sessions ago · both volumes below 50%.':'Base scan + '+Object.keys(pro).length+' optional filters.')+
        (watchOnly?' Watchlist only.':'')+($('industryFilter').value?' Sector filter on.':'');
    }
  }
  function market(){
    day=window.swingUI.session.latest;
    const demo=mode==='demo';
    dates=P.priceCalendar(day,Object.values(data),Swing,demo);
    sector=P.sectorRanks(metrics);
    const blocked=isPaused();
    for(const x of metrics){
      x.patti=x.pattiPro=false;x.pp=null;
      if(blocked||x.stale||x.excluded||x.unverifiedBridge||x.date!==day)continue;
      const remote=!demo&&typeof remoteSnapshot!=='undefined'&&remoteSnapshot;
      const v=remote?x.pattiScan:P.latest(data[x.symbol],dates,day);
      if(!v)continue;
      x.pp={...v,rs:x.rs,industryRS:sector.get(x.industry)};
      x.patti=v.match===true;
      x.pattiPro=x.patti&&!P.proFailures(x.pp,pro).length;
    }
    controlsView();
  }
  function detail(x){
    if(!x)return '';
    if(isPaused()||x.stale||x.unverifiedBridge||x.excluded||x.date!==day)
      return '<p>Setup paused. Check the instrument, latest session and continuity flags.</p>';
    const a=data[x.symbol],v=a?.length?P.inspect(P.history(a,dates,day)):x.pp;
    if(!v||v.reason)return '<p>'+esc(v?.reason||'Full chart history is unavailable.')+(v?.bars!=null?' · '+v.bars+' available':'')+'</p>';
    const row={...v,rs:x.rs,industryRS:sector.get(x.industry)},fails=P.proFailures(row,pro);
    const check=(ok,label,text)=>`<div class="ppLine"><b class="${ok?'sw-up':'sw-down'}">${ok?'Pass':'Fail'}</b><span>${label}</span><strong>${text}</strong></div>`;
    const checks=[
      ['Rally and pause',v.date?esc(v.date)+' · +'+pct(v.gain,2)+' · '+v.age+' sessions':'No qualifying candle'],
      ['Close above EMA 10 / 20 / 50 / 200',v.averages.map(n=>fmtN(n,2)).join(' / ')],
      ['RSI 14 ≥ 55',fmtN(v.rsi,0)],['Volume 1D / 9D ≤ 1.5×',fmtN(v.ratio,1,'×')],
      ['Close above prior week pivot',price(v.pivot)]
    ];
    const extra=P.options.filter(([key])=>Object.hasOwn(pro,key)).map(([k,label,n])=>
      check(!fails.includes(k),label+(n==null?'':' '+pro[k]),row[k]==null?'Unavailable':n==null?row[k]?'Yes':'No':fmtN(row[k],2))).join('');
    return `<p>${esc(x.symbol)} · ${esc(v.scan)} · Close ${price(x.close)} · ${mode==='demo'?'Sample data':esc(window.swingUI.session.source)}</p>
      ${checks.map(([label,text],i)=>check(v.checks[i],label,text)).join('')}
      ${v.date?`<p>Rally volume ${fmtN(v.multiple,2,'×')} the prior 20-session average. Previous volume ${pct(v.prev)} and latest ${pct(v.last)} of the rally. Subsequent closes ${price(v.min)}–${price(v.max)} inside ${price(v.open)}–${price(v.cap)}.</p>
      <p>Rally high ${price(v.high)} · Pause range ${pct(v.range)} · Breakout level ${price(Math.max(v.high,v.pauseHigh))}. The daily chart marks the rally in amber and shades the pause.</p>`:''}
      <h4>Pro filters · ${v.match&&!fails.length?'Pass':'No match'}</h4>${extra||'<p>All optional filters are off.</p>'}
      <p>Sector RS ${fmtN(row.industryRS,0)} · 52-week high gap ${pct(v.offHigh)} · Up/down volume ${fmtN(v.ud,2,'×')}. ${x.verified?'':'Instrument type unverified.'}</p>`;
  }
  function stock(){
    const host=$('ppDetail'),x=metrics.find(m=>m.symbol===selected),k=modeKey();
    host.hidden=!x;
    if(!x){host.replaceChildren();return}
    const title=x.patti&&!isPaused()?'♠ 3 Patti · +'+pct(x.pp.gain)+' rally · '+x.pp.age+' sessions · '+pct(x.pp.last)+' volume':'♠ 3 Patti · Check this stock';
    host.innerHTML='<summary>'+title+'</summary><div class="ppCheck">'+(host.open?detail(x):'')+'</div>';
    host.ontoggle=()=>{if(host.open&&host.querySelector('.ppCheck'))host.querySelector('.ppCheck').innerHTML=detail(x)};
    host.classList.toggle('ppSelected',isScan(k)&&x[k]&&!isPaused());
  }
  function highlight(s){
    if(isPaused())return null;
    const x=metrics.find(v=>v.symbol===s);
    return x?.patti&&(isScan(modeKey())||$('ppDetail').open)?x.pp:null;
  }
  $('ppDetail').addEventListener('toggle',()=>draw());
  const oldFilter=filter;
  filter=function(){
    const current=$('setup').value;
    oldFilter();
    if(!isScan(current)&&!isScan(lastSetup)){lastSetup=current;return}
    lastSetup=current;controlsView();
    if(isScan(modeKey())&&!window.marketStudies?.browsing&&!filtered.some(x=>x.symbol===selected))select(filtered[0]?.symbol||'');
    stock();draw();
  };
  function setFilters(k){
    if(isScan(k)){
      if(!savedFilters)savedFilters=Object.fromEntries(['rs','liq','universe'].map(id=>[id,$(id).value]));
      $('rs').value='0';$('liq').value='0';$('universe').value='all';
    }else if(savedFilters){
      for(const [id,v] of Object.entries(savedFilters))$(id).value=v;
      savedFilters=null;
    }
  }
  $('setup').addEventListener('change',()=>{
    const k=$('setup').value;
    if(k==='pattiResearch'){$('setup').value=lastSetup;window.marketStudies.openPatti(k);return}
    setFilters(k);
  },true);
  controls.addEventListener('change',()=>{if(isScan(modeKey()))controlsView()});
  controls.addEventListener('click',e=>{
    if(!e.target.closest('#ppActions,#ppPresets')&&isScan(modeKey()))controlsView();
  });
  for(const id of ['clearPreset','leaderPreset','prePreset'])$(id).addEventListener('click',()=>{savedFilters=null},true);
  $('ppPresets').onclick=e=>{
    const k=e.target.closest('button')?.dataset.ppPreset;
    if(!k)return;
    if(k==='pattiResearch'){window.marketStudies.openPatti(k);return}
    $('setup').value=k;$('setup').dispatchEvent(new Event('change',{bubbles:true}));
    $('list').scrollTop=0;
  };
  function dialog(title,body){
    popup.innerHTML=`<div class="sw-head"><h2 id="ppTitle">${title}</h2><button id="ppClose">Close ×</button></div><div class="sw-main">${body}</div>`;
    $('ppClose').onclick=()=>popup.close();
    if(!popup.open)popup.showModal();
  }
  function edit(filters){
    dialog('♠ 3 Patti Pro',`<p>Keep the base scan and choose extra checks. Missing values fail only the checks you enable.</p>
      <form id="ppRules">${P.options.map(([k,label,v,lo,hi])=>`<div class="ppOption"><label><input type="checkbox" name="${k}" ${Object.hasOwn(filters,k)?'checked':''}>${label}</label>${v==null?'':`<input aria-label="${label}" name="${k}Value" type="number" value="${filters[k]??v}" min="${lo}" max="${hi}" step="any" required>`}</div>`).join('')}
      <details><summary>Indicator definitions</summary><p>Stage 2 uses close above EMA 50 > 150 > 200 and a rising EMA 200 over 20 sessions. Weekly indicators exclude the current week. Up/down volume sums the last 20 sessions. The pause range uses its high and low. Distance to the rally high is absolute. The 52-week high uses 252 sessions. Sector RS ranks median 21-session returns of groups with at least three members.</p></details>
      <div class="sw-row"><button type="button" id="ppNone">Clear</button><button type="button" id="ppDefault">Defaults</button><button type="submit" class="sw-primary">Apply filters</button></div></form>`);
    const form=$('ppRules');
    function update(){
      for(const [k,,n] of P.options)if(n!=null)form.elements[k+'Value'].disabled=!form.elements[k].checked;
    }
    form.onchange=update;update();
    $('ppNone').onclick=()=>edit({});$('ppDefault').onclick=()=>edit(P.defaults);
    form.onsubmit=e=>{
      e.preventDefault();const next={};
      for(const [k,,n] of P.options)if(form.elements[k].checked)next[k]=n==null?true:form.elements[k+'Value'].valueAsNumber;
      pro=P.rules(next);
      try{localStorage.setItem(setting,JSON.stringify(pro))}catch{notice('Pro filters apply for this session only.')}
      popup.close();market();filter();stock();window.marketStudies.render();draw();
    };
  }
  async function copy(button,list){
    const text=list.map(x=>x.symbol).join(',');
    if(!text)return;
    try{
      await navigator.clipboard.writeText(text);button.textContent='Copied '+list.length;
      setTimeout(()=>button.textContent='Copy tickers',1800);
    }catch{
      dialog('Copy tickers','<textarea id="ppText" readonly></textarea>');
      $('ppText').value=text;$('ppText').select();
    }
  }
  let sort='age',reverse=false,group='regime',probe='';
  const ranked=k=>isPaused()?[]:metrics.filter(x=>x[k]).sort((x,y)=>{
    const value=x=>sort==='breakout'?100*(Math.max(x.pp.high,x.pp.pauseHigh)/x.close-1):x.pp[sort]??x[sort];
    const a=value(x),b=value(y);
    const cmp=typeof a==='string'?a.localeCompare(String(b||'')):a-b;
    return a==null&&b!=null?1:b==null&&a!=null?-1:(reverse?-1:1)*cmp||x.symbol.localeCompare(y.symbol);
  });
  function choices(k){
    return `<div class="ppNav" role="group" aria-label="3 Patti">${keys.map(v=>`<button data-radar="${v}" aria-pressed="${v===k}" class="${k===v?'sw-active':''}">${P.names[v]} ${count(v)??''}</button>`).join('')}${k?'<button data-radar="ready">All setups ↗</button>':''}</div>`;
  }
  const table=(cols,rows)=>`<div class="sw-scroll"><table><thead><tr>${cols.map(t=>'<th>'+t+'</th>').join('')}</tr></thead><tbody>${rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`;
  const toggle=(label,k)=>`<button class="sw-link" data-pp-sort="${k}">${label}${sort===k?reverse?' ↓':' ↑':''}</button>`;
  function picks(rows){
    return table([toggle('Stock','symbol'),toggle('Close','close'),toggle('Rally','date'),toggle('Gain','gain'),
      toggle('Vol ×','multiple'),toggle('Days','age'),toggle('Vol T−1','prev'),toggle('Vol T','last'),
      toggle('RSI','rsi'),toggle('RS','rs'),toggle('To break','breakout'),toggle('Sector','industry'),'Checks'],
      rows.map(x=>{
        const p=x.pp;
        return [`<button class="sw-link" data-inspect="${esc(x.symbol)}">${esc(x.symbol)} ↗</button>`,price(x.close),
          esc(p.date.slice(5)),pct(p.gain),fmtN(p.multiple,2,'×'),p.age,pct(p.prev),pct(p.last),p.rsi,x.rs??'—',
          pct(100*(Math.max(p.high,p.pauseHigh)/x.close-1)),esc(x.industry||'—'),`<button data-pp-why="${esc(x.symbol)}" class="sw-link">Why?</button>`];
      }));
  }
  const rate=v=>pct(v,1);
  const signed=v=>finite(v)?`<span class="${v>0?'sw-up':v<0?'sw-down':''}">${v>0?'+':''}${pct(v,2)}</span>`:'—';
  function study(trial){
    const r=trial.value?.patti;
    const refresh=`<button id="ppReload" class="sw-link" ${trial.reading?'disabled':''}>${trial.reading?'Checking…':'Refresh'}</button>`;
    if(!r||r.version!==1||!r.results?.base||!r.by)return `<div class="sw-call">${trial.reading?'Loading exchange history…':'No verified 3 Patti study is available yet.'} ${refresh}</div>`;
    const b=r.results.base,t=r.comparison;
    const compare=[['dry40','Both <40%'],['base','Both <50% · Base'],['dry60','Both <60%'],['pro','Pro · defaults']];
    const tabs={regime:'Market condition',rs:'RS rank',sector:'Sector',cap:'Market cap'};
    const rows=r.by[group]||[];
    return `<div class="sw-row sw-between"><b>${esc(r.from)} – ${esc(r.end)} · ${r.days} sessions</b>${refresh}</div>
      ${trial.err||trial.value.retained||r.retained?'<p class="sw-warning">Last available report. Check the dates before comparing.</p>':''}
      <p>Exchange history · NSE via EkDost · At least ${fmtN(r.coverage,0)} eligible histories per day. Simulated entry at the next open and exit at the specified close. Net returns subtract ${pct(r.fee,2)} per round trip.</p>
      <h3>Base scan · Outcomes per signal</h3>
      ${table(['Hold','Closed','Win','Mean net','Avg best','Avg worst','Pending','Missing','Repeats skipped'],b.map(v=>[v.h+'D',v.n,rate(v.win),signed(v.net),signed(v.mfe),signed(v.mae),v.pending,v.missing,v.overlap]))}
      <h3>Intraday highs reached from the next open</h3>
      ${table(['Hold','+10%','+20%','+30%','+50%','Failed breaks','Failure rate'],b.map(v=>[v.h+'D',...v.hits.map(rate),v.failures+' / '+v.breaks,rate(v.failed)]))}
      <p>Best and worst are average maximum favourable and adverse excursions before costs. A high touching a threshold does not imply a fill.</p>
      <h3>Volume sensitivity and default Pro filters</h3>
      ${table(['Variant','20D count',...b.map(v=>v.h+'D net')],compare.map(([k,name])=>[name,r.results[k][2].n,...r.results[k].map(v=>signed(v.net))]))}
      <p>Both volumes are compared with the same rally. Pro here always uses RS ≥ 80, rally volume ≥ 1.5× and pause range ≤ 6%. Your personal Pro settings only affect the current list.</p>
      <h3>20-session breakdown · Base</h3>
      <div class="sw-row">${Object.entries(tabs).map(([v,title])=>`<button data-pp-group="${v}" aria-pressed="${v===group}" class="${v===group?'sw-active':''}">${title}</button>`).join('')}</div>
      ${rows.some(([label])=>label!=='Unknown')?table(['Group','Closed','Win','Net','Avg best','Avg worst'],rows.map(([label,v])=>[esc(label),v.n,rate(v.win),signed(v.net),signed(v.mfe),signed(v.mae)])):'<p>Historical classifications were unavailable for these signal dates. Current labels are excluded.</p>'}
      ${t?`<details><summary>18 Dec 2026 reference check</summary><p>${t.matched} of ${t.reference} reference names matched, plus ${t.additional} other stocks in ${t.eligible} eligible histories. APLLTD ${t.aplltd?'matched':'did not match'}. This date helped define the rules. It measures agreement only.</p></details>`:''}
      <details><summary>Method and limitations</summary><p>Each signal uses only completed bars. A repeat in the same stock is skipped until the planned exit for each horizon. Different stocks can overlap. These are signal means, without portfolio sizing. Missing or locked entry and exit bars are excluded. An open gap is part of the entry price. Costs assume 0.30% plus 0.05% slippage on each side.</p>
      <p>A breakout closes above the rally and pause highs. A failure closes below that level in the next five sessions. Only first breaks with a full five-session follow-up inside the holding period count. Historical RS uses dated 63, 126 and 252-session returns. Breadth is calculated at the signal close.</p>
      <p>Includes prior trading histories that later end. Series restart at flagged actions and price gaps. Missing delistings, short histories and incomplete corporate actions can bias results. Overlapping periods and repeated checks limit inference. Exploratory historical results only.</p></details>`;
  }
  function page(k,trial){
    const nav=choices(k);
    if(k==='pattiResearch')return `<section class="ppPage">${nav}${study(trial)}</section>`;
    const rows=ranked(k),advanced=k==='pattiPro';
    const filters=P.options.filter(([key])=>Object.hasOwn(pro,key)).map(([key,label,n])=>label+(n==null?'':' '+pro[key])).join(' · ');
    return `<section class="ppPage">${nav}
      <div class="sw-row sw-between"><b>${P.names[k]} · ${isPaused()?'Paused':rows.length+(rows.length===1?' match':' matches')}</b>
      <div class="sw-row">${advanced?'<button data-pp-edit>Edit Pro filters</button>':''}<button data-pp-copy="${k}" ${rows.length?'':'disabled'}>Copy tickers</button></div></div>
      <p>${mode==='demo'?'Sample prices':esc(window.swingUI.session.source)} · ${esc(day||'No session')} · Independent approximation of the daily pattern. ${advanced?esc(filters||'All extra filters off'):'No RS or turnover minimum.'}</p>
      ${isPaused()||mode==='demo'?`<div class="sw-call">${isPaused()?'Current lists paused until '+esc(Swing.expected())+' is loaded.':'These charts use synthetic sample prices. Sync to screen NSE stocks.'} <button id="briefSync">Sync prices</button></div>`:''}
      ${rows.length?picks(rows):isPaused()?'':'<p class="sw-empty">No stocks meet all the rules for this close.</p>'}
      <div class="sw-row ppProbe"><input type="search" id="ppQuery" placeholder="Check a symbol" aria-label="Check a symbol" maxlength="40" value="${esc(probe)}"><button data-pp-check>Check rules</button></div>
      <details><summary>How stocks qualify</summary>
      <p>Find a close more than 5% above the previous close 2–5 sessions ago. The last two volumes must each be below half that rally’s volume. All later closes must stay between its open and 102% of its close. The newest qualifying rally wins.</p>
      <p>Close above EMA 10, 20, 50 and 200 and above the prior week’s (high + low + close) / 3. Wilder RSI 14 rounds to at least 55. Latest volume divided by the nine-session average including today rounds to at most 1.5×. Missing or flagged history pauses that stock.</p>
      <p>Rally dates use month-day. Vol × compares rally volume with the previous 20 sessions. Vol T−1 and T are the previous and latest volumes as a share of the rally. To break measures the gap to the highest high from the rally through the pause. Choose a heading to sort. Click a stock to inspect its chart.</p></details></section>`;
  }
  function handle(e){
    const b=e.target.closest('button');if(!b)return;
    const d=b.dataset;
    if(d.ppOpen)window.marketStudies.openPatti(d.ppOpen);
    if(d.ppEdit!==undefined)edit(pro);
    if(d.ppCopy)copy(b,d.ppCopy==='filtered'?filtered:ranked(d.ppCopy));
    if(d.ppWhy||d.ppCheck!==undefined){
      const s=d.ppWhy||$('ppQuery').value.trim().toUpperCase();
      if(!d.ppWhy)probe=s;
      const x=metrics.find(v=>v.symbol===s);
      dialog('♠ 3 Patti · '+esc(s||'Check rules'),x?detail(x):'<p>Enter an exact symbol from the loaded price list.</p>');
    }
    if(d.ppSort){
      reverse=sort===d.ppSort?!reverse:!['symbol','age','last','prev','breakout'].includes(d.ppSort);
      sort=d.ppSort;window.marketStudies.render();
    }
    if(d.ppGroup){group=d.ppGroup;window.marketStudies.render()}
  }
  $('ppActions').addEventListener('click',handle);
  $('tape').addEventListener('click',handle);
  $('tape').addEventListener('keydown',e=>{
    if(e.target.id==='ppQuery'&&e.key==='Enter'){e.preventDefault();$('tape').querySelector('[data-pp-check]').click()}
  });
  window.pattiDesk={market,stock,highlight,page,choices,count,
    label:x=>isScan(modeKey())&&x[modeKey()]?P.names[modeKey()]+' · '+x.pp.age+'D':''};
  let expected=Swing.expected();
  function rollover(){
    if(mode!=='actual'||document.hidden||expected===Swing.expected())return;
    expected=Swing.expected();market();filter();stock();draw();
  }
  document.addEventListener('visibilitychange',rollover);setInterval(rollover,30000);
  market();stock();
})();
