"""Private, frozen monthly ALPHA-002 diagnostic. No per-stock exports."""
import argparse
import hashlib
import json
import os
from pathlib import Path

import numpy as np
from quality import connect, inspect, require, atomic, digest
from study import events
from run import record

HERE=Path(__file__).resolve().parent
SPEC=json.loads((HERE/'winners-protocol.json').read_text())
LEVELS=SPEC['thresholds']
FAMILY=len(LEVELS)*len(SPEC['features'])*2


def verify(c):
    dates=[str(d) for d, in c.sql('select d from calendar order by d').fetchall()]
    require(hashlib.sha256('\n'.join(dates).encode()).hexdigest()==SPEC['calendar_sha256'],'Calendar differs')
    require(not c.sql("""select date,isin from prices join calendar on date=d
        where starts_with(isin,'INE') group by all having count(*)>1""").fetchall(),'Ambiguous identity')
    require(not c.sql("""select 1 from prices join calendar on date=d where starts_with(isin,'INE')
        and not coalesce(series in ('EQ','BE','BZ') and isfinite(open) and isfinite(high)
        and isfinite(low) and isfinite(close) and high>=greatest(open,close) and low<=least(open,close)
        and low>0 and isfinite(volume) and volume>0 and isfinite(adj_factor_cumulative)
        and adj_factor_cumulative>0 and isfinite(adj_close) and abs(close*adj_factor_cumulative-adj_close)<=0.0001,false)
        limit 1""").fetchall(),'Invalid price series')
    exits=c.sql("""select s.d,e.symbol,coalesce(t.series,'absent'),t.high=t.low
        from selected s join daily e on s.n+1=e.n and e.isin=s.isin
        left join daily x on s.n+10=x.n and x.isin=s.isin
        left join prices t on t.isin=s.isin and t.date=s.exit_date
        where e.tradable and not coalesce(x.tradable,false) order by s.d""").fetchall()
    require([(sym,series,flat) for _,sym,series,flat in exits]==[
        ('ESSAROIL','absent',None),('IBVENTURES','BE',False),('TATASTLBSL','BE',False),
        ('DEN','BE',False),('ADANIGREEN','EQ',True)],'Recheck ALPHA-001 exit diagnoses')


def pair(x, target, strict):
    # Rows arrive in ISIN order so argmin ties are deterministic.
    hit=x[:,0]>=target
    controls=np.flatnonzero(~hit & ((x[:,1]<=1) if strict else True))
    cases=np.flatnonzero(hit)
    if not len(controls) or not len(cases):
        return np.empty((0,2),dtype=int)
    diff=(x[cases,None,2:5]-x[controls,2:5])/[10,1,np.log(3)]
    distance=np.where((abs(diff)<=1).all(axis=2),(diff**2).sum(axis=2),np.inf)
    keep=np.isfinite(distance.min(axis=1))
    return np.column_stack((cases[keep],controls[distance.argmin(axis=1)[keep]]))


