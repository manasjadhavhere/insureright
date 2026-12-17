const {test,after}=require('node:test');const assert=require('node:assert/strict');const {spawn}=require('node:child_process');const {chromium}=require('playwright');const fs=require('fs');const path=require('path');
const bank=require('./data/questions.json');const tmp=path.join(__dirname,'data','test-bank.json');const extended=[...bank,...[6,7].map(i=>({...bank[0],id:'test-'+i}))];fs.writeFileSync(tmp,JSON.stringify(extended));
const testEnv={...process.env,RESULTS_DB:':memory:',VERCEL:''};
const servers=[spawn(process.execPath,['server.js'],{env:{...testEnv,PORT:'3401',PUBLIC_URL:'http://127.0.0.1:3401'}}),spawn(process.execPath,['server.js'],{env:{...testEnv,PORT:'3402',PUBLIC_URL:'http://127.0.0.1:3402',QUESTION_BANK:tmp}})];
after(()=>{servers.forEach(s=>s.kill());fs.rmSync(tmp,{force:true})});
test('question editor keeps selection drafts separate, protects stale edits and updates both screens',async t=>{
  const server=spawn(process.execPath,['server.js'],{env:{...testEnv,PORT:'3403',PUBLIC_URL:'http://127.0.0.1:3403'}});
  t.after(()=>server.kill());
  await ready(3403);
  const root='http://127.0.0.1:3403';
  const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  t.after(()=>browser.close());
  const page=await browser.newPage(),other=await browser.newPage({viewport:{width:320,height:568}});
  const errors=[];
  for(const tab of [page,other]){
    tab.setDefaultTimeout(6500);
    tab.on('pageerror',err=>errors.push(err.message));
    await tab.goto(root+'/questions');
    await tab.locator('article').first().waitFor();
    assert.equal(await tab.locator('.edit').count(),30);
    assert.ok(await tab.locator('article input').first().isDisabled());
  }
  await page.locator('#none').click();
  assert.equal(await page.locator('article input:checked').count(),1);
  for(let i=1;i<=6;i++)await page.locator('article label').nth(i).click();
  await page.locator('.edit').first().click();
  const field=name=>page.locator('#edit-form [name="'+name+'"]');
  await field('card0').fill(' laptop ');
  await page.locator('#save-edit').click();
  await page.getByText('Use a different name for each card.').waitFor();
  const text={title:'Maya at home',question:'Maya lost her devices. She only used her camera for work.',
    ask:'Which items can Maya claim?',policy:'Cover includes items used for fun & games.',card0:'Mobile phone'};
  for(const [k,v] of Object.entries(text))await field(k).fill(v);
  await page.locator('#save-edit').click();
  await page.locator('dialog').waitFor({state:'hidden'});
  assert.equal(await page.locator('article input:checked').count(),7);
  assert.equal((await (await page.request.get(root+'/api/questions')).json()).ids.length,30);
  await page.locator('#save').click();
  await page.getByText('Saved for the next game.').waitFor();
  await other.locator('.edit').first().click();
  await other.locator('[name=title]').fill('Stale title');
  await other.locator('#save-edit').click();
  await other.locator('#edit-error').getByText(/changed elsewhere/).waitFor();
  await other.locator('#cancel-edit').click();
  await other.locator('#reload').click();
  await other.locator('article').first().waitFor();
  assert.equal(await other.locator('article input:checked').count(),7);
  await other.locator('[type=search]').fill(text.card0);
  assert.equal(await other.locator('article:visible').count(),1);
  const {browser:game,phone,display}=await setup(3403);
  t.after(()=>game.close());
  await display.locator('.brief h1').getByText(text.question).waitFor();
  assert.equal(await display.locator('.ask').textContent(),text.ask);
  assert.equal(await phone.locator('.phone-policy span').textContent(),text.policy);
  await phone.locator('.answer').getByText(text.card0).waitFor();
  await other.locator('.edit').first().click();
  assert.ok(await other.locator('.edit-body').evaluate(el=>el.scrollWidth<=el.clientWidth));
  await other.locator('#restore').click();
  await other.locator('#save-edit').click();
  await other.locator('dialog').waitFor({state:'hidden'});
  assert.equal((await (await page.request.get(root+'/api/questions')).json()).questions[0].title,bank[0].title);
  await phone.reload();
  await phone.locator('.answer').getByText(text.card0).waitFor();
  assert.deepEqual(errors,[]);
});
async function ready(port){for(let i=0;i<60;i++){try{let r=await fetch(`http://127.0.0.1:${port}/display`);if(r.ok)return}catch{} await new Promise(r=>setTimeout(r,100))}throw Error('server failed')}
async function setup(port){await ready(port);const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});const display=await browser.newPage({viewport:{width:1920,height:1080}});const phone=await browser.newPage({viewport:{width:360,height:640},isMobile:true,hasTouch:true}); display.setDefaultTimeout(5000); phone.setDefaultTimeout(5000);await display.goto(`http://127.0.0.1:${port}/display`);await phone.goto(`http://127.0.0.1:${port}/play`);await display.getByText('Scan to play').waitFor();assert.equal(await display.locator('img[src="/api/qr"]').count(),1);
  await phone.locator('#name').waitFor();
  assert.equal(await display.locator('.welcome .game-logo').getAttribute('src'),'/logo.png');
  assert.equal(await phone.locator('.phone-intro .game-logo').getAttribute('src'),'/logo_true.png');
  await phone.locator('#name').fill('Test Player');await phone.locator('#join').click();await display.getByText('WELCOME, TEST PLAYER').waitFor();
  const tutorialLogo=await display.locator('.tutorial-room .game-logo').boundingBox();
  const tutorialBox=await display.locator('.tutorial-room').boundingBox();
  assert.ok(tutorialLogo.x>display.viewportSize().width/2);
  assert.ok(Math.abs((tutorialLogo.x+tutorialLogo.width/2)-(tutorialBox.x+(tutorialBox.width-display.viewportSize().width*0.05)/2))<2);
  await phone.getByText('Ready to').waitFor();const other=await browser.newPage();await other.goto(`http://127.0.0.1:${port}/play`);await other.getByText('in progress.').waitFor();await other.close();await phone.locator('#start').click();
  await phone.locator('.phone-game').waitFor();
  assert.equal(await phone.locator('.phone-header .game-logo').getAttribute('src'),'/logo.png');
  return {browser,display,phone};}
