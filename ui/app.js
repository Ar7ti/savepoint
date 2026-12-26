{
const $ = (s) => document.querySelector(s), MAC = navigator.platform.startsWith('Mac');
const view = $('#view'), sheet = $('#sheet'), rail = $('#rail'), drawer = $('#news');
const scene = globalThis.scene = new Scene($('#cv'));
let S = empty(), info = {}, tab = 'today', goalId = null, day = null, month = null, query = '', feed = null, page = null, stopped = false, stale = false, drawn = '';
let run = JSON.parse(localStorage.getItem('run') || 'null');
const icons = {}; // app icons: path -> image
const route = [[0.562,0.9256],[0.562,0.9256],[0.5688,0.9107],[0.5756,0.8959],[0.5823,0.8812],[0.5889,0.8668],[0.5953,0.8527],[0.6015,0.8388],[0.6076,0.8249],[0.6136,0.8107],[0.6136,0.8107],[0.6194,0.796],[0.625,0.7804],[0.6304,0.7642],[0.6354,0.7476],[0.6401,0.731],[0.6441,0.7148],[0.6475,0.6992],[0.6503,0.6843],[0.6503,0.6843],[0.6524,0.6701],[0.6542,0.6564],[0.656,0.6428],[0.6581,0.6293],[0.6605,0.6155],[0.6634,0.6016],[0.6665,0.5877],[0.6695,0.5739],[0.6695,0.5739],[0.6724,0.5603],[0.6748,0.5471],[0.6766,0.5342],[0.6779,0.5216],[0.6786,0.5091],[0.6787,0.4967],[0.6782,0.4842],[0.6771,0.4717],[0.6771,0.4717],[0.6754,0.4591],[0.6731,0.4468],[0.6704,0.4347],[0.6672,0.423],[0.6638,0.4115],[0.6604,0.4],[0.6573,0.3882],[0.6547,0.376],[0.6547,0.376],[0.6525,0.3634],[0.6507,0.3506],[0.649,0.3376],[0.6475,0.3248],[0.646,0.3123],[0.6447,0.3002],[0.644,0.2886],[0.6441,0.2773],[0.6441,0.2773],[0.6451,0.266],[0.647,0.2544],[0.6496,0.2423],[0.6523,0.2296],[0.6548,0.2163],[0.6568,0.2024],[0.6584,0.1881],[0.6597,0.1736]];

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'disabled') el[k] = v;
    else el.setAttribute(k === 'cls' ? 'class' : k, v === true ? '' : v);
  }
  el.append(...kids.flat(3).filter((x) => x != null && x !== false));
  return el;
}
function svg(markup, box, cls) {
  const t = document.createElement('template');
  t.innerHTML = `<svg viewBox="${box}" class="${cls}" aria-hidden="true">${markup}</svg>`;
  return t.content.firstChild;
}
const icon = (n) => svg(ICONS[n], '0 0 24 24', /^(play|flag)$/.test(n) ? 'i f' : 'i');
const ring = (p) => svg(`<circle cx="12" cy="12" r="9.500"/><circle cx="12" cy="12" r="9.500" stroke-dasharray="${(p * 59.7).toFixed(1)} 100" ${p ? '' : 'opacity="0"'}/>`, '0 0 24 24', p >= 1 ? 'ring full' : 'ring');
const G = () => svg('<path fill="#4285F4" d="M22.560 12.250c0-.780-.070-1.530-.200-2.250H12v4.260h5.920a5.060 5.060 0 0 1-2.200 3.320v2.760h3.560c2.080-1.920 3.280-4.740 3.280-8.090z"/><path fill="#34A853" d="M12 23c2.970 0 5.460-.980 7.280-2.660l-3.560-2.760c-.980.660-2.230 1.060-3.720 1.060-2.860 0-5.290-1.930-6.160-4.530H2.180v2.840A11 11 0 0 0 12 23z"/><path fill="#FBBC05" d="M5.840 14.110a6.600 6.600 0 0 1 0-4.220V7.050H2.180a11 11 0 0 0 0 9.900z"/><path fill="#EA4335" d="M12 5.360c1.620 0 3.060.560 4.210 1.640l3.150-3.150A11 11 0 0 0 2.180 7.050l3.660 2.840C6.710 7.290 9.140 5.360 12 5.360z"/>', '0 0 24 24', '');

// ——— data ———
const uid = () => crypto.randomUUID().slice(0, 8);
const pad = (n) => String(n).padStart(2, '0');
const { key, today } = Model;
const date = (k) => new Date(k + 'T12:00');
const fmt = (k, o) => date(k).toLocaleDateString('en-GB', o);
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const plural = (n, a, b) => (n === 1 ? a : b);
const alive = () => Model.alive(S), kids = (p) => Model.kids(S, p), leaves = (id) => Model.leaves(S, id), current = () => Model.current(S);
const progress = (id) => { const l = leaves(id); return [l.filter((x) => x.done).length, l.length]; };
const entry = (k) => S.diary[k] || {};
const filled = (e) => ['did', 'good', 'bad', 'next'].some((f) => e?.[f]?.trim());

let saveTimer = null;
const mark = (text) => { const el = $('#saved'); if (el) el.textContent = text; };
function save(now) {
  const go = () => { clearTimeout(saveTimer); saveTimer = null; api.save(S).then(() => mark('Saved'), (e) => mark(e.message)); };
  if (now) go(); else saveTimer ??= setTimeout(go, 400);
}
const touch = (id, patch) => { S.nodes[id] = Model.edit(S.nodes[id], patch); save(); };
const setDay = (k, patch) => { S.diary[k] = Model.edit(S.diary[k], patch); save(); stars(); };
// What was main before comes back only if nothing else has changed it since.
function backTo(was) { const { id, title, at } = S.now; return () => { if (at !== was.at && S.now.id === id && S.now.title === title) S.now = { ...was, at: Model.tick(S.now) }; save(); }; }
function addNode(p, t) { const id = uid(); S.nodes[id] = { t, p, ord: Date.now(), at: Date.now(), ...(p ? {} : { state: 'now' }) }; save(); return id; }
// Puts a step ({ id }) or the person's own words ({ title }) on the home screen
function choose(patch) { const was = S.now; stopped = false; Model.choose(S, patch); save(); return backTo(was); }
function setFirst(first) { const c = current(); if (!c) return; if (c.id) touch(c.id, { first }); S.now = { ...S.now, first: c.id ? '' : first, at: Model.tick(S.now) }; save(); }
function complete(id, done) {
  const was = S.now, n = S.nodes[id]; Model.complete(S, id, done); save(); const undo = backTo(was);
  return () => { touch(id, { done: !!n.done, doneAt: n.doneAt || null }); undo(); };
}

let toastTimer;
function toast(text, undo) {
  const t = $('#toast');
  t.replaceChildren(h('span', {}, text), undo ? h('button', { onclick: () => { undo(); t.classList.remove('on'); render(); } }, 'Undo') : '');
  t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), undo ? 7000 : 3500);
}
function open(...kidsList) {
  sheet.replaceChildren(h('button', { cls: 'shut', 'aria-label': 'Close', onclick: () => sheet.close() }, icon('x')), h('div', {}, kidsList));
  if (!sheet.open) sheet.showModal();
}
// A click next to the dialog closes it. Text selected with a sweep outside, or the second half of a double click, does not.
let pressed; addEventListener('pointerdown', (e) => { pressed = e.target; }, true);
sheet.addEventListener('click', (e) => { if (e.target === sheet && pressed === sheet && e.detail < 2) sheet.close(); });
sheet.addEventListener('close', () => render());
// A double click must not press the button that has just appeared in the same place.
view.addEventListener('click', (e) => { if (e.detail > 1 && e.target.closest('.quest .row')) e.stopImmediatePropagation(); }, true);
const enter = (fn) => (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); fn(e); } };


