const logo = '<img class="event-logo" src="/assets/brand/event-logo.png" alt="ET Edge Insurance Summit & Awards">';
const pad = n => String(n).padStart(2, '0');
const mode = n => n === 5 ? '5-question demo' : '7-question game';

const shield = harbourShield;function prizes() {
  return `<div class="prizes">${[0,1].map(i => {
    const won = state.prizeIndex === i;
    return `<button class="prize ${won?'revealed':''}" data-prize="${i}" ${!isPlay || state.prizeIndex!==null?'disabled':''}><span class="coin">◆</span><b>${won?esc(state.prize):'Insure Right'}</b></button>`;
  }).join('')}</div>`;
}
function instructions() {
  return `<ol><li>Read the incident and policy on the big screen.</li><li>Drag the three covered items into your shield. One card is outside the policy.</li><li>Each full shield earns 20 points. Reach 100 within ${state.total} questions to win.</li></ol>`;
}
function display() {
  let view = '';
  if (state.phase === 'welcome') {
    view = `<main class="welcome"><div class="title-panel"><div class="eyebrow">Welcome to</div><h1>Insure <em>Right</em></h1><p>Read the policy. Choose three covered items.<br>Build your shield to win.</p><div class="mode">${mode(state.mode)} <i></i> 100-point target</div></div><div class="join-panel"><img src="/api/qr" alt="Scan to join on your phone"><div><h2>Scan to play</h2><p>Join from your phone on the same Wi-Fi.</p><strong>${esc(state.joinUrl)}</strong></div></div></main>`;
  } else if (state.phase === 'tutorial') {
    view = `<main class="lobby"><div class="eyebrow">WELCOME, ${esc(state.name.toUpperCase())}</div><h1>How to play</h1>${instructions()}<div class="tutorial-demo"><span>◆</span>${shield(1)}</div><p>Tap “Let’s play” on your phone.</p></main>`;
  } else if (state.phase === 'round' || state.phase === 'result') {
    const q = state.question;
    view = `<main class="arena"><img class="scene" src="${esc(q.image)}" alt="${esc(q.imageDescription)}"><div class="vignette"></div>
    <div class="hud player"><small>Player</small><b>${esc(state.name)}</b></div>
    <div class="hud score"><time data-clock></time><small>Round ${pad(state.round)} / ${pad(state.total)}</small><b>${state.score}<small> / 100 pts</small></b></div>
    <section class="brief"><h1>${esc(q.question)}</h1><div class="policy"><small>Policy covers</small><p>${esc(q.policy)}</p></div></section>
    <aside class="cover">${shield(state.accepted.length)}<b>${state.accepted.length} of 3 covered</b><div class="accepted">${state.accepted.map(i=>`<span>✓ ${esc(q.options[i].label)}</span>`).join('')}</div></aside>
    ${state.phase==='result'?`<div class="outcome ${state.accepted.length===3?'good':'bad'}">${esc(state.message)}</div>`:''}</main>`;
  } else if (state.phase === 'prize') {
    view = `<main class="lobby"><div class="eyebrow">Fully covered! +20 · 100 points</div><h1>Well played, ${esc(state.name)}!</h1><p>${state.prizeIndex===null?'Pick a prize card on your phone.':'Your prize is ready. Show this screen to our team.'}</p>${prizes()}</main>`;
  } else {
    view = `<main class="lobby"><div class="eyebrow">Game complete</div><h1>Well played, ${esc(state.name)}!</h1><p>Your score <b>${state.score} / 100</b></p><p>Tap Finish on your phone for the next player.</p></main>`;
  }
  const live = ['round','result'].includes(state.phase);
  return `${live?'':logo}${view}<nav class="operator">${gameSound.button}<button id="fullscreen">Full screen</button><button id="reset">Reset game</button></nav>`;
}


