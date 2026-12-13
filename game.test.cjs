const {test,after}=require('node:test');const assert=require('node:assert/strict');const {spawn}=require('node:child_process');const {chromium}=require('playwright');const fs=require('fs');const path=require('path');
const bank=require('./data/questions.json');const tmp=path.join(__dirname,'data','test-bank.json');const extended=[...bank,...[6,7].map(i=>({...bank[0],id:'test-'+i}))];fs.writeFileSync(tmp,JSON.stringify(extended));
const servers=[spawn(process.execPath,['server.js'],{env:{...process.env,PORT:'3401',PUBLIC_URL:'http://127.0.0.1:3401'}}),spawn(process.execPath,['server.js'],{env:{...process.env,PORT:'3402',PUBLIC_URL:'http://127.0.0.1:3402',QUESTION_BANK:tmp}})];
after(()=>{servers.forEach(s=>s.kill());fs.rmSync(tmp,{force:true})});
async function ready(port){for(let i=0;i<60;i++){try{let r=await fetch(`http://127.0.0.1:${port}/display`);if(r.ok)return}catch{} await new Promise(r=>setTimeout(r,100))}throw Error('server failed')}
async function setup(port){await ready(port);const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});const display=await browser.newPage({viewport:{width:1920,height:1080}});const phone=await browser.newPage({viewport:{width:360,height:640},isMobile:true,hasTouch:true}); display.setDefaultTimeout(5000); phone.setDefaultTimeout(5000);await display.goto(`http://127.0.0.1:${port}/display`);await phone.goto(`http://127.0.0.1:${port}/play`);await display.getByText('Scan to play').waitFor();assert.equal(await display.locator('img[src="/api/qr"]').count(),1);await phone.locator('#name').fill('Test Player');await phone.locator('#join').click();await display.getByText('WELCOME, TEST PLAYER').waitFor();await phone.getByText('Ready to').waitFor();const other=await browser.newPage();await other.goto(`http://127.0.0.1:${port}/play`);await other.getByText('in progress.').waitFor();await other.close();await phone.locator('#start').click();return {browser,display,phone};}
async function choose(phone,label,correct){await phone.locator('.answer').filter({hasText:label}).click();await phone.locator('#drop').click();if(correct)await phone.locator('.answer.used').filter({hasText:label}).or(phone.getByText('Pick your')).waitFor();else await phone.locator('.phone-feedback.bad').waitFor();}
async function round(phone,correct){const policy=await phone.locator('.phone-policy span').innerText();const q=bank.find(q=>q.policy===policy);assert.ok(q);const targets=q.options.filter(o=>o.covered===correct);if(correct){for(const o of targets){if(await phone.locator('.answer.used').filter({hasText:o.label}).count()===0)await choose(phone,o.label,true)}}else await choose(phone,targets[0].label,false);}
test('five-question win, persistent prize, blocked second player and layout',async()=>{const {browser,display,phone}=await setup(3401);try{assert.match(await phone.locator('.phone-meta').innerText(),/1\/5/);const cards=await phone.locator('.answer').all();for(const c of cards){const b=await c.boundingBox();assert.ok(b.x>=0&&b.x+b.width<=360&&b.y+b.height<=640)}const shield=await phone.locator('#drop').boundingBox();assert.ok(shield.y+shield.height<=640);await display.screenshot({path:'test-display.png'});await phone.screenshot({path:'test-phone.png'});const policy=await phone.locator('.phone-policy span').innerText();const first=bank.find(q=>q.policy===policy).options.find(o=>o.covered).label;const card=phone.locator('.answer').filter({hasText:first});let box=await card.boundingBox();await phone.mouse.move(box.x+box.width/2,box.y+box.height/2);await phone.mouse.down();await phone.mouse.move(180,620,{steps:8});await phone.mouse.up();assert.equal(await phone.locator('.answer.used').count(),0);box=await card.boundingBox();const target=await phone.locator('#drop').boundingBox();await phone.mouse.move(box.x+box.width/2,box.y+box.height/2);await phone.mouse.down();await phone.mouse.move(target.x+target.width/2,target.y+target.height/2,{steps:8});await phone.mouse.up();await phone.locator('.answer.used').filter({hasText:first}).waitFor();for(let i=0;i<5;i++){await round(phone,true);if(i<4){await phone.getByText('Fully covered! +20').waitFor();await phone.locator('#next').click();await phone.getByText(`ROUND ${i+2}/5`).waitFor()}}await phone.getByText('Pick your').waitFor();await phone.locator('[data-prize="0"]').click();await display.getByText('Your prize is ready').waitFor();const prize=await display.locator('.prize.revealed b').innerText();await phone.reload();await phone.getByText('It’s').waitFor();assert.equal(await phone.locator('.prize.revealed b').innerText(),prize);await phone.locator('#finish').click();await display.getByText('Scan to play').waitFor()}finally{await browser.close()}});
test('wrong answer loses points and five-round loss',async()=>{const {browser,display,phone}=await setup(3401);try{for(let i=0;i<5;i++){await round(phone,false);await phone.locator('.phone-feedback.bad').waitFor();assert.match(await phone.locator('.phone-meta').innerText(),/0 \/ 100/);await phone.locator('#next').click();if(i<4)await phone.getByText(`ROUND ${i+2}/5`).waitFor()}await phone.getByText('GAME COMPLETE').waitFor();await display.getByText('0 / 100').waitFor();await phone.locator('#finish').click()}finally{await browser.close()}});
test('seven-question mode ends below target after seven unique rounds',async()=>{const {browser,phone}=await setup(3402);try{assert.match(await phone.locator('.phone-meta').innerText(),/1\/7/);for(let i=0;i<7;i++){await round(phone,false);await phone.locator('#next').click();if(i<6)await phone.getByText(`ROUND ${i+2}/7`).waitFor()}await phone.getByText('GAME COMPLETE').waitFor()}finally{await browser.close()}});