const stars = () => scene.setStars(Object.values(S.diary).filter(filled).length);
const share = (id) => { const [d, n] = progress(id); return S.nodes[id].done && !(n && S.nodes[id].p) ? 1 : n ? d / n : 0; };
const span = (min) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`);
// Minutes of work, summed exactly and grouped by anything: day, app, goal
function worked(days, by) {
  const sum = {}; for (const s of Object.values(S.sessions)) if (!days || days.includes(s.day)) { const k = by(s); sum[k] = (sum[k] || 0) + (s.sec ?? s.min * 60) / 60; }
  return Object.entries(sum).map(([k, m]) => [k, Math.round(m)]).filter(([, m]) => m).sort((a, b) => b[1] - a[1]);
}
const minutes = (days) => worked(days, () => 'all')[0]?.[1] || 0, byApp = (s) => s.app || 'Away from computer';
const back = (k, n) => key(new Date(date(k) - n * 864e5));
function streak() {
  const live = new Set([...Object.keys(S.diary).filter((k) => filled(S.diary[k])), ...Object.values(S.sessions).filter((s) => s.min).map((s) => s.day)]);
  let k = today(), n = 0; if (!live.has(k)) k = back(k, 1);
  while (live.has(k)) { n++; k = back(k, 1); }
  return n;
}

// ——— today ———
function pickStep() {
  const c = current(), take = (patch, text) => { const undo = choose(patch); sheet.close(); toast(`Now: ${text}`, undo); };
  open(h('h2', {}, 'What are we starting?'),
    h('input', { cls: 'box', autofocus: true, 'aria-label': 'Your own task', placeholder: 'Type your own and press Enter', onkeydown: enter((e) => { const t = e.target.value.trim(); if (t) take({ title: t }, t); }) }),
    kids(null).filter(Model.active).map((g) => { const l = leaves(g.id).filter((x) => !x.done && x.id !== c?.id).slice(0, 3); return l.length > 0 && h('div', { cls: 'pick' }, h('h3', {}, ring(share(g.id)), g.t), l.map((x) => h('button', { onclick: () => take({ id: x.id }, x.t) }, x.t))); }));
}
// What was written down while working. A line becomes the main step or a step of a goal, or goes away, and Undo stands in its place.
function laterSheet() {
  const goals = kids(null).filter(Model.active);
  const row = (n) => {
    const act = (say, patch, more) => {
      touch(n.id, patch); const undo = more?.();
      el.replaceChildren(h('span', { cls: 'soft' }, say), h('button', { cls: 'undo', onclick: () => { touch(n.id, Object.fromEntries(Object.keys(patch).map((k) => [k, n[k]]))); undo?.(); const again = row(n); el.replaceWith(again); again.querySelector('button').focus(); } }, 'Undo')); el.lastChild.focus();
    };
    const join = (g) => act(`Now a step of ${g.t}`, { p: g.id, ord: Date.now() }), btn = (t, i, onclick) => h('button', { title: t, 'aria-label': `${t}: ${n.t}`, onclick }, icon(i));
    const el = h('li', { cls: 'line' }, h('span', {}, n.t),
      btn('Do it now', 'flame', () => act('It’s your main step now', { done: true }, () => choose({ title: n.t }))),
      goals.length > 0 && btn('Add to a goal', 'list-plus', () => { if (goals.length === 1) return join(goals[0]); el.replaceChildren(h('span', {}, n.t), h('div', { cls: 'pick' }, goals.map((g) => h('button', { onclick: () => join(g) }, g.t)))); el.querySelector('button').focus(); }),
      btn('Delete', 'trash-2', () => act('Deleted', { del: true })));
    return el;
  };
  open(h('h2', { style: 'margin-bottom:10px' }, 'For later'), h('p', { cls: 'soft' }, 'What you wrote down while working.'), h('ul', { cls: 'later' }, Model.later(S).map(row)));
}
// The clock agrees with the tracked time: it waits while the computer sleeps or nobody has touched it for half an hour.
const elapsed = () => Math.min(Date.now(), run.seen + 6e4) - run.start;
const keep = () => localStorage.setItem('run', JSON.stringify(run));
async function startWork() {
  const f = $('#first')?.value.trim(); if (f != null && f !== current()?.first) setFirst(f);
  closeNews(); stopped = false;
  run = { start: Date.now(), seen: Date.now() }; keep(); api.focus(true);
  if (localStorage.getItem('sound') === '1') Fire.start();
  swap();
  const failed = await api.runLaunch(goalNow());
  if (failed.length) toast(`Couldn’t open: ${failed.join(', ')}`);
}
function toggleSound() { if (Fire.on) Fire.stop(); else Fire.start(); localStorage.setItem('sound', Fire.on ? '1' : '0'); render(); }
function stopWork() {
  const min = Math.round(elapsed() / 60000);
  api.focus(false); run = null; localStorage.removeItem('run'); Fire.stop(); stopped = !!current(); swap();
  $('#first')?.focus(); $('#first')?.select(); // the best moment to leave yourself a line for next time
  if (min) toast(`Logged ${span(min)} of work`);
}
// A finished step burns: an ember edge runs along the title towards its start, the sparks fly into the campfire, the fire flares up and the next step rises.
function burn() {
  const h1 = $('.quest h1'), stage = $('#stage'); if (!h1 || scene.still || !scene.ph) return;
  const o = stage.getBoundingClientRect(), b = h1.getBoundingClientRect(), r = document.createRange(), [fx, fy] = scene.toScreen(.6918, .815), W = o.width, H = o.height; r.selectNodeContents(h1);
  const lines = [...r.getClientRects()].map((l) => [l.left - o.left, l.right - o.left, l.top - o.top, l.height]), right = Math.max(...lines.map((l) => l[1])), left = b.left - o.left, ms = 520 + (right - left) * .55;
  const ghost = h1.cloneNode(true); ghost.classList.add('burn'); ghost.setAttribute('aria-hidden', 'true'); ghost.style.cssText = `left:${left}px;top:${b.top - o.top}px;width:${right - left + 8}px;font-size:${getComputedStyle(h1).fontSize};animation-duration:${ms}ms;letter-spacing:${getComputedStyle(h1).letterSpacing};line-height:${getComputedStyle(h1).lineHeight}`;
  stage.append(ghost); setTimeout(() => ghost.remove(), ms);
  const t0 = performance.now(); let seen = t0;
  (function fly(now) {
    const k = (now - t0) / ms, x = right - (right - left) * k, n = (now - seen) / 1000 * 240; seen = now;
    if (k < 1) for (let i = 0; i < n; i++) {
      const l = lines[Math.floor(Math.random() * lines.length)]; if (x < l[0] || x > l[1]) continue;
      const sx = ((x + Math.random() * 26) / W - fx) * W / H, sy = (l[2] + l[3] * (.25 + Math.random() * .6)) / H - fy, t = .65 + Math.random() ** 2 * 1.3, g = .16 + Math.random() * .34; // sparks live in the scene, measured from the fire
      scene.sparks.push({ x: sx, y: sy, vx: -sx / t, vy: (-.03 - sy) / t - g * t / 2, g, a: .36 * t + .30, s: .5 + Math.random() ** 3 * 2.4, p: Math.random() * 6 });
    }
    if (k > .55) scene.heat = Math.max(scene.heat, scene.level + Math.min(1.35, (k - .55) * 2.2));
    if (k < 1.25) requestAnimationFrame(fly);
    else for (let i = 0; i < 90; i++) scene.sparks.push({ x: (Math.random() - .5) * .03, y: -.05 - Math.random() * .05, vx: (Math.random() - .5) * .16, vy: -.12 - Math.random() * .34, a: .6 + Math.random() * .6, p: Math.random() * 6 });
  })(t0);
  view.style.setProperty('--burn', `${ms}ms`); view.classList.remove('next'); void view.offsetWidth; view.classList.add('next'); setTimeout(() => view.classList.remove('next'), ms + 1600);
}
// the ring next to the goal grows from the old value instead of jumping
function grow(was) { const c = $('.goal .ring circle + circle'), to = c?.getAttribute('stroke-dasharray'); if (!was || !to || was === to) return; c.setAttribute('stroke-dasharray', was); void c.getBoundingClientRect(); setTimeout(() => c.setAttribute('stroke-dasharray', to), 1700); }
function stepDone() {
  const c = current(), was = $('.goal .ring circle + circle')?.getAttribute('stroke-dasharray'); if (!c) return pickStep();
  burn(); stopped = false;
  const undo = c.id ? complete(c.id, true) : choose({ id: Model.next(S, null)?.id || null });
  render(); $('#do')?.focus(); if (current()?.goal?.id === c.goal?.id) grow(was); toast(`Done: ${c.title}`, undo);
}
const clock = () => { const s = Math.floor(elapsed() / 1000), hh = Math.floor(s / 3600); return `${hh ? hh + ':' + pad(Math.floor(s / 60) % 60) : Math.floor(s / 60)}:${pad(s % 60)}`; };
setInterval(() => { const c = $('.clock'); if (run && c) c.textContent = clock(); }, 250);

// A goal can have its own apps, files and links. Until it does, the common set opens.
const goalNow = () => current()?.goal?.id || null, own = () => { const g = goalNow(); return g && info.places[g] ? g : null; }, tools = () => info.places[own()] || info.launch;
async function putTools(list, goal = own()) { if (!goal) info.launch = list; else if (list) info.places[goal] = list; else delete info.places[goal]; await api.setLaunch({ list, goal }); }
const face = (l, cls = 'ph') => (icons[l.target] ? h('img', { src: icons[l.target], alt: '' }) : h('span', { cls }, l.name[0].toUpperCase()));
async function needIcons(list) {
  const miss = list.map((l) => l.target).filter((t) => !(t in icons)); if (!miss.length) return false;
  Object.assign(icons, await api.icons(miss)); return true;
}
function bench() {
  const list = tools(), goal = own();
  const buttons = list.map((l, i) => h('button', { cls: `app${icons[l.target] ? '' : ' letter'}`, 'data-t': l.name, 'aria-label': `Open ${l.name}`, onclick: async () => { if (await api.runOne({ i, goal })) toast(`Couldn’t open: ${l.name}`); } }, icons[l.target] ? face(l) : l.name[0].toUpperCase()));
  needIcons(list).then((got) => { if (got) list.forEach((l, i) => { if (icons[l.target]) { buttons[i].classList.remove('letter'); buttons[i].replaceChildren(face(l)); } }); });
  return h('div', { cls: 'bench g', role: 'group', 'aria-label': 'Work apps' },
    list.map((l, i) => h('div', { cls: 'slot' }, buttons[i],
      h('button', { cls: 'off', title: 'Remove', 'aria-label': `Remove ${l.name}`, onclick: () => { putTools(tools().filter((x) => x !== l), goal); render(); toast(`Removed: ${l.name}`, () => putTools(tools().toSpliced(i, 0, l), goal)); } }, icon('x')))),
    h('button', { cls: 'app add', 'data-t': list.length ? 'Add or remove' : 'What to open for work', 'aria-label': 'Add or remove what opens for work', onclick: () => pickApp() }, icon('plus')));
}
const size = (t) => (t.length < 40 ? 'l' : t.length < 75 ? 'm' : 's'); // a short step stands like a poster, a long one stays readable
const big = (label, onclick, ic) => h('button', { cls: 'btn', style: 'min-height:62px;border-radius:20px', onclick }, ic && icon(ic), label);
// Yesterday's "Where I'll start tomorrow". It counts as used once the home screen changes on a later day.
function plan() { const k = today(), d = Object.keys(S.diary).filter((x) => x < k && S.diary[x].next?.trim()).sort().pop(); return d && today(S.now.at || 0) <= d ? { day: d, at: S.diary[d].at, text: S.diary[d].next.trim().replace(/\s*\n\s*/g, ', ') } : null; }
const when = (k) => { const n = Math.round((date(today()) - date(k)) / 864e5); return n < 1 ? 'today' : n < 2 ? 'yesterday' : n < 7 ? `on ${fmt(k, { weekday: 'long' })}` : `on ${fmt(k, { day: 'numeric', month: 'long' })}`; };
// Where this step was left: the last app, and the last commit if it was made in the same hour.
function spot(c) {
  const s = Object.values(S.sessions).filter((x) => (c.id && x.step === c.id || x.title === c.title) && x.min).sort((a, b) => b.at - a.at)[0]; if (!s || Date.now() - s.at < 6e5) return null;
  const g = Model.commits(S, s.day).findLast((x) => x.t && x.t < s.at + 3e5 && x.t > s.at - 36e5);
  return `You stopped ${when(s.day)}${/^(|Other apps|Savepoint)$/.test(s.app || '') ? '' : ` in ${s.app}`}${g ? `, last commit “${g.m}”` : ''}`;
}
// Nothing is picked: the big title is the question itself, and the answer becomes the next step.
function ask() {
  const goals = kids(null).filter(Model.active), g = goals.find((x) => x.id === S.now.goal) || goals[0], [d, n] = g ? progress(g.id) : [0, 0], p = plan(), open_ = Model.next(S, null);
  const put = () => { const t = $('#do').value.trim(); if (!t) return $('#do').focus(); $('#do').value = ''; choose(g ? { id: addNode(g.id, t) } : { title: t }); return true; };
  return [
    g && h('button', { cls: 'goal', onclick: () => { goalId = g.id; go('goals'); } }, ring(share(g.id)), g.t),
    h('textarea', { cls: 'plain do', id: 'do', rows: 1, 'data-keep': true, 'aria-label': 'Next step', placeholder: !g ? 'What matters most today?' : n ? 'What comes next?' : 'What’s the first step?', onkeydown: enter(() => { if (put()) render(); }) }, p?.text || ''),
    p && h('p', { cls: 'spot' }, `Your plan from ${when(p.day).replace('on ', '')}`),
    h('div', { cls: 'row' }, h('button', { cls: 'btn go', onclick: () => { if (put()) startWork(); } }, icon('play'), 'Start working'),
      n > 0 && d === n && big('Goal reached', () => { goalId = g.id; go('goals'); reach(g.id); }, 'flag'), open_ && big('Pick a step', pickStep), !g && big('Open goals', () => go('goals'))),
  ];
}
function viewToday() {
  if (run) { const c = current(); return h('div', { cls: 'today' }, h('div'), h('div'), h('section', { cls: 'quest' },
    h('div', { cls: 'clock', role: 'timer' }, clock()), h('h1', {}, c?.title || 'Just working'), h('p', {}, c?.first || c?.goal?.t || ''),
    h('div', { cls: 'row' }, h('button', { cls: 'btn go', style: 'padding:0 28px 0 22px', onclick: stepDone }, icon('check'), 'Step done'), big('Finish', stopWork),
      h('button', { cls: 'btn sq', style: 'height:62px;width:62px;border-radius:20px', title: 'Campfire sound', 'aria-label': 'Campfire sound', 'aria-pressed': String(Fire.on), onclick: toggleSound }, icon(Fire.on ? 'volume-2' : 'volume-x'))))); }
  const c = current(), hr = new Date().getHours(), k = today(), days = streak(), kept = Model.later(S).length, { started } = Model.practice(S);
  const hi = hr < 5 || hr >= 23 ? 'Hi' : hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  const p = c && plan(), mine = !p || c.first && p.at < S.now.at, left = c && !stopped && spot(c);
  const card = (small, text, label, fn) => h('div', { cls: 'note g' }, h('small', {}, small), h('p', {}, text), h('button', { onclick: fn }, label));
  const step = c ? [
    c.goal && h('button', { cls: 'goal', onclick: () => { goalId = c.goal.id; go('goals'); } }, ring(share(c.goal.id)), c.goal.t),
    h('h1', { cls: size(c.title), title: c.title.length > 110 ? c.title : null }, c.title),
    h('div', { cls: 'first' }, h('label', { for: 'first' }, stopped ? 'Next time I’ll start by' : 'I’ll start by'), h('input', { type: 'text', cls: 'plain', id: 'first', value: mine ? c.first : p.text, placeholder: stopped ? 'a few words for later' : 'doing the smallest thing', oninput: (e) => setFirst(e.target.value), onchange: (e) => setFirst(e.target.value.trim()), onkeydown: enter((e) => e.target.blur()) })),
    (left || !mine) && h('p', { cls: 'spot' }, [!mine && `Your plan from ${when(p.day).replace('on ', '')}`, left].filter(Boolean).join('. ')),
    h('div', { cls: 'row' },
      h('button', { cls: 'btn go', onclick: startWork }, icon('play'), 'Start working'),
      big('Done', stepDone, 'check'), big('Another step', pickStep)),
  ] : ask();
  return h('div', { cls: 'today' },
    h('header', {}, h('p', { cls: 'hello' }, S.profile.name ? `${hi}, ${S.profile.name}` : hi, h('span', {}, cap(fmt(k, { weekday: 'long', day: 'numeric', month: 'long' }))), !info.quickUsed && info.hotkey && h('span', { cls: 'hint' }, keys(info.hotkey), ' to jot something down from any app')),
      h('div', { cls: 'side' }, h('div', { cls: 'row', style: 'justify-content:flex-end' }, h('div', { cls: 'pill g', id: 'live' }), days > 1 && h('div', { cls: 'pill g' }, icon('flame'), `${days} ${plural(days, 'day', 'days')} in a row`)),
        h('div', { cls: 'row', style: 'justify-content:flex-end' }, kept > 0 && h('button', { cls: 'pill g', onclick: laterSheet }, icon('bookmark'), `${kept} for later`), h('div', { id: 'fresh' })))),
    started && practice(),
    !started ? askHours() : (hr >= 20 || hr < 4) && !entry(k).next?.trim() ? card('The day is almost over', 'Where will you start tomorrow?', 'Write in the diary', () => { day = null; go('diary'); })
      : !info.autostart && !localStorage.getItem('autoAsked') ? card('So you don’t have to click anything', 'Open when your computer starts?', 'Yes, open by itself', async () => { localStorage.setItem('autoAsked', '1'); info.autostart = await api.setAutostart(true); render(); toast(info.autostart ? 'Done. You can turn it off in Settings' : 'It didn’t turn on. Try again in Settings'); }) : h('div'),
    h('div', { cls: 'base' }, h('section', { cls: 'quest' }, step), bench()));
}

// ——— practice ———
// Hours the person writes down. They stay apart from the tracked time, which can't tell their work from an agent's.
const typed = (el, max) => { const n = Math.round(+el.value.replace(',', '.')); if (el.value.trim() && n >= 0 && n <= max) return n; el.value = ''; el.focus(); return null; };
const putTime = (id, patch) => { S.practice[id] = Model.edit(S.practice[id], patch); save(); };
function practice(was) {
  const p = Model.practice(S), road = 'M6 58C70 60 84 44 128 45S196 34 232 27S286 14 314 13', num = h('b'), rest = h('span');
  const log = () => { const n = typed($('#min'), 1440); if (!n) return; const id = crypto.randomUUID(); putTime(id, { min: n, day: today(), ord: Date.now() }); redo(p); const { level } = Model.practice(S); toast(level > p.level ? `Level ${level}. Well done` : `Logged ${span(n)} of practice`, () => { putTime(id, { del: true }); }); };
  const redo = (from) => { $('.prac').replaceWith(practice(from)); $('#min').focus(); };
  const show = (min) => { num.textContent = Math.floor(min / 60).toLocaleString('en-GB'); rest.textContent = min % 60 ? `h ${min % 60} min of practice` : 'hours of practice'; }, walk = (part) => el.style.setProperty('--p', part);
  const el = h('section', { cls: 'prac', 'aria-label': 'Practice' },
    h('button', { cls: 'sum', title: 'All entries', onclick: practiceSheet }, num, rest),
    svg(`<path class="trail" d="${road}"/><g class="gone"><path class="walk" pathLength="100" d="${road}"/><path class="dot" pathLength="100" d="${road}"/><path class="dot in" pathLength="100" d="${road}"/></g><g class="flag" transform="translate(311 -13) scale(1.1)">${ICONS.flag}</g>`, '0 -14 340 78', 'road'),
    h('p', {}, h('b', {}, `Level ${p.level}`), h('span', {}, `${(p.level + 1) * 100} h`)),
    h('div', { cls: 'pill g' }, h('input', { cls: 'plain', id: 'min', 'data-keep': true, inputmode: 'numeric', maxlength: 4, autocomplete: 'off', placeholder: 'minutes', 'aria-label': 'Minutes of practice', onkeydown: enter(log) }), h('button', { onclick: log }, icon('plus'), 'Log')));
  show(p.min); walk(p.part);
  if (was && !scene.still) { // the number climbs to its new value
    const t0 = performance.now(), up = p.level > was.level; walk(up ? 0 : was.part); requestAnimationFrame(() => requestAnimationFrame(() => walk(p.part)));
    (function count(now) { const k = Math.min(1, Math.max(0, (now - t0) / 900)); show(Math.round(was.min + (p.min - was.min) * (1 - (1 - k) ** 4))); if (k < 1) requestAnimationFrame(count); })(t0);
  }
  return el;
}
const askHours = () => {
  const put = () => { const n = typed($('#had'), 99999); if (n == null) return; if (!Model.practice(S).started) putTime('start', { min: n * 60, ord: 0, del: false }); render(); $('.prac').replaceWith(practice({ ...Model.practice(S), min: 0, part: 0 })); };
  return h('div', { cls: 'note g' }, h('small', {}, 'Practice hours'), h('p', {}, 'How many do you already have?'), h('div', { cls: 'had' }, h('input', { cls: 'box', id: 'had', 'data-keep': true, inputmode: 'numeric', maxlength: 5, autocomplete: 'off', placeholder: '0', 'aria-label': 'Hours of practice you already have', onkeydown: enter(put) }), h('span', {}, 'hours'), h('button', { onclick: put }, 'Start counting')));
};
function practiceSheet() {
  const p = Model.practice(S), sum = h('p', { cls: 'soft' }), count = () => { const n = Model.practice(S); sum.textContent = `${span(n.min)}, level ${n.level}. You write these down yourself, work time is counted apart.`; };
  const row = (r) => {
    const name = r.id === 'start' ? 'Before Savepoint' : cap(when(r.day).replace('on ', '')), el = h('li', { cls: 'line' }, h('span', {}, name), h('b', {}, span(r.min)), h('button', { title: 'Delete', 'aria-label': `Delete: ${name}, ${span(r.min)}`, onclick: () => {
      putTime(r.id, { del: true }); count(); el.replaceChildren(h('span', { cls: 'soft' }, 'Deleted'), h('button', { cls: 'undo', onclick: () => { putTime(r.id, { del: false }); count(); const again = row(r); el.replaceWith(again); again.querySelector('button').focus(); } }, 'Undo')); el.lastChild.focus();
    } }, icon('trash-2')));
    return el;
  };
  count(); open(h('h2', { style: 'margin-bottom:10px' }, 'Practice'), sum, h('ul', { cls: 'later' }, p.list.map(row)));
}

// What is happening right now: updates by itself, without redrawing the screen
const keys = (k) => k.replace('Control', 'Ctrl').replace('Command', 'Cmd').split('+').flatMap((x) => [h('kbd', {}, x), ' ']);
function live() {
  const el = $('#live'), w = info.work || {}; if (!el) return;
  const m = Math.floor((w.today || 0) / 60); el.hidden = !m && !w.active;
  el.classList.toggle('hot', !!w.active); el.replaceChildren(h('i'), [m && `${span(m)} today`, w.active && w.app && !/^(Other apps|Savepoint)$/.test(w.app) && (m ? `now in ${w.app}` : w.app)].filter(Boolean).join(', ') || 'Working');
}
// News is one quiet line: nothing on the home screen moves next to the Start button.
function fresh() {
  const el = $('#fresh'); if (!el || !feed?.items.length) return;
  el.replaceChildren(h('button', { cls: 'pill g fresh', onclick: openNews }, h('span', {}, 'What’s new'), h('b', {}, feed.items[0].title)));
}

// ——— news ———
const ago = (t) => { const m = Math.max(0, (Date.now() - t) / 6e4); return m < 60 ? 'just now' : m < 1440 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} ${plural(Math.floor(m / 1440), 'day', 'days')} ago`; };
const thumb = (n) => h('div', { cls: `thumb ${n.kind === 'hn' ? 'hn' : n.kind === 'github' ? 'gh' : ''}` }, n.img ? h('img', { src: n.img, alt: '' }) : h('div', {}, h('b', {}, n.note), h('small', {}, n.kind === 'hn' ? 'points' : 'stars')));
function drawNews(busy) {
  const link = (label, url) => h('button', { cls: 'btn sm', onclick: () => api.openLink(url) }, label);
  drawer.replaceChildren(h('header', {}, h('h2', {}, 'What’s new'), h('button', { cls: busy ? 'spin' : '', 'aria-label': 'Refresh', onclick: () => loadNews(true) }, icon('refresh-cw')), h('button', { 'aria-label': 'Close', onclick: closeNews }, icon('x'))),
    h('div', { cls: 'items' }, feed?.items.length ? feed.items.map((n) => h('button', { cls: 'item', onclick: () => api.openLink(n.url) },
      thumb(n),
      h('div', {}, h('strong', {}, n.title), h('span', {}, `${n.from}, ${ago(n.at)}`)))) : h('p', { cls: 'soft', style: 'padding:10px' }, busy ? 'Picking five fresh things from YouTube, GitHub and Hacker News.' : 'No internet connection. Try refreshing later.')),
    h('footer', {}, h('p', {}, 'Five is enough'), link('Open X', 'https://x.com/home'), link('YouTube', 'https://www.youtube.com/feed/subscriptions')));
}
async function loadNews(force) { drawNews(true); try { feed = await api.news(force); } catch { feed ||= { items: [] }; } drawNews(false); fresh(); }
function openNews() { drawer.classList.add('on'); drawer.inert = false; loadNews(false).then(() => drawer.querySelector('[aria-label=Close]').focus()); }
function closeNews() { drawer.classList.remove('on'); drawer.inert = true; }

