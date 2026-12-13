// The soundtrack and instrument cues are synthesized locally, including on offline LANs.
const gameSound = (() => {
  const player = location.pathname === '/play';
  const key = 'insure-right-audio-' + (player ? 'player' : 'venue');
  let enabled = localStorage.getItem(key) !== 'off';
  let context, compressor, master, music, synthBus, panLeft, panRight, bassBus, delaySend, musicFilter, drums, fanfare, timer, nextBeat, beat = 0;
  // 118 BPM modern B2B broadcast groove: confident, crisp, and engaging without sounding arcade-like.
  const eighth = 60 / 118 / 2;
  // 16-bar D-major progression with warm maj9/m9/sus4 voicings:
  // A: Dmaj9 - Bm9 - Gmaj9 - A9sus4 (x2) | B: Em11 - F#m7 - Gmaj9 - A7sus4 (x2)
  const chords = [
    { bass:50, vo:[57,61,64,66], mel:[62,64,66,69,73] },
    { bass:47, vo:[57,61,62,66], mel:[62,64,66,69,73] },
    { bass:43, vo:[55,59,62,66], mel:[62,64,66,69,71] },
    { bass:45, vo:[55,59,62,64], mel:[62,64,67,69,71] },
    { bass:50, vo:[57,61,64,66], mel:[62,64,66,69,73] },
    { bass:47, vo:[57,61,62,66], mel:[62,64,66,69,73] },
    { bass:43, vo:[55,59,62,66], mel:[62,64,66,69,74] },
    { bass:45, vo:[55,59,62,64], mel:[61,64,67,69,73] },
    { bass:52, vo:[55,59,62,66], mel:[62,64,66,67,71] },
    { bass:54, vo:[57,61,64,69], mel:[61,64,66,69,73] },
    { bass:43, vo:[59,62,66,69], mel:[62,64,66,69,71] },
    { bass:45, vo:[57,62,64,67], mel:[64,66,67,69,74] },
    { bass:52, vo:[55,59,62,66], mel:[62,64,66,67,71] },
    { bass:54, vo:[57,61,64,69], mel:[61,64,66,69,73] },
    { bass:43, vo:[59,62,66,69], mel:[62,64,66,69,74] },
    { bass:45, vo:[55,59,62,64], mel:[61,64,67,69,73] }
  ];
  // Melodic marimba hooks (index into chord.mel, or null for rhythmic breathing room).
  const phrases = [
    [0,null,2,4,null,3,2,1],
    [2,null,3,2,0,null,1,null],
    [0,2,3,4,null,3,2,1],
    [3,null,2,1,2,null,0,null],
    [4,null,3,2,null,1,2,3],
    [2,null,4,3,2,null,1,0],
    [0,1,2,4,null,3,2,4],
    [3,2,1,2,0,null,1,null],
    [2,null,3,4,null,2,3,1],
    [4,null,3,2,1,null,2,0],
    [0,2,3,null,4,3,2,1],
    [3,null,4,3,2,1,0,null],
    [2,3,4,null,3,2,1,2],
    [4,null,3,2,0,1,3,2],
    [0,2,4,null,3,2,1,3],
    [4,3,2,1,2,null,0,null]
  ];
  const arpOrder = [0,2,3,4,2,3,1,4];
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
  // Warm electric piano voice: sine body + delicate bell tine attack.
  function rhodes(midi, when, duration, level) {
    note(midi,when,duration,level,'sine',.014,synthBus,-2.5);
    note(midi,when,duration*.9,level*.45,'sine',.014,synthBus,2.5);
    note(midi+12,when,Math.min(.11,duration*.35),level*.22,'sine',.004,synthBus);
  }
  // Woody marimba/kalimba pluck with subtle stereo width and echo send.
  function marimba(midi, when, duration, level, pan=0, echo=.22) {
    const dest = pan < -0.05 && panLeft ? panLeft : pan > 0.05 && panRight ? panRight : synthBus;
    note(midi,when,duration,level,'sine',.005,dest);
    note(midi+12,when,Math.min(.09,duration*.35),level*.28,'triangle',.002,dest);
    if (echo > 0 && delaySend) note(midi,when,duration*.7,level*echo,'sine',.006,delaySend);
  }
  // Tight, warm sub-bass without harsh buzz.
  function subBass(midi, when, duration, level) {
    note(midi,when,duration,level,'sine',.008,bassBus);
    note(midi,when,duration*.75,level*.5,'triangle',.007,bassBus);
  }
  // Render crisp studio-style percussion samples once.
  function makeDrums(){
    function sample(duration,generate){
      const buffer=context.createBuffer(1,Math.ceil(duration*context.sampleRate),context.sampleRate);
      const data=buffer.getChannelData(0);
      for(let i=0;i<data.length;i++)data[i]=generate(i/context.sampleRate);
      return buffer;
    }
    let previous=0, prev2=0;
    const crispNoise=()=>{
      const next=Math.random()*2-1;
      const hp=next-previous;
      previous=next;
      return hp*.48;
    };
    const softNoise=()=>{
      const next=Math.random()*2-1;
      prev2=prev2*.65+next*.35;
      return (next-prev2)*.55;
    };
    return {
      kick:sample(.26,t=>Math.sin(2*Math.PI*(48*t+2.6*(1-Math.exp(-55*t))))*Math.exp(-16*t)),
      rim:sample(.11,t=>(.62*Math.sin(2*Math.PI*690*t)+.35*Math.sin(2*Math.PI*410*t)+.22*crispNoise())*Math.exp(-46*t)),
      clap:sample(.16,t=>{
        const burst=t<.018?Math.sin(Math.PI*t/.018):1;
        return (.22*Math.sin(2*Math.PI*190*t)+.75*softNoise()*burst)*Math.exp(-24*t);
      }),
      hat:sample(.055,t=>crispNoise()*Math.exp(-75*t)),
      shaker:sample(.048,t=>softNoise()*Math.sin(Math.PI*Math.min(1,t/.048))*Math.exp(-34*t))
    };
  }
  function hit(sample,when,level,pan=0){
    const source=context.createBufferSource(),gain=context.createGain();
    source.buffer=sample;
    gain.gain.value=level;
    if (pan && context.createStereoPanner) {
      const panner=context.createStereoPanner();
      panner.pan.value=pan;
      source.connect(gain).connect(panner).connect(music);
      source.onended=()=>{source.disconnect();gain.disconnect();panner.disconnect();};
    } else {
      source.connect(gain).connect(music);
      source.onended=()=>{source.disconnect();gain.disconnect();};
    }
    source.start(when);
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

      // Smooth tonal openness from welcoming lobby warmth to high-focus round clarity.
      const cutoff=urgent?4800:warning?4400:playing?3800:activeLobby?3100:2400;
      musicFilter.frequency.setTargetAtTime(cutoff,when,.14);

      // Lush Rhodes maj9/m9 chords: smooth sustain in lobby, crisp rhythmic pulse in rounds.
      if (step===0) {
        for(const pitch of chord.vo)rhodes(pitch,when,playing?.9:1.75,playing?.026:.024);
      }
      if (playing && (urgent||warning ? step%2===0 : [3,6].includes(step))) {
        const len=urgent?.16:warning?.22:.32;
        for(const pitch of chord.vo.slice(0,3))rhodes(pitch,when,len,urgent?.02:.023);
      } else if (!playing && activeLobby && step===5 && bar%2===1) {
        for(const pitch of chord.vo.slice(1))rhodes(pitch,when,.48,.017);
      }

      // Grounded, rhythmic sub-bassline.
      if (urgent) {
        const oct=step%2===1;
        subBass(chord.bass+(oct?12:0),when,.18,oct?.065:.105);
      } else {
        const bassSteps=playing ? {
          0:[0,.115,.46], 3:[12,.068,.24], 4:[7,.082,.3], 6:[0,.09,.3], 7:[bar%2?7:5,.065,.22]
        } : {
          0:[0,.095,.75], 3:[12,.052,.28], 6:[7,.062,.36]
        };
        const b=bassSteps[step];
        if (b) subBass(chord.bass+b[0],when,b[2],b[1]);
      }

      // Delicate stereo arpeggio pulse in tutorial, rounds, and victory.
      if (!urgent && (playing || phase==='tutorial' || phase==='prize')) {
        const arpPitch=chord.mel[arpOrder[step]]+(playing && offbeat?12:0);
        const pan=step%2?0.24:-0.24;
        if (playing || offbeat) marimba(arpPitch,when+eighth*.5,.22,playing?.024:.018,pan,.28);
      }

      // Sophisticated marimba/mallet melody with call-and-response phrasing.
      const melIdx=phrases[bar%phrases.length][step];
      if (melIdx!==null && (!urgent || step%2===0)) {
        const pitch=chord.mel[melIdx]+12;
        const len=urgent?.2:offbeat?.32:.44;
        const lvl=urgent?.058:playing?.054:.042;
        const pan=(step%4-1.5)*.14;
        marimba(pitch,when,len,lvl,pan,urgent?.08:.26);
        // Subtle harmonic shimmer on phrase anchors.
        if (step===0 && bar%2===0 && !urgent) {
          marimba(chord.mel[Math.min(4,melIdx+2)]+12,when+eighth*.5,.26,.024,-pan,.32);
        }
      }

      // Modern corporate-house percussion: tight kick, wooden rim, soft studio clap, silky shaker.
      const kickHit=warning||urgent ? step%2===0 :
        playing ? (step%2===0 || (step===5 && bar%2===1)) :
        (step===0 || step===4 || (activeLobby && step===3 && bar%2===1));
      if (kickHit) hit(drums.kick,when,urgent?.2:playing?.18:activeLobby?.125:.09);

      if (step===2 || step===6) {
        hit(drums.rim,when,playing?.072:.048,-0.12);
        if (playing) hit(drums.clap,when,urgent?.052:warning?.072:.058,0.1);
      }
      if (!urgent) {
        if (offbeat) {
          hit(drums.hat,when+.008,playing?(warning?.056:.045):.028,0.18);
        }
        if (playing || activeLobby) {
          hit(drums.shaker,when+eighth*.5,warning?.038:playing?.028:.018,-0.2);
        }
        if (playing && bar%4===3 && step===7) {
          hit(drums.rim,when+eighth*.5,.055,0.15);
          hit(drums.clap,when+eighth*.75,.048,-0.1);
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
        compressor = context.createDynamicsCompressor();
        compressor.threshold.value = -16;
        compressor.knee.value = 18;
        compressor.ratio.value = 3;
        compressor.attack.value = .01;
        compressor.release.value = .15;
        master = context.createGain();
        master.gain.value = .62;
        compressor.connect(master);
        master.connect(context.destination);

        music=context.createGain();
        music.connect(compressor);

        musicFilter=context.createBiquadFilter();
        musicFilter.type='lowpass';
        musicFilter.frequency.value=3200;
        musicFilter.Q.value=.6;
        synthBus=context.createGain();
        synthBus.connect(musicFilter);
        musicFilter.connect(music);
        if (context.createStereoPanner) {
          panLeft = context.createStereoPanner();
          panLeft.pan.value = -0.24;
          panLeft.connect(synthBus);
          panRight = context.createStereoPanner();
          panRight.pan.value = 0.24;
          panRight.connect(synthBus);
        }

        const bassFilter=context.createBiquadFilter();
        bassFilter.type='lowpass';
        bassFilter.frequency.value=480;
        bassFilter.Q.value=.7;
        bassBus=context.createGain();
        bassBus.connect(bassFilter);
        bassFilter.connect(music);

        // Dotted-eighth stereo-filtered delay for warm room depth on marimba plucks.
        const delay=context.createDelay(1);
        delay.delayTime.value=eighth*1.5;
        const delayFilter=context.createBiquadFilter();
        delayFilter.type='lowpass';
        delayFilter.frequency.value=2100;
        const feedback=context.createGain();
        feedback.gain.value=.28;
        delaySend=context.createGain();
        delaySend.connect(delay);
        delay.connect(delayFilter);
        delayFilter.connect(music);
        delayFilter.connect(feedback);
        feedback.connect(delay);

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

