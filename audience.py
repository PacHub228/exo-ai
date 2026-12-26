"""Short spoken crowd responses, synthesized locally with the Windows voices."""
import asyncio
from collections import OrderedDict
import io
import queue
import re
import threading
import time
import wave
import winsound

import numpy as np


async def voices(word):
    from winrt.windows.media.speechsynthesis import SpeechSynthesizer
    from winrt.windows.storage.streams import DataReader
    language='ru' if re.search('[а-яё]',word,re.I) else 'en'
    candidates=[v for v in SpeechSynthesizer.all_voices if v.language.startswith(language)]
    if not candidates:
        candidates=list(SpeechSynthesizer.all_voices[:1])
    output=[]
    synth=SpeechSynthesizer()
    for voice in candidates[:2]:
        synth.voice=voice
        stream=await synth.synthesize_text_to_stream_async(word.capitalize()+'!')
        reader=DataReader(stream.get_input_stream_at(0))
        data=bytearray(stream.size)
        await reader.load_async(stream.size)
        reader.read_bytes(data)
        with wave.open(io.BytesIO(data),'rb') as wav:
            samples=np.frombuffer(wav.readframes(wav.getnframes()),dtype='<i2').astype(float)
            samples=samples.reshape((-1,wav.getnchannels())).mean(1)
            rate=wav.getframerate()
        reader.close()
        stream.close()
        edges=np.flatnonzero(abs(samples)>max(25,abs(samples).max()*.018))
        if len(edges)>1:
            samples=samples[max(0,edges[0]-220):edges[-1]+500]
            samples=np.interp(np.arange(0,len(samples),rate/24000),np.arange(len(samples)),samples)
            output.append(samples/max(1.,np.max(abs(samples))))
    synth.close()
    return output


def response(sources):
    if not sources:
        return None
    rng=np.random.default_rng(907)
    size=round(max(len(x) for x in sources)*1.25)+21000
    mix=np.zeros((size,2))
    for k in range(32):
        raw=sources[k%len(sources)]
        pitch=rng.uniform(.94,1.26)
        line=np.interp(np.arange(0,len(raw),pitch),np.arange(len(raw)),raw)
        # A dense unpitched group shout, staggered across the room.
        line=np.tanh(line*3)
        p=rng.uniform(.03,.97)
        start=int(rng.triangular(0,650,3950))
        for ch,level in enumerate([1-p,p]):
            k0=start+round(20*(1-level))
            mix[k0:k0+len(line),ch]+=line*level**.6
    tail=mix.copy()
    for i in range(16):
        lag=int(rng.uniform(1000,9000))
        mix[lag:]+=tail[:-lag,::(-1 if i%2 else 1)]*.145*np.exp(-lag/5400)
    mix/=max(.1,abs(mix).max())
    mix=np.tanh(mix*1.83)*.83
    return (mix*32767).astype('<i2')


def wav_data(mix,gain):
    buffer=io.BytesIO()
    with wave.open(buffer,'wb') as out:
        out.setparams((2,2,24000,0,'NONE',''))
        out.writeframes((mix*gain).astype('<i2').tobytes())
    return buffer.getvalue()


class Audience:
    def __init__(self):
        self.items=OrderedDict()
        self.pending=queue.Queue(10)
        self.last=0
        self.failed=False
        threading.Thread(target=self.worker,daemon=True).start()

    def request(self,phrase,play=False,gain=.28):
        phrase=' '.join(re.findall(r"[^\W\d_]+",str(phrase).casefold()))
        if not phrase or len(phrase)>35 or len(phrase.split())>3:
            return
        if not play and phrase in self.items:
            return
        if play:
            if time.monotonic()-self.last<2.1 or gain<=0:
                return
            self.last=time.monotonic()
        if not self.pending.full():
            self.pending.put((phrase,time.monotonic() if play else 0,min(1,max(0,gain))))

    def worker(self):
        while True:
            phrase,when,gain=self.pending.get()
            try:
                if phrase not in self.items:
                    self.items[phrase]=response(asyncio.run(voices(phrase)))
                    if len(self.items)>16:
                        self.items.popitem(last=False)
                mix=self.items[phrase]
                if mix is not None and when and time.monotonic()-when<.55:
                    winsound.PlaySound(wav_data(mix,gain),winsound.SND_MEMORY|winsound.SND_NODEFAULT)
                self.failed=mix is None
            except Exception:
                self.failed=True
            finally:
                self.pending.task_done()
