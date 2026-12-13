// The soundtrack and instrument cues are synthesized locally, including on offline LANs.
const gameSound = (() => {
  const player = location.pathname === '/play';
  const key = 'insure-right-audio-' + (player ? 'player' : 'venue');
  let enabled = localStorage.getItem(key) !== 'off';
  let context, master, music, synthBus, musicFilter, drums, fanfare, timer, nextBeat, beat = 0;
  const eighth = 60 / 116 / 2;
  // 8-phrase (16-bar) D-major progression: A section (I-vi-IV-V) -> B section (ii9-iii7-IVmaj7-V).
  const chords = [
    [50,57,62,66,69],[47,54,59,62,66],[43,50,55,59,62],[45,52,57,61,64],
    [52,55,59,62,66],[54,57,61,64,69],[43,50,55,59,66],[45,52,57,61,64]
  ];
  const phrases = [
    [2,null,4,3,null,2,1,null,3,null,2,null,4,3,null,1],
    [2,null,4,3,null,2,1,null,1,2,null,3,4,null,3,null],
    [4,null,3,null,2,1,null,2,3,null,4,null,null,3,2,null],
    [2,null,3,4,null,3,null,2,1,null,2,null,3,4,3,null],
    [3,null,4,null,2,3,null,4,2,null,3,null,4,3,2,null],
    [4,null,3,2,null,1,2,null,3,null,4,null,3,null,2,null],
    [2,null,4,null,3,2,null,1,2,3,null,4,null,3,2,1],
    [4,null,3,null,4,null,2,null,3,4,null,3,2,null,1,null]
  ];
  const arpSteps = [1,2,3,4,3,2,1,3,2,4,3,1,4,3,2,4];
  function note(midi, when, duration, level, wave='sine', attack=.012, output=master) {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = wave;
    oscillator.frequency.value = 440 * 2 ** ((midi - 69) / 12);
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
      kick:sample(.32,t=>Math.sin(2*Math.PI*(52*t+2.7*(1-Math.exp(-52*t))))*Math.exp(-16*t)),
      rim:sample(.15,t=>(.55*Math.sin(2*Math.PI*385*t)+.45*noise())*Math.exp(-38*t)),
      snare:sample(.19,t=>(.38*Math.sin(2*Math.PI*(185*t+1.2*(1-Math.exp(-40*t))))+.65*noise())*Math.exp(-26*t)),
      hat:sample(.085,t=>noise()*Math.exp(-61*t))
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
      const phrase=Math.floor(beat/16);
      const chord=chords[phrase%chords.length];
      const step = beat % 16;
      const clock=document.querySelector('[data-clock]');
      const stage=clock?.dataset.stage;
      const playing=Boolean(clock && stage!=='next');
      const warning=playing && stage==='warning';
      const urgent=playing && stage==='urgent';
      const phase=typeof state!=='undefined' ? state?.phase : '';
      const activeLobby=phase==='tutorial' || phase==='prize';
      const when=nextBeat;
      const offbeat=step%2===1;
      const tone=(pitch,at,length,level,wave='triangle')=>note(pitch,at,length,level,wave,.009,synthBus);

      // Shape brightness smoothly by game tension so the countdown stays distinct.
      const cutoff=urgent?6200:warning?5200:playing?3800:activeLobby?3000:1900;
      musicFilter.frequency.setTargetAtTime(cutoff,when,.12);

      // Warm sustained pad on bar starts, plus syncopated harmonic comping during rounds.
      if (step===0 || (!playing && step===8)) {
        for(const pitch of chord.slice(1,4))tone(pitch,when,playing?1.65:2.1,.028,'sine');
      }
      if (playing) {
        const comp=urgent||warning ? step%2===0 : [0,3,6,10,14].includes(step);
        if (comp) {
          const stabs=urgent?chord.slice(1,4):chord.slice(1,3);
          for(const pitch of stabs)tone(pitch,when,urgent?.14:warning?.19:.24,urgent?.022:.026,'triangle');
        }
      }

      // Driving bassline: steady anchor in lobby, bouncy groove in rounds, octaves in urgent.
      if (urgent) {
        if (step%2===0) {
          const oct=step%4===2;
          tone(chord[0]-(oct?0:12),when,.24,oct?.078:.125,oct?'triangle':'sine');
        }
      } else if (playing) {
        const bassMap={
          0:[0,-12,.13,.55], 3:[0,0,.072,.28], 4:[1,-12,.085,.34], 6:[0,-12,.095,.32],
          8:[0,-12,.125,.55], 10:[1,-12,.082,.3], 11:[0,0,.075,.28],
          14:[phrase%2?2:1,-12,.092,.36]
        };
        const b=bassMap[step];
        if (b) {
          tone(chord[b[0]]+b[1],when,b[3],b[2]);
          if (step%8===0) tone(chord[0],when,.42,.042,'sine');
        }
      } else if (step%8===0) {
        tone(chord[0]-12,when,1.12,.11);
        tone(chord[0],when,.54,.042,'sine');
      } else if (step===14) {
        tone(chord[1]-12,when,.38,.062);
      }

      // Delicate quiz-show arpeggio shimmer during active play, tutorial, and victory.
      if (!urgent && (playing || activeLobby) && (playing ? offbeat : step%4===1)) {
        const arpPitch=chord[arpSteps[step]]+12;
        tone(arpPitch,when,.26,playing?.024:.018,'sine');
      }

      // Expressive 16-bar call-and-response melody.
      const index=phrases[phrase%phrases.length][step];
      if (index!==null && (!urgent || step%2===0)) {
        const pitch=chord[index]+12;
        tone(pitch,when,urgent?.22:.46,urgent?.062:.056);
        tone(pitch+12,when,.15,.015,'sine');
        if (step%4===0 && !urgent) tone(pitch,when+eighth*1.5,.32,.016,'sine');
      }

      // Percussion groove with warning 4-on-the-floor lift and 4-bar turnaround fills.
      const kickHit=warning||urgent ? step%2===0 :
        playing ? (step%8===0 || step%8===4 || step===11 || (phrase%2===1 && step===14)) :
        (step%8===0 || (activeLobby && step===10));
      if (kickHit) hit(drums.kick,when,urgent?.22:playing?.19:.11);

      if (step%4===2) {
        hit(drums.rim,when,playing?.085:.045);
        if (playing) hit(drums.snare,when,urgent?.062:warning?.085:.072);
      }
      if (playing && !urgent) {
        if (offbeat) hit(drums.hat,when+.012,step%4===1?(warning?.078:.066):.048);
        if (step===7 || step===15) hit(drums.hat,when+eighth/2,warning?.052:.038);
        if (phrase%4===3 && step>=13) {
          hit(drums.snare,when+eighth*.5,step===15?.078:.052);
        }
      } else if (activeLobby && offbeat && step%4===3) {
        hit(drums.hat,when+.01,.028);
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
        master.gain.value = .45;
        master.connect(context.destination);
        music=context.createGain();
        music.connect(master);
        musicFilter=context.createBiquadFilter();
        musicFilter.type='lowpass';
        musicFilter.frequency.value=2400;
        musicFilter.Q.value=.65;
        synthBus=context.createGain();
        synthBus.connect(musicFilter);
        musicFilter.connect(music);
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

