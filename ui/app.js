{
const $ = (s) => document.querySelector(s);
const view = $('#view'), sheet = $('#sheet'), rail = $('#rail'), drawer = $('#news');
const scene = globalThis.scene = new Scene($('#cv'));
let S = empty(), info = {}, tab = 'today', goalId = null, day = null, month = null, query = '', feed = null;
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
const icon = (n) => svg(ICONS[n], '0 0 24 24', /^(play|pause|flag)$/.test(n) ? 'i f' : 'i');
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

let saveTimer;
function save(now) {
  clearTimeout(saveTimer);
  const go = () => { saveTimer = null; api.save(S); };
  if (now) go(); else saveTimer = setTimeout(go, 350);
}
const touch = (id, patch) => { S.nodes[id] = { ...S.nodes[id], ...patch, at: Date.now() }; save(); };
const setNow = (patch) => { S.now = { ...S.now, ...patch, at: Date.now() }; save(); };
const setDay = (k, patch) => { S.diary[k] = { ...S.diary[k], ...patch, at: Date.now() }; save(); stars(); };
function addNode(p, t) { const id = uid(); S.nodes[id] = { t, p, ord: Date.now(), at: Date.now(), ...(p ? {} : { state: 'now' }) }; save(); return id; }
function choose(id) { setNow({ id, title: null, first: '' }); }
function complete(id, done) {
  const was = { ...S.now };
  Model.complete(S, id, done); save();
  return () => { touch(id, { done: !done, doneAt: null }); S.now = { ...was, at: Date.now() }; save(); };
}

let toastTimer;
function toast(text, undo) {
  const t = $('#toast');
  t.replaceChildren(text, undo ? h('button', { onclick: () => { undo(); t.classList.remove('on'); render(); } }, 'Undo') : '');
  t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), undo ? 7000 : 3500);
}
function open(...kidsList) {
  sheet.replaceChildren(h('div', {}, kidsList));
  if (!sheet.open) sheet.showModal();
}
sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });
sheet.addEventListener('close', () => render());
const enter = (fn) => (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); fn(e); } };


