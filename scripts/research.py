"""Pull public NSE RSS headlines and filing pointers for the scheduled Pages build."""
import datetime as dt
import email.utils
import html
import json
import pathlib
import re
import sys
import time
import urllib.request
import urllib.parse
import xml.etree.ElementTree as ET

ROOT = 'https://nsearchives.nseindia.com/content/RSS/'
PREV = 'https://breakoutcharts18-source.github.io/terminal/data/disclosures.json'
FEEDS = {
    'Announcement':'Online_announcements.xml', 'Financial results':'Financial_Results.xml',
    'Board meeting':'Board_Meetings.xml', 'Shareholding':'Shareholding_Pattern.xml',
    'Corporate action':'Corporate_action.xml', 'Annual report':'Annual_Reports.xml'
}
IST = dt.timezone(dt.timedelta(hours=5,minutes=30))

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None

def get(url):
    req=urllib.request.Request(url,headers={'User-Agent':'BreakoutCharts-RSS/1.0 (+https://breakoutcharts18-source.github.io/terminal/)'})
    with urllib.request.build_opener(NoRedirect()).open(req,timeout=12) as res:
        raw=res.read(12000001)
    if len(raw)>12000000:
        raise ValueError('input too large')
    return raw

def clean(value):
    return ' '.join(re.sub('<[^>]*>', ' ',html.unescape(str(value or ''))).split())

def url_ok(link):
    try:
        u=urllib.parse.urlsplit(link)
        return u.scheme=='https' and u.hostname in {'nsearchives.nseindia.com','www.nseindia.com','nseindia.com','archives.nseindia.com','www.nseindia.in','nsearchives.nseindia.in'} and not u.username and len(link)<1000
    except ValueError:
        return False

def timestamp(value):
    try:
        t=email.utils.parsedate_to_datetime(value.replace(' IST',' +0530'))
    except (ValueError,TypeError,IndexError):
        try:
            t=dt.datetime.fromisoformat(value)
        except ValueError:
            return ''
    return (t if t.tzinfo else t.replace(tzinfo=IST)).astimezone(IST).isoformat(timespec='seconds')

def parse(raw,kind):
    if re.search(br'<!ENTITY|<!DOCTYPE',raw,re.I):
        raise ValueError('DTD not accepted')
    root=ET.fromstring(raw)
    items=root.findall('.//item')
    out=[]
    for item in items:
        fields={el.tag.split('}')[-1].lower():clean(el.text) for el in item}
        title=fields.get('title','')
        desc=fields.get('description','')
        date=timestamp(fields.get('pubdate',''))
        link=fields.get('link','').replace('http://','https://',1)
        if not title or not date:
            continue
        if not url_ok(link):
            link='https://www.nseindia.com/rss-feed'
        label=kind
        if kind=='Announcement':
            for pattern,name in [(r'concall|transcript|investor meet|earnings call|analyst','Investor update'),
                                 (r'financial results|quarterly results','Results announcement'),
                                 (r'order win|order received|receipt of order|bagging of orders','Order update'),
                                 (r'credit rating','Credit rating'),(r'presentation','Presentation'),
                                 (r'dividend','Dividend'),(r'acquisition','Acquisition')]:
                if re.search(pattern,desc,re.I):
                    label=name
                    break
        out.append({'date':date,'kind':label,'title':title[:160],'url':link,'feed':kind})
    return out,len(items)

def merge(rows,now):
    floor=(now-dt.timedelta(days=120)).date().isoformat()
    latest=(now+dt.timedelta(hours=1)).isoformat(timespec='seconds')
    unique={}
    for v in rows:
        if not isinstance(v,dict) or any(not isinstance(v.get(k),str) for k in ('date','kind','title','url','feed')):
            continue
        if v['feed'] not in FEEDS or not url_ok(v['url']) or not floor<=v['date']<=latest:
            continue
        unique[v['date'],v['title'],v['url'],v['feed']]=v
    return [unique[k] for k in sorted(unique,reverse=True)[:18000]]

def build(dest):
    now=dt.datetime.now(IST)
    try:
        prev=json.loads(get(PREV))
        if prev.get('schema')!=1 or not isinstance(prev.get('rows'),list):
            raise ValueError('No archive')
    except Exception:
        prev={}
    rows=prev.get('rows',[])
    status={}
    for kind,name in FEEDS.items():
        time.sleep(.35)
        try:
            raw=get(ROOT+name)
            entries,n=parse(raw,kind)
            print('RSS',kind,len(entries),'of',n,'items',json.dumps(entries[:1])[:340])
            if not entries:
                raise ValueError('No dated items')
            rows.extend(entries)
            status[kind]={'ok':True,'rows':len(entries),'latest':max(e['date'] for e in entries)}
        except Exception as exc:
            print('RSS',kind,type(exc).__name__,str(exc)[:85])
            status[kind]={'ok':False,'latest':prev.get('feeds',{}).get(kind,{}).get('latest')}
    result={'schema':1,'checked':now.isoformat(timespec='seconds'),'feeds':status,'rows':merge(rows,now)}
    dest.parent.mkdir(parents=True,exist_ok=True)
    dest.write_text(json.dumps(result,separators=(',',':')),encoding='utf-8')
    print('RSS archive',len(result['rows']),'headlines')

if __name__=='__main__':
    build(pathlib.Path(sys.argv[1]))
