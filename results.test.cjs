const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {update,eventDate}=require('./lib/store');
const localStore=require('./lib/local-store');

const start=Date.parse('2026-12-15T18:29:59Z');
function booth(store){
  return (cmd,ms=0)=>update(store,cmd,()=>start+ms);
}
async function begin(send,name='Sam',ms=0){
  const {g}=await send({event:'join',name},ms);
  return (await send({event:'start',token:g.token},ms)).g;
}
function picks(g,index,correct=true){
  const exclude=g.questions[index].options.findIndex(o=>o.covered!==correct);
  return {event:'choose',round:index+1,token:g.token,ids:[0,1,2,3].filter(i=>i!==exclude)};
}

test('one win survives duplicate submissions, a reset, midnight IST and reopening storage',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ir-results-'));
  const file=path.join(dir,'event.sqlite');
  let store=localStore(file);
  t.after(()=>{store.close();fs.rmSync(dir,{recursive:true,force:true});});
  const send=booth(store),g=await begin(send);
  for(let i=0;i<5;i++){
    const cmd=picks(g,i);
    await Promise.all([send(cmd,i*4000),send(cmd,i*4000)]);
    if(i<4)await send({event:'next',round:i+1,token:g.token},i*4000+3000);
  }
  await send({event:'reset',operator:true},16100);
  store.close();
  store=localStore(file);
  const [row]=store.list('2026-12-15');
  assert.equal(store.list('2026-12-15').length,1);
  assert.equal(row.name,'Sam');
  assert.equal(row.score,50);
  assert.equal(row.percent,100);
  assert.equal(row.winner,true);
  assert.equal(row.status,'completed');
  assert.deepEqual(store.list('2026-12-16'),[]);
  assert.equal(eventDate(start+1000),'2026-12-16');
});

test('a long offline gap settles timeouts, including when the next request is another join',async t=>{
  const store=localStore(':memory:');
  t.after(()=>store.close());
  const send=booth(store);
  const g=await begin(send);
  const cmd=picks(g,0);
  await send({...cmd,ids:cmd.ids.slice(0,2)},300);
  await begin(send,'Sam',400000);
  const [first]=store.list('2026-12-15');
  assert.equal(first.score,6);
  assert.equal(first.percent,12);
  assert.equal(first.status,'completed');
  assert.equal(first.winner,false);
  assert.equal(store.list('2026-12-16')[0].status,'playing');
});

test('same-name attempts stay separate and early resets never count as wins',async t=>{
  const store=localStore(':memory:');
  t.after(()=>store.close());
  const send=booth(store);
  await send({event:'join',name:'Never started'});
  await send({event:'reset',operator:true});
  for(let i=0;i<2;i++){
    const g=await begin(send);
    await send(picks(g,0,false));
    await send({event:'reset',operator:true});
  }
  assert.deepEqual(store.list('2026-12-15').map(r=>[r.name,r.status,r.score,r.winner]),
    Array(2).fill(['Sam','incomplete',6,false]));
});

test('a failed results write leaves the previous game available for a safe retry',async t=>{
  const store=localStore(':memory:');
  t.after(()=>store.close());
  const send=booth(store),g=await begin(send);
  const cmd=picks(g,0);
  const reject={...store,commit(){throw Error('write unavailable');}};
  await assert.rejects(booth(reject)(cmd),/write unavailable/);
  assert.equal(JSON.parse(store.read()).score,0);
  await send(cmd);
  assert.equal(store.list('2026-12-15')[0].score,10);
});
