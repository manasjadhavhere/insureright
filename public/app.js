const socket=io(), app=document.querySelector('#app'), isPlay=location.pathname==='/play';
let state={}, token=localStorage.getItem('ir-token'), owned=false, selected=null, error='';
// Keep unconfirmed drops visible across earlier replies, including during fast multi-card play.
const pendingCards = new Set();
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
socket.on('connect',()=>{if(isPlay && token)socket.emit('resume',token)});
socket.on('joined',d=>{
  sessionStorage.removeItem('ir-join');
  const alreadyOwned = owned && token===d.token;
  token=d.token;owned=true;localStorage.setItem('ir-token',token);error='';
  if(!alreadyOwned)render();
});
socket.on('invalidToken',()=>{owned=false;token=null;localStorage.removeItem('ir-token');render()});
socket.on('joinError',m=>{gameSound.play("wrong");error=m;render()});
socket.on('state',s=>{
  const previous=state;
  // A sleeping phone can miss the home screen between two different players.
  if(isPlay && owned && s.controller===false){
    if(localStorage.getItem('ir-token')===token)localStorage.removeItem('ir-token');
    owned=false;
    token=null;
    selected=null;
    pendingCards.clear();
    stopVictory();
    state=s;
    render();
    return;
  }
  const won=s.phase==='prize' && s.scorePercent===100 && previous.phase && previous.phase!=='prize' && (!isPlay || owned);
  const sameQuestion=s.round===previous.round && s.question?.id===previous.question?.id;
  const deal=s.phase==='round' && (!sameQuestion || previous.phase!=='round');
  const charge=sameQuestion && s.accepted?.length>previous.accepted?.length;
  if(isPlay && s.phase==='welcome' && previous.phase && previous.phase!=='welcome'){
    owned=false;
    token=null;
    error='';
    localStorage.removeItem('ir-token');
  }
  if(!sameQuestion || s.phase!==previous.phase)selected=null;
  const confirmed=sameQuestion && pendingCards.has(s.selected) &&
    (s.missId===s.selected || s.accepted.includes(s.selected));
  if(!sameQuestion || s.phase!=='round')pendingCards.clear();
  else {
    for(const id of s.accepted)pendingCards.delete(id);
    pendingCards.delete(s.missId);
  }
  if(!confirmed && !won)gameSound.transition(previous,s);
  if(previous.phase==='prize' && s.phase!=='prize')stopVictory();
  state=s;

  // Keep the board still while the final card lands, even with a fast local server.
  if(confirmed && s.phase==='result'){
    const board=app.querySelector('.board');
    const animations=board?board.getAnimations({subtree:true})
      .filter(a=>a.id==='absorb' || a.effect.target.classList.contains('crest-fill')):[];
    Promise.allSettled(animations.map(a=>a.finished)).then(()=>{
      if(state!==s)return;
      updatePlayerBoard();
    });
    return;
  }
  // Keep the shield and cards mounted so a confirmation continues the current animation.
  if(isPlay && sameQuestion && ['round','result'].includes(s.phase) && app.querySelector('.phone-game')){
    updatePlayerBoard();
    return;
  }
  render();
  if(won)celebrateVictory();
  if(deal){
    app.querySelector('.board, .arena')?.classList.add('dealing');
  }
  if(!isPlay && charge)app.querySelector('.shield')?.classList.add('charging');
  if(!isPlay && sameQuestion && ['round','result'].includes(s.phase) && s.missId!=null && previous.missId==null)
    flashMiss(app.querySelector('.cover .shield'));
});
socket.on('chooseSettled',cmd=>{
  // An unacknowledged card (failed request or rejected move) becomes playable again.
  if(cmd.round!==state.round || cmd.token!==token || !pendingCards.size)return;
  pendingCards.clear();
  updatePlayerBoard();
});

