import {currentLine} from './timing.js';

const norm=t=>t.toLocaleLowerCase().replaceAll('ё','е').replace(/[^\p{L}\d]+/gu,' ').trim();
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const smooth=(dt,tau)=>-Math.expm1(-dt/tau);

export function estimatedLines(text,duration){
  const words=text.split(/\r?\n/).map(x=>x.trim()).filter(x=>x&&!/^\[.*\]$/.test(x));
  if(!words.length||!duration)return [];
  const weights=words.map(w=>clamp(w.split(/\s+/).length**.53,1.3,4));
  const scale=duration*.90/weights.reduce((a,b)=>a+b,0);
  let t=duration*.05;
  return words.map((text,i)=>{
    const start=t;t+=weights[i]*scale;
    return {start,text,timing:[],section:'',estimated:true};
  });
}

export function prepareLines(raw,title){
  const counts=new Map();
  const label=norm(title.replace(/\s*[\[(].*$/,''));
  for(const row of raw){
    const text=norm(row.text);
    counts.set(text,(counts.get(text)||0)+1);
  }
  let lastCall=-100;
  const rows=raw.map((row,i)=>{
    const key=norm(row.text),words=key?key.split(' '):[];
    const n=words.length;
    const titleHit=key===label&&label.length>1;
    const repeated=counts.get(key)>1;
    const hook=/припев|хук|hook|chorus/.test(row.section||'');
    const transition=/переход|bridge|бридж|break/.test(row.section||'');
    const emphatic=/[!！]/.test(row.text)||row.text===row.text.toUpperCase()&&key.length>2;
    const short=n>0&&n<=3&&key.length<=27;
    const isolated=(!raw[i-1]||row.start-raw[i-1].start>2.6)&&
      (!raw[i+1]||raw[i+1].start-row.start>1.8);
    const chant=!!key&&!row.estimated&&short&&(
      titleHit||emphatic&&n<=2||transition&&n===1||repeated&&(hook||n===1||isolated));
    let word='';
    // Isolated spoken exclamations only. The song itself is never synthesized.
    if(chant&&row.start-lastCall>6&&(n===1||titleHit||row.local||/^(руки вверх|все вместе|давай давай|эй эй|о о о)$/.test(key))){
      word=key;lastCall=row.start;
    }
    const crowd=chant?.93:hook&&repeated?.68:hook||repeated?.55:titleHit?.7:.22;
    const end=Math.min(raw[i+1]?.start??Infinity,row.start+clamp(.65+n*.32,.94,1.7));
    return {...row,chant,word,crowd,end};
  });
  return rows;
}

export class LyricShow{
  constructor(box,send){
    this.box=box;this.send=send;
    this.cells=Array.from({length:5},()=>document.createElement('div'));
    this.box.replaceChildren(...this.cells);
    this.set([]);
  }
  set(rows){
    this.rows=rows;
    this.visible=[];
    this.calls=[];
    rows.forEach((r,i)=>{
      if(r.text)this.visible.push(i);
      if(r.word)this.calls.push(i);
    });
    this.last=-1;this.warm=-1;this.said=-1;this.lastPos=-1;
    this.box.hidden=!this.visible.length;
    this.cells.forEach(el=>{el.textContent='';el.className=''});
  }
  tick(s,t,advance,gain){
    s.group=0;s.chant=0;s.callText='';s.lyric=false;
    if(!this.visible.length)return;
    const rows=this.rows, row=currentLine(rows,t);
    const visible=this.visible;
    let active=row?.text?row.index:-1;
    if(active<0){
      const next=visible.findIndex(i=>rows[i].start>t);
      active=visible[next<0?visible.length-1:next];
    }
    const index=visible.indexOf(active);
    const focus=row?.text?active:-1;
    const stamp=index*2+Number(focus>=0);
    if(this.last!==stamp){
      this.last=stamp;
      const start=clamp(index-2,0,Math.max(0,visible.length-5));
      for(let j=0;j<5;j++){
        const cell=this.cells[j],id=visible[start+j];
        const text=rows[id]?.text||'';
        cell.title=cell.textContent=text;
        cell.className=id===focus?'current':id<active?'past':'future';
        cell.style.fontSize=text.length>43?'12px':text.length>33?'13px':'';
      }
      this.box.classList.toggle('accent',!!row?.chant);
    }
    if(t<this.lastPos-.65||t>this.lastPos+1.6){
      this.said=-1;this.warm=-1;
    }
    this.lastPos=t;
    const upcoming=this.calls.find(i=>rows[i].start>t-.15&&rows[i].start<t+4);
    if(upcoming!==undefined&&upcoming!==this.warm&&gain>0){
      this.warm=upcoming;
      this.send('warm',{word:rows[upcoming].word});
    }
    if(!row?.text)return;
    s.lyric=true;
    if(!advance)return;
    s.group=row.chant&&t>=row.end?.24:row.crowd;
    if(s.playing)s.vocal=.14*s.vocal+.86*row.aperture;
    if(row.chant&&t<row.end){
      const age=t-row.start;
      s.chant=Math.min(1,(row.end-t)*5);
      s.callText=row.text.toUpperCase();
      if(this.said!==row.index&&age>=0&&age<.45&&s.playing){
        this.said=row.index;
        if(row.word&&gain>0)this.send('callout',{word:row.word,gain});
      }
    }
  }
}

export class DanceClock{
  constructor(){
    this.bpm=116;this.speed=1.93;this.phase=0;this.correction=0;
    this.reset();
  }
  reset(){
    this.recent=[];this.sample=0;this.target=this.bpm;this.correction=0;
    this.locked=false;
  }
  step(dt,raw,playing,hit){
    this.sample-=dt;
    if(raw>=52&&raw<=210&&playing&&this.sample<=0){
      this.sample=.35;
      let value=raw;
      if(this.locked){
        if(raw/this.bpm>1.79&&raw/2>=75)value=raw/2;
        if(raw/this.bpm<.56&&raw*2<=187)value=raw*2;
      }
      this.recent.push(value);
      if(this.recent.length>7)this.recent.shift();
      const sorted=this.recent.slice().sort((a,b)=>a-b);
      const candidate=sorted[Math.floor(sorted.length/2)];
      if(sorted.filter(x=>Math.abs(x-candidate)<6).length>=3){
        this.target=candidate;this.locked=true;
      }
    }
    this.bpm+=clamp((this.target-this.bpm)*smooth(dt,1.16),-dt*7,dt*7);
    // A hit can influence the next steps, never move the phase backwards.
    if(hit&&playing){
      const delta=Math.round(this.phase)-this.phase;
      if(Math.abs(delta)<.25)this.correction=clamp(delta*.38,-.055,.055);
    }
    this.correction*=Math.exp(-dt*3);
    const desired=playing?this.bpm/60+this.correction:.43;
    this.speed+=(desired-this.speed)*smooth(dt,playing?.48:.93);
    this.phase+=dt*this.speed;
    return this.phase;
  }
}

export class Playhead{
  constructor(){this.position=0;this.playing=false;this.key=''}
  tick(dt,reported,playing,key){
    const expected=this.position+(playing?dt:0);
    const diff=reported-expected;
    this.position=(this.key!==key||!playing||playing!==this.playing||Math.abs(diff)>.46)?
      reported:Math.max(this.position,expected+clamp(diff*smooth(dt,.32),-dt*.11,dt*.11));
    this.playing=playing;this.key=key;
    return this.position;
  }
}
