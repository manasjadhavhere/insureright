const byId=id=>document.getElementById(id);
const date=byId('date'),only=byId('only'),rows=byId('rows');
const empty=byId('empty'),error=byId('error'),refresh=byId('refresh');
const time=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',hour12:true});
let snapshot=null,request=null,selectedDay='';

function render(){
  if(!snapshot)return;
  const games=snapshot.results;
  const winners=games.filter(game=>game.winner);
  byId('games').textContent=games.length;
  byId('winners').textContent=winners.length;
  const visible=only.checked?winners:games;
  const fragment=document.createDocumentFragment();
  for(const game of visible){
    const tr=document.createElement('tr');
    tr.insertCell().textContent=game.name;
    tr.insertCell().textContent=time.format(game.startedAt);
    const percent=document.createElement('strong'),points=document.createElement('small');
    percent.textContent=game.percent+'%';
    points.textContent=game.score+' / '+game.max;
    tr.insertCell().append(percent,points);
    const status=document.createElement('span');
    status.className=game.winner?'winner':game.status;
    status.textContent=game.winner?'Winner':game.status==='playing'?'Playing':
      game.status==='incomplete'?'Incomplete':'Completed';
    tr.insertCell().append(status);
    fragment.append(tr);
  }
  rows.replaceChildren(fragment);
  empty.hidden=visible.length>0;
  empty.textContent=games.length?'No winners on this date.':'No games recorded on this date.';
  byId('summary').textContent='Showing '+visible.length+' of '+games.length+' games';
}

async function load(day){
  selectedDay=day;
  request?.abort();
  const current=request=new AbortController();
  const timer=setTimeout(()=>current.abort(),15000);
  refresh.disabled=true;
  if(!snapshot || (day && day!==snapshot.date)){
    snapshot=null;
    rows.replaceChildren();
    byId('games').textContent=byId('winners').textContent='—';
    byId('summary').textContent=byId('updated').textContent='';
    empty.hidden=false;
    empty.textContent='Loading results…';
  }
  try{
    const response=await fetch('/api/results'+(day?'?date='+encodeURIComponent(day):''),
      {cache:'no-store',signal:current.signal});
    if(!response.ok)throw Error('Results unavailable');
    const data=await response.json();
    if(request!==current)return;
    snapshot=data;
    if(date.value!==data.date)date.value=data.date;
    date.max=data.today;
    error.hidden=true;
    render();
    byId('updated').textContent='Updated '+time.format(Date.now())+' IST';
  }catch{
    if(request!==current)return;
    if(!snapshot)empty.hidden=true;
    error.hidden=false;
    error.textContent=snapshot?'Refresh failed. Showing the last successful update.':'Unable to load results. Please refresh.';
  }finally{
    clearTimeout(timer);
    if(request===current){request=null;refresh.disabled=false;}
  }
}
date.addEventListener('change',()=>{
  if(date.value && date.validity.valid)load(date.value);
  else date.value=snapshot?.date || selectedDay;
});
byId('today').addEventListener('click',()=>load(''));
only.addEventListener('change',render);
refresh.addEventListener('click',()=>load(selectedDay));
function refreshVisible(){
  if(!document.hidden && !request && document.activeElement!==date)load(selectedDay);
}
document.addEventListener('visibilitychange',refreshVisible);
setInterval(refreshVisible,30000);
load('');
