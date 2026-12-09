function io(){
  const handlers=new Map();
  let queue=Promise.resolve(), last='', connected=false, delay=320, cueSequence=0;
  const fire=(event,value)=>handlers.get(event)?.(value);
  async function request(cmd){
    const response=await fetch('/api/game',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(cmd)});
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
  function send(cmd){
    queue=queue.then(()=>request(cmd)).catch(error=>{
      connected=false;delay=1500;
      const notice=document.getElementById('connection-error') || document.createElement('div');
      notice.id='connection-error';
      notice.textContent=error.notice || 'Reconnecting to the game…';
      if(!notice.isConnected)document.body.append(notice);
    });
    return queue;
  }
  async function poll(){await send({event:'state'});setTimeout(poll,delay);}
  setTimeout(poll,0);
  return {on:(event,fn)=>handlers.set(event,fn),emit(event,value){
    const cmd={event,...(typeof value==='object'?value:{token:value}),round:state.round};
    if(event==='reset' && window.gameNeedsPin){cmd.pin=prompt('Operator PIN');if(!cmd.pin)return;}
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
