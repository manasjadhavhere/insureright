const {action,maximum}=require('./game');
const key=process.env.GAME_KEY || ('insure-right:'+ (process.env.VERCEL_ENV==='preview'?process.env.VERCEL_URL:'live'));
function redisCreds(){
  const pairs=[['UPSTASH_REDIS_REST_URL','UPSTASH_REDIS_REST_TOKEN'],['KV_REST_API_URL','KV_REST_API_TOKEN']];
  for(const [u,t] of pairs) if(process.env[u]&&process.env[t]) return {url:process.env[u],token:process.env[t]};
  for(const k of Object.keys(process.env)){
    const m=k.match(/^(.+)_(KV_REST_API|UPSTASH_REDIS_REST)_URL$/);
    if(m && process.env[k] && process.env[`${m[1]}_${m[2]}_TOKEN`]) return {url:process.env[k],token:process.env[`${m[1]}_${m[2]}_TOKEN`]};
  }
  return {};
}
async function redis(command){
  const {url,token}=redisCreds();
  if(!url||!token) throw Object.assign(Error('Configure Redis REST credentials'),{code:'STORAGE_CONFIG_MISSING'});
  const response=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(command),signal:AbortSignal.timeout?.(5000)});
  if(response.status===401 || response.status===403) throw Object.assign(Error('Redis rejected credentials'),{code:'STORAGE_AUTH'});
  if(!response.ok) throw Error('Redis HTTP '+response.status);
  const data=await response.json();
  if(data.error) throw Error('Redis rejected game command');
  return data.result;
}

const dateFormat=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kolkata'});
const eventDate=ms=>dateFormat.format(ms);
const dayKey=day=>`${key}:results:${day}`;

// The check and both writes execute together. A conflicted request retries
// against the latest state before it can write a score.
const swap=`
if (redis.call('GET',KEYS[1]) or 'null') ~= ARGV[1] then return 0 end
if #KEYS == 2 then redis.call('HSET',KEYS[2],ARGV[3],ARGV[4]) end
redis.call('SET',KEYS[1],ARGV[2])
return 1`;
const hosted={
  readSelection:()=>redis(['GET',key+':questions']),
  saveSelection:(old,next)=>redis(['EVAL',swap,1,key+':questions',old??'null',next]),
  read:()=>redis(['GET',key]),
  commit(old,next,row){
    return redis(row
      ? ['EVAL',swap,2,key,dayKey(eventDate(row.startedAt)),old,next,row.id,JSON.stringify(row)]
      : ['EVAL',swap,1,key,old,next]);
  },
  async list(day){
    return (await redis(['HVALS',dayKey(day)])).map(value=>JSON.parse(value));
  }
};

function record(game,removed=false){
  if(!game?.gameId || !Number.isFinite(game.startedAt) || !Array.isArray(game.questions))return null;
  const max=maximum(game);
  const complete=Number.isFinite(game.finishedAt);
  return {id:game.gameId,name:game.name,startedAt:game.startedAt,
    score:game.score,max,percent:Math.round(game.score*100/max),
    status:complete?'completed':removed?'incomplete':'playing',
    winner:complete && game.score===max};
}

async function update(store,cmd,clock=Date.now){
  for(let attempt=0;attempt<8;attempt++){
    const old=await store.read() || 'null';
    let previous=null;
    try { previous=JSON.parse(old); } catch { /* Recover an invalid saved session. */ }
    const before=record(previous);
    // Only a join can deal a new game. Never add a settings lookup to a card drop or poll.
    const settings=cmd.event==='join' ? JSON.parse(await store.readSelection() || 'null') : null;
    const result=action(previous,cmd,clock(),settings?.ids??null,settings?.edits);
    const next=JSON.stringify(result.g);
    if(next===old)return result;
    // tick() mutates the previous game even when a long gap skips the
    // entire final screen and a new player joins on this same request.
    const row=previous?.gameId ? record(previous,previous!==result.g) : record(result.g);
    const changed=row && JSON.stringify(before)!==JSON.stringify(row);
    if(await store.commit(old,next,changed ? row : null))return result;
  }
  throw Error('Game update contention');
}
const storage=req=>process.env.VERCEL ? hosted : req.app.locals.store;
module.exports={storage,update,eventDate};
