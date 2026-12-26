const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { empty, Model } = require('../ui/merge');
const claude = require('../claude');
const plan = { goals: [{ title: 'Find a job', why: 'I want my own place', steps: [{ title: 'Update my CV' }, { title: 'Build a portfolio', steps: [{ title: 'Describe a project' }, { title: 'Publish the site' }] }] }, { title: 'Learn Finnish', status: 'later' }, { title: 'Finish the course', status: 'done', done_on: '2026-05-10', steps: [{ title: 'Pass the exam' }] }] };

test('Claude: plans goals, tracks steps, and everything can be undone', () => {
  const S = empty(); let n = 0; const uid = () => 'i' + n++;
  const made = claude.run(S, 'create_goals', plan, 1000, uid);
  assert.equal(made.say, 'Claude added 3 goals and 5 steps');
  const [job, fi, course] = Model.kids(S, null);
  assert.deepEqual([job.state, fi.state, course.done, Model.leaves(S, course.id)[0].done], ['now', 'later', true, true]);
  assert.equal(new Date(course.doneAt).getFullYear(), 2026);
  const [cv, site] = Model.kids(S, job.id);
  assert.throws(() => claude.run(S, 'set_current_step', { step_id: site.id }, 1500), /no steps inside/);
  claude.run(S, 'set_current_step', { step_id: cv.id, first_action: 'opening the file' }, 2000);
  assert.equal(Model.current(S).title, 'Update my CV'); assert.equal(Model.current(S).first, 'opening the file');
  const fin = claude.run(S, 'update_items', { items: [{ id: cv.id, done: true }] }, 3000);
  assert.equal(fin.say, 'Claude checked off: Update my CV'); assert.equal(Model.current(S).title, 'Describe a project');
  claude.undo(S, [fin.back], 3500);
  assert.equal(S.nodes[cv.id].done, undefined); assert.equal(Model.current(S).title, 'Update my CV');
  claude.run(S, 'reorder_steps', { parent_id: job.id, ids: [site.id] }, 4000);
  assert.deepEqual(Model.kids(S, job.id).map((x) => x.id), [site.id, cv.id]);
  const gone = claude.run(S, 'delete_items', { ids: [job.id] }, 5000);
  assert.equal(Model.current(S), null); assert.equal(Model.kids(S, null).length, 2);
  S.nodes[cv.id] = { ...S.nodes[cv.id], del: false, t: 'Fixed it myself', at: 5500 };
  claude.undo(S, [gone.back], 6000);
  assert.equal(Model.kids(S, null).length, 3); assert.equal(S.nodes[cv.id].t, 'Fixed it myself');
  const T = empty(), did = [], go = (op, a, at) => { const r = claude.run(T, op, a, at, uid); did.push(r.back); return r.out; };
  const g = go('create_goals', { goals: [{ title: 'Goal', steps: [{ title: 'Step' }] }] }, 1).created[0]; go('update_items', { items: [{ id: g.id, title: 'Another' }] }, 2); go('set_current_step', { step_id: g.steps[0].id }, 3);
  claude.undo(T, did, 4); claude.undo(T, did, 5); assert.equal(T.nodes[g.id].t, 'Goal'); assert.equal(Model.current(T), null);
  claude.undo(T, did, 6); assert.equal(Model.alive(T).length, 0); claude.undo(T, did, 7); // one at a time, back to empty
  assert.throws(() => claude.run(S, 'add_steps', { parent_id: 'nope', steps: [{ title: 'x' }] }), /get_overview/);
});

test('Claude: adds to the diary without overwriting; the overview returns goals, diary and time', () => {
  const now = Date.parse('2026-12-25T15:00:00'), S = { ...empty(), diary: { '2026-12-25': { did: 'Read in the morning', at: 1 } }, sessions: { a: { day: '2026-12-25', min: 50, app: 'T3 Code', at: 1 } }, auto: { '2026-12-24': { git: [{ r: 'site', m: 'first' }], at: 1 } } };
  const r = claude.run(S, 'write_diary', { did: 'Made a plan', good: 'It got clear' }, now);
  assert.equal(S.diary['2026-12-25'].did, 'Read in the morning\nMade a plan');
  claude.run(S, 'create_goals', plan, now);
  const o = claude.run(S, 'get_overview', {}, now).out;
  assert.deepEqual([o.goals[0].steps_done, o.goals[2].steps_done, o.work_time[0].apps['T3 Code'], o.commits[0].message, o.diary[0].good], ['0/3', '1/1', 50, 'first', 'It got clear']);
  claude.undo(S, [r.back], now + 1); assert.equal(S.diary['2026-12-25'].did, 'Read in the morning'); assert.equal(S.diary['2026-12-25'].good, '');
});

