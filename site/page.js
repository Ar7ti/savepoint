const $ = (q) => document.querySelector(q), all = (q) => [...document.querySelectorAll(q)], wait = (ms) => new Promise((r) => setTimeout(r, ms));
const MAC = navigator.platform.startsWith('Mac');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const seen = (el, fn, threshold = 0) => el && new IntersectionObserver(([e]) => fn(e.isIntersecting), { threshold }).observe(el);
const once = (el, fn, threshold) => { let done = still; seen(el, (on) => { if (on && !done) { done = true; fn(); } }, threshold); };
const hm = (m) => `${m >= 60 ? `${Math.floor(m / 60)} h ` : ''}${Math.round(m % 60)} min`;

// On a Mac the Mac version comes first
if (MAC) for (const m of all('.mac')) { const w = m.previousElementSibling; w.before(m); if (m.matches('.btn')) { m.classList.add('go'); w.classList.remove('go'); } }

// A year of example days
const year = $('#year');
if (year) {
  let r = 11; const rnd = () => (r = r * 16807 % 2147483647) / 2147483647, start = new Date(2025, 11, 29), text = $('#day'), rest = text.textContent;
  for (let i = 0; i < 52 * 7; i++) {
    const d = new Date(start); d.setDate(d.getDate() + i);
    const m = rnd() < (i % 7 > 4 ? .75 : .22) ? 0 : Math.round(30 + rnd() * (120 + i * .6)), c = document.createElement('i');
    c.style.cssText = `--c:${Math.floor(i / 7)};--v:${m ? .25 + Math.min(.75, m / 330) : 0}`; c.dataset.t = `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}: ${m ? hm(m) : 'a day off'}`; year.append(c);
  }
  year.onpointerover = (e) => { if (e.target.dataset.t) text.textContent = e.target.dataset.t; }; year.onpointerleave = () => { text.textContent = rest; };
}
for (const el of all('.see')) seen(el, (on) => on && el.classList.add('on'), .15);

// Home: the app's own interface runs in the frame. Phones get pictures of the screens instead.
const tabs = $('#tabs');
if (tabs) {
  const b = [...tabs.children], box = $('#win'), pics = [...box.children], names = ['today', 'goals', 'diary', 'path'];
  let mine = false, app = null;
  const mark = (i) => { b.forEach((x, n) => x.setAttribute('aria-pressed', n === i)); pics.forEach((x, n) => x.classList.toggle('now', n === i)); };
  const show = (i) => { mark(i); app?.document.querySelectorAll('#rail button')[i]?.click(); };
  const take = () => { mine = true; tabs.classList.add('mine'); };
  b.forEach((x, i) => { x.onclick = () => { take(); show(i); }; });
  tabs.addEventListener('animationend', () => mine || show((b.findIndex((x) => x.getAttribute('aria-pressed') === 'true') + 1) % b.length));
  const lake = (on) => { if (app?.scene) app.scene.on = on && !['goals', 'diary'].includes(app.document.body.dataset.v); };
  seen(box, (on) => { tabs.classList.toggle('live', on); lake(on); }, .1);
  const run = () => {
    const f = document.createElement('iframe'); f.title = 'Savepoint demo with made-up data'; f.src = 'demo/?v=dev';
    f.onload = async () => {
      const w = f.contentWindow, d = w.document; for (let i = 0; i < 100 && !d.querySelector('#rail button'); i++) await wait(50);
      if (!d.querySelector('#rail button')) return f.remove(); // the pictures stay
      await Promise.race([w.scene?.ready, wait(6000)]);
      app = w; show(b.findIndex((x) => x.getAttribute('aria-pressed') === 'true')); box.classList.add('ready'); $('#try').hidden = false;
      for (const e of ['pointermove', 'pointerdown', 'keydown']) d.addEventListener(e, take, { once: true });
      new w.MutationObserver(() => { const i = names.indexOf(d.body.dataset.v); if (i >= 0) mark(i); }).observe(d.body, { attributeFilter: ['data-v'] });
    };
    box.append(f);
  };
  $('#again').onclick = () => { box.classList.remove('ready'); app = null; $('iframe').remove(); mark(0); run(); };
  new ResizeObserver(() => box.style.setProperty('--s', box.clientWidth / 1344)).observe(box);
  if (matchMedia('(min-width: 761px)').matches) addEventListener('load', run);
}
const log = $('#log');
if (log && !still) { const li = [...log.children]; li.forEach((x) => x.classList.add('wait')); once(log, async () => { for (const x of li) { x.classList.remove('wait'); await wait(420); } }, .25); }

