const {action,view}=require('../lib/game');
let memory=null;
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
const swap="if (redis.call('GET',KEYS[1]) or 'null') ~= ARGV[1] then return 0 end redis.call('SET',KEYS[1],ARGV[2]); return 1";
module.exports=async (req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  if(req.method!=='POST')return res.status(405).end();
  const body=req.body && typeof req.body==='object' && !Array.isArray(req.body) ? req.body : {};
  const cmd={...body,operator:!process.env.OPERATOR_PIN || body.pin===process.env.OPERATOR_PIN};
  const origin=process.env.PUBLIC_URL || (process.env.VERCEL?'https://'+req.headers.host:req.app.locals.origin);
  try {
    for(let attempt=0;attempt<8;attempt++){
      const old=process.env.VERCEL?(await redis(['GET',key])||'null'):JSON.stringify(memory);
      let prev=null;
      try { prev=JSON.parse(old); } catch { prev=null; }
      const {g,reply}=action(prev,cmd,Date.now());
      const updated=JSON.stringify(g);
      if(process.env.VERCEL && updated!==old && !await redis(['EVAL',swap,1,key,old,updated]))continue;
      if(!process.env.VERCEL)memory=g;
      const viewerToken=reply?.[0]==='joined' ? reply[1].token : cmd.token;
      return res.json({state:view(g,origin,viewerToken),reply,now:Date.now(),pinRequired:!!process.env.OPERATOR_PIN});
    }
    res.status(409).end();
  }catch(err){console.error(err.message);res.status(503).json({error:'Game storage unavailable',code:['STORAGE_CONFIG_MISSING','STORAGE_AUTH'].includes(err.code)?err.code:'GAME_UNAVAILABLE'});}
};
