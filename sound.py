"""Local volume analysis, media transport and push-to-talk. No waveform leaves this process."""
import asyncio
import contextlib
import ctypes as c
from datetime import datetime, timezone
from importlib.util import find_spec
import json
import io
import wave
import winsound
import os
from pathlib import Path
import queue
import threading
import time

import numpy as np
import pyaudiowpatch as pa


def empty():
    return dict(level=0, bass=0, mid=0, high=0, vocal=0, spectrum=[0]*24, bpm=0, beat=0)


def voice_monitor(data):
    """Optional one-shot monitor through a short stereo room response, after mic close."""
    room=np.zeros((len(data)+8200,2),dtype=np.float32)
    for channel in (0,1):
        for i,(lag,amount) in enumerate(((0,.56),(680,.12),(1210,.084),(2150,.078),
                                         (3160,.05),(4090,.046),(5170,.026),(7450,.018))):
            start=lag+channel*i*71
            room[start:start+len(data),channel]+=data*amount
    wav=io.BytesIO()
    with wave.open(wav,'wb') as output:
        output.setparams((2,2,16000,0,'NONE',''))
        output.writeframes((np.clip(room,-.7,.7)*32767).astype('<i2').tobytes())
    with contextlib.suppress(RuntimeError):
        winsound.PlaySound(wav.getvalue(),winsound.SND_MEMORY|winsound.SND_NODEFAULT)


class Analyzer:
    """Short time FFT + positive spectral flux and a rolling tempo estimate."""
    def __init__(self, rate):
        self.rate = rate
        self.hop = int(rate / 50)
        # A 20 ms WASAPI block can exceed 2048 samples on 176.4/192 kHz outputs.
        self.n = max(2048, 1 << (self.hop - 1).bit_length())
        self.samples = np.zeros(self.n, np.float32)
        self.window = np.hanning(self.n)
        freq = np.fft.rfftfreq(self.n, 1 / rate)
        self.edges = np.unique(np.searchsorted(freq, np.geomspace(32, 14500, 27)))
        self.mask = [(freq >= a) & (freq < b) for a,b in
                     [(35,160),(160,2200),(2500,12000),(300,1500)]]
        self.last = np.zeros(len(freq))
        self.flux = np.zeros(500)
        self.frame = self.beat = 0
        self.lastbeat = -50
        self.bpm = 0
        self.norm = np.array([.055,.035,.02,.018])
        self.power = np.zeros(4)
        self.avg = .1

    def process(self, mono):
        self.frame += 1
        self.samples[:-self.hop] = self.samples[self.hop:]
        self.samples[-self.hop:] = mono
        fft = np.abs(np.fft.rfft(self.samples * self.window)) / (self.n * .43)
        rms = float(np.sqrt(np.mean(mono*mono)))
        self.avg = max(rms, .996 * self.avg, .025)
        gate = min(1., max(0., (rms-.0006)*250))
        level = min(1., (rms/self.avg)**.65 * 1.18) * gate
        raw = np.array([np.linalg.norm(fft[m]) for m in self.mask])
        self.norm = np.maximum(np.maximum(raw, self.norm*.995),[.012,.01,.004,.01])
        x = (raw / self.norm)**.75 * gate
        self.power += np.where(x > self.power,.70,.19) * (x-self.power)
        bands = np.add.reduceat(fft*fft, self.edges[:-1]) ** .5
        bars = np.interp(np.linspace(0,len(bands)-1,24), np.arange(len(bands)), bands)
        bars = (np.minimum(1, (bars/self.avg * 2.8)**.56) * gate).round(3)
        f = np.log1p(fft[:300]*300)
        onset = np.maximum(0, f-self.last[:300])
        self.flux[:-1] = self.flux[1:]
        self.flux[-1] = (onset.sum()+onset[:8].sum()*3)*gate
        self.last = f
        near = self.flux[-35:-1]
        if (self.frame-self.lastbeat > 11 and self.flux[-1] > max(1.0,near.mean()+near.std()*1.25)
                and (x[0]>.24 or level>.55)):
            self.lastbeat = self.frame
            self.beat += 1
        if self.frame % 40 == 0 and self.frame >= 150:
            env = self.flux - self.flux.mean()
            ac = np.correlate(env,env,'full')[len(env)-1:]
            lags = np.arange(16, 43)
            scores = (ac[lags]+.44*ac[2*lags]+.15*ac[3*lags]) / max(.001, ac[0])
            lag = lags[np.argmax(scores)]
            if scores.max()>.085:
                delta = (ac[lag-1]-ac[lag+1])/(2*(2*ac[lag]-ac[lag-1]-ac[lag+1])+1e-8)
                tempo = round(3000 / (lag-np.clip(delta,-.5,.5)))
                self.bpm = tempo if abs(self.bpm-tempo)>6 else round(.6*self.bpm+.4*tempo)
        low,mid,hi,voice = self.power.round(4).tolist()
        return dict(level=round(level,3), bass=low, mid=mid, high=hi,
                    vocal=round(voice*min(1.,(raw[3]+.002)/(raw[0]*.15+.003)),3),
                    spectrum=bars.tolist(), bpm=int(self.bpm), beat=self.beat)


