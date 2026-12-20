# Terminal · Exceptional winners

**No change to screener rankings.** None of seven measures passed the consistency checks for any gain threshold. These are historical, overlapping price paths. They tell us how often a level appeared on a closing basis. They cannot establish achievable returns or predict the next winner.

| Gain within 120 sessions | 2013–19 · 35,915 observations | 2020–23 · 19,706 observations | Matched pairs |
|---|---:|---:|---:|
| 20% | 15,241 (42.44%) | 10,762 (54.61%) | 22,001 |
| 50% | 4,947 (13.77%) | 4,243 (21.53%) | 7,431 |
| 100% | 1,059 (2.95%) | 992 (5.03%) | 1,537 |

For 50% winners, the previous ten-session range averaged 16.15% in the later period versus 16.79% among matched failures. The adjusted interval for the difference included zero. When we compared with all misses including smaller gains, the difference changed direction to +0.22 percentage points. A tightness filter would be premature. For doublers, the prior 21-session return advantage changed from +0.49 points to −0.50 points across the two periods.

## What we measured

The [frozen protocol](winners-protocol.json) uses the next open as reference and the highest adjusted close in the next 120 sessions. A doubling also counts in the two smaller groups. Each observation represents a stock on a monthly signal date. A failed comparison missed the target and closed flat or lower on day 120. Match on the same date with replacement within 10 percentage points of 63-session momentum, 1 point of average daily range and a factor of three in turnover. Unmatched hits contribute only to the overall rate.

We excluded windows crossing into 2020 or 2024. The later period is a historical replication within this study. Other Terminal studies may have examined the same history. No independent forward results are claimed. Six-month blocks address some time dependence, though repeated issuers and reused controls limit inference. Missing sectors, historical fundamentals, archive revisions, the INE equity proxy and incomplete delisting coverage can bias comparisons. No stop, exit execution, fees or slippage was simulated.

## Integrity checks

Of 61,000 liquid universe slots across 122 dates, 1,369 had history gaps, 816 fell outside the INE identifier proxy, 842 had flagged histories and 616 were outside EQ or flat. Of 57,357 eligible observations, 74 lacked an eligible next open, 833 had identity or session gaps, 717 had flagged actions or jumps and 112 ended flat within the final day's range. These 1,736 are unclassified. Assigning all unresolved outcomes first to misses and then to hits puts the later doubling frequency between 4.92% and 7.26%.

