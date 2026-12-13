function io(){
  const handlers=new Map();
  let queue=Promise.resolve(), last='', connected=false, delay=320, cueSequence=0;
  let pendingCommands = 0;
  let pollController,dropController;
  const fire=(event,value)=>handlers.get(event)?.(value);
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
    window.gameClockOffset=data.now-Date.now();
    window.gameNeedsPin=data.pinRequired;
    if(!connected){connected=true;fire('connect');}
    const s=data.state,cues=s.cues||[];
    if(s.phase==='welcome')cueSequence=0;
    if(last && location.pathname!=='/play')for(const cue of cues)if(cue.n>cueSequence)gameSound.play(cue.s);
    cueSequence=cues.at(-1)?.n||0;
    delete s.cues;
    if(data.reply)fire(...data.reply);
    const signature=JSON.stringify(s);
    if(signature!==last){last=signature;fire('state',s);}
    delay=s.phase==='welcome'?800:320;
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
      try{await request({event:'state',token:isPlay ? token : undefined}, controller.signal);}
      catch(error){if(!controller.signal.aborted || controller.signal.reason?.name!=='AbortError')showConnectionError(error);}
      finally{clearTimeout(timeout);pollController=undefined;}
    }
    setTimeout(poll,delay);
  }
  setTimeout(poll,0);
  return {on:(event,fn)=>handlers.set(event,fn),emit(event,value){
    const cmd={event,...(typeof value==='object'?value:{token:value}),round:state.round};
    if(event==='reset' && window.gameNeedsPin){cmd.pin=prompt('Operator PIN');if(!cmd.pin)return;}
    if(event==='cue'){
      post(cmd, AbortSignal.timeout?.(4000)).then(r=>r.body?.cancel()).catch(()=>{});
      return;
    }
    send(cmd);
  }};
}
function updateClock(){
  const clock=document.querySelector('[data-clock]');
  if(!clock||!state.deadline)return;
  const remaining=Math.max(0,Math.ceil((state.deadline-Date.now()-(window.gameClockOffset||0))/1000));
  clock.textContent=(state.phase==='result'?'Next · ':'')+remaining+'s';
  clock.classList.toggle('urgent',remaining<=5);
}
setInterval(updateClock,100);