// ——— goals ———
const len = route.slice(1).map((q, i) => Math.hypot(q[0] - route[i][0], (q[1] - route[i][1]) * .6)), full = len.reduce((a, b) => a + b, 0);
function along(f) { let l = f * full; for (let i = 0; i < len.length; i++) { if (l <= len[i]) { const t = len[i] ? l / len[i] : 0; return [route[i][0] + (route[i + 1][0] - route[i][0]) * t, route[i][1] + (route[i + 1][1] - route[i][1]) * t]; } l -= len[i]; } return route.at(-1); }
function mountain(g) {
  const el = h('div', { cls: 'mount' }), W = view.clientWidth, H = view.clientHeight, AR = 2400 / 1438, w = Math.max(W, H * AR), hh = w / AR, x0 = (W - w) * .86, y0 = (H - hh) * .25;
  const pic = h('canvas', { 'aria-hidden': 'true', style: `left:${x0}px;top:${y0}px;width:${w}px;height:${hh}px` }); ready(() => paint(pic, w, hh, [0, 0, 2400, 1437], [0, 0, w, hh])); el.append(pic);
  if (!g) return el;
  const at = (f) => { const [x, y] = along(f); return [x0 + x * w, y0 + y * hh]; }, line = (a, b) => Array.from({ length: 60 }, (_, i) => at(a + (b - a) * i / 59).map((v) => v.toFixed(1)).join(',')).join(' ');
  const list = kids(g.id).map((n) => ({ ...n, ok: kids(n.id).length ? share(n.id) === 1 : !!n.done })).sort((a, b) => b.ok - a.ok || a.ord - b.ord);
  const pos = (i) => .07 + .80 * (list.length > 1 ? i / (list.length - 1) : .4), ok = list.filter((n) => n.ok).length, cur = current(), top = cur?.id && S.nodes[cur.id] ? (() => { let id = cur.id; while (S.nodes[id].p && S.nodes[id].p !== g.id) id = S.nodes[id].p; return id; })() : null;
  const here = list.findIndex((n) => n.id === top && !n.ok), ahead = list.findIndex((n, i) => !n.ok && i > here), p = g.done ? 1 : ok ? pos(ok - 1) : 0;
  el.append(svg(`<polyline class="trail" points="${line(0, 1)}"/>${p ? `<polyline class="walk" pathLength="1" points="${line(0, p)}"/>` : ''}`, `0 0 ${W} ${H}`, ''));
  list.forEach((n, i) => {
    const [x, y] = at(pos(i)), now = n.id === top && !n.ok, far = !now && i !== ahead; // the picture speaks: only this step and the next one are named, the rest on hover
    el.append(h('button', { cls: `camp${n.ok ? ' done' : ''}${now ? ' now' : ''}${far ? ' mute' : ''}`, style: `left:${x}px;top:${y}px;animation-delay:${.15 + i * .06}s`, tabindex: -1, onclick: () => { const sub = leaves(n.id).find((l) => !l.done); if (!n.ok) main(sub ? sub.id : n.id); } }, h('i', {}, n.ok && icon('check')), h('span', {}, n.t)));
  });
  const [tx, ty] = at(1); el.style.setProperty('--tx', `${tx}px`); el.style.setProperty('--ty', `${ty}px`); el.append(h('div', { cls: `top${g.done ? ' won' : ''}`, style: `left:${tx}px;top:${ty}px` }, icon('flag')));
  return el;
}
function main(id) { // a step of a goal that was put off brings the goal back to work
  const g = Model.rootOf(S, id), on = Model.active(g); if (!on) touch(g.id, { done: false, doneAt: null, state: 'now' });
  const undo = choose({ id }); render(); toast('This step is now on your home screen', () => { undo(); if (!on) touch(g.id, { done: !!g.done, doneAt: g.doneAt || null, state: g.state }); });
}
// A name is saved while it is typed. If the field is left empty, the old name comes back.
const naming = (n, then) => ({
  oninput: (e) => { const t = e.target.value.trim(); if (t) touch(n.id, { t }); },
  onchange: (e) => { const t = e.target.value.trim(); if (t) n.t = t; else { e.target.value = n.t; touch(n.id, { t: n.t }); } then(n.t); }, onkeydown: enter((e) => e.target.blur()),
});
function steps(parent, depth) {
  const cur = current()?.id;
  return h('ul', { cls: 'steps' }, kids(parent).map((n) => {
    const sub = kids(n.id), [d, all] = progress(n.id), done = sub.length ? d === all : !!n.done;
    return h('li', {}, h('div', { cls: `step${done ? ' done' : ''}${cur === n.id && !done ? ' main' : ''}` },
      h('input', { type: 'checkbox', checked: done, disabled: sub.length > 0, 'aria-label': `Done: ${n.t}`, onchange: (e) => { const undo = complete(n.id, e.target.checked); render(); if (S.nodes[n.id].done) toast(`Done: ${n.t}`, undo); } }),
      h('textarea', { cls: 'plain', rows: 1, 'data-id': n.id, 'aria-label': 'Step', ...naming(n, redrawMount) }, n.t),
      sub.length > 0 && h('span', { cls: 'cnt' }, `${d} of ${all}`),
      h('span', { cls: 'acts' },
        !done && !sub.length && h('button', { title: 'Make it the main step', 'aria-label': 'Make it the main step', onclick: () => main(n.id) }, icon('flame')),
        depth < 2 && h('button', { title: 'Break into parts', 'aria-label': 'Break into parts', onclick: () => { const id = addNode(n.id, 'New part'); render(); edit(id); } }, icon('list-plus')),
        h('button', { title: 'Delete', 'aria-label': 'Delete', onclick: () => remove(n.id) }, icon('trash-2')))),
      sub.length > 0 && steps(n.id, depth + 1));
  }));
}
function edit(id) { const t = view.querySelector(`[data-id="${id}"]`); t?.focus(); t?.select(); }
function remove(id) {
  const t = S.nodes[id].t;
  touch(id, { del: true });
  if (goalId === id) goalId = null;
  render(); toast(`Deleted: ${t}`, () => touch(id, { del: false }));
}
// Only the picture changes: the panel keeps the focus, the text and the click in progress.
const redrawMount = () => { const g = S.nodes[goalId]; view.classList.remove('in'); $('.mount')?.replaceWith(mountain(g && { id: goalId, ...g })); };
function setGoal(id, v) { touch(id, { done: v === 'done', doneAt: v === 'done' ? Date.now() : null, state: v === 'later' ? 'later' : 'now' }); render(); }
function reach(id) { setGoal(id, 'done'); $('.mount').classList.add('summit'); }
const rank = (g) => (g.done ? 2 : g.state === 'later' ? 1 : 0);
function viewGoals() {
  const goals = kids(null).sort((a, b) => rank(a) - rank(b) || a.ord - b.ord);
  if (!goals.some((g) => g.id === goalId)) goalId = (current()?.goal || goals[0])?.id;
  const g = goals.find((x) => x.id === goalId);
  const create = () => { goalId = addNode(null, 'New goal'); render(); const t = $('.title'); t.focus(); t.select(); };
  const status = g && (g.done ? 'done' : g.state || 'now');
  const set = (v) => { if (v === 'done' && v !== status) reach(g.id); else if (v !== status) setGoal(g.id, v); };
  return [mountain(g), h('div', { cls: 'goals' },
    h('div', { cls: 'peaks' }, goals.length > 0 && h('div', { cls: 'tabs', onwheel: (e) => { e.currentTarget.scrollLeft += e.deltaY; } }, goals.map((x) => h('button', { cls: 'tab', 'aria-pressed': String(x.id === goalId), onclick: () => { goalId = x.id; swap(); } }, ring(share(x.id)), h('span', {}, x.t)))), h('button', { cls: 'tab add', title: 'New goal', 'aria-label': 'New goal', onclick: create }, icon('plus')), h('button', { cls: 'tab ask', onclick: () => askClaude('plan') }, icon('sparkles'), 'Plan with Claude')),
    h('section', { cls: 'panel g' }, !g ? [h('h2', {}, 'Which peak is yours?'), h('p', { cls: 'why' }, 'Start with the one goal that matters most right now.'), h('div', { cls: 'row' }, h('button', { cls: 'btn', onclick: create }, icon('plus'), 'Set a goal'), h('button', { cls: 'btn', onclick: () => askClaude('plan') }, icon('sparkles'), 'Plan with Claude'))] : [
      h('textarea', { cls: 'plain title', rows: 1, 'aria-label': 'Goal name', ...naming(g, (t) => { $('.tab[aria-pressed=true] span').textContent = t; }) }, g.t),
      h('textarea', { cls: 'plain why', rows: 1, id: 'why', 'aria-label': 'Why I want this', placeholder: 'Why do I want this? It helps when motivation runs out', oninput: (e) => touch(g.id, { why: e.target.value }), onchange: (e) => touch(g.id, { why: e.target.value.trim() }) }, g.why || ''),
      h('div', { cls: 'seg' }, [['now', 'Now'], ['later', 'Later'], ['done', 'Reached']].map(([v, t]) => h('button', { 'aria-pressed': String(status === v), onclick: () => set(v) }, t))),
      h('div', { cls: 'scroll' }, steps(g.id, 0)),
      h('div', { cls: 'addrow' }, icon('plus'), h('input', { type: 'text', cls: 'plain', id: 'new', 'data-keep': true, placeholder: 'Add a step', 'aria-label': 'Add a step', onkeydown: enter((e) => { const t = e.target.value.trim(); if (!t) return; e.target.value = ''; addNode(g.id, t); render(); $('.scroll').scrollTop = 1e6; $('#new').focus(); }) }), h('button', { cls: 'link', title: 'Work on this goal with Claude', 'aria-label': 'Work on this goal with Claude', onclick: () => askClaude('goal', g.t) }, icon('sparkles')), h('button', { cls: 'link', title: 'Delete goal', 'aria-label': 'Delete goal', onclick: () => remove(g.id) }, icon('trash-2')))]))];
}

