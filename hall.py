"""ЭХО • локальное приложение для Windows."""
import ctypes
import http.server
import json
import mimetypes
import os
from pathlib import Path
import secrets
import subprocess
import sys
import threading
import time
import urllib.parse
import webbrowser

BASE = Path(sys.executable if getattr(sys,'frozen',False) else __file__).resolve().parent
PACKAGED = Path(__file__).resolve().parent
RESOURCES = PACKAGED if (PACKAGED/'web/index.html').is_file() else BASE
# Vosk uses relative paths. Single-file builds unpack into a private temporary directory.
os.chdir(RESOURCES)
if RESOURCES == BASE:
    sys.path.insert(0,str(BASE/'lib'))
else:
    import lyrics_provider
    lyrics_provider.ROOT = BASE/'lyrics'
WEB = RESOURCES/'web'


def open_window(url):
    for folder in ('ProgramFiles(x86)','ProgramFiles','LOCALAPPDATA'):
        exe = Path(os.environ.get(folder,''))/'Microsoft/Edge/Application/msedge.exe'
        if exe.is_file():
            subprocess.Popen([str(exe),'--app='+url,'--window-size=1540,900',
                              '--no-first-run','--no-default-browser-check'],cwd=str(BASE))
            return
    webbrowser.open(url)


class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self,*args):
        pass

    def valid(self):
        return (self.headers.get('Host') == self.server.host and
                self.path.startswith('/'+self.server.key+'/') and
                self.headers.get('Origin',self.server.origin)==self.server.origin)

    def send_body(self, data, kind='application/json'):
        self.send_response(200)
        self.send_header('Content-Type',kind)
        self.send_header('Content-Length',str(len(data)))
        self.send_header('Cache-Control','no-store')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Content-Security-Policy',
            "default-src 'self'; style-src 'self' 'unsafe-inline'; media-src blob: 'self'; img-src data: 'self'; frame-ancestors 'none'")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if not self.valid():
            return self.send_error(404)
        key = urllib.parse.unquote(self.path.split('?',1)[0].split('/',2)[-1])
        if key == 'stream':
            self.send_response(200)
            self.send_header('Content-Type','text/event-stream')
            self.send_header('Cache-Control','no-cache')
            self.send_header('Connection','close')
            self.end_headers()
            self.close_connection = True
            try:
                while not self.server.engine.stop.is_set():
                    state = self.server.engine.snapshot()
                    state['login'] = self.server.login.public()
                    data = json.dumps(state,ensure_ascii=False)
                    self.wfile.write(('data:'+data+'\n\n').encode())
                    self.wfile.flush()
                    self.server.active = time.monotonic()
                    time.sleep(.032)
            except OSError:
                pass
            return
        if key=='saved':
            from lyrics_provider import load
            body=load(self.server.engine.media.copy(),self.server.login)
            return self.send_body(json.dumps(body,ensure_ascii=False).encode())
        file = (WEB / (key or 'index.html')).resolve()
        if not file.is_relative_to(WEB) or not file.is_file():
            return self.send_error(404)
        kind = 'text/javascript' if file.suffix=='.js' else mimetypes.guess_type(str(file))[0]
        self.send_body(file.read_bytes(),kind or 'application/octet-stream')

    def do_POST(self):
        if (not self.valid() or self.path!='/'+self.server.key+'/control'
                or self.headers.get('Origin')!=self.server.origin
                or self.headers.get_content_type()!='application/json'):
            return self.send_error(403)
        try:
            length=int(self.headers.get('Content-Length',0))
            if not 0 < length < 512:
                return self.send_error(400)
            item=json.loads(self.rfile.read(length))
        except ValueError:
            return self.send_error(400)
        if not isinstance(item,dict) or not isinstance(item.get('cmd'),str):
            return self.send_error(400)
        cmd=item['cmd']
        e = self.server.engine
        if cmd in ('login','abortLogin','logout'):
            login=self.server.login
            if cmd=='login':
                login.start(remember=item.get('remember') is True)
            elif cmd=='abortLogin':
                login.abort()
            else:
                login.logout()
                from lyrics_provider import clear_cache
                clear_cache()
        elif cmd in ('toggle_play_pause','skip_next','skip_previous'):
            e.transport.put(cmd)
        elif cmd=='mic':
            e.mic_until = time.monotonic()+1.1 if item.get('on') else 0
        elif cmd=='monitor':
            e.monitor = bool(item.get('on'))
        elif cmd in ('callout','warm'):
            gain=item.get('gain',.28)
            if type(gain) not in (int,float) or not 0 <= gain <= 1:
                return self.send_error(400)
            self.server.audience.request(item.get('word',''),cmd=='callout',gain)
            return self.send_body(json.dumps({'error':self.server.audience.failed}).encode())
        elif cmd=='output':
            idx = item.get('value')
            if type(idx) is not int or (idx != -1 and not any(idx==d[0] for d in e.outs)):
                return self.send_error(400)
            e.selected = idx
        else:
            return self.send_error(400)
        self.send_body(b'{}')


def main():
    from sound import Engine
    from audience import Audience
    from music_login import Login
    debug = '--test' in sys.argv
    if '--check' in sys.argv:
        # Check the shipped TLS files and SDK offline. Never request a login in --check.
        import ssl
        import certifi
        from music_login import client
        https = ssl.create_default_context(cafile=certifi.where())
        music = client()
        e = Engine()
        e.start()
        time.sleep(2.4)
        from sound import Commands
        audience=Audience()
        audience.request('Проверка')
        audience.pending.join()
        probe = dict(outputs=len(e.outs), audio_error=e.error, yandex=bool(e.media),
                     microphone=bool(e.mic_name), speech=bool(Commands().model),
                     crowdVoice=not audience.failed, https=https.check_hostname,
                     musicLogin=callable(music.request_device_code) and callable(music.poll_device_token))
        (BASE/'tests').mkdir(exist_ok=True)
        (BASE/'tests'/'check.json').write_text(json.dumps(probe),encoding='utf-8')
        e.stop.set()
        time.sleep(.8)
        return
    app = http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler)
    app.host = '127.0.0.1:'+str(app.server_port)
    app.origin = 'http://'+app.host
    app.key = secrets.token_urlsafe(24)
    app.engine = Engine()
    app.login = Login()
    app.audience = Audience()
    app.engine.start()
    app.active = time.monotonic()+28
    url = app.origin+'/'+app.key+'/'
    worker = threading.Thread(target=app.serve_forever,daemon=True)
    worker.start()
    if debug:
        print(url,flush=True)
    else:
        open_window(url)
    try:
        while time.monotonic()-app.active < (50 if debug else 8):
            time.sleep(.5)
    finally:
        app.login.abort()
        app.engine.stop.set()
        app.shutdown()
        app.server_close()
        time.sleep(.4)


if __name__=='__main__':
    try:
        main()
    except Exception as e:
        if '--test' in sys.argv:
            raise
        ctypes.windll.user32.MessageBoxW(None,str(e),'ЭХО · Не удалось запустить зал',16)
