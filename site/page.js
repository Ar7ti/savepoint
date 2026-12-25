const $ = (q) => document.querySelector(q), all = (q) => [...document.querySelectorAll(q)], wait = (ms) => new Promise((r) => setTimeout(r, ms));
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, clamp = (x) => Math.min(1, Math.max(0, x));
const seen = (el, fn, opt) => el && new IntersectionObserver(([e]) => fn(e.isIntersecting), opt).observe(el);
const START = document.body.dataset.mood, lite = still || matchMedia('(max-width: 760px)').matches; // phones get still pictures instead of the live lake
const story = $('#story'), sun = $('#sun'), tilt = $('#tilt');

// The live lake. Scrolling, the sun slider and links with data-look set the time of day.
const lake = { scene: null, look: null, k: 0, hour: null };
const DAY = [[0, 'night'], [6, 'night'], [7.5, 'morning'], [10, 'morning'], [11.5, 'day'], [15, 'day'], [16.5, 'evening'], [20, 'evening'], [21.5, 'night'], [24, 'night']];
const clock = (h) => `${String(Math.floor(h) % 24).padStart(2, '0')}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}`;
const at = (h) => { const i = Math.max(1, DAY.findIndex(([x]) => x >= h)), [a, from] = DAY[i - 1], [b, to] = DAY[i]; return { from, to, k: from === to ? 0 : (h - a) / (b - a) }; };
const parts = all('main [data-mood]');
function mood() {
  if (lake.hour !== null) return at(lake.hour);
  let from = START, to = from, k = 0;
  for (const s of parts) { const x = clamp((innerHeight - s.getBoundingClientRect().top) / (innerHeight * .8)); if (!x) break; [from, to, k] = [k < 1 ? from : to, s.dataset.mood, x]; }
  return { from, to, k };
}
function scroll() {
  const h = innerHeight; $('#bg').style.setProperty('--dim', sun ? clamp(scrollY / h - .3) : clamp(scrollY / (h * .9)));
  if (tilt) tilt.style.setProperty('--p', still ? 1 : clamp((h * .98 - tilt.parentElement.getBoundingClientRect().top) / (h * .8)));
  if (story) {
    const r = story.getBoundingClientRect(), p = clamp(-r.top / (r.height - h)), i = Math.min(3, Math.floor(p * 4)), inside = r.top < h * .5 && r.bottom > h * .5;
    for (const set of [all('.beat'), all('.shots .win')]) set.forEach((el, n) => { el.classList.toggle('now', n === i && r.top < h * .5); el.classList.toggle('past', n < i); });
    const hour = 8.67 + p * 14.2; $('#clock').textContent = clock(hour); lake.hour = inside ? hour : null;
  }
  if (lite) { const m = mood(); document.body.dataset.mood = m.k < .5 ? m.from : m.to; }
}
addEventListener('scroll', scroll, { passive: true }); addEventListener('resize', scroll); scroll();

if (!lite) try {
  Scene.prototype.sync = async function () {}; // the page sets the time, not the clock
  const scene = lake.scene = new Scene($('#cv')), size = scene.resize, draw = scene.frame, [Z, X, Y] = document.body.dataset.cam.split(',').map(Number);
  let base = scene.fit, zoom = 1, prev = 0; if (document.referrer.startsWith(location.origin)) scene.fade = 1;
  scene.resize = function () { size.call(this); base = this.fit; }; scene.setStars(14);
  scene.frame = function (ms) {
    const dt = Math.min(.05, (ms - prev) / 1000); prev = ms;
    zoom += (Z + clamp(scrollY / innerHeight / 1.4) * .38 - zoom) * Math.min(1, dt * 1.7);
    this.fit = [base[0] + (X - base[0]) * (1 - 1 / zoom), base[1] + (Y - base[1]) * (1 - 1 / zoom), base[2] / zoom, base[3] / zoom];
    const m = mood(), near = m.k < .5 ? m.from : m.to; lake.k = clamp(lake.k + (lake.on ? dt : -dt) * 1.8);
    this.ph = lake.k && this.tex[lake.look] ? { from: near, to: lake.look, k: lake.k * lake.k * (3 - 2 * lake.k) } : m;
    if (!this.tex[this.ph.from] || !this.tex[this.ph.to]) this.ph = { from: START, to: START, k: 0 };
    draw.call(this, ms);
  };
  Promise.all([START, 'fire', 'tent', 'data'].map((n) => scene.load(n))).then(() => {
    scene.ph = { from: START, to: START, k: 0 }; $('#bg').classList.add('on');
    return Promise.all(['evening', 'night', 'morning', 'day'].map((n) => scene.load(n)));
  });
  for (const a of all('[data-look]')) { a.onpointerenter = () => { lake.look = a.dataset.look; lake.on = true; }; a.onpointerleave = () => { lake.on = false; }; }
  for (const a of all('[data-flare]')) {
    const burst = (n) => { for (let i = 0; i < n; i++) scene.sparks.push({ x: (Math.random() - .5) * .04, y: -.05, vx: (Math.random() - .5) * .16, vy: -.1 - Math.random() * .3, a: 1, p: Math.random() * 6 }); };
    a.addEventListener('pointerenter', () => { scene.level = 1.9; burst(45); }); a.addEventListener('pointerleave', () => { scene.level = 1; }); a.addEventListener('click', () => burst(160));
  }
} catch { lake.scene = null; }

