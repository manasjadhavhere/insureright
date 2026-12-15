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
  if (typeof option.art === 'string' && /^\/assets\/questions\/[a-z0-9-]+\.jpg$/.test(option.art)) {
    return `<span class="card-illustration" aria-hidden="true" style="background-image:url('${option.art}');background-size:contain;background-repeat:no-repeat;background-position:center"></span>`;
  }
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
function animateCardToShield(card, shield) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const board = card.offsetParent.getBoundingClientRect();
  const to = shield.getBoundingClientRect();
  const dragged = card.classList.contains('dragging');
  // Start at the actual release transform, but aim from the card's untransformed layout box.
  const dx=to.left+to.width/2-board.left-card.offsetLeft-card.offsetWidth/2;
  const dy=to.top+to.height/2-board.top-card.offsetTop-card.offsetHeight/2;
  const start=getComputedStyle(card).transform;
  const end=`translate3d(${dx}px,${dy}px,0) rotate(${dx>0?12:-12}deg) scale(.03)`;
  // The live button stays visible only for the flight. No duplicate in the corner.
  card.animate({
    transform:[start,end],opacity:[1,.96,0],visibility:['visible','visible']
  },{id:'absorb',duration:dragged?175:270,easing:'cubic-bezier(.36,.06,.26,1)'});
}

