const {view}=require('../lib/game');
const {update,storage}=require('../lib/store');
module.exports=async (req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  if(req.method!=='POST')return res.status(405).end();
  const body=req.body && typeof req.body==='object' && !Array.isArray(req.body) ? req.body : {};
  const cmd={...body,operator:!process.env.OPERATOR_PIN || body.pin===process.env.OPERATOR_PIN};
  const origin=process.env.PUBLIC_URL || (process.env.VERCEL?'https://'+req.headers.host:req.app.locals.origin);
  try {
    const {g,reply}=await update(storage(req),cmd);
    const viewerToken=reply?.[0]==='joined' ? reply[1].token : cmd.token;
    return res.json({state:view(g,origin,viewerToken),reply,now:Date.now(),pinRequired:!!process.env.OPERATOR_PIN});
  }catch(err){console.error(err.message);res.status(503).json({error:'Game storage unavailable',code:['STORAGE_CONFIG_MISSING','STORAGE_AUTH'].includes(err.code)?err.code:'GAME_UNAVAILABLE'});}
};