async function choose(phone,label,correct){
  const card=phone.locator('.answer').filter({hasText:label});
  await card.click();
  await phone.locator('#drop').click();
  await card.waitFor({state:'hidden'});
  if(!correct)await phone.locator('.phone-feedback.bad').waitFor();
}
async function round(phone,correct){
  const policy=await phone.locator('.phone-policy span').innerText();
  const {options}=bank.find(q=>q.policy===policy);
  assert.equal(await phone.evaluate(()=>state.review),undefined);
  if(!correct){
    await choose(phone,options.find(o=>!o.covered).label,false);
    assert.equal(await phone.locator('#next').count(),0);
    assert.equal(await phone.locator('.answer:enabled').count(),3);
    assert.equal(await phone.locator('[data-clock]').getAttribute('data-stage'),'normal');
  }
  for(const o of options.filter(o=>o.covered).slice(0,correct?3:2)){
    if(!await phone.locator('.answer.played').filter({hasText:o.label}).count())await choose(phone,o.label,true);
  }
  await phone.locator('#next').waitFor();
  const excluded=options.find(o=>!o.covered);
  assert.equal(await phone.locator('.phone-policy span').textContent(),excluded.explanation);
  assert.equal(await phone.locator('.phone-policy b').textContent(),'Outside cover · '+excluded.label);
}
test('seven-question win, persistent prize, blocked second player and layout',async()=>{const {browser,display,phone}=await setup(3401);try{
  for(const page of [display,phone]){
    if(await page.locator('#audio-toggle').getAttribute('aria-pressed')==='false')await page.locator('#audio-toggle').click();
    await page.locator('#audio-toggle[aria-pressed="true"]').waitFor();
    await page.evaluate(()=>{
      const playWin=gameSound.win;
      window.winSounds=[];
      gameSound.win=()=>{
        const start=OscillatorNode.prototype.start;
        const times=[];
        OscillatorNode.prototype.start=function(when){
          times.push(when);
          return start.call(this,when);
        };
        try{playWin();}
        finally{OscillatorNode.prototype.start=start;}
        winSounds.push(Math.max(...times)-Math.min(...times));
      };
    });
  }
  assert.match(await phone.locator('.phone-meta').innerText(),/1\/7/);const cards=await phone.locator('.answer').all();for(const c of cards){const b=await c.boundingBox();assert.ok(b.x>=0&&b.x+b.width<=360&&b.y+b.height<=640)}const shield=await phone.locator('#drop').boundingBox();assert.ok(shield.y+shield.height<=640);await display.screenshot({path:'test-display.png'});await phone.screenshot({path:'test-phone.png'});const policy=await phone.locator('.phone-policy span').innerText();const first=bank.find(q=>q.policy===policy).options.find(o=>o.covered).label;const card=phone.locator('.answer').filter({hasText:first});let box=await card.boundingBox();await phone.mouse.move(box.x+box.width/2,box.y+box.height/2);await phone.mouse.down();await phone.mouse.move(180,620,{steps:8});await phone.mouse.up();assert.equal(await phone.locator('.answer.played').count(),0);box=await card.boundingBox();const target=await phone.locator('#drop').boundingBox();await phone.mouse.move(box.x+box.width/2,box.y+box.height/2);await phone.mouse.down();await phone.mouse.move(target.x+target.width/2,target.y+target.height/2,{steps:8});await phone.mouse.up();await card.waitFor({state:'hidden'});
  for(let i=0;i<7;i++){
    assert.equal(await phone.locator('.clock-arc').getAttribute('pathLength'),String([60,50,45,40,35,30,25][i]));
    await round(phone,true);
    await phone.getByText('You earned 10 points!').waitFor();
    assert.equal(await phone.locator('.phone-meta b').innerText(),'SCORE '+Math.round((i+1)*100/7)+'%');
    if(i===6)await display.getByText('You earned 10 points!').waitFor();
    await phone.locator('#next').click();
    if(i<6)await phone.getByText('ROUND '+(i+2)+'/7').waitFor();
  }
  for(const page of [display,phone]){
    await page.locator('.winner.celebrating').waitFor();
    assert.equal(await page.locator('.winner .eyebrow').textContent(),'Congrats, Test Player!');
    assert.match(await page.locator('.winner h1').textContent(),/You’ve won a gift hamper!/i);
    assert.equal(await page.locator('[data-prize],.prize').count(),0);
    assert.equal(await page.locator('.victory-score').textContent(),'100%');
    assert.equal(await page.locator('canvas.victory-confetti').evaluate(el=>getComputedStyle(el).pointerEvents),'none');
    assert.ok(await page.evaluate(()=>winSounds.length===1 && winSounds[0]>1.5));
  }
  const brand=await display.locator('.winner .game-logo').boundingBox();
  const message=await display.locator('.winner h1').boundingBox();
  assert.ok(brand.x>display.viewportSize().width/2);
  assert.ok(Math.abs(brand.x+brand.width/2-message.x-message.width/2)<2);
  const deadline=await phone.evaluate(()=>state.deadline);
  assert.equal(await display.evaluate(()=>state.deadline),deadline);
  await phone.waitForTimeout(1200);
  await phone.reload();
  await phone.locator('.winner').waitFor();
  assert.equal(await phone.evaluate(()=>state.deadline),deadline);
  assert.match(await phone.locator('.winner h1').textContent(),/gift hamper!/i);
  assert.equal(await phone.locator('.celebrating,canvas.victory-confetti').count(),0);
  await checkHomeReturn(display,phone);
}finally{await browser.close()}});

