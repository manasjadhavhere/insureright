function victoryMessage(){
  return `<div class="victory-shield" role="img" aria-label="100 percent">
    <img src="/assets/brand/sapphire-shield.png" alt="">
    <div class="victory-score">100<small>%</small></div>
  </div>
  <div class="eyebrow">Congrats, ${esc(state.name)}!</div>
  <h1>You’ve won a <em>${esc(state.prize)}!</em></h1>`;
}

function stopVictory(){
  document.querySelector('.victory-confetti')?.remove();
  gameSound.stopWin();
}

function celebrateVictory(){
  const winner=document.querySelector('.winner');
  if(!winner)return;
  winner.classList.add('celebrating');
  gameSound.win();
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;

  // Let the confetti fill the screen without blocking the audio controls.
  const canvas=document.createElement('canvas');
  canvas.className='victory-confetti';
  canvas.setAttribute('aria-hidden','true');
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  document.body.append(canvas);
  const scale=Math.min(devicePixelRatio,1.5);
  const w=innerWidth,h=innerHeight;
  canvas.width=w*scale;
  canvas.height=h*scale;
  ctx.scale(scale,scale);
  const crest=winner.querySelector('.victory-shield').getBoundingClientRect();
  const gold=['#ffb330','#ffed96','#fff8e0','#f77f24','#55d9ff','#4784ff'];
  const pieces=[];
  // Opposing jets at the opening chord, then a burst from the shield on the resolution.
  for(let i=0;i<(w<700?108:240);i++){
    const side=i%2?1:-1;
    const burst=i%3===0;
    const angle=Math.random()*2*Math.PI;
    const speed=(.24+Math.random()*.7)*Math.min(h,w);
    pieces.push({
      x:burst?crest.left+crest.width/2:side===1?0:w,
      y:burst?crest.top+crest.height/2:h*.82,
      vx:burst?Math.cos(angle)*speed:side*w*(.15+Math.random()*.77),
      vy:burst?Math.sin(angle)*speed-h*.35:-h*(.86+Math.random()*.84),
      start:(burst?1.44:.05)+Math.random()*(burst ? .12 : .45),
      spin:Math.random()*12-6,size:(w<700?4:7)*(Math.random()+.6),
      color:gold[Math.floor(Math.random()*gold.length)]
    });
  }
  const start=performance.now();
  function draw(now){
    if(!canvas.isConnected)return;
    const elapsed=(now-start)/1000;
    if(elapsed>=4.4){canvas.remove();return;}
    ctx.clearRect(0,0,w,h);
    ctx.globalAlpha=Math.min(1,4.4-elapsed);
    for(const p of pieces){
      const t=elapsed-p.start;
      if(t<0)continue;
      // Air resistance slows the initial launch, then gravity and flutter take over.
      const travel=1-Math.exp(-t);
      const x=p.x+p.vx*travel+Math.sin(t*5+p.spin)*t*10;
      const y=p.y+p.vy*travel+h*.75*(t-travel);
      if(y>h+24 || y< -24)continue;
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(t*p.spin);
      ctx.scale(1,Math.cos(t*9+p.spin));
      ctx.fillStyle=p.color;
      ctx.fillRect(-p.size*.5,-p.size*.85,p.size,p.size*1.7);
      ctx.restore();
    }
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
}
