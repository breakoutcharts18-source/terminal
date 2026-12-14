"""Bounded EOD diagnostics. No price publication, persistence, or production changes."""
import argparse
import datetime as dt
import json
import math
import os
import time
import urllib.request
import urllib.error
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")
SAMPLE = ("RELIANCE", "TCS", "INFY", "HDFCBANK", "SBIN", "BEL", "CDSL", "AVANTEL", "KPIGREEN", "SBFC")

def validate(rows, expected):
    seen = set()
    for day, o, h, l, c, v in rows:
        if day in seen or day > expected or not all(math.isfinite(x) for x in (o,h,l,c,v)):
            raise ValueError("Invalid date or numeric field")
        if not (0 < l <= min(o,c) <= max(o,c) <= h and v >= 0):
            raise ValueError("Invalid OHLCV")
        seen.add(day)
    return max(seen, default=None) == expected

def self_test():
    d=dt.date(2026,12,14)
    good=(d,100,103,99,102,1000)
    assert validate([good],d)
    assert not validate([(d-dt.timedelta(days=1),100,103,99,102,1000)],d)
    for bad in ([good,good], [(d,100,90,99,102,1000)], [(d,100,103,99,float("nan"),1000)], [(d+dt.timedelta(days=1),100,103,99,102,1000)]):
        try: validate(bad,d)
        except ValueError: pass
        else: raise AssertionError("Invalid fixture accepted")
    print("Synthetic checks: passed (freshness, duplicates, OHLCV, NaN, future dates)")

def tej_status():
    # Documented public health endpoint; one request only, no price data.
    try:
        with urllib.request.urlopen("https://api.tejhq.dev/v1/status",timeout=20) as res:
            obj=json.load(res)
        # Only report date/timestamp/status metadata, never a full response.
        def metadata(x):
            if isinstance(x,dict):
                return {k: metadata(v) if isinstance(v,(dict,list)) else v for k,v in x.items()
                        if isinstance(v,(dict,list)) or any(t in k.lower() for t in ("date","time","status","published","updated"))}
            if isinstance(x,list): return [metadata(y) for y in x if isinstance(y,dict)]
            return None
        print("TejHQ status metadata:",json.dumps(metadata(obj))[:4000])
        return True
    except urllib.error.HTTPError as exc:
        print("TejHQ status unavailable: HTTP",exc.code)
        return False
    except Exception as exc:
        print("TejHQ status unavailable:",type(exc).__name__)
        return False

def yahoo(expected):
    if os.environ.get("YAHOO_AUTOMATION_APPROVED") != "true":
        raise SystemExit("Yahoo automation permission not confirmed; no requests sent")
    import yfinance as yf
    good=0
    for s in SAMPLE:
        try:
            frame=yf.Ticker(s+".NS").history(start=(expected-dt.timedelta(days=7)).isoformat(),end=(expected+dt.timedelta(days=1)).isoformat(),interval="1d",auto_adjust=False,actions=False,raise_errors=True,timeout=15)
            rows=[(index.date(),*(float(row[k]) for k in ("Open","High","Low","Close","Volume"))) for index,row in frame.iterrows()]
            fresh=validate(rows,expected)
            good+=int(fresh)
            print(s, "fresh" if fresh else "missing expected session")
        except Exception as exc:
            print(s,"failed",type(exc).__name__)
        time.sleep(2)
    print("Yahoo fresh sample:",good,"/",len(SAMPLE))
    if good!=len(SAMPLE): raise SystemExit("Sample coverage check failed")
    print("Sample freshness passed; independent price and full-universe validation still required")

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--tej-status",action="store_true")
    p.add_argument("--yahoo",action="store_true")
    p.add_argument("--expected",type=dt.date.fromisoformat)
    args=p.parse_args()
    self_test()
    if args.tej_status and not tej_status(): raise SystemExit(1)
    if args.yahoo:
        if not args.expected or args.expected>dt.datetime.now(IST).date(): p.error("Supply verified completed session date")
        yahoo(args.expected)
