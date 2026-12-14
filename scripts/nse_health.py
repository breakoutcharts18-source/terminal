"""Limited official MCP connectivity diagnostic. Publishes no NSE market data."""
import datetime as dt
import json
import pathlib
import sys
import time
import urllib.error
import urllib.request

ENDPOINT = 'https://mcp.nseindia.in/bhavcopy/cm/mcp'

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

class MCP:
    def __init__(self, report):
        self.report = report
        self.sid = None
        self.version = '2025-03-26'
        self.seq = 0
        self.opener = urllib.request.build_opener(NoRedirect())

    def rpc(self, method, params, notify=False):
        self.seq += 1
        rid = self.seq
        payload = dict(jsonrpc='2.0', method=method, params=params)
        if not notify:
            payload['id'] = rid
        headers = {'Content-Type':'application/json','Accept':'application/json, text/event-stream'}
        if method != 'initialize':
            headers['MCP-Protocol-Version'] = self.version
            if self.sid:
                headers['Mcp-Session-Id'] = self.sid
        req = urllib.request.Request(ENDPOINT, json.dumps(payload).encode(), headers, method='POST')
        step = {'method':method, 'ok':False}
        self.report['steps'].append(step)
        start = time.monotonic()
        try:
            with self.opener.open(req, timeout=15) as r:
                step['http'] = r.status
                if method == 'initialize':
                    self.sid = r.headers.get('Mcp-Session-Id')
                if notify:
                    if r.status not in (200,202,204):
                        raise ValueError('Unexpected notification response')
                    step['ok'] = True
                    return None
                if 'text/event-stream' in r.headers.get('Content-Type','').lower():
                    frame, size, obj = [], 0, None
                    for raw in r:
                        size += len(raw)
                        if size > 2_000_000 or time.monotonic()-start > 25:
                            raise ValueError('Response exceeded diagnostic bounds')
                        line = raw.decode('utf-8').rstrip('\r\n')
                        if not line:
                            if frame:
                                try:
                                    item = json.loads('\n'.join(frame))
                                except ValueError:
                                    item = None
                                if isinstance(item,dict) and item.get('id') == rid:
                                    obj = item
                                    break
                            frame = []
                        elif line.startswith('data:'):
                            frame.append(line[5:].lstrip(' '))
                    if obj is None:
                        raise ValueError('No matching SSE response')
                else:
                    raw = r.read(2_000_001)
                    if len(raw) > 2_000_000:
                        raise ValueError('Response exceeded diagnostic bounds')
                    obj = json.loads(raw)
                if not isinstance(obj,dict) or obj.get('id') != rid or obj.get('jsonrpc') != '2.0':
                    raise ValueError('Invalid JSON-RPC response')
                if obj.get('error') is not None:
                    step['rpc_error_code'] = obj['error'].get('code') if isinstance(obj['error'],dict) else None
                    raise ValueError('Server returned JSON-RPC error')
                if not isinstance(obj.get('result'),dict):
                    raise ValueError('Missing result object')
                step['ok'] = True
                return obj['result']
        except urllib.error.HTTPError as e:
            step['http'] = e.code
            raise ValueError('HTTP '+str(e.code)) from None
        finally:
            step['ms'] = round((time.monotonic()-start)*1000)


