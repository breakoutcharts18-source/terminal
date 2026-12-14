"""Read locally supplied NSE CM UDiFF final bhavcopy ZIP files.
No network access, no publication. Use only files obtained and used with permission.
"""
import argparse, csv, datetime as dt, io, json, math, pathlib, zipfile
from nse_ingest import atomic

FIELDS=('TradDt','TckrSymb','SctySrs','OpnPric','HghPric','LwPric','ClsPric','TtlTradgVol')
def read_archive(path):
    with zipfile.ZipFile(path) as z:
        files=[x for x in z.infolist() if not x.is_dir() and x.filename.lower().endswith('.csv')]
        if len(files)!=1 or files[0].file_size>30_000_000: raise ValueError('Unexpected archive contents')
        with z.open(files[0]) as raw:
            reader=csv.DictReader(io.TextIOWrapper(raw,encoding='utf-8-sig'))
            if not set(FIELDS)<=set(reader.fieldnames or []): raise ValueError('Unexpected UDiFF header')
            result={}; days=set()
            for row in reader:
                if row['SctySrs'].strip()!='EQ': continue
                d=dt.date.fromisoformat(row['TradDt']).isoformat()
                days.add(d)
                symbol=row['TckrSymb'].strip().upper()
                o,h,l,c,v=(float(row[k]) for k in FIELDS[3:])
                if not all(math.isfinite(x) for x in (o,h,l,c,v)) or not (0<l<=min(o,c)<=max(o,c)<=h and v>=0): continue
                value=[d,o,h,l,c,v]
                if symbol in result and result[symbol]!=value: raise ValueError('Conflicting EQ records')
                result[symbol]=value
            if len(days)!=1 or not result: raise ValueError('Archive session not verified')
            return result

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--archives',required=True,type=pathlib.Path)
    p.add_argument('--output',required=True,type=pathlib.Path)
    a=p.parse_args()
    data={}
    for f in sorted(a.archives.glob('*.zip')):
        for symbol,row in read_archive(f).items():
            history=data.setdefault(symbol,{})
            if row[0] in history and history[row[0]]!=row: raise ValueError('Conflicting archives')
            history[row[0]]=row
    if not data: raise ValueError('No archives supplied')
    atomic(a.output,{'format':'breakouts-eod-v1','source':'NSE CM UDiFF final bhavcopy (local archives)','adjusted':False,'data':{s:[r[d] for d in sorted(r)] for s,r in data.items()}})
    print('Local archive conversion complete; symbols:',len(data))
if __name__=='__main__': main()