function boardProgress(){
  const missId=pendingCards.has(state.excludedId) ? state.excludedId : state.missId;
  const correct=new Set([...state.accepted,...pendingCards]);
  correct.delete(missId);
  return {missId,correct,picks:correct.size+Number(missId!=null)};
}
function updatePlayerBoard(){
  const board=app.querySelector('.phone-game');
  if(!board)return;
  const {missId,correct,picks}=boardProgress();
  gameSound.sync(state,owned,picks>=3);
  const count=correct.size;
  const finished=state.phase==='result';
  if(finished && state.review){
    board.querySelector('.phone-policy b').textContent='Outside cover · '+state.review.label;
    board.querySelector('.phone-policy span').textContent=state.review.reason;
  }
  const locked=finished || picks>=3 || !Number.isInteger(state.excludedId);
  const drop=board.querySelector('#drop');
  const shield=drop.querySelector('.shield');
  shield.classList.toggle('charged',count>0);
  shield.setAttribute('aria-label',coverage(count)+' covered');
  shield.querySelector('.crest-count b').textContent=coverage(count);
  shield.querySelector('.crest-glass').style.setProperty('--charge',`${count/3*100}%`);
  for(const card of board.querySelectorAll('[data-id]')){
    const id=Number(card.dataset.id);
    const played=correct.has(id) || missId===id;
    if(!played && card.classList.contains('played')){
      for(const a of card.getAnimations())if(a.id==='absorb')a.cancel();
    }
    if(finished && card.classList.contains('dragging')){
      card.style.transform='';
      card.classList.remove('dragging');
    }
    card.classList.toggle('played',played);
    card.classList.toggle('selected',selected===id);
    card.disabled=locked || played;
  }
  drop.disabled=locked;
  drop.lastElementChild.textContent=count===3?'SHIELD FULL':locked?'ROUND COMPLETE':selected!==null?'TAP TO ADD':'DROP HERE';
  board.querySelector('.phone-meta b').textContent=`SCORE ${state.scorePercent}%`;
  const feedback=board.querySelector('.phone-feedback');
  feedback.textContent=finished && count<3 ? state.message : picks ?
    `${picks}/3 cards played · ${count} covered` : 'Drag a card to the shield, or tap a card then the shield.';
  feedback.classList.toggle('good',count===3);
  feedback.classList.toggle('bad',missId!=null || (finished && count<3));
  if(finished && count===3 && !board.querySelector('.round-popup'))
    board.querySelector('.board').insertAdjacentHTML('beforeend',roundPopup());
  if(finished && !board.querySelector('#next')){
    const next=document.createElement('button');
    next.className='primary next';
    next.id='next';
    next.textContent=state.round===state.total?'See results →':'Next question →';
    next.addEventListener('click',()=>{
      next.disabled=true;
      Promise.resolve(socket.emit('next',token)).finally(()=>{if(next.isConnected)next.disabled=false;});
    });
    board.append(next);
  }
  updateClock();
}
function phone(){let inner='';
if(state.phase==='welcome') inner=`<div class="phone-intro"><div class="eyebrow">The insurance challenge</div><h1>${gameLogo('light')}</h1><p>${state.mode} rounds · 100% to win</p>${harbourShield(0)}<label for="name">WHAT SHOULD WE CALL YOU?</label><input id="name" maxlength="30" placeholder="Your name" autocomplete="given-name"><button class="primary" id="join">Join game →</button>${error?`<p class="error">${esc(error)}</p>`:''}<small>Look up at the big screen to play.</small></div>`;
else if(!owned) inner=`<div class="phone-intro"><div class="eyebrow">ONE PLAYER AT A TIME</div><h1>A game is<br><em>in progress.</em></h1><p>Please wait for the current player to finish, then scan again.</p>${harbourShield(0)}</div>`;
else if(state.phase==='review') return answerReview();
else if(state.phase==='tutorial') inner=`<div class="phone-intro coach"><div class="eyebrow">YOU’RE IN, ${esc(state.name.toUpperCase())}!</div><h1>Ready to<br><em>play?</em></h1>${instructions()}<button class="primary" id="start">Let’s play →</button></div>`;
else if(state.phase==='round'||state.phase==='result') inner=`<div class="phone-game"><div class="phone-meta"><span>ROUND ${state.round}/${state.total}</span><time data-clock></time><b>SCORE ${state.scorePercent}%</b></div><div class="phone-policy"><b>READ THIS · POLICY COVERS</b><span>${esc(state.question.policy)}</span></div><div class="board">${state.question.options.map((o,i)=>`<button class="answer a${i}" data-id="${i}" ${state.phase!=='round'||state.accepted.includes(i)?'disabled':''}>${itemFace(o)}<b>${esc(o.label)}</b></button>`).join('')}<button id="drop" class="drop" aria-label="Drop selected card into shield">${harbourShield(state.accepted.length)}<span>${selected!==null?'TAP TO ADD':'DROP HERE'}</span></button></div><div role="status" class="phone-feedback"></div></div>`;
else if(state.phase==='prize') inner=`<div class="phone-intro prize-phone winner">${victoryMessage()}${homeCountdown}</div>`;
else inner=`<div class="phone-intro"><div class="eyebrow">GAME COMPLETE</div><h1>Well played, <em>${esc(state.name)}.</em></h1><p>You scored ${state.scorePercent}%. Thanks for playing!</p>${homeCountdown}</div>`;
return `<div class="phone-header">${eventLogo}${state.phase==='welcome'?'':gameLogo('dark')}${gameSound.button}</div>${inner}`}
function render(){document.body.className=isPlay?"controller":"venue"; if(!state.phase){app.textContent="Connecting…";return}
gameSound.sync(state,!isPlay || owned);
app.innerHTML=isPlay?phone():display();gameSound.refresh();updateClock();
if(state.phase==='review'){
  document.querySelector('#skip')?.addEventListener('click',()=>socket.emit('skip',{token:isPlay?token:undefined,deadline:state.deadline}));
  return;
}
if(!isPlay){document.querySelector('#fullscreen')?.addEventListener('click',()=>document.documentElement.requestFullscreen?.().catch(()=>alert('Use F11 for full screen.')));document.querySelector('#reset')?.addEventListener('click',()=>{if(confirm('Reset the current game and return to welcome?'))socket.emit('reset')});return}
const joinBtn=document.querySelector('#join');
joinBtn?.addEventListener('click',()=>{
  joinBtn.disabled=true;
  const joinKey=sessionStorage.getItem('ir-join') ||
    Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
  sessionStorage.setItem('ir-join',joinKey);
  Promise.resolve(socket.emit('join',{name:document.querySelector('#name').value,token,joinKey})).finally(()=>{if(joinBtn.isConnected)joinBtn.disabled=false;});
});
document.querySelector('#name')?.addEventListener('keydown',e=>{if(e.key==='Enter')joinBtn?.click()});
const startBtn=document.querySelector('#start');
startBtn?.addEventListener('click',()=>{
  startBtn.disabled=true;
  Promise.resolve(socket.emit('start',token)).finally(()=>{if(startBtn.isConnected)startBtn.disabled=false;});
});
const drop=app.querySelector('#drop');
  if(!drop)return;
  updatePlayerBoard();

  function choose(id){
    if(state.phase!=='round' || drop.disabled || Date.now()+(window.gameClockOffset||0)>=state.deadline)return;
    const card=app.querySelector('[data-id="'+id+'"]');
    if(!card || card.disabled)return;
    const missed=id===state.excludedId;
    pendingCards.add(id);
    const full=boardProgress().correct.size===3;
    const shield=drop.querySelector('.shield');
    animateCardToShield(card,shield);
    selected=null;
    updatePlayerBoard();
    if(missed)flashMiss(shield);
    else {shield.classList.remove('deflect');playShieldImpact(shield);}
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
