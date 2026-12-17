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
    swap('</head>','<style>'+read('insights.css')+'</style><script>'+read('insights.js')+'\n'+read('feeds.js')+'</script></head>')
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
    swap("const hasMcapital=renderMcapital(root,sym);","""const auto=e('div');root.append(auto);window.autoResearch?.panel(auto,sym,'story');
 root.append(researchBar(sym+' business',sym,true));
 const hasMcapital=renderMcapital(root,sym);""")
    section("  overview.append(e('p','Loading company profile…'", " if(r){const start=root.children.length;",
            "  profileReport(overview,sym);\n }")
    section(" const native=e('div'),widget=e('div');host.append(native,widget);",
            ' },220);', " companyReports(host,sym);")
    swap('function refreshProvider(){',read('research_panels.js')+'\nfunction refreshProvider(){')
    swap('activityCache.set(sym,p);', 'activityCache.set(sym,p);p.then(r=>{if(!r&&activityCache.get(sym)===p)activityCache.delete(sym)});')
    swap("window.breakoutsV07={adaptCli,mergeRecord};","""window.breakoutsV07={adaptCli,mergeRecord};
 let lastProviderCheck=Date.now();
 function refreshResearch(){
   if(mode!=='actual'||document.hidden||Date.now()-lastProviderCheck<3600000)return;
   lastProviderCheck=Date.now();annualCache.clear();activityCache.clear();lastKey='';refreshProvider();
 }
 setInterval(refreshResearch,300000);document.addEventListener('visibilitychange',refreshResearch);""")
    swap('</body></html>','<script>'+read('auto_research.js')+'</script><script>'+read('insights_ui.js')+'</script></body></html>')
    return html
