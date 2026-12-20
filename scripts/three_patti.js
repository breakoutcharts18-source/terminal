// Price-only rules shared by the browser, EOD builder and historical replay.
// Index i is always the last completed session available to the signal.
const ThreePatti=(()=>{
  'use strict';
  const eps=1e-10,finite=Number.isFinite,day=86400000;
  const names={patti:'♠ 3 Patti',pattiPro:'♠ 3 Patti Pro',pattiResearch:'♠ 3 Patti Research'};
  const options=[
    ['rs','RS rank ≥',80,1,99],['multiple','Rally volume ≥ (×)',1.5,0,1000],
    ['range','Pause range ≤ (%)',6,0,1000],['distance','Distance to rally high ≤ (%)',5,0,1000],
    ['offHigh','Below 52-week high ≤ (%)',15,0,100],['ud','Up/down volume ≥ (×)',1,0,1000],
    ['industryRS','Sector RS rank ≥',70,1,99],
    ['stage','Stage 2 trend'],['rising','Rising 200-day EMA'],
    ['weeklyStrength','Weekly RSI above its 14-week mean'],['weeklyStack','Weekly EMA 10 > 20 > 50']
  ];
  const defaults={rs:80,multiple:1.5,range:6};
  function rules(input){
    const out={};
    for(const [key,,initial,lo,hi] of options){
      const v=input?.[key];
      if(initial===undefined?v===true:finite(v)&&v>=lo&&v<=hi)out[key]=v;
    }
    return out;
  }
  function proFailures(v,filters){
    return options.filter(([k])=>{
      if(!Object.hasOwn(filters,k))return false;
      if(filters[k]===true)return v[k]!==true;
      if(!finite(v[k]))return true;
      return ['range','distance','offHigh'].includes(k)?v[k]>filters[k]+eps:v[k]+eps<filters[k];
    }).map(([k])=>k);
  }
  // Missing or invalid data breaks the series. Never roll through the gap.
  function calendar(end,session,n=520){
    const map=new Map();
    if(!Number.isFinite(Date.parse(end)))return map;
    for(let t=Date.parse(end),j=0;map.size<n&&j<n*3;t-=day,j++){
      const d=new Date(t).toISOString().slice(0,10);
      if(session(d))map.set(d,-map.size);
    }
    return map;
  }
  function priceCalendar(end,series,swing,demo=false){
    const seen=new Map(),start=Date.parse(end)-850*day;
    for(const a of series){
      for(let i=a.length-1;i>=0&&i>=a.length-550;i--){
        const d=a[i]?.[0];
        if(!d||(!demo&&swing.covered(d)))continue;
        if(Date.parse(d)<start)break;
        seen.set(d,(seen.get(d)||0)+1);
      }
    }
    // Outside the official calendar use observed exchange-wide sessions.
    // A lone stock cannot redefine the calendar to conceal its own gaps.
    return calendar(end,d=>demo?seen.has(d):swing.covered(d)||series.length<30?
      swing.session(d):(seen.get(d)||0)>=30);
  }
  function valid(b){
    if(!Array.isArray(b)||b.length!==6)return false;
    const [,o,h,l,c,v]=b;
    return finite(o)&&finite(c)&&finite(h)&&finite(l)&&finite(v)&&v>0&&l>0&&h>=Math.max(c,o)&&l<=Math.min(c,o);
  }
  function history(a,dates,end){
    if(!a?.length||a.at(-1)?.[0]!==end)return [];
    let start=a.length;
    while(start>0&&a.length-start<520){
      const b=a[start-1];
      if(!valid(b)||dates.get(b[0])!==start-a.length)break;
      start--;
    }
    return a.slice(start);
  }
  function pauses(a,i=a.length-1,limit=.5){
    if(i<6)return [];
    const hits=[];
    for(let age=2;age<=5;age++){
      const j=i-age,r=a[j],gain=100*(r[4]/a[j-1][4]-1);
      if(gain<=5+eps*100||!(r[5]>0))continue;
      const prev=a[i-1][5]/r[5],last=a[i][5]/r[5];
      if(!(prev>0&&last>0&&prev<limit&&last<limit))continue;
      let high=0,low=Infinity,ok=true,min=Infinity,max=0;
      for(let k=j+1;k<=i;k++){
        const b=a[k];
        if(b[4]<r[1]||b[4]/r[4]>1.02+eps){ok=false;break}
        high=Math.max(high,b[2]);low=Math.min(low,b[3]);min=Math.min(min,b[4]);max=Math.max(max,b[4]);
      }
      if(!ok)continue;
      let volume=0;
      if(j>=20)for(let k=j-20;k<j;k++)volume+=a[k][5];
      hits.push({date:r[0],age,gain,prev:100*prev,last:100*last,open:r[1],cap:r[4]*1.02,
        high:r[2],low:r[3],min,max,range:100*(high/low-1),multiple:volume>0?20*r[5]/volume:null,
        distance:100*Math.abs(r[2]/a[i][4]-1),gap:100*(r[2]/a[i][4]-1),pauseHigh:high,pauseLow:low});
    }
    return hits;
  }
  function ema(a,n,i){
    if(i<n-1)return null;
    let v=0;
    for(let j=0;j<n;j++)v+=a[j][4];
    v/=n;
    for(let j=n;j<=i;j++)v+=(a[j][4]-v)*2/(n+1);
    return v;
  }
  // Wilder's RSI, seeded from 14 actual close-to-close changes.
  function rsi(a,i){
    if(i<14)return null;
    let up=0,down=0;
    for(let j=1;j<=i;j++){
      const d=a[j][4]-a[j-1][4];
      if(j<=14){up+=Math.max(d,0);down+=Math.max(-d,0)}
      else{up=up*13/14+Math.max(d,0);down=down*13/14+Math.max(-d,0)}
    }
    return up+down?100*up/(up+down):null;
  }
  const buckets=new Map();
  function week(date){
    if(!buckets.has(date))buckets.set(date,Math.floor((Date.parse(date)/day+3)/7));
    return buckets.get(date);
  }
  function completedWeeks(a,i){
    const weeks=[],current=week(a[i][0]);
    let last;
    for(let k=0;k<i;k++){
      const b=a[k],w=week(b[0]);
      if(w>=current)break;
      if(w!==last){weeks.push(b.slice());last=w}
      else{
        const x=weeks.at(-1);
        x[0]=b[0];x[2]=Math.max(x[2],b[2]);x[3]=Math.min(x[3],b[3]);x[4]=b[4];x[5]+=b[5];
      }
    }
    // The oldest week may start halfway through the week.
    weeks.shift();
    return weeks;
  }
  function inspect(a,i=a.length-1,limit=.5){
    if(i<199)return {match:false,reason:'Needs 200 consecutive valid daily sessions',bars:i+1};
    const close=a[i][4],items=pauses(a,i,limit),p=items[0];
    const averages=[10,20,50,200].map(n=>ema(a,n,i));
    const strength=rsi(a,i),r=strength==null?null:Math.round(strength);
    let volume=0;
    for(let j=i-8;j<=i;j++)volume+=a[j][5];
    const ratio=volume>0?Math.round(90*a[i][5]/volume)/10:null;
    const weeks=completedWeeks(a,i),w=weeks.at(-1);
    const pivot=w&&week(w[0])===week(a[i][0])-1?(w[2]+w[3]+w[4])/3:null;
    const checks=[!!p,averages.every(v=>finite(v)&&close>v),finite(r)&&r>=55,finite(ratio)&&ratio<=1.5,finite(pivot)&&close>pivot];
    const result={match:checks.every(Boolean),checks,averages,rsi:r,ratio,pivot,scan:a[i][0],...p};
    if(!p)return result;
    const j=weeks.length-1,wr=rsi(weeks,j),wrSet=Array.from({length:14},(_,k)=>rsi(weeks,j-k));
    const weeklyMean=wrSet.every(finite)?wrSet.reduce((s,v)=>s+v,0)/14:null;
    const [fast,mid,slow]=[10,20,50].map(n=>ema(weeks,n,j)),prior=ema(a,200,i-20);
    let up=0,down=0,high=0;
    for(let k=i-19;k<=i;k++){
      if(a[k][4]>a[k-1][4])up+=a[k][5];
      if(a[k][4]<a[k-1][4])down+=a[k][5];
    }
    if(i>=251)for(let k=i-251;k<=i;k++)high=Math.max(high,a[k][2]);
    const rising=finite(prior)?averages[3]>prior:null;
    return {...result,rising,stage:rising==null?null:rising&&close>averages[2]&&averages[2]>ema(a,150,i)&&ema(a,150,i)>averages[3],
      weeklyStrength:finite(wr)&&finite(weeklyMean)?wr>weeklyMean:null,
      weeklyStack:finite(slow)?fast>mid&&mid>slow:null,
      offHigh:high?100*(1-close/high):null,ud:down?up/down:null};
  }
  function latest(a,dates,end){
    const rows=history(a,dates,end),i=rows.length-1;
    if(i<199)return {match:false,reason:'Needs 200 consecutive valid daily sessions',bars:rows.length};
    // Keep full-universe refreshes cheap. Compute full diagnostics on demand.
    return pauses(rows,i).length?inspect(rows):{match:false,checks:[false]};
  }
  function sectorRanks(metrics){
    const groups=new Map();
    for(const x of metrics){
      if(x.stale||x.excluded||x.unverifiedBridge||!finite(x.ret21)||!x.industry)continue;
      if(!groups.has(x.industry))groups.set(x.industry,[]);
      groups.get(x.industry).push(x.ret21);
    }
    const arr=[];
    for(const [name,g] of groups)if(g.length>=3){
      g.sort((a,b)=>a-b);
      arr.push([name,(g[(g.length-1)>>1]+g[g.length>>1])/2]);
    }
    arr.sort((a,b)=>a[1]-b[1]);
    const ranks=new Map();
    if(arr.length>=2)for(let i=0;i<arr.length;){
      let j=i+1;
      while(j<arr.length&&arr[j][1]===arr[i][1])j++;
      for(let k=i;k<j;k++)ranks.set(arr[k][0],Math.round(1+98*(i+j-1)/2/(arr.length-1)));
      i=j;
    }
    return ranks;
  }
  return {names,options,defaults,rules,proFailures,calendar,priceCalendar,history,valid,pauses,ema,rsi,inspect,latest,sectorRanks};
})();
if(typeof module!=='undefined')module.exports=ThreePatti;
