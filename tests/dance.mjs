import assert from 'node:assert/strict';
import {DanceClock,Playhead,prepareLines,estimatedLines} from '../web/show.js';
import {parseLrc} from '../web/timing.js';
const c=new DanceClock();
let prev=0,lastRate=c.speed,maxDiff=0;
for(let i=0;i<7200;i++){
  const raw=i<720?124:i<3000?[121,59,126,180,123,72,124][Math.floor(i/26)%7]:98;
  const phase=c.step(1/120,raw,true,i%21===0);
  assert(phase>prev);
  assert(phase-prev<.024);
  maxDiff=Math.max(maxDiff,Math.abs(c.speed-lastRate));
  prev=phase;lastRate=c.speed;
}
assert(maxDiff<.003);
assert(Math.abs(c.bpm-98)<.15);
const head=new Playhead();
let v=0;
for(let i=0;i<300;i++){
 const p=head.tick(.016,Math.floor(i/2)*.032,true,'A');
 assert(p>=v);v=p;
}
assert.equal(head.tick(.016,2,true,'A'),2);
assert.equal(head.tick(.016,.01,true,'B'),.01);
const testSong='[00:00.15]К первому ряду\n[Переход: ведущий]\n[00:03.10]Полетели!\n[Припев]\n[00:05]Огни горят\n[00:07]Огни горят';
const rows=prepareLines(parseLrc(testSong),'Чужое название');
assert(rows[1].chant&&rows[1].word==='полетели');
assert(rows[2].crowd>rows[0].crowd);
assert(prepareLines(parseLrc('[00:37.5]Маяк'),'Маяк')[0].chant);
assert(!prepareLines(estimatedLines('Маяк!\nПривет',20),'Маяк')[0].chant);
console.log('7200 frames: no reverse or missed steps. Peak speed change',maxDiff,'beats/s per frame');
