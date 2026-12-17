const test=require('node:test'),assert=require('node:assert/strict');
const {action,view}=require('./lib/game');

test('every standard round has four illustrated options and reveals its exclusion only after play',()=>{
  const bank=require('./data/questions.json');
  const fs=require('node:fs'),path=require('node:path');
  for(const q of bank){
    const excluded=q.options.find(o=>!o.covered);
    assert.equal(new Set(q.options.map(o=>o.art)).size,4,q.id);
    assert.equal(new Set(q.options.map(o=>o.explanation)).size,4,q.id);
    for(const option of q.options){
      if(q.id==='delivery-van'){
        const tiles={'Monitor':16,'Keyboard':17,'Router':18,'Arun’s laptop':19};
        assert.equal(option.art,tiles[option.label],option.label);
        assert.ok(fs.existsSync(path.join(__dirname,'assets/brand/illustrated-deck.jpg')));
      }else{
        assert.match(option.art,/^\/assets\/questions\/[a-z0-9-]+\.jpg$/);
        assert.ok(fs.existsSync(path.join(__dirname,option.art)),option.art);
      }
    }
    for(const omitted of q.options){
      const {g,play}=setup();
      g.questions[0]=q;
      assert.equal(view(g,'').review,undefined);
      assert.equal(view(g,'',g.token).review,undefined);
      const ids=q.options.map((_,i)=>i).filter(i=>q.options[i]!==omitted);
      play('choose',3000,ids);
      assert.equal(g.roundPoints,omitted===excluded?10:6,q.id);
      assert.deepEqual(view(g,'').review,{label:excluded.label,reason:excluded.explanation});
    }
  }
});

function setup(){
  const {g}=action(null,{event:'join',name:'Player'},1000);
  const play=(event,now,ids)=>action(g,{event,token:g.token,round:g.index+1,ids},now);
  play('start',2000);
  return {g,play};
}

test('six different tracks play before a repeat, with the same track on both screens',()=>{
  const {g,play}=setup();
  const tracks=[];
  for(let i=0;i<7;i++){
    const {track}=view(g,'');
    assert.equal(view(g,'',g.token).track,track);
    assert.equal(view(JSON.parse(JSON.stringify(g)),'').track,track);
    tracks.push(track);
    play('choose',3000+2000*i,[0,1,2]);
    assert.equal(view(g,'').track,undefined);
    const next=view(g,'').preloadTrack;
    play('next',4000+2000*i);
    assert.equal(view(g,'').track,next);
  }
  assert.deepEqual(tracks.slice(0,6).sort(),[1,2,3,4,5,6]);
  assert.notEqual(tracks[6],tracks[5]);
});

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
  assert.equal(view(g,'').scorePercent,14);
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
  assert.equal(view(g,'').scorePercent,23);
  play('next',5500);
  assert.equal(g.missId,null);
});

test('easy openers, distinct rounds, private answers and review skip tied to the current game',()=>{
  const {g,play}=setup();
  assert.ok(g.questions.slice(0,2).every(q=>q.easy));
  assert.equal(new Set(g.questions.map(q=>q.id)).size,7);
  assert.equal(view(g,'').answers,undefined);
  for(let i=0;i<7;i++){
    play('choose',3000+i*1000,[0,1,2]);
    play('next',3100+i*1000);
  }
  play('state',15100);
  assert.equal(g.phase,'review');
  const review=view(g,'').answers;
  assert.equal(review.reduce((sum,r)=>sum+r.points,0),g.score);
  assert.ok(review.every(r=>r.picks.length===3));
  const skip={event:'skip',deadline:g.deadline};
  assert.equal(action(g,skip,15500).g,g);
  assert.equal(action(g,{...skip,deadline:1,token:g.token},15500).g,g);
  assert.equal(action(g,{...skip,operator:true},15500).g,null);
});

test('the seven timers expire in sequence and late drops cannot enter a new round',()=>{
  const {g,play}=setup();
  let start=2000;
  for(const [i,duration] of [60,50,45,40,35,30,25].entries()){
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
  assert.equal(g.deadline,start+6000);
  assert.equal(play('finish',start+1000).g.phase,'end');
  assert.equal(play('state',start+5999).g.phase,'end');
  assert.equal(play('state',start+6000).g.phase,'review');
  assert.equal(view(g,'').answers.length,7);
  assert.equal(play('state',start+65999).g.phase,'review');
  assert.equal(play('state',start+66000).g,null);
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
  const lastTimeout=g.deadline+2800+40000+2800+35000+2800+30000+2800+25000;
  play('state',lastTimeout+2800);
  assert.equal(g.phase,'end');
  assert.equal(g.score,9);
  assert.equal(view(g,'').scorePercent,13);
  assert.equal(play('state',400000).g,null);
});

test('the last 10-point result is shown before the automatic 100% hamper win',()=>{
  const {g,play}=setup();
  let now=2000;
  for(let i=0;i<7;i++){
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
  assert.equal(g.deadline,now+6000);
  assert.equal(play('resume',now+5999).g.deadline,now+6000);
  const next=action(g,{event:'join',name:'Next player'},now+66000);
  assert.equal(next.g.phase,'tutorial');
  assert.equal(next.g.score,0);
  assert.notEqual(next.g.token,g.token);
});

test('lost join response recovers only for the joining phone and abandoned tutorials expire',()=>{
  const joinKey='a'.repeat(32);
  const {g}=action(null,{event:'join',name:'First',joinKey},1000);
  assert.equal(action(g,{event:'state',joinKey:'b'.repeat(32)},2000).reply,undefined);
  assert.deepEqual(action(g,{event:'state',joinKey},3000).reply,['joined',{token:g.token}]);
  assert.equal(action(g,{event:'join',name:'Other'},120999).reply[0],'joinError');
  const next=action(g,{event:'join',name:'Other'},121000).g;
  assert.equal(next.name,'Other');
  assert.equal(view(next,'',g.token).controller,false);
  assert.equal(view(next,'',next.token).controller,true);
  action(next,{event:'start',token:next.token},122000);
  assert.equal(action(next,{event:'state'},241000).g.phase,'round');
});

test('corrupted or incompatible stored state resets cleanly to welcome',()=>{
  const {g}=setup();
  assert.equal(action({...g,deadline:null},{event:'state'},5000).g,null);
  assert.equal(action({...g,questions:[g.questions[0],null]},{event:'state'},5000).g,null);
  for(const bad of [{},{phase:'round',index:0,questions:[]},{phase:'round',index:9,questions:[{}]}]){
    const res=action(bad,{event:'state'},5000);
    assert.equal(res.g,null);
    assert.equal(view(res.g,'').phase,'welcome');
  }
});
