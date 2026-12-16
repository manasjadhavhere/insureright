const find=selector=>document.querySelector(selector);
const list=find('#list'), notice=find('#notice'), editor=find('fieldset');
const save=find('#save'), undo=find('#undo'), reload=find('#reload');
const search=find('[type=search]'), filter=find('select');
let data, saved, dirty=false, conflict=false;

async function request(options){
  const response=await fetch('/api/questions',{cache:'no-store',signal:AbortSignal.timeout?.(12000),...options});
  const payload=await response.json();
  if(response.status===409)conflict=true;
  if(!response.ok)throw Error(payload.error || 'Could not verify the selection. Try again.');
  return payload;
}
function message(text,warn=false){
  notice.textContent=text;
  notice.classList.toggle('warn',warn);
}
function element(tag,text){
  const el=document.createElement(tag);
  el.textContent=text;
  return el;
}
function row(q,i){
  const item=document.createElement('article');
  const label=document.createElement('label'), box=document.createElement('input');
  const image=document.createElement('img');
  image.src=q.image;
  image.loading='lazy';
  image.alt='';
  box.type='checkbox';
  box.value=q.id;
  box.checked=saved.has(q.id);
  const title=element('span',q.title);
  title.prepend(element('small','Question '+String(i+1).padStart(2,'0')+(q.moderate?' · Moderate':'')));
  label.append(image,title,box);
  const details=document.createElement('details'), body=document.createElement('div');
  const policy=element('p',q.policy);
  policy.className='policy';
  policy.prepend(element('b','Policy · '));
  const cards=element('div','');
  cards.className='choices';
  q.cards.forEach((card,index)=>{
    const choice=element('span',card);
    choice.prepend(element('b','ABCD'[index]+'  '));
    cards.append(choice);
  });
  body.append(element('p',q.question),policy,element('b',q.ask),cards);
  details.append(element('summary','Scenario, policy and cards'),body);
  item.append(label,details);
  return item;
}
function applyFilter(){
  const term=search.value.trim().toLowerCase();
  let shown=0;
  for(const item of list.children){
    const selected=item.querySelector('input').checked;
    item.hidden=(filter.value!=='all' && selected!==(filter.value==='on')) ||
      !item.textContent.toLowerCase().includes(term);
    if(!item.hidden)shown++;
  }
  find('#empty').hidden=shown!==0;
}
const selected=()=>Array.from(list.querySelectorAll(':checked'),box=>box.value);
function refresh(){
  const ids=selected();
  dirty=ids.length!==saved.size || ids.some(id=>!saved.has(id));
  const missing=data.minimum-ids.length;
  find('#count').textContent=ids.length+' of '+data.questions.length+' selected';
  save.disabled=conflict || !dirty || missing>0;
  undo.disabled=conflict || !dirty;
  message(missing>0 ? 'Choose at least '+missing+' more to save.' : dirty ? 'Unsaved changes' : 'Current selection',missing>0);
  applyFilter();
}
async function load(){
  try{
    data=await request();
    saved=new Set(data.ids);
    list.replaceChildren(...data.questions.map(row));
    find('#intro').textContent='Select at least '+data.minimum+'. Each new game draws '+data.minimum+' from your selection. Games in progress stay the same.';
    editor.disabled=false;
    refresh();
  }catch(err){
    find('#intro').textContent='Could not load the saved selection.';
    message(err.message,true);
    reload.hidden=false;
  }
}
function setAll(value){
  for(const box of list.querySelectorAll('input'))box.checked=value??saved.has(box.value);
  filter.value='all';
  search.value='';
  refresh();
}
find('#all').onclick=()=>setAll(true);
find('#none').onclick=()=>setAll(false);
undo.onclick=()=>setAll(null);
reload.onclick=()=>{dirty=false;location.reload();};
search.oninput=applyFilter;
filter.onchange=applyFilter;
list.onchange=refresh;
save.onclick=async()=>{
  const ids=selected();
  editor.disabled=save.disabled=undo.disabled=true;
  message('Saving…');
  try{
    const result=await request({method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({revision:data.revision,ids})});
    data.revision=result.revision;
    saved=new Set(ids);
    refresh();
    message('Saved for the next game.');
  }catch(err){
    refresh();
    reload.hidden=!conflict;
    message(err.message,true);
  }finally{editor.disabled=conflict;}
};
window.addEventListener('beforeunload',e=>{
  if(dirty){e.preventDefault();e.returnValue=true;}
});
load();