// ——— diary ———
function facts(k) {
  const apps = worked([k], byApp).slice(0, 3).map(([a, m]) => `${a} ${span(m)}`), done = alive().filter((n) => n.p && n.done && n.doneAt && today(n.doneAt) === k), git = Model.commits(S, k);
  const repos = [...new Set(git.map((g) => g.r))];
  return [apps.length && ['flame', apps.join(', ')], ...done.slice(0, 3).map((n) => ['check', n.t]), git.length && ['list-plus', `${git.length} ${plural(git.length, 'commit', 'commits')} in ${repos.slice(0, 2).join(' and ')}`]].filter(Boolean);
}
function viewDiary() {
  const now = today(), k = page = day || now, e = entry(k), auto = facts(k);
  month ||= k.slice(0, 7);
  const [y, m] = month.split('-').map(Number), shift = (n) => { month = key(new Date(y, m - 1 + n, 1)).slice(0, 7); render(); };
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7, count = new Date(y, m, 0).getDate();
  const pick = (d) => { save(true); day = d === now ? null : d; month = d.slice(0, 7); render(); };
  const saved = h('span', { id: 'saved' }, filled(e) ? 'Saved' : '');
  const field = (f, label, ph, cls) => [h('label', { for: 'f-' + f }, label), h('textarea', { id: 'f-' + f, cls, placeholder: ph, spellcheck: 'false', oninput: (ev) => setDay(k, { [f]: ev.target.value }) }, e[f] || '')];
  const res = h('div', { cls: 'found' });
  const find = () => {
    const q = query.trim().toLowerCase();
    res.replaceChildren(...(!q ? [] : Object.keys(S.diary).sort().reverse().flatMap((d) => { const hit = ['did', 'good', 'bad', 'next'].map((f) => S.diary[d][f] || '').find((t) => t.toLowerCase().includes(q)); return hit ? [h('button', { onclick: () => pick(d) }, fmt(d, { day: 'numeric', month: 'long', ...(d.slice(0, 4) !== now.slice(0, 4) && { year: 'numeric' }) }), h('span', {}, hit))] : []; }).slice(0, 100)));
    if (q && !res.children.length) res.append(h('p', { cls: 'soft' }, 'Nothing found'));
  };
  find();
  return [h('div', { cls: 'desk' },
    h('article', { cls: 'sheet l' }, h('header', {}, h('button', { 'aria-label': 'Previous day', onclick: () => pick(back(k, 1)) }, icon('chevron-left')), h('h2', {}, fmt(k, { day: 'numeric', month: 'long' })), h('button', { 'aria-label': 'Next day', disabled: k >= now, onclick: () => pick(back(k, -1)) }, icon('chevron-right'))),
      field('did', 'What I did', 'In your own words, one line is enough'), auto.length > 0 && [h('label', {}, 'Logged by itself'), h('ul', { cls: 'auto' }, auto.map(([i, t]) => h('li', {}, icon(i), h('span', {}, t))))], h('div', { cls: 'meta' }, h('span', {}, cap(fmt(k, { weekday: 'long' }))), saved)),
    h('article', { cls: 'sheet r' }, field('good', 'What went well', 'What made you happy'), field('bad', 'What went badly', 'What got in the way and why'), field('next', 'Where I’ll start tomorrow', 'One clear step', 'short'))),
  h('aside', { cls: 'cal g' }, h('div', { cls: 'month' }, h('button', { 'aria-label': 'Previous month', onclick: () => shift(-1) }, icon('chevron-left')), cap(new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })), h('button', { 'aria-label': 'Next month', onclick: () => shift(1) }, icon('chevron-right'))),
    h('div', { cls: 'days' }, ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => h('span', {}, d)), Array.from({ length: lead }, () => h('i')),
      Array.from({ length: count }, (_, i) => { const d = `${month}-${pad(i + 1)}`; return h('button', { cls: `${filled(S.diary[d]) ? 'has ' : ''}${d === now ? 'now' : ''}`, 'aria-pressed': String(d === k), disabled: d > now, onclick: () => pick(d) }, i + 1); })),
    h('input', { cls: 'box', type: 'search', placeholder: 'Search your entries', 'aria-label': 'Search your entries', value: query, oninput: (ev) => { query = ev.target.value; find(); } }), res)];
}

