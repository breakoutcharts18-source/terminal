"""Build a mobile-safe preview from the existing terminal, without publishing new market data."""
from pathlib import Path
import sys

def build(source):
    # Prevent background cold-start downloads on phones; preserve manual sync.
    old = "const autoCheck=()=>{if(busy||"
    new = "const autoCheck=()=>{if((navigator.connection?.saveData||matchMedia('(max-width: 760px)').matches)&&!localLatest())return;if(busy||"
    assert source.count(old)==1, "Auto sync anchor changed"
    source=source.replace(old,new,1)
    # A user can cancel a stalled worker without touching saved prices.
    old="let worker,url;"
    assert source.count(old)==1
    source=source.replace(old,"let worker,url,cancelSync;",1)
    old="const done=(fn,value)=>{clearTimeout(timeout);fn(value)};"
    assert source.count(old)==1
    source=source.replace(old,old+"cancelSync=()=>done(reject,Error('Cancelled by user'));",1)
    old="worker.postMessage({years,incremental})"
    assert source.count(old)==1
    source=source.replace(old,"button.disabled=false;button.textContent='Cancel sync';button.onclick=()=>cancelSync?.();"+old,1)
    old="button.textContent='↻ Sync';prevDisabled"
    assert source.count(old)==1
    source=source.replace(old,"button.textContent='↻ Sync';button.onclick=()=>runSync(true);prevDisabled",1)
    return source

if __name__ == '__main__':
    src=Path(sys.argv[1]).read_text(encoding='utf-8')
    out=Path(sys.argv[2])
    out.parent.mkdir(parents=True,exist_ok=True)
    out.write_text(build(src),encoding='utf-8')
    print('Preview built; no market data fetched or published.')
