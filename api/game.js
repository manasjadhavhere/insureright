const {action,view}=require('../lib/game');
let memory=null;
const key=process.env.GAME_KEY || ('insure-right:'+ (process.env.VERCEL_ENV==='preview'?process.env.VERCEL_URL:'live'));
async function redis(command){
  const url=process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token=process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if(!url||!token) throw Error('Configure Redis REST credentials');
  const response=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(command)});
  const data=await response.json();
  if(!response.ok || data.error) throw Error('Redis unavailable');
  return data.result;
}
const swap="if (redis.call('GET',KEYS[1]) or 'null') ~= ARGV[1] then return 0 end redis.call('SET',KEYS[1],ARGV[2]); return 1";
module.exports=async (req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  if(req.method!=='POST')return res.status(405).end();
  const cmd={...req.body,operator:!process.env.VERCEL || (!!process.env.OPERATOR_PIN && req.body?.pin===process.env.OPERATOR_PIN)};
  const origin=process.env.PUBLIC_URL || (process.env.VERCEL?'https://'+req.headers.host:req.app.locals.origin);
  try {
    for(let attempt=0;attempt<8;attempt++){
      const old=process.env.VERCEL?(await redis(['GET',key])||'null'):JSON.stringify(memory);
      const {g,reply}=action(JSON.parse(old),cmd,Date.now());
      const updated=JSON.stringify(g);
      if(process.env.VERCEL && updated!==old && !await redis(['EVAL',swap,1,key,old,updated]))continue;
      if(!process.env.VERCEL)memory=g;
      return res.json({state:view(g,origin),reply,now:Date.now(),pinRequired:!!process.env.VERCEL});
    }
    res.status(409).end();
  }catch(err){console.error(err.message);res.status(503).json({error:'Game storage unavailable'});}
};