// ——— path ———
// The year as a mountain range: every seven days are a height, a reached goal is a flag, the right edge is today.
function weeks() {
  const sum = Object.fromEntries(worked(null, (s) => s.day));
  return Array.from({ length: 52 }, (_, w) => { const d = Array.from({ length: 7 }, (_, i) => back(today(), (51 - w) * 7 + 6 - i)); return { from: d[0], to: d[6], min: d.reduce((n, x) => n + (sum[x] || 0), 0), notes: d.filter((x) => filled(S.diary[x])).length }; });
}
const rock = new Image(); rock.src = 'art/peak.webp';
const TINT = { // picture, light above, light below, mist at the foot
  night: ['brightness(.80) contrast(1.12)', '24,120,130,.66', '30,110,128,.58', '12,32,40'], morning: ['brightness(1.14)', '226,150,128,.46', '176,128,150,.34', '58,48,62'],
  day: ['brightness(1.3) contrast(1.04)', '80,140,190,.42', '70,124,176,.36', '34,58,80'], evening: ['brightness(1.10) contrast(1.06)', '240,140,84,.50', '150,70,124,.44', '46,26,48'],
};
// The one mountain of the app, painted once in the light of the hour.
const mood = () => TINT[document.documentElement.dataset.mood] || TINT.night;
function paint(cv, W, H, src, dst, line) {
  const [filter, top, low] = mood(), k = Math.min(devicePixelRatio || 1, 2), g = cv.getContext('2d'); cv.width = W * k; cv.height = H * k; g.scale(k, k);
  if (line) { g.beginPath(); g.moveTo(0, H); line.forEach((y, x) => g.lineTo(x, y)); g.lineTo(W, H); g.clip(); }
  g.filter = filter; g.drawImage(rock, ...src, ...dst); g.filter = 'none';
  const p = g.createLinearGradient(0, 0, 0, H); p.addColorStop(0, `rgba(${top})`); p.addColorStop(1, `rgba(${low})`); g.globalCompositeOperation = 'color'; g.fillStyle = p; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over';
  return g;
}
const ready = (fn) => { if (rock.complete && rock.naturalWidth) fn(); else rock.decode().then(fn, () => {}); };
function range(cv, line, W, H) {
  const mist = mood()[3], g = paint(cv, W, H, [560, 560, 1840, 877], [0, H * .12, W, W * .477], line), p = g.createLinearGradient(0, H * .34, 0, H);
  p.addColorStop(0, `rgba(${mist},0)`); p.addColorStop(.62, `rgba(${mist},.72)`); p.addColorStop(1, `rgb(${mist})`); g.fillStyle = p; g.fillRect(0, 0, W, H);
}
function year() {
  const W = Math.round(view.clientWidth), H = Math.round(Math.min(view.clientHeight * .60, 660)), list = weeks(), max = Math.max(600, ...list.map((w) => w.min)), end = W - 92, start = 0;
  const hill = (i) => { let a = 0, n = 0; for (const [j, k] of [[0, 3], [-1, 1.6], [1, 1.6], [-2, .5], [2, .5]]) { const w = list[i + j]; if (w) { a += w.min * k; n += k; } } return a / n / max; };
  const px = (i) => start + (end - start) * i / 51, rnd = (n) => { const v = Math.sin(n * 127.1 + 11) * 43758.5; return v - Math.floor(v) - .5; };
  const pts = list.map((_, i) => [px(i), H * (.70 - .06 * (rnd(i) + .5) - .52 * hill(i) ** .85)]); pts.push([W + 60, pts[51][1] + H * .10]);
  // broken rock between the weeks, the weeks themselves keep their exact height
  const line = new Float32Array(W); for (let i = 0; i < pts.length - 1; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[i + 1]; for (let x = Math.max(0, Math.ceil(x0)); x <= Math.min(W - 1, x1); x++) { const t = (x - x0) / (x1 - x0), n = (f, s) => { const v = (x + s) / f, k = Math.floor(v), u = v - k; return rnd(k) * (1 - u) + rnd(k + 1) * u; }; line[x] = y0 + (y1 - y0) * t + (n(9, 3) * 9 + n(3.4, 40) * 4) * Math.sin(Math.PI * t); } }
  const cv = h('canvas', { 'aria-hidden': 'true' }); ready(() => range(cv, line, W, H));
  const at = (d) => { const i = 51 - (date(today()) - date(d)) / 864e5 / 7, x = Math.max(24, Math.min(end, px(i))); return [x, line[Math.round(x)]]; };
  const first = list.findIndex((w) => w.min || w.notes), path = []; for (let x = first < 0 ? W : Math.round(px(first)); x <= end; x += 3) path.push(`${x},${line[x].toFixed(1)}`);
  const flags = kids(null).filter((g) => g.done && g.doneAt && today(g.doneAt) > list[0].from).sort((a, b) => a.doneAt - b.doneAt).map((g, i) => { const [x, y] = at(today(g.doneAt)); return h('button', { cls: `peak${x > W * .6 ? ' left' : ''}`, style: `left:${x}px;top:${y}px;height:${i % 2 ? 128 : 84}px`, onclick: () => { goalId = g.id; go('goals'); } }, icon('flag'), h('span', {}, g.t)); });
  const seen = new Set(), months = list.flatMap((w, i) => { const m = w.to.slice(0, 7); if (seen.has(m) || +w.to.slice(8) > 7) return []; seen.add(m); return px(i) > 104 && px(i) < end - 20 ? [h('i', { style: `left:${px(i)}px` }, date(w.to).toLocaleDateString('en-GB', { month: 'short' }))] : []; });
  const tip = h('div', { cls: 'tip', hidden: true }, h('b'), h('span')), el = h('div', { cls: 'year', style: `height:${H}px`, role: 'img', 'aria-label': 'Work over the year, week by week' }, cv,
    svg(`<polyline class="walk" pathLength="1" points="${path.join(' ')}"/>`, `0 0 ${W} ${H}`, ''), h('div', { cls: 'months' }, months), flags, h('div', { cls: 'here', style: `left:${end}px;top:${line[end]}px` }), tip);
  el.addEventListener('pointermove', (e) => { const i = Math.round((e.offsetX - start) / (end - start) * 51), w = e.target === cv && list[i]; tip.hidden = !w; if (!w) return; tip.style.cssText = `left:${Math.min(W - 130, Math.max(210, px(i)))}px;top:${line[Math.round(px(i))]}px`; tip.firstChild.textContent = w.min ? span(w.min) : 'No work logged'; tip.lastChild.textContent = `${fmt(w.from, { day: 'numeric', month: 'short' })} to ${fmt(w.to, { day: 'numeric', month: 'short' })}`; });
  el.addEventListener('pointerleave', () => { tip.hidden = true; });
  return el;
}
function viewPath() {
  const days = Array.from({ length: 7 }, (_, i) => back(today(), i)), week = minutes(days), n = streak();
  const steps_ = alive().filter((x) => x.done && x.p && !kids(x.id).length).length, hours = Math.round(minutes() / 60);
  const goals = kids(null), past = goals.filter((g) => g.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)), act = goals.filter((g) => !g.done && g.state !== 'later'), later = goals.filter((g) => !g.done && g.state === 'later');
  const rows = (l) => h('div', { cls: 'go-list' }, l.map((g) => { const nx = leaves(g.id).find((x) => !x.done), [d, c] = progress(g.id); return h('button', { onclick: () => { goalId = g.id; go('goals'); } }, ring(share(g.id)), h('span', {}, h('b', {}, g.t), h('span', {}, c ? `${d} of ${c}${nx ? `, next: ${nx.t}` : ''}` : 'No steps yet'))); }));
  // Older records know only the title of the step, newer ones the step itself.
  const titled = {}; for (const x of alive()) if (x.p) titled[x.t] = x.id;
  const apps = worked(days, byApp).slice(0, 5), byGoal = worked(days, (s) => Model.rootOf(S, S.nodes[s.step] ? s.step : titled[s.title])?.t || 'Everything else').slice(0, 5);
  const mix = (l) => h('div', { cls: 'mix' }, l.map(([a, m]) => h('div', { style: `flex-grow:${m}` }, h('i'), h('b', {}, a), h('span', {}, span(m)))));
  const words = (f, title, none) => { const l = days.filter((d) => entry(d)[f]?.trim()).slice(0, 3); return h('div', {}, h('h2', {}, title), l.length ? h('ul', { cls: 'said' }, l.map((d) => h('li', {}, entry(d)[f].trim(), h('span', {}, fmt(d, { weekday: 'long' }))))) : h('p', { cls: 'soft' }, none)); };
  const looks = [['74%', '16%', '330%'], ['38%', '30%', '280%'], ['96%', '44%', '340%'], ['58%', '6%', '240%']];
  const facts_ = [week && `${span(week)} in the last seven days`, n > 1 && `${n} days in a row`, steps_ && `${steps_} ${plural(steps_, 'step', 'steps')} done`].filter(Boolean);
  return h('div', { cls: 'path' },
    h('header', {}, h('div', {}, h('h1', {}, hours ? `${hours.toLocaleString('en-GB')} ${plural(hours, 'hour', 'hours')} on the way` : 'The way starts here'), h('p', {}, facts_.length ? facts_.join(', ') : 'Every hour you work raises this line.')), claudeBtn('Review my week with Claude', 'week')),
    year(),
    h('div', { cls: 'camp-ground' },
      apps.length > 0 && h('section', { cls: 'wide' }, h('h2', {}, 'Where the week went'), byGoal.length > 1 && mix(byGoal), mix(apps)),
      h('section', { cls: 'wide two-up' }, words('good', 'Good things this week', 'Everything good from your diary will gather here.'), words('bad', 'What got in the way', 'If something keeps getting in your way, you’ll see it here.')),
      past.length > 0 && h('section', { cls: 'wide' }, h('h2', {}, 'Peaks reached'), h('div', { cls: 'won' }, past.map((g, i) => h('button', { cls: 'medal', style: `--x:${looks[i % 4][0]};--y:${looks[i % 4][1]};--z:${looks[i % 4][2]}`, onclick: () => { goalId = g.id; go('goals'); } }, icon('flag'), h('h3', {}, g.t), h('small', {}, [g.doneAt && cap(new Date(g.doneAt).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })), `${progress(g.id)[0]} steps`].filter(Boolean).join(', ')))))),
      (act.length > 0 || later.length > 0) && h('section', { cls: 'wide two-up' }, act.length > 0 && h('div', {}, h('h2', {}, 'Climbing now'), rows(act)), later.length > 0 && h('div', {}, h('h2', {}, 'Ahead'), rows(later)))));
}

