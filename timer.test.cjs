const test=require('node:test'),assert=require('node:assert/strict');
const {action}=require('./lib/game');
test('deadline rejects late drops and advances every expired round',()=>{
  let {g}=action(null,{event:'join',name:'Timer'},1000);
  const token=g.token;
  action(g,{event:'start',token},2000);
  assert.equal(g.deadline,32000);
  action(g,{event:'choose',round:1,id:0,token},32000);
  assert.equal(g.score,0);
  assert.equal(g.phase,'result');
  action(g,{event:'state'},34800);
  assert.equal(g.index,1);
  assert.equal(g.deadline,64800);
  action(g,{event:'choose',round:1,id:0,token},34801);
  assert.deepEqual(g.accepted,[]);
  action(g,{event:'state'},300000);
  assert.equal(g.phase,'end');
});
