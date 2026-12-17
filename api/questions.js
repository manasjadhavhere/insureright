const {randomUUID}=require('node:crypto');
const {bank,eligible,initialMode,fixedId}=require('../lib/game');
const {storage}=require('../lib/store');
const {limits,copyOf,validateEdit,applyEdits}=require('../lib/question-copy');

function describe(q,edits){
  const edited=!!edits?.[q.id];
  const [row]=applyEdits([q],edits);
  return {id:q.id,image:q.image,moderate:q.moderate,...copyOf(row),
    art:q.options.map(o=>o.art),original:edited ? copyOf(q) : undefined};
}

module.exports=async (req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  if(!['GET','POST'].includes(req.method))return res.status(405).end();
  const conflict=()=>res.status(409).json({error:'The questions changed elsewhere. Reload to see the latest version.'});
  try{
    const store=storage(req),rows=bank();
    const raw=await store.readSelection();
    const current=raw ? JSON.parse(raw) : {revision:null,ids:null};
    if(req.method==='GET'){
      const questions=rows.map(q=>describe(q,current.edits));
      return res.json({questions,limits,fixedId,minimum:initialMode,revision:current.revision,
        ids:eligible(rows,current.ids).map(q=>q.id)});
    }
    if(!req.headers['content-type']?.startsWith('application/json'))return res.status(415).end();
    const {revision,ids,edit}=req.body||{};
    if(revision!==current.revision)return conflict();
    // Selection and individual edits share a revision and one atomic write.
    const next={...current,revision:randomUUID()};
    let question;
    if(edit!==undefined){
      const base=rows.find(q=>q.id===edit?.id);
      if(!base || ids!==undefined)return res.status(400).json({error:'Choose one question to edit.'});
      const {changes,error}=validateEdit(edit,base);
      if(error)return res.status(400).json({error});
      next.edits={...current.edits};
      if(Object.keys(changes).length)next.edits[base.id]=changes;
      else delete next.edits[base.id];
      question=describe(base,next.edits);
    }else{
      if(!Array.isArray(ids) || ids.length>rows.length || ids.length<initialMode ||
         new Set(ids).size!==ids.length || ids.some(id=>!rows.some(q=>q.id===id))){
        return res.status(400).json({error:'Select at least '+initialMode+' different questions.'});
      }
      if(fixedId && !ids.includes(fixedId)){
        return res.status(400).json({error:'Include the fixed first question. Reload to update your list.'});
      }
      next.ids=ids.length===rows.length ? null : ids;
    }
    if(!await store.saveSelection(raw,JSON.stringify(next)))return conflict();
    return res.json({revision:next.revision,question});
  }catch(err){
    console.error(err.message);
    return res.status(503).json({error:'Question settings are unavailable. Please retry.'});
  }
};
