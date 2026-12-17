const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const localStore=require('./lib/local-store');
const {update}=require('./lib/store');
const questions=require('./api/questions');

test('the revised stories have two sentences and a single policy rule',()=>{
  const rows=require('./data/questions.json');
  for(const q of rows.slice(11)){
    assert.equal(q.question.split('. ').length,2,q.id);
    assert.equal(q.policy.split('. ').length,1,q.id);
    assert.doesNotMatch(JSON.stringify(q),/dentist|dental|tooth/i);
  }
  assert.equal(rows[27].id,'delivery-van');
});

test('older pools keep their seven choices and gain the fixed Maya opener',async t=>{
  const store=localStore(':memory:');
  t.after(()=>store.close());
  const ids=require('./data/questions.json').slice(-7).map(q=>q.id);
  const old=ids.map(id=>id==='delivery-van'?'dentist':id);
  store.saveSelection(null,JSON.stringify({revision:'old',ids:old}));
  let pool;
  await questions({method:'GET',app:{locals:{store}}},{setHeader(){},json(data){pool=data;}});
  assert.deepEqual(pool.ids,['home-break-in',...ids]);
  const {g}=await update(store,{event:'join',name:'Test'});
  assert.equal(g.questions[0].id,'home-break-in');
  assert.equal(g.questions.length,7);
  assert.ok(g.questions.slice(1).every(q=>ids.includes(q.id)));
});

test('review deck has six moderate scenarios and unambiguous card labels',()=>{
  const rows=require('./data/questions.json');
  assert.equal(rows.filter(q=>q.moderate).length,6);
  const first=rows.find(q=>q.id==='home-break-in');
  assert.deepEqual(first.options.filter(o=>o.covered).map(o=>o.label).sort(),['Laptop','Phone','Tablet']);
  for(const q of rows){
    assert.ok(q.title && q.ask.endsWith('?'),q.id);
    for(const card of q.options){
      const matches=q.options.filter(o=>o.label.toLowerCase().includes(card.label.toLowerCase()));
      assert.equal(matches.length,1,q.id+' / '+card.label);
    }
  }
});

function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ir-pool-'));
  const file=path.join(dir,'test.sqlite');
  let store=localStore(file);
  t.after(()=>{store.close();fs.rmSync(dir,{recursive:true,force:true});});
  async function request(body,status=200){
    let code=200,data;
    await questions({method:body?'POST':'GET',headers:{'content-type':'application/json'},app:{locals:{store}},body},
      {setHeader(){},status(n){code=n;return this;},json(result){data=result;}});
    assert.equal(code,status);
    return data;
  }
  return {request,reopen(){store.close();store=localStore(file);},run:cmd=>update(store,cmd)};
}

test('the shared pool survives reopening, applies only to new deals and rejects stale or invalid saves',async t=>{
  const {request,reopen,run}=fixture(t);
  const original=await request();
  assert.equal(original.ids.length,30);
  assert.equal(original.minimum,7);
  assert.ok(original.questions.every(q=>q.cards.length===4 && q.title && !q.options));
  const first=original.ids.slice(0,7),second=[original.fixedId,...original.ids.slice(-6)];
  for(const ids of [[],first.slice(1),[...first,first[0]],[...first,'unknown'],original.ids.slice(-7),null]){
    await request({revision:null,ids},400);
  }
  const saved=await request({revision:null,ids:first});
  await request({revision:null,ids:second},409);
  reopen();
  assert.deepEqual((await request()).ids,first);
  const join=()=>run({event:'join',name:'Player'});
  const {g}=await join();
  const idsOf=game=>game.questions.map(q=>q.id).sort();
  assert.deepEqual(idsOf(g),[...first].sort());
  const changed=await request({revision:saved.revision,ids:second});
  const started=await run({event:'start',token:g.token});
  assert.deepEqual(idsOf(started.g),idsOf(g));
  await run({event:'reset',operator:true});
  assert.deepEqual(idsOf((await join()).g),[...second].sort());
  await request({revision:changed.revision,ids:original.ids});
  assert.deepEqual((await request()).ids,original.ids);
});