async function checkHomeReturn(display,phone){
  for(const page of [display,phone]){
    assert.equal(await page.locator('#finish,#reset').count(),0);
    assert.match(await page.locator('[data-return-time]').textContent(),/^\d+s$/);
  }
  for(const page of [phone,display]){
    await page.locator('#skip').waitFor({timeout:10000});
    assert.equal(await page.locator('.recap').count(),7);
    await page.locator('.recap summary').first().click();
    assert.equal(await page.locator('.recap[open] p').count(),4);
  }
  await phone.locator('#skip').click();
  await Promise.all([
    display.getByText('Scan to play').waitFor({timeout:16000}),
    phone.locator('#join').waitFor({timeout:16000})
  ]);
  assert.equal(await phone.locator('#name').inputValue(),'');
  assert.equal(await phone.evaluate(()=>localStorage.getItem('ir-token')),null);
  assert.equal(await display.locator('.victory-confetti').count(),0);
}
test('a wrong first pick stays live and two correct picks earn six points',async()=>{
  const {browser,display,phone}=await setup(3401);
  try{
    for(let i=0;i<7;i++){
      await round(phone,false);
      assert.equal(await phone.locator('.round-popup').count(),0);
      assert.equal(await phone.locator('.phone-feedback').textContent(),'You earned 6 points!');
      assert.equal(await phone.locator('.phone-meta b').innerText(),'SCORE '+Math.round((i+1)*60/7)+'%');
      await phone.locator('#next').click();
      if(i<6)await phone.getByText('ROUND '+(i+2)+'/7').waitFor();
    }
    await phone.getByText('GAME COMPLETE').waitFor();
    await display.getByText('Game complete').waitFor();
    await display.getByText('60%').waitFor();
    await checkHomeReturn(display,phone);
    await phone.locator('#name').fill('Next player');
    await phone.locator('#join').click();
    await display.getByText('WELCOME, NEXT PLAYER').waitFor();
    display.once('dialog',dialog=>dialog.accept());
    await display.locator('#reset').click();
    await display.getByText('Scan to play').waitFor();
  }finally{await browser.close();}
});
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
    const faces = await phone.evaluate(()=>state.question.options.map(itemFace));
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

