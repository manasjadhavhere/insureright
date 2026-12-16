const eventLogo = '<img class="event-logo" src="/assets/brand/event-logo.png" alt="ET Edge Insurance Summit & Awards">';
function gameLogo(surface){
  const src=surface==='light'?'/logo_true.png':'/logo.png';
  return `<img class="game-logo" src="${src}" width="2172" height="724" alt="Insure Right">`;
}
const pad = n => String(n).padStart(2, '0');
const homeCountdown = '<div class="home-countdown">Answer review in <time data-return-time></time></div>';

function welcome(){
  return `<main class="welcome">
    <div class="challenge-label">The insurance challenge</div>
    <h1>${gameLogo('dark')}</h1>
    <p>Read the policy. Pick what’s covered. Build your shield.</p>
    <div class="game-facts">
      <span><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="12" height="17" rx="2"/><path d="m6 5-3 1a2 2 0 0 0-1 2l3 13 7 1m3-14 2.5 3.5L15 15l-2.5-3.5Z"/></svg>${state.mode} rounds</span>
      <span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 9 3v6c0 5-4 9-9 11-5-2-9-6-9-11V5zM8 11l3 3 5-6"/></svg>3 picks per round</span>
      <span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12v9h18v-9M2 7h20v5H2zM12 7v14M12 7C0 7 6-4 12 7Zm0 0c12 0 6-11 0 0Z"/></svg>100% to win</span>
    </div>
    <div class="join-panel">
      <div class="qr-frame"><img src="/api/qr" alt="Scan to join on your phone"></div>
      <div class="scan-prompt">
        <svg viewBox="0 0 52 52" aria-hidden="true">
          <path d="M10 10H3v8m39-8h7v8M3 34v8h7m39-8v8h-7"/>
          <rect x="14" y="3" width="24" height="46" rx="5"/>
          <path d="M23 8h6M24 43h4"/><path class="scan-beam" d="M7 26h38"/>
        </svg>
        <h2>Scan to play</h2>
      </div>
    </div>
  </main>`;
}

const shield = harbourShield;
function dragDemo(){
  return `<div class="drag-demo" aria-hidden="true">
    <div class="demo-card"><img src="/assets/questions/home-break-in-a.jpg" alt="">
      <svg viewBox="0 0 36 42"><path d="M11 21V5a3 3 0 0 1 6 0v12-4a3 3 0 0 1 6 0v5-2a3 3 0 0 1 6 0v4a3 3 0 0 1 6 0v9l-4 11H14L2 24q-2-6 4-5l5 4Z"/></svg>
    </div><div class="trail">······➜</div>${shield(1)}
  </div>`;
}
function answerReview(){
  const items=state.answers.map((q,i)=>{
    const correct=q.options.filter(o=>o.covered).map(o=>esc(o.label)).join(' · ');
    const excluded=q.options.find(o=>!o.covered);
    return `<details class="recap">
      <summary><span class="num">${pad(i+1)}</span>
        <span>${esc(q.question)}</span>
        <span class="solution"><b>Covered</b> ${correct}</span>
        <span class="reason"><b>Outside cover · ${esc(excluded.label)}</b> ${esc(excluded.explanation)}</span>
        <span class="earned">${q.points??'–'}/10</span>
      </summary>
      <div class="reason-list"><strong>${esc(q.policy)}</strong>
        ${q.options.map((o,j)=>`<p>${o.covered?'✓':'×'} <b>${esc(o.label)}</b>${q.picks?.includes(j)?' (picked)':''} — ${esc(o.explanation)}</p>`).join('')}
      </div></details>`;
  }).join('');
  return `<main class="review-screen"><header><div><h1>Answer review · ${state.scorePercent}%</h1>
    <p>Open a question to see every reason and your picks.</p></div>
    <time data-return-time></time>${gameSound.button}<button id="skip">Skip review →</button></header>
    <section>${items}</section></main>`;
}
function instructions() {
  return `<ol><li>Read the incident and the highlighted <strong>policy</strong>.</li><li>Drag three covered cards into the shield before time runs out.</li><li>One, two or three correct picks earn 3, 6 or 10 points. Get every pick right to win.</li></ol>${dragDemo()}`;
}
function roundPopup(){
  if(state.roundPoints!==10)return `<div class="outcome bad">${esc(state.message)}</div>`;
  return `<div class="round-popup" role="status"><span>100% covered</span><strong>${esc(state.message)}</strong></div>`;
}
function display() {
  if(state.phase==='review')return answerReview();
  let view = '';
  if (state.phase === 'welcome') {
    view = welcome();
  } else if (state.phase === 'tutorial') {
    view = `<main class="lobby tutorial-room">${gameLogo('dark')}<div class="eyebrow">WELCOME, ${esc(state.name.toUpperCase())}</div><h1>How to play</h1>${instructions()}<p>Tap “Let’s play” on your phone.</p></main>`;
  } else if (state.phase === 'round' || state.phase === 'result') {
    const q = state.question;
    view = `<main class="arena"><img class="scene" src="${esc(q.image)}" alt="${esc(q.imageDescription)}"><div class="vignette"></div>
    <div class="hud player">${gameLogo('dark')}<div><small>Player</small><b>${esc(state.name)}</b></div></div>
    <div class="hud score"><time data-clock></time><small>Round ${pad(state.round)} / ${pad(state.total)}</small><b>Score ${state.scorePercent}%</b></div>
    <section class="brief"><span class="ask">${esc(q.ask || 'Which three are covered?')}</span><h1>${esc(q.question)}</h1><div class="policy"><small>${state.review?'Outside cover · '+esc(state.review.label):'Read this · Policy covers'}</small><p>${esc(state.review?.reason ?? q.policy)}</p></div></section>
    <aside class="cover">${shield(state.accepted.length)}<b>${state.accepted.length+Number(state.missId!=null)}/3 cards played</b><div class="accepted">${state.accepted.map(i=>`<span>✓ ${esc(q.options[i].label)}</span>`).join('')}${state.missId!=null?`<span class="excluded">× ${esc(q.options[state.missId].label)}</span>`:''}</div></aside>
    ${state.phase==='result'?roundPopup():''}</main>`;
  } else if (state.phase === 'prize') {
    view = `<main class="lobby finale-room winner">${gameLogo('dark')}${victoryMessage()}${homeCountdown}</main>`;
  } else {
    view = `<main class="lobby finale-room">${gameLogo('dark')}<div class="eyebrow">Game complete</div><h1>Well played, ${esc(state.name)}!</h1><p>Your score <b>${state.scorePercent}%</b></p>${homeCountdown}</main>`;
  }
  const live = ['round','result'].includes(state.phase);
  const branding=live?'':eventLogo;
  const reset=['end','prize'].includes(state.phase)?'':'<button id="reset">Reset game</button>';
  return `${branding}${view}<nav class="operator">${gameSound.button}<button id="fullscreen">Full screen</button>${reset}</nav>`;
}