test('Maya always opens once, followed by six unique questions even without any other easy options',()=>{
  const {action,bank}=require('./lib/game');
  const pool=['home-break-in',...bank().filter(q=>!q.easy).slice(0,6).map(q=>q.id)];
  for(const ids of [pool,null]){
    for(let n=0;n<20;n++){
      const {g}=action(null,{event:'join',name:'Maya'},1000,ids);
      assert.equal(g.questions[0].id,'home-break-in');
      assert.equal(new Set(g.questions.map(q=>q.id)).size,7);
      if(ids)assert.ok(g.questions.every(q=>ids.includes(q.id)));
      else assert.ok(g.questions[1].easy);
    }
  }
});

function draft({id,title,ask,question,policy,cards}){
  return {id,title,ask,question,policy,cards};
}

test('edits persist independently of selection, preserve scoring and never change a running game',async t=>{
  const {request,reopen,run}=fixture(t);
  const original=await request();
  const [first,second]=original.questions;
  const join=()=>run({event:'join',name:'Player'});
  const {g}=await join();
  const edit={...draft(first),title:'Missing gadgets',question:'  Maya lost her devices.\n She used three for fun.',
    policy:'Cover includes personal use.',ask:'Which three qualify?',cards:['Mobile','Work laptop','Work camera','Tablet']};
  const one=await request({revision:null,edit});
  assert.deepEqual({id:first.id,...one.question.original},draft(first));
  assert.equal(one.question.question,'Maya lost her devices. She used three for fun.');
  await request({revision:null,edit},409);
  await request({revision:null,ids:original.ids},409);
  const ids=original.ids.slice(0,7);
  const selection=await request({revision:one.revision,ids});
  await request({revision:one.revision,edit},409);
  const two=await request({revision:selection.revision,edit:{...draft(second),title:'Another flood'}});
  reopen();
  const loaded=await request();
  assert.deepEqual(loaded.ids,ids);
  assert.deepEqual(loaded.questions[0],one.question);
  assert.equal(loaded.questions[1].title,'Another flood');
  const started=await run({event:'start',token:g.token});
  assert.deepEqual(started.g.questions,g.questions);
  await run({event:'reset',operator:true});
  const next=(await join()).g;
  const q=next.questions[0];
  for(const k of ['title','ask','question','policy'])assert.equal(q[k],one.question[k]);
  for(const o of q.options){
    assert.equal(o.label,edit.cards[first.art.indexOf(o.art)]);
    assert.equal(o.covered,o.label!=='Work camera');
  }
  await run({event:'start',token:next.token});
  const picked=await run({event:'choose',round:1,token:next.token,ids:q.options.map((o,i)=>i).filter(i=>q.options[i].covered)});
  assert.equal(picked.g.score,10);
  const restored=await request({revision:two.revision,edit:draft(first)});
  assert.deepEqual(restored.question,first);
  assert.equal((await request()).questions[1].title,'Another flood');
});

test('only valid text can be edited and failed updates leave the bank intact',async t=>{
  const {request}=fixture(t);
  const original=await request(),q=draft(original.questions[0]);
  for(const item of original.questions){
    const result=require('./lib/question-copy').validateEdit(draft(item),require('./data/questions.json').find(o=>o.id===item.id));
    assert.deepEqual(result,{changes:{}});
  }
  for(const bad of [{id:'unknown'},{policy:' '},{ask:null},{question:'X'.repeat(201)},{title:2},
    {cards:[]},{cards:['A','b','c',' a ']},{cards:['A','B','C','D'.repeat(25)]},
    {cards:['A','B',false,'D']},{covered:true},{art:'bad'},{options:[]},{policy:'\u200b'}]){
    await request({revision:null,edit:{...q,...bad}},400);
  }
  await request({revision:null,edit:q,ids:original.ids},400);
  assert.deepEqual(await request(),original);
});
