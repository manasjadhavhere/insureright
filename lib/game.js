const { randomInt, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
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
function round(g,now) {
  Object.assign(g,{phase:'round',accepted:[],message:'',selected:null,missId:null,deadline:now+30000});
}
function advance(g,now){
  if(g.index+1===g.questions.length){g.phase='end';g.deadline=null;}
  else {g.index++;round(g,now);}
}
function tick(g,now){
  while(g?.deadline && now>=g.deadline){
    const at=g.deadline;
    if(g.phase==='round'){g.phase='result';g.message='Time’s up! No points this round.';g.deadline=at+2800;}
    else advance(g,at);
  }
}
function action(g,cmd,now){
  tick(g,now);
  let reply;
  const {event,token,id,index,name,round:expected}=cmd;
  const authorized=!!g && token===g.token;
  if(event==='join' && !g){
    const player=String(name||'').trim().slice(0,30);
    if(!player) return {g,reply:['joinError','Please enter your name.']};
    const rows=bank();
    g={name:player,token:randomUUID(),phase:'tutorial',index:0,score:0,accepted:[],prizeIndex:null,prizes:shuffle(['ET Edge Insights Magazine — 1-year subscription','Gift hamper']),questions:shuffle(rows).slice(0,rows.length>=7?7:5).map(q=>({...q,options:shuffle(q.options)})),cues:[],sequence:0};
    reply=['joined',{token:g.token}];
  } else if(event==='resume'||event==='join'){
    reply=authorized?['joined',{token}]:event==='resume'?['invalidToken']:['joinError','A game is in progress'];
  } else if(event==='reset' && cmd.operator) g=null;
  else if(authorized){
    if(event==='start' && g.phase==='tutorial') round(g,now);
    if(event==='choose' && g.phase==='round' && expected===g.index+1){
      // A faster request can overtake an earlier one. Apply outstanding drops in order, once.
      const ids=Array.isArray(cmd.ids) ? cmd.ids.slice(0,3) : [id];
      const options=g.questions[g.index].options;
      for(const cardId of ids){
        if(!Number.isInteger(cardId) || !options[cardId] || g.accepted.includes(cardId))continue;
        const option=options[cardId];
        g.selected=cardId;
        if(!option.covered){
          g.accepted=[];
          g.missId=cardId;
          g.phase='result';
          g.message=option.label+': '+option.explanation;
          break;
        }
        g.accepted.push(cardId);
        g.message=g.accepted.length+' of 3 covered';
        if(g.accepted.length===3){
          g.score+=20;
          g.message='Fully covered! +20';
          g.phase=g.score===100?'prize':'result';
          break;
        }
      }
      if(g.phase==='result')g.deadline=now+3500;
      if(g.phase==='prize')g.deadline=null;
    }
    if(event==='next' && g.phase==='result' && expected===g.index+1) advance(g,now);
    if(event==='prize' && g.phase==='prize' && g.prizeIndex===null && [0,1].includes(index))g.prizeIndex=index;
    if(event==='cue' && g.phase==='round' && expected===g.index+1 && ['pick','back'].includes(cmd.cue)){
      g.cues.push({n:++g.sequence,s:cmd.cue});g.cues=g.cues.slice(-12);
    }
    if(event==='finish' && (g.phase==='end'||(g.phase==='prize' && g.prizeIndex!==null)))g=null;
  }
  return {g,reply};
}
const initialMode=bank().length>=7?7:5;
function view(g,origin,token){
  if(!g)return {phase:'welcome',mode:initialMode,joinUrl:origin+'/play'};
  const {phase,name,score,accepted,selected,message,prizeIndex,deadline,cues}=g,q=g.questions[g.index];
  // Only the active controller needs this round's local check. Scores always come from action().
  const excludedId=phase==='round' && token===g.token ? q.options.findIndex(o=>!o.covered) : undefined;
  return {phase,name,score,accepted,selected,message,missId:g.missId,excludedId,prizeIndex,deadline,cues,prize:prizeIndex===null?null:g.prizes[prizeIndex],round:g.index+1,total:g.questions.length,question:{id:q.id,image:q.image,imageDescription:q.imageDescription,question:q.question,policy:q.policy,options:q.options.map(({label,art},id)=>({label,art,id}))}};
}
module.exports={action,view,tick};
