const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const { mergeState, empty, Model } = require('../ui/merge');
const google = require('../google');

test('merge: newer wins, deletions stay deleted, nothing gets lost', () => {
  const a = { ...empty(), nodes: { x: { t: 'old', at: 1 }, y: { del: true, at: 5 } }, diary: { '2026-12-24': { did: 'a', at: 2 } } };
  const b = { ...empty(), nodes: { x: { t: 'new', at: 2 }, y: { t: 'alive', at: 3 }, z: { t: 'z', at: 1 } } };
  for (const m of [mergeState(a, b), mergeState(b, a)]) {
    assert.equal(m.nodes.x.t, 'new');
    assert.equal(m.nodes.y.del, true);
    assert.equal(m.nodes.z.t, 'z');
    assert.equal(m.diary['2026-12-24'].did, 'a');
  }
  assert.deepEqual(mergeState(a, null).nodes, a.nodes);
});

// Another computer: the same rules, another author.
function computer() { const f = require.resolve('../ui/merge'); delete require.cache[f]; const m = require('../ui/merge'); return m; }
const D = '2026-12-25', both = (x, y) => { const m = mergeState(x, y); assert.deepEqual(JSON.parse(JSON.stringify(mergeState(y, x))), JSON.parse(JSON.stringify(m))); assert.deepEqual(JSON.parse(JSON.stringify(mergeState(m, x))), JSON.parse(JSON.stringify(m))); return m; };

test('merge: two computers in one diary day and one step, nothing is overwritten', () => {
  const { Model: A } = computer(), { Model: B } = computer(), day = (r) => ({ ...empty(), diary: { [D]: r } }), node = (r) => ({ ...empty(), nodes: { n: r } });
  const old = { did: 'morning', at: 50 }, a = A.edit(old, { good: 'sun' }, 100), b = B.edit(old, { bad: 'rain' }, 155), m = both(day(a), day(b)).diary[D];
  assert.deepEqual([m.did, m.good, m.bad], ['morning', 'sun', 'rain']);
  const x = A.edit(old, { did: 'morning, long entry' }, 100), y = B.edit(old, { did: 'morning\nquick note' }, 155), t = both(day(x), day(y)).diary[D];
  assert.equal(t.did, 'morning, long entry\nquick note');
  assert.equal(both(day(t), day(A.edit(t, { did: 'rewritten' }, 200))).diary[D].did, 'rewritten'); // had seen both, so it replaces both
  let z = x; for (let i = 0; i < 4; i++) { const n = A.edit(z, { did: z.did + i }, 101 + i); assert.equal(both(day(z), day(n)).diary[D].did, n.did); z = n; } // typing on does not double the text
  const s = { t: 'CV', p: 'g', ord: 1, at: 50 }, r = both(node(A.edit(s, { t: 'CV v2' }, 101)), node(B.edit(s, { done: true }, 100))).nodes.n;
  assert.deepEqual([r.t, r.done], ['CV v2', true]);
  assert.equal(both(node(B.edit(s, { del: true }, 100)), node(A.edit(s, { t: 'CV v3' }, 101))).nodes.n.del, true);
  const ahead = B.edit(undefined, { next: 'clock ahead' }, 9e12); assert.equal(both(day(ahead), day(A.edit(ahead, { next: 'fixed' }, 100))).diary[D].next, 'fixed');
  assert.deepEqual(Object.keys(mergeState(empty(), { nodes: { a: null, b: 'x', c: { t: 'c', at: 1 } }, diary: null }).nodes), ['c']); // damaged records are skipped
});

