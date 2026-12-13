// The soundtrack and instrument cues are synthesized locally, including on offline LANs.
const gameSound = (() => {
  const player = location.pathname === '/play';
  const key = 'insure-right-audio-' + (player ? 'player' : 'venue');
  let enabled = localStorage.getItem(key) !== 'off';
  let context, master, music, fanfare, timer, nextBeat, beat = 0;
  const eighth = 60 / 104 / 2;
  const chords = [[50,57,62,66,69],[47,54,59,62,66],[43,50,55,59,62],[45,52,57,61,64]];
  const melody = [2,null,4,3,null,2,1,null,3,null,2,null,4,3,null,1];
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
  function score() {
    if (!enabled || document.hidden || context.state !== 'running') return;
    if (nextBeat < context.currentTime) nextBeat = context.currentTime + .03;
    while (nextBeat < context.currentTime + .16) {
      const chord = chords[Math.floor(beat / 16) % chords.length];
      const step = beat % 16;
      if (step % 8 === 0) {
        note(chord[0]-12,nextBeat,1.25,.084,'sine',.012,music);
        for (const pitch of chord.slice(1,4)) note(pitch,nextBeat,1.6,.022,'sine',.012,music);
      }
      if (melody[step] !== null) note(chord[melody[step]]+12,nextBeat,.27,.036,'triangle',.012,music);
      if (step % 4 === 2) note(36,nextBeat,.07,.06,'triangle',.012,music);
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
    unlock();
    if (e.target.closest('.primary,#fullscreen,#reset')) play('button');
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

