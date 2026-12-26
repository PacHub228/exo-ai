import {createClub} from './club.js';
import {clamp} from './people.js';
import {parseLrc, commandFor, signature} from './timing.js';
import {DanceClock,Playhead,LyricShow,estimatedLines,prepareLines} from './show.js';
import {bindLogin} from './login.js';

const $=id=>document.getElementById(id);
const paths={
  down:'M6 9l6 6 6-6',people:'M3 20v-1a6 6 0 0 1 12 0v1M9 10a3.6 3.6 0 1 1 0-7.2A3.6 3.6 0 0 1 9 10M16 3a3.7 3.7 0 0 1 0 7m1 3q5 1 5 7',
  full:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  tune:'M3 6h5m5 0h8M3 17h8m5 0h5M8 3v6m8 5v6M13 3v6m-2 5v6M8 3h5m0 6H8m3 5h5m0 6h-5',
  cam:'M3 7h4l2-3h6l2 3h4v13H3zM12 17a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7',
  prev:'M5 5v14m14-14L8 12l11 7z',play:'M6 4l13 8-13 8z',pause:'M6 5h3v14H6zM15 5h3v14h-3z',next:'M19 5v14M5 5l11 7-11 7z',
  mic:'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1m-7 8v3m-4 0h8',
  bolt:'M14 2 4 14h7l-1 8 10-13h-7z',close:'M5 5l14 14m0-14L5 19',
  hands:'M9 21l-5-7V8q0-2 2-1l1 5V5q1-2 2 0v6-8q1-2 2 0v8-7q1-2 2 0v7-5q1-2 2 0v8l3-3q3-1 2 2l-5 8z',
  jump:'M12 4v15m-6-9 6-6 6 6M4 21h16',sing:'M9 17V6l12-3v12M9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0m12-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  light:'M9 21v-6l-3-4h12l-3 4v6zM12 6V2M5 3l2 4m12-4-2 4M9 16h6',
  wave:'M2 7q3-4 7 0t7 0q4-4 6 0M2 13q3-4 7 0t7 0q4-4 6 0M2 19q3-4 7 0t7 0q4-4 6 0',
  confetti:'M3 21l4-13 9 9zM8 13l4 4M13 9q0-5 5-6m-1 9q3-4 5-2M6 4h1m13 13h1M11 3h1'
};
function icon(el,name){
  el.setAttribute('viewBox','0 0 24 24');
  el.innerHTML='<path d="'+paths[name]+'"/>';
}
document.querySelectorAll('[data-icon]').forEach(n=>icon(n,n.dataset.icon));
for(let i=0;i<24;i++)$('meter').append(document.createElement('i'));
let club;
try{club=createClub($('club'));}catch(e){$('loading').lastElementChild.textContent='Не удалось включить WebGL 2. Проверь аппаратное ускорение в Edge.';throw e}
let lastTime=performance.now(),then=0,playingState=false;
const s={time:0,phase:0,signature:.17,drive:0,rhythm:0,pulse:0,drop:0,bpm:120,playing:false,
  camera:0,zoom:1,look:{x:0,y:0},drift:true,scene:-1,trigger:{time:-100,kind:''},blast:-100,
  shout:'',title:'',lyric:false,chorus:false,group:0,chant:0,callText:'',vocal:0,mic:0,spectrum:Array(24).fill(0)};
const blank={level:0,bass:0,mid:0,high:0,bpm:0,vocal:0,beat:0,spectrum:Array(24).fill(0)};
let packet={audio:blank,media:{}},mode='system',live=false,talk=false,heartbeat,toastTimer,latest=0;
let lastIntent=-1,previousBeat=0,lastHit=-10,energy=.06,base=0,lastLoud=-10,lastDrop=-10;
let demoT=0,demoPlay=true,position=0,duration=0,lines=[],shift=0,trackKey='';
const dance=new DanceClock(),head=new Playhead();
let files=[],fileIndex=0,trackUrl, localLyrics=new Map(),lrcNames=new Map(),filesrc,ctx,choir,analyser,bin;
const file=$('filePlayer');
const labels={hands:'РУКИ ВВЕРХ!',jump:'ПРЫГАЕМ!',sing:'ПОЁМ ВМЕСТЕ!',wave:'ВОЛНА!',light:'ФОНАРИКИ!',cheer:'ШУМУ!'};
function notify(t,ms=2300){
  $('toast').textContent=t;$('toast').classList.add('up');clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>$('toast').classList.remove('up'),ms);
}
const send=(cmd,props={})=>fetch('control',{method:'POST',headers:{'Content-Type':'application/json'},
 body:JSON.stringify({cmd,...props})}).catch(()=>{});