test('model: the main step follows deleted, reached and put off goals, and steps with parts', () => {
  const S = { ...empty(), nodes: { g: { t: 'Goal', ord: 1, state: 'now' }, a: { t: 'A', p: 'g', ord: 1 }, b: { t: 'B', p: 'g', ord: 2 }, a1: { t: 'A1', p: 'a', ord: 1 }, a2: { t: 'A2', p: 'a', ord: 2 }, h: { t: 'Other', ord: 2, state: 'now' }, c: { t: 'C', p: 'h', ord: 1 } }, now: { id: 'a', at: 1 } }, cur = () => Model.current(S)?.id;
  assert.equal(cur(), 'a1'); // a step with parts stands for its first open part
  Model.complete(S, 'a1', true, 5); assert.equal(cur(), 'a2'); Model.complete(S, 'a2', true, 6); assert.equal(cur(), 'b');
  S.nodes.g.state = 'later'; assert.equal(Model.current(S), null); S.nodes.g.state = 'now'; assert.equal(cur(), 'b'); // the choice is kept
  S.nodes.g.del = true; assert.equal(Model.current(S), null); assert.equal(Model.alive(S).length, 2); assert.equal(Model.next(S, 'b').id, 'c');
  S.nodes.g.del = false; Model.complete(S, 'b', true, 7); assert.equal(cur(), 'c'); assert.equal(S.now.goal, 'g');
  S.nodes.c.first = 'opening the file'; assert.equal(Model.current(S).first, 'opening the file'); // every step keeps its own line
  S.nodes.x = { t: 'loop', p: 'y', ord: 1 }; S.nodes.y = { t: 'loop', p: 'x', ord: 1 }; assert.equal(Model.rootOf(S, 'x'), null);
  assert.equal(Model.today(new Date(2026, 11, 26, 3, 59)), '2026-12-25'); assert.equal(Model.today(new Date(2027, 2, 28, 4, 30)), '2027-03-28');
});

test('practice: the sum and the level come from the records that are not deleted', () => {
  const S = { ...empty(), practice: { start: { min: 24000, ord: 0, at: 1 }, a: { min: 25, day: D, ord: 2, at: 2 }, b: { min: 600, day: D, ord: 3, at: 3, del: true } } }, p = Model.practice(S);
  assert.deepEqual([p.min, p.level, p.part, p.started, p.list.map((r) => r.id)], [24025, 4, 25 / 6000, true, ['a', 'start']]);
  const at = (min) => { const { level, part } = Model.practice({ ...empty(), practice: { a: { min, ord: 1, at: 1 } } }); return [level, part]; };
  assert.deepEqual([at(5999), at(6000), at(9000)], [[0, 5999 / 6000], [1, 0], [1, .5]]);
  assert.deepEqual(Model.practice(empty()), { list: [], min: 0, level: 0, part: 0, started: false });
});

test('practice: records from two computers add up, a deletion stays, the start is counted once', () => {
  const { Model: A } = computer(), { Model: B } = computer(), of = (practice) => ({ ...empty(), practice }), start = A.edit(undefined, { min: 24000, ord: 0 }, 50);
  const m = both(of({ start, a: { min: 30, ord: 1, at: 60 } }), of({ start: B.edit(start, { min: 25200 }, 70), b: { min: 45, ord: 2, at: 65 } }));
  assert.equal(Model.practice(m).min, 25200 + 30 + 45);
  const cut = both(of({ a: A.edit(m.practice.a, { del: true }, 80) }), m); assert.equal(Model.practice(cut).min, 25200 + 45);
  assert.deepEqual(mergeState({ v: 1, nodes: {} }, m).practice, m.practice); // data from an older version has no such map
});

test('client file: accepts Desktop, rejects Web', () => {
  assert.equal(google.parseClient('{"installed":{"client_id":"i","client_secret":"s"}}').id, 'i');
  assert.throws(() => google.parseClient('{"web":{"client_id":"i"}}'));
});

test('sign-in and Drive against a fake Google', async (t) => {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  let challenge, file = null, body = '';
  const json = (v, status = 200) => new Response(typeof v === 'string' ? v : JSON.stringify(v), { status });
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url);
    if (u.hostname === '127.0.0.1') return real(url, init);
    if (u.href === 'https://oauth2.googleapis.com/token') {
      const p = init.body;
      if (p.get('grant_type') === 'refresh_token') return json({ access_token: 'A2', expires_in: 3600 });
      assert.equal(crypto.createHash('sha256').update(p.get('code_verifier')).digest('base64url'), challenge);
      return json({ access_token: 'A', refresh_token: 'R', expires_in: 3600, scope: 'openid https://www.googleapis.com/auth/drive.appdata' });
    }
    if (u.pathname === '/v1/userinfo') return json({ sub: '42', given_name: 'Test', email: 't@example.com' });
    if (init.method === 'POST') { file = 'F'; return json({ id: file }); }
    if (init.method === 'PATCH') { body = init.body; return json({ id: file }); }
    if (u.searchParams.get('alt') === 'media') return json(body);
    return json({ files: file ? [{ id: file }] : [] });
  };
  let bad;
  const s = await google.signIn({ id: 'i', secret: 's' }, async (url) => {
    const q = new URL(url).searchParams;
    challenge = q.get('code_challenge');
    bad = (await real(`${q.get('redirect_uri')}/?code=c&state=foreign`)).status;
    await real(`${q.get('redirect_uri')}/?code=c&state=${q.get('state')}`);
  });
  assert.equal(bad, 400);
  assert.equal(s.user.id, '42');
  s.expires = 0;
  assert.equal(await google.accessToken({ id: 'i' }, s), 'A2');
  assert.equal((await google.readRemote('A')).id, null);
  await google.writeRemote('A', null, { v: 1, nodes: {} });
  assert.deepEqual((await google.readRemote('A')).state, { v: 1, nodes: {} });
  body = '';
  assert.equal((await google.readRemote('A')).state, null);
});

