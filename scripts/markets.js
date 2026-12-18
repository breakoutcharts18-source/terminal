// Overview uses the same saved rules and ranking as Swing. Never use the
// current shortlist as input to an earlier study or a frozen forward list.
function calendar(){
  const host=$('briefCalendar');
  if(!host||!app.open||tab!=='overview'||!current())return;
  const {rows,status}=window.autoResearch.calendar(briefSymbols);
  const item=r=>`<div class="briefEvent"><time>${esc(r.date)}</time> ${badge(r.s)}
    <span>${esc(/result/i.test(r.text)&&r.subject==='Board meeting'?'Results meeting':r.subject)} · ${esc(r.text)}</span></div>`;
  host.innerHTML=`<div class="briefHeading"><h3>Upcoming events</h3><small>${esc(status)}</small></div>
    ${rows.length?rows.slice(0,4).map(item).join('')+(rows.length>4?'<details><summary>All remaining events ('+(rows.length-4)+')</summary>'+rows.slice(4).map(item).join('')+'</details>':''):'<p>No upcoming events reported for the shortlist and watchlist.</p>'}`;
}
let briefSymbols=[];
function overview(){
  const {view,source}=sessionData(),demo=mode==='demo';
  if(!current()||!session)return `<div class="sw-call" id="listsPaused"><b>Waiting for the latest close</b>
    <p>Expected ${esc(Swing.expected())} · Loaded ${esc(session||'no session')}. Current shortlists are paused. Historical studies remain available.</p>
    <button data-work="feed">Data health</button> <button id="briefSync">Sync prices</button></div>`;
  const board=window.swingPanel.shortlist();
  const prior=model.regimes.at(-2)?.d,failures=new Set(model.breaks.filter(r=>r.failed===session).map(r=>r.s));
  const watch=metrics.filter(x=>research[mode+':'+x.symbol]?.star);
  const watched=watch.filter(x=>!x.stale&&!x.unverifiedBridge&&x.date===session&&prior&&data[x.symbol]?.at(-2)?.[0]===prior&&finite(x.change))
    .sort((a,b)=>Math.abs(b.change)-Math.abs(a.change)||a.symbol.localeCompare(b.symbol));
  const picks=board.list.filter(x=>!failures.has(x.symbol));
  briefSymbols=[...watch,...picks].map(x=>x.symbol);
  const price=v=>finite(v)?'₹'+fmt(v,2):'—';
  const pct=v=>finite(v)?fmt(v,1)+'%':'—';
  const dateLabel=demo?'Sample data':esc(source);
  const t=view.today,highs=view.stats[21];
  const barView=view.history.slice().reverse().map(row=>`<i title="${esc(row.d)} · ${pct(row.p20)}" style="height:${Math.max(2,row.p20||0)}%"></i>`).join('');
  const detail=x=>{
    const d=board.details.get(x.symbol),bars=data[x.symbol]||[],cross=x.close>=x.pivot;
    const low=bars.length>=10?Math.min(...bars.slice(-10).map(b=>b[3])):null;
    const evidence=d.tags.map(t=>t.text).join(' · ')||'Leader passing the saved rules';
    return `<article class="briefPick">
      <div class="briefLine"><button data-inspect="${esc(x.symbol)}" class="briefStock">${esc(x.symbol)} ↗</button>
      <span class="briefTag">${esc(d.name)}</span><span>RS ${x.rs}</span><b>${price(x.close)}</b></div>
      <div class="briefLine briefNumbers"><span>Pivot ${price(x.pivot)} · ${signed(x.gap)}</span>
        <details><summary>Why this stock?</summary><div><b>${esc(evidence)}</b>
        <p>RS rank ${x.rs} · Volume ${finite(x.rvol)?fmt(x.rvol,2)+'×':'—'} · Average turnover ₹${fmt(x.turn,1)} cr.</p>
        <p><b>Confirmation</b> · ${cross?'Next close holds at or above':'Close above'} ${price(x.pivot)}${cross?'.':' with volume at least 1.5× the prior 20-day average.'}</p>
        <p><b>Invalidation</b> · ${cross?'A close back below the pivot.':finite(low)?'A close below the 10-session low of '+price(low)+'.':'Check the base low on the chart.'}</p></div></details></div>
    </article>`;
  };
  const move=x=>`<div class="briefLine">${badge(x.symbol)} <span>${failures.has(x.symbol)?'Failed breakout':x.gap>=0?'Above pivot':'Below pivot'}</span> <b>${signed(x.change)}</b></div>`;
  const group=g=>`<div class="briefGroup"><div class="briefLine"><b>${esc(g.name)}</b>${signed(g.month)}</div>
     <div class="briefLine"><span>${g.move>0?'↑ '+g.move+' ranks':g.move<0?'↓ '+(-g.move)+' ranks':'Rank '+g.rank}</span>
     ${g.leaders[0]?badge(g.leaders[0].s):'<small>No RS 80+ leader</small>'}</div></div>`;
  const gaps=watch.length-watched.length;
  const momentum=model.rotation.slice(0,3);
  return `<div id="marketOverview">
    <div class="briefHero">
      <div><small>${dateLabel} · ${esc(session)}</small><h2>${demo?'Sample market':esc(view.state)}</h2>
      <small>${view.eligible.toLocaleString('en-IN')} liquid stocks</small></div>
      <div><small>Above 20-day average</small><strong>${pct(t.p20)}</strong><div class="briefBars" aria-label="Breadth over recent sessions">${barView}</div></div>
      <div><small>Above 50-day average</small><strong>${pct(t.p50)}</strong><small>5 days · ${signed(view.delta50,' pp')}</small></div>
      <div><small>Monthly highs / lows</small><strong>${highs?highs.hi+' / '+highs.lo:'—'}</strong><button class="sw-link" data-result="Failed" data-work="breaks">${failures.size} failed breaks ↗</button></div>
    </div>
    <div class="briefColumns"><div class="briefPanel">
      <div class="briefHeading"><h3>Your shortlist · ${picks.length}</h3><button id="briefRules" class="sw-link">Swing rules ↗</button></div>
      <p>${esc(board.description)}</p>
      ${picks.map(detail).join('')||'<p>No stocks matched these rules. The list stays empty until a setup qualifies.</p>'}
      <p>Up to 10 matches. RS is relative strength on a 1–99 scale. Confirmation and invalidation are chart checks. Review security type and corporate actions.</p>
      <button class="sw-link" data-work="daily">Explore all setup lists →</button>
    </div><div class="briefRail">
      <div class="briefPanel"><div class="briefHeading"><h3>Industry leaders</h3><button class="sw-link" data-work="rotation">Rotation ↗</button></div>
      <p>Median 21-session move · rank change over 5 sessions</p>
      ${momentum.map(group).join('')||'<p>Waiting for sector coverage.</p>'}</div>
      <div class="briefPanel"><div class="briefHeading"><h3>Watchlist changes</h3><button id="briefWatch" class="sw-link">View all ↗</button></div>
      ${watched.length?'<p>Since '+esc(prior)+'</p>'+watched.slice(0,5).map(move).join(''):watch.length?'':'<p>Star a stock on its chart to see changes here.</p>'}
      ${gaps?'<p>'+gaps+' without comparable closes.</p>':''}</div>
      <div class="briefPanel" id="briefCalendar"></div>
    </div></div></div>`;
}
