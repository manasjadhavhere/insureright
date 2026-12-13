// The soundtrack and instrument cues are synthesized locally, including on offline LANs.
const gameSound = (() => {
  const player = location.pathname === '/play';
  const key = 'insure-right-audio-' + (player ? 'player' : 'venue');
  let enabled = localStorage.getItem(key) !== 'off';
  let context, master, music, synthBus, bassBus, musicFilter, drums, fanfare, timer, nextBeat, beat = 0;
  // 124 BPM upbeat quiz-show groove: 1 bar = 8 eighth-note steps (~1.94s per chord).
  const eighth = 60 / 124 / 2;
  // 16-bar D-major progression (Section A: I-vi-IV-V x2, Section B: ii9-iii7-IVmaj7-V x2).
  const chords = [
    [50,57,62,66,69],[47,54,59,62,66],[43,50,55,59,62],[45,52,57,61,64],
    [50,57,62,66,69],[47,54,59,62,66],[43,50,55,59,66],[45,52,57,61,64],
    [52,55,59,62,66],[54,57,61,64,69],[43,50,55,59,66],[45,52,57,61,64],
    [52,55,59,62,66],[54,57,61,64,69],[43,50,55,59,66],[45,52,57,61,64]
  ];
  // 8-step eighth-note melody hooks (chord tone index 1..4, or null for rest) + optional 16th pickup.
  const phrases = [
    [2,4,3,null,2,1,2,3],
    [4,null,3,2,1,2,3,null],
    [2,3,4,null,3,2,1,2],
    [3,null,4,3,2,3,4,null],
    [4,3,2,null,3,4,2,3],
    [4,null,3,2,3,4,3,2],
    [1,2,3,4,null,3,2,4],
    [3,4,3,2,1,2,3,null],
    [3,null,4,3,2,3,4,null],
    [4,3,4,null,2,3,2,1],
    [2,3,4,3,2,1,2,4],
    [4,null,3,4,3,2,1,null],
    [3,4,2,3,null,4,3,2],
    [4,null,3,2,1,2,4,3],
    [2,4,3,4,3,2,1,2],
    [4,3,2,3,4,null,3,null]
  ];
  const arpPattern = [1,2,3,4,2,3,4,3];
  function note(midi, when, duration, level, wave='sine', attack=.01, output=master, detune=0) {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = wave;
    oscillator.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    if (detune) oscillator.detune.value = detune;
    envelope.gain.setValueAtTime(.0001, when);
    envelope.gain.exponentialRampToValueAtTime(level, when + attack);
    envelope.gain.exponentialRampToValueAtTime(.0001, when + duration);
    oscillator.connect(envelope).connect(output);
    oscillator.start(when);
    oscillator.stop(when + duration + .02);
    oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
  }
  // Render the percussion samples once. Playback stays on the audio clock during drags.
  function makeDrums(){
    function sample(duration,generate){
      const buffer=context.createBuffer(1,Math.ceil(duration*context.sampleRate),context.sampleRate);
      const data=buffer.getChannelData(0);
      for(let i=0;i<data.length;i++)data[i]=generate(i/context.sampleRate);
      return buffer;
    }
    let previous=0;
    const noise=()=>{
      const next=Math.random()*2-1;
      const high=next-previous;
      previous=next;
      return high*.5;
    };
    return {
      kick:sample(.28,t=>(Math.sin(2*Math.PI*(54*t+3.1*(1-Math.exp(-62*t))))+.18*Math.exp(-90*t))*Math.exp(-15*t)),
      rim:sample(.13,t=>(.58*Math.sin(2*Math.PI*420*t)+.42*noise())*Math.exp(-42*t)),
      snare:sample(.19,t=>(.36*Math.sin(2*Math.PI*(195*t+1.3*(1-Math.exp(-45*t))))+.72*noise())*Math.exp(-24*t)),
      hat:sample(.065,t=>noise()*Math.exp(-68*t)),
      openHat:sample(.22,t=>noise()*Math.exp(-14*t)),
      shaker:sample(.05,t=>noise()*Math.sin(Math.PI*Math.min(1,t/.05))*Math.exp(-32*t))
    };
  }
  function hit(sample,when,level){
    const source=context.createBufferSource(),gain=context.createGain();
    source.buffer=sample;
    gain.gain.value=level;
    source.connect(gain).connect(music);
    source.start(when);
    source.onended=()=>{source.disconnect();gain.disconnect();};
  }
  function score() {
    if (!enabled || document.hidden || context.state !== 'running') return;
    if (nextBeat < context.currentTime) nextBeat = context.currentTime + .03;
    while (nextBeat < context.currentTime + .16) {
      const bar=Math.floor(beat/8);
      const chord=chords[bar%chords.length];
      const step = beat % 8;
      const clock=document.querySelector('[data-clock]');
      const stage=clock?.dataset.stage;
      const playing=Boolean(clock && stage!=='next');
      const warning=playing && stage==='warning';
      const urgent=playing && stage==='urgent';
      const phase=typeof state!=='undefined' ? state?.phase : '';
      const activeLobby=phase==='welcome' || phase==='tutorial' || phase==='prize';
      const when=nextBeat;
      const offbeat=step%2===1;
      const tone=(pitch,at,length,level,wave='triangle',detune=0)=>
        note(pitch,at,length,level,wave,.007,synthBus,detune);
      const bass=(pitch,at,length,level)=>
        note(pitch,at,length,level,'sawtooth',.006,bassBus);

      // Keep the soundtrack bright and energetic across welcome, rounds, and finale.
      const cutoff=urgent?7000:warning?6400:playing?5400:activeLobby?4300:3200;
      musicFilter.frequency.setTargetAtTime(cutoff,when,.1);

      // Upbeat syncopated chord stabs + warm pad anchor.
      if (step===0) {
        for(const pitch of chord.slice(1,4))tone(pitch,when,.88,.024,'sine');
      }
      const stabSteps=urgent||warning ? (step%2===0) : [0,3,5,6].includes(step);
      if (stabSteps) {
        const stabLen=urgent?.12:playing?.18:.21;
        const stabLvl=playing?.027:.021;
        for(const pitch of chord.slice(1,4)){
          tone(pitch,when,stabLen,stabLvl,'triangle');
        }
        if(playing && !urgent && step===3)tone(chord[4],when+eighth*.5,.14,.016,'triangle');
      }

      // Funky octave-bounce bassline (even in welcome lobby, extra drive in rounds).
      if (urgent) {
        const oct=step%2===1;
        bass(chord[0]-(oct?0:12),when,.17,oct?.065:.095);
        note(chord[0]-12,when,.16,.07,'sine',.005,music);
      } else {
        const bassPattern=[
          [0,-12,.1,.26],[0,0,.055,.15],null,[0,0,.072,.18],
          [1,-12,.082,.22],[0,0,.058,.15],[0,-12,.085,.2],[bar%2?2:1,-12,.075,.18]
        ];
        const b=bassPattern[step];
        if (b && (playing || step%2===0 || step===3)) {
          const boost=playing?1.15:.85;
          bass(chord[b[0]]+b[1],when,b[3],b[2]*boost);
          if(step===0 || step===4)note(chord[b[0]]+b[1],when,b[3],.065*boost,'sine',.005,music);
        }
      }

      // Bright 16th/8th arpeggio shimmer weaving through the chord tones.
      if (!urgent && (playing || activeLobby)) {
        const arp1=chord[arpPattern[step]]+12;
        const arp2=chord[arpPattern[(step+2)%8]]+12;
        tone(arp1,when,.19,playing?.026:.021,'sine');
        if (playing || step%2===1) {
          tone(arp2,when+eighth*.5,.16,playing?.02:.015,'triangle');
        }
      }

      // Catchy dual-oscillator synth lead (bright detuned triangle + soft saw shimmer).
      const index=phrases[bar%phrases.length][step];
      if (index!==null && (!urgent || step%2===0)) {
        const pitch=chord[index]+12;
        const len=urgent?.18:offbeat?.26:.34;
        const lvl=urgent?.052:.048;
        tone(pitch,when,len,lvl,'triangle',-4);
        tone(pitch,when,len*.85,lvl*.42,'sawtooth',4);
        tone(pitch+12,when,len*.5,.014,'sine');
        // Occasional playful 16th-note grace pickup into the next beat.
        if (!urgent && step===6 && bar%2===0) {
          const pickup=chord[Math.min(4,index+1)]+12;
          tone(pickup,when+eighth*.5,.14,.034,'triangle');
        }
      }

      // Upbeat 4-on-the-floor pop/game-show drums + 16th shakers + bar-4 turnaround fills.
      const kickHit=step%2===0 || (playing && step===5 && bar%2===1);
      if (kickHit) hit(drums.kick,when,urgent?.21:playing?.19:activeLobby?.14:.1);

      if (step===2 || step===6) {
        hit(drums.rim,when,playing?.085:.058);
        if (playing || activeLobby) hit(drums.snare,when,urgent?.065:warning?.092:playing?.078:.042);
      }
      if (!urgent) {
        if (offbeat) {
          hit(step===7 && bar%2===1 && playing ? drums.openHat : drums.hat,when+.008,
            playing?(warning?.078:.062):.042);
        } else if (playing || activeLobby) {
          hit(drums.hat,when,.024);
        }
        // 16th-note shaker keeps momentum bouncy without muddying the mix.
        if (playing || activeLobby) {
          hit(drums.shaker,when+eighth*.5,warning?.045:playing?.035:.022);
        }
        // Crisp 4-bar turnaround snare/rim fill leading back to bar 1.
        if (bar%4===3 && step>=6 && (playing || activeLobby)) {
          hit(drums.snare,when+eighth*.5,step===7?.082:.054);
          if(step===7)hit(drums.rim,when+eighth*.75,.06);
        }
      }
      nextBeat += eighth;
      beat++;
    }
  }
  async function unlock() {
    if (!enabled || document.hidden) return;
    try {
      if (!context) {
        context = new (window.AudioContext || window.webkitAudioContext)();
        master = context.createGain();
        master.gain.value = .54;
        master.connect(context.destination);
        music=context.createGain();
        music.connect(master);
        musicFilter=context.createBiquadFilter();
        musicFilter.type='lowpass';
        musicFilter.frequency.value=4200;
        musicFilter.Q.value=.75;
        synthBus=context.createGain();
        synthBus.connect(musicFilter);
        musicFilter.connect(music);
        const bassFilter=context.createBiquadFilter();
        bassFilter.type='lowpass';
        bassFilter.frequency.value=920;
        bassFilter.Q.value=1.1;
        bassBus=context.createGain();
        bassBus.connect(bassFilter);
        bassFilter.connect(music);
        drums=makeDrums();
        nextBeat = context.currentTime + .03;
      }
      if (context.state !== 'running') await context.resume();
      if (!timer) { score(); timer = setInterval(score, 80); }
    } catch { /* Controls and scoring remain usable without an audio device. */ }
    refresh();
  }
  const motifs = {
    pick:[76], drop:[54,62], back:[67,60], button:[71], join:[62,69,74],
    deal:[62,66,69], correct:[74,81], full:[74,78,81,86],
    wrong:[58,53],
    end:[69,66,62], finish:[74,69,62]
  };
  function play(cue) {
    if (!enabled || document.hidden || context?.state !== 'running') return;
    motifs[cue]?.forEach((pitch,i) => note(pitch,context.currentTime+.01+i*.085,
      cue==='pick' || cue==='button' ? .08 : .24,.19,'triangle'));
  }
  function tick(stage,beat) {
    if (!enabled || document.hidden || context?.state !== 'running') return;
    const now=context.currentTime;
    const offbeat=beat%2===1;
    const pitch=stage==='urgent' ? (offbeat?83:90) : stage==='warning' ? 86 : (beat%4?77:81);
    const level=stage==='normal' ? .15 : offbeat ? .19 : .26;
    // Layer a sharp mechanical click with a short, pitched resonance.
    note(pitch+17,now,.025,level*.55,'sine',.001);
    note(pitch,now,stage==='normal' ? .055 : .095,level,'triangle',.002);
    if(stage==='urgent' && !offbeat)note(pitch-12,now,.15,.13,'sine',.003);
  }
  function stopWin() {
    if(!fanfare)return;
    fanfare.disconnect();
    fanfare=null;
    music.gain.cancelScheduledValues(context.currentTime);
    music.gain.setTargetAtTime(1,context.currentTime,.06);
  }
  function win() {
    if(!enabled || document.hidden || context?.state!=='running')return;
    stopWin();
    fanfare=context.createGain();
    fanfare.connect(master);
    const start=context.currentTime+.01;
    music.gain.setTargetAtTime(.1,start,.04);
    music.gain.setTargetAtTime(1,start+2.35,.32);
    // D-major fanfare with a rising lead, bass accents and a high bell cascade.
    const voice=(pitch,at,length,level,wave='triangle')=>
      note(pitch,start+at,length,level,wave,.009,fanfare);
    for(const [at,root] of [[0,50],[.48,55],[.96,57],[1.44,50]]){
      const sustain=at===1.44 ? 1.65 : .62;
      voice(root-12,at,sustain,.26,'sine');
      for(const interval of [0,4,7])voice(root+interval,at,sustain,.109);
    }
    [62,66,69,74,71,74,76,73,76,81].forEach((pitch,i)=>{
      voice(pitch,i*.16,i===9?1.45:.38,.225);
      voice(pitch+12,i*.16,.34,.06,'sine');
    });
    [74,78,81,86,90,93,98].forEach((pitch,i)=>voice(pitch,1.44+i*.095,.78,.095,'sine'));
  }
  function refresh() {
    const b = document.querySelector('#audio-toggle');
    if (!b) return;
    const active = enabled && context?.state === 'running';
    b.textContent = active ? '♪ Sound on' : '♪ Sound off';
    b.setAttribute('aria-pressed', String(Boolean(active)));
    b.setAttribute('aria-label', active ? 'Mute music and effects' : 'Enable music and effects');
  }
  async function toggle() {
    enabled = !(enabled && context?.state === 'running');
    localStorage.setItem(key,enabled?'on':'off');
    if (enabled) { await unlock(); play('button'); }
    else { stopWin(); clearInterval(timer); timer = null; await context?.suspend(); }
    refresh();
  }
  document.addEventListener('click', e => {
    if (e.target.closest('#audio-toggle')) { toggle(); return; }
    const triggerButton = e.target.closest('.primary,#fullscreen,#reset');
    if (context?.state === 'running') {
      unlock();
      if (triggerButton) play('button');
    } else {
      unlock().then(() => { if (triggerButton) play('button'); });
    }
  },true);
  document.addEventListener('pointerdown',e=>{
    if (!e.target.closest('#audio-toggle')) unlock();
  },true);
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden) {stopWin(); context?.suspend();}
    else if (context && enabled) unlock();
  });
  function transition(prev, next) {
    if (!prev.phase || (player && !owned)) return;
    const dropped=!player && prev.round===next.round && prev.phase==='round' &&
      (next.accepted?.length>prev.accepted?.length || (next.missId!=null && prev.missId==null));
    if(dropped)play('drop');
    if (next.phase==='welcome' && prev.phase!=='welcome') play('finish');
    else if (next.phase!==prev.phase && next.phase==='end') play('end');
    else if (next.phase!==prev.phase && next.phase==='tutorial') play('join');
    else if (next.phase==='result' && prev.phase==='round') play(next.timedOut?'wrong':next.roundPoints===10?'full':next.selected===next.missId?'wrong':'correct');
    else if (dropped && next.selected===next.missId) play('wrong');
    else if (next.phase==='round' && (prev.phase!=='round' || prev.round!==next.round)) play('deal');
    else if (next.accepted?.length>prev.accepted?.length) play('correct');
  }
  if (enabled) unlock();
  document.addEventListener('keydown',e=>{if(!e.target.closest('#audio-toggle'))unlock();});
  return { refresh, play, tick, transition, win, stopWin, button:'<button type="button" id="audio-toggle">♪ Sound</button>' };
})();

