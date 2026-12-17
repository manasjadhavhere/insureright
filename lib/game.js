const { randomInt, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {applyEdits}=require('./question-copy');
const bankPath = process.env.QUESTION_BANK || path.join(__dirname,'../data/questions.json');
function bank() {
  const rows = JSON.parse(fs.readFileSync(bankPath,'utf8'));
  const ids = new Set();
  for (const q of rows) {
    if (!q.id || ids.has(q.id) || !q.question || !q.policy || !q.imageDescription || !q.image?.startsWith('/assets/questions/') || !fs.existsSync(path.join(__dirname,'..',q.image)) || q.options?.length!==4 || new Set(q.options.map(o=>o.label)).size!==4 || q.options.some(o=>!o.label || !o.explanation || typeof o.covered!=='boolean') || q.options.filter(o=>o.covered).length!==3) throw Error('Invalid question: '+q.id);
    ids.add(q.id);
  }
  if(rows.length<5) throw Error('Five questions required');
  return rows;
}
function shuffle(input) {
  const a=[...input];
  for(let i=a.length-1;i>0;i--){const j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]];}
  return a;
}
const durations=[60,50,45,40,35,30,25];
const finalScreenMs=6000;
const reviewMs=60000;
function deal(rows){
  const opener=rows.find(q=>q.id===fixedId);
  const deck=shuffle(rows.filter(q=>q!==opener));
  const easy=deck.filter(q=>q.easy).slice(0,opener?1:2);
  // Save the soundtrack order with the deal so both screens agree after a reconnect.
  const tracks=shuffle([1,2,3,4,5,6]);
  return [opener,...easy,...deck.filter(q=>!easy.includes(q))].filter(Boolean).slice(0,initialMode)
    .map((q,i)=>({...q,track:tracks[i%tracks.length],options:shuffle(q.options)}));
}
const tutorialMs=120000;
const isFinal=g=>g?.phase==='prize' || g?.phase==='end';
const points=[0,3,6,10];
const roundSeconds=index=>durations[index] ?? durations.at(-1);
const maximum=g=>g.questions.length*points[3];
function round(g,now) {
  Object.assign(g,{phase:'round',accepted:[],message:'',selected:null,missId:null,
    roundPoints:null,timedOut:false,deadline:now+roundSeconds(g.index)*1000});
}
function settle(g,now,timedOut){
  g.phase='result';
  g.timedOut=timedOut;
  g.roundPoints=points[g.accepted.length];
  g.history??=[];
  g.history[g.index]={points:g.roundPoints,picks:[...g.accepted,...(g.missId==null?[]:[g.missId])]};
  g.score+=g.roundPoints;
  if(g.index===g.questions.length-1)g.finishedAt=now;
  g.message=(timedOut?'Time’s up! ':'')+`You earned ${g.roundPoints} points!`;
  g.deadline=now+(timedOut?2800:3500);
}
function advance(g,now){
  if(g.index+1===g.questions.length){
    g.phase=g.score===maximum(g)?'prize':'end';
    g.deadline=now+finalScreenMs;
  }
  else {g.index++;round(g,now);}
}
function tick(g,now){
  if(!g || !g.token || !Array.isArray(g.accepted) || !Array.isArray(g.cues) ||
    !Number.isInteger(g.index) || !Number.isFinite(g.score) ||
    !Array.isArray(g.questions) || !g.questions[g.index] ||
    g.questions.some(q=>!Array.isArray(q?.options) || q.options.length!==4 ||
      q.options.some(o=>!o?.label || typeof o.covered!=='boolean') ||
      q.options.filter(o=>o.covered).length!==3))return null;
  // An abandoned join must not reserve the booth indefinitely.
  if(g.phase==='tutorial'){
    if(!Number.isFinite(g.tutorialUntil))g.tutorialUntil=now+tutorialMs;
    return now<g.tutorialUntil ? g : null;
  }
  if(!isFinal(g) && !['round','result','review'].includes(g.phase))return null;
  // Older saved games waited on the final screen without a deadline.
  if(isFinal(g) && !g.deadline)g.deadline=now+finalScreenMs;
  if(!Number.isFinite(g.deadline) || g.deadline<=0)return null;
  while(g?.deadline && now>=g.deadline){
    if(g.phase==='review')return null;
    if(isFinal(g)){g.phase='review';g.deadline+=reviewMs;continue;}
    const at=g.deadline;
    if(g.phase==='round')settle(g,at,true);
    else advance(g,at);
  }
  return g;
}
function action(g,cmd,now,selection=null,edits=null){
  g=tick(g,now);
  let reply;
  const {event,token,id,name,round:expected}=cmd;
  const authorized=!!g && token===g.token;
  // A phone can recover a committed join whose HTTP response never arrived.
  const joinKey=typeof cmd.joinKey==='string' && /^[a-f0-9]{32}$/.test(cmd.joinKey) ? cmd.joinKey : null;
  if(joinKey && g?.phase==='tutorial' && g.joinKey===joinKey && ['join','state'].includes(event)){
    reply=['joined',{token:g.token}];
  } else if(event==='join' && !g){
    const player=String(name||'').trim().slice(0,30);
    if(!player) return {g,reply:['joinError','Please enter your name.']};
    const rows=applyEdits(eligible(bank(),selection),edits);
    g={name:player,token:randomUUID(),phase:'tutorial',index:0,score:0,accepted:[],questions:deal(rows),cues:[],sequence:0};
    g.tutorialUntil=now+tutorialMs;
    g.joinKey=joinKey;
    reply=['joined',{token:g.token}];
  } else if(event==='resume'||event==='join'){
    reply=authorized?['joined',{token}]:event==='resume'?['invalidToken']:['joinError','A game is in progress'];
  } else if(event==='skip' && g?.phase==='review' && cmd.deadline===g.deadline && (authorized||cmd.operator))g=null;
  else if(event==='reset' && cmd.operator) g=null;
  else if(authorized){
    if(event==='start' && g.phase==='tutorial'){
      g.gameId=randomUUID();
      g.startedAt=now;
      delete g.joinKey;
      delete g.tutorialUntil;
      round(g,now);
    }
    if(event==='choose' && g.phase==='round' && expected===g.index+1){
      // A faster request can overtake an earlier one. Apply outstanding drops in order, once.
      const ids=Array.isArray(cmd.ids) ? cmd.ids.slice(0,3) : [id];
      const options=g.questions[g.index].options;
      for(const cardId of ids){
        if(!Number.isInteger(cardId) || !options[cardId] || g.accepted.includes(cardId) || g.missId===cardId)continue;
        const option=options[cardId];
        g.selected=cardId;
        if(option.covered)g.accepted.push(cardId);
        else g.missId=cardId;
        if(g.accepted.length+Number(g.missId!=null)===3){
          settle(g,now,false);
          break;
        }
      }
    }
    if(event==='next' && g.phase==='result' && expected===g.index+1) advance(g,now);
    if(event==='cue' && g.phase==='round' && expected===g.index+1 && ['pick','back'].includes(cmd.cue)){
      g.cues.push({n:++g.sequence,s:cmd.cue});g.cues=g.cues.slice(-12);
    }
  }
  return {g,reply};
}
const initialRows=bank();
const initialMode=Math.min(initialRows.length,durations.length);
const fixedId=initialRows.find(q=>q.id==='home-break-in')?.id;
function eligible(rows,selection){
  if(selection===null)return rows;
  // Preserve the operator's choice for slot 28 in pools saved before the replacement.
  const ids=new Set(selection.map(id=>id==='dentist' ? 'delivery-van' : id));
  const chosen=rows.filter(q=>ids.has(q.id));
  if(chosen.length<initialMode || chosen.length!==selection.length)throw Error('Invalid question selection');
  // Keep all previous choices when an older saved pool omitted the fixed opener.
  if(fixedId && !ids.has(fixedId))chosen.unshift(rows.find(q=>q.id===fixedId));
  return chosen;
}
function view(g,origin,token){
  if(!g)return {phase:'welcome',mode:initialMode,joinUrl:origin+'/play'};
  const {phase,name,score,accepted,selected,message,deadline,cues}=g,q=g.questions[g.index];
  // Only the active controller needs this round's local check. Scores always come from action().
  const excludedId=phase==='round' && token===g.token ? q.options.findIndex(o=>!o.covered) : undefined;
  const exclusion=phase==='result' ? q.options.find(o=>!o.covered) : null;
  return {phase,name,controller:token===g.token,score,scorePercent:Math.round(score/maximum(g)*100),roundPoints:g.roundPoints,
    returnAt:isFinal(g)?deadline+reviewMs:undefined,
    answers:phase==='review'?g.questions.map((item,i)=>({
      question:item.question,policy:item.policy,options:item.options,...g.history?.[i]
    })):undefined,
    review:exclusion ? {label:exclusion.label,reason:exclusion.explanation} : undefined,
    seconds:roundSeconds(g.index),timedOut:g.timedOut,accepted,selected,message,missId:g.missId,
    track:phase==='round' ? (q.track ?? g.index%6+1) : undefined,
    preloadTrack:phase==='tutorial' ? q.track : phase==='result' ? g.questions[g.index+1]?.track : undefined,
    excludedId,deadline,cues,prize:phase==='prize'?'Gift hamper':null,round:g.index+1,total:g.questions.length,
    question:{id:q.id,image:q.image,imageDescription:q.imageDescription,ask:q.ask,question:q.question,policy:q.policy,
      options:q.options.map(({label,art},id)=>({label,art,id}))}};
}
module.exports={action,view,tick,maximum,bank,eligible,initialMode,fixedId};