test('news: parses the YouTube feed and picks exactly five cards', () => {
  const news = require('../news');
  const v = news.parseFeed('<feed><entry><yt:videoId>abc-123_X</yt:videoId><title>A &amp; B</title><link rel="alternate" href="https://www.youtube.com/watch?v=abc-123_X"/><author><name>Theo</name></author><published>2026-12-24T10:00:00+00:00</published></entry><entry><yt:videoId>sss</yt:videoId><title>S</title><link href="https://www.youtube.com/shorts/sss"/><published>2026-12-24T10:00:00+00:00</published></entry></feed>');
  assert.equal(v.length, 1);
  assert.equal(v[0].title, 'A & B');
  assert.deepEqual(news.pickFive([[1, 2], [3, 4, 5, 6], [7]]), [1, 3, 7, 2, 4]);
});

test('time tracking: counts work apps, not games or idle time', () => {
  const { Tracker, nameOf } = require('../work');
  const S = { ...empty(), nodes: { g: { t: 'Goal', ord: 1, state: 'now' }, a: { t: 'Step', p: 'g', ord: 2 } }, now: { id: 'a', at: 1 } };
  const t = new Tracker('pc'); let now = Date.parse('2026-12-25T12:00:00');
  const run = (exe, sec, idle = 0) => { let r; for (let i = 0; i < sec; i += 3) r = t.tick(S, { now: (now += 3000), exe, idle }); return r; };
  run('C:\\Apps\\T3 Code (Nightly).exe', 600);
  assert.equal(run('C:\\Games\\GTA6.exe', 120).active, true); // a short break keeps the session going
  assert.equal(run('C:\\Games\\GTA6.exe', 120).active, false);
  run('C:\\Blender\\blender.exe', 300, 900); // the app is open but nobody is there
  const s = Object.values(S.sessions);
  assert.equal(s.length, 1);
  assert.deepEqual([s[0].app, s[0].title, s[0].min], ['T3 Code', 'Step', 10]);
  t.manual = true; run('', 300, 600); // reading a book
  assert.equal(Object.values(S.sessions).reduce((a, x) => a + x.min, 0), 15); assert.equal(s[0].step, 'a');
  run('C:\\Chrome\\chrome.exe', 60); assert.ok(Object.values(S.sessions).some((x) => x.app === 'Other apps')); assert.ok(run('C:\\Games\\GTA6.exe', 30).away > 60);
  t.manual = false; assert.equal(t.tick(S, { now: (now += 3000), exe: 'chrome.exe', idle: 0, web: true }).app, 'Chrome'); // the goal has a page to open
  assert.equal(nameOf('C:\\x\\Code.exe'), 'VS Code'); assert.equal(nameOf('pycharm64.exe'), 'PyCharm'); assert.equal(nameOf('Godot_v4.3-stable_win64.exe'), 'Godot');
  // on a Mac the app in front is a bundle, and the same app has the same name as on Windows
  for (const [app, name] of [['Visual Studio Code', 'VS Code'], ['Utilities/Terminal', 'Terminal'], ['iTerm', 'iTerm2'], ['Adobe Photoshop 2026/Adobe Photoshop 2026', 'Photoshop'], ['PyCharm CE', 'PyCharm CE']]) { const f = `/Applications/${app}.app`; assert.deepEqual([t.isWork(f, []), nameOf(f)], [true, name]); }
  assert.equal(t.isWork('/Applications/Music.app', []), false); assert.equal(t.isWork('/Applications/Bear.app', ['/Applications/Bear.app']), true); assert.equal(t.tick(S, { now: (now += 3000), exe: '/Applications/Safari.app', idle: 0, web: true }).app, 'Safari');
  // Store apps are matched by package, not by the version in their folder
  const notes = 'C:\\Program Files\\WindowsApps\\Acme.Notes_4.2.0_x64__8wekyb3d8bbwe\\Notes.exe', store = ['shell:AppsFolder\\Acme.Notes_8wekyb3d8bbwe!App'];
  assert.equal(t.isWork(notes, store), true); assert.equal(t.isWork(notes, []), false); assert.equal(t.isWork('C:\\x\\Other.exe', store), false);
});

