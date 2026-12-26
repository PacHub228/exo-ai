const {chromium}=require('playwright');
const startServer=require('./server.cjs');
const assert=require('node:assert/strict');
const py=startServer();
(async()=>{
  let browser;
  try {
    const url=await py.ready;
    browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist','--mute-audio']});
    const p=await browser.newPage({viewport:{width:1440,height:840}});
    const errors=[], commands=[];
    p.on('pageerror',e=>{errors.push(e.message);console.log('JS error',e.message)});
    p.setDefaultTimeout(9000);
    const lrc='[00:00.00]Все на танцпол\n[00:02.00]Руки вверх\n[00:05.00]Кто у нас в первом ряду?\n[Переход: ведущий]\n[00:08.00]Полетели!\n[00:10.00]Лучи над головой\n[00:12.00]Весь зал в движении\n[00:14.00]Свет до самого утра';
    await p.addInitScript(()=>{
      window.ticks=[];function check(t){window.ticks.push(t);requestAnimationFrame(check)}requestAnimationFrame(check);
      window.song={title:'Ритм',artist:'ЭХО',duration:18,playing:true,position:5.2};
      window.EventSource=class {
        constructor(){
          this.timer=setInterval(()=>this.onmessage?.({data:JSON.stringify({media:song,
            audio:{beat:Math.floor(performance.now()/490),bpm:123,level:.68,bass:.58,mid:.73,high:.4,vocal:.69,spectrum:Array(24).fill(.56)},
            devices:[[1,'Тест']],mic:0,intent:[0,'']})}),32);
        }
        close(){clearInterval(this.timer)}
      };
    });
    await p.route('**/saved',async r=>r.fulfill({json:{title:'Ритм',artist:'ЭХО',lrc,source:'Тест'}}));
    await p.route('**/control',r=>{commands.push(r.request().postDataJSON());return r.fulfill({status:200,body:'{}'})});
    await p.goto(url);
    await p.waitForSelector('#caption .current');
    assert.equal(await p.locator('#caption>div:visible').count(),5);
    assert.equal(await p.locator('#caption .current').textContent(),'Кто у нас в первом ряду?');
    const card=await p.locator('.player').boundingBox(),text=await p.locator('#caption').boundingBox();
    console.log("card",card,"lyrics",text);
    assert(text.y>card.y+card.height&&text.x===card.x&&text.width===card.width);
    await p.evaluate(()=>{song.position=8.09});
    await p.waitForSelector('#caption.accent');
    await p.waitForTimeout(500);
    console.log('audience',await p.locator('#stats').textContent());
    assert(Number((await p.locator('#stats').textContent()).match(/Поют (\d+)/)[1])>180);
    await p.screenshot({path:'tests/show.png'});
    assert.equal(commands.filter(c=>c.cmd==='callout'&&c.word==='полетели').length,1);
    await p.evaluate(()=>{song.playing=false;song.position=7.1});
    await p.waitForTimeout(300);
    assert.equal(await p.locator('#caption .current').textContent(),'Кто у нас в первом ряду?');
    await p.evaluate(()=>{song.position=11;song.playing=true;ticks.length=0});
    await p.waitForTimeout(Number(process.env.ECHO_TEST_MS)||5500);
    const times=await p.evaluate(()=>ticks.slice(1).map((t,i)=>t-ticks[i]).sort((a,b)=>a-b));
    console.log('frames',times.length,'p99 ms',times[Math.floor(.99*times.length)],'max ms',times.at(-1),'>=100ms',times.filter(t=>t>=100).length);
    assert.equal(commands.filter(c=>c.cmd==='callout').length,1);
    assert.deepEqual(errors,[]);
  }finally{await browser?.close();py.kill()}
})().catch(err=>{console.error(err.message);process.exitCode=1});
