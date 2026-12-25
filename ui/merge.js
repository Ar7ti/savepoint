// The app's data in one object. Shared by the window and the main process.
// Every record carries `at`, the time it was last changed: by it, records from different computers are merged.
(function (root) {
  const empty = () => ({ v: 1, profile: { name: '', at: 0 }, now: { at: 0 }, nodes: {}, diary: {}, sessions: {}, auto: {}, practice: {} });
  const me = Math.random().toString(36).slice(2, 8); // every window and process is its own author
  const str = (v) => JSON.stringify(v) ?? '', last = (c) => Math.max(...Object.values(c));
  const tick = (old, now = Date.now()) => Math.max(now, (old?.at || 0) + 1); // later than the record it changes, even if another clock is ahead

  // Every field of a goal, step or diary day remembers who changed it and when, so each field is merged on its own:
  // f = { field: { author: time }, base: time of the record before that, at }. An older version moves `at` but not `f.at`: then the whole record is its change.
  const base = (r) => (r.f && r.f.at === r.at ? r.f.base : r.at || 0), clock = (r, k) => ({ ...r.f?.[k], '': base(r) });
  const knows = (a, b) => Object.keys(b).every((m) => (a[m] || 0) >= b[m]);
  function edit(old, patch, now) {
    old ||= {}; const at = tick(old, now), f = { ...old.f, base: base(old), at };
    for (const k in patch) if (patch[k] !== old[k]) f[k] = { ...old.f?.[k], [me]: at };
    return { ...old, ...patch, at, f };
  }
  const ok = (r) => !!r && typeof r === 'object', eq = (a, b) => { if (a === b) return true; if (!ok(a) || !ok(b)) return false; const k = Object.keys(a); return k.length === Object.keys(b).length && k.every((x) => eq(a[x], b[x])); };
  const newer = (a, b) => (eq(a, b) ? a : ((b.at || 0) - (a.at || 0) || (str(b) > str(a) ? 1 : -1)) > 0 ? b : a);
  // Both texts, but a line that was only typed further is kept once, in its longer form.
  const both = (old = '', text = '') => { const a = old.split('\n'), b = text.split('\n'), in_ = (l, x) => l.trim() && x.startsWith(l); return [...a.filter((l) => l.trim() && !b.some((x) => in_(l, x))), ...b.filter((l) => !a.some((x) => x !== l && in_(l, x)))].join('\n'); };
  // `text`: if two computers wrote in the same diary field without seeing each other, both texts stay.
  function fields(a, b, text) {
    if (!a.f && !b.f || eq(a, b)) return newer(a, b);
    const out = {}, f = { base: Math.max(base(a), base(b)) }, dirty = [false, false];
    for (const k of [...new Set([a, b, a.f || {}, b.f || {}].flatMap(Object.keys))].sort()) {
      if (['at', 'f', 'base'].includes(k)) continue;
      const x = clock(a, k), y = clock(b, k), ax = knows(x, y), by = knows(y, x);
      const flip = ax !== by ? by : (last(y) - last(x) || (str(b[k]) > str(a[k]) ? 1 : -1)) > 0, [v, w] = flip ? [b[k], a[k]] : [a[k], b[k]];
      const val = text && !ax && !by && v !== w ? both(w, v) : v; if (val !== undefined) out[k] = val;
      dirty[0] ||= val !== a[k]; dirty[1] ||= val !== b[k];
      const c = {}; for (const m of Object.keys({ ...x, ...y }).sort()) if (m) c[m] = Math.max(x[m] || 0, y[m] || 0); if (Object.keys(c).length) f[k] = c;
    }
    let at = Math.max(a.at || 0, b.at || 0); if ([a, b].some((r, i) => r.at === at && dirty[i])) at++; // so that an older version takes the result too
    return { ...out, at, f: { ...f, at } };
  }
  function mergeMap(a, b, one) {
    const out = {}; a ||= {}; b ||= {};
    for (const k of Object.keys({ ...a, ...b }).sort()) { const x = a[k], y = b[k]; if (ok(x) || ok(y)) out[k] = ok(x) && ok(y) ? one(x, y) : ok(x) ? x : y; }
    return out;
  }
  function mergeState(a, b) {
    a = { ...empty(), ...a }; b = { ...empty(), ...b };
    return { v: 1, profile: newer(a.profile || {}, b.profile || {}), now: newer(a.now || {}, b.now || {}), nodes: mergeMap(a.nodes, b.nodes, fields), diary: mergeMap(a.diary, b.diary, (x, y) => fields(x, y, true)), sessions: mergeMap(a.sessions, b.sessions, newer), auto: mergeMap(a.auto, b.auto, newer), practice: mergeMap(a.practice, b.practice, fields) };
  }

  const pad = (n) => String(n).padStart(2, '0');
  const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = (now = Date.now()) => { const d = new Date(now); d.setHours(d.getHours() - 4); return key(d); }; // until 4 am it still counts as yesterday
  // The goal a step belongs to. Nothing, if the step or anything above it is deleted.
  const rootOf = (S, id) => { let n = S.nodes[id]; for (let i = 0; n?.p && !n.del && i < 99; i++) { id = n.p; n = S.nodes[id]; } return n && !n.del && !n.p ? { id, ...n } : null; };
  const active = (g) => !!g && !g.done && g.state !== 'later';
  const pick = (S, is) => Object.entries(S.nodes).filter(([id, n]) => is(n) && rootOf(S, id)).map(([id, n]) => ({ id, ...n }));
  const alive = (S) => pick(S, () => true);
  const kids = (S, p) => pick(S, (n) => (n.p || null) === p).sort((a, b) => a.ord - b.ord);
  // Lines written down for later: they wait outside the goals until one of them takes the line in.
  const later = (S) => Object.entries(S.nodes).filter(([, n]) => n.p === 'later' && !n.del && !n.done).map(([id, n]) => ({ id, ...n })).sort((a, b) => b.ord - a.ord);
  const leaves = (S, id) => kids(S, id).flatMap((k) => { const l = leaves(S, k.id); return l.length ? l : [k]; });
  // The main step. A step with parts stands for its first open part; a goal that is deleted, reached or put off has no main step.
  function current(S) {
    const id = S.now.id, goal = id && rootOf(S, id);
    if (active(goal)) {
      const parts = leaves(S, id), n = parts.length ? parts.find((x) => !x.done) : !S.nodes[id].done && { id, ...S.nodes[id] };
      if (n) return { id: n.id, title: n.t, goal: n.p ? goal : null, first: n.first ?? (n.id === id && S.now.first || '') };
    }
    return S.now.title ? { id: null, title: S.now.title, goal: null, first: S.now.first || '' } : null;
  }
  // The next step of the same goal, or of the next active goal if this one is finished.
  function next(S, id) {
    const home = id && rootOf(S, id), open = (g) => leaves(S, g.id).filter((l) => !l.done && l.id !== id);
    if (active(home)) { const l = leaves(S, home.id), i = l.findIndex((x) => x.id === id), after = l.slice(i + 1).concat(l.slice(0, Math.max(i, 0))).find((x) => !x.done); if (after) return after; }
    return kids(S, null).filter(active).flatMap(open)[0] || null;
  }
  const choose = (S, patch, now) => { S.now = { id: null, title: null, first: '', ...patch, at: tick(S.now, now) }; };
  function complete(S, id, done, now = Date.now()) {
    const main = current(S)?.id === id;
    S.nodes[id] = edit(S.nodes[id], { done, doneAt: done ? now : null }, now);
    if (done && main) choose(S, { id: next(S, id)?.id || null, goal: rootOf(S, id)?.id }, now);
  }
  // Commits of a day from all computers. Records of older versions had no hash and no computer in the key.
  function commits(S, d) {
    const all = Object.keys(S.auto).filter((k) => k.startsWith(d)).flatMap((k) => S.auto[k].git || []), known = new Set(all.filter((g) => g.h).map((g) => g.r + g.m));
    return [...new Map(all.filter((g) => g.h || !known.has(g.r + g.m)).map((g, i) => [g.h || i, g])).values()].sort((a, b) => (a.t || 0) - (b.t || 0));
  }
  // Hours of practice the person writes down, newest first. The record `start` is what there was before Savepoint. Every 100 hours is a level.
  function practice(S) {
    const list = Object.entries(S.practice).filter(([, r]) => !r.del).map(([id, r]) => ({ id, ...r, min: +r.min || 0 })).sort((a, b) => b.ord - a.ord), min = list.reduce((n, r) => n + r.min, 0);
    return { list, min, level: Math.floor(min / 6000), part: min % 6000 / 6000, started: list.some((r) => r.id === 'start') };
  }
  const api = { empty, mergeState, Model: { key, today, alive, kids, later, leaves, rootOf, active, current, next, choose, complete, edit, tick, commits, practice } };
  if (typeof module !== 'undefined') module.exports = api;
  else Object.assign(root, api);
})(globalThis);