class Commands:
    words = {
        'hands':'руки вверх|поднимите руки|руки|выше',
        'jump':'прыгаем|прыгай|прыжок|погнали|давайте прыгать|прыжки',
        'sing':'поём|поем|пойте|вместе|пой со мной|хором',
        'light':'фонари|фонарики|телефоны|огни|свет',
        'wave':'волна|волну|дайте волну',
        'cheer':'как дела|громче|давайте|шум|шуму|привет|вы здесь|как вы|ещё'
    }

    def __init__(self):
        folder = Path('lib/vosk').resolve()
        if not (folder/'libvosk.dll').is_file():
            spec = find_spec('vosk')
            if not spec or not spec.origin:
                raise OSError('Vosk is not installed')
            folder = Path(spec.origin).parent
        if not Path('speech/am/final.mdl').is_file():
            raise OSError('Run tools/speech_model.py first')
        with os.add_dll_directory(str(folder)):
            v = c.CDLL(str(folder/'libvosk.dll'))
        def bind(name, res, *args):
            fn = getattr(v,'vosk_'+name)
            fn.argtypes, fn.restype = args,res
            return fn
        p,s,i = c.c_void_p,c.c_char_p,c.c_int
        bind('set_log_level',None,i)(-1)
        self.model = bind('model_new',p,s)(b'speech')
        if not self.model:
            raise OSError('speech model')
        self.new = bind('recognizer_new_grm',p,p,c.c_float,s)
        self.accept = bind('recognizer_accept_waveform',i,p,s,i)
        self.final = bind('recognizer_final_result',s,p)
        self.free = bind('recognizer_free',None,p)
        self.grammar = json.dumps('|'.join(self.words.values()).split('|')+['[unk]'],
                                  ensure_ascii=False).encode()

    def recognize(self, samples):
        rec = self.new(self.model, 16000, self.grammar)
        if not rec:
            return 'cheer'
        try:
            self.accept(rec, samples, len(samples))
            words = json.loads(self.final(rec))['text'].split()
            for cmd,phrases in self.words.items():
                if any(word in phrases.replace('|',' ').split() for word in words):
                    return cmd
            return 'cheer'
        finally:
            self.free(rec)