def run(client_factory=MCP):
    report = {'schema':1,'diagnostic_version':'3.1','source':'NSE official EOD MCP','checked_at':dt.datetime.now(dt.timezone.utc).isoformat(),
              'status':'failed','steps':[],'sample':'not_run','market_data_published':False}
    try:
        c = client_factory(report)
        init = c.rpc('initialize',{'protocolVersion':c.version,'capabilities':{},'clientInfo':{'name':'breakouts-health','version':'1.0'}})
        c.version = init.get('protocolVersion')
        if c.version not in ('2024-11-05','2025-03-26','2025-06-18','2025-11-25'):
            raise ValueError('Unsupported negotiated protocol version')
        c.rpc('notifications/initialized',{},notify=True)
        tools = []
        cursor = None
        for _ in range(5):
            result = c.rpc('tools/list',{'cursor':cursor} if cursor else {})
            if not isinstance(result.get('tools'),list):
                raise ValueError('Invalid tool list')
            tools.extend(result['tools'])
            cursor = result.get('nextCursor')
            if not cursor:
                break
        report['tool_count'] = len(tools)
        report['tool_names'] = [t['name'] for t in tools if isinstance(t,dict) and isinstance(t.get('name'),str)][:100]
        report['status'] = 'connected' if tools else 'failed'
        report['sample'] = 'not_run_schema_unknown'
        tool = next((t for t in tools if isinstance(t,dict) and t.get('name')=='get_stock_history'),None)
        if tool:
            schema = tool.get('inputSchema',{})
            # Only publish input metadata, not market results or session identifiers.
            def shape(node, depth=0):
                if not isinstance(node,dict) or depth>6:
                    return {}
                out = {k:node[k] for k in ('type','format','pattern','required','description','enum','minItems','maxItems') if k in node}
                if isinstance(node.get('properties'),dict):
                    out['properties'] = {k:shape(v,depth+1) for k,v in node['properties'].items()}
                if isinstance(node.get('items'),dict):
                    out['items'] = shape(node['items'],depth+1)
                for key in ('anyOf','oneOf','allOf'):
                    if isinstance(node.get(key),list):
                        out[key] = [shape(v,depth+1) for v in node[key]]
                if '$ref' in node: out['$ref'] = node['$ref']
                if isinstance(node.get('$defs'),dict):
                    out['$defs'] = {k:shape(v,depth+1) for k,v in node['$defs'].items()}
                return out
            report['history_input_schema'] = shape(schema)
            props = schema.get('properties',{})
            required = schema.get('required',[])
            # Exact live-discovered schema: one symbol, one month, latest data.
            args = {'symbol':'RELIANCE','months':1,'endDate':'today'}
            expected_types = {'symbol':'string','months':'integer','endDate':'string'}
            report['sample_unmapped_required'] = [k for k in required if k not in args]
            compatible = all(isinstance(props.get(k),dict) and props[k].get('type') == typ
                             for k,typ in expected_types.items())
            if compatible and not report['sample_unmapped_required']:
                report['sample_request'] = args
                try:
                    sample = c.rpc('tools/call',{'name':'get_stock_history','arguments':args})
                    report['sample'] = 'tool_error' if sample.get('isError') else ('response_received' if sample.get('content') or sample.get('structuredContent') else 'empty_response')
                    # Report shape only. Never publish market prices or upstream text.
                    report['sample_validation'] = inspect_sample(sample) if report['sample']=='response_received' else 'not_validated'
                except Exception as e:
                    report['sample'] = 'request_failed'
                    report['sample_error'] = safe_error(e)
        if not tool:
            report['sample'] = 'not_run_history_tool_missing'
        if not tools:
            report['error'] = 'Server returned no tools'
    except Exception as e:
        report['error'] = safe_error(e)
    return report


def inspect_sample(sample):
    # Recognise typical JSON OHLCV row objects without disclosing their values.
    # Unknown response formats are explicitly unverified, never false passes.
    import math
    nodes = [sample.get('structuredContent'), sample.get('content')]
    aliases = [('open','o','openprice'),('high','h','highprice'),('low','l','lowprice'),('close','c','closeprice','closingprice'),('volume','v','totaltradedquantity','tottrdqty','tradedquantity')]
    rows = []
    visited = 0
    while nodes and visited < 10000:
        obj = nodes.pop(); visited += 1
        if isinstance(obj,dict):
            norm = {''.join(ch for ch in k.lower() if ch.isalnum()):v for k,v in obj.items() if isinstance(k,str)}
            vals = [next((norm[k] for k in group if k in norm),None) for group in aliases]
            if all(v is not None for v in vals):
                try:
                    o,h,l,c,v = (float(str(x).replace(',','')) for x in vals)
                    if all(math.isfinite(x) for x in (o,h,l,c,v)) and min(o,h,l,c)>0 and l<=min(o,c)<=max(o,c)<=h and v>=0:
                        rows.append(1)
                except (ValueError,TypeError,OverflowError):
                    pass
            nodes.extend(obj.values())
        elif isinstance(obj,list):
            nodes.extend(obj)
        elif isinstance(obj,str) and len(obj)<2_000_000 and obj.lstrip().startswith(('{','[')):
            try:
                nodes.append(json.loads(obj))
            except (ValueError,RecursionError):
                pass
    return 'ohlcv_row_detected' if rows else 'response_received_format_unverified'


def safe_error(e):
    # Never leak arbitrary upstream content, session IDs or request headers into public report.
    if isinstance(e,urllib.error.URLError):
        return 'Network/DNS/TLS connection failed'
    if isinstance(e,TimeoutError):
        return 'Network timeout'
    if isinstance(e,ValueError) and str(e).startswith('HTTP ') and str(e)[5:].isdigit():
        return str(e)
    return type(e).__name__ + ': diagnostic request or response validation failed'

if __name__ == '__main__':
    dest = pathlib.Path(sys.argv[1] if len(sys.argv)>1 else 'nse-health.json')
    report = run()
    dest.parent.mkdir(parents=True,exist_ok=True)
    dest.write_text(json.dumps(report,indent=2)+'\n',encoding='utf-8')
    print(json.dumps(report,indent=2))
