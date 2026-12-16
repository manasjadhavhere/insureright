// Original orchestral recordings share a Web Audio mix with live game effects.
const gameSound = (() => {
  const player = location.pathname === '/play';
  const key = 'insure-right-audio-' + (player ? 'player' : 'venue');
  let enabled = localStorage.getItem(key) !== 'off';
  let context, compressor, master, music, fanfare;
  let current, upcoming, active;
  const buffers = new Map();

  // Keep only the current and next decoded tracks in memory, including in-flight loads.
  function load(name) {
    if (buffers.has(name)) return buffers.get(name);
    const pending = fetch('/assets/music/' + name + '.mp3')
      .then(response => {
        if (!response.ok) throw Error('Unavailable music');
        return response.arrayBuffer();
      })
      .then(data => context.decodeAudioData(data))
      .catch(() => {
        if (buffers.get(name) === pending) buffers.delete(name);
        return null; // Effects and gameplay stay available even on a failed download.
      });
    buffers.set(name, pending);
    if (buffers.size > 2) buffers.delete(buffers.keys().next().value);
    return pending;
  }

  function stopTrack(immediate = false) {
    const previous = active;
    active = null; // Invalidate any outstanding decode before it can start playback.
    if (!previous?.source) return;
    const now = context.currentTime;
    const { source, volume } = previous;
    volume.gain.cancelScheduledValues(now);
    volume.gain.setTargetAtTime(0, now, .018);
    source.stop(now + (immediate ? 0 : .09));
  }

  function secondsLeft(track) {
    return (track.deadline - Date.now() - (window.gameClockOffset || 0)) / 1000;
  }

  async function startTrack(track) {
    const buffer = await load(track.name);
    if (active !== track) return;
    if (!buffer) {
      active = null;
      return;
    }
    if (!enabled || document.hidden || context.state !== 'running') return stopTrack(true);
    const left = track.deadline ? secondsLeft(track) : Infinity;
    if (left <= 0) return stopTrack(true);

    const now = context.currentTime;
    const source = context.createBufferSource();
    const volume = context.createGain();
    source.buffer = buffer;
    source.loop = true;
    source.connect(volume).connect(music);
    track.source = source;
    track.volume = volume;
    source.onended = () => {
      source.disconnect();
      volume.disconnect();
      if (active === track) active = null;
    };
    // Recover the musical position on wake, late load or unmute. Ease down for urgent ticks.
    const elapsed = track.deadline ? Math.max(0, track.seconds - left) : 0;
    volume.gain.setValueAtTime(0, now);
    volume.gain.setTargetAtTime(track.deadline ? .63 : .53, now, .05);
    source.start(now, elapsed % buffer.duration);
    if (track.deadline) {
      volume.gain.setTargetAtTime(.39, now + Math.max(0, left - 10), .45);
      volume.gain.setTargetAtTime(0, now + Math.max(0, left - .2), .04);
      source.stop(now + left); // The timer still expires if the network drops.
    }
  }

  function updateMusic() {
    if (!enabled || document.hidden || context?.state !== 'running') return stopTrack(true);
    if (active && active.cue !== current) stopTrack();
    if (!active && current && (!current.deadline || secondsLeft(current) > 0)) {
      const attempt = active = {...current, cue:current};
      startTrack(attempt).catch(() => { if (active === attempt) stopTrack(true); });
    }
    if (upcoming) load(upcoming);
  }

  function sync(state, playing, complete = false) {
    let name, deadline;
    upcoming = null;
    if (playing || state.phase === 'welcome') {
      if (state.phase === 'round' && !complete) {
        name = 'question-' + state.track;
        deadline = state.deadline;
      } else if (['welcome','tutorial','prize','end','review'].includes(state.phase)) {
        name = 'theme';
      }
      if (state.preloadTrack) upcoming = 'question-' + state.preloadTrack;
    }
    if (name !== current?.name || deadline !== current?.deadline) {
      current = name ? {name, deadline, seconds:state.seconds} : null;
    }
    updateMusic();
  }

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

        context.onstatechange = () => { updateMusic(); refresh(); };
      }
      if (context.state !== 'running') await context.resume();
      updateMusic();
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
    else { stopWin(); stopTrack(true); await context?.suspend(); }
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
    if (document.hidden) {stopWin(); stopTrack(true); context?.suspend();}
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
  return { sync, refresh, play, tick, transition, win, stopWin, button:'<button type="button" id="audio-toggle">♪ Sound</button>' };
})();