for (const el of all('.see, .huge')) seen(el, (on) => on && el.classList.add('in'), { threshold: .25 });

// Home: the island counts and the screens change
const timer = $('[data-timer]');
if (timer && !still) { let m = 145; setInterval(() => { m++; timer.textContent = `${Math.floor(m / 60)} h ${m % 60} min`; }, 4000); }
const tabs = $('#tabs');
if (tabs) {
  const b = [...tabs.children], w = [...tilt.children], show = (i) => { b.forEach((x, n) => x.setAttribute('aria-pressed', n === i)); w.forEach((x, n) => x.classList.toggle('now', n === i)); };
  b.forEach((x, i) => { x.onclick = () => show(i); }); tabs.addEventListener('animationend', () => show((b.findIndex((x) => x.getAttribute('aria-pressed') === 'true') + 1) % b.length));
  seen(tabs, (on) => tabs.classList.toggle('live', on));
}

// Features: the quick line types things that really work in it
const typed = $('#typed');
if (typed && !still) {
  const say = [['done', 'Closes the step and lines up the next one'], ['The client picked the theme herself', 'Enter: goes to your diary'], ['Send the bakery a quote', 'Ctrl + Enter: adds a step to the goal']], keys = all('kbd'), bar = $('.bar');
  let on = false; seen(bar, (x) => { on = x; });
  (async () => { for (let i = 0; ; i = (i + 1) % say.length) {
    while (!on) await wait(200);
    bar.classList.add('off'); $('#hint').textContent = ''; await wait(350); typed.textContent = '';
    for (const k of keys) { k.classList.add('hit'); await wait(130); } bar.classList.remove('off'); await wait(180); keys.forEach((k) => k.classList.remove('hit')); await wait(300);
    for (let n = 1; n <= say[i][0].length; n++) { typed.textContent = say[i][0].slice(0, n); await wait(45); } $('#hint').textContent = say[i][1]; await wait(2600);
  } })();
}

// Claude: the conversation plays, and Undo really takes the steps back
const talk = $('#talk');
if (talk) {
  const rows = [...talk.children], goal = $('.goal'), undo = $('#undo'), said = $('#said');
  undo.onclick = () => { const back = goal.classList.toggle('wait'); undo.textContent = back ? 'Put back' : 'Undo'; said.textContent = back ? 'Undone, nothing was added' : 'Claude added 1 goal and 5 steps'; };
  if (!still) {
    rows.forEach((r) => r.classList.add('wait')); let played = false;
    seen(talk, async (on) => { if (!on || played) return; played = true; await wait(900);
      for (const r of rows) { const it = r.className.startsWith('it'); if (it) r.classList.add('think'); r.classList.remove('wait'); if (it) { await wait(1000); r.classList.remove('think'); } await wait(r === goal ? 1000 : it ? 1100 : 800); } }, { threshold: .2 });
  }
}

// Source: the sun slider and the terminal
if (sun) { const set = () => { lake.hour = +sun.value; $('#hour').value = clock(lake.hour); scroll(); }; sun.oninput = set; set(); }
const term = $('#term code');
if (term && !still) {
  const walk = document.createTreeWalker(term, NodeFilter.SHOW_TEXT), nodes = []; while (walk.nextNode()) nodes.push(walk.currentNode);
  for (const n of nodes) n.replaceWith(...[...n.data].map((c) => Object.assign(document.createElement('span'), { className: 'ch', textContent: c })));
  let played = false;
  seen(term, async (on) => { if (!on || played) return; played = true; let last; for (const c of all('#term .ch')) { last?.classList.remove('cur'); c.classList.remove('ch'); if (c.textContent !== '\n') c.classList.add('cur'); last = c; await wait(c.textContent === '\n' ? 380 : 24); } }, { threshold: .4 });
}