// ——— Claude ———
const linked = () => info.claude?.on && info.claude.at;
async function askClaude(kind, title) {
  if (!linked()) return claudeSheet(kind, title);
  if (saveTimer) save(true); sheet.close();
  try { await api.claudeAsk({ kind, title }); toast('Opening Claude. Press Enter there to start'); } catch { toast('Claude didn’t open. Start it and try again'); }
}
const claudeBtn = (label, kind, title) => h('button', { cls: 'btn sm', onclick: () => askClaude(kind, title) }, icon('sparkles'), label);
let waiting = null; // what to open once Claude connects
function claudeSheet(kind = 'plan', title = '', found) {
  waiting = { kind, title, found };
  const ok = linked(), missing = found === 'missing';
  const row = (n, state, head, text, ...acts) => h('li', { cls: state }, h('i', {}, state === 'ok' ? icon('check') : n), h('div', {}, h('b', {}, head), h('p', {}, text), acts.length > 0 && h('div', { cls: 'row' }, acts)));
  open(h('h2', { style: 'margin-bottom:10px' }, 'Plan your goals with Claude'),
    h('p', { cls: 'soft' }, 'Claude will ask you a few questions, break your goals into steps and write them here. It runs in your own Claude app, under your account.'),
    h('ol', { cls: 'how' },
      row(1, ok ? 'ok' : 'on', 'Add Savepoint to Claude', ok ? 'The extension is installed.' : missing ? 'The Claude app isn’t on this computer. Install it, sign in and come back here.' : found === 'folder' ? 'The folder with savepoint.mcpb is open. Drag the file into the Claude window and press Install.' : 'Claude will show what the extension can do. Press Install.',
        !ok && missing && h('button', { cls: 'btn sm', onclick: () => api.openLink('https://claude.com/download') }, 'Download Claude'),
        !ok && h('button', { cls: `btn sm${missing ? '' : ' hot'}`, onclick: async () => claudeSheet(kind, title, await api.claudeConnect()) }, missing ? 'Already installed' : 'Open in Claude')),
      row(2, ok ? 'ok' : found && !missing ? 'on wait' : '', ok ? 'Claude is connected' : 'Wait for the connection', ok ? 'It can see your goals and add to them.' : 'This will change by itself once Claude connects.'),
      row(3, ok ? 'on' : '', 'Start the conversation', 'The first message will already be written, just press Enter.', ok && h('button', { cls: 'btn sm hot', onclick: () => { sheet.close(); askClaude(kind, title); } }, icon('sparkles'), kind === 'plan' ? 'Plan my path' : 'Open Claude'))),
    h('p', { cls: 'soft', style: 'font-size:14px' }, 'When you ask it to, Claude reads your goals, diary, time per app and commit messages. Anything it writes can be undone right away.'));
}
let told = null;
sheet.addEventListener('close', () => { waiting = null; tell(); });
const tell = () => { if (told && document.hasFocus() && !sheet.open) { toast(told, async () => { told = await api.claudeUndo(); tell(); }); told = null; } };
addEventListener('focus', tell);
api.onClaude((c) => {
  const first = !linked(); info.claude = { on: true, at: c.at };
  if (c.say) { told = c.say; tell(); }
  if (first && waiting) claudeSheet(waiting.kind, waiting.title); else if (first) render();
});