test('music decodes, follows the timer, and ignores stale loads and repeated updates',async()=>{
  await ready(3401);
  const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  try{
    const page=await browser.newPage();
    page.setDefaultTimeout(5000);
    // Isolate the real audio engine and served MP3s from polling and the live game clock.
    await page.route('**/music-test',r=>r.fulfill({contentType:'text/html',body:
      '<button id="audio-toggle"></button><script>localStorage.setItem("insure-right-audio-venue","off")</script><script src="/audio.js"></script>'}));
    await page.goto('http://127.0.0.1:3401/music-test');
    await page.evaluate(()=>{
      window.starts=[];
      const start=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(when,offset){
        const record={offset,duration:this.buffer.duration,loop:this.loop,ended:false};
        starts.push(record);
        this.addEventListener('ended',()=>record.ended=true);
        return start.call(this,when,offset);
      };
      gameSound.sync({phase:'welcome'},true);
    });
    const sound=page.locator('#audio-toggle');
    await sound.click();
    await page.waitForFunction(()=>starts.length===1);
    for(let track=1;track<=6;track++){
      await page.evaluate(track=>{
        const round={phase:'round',track,seconds:60,deadline:Date.now()+55000};
        gameSound.sync(round,true);
        gameSound.sync({...round},true);
      },track);
      await page.waitForFunction(n=>starts.length===n+1 && starts[n-1].ended,track);
      await page.evaluate(()=>gameSound.sync({phase:'result'},true));
      await page.waitForFunction(n=>starts[n].ended,track);
    }
    const cues=await page.evaluate(()=>starts);
    assert.equal(new Set(cues.map(c=>c.duration)).size,7);
    assert.ok(cues.every(c=>c.loop && c.duration>20));
    assert.ok(cues.slice(1).every(c=>c.offset>=5 && c.offset<10));

    // A slow load spanning mute/unmute must produce only one source.
    let release;
    const gate=new Promise(resolve=>{release=resolve;});
    await page.route('**/question-1.mp3',async r=>{await gate;await r.continue();});
    const pending=page.waitForRequest('**/question-1.mp3');
    await page.evaluate(()=>gameSound.sync({phase:'round',track:1,seconds:25,deadline:Date.now()+25000},true));
    await pending;
    await sound.click();
    await page.locator('[aria-pressed="false"]').waitFor();
    await sound.click();
    await page.locator('[aria-pressed="true"]').waitFor();
    release();
    await page.waitForFunction(()=>starts.length>=8);
    await page.evaluate(()=>gameSound.sync({phase:'round',track:1,seconds:25,deadline:Date.now()+500},true));
    await page.waitForFunction(()=>starts.at(-1).ended && starts.length>=9);
    assert.equal(await page.evaluate(()=>starts.length),9);
    assert.ok(await page.evaluate(()=>starts.every(c=>c.ended)));
  }finally{await browser.close();}
});

