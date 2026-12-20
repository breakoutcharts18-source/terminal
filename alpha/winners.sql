-- calendar comes from ALPHA-001, independently checked against index dates.
create temp table periods as
select d.d,d.n,x.d as finish,if(year(d.d)<2020,'early','later') era
from calendar d join calendar x on x.n=d.n+120
join (select distinct rebalance_date from membership) m on d.d=m.rebalance_date
where year(d.d)>=2013 and (year(d.d)>=2020 or year(x.d)<2020);

-- Never impute a price or join an old and new ISIN by ticker.
create temp table bars as
with caution as (
 select distinct symbol,ex_date from actions where type in ('rights','demerger','merger','other')
 and ex_date<date '2024-01-01'
), scaled as (
 select n,isin,p.symbol,series,high>low tradable,
 open*adj_factor_cumulative op,adj_close px,high*adj_factor_cumulative hi,
 low*adj_factor_cumulative lo,close*volume value_traded,
 100*(high/low-1) adr, ex_date is not null as complex_event
 from prices p join calendar on date=d
 left join caution a on a.symbol=p.symbol and a.ex_date=date
 where starts_with(isin,'INE') and date<date '2024-01-01'
)
select *,complex_event or abs(px/lag(px) over(partition by isin order by n)-1)>.30 as suspect
from scaled;

-- Trailing windows only, cut the feature table before any outcome joins.
create temp table candidates as
with f as (
 select n,symbol,isin,series,tradable,n-lag(n,126) over w span,
  count(*) filter(where suspect) over hist bad_history,
  100*(px/lag(px,63) over w-1) mom,avg(adr) over w20 volatility,
  ln(avg(value_traded) over w20) liquidity,
  100*(px/lag(px,21) over w-1) f1,
  100*(px/max(hi) over w126-1) f2,
  100*(max(hi) over w10/min(lo) over w10-1) f3,
  avg(value_traded) over w5 / avg(value_traded) over old50 f4,
  100*(px-lo)/nullif(hi-lo,0) f5,
  100*(px>avg(px) over w50)::int f6,
  avg(adr) over w20 / nullif(avg(adr) over old20,0) f7
 from bars
 window w as (partition by isin order by n),
 hist as (w rows between 126 preceding and current row),
 w126 as (w rows between 125 preceding and current row),
 w50 as (w rows between 49 preceding and current row),
 w20 as (w rows between 19 preceding and current row),
 w10 as (w rows between 9 preceding and current row),
 w5 as (w rows between 4 preceding and current row),
 old20 as (w rows between 39 preceding and 20 preceding),
 old50 as (w rows between 54 preceding and 5 preceding)
)
select p.*,f.* exclude(n),case
 when f.isin is null then 'unmatched'
 when series!='EQ' or not tradable then 'non_eq_or_flat'
 when span is distinct from 126 then 'history_gap'
 when bad_history>0 or f7 is null or not isfinite(f7) then 'flagged_history'
 else 'eligible' end as category
from periods p join membership m on m.rebalance_date=p.d
left join f on f.n=p.n and m.isin=f.isin and m.symbol=f.symbol;

create temp table paths as
with forward_bars as (
 select n,isin,lead(op) over w as entry_px,lead(n) over w as next_n,
 lead(series='EQ' and tradable) over w as can_enter,
 lead(n,120) over w end_n,lead(px,120) over w terminal_px,
 lead(tradable,120) over w can_exit,max(px) over h peak_px,
 count(*) filter(where suspect) over h warnings,
 count(*) filter(where series!='EQ') over h switched
 from bars
 window w as (partition by isin order by n),
 h as (w rows between 1 following and 120 following)
)
select c.*,f.peak_px/f.entry_px peak,f.terminal_px/f.entry_px terminal,f.switched,
 case when next_n is distinct from n+1 or can_enter is not true then 'no_open'
 when end_n is distinct from n+120 then 'identity_or_session_gap'
 when warnings>0 then 'flagged_action_or_move'
 when not can_exit then 'flat_end'
 else 'complete' end as outcome
from candidates c join forward_bars f using(n,isin) where category='eligible';