def weights(n):
    rng=np.random.default_rng(20261220)
    starts=rng.integers(n,size=(30000,(n+5)//6))
    draws=((starts[:,:,None]+np.arange(6))%n).reshape(len(starts),-1)[:,:n]
    return np.array([np.bincount(d,minlength=n) for d in draws],dtype=float)


def compare(months,level,w,missing):
    target=1+level/100
    wins=0
    totals=sum(len(x) for _,x in months)
    primary,secondary,first=[],[],[]
    used,others=set(),set()
    counts=[]; sums=[]
    for ids,x in months:
        wins+=int((x[:,0]>=target).sum())
        i,j=pair(x,target,True).T
        a,b=pair(x,target,False).T
        dif=x[i,5:]-x[j,5:]
        primary.append(np.hstack((x[i,2:],x[j,2:])))
        secondary.append(x[a,5:]-x[b,5:])
        for ix,jx,delta in zip(i,j,dif):
            if ids[ix] not in used:
                first.append(delta)
            used.add(ids[ix]);others.add(ids[jx])
        counts.append(len(i)); sums.append(dif.sum(axis=0))
    require(wins and used,'No matched pairs')
    denominator=w@counts
    sim=(w@sums)[denominator>0]/denominator[denominator>0,None]
    q=.025/FAMILY
    low,high=np.quantile(sim,[q,1-q],axis=0)
    arr=np.vstack(primary)
    case,control=np.hsplit(arr,2)
    def stats(k):
        return np.mean(k,axis=0).tolist()
    return dict(complete=totals,hits=wins,frequency=100*wins/totals,
        frequency_bounds=[100*v/(totals+missing) for v in (wins,wins+missing)],
        pairs=sum(counts),matched_isins=len(used),control_isins=len(others),
        active_months=int(np.count_nonzero(counts)),
        winner=stats(case[:,3:]),failed=stats(control[:,3:]),delta=stats(case[:,3:]-control[:,3:]),
        matched_by_delta=stats(case[:,:3]-control[:,:3]),lower=low.tolist(),upper=high.tolist(),
        any_miss=stats(np.vstack(secondary)),first_per_id=stats(first))


def gate(items,k):
    for direction in (1,-1):
        if all(r['pairs']>=.5*r['hits'] and r['matched_isins']>=100 and r['active_months']>=24
               and all(direction*r[field][k]>0 for field in ['lower','upper','any_miss','first_per_id'])
               for r in items):
            return True
    return False


def run(c):
    inspect(c)
    events(c,json.loads((HERE/'protocol.json').read_text()))
    verify(c)
    c.execute((HERE/'winners.sql').read_text())
    require(c.sql('select count(*) from candidates').fetchone()[0]==500*c.sql('select count(*) from periods').fetchone()[0],'Join count')
    out=dict(features=SPEC['features'],screen=dict(c.sql('select category,count(*) from candidates group by 1').fetchall()))
    for era in ['early','later']:
        dates=c.execute('select d from periods where era=? order by d',[era]).fetchall()
        bins={d:[] for d, in dates}
        attr=dict(c.execute('select outcome,count(*) from paths where era=? group by 1',[era]).fetchall())
        for d,key,*values in c.execute("""select d,isin,peak,terminal,mom,volatility,liquidity,f1,f2,f3,f4,f5,f6,f7
                from paths where era=? and outcome='complete' order by d,isin""",[era]).fetchall():
            bins[d].append((key,values))
        months=[([j for j,_ in rows],np.array([v for _,v in rows],dtype=float)) for rows in bins.values()]
        require(all(len(x) and np.isfinite(x).all() for _,x in months),'Missing features')
        w=weights(len(months))
        out[era]=dict(first=str(min(bins)),last=str(max(bins)),months=len(bins),audit=attr,
            by_level={str(t):compare(months,t,w,sum(attr.values())-attr['complete']) for t in LEVELS})
    out['passed']={str(t):[name for k,name in enumerate(SPEC['features']) if
        gate([out[e]['by_level'][str(t)] for e in ['early','later']],k)] for t in LEVELS}
    return out


if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--private',type=Path,required=True)
    cli.add_argument('--fetch',action='store_true',help='Fetch missing frozen inputs into the private cache')
    args=cli.parse_args()
    root=args.private.resolve()
    require(not root.is_relative_to(HERE.parent),'Private data must stay outside checkout')
    os.umask(0o077)
    root.mkdir(exist_ok=True,parents=True)
    common=dict(protocol=SPEC,numpy=np.__version__,files={p.name:digest(p) for p in HERE.iterdir()
        if p.suffix in ['.sql','.json','.py']})
    record(root,state='started',**common)
    try:
        manifest=json.loads((HERE/'frozen.json').read_text())
        require(manifest['revision']==SPEC['snapshot'],'Wrong revision')
        if args.fetch:
            from archive import fetch
            for name,key in manifest['files'].items():
                fetch(root,SPEC['snapshot'],dict(rfilename=name,lfs=dict(sha256=key),size=manifest['sizes'][name]))
        with connect(root,manifest) as con:
            report=run(con)
        atomic(root/'winners.json',dict(**common,**report))
        record(root,state='completed',results=report,**common)
        print('Exploratory only',report['passed'])
    except Exception as error:
        record(root,state='failed',reason=type(error).__name__,**common)
        raise