The 2,973-session calendar including 2012 warmup was cross-checked against Yahoo NIFTY 50 history and [index archives](https://github.com/VatsalSin/Stock-Market-Indices-Dataset), with special sessions on 1 February 2020, 14 November 2020 and 12 November 2023 checked separately. The calendar digest locks this reconstruction. Exchange certification remains open.

The [original audit](BASELINE.md) had five questionable exits. Three securities continued under the same ISIN in BE. We follow those prices for discovery only. The missing ESSAROIL quote ([exit notice](https://www.bseindia.com/xml-data/corpfiling/CorpAttachment/2016/2/0A5854E1_0389_40E7_8D3E_685DC087DF90_165210.pdf)) and zero-range ADANIGREEN exit remain unfilled. No earlier simulated fills were rewritten.

## Independent calculation and trading-series check

A second calculation from the same archive reproduced all **55,621** complete observations across **1,365** security identifiers and **122** monthly dates. It joined by date and ISIN, recomputed the next open, highest close and final close from raw prices and adjustment factors, and checked all three target classifications. It also verified each signal's identity interval and 63-session turnover against the dated membership file. The last outcome was 26 December 2023. Both calculations use the same provider, so a shared error in the archive could still affect them.

In 841 observations the same security traded outside the EQ series during the next 120 sessions. We excluded those observations in a separate check and matched winners and failures again. The seven measures still failed the consistency checks at every threshold.

| Gain | 2013–19 · 35,408 EQ-only paths | 2020–23 · 19,372 EQ-only paths | Matched pairs |
|---|---:|---:|---:|
| 20% | 14,894 (42.06%) | 10,492 (54.16%) | 21,610 |
| 50% | 4,690 (13.25%) | 4,033 (20.82%) | 7,106 |
| 100% | 913 (2.58%) | 885 (4.57%) | 1,362 |

The observed doubling rate in 2020–23 fell from 5.03% to 4.57% under this restriction. A future trading-series change is unknown at the signal date. This sensitivity check uses hindsight and cannot serve as an entry filter. The original study, exclusions and Terminal rankings are unchanged.

## Reproduction

Use Python 3.12 on Linux and a private directory outside the checkout. Review the [data provider terms](https://huggingface.co/datasets/tejhq/indian-markets) before downloading. The first run requests 36 hash-pinned partitions. Omit `--fetch` to rerun offline from that cache.

```sh
python3 -m pip install -r alpha/requirements.txt
python3 -m unittest discover -s alpha
OPENBLAS_NUM_THREADS=1 python3 alpha/winners.py --private "$HOME/.local/share/terminal-alpha" --fetch
OPENBLAS_NUM_THREADS=1 python3 alpha/verify_winners.py --private "$HOME/.local/share/terminal-alpha"
```

The study writes `winners.json` privately. The optional verification command runs offline against the same cache and saves the separate aggregate `winner_audit.json` on success. Terminal displays a frozen aggregate under Markets → Performance. The daily refresh leaves the research sample unchanged.

## Winner minus matched failure

Values in brackets are six-month block bootstrap intervals with Bonferroni adjustment across 42 comparisons. Differences are in percentage points except turnover and range ratios. The last column uses all misses in the later period.

### +20%

| Prior measure | 2013–19 | 2020–23 | All misses |
|---|---:|---:|---:|
| 21-session return (%) | +0.227 [-0.474, +0.999] | +0.068 [-0.709, +0.581] | +0.063 |
| distance from 126-session high (%) | +0.049 [-1.018, +1.035] | +0.033 [-1.109, +0.885] | -0.548 |
| 10-session range (%) | -0.180 [-0.585, +0.169] | -0.331 [-0.835, +0.174] | -0.166 |
| 5 over preceding 50 session average rupee turnover (x) | +0.007 [-0.168, +0.145] | -0.030 [-0.120, +0.114] | -0.074 |
| last close position in daily range (%) | +0.128 [-1.491, +2.401] | -0.222 [-1.895, +1.396] | +1.136 |
| above 50-day average (percent of observations) | +1.576 [-1.250, +4.616] | -0.609 [-2.705, +1.739] | -1.062 |
| 20 vs prior 20 average daily range (x) | -0.013 [-0.054, +0.010] | +0.003 [-0.013, +0.018] | -0.015 |

### +50%

| Prior measure | 2013–19 | 2020–23 | All misses |
|---|---:|---:|---:|
| 21-session return (%) | +0.443 [-0.610, +1.476] | -0.099 [-2.116, +1.255] | +0.376 |
| distance from 126-session high (%) | +0.015 [-1.386, +1.293] | -0.176 [-1.560, +1.104] | -0.832 |
| 10-session range (%) | -0.298 [-0.805, +0.320] | -0.646 [-1.075, +0.026] | +0.225 |
| 5 over preceding 50 session average rupee turnover (x) | -0.101 [-0.405, +0.132] | -0.044 [-0.153, +0.141] | -0.012 |
| last close position in daily range (%) | +1.422 [-1.114, +4.323] | +0.112 [-1.973, +3.738] | +2.624 |
| above 50-day average (percent of observations) | +1.601 [-3.959, +6.487] | -0.297 [-2.892, +2.634] | +0.076 |
| 20 vs prior 20 average daily range (x) | -0.035 [-0.082, +0.007] | -0.010 [-0.038, +0.014] | -0.020 |

### +100%

| Prior measure | 2013–19 | 2020–23 | All misses |
|---|---:|---:|---:|
| 21-session return (%) | +0.494 [-1.571, +2.677] | -0.496 [-2.878, +1.983] | -0.368 |
| distance from 126-session high (%) | -0.232 [-3.289, +1.382] | -0.808 [-3.016, +1.004] | -1.227 |
| 10-session range (%) | -0.229 [-1.192, +1.274] | -0.419 [-1.605, +0.601] | +0.679 |
| 5 over preceding 50 session average rupee turnover (x) | +0.106 [-0.134, +0.662] | -0.034 [-0.217, +0.488] | -0.010 |
| last close position in daily range (%) | +2.384 [-2.438, +5.619] | -1.160 [-3.373, +2.432] | +2.009 |
| above 50-day average (percent of observations) | +1.256 [-7.307, +11.203] | +0.135 [-6.062, +6.139] | -3.672 |
| 20 vs prior 20 average daily range (x) | -0.060 [-0.123, +0.013] | -0.024 [-0.067, +0.017] | -0.049 |