test('quick line: done closes the step and picks the next one', () => {
  const { quick } = require('../work');
  const S = { ...empty(), nodes: { g: { t: 'Goal', ord: 1, state: 'now' }, a: { t: 'First', p: 'g', ord: 2 }, b: { t: 'Second', p: 'g', ord: 3 } }, now: { id: 'a', at: 1 } };
  const r = quick(S, 'Done!', '', 'u', 10);
  assert.equal(r.next, 'Second'); assert.equal(S.nodes.a.done, true); assert.equal(S.now.id, 'b');
  quick(S, 'Done deal idea', 'diary', 'u', 11); quick(S, 'another thought', 'diary', 'u', 12);
  assert.equal(Object.values(S.diary)[0].did, 'Done deal idea\nanother thought');
  // by default a line waits for later: outside the goals, until a goal takes it in
  quick(S, 'Ask about fonts', '', 'n', 12); assert.deepEqual([Model.later(S).map((x) => x.t), Model.alive(S).some((x) => x.id === 'n'), Object.values(S.diary).length], [['Ask about fonts'], false, 1]);
  const T = { ...S, nodes: { ...S.nodes, n: Model.edit(S.nodes.n, { p: 'g' }, 13) } }; assert.deepEqual([Model.later(T).length, Model.kids(T, 'g').map((x) => x.id)], [0, ['a', 'b', 'n']]);
  assert.equal(mergeState(S, T).nodes.n.p, 'g'); assert.equal(Model.later({ ...S, nodes: { n: { ...S.nodes.n, del: true } } }).length, 0);
  quick(S, 'Third', 'step', 'c', 13); assert.equal(S.nodes.c.p, 'g');
  quick(S, 'сделала', '', 'u', 14); assert.equal(S.now.id, 'c');
  S.nodes.g.del = true; assert.equal(quick(S, 'Lost?', 'step', 'd', 15).say, 'Made it the main step'); assert.equal(S.nodes.d, undefined); // never under a deleted goal
});

test('commits: finds repositories on disk, worktrees included', async () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { execFileSync } = require('node:child_process');
  const git = require('../git'), home = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-')), dir = path.join(home, 'Documents', 'site');
  fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(path.join(home, 'node_modules', 'x', '.git'), { recursive: true });
  const g = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=K', '-c', 'user.email=k@x', '-c', 'commit.gpgsign=false', ...a], { cwd, stdio: 'ignore' });
  g(dir, 'init'); g(dir, 'commit', '--allow-empty', '-m', 'first'); g(dir, 'worktree', 'add', path.join(home, 'wt'), '-b', 'branch'); g(path.join(home, 'wt'), 'commit', '--allow-empty', '-m', 'from agent');
  const repos = await git.findRepos(home); assert.deepEqual(repos, [dir]);
  const all = Object.values(await git.commits(repos, Date.now() - 864e5)).flat();
  assert.deepEqual(all.map((c) => c.m).sort(), ['first', 'from agent']); assert.equal(all[0].r, 'site');
  assert.deepEqual(await git.commits(repos, Date.now() + 864e5), {});
  // a rewritten commit counts once, and what is already known stays after its worktree is gone
  const day = Object.keys(await git.commits(repos, Date.now() - 864e5))[0], known = await git.commits(repos, Date.now() - 864e5);
  g(dir, 'worktree', 'remove', '--force', path.join(home, 'wt')); g(dir, 'commit', '--amend', '--allow-empty', '-m', 'first, fixed');
  assert.deepEqual((await git.commits(repos, Date.now() - 864e5, known))[day].map((c) => c.m).sort(), ['first, fixed', 'from agent']);
  const S = { ...empty(), auto: { [day]: { git: [{ r: 'site', m: 'first' }, { r: 'site', m: 'only here' }], at: 1 }, [`${day}.pc`]: { git: known[day], at: 2 } } }; assert.equal(Model.commits(S, day).length, 3);
  fs.rmSync(home, { recursive: true });
});
