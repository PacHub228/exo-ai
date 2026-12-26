export function parseLrc(data){
  const result=[];
  let section='';
  const offset=Number(data.match(/\[offset:([+-]?\d+)\]/i)?.[1]||0)/1000;
  for(const line of data.split(/\r?\n/)){
    const header=line.match(/\[(переход|припев|предприпев|куплет|интро|аутро|бридж|постприпев|хук|hook|bridge|chorus|verse|intro|outro|break|pre-chorus)[^\]]*\]/i);
    if(header)section=header[1].toLowerCase();
    const tags=[...line.matchAll(/\[(\d+):(\d+(?:[.,]\d+)?)\]/g)];
    const raw=line.replace(/\[[^\]]+\]/g,'').trim();
    const text=raw.replace(/<\d+:\d+(?:[.,]\d+)?>/g,'').trim();
    const timing=[...raw.matchAll(/<(\d+):(\d+(?:[.,]\d+)?)>([^<]*)/g)]
      .map(([,min,seconds,word])=>({at:Number(min)*60+Number(seconds.replace(',','.'))-offset,word}));
    for(const [,m,sec] of tags)result.push({start:Number(m)*60+Number(sec.replace(',','.'))-offset,text,timing,section});
  }
  return result.sort((a,b)=>a.start-b.start);
}
export function currentLine(rows,t){
  let lo=0,hi=rows.length;
  while(lo<hi){const j=(lo+hi)>>1;if(rows[j].start<=t)lo=j+1;else hi=j}
  if(lo===0)return null;
  const row=rows[lo-1],len=Math.min(Math.max(9,(row.timing.at(-1)?.at??0)-row.start+1),
    (rows[lo]?.start??(row.timing.at(-1)?.at+1||row.start+5))-row.start);
  if(t-row.start>=len)return null;
  const progress=(t-row.start)/len;
  const words=row.text.split(/\s+/);
  const timed=row.timing.length>0;
  const k=timed?row.timing.findLastIndex(w=>w.at<=t):Math.floor(progress*words.length);
  const split=timed?row.timing.slice(0,k+1).map(w=>w.word).join('').length:words.slice(0,k+1).join(' ').length;
  const start=timed?row.timing[k]?.at:row.start+k*len/words.length;
  const end=timed?row.timing[k+1]?.at||row.start+len:start+len/words.length;
  const word=(timed?row.timing[k]?.word:words[k])||'';
  const syllables=word.match(/[аяоёэеуюыиaeiouy]/gi)?.length||1;
  const aperture=word.trim()?Math.abs(Math.sin(Math.PI*syllables*(t-start)/Math.max(.05,end-start))):0;
  return {...row,index:lo-1,progress,split,aperture};
}
export function commandFor(message){
  const m=message.toLowerCase();
  if(/рук|вверх|выше/.test(m))return 'hands';
  if(/прыг|скач|погнал/.test(m))return 'jump';
  if(/по[её]м|пой|хор|песн|вместе|подпева/.test(m))return 'sing';
  if(/свет|фонар|огн|телефон/.test(m))return 'light';
  if(/волн/.test(m))return 'wave';
  return 'cheer';
}
export function signature(text){
  let value=29;
  for(const c of text)value=(value*37+c.charCodeAt(0))%65521;
  return value/65521;
}