class Engine:
    def __init__(self):
        self.audio = empty()
        self.media = {}
        self.source = ''
        self.outs = []
        self.selected = -1
        self.error = ''
        self.mic_name = ''
        self.mic_level = 0.
        self.mic_until = 0.
        self.mic_on = False
        self.monitor = False
        self.intent = [0,'']
        self.transport = queue.Queue()
        self.voice_data = queue.Queue(maxsize=3)
        self.stop = threading.Event()

    def start(self):
        for fn in (self.audio_worker,self.voice_worker,self.media_worker):
            threading.Thread(target=fn,daemon=True).start()

    def event(self, name):
        self.intent = [self.intent[0]+1,name]

    def snapshot(self):
        media = self.media.copy()
        mark = media.pop('sampleTime',None)
        if media.get('playing') and mark:
            pos=media['position']+max(0,time.monotonic()-mark)
            media['position']=round(min(pos,media.get('duration') or pos),3)
        return dict(audio=self.audio, media=media, source=self.source,
                    devices=self.outs, error=self.error, mic=self.mic_level,
                    micOpen=self.mic_on, micName=self.mic_name, intent=self.intent)

    def voice_worker(self):
        try:
            recognizer = Commands()
        except Exception:
            recognizer = None
        while not self.stop.is_set():
            try:
                samples,rate,monitor = self.voice_data.get(timeout=.5)
            except queue.Empty:
                continue
            try:
                resampled = np.interp(np.arange(0,len(samples),rate/16000),
                                        np.arange(len(samples)), samples)
                pcm = np.clip(resampled*32767, -32768,32767).astype('<i2').tobytes()
                if monitor and self.monitor:
                    threading.Thread(target=voice_monitor,args=(resampled,),daemon=True).start()
                self.event(recognizer.recognize(pcm) if recognizer else 'cheer')
            except Exception:
                self.event('cheer')
            finally:
                samples = pcm = resampled = None

    def audio_worker(self):
        while not self.stop.is_set():
            try:
                with pa.PyAudio() as host:
                    self.capture(host)
            except Exception as exc:
                self.error = str(exc)[:120]
                self.audio = empty()
                self.mic_on = False
                self.stop.wait(2)

    def capture(self,host):
        devices = list(host.get_loopback_device_info_generator())
        self.outs = [[d['index'],d['name'].replace(' [Loopback]','')] for d in devices]
        wanted = self.selected
        dev = next((d for d in devices if d['index']==wanted), None)
        if not dev:
            dev = host.get_default_wasapi_loopback()
        self.source = dev['name'].replace(' [Loopback]','')
        mic_index = host.get_host_api_info_by_type(pa.paWASAPI)['defaultInputDevice']
        mic = host.get_device_info_by_index(mic_index) if mic_index >= 0 else None
        self.mic_name = mic['name'] if mic else ''
        rate = int(dev['defaultSampleRate'])
        analyzer = Analyzer(rate)
        def open_device(d):
            return host.open(input=True, input_device_index=d['index'],
                             rate=int(d['defaultSampleRate']),format=pa.paFloat32,
                             channels=d['maxInputChannels'],frames_per_buffer=512)
        def read(stream,n,d):
            data=stream.read(n,exception_on_overflow=False)
            return np.frombuffer(data,dtype=np.float32).reshape(-1,d['maxInputChannels']).mean(1)
        loop = open_device(dev)
        speech = None
        self.error = ''
        last = time.monotonic()
        try:
            while not self.stop.is_set() and wanted == self.selected:
                now = time.monotonic()
                count = loop.get_read_available()
                if count >= analyzer.hop:
                    if count > rate*.25:
                        loop.read(count-analyzer.hop,exception_on_overflow=False)
                    self.audio = analyzer.process(read(loop,analyzer.hop,dev))
                    last = now
                elif now-last > .25 and self.audio['level']!=0:
                    self.audio = empty()
                if now < self.mic_until:
                    try:
                        if speech is None:
                            if not mic:
                                raise OSError('No microphone')
                            speech = open_device(mic)
                            self.mic_on = True
                            chunks, peak, started = [],0,now
                        available = speech.get_read_available()
                        if available > 0:
                            chunk = read(speech, available, mic)
                            chunks.append(chunk)
                            val = min(1.,float(np.sqrt(np.mean(chunk**2)))*10)
                            self.mic_level = round(max(val,self.mic_level*.83),3)
                            peak = max(peak,val)
                        if now-started >= 10:
                            self.mic_until = 0
                    except Exception:
                        self.event('noMic')
                        self.mic_until = 0
                elif speech is not None:
                    speech.close()
                    speech = None
                    self.mic_on = False
                    self.mic_level = 0.
                    if chunks and peak>.035 and not self.voice_data.full():
                        self.voice_data.put((np.concatenate(chunks),int(mic['defaultSampleRate']),self.monitor))
                    else:
                        self.event('quiet')
                    chunks.clear()
                    chunk=None
                if count < analyzer.hop:
                    self.stop.wait(.006)
        finally:
            if speech is not None:
                speech.close()
            self.mic_on = False
            loop.close()

    def media_worker(self):
        asyncio.run(self.poll_player())

    async def poll_player(self):
        from winrt.windows.media.control import GlobalSystemMediaTransportControlsSessionManager as Manager
        manager = None
        while not self.stop.is_set():
            try:
                if manager is None:
                    manager = await Manager.request_async()
                session = next((s for s in manager.get_sessions()
                                if 'yandex' in s.source_app_user_model_id.lower()
                                and 'music' in s.source_app_user_model_id.lower()),None)
                while not self.transport.empty():
                    command = self.transport.get_nowait()
                    if session:
                        await getattr(session, 'try_'+command+'_async')()
                if session:
                    state = session.get_playback_info()
                    playing = int(state.playback_status)==4
                    info = await session.try_get_media_properties_async()
                    timeline = session.get_timeline_properties()
                    duration = timeline.end_time.total_seconds()
                    pos = timeline.position.total_seconds()
                    age = (datetime.now(timezone.utc)-timeline.last_updated_time).total_seconds()
                    if playing and 0 <= age < max(30,duration):
                        pos += age
                    self.media = dict(title=info.title,artist=info.artist,playing=playing,
                                      position=round(min(pos,duration or pos),3),duration=duration,
                                      sampleTime=time.monotonic())
                else:
                    self.media = {}
            except Exception:
                self.media = {}
                manager = None
            await asyncio.sleep(.40 if self.media else 1.1)