test('Claude: sorts out the lines kept for later', () => {
  const S = { ...empty(), nodes: { g: { t: 'Goal', ord: 1, state: 'now', at: 1 }, a: { t: 'Step', p: 'g', ord: 2, at: 1 }, n: { t: 'Ask about fonts', p: 'later', ord: 3, at: 1 }, m: { t: 'Warmer orange', p: 'later', ord: 4, at: 1 } } };
  assert.deepEqual(claude.run(S, 'get_overview', {}, 5).out.for_later, [{ id: 'm', text: 'Warmer orange' }, { id: 'n', text: 'Ask about fonts' }]);
  const r = claude.run(S, 'update_items', { items: [{ id: 'n', title: 'Ask the client about fonts', move_to: 'g' }] }, 6);
  assert.deepEqual([Model.kids(S, 'g').map((x) => x.t), Model.later(S).length], [['Step', 'Ask the client about fonts'], 1]);
  claude.undo(S, [r.back], 7); assert.deepEqual([S.nodes.n.p, S.nodes.n.t, Model.kids(S, 'g').length], ['later', 'Ask about fonts', 1]);
  claude.run(S, 'delete_items', { ids: ['m'] }, 8); assert.equal(Model.later(S).length, 1);
  assert.throws(() => claude.run(S, 'update_items', { items: [{ id: 'a', move_to: 'g' }] }, 9), /for_later lines only/); assert.throws(() => claude.run(S, 'add_steps', { parent_id: 'n', steps: [{ title: 'x' }] }, 9), /get_overview/);
});

test('Claude: the built extension talks to the app over the local pipe', async (t) => {
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js'), { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-')), S = empty(); let hello = 0;
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(__dirname, '../connector/bundle/server/index.js')], env: { ...process.env, SAVEPOINT_DATA: dir } }));
  t.after(() => client.close());
  assert.match(client.getInstructions(), /get_overview first/);
  assert.equal((await client.listTools()).tools.length, 8);
  const off = await client.callTool({ name: 'get_overview', arguments: {} });
  assert.equal(off.isError, true); assert.match(off.content[0].text, /not running/);
  const stop = claude.serve(dir, (op, a) => { if (op === 'hello') return ++hello; return claude.run(S, op, a).out; });
  await new Promise((r) => setTimeout(r, 5600));
  assert.equal(hello, 1); // found the app even though it opened later
  const made = JSON.parse((await client.callTool({ name: 'create_goals', arguments: plan })).content[0].text);
  assert.equal(made.created[0].steps[1].steps.length, 2); assert.equal(Model.kids(S, null).length, 3);
  const bad = await client.callTool({ name: 'create_goals', arguments: { goals: [{ why: 'no title' }] } });
  assert.equal(bad.isError, true); assert.equal(Model.kids(S, null).length, 3);
  assert.equal((await client.listPrompts()).prompts.length, 2);
  stop(); assert.equal(fs.existsSync(path.join(dir, 'claude.json')), false);
});

test('Claude: undo takes back only its own words and fields', () => {
  const S = empty(); S.diary['2026-12-25'] = { did: 'Mine', at: 1 }; S.nodes.g = { t: 'Goal', p: null, ord: 1, at: 1 };
  const now = new Date('2026-12-25T12:00').getTime(), w = claude.run(S, 'write_diary', { did: 'From Claude', next: 'Plan' }, now);
  S.diary['2026-12-25'] = Model.edit(S.diary['2026-12-25'], { did: 'Mine, longer\nFrom Claude\nand more' }, now + 1);
  claude.undo(S, [w.back], now + 2); assert.equal(S.diary['2026-12-25'].did, 'Mine, longer\nand more'); assert.equal(S.diary['2026-12-25'].next, '');
  const e = claude.run(S, 'update_items', { items: [{ id: 'g', title: 'New name', why: 'Because' }] }, now + 3);
  S.nodes.g = Model.edit(S.nodes.g, { t: 'My name' }, now + 4); claude.undo(S, [e.back], now + 5); assert.equal(S.nodes.g.t, 'My name'); assert.equal(S.nodes.g.why, undefined);
});
