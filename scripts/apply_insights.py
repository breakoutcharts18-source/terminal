"""Install daily research, historical studies and price-only replay into both builds."""
from pathlib import Path

def install(html,remote):
    def read(name):
        return Path(__file__).with_name(name).read_text(encoding='utf8')
    def swap(old,new):
        nonlocal html
        if html.count(old)!=1:
            raise ValueError('Missing unique research anchor '+old[:72])
        html=html.replace(old,new,1)

    if not remote:
        swap('if(localLatest()===Swing.expected())return;const interval=30*60*1000;',
             'if(localLatest()===Swing.expected())return;const interval=15*60*1000;')
        swap('setInterval(autoCheck,15*60*1000);','setInterval(autoCheck,5*60*1000);')
        swap("const previous=Math.max(lastAttempt,Date.parse(metadata.updated||'')||0);","const previous=lastAttempt;")
        swap("Use TejHQ historical data, daily NSE reports and the EkDost mirror for personal research?",
             "Enable automatic refresh for personal research? Uses TejHQ history, NSE reports and EkDost. Checks for new sessions while the site is open.")
    swap('</head>','<style>'+read('insights.css')+'</style><script>'+read('daily_radar.js')+'\n'+read('insights.js')+'\n'+read('feeds.js')+'\n'+read('filing_data.js')+'\n'+read('call_insights.js')+'</script></head>')
    swap("window.studio?.market();filter();","window.studio?.market();window.marketStudies?.market();window.autoResearch?.refresh();window.swingPanel?.capture();filter();")
    swap("download.hidden=false;download.onclick=()=>{","""results.insertAdjacentHTML('beforeend',window.marketStudies?.simulated(logs,data)||'');
        download.hidden=false;download.onclick=()=>{""")
    # A provider frame cannot reliably tell us whether it displayed a stock.
    # Keep all reports native, even if the network or an external site is down.
    def section(start,end,replacement):
        a=html.index(start)
        b=html.index(end,a)
        swap(html[a:b],replacement+'\n')
    section('function addWidget(', '// Annual-report research:', '')
    section('function annualWidget(', '// Native quarterly pilot:', '')
    section("const source=e('a','Company research ↗')", "const imp=e('button','Import earnings JSON')",
            "$('financeMount').append(financeHost);")
    section(" const slug='NSE-'+encodeURIComponent(sym||'');source.href=",
            " const k=(active?sym:'demo')", '')
    # Integrate the dated call notes into the same list as the exchange
    # documents. Keep the separate corporate developments archive.
    swap('window.businessStoryEngine={normalize:normalizeStories,records:storyRecords,activityNormalize};',
         'window.businessStoryEngine={normalize:normalizeStories,records:storyRecords,activityNormalize,mcapRows};')
    section(" const calls=rows.filter(x=>x[1].includes('earnings_call'));"," function item(x){", '')
    section(" if(calls.length){panel.append(item(calls[0]));", " const news=e('section',undefined,'storyBlock');", '')
    swap("news.append(e('h3','Corporate developments'));","news.append(e('h3','Earlier developments · MCapital snapshot'));")
    swap("const hasMcapital=renderMcapital(root,sym);","""const brief=e('div'),auto=e('div'),calls=e('div');root.append(brief,calls,auto);
 businessReadout(brief,sym);callReview.view(calls,sym);window.autoResearch?.panel(auto,sym,'story');
 root.append(researchBar(sym+' business',sym,true));""")
    section("  overview.append(e('p','Loading company profile…'", " if(r){const start=root.children.length;",
            """  profileReport(overview,sym);
 }
 const archive=archiveBlock('Earlier developments');
 const hasMcapital=renderMcapital(archive,sym);if(hasMcapital)root.append(archive);""")
    swap(" else if(!hasMcapital)root.append(e('p','No matching NSE record in the MCapital snapshot (6 Oct–13 Dec 2026).','storyMeta'));",'')
    section(" const native=e('div'),widget=e('div');host.append(native,widget);",
            ' },220);', " companyReports(host,sym);")
    swap('function refreshProvider(){',read('filing_desk.js')+'\n'+read('research_panels.js')+'\n'+read('call_panels.js')+'\nfunction refreshProvider(){')
    swap('function qRender(parent,sym){\n const r=qRecords.get(sym);','function qRender(parent,sym,r=qRecords.get(sym)){\n ')
    swap("(r.mc?' · MCapital export':' · Source-linked snapshot')",
         "(r.automatic?' · NSE via Fundamentals Desk':r.mc?' · MCapital export':' · Source-linked snapshot')")
    swap("'* Derived from half-year less September quarter; no EPS inferred.'",
         "r.automatic?'* Period derived by the data provider. Verify before comparison.':'* Derived from half-year less September quarter; no EPS inferred.'")
    swap("function mcPass(sym){const a=mcFull.m[sym],","function mcPass(sym){const last=reports.price(sym),holding=reports.owners.get(sym),a=mcFull.m[sym],")
    swap("pe:a?.[2]>0?a[2]:null,cap:a?.[1]","pe:last.date?last.pe:a?.[2]>0?a[2]:null,cap:last.date?last.cap:a?.[1]")
    swap("if(instPick.value){const f=qNum(cur?.[2])","if(instPick.value){const f=holding?holding.values.fii?.[1]>0:qNum(cur?.[2])")
    swap(",d=qNum(cur?.[3])",",d=holding?holding.values.dii?.[1]>0:qNum(cur?.[3])")
    swap("metrics.filter(x=>Object.hasOwn(mcFull.m,x.symbol)).length};",
         "metrics.filter(x=>Object.hasOwn(mcFull.m,x.symbol)).length+reports.coverage()};")
    swap("mcFilterBox.append(mcControls);","mcFilterBox.append(mcControls,e('p','Filing data where covered. ROCE, debt and fallback values use the MCapital export dated '+mcDate+'.','reportSource'));")
    swap('activityCache.set(sym,p);', 'activityCache.set(sym,p);p.then(r=>{if(!r&&activityCache.get(sym)===p)activityCache.delete(sym)});')
    swap("window.breakoutsV07={adaptCli,mergeRecord};","""window.breakoutsV07={adaptCli,mergeRecord};
 let lastProviderCheck=Date.now();
 function refreshResearch(){
   if(mode!=='actual'||document.hidden||Date.now()-lastProviderCheck<3600000)return;
   lastProviderCheck=Date.now();annualCache.clear();activityCache.clear();lastKey='';refreshProvider();
 }
 setInterval(refreshResearch,300000);document.addEventListener('visibilitychange',refreshResearch);""")
    engine=(Path(__file__).parent.parent/'validation'/'entries.cjs').read_text(encoding='utf8')
    shared=engine[engine.index('function triggers('):engine.index('function bucket(')]
    forward=read('forward_matches.js').replace('/* ENTRY MATH */',shared)+'\n'+read('forward_view.js')
    swap('</body></html>','<script>'+read('auto_research.js')+'</script><script>'+read('insights_ui.js').replace('/* DAILY VIEW */',read('radar_view.js')+'\n'+forward)+'</script></body></html>')
    return html
