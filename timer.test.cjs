const test=require('node:test'),assert=require('node:assert/strict');
const {action,view}=require('./lib/game');

function setup(){
  const {g}=action(null,{event:'join',name:'Player'},1000);
  const play=(event,now,ids)=>action(g,{event,token:g.token,round:g.index+1,ids},now);
  play('start',2000);
  return {g,play};
}

test('only the active controller gets the answer check, and duplicate or late picks cannot add points',()=>{
  const {g,play}=setup();
  const excluded=view(g,'',g.token).excludedId;
  assert.equal(g.questions[0].options[excluded].covered,false);
  assert.equal(view(g,'').excludedId,undefined);
  assert.equal(view(g,'','other').excludedId,undefined);
  const correct=[0,1,2,3].filter(id=>id!==excluded);
  play('choose',3000,[correct[0],correct[0],correct[1]]);
  assert.equal(g.score,0);
  assert.equal(g.phase,'round');
  play('choose',4000,correct);
  play('choose',4100,correct);
  assert.equal(g.score,10);
  assert.equal(view(g,'').scorePercent,20);
  assert.equal(view(g,'',g.token).excludedId,undefined);
  play('next',5000);
  const wrong=g.questions[1].options.findIndex(o=>!o.covered);
  const [a,b,c]=[0,1,2,3].filter(id=>id!==wrong);
  const deadline=g.deadline;
  play('choose',5100,[a,wrong,wrong]);
  play('next',5150);
  assert.equal(g.phase,'round');
  assert.equal(g.deadline,deadline);
  assert.deepEqual(g.accepted,[a]);
  play('choose',5200,[wrong,a,b]);
  play('choose',5300,[c]);
  assert.deepEqual(g.accepted,[a,b]);
  assert.equal(g.missId,wrong);
  assert.equal(g.phase,'result');
  assert.equal(g.roundPoints,6);
  assert.equal(g.score,16);
  assert.equal(view(g,'').scorePercent,32);
  play('next',5500);
  assert.equal(g.missId,null);
});

test('the five timers expire in sequence and late drops cannot enter a new round',()=>{
  const {g,play}=setup();
  let start=2000;
  for(const [i,duration] of [60,50,45,30,25].entries()){
    assert.equal(g.index,i);
    assert.equal(view(g,'').seconds,duration);
    assert.equal(g.deadline,start+duration*1000);
    const end=g.deadline;
    play('choose',end,[0]);
    assert.equal(g.phase,'result');
    assert.equal(g.roundPoints,0);
    assert.equal(g.timedOut,true);
    start=end+2800;
    action(g,{event:'choose',round:i+1,id:0,token:g.token},start);
    assert.deepEqual(g.accepted,[]);
  }
  assert.equal(g.phase,'end');
  assert.equal(g.score,0);
  assert.equal(g.deadline,start+15000);
  assert.equal(play('finish',start+1000).g.phase,'end');
  assert.equal(play('state',start+14999).g.phase,'end');
  assert.equal(play('state',start+15000).g,null);
});

test('timeouts award partial points once, including across gaps between polls',()=>{
  const {g,play}=setup();
  for(const [count,points] of [[1,3],[2,6]]){
    const wrong=g.questions[g.index].options.findIndex(o=>!o.covered);
    const ids=[0,1,2,3].filter(id=>id!==wrong);
    const end=g.deadline;
    play('choose',end-1,ids.slice(0,count));
    play('choose',end,[ids[count]]);
    assert.equal(g.roundPoints,points);
    assert.equal(g.phase,'result');
    play('state',end+2800);
  }
  const lastTimeout=g.deadline+2800+30000+2800+25000;
  play('state',lastTimeout+2800);
  assert.equal(g.phase,'end');
  assert.equal(g.score,9);
  assert.equal(view(g,'').scorePercent,18);
  assert.equal(play('state',400000).g,null);
});

test('the last 10-point result is shown before the automatic 100% hamper win',()=>{
  const {g,play}=setup();
  let now=2000;
  for(let i=0;i<5;i++){
    const ids=[0,1,2,3].filter(id=>g.questions[g.index].options[id].covered);
    play('choose',now+1000,ids);
    assert.equal(g.phase,'result');
    assert.equal(g.roundPoints,10);
    now=g.deadline;
    play('state',now);
  }
  assert.equal(g.phase,'prize');
  assert.equal(view(g,'').scorePercent,100);
  assert.equal(view(g,'').prize,'Gift hamper');
  assert.equal(g.deadline,now+15000);
  assert.equal(play('resume',now+14999).g.deadline,now+15000);
  const next=action(g,{event:'join',name:'Next player'},now+15000);
  assert.equal(next.g.phase,'tutorial');
  assert.equal(next.g.score,0);
  assert.notEqual(next.g.token,g.token);
});

test('corrupted or incompatible stored state resets cleanly to welcome',()=>{
  for(const bad of [{},{phase:'round',index:0,questions:[]},{phase:'round',index:9,questions:[{}]}]){
    const res=action(bad,{event:'state'},5000);
    assert.equal(res.g,null);
    assert.equal(view(res.g,'').phase,'welcome');
  }
});
