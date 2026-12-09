// The soundtrack and instrument cues are synthesized locally, including on offline LANs.
const gameSound = (() => {
  const player = location.pathname === '/play';
  const key = 'insure-right-audio-' + (player ? 'player' : 'venue');
  let enabled = localStorage.getItem(key) !== 'off';
  let context, master, timer, nextBeat, beat = 0;
  const eighth = 60 / 104 / 2;
  const chords = [[50,57,62,66,69],[47,54,59,62,66],[43,50,55,59,62],[45,52,57,61,64]];
  const melody = [2,null,4,3,null,2,1,null,3,null,2,null,4,3,null,1];
  function note(midi, when, duration, level, wave='sine') {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = wave;
    oscillator.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    envelope.gain.setValueAtTime(.0001, when);
    envelope.gain.exponentialRampToValueAtTime(level, when + .012);
    envelope.gain.exponentialRampToValueAtTime(.0001, when + duration);
    oscillator.connect(envelope).connect(master);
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
        note(chord[0]-12,nextBeat,1.25,.084);
        for (const pitch of chord.slice(1,4)) note(pitch,nextBeat,1.6,.022);
      }
      if (melody[step] !== null) note(chord[melody[step]]+12,nextBeat,.27,.036,'triangle');
      if (step % 4 === 2) note(36,nextBeat,.07,.06,'triangle');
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
    wrong:[58,53], win:[69,74,78,81,86], reveal:[78,81,86,90],
    end:[69,66,62], finish:[74,69,62]
  };
  function play(cue) {
    if (!enabled || document.hidden || context?.state !== 'running') return;
    motifs[cue]?.forEach((pitch,i) => note(pitch,context.currentTime+.01+i*.085,
      cue==='pick' || cue==='button' ? .08 : .24,.19,'triangle'));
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
    else { clearInterval(timer); timer = null; await context?.suspend(); }
    refresh();
  }
  document.addEventListener('click', e => {
    if (e.target.closest('#audio-toggle')) { toggle(); return; }
    unlock();
    if (e.target.closest('.primary,#fullscreen,#reset,[data-prize]')) play('button');
  },true);
  document.addEventListener('pointerdown',e=>{
    if (!e.target.closest('#audio-toggle')) unlock();
  },true);
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden) context?.suspend();
    else if (context && enabled) unlock();
  });
  function transition(prev, next) {
    if (!prev.phase || (player && !owned)) return;
    if (!player && prev.round===next.round && prev.phase==='round' && (next.accepted?.length>prev.accepted?.length || (next.phase==='result' && next.selected!==null && !next.message.startsWith('Time’s up')))) play('drop');
    if (next.phase==='welcome' && prev.phase!=='welcome') play('finish');
    else if (next.phase==='prize' && next.prizeIndex!==prev.prizeIndex && next.prizeIndex!=null) play('reveal');
    else if (next.phase!==prev.phase && next.phase==='prize') play('win');
    else if (next.phase!==prev.phase && next.phase==='end') play('end');
    else if (next.phase!==prev.phase && next.phase==='tutorial') play('join');
    else if (next.phase==='result' && prev.phase==='round') play(next.accepted.length===3?'full':'wrong');
    else if (next.phase==='round' && (prev.phase!=='round' || prev.round!==next.round)) play('deal');
    else if (next.accepted?.length>prev.accepted?.length) play('correct');
  }
  if (enabled) unlock();
  document.addEventListener('keydown',e=>{if(!e.target.closest('#audio-toggle'))unlock();});
  return { refresh, play, transition, button:'<button type="button" id="audio-toggle">♪ Sound</button>' };
})();