test('wide controller art, legacy card data, and audio controls', async () => {
  const {browser,display,phone} = await setup(3401);
  try {
    await phone.setViewportSize({width:1920,height:900});
    await phone.locator('.answer').first().waitFor();
    const sound = phone.locator('#audio-toggle');
    assert.equal(await sound.getAttribute('aria-pressed'),'true');
    await sound.click();
    await phone.waitForFunction(()=>document.querySelector('#audio-toggle').getAttribute('aria-pressed')==='false');
    await phone.reload();
    await phone.locator('.board').waitFor();
    assert.equal(await sound.getAttribute('aria-pressed'),'false');
    await sound.click();
    await phone.waitForFunction(()=>document.querySelector('#audio-toggle').getAttribute('aria-pressed')==='true');
    assert.equal(await display.locator('#audio-toggle').getAttribute('aria-pressed'),'false');
    await display.locator('#audio-toggle').click();
    await display.waitForFunction(()=>document.querySelector('#audio-toggle').getAttribute('aria-pressed')==='true');
    const faces = await phone.evaluate(()=>state.question.options.map(({label})=>itemFace({label})));
    assert.ok(faces.every(face=>face.includes('background-position')));
    const shield = await phone.locator('.drop').boundingBox();
    assert.ok(shield.width>300 && shield.x>0);
    assert.equal(await phone.locator('.floating-crest img').evaluate(img=>img.complete && img.naturalWidth>0),true);
    await phone.screenshot({path:'test-player-wide.png'});
    display.once('dialog',d=>d.accept());
    await display.locator('#reset').click();
    await display.getByText('Scan to play').waitFor();
  } finally { await browser.close(); }
});

