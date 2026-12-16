function io(){
  const handlers=new Map();
  let queue=Promise.resolve(), last='', connected=false, delay=320, cueSequence=0;
  let pendingCommands = 0;
  let pollController,dropController;
  let homeTimer,expiredDeadline;
  const fire=(event,value)=>handlers.get(event)?.(value);
  function publish(s,now){
    const signature=s.phase==='welcome'?'welcome:'+s.mode:JSON.stringify(s);
    if(signature===last)return;
    clearTimeout(homeTimer);
    last=signature;
    if(['end','prize','review'].includes(s.phase)){
      const homeAt=s.returnAt??s.deadline;
      // Return on the server's deadline even if the next poll is slow or offline.
      homeTimer=setTimeout(()=>{
        expiredDeadline=homeAt;
        publish({phase:'welcome',mode:s.total});
      },Math.max(0,homeAt-now));
    }
    fire('state',s);
  }
  function post(cmd, signal){
    return fetch('/api/game',{
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(cmd), signal
    });
  }
  async function request(cmd, signal){
    const response=await post(cmd, signal);
    if(!response.ok){
      const problem=await response.json().catch(()=>({}));
      const messages={
        STORAGE_CONFIG_MISSING:'Game setup incomplete. Configure Redis REST credentials in Vercel and redeploy.',
        STORAGE_AUTH:'Game storage denied access. Check the Redis REST credentials in Vercel.',
        GAME_UNAVAILABLE:'Game service unavailable. Check Vercel runtime logs for /api/game.'
      };
      throw Object.assign(Error('Game connection unavailable'),{notice:messages[problem.code]});
    }
    const data=await response.json();
    if(signal?.aborted)return;
    // An in-flight reply from the previous game must not reopen the result.
    if(expiredDeadline && (data.state.returnAt??data.state.deadline)===expiredDeadline)return;
    expiredDeadline=null;
    window.gameClockOffset=data.now-Date.now();
    window.gameNeedsPin=data.pinRequired;
    if(!connected){connected=true;fire('connect');}
    const s=data.state,cues=s.cues||[];
    if(s.phase==='welcome')cueSequence=0;
    if(last && location.pathname!=='/play')for(const cue of cues)if(cue.n>cueSequence)gameSound.play(cue.s);
    cueSequence=cues.at(-1)?.n||0;
    delete s.cues;
    if(data.reply)fire(...data.reply);
    publish(s,data.now);
    delay=['welcome','review'].includes(s.phase)?800:320;
    document.getElementById('connection-error')?.remove();
  }
  function showConnectionError(error){
    connected=false;delay=1500;
    const notice=document.getElementById('connection-error') || document.createElement('div');
    notice.id='connection-error';
    notice.textContent=error.notice || 'Reconnecting to the game…';
    if(!notice.isConnected)document.body.append(notice);
  }
  async function sendDrops(cmd){
    // Each new batch includes every outstanding card. Ignore any older response.
    dropController?.abort();
    const controller=dropController=new AbortController();
    const timeout=setTimeout(()=>controller.abort(new Error('Drop request timed out')),8000);
    try{await request(cmd,controller.signal);}
    catch(error){if(controller===dropController)showConnectionError(error);}
    finally{
      clearTimeout(timeout);
      pendingCommands--;
      if(controller===dropController){
        dropController=undefined;
        fire('chooseSettled',cmd);
      }
    }
  }
  function send(cmd){
    // Stop stale reads and send gameplay commands independently of sound cues.
    pendingCommands++;
    pollController?.abort();
    if(cmd.event==='choose')return sendDrops(cmd);
    queue=queue
      .then(()=>request(cmd, AbortSignal.timeout?.(8000)))
      .catch(showConnectionError)
      .finally(()=>{pendingCommands--;});
    return queue;
  }
  async function poll(){
    if(!pendingCommands){
      const controller=new AbortController();
      pollController=controller;
      const timeout=setTimeout(()=>controller.abort(new Error('Game request timed out')),8000);
      try{await request({event:'state',token:isPlay ? token : undefined,
        joinKey:isPlay ? sessionStorage.getItem('ir-join') || undefined : undefined}, controller.signal);}
      catch(error){if(!controller.signal.aborted || controller.signal.reason?.name!=='AbortError')showConnectionError(error);}
      finally{clearTimeout(timeout);pollController=undefined;}
    }
    setTimeout(poll,delay);
  }
  setTimeout(poll,0);
  return {on:(event,fn)=>handlers.set(event,fn),emit(event,value){
    const cmd={event,...(typeof value==='object'?value:{token:value}),round:state.round};
    if((event==='reset'||(event==='skip'&&!isPlay)) && window.gameNeedsPin){cmd.pin=prompt('Operator PIN');if(!cmd.pin)return;}
    if(event==='cue'){
      post(cmd, AbortSignal.timeout?.(4000)).then(r=>r.body?.cancel()).catch(()=>{});
      return;
    }
    return send(cmd);
  }};
}
// Keep beat position across board renders. Network clock corrections must never replay a tick.
let clockDeadline, lastBeat;
function updateClock(){
  if(['end','prize','review'].includes(state.phase)){
    const countdown=document.querySelector('[data-return-time]');
    const seconds=Math.max(1,Math.ceil((state.deadline-Date.now()-(window.gameClockOffset||0))/1000));
    if(countdown && countdown.textContent!==seconds+'s')countdown.textContent=seconds+'s';
    return;
  }
  const clock=document.querySelector('[data-clock]');
  if(!clock || !state.deadline)return;
  const ms=Math.max(0,state.deadline-Date.now()-(window.gameClockOffset||0));
  if(state.phase==='result'){
    const label='Next · '+Math.ceil(ms/1000)+'s';
    if(clock.textContent!==label)clock.textContent=label;
    clock.dataset.stage='next';
    clock.removeAttribute('aria-label');
    return;
  }
  // A terminal drop locks the phone immediately, even before its result arrives.
  if(state.phase!=='round' || (isPlay && document.getElementById('drop')?.disabled))return;
  if(clockDeadline!==state.deadline){
    clockDeadline=state.deadline;
    lastBeat=state.seconds*2+1;
  }
  const beat=Math.min(lastBeat,Math.ceil(ms/500),state.seconds*2);
  const seconds=Math.ceil(beat/2);
  const stage=seconds<=5?'urgent':seconds<=10?'warning':'normal';
  if(!clock.firstElementChild){
    clock.innerHTML=`<svg aria-hidden="true" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round">
      <circle cx="20" cy="20" r="17" opacity=".26"/>
      <circle class="clock-arc" cx="20" cy="20" r="17" pathLength="${state.seconds}" stroke-dasharray="${state.seconds}" transform="rotate(-90 20 20)"/>
      <path d="M20 10v10l7 4" stroke-width="3.8"/>
    </svg><span class="clock-value"></span>`;
    clock.setAttribute('role','timer');
  }
  if(clock.dataset.seconds!==String(seconds)){
    clock.dataset.stage=stage;
    clock.dataset.seconds=seconds;
    clock.setAttribute('aria-label',seconds+' seconds remaining');
    clock.querySelector('.clock-value').textContent=seconds+'s';
    clock.querySelector('.clock-arc').setAttribute('stroke-dashoffset',state.seconds-seconds);
  }
  if(beat===lastBeat)return;
  lastBeat=beat;
  if(!beat || (beat%2 && stage!=='urgent'))return;
  gameSound.tick(stage,beat);
  if(stage!=='normal' && !matchMedia('(prefers-reduced-motion: reduce)').matches){
    clock.querySelector('.clock-value').animate(
      [{transform:'scale(1.16)'},{transform:'scale(1)'}],{duration:200,easing:'ease-out'});
  }
}
setInterval(updateClock,50);
