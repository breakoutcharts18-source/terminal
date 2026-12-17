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
    # The finance panel prefers provider-rendered figures and time-stamped filings.
    swap("const hasMcapital=renderMcapital(root,sym);","""const auto=e('div');root.append(auto);window.autoResearch?.panel(auto,sym,'story');
 const hasMcapital=renderMcapital(root,sym);""")
    swap("const native=e('div'),widget=e('div');host.append(native,widget);","""const native=e('div'),widget=e('div'),auto=e('div');host.append(auto,widget,native);
 window.autoResearch?.panel(auto,sym,'finance');
 native.append(e('p','Reference tables · see dates below','qMeta'));""")
    swap("summary=e('summary','More financials');","summary=e('summary','Financials · TradingView');details.classList.add('providerAuto');")
    swap("details.addEventListener('toggle',loadFallback);","""details.addEventListener('toggle',loadFallback);
 details.open=true;
 if('IntersectionObserver' in window){
   const observe=new IntersectionObserver(entries=>{
     if(!host.contains(details)||loaded){observe.disconnect();return}
     if(entries.some(v=>v.isIntersecting)){loadFallback();observe.disconnect()}
   });
   observe.observe(details);
   const dispose=new MutationObserver(()=>{if(!host.contains(details)){observe.disconnect();dispose.disconnect()}});
   dispose.observe(host,{childList:true});
 }else loadFallback();""")
    # Keep third-party embeds in an opaque origin, outside browser research storage.
    swap("outer.append(script)}","""const frame=e('iframe');
 frame.setAttribute('sandbox','allow-scripts allow-popups allow-popups-to-escape-sandbox');
 frame.referrerPolicy='no-referrer';frame.title=symbol+' '+kind+' · TradingView';frame.height=height-27;
 frame.srcdoc='<!doctype html><html><head><style>body{margin:0}</style></head><body><div class="tradingview-widget-container"><div class="tradingview-widget-container__widget"></div>'+script.outerHTML+'</div></body></html>';
 inner.replaceChildren(frame)}""".replace('</body></html>','</body> </html>'))
    swap("window.breakoutsV07={adaptCli,mergeRecord};","""window.breakoutsV07={adaptCli,mergeRecord};
 let lastProviderCheck=Date.now();
 function refreshResearch(){
   if(mode!=='actual'||document.hidden||Date.now()-lastProviderCheck<3600000)return;
   lastProviderCheck=Date.now();annualCache.clear();activityCache.clear();lastKey='';refreshProvider();
 }
 setInterval(refreshResearch,300000);document.addEventListener('visibilitychange',refreshResearch);""")
    swap('</body></html>','<script>'+read('auto_research.js')+'</script><script>'+read('insights_ui.js')+'</script></body></html>')
    return html
