// Bridge to Claude. The extension inside Claude talks to this local pipe; nothing here faces the internet.
const net = require('node:net');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { Model } = require('./ui/merge');

const text = (v, max = 400) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const isDay = (d) => /^\d{4}-\d\d-\d\d$/.test(d || '') && Model.key(new Date(d + 'T12:00')) === d;
const noon = (d) => (isDay(d) ? new Date(d + 'T12:00').getTime() : null);
const need = (S, id, later) => { const n = S.nodes[id]; if (!n || !Model.rootOf(S, id) && !(later && n.p === 'later' && !n.del)) throw new Error(`No item with id "${id}". Call get_overview to see current ids.`); return n; };

function overview(S, { days = 7 }, now) {
  const last = Array.from({ length: Math.min(60, Math.max(1, days)) }, (_, i) => Model.today(now - i * 864e5));
  const step = (n) => { const sub = Model.kids(S, n.id); return { id: n.id, title: n.t, ...(n.first && { first_action: n.first }), ...(sub.length ? { steps: sub.map(step) } : { done: !!n.done }) }; };
  const cur = Model.current(S), time = {};
  for (const s of Object.values(S.sessions)) if (last.includes(s.day)) { const d = (time[s.day] ||= { date: s.day, minutes: 0, apps: {} }), a = s.app || 'away from computer', min = (s.sec ?? s.min * 60) / 60; d.minutes += min; d.apps[a] = (d.apps[a] || 0) + min; }
  for (const d of Object.values(time)) { d.minutes = Math.round(d.minutes); d.apps = Object.fromEntries(Object.entries(d.apps).map(([a, m]) => [a, Math.round(m)]).filter(([, m]) => m)); }
  return {
    today: Model.today(now), name: S.profile.name || null,
    current_step: cur && { id: cur.id, title: cur.title, goal: cur.goal?.t || null, first_action: cur.first || null },
    goals: Model.kids(S, null).map((g) => { const l = Model.leaves(S, g.id); return { id: g.id, title: g.t, why: g.why || null, status: g.done ? 'done' : g.state || 'now', steps_done: `${l.filter((x) => x.done).length}/${l.length}`, steps: Model.kids(S, g.id).map(step) }; }),
    for_later: Model.later(S).map((n) => ({ id: n.id, text: n.t })),
    diary: last.flatMap((d) => { const e = S.diary[d], f = e && Object.fromEntries(['did', 'good', 'bad', 'next'].filter((k) => e[k]?.trim()).map((k) => [k, e[k]])); return f && Object.keys(f).length ? [{ date: d, ...f }] : []; }),
    work_time: Object.values(time).filter((d) => d.minutes).sort((a, b) => b.date.localeCompare(a.date)),
    commits: last.flatMap((d) => Model.commits(S, d).map((g) => ({ date: d, repo: g.r, message: g.m }))).slice(0, 40),
  };
}