const stars = () => scene.setStars(Object.values(S.diary).filter(filled).length);
const share = (id) => { const [d, n] = progress(id); return S.nodes[id].done ? 1 : n ? d / n : 0; };
const span = (min) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`);
const minutes = (k) => Object.values(S.sessions).reduce((a, s) => a + (s.day === k ? s.min : 0), 0);
const back = (k, n) => key(new Date(date(k) - n * 864e5));
function streak() {
  const live = new Set([...Object.keys(S.diary).filter((k) => filled(S.diary[k])), ...Object.values(S.sessions).map((s) => s.day)]);
  let k = today(), n = 0; if (!live.has(k)) k = back(k, 1);
  while (live.has(k)) { n++; k = back(k, 1); }
  return n;
}

// ——— today ———
function pickStep() {
  const goals = kids(null).filter((g) => !g.done && g.state !== 'later');
  const input = h('input', { cls: 'box', 'aria-label': 'Your own task', placeholder: 'Or type your own and press Enter', onkeydown: enter((e) => { const t = e.target.value.trim(); if (t) { setNow({ id: null, title: t, first: '' }); sheet.close(); } }) });
  open(h('h2', {}, 'What are we starting?'),
    h('div', { cls: 'pick' }, goals.flatMap((g) => leaves(g.id).filter((l) => !l.done && l.id !== S.now.id).slice(0, 2).map((l) => h('button', { onclick: () => { choose(l.id); sheet.close(); } }, l.t, h('span', {}, g.t))))),
    input);
}
const elapsed = () => run.acc + (run.start ? Date.now() - run.start : 0);
const keep = () => localStorage.setItem('run', JSON.stringify(run));
async function startWork() {
  closeNews();
  run = { start: Date.now(), acc: 0 }; keep(); api.focus(true);
  if (localStorage.getItem('sound') === '1') Fire.start();
  swap();
  const failed = await api.runLaunch();
  if (failed.length) toast(`Couldn’t open: ${failed.join(', ')}`);
}
function togglePause() { if (run.start) { run.acc = elapsed(); run.start = null; } else run.start = Date.now(); keep(); api.focus(!!run.start); render(); }
function toggleSound() { if (Fire.on) Fire.stop(); else Fire.start(); localStorage.setItem('sound', Fire.on ? '1' : '0'); render(); }
function stopWork() {
  const min = Math.round(elapsed() / 60000);
  api.focus(false); run = null; localStorage.removeItem('run'); Fire.stop(); swap();
  if (min) toast(`Logged ${span(min)} of work`);
}
function stepDone() {
  const c = current(), prev = { ...S.now }; if (!c) return pickStep();
  const undo = c.id ? complete(c.id, true) : (setNow({ id: Model.next(S, null)?.id || null, title: null, first: '' }), () => { S.now = { ...prev, at: Date.now() }; save(); });
  render(); toast(`Done: ${c.title}`, undo);
}
const clock = () => { const s = Math.floor(elapsed() / 1000), hh = Math.floor(s / 3600); return `${hh ? hh + ':' + pad(Math.floor(s / 60) % 60) : Math.floor(s / 60)}:${pad(s % 60)}`; };
setInterval(() => { const c = $('.clock'); if (run && c) c.textContent = clock(); }, 250);

const face = (l, cls = 'ph') => (icons[l.target] ? h('img', { src: icons[l.target], alt: '' }) : h('span', { cls }, l.name[0].toUpperCase()));
async function needIcons(list) {
  const miss = list.map((l) => l.target).filter((t) => !(t in icons)); if (!miss.length) return false;
  Object.assign(icons, await api.icons(miss)); return true;
}
function bench() {
  needIcons(info.launch).then((got) => { if (got && tab === 'today') render(); });
  return h('div', { cls: 'bench g', role: 'group', 'aria-label': 'Work apps' },
    info.launch.map((l, i) => h('button', { cls: `app${icons[l.target] ? '' : ' letter'}`, 'data-t': l.name, 'aria-label': `Open ${l.name}`, onclick: async () => { if (await api.runOne(i)) toast(`Couldn’t open: ${l.name}`); } }, icons[l.target] ? face(l) : l.name[0].toUpperCase())),
    h('button', { cls: 'app add', 'data-t': info.launch.length ? 'Add an app' : 'What to open for work', 'aria-label': 'Add an app', onclick: pickApp }, icon('plus')));
}
const big = (label, onclick, ic) => h('button', { cls: 'btn', style: 'min-height:62px;border-radius:20px', onclick }, ic && icon(ic), label);
function viewToday() {
  if (run) { const c = current(); return h('div', { cls: 'today' }, h('div'), h('div'), h('section', { cls: 'quest' },
    h('div', { cls: `clock${run.start ? '' : ' off'}`, role: 'timer' }, clock()), h('h1', {}, c?.title || 'Just working'), h('p', {}, S.now.first || c?.goal?.t || ''),
    h('div', { cls: 'row' }, h('button', { cls: 'btn go', style: 'padding:0 28px 0 22px', onclick: stepDone }, icon('check'), 'Step done'), big('Finish', stopWork),
      ...[[run.start ? 'Pause' : 'Resume', run.start ? 'pause' : 'play', togglePause], ['Campfire sound', Fire.on ? 'volume-2' : 'volume-x', toggleSound]].map(([t, i, fn]) => h('button', { cls: 'btn sq', style: 'height:62px;width:62px;border-radius:20px', title: t, 'aria-label': t, onclick: fn }, icon(i)))))); }
  const c = current(), hr = new Date().getHours(), k = today(), days = streak();
  const hi = hr < 5 || hr >= 23 ? 'Hi' : hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  const last = Object.keys(S.diary).filter((d) => d < k && S.diary[d].next?.trim()).sort().pop();
  const note = last && (S.now.at || 0) < S.diary[last].at ? S.diary[last].next.trim() : null;
  const card = (small, text, label, fn) => h('div', { cls: 'note g' }, h('small', {}, small), h('p', {}, text), h('button', { onclick: fn }, label));
  const step = c ? [
    c.goal && h('button', { cls: 'goal', onclick: () => { goalId = c.goal.id; go('goals'); } }, ring(share(c.goal.id)), c.goal.t),
    h('h1', {}, c.title),
    h('div', { cls: 'first' }, h('label', { for: 'first' }, 'I’ll start by'), h('input', { type: 'text', cls: 'plain', id: 'first', value: S.now.first || '', placeholder: 'doing the smallest thing', onchange: (e) => setNow({ first: e.target.value.trim() }) })),
    h('div', { cls: 'row' },
      h('button', { cls: 'btn go', onclick: startWork }, icon('play'), 'Start working'),
      big('Done', stepDone, 'check'), big('Another step', pickStep)),
  ] : [
    h('h1', {}, 'What matters most today?'),
    h('div', { cls: 'row', style: 'margin-top:32px' }, h('button', { cls: 'btn go', style: 'padding:0 30px', onclick: pickStep }, 'Pick a step'), big('Open goals', () => go('goals'))),
  ];
  return h('div', { cls: 'today' },
    h('header', {}, h('p', { cls: 'hello' }, S.profile.name ? `${hi}, ${S.profile.name}` : hi, h('span', {}, cap(fmt(k, { weekday: 'long', day: 'numeric', month: 'long' }))), !info.quickUsed && info.hotkey && h('span', { cls: 'hint' }, keys(info.hotkey), ' to jot something down from any app')),
      h('div', { cls: 'side' }, h('div', { cls: 'row', style: 'justify-content:flex-end' }, h('div', { cls: 'pill g', id: 'live' }), days > 1 && h('div', { cls: 'pill g' }, icon('flame'), `${days} ${plural(days, 'day', 'days')} in a row`)), h('div', { id: 'fresh' }))),
    note ? card(last === back(k, 1) ? 'Your plan from yesterday' : `Note from ${fmt(last, { day: 'numeric', month: 'long' })}`, note, 'Make it the main step', () => { setNow({ id: null, title: note, first: '' }); render(); })
      : (hr >= 20 || hr < 4) && !entry(k).next?.trim() ? card('The day is almost over', 'Where will you start tomorrow?', 'Write in the diary', () => { day = null; go('diary'); })
      : !info.autostart && !localStorage.getItem('autoAsked') ? card('So you don’t have to click anything', 'Open when your computer starts?', 'Yes, open by itself', async () => { localStorage.setItem('autoAsked', '1'); info.autostart = await api.setAutostart(true); render(); toast(info.autostart ? 'Done. You can turn it off in Settings' : 'Windows didn’t allow it. Try again in Settings'); }) : h('div'),
    h('div', { cls: 'base' }, h('section', { cls: 'quest' }, step), bench()));
}

// What is happening right now: updates by itself, without redrawing the screen
const keys = (k) => k.replace('Control', 'Ctrl').replace('Space', 'Space').split('+').flatMap((x) => [h('kbd', {}, x), ' ']);
function live() {
  const el = $('#live'), w = info.work || {}; if (!el) return;
  const m = Math.floor((w.today || 0) / 60); el.hidden = !m && !w.active;
  el.classList.toggle('hot', !!w.active); el.replaceChildren(h('i'), w.active && w.app ? (m ? `${w.app}, ${span(m)} today` : w.app) : `${span(m)} today`);
}
let turn = 0, hold = false;
function fresh() {
  const el = $('#fresh'); if (!el || !feed?.items.length) return;
  const n = feed.items[turn % feed.items.length];
  el.replaceChildren(h('div', { cls: 'fresh g', onmouseenter: () => { hold = true; }, onmouseleave: () => { hold = false; } }, h('button', { cls: 'item', onclick: () => api.openLink(n.url) }, thumb(n), h('div', {}, h('strong', {}, n.title), h('span', {}, `${n.from}, ${ago(n.at)}`))),
    h('footer', {}, h('div', { cls: 'dots' }, feed.items.map((_, i) => h('button', { 'aria-label': `Story ${i + 1}`, 'aria-current': i === turn % feed.items.length ? 'true' : null, onclick: () => { turn = i; fresh(); } }))), h('button', { cls: 'link', onclick: openNews }, 'All five'))));
}
setInterval(() => { if (tab === 'today' && !run && !hold && !document.hidden && feed?.items.length) { turn++; fresh(); } }, 9000);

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
function openNews() { drawer.classList.add('on'); drawer.inert = false; loadNews(false); drawer.querySelector('button').focus(); }
function closeNews() { drawer.classList.remove('on'); drawer.inert = true; }

// ——— goals ———
const len = route.slice(1).map((q, i) => Math.hypot(q[0] - route[i][0], (q[1] - route[i][1]) * .6)), full = len.reduce((a, b) => a + b, 0);
function along(f) { let l = f * full; for (let i = 0; i < len.length; i++) { if (l <= len[i]) { const t = len[i] ? l / len[i] : 0; return [route[i][0] + (route[i + 1][0] - route[i][0]) * t, route[i][1] + (route[i + 1][1] - route[i][1]) * t]; } l -= len[i]; } return route.at(-1); }
function mountain(g) {
  const el = h('div', { cls: 'mount' }), W = view.clientWidth, H = view.clientHeight, AR = 2400 / 1438, w = Math.max(W, H * AR), hh = w / AR, x0 = (W - w) * .86, y0 = (H - hh) * .25;
  el.append(h('img', { src: 'art/peak.webp', alt: '', style: `left:${x0}px;top:${y0}px;width:${w}px;height:${hh}px` }));
  if (!g) return el;
  const at = (f) => { const [x, y] = along(f); return [x0 + x * w, y0 + y * hh]; }, line = (a, b) => Array.from({ length: 60 }, (_, i) => at(a + (b - a) * i / 59).map((v) => v.toFixed(1)).join(',')).join(' ');
  const list = kids(g.id).map((n) => ({ ...n, ok: kids(n.id).length ? share(n.id) === 1 : !!n.done })).sort((a, b) => b.ok - a.ok || a.ord - b.ord);
  const pos = (i) => .07 + .80 * (list.length > 1 ? i / (list.length - 1) : .4), ok = list.filter((n) => n.ok).length, cur = current(), top = cur?.id && S.nodes[cur.id] ? (() => { let id = cur.id; while (S.nodes[id].p && S.nodes[id].p !== g.id) id = S.nodes[id].p; return id; })() : null;
  const here = Math.max(0, list.findIndex((n) => n.id === top)), p = g.done ? 1 : ok ? pos(ok - 1) : 0;
  el.append(svg(`<polyline class="trail" points="${line(0, 1)}"/>${p ? `<polyline class="walk" points="${line(0, p)}"/>` : ''}`, `0 0 ${W} ${H}`, ''));
  list.forEach((n, i) => {
    const [x, y] = at(pos(i)), now = n.id === top && !n.ok, far = list.length > 6 && Math.abs(i - here) > 2 && !now;
    el.append(h('button', { cls: `camp${n.ok ? ' done' : ''}${now ? ' now' : ''}${far ? ' mute' : ''}`, style: `left:${x}px;top:${y}px;animation-delay:${.15 + i * .06}s`, onclick: () => { const sub = leaves(n.id).find((l) => !l.done); if (n.ok) return; choose(sub ? sub.id : n.id); render(); toast('This step is now on your home screen'); } }, h('i', {}, n.ok && icon('check')), h('span', {}, n.t)));
  });
  const [tx, ty] = at(1); el.append(h('div', { cls: `top${g.done ? ' won' : ''}`, style: `left:${tx}px;top:${ty}px` }, icon('flag')));
  return el;
}
function steps(parent, depth) {
  return h('ul', { cls: 'steps' }, kids(parent).map((n) => {
    const sub = kids(n.id), [d, all] = progress(n.id), done = sub.length ? d === all : !!n.done;
    return h('li', {}, h('div', { cls: `step${done ? ' done' : ''}${S.now.id === n.id && !done ? ' main' : ''}` },
      h('input', { type: 'checkbox', checked: done, disabled: sub.length > 0, 'aria-label': `Done: ${n.t}`, onchange: (e) => { const undo = complete(n.id, e.target.checked); render(); if (S.nodes[n.id].done) toast(`Done: ${n.t}`, undo); } }),
      h('textarea', { cls: 'plain', rows: 1, 'data-id': n.id, 'aria-label': 'Step', onchange: (e) => { const t = e.target.value.trim(); if (t) touch(n.id, { t }); else e.target.value = n.t; }, onkeydown: enter((e) => e.target.blur()) }, n.t),
      sub.length > 0 && h('span', { cls: 'cnt' }, `${d} of ${all}`),
      h('span', { cls: 'acts' },
        !done && !sub.length && h('button', { title: 'Make it the main step', 'aria-label': 'Make it the main step', onclick: () => { choose(n.id); render(); toast('This step is now on your home screen'); } }, icon('flame')),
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
const rank = (g) => (g.done ? 2 : g.state === 'later' ? 1 : 0);
function viewGoals() {
  const goals = kids(null).sort((a, b) => rank(a) - rank(b) || a.ord - b.ord);
  if (!goals.some((g) => g.id === goalId)) goalId = (current()?.goal || goals[0])?.id;
  const g = goals.find((x) => x.id === goalId);
  const create = () => { goalId = addNode(null, 'New goal'); render(); const t = $('.title'); t.focus(); t.select(); };
  const status = g && (g.done ? 'done' : g.state || 'now');
  const set = (v) => { touch(g.id, { done: v === 'done', doneAt: v === 'done' ? Date.now() : null, state: v === 'later' ? 'later' : 'now' }); render(); };
  return [mountain(g), h('div', { cls: 'goals' },
    h('div', { cls: 'tabs' }, goals.map((x) => h('button', { cls: 'tab', 'aria-pressed': String(x.id === goalId), onclick: () => { goalId = x.id; swap(); } }, ring(share(x.id)), x.t)), h('button', { cls: 'tab add', title: 'New goal', 'aria-label': 'New goal', onclick: create }, icon('plus')), h('button', { cls: 'tab ask', onclick: () => askClaude('plan') }, icon('sparkles'), 'Plan with Claude')),
    h('section', { cls: 'panel g' }, !g ? [h('h2', {}, 'Which peak is yours?'), h('p', { cls: 'why' }, 'Start with the one goal that matters most right now.'), h('div', { cls: 'row' }, h('button', { cls: 'btn', onclick: create }, icon('plus'), 'Set a goal'), h('button', { cls: 'btn', onclick: () => askClaude('plan') }, icon('sparkles'), 'Plan with Claude'))] : [
      h('textarea', { cls: 'plain title', rows: 1, 'aria-label': 'Goal name', onchange: (e) => { const t = e.target.value.trim(); if (t) { touch(g.id, { t }); render(); } }, onkeydown: enter((e) => e.target.blur()) }, g.t),
      h('textarea', { cls: 'plain why', rows: 1, id: 'why', 'aria-label': 'Why I want this', placeholder: 'Why do I want this? It helps when motivation runs out', onchange: (e) => touch(g.id, { why: e.target.value.trim() }) }, g.why || ''),
      h('div', { cls: 'seg' }, [['now', 'Now'], ['later', 'Later'], ['done', 'Reached']].map(([v, t]) => h('button', { 'aria-pressed': String(status === v), onclick: () => set(v) }, t))),
      h('div', { cls: 'scroll' }, steps(g.id, 0)),
      h('div', { cls: 'addrow' }, icon('plus'), h('input', { type: 'text', cls: 'plain', id: 'new', placeholder: 'Add a step', 'aria-label': 'Add a step', onkeydown: enter((e) => { const t = e.target.value.trim(); if (t) { addNode(g.id, t); render(); $('#new').focus(); } }) }), h('button', { cls: 'link', title: 'Work on this goal with Claude', 'aria-label': 'Work on this goal with Claude', onclick: () => askClaude('goal', g.t) }, icon('sparkles')), h('button', { cls: 'link', title: 'Delete goal', 'aria-label': 'Delete goal', onclick: () => remove(g.id) }, icon('trash-2')))]))];
}

// ——— diary ———
function facts(k) {
  const by = {}; for (const x of Object.values(S.sessions)) if (x.day === k && x.min) by[x.app || 'Away from computer'] = (by[x.app || 'Away from computer'] || 0) + x.min;
  const apps = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([a, m]) => `${a} ${span(m)}`), done = alive().filter((n) => n.p && n.done && n.doneAt && today(n.doneAt) === k), git = S.auto?.[k]?.git || [];
  const repos = [...new Set(git.map((g) => g.r))];
  return [apps.length && ['flame', apps.join(', ')], ...done.slice(0, 3).map((n) => ['check', n.t]), git.length && ['list-plus', `${git.length} ${plural(git.length, 'commit', 'commits')} in ${repos.slice(0, 2).join(' and ')}`]].filter(Boolean);
}
function viewDiary() {
  const now = today(), k = day || now, e = entry(k), auto = facts(k);
  month ||= k.slice(0, 7);
  const [y, m] = month.split('-').map(Number), shift = (n) => { month = key(new Date(y, m - 1 + n, 1)).slice(0, 7); render(); };
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7, count = new Date(y, m, 0).getDate();
  const pick = (d) => { save(true); day = d === now ? null : d; month = d.slice(0, 7); render(); };
  const saved = h('span', {}, filled(e) ? 'Saved' : '');
  const field = (f, label, ph, cls) => [h('label', { for: 'f-' + f }, label), h('textarea', { id: 'f-' + f, cls, placeholder: ph, spellcheck: 'false', oninput: (ev) => { setDay(k, { [f]: ev.target.value }); saved.textContent = 'Saved'; } }, e[f] || '')];
  const res = h('div', { cls: 'found' });
  const find = () => {
    const q = query.trim().toLowerCase();
    res.replaceChildren(...(!q ? [] : Object.keys(S.diary).sort().reverse().flatMap((d) => { const hit = ['did', 'good', 'bad', 'next'].map((f) => S.diary[d][f] || '').find((t) => t.toLowerCase().includes(q)); return hit ? [h('button', { onclick: () => pick(d) }, fmt(d, { day: 'numeric', month: 'long' }), h('span', {}, hit))] : []; }).slice(0, 12)));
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
function heat() {
  const now = today(), lead = (date(now).getDay() + 6) % 7, first = back(now, 52 * 7 + lead), cells = [], seen = new Set();
  const sum = {}; for (const s of Object.values(S.sessions)) sum[s.day] = (sum[s.day] || 0) + s.min;
  for (let w = 0; w < 53; w++) {
    const mon = back(first, -w * 7), mk = mon.slice(0, 7), isNew = !seen.has(mk) && +mon.slice(8) <= 7; if (isNew) seen.add(mk);
    cells.push(h('span', {}, isNew ? date(mon).toLocaleDateString('en-GB', { month: 'short' }).replace('.', '') : ''));
    for (let i = 0; i < 7; i++) { const d = back(mon, -i), v = (sum[d] || 0) + (filled(S.diary[d]) ? 25 : 0); cells.push(h('i', { cls: d > now ? 'n' : v ? `l${v < 40 ? 1 : v < 90 ? 2 : v < 180 ? 3 : 4}` : '', title: `${fmt(d, { day: 'numeric', month: 'long' })}: ${sum[d] ? span(sum[d]) : 'no work'}${filled(S.diary[d]) ? ', has an entry' : ''}` })); }
  }
  return h('div', { cls: 'heat', role: 'img', 'aria-label': 'Activity over the year, day by day' }, cells);
}
function viewPath() {
  const days = Array.from({ length: 7 }, (_, i) => back(today(), i)), week = days.reduce((a, d) => a + minutes(d), 0), all = Object.values(S.sessions).reduce((a, s) => a + s.min, 0), n = streak();
  const hrs = (m) => (m / 60).toLocaleString('en-GB', { maximumFractionDigits: 1 }), steps_ = alive().filter((x) => x.done && x.p && !kids(x.id).length).length;
  const list = (f, none) => { const l = days.filter((d) => entry(d)[f]?.trim()); return l.length ? h('ul', { cls: 'log' }, l.map((d) => h('li', {}, h('span', {}, cap(fmt(d, { weekday: 'long', day: 'numeric', month: 'long' }))), entry(d)[f].trim()))) : h('p', { cls: 'soft' }, none); };
  const goals = kids(null), past = goals.filter((g) => g.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)), act = goals.filter((g) => !g.done && g.state !== 'later'), later = goals.filter((g) => !g.done && g.state === 'later');
  const rows = (l, none) => (l.length ? h('div', { cls: 'go-list' }, l.map((g) => { const nx = leaves(g.id).find((x) => !x.done), [d, c] = progress(g.id); return h('button', { onclick: () => { goalId = g.id; go('goals'); } }, ring(share(g.id)), h('span', {}, h('b', {}, g.t), h('span', {}, c ? `${d} of ${c}${nx ? `, next: ${nx.t}` : ''}` : 'No steps yet'))); })) : h('p', { cls: 'soft' }, none));
  const by = {}; for (const x of Object.values(S.sessions)) if (days.includes(x.day) && x.min) by[x.app || 'Away from computer'] = (by[x.app || 'Away from computer'] || 0) + x.min;
  const apps = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const looks = [['74%', '16%', '330%'], ['38%', '30%', '280%'], ['96%', '44%', '340%'], ['58%', '6%', '240%']];
  return h('div', { cls: 'path' }, h('header', {}, h('h1', {}, 'My path'), claudeBtn('Review my week with Claude', 'week')),
    h('section', { cls: 'card g wide' }, h('div', { cls: 'nums' }, h('div', {}, h('b', {}, hrs(week)), 'hours this week'), h('div', {}, h('b', {}, hrs(all)), 'hours in total'), h('div', {}, h('b', {}, n), `${plural(n, 'day', 'days')} in a row`), h('div', {}, h('b', {}, steps_), plural(steps_, 'step done', 'steps done'))), heat()),
    apps.length > 1 && h('section', { cls: 'card g wide' }, h('h2', {}, 'Where the week went'), h('div', { cls: 'bars' }, apps.map(([a, m]) => h('div', {}, h('span', {}, a), h('i', {}, h('b', { style: `width:${m / apps[0][1] * 100}%` })), h('span', { cls: 'soft' }, span(m)))))),
    h('section', { cls: 'card g wide' }, h('h2', {}, 'Peaks reached'), past.length ? h('div', { cls: 'won' }, past.map((g, i) => h('button', { cls: 'medal', style: `--x:${looks[i % 4][0]};--y:${looks[i % 4][1]};--z:${looks[i % 4][2]}`, onclick: () => { goalId = g.id; go('goals'); } }, icon('flag'), h('h3', {}, g.t), h('ul', {}, leaves(g.id).filter((l) => l.done).slice(0, 3).map((l) => h('li', {}, icon('check'), l.t))), g.doneAt && h('small', {}, cap(new Date(g.doneAt).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })))))) : h('p', { cls: 'soft' }, 'Every goal you finish will show up here.')),
    h('section', { cls: 'card g' }, h('h2', {}, 'Climbing now'), rows(act, 'No active goals.')),
    h('section', { cls: 'card g' }, h('h2', {}, 'Ahead'), rows(later, 'Goals saved for later will gather here.')),
    h('section', { cls: 'card g' }, h('h2', {}, 'Good things this week'), list('good', 'Everything good from your diary will gather here.')),
    h('section', { cls: 'card g' }, h('h2', {}, 'What got in the way'), list('bad', 'If something keeps getting in your way, you’ll see it here.')));
}

// ——— Claude ———
const linked = () => info.claude?.on && info.claude.at;
async function askClaude(kind, title) {
  if (!linked()) return claudeSheet(kind, title);
  if (saveTimer) save(true);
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
sheet.addEventListener('close', () => { waiting = null; });
let told = null;
const tell = () => { if (told && document.hasFocus()) { toast(told, async () => { told = await api.claudeUndo(); tell(); }); told = null; } };
addEventListener('focus', tell);
api.onClaude((c) => {
  const first = !linked(); info.claude = { on: true, at: c.at };
  if (c.say) { told = c.say; tell(); }
  if (first && waiting) claudeSheet(waiting.kind, waiting.title); else if (first) render();
});

// ——— sign-in and settings ———
async function signIn(btn, err) {
  err.textContent = '';
  try {
    if (!info.googleReady) {
      if (!(await api.pickClient())) return;
      info.googleReady = true; btn.lastChild.textContent = 'Sign in with Google';
      return void (err.textContent = 'File connected. You can sign in now.');
    }
    btn.disabled = true; btn.lastChild.textContent = 'Waiting for you in the browser'; err.textContent = 'The sign-in page is open in your browser. Pick an account and come back here.';
    apply(await api.signIn()); sheet.close(); swap();
  } catch (e) { err.textContent = e.message; } finally { if (btn.disabled) btn.lastChild.textContent = 'Sign in with Google'; btn.disabled = false; }
}
const googleBtn = () => { const err = h('p', { cls: 'err', role: 'alert' }), b = h('button', { cls: 'btn gbtn', onclick: () => signIn(b, err) }, G(), info.googleReady ? 'Sign in with Google' : 'Set up Google sign-in'); return [b, err]; };
function viewWelcome() {
  const err = h('p', { cls: 'err', role: 'alert' });
  return h('div', { cls: 'hi' }, h('h1', {}, 'Savepoint'), h('p', {}, 'Open it and see right away where you left off, why it matters and what comes next.'),
    h('div', { cls: 'stack' }, googleBtn(), h('button', { cls: 'btn', style: 'min-height:54px', onclick: async () => { apply(await api.startLocal()); swap(); } }, 'Start without an account')),
    h('button', { cls: 'link', onclick: () => load(err) }, 'I have a data file'), err);
}
async function load(err) { try { const r = await api.importData(); if (r) { apply(r); sheet.close(); swap(); toast('Data loaded'); } } catch (e) { err.textContent = e.message; } }
function viewSetup() {
  const f = (id, label, ph, value = '') => h('label', { for: id }, label, h('input', { cls: 'box', id, placeholder: ph, value, required: true }));
  return h('div', { cls: 'hi' }, h('h1', { style: 'font-size:clamp(44px,5vw,76px)' }, 'Let’s light the fire'), h('p', { style: 'margin:16px 0 26px' }, 'One goal and one step are enough.'),
    h('form', { cls: 'g', onsubmit: (e) => { e.preventDefault(); const v = (id) => $('#' + id).value.trim(); if (!v('n') || !v('g') || !v('s')) return; S.profile = { ...S.profile, name: v('n'), at: Date.now() }; goalId = addNode(null, v('g')); choose(addNode(goalId, v('s'))); save(true); swap(); } },
      f('n', 'What’s your name', 'Name', S.profile.name), f('g', 'What do you want to achieve', 'For example: find my first job'), f('s', 'What’s the first step', 'For example: update my CV'), h('button', { cls: 'btn go', style: 'padding:0 30px;margin-top:4px' }, 'Start')),
    h('button', { cls: 'btn', style: 'margin-top:14px', onclick: () => askClaude('plan') }, icon('sparkles'), 'Or plan your goals with Claude'));
}
async function putLaunch(l) { info.launch = l; await api.setLaunch(l); }
async function pickApp() {
  const grid = h('div', { cls: 'apps' }, h('p', { cls: 'soft', style: 'grid-column:1/-1;padding:8px' }, 'Listing your apps.')), err = h('p', { cls: 'err', role: 'alert' });
  let all = [];
  const add = async (l) => { await putLaunch([...info.launch.filter((x) => x.target !== l.target), l]); sheet.close(); };
  const draw = async (q = '') => {
    const l = all.filter((a) => a.name.toLowerCase().includes(q.toLowerCase())).slice(0, 60);
    const paint = () => grid.replaceChildren(...l.map((a) => h('button', { title: a.name, onclick: () => add(a) }, face(a), h('span', {}, a.name))));
    paint(); if (!l.length) grid.replaceChildren(h('p', { cls: 'soft', style: 'grid-column:1/-1;padding:8px' }, 'No such app in the Start menu.'));
    for (let i = 0; i < l.length; i += 15) if (await needIcons(l.slice(i, i + 15)) && search.value === q) paint();
  };
  const search = h('input', { cls: 'box', type: 'search', placeholder: 'Find an app or paste an https:// link', 'aria-label': 'Find an app', oninput: (e) => draw(e.target.value), onkeydown: enter((e) => { const t = e.target.value.trim(); if (/^https:\/\/\S+$/i.test(t)) add({ name: t.replace(/^https:\/\/(www\.)?/i, '').replace(/\/.*$/, ''), target: t }); else grid.querySelector('button')?.click(); }) });
  open(h('h2', {}, 'What to open for work'), h('div', { cls: 'two' }, search, h('button', { cls: 'btn', onclick: async () => { const p = await api.pickProgram(); if (p) add(p); } }, 'Choose a file')), grid, err);
  search.focus(); all = await api.programs(); draw(search.value);
}
const flag = (label, on, fn) => h('label', { cls: 'check', style: 'margin:0;min-height:44px' }, h('input', { type: 'checkbox', checked: on, onchange: async (e) => { e.target.checked = await fn(e.target.checked); } }), label);
const syncText = () => ({ off: '', busy: 'Saving to Google Drive', ok: 'Saved in your Google Drive', error: info.sync?.error })[info.sync?.status] || '';
function settings() {
  const err = h('p', { cls: 'err', role: 'alert' });
  needIcons(info.launch).then((got) => { if (got && sheet.open) settings(); });
  const ch = h('input', { cls: 'box', placeholder: '@channel or link, then Enter', 'aria-label': 'Add a YouTube channel', onkeydown: enter(async (e) => { const el = e.target; el.disabled = true; try { info.channels = await api.addChannel(el.value); settings(); } catch (x) { err.textContent = x.message; el.disabled = false; el.focus(); } }) });
  open(h('h2', {}, 'Settings'),
    h('section', { cls: 'set' }, h('h3', {}, info.user ? info.user.email : 'No account'),
      h('p', { id: 'sync' }, info.user ? syncText() : 'Your notes are only on this computer. With a Google account they are saved in your Drive and open on your other computers.'),
      info.user ? h('div', { cls: 'row' }, h('button', { cls: 'btn sm', onclick: () => api.syncNow() }, 'Sync now'), h('button', { cls: 'btn sm', onclick: async () => { save(true); apply(await api.signOut()); sheet.close(); swap(); } }, 'Sign out')) : googleBtn()),
    h('section', { cls: 'set' }, h('h3', {}, 'Claude'),
      h('p', {}, linked() ? `Connected, last visit: ${ago(info.claude.at)}.` : 'It asks you questions, puts together goals and steps and writes them here.'),
      h('div', { cls: 'row' }, claudeBtn(linked() ? 'Plan goals' : 'Connect Claude', 'plan'), info.claude?.on && h('button', { cls: 'btn sm', onclick: async () => { await api.claudeOff(); info.claude = { on: false, at: 0 }; settings(); } }, 'Disconnect'))),
    h('section', { cls: 'set' }, h('h3', {}, 'What to open when you start working'), h('p', {}, 'These open when you press Start working.'),
      info.launch.map((l, i) => h('div', { cls: 'line' }, face(l), h('span', { title: l.target }, l.name), h('button', { 'aria-label': `Remove ${l.name}`, onclick: async () => { await putLaunch(info.launch.filter((_, j) => j !== i)); settings(); } }, icon('x')))),
      h('button', { cls: 'btn sm', style: 'margin-top:8px', onclick: pickApp }, icon('plus'), 'Add')),
    h('section', { cls: 'set' }, h('h3', {}, 'YouTube in What’s new'), h('p', {}, 'The best finds from GitHub and Hacker News go there too.'),
      info.channels.map((c) => h('div', { cls: 'line' }, h('span', { cls: 'ph' }, c.name[0].toUpperCase()), h('span', {}, c.name), h('button', { 'aria-label': `Remove ${c.name}`, onclick: async () => { info.channels = await api.removeChannel(c.id); settings(); } }, icon('x')))), h('div', { style: 'margin-top:8px' }, ch)),
    h('section', { cls: 'set' }, h('h3', { style: 'margin-bottom:10px' }, 'By itself, no buttons'),
      flag('Open Savepoint when Windows starts', info.autostart, async (v) => (info.autostart = await api.setAutostart(v))),
      flag('And open work apps right away', info.autorun, async (v) => { await api.setOption({ name: 'autorun', value: v }); return (info.autorun = v); }),
      flag('Show the step and time on top of windows while you work', info.islandOn, async (v) => { await api.setOption({ name: 'island', value: v }); return (info.islandOn = v); }),
      info.hotkey && h('p', { style: 'margin:12px 0 0' }, 'Quick note from any app: ', keys(info.hotkey))),
    h('section', { cls: 'set', style: 'padding-bottom:0' }, h('h3', { style: 'margin-bottom:12px' }, 'My data'), h('div', { cls: 'row' }, h('button', { cls: 'btn sm', onclick: async () => { save(true); if (await api.exportData()) toast('File saved'); } }, 'Download a copy'), h('button', { cls: 'btn sm', onclick: () => load(err) }, 'Load from a file'))), err);
}

// ——— shell ———
const TABS = [['today', 'flame', 'Today'], ['goals', 'mountain-snow', 'Goals'], ['diary', 'book-open', 'Diary'], ['path', 'route', 'Path']];
// Smooth transition between screens
function swap() { render(); view.classList.remove('in'); void view.offsetWidth; view.classList.add('in'); }
function go(t) { if (saveTimer) save(true); closeNews(); tab = t; if (t === 'diary') { day = null; month = null; } swap(); view.scrollTop = 0; }
function render() {
  if (sheet.open) return;
  const inside = !!info.account, setup = inside && !S.now.title && !Object.keys(S.nodes).length, bare = !inside || setup;
  const v = bare ? 'welcome' : run ? 'focus' : tab, top = $('.scroll')?.scrollTop;
  document.body.dataset.v = v;
  scene.on = v !== 'goals' && v !== 'diary'; scene.slow = v === 'path'; scene.level = run?.start ? 1.9 : 1; stars();
  rail.hidden = bare;
  rail.replaceChildren(...TABS.map(([id, i, t]) => h('button', { 'aria-current': tab === id ? 'page' : null, 'aria-label': t, onclick: () => go(id) }, icon(i), h('span', {}, t))), h('button', { 'aria-label': 'Settings', onclick: settings }, icon('settings-2'), h('span', {}, 'Settings')));
  view.replaceChildren(...[!inside ? viewWelcome() : setup ? viewSetup() : run ? viewToday() : { today: viewToday, goals: viewGoals, diary: viewDiary, path: viewPath }[tab]()].flat());
  live(); fresh();
  if (top) { const s = $('.scroll'); if (s) s.scrollTop = top; }
}
function apply(snap) { info = snap; S = snap.state; if (!feed && info.account) setTimeout(() => news(), 50); goalId = day = month = null; }
const typing = () => /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName);

api.onWork((w) => { info.work = w; Object.assign(S.sessions, w.sessions); live(); });
api.onSync((s) => { info.sync = s; const p = $('#sync'); if (p && info.user) p.textContent = syncText(); });
api.onState((next) => { S = mergeState(next, S); if (typing()) view.addEventListener('focusout', () => setTimeout(() => { if (!typing()) render(); }, 200), { once: true }); else render(); });
let shown = today(), sized;
setInterval(() => { if (today() !== shown && !typing()) { shown = today(); render(); } }, 60_000);
addEventListener('resize', () => { clearTimeout(sized); sized = setTimeout(() => { if (tab === 'goals' && !run && !typing()) render(); }, 120); });
for (const n of ['focus', 'blur']) addEventListener(n, () => document.body.classList.toggle('away', !document.hasFocus()));
addEventListener('beforeunload', () => { if (saveTimer) save(true); });
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && drawer.classList.contains('on')) closeNews();
  if (e.ctrlKey && '1234'.includes(e.key) && info.account && !run && !sheet.open) go(TABS[e.key - 1][0]);
});
if (run && (run.acc == null || elapsed() > 12 * 3600e3)) { run = null; localStorage.removeItem('run'); }
const news = () => { if (info.account) api.news(false).then((f) => { feed = f; fresh(); }, () => {}); };
setInterval(news, 30 * 60_000);
api.init().then((snap) => { apply(snap); if (run?.start) api.focus(true); swap(); news(); });
}
