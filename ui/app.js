{
const $ = (s) => document.querySelector(s), MAC = navigator.platform.startsWith('Mac');
const view = $('#view'), sheet = $('#sheet'), rail = $('#rail'), drawer = $('#news');
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
let S = empty(), info = {}, tab = 'today', goalId = null, day = null, month = null, query = '', feed = null, page = null, stopped = false, stale = false, drawn = '';
const fold = {}; // groups of goals in the sidebar
let run = JSON.parse(localStorage.getItem('run') || 'null');
const icons = {}; // app icons: path -> image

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
const setDay = (k, patch) => { S.diary[k] = Model.edit(S.diary[k], patch); save(); };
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
// In a list sheet the arrows walk from the field through the choices, as in a command palette.
sheet.addEventListener('keydown', (e) => {
  if (!/^Arrow(Up|Down)$/.test(e.key)) return; const l = [...sheet.querySelectorAll('input.box, .pick button, .apps button')], i = l.indexOf(document.activeElement); if (i < 0 || l.length < 2) return;
  e.preventDefault(); l[Math.min(l.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))].focus();
});
const enter = (fn) => (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); fn(e); } };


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
  const list = Model.later(S);
  open(h('h2', {}, 'For later'), h('p', { cls: 'soft' }, list.length ? 'What you wrote down while working.' : ['Nothing here yet. ', info.hotkey ? [keys(info.hotkey), ' and Enter keeps a thought from any app.'] : '']), h('ul', { cls: 'later' }, list.map(row)));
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
// A finished step is struck through and lifts away, then the next one rises in its place.
function burn() {
  const h1 = $('.quest h1'), stage = $('#stage'); if (!h1 || still) return;
  const o = stage.getBoundingClientRect(), b = h1.getBoundingClientRect(), cs = getComputedStyle(h1), ms = 560;
  const ghost = h1.cloneNode(true); ghost.classList.add('burn'); ghost.setAttribute('aria-hidden', 'true');
  ghost.style.cssText = `left:${b.left - o.left}px;top:${b.top - o.top}px;width:${b.width}px;font-size:${cs.fontSize};letter-spacing:${cs.letterSpacing};line-height:${cs.lineHeight};font-weight:${cs.fontWeight}`;
  stage.append(ghost); setTimeout(() => ghost.remove(), ms + 400);
  view.style.setProperty('--burn', `${ms}ms`); view.classList.remove('next'); void view.offsetWidth; view.classList.add('next'); setTimeout(() => view.classList.remove('next'), ms + 1200);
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
  if (!list.length) return h('div', { cls: 'bench' }, h('button', { cls: 'btn sm ghost', onclick: () => pickApp() }, icon('plus'), 'Choose what opens when you start'));
  return h('div', { cls: 'bench', role: 'group', 'aria-label': 'Work apps' },
    h('span', { cls: 'lbl' }, goal ? 'Opens for this goal' : 'Opens when you start'),
    list.map((l, i) => h('div', { cls: 'slot' }, buttons[i],
      h('button', { cls: 'off', title: 'Remove', 'aria-label': `Remove ${l.name}`, onclick: () => { putTools(tools().filter((x) => x !== l), goal); render(); toast(`Removed: ${l.name}`, () => putTools(tools().toSpliced(i, 0, l), goal)); } }, icon('x')))),
    h('button', { cls: 'app add', 'data-t': list.length ? 'Add or remove' : 'What to open for work', 'aria-label': 'Add or remove what opens for work', onclick: () => pickApp() }, icon('plus')));
}
const size = (t) => (t.length < 40 ? 'l' : t.length < 75 ? 'm' : 's'); // a short step stands large, a long one stays readable
const big = (label, onclick, ic) => h('button', { cls: 'btn lg', onclick }, ic && icon(ic), label);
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
    h('div', { cls: 'row' }, h('button', { cls: 'btn go lg', onclick: () => { if (put()) startWork(); } }, icon('play'), 'Start working'),
      n > 0 && d === n && big('Goal reached', () => { goalId = g.id; go('goals'); reach(g.id); }, 'flag'), open_ && big('Pick a step', pickStep), !g && big('Open goals', () => go('goals'))),
  ];
}
// Every screen has the same top line: where you are, and what can be done here.
const frame = (title, sub, acts, ...body) => [h('header', { cls: 'top' }, h('h2', {}, title, sub && h('span', { id: 'crumb' }, sub)), h('div', { cls: 'acts' }, acts)), ...body];
function viewToday() {
  if (run) { const c = current(); return h('div', { cls: 'focus' }, h('section', { cls: 'quest' },
    h('p', { cls: 'rec' }, h('i'), 'Working', c?.goal && h('span', {}, c.goal.t)),
    h('div', { cls: 'clock', role: 'timer' }, clock()), h('h1', {}, c?.title || 'Just working'), h('p', { cls: 'first' }, c?.first || ''),
    h('div', { cls: 'row' }, h('button', { cls: 'btn go lg', onclick: stepDone }, icon('check'), 'Step done'), big('Finish', stopWork),
      h('button', { cls: 'btn lg sq', title: 'Campfire sound', 'aria-label': 'Campfire sound', 'aria-pressed': String(Fire.on), onclick: toggleSound }, icon(Fire.on ? 'volume-2' : 'volume-x'))))); }
  const c = current(), hr = new Date().getHours(), k = today(), days = streak(), { started } = Model.practice(S);
  const hi = hr < 5 || hr >= 23 ? 'Hi' : hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  const p = c && plan(), mine = !p || c.first && p.at < S.now.at, left = c && !stopped && spot(c);
  const note = (text, label, fn) => h('div', { cls: 'note' }, h('p', {}, text), h('button', { onclick: fn }, label));
  const step = c ? [
    c.goal && h('button', { cls: 'goal', title: S.nodes[c.goal.id]?.why || null, onclick: () => { goalId = c.goal.id; go('goals'); } }, ring(share(c.goal.id)), h('b', {}, c.goal.t), S.nodes[c.goal.id]?.why?.trim() && h('span', {}, S.nodes[c.goal.id].why.trim())),
    h('h1', { cls: size(c.title), title: c.title.length > 110 ? c.title : null }, c.title),
    h('div', { cls: 'first' }, h('label', { for: 'first' }, stopped ? 'Next time I’ll start by' : 'I’ll start by'), h('input', { type: 'text', cls: 'plain', id: 'first', value: mine ? c.first : p.text, placeholder: stopped ? 'a few words for later' : 'doing the smallest thing', oninput: (e) => setFirst(e.target.value), onchange: (e) => setFirst(e.target.value.trim()), onkeydown: enter((e) => e.target.blur()) })),
    (left || !mine) && h('p', { cls: 'spot' }, [!mine && `Your plan from ${when(p.day).replace('on ', '')}`, left].filter(Boolean).join('. ')),
    h('div', { cls: 'row' },
      h('button', { cls: 'btn go lg', onclick: startWork }, icon('play'), 'Start working'),
      big('Done', stepDone, 'check'), big('Another step', pickStep)),
  ] : ask();
  const tip = (hr >= 20 || hr < 4) && !entry(k).next?.trim() ? note('The day is almost over. Where will you start tomorrow?', 'Write in the diary', () => { day = null; go('diary'); })
    : !info.autostart && !localStorage.getItem('autoAsked') ? note('Open Savepoint by itself when your computer starts?', 'Yes, open by itself', async () => { localStorage.setItem('autoAsked', '1'); info.autostart = await api.setAutostart(true); render(); toast(info.autostart ? 'Done. You can turn it off in Settings' : 'It didn’t turn on. Try again in Settings'); }) : null;
  const hint = !info.quickUsed && info.hotkey && h('p', { cls: 'hint' }, keys(info.hotkey), ' jots a thought down from any app');
  return frame('Today', cap(fmt(k, { weekday: 'long', day: 'numeric', month: 'long' })), [h('p', { cls: 'hello' }, S.profile.name ? `${hi}, ${S.profile.name}` : hi)],
    h('div', { cls: 'today' },
      h('div', { cls: 'head' }, hint || h('span'), tip),
      h('section', { cls: 'quest' }, step, bench()),
      h('div', { cls: 'stats' }, started ? practice() : askHours(),
        h('section', { cls: 'stat' }, h('small', {}, 'Worked today'), h('b', { id: 'today-min' }), h('span', { id: 'today-app' })),
        h('section', { cls: 'stat' }, h('small', {}, 'Streak'), h('b', {}, days ? `${days} ${plural(days, 'day', 'days')}` : 'Not yet'), h('span', {}, days ? 'in a row' : 'Work or write today')))));
}

