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

test('a previously saved seven-question selection keeps the replacement round',async t=>{
  const store=localStore(':memory:');
  t.after(()=>store.close());
  const ids=require('./data/questions.json').slice(-7).map(q=>q.id);
  const old=ids.map(id=>id==='delivery-van'?'dentist':id);
  store.saveSelection(null,JSON.stringify({revision:'old',ids:old}));
  let pool;
  await questions({method:'GET',app:{locals:{store}}},{setHeader(){},json(data){pool=data;}});
  assert.deepEqual(pool.ids,ids);
  const {g}=await update(store,{event:'join',name:'Test'});
  assert.deepEqual(g.questions.map(q=>q.id).sort(),ids.sort());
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

test('the shared pool survives reopening, applies only to new deals and rejects stale or invalid saves',async t=>{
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
  const original=await request();
  assert.equal(original.ids.length,30);
  assert.equal(original.minimum,7);
  assert.ok(original.questions.every(q=>q.cards.length===4 && q.title && !q.options));
  const first=original.ids.slice(0,7),second=original.ids.slice(-7);
  for(const ids of [[],first.slice(1),[...first,first[0]],[...first,'unknown'],null]){
    await request({revision:null,ids},400);
  }
  const saved=await request({revision:null,ids:first});
  await request({revision:null,ids:second},409);
  store.close();
  store=localStore(file);
  assert.deepEqual((await request()).ids,first);
  const join=()=>update(store,{event:'join',name:'Player'});
  const {g}=await join();
  const idsOf=game=>game.questions.map(q=>q.id).sort();
  assert.deepEqual(idsOf(g),[...first].sort());
  const changed=await request({revision:saved.revision,ids:second});
  const started=await update(store,{event:'start',token:g.token});
  assert.deepEqual(idsOf(started.g),idsOf(g));
  await update(store,{event:'reset',operator:true});
  assert.deepEqual(idsOf((await join()).g),[...second].sort());
  await request({revision:changed.revision,ids:original.ids});
  assert.deepEqual((await request()).ids,original.ids);
});
