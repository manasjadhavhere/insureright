const socket=io(), app=document.querySelector('#app'), isPlay=location.pathname==='/play';
let state={}, token=localStorage.getItem('ir-token'), owned=false, selected=null, error='';
// Keep unconfirmed drops visible across earlier replies, including during fast multi-card play.
const pendingCards = new Set();
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
socket.on('connect',()=>{if(isPlay && token)socket.emit('resume',token)});
socket.on('joined',d=>{
  const alreadyOwned = owned && token===d.token;
  token=d.token;owned=true;localStorage.setItem('ir-token',token);error='';
  if(!alreadyOwned)render();
});
socket.on('invalidToken',()=>{owned=false;token=null;localStorage.removeItem('ir-token');render()});
socket.on('joinError',m=>{gameSound.play("wrong");error=m;render()});
socket.on('state',s=>{
  const previous=state;
  const sameQuestion=s.round===previous.round && s.question?.id===previous.question?.id;
  const deal=s.phase==='round' && (!sameQuestion || previous.phase!=='round');
  const charge=sameQuestion && s.accepted?.length>previous.accepted?.length;
  if(isPlay && s.phase==='welcome' && previous.phase && previous.phase!=='welcome'){
    owned=false;
    token=null;
    localStorage.removeItem('ir-token');
  }
  if(!sameQuestion || s.phase!==previous.phase)selected=null;
  const confirmed=sameQuestion && pendingCards.has(s.selected) &&
    (s.missId===s.selected || s.accepted.includes(s.selected));
  if(!sameQuestion || s.phase!=='round')pendingCards.clear();
  else for(const id of s.accepted)pendingCards.delete(id);
  if(!confirmed || s.phase==='prize')gameSound.transition(previous,s);
  state=s;

  // A local server can confirm the score before the last rise has finished.
  // Reduced motion and slower responses have no outstanding transition to wait for.
  if(confirmed && s.accepted.length===3){
    const fill=app.querySelector('#drop .crest-fill');
    const animations=fill?.getAnimations?.() || [];
    Promise.allSettled(animations.map(a=>a.finished)).then(()=>{
      if(state!==s)return;
      if(s.phase==='prize')render();
      else updatePlayerBoard();
    });
    return;
  }
  // Keep the shield and cards mounted so a confirmation continues the current animation.
  if(isPlay && sameQuestion && ['round','result'].includes(s.phase) && app.querySelector('.phone-game')){
    updatePlayerBoard();
    return;
  }
  render();
  if(deal){
    document.querySelectorAll('.flying-card').forEach(card=>card.remove());
    app.querySelector('.board, .arena')?.classList.add('dealing');
  }
  if(!isPlay && charge)app.querySelector('.shield')?.classList.add('charging');
  if(!isPlay && s.phase==='result' && s.missId!=null){
    const shield=app.querySelector('.cover .shield');
    shield.style.setProperty('--prior-level',sameQuestion ? previous.accepted.length : 0);
    shield.classList.add('deflect');
  }
});
socket.on('chooseSettled',cmd=>{
  // An unacknowledged card (failed request or rejected move) becomes playable again.
  if(cmd.round!==state.round || cmd.token!==token || !pendingCards.size)return;
  pendingCards.clear();
  updatePlayerBoard();
});

