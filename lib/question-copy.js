// Only text fields can be overridden. Card positions refer to the unshuffled bank.
const limits={title:52,question:200,ask:64,policy:105,card:24};
const fields=['title','question','ask','policy'];

function copyOf(q){
  return {title:q.title,question:q.question,ask:q.ask,policy:q.policy,cards:q.options.map(o=>o.label)};
}

function clean(value,max){
  if(typeof value!=='string')return null;
  const text=value.normalize('NFC').replace(/\s+/gu,' ').trim();
  if(!text || text.length>max || /[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/u.test(text) ||
      !/[\p{L}\p{N}]/u.test(text))return null;
  return text;
}

function validateEdit(input,original){
  if(!Array.isArray(input.cards) || input.cards.length!==4 ||
    Object.keys(input).some(k=>!['id','cards',...fields].includes(k))){
    return {error:'Edit the text and all four card names only.'};
  }
  const changes={};
  for(const field of fields){
    const value=clean(input[field],limits[field]);
    if(!value)return {error:'Enter valid text in every field within the character limits.'};
    if(value!==original[field])changes[field]=value;
  }
  const cards=input.cards.map(label=>clean(label,limits.card));
  if(cards.includes(null))return {error:'Enter a short name for each card.'};
  if(new Set(cards.map(s=>s.normalize('NFKC').toLowerCase())).size!==4){
    return {error:'Use a different name for each card.'};
  }
  if(cards.some((label,i)=>label!==original.options[i].label))changes.cards=cards;
  return {changes};
}

function applyEdits(rows,edits){
  if(!edits)return rows;
  return rows.map(q=>{
    const edit=edits[q.id];
    if(!edit)return q;
    const {cards,...text}=edit;
    return {...q,...text,options:q.options.map((o,i)=>({...o,label:cards?.[i]??o.label}))};
  });
}

module.exports={limits,copyOf,validateEdit,applyEdits};
