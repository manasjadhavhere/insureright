const {storage,update,eventDate}=require('../lib/store');

module.exports=async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  if(req.method!=='GET')return res.status(405).end();
  const today=eventDate(Date.now());
  const day=req.query.date ?? today;
  if(typeof day!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    !Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0,10)!==day){
    return res.status(400).json({error:'Invalid event date'});
  }
  try{
    const store=storage(req);
    // Both game screens may have closed before the final timeout.
    await update(store,{event:'state'});
    const rows=await store.list(day);
    const results=rows.sort((a,b)=>b.startedAt-a.startedAt).map(
      ({name,startedAt,score,max,percent,status,winner})=>({name,startedAt,score,max,percent,status,winner})
    );
    res.json({today,date:day,results});
  }catch(error){
    console.error('Results unavailable',error.message);
    res.status(503).json({error:'Results temporarily unavailable'});
  }
};