// Changes the state and returns a reply for Claude, a line for the person and what is needed to undo it.
function run(S, op, a, now = Date.now(), uid = () => crypto.randomUUID().slice(0, 8)) {
  if (op === 'get_overview') return { out: overview(S, a, now) };
  const back = { at: now, nodes: {}, diary: {}, now: null };
  const put = (id, patch) => { if (!(id in back.nodes)) back.nodes[id] = S.nodes[id] || null; S.nodes[id] = S.nodes[id] ? Model.edit(S.nodes[id], patch, now) : { ...patch, at: now }; };
  const keepNow = () => { back.now ||= { ...S.now }; };
  let ord = now, made = 0;
  const add = (p, list, depth = 0) => (list || []).slice(0, 80).map((x) => {
    const t = text(x.title); if (!t) throw new Error('Every goal and step needs a title.');
    const id = uid(), sub = depth < 2 && x.steps?.length;
    put(id, { t, p, ord: ord++, ...(text(x.first_action) && { first: text(x.first_action) }), ...(x.done && !sub ? { done: true, doneAt: noon(x.done_on) } : {}) }); made++;
    return { id, title: t, ...(sub ? { steps: add(id, x.done ? x.steps.map((s) => ({ done: true, done_on: x.done_on, ...s })) : x.steps, depth + 1) } : {}) };
  });
  // Every record is kept as it was and as Claude left it.
  const done = (out, say) => { for (const id in back.nodes) back.nodes[id] = [back.nodes[id], { ...S.nodes[id] }]; if (back.now) back.now = [back.now, { ...S.now }]; return { out, say, back }; };

  if (op === 'create_goals') {
    const out = a.goals.slice(0, 30).map((g) => {
      const t = text(g.title); if (!t) throw new Error('Every goal needs a title.');
      const id = uid(), won = g.status === 'done';
      put(id, { t, why: text(g.why, 600), ord: ord++, state: g.status === 'later' ? 'later' : 'now', ...(won ? { done: true, doneAt: noon(g.done_on) } : {}) });
      return { id, title: t, steps: add(id, (g.steps || []).map((s) => (won ? { done: true, ...s } : s))) };
    });
    return done({ created: out }, `Claude added ${plural(out.length, 'goal', 'goals')}${made ? ` and ${plural(made, 'step', 'steps')}` : ''}`);
  }
  if (op === 'add_steps') {
    const p = need(S, a.parent_id);
    return done({ created: add(a.parent_id, a.steps) }, `Claude added ${plural(made, 'step', 'steps')}: ${p.t}`);
  }
  if (op === 'update_items') {
    for (const x of a.items) {
      const n = need(S, x.id, true), patch = {};
      if (x.move_to) { if (n.p !== 'later') throw new Error('"move_to" is for for_later lines only.'); need(S, x.move_to); Object.assign(patch, { p: x.move_to, ord: ord++ }); }
      if (text(x.title)) patch.t = text(x.title);
      if (typeof x.why === 'string') patch.why = text(x.why, 600);
      if (x.status) { if (n.p) throw new Error('"status" is for goals only. For a step use "done".'); if (x.status !== (n.done ? 'done' : n.state || 'now')) Object.assign(patch, { done: x.status === 'done', doneAt: x.status === 'done' ? now : null, state: x.status === 'later' ? 'later' : 'now' }); }
      if (typeof x.done === 'boolean' && !n.p) throw new Error('"done" is for steps only. For a goal use "status".');
      if (typeof x.first_action === 'string' && n.p) patch.first = text(x.first_action);
      put(x.id, patch);
      if (typeof x.done === 'boolean' && x.done !== !!n.done) { if (Model.kids(S, x.id).length) throw new Error(`"${n.t}" has its own steps. Mark those instead.`); keepNow(); Model.complete(S, x.id, x.done, now); }
    }
    const [one] = a.items;
    return done({ updated: a.items.length }, a.items.length === 1 ? `Claude ${one.done === true || one.status === 'done' ? 'checked off' : 'changed'}: ${S.nodes[one.id].t}` : `Claude changed ${plural(a.items.length, 'item', 'items')}`);
  }
  if (op === 'reorder_steps') {
    const list = Model.kids(S, a.parent_id || null), ids = [...new Set(a.ids)].filter((id) => list.some((n) => n.id === id)), rest = list.map((n) => n.id).filter((id) => !ids.includes(id));
    [...ids, ...rest].forEach((id, i) => put(id, { ord: list[i].ord }));
    return done({ order: [...ids, ...rest] }, 'Claude changed the order');
  }
  if (op === 'delete_items') {
    const names = a.ids.map((id) => need(S, id, true).t), kill = (id) => { for (const k of Model.kids(S, id)) kill(k.id); put(id, { del: true }); };
    a.ids.forEach(kill);
    return done({ deleted: names }, names.length === 1 ? `Claude deleted: ${names[0]}` : `Claude deleted ${plural(names.length, 'item', 'items')}`);
  }
  if (op === 'set_current_step') {
    const n = need(S, a.step_id); if (Model.kids(S, a.step_id).length || !n.p) throw new Error('Pick a step that has no steps inside it.');
    if (n.done) throw new Error('This step is already done.');
    if (!Model.active(Model.rootOf(S, a.step_id))) throw new Error('The goal of this step is reached or put off. Set its status to "now" first.');
    keepNow(); if (text(a.first_action)) put(a.step_id, { first: text(a.first_action) }); Model.choose(S, { id: a.step_id }, now);
    return done({ current_step: n.t }, `Claude set the main step: ${n.t}`);
  }
  if (op === 'write_diary') {
    if (a.date && !isDay(a.date)) throw new Error('There is no such date. Use YYYY-MM-DD.');
    const d = a.date && a.date <= Model.today(now) ? a.date : Model.today(now), e = S.diary[d] || {}, patch = {};
    for (const k of ['did', 'good', 'bad', 'next']) if (text(a[k], 4000)) patch[k] = [e[k], text(a[k], 4000)].filter((v) => v?.trim()).join('\n');
    if (!Object.keys(patch).length) throw new Error('Nothing to write.');
    back.diary[d] = Object.fromEntries(Object.keys(patch).map((k) => [k, text(a[k], 4000)])); S.diary[d] = Model.edit(e, patch, now);
    return done({ date: d, saved: Object.keys(patch) }, 'Claude wrote in the diary');
  }
  throw new Error(`Unknown action "${op}".`);
}