test('clock highlights and changes real tick sounds on both screens without replaying beats',async()=>{
  const {browser,display,phone}=await setup(3401);
  try{
    for(const page of [phone,display]){
      await page.locator('[data-clock][data-stage="normal"]').waitFor();
      const sound=page.locator('#audio-toggle');
      if(await sound.getAttribute('aria-pressed')==='false')await sound.click();
      await page.locator('#audio-toggle[aria-pressed="true"]').waitFor();
      const samples=await page.evaluate(()=>{
        const clock=document.querySelector('[data-clock]');
        const originalStart=OscillatorNode.prototype.start;
        const realNow=Date.now;
        let tones=[];
        OscillatorNode.prototype.start=function(...args){
          tones.push(this.frequency.value);
          return originalStart.apply(this,args);
        };
        function sample(ms){
          Date.now=()=>state.deadline-(window.gameClockOffset||0)-ms;
          tones=[];
          updateClock();
          return {tones,label:clock.textContent.trim(),stage:clock.dataset.stage};
        }
        try{
          const result=[sample(19800),sample(19600),sample(19300),sample(9800),sample(4800),
            sample(4300),sample(4300),sample(4900),sample(0)];
          state.phase='result';
          result.push(sample(2000));
          return result;
        }finally{
          state.phase='round';
          Date.now=realNow;
          OscillatorNode.prototype.start=originalStart;
        }
      });
      assert.deepEqual(samples.map(s=>s.tones.length),[2,0,0,2,3,2,0,0,0,0]);
      assert.deepEqual([samples[0].stage,samples[3].stage,samples[4].stage],['normal','warning','urgent']);
      assert.notEqual(samples[0].tones[0],samples[3].tones[0]);
      assert.notEqual(samples[3].tones[0],samples[4].tones[0]);
      assert.equal(samples[5].label,'5s');
      assert.equal(samples[9].label,'Next · 2s');
      await sound.click();
      await page.locator('#audio-toggle[aria-pressed="false"]').waitFor();
      assert.equal(await page.evaluate(()=>{
        const start=OscillatorNode.prototype.start;
        let muted=true;
        OscillatorNode.prototype.start=()=>{muted=false;};
        try{gameSound.tick('urgent',6);return muted;}
        finally{OscillatorNode.prototype.start=start;}
      }),true);
    }
    display.once('dialog',dialog=>dialog.accept());
    await display.locator('#reset').click();
    await display.getByText('Scan to play').waitFor();
  }finally{await browser.close();}
});

test('rapid drops update the shield before any response, with server-only points', async () => {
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
    assert.equal(await phone.evaluate(()=>window.countOnRelease),'33%');
    assert.equal(await shield.getAttribute('aria-label'),'33% covered');
    assert.equal(await card.isDisabled(),true);
    await card.waitFor({state:'hidden'});
    assert.equal(await phone.locator('.answer:visible').count(),3);
    await tap(second);
    assert.equal(await shield.getAttribute('aria-label'),'67% covered');
    assert.equal(await phone.locator('.answer.played').count(),2);
    await tap(wrong);
    assert.match(await shield.getAttribute('class'),/\bdeflect\b/);
    assert.equal(await shield.getAttribute('aria-label'),'67% covered');
    assert.equal(await phone.locator('.answer:enabled').count(),0);
    await phone.locator('.answer').filter({hasText:wrong.label}).waitFor({state:'hidden'});
    assert.equal(await phone.locator('.answer:visible').count(),1);
    assert.equal(await phone.evaluate(()=>state.accepted.length),0);
    assert.equal(await phone.locator('.phone-meta b').innerText(),'SCORE 0%');
    releaseAnswer();
    await phone.locator('#next').waitFor();
    assert.equal(await shield.getAttribute('data-test-mounted'),'yes');
    assert.equal(await shield.getAttribute('aria-label'),'67% covered');
    await display.locator('.cover .excluded').waitFor();
    assert.equal(await display.locator('.cover .crest-count b').innerText(),'67%');
    releaseBackground();
    await phone.locator('#next').click();
    await phone.getByText('ROUND 2/7').waitFor();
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
      assert.equal(await shield.getAttribute('aria-label'),'100% covered');
      assert.equal(await shield.locator('.crest-glass').evaluate(el=>el.style.getPropertyValue('--charge')),'100%');
      assert.equal(await phone.locator('.phone-meta b').innerText(),'SCORE 9%');
      assert.equal(await phone.locator('.answer:enabled').count(),0);
      confirm();
      await phone.getByText('You earned 10 points!').waitFor();
    }finally{confirm();releaseEarlier();}
    assert.equal(await phone.locator('.phone-meta b').innerText(),'SCORE 23%');
    assert.equal(await shield.getAttribute('aria-label'),'100% covered');
    display.once('dialog',dialog=>dialog.accept());
    await display.locator('#reset').click();
    await display.getByText('Scan to play').waitFor();
  } finally {
    releaseBackground();
    releaseAnswer();
    await browser.close();
  }
});