test('rapid drops fill or drain the shield before any response, with server-only points', async () => {
  const {browser,display,phone}=await setup(3401);
  let releaseBackground, releaseAnswer;
  const background=new Promise(resolve=>{releaseBackground=resolve;});
  const answer=new Promise(resolve=>{releaseAnswer=resolve;});
  try {
    const policy=await phone.locator('.phone-policy span').innerText();
    const options=bank.find(q=>q.policy===policy).options;
    const [first,second]=options.filter(o=>o.covered);
    const wrong=options.find(o=>!o.covered);
    const card=phone.locator('.answer[data-id]').filter({hasText:first.label});
    const shield=phone.locator('#drop .shield');
    const tap=async option=>{
      await phone.locator('.answer[data-id]').filter({hasText:option.label}).tap();
      await phone.locator('#drop').tap();
    };
    await shield.evaluate(el=>{el.dataset.testMounted='yes';});
    await phone.route('**/api/game',async route=>{
      const event=route.request().postDataJSON().event;
      if(event==='state' || event==='cue')await background;
      if(event==='choose')await answer;
      await route.continue().catch(()=>{});
    });
    const waitingPoll=phone.waitForRequest(r=>r.url().endsWith('/api/game') && r.postDataJSON().event==='state');
    await waitingPoll;
    const submitted=phone.waitForRequest(r=>r.url().endsWith('/api/game') && r.postDataJSON().event==='choose',{timeout:2500});
    await phone.evaluate(()=>{
      document.addEventListener('pointerup',()=>{
        window.countOnRelease=document.querySelector('.crest-count b').textContent;
      },{once:true});
    });
    await card.dragTo(shield);
    await submitted;
    assert.equal(await phone.evaluate(()=>window.countOnRelease),'1');
    assert.equal(await shield.getAttribute('aria-label'),'1 of 3 covered');
    assert.equal(await card.isDisabled(),true);
    await tap(second);
    assert.equal(await shield.getAttribute('aria-label'),'2 of 3 covered');
    assert.equal(await phone.locator('.answer.used').count(),2);
    await tap(wrong);
    assert.match(await shield.getAttribute('class'),/\bdeflect\b/);
    assert.equal(await shield.getAttribute('aria-label'),'0 of 3 covered');
    assert.equal(await shield.locator('.crest-glass').evaluate(el=>el.style.getPropertyValue('--charge')),'0%');
    assert.equal(await phone.locator('.answer.rejected').innerText(),wrong.label);
    assert.equal(await phone.evaluate(()=>state.accepted.length),0);
    assert.equal(await phone.locator('.phone-meta b').innerText(),'0 / 100 POINTS');
    releaseAnswer();
    await phone.locator('#next').waitFor();
    assert.equal(await shield.getAttribute('data-test-mounted'),'yes');
    assert.equal(await shield.getAttribute('aria-label'),'0 of 3 covered');
    await display.locator('.cover .deflect').waitFor();
    assert.equal(await display.locator('.cover .crest-count b').innerText(),'0');
    releaseBackground();
    await phone.locator('#next').click();
    await phone.getByText('ROUND 2/5').waitFor();
    const nextPolicy=await phone.locator('.phone-policy span').innerText();
    const covered=bank.find(q=>q.policy===nextPolicy).options.filter(o=>o.covered);
    let confirm,releaseEarlier,receiveBatch;
    const frozen=new Promise(resolve=>{confirm=resolve;});
    const earlier=new Promise(resolve=>{releaseEarlier=resolve;});
    const sent=new Promise(resolve=>{receiveBatch=resolve;});
    const batches=[];
    await phone.route('**/api/game',async route=>{
      const cmd=route.request().postDataJSON();
      if(cmd.event==='choose'){
        batches.push(cmd.ids);
        if(batches.length===3)receiveBatch();
        await (cmd.ids.length===3 ? frozen : earlier);
      }
      await route.continue().catch(()=>{});
    });
    try{
      for(const option of covered)await tap(option);
      await Promise.race([sent,phone.waitForTimeout(1000)]);
      assert.deepEqual(batches.map(ids=>ids.length),[1,2,3]);
      assert.equal(await shield.getAttribute('aria-label'),'3 of 3 covered');
      assert.equal(await shield.locator('.crest-glass').evaluate(el=>el.style.getPropertyValue('--charge')),'100%');
      assert.equal(await phone.locator('.phone-meta b').innerText(),'0 / 100 POINTS');
      assert.equal(await phone.locator('.answer:enabled').count(),0);
      confirm();
      await phone.getByText('Fully covered! +20').waitFor();
    }finally{confirm();releaseEarlier();}
    assert.equal(await phone.locator('.phone-meta b').innerText(),'20 / 100 POINTS');
    assert.equal(await shield.getAttribute('aria-label'),'3 of 3 covered');
    display.once('dialog',dialog=>dialog.accept());
    await display.locator('#reset').click();
    await display.getByText('Scan to play').waitFor();
  } finally {
    releaseBackground();
    releaseAnswer();
    await browser.close();
  }
});