// ——— practice ———
// Hours the person writes down. They stay apart from the tracked time, which can't tell their work from an agent's.
const typed = (el, max) => { const n = Math.round(+el.value.replace(',', '.')); if (el.value.trim() && n >= 0 && n <= max) return n; el.value = ''; el.focus(); return null; };
const putTime = (id, patch) => { S.practice[id] = Model.edit(S.practice[id], patch); save(); };
function practice(was) {
  const p = Model.practice(S), num = h('b'), rest = h('span');
  const log = () => { const n = typed($('#min'), 1440); if (!n) return; const id = crypto.randomUUID(); putTime(id, { min: n, day: today(), ord: Date.now() }); redo(p); const { level } = Model.practice(S); toast(level > p.level ? `Level ${level}. Well done` : `Logged ${span(n)} of practice`, () => { putTime(id, { del: true }); }); };
  const redo = (from) => { $('.prac').replaceWith(practice(from)); $('#min').focus(); };
  const show = (min) => { num.textContent = Math.floor(min / 60).toLocaleString('en-GB'); rest.textContent = min % 60 ? `h ${min % 60} min` : 'hours'; }, walk = (part) => el.style.setProperty('--p', part);
  const el = h('section', { cls: 'stat prac', 'aria-label': 'Practice' },
    h('small', {}, 'Practice'),
    h('button', { cls: 'sum', title: 'All entries', onclick: practiceSheet }, num, rest),
    h('div', { cls: 'log' }, h('input', { cls: 'plain', id: 'min', 'data-keep': true, inputmode: 'numeric', maxlength: 4, autocomplete: 'off', placeholder: 'minutes', 'aria-label': 'Minutes of practice', onkeydown: enter(log) }), h('button', { 'aria-label': 'Log practice', onclick: log }, icon('plus'), 'Log')),
    h('div', { cls: 'level' }, h('i'), h('span', {}, `Level ${p.level}`), h('span', {}, `${(p.level + 1) * 100} h`)));
  show(p.min); walk(p.part);
  if (was && !still) { // the number climbs to its new value
    const t0 = performance.now(), up = p.level > was.level; walk(up ? 0 : was.part); requestAnimationFrame(() => requestAnimationFrame(() => walk(p.part)));
    (function count(now) { const k = Math.min(1, Math.max(0, (now - t0) / 900)); show(Math.round(was.min + (p.min - was.min) * (1 - (1 - k) ** 4))); if (k < 1) requestAnimationFrame(count); })(t0);
  }
  return el;
}
const askHours = () => {
  const put = () => { const n = typed($('#had'), 99999); if (n == null) return; if (!Model.practice(S).started) putTime('start', { min: n * 60, ord: 0, del: false }); render(); $('.prac').replaceWith(practice({ ...Model.practice(S), min: 0, part: 0 })); };
  return h('section', { cls: 'stat ask' }, h('small', {}, 'Practice'), h('p', {}, 'How many hours do you already have?'), h('div', { cls: 'had' }, h('input', { cls: 'box', id: 'had', 'data-keep': true, inputmode: 'numeric', maxlength: 5, autocomplete: 'off', placeholder: '0', 'aria-label': 'Hours of practice you already have', onkeydown: enter(put) }), h('span', {}, 'hours'), h('button', { cls: 'btn sm', onclick: put }, 'Start counting')));
};
function practiceSheet() {
  const p = Model.practice(S), sum = h('p', { cls: 'soft' }), count = () => { const n = Model.practice(S); sum.textContent = `${span(n.min)}, level ${n.level}. You write these down yourself, work time is counted apart.`; };
  const row = (r) => {
    const name = r.id === 'start' ? 'Before Savepoint' : cap(when(r.day).replace('on ', '')), el = h('li', { cls: 'line' }, h('span', {}, name), h('b', {}, span(r.min)), h('button', { title: 'Delete', 'aria-label': `Delete: ${name}, ${span(r.min)}`, onclick: () => {
      putTime(r.id, { del: true }); count(); el.replaceChildren(h('span', { cls: 'soft' }, 'Deleted'), h('button', { cls: 'undo', onclick: () => { putTime(r.id, { del: false }); count(); const again = row(r); el.replaceWith(again); again.querySelector('button').focus(); } }, 'Undo')); el.lastChild.focus();
    } }, icon('trash-2')));
    return el;
  };
  count(); open(h('h2', {}, 'Practice'), sum, h('ul', { cls: 'later times' }, p.list.map(row)));
}

