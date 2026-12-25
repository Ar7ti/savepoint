// Bridge to Claude. The extension inside Claude talks to this local pipe; nothing here faces the internet.
const net = require('node:net');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { Model } = require('./ui/merge');

const text = (v, max = 400) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const isDay = (d) => /^\d{4}-\d\d-\d\d$/.test(d || '');
const noon = (d) => (isDay(d) ? new Date(d + 'T12:00').getTime() : null);
const need = (S, id) => { const n = S.nodes[id]; if (!n || n.del) throw new Error(`No item with id "${id}". Call get_overview to see current ids.`); return n; };

function overview(S, { days = 7 }, now) {
  const last = Array.from({ length: Math.min(60, Math.max(1, days)) }, (_, i) => Model.today(now - i * 864e5));
  const step = (n) => { const sub = Model.kids(S, n.id); return { id: n.id, title: n.t, ...(sub.length ? { steps: sub.map(step) } : { done: !!n.done }) }; };
  const cur = Model.current(S), time = {};
  for (const s of Object.values(S.sessions)) if (last.includes(s.day) && s.min) { const d = (time[s.day] ||= { date: s.day, minutes: 0, apps: {} }), a = s.app || 'away from computer'; d.minutes += s.min; d.apps[a] = (d.apps[a] || 0) + s.min; }
  return {
    today: Model.today(now), name: S.profile.name || null,
    current_step: cur && { id: cur.id, title: cur.title, goal: cur.goal?.t || null, first_action: S.now.first || null },
    goals: Model.kids(S, null).map((g) => { const l = Model.leaves(S, g.id); return { id: g.id, title: g.t, why: g.why || null, status: g.done ? 'done' : g.state || 'now', steps_done: `${l.filter((x) => x.done).length}/${l.length}`, steps: Model.kids(S, g.id).map(step) }; }),
    diary: last.flatMap((d) => { const e = S.diary[d], f = e && Object.fromEntries(['did', 'good', 'bad', 'next'].filter((k) => e[k]?.trim()).map((k) => [k, e[k]])); return f && Object.keys(f).length ? [{ date: d, ...f }] : []; }),
    work_time: Object.values(time).sort((a, b) => b.date.localeCompare(a.date)),
    commits: last.flatMap((d) => (S.auto[d]?.git || []).map((g) => ({ date: d, repo: g.r, message: g.m }))).slice(0, 40),
  };
}

// Changes the state and returns a reply for Claude, a line for the person and what is needed to undo it.
function run(S, op, a, now = Date.now(), uid = () => crypto.randomUUID().slice(0, 8)) {
  if (op === 'get_overview') return { out: overview(S, a, now) };
  const back = { at: now, nodes: {}, diary: {}, now: null };
  const put = (id, patch) => { if (!(id in back.nodes)) back.nodes[id] = S.nodes[id] || null; S.nodes[id] = { ...S.nodes[id], ...patch, at: now }; };
  const keepNow = () => { back.now ||= { ...S.now }; };
  let ord = now, made = 0;
  const add = (p, list, depth = 0) => (list || []).slice(0, 80).map((x) => {
    const t = text(x.title); if (!t) throw new Error('Every goal and step needs a title.');
    const id = uid(), sub = depth < 2 && x.steps?.length;
    put(id, { t, p, ord: ord++, ...(x.done && !sub ? { done: true, doneAt: noon(x.done_on) } : {}) }); made++;
    return { id, title: t, ...(sub ? { steps: add(id, x.steps, depth + 1) } : {}) };
  });
  const done = (out, say) => ({ out, say, back });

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
      const n = need(S, x.id), patch = {};
      if (text(x.title)) patch.t = text(x.title);
      if (typeof x.why === 'string') patch.why = text(x.why, 600);
      if (x.status) { if (n.p) throw new Error('"status" is for goals only. For a step use "done".'); Object.assign(patch, { done: x.status === 'done', doneAt: x.status === 'done' ? now : null, state: x.status === 'later' ? 'later' : 'now' }); }
      put(x.id, patch);
      if (typeof x.done === 'boolean' && n.p) { if (Model.kids(S, x.id).length) throw new Error(`"${n.t}" has its own steps. Mark those instead.`); keepNow(); Model.complete(S, x.id, x.done, now); }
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
    const names = a.ids.map((id) => need(S, id).t), kill = (id) => { for (const k of Model.kids(S, id)) kill(k.id); put(id, { del: true }); };
    a.ids.forEach(kill);
    return done({ deleted: names }, names.length === 1 ? `Claude deleted: ${names[0]}` : `Claude deleted ${plural(names.length, 'item', 'items')}`);
  }
  if (op === 'set_current_step') {
    const n = need(S, a.step_id); if (Model.kids(S, a.step_id).length || !n.p) throw new Error('Pick a step that has no steps inside it.');
    if (n.done) throw new Error('This step is already done.');
    keepNow(); S.now = { id: a.step_id, title: null, first: text(a.first_action), at: now };
    return done({ current_step: n.t }, `Claude set the main step: ${n.t}`);
  }
  if (op === 'write_diary') {
    const d = isDay(a.date) && a.date <= Model.today(now) ? a.date : Model.today(now), e = S.diary[d] || {}, patch = {};
    for (const k of ['did', 'good', 'bad', 'next']) if (text(a[k], 4000)) patch[k] = [e[k], text(a[k], 4000)].filter((v) => v?.trim()).join('\n');
    if (!Object.keys(patch).length) throw new Error('Nothing to write.');
    back.diary[d] = S.diary[d] || {}; S.diary[d] = { ...e, ...patch, at: now };
    return done({ date: d, saved: Object.keys(patch) }, 'Claude wrote in the diary');
  }
  throw new Error(`Unknown action "${op}".`);
}

// Undoes Claude's last action. Leaves alone anything the person has changed since.
function undo(S, stack, now = Date.now()) {
  const back = stack.pop(); if (!back) return;
  const mine = (key, at) => { if (at !== (back.seen?.[key] ?? back.at)) return false; for (const b of stack) (b.seen ||= {})[key] = now; return true; };
  for (const [id, was] of Object.entries(back.nodes)) if (mine(id, S.nodes[id]?.at)) S.nodes[id] = was ? { ...was, at: now } : { ...S.nodes[id], del: true, at: now };
  for (const [d, was] of Object.entries(back.diary)) if (mine(d, S.diary[d]?.at)) S.diary[d] = { ...was, at: now };
  if (back.now && mine('now', S.now.at)) S.now = { ...back.now, at: now };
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
  week: () => 'Review my week in Savepoint: goals, diary and time. Tell me honestly what moves me towards my goals and what gets in the way, and suggest three steps for next week. Write them down when I agree.',
};
module.exports = { run, undo, serve, PROMPTS };