const lyricShow=new LyricShow($('caption'),send);
let callGain=.34,requestId=0;
$('callGain').oninput=()=>{callGain=Number($('callGain').value)/100;$('callVal').textContent=$('callGain').value+' %'};
const events=new EventSource('stream');
const showLogin=bindLogin(send,()=>{
  requestId++;
  for(const [key,rows] of localLyrics){
    if(key.startsWith('system-')&&rows.length&&!rows[0].local){
      localLyrics.delete(key);
      lrcNames.delete(key);
    }
  }
  if(mode==='system'&&!localLyrics.has(trackKey)){
    refreshLyrics();
    autoLyrics();
  }
},notify);
events.onmessage=({data})=>{
  live=true;packet=JSON.parse(data);latest=performance.now();
  showLogin(packet.login);
  const [id,kind]=packet.intent;
  if(lastIntent!==-1&&id!==lastIntent){
    if(kind==='quiet')notify('Голос не слышен. Зажми пробел чуть дольше.');
    else if(kind==='noMic'){notify('Микрофон недоступен. Проверь доступ в Windows.');endTalk();}
    else trigger(kind);
  }
  lastIntent=id;
  if($('device').dataset.key!==JSON.stringify(packet.devices)){
    $('device').dataset.key=JSON.stringify(packet.devices);
    $('device').replaceChildren(new Option('Системный выход','-1'),...packet.devices.map(([value,name])=>new Option(name,String(value))));
  }
  $('micHint').textContent=packet.micName||'Микрофон не найден';
};
events.onerror=()=>{live=false};
function trigger(kind,text=''){
  s.trigger={time:s.time,kind};s.shout=text||labels[kind]||'';
  if(kind==='jump'||kind==='cheer')s.blast=s.time;
  if(kind==='sing'&&!s.playing)notify('Включи трек, чтобы зал подпевал');
}
function startTalk(){
  if(talk||!live)return;
  talk=true;send('mic',{on:true});heartbeat=setInterval(()=>send('mic',{on:true}),390);
  $('talk').classList.add('active');$('listen').classList.add('active');
}
function endTalk(){
  if(!talk)return;
  talk=false;clearInterval(heartbeat);send('mic',{on:false});
  $('talk').classList.remove('active');$('listen').classList.remove('active');
}
$('talk').onpointerdown=e=>{e.preventDefault();$('talk').setPointerCapture(e.pointerId);startTalk()};
$('talk').onlostpointercapture=endTalk;
window.addEventListener('blur',endTalk);
window.addEventListener('pagehide',()=>{endTalk();events.close();});
document.querySelectorAll('[data-cmd]').forEach(b=>b.onclick=()=>trigger(b.dataset.cmd));
$('blast').onclick=()=>{s.blast=s.time};
$('phrase').onsubmit=e=>{
  e.preventDefault();const text=$('message').value.trim();
  if(text){trigger(commandFor(text),text.toUpperCase());$('message').value='';togglePanel(false)}
};
function showScene(id){
  s.scene=id;document.querySelectorAll('[data-scene]').forEach(b=>b.classList.toggle('active',+b.dataset.scene===id));
}
document.querySelectorAll('[data-scene]').forEach(b=>b.onclick=()=>showScene(+b.dataset.scene));
showScene(-1);
function togglePanel(on=$('panel').hidden){
  $('panel').hidden=!on;
  if(on){document.body.classList.remove('hide');$('panel').scrollTop=0}
  else document.activeElement?.blur();
}
$('settings').onclick=$('source').onclick=()=>togglePanel();
$('close').onclick=()=>togglePanel(false);
$('quality').onchange=()=>club.quality(+$('quality').value);
$('drift').onchange=()=>s.drift=$('drift').checked;
$('device').onchange=()=>send('output',{value:+$('device').value});
$('monitor').onchange=()=>send('monitor',{on:$('monitor').checked});
send('monitor',{on:false});
$('addLrc').onclick=()=>$('lyricsFile').click();
$('offset').oninput=()=>{shift=+$('offset').value;$('offsetVal').textContent=shift.toFixed(1)+' с'};
function refreshLyrics(){
  lines=prepareLines(localLyrics.get(trackKey)||[],s.title);
  lyricShow.set(lines);
  $('resetLrc').hidden=$('offsetLabel').hidden=!lines.length;
  $('retryLyrics').hidden=mode!=='system'||!s.title||!!lines.length;
  $('lrcState').textContent=lines.length?lrcNames.get(trackKey)+' · '+lyricShow.visible.length+' строк':
    'Для точных строк загрузи файл LRC к текущему треку.';
  $('offset').value=0;$('offset').oninput();
}
$('resetLrc').onclick=()=>{requestId++;localLyrics.set(trackKey,[]);refreshLyrics()};
$('retryLyrics').onclick=()=>{localLyrics.delete(trackKey);autoLyrics()};
$('lyricsFile').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  const key=trackKey;
  e.target.value='';
  if(f.size>1000000)return notify('Файл LRC слишком большой');
  const data=parseLrc(await f.text());
  if(!data.length)return notify('Нужны строки с метками [00:01.00]');
  for(const row of data)row.local=true;
  localLyrics.set(key,data);lrcNames.set(key,f.name);
  if(trackKey===key){requestId++;refreshLyrics()}
};
async function autoLyrics(){
  const key=trackKey,request=++requestId;
  if(mode!=='system'||!s.title||localLyrics.has(key))return;
  $('retryLyrics').hidden=true;
  $('lrcState').textContent='Ищу текст и таймкоды…';
  try{
    const data=await fetch('saved').then(r=>r.json());
    if(trackKey!==key||request!==requestId||localLyrics.has(key))return;
    if(!data||data.error||data.title.trim()!==s.title.trim()||data.artist.trim()!==s.artist.trim())throw Error();
    const rows=data.lrc?parseLrc(data.lrc):estimatedLines(data.plain||'',data.duration||duration);
    if(rows.length){
      for(const row of rows)row.local=data.source==='LRC';
      localLyrics.set(key,rows);
      if(localLyrics.size>32){
        const oldest=localLyrics.keys().next().value;
        localLyrics.delete(oldest);lrcNames.delete(oldest);
      }
      lrcNames.set(key,data.source+(data.lrc?' · Синхронно':' · Время приблизительное'));
      refreshLyrics();
      if(data.yandexError){
        $('lrcState').textContent+=' · Яндекс временно недоступен';
        $('retryLyrics').hidden=false;
      }
      return;
    }
    $('lrcState').textContent='Текст не найден. Зал реагирует на звук. Можно добавить свой LRC.';
  }catch{
    if(trackKey!==key||request!==requestId)return;
    $('lrcState').textContent='Текст пока недоступен. Повтори поиск или загрузи LRC.';
  }
  $('retryLyrics').hidden=false;
}
function setupFile(){
  if(ctx){ctx.resume();return}
  ctx=new AudioContext();filesrc=ctx.createMediaElementSource(file);
  analyser=ctx.createAnalyser();analyser.fftSize=2048;analyser.smoothingTimeConstant=.47;bin=new Uint8Array(analyser.frequencyBinCount);
  filesrc.connect(analyser);filesrc.connect(ctx.destination);
  // Only for the local audio file chosen by the user. Parallel humanised delays.
  const band=ctx.createBiquadFilter();band.type='bandpass';band.frequency.value=1280;band.Q.value=.49;filesrc.connect(band);
  choir=ctx.createGain();choir.gain.value=0;choir.connect(ctx.destination);
  for(let i=0;i<7;i++){
    const delay=ctx.createDelay(.4), lfo=ctx.createOscillator(), mod=ctx.createGain(), pan=ctx.createStereoPanner();
    delay.delayTime.value=.046+.017*i;lfo.frequency.value=.35+.095*i;mod.gain.value=.003+.00068*i;
    lfo.connect(mod);mod.connect(delay.delayTime);lfo.start();pan.pan.value=(i%2?1:-1)*(.33+.092*i);
    band.connect(delay);delay.connect(pan);pan.connect(choir);
  }
}
function selectFile(i){
  if(!files.length)return $('audioFile').click();
  setupFile();if(trackUrl)URL.revokeObjectURL(trackUrl);
  fileIndex=(i+files.length)%files.length;trackUrl=URL.createObjectURL(files[fileIndex]);
  file.src=trackUrl;
  file.play().catch(()=>notify('Не удалось прочитать файл. Попробуй MP3 или WAV.'));
}
file.onended=()=>{if(files.length>1)selectFile(fileIndex+1)};
$('audioFile').onchange=async e=>{
  const chosen=[...e.target.files];e.target.value='';if(!chosen.length)return;
  if(mode==='system'&&packet.media.playing)send('toggle_play_pause');
  files=chosen;setMode('file');selectFile(0);togglePanel(false);
};
$('choose').onclick=()=>$('audioFile').click();
function setMode(m){
  if(m!=='file')file.pause();
  mode=m;
  document.querySelectorAll('[data-mode]').forEach(b=>b.classList.toggle('active',b.dataset.mode===m));
  $('device').hidden=m!=='system';$('choose').hidden=$('choirBox').hidden=m!=='file';
  $('modeHint').textContent=m==='system'?'Ритм берётся с выбранного выхода. Название трека и кнопки плеера — из Яндекс Музыки.':
    m==='file'?'Выбери один или несколько файлов. Если играет Яндекс Музыка, она встанет на паузу.':
    'Проверка хореографии, света и команд без звука. Яндекс Музыка продолжит играть отдельно.';
}
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{
  const mode=b.dataset.mode;if(mode==='file'&&!files.length){$('audioFile').click();return}
  setMode(mode);if(mode==='demo'){demoPlay=true;togglePanel(false)}
});
setMode('system');
function transport(action){
  if(mode==='system'){
    if(!packet.media.title){togglePanel(true);return}
    send(['skip_previous','toggle_play_pause','skip_next'][action+1]);return;
  }
  if(mode==='file'){
    if(action===0)file.paused?file.play():file.pause();
    else selectFile(fileIndex+action);
  }else if(!action)demoPlay=!demoPlay;
  else demoT=Math.max(0,demoT+action*24);
}
$('play').onclick=()=>transport(0);$('prev').onclick=()=>transport(-1);$('next').onclick=()=>transport(1);
$('progress').onclick=e=>{
  if(mode==='file'&&duration>0)file.currentTime=duration*clamp(e.offsetX/$('progress').clientWidth);
};
function changeView(){
  s.camera=(s.camera+1)%4;resetLook();
  notify(['Из кабины','Первый ряд','С балкона','С края сцены'][s.camera],1300);
}
function full(){(document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()).catch(()=>{})}
function resetLook(){s.look={x:0,y:0};s.zoom=1}
$('camera').onclick=changeView;$('full').onclick=full;
const cv=$('club');
cv.onpointerdown=e=>{if(!$('panel').hidden)togglePanel(false);cv.setPointerCapture(e.pointerId)};
cv.onpointermove=e=>{if(cv.hasPointerCapture(e.pointerId)){
  s.look.x=clamp(s.look.x-e.movementX*.004,-2.1,2.1);s.look.y=clamp(s.look.y+e.movementY*.005,-1.7,1.8);
}};
cv.onwheel=e=>s.zoom=clamp(s.zoom-e.deltaY*.0007,.82,1.55);
cv.ondblclick=resetLook;
window.addEventListener('keydown',e=>{
  if(e.code==='Escape'){togglePanel(false);document.body.classList.remove('hide');return}
  if(e.target.matches('input,select,textarea')||e.ctrlKey||e.altKey||e.metaKey)return;
  if(e.code==='Space'){e.preventDefault();if(!e.repeat)startTalk();return}
  if(e.repeat)return;
  if(e.code==='KeyC')changeView();
  if(e.code==='KeyH'){togglePanel(false);document.body.classList.toggle('hide')}
  if(e.code==='KeyF')full();
  if(e.code==='Digit6')s.blast=s.time;
  if(/^Digit[1-5]$/.test(e.code))trigger(document.querySelectorAll('[data-cmd]')[+e.code.slice(-1)-1].dataset.cmd);
});
window.addEventListener('keyup',e=>{if(e.code==='Space')endTalk()});
function demo(dt){
  if(!demoPlay)return blank;
  demoT=(demoT+dt)%96;const ph=demoT*2.08;
  const strong=demoT%24<17;
  const low=Math.exp(-(ph%1)*5)*(strong?1:.5),val=strong?.74:.29;
  return {beat:Math.floor(ph),level:val+.15*low,bass:low,mid:val,high:low*.51+.33,bpm:125,
    vocal:Math.max(0,Math.sin(demoT*14)*.29+.5),spectrum:Array.from({length:24},(_,i)=>clamp(.19+.52*low+.24*Math.sin(ph*.5+i*.26)))};
}
let localBass=0, fileBeat=0, lastFBeat=0;
function localAudio(){
  if(!analyser||file.paused)return blank;
  analyser.getByteFrequencyData(bin);
  const spectrum=Array.from({length:24},(_,i)=>{
    const a=Math.round(1.32**i),b=Math.max(a+1,Math.round(1.32**(i+1)));
    let acc=0;for(let j=a;j<b;j++)acc+=bin[j];
    return acc/(b-a)/255;
  });
  const bass=spectrum[4],mid=spectrum[11],high=spectrum[18];
  if(bass>localBass+.065&&s.time-lastFBeat>.24){fileBeat++;lastFBeat=s.time}
  localBass=localBass*.82+bass*.18;
  return {spectrum,bass,mid,high,vocal:spectrum[12],beat:fileBeat,bpm:packet.audio.bpm,level:clamp(bass*.44+mid*.48+high*.26)};
}
function track(title,artist){
  s.title=title;s.artist=artist;
  const key=mode+'-'+artist+'-'+title;
  if(key===trackKey)return;
  trackKey=key;s.signature=signature(key);
  dance.reset();refreshLyrics();autoLyrics();
  s.trigger={time:-100,kind:''};s.shout='';
  lastHit=-10;previousBeat=0;
}
function clock(value){
  const sec=Math.max(0,Math.floor(value||0));return Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');
}
function update(dt,now){
  s.time+=dt;
  const media=packet.media||{},a=mode==='demo'?demo(dt):mode==='file'?localAudio():live?packet.audio:blank;
  if(mode==='file'&&files.length){
    track(files[fileIndex].name.replace(/\.[^.]+$/,''),'Мой файл  ·  '+(fileIndex+1)+' / '+files.length);
    position=file.currentTime;duration=file.duration||0;
  }else if(mode==='demo'){
    track('Световая репетиция','Визуальное демо');position=demoT;duration=96;
  }else{
    track(media.title||'',media.artist||'');
    const reported=(media.position||0)+(media.playing?Math.max(0,now-latest)/1000:0);
    position=head.tick(dt,reported,!!media.playing,trackKey);duration=media.duration||0;
  }
  if(a.level>.027)lastLoud=s.time;
  s.playing=s.time-lastLoud<1.05;
  const advancing=mode==='demo'?demoPlay:mode==='file'?!file.paused:live&&!!media.playing;
  const hit=a.beat!==previousBeat&&s.playing&&a.level>.01;
  s.phase=dance.step(dt,a.bpm,s.playing,hit);
  s.bpm=dance.bpm;
  s.pulse*=Math.exp(-dt*8.6);
  if(hit){
    previousBeat=a.beat;lastHit=s.time;
    s.pulse=clamp(.44+.62*a.bass);
  }
  s.mic=packet.mic||0;
  if(talk){
    $('micText').textContent=packet.micOpen?'Слушаю…':'Включаю микрофон…';
    $('micMeter').firstElementChild.style.width=clamp(s.mic*1.5)*100+'%';
  }
  s.spectrum=a.spectrum;
  const power=clamp(a.level*.53+a.bass*.25+a.mid*.19+a.high*.16);
  const drive=clamp(a.bass*.7+s.pulse*.55+a.high*.26+(s.bpm-110)/200);
  s.rhythm+=((s.playing?drive:0)-s.rhythm)*dt*3;
  base+=(power-base)*dt*.42;
  s.drive+=(power-s.drive)*dt*(power>s.drive?5.8:2.55);
  if(s.time-lastDrop>10&&s.time>4&&power>.63&&power-base>.33&&a.bass>.52){
    s.drop=1;lastDrop=s.time;if(power>.82)s.blast=s.time;
  }
  s.drop=Math.max(0,s.drop-dt*.24);
  s.chorus=s.playing&&(s.drop>.16||s.drive>.65);
  s.vocal=s.playing?clamp((a.vocal-.105)*1.6):0;
  lyricShow.tick(s,position-shift,advancing,callGain);
  if(s.time-s.trigger.time>4.5)s.shout='';
  if(choir){
    const amt=mode==='file'&&s.playing&&(!lines.length||s.lyric)?Number($('chorusMix').value)*.0022*
       (s.trigger.kind==='sing'&&s.time-s.trigger.time<7||s.chant?1.45:s.chorus||s.lyric?1:.29):0;
    choir.gain.setTargetAtTime(amt,ctx.currentTime,.19);
  }
  const stats=club.frame(s,dt);
  const total=stats.total;
  energy+=(clamp(s.drive*.53+.33*(stats.dancing+stats.singing)/total+.26*stats.high/total+.13*s.drop+.22*s.mic)-energy)*dt*2.16;
  if(now-then<108)return;
  then=now;
  $('count').textContent=total;$('energy').textContent=Math.round(energy*100)+'%';
  Array.from($('meter').children).forEach((el,i)=>el.classList.toggle('on',i<Math.round(energy*24)));
  $('bpm').textContent=s.playing&&dance.locked?Math.round(s.bpm)+' BPM':'— BPM';
  $('crowd').textContent=s.chant?'Кричат · '+stats.singing:stats.phones>40?'Фонарики · '+stats.phones:stats.singing>7?'Подпевают · '+stats.singing:stats.dancing?'Танцуют · '+stats.dancing:'Ждут музыку';
  $('stats').textContent='Танцуют '+stats.dancing+' · Поют '+stats.singing+' · Снимают '+stats.phones+' · Наблюдают '+stats.watching;
  $('sourceName').textContent=mode==='demo'?'Демо':mode==='file'?'Мой файл':media.title?'Яндекс Музыка':'Звук Windows';
  $('track').textContent=s.title||(s.playing?'Звук Windows':'В ожидании трека');
  $('track').title=s.title;
  $('artist').textContent=s.artist||'Включи музыку или открой файл';
  $('now').textContent=clock(position);$('end').textContent=clock(duration);
  $('progress').firstElementChild.style.width=100*clamp(position/(duration||1))+'%';
  const play=mode==='demo'?demoPlay:mode==='file'?!file.paused:!!media.playing;
  if(playingState!==play){icon($('play').firstElementChild,play?'pause':'play');playingState=play}
  document.querySelectorAll('[data-cmd]').forEach(el=>el.classList.toggle('active',el.dataset.cmd===s.trigger.kind&&s.time-s.trigger.time<6.9));
  $('blast').classList.toggle('active',s.time-s.blast<7);
  if(!live&&s.time>3)$('tip').textContent='Нет связи с приложением. Запусти ЭХО заново.';
  else if(mode==='system'&&packet.error)$('tip').textContent='Выход недоступен. Выбери другой в настройках.';
  else if(s.time>1&&mode==='system'&&!s.playing)$('tip').textContent='Запусти трек в Яндекс Музыке  •  Или выбери «Мой файл» / «Демо» в меню слева';
  else $('tip').textContent='Зажми пробел и крикни «Руки вверх!»   •   C — камера   •   H — скрыть панель';
}
function loop(now){
  const dt=clamp((now-lastTime)/1000,.001,.083);lastTime=now;
  update(dt,now);
  $('loading').hidden=true;
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
