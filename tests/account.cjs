const {chromium}=require('playwright');
const startServer=require('./server.cjs');
const assert=require('node:assert/strict');
const py=startServer();
(async()=>{
  let browser;
  try {
    const url=await py.ready;
    browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-webgl','--ignore-gpu-blocklist','--mute-audio']});
    const p=await browser.newPage({viewport:{width:1200,height:720}});
    const errors=[];
    p.on('pageerror',err=>errors.push(err.message));
    p.setDefaultTimeout(10500);
    await p.goto(url);
    const current=source=>p.waitForFunction(value=>document.querySelector('#caption .current')?.textContent===value,source);
    await current('LRCLIB');
    const foreign=await p.request.post(url+'control',{data:{cmd:'login'},headers:{Origin:'https://example.org'}});
    assert.equal(foreign.status(),403);
    for (const data of ['{','[]','{"cmd":"callout","gain":null}','{"cmd":"other"}']){
      const bad=await p.request.post(url+'control',{data,headers:{Origin:new URL(url).origin,'Content-Type':'application/json'}});
      assert.equal(bad.status(),400);
    }
    await p.click('#settings');
    assert.equal(await p.isChecked('#remember'),false);
    await p.click('#signIn');
    await p.waitForSelector('#pairing');
    assert.equal(await p.textContent('#deviceCode'),'TEST-EXAMPLE');
    assert.equal(await p.getAttribute('#openYa','href'),'https://ya.ru/device');
    assert.equal(await p.getAttribute('#openYa','target'),'_blank');
    assert.match(await p.textContent('#timeLeft'),/^Осталось \d:\d\d/);
    await p.locator('#panel').screenshot({path:'tests/pairing.png'});
    await p.click('#cancelLogin');
    await p.waitForSelector('#signIn');
    assert.equal(await p.textContent('#deviceCode'),'');
    await p.check('#remember');
    await p.click('#signIn');
    await p.waitForSelector('#signOut');
    await current('Яндекс Музыка');
    assert.match(await p.textContent('#accountInfo'),/сохранён/);
    assert.match(await p.textContent('#lrcState'),/^Яндекс Музыка/);
    await p.click('#signOut');
    await p.waitForSelector('#signIn');
    await current('LRCLIB');
    assert.equal(await p.textContent('#deviceCode'),'');
    const credit=p.locator('#panel > #projectCredit:last-child');
    await credit.scrollIntoViewIfNeeded();
    assert.equal(await credit.innerText(),'Открытый проект от PacHub228');
    assert.equal(await credit.locator('a').getAttribute('href'),'https://github.com/PacHub228/exo-ai');
    await p.locator('#panel').screenshot({path:'tests/credit.png'});
    assert.deepEqual(errors,[]);
    console.log('OK: origin, cancel, expiry timer, sign in, saved session, live switch to Yandex and back.');
  }finally{await browser?.close();py.kill()}
})().catch(err=>{console.error(err.message);process.exitCode=1});
