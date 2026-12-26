"""Yandex Music OAuth device authorization. Only short-lived user codes go to the UI."""
import ctypes as c
from ctypes import wintypes as w
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import time
from urllib.parse import urlsplit


class Blob(c.Structure):
    _fields_ = [('size', w.DWORD), ('data', c.c_void_p)]


def dpapi(data, decrypt=False):
    """Encrypt for this Windows user using CryptProtectData. Never show a native prompt."""
    source = c.create_string_buffer(data)
    original, result = Blob(len(data), c.addressof(source)), Blob()
    library = c.WinDLL('crypt32', use_last_error=True)
    fn = library.CryptUnprotectData if decrypt else library.CryptProtectData
    fn.argtypes = [c.POINTER(Blob), c.c_void_p, c.c_void_p, c.c_void_p, c.c_void_p, w.DWORD, c.POINTER(Blob)]
    fn.restype = w.BOOL
    if not fn(c.byref(original), None, None, None, None, 1, c.byref(result)):
        raise c.WinError(c.get_last_error())
    free = c.WinDLL('kernel32').LocalFree
    free.argtypes, free.restype = [w.HLOCAL], w.HLOCAL
    try:
        return c.string_at(result.data, result.size)
    finally:
        free(result.data)


def client():
    from yandex_music import Client
    from yandex_music.utils.request import Request
    return Client(request=Request(timeout=9))


def verification_url(address):
    parsed = urlsplit(address)
    if (parsed.scheme != 'https' or parsed.netloc not in
            {'ya.ru','yandex.ru','oauth.yandex.ru','passport.yandex.ru','yandex.com','oauth.yandex.com'}
            or parsed.path.rstrip('/') not in ('/device', '/activate')):
        raise ValueError('Unsupported verification address')
    return 'https://' + parsed.netloc + parsed.path


class Login:
    def __init__(self, path=None, factory=client):
        self.path = path or Path(os.environ['LOCALAPPDATA'])/'Echo DJ Hall'/'music.bin'
        self.factory = factory
        self.lock = threading.RLock()
        self.cancel = threading.Event()
        self.version = 0
        self.token = None
        self.expires = 0
        self.deadline = 0
        self.ui = {'state':'off'}
        try:
            if self.path.is_file():
                record = json.loads(dpapi(self.path.read_bytes(), decrypt=True))
                self.expires = float(record['expires'])
                if self.expires and self.expires <= time.time():
                    self.path.unlink(missing_ok=True)
                    self.ui = {'state':'expired'}
                elif record['token']:
                    self.token = record['token']
                    self.ui = {'state':'connected','saved':True}
            elif os.getenv('ECHO_YANDEX_MUSIC_TOKEN'):
                self.token = os.getenv('ECHO_YANDEX_MUSIC_TOKEN')
                self.ui = {'state':'connected','env':True}
        except (OSError,ValueError,TypeError,KeyError):
            self.ui = {'state':'restore_error'}

    def persist(self):
        self.path.parent.mkdir(parents=True,exist_ok=True)
        data = dpapi(json.dumps({'token':self.token,'expires':self.expires}).encode())
        filename = None
        try:
            with tempfile.NamedTemporaryFile(dir=self.path.parent,delete=False) as f:
                filename = Path(f.name)
                f.write(data)
            filename.replace(self.path)
        finally:
            if filename:
                filename.unlink(missing_ok=True)

    def public(self):
        with self.lock:
            if self.token and self.expires and self.expires <= time.time():
                self.logout('expired')
            result = dict(self.ui,version=self.version)
            if result['state']=='pending':
                result['left'] = max(0,int(self.deadline-time.monotonic()+.99))
            return result

    def credentials(self):
        with self.lock:
            return self.token,self.version

    def start(self, remember):
        with self.lock:
            if self.token or self.ui['state'] in ('starting','pending'):
                return
            self.cancel.set()
            self.cancel = threading.Event()
            self.ui = {'state':'starting'}
            threading.Thread(target=self.worker,args=(self.cancel,remember),daemon=True).start()

    def worker(self, stop, remember):
        try:
            api = self.factory()
            code = api.request_device_code(device_name='ECHO DJ Hall')
            address = verification_url(code.verification_url)
            deadline = time.monotonic()+max(1,int(code.expires_in))
            with self.lock:
                if stop.is_set():
                    return
                self.deadline = deadline
                self.ui = {'state':'pending','code':code.user_code,'url':address}
            interval = max(1,float(code.interval or 5))
            while not stop.wait(min(interval,max(0,deadline-time.monotonic()))):
                if time.monotonic() >= deadline:
                    break
                token = api.poll_device_token(code.device_code)
                if token is None:
                    continue
                if not token.access_token:
                    raise ValueError('Missing token')
                with self.lock:
                    if stop.is_set():
                        return
                    self.expires = time.time()+token.expires_in if token.expires_in else 0
                    self.token = token.access_token
                    self.version += 1
                    self.ui = {'state':'connected','saved':False}
                    try:
                        if remember:
                            self.persist()
                            self.ui['saved'] = True
                        else:
                            self.path.unlink(missing_ok=True)
                    except OSError:
                        self.ui['storageError'] = True
                    return
            error = 'expired'
        except Exception as exc:
            # Never include API exception strings, OAuth responses or request URLs in UI.
            if '--test' in sys.argv and sys.stderr:
                import traceback
                cause = exc
                for _ in range(8):
                    trace = traceback.extract_tb(cause.__traceback__)
                    frames = [(Path(f.filename).name,f.lineno) for f in trace[-3:]]
                    print('Sign-in diagnostic:',type(cause).__name__,getattr(cause,'errno',None),
                          frames,file=sys.stderr,flush=True)
                    cause = cause.__cause__ or cause.__context__
                    if not cause:
                        break
            error = 'denied' if type(exc).__name__=='DeviceAuthError' else 'error'
        with self.lock:
            if not stop.is_set():
                self.ui = {'state':error}

    def logout(self, state='off', expected=None):
        with self.lock:
            if expected is not None and expected!=self.version:
                return
            self.cancel.set()
            self.version += 1
            self.token = None
            self.expires = 0
            self.ui = {'state':state}
            try:
                self.path.unlink(missing_ok=True)
            except OSError:
                self.ui = {'state':'remove_error'}

    def abort(self):
        with self.lock:
            if self.ui['state'] in ('starting','pending'):
                self.cancel.set()
                self.ui = {'state':'off'}
