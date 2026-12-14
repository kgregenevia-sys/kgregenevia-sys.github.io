# Lokalny serwer udający Graph API Meta — tylko do testów automatycznych.
import json, sys, itertools
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
LOG=[]; cnt=itertools.count(1)
class H(BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def _send(self,code,obj):
        b=json.dumps(obj).encode(); self.send_response(code); self.send_header('content-type','application/json'); self.send_header('content-length',str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        p=self.path
        if p.startswith('/__log'): return self._send(200,LOG)
        LOG.append({'m':'GET','path':p})
        if '/access_token' in p and 'graph.instagram.com' in p: return self._send(200,{'access_token':'IGAA_long_test','expires_in':5184000})
        if '/refresh_access_token' in p: return self._send(200,{'access_token':'IGAA_refreshed','expires_in':5184000})
        if '/me?' in p: return self._send(200,{'user_id':'17841400000000001','username':'zielonamama33','account_type':'MEDIA_CREATOR'})
        if 'fields=username' in p: return self._send(200,{'username':'klientka_ania','name':'Ania'})
        return self._send(404,{'error':{'message':'not mocked'}})
    def do_POST(self):
        n=int(self.headers.get('content-length') or 0); raw=self.rfile.read(n).decode() if n else ''
        p=self.path
        if p.startswith('/__reset'): LOG.clear(); return self._send(200,{'ok':True})
        try: body=json.loads(raw) if raw and raw[0]=='{' else raw
        except Exception: body=raw
        LOG.append({'m':'POST','path':p,'body':body,'auth':self.headers.get('authorization')})
        if p.startswith('/api.instagram.com/oauth/access_token'): return self._send(200,{'access_token':'IGQ_short','user_id':123,'permissions':['instagram_business_basic']})
        if 'subscribed_apps' in p: return self._send(200,{'success':True})
        if p.endswith('/replies'): return self._send(200,{'id':'reply%d'%next(cnt)})
        if '/messages' in p:
            if isinstance(body,dict) and body.get('messaging_product')=='whatsapp': return self._send(200,{'messages':[{'id':'wamid.%d'%next(cnt)}]})
            txt=(body.get('message') or {}).get('text','') if isinstance(body,dict) else ''
            if 'FORCE_ERROR' in txt: return self._send(400,{'error':{'message':'(#10) test error'}})
            return self._send(200,{'recipient_id':'x','message_id':'mid.test.%d'%next(cnt)})
        return self._send(404,{'error':{'message':'not mocked'}})
ThreadingHTTPServer(('127.0.0.1',9911),H).serve_forever()
