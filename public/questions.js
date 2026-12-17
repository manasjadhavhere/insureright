const find=selector=>document.querySelector(selector);
const list=find('#list'), notice=find('#notice'), editor=find('fieldset');
const save=find('#save'), undo=find('#undo'), reload=find('#reload');
const search=find('[type=search]'), filter=find('select');
let data, saved, dirty=false, conflict=false;
const dialog=find('#edit-dialog'), form=find('#edit-form'), submit=find('#save-edit');
const cancel=find('#cancel-edit'),restore=find('#restore'),errorBox=find('#edit-error');
let editing,baseline,saving=false;

async function request(options){
  const response=await fetch('/api/questions',{cache:'no-store',signal:AbortSignal.timeout?.(12000),...options});
  const payload=await response.json();
  if(response.status===409)conflict=true;
  if(!response.ok)throw Error(payload.error || 'Could not verify the changes. Try again.');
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
  box.disabled=q.id===data.fixedId;
  const title=element('span',q.title);
  title.prepend(element('small','Question '+String(i+1).padStart(2,'0')+(box.disabled?' · Always first':'')+(q.moderate?' · Moderate':'')+(q.original?' · Edited':'')));
  label.append(image,title,box);
  const edit=element('button','Edit');
  edit.className='edit';
  edit.setAttribute('aria-label','Edit '+q.title);
  edit.onclick=()=>openEditor(i);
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
  item.append(label,edit,details);
  return item;
}

function cardField(art,i){
  const field=element('label','');
  const thumb=element('span','');
  thumb.className='thumb';
  if(Number.isInteger(art)){
    thumb.style.backgroundPosition=(art%4*100/3)+'% '+(Math.floor(art/4)*25)+'%';
  }else{
    thumb.style.backgroundImage='url("'+art+'")';
    thumb.style.backgroundSize='contain';
  }
  const input=document.createElement('input');
  input.name='card'+i;
  input.required=true;
  field.append(thumb,'Card '+'ABCD'[i],input);
  return field;
}
const inputs=()=>Array.from(form.querySelectorAll('input,textarea'));
const values=()=>JSON.stringify(inputs().map(el=>el.value));
function fillEditor(q){
  for(const el of inputs()){
    const isCard=el.name.startsWith('card');
    el.maxLength=data.limits[isCard?'card':el.name];
    el.value=isCard?q.cards[Number(el.name.at(-1))]:q[el.name];
    const counter=element('small','');
    counter.setAttribute('aria-hidden','true');
    el.parentNode.querySelector('small')?.remove();
    el.after(counter);
    el.oninput=()=>{counter.textContent=el.value.length+' / '+el.maxLength;};
    el.oninput();
  }
}
function openEditor(i){
  const q=data.questions[i];
  editing=i;
  find('#edit-heading').textContent='Edit question '+String(i+1).padStart(2,'0');
  find('.edit-header img').src=q.image;
  find('#card-fields').replaceChildren(...q.art.map(cardField));
  restore.hidden=!q.original;
  fillEditor(q);
  baseline=values();
  errorBox.textContent='';
  submit.disabled=true;
  dialog.showModal();
  find('.edit-body').scrollTop=0;
}
function changed(){
  errorBox.textContent='';
  submit.disabled=conflict || saving || values()===baseline;
}
form.oninput=changed;
restore.onclick=()=>{
  fillEditor(data.questions[editing].original);
  changed();
  find('.edit-body').scrollTop=0;
};
cancel.onclick=()=>dialog.close();
dialog.oncancel=e=>{if(saving)e.preventDefault();};
function lockForm(value){
  saving=value;
  for(const el of [...inputs(),restore,cancel])el.disabled=value;
  submit.textContent=value?'Saving…':'Save question';
  submit.disabled=value || conflict || values()===baseline;
}
form.onsubmit=async e=>{
  e.preventDefault();
  if(submit.disabled)return;
  const q=data.questions[editing];
  const read=name=>form.elements.namedItem(name).value.trim().replace(/\s+/g,' ');
  const cards=q.cards.map((_,i)=>read('card'+i));
  const blank=inputs().find(el=>!read(el.name));
  if(blank){
    blank.focus();
    errorBox.textContent='Fill in every field.';
    return;
  }
  const names=cards.map(s=>s.normalize('NFKC').toLowerCase());
  const duplicate=names.findIndex((name,i)=>names.indexOf(name)!==i);
  if(duplicate>=0){
    form.elements.namedItem('card'+duplicate).focus();
    errorBox.textContent='Use a different name for each card.';
    return;
  }
  const edit={id:q.id,title:read('title'),question:read('question'),ask:read('ask'),policy:read('policy'),cards};
  lockForm(true);
  try{
    const result=await request({method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({revision:data.revision,edit})});
    data.revision=result.revision;
    data.questions[editing]=result.question;
    const old=list.children[editing], next=row(result.question,editing);
    next.querySelector('input').checked=old.querySelector('input').checked;
    next.querySelector('details').open=old.querySelector('details').open;
    dialog.close();
    old.replaceWith(next);
    refresh();
    message('Question saved.'+(dirty?' Selection still unsaved.':''));
    (next.hidden?search:next.querySelector('.edit')).focus({preventScroll:true});
  }catch(err){
    errorBox.textContent=err.message;
    if(conflict){
      editor.disabled=undo.disabled=save.disabled=true;
      reload.hidden=false;
      message(err.message,true);
      cancel.textContent='Close';
    }
  }finally{lockForm(false);}
};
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
    find('#intro').textContent=data.fixedId
      ? 'Question 01 always opens the game. Select at least '+(data.minimum-1)+' more. Edits apply to new games.'
      : 'Select at least '+data.minimum+' questions. Edits apply to new games.';
    editor.disabled=false;
    refresh();
  }catch(err){
    find('#intro').textContent='Could not load the saved selection.';
    message(err.message,true);
    reload.hidden=false;
  }
}
function setAll(value){
  for(const box of list.querySelectorAll('input'))box.checked=box.disabled || (value??saved.has(box.value));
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
  if(dirty || (dialog.open && values()!==baseline)){e.preventDefault();e.returnValue=true;}
});
load();
