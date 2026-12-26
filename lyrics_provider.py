"""Text and timestamps only. The caller passes the active Yandex Music media item."""
import json
import os
from pathlib import Path
import random
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import OrderedDict

ROOT=Path('lyrics')
UA='Echo DJ Hall/2.1 (http://127.0.0.1/echo)'
_lock=threading.Lock()
_fallback_lock=threading.Lock()
_wait_until=0
_cache=OrderedDict()


def clean(text):
    return ' '.join(re.findall(r'[^\W_]+',str(text).casefold().replace('ё','е')))


def artists(value):
    return {clean(n) for n in re.split(r'\s*(?:[,;&/]| feat\.? | ft\.? | x | и )\s*',
                                       value,flags=re.I) if clean(n)}


def match(title,artist,duration,row):
    if not clean(title) or clean(row.get('trackName',''))!=clean(title):
        return None
    singers=artists(artist)
    names=artists(row.get('artistName') or '')
    if not names & singers:
        return None
    length=float(row.get('duration') or 0)
    delta=abs(length-duration) if duration and length else 0
    if delta>3.1:
        return None
    return (bool(row.get('syncedLyrics')),names==singers,bool(length),-delta)


def best(title,artist,duration,rows):
    valid=[]
    for row in rows:
        try:
            score=match(title,artist,duration,row)
            if score is not None and (row.get('syncedLyrics') or row.get('plainLyrics')):
                valid.append((score,row))
        except (AttributeError,TypeError,ValueError):
            continue
    return max(valid,key=lambda item:item[0])[1] if valid else None


def yandex(title,artist,duration,token):
    from yandex_music import Client
    from yandex_music.utils.request import Request
    from yandex_music.exceptions import NotFoundError
    client=Client(token,request=Request(timeout=7))
    answer=client.search(title+' '+artist,type_='track',timeout=5)
    results=(answer.tracks.results if answer and answer.tracks else []) or []
    candidates=[]
    for t in results:
        row={'artistName':', '.join(a.name for a in t.artists if a.name),
             'trackName':t.title,'duration':(t.duration_ms or 0)/1000}
        score=match(title,artist,duration,row)
        if score is not None:
            candidates.append((score,t))
    if not candidates:
        return None
    track=max(candidates,key=lambda item:item[0])[1]
    info=track.lyrics_info
    for fmt in ('LRC','TEXT'):
        if info and fmt=='LRC' and not info.has_available_sync_lyrics:
            continue
        if info and fmt=='TEXT' and not info.has_available_text_lyrics:
            continue
        try:
            response=client.tracks_lyrics(track.id,format_=fmt,timeout=5)
        except NotFoundError:
            continue
        if response:
            # Use a separate request for the temporary, pre-authorized text link.
            if urllib.parse.urlsplit(response.download_url).scheme!='https':
                continue
            with urllib.request.urlopen(response.download_url,timeout=7) as remote:
                value=remote.read(500000).decode('utf-8-sig')
            if value and isinstance(value,str):
                synced=re.search(r'\[\d+:\d+(?:[.,]\d+)?\]',value)
                return {'source':'Яндекс Музыка', 'lrc' if synced else 'plain':value}
    return None


def lrclib(title,artist,duration):
    global _wait_until
    needle=next((x for x in re.split(r'[,;&/]| feat\.? | ft\.? ',artist,flags=re.I)
                 if x.strip()),artist).strip()
    if not needle or not title:
        return None
    if _wait_until>time.monotonic()+1:
        raise TimeoutError('backoff')
    time.sleep(max(0,_wait_until-time.monotonic()))
    query=urllib.parse.urlencode(dict(track_name=title,artist_name=needle))
    request=urllib.request.Request('https://lrclib.net/api/search?'+query,
                  headers={'User-Agent':UA,'Accept':'application/json'})
    try:
        with urllib.request.urlopen(request,timeout=7) as response:
            if response.headers.get_content_type()!='application/json':
                return None
            rows=json.loads(response.read(4_000_000))
    except urllib.error.HTTPError as error:
        if error.code==404:
            return None
        if error.code in (429,503):
            try:
                delay=int(error.headers.get('Retry-After','60'))
            except ValueError:
                delay=60
            _wait_until=time.monotonic()+max(1,delay)*random.uniform(1,1.25)
        raise
    finally:
        _wait_until=max(_wait_until,time.monotonic()+.36)
    row=best(title,artist,duration,rows)
    if row:
        if row.get('syncedLyrics'):
            return dict(source='LRCLIB',lrc=row['syncedLyrics'][:500000])
        return dict(source='LRCLIB',plain=row['plainLyrics'][:500000])
    return None


def clear_cache():
    with _lock:
        _cache.clear()


def load(media,login=None):
    title=(media.get('title') or '').strip()
    artist=(media.get('artist') or '').strip()
    duration=round(media.get('duration') or 0)
    result=dict(title=title,artist=artist,duration=duration)
    if not title:
        return result
    for p in ROOT.glob('*.lrc'):
        if p.stem.casefold() in {title.casefold(),(artist+' - '+title).casefold()}:
            if p.stat().st_size<=500000:
                return dict(result,source='LRC',lrc=p.read_text(encoding='utf-8-sig',errors='replace'))
    if not artist or len(title)+len(artist)>500:
        return result
    token,version=login.credentials() if login else (os.getenv('ECHO_YANDEX_MUSIC_TOKEN'),0)
    key=(title,artist,duration,version,bool(token))
    with _lock:
        now=time.monotonic()
        if key in _cache and now<_cache[key][0]:
            return _cache[key][1]
    # Clearing the cache on logout must not wait for a remote server to respond.
    answer=None
    if token:
        try:
            answer=yandex(title,artist,duration,token)
        except Exception as exc:
            if type(exc).__name__=='UnauthorizedError' and login:
                login.logout('expired',expected=version)
                clear_cache()
                return dict(result,error='expired')
            result['yandexError']=True
    if not answer or not answer.get('lrc'):
        try:
            with _fallback_lock:
                if login and login.credentials()[1]!=version:
                    return dict(result,error='changed')
                backup=lrclib(title,artist,duration)
            if backup and (backup.get('lrc') or not answer):
                answer=backup
        except Exception:
            if not answer:
                result['error']='network'
    with _lock:
        if login and login.credentials()[1]!=version:
            return dict(result,error='changed')
        if answer:
            result.update(answer)
        if 'error' not in result and not result.get('yandexError'):
            _cache[key]=(time.monotonic()+(3600 if answer else 70),result)
            while len(_cache)>24:
                _cache.popitem(last=False)
        return result
