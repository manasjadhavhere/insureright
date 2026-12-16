const {randomUUID}=require('node:crypto');
const {bank,eligible,initialMode}=require('../lib/game');
const {storage}=require('../lib/store');

module.exports=async (req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  if(!['GET','POST'].includes(req.method))return res.status(405).end();
  const conflict=()=>res.status(409).json({error:'Someone else saved a selection. Reload to see it before editing.'});
  try{
    const store=storage(req),rows=bank();
    const raw=await store.readSelection();
    const current=raw ? JSON.parse(raw) : {revision:null,ids:null};
    if(req.method==='GET'){
      const questions=rows.map(({id,title,image,question,ask,policy,options,moderate})=>({
        id,title,image,question,ask,policy,moderate,cards:options.map(o=>o.label)
      }));
      return res.json({questions,minimum:initialMode,revision:current.revision,
        ids:eligible(rows,current.ids).map(q=>q.id)});
    }
    if(!req.headers['content-type']?.startsWith('application/json'))return res.status(415).end();
    const {revision,ids}=req.body||{};
    if(revision!==current.revision)return conflict();
    if(!Array.isArray(ids) || ids.length>rows.length || ids.length<initialMode ||
       new Set(ids).size!==ids.length || ids.some(id=>!rows.some(q=>q.id===id))){
      return res.status(400).json({error:'Select at least '+initialMode+' different questions.'});
    }
    const next={revision:randomUUID(),ids:ids.length===rows.length ? null : ids};
    if(!await store.saveSelection(raw,JSON.stringify(next)))return conflict();
    return res.json({revision:next.revision});
  }catch(err){
    console.error(err.message);
    return res.status(503).json({error:'Question settings are unavailable. Please retry.'});
  }
};
