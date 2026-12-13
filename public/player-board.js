const starterArt = new Map([
  [
    "Store-owned rice sacks",
    0
  ],
  [
    "Store-owned biscuit cartons",
    1
  ],
  [
    "Store-owned cooking oil tins",
    2
  ],
  [
    "Customer’s scooter",
    3
  ],
  [
    "Bakery oven",
    4
  ],
  [
    "Bakery mixer",
    5
  ],
  [
    "Bakery dough sheeter",
    6
  ],
  [
    "Employee’s phone",
    7
  ],
  [
    "Listed hired projector",
    8
  ],
  [
    "Listed hired speaker",
    9
  ],
  [
    "Listed hired microphone",
    10
  ],
  [
    "Visitor’s handbag",
    11
  ],
  [
    "Resident’s sofa",
    12
  ],
  [
    "Resident’s dining table",
    13
  ],
  [
    "Resident’s bookcase",
    14
  ],
  [
    "Landlord’s fitted cabinets",
    15
  ],
  [
    "Listed boxed monitors",
    16
  ],
  [
    "Listed boxed keyboards",
    17
  ],
  [
    "Listed boxed routers",
    18
  ],
  [
    "Driver’s personal laptop",
    19
  ]
]);
function itemFace(option) {
  const art = Number.isInteger(option.art) ? option.art : starterArt.get(option.label);
  if (!(art >= 0 && art < 20)) return '<span class="policy-seal" aria-hidden="true">§</span>';
  const column = art % 4;
  const row = Math.floor(art / 4);
  return `<span class="card-illustration" aria-hidden="true" style="background-position:${column * 100 / 3}% ${row * 25}%"></span>`;
}
const coverage=count=>Math.round(count/3*100)+'%';
function harbourShield(count) {
  return `<div class="shield harbour-shield" aria-label="${coverage(count)} covered">
    <div class="floating-crest">
      <img src="/assets/brand/sapphire-shield.png" alt="">
      <div class="crest-glass" style="--charge:${count/3*100}%"><div class="crest-fill"></div></div>
      <span class="crest-count"><b>${coverage(count)}</b></span>
    </div></div>`;
}
function flashMiss(shield){
  shield.classList.add('deflect');
  setTimeout(()=>shield.classList.remove('deflect'),450);
}
function playShieldImpact(shield) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  shield.animate([
    {transform:'scale(1)'},
    {transform:'scale(1.045,.97)',offset:.32},
    {transform:'scale(1)'}
  ],{duration:190,easing:'ease-out'});
}
function animateCardToShield(card, target) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const from = card.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  const dragged = card.classList.contains('dragging');
  const copy = card.cloneNode(true);
  copy.removeAttribute('data-id');
  copy.setAttribute('aria-hidden', 'true');
  copy.disabled = true;
  copy.className = 'answer flying-card';
  Object.assign(copy.style, {
    position:'fixed', left:from.left+'px', top:from.top+'px',
    width:from.width+'px', height:from.height+'px', pointerEvents:'none',
    transform:'none', zIndex:100, margin:0
  });
  document.body.append(copy);
  const dx = to.left + to.width/2 - from.left - from.width/2;
  const dy = to.top + to.height/2 - from.top - from.height/2;
  const flight = copy.animate([
    {transform:dragged?'scale(.66)':'scale(1)',opacity:dragged ? .5 : 1},
    {transform:`translate(${dx}px,${dy}px) rotate(9deg) scale(.12)`,opacity:0}
  ],{duration:dragged?90:145,easing:'cubic-bezier(.2,.7,.3,1)',fill:'forwards'});
  flight.finished.then(()=>copy.remove(),()=>copy.remove());
}