// ——— sign-in and settings ———
let attempt = 0;
async function signIn(btn, err) {
  const mine = ++attempt; err.textContent = '';
  try {
    if (!info.googleReady) {
      if (!(await api.pickClient())) return;
      info.googleReady = true; btn.lastChild.textContent = 'Sign in with Google';
      return void (err.textContent = 'File connected. You can sign in now.');
    }
    btn.lastChild.textContent = 'Waiting for you in the browser'; err.textContent = 'The sign-in page is open in your browser. Pick an account and come back here. Closed it? Press the button again.';
    apply(await api.signIn()); sheet.close(); swap();
  } catch (e) { if (mine === attempt) { err.textContent = e.message; btn.lastChild.textContent = info.googleReady ? 'Sign in with Google' : 'Set up Google sign-in'; } }
}
const googleBtn = () => { const err = h('p', { cls: 'err', role: 'alert' }), b = h('button', { cls: 'btn gbtn', onclick: () => signIn(b, err) }, G(), info.googleReady ? 'Sign in with Google' : 'Set up Google sign-in'); return [b, err]; };
function viewWelcome() {
  const err = h('p', { cls: 'err', role: 'alert' });
  return h('div', { cls: 'hi' }, h('h1', {}, 'Savepoint'), h('p', {}, 'Open it and see right away where you left off, why it matters and what comes next.'),
    h('div', { cls: 'stack' }, googleBtn(), h('button', { cls: 'btn', style: 'min-height:54px', onclick: async () => { apply(await api.startLocal()); swap(); } }, 'Start without an account')),
    h('button', { cls: 'link', onclick: () => load(err) }, 'I have a data file'), err);
}
async function load(err) {
  try {
    const r = await api.importData(); if (!r) return; if (r.same) return void (err.textContent = 'Nothing new in this file.');
    apply(r); sheet.close(); swap(); toast(r.back.length ? 'Data loaded, deleted items are back' : 'Data loaded', r.back.length ? () => r.back.forEach((id) => touch(id, { del: true })) : null);
  } catch (e) { err.textContent = e.message; }
}
function viewSetup() {
  const f = (id, label, ph, value = '') => h('label', { for: id }, label, h('input', { cls: 'box', id, 'data-keep': true, placeholder: ph, value, required: true }));
  return h('div', { cls: 'hi' }, h('h1', { style: 'font-size:clamp(44px,5vw,76px)' }, 'Let’s light the fire'), h('p', { style: 'margin:16px 0 26px' }, 'One goal and one step are enough.'),
    info.user && info.sync?.status === 'error' && h('div', { cls: 'stack' }, h('p', { cls: 'err', style: 'margin:0' }, 'Your goals may already be in Google Drive, but it didn’t answer.'), h('button', { cls: 'btn sm', onclick: () => api.syncNow() }, 'Try again')),
    h('form', { cls: 'g', onsubmit: (e) => { e.preventDefault(); const v = (id) => $('#' + id).value.trim(), miss = ['n', 'g', 's'].find((id) => !v(id)); if (miss) { $('#' + miss).value = ''; return e.target.reportValidity(); } rename(v('n')); goalId = addNode(null, v('g')); choose({ id: addNode(goalId, v('s')) }); save(true); swap(); } },
      f('n', 'What’s your name', 'Name', S.profile.name), f('g', 'What do you want to achieve', 'For example: find my first job'), f('s', 'What’s the first step', 'For example: update my CV'), h('button', { cls: 'btn go', style: 'padding:0 30px;margin-top:4px' }, 'Start')),
    h('button', { cls: 'btn', style: 'margin-top:14px', onclick: () => askClaude('plan') }, icon('sparkles'), 'Or plan your goals with Claude'));
}
function rename(name) { S.profile = { ...S.profile, name, at: Model.tick(S.profile) }; save(); }
// One window to add and remove: a click turns an app on or off, the chosen ones come first.
async function pickApp(back) {
  const note = (t) => h('p', { cls: 'soft', style: 'grid-column:1/-1;padding:8px' }, t), same = (a) => (l) => l.target === a.target || l.name === a.name, on = (a) => tools().some(same(a)), goal = goalNow();
  const grid = h('div', { cls: 'apps' }, note('Listing your apps.')), sum = h('p', { cls: 'soft' }), shown = new Map();
  let all = [], ready_ = false, kept;
  const count = () => { const n = tools().length; sum.textContent = n ? `${n} ${plural(n, 'opens', 'open')} when you start working` : 'Nothing opens yet'; };
  const toggle = (a) => { putTools(on(a) ? tools().filter((l) => !same(a)(l)) : [...tools(), { name: a.name, target: a.target }]); count(); };
  // The common set, or a set of this goal's own. Switching back and forth loses nothing.
  const scope = h('div', { cls: 'seg two-seg' }, [['For every goal', false], [goal && `Only ${S.nodes[goal].t}`, true]].map(([t, mine]) => h('button', { 'aria-pressed': String(!!own() === mine), onclick: (e) => {
    if (!!own() === mine) return; if (mine) putTools(kept || [...info.launch], goal); else { kept = info.places[goal]; putTools(null, goal); }
    for (const b of scope.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); sort(); draw();
  } }, h('span', {}, t))));
  const add = (a) => { // two files of the same name are told apart by their folder
    if (tools().some((l) => l.name === a.name && l.target !== a.target)) a = { ...a, name: `${a.name} (${a.target.split(/[\\/]/).filter(Boolean).at(-2) || a.target})` };
    if (!on(a)) toggle(a); all = [a, ...all.filter((x) => !same(a)(x))]; search.value = ''; draw(); };
  const eye = new IntersectionObserver(async (seen) => {
    const l = seen.filter((e) => e.isIntersecting).map((e) => e.target); l.forEach((b) => eye.unobserve(b)); if (!l.length) return;
    await needIcons(l.map((b) => shown.get(b))); for (const b of l) b.firstChild.replaceWith(face(shown.get(b)));
  }, { root: grid, rootMargin: '240px' });
  const draw = () => {
    const q = search.value.trim().toLowerCase(), l = all.filter((a) => a.name.toLowerCase().includes(q)), url = q && site(search.value.trim());
    eye.disconnect(); shown.clear(); if (url && (!l.length || /^https?:|\//.test(q))) l.unshift(url);
    grid.replaceChildren(...l.map((a) => { const b = h('button', { title: a.name, 'aria-pressed': String(on(a)), onclick: () => { if (a === url) return add(a); toggle(a); b.setAttribute('aria-pressed', String(on(a))); } }, face(a), h('span', {}, a.name)); shown.set(b, a); eye.observe(b); return b; }));
    if (!l.length) grid.replaceChildren(note(ready_ ? 'No such app. Add a file or a folder, or paste a link.' : 'Listing your apps.')); count();
  };
  const search = h('input', { cls: 'box', type: 'search', placeholder: 'Find an app or paste a link, then Enter', 'aria-label': 'Find an app', oninput: draw, onkeydown: enter(() => { if (search.value.trim()) grid.querySelector('button')?.click(); }) });
  const choice = (label, folder) => h('button', { cls: 'btn', onclick: async () => { const p = await api.pickProgram(folder); if (p) add(asTool(p)); } }, label);
  open(h('h2', {}, 'What to open for work'), goal && scope, h('div', { cls: 'two' }, search, choice('File'), choice('Folder', true)), grid,
    h('footer', { cls: 'foot' }, sum, h('button', { cls: 'btn sm hot', onclick: () => (back ? back() : sheet.close()) }, 'Done')));
  let found = [];
  const sort = () => { const mine = tools().map((l) => found.find((a) => a.target === l.target) || l); all = [...mine, ...found.filter((a) => !mine.some(same(a)))]; };
  search.focus(); count(); found = await api.programs(); ready_ = true; sort(); draw();
}
const site = (t) => { const u = t.match(/^(?:https?:\/\/)?((?:[\p{L}\p{N}_-]+\.)+[\p{L}\p{N}-]{2,}(?::\d+)?(?:[/?#]\S*)?)$/u)?.[1]; return u && { name: u.replace(/^www\./i, '').replace(/\/$/, '').slice(0, 60), target: 'https://' + u }; };
const asTool = (target) => ({ name: target.split(/[\\/]/).filter(Boolean).pop().replace(/\.(exe|lnk|bat|url|app)$/i, ''), target });
// A file, a folder or a link dropped on the window opens for work from now on.
addEventListener('dragover', (e) => { if (info.account && !sheet.open) e.preventDefault(); });
addEventListener('drop', (e) => {
  e.preventDefault(); if (!info.account || sheet.open) return;
  const list = [...e.dataTransfer.files].map((f) => api.pathOf(f)).filter(Boolean).map(asTool), url = !list.length && site(e.dataTransfer.getData('text/uri-list').split(/\s/)[0]); if (url) list.push(url);
  const fresh_ = list.filter((a) => !tools().some((l) => l.target === a.target)); if (!fresh_.length) return;
  const goal = own(); putTools([...tools(), ...fresh_], goal); if (tab === 'today' && !run) $('.bench')?.replaceWith(bench());
  toast(`Opens for work now: ${fresh_.map((a) => a.name).join(', ')}`, () => putTools(tools().filter((l) => !fresh_.some((a) => a.target === l.target)), goal));
});
const flag = (label, on, fn) => h('label', { cls: 'check', style: 'margin:0;min-height:44px' }, h('input', { type: 'checkbox', checked: on, onchange: async (e) => { e.target.checked = await fn(e.target.checked); } }), label);
const syncText = () => ({ off: '', busy: 'Saving to Google Drive', ok: 'Saved in your Google Drive', error: info.sync?.error })[info.sync?.status] || '';
function settings() {
  const err = h('p', { cls: 'err', role: 'alert' });
  const list = tools(), lines = list.map((l, i) => h('div', { cls: 'line' }, face(l), h('span', { title: l.target }, l.name), h('button', { 'aria-label': `Remove ${l.name}`, onclick: async () => { await putTools(tools().filter((_, j) => j !== i)); settings(); } }, icon('x'))));
  needIcons(list).then((got) => { if (got) list.forEach((l, i) => lines[i].firstChild.replaceWith(face(l))); });
  const bad = h('p', { cls: 'err', role: 'alert' }), ch = h('input', { cls: 'box', placeholder: '@channel or link, then Enter', 'aria-label': 'Add a YouTube channel', onkeydown: enter(async (e) => { const el = e.target; el.disabled = true; try { info.channels = await api.addChannel(el.value); settings(); } catch (x) { bad.textContent = x.message; el.disabled = false; el.focus(); } }) });
  open(h('h2', {}, 'Settings'),
    h('section', { cls: 'set' }, h('h3', {}, info.user ? info.user.email : 'No account'),
      h('label', { cls: 'line', style: 'margin:6px 0' }, 'Your name', h('input', { cls: 'box', style: 'flex:1', value: S.profile.name || '', onchange: (e) => rename(e.target.value.trim()) })),
      h('p', { id: 'sync' }, info.user ? syncText() : 'Your notes are only on this computer. With a Google account they are saved in your Drive and open on your other computers.'),
      info.user ? h('div', { cls: 'row' }, h('button', { cls: 'btn sm', onclick: () => api.syncNow() }, 'Sync now'), h('button', { cls: 'btn sm', onclick: async () => { save(true); try { apply(await api.signOut()); } catch (e) { sheet.close(); return toast(e.message); } sheet.close(); swap(); } }, 'Sign out')) : googleBtn()),
    h('section', { cls: 'set' }, h('h3', {}, 'Claude'),
      h('p', {}, linked() ? `Connected, last visit: ${ago(info.claude.at)}.` : 'It asks you questions, puts together goals and steps and writes them here.'),
      h('div', { cls: 'row' }, claudeBtn(linked() ? 'Plan goals' : 'Connect Claude', 'plan'), info.claude?.on && h('button', { cls: 'btn sm', onclick: async () => { await api.claudeOff(); info.claude = { on: false, at: 0 }; settings(); } }, 'Disconnect'))),
    h('section', { cls: 'set' }, h('h3', {}, 'What to open when you start working'), h('p', {}, own() ? `Only for ${S.nodes[own()].t}.` : 'Apps, files, folders and links. You can also drop them on the window.'),
      lines,
      h('button', { cls: 'btn sm', style: 'margin-top:8px', onclick: () => pickApp(settings) }, icon('plus'), 'Add or remove')),
    h('section', { cls: 'set' }, h('h3', {}, 'YouTube in What’s new'), h('p', {}, 'The best finds from GitHub and Hacker News go there too.'),
      info.channels.map((c) => h('div', { cls: 'line' }, h('span', { cls: 'ph' }, c.name[0].toUpperCase()), h('span', {}, c.name), h('button', { 'aria-label': `Remove ${c.name}`, onclick: async () => { info.channels = await api.removeChannel(c.id); settings(); } }, icon('x')))), h('div', { style: 'margin-top:8px' }, ch), bad),
    h('section', { cls: 'set' }, h('h3', { style: 'margin-bottom:10px' }, 'By itself, no buttons'),
      flag('Open Savepoint by itself at the start of the day', info.autostart, async (v) => (info.autostart = await api.setAutostart(v))),
      flag('And open work apps right away', info.autorun, async (v) => { await api.setOption({ name: 'autorun', value: v }); return (info.autorun = v); }),
      flag('Show the step and time on top of windows, and remind me of it once if I drift away', info.islandOn, async (v) => { await api.setOption({ name: 'island', value: v }); return (info.islandOn = v); }),
      info.hotkey && h('p', { style: 'margin:12px 0 0' }, 'Quick note from any app: ', keys(info.hotkey))),
    h('section', { cls: 'set', style: 'padding-bottom:0' }, h('h3', { style: 'margin-bottom:12px' }, 'My data'), h('div', { cls: 'row' }, h('button', { cls: 'btn sm', onclick: async (e) => { const b = e.currentTarget; save(true); if (await api.exportData()) b.textContent = 'Saved'; } }, 'Download a copy'), h('button', { cls: 'btn sm', onclick: () => load(err) }, 'Load from a file'))), err);
}

// ——— shell ———
const TABS = [['today', 'flame', 'Today'], ['goals', 'mountain-snow', 'Goals'], ['diary', 'book-open', 'Diary'], ['path', 'route', 'Path']];
// Smooth transition between screens
function swap() { render(); void view.offsetWidth; view.classList.add('in'); }
function go(t) { if (saveTimer) save(true); closeNews(); document.querySelectorAll('.burn').forEach((x) => x.remove()); stopped = false; tab = t; if (t === 'diary') { day = null; month = null; } swap(); view.scrollTop = 0; }
let drafts = {}; // text that was not sent yet, by screen
function render() {
  if (sheet.open) return;
  view.classList.remove('in'); stale = false; // the entrance plays only when the screen changes
  const inside = !!info.account, setup = inside && !run && !S.now.at && !Object.values(S.nodes).some((n) => n.p !== 'later'), bare = !inside || setup;
  const v = bare ? 'welcome' : run ? 'focus' : tab, place = () => (v === 'goals' ? v + goalId : v), same = drawn === place(), top = same && $('.scroll')?.scrollTop;
  drafts[drawn] = [...view.querySelectorAll('[data-keep]')].filter((x) => x.value).map((x) => [x.id, x.value]);
  const a = document.activeElement, spot_ = same && view.contains(a) && a.matches(':is(button,[type=checkbox]):focus-visible') ? [...view.querySelectorAll(a.tagName)].indexOf(a) : -1;
  document.body.dataset.v = v;
  scene.on = v !== 'goals' && v !== 'diary'; scene.level = run ? 1.9 : 1; stars();
  rail.hidden = bare;
  rail.replaceChildren(...TABS.map(([id, i, t]) => h('button', { 'aria-current': tab === id ? 'page' : null, 'aria-label': t, onclick: () => go(id) }, icon(i), h('span', {}, t))), h('button', { 'aria-label': 'Settings', onclick: settings }, icon('settings-2'), h('span', {}, 'Settings')));
  view.replaceChildren(...[!inside ? viewWelcome() : setup ? viewSetup() : run ? viewToday() : { today: viewToday, goals: viewGoals, diary: viewDiary, path: viewPath }[tab]()].flat());
  live(); fresh();
  if (top) { const s = $('.scroll'); if (s) s.scrollTop = top; }
  for (const [id, text] of drafts[place()] || []) { const x = document.getElementById(id); if (x) x.value = text; }
  if (spot_ >= 0) view.querySelectorAll(a.tagName)[spot_]?.focus({ preventScroll: true }); // the keyboard stays where it was
  drawn = place(); $('.tab[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function apply(snap) {
  if (info.account && !snap.account) { tab = 'today'; query = ''; drafts = {}; view.replaceChildren(); run = null; localStorage.removeItem('run'); Fire.stop(); } // the next person starts clean
  info = snap; info.places ||= {}; S = snap.state; $('#toast').classList.remove('on'); if (!feed && info.account) setTimeout(() => news(), 50); goalId = day = month = null;
}
const typing = () => /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName);

api.onWork((w) => {
  if (!info.launch) return; // the data is still loading
  if (run) { const t = Date.now(), gap = t - run.seen; if (gap > 15e3 || !w.active) run.start += gap; run.seen = t; keep(); }
  info.work = w; info.quickUsed ||= w.quickUsed; Object.assign(S.sessions, w.sessions); live();
  if (w.launch?.length && !info.launch.length) { info.launch = w.launch; if (tab === 'today' && !run) $('.bench')?.replaceWith(bench()); } // the first run has just found the apps
});
api.onSync((s) => {
  if (s.expired && !info.sync?.expired) toast(s.error);
  info.sync = s; const p = $('#sync'); if (p && info.user) p.textContent = syncText(); if (document.body.dataset.v === 'welcome' && s.status === 'error' && !typing()) render();
});
// Another computer, the quick line or Claude changed the data. Text being typed stays, the new part is added to it.
// A button under the finger is not swapped for a new one either: the click would be lost.
const held = () => !!$(':active'), settle = () => { if (stale && !typing() && !held()) render(); };
addEventListener('focusout', () => setTimeout(settle, 200)); for (const n of ['pointerup', 'pointercancel', 'keyup']) addEventListener(n, () => setTimeout(settle));
api.onState((next) => {
  const was = current()?.title; S = mergeState(next, S);
  if (!held() && (!typing() || tab === 'today' && current()?.title !== was)) return render();
  stale = true; if (tab === 'diary') for (const el of view.querySelectorAll('[id^=f-]')) {
    const v = entry(page)[el.id.slice(2)] || '', add = v.endsWith(el.value) ? v.length - el.value.length : 0, at = [el.selectionStart + add, el.selectionEnd + add]; if (v !== el.value) { el.value = v; el.setSelectionRange(...at); }
  }
});
// A new day or a new light redraws the screen, but not under the person's hands. Coming back on a new day turns the page even if the cursor was left in the diary.
let shown = today(), sized, hour;
function turnPage(back) {
  const light = document.documentElement.dataset.mood, next = today() !== shown; if (!next && light === hour || typing() && !(back && next)) return;
  shown = today(); hour = light; if (next && !day) month = null; if (typing()) document.activeElement.blur(); render();
}
setInterval(turnPage, 60_000); addEventListener('focus', () => turnPage(true));
api.onMorning(() => { shown = today(); stopped = false; if (!run && info.account) { document.activeElement?.blur(); sheet.close(); go('today'); } });
addEventListener('resize', () => { clearTimeout(sized); sized = setTimeout(() => { if (run) return; if (tab === 'goals') redrawMount(); else if (tab === 'path') render(); }, 120); });
for (const n of ['focus', 'blur']) addEventListener(n, () => document.body.classList.toggle('away', !document.hasFocus()));
addEventListener('beforeunload', () => { if (saveTimer) save(true); });
addEventListener('keydown', (e) => {
  if (e.repeat && e.key === 'Enter' && e.target.tagName === 'BUTTON') e.preventDefault(); // a held key presses once
  if (e.key === 'Escape' && drawer.classList.contains('on')) closeNews();
  if ((MAC ? e.metaKey : e.ctrlKey) && '1234'.includes(e.key) && document.body.dataset.v !== 'welcome' && !run && !sheet.open) go(TABS[e.key - 1][0]);
});
if (run) run.seen ||= run.start; if (run && !(run.start && elapsed() < 12 * 3600e3)) { run = null; localStorage.removeItem('run'); }
const news = () => { if (info.account) api.news(false).then((f) => { feed = f; fresh(); }, () => {}); };
setInterval(news, 30 * 60_000);
api.init().then((snap) => { apply(snap); if (run) { api.focus(true); if (localStorage.getItem('sound') === '1') Fire.start(); } swap(); news(); });
}
