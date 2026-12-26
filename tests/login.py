"""Independent account fixtures. Never touch the real account or saved sign-in."""
from pathlib import Path
import tempfile
import threading
import time
from types import SimpleNamespace
import json
import unittest
from unittest.mock import patch
import os
import sys
os.chdir(Path(__file__).resolve().parents[1])
sys.path[:0]=['.','lib']
import lyrics_provider as lp
import music_login as auth


class Device:
    def __init__(self):
        self.code=SimpleNamespace(user_code='TEST-EXAMPLE', verification_url='https://ya.ru/device',
            interval=1,expires_in=5,device_code='server-only')
    def request_device_code(self,device_name):
        return self.code
    def poll_device_token(self,value):
        assert value=='server-only'
        return SimpleNamespace(access_token='fixture-account',expires_in=100)


class AccountTests(unittest.TestCase):
    def setUp(self):
        env=patch.dict(os.environ,{'ECHO_YANDEX_MUSIC_TOKEN':''})
        env.start()
        self.addCleanup(env.stop)
        tmp=tempfile.TemporaryDirectory(dir='tests')
        self.addCleanup(tmp.cleanup)
        self.file=Path(tmp.name)/'storage.bin'
        self.device=Device()
        self.login=auth.Login(self.file,lambda:self.device)
        lp.clear_cache()
        self.media=dict(title='Тест',artist='Эхо',duration=175)

    def tearDown(self):
        self.login.abort()
        lp.clear_cache()

    def wait(self,state):
        for i in range(160):
            if self.login.public()['state']==state:
                return
            time.sleep(.02)
        self.fail(self.login.public()['state'])

    def test_device_login_persistence_and_logout(self):
        self.login.start(True)
        self.wait('pending')
        self.assertNotIn('server-only',json.dumps(self.login.public()))
        self.wait('connected')
        self.assertNotIn('fixture-account',json.dumps(self.login.public()))
        self.assertNotIn(b'fixture-account',self.file.read_bytes())
        again=auth.Login(self.file)
        self.assertEqual(again.credentials()[0],'fixture-account')
        again.logout()
        self.assertFalse(self.file.exists())
        self.assertEqual(again.public()['state'],'off')

    def test_session_sources_and_login_invalidation(self):
        with patch.object(lp,'lrclib',return_value={'lrc':'[00:04.00]Тест','source':'LRCLIB'}), \
             patch.object(lp,'yandex',return_value={'lrc':'[00:03.00]Тест','source':'Яндекс Музыка'}) as y:
            self.assertEqual(lp.load(self.media,self.login)['source'],'LRCLIB')
            self.login.start(False)
            self.wait('connected')
            self.assertFalse(self.file.exists())
            self.assertEqual(lp.load(self.media,self.login)['source'],'Яндекс Музыка')
            y.assert_called_once()
            self.login.logout()
            self.assertEqual(lp.load(self.media,self.login)['source'],'LRCLIB')

    def test_reject_foreign_url(self):
        self.device.code.verification_url='https://ya.ru.example.org/device'
        self.login.start(False)
        self.wait('error')
        self.assertNotIn('url',self.login.public())

    def test_logout_while_lyrics_are_loading(self):
        started=threading.Event()
        release=threading.Event()
        cleared=threading.Event()
        answers=[]
        def delayed(*args):
            started.set()
            release.wait(3)
            return {'source':'Яндекс Музыка','lrc':'[00:00.00]Тест'}
        self.login.token='fixture'
        with patch.object(lp,'yandex',side_effect=delayed):
            fetch=threading.Thread(target=lambda:answers.append(lp.load(self.media,self.login)))
            fetch.start()
            self.assertTrue(started.wait(1))
            self.login.logout()
            clear=threading.Thread(target=lambda:(lp.clear_cache(),cleared.set()))
            clear.start()
            try:
                self.assertTrue(cleared.wait(1))
            finally:
                release.set()
                fetch.join(2)
                clear.join(2)
        self.assertEqual(answers[0].get('error'),'changed')
        self.assertNotIn('lrc',answers[0])
        self.assertFalse(lp._cache)

    def test_abort(self):
        self.login.start(True)
        self.wait('pending')
        self.login.abort()
        self.assertEqual(self.login.public()['state'],'off')
        self.assertNotIn('code',self.login.public())

    def test_expired_code(self):
        self.device.code.expires_in=1
        self.login.start(False)
        self.wait('expired')
        self.assertIsNone(self.login.credentials()[0])

    def test_invalid_token(self):
        from yandex_music.exceptions import UnauthorizedError
        self.login.token='fixture'
        with patch.object(lp,'yandex',side_effect=UnauthorizedError('fixture')):
            self.assertEqual(lp.load(self.media,self.login)['error'],'expired')
        self.assertIsNone(self.login.credentials()[0])

    def test_cancel_during_poll(self):
        entered=threading.Event()
        resume=threading.Event()
        def slow_poll(code):
            entered.set()
            resume.wait(2)
            return SimpleNamespace(access_token='fixture',expires_in=60)
        self.device.poll_device_token=slow_poll
        self.login.start(True)
        self.assertTrue(entered.wait(2))
        self.login.abort()
        resume.set()
        time.sleep(.05)
        self.assertFalse(self.file.exists())
        self.assertIsNone(self.login.credentials()[0])


if __name__=='__main__':
    unittest.main()
