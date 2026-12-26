"""Exercise the real HTTP and session handlers with synthetic media and account data."""
import os
from pathlib import Path
import queue
import secrets
import threading
import sys
from types import SimpleNamespace

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import hall
import music_login
import lyrics_provider as provider
from login import Device


class TestEngine:
    def __init__(self):
        self.stop=threading.Event()
        self.outs=[[1,'Тестовый выход']]
        self.transport=queue.Queue()
        self.media=dict(title='Тест входа',artist='Эхо',duration=45,position=4.2,playing=True)

    def start(self):
        pass

    def snapshot(self):
        return dict(media=self.media,devices=self.outs,mic=0,intent=[0,''],
            audio=dict(beat=1,bpm=120,level=.36,bass=.6,mid=.46,high=.21,vocal=.33,spectrum=[.46]*24))


def text(source):
    return {'lrc':'[00:00.00]Тест\n[00:03.00]'+source+'\n[00:07.00]Конец','source':source}


if __name__=='__main__':
    os.environ.pop('ECHO_YANDEX_MUSIC_TOKEN',None)
    provider.ROOT=Path('tests/no-personal-lyrics')
    sys.modules['sound']=SimpleNamespace(Engine=TestEngine)
    sys.modules['audience']=SimpleNamespace(Audience=lambda:SimpleNamespace(request=lambda *args:None,failed=False))
    provider.yandex=lambda title,artist,duration,token:text('Яндекс Музыка') if token=='fixture-account' else None
    provider.lrclib=lambda *args:text('LRCLIB')
    device=Device()
    device.code.expires_in=60
    device.code.interval=3
    session=music_login.Login(Path('tests')/('test-'+secrets.token_hex(8)+'.bin'),lambda:device)
    music_login.Login=lambda:session
    sys.argv.append('--test')
    hall.main()