// What is happening right now: updates by itself, without redrawing the screen
const keys = (k) => k.replace('Control', 'Ctrl').replace('Command', 'Cmd').split('+').flatMap((x) => [h('kbd', {}, x), ' ']);
function live() {
  const w = info.work || {}, m = Math.floor((w.today || 0) / 60), app = w.active && w.app && !/^(Other apps|Savepoint)$/.test(w.app) ? w.app : '', el = $('#live'), t = $('#today-min');
  if (el) { el.hidden = !m && !w.active; el.classList.toggle('hot', !!w.active); el.replaceChildren(h('i'), h('span', {}, m ? `${span(m)} today` : 'Working'), app && h('small', {}, app)); }
  if (t) { t.textContent = m ? span(m) : 'Not yet'; $('#today-app').textContent = w.active ? (app ? `Now in ${app}` : 'Working now') : m ? 'Counted by itself' : 'Counts while a work app is open'; }
}
// News waits in the sidebar: nothing on the home screen moves next to the Start button.
function fresh() { const el = $('#fresh'); if (el) el.textContent = feed?.items.length || ''; }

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
function main(id) { // a step of a goal that was put off brings the goal back to work
  const g = Model.rootOf(S, id), on = Model.active(g); if (!on) touch(g.id, { done: false, doneAt: null, state: 'now' });
  const undo = choose({ id }); render(); toast('This step is now on your home screen', () => { undo(); if (!on) touch(g.id, { done: !!g.done, doneAt: g.doneAt || null, state: g.state }); });
}
// A name is saved while it is typed. If the field is left empty, the old name comes back.
const naming = (n, then) => ({
  oninput: (e) => { const t = e.target.value.trim(); if (t) { touch(n.id, { t }); then?.(t); } },
  onchange: (e) => { const t = e.target.value.trim(); if (t) n.t = t; else { e.target.value = n.t; touch(n.id, { t: n.t }); } then?.(n.t); }, onkeydown: enter((e) => e.target.blur()),
});
function steps(parent, depth) {
  const cur = current()?.id;
  return h('ul', { cls: 'steps' }, kids(parent).map((n) => {
    const sub = kids(n.id), [d, all] = progress(n.id), done = sub.length ? d === all : !!n.done, now = cur === n.id && !done;
    return h('li', {}, h('div', { cls: `step${done ? ' done' : ''}${now ? ' main' : ''}` },
      h('input', { type: 'checkbox', checked: done, disabled: sub.length > 0, 'aria-label': `Done: ${n.t}`, onchange: (e) => { const undo = complete(n.id, e.target.checked); render(); if (S.nodes[n.id].done) toast(`Done: ${n.t}`, undo); } }),
      h('textarea', { cls: 'plain', rows: 1, 'data-id': n.id, 'aria-label': 'Step', ...naming(n) }, n.t),
      now && h('span', { cls: 'tag' }, icon('flame'), 'Main step'),
      sub.length > 0 && h('span', { cls: 'cnt' }, `${d} of ${all}`),
      h('span', { cls: 'acts' },
        !done && !sub.length && !now && h('button', { title: 'Make it the main step', 'aria-label': 'Make it the main step', onclick: () => main(n.id) }, icon('flame')),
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
function setGoal(id, v) { touch(id, { done: v === 'done', doneAt: v === 'done' ? Date.now() : null, state: v === 'later' ? 'later' : 'now' }); render(); }
function reach(id) { const g = S.nodes[id], was = { done: !!g.done, doneAt: g.doneAt || null, state: g.state || 'now' }; setGoal(id, 'done'); toast(`Goal reached: ${g.t}`, () => touch(id, was)); }
const rank = (g) => (g.done ? 2 : g.state === 'later' ? 1 : 0);
function newGoal() { goalId = addNode(null, 'New goal'); fold.later = fold.won = false; go('goals'); const t = $('.title'); t?.focus(); t?.select(); }
function viewGoals() {
  const goals = kids(null).sort((a, b) => rank(a) - rank(b) || a.ord - b.ord);
  if (!goals.some((g) => g.id === goalId)) goalId = (current()?.goal || goals[0])?.id;
  const g = goals.find((x) => x.id === goalId), claude = h('button', { cls: 'btn sm ghost', onclick: () => askClaude('plan') }, icon('sparkles'), 'Plan with Claude'), add = h('button', { cls: 'btn sm', onclick: newGoal }, icon('plus'), 'New goal');
  if (!g) return frame('Goals', '', [claude], h('div', { cls: 'empty' }, h('h1', {}, 'Which goal is yours?'), h('p', {}, 'Start with the one that matters most right now. Steps come next.'), h('div', { cls: 'row' }, h('button', { cls: 'btn go lg', onclick: newGoal }, icon('plus'), 'Set a goal'), h('button', { cls: 'btn lg', onclick: () => askClaude('plan') }, icon('sparkles'), 'Plan with Claude'))));
  const status = g.done ? 'done' : g.state || 'now', [d, n] = progress(g.id);
  const set = (v) => { if (v === 'done' && v !== status) reach(g.id); else if (v !== status) setGoal(g.id, v); };
  return frame('Goals', g.t, [claude, add], h('div', { cls: 'goal-page' },
    h('textarea', { cls: 'plain title', rows: 1, 'aria-label': 'Goal name', ...naming(g, (t) => { $('#crumb').textContent = t; const r = $(`#rail [data-k="g${g.id}"] span`); if (r) r.textContent = t; }) }, g.t),
    h('textarea', { cls: 'plain why', rows: 1, id: 'why', 'aria-label': 'Why I want this', placeholder: 'Why do I want this? It helps when motivation runs out', oninput: (e) => touch(g.id, { why: e.target.value }), onchange: (e) => touch(g.id, { why: e.target.value.trim() }) }, g.why || ''),
    h('div', { cls: 'bar' },
      h('div', { cls: 'seg', role: 'group', 'aria-label': 'Status' }, [['now', 'Now'], ['later', 'Later'], ['done', 'Reached']].map(([v, t]) => h('button', { 'aria-pressed': String(status === v), onclick: () => set(v) }, t))),
      h('div', { cls: 'prog' }, h('span', {}, n ? `${d} of ${n} ${plural(n, 'step', 'steps')}` : 'No steps yet'), h('i', { style: `--p:${n ? d / n : 0}` }))),
    h('div', { cls: 'scroll' }, steps(g.id, 0)),
    h('div', { cls: 'addrow' }, icon('plus'), h('input', { type: 'text', cls: 'plain', id: 'new', 'data-keep': true, placeholder: 'Add a step', 'aria-label': 'Add a step', onkeydown: enter((e) => { const t = e.target.value.trim(); if (!t) return; e.target.value = ''; addNode(g.id, t); render(); $('#new').focus(); $('#new').scrollIntoView({ block: 'nearest' }); }) }), h('kbd', {}, 'Enter')),
    h('div', { cls: 'foot' }, h('button', { cls: 'btn sm ghost', onclick: () => askClaude('goal', g.t) }, icon('sparkles'), 'Work on this goal with Claude'), h('button', { cls: 'btn sm ghost', onclick: () => remove(g.id) }, icon('trash-2'), 'Delete goal'))));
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
    const q = query.trim().toLowerCase().replace(/\s+/g, ' ');
    // A few whole words before the match, and the match itself marked
    const cut = (t) => { t = t.replace(/\s+/g, ' '); const i = t.toLowerCase().indexOf(q), s = i <= 20 ? 0 : t.lastIndexOf(' ', i - 16) + 1; return i < 0 ? t : [(s ? '…' : '') + t.slice(s, i), h('mark', {}, t.slice(i, i + q.length)), t.slice(i + q.length)]; };
    res.replaceChildren(...(!q ? [] : Object.keys(S.diary).sort().reverse().flatMap((d) => { const hit = ['did', 'good', 'bad', 'next'].map((f) => S.diary[d][f] || '').find((t) => t.replace(/\s+/g, ' ').toLowerCase().includes(q)); return hit ? [h('button', { onclick: () => pick(d) }, fmt(d, { day: 'numeric', month: 'long', ...(d.slice(0, 4) !== now.slice(0, 4) && { year: 'numeric' }) }), h('span', {}, cut(hit)))] : []; }).slice(0, 100)));
    if (q && !res.children.length) res.append(h('p', { cls: 'soft' }, 'Nothing found'));
  };
  // Arrows go from the search field through the results, Enter opens the first one
  const hop = (ev) => {
    const b = [...res.querySelectorAll('button')], i = b.indexOf(document.activeElement), field = res.previousElementSibling.querySelector('input');
    if (ev.key === 'Enter' && ev.target === field) b[0]?.click();
    else if (ev.key === 'ArrowDown') { ev.preventDefault(); b[i + 1]?.focus(); }
    else if (ev.key === 'ArrowUp' && i >= 0) { ev.preventDefault(); (b[i - 1] || field).focus(); }
  };
  res.addEventListener('keydown', hop);
  find();
  // A notebook spread: the day and what was done on the left page, how it went and tomorrow on the right
  return frame('Diary', k === now ? 'Today' : cap(when(k).replace('on ', '')), [k !== now && h('button', { cls: 'btn sm', onclick: () => pick(now) }, 'Today')],
  h('div', { cls: 'diary' },
    h('div', { cls: 'desk' },
      h('article', { cls: 'sheet l' }, h('header', {}, h('h1', {}, fmt(k, { day: 'numeric', month: 'long', ...(k.slice(0, 4) !== now.slice(0, 4) && { year: 'numeric' }) })),
        h('button', { 'aria-label': 'Previous day', title: 'Previous day (Alt+←)', onclick: () => pick(back(k, 1)) }, icon('chevron-left')),
        h('button', { 'aria-label': 'Next day', title: 'Next day (Alt+→)', disabled: k >= now, onclick: () => pick(back(k, -1)) }, icon('chevron-right'))),
        field('did', 'What I did', 'In your own words, one line is enough'),
        auto.length > 0 && [h('label', {}, 'Logged by itself'), h('ul', { cls: 'auto' }, auto.map(([i, t]) => h('li', {}, icon(i), h('span', {}, t))))],
        h('div', { cls: 'meta' }, h('span', {}, fmt(k, { weekday: 'long' })), saved)),
      h('article', { cls: 'sheet r' }, field('good', 'What went well', 'What made you happy'), field('bad', 'What went badly', 'What got in the way and why'), field('next', 'Where I’ll start tomorrow', 'One clear step', 'short'))),
    h('aside', { cls: 'cal' }, h('div', { cls: 'month' }, h('button', { 'aria-label': 'Previous month', onclick: () => shift(-1) }, icon('chevron-left')), h('b', {}, cap(new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }))), h('button', { 'aria-label': 'Next month', onclick: () => shift(1) }, icon('chevron-right'))),
      h('div', { cls: 'days' }, ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => h('span', {}, d)), Array.from({ length: lead }, () => h('i')),
        Array.from({ length: count }, (_, i) => { const d = `${month}-${pad(i + 1)}`; return h('button', { cls: `${filled(S.diary[d]) ? 'has ' : ''}${d === now ? 'now' : ''}`, 'aria-pressed': String(d === k), 'aria-label': fmt(d, { day: 'numeric', month: 'long' }), disabled: d > now, onclick: () => pick(d) }, i + 1); })),
      h('div', { cls: 'search' }, icon('search'), h('input', { cls: 'plain', type: 'search', placeholder: 'Search your entries', 'aria-label': 'Search your entries', value: query, oninput: (ev) => { query = ev.target.value; find(); }, onkeydown: hop })), res)));
}

// ——— path ———
// A year in 52 bars, one for every seven days. The right edge is this week, a reached goal is a flag over its week.
function weeks() {
  const sum = Object.fromEntries(worked(null, (s) => s.day));
  return Array.from({ length: 52 }, (_, w) => { const d = Array.from({ length: 7 }, (_, i) => back(today(), (51 - w) * 7 + 6 - i)); return { from: d[0], to: d[6], min: d.reduce((n, x) => n + (sum[x] || 0), 0), notes: d.filter((x) => filled(S.diary[x])).length }; });
}
function year() {
  const list = weeks(), most = Math.max(300, ...list.map((w) => w.min)) / 60, unit = [1, 2, 5, 10, 20, 50].find((x) => most / x <= 4) || 100, max = Math.ceil(most / unit) * unit * 60;
  const short = (d) => fmt(d, { day: 'numeric', month: 'short' }), ago = (t) => 51 - Math.floor((date(today()) - date(today(t))) / 864e5 / 7);
  const flags = kids(null).filter((g) => g.done && g.doneAt && ago(g.doneAt) >= 0 && ago(g.doneAt) <= 51).sort((a, b) => a.doneAt - b.doneAt).map((g) => { const i = ago(g.doneAt); return h('button', { cls: `flag${i > 38 ? ' left' : ''}`, style: `--i:${i};--h:${list[i].min / max}`, onclick: () => { goalId = g.id; go('goals'); } }, icon('flag'), h('span', {}, g.t)); });
  const seen = new Set(), months = list.flatMap((w, i) => { const m = w.to.slice(0, 7); if (seen.has(m) || +w.to.slice(8) > 7 || i > 48) return []; seen.add(m); return [h('span', { style: `grid-column:${i + 1}/span 4` }, date(w.to).toLocaleDateString('en-GB', { month: 'short' }))]; });
  const tip = h('div', { cls: 'tip', hidden: true }, h('b'), h('span'));
  let at = 51; // the week the arrow keys are on
  const show = (bar, plot) => { const i = bar?.dataset?.i, w = list[i]; tip.hidden = !w; if (!w) return; const b = bar.getBoundingClientRect(), o = plot.getBoundingClientRect(); tip.style.cssText = `left:${Math.min(o.width - 90, Math.max(90, b.left - o.left + b.width / 2))}px;bottom:${o.bottom - b.top + 10}px`; tip.firstChild.textContent = w.min ? span(w.min) : 'No work logged'; tip.lastChild.textContent = `${short(w.from)} to ${short(w.to)}${w.notes ? `, ${w.notes} ${plural(w.notes, 'note', 'notes')}` : ''}`; };
  const hover = (e) => show(e.target, e.currentTarget);
  // Left and right walk the weeks when the chart has the keyboard
  const key = (e) => { const d = { ArrowLeft: -1, ArrowRight: 1, Home: -99, End: 99 }[e.key]; if (!d) return; e.preventDefault(); at = Math.min(51, Math.max(0, at + d)); const bars = e.currentTarget.querySelector('.bars'); bars.querySelector('.on')?.classList.remove('on'); bars.children[at].classList.add('on'); show(bars.children[at], e.currentTarget); };
  const leave = (e) => { tip.hidden = true; e.currentTarget.querySelector('.bars .on')?.classList.remove('on'); };
  return h('div', { cls: 'chart' },
    h('div', { cls: 'plot', role: 'group', tabindex: 0, 'aria-label': 'Hours of work per week over the last year. Left and right arrows go through the weeks.', onpointermove: hover, onpointerleave: () => { tip.hidden = true; }, onkeydown: key, onfocus: (e) => { if (e.currentTarget.matches(':focus-visible')) key({ key: 'End', preventDefault() {}, currentTarget: e.currentTarget }); }, onblur: leave },
      Array.from({ length: max / 60 / unit + 1 }, (_, n) => h('div', { cls: 'grid', style: `--y:${n * unit * 60 / max}` }, h('span', {}, n ? `${n * unit} h` : '0'))),
      h('div', { cls: 'bars' }, list.map((w, i) => h('i', { 'data-i': i, cls: `${i === 51 ? 'now' : ''}${w.min ? '' : ' zero'}`, style: `--h:${w.min / max}` }))),
      h('div', { cls: 'flags' }, flags), tip),
    h('div', { cls: 'months' }, months));
}
function viewPath() {
  const days = Array.from({ length: 7 }, (_, i) => back(today(), i)), week = minutes(days), n = streak();
  const steps_ = alive().filter((x) => x.done && x.p && !kids(x.id).length).length, hours = Math.round(minutes() / 60);
  const goals = kids(null), past = goals.filter((g) => g.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)), act = goals.filter((g) => !g.done && g.state !== 'later'), later = goals.filter((g) => !g.done && g.state === 'later');
  const open_ = (g) => () => { goalId = g.id; go('goals'); };
  const rows = (l) => h('div', { cls: 'go-list' }, l.map((g) => { const nx = leaves(g.id).find((x) => !x.done), [d, c] = progress(g.id); return h('button', { onclick: open_(g) }, ring(share(g.id)), h('span', {}, h('b', {}, g.t), h('span', {}, c ? `${d} of ${c}${nx ? `, next: ${nx.t}` : ''}` : 'No steps yet'))); }));
  // Older records know only the title of the step, newer ones the step itself.
  const titled = {}; for (const x of alive()) if (x.p) titled[x.t] = x.id;
  const apps = worked(days, byApp).slice(0, 5), byGoal = worked(days, (s) => Model.rootOf(S, S.nodes[s.step] ? s.step : titled[s.title])?.t || 'Everything else').slice(0, 5);
  const mix = (label, l) => h('div', { cls: 'mix' }, h('small', {}, label), h('div', { cls: 'strip' }, l.map(([, m]) => h('i', { style: `flex-grow:${m}` }))), h('ul', {}, l.map(([a, m]) => h('li', {}, h('i'), h('b', {}, a), h('span', {}, span(m))))));
  const words = (f, title, none) => { const l = days.filter((d) => entry(d)[f]?.trim()).slice(0, 3); return h('div', {}, h('h2', {}, title), l.length ? h('ul', { cls: 'said' }, l.map((d) => h('li', {}, h('p', {}, entry(d)[f].trim()), h('span', {}, fmt(d, { weekday: 'long' }))))) : h('p', { cls: 'none' }, none)); };
  const facts_ = [week && `${span(week)} in the last seven days`, n > 1 && `${n} days in a row`, steps_ && `${steps_} ${plural(steps_, 'step', 'steps')} done`].filter(Boolean);
  return frame('Path', '', [h('button', { cls: 'btn sm ghost', onclick: () => askClaude('week') }, icon('sparkles'), 'Review my week with Claude')],
    h('div', { cls: 'path' },
      h('header', { cls: 'hero' }, h('h1', {}, hours ? `${hours.toLocaleString('en-GB')} ${plural(hours, 'hour', 'hours')} on the way` : 'The way starts here'), h('p', {}, facts_.length ? facts_.join(', ') : 'Every hour you work adds to this chart.')),
      h('section', {}, h('div', { cls: 'h2' }, h('h2', {}, 'The year, week by week'), h('p', { cls: 'key' }, h('i'), 'This week', h('i', { cls: 'won' }), 'Goal reached')), year()),
      apps.length > 0 && h('section', {}, h('h2', {}, 'Where the week went'), h('div', { cls: 'two-up' }, byGoal.length > 1 && mix('By goal', byGoal), mix('By app', apps))),
      h('section', { cls: 'two-up' }, words('good', 'Good things this week', 'Everything good from your diary will gather here.'), words('bad', 'What got in the way', 'If something keeps getting in your way, you’ll see it here.')),
      (act.length > 0 || later.length > 0) && h('section', { cls: 'two-up' }, act.length > 0 && h('div', {}, h('h2', {}, 'In progress'), rows(act)), later.length > 0 && h('div', {}, h('h2', {}, 'Later'), rows(later))),
      past.length > 0 && h('section', {}, h('h2', {}, 'Goals reached'), h('div', { cls: 'go-list won' }, past.map((g) => h('button', { onclick: open_(g) }, icon('flag'), h('span', {}, h('b', {}, g.t), h('span', {}, [g.doneAt && cap(new Date(g.doneAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })), `${progress(g.id)[0]} ${plural(progress(g.id)[0], 'step', 'steps')}`].filter(Boolean).join(', ')))))))));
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
  open(h('h2', {}, 'Plan your goals with Claude'),
    h('p', { cls: 'soft' }, 'Claude will ask you a few questions, break your goals into steps and write them here. It runs in your own Claude app, under your account.'),
    h('ol', { cls: 'how' },
      row(1, ok ? 'ok' : 'on', 'Add Savepoint to Claude', ok ? 'The extension is installed.' : missing ? 'The Claude app isn’t on this computer. Install it, sign in and come back here.' : found === 'folder' ? 'The folder with savepoint.mcpb is open. Drag the file into the Claude window and press Install.' : 'Claude will show what the extension can do. Press Install.',
        !ok && missing && h('button', { cls: 'btn sm', onclick: () => api.openLink('https://claude.com/download') }, 'Download Claude'),
        !ok && h('button', { cls: `btn sm${missing ? '' : ' hot'}`, onclick: async () => claudeSheet(kind, title, await api.claudeConnect()) }, missing ? 'Already installed' : 'Open in Claude')),
      row(2, ok ? 'ok' : found && !missing ? 'on wait' : '', ok ? 'Claude is connected' : 'Wait for the connection', ok ? 'It can see your goals and add to them.' : 'This will change by itself once Claude connects.'),
      row(3, ok ? 'on' : '', 'Start the conversation', 'The first message will already be written, just press Enter.', ok && h('button', { cls: 'btn sm hot', onclick: () => { sheet.close(); askClaude(kind, title); } }, icon('sparkles'), kind === 'plan' ? 'Plan my path' : 'Open Claude'))),
    h('p', { cls: 'soft small' }, 'When you ask it to, Claude reads your goals, diary, time per app and commit messages. Anything it writes can be undone right away.'));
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
const googleBtn = () => { const err = h('p', { cls: 'err', role: 'alert' }), b = h('button', { cls: 'btn lg gbtn', onclick: () => signIn(b, err) }, G(), info.googleReady ? 'Sign in with Google' : 'Set up Google sign-in'); return [b, err]; };
function viewWelcome() {
  const err = h('p', { cls: 'err', role: 'alert' });
  return h('div', { cls: 'hi' }, h('img', { src: 'art/icon.webp', alt: '', width: 40, height: 40 }), h('h1', {}, 'Savepoint'), h('p', {}, 'Open it and see right away where you left off, why it matters and what comes next.'),
    h('div', { cls: 'stack' }, googleBtn(), h('button', { cls: 'btn lg', onclick: async () => { apply(await api.startLocal()); swap(); } }, 'Start without an account')),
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
  return h('div', { cls: 'hi' }, h('img', { src: 'art/icon.webp', alt: '', width: 40, height: 40 }), h('h1', {}, 'Let’s begin'), h('p', {}, 'One goal and one step are enough.'),
    info.user && info.sync?.status === 'error' && h('div', { cls: 'stack' }, h('p', { cls: 'err' }, 'Your goals may already be in Google Drive, but it didn’t answer.'), h('button', { cls: 'btn sm', onclick: () => api.syncNow() }, 'Try again')),
    h('form', { onsubmit: (e) => { e.preventDefault(); const v = (id) => $('#' + id).value.trim(), miss = ['n', 'g', 's'].find((id) => !v(id)); if (miss) { $('#' + miss).value = ''; return e.target.reportValidity(); } rename(v('n')); goalId = addNode(null, v('g')); choose({ id: addNode(goalId, v('s')) }); save(true); swap(); } },
      f('n', 'What’s your name', 'Name', S.profile.name), f('g', 'What do you want to achieve', 'For example: find my first job'), f('s', 'What’s the first step', 'For example: update my CV'), h('button', { cls: 'btn go lg' }, 'Start')),
    h('button', { cls: 'btn ghost', onclick: () => askClaude('plan') }, icon('sparkles'), 'Or plan your goals with Claude'));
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
const flag = (label, on, fn) => h('label', { cls: 'check' }, h('input', { type: 'checkbox', checked: on, onchange: async (e) => { e.target.checked = await fn(e.target.checked); } }), label);
const syncText = () => ({ off: '', busy: 'Saving to Google Drive', ok: 'Saved in your Google Drive', error: info.sync?.error })[info.sync?.status] || '';
function settings() {
  const C = MAC ? 'Command' : 'Control';
  const err = h('p', { cls: 'err', role: 'alert' });
  const list = tools(), lines = list.map((l, i) => h('div', { cls: 'line' }, face(l), h('span', { title: l.target }, l.name), h('button', { 'aria-label': `Remove ${l.name}`, onclick: async () => { await putTools(tools().filter((_, j) => j !== i)); settings(); } }, icon('x'))));
  needIcons(list).then((got) => { if (got) list.forEach((l, i) => lines[i].firstChild.replaceWith(face(l))); });
  const bad = h('p', { cls: 'err', role: 'alert' }), ch = h('input', { cls: 'box', placeholder: '@channel or link, then Enter', 'aria-label': 'Add a YouTube channel', onkeydown: enter(async (e) => { const el = e.target; el.disabled = true; try { info.channels = await api.addChannel(el.value); settings(); } catch (x) { bad.textContent = x.message; el.disabled = false; el.focus(); } }) });
  open(h('h2', {}, 'Settings'),
    h('section', { cls: 'set' }, h('h3', {}, info.user ? info.user.email : 'No account'),
      h('label', { cls: 'line name' }, 'Your name', h('input', { cls: 'box', value: S.profile.name || '', onchange: (e) => rename(e.target.value.trim()) })),
      h('p', { id: 'sync' }, info.user ? syncText() : 'Your notes are only on this computer. With a Google account they are saved in your Drive and open on your other computers.'),
      info.user ? h('div', { cls: 'row' }, h('button', { cls: 'btn sm', onclick: () => api.syncNow() }, 'Sync now'), h('button', { cls: 'btn sm', onclick: async () => { save(true); try { apply(await api.signOut()); } catch (e) { sheet.close(); return toast(e.message); } sheet.close(); swap(); } }, 'Sign out')) : googleBtn()),
    h('section', { cls: 'set' }, h('h3', {}, 'Claude'),
      h('p', {}, linked() ? `Connected, last visit: ${ago(info.claude.at)}.` : 'It asks you questions, puts together goals and steps and writes them here.'),
      h('div', { cls: 'row' }, claudeBtn(linked() ? 'Plan goals' : 'Connect Claude', 'plan'), info.claude?.on && h('button', { cls: 'btn sm', onclick: async () => { await api.claudeOff(); info.claude = { on: false, at: 0 }; settings(); } }, 'Disconnect'))),
    h('section', { cls: 'set' }, h('h3', {}, 'What to open when you start working'), h('p', {}, own() ? `Only for ${S.nodes[own()].t}.` : 'Apps, files, folders and links. You can also drop them on the window.'),
      lines,
      h('button', { cls: 'btn sm', onclick: () => pickApp(settings) }, icon('plus'), 'Add or remove')),
    h('section', { cls: 'set' }, h('h3', {}, 'YouTube in What’s new'), h('p', {}, 'The best finds from GitHub and Hacker News go there too.'),
      info.channels.map((c) => h('div', { cls: 'line' }, h('span', { cls: 'ph' }, c.name[0].toUpperCase()), h('span', {}, c.name), h('button', { 'aria-label': `Remove ${c.name}`, onclick: async () => { info.channels = await api.removeChannel(c.id); settings(); } }, icon('x')))), ch, bad),
    h('section', { cls: 'set' }, h('h3', {}, 'By itself, no buttons'),
      flag('Open Savepoint by itself at the start of the day', info.autostart, async (v) => (info.autostart = await api.setAutostart(v))),
      flag('And open work apps right away', info.autorun, async (v) => { await api.setOption({ name: 'autorun', value: v }); return (info.autorun = v); }),
      flag('Show the step and time on top of windows, and remind me of it once if I drift away', info.islandOn, async (v) => { await api.setOption({ name: 'island', value: v }); return (info.islandOn = v); }),
      info.hotkey && h('p', { cls: 'keys' }, 'Quick note from any app: ', keys(info.hotkey))),
    h('section', { cls: 'set' }, h('h3', {}, 'Keyboard'),
      h('dl', { cls: 'short' }, [['Today, Goals, Diary, Path', `${C}+1–4`], ['New goal', `${C}+N`], ['Settings', `${C}+,`], ['Previous or next goal', 'Alt+↑', '↓'], ['Previous or next diary day', 'Alt+←', '→'], ['Move through a list, then pick', '↑', '↓', 'Enter']]
        .map(([what, ...k]) => [h('dt', {}, what), h('dd', {}, k.map(keys))]))),
    h('section', { cls: 'set' }, h('h3', {}, 'My data'), h('div', { cls: 'row' }, h('button', { cls: 'btn sm', onclick: async (e) => { const b = e.currentTarget; save(true); if (await api.exportData()) b.textContent = 'Saved'; } }, 'Download a copy'), h('button', { cls: 'btn sm', onclick: () => load(err) }, 'Load from a file'))), err);
}

// ——— shell ———
const TABS = [['today', 'flame', 'Today'], ['goals', 'target', 'Goals'], ['diary', 'book-open', 'Diary'], ['path', 'route', 'Path']];
const MOD = MAC ? '⌘' : 'Ctrl+';
// Smooth transition between screens
function swap() { render(); void view.offsetWidth; view.classList.add('in'); }
function go(t) { if (saveTimer) save(true); closeNews(); document.querySelectorAll('.burn').forEach((x) => x.remove()); stopped = false; tab = t; if (t === 'diary') { day = null; month = null; } swap(); view.scrollTop = 0; }
// The sidebar: the four sections, every goal with its ring, then what waits for later. It is drawn again with the screen, the keyboard stays on its button.
function drawRail() {
  const a = rail.contains(document.activeElement) && document.activeElement.dataset.k, cur = current()?.goal?.id, kept = Model.later(S).length;
  const goals = kids(null).sort((x, y) => x.ord - y.ord), groups = [goals.filter((g) => !g.done && g.state !== 'later'), goals.filter((g) => !g.done && g.state === 'later'), goals.filter((g) => g.done)];
  const item = (k, ic, label, onclick, more = {}, ...rest) => h('button', { cls: 'item', 'data-k': k, onclick, ...more }, ic, h('span', {}, label), rest);
  const goal = (g) => { const [d, n] = progress(g.id); return item('g' + g.id, ring(share(g.id)), g.t, () => { goalId = g.id; go('goals'); }, { cls: `item gl${g.id === cur ? ' cur' : ''}${g.done ? ' won' : ''}`, 'aria-current': tab === 'goals' && g.id === goalId ? 'true' : null, title: g.t }, n > 0 && !g.done && h('small', {}, `${d}/${n}`)); };
  const group = (key, label, list) => { const open_ = fold[key] ?? (tab === 'goals' && list.some((g) => g.id === goalId)); return list.length > 0 && [h('button', { cls: 'fold', 'data-k': 'f-' + key, 'aria-expanded': String(open_), onclick: () => { fold[key] = !open_; drawRail(); } }, h('span', {}, label), h('small', {}, list.length), icon('chevron-right')), open_ && list.map(goal)]; };
  rail.replaceChildren(
    h('div', { cls: 'r-nav' }, TABS.map(([id, i, t], n) => item(id, icon(i), t, () => go(id), { 'aria-current': tab === id ? 'page' : null, 'aria-label': t }, h('kbd', {}, `${MOD}${n + 1}`)))),
    h('div', { cls: 'r-goals' }, h('div', { cls: 'r-head' }, h('span', {}, 'Goals'), h('button', { 'data-k': 'new', title: `New goal (${MOD}N)`, 'aria-label': 'New goal', onclick: newGoal }, icon('plus'))),
      groups[0].map(goal), !goals.length && item('first', icon('plus'), 'Add your first goal', newGoal, { cls: 'item add' }), group('later', 'Later', groups[1]), group('won', 'Reached', groups[2])),
    h('div', { cls: 'r-end' },
      item('later', icon('bookmark'), 'For later', laterSheet, {}, kept > 0 && h('small', {}, kept)),
      item('news', icon('rss'), 'What’s new', openNews, {}, h('small', { id: 'fresh' })),
      item('settings', icon('settings-2'), 'Settings', settings, { 'aria-label': 'Settings' }, h('kbd', {}, `${MOD},`)),
      h('div', { id: 'live', hidden: true })));
  live(); fresh(); if (a) rail.querySelector(`[data-k="${a}"]`)?.focus();
  rail.querySelector('[aria-current=true]')?.scrollIntoView({ block: 'nearest' });
}
let drafts = {}; // text that was not sent yet, by screen
function render() {
  if (sheet.open) return;
  view.classList.remove('in'); stale = false; // the entrance plays only when the screen changes
  const inside = !!info.account, setup = inside && !run && !S.now.at && !Object.values(S.nodes).some((n) => n.p !== 'later'), bare = !inside || setup;
  const v = bare ? 'welcome' : run ? 'focus' : tab, place = () => (v === 'goals' ? v + goalId : v === 'diary' ? v + day : v), same = drawn === place(), top = same && view.scrollTop;
  drafts[drawn] = [...view.querySelectorAll('[data-keep]')].filter((x) => x.value).map((x) => [x.id, x.value]);
  const a = document.activeElement, spot_ = same && view.contains(a) && a.matches(':is(button,[type=checkbox]):focus-visible') ? [...view.querySelectorAll(a.tagName)].indexOf(a) : -1;
  document.body.dataset.v = v;
  view.replaceChildren(...[!inside ? viewWelcome() : setup ? viewSetup() : run ? viewToday() : { today: viewToday, goals: viewGoals, diary: viewDiary, path: viewPath }[tab]()].flat());
  rail.hidden = bare || !!run; if (!rail.hidden) drawRail(); // after the screen, which may have picked the goal to show
  live(); fresh();
  if (top) view.scrollTop = top;
  for (const [id, text] of drafts[place()] || []) { const x = document.getElementById(id); if (x) x.value = text; }
  if (spot_ >= 0) view.querySelectorAll(a.tagName)[spot_]?.focus({ preventScroll: true }); // the keyboard stays where it was
  drawn = place();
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
let shown = today(), hour;
function turnPage(back) {
  const hr = new Date().getHours(), light = [4, 5, 12, 17, 20, 23].filter((x) => hr >= x).length, next = today() !== shown; if (!next && light === hour || typing() && !(back && next)) return;
  shown = today(); hour = light; if (next && !day) month = null; if (typing()) document.activeElement.blur(); render();
}
setInterval(turnPage, 60_000); addEventListener('focus', () => turnPage(true));
api.onMorning(() => { shown = today(); stopped = false; if (!run && info.account) { document.activeElement?.blur(); sheet.close(); go('today'); } });
for (const n of ['focus', 'blur']) addEventListener(n, () => document.body.classList.toggle('away', !document.hasFocus()));
addEventListener('beforeunload', () => { if (saveTimer) save(true); });
addEventListener('keydown', (e) => {
  if (e.repeat && e.key === 'Enter' && e.target.tagName === 'BUTTON') e.preventDefault(); // a held key presses once
  if (e.key === 'Escape' && drawer.classList.contains('on')) closeNews();
  const free = (MAC ? e.metaKey : e.ctrlKey) && !e.shiftKey && !e.altKey && document.body.dataset.v !== 'welcome' && !run && !sheet.open;
  if (free && '1234'.includes(e.key)) { e.preventDefault(); go(TABS[e.key - 1][0]); }
  if (free && e.code === 'Comma') { e.preventDefault(); settings(); }
  if (free && e.code === 'KeyN') { e.preventDefault(); newGoal(); }
  // Alt and the arrows turn the diary's pages and walk through the goals
  const v = document.body.dataset.v, alt = e.altKey && !e.ctrlKey && !e.metaKey && !sheet.open && !(MAC && typing());
  if (alt && v === 'diary' && /^Arrow(Left|Right)$/.test(e.key)) { e.preventDefault(); $(`[aria-label="${e.key === 'ArrowLeft' ? 'Previous' : 'Next'} day"]:not(:disabled)`)?.click(); }
  if (alt && v === 'goals' && /^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); const g = kids(null).sort((x, y) => x.ord - y.ord), l = [...g.filter((x) => !x.done && x.state !== 'later'), ...g.filter((x) => !x.done && x.state === 'later'), ...g.filter((x) => x.done)], n = l[l.findIndex((x) => x.id === goalId) + (e.key === 'ArrowUp' ? -1 : 1)]; if (n) { goalId = n.id; go('goals'); } }
});
if (run) run.seen ||= run.start; if (run && !(run.start && elapsed() < 12 * 3600e3)) { run = null; localStorage.removeItem('run'); }
const news = () => { if (info.account) api.news(false).then((f) => { feed = f; fresh(); }, () => {}); };
setInterval(news, 30 * 60_000);
api.init().then((snap) => { apply(snap); if (run) { api.focus(true); if (localStorage.getItem('sound') === '1') Fire.start(); } swap(); news(); });
}