// Undoes Claude's last action field by field. Leaves alone anything the person has changed since.
function undo(S, stack, now = Date.now()) {
  const back = stack.pop(); if (!back) return;
  const keys = (a, b) => Object.keys({ ...a, ...b }).filter((k) => k !== 'at' && k !== 'f'), same = (a, b) => keys(a, b).every((k) => a[k] === b[k]);
  const set = (all, id, patch) => { if (Object.keys(patch).length) all[id] = Model.edit(all[id], patch, now); }, list = Object.entries(back.nodes);
  for (const [id, [was, left]] of list) if (was) set(S.nodes, id, Object.fromEntries(keys(was, left).filter((k) => was[k] !== left[k] && S.nodes[id][k] === left[k]).map((k) => [k, was[k]])));
  // Parts go before steps and goals. What the person has added something to stays.
  for (let i = 0; i < 4; i++) for (const [id, [was, left]] of list) if (!was && same(S.nodes[id], left) && !Model.kids(S, id).length) set(S.nodes, id, { del: true });
  const without = (all = '', part) => { const a = all.split('\n'), p = part.split('\n'); for (let i = a.length - p.length; i >= 0; i--) if (p.every((l, j) => a[i + j] === l)) return a.toSpliced(i, p.length).join('\n'); return all; }; // whole lines only
  for (const [d, said] of Object.entries(back.diary)) set(S.diary, d, Object.fromEntries(Object.keys(said).map((k) => [k, without(S.diary[d]?.[k], said[k])]).filter(([k, v]) => v !== (S.diary[d]?.[k] || ''))));
  if (back.now && same(S.now, back.now[1])) S.now = { ...back.now[0], at: Model.tick(S.now, now) };
}

// The pipe name is random and kept in the user's data folder, so websites can't guess it.
function serve(dir, handle) {
  const file = path.join(dir, 'claude.json'), id = `savepoint-${crypto.randomUUID()}`;
  const address = process.platform === 'win32' ? `\\\\.\\pipe\\${id}` : path.join(os.tmpdir(), id);
  const server = net.createServer((sock) => {
    let buf = '';
    sock.setEncoding('utf8').setTimeout(10_000, () => sock.destroy());
    sock.on('error', () => {}).on('data', (d) => {
      buf += d; if (buf.length > 1e6) return sock.destroy();
      const end = buf.indexOf('\n'); if (end < 0) return;
      let reply; try { const { op, args } = JSON.parse(buf.slice(0, end)); reply = { ok: handle(op, args || {}) }; } catch (e) { reply = { error: e.message }; }
      buf = ''; sock.end(JSON.stringify(reply));
    });
  });
  server.on('error', () => {}).listen(address, () => fs.writeFileSync(file, JSON.stringify({ address }), { mode: 0o600 }));
  return () => { server.close(); fs.rmSync(file, { force: true }); };
}

const PROMPTS = {
  plan: () => 'Help me plan my path in Savepoint. First look at what is already there. Then ask me questions, one at a time: what I want, why it matters to me, what I have already done and what gets in the way. If you already know something about me, use it, but check it with me. Show me the plan, and when I agree, write it to Savepoint.',
  goal: (t) => `Help me with the goal “${t}” in Savepoint. Look at what is already in it, ask me a couple of questions and suggest clear steps. When I agree, write them down.`,
  week: () => 'Review my week in Savepoint: goals, diary, time and what I kept for later. Tell me honestly what moves me towards my goals and what gets in the way, and suggest three steps for next week. Write them down when I agree.',
};
module.exports = { run, undo, serve, PROMPTS };
