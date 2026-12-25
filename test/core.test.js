const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const { mergeState, empty } = require('../ui/merge');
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
  assert.equal(Object.values(S.sessions).reduce((a, x) => a + x.min, 0), 15);
  assert.equal(nameOf('C:\\x\\Code.exe'), 'VS Code');
});

test('quick line: done closes the step and picks the next one', () => {
  const { quick } = require('../work');
  const S = { ...empty(), nodes: { g: { t: 'Goal', ord: 1, state: 'now' }, a: { t: 'First', p: 'g', ord: 2 }, b: { t: 'Second', p: 'g', ord: 3 } }, now: { id: 'a', at: 1 } };
  const r = quick(S, 'Done!', '', 'u', 10);
  assert.equal(r.next, 'Second'); assert.equal(S.nodes.a.done, true); assert.equal(S.now.id, 'b');
  quick(S, 'Done deal idea', '', 'u', 11); quick(S, 'another thought', '', 'u', 12);
  assert.equal(Object.values(S.diary)[0].did, 'Done deal idea\nanother thought');
  quick(S, 'Third', 'step', 'c', 13); assert.equal(S.nodes.c.p, 'g');
  quick(S, 'готово', '', 'u', 14); assert.equal(S.now.id, 'c');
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
  fs.rmSync(home, { recursive: true });
});