function updatePlayerBoard(){
  const board=app.querySelector('.phone-game');
  if(!board)return;
  const missId=pendingCards.has(state.excludedId) ? state.excludedId : state.missId;
  const missed=missId!=null;
  const count=missed ? 0 : state.accepted.length+pendingCards.size;
  const finished=state.phase==='result';
  const locked=finished || missed || count===3 || !Number.isInteger(state.excludedId);
  const drop=board.querySelector('#drop');
  const shield=drop.querySelector('.shield');
  shield.classList.toggle('deflect',missed);
  shield.classList.toggle('charged',count>0);
  shield.setAttribute('aria-label',`${count} of 3 covered`);
  shield.querySelector('.crest-count b').textContent=count;
  shield.querySelector('.crest-glass').style.setProperty('--charge',`${count/3*100}%`);
  for(const card of board.querySelectorAll('[data-id]')){
    const id=Number(card.dataset.id);
    const used=!missed && (state.accepted.includes(id) || pendingCards.has(id));
    card.classList.toggle('used',used);
    card.classList.toggle('selected',selected===id);
    card.classList.toggle('rejected',missId===id);
    card.disabled=locked || used;
  }
  drop.disabled=locked;
  drop.lastElementChild.textContent=missed?'NOT COVERED':count===3?'SHIELD FULL':finished?'ROUND COMPLETE':selected!==null?'TAP TO ADD':'DROP HERE';
  board.querySelector('.phone-meta b').textContent=`${state.score} / 100 POINTS`;
  const feedback=board.querySelector('.phone-feedback');
  feedback.textContent=finished ? state.message : missed ? 'Outside the policy! Shield emptied.' :
    count ? count+' of 3 covered' : 'Drag a card to the shield, or tap a card then the shield.';
  feedback.classList.toggle('good',count===3);
  feedback.classList.toggle('bad',missed || (finished && count<3));
  if(finished && !board.querySelector('#next')){
    const next=document.createElement('button');
    next.className='primary next';
    next.id='next';
    next.textContent='Next question →';
    next.addEventListener('click',()=>socket.emit('next',token));
    board.append(next);
  }
  updateClock();
}
function phone(){let inner='';
if(state.phase==='welcome') inner=`<div class="phone-intro"><div class="eyebrow">WELCOME TO</div><h1>Insure <em>Right.</em></h1><p>${mode(state.mode)} · 100-point target</p>${harbourShield(0)}<label for="name">WHAT SHOULD WE CALL YOU?</label><input id="name" maxlength="30" placeholder="Your name" autocomplete="given-name"><button class="primary" id="join">Join game →</button>${error?`<p class="error">${esc(error)}</p>`:''}<small>Look up at the big screen to play.</small></div>`;
else if(!owned) inner=`<div class="phone-intro"><div class="eyebrow">ONE PLAYER AT A TIME</div><h1>A game is<br><em>in progress.</em></h1><p>Please wait for the current player to finish, then scan again.</p>${harbourShield(0)}</div>`;
else if(state.phase==='tutorial') inner=`<div class="phone-intro"><div class="eyebrow">YOU’RE IN, ${esc(state.name.toUpperCase())}!</div><h1>Ready to<br><em>play?</em></h1><ol><li>Read the incident and policy on the big screen.</li><li>Drag three covered items into your shield. One is outside the policy.</li><li>Each full shield earns 20 points. Reach 100 within ${state.total} questions to win.</li></ol><button class="primary" id="start">Let’s play →</button></div>`;
else if(state.phase==='round'||state.phase==='result') inner=`<div class="phone-game"><div class="phone-meta"><span>ROUND ${state.round}/${state.total}</span><time data-clock></time><b>${state.score} / 100 POINTS</b></div><div class="phone-policy"><b>POLICY COVERS</b><span>${esc(state.question.policy)}</span></div><div class="board">${state.question.options.map((o,i)=>`<button class="answer a${i} ${state.accepted.includes(i)?'used':''} ${selected===i?'selected':''}" data-id="${i}" ${state.phase!=='round'||state.accepted.includes(i)?'disabled':''}>${itemFace(o)}<b>${esc(o.label)}</b></button>`).join('')}<button id="drop" class="drop" aria-label="Drop selected card into shield">${harbourShield(state.accepted.length)}<span>${selected!==null?'TAP TO ADD':'DROP HERE'}</span></button></div><div role="status" class="phone-feedback ${state.phase==='result'?(state.accepted.length===3?'good':'bad'):''}">${esc(state.message||'Drag a card to the shield, or tap a card then the shield.')}</div>${state.phase==='result'?'<button class="primary next" id="next">Next question →</button>':''}</div>`;
else if(state.phase==='prize') inner=`<div class="phone-intro prize-phone"><div class="eyebrow">FULLY COVERED! +20 • YOU DID IT!</div><h1>${state.prizeIndex===null?'Pick your <em>prize.</em>':'It’s <em>yours!</em>'}</h1><p>${state.prizeIndex===null?'Tap one card to reveal your surprise.':'Show the big screen to our team.'}</p>${prizes()}${state.prizeIndex!==null?'<button class="primary" id="finish">Finish →</button>':''}</div>`;
else inner=`<div class="phone-intro"><div class="eyebrow">GAME COMPLETE</div><h1>Well played, <em>${esc(state.name)}.</em></h1><p>You scored ${state.score} / 100. Thanks for playing!</p>${harbourShield(3)}<button class="primary" id="finish">Finish →</button></div>`;
return `<div class="phone-header">${logo}<b>Insure <em>Right</em></b>${gameSound.button}</div>${inner}`}
function render(){document.body.className=isPlay?"controller":"venue"; if(!state.phase){app.textContent="Connecting…";return} app.innerHTML=isPlay?phone():display();gameSound.refresh();updateClock();if(!isPlay){document.querySelector('#fullscreen')?.addEventListener('click',()=>document.documentElement.requestFullscreen?.().catch(()=>alert('Use F11 for full screen.')));document.querySelector('#reset')?.addEventListener('click',()=>{if(confirm('Reset the current game and return to welcome?'))socket.emit('reset')});return}
document.querySelector('#join')?.addEventListener('click',()=>socket.emit('join',{name:document.querySelector('#name').value,token}));document.querySelector('#name')?.addEventListener('keydown',e=>{if(e.key==='Enter')document.querySelector('#join').click()});
for(const [id,event] of [['start','start'],['next','next'],['finish','finish']])document.querySelector('#'+id)?.addEventListener('click',()=>socket.emit(event,token));
document.querySelectorAll('[data-prize]').forEach(b=>b.addEventListener('click',()=>socket.emit('prize',{token,index:Number(b.dataset.prize)})));
const drop=app.querySelector('#drop');
  if(!drop)return;
  updatePlayerBoard();

  function choose(id){
    if(state.phase!=='round' || drop.disabled || Date.now()+(window.gameClockOffset||0)>=state.deadline)return;
    const card=app.querySelector('[data-id="'+id+'"]');
    if(!card || card.disabled)return;
    const missed=id===state.excludedId;
    pendingCards.add(id);
    const full=!missed && state.accepted.length+pendingCards.size===3;
    animateCardToShield(card,drop);
    selected=null;
    updatePlayerBoard();
    if(!missed)playShieldImpact(drop.querySelector('.shield'));
    gameSound.play('drop');
    gameSound.play(missed?'wrong':full?'full':'correct');
    socket.emit('choose',{token,ids:[...pendingCards]});
  }

  drop.addEventListener('click',()=>{if(selected!==null)choose(selected);});
  for(const card of app.querySelectorAll('[data-id]')){
    const id=Number(card.dataset.id);
    let origin=null;
    let moved=false;
    function pick(){
      gameSound.play('pick');
      socket.emit('cue',{token,cue:'pick'});
    }
    function select(){
      selected=id;
      updatePlayerBoard();
    }
    function clearDrag(){
      origin=null;
      card.style.transform='';
      card.classList.remove('dragging');
    }
    card.addEventListener('click',event=>{
      if(event.detail!==0 || card.disabled)return;
      pick();
      select();
    });
    card.addEventListener('pointerdown',event=>{
      if(event.button!==0 || !event.isPrimary || card.disabled)return;
      pick();
      origin={x:event.clientX,y:event.clientY};
      moved=false;
      card.setPointerCapture(event.pointerId);
    });
    card.addEventListener('pointermove',event=>{
      if(!origin)return;
      const dx=event.clientX-origin.x;
      const dy=event.clientY-origin.y;
      if(!moved && Math.abs(dx)+Math.abs(dy)<=8)return;
      moved=true;
      card.classList.add('dragging');
      card.style.transform='translate('+dx+'px,'+dy+'px) perspective(600px) rotateY(7deg) rotateX(4deg) scale(1.08)';
    });
    card.addEventListener('pointerup',event=>{
      if(!origin)return;
      const rect=drop.querySelector('.shield').getBoundingClientRect();
      const overShield=event.clientX>=rect.left && event.clientX<=rect.right
        && event.clientY>=rect.top && event.clientY<=rect.bottom;
      if(!moved)select();
      else if(overShield)choose(id);
      else{
        gameSound.play('back');
        socket.emit('cue',{token,cue:'back'});
      }
      clearDrag();
    });
    card.addEventListener('pointercancel',clearDrag);
    card.addEventListener('lostpointercapture',clearDrag);
  }
}
render();