// Features: the step card works like the one in the app
const step = $('#step');
if (step) {
  const list = [['Make the first website mockup', 'opening Figma and drawing the grid'], ['Set a price and send the offer', 'looking up what others charge'], ['Deliver the first order', 'writing the client one message']], isle = $('#isle'), btn = $('#work');
  let i = 0, sec = 0, on = false; const face = () => { isle.classList.toggle('on', on); btn.lastElementChild.textContent = on ? 'Finish' : 'Start working'; btn.querySelector('svg').style.display = on ? 'none' : ''; };
  btn.onclick = () => { on = !on; if (on) sec = 0; face(); }; setInterval(() => { if (on) isle.lastElementChild.textContent = `${Math.floor(++sec / 60)}:${String(sec % 60).padStart(2, '0')}`; }, 1000);
  $('#fin').onclick = async () => { step.classList.add('swap'); await wait(still ? 0 : 230); i = (i + 1) % 3; step.style.setProperty('--p', .4 + i * .2); step.querySelector('strong').textContent = isle.querySelector('b').textContent = list[i][0]; step.querySelector('p span').textContent = list[i][1]; step.classList.remove('swap'); };
  once(step, async () => { await wait(900); if (!on && !sec) { on = true; face(); } }, .6);
}
once($('#apps'), () => { const t0 = performance.now(), b = all('#apps b'); (function f(t) { const k = Math.min(1, Math.max(0, (t - t0) / 1500)), e = 1 - (1 - k) ** 4; b.forEach((x) => { x.textContent = hm(x.dataset.m * e); }); if (k < 1) requestAnimationFrame(f); })(t0); }, .3);
const prac = $('#prac');
if (prac) {
  let min = 23975; const [num, rest] = prac.querySelector('.sum').children, [lv, next] = prac.querySelector('.lv').children, field = $('#min');
  const show = (m) => { num.textContent = Math.floor(m / 60); rest.textContent = m % 60 ? `h ${m % 60} min of practice` : 'hours of practice'; };
  prac.querySelector('form').onsubmit = (e) => {
    e.preventDefault(); const add = /^\d+$/.test(field.value) ? +field.value : 0, from = min, t0 = performance.now(); field.value = ''; field.focus({ preventScroll: true }); if (!add) return;
    min += add; const level = Math.floor(min / 6000); prac.style.setProperty('--p', min % 6000 / 6000); lv.textContent = `Level ${level}`; next.textContent = `${level + 1}00 h`;
    (function f(t) { const k = still ? 1 : Math.min(1, Math.max(0, (t - t0) / 900)); show(Math.round(from + (min - from) * (1 - (1 - k) ** 4))); if (k < 1) requestAnimationFrame(f); })(t0);
  };
}
const typed = $('#typed');
if (typed && !still) {
  const say = [['done', 'Closes the step and lines up the next one'], ['Ask the client about fonts', 'Enter: waits for later'], ['Send the bakery a quote', `${MAC ? 'Cmd' : 'Ctrl'} + Enter: adds a step to the goal`]], keys = all('kbd'), bar = $('.bar');
  if (MAC) { keys[0].textContent = 'Cmd'; $('.keys').setAttribute('aria-label', 'Cmd + Shift + Space'); }
  let on = false; seen(bar, (x) => { on = x; });
  (async () => { for (let i = 0; ; i = (i + 1) % say.length) {
    while (!on) await wait(200);
    bar.classList.add('off'); $('#hint').textContent = ''; await wait(350); typed.textContent = '';
    for (const k of keys) { k.classList.add('hit'); await wait(110); } bar.classList.remove('off'); await wait(160); keys.forEach((k) => k.classList.remove('hit')); await wait(250);
    for (let n = 1; n <= say[i][0].length; n++) { typed.textContent = say[i][0].slice(0, n); await wait(42); } $('#hint').textContent = say[i][1]; await wait(2600);
  } })();
}

// Claude: the conversation plays, and Undo really takes the steps back
const talk = $('#talk');
if (talk) {
  const rows = [...talk.children], goal = $('.goal'), undo = $('#undo'), said = $('#said');
  undo.onclick = () => { const back = goal.classList.toggle('wait'); undo.textContent = back ? 'Put back' : 'Undo'; said.textContent = back ? 'Undone, nothing was added' : 'Claude added 1 goal and 5 steps'; };
  if (!still) { undo.disabled = true; rows.forEach((r) => r.classList.add('wait')); }
  once(talk, async () => { await wait(700); for (const r of rows) { const it = r.className.startsWith('it'); if (it) r.classList.add('think'); r.classList.remove('wait'); if (it) { await wait(900); r.classList.remove('think'); } await wait(r === goal ? 900 : it ? 900 : 650); } undo.disabled = false; }, .2);
}

const term = $('#term code');
if (term && !still) {
  term.replaceChildren(...[...term.textContent].map((c) => Object.assign(document.createElement('span'), { className: 'ch', textContent: c })));
  once(term, async () => { await wait(500); let last; for (const c of all('#term .ch')) { last?.classList.remove('cur'); c.classList.remove('ch'); if (c.textContent !== '\n') c.classList.add('cur'); last = c; await wait(c.textContent === '\n' ? 320 : 22); } }, .3);
}
