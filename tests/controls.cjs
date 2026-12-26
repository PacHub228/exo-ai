const {chromium}=require('playwright');
const startServer=require('./server.cjs');
const assert=require('node:assert/strict');
const py=startServer();

function signal(){
  // Non-musical test signal kept in RAM. Muted browser.
  const rate=24000,n=rate*18, b=Buffer.alloc(44+2*n);
  b.write('RIFF');b.writeUInt32LE(36+2*n,4);b.write('WAVEfmt ',8);
  b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);
  b.writeUInt32LE(rate,24);b.writeUInt32LE(2*rate,28);b.writeUInt16LE(2,32);
  b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(2*n,40);
  for(let i=0;i<n;i++)b.writeInt16LE(Math.floor(Math.random()*8000)-4000,44+2*i);
  return b;
}
(async()=>{
  let browser;
  try {
    const url=await py.ready;
    browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist','--mute-audio']});
    const p=await browser.newPage({viewport:{width:1366,height:768}});
    const errors=[],commands=[];
    p.on('pageerror',e=>{errors.push(e.message);console.log('JS error',e.stack)});
    p.on('console',e=>{if(['warning','error'].includes(e.type()))console.log('web',e.text().slice(-600))});
    await p.route('**/control',r=>{commands.push(r.request().postDataJSON());return r.fulfill({status:200,body:'{}'})});
    p.setDefaultTimeout(15000);
    await p.goto(url);
    await p.waitForSelector('#loading[hidden]',{state:'attached'});
    await p.waitForFunction(()=>document.querySelector('#device').options.length>1);
    await p.keyboard.down('Space');
    await p.waitForTimeout(140);await p.keyboard.up('Space');
    await p.waitForTimeout(180);
    assert.deepEqual(commands.filter(x=>x.cmd==='mic').map(x=>x.on),[true,false]);
    await p.locator('#audioFile').setInputFiles({name:'Династия.wav',mimeType:'audio/wav',buffer:signal()});
    await p.waitForFunction(()=>document.querySelector('#track').textContent==='Династия');
    await p.waitForTimeout(350);
    await p.locator('#lyricsFile').setInputFiles({name:'example.lrc',mimeType:'text/plain',buffer:Buffer.from('[00:00.00]Проверка синхронизации\n[00:08.00]Вторая строка')});
    await p.waitForFunction(()=>document.querySelector('#caption').textContent.includes('Проверка'));
    await p.waitForTimeout(580);
    console.log('track',await p.locator('#track').textContent(),'caption',await p.locator('#caption').textContent());
    console.log('audience',await p.locator('#stats').textContent());
    await p.keyboard.press('4');
    await p.waitForTimeout(2100);
    assert.equal(await p.locator('#commands .active').getAttribute('data-cmd'),'light');
    await p.screenshot({path:'tests/lights.png'});
    await p.keyboard.press('5');
    await p.waitForTimeout(260);
    assert.equal(await p.locator('#commands .active').getAttribute('data-cmd'),'wave');
    await p.click('#settings');
    await p.fill('#message','Руки вверх!');
    await p.locator('#message').press('Enter');
    await p.waitForTimeout(260);
    assert.equal(await p.locator('#commands .active').getAttribute('data-cmd'),'hands');
    await p.click('#play');
    assert(await p.locator('#filePlayer').evaluate(a=>a.paused));
    await p.setViewportSize({width:980,height:600});
    await p.keyboard.press('c');
    await p.waitForTimeout(700);
    await p.screenshot({path:'tests/small.png'});
    assert.deepEqual(errors,[]);
    console.log('OK file, playback, lyrics, microphone buttons, waveform, text command and cameras');
  } finally {await browser?.close();py.kill();}
})().catch(err=>{console.error(err.message);process.exitCode=1});
