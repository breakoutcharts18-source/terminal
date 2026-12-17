"""Publish the swing tools in the same static page. Fail the build on upstream drift."""
from pathlib import Path

def install(html):
    folder = Path(__file__).parent

    def read(name):
        return (folder / name).read_text(encoding='utf-8')

    def swap(old, replacement):
        nonlocal html
        if html.count(old) != 1:
            raise ValueError("Swing patch expected one anchor: "+old[:80])
        html=html.replace(old,replacement,1)

    remote='function remoteMetrics()' in html
    swap('</head>', '<style>'+read('swing.css')+'</style><script>'+read('swing_engine.js')+
         '\n'+read('tradebook.js')+'</script></head>')
    swap("story:'researchStory'}","story:'researchStory',plan:'researchPlan'}")
    swap('data-research="story">Business</button>', 'data-research="story">Business</button>'+
         '<button role="tab" aria-selected="false" aria-controls="researchPlan" data-research="plan" id="planTab">Trade Plan</button>')
    swap('<div id="researchBody">','<div id="researchBody"><section role="tabpanel" class="sw" id="researchPlan" hidden></section>')
    swap('<button id="sectorBtn">','<button id="journalBtn">Journal</button><button id="sectorBtn">')
    swap('>Breakout triggered</option>', '>Pivot crossed</option>')
    swap("x.triggered?'Triggered'", "x.triggered?'Pivot crossed'")
    swap('<option value="forming">','<option value="seed">Seed stage</option><option value="pull">First pullback</option><option value="three">3 weeks tight</option><option value="forming">')
    swap("const pool=metrics.filter", "Swing.attach(metrics,data,"+("remote" if remote else "false")+");const pool=metrics.filter")
    swap("else $('industryFilter').disabled=false;filter();", "else $('industryFilter').disabled=false;window.swingUI?.market();filter();")
    swap("renderEarnings();risk();draw()", "renderEarnings();risk();draw();window.swingUI?.stock()")
    swap("eodDateError(date,now)||(eodAgeDays(date,now)>4?'Source '+date+' is '+eodAgeDays(date,now)+' calendar days old':'')",
         "eodDateError(date,now)||Swing.fresh(date,now)")
    swap("for(const [date,r] of rows)m.set(date,r);","""for(const [date,r] of rows){
        const old=m.get(date);
        if(old&&old.some((v,i)=>v!==r[i]))throw Error('Conflicting candle for '+s+' on '+date+'. Review your backup before changing prices.');
        m.set(date,r);
    }""")
    swap('pending.get(s).set(r[0],r);accepted++', """const before=pending.get(s).get(r[0]);
        if(before&&before.some((v,i)=>v!==r[i]))throw Error('Conflicting candle for '+s+' on '+r[0]);
        pending.get(s).set(r[0],r);accepted++""")
    swap("if(!accepted)throw Error('No valid rows. '", "if(errors.length)throw Error('Import cancelled. '+errors.join(' · '));if(!accepted)throw Error('No valid rows. '")
    if remote:
        swap("remoteCharts[sym]=rows;if(selected===sym)draw();","remoteCharts[sym]=rows;if(selected===sym){draw();window.swingUI?.stock();}")
    else:
        # Guard daily updates before any write. A refresh failure leaves IndexedDB intact.
        swap("const meta={adjusted:false,source:'TejHQ'", """
   if((result.missing||[]).some(d=>d.startsWith('2026-')&&Swing.session(d)))throw Error('Missing trading session. Keep saved history and retry.');
   const nextCount=result.incremental?(result.sessions?Object.values(result.delta).filter(a=>a.at(-1)?.[0]===result.latest).length:result.active):Object.keys(result.out).length;
   if(base&&metadata.source==='TejHQ'&&nextCount<Object.values(actual).filter(a=>a.at(-1)?.[0]===base).length*.8)throw Error('Coverage fell more than 20%. Check the source.');
   const meta={adjusted:false,source:'TejHQ'""")
        swap('if(changes.length<Math.max(100,Math.floor(active*.65)))','if(changes.length<Math.max(100,Math.ceil(active*.8)))')
        swap("const dedup=a.filter((r,i)=>!i||r[0]!==a[i-1][0]);", """const dedup=a.filter((r,i)=>{
          if(!i||r[0]!==a[i-1][0])return true;
          if(r.some((v,j)=>v!==a[i-1][j]))throw Error('Conflicting historical price: '+s+' '+r[0]);
          return false;
        });""")
        swap("worker.postMessage({years,incremental})","worker.postMessage({years,incremental,manual})")
        swap("self.postMessage({status:'Daily refresh unavailable; rebuilding from the validated archive…'});",
             "if(!e.data.manual)throw err;self.postMessage({status:'Daily refresh unavailable. Checking the validated archive…'});")
        swap("if(active<100||count<10000)", "if(active<1000||count<10000)")
        # Collect weekend special sessions as well as ordinary weekdays.
        if html.count("if(![0,6].includes(new Date(t).getUTCDay()))missing.push(date)")!=2:
            raise ValueError("Missing-session anchors changed")
        html=html.replace("if(![0,6].includes(new Date(t).getUTCDay()))missing.push(date)",
                          "if(![0,6].includes(new Date(t).getUTCDay())||['2026-02-01','2026-11-08'].includes(date))missing.push(date)")
        swap("const interval=age>3?60*60*1000:6*60*60*1000;",
             "const interval=localLatest()===Swing.expected()?6*60*60*1000:30*60*1000;")
        swap("if(mode==='actual')notice('EOD '+result.latest+", "if(mode==='actual'&&!eodFreshness(result.latest))notice('EOD '+result.latest+")
    swap('</body></html>', '<script id="swingDesk">'+read('swing_desk.js')+'</script></body></html>')
    return html
