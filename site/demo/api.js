// The website demo: the app's own interface (ui/) with made-up data. This file stands in for main.js and saves nothing.
{
const T = Date.now(), DAY = 864e5, today = Model.today(), noon = new Date(today + 'T12:00').getTime(), day = (n) => Model.key(new Date(noon - n * DAY));
const S = empty(), on = {}, tell = (name, v) => on[name]?.(v);
let n = 0; const add = (t, p, more = {}) => { const id = 'd' + ++n; S.nodes[id] = { t, p, ord: T + n, at: T, ...(p ? {} : { state: 'now' }), ...more }; return id; };
const goal = (t, steps, more) => { const g = add(t, null, more); return steps.map(([s, ago]) => add(s, g, ago ? { done: true, doneAt: T - ago * DAY } : {})); };
const mine = goal('Open my own studio', [['Build a portfolio of three projects', 20], ['Talk to five clients', 6], ['Make the first website mockup'], ['Set a price and send the offer'], ['Deliver the first order']], { why: 'I want to pick my projects and work with people I trust.' });
goal('Learn Finnish to B1', [['Finish chapter 6', 14], ['Order coffee without English', 9], ['Finish chapter 7'], ['Write to a neighbour'], ['Pass a practice test']]);
goal('Run 10 kilometres', [['Run 3 km without stopping'], ['Run 5 km'], ['Run 10 km']]);
goal('Finish the typography course', [['Set a book page', 40], ['Draw a poster', 34]], { done: true, doneAt: T - 34 * DAY });
goal('Take part in an exhibition', [['Choose five works']], { state: 'later' });
['Ask the bakery about their old sign', 'Try a warmer orange'].forEach((t, i) => add(t, 'later', { ord: T - i }));
S.profile = { name: 'Lena', at: T }; S.now = { id: mine[2], first: 'opening Figma and drawing the grid', at: T - DAY };
[['Call with the bakery.\nPicked references and colours\nfor the first mockup.', 'The client picked\nthe theme herself', 'Lost an hour to the feed\nafter lunch', 'Draw the home page'],
  ['Wrote down the questions for the bakery.', 'Quiet morning, two hours in a row', 'Started late', 'Draw the main screen'],
  ['Two client calls.', 'Clear brief', '', 'Questions for the bakery'], ['Sorted the portfolio.', 'Three strong projects', '', 'Call the clients'], null, ['Sketches.', '', '', '']]
  .forEach((d, i) => { if (d) S.diary[day(i)] = { did: d[0], good: d[1], bad: d[2], next: d[3], at: T }; });
S.practice.start = { min: 360 * 60, ord: 0, at: T }; [[1, 90], [2, 120], [4, 45], [5, 150], [8, 60], [9, 200], [12, 95], [15, 180]].forEach(([d, min], i) => { S.practice['p' + i] = { min, day: day(d), ord: noon - d * DAY, at: T }; });
S.auto[today] = { git: [{ r: 'bakery-site' }, { r: 'bakery-site' }, { r: 'bakery-site' }], at: T };
let r = 7; const rnd = () => (r = r * 16807 % 2147483647) / 2147483647;
for (let i = 0; i < 350; i++) {
  const free = new Date(noon - i * DAY).getDay() % 6 === 0; if (i > 3 && rnd() < (free ? .75 : .3)) continue;
  [['Figma', i ? Math.round(40 + rnd() * 170 * (1 - i / 420)) : 145], ['VS Code', i ? Math.round(rnd() * 60) : 35]].forEach(([app, min]) => { S.sessions[app + i] = { day: day(i), title: 'Make the first website mockup', app, min, sec: min * 60, at: T }; });
}
const work = { active: true, app: 'Figma', today: 145 * 60, sessions: {} };
const info = { state: S, sync: { status: 'off' }, launch: [], places: {}, account: 'demo', user: null, googleReady: true, autostart: true, channels: [], claude: { on: true, at: T }, hotkey: null, autorun: false, islandOn: true, quickUsed: true, work };
const only = async () => { throw new Error('This is a demo. It works in the installed app.'); };
let state = S, undo = null;
// Claude's part is played here: it adds something, and Undo takes it back.
function claude({ kind, title }) {
  const at = Date.now(), next = structuredClone(state), g = kind === 'goal' && Model.kids(next, null).find((x) => x.t === title), made = [];
  const put = (t, p, i) => { const id = 'c' + at + i; next.nodes[id] = { t, p, ord: at + i, at, ...(p ? {} : { state: 'now' }) }; made.push(id); return id; };
  if (kind === 'week') { const e = next.diary[today]; next.diary[today] = Model.edit(e, { next: 'Two hours of mockup before opening the feed' }); undo = () => { state.diary[today] = Model.edit(state.diary[today], { next: e?.next || '' }); }; }
  else { const home = g ? g.id : put('Get the first three clients', null, 0); (g ? ['Ask one person for feedback', 'Set a date to finish'] : ['Write to five people I know', 'Show the bakery site as an example', 'Agree on the first call']).forEach((t, i) => put(t, home, i + 1)); undo = () => made.forEach((id) => { state.nodes[id] = Model.edit(state.nodes[id], { del: true }); }); }
  state = next; tell('state', structuredClone(next));
  tell('claude', { at, say: kind === 'week' ? 'Claude wrote a plan for tomorrow in the diary' : g ? 'Claude added 2 steps' : 'Claude added 1 goal and 3 steps' });
}
localStorage.removeItem('run'); setInterval(() => tell('work', work), 3000);
globalThis.api = {
  init: async () => info, save: async (s) => { state = structuredClone(s); }, news: async () => ({ items: [] }), focus: async () => {}, runLaunch: async () => [], runOne: async () => '',
  signIn: only, importData: only, addChannel: only, exportData: async () => false, pickProgram: async () => null, setLaunch: async () => {}, setOption: async () => {}, setAutostart: async (v) => v, claudeOff: async () => {},
  programs: async () => ['Figma', 'VS Code', 'Terminal', 'Blender', 'Notion', 'Spotify'].map((name) => ({ name, target: name })), icons: async (l) => Object.fromEntries(l.map((t) => [t, null])),
  claudeAsk: async (q) => { setTimeout(claude, 1500, q); }, claudeConnect: async () => { setTimeout(() => tell('claude', { at: Date.now() }), 1200); return 'opened'; },
  claudeUndo: async () => { undo?.(); undo = null; tell('state', structuredClone(state)); return null; }, openLink: async (url) => { window.open(url, '_blank', 'noopener'); },
  onState: (f) => { on.state = f; }, onSync: (f) => { on.sync = f; }, onWork: (f) => { on.work = f; }, onClaude: (f) => { on.claude = f; }, onMorning: () => {}, pathOf: () => '',
};
}
