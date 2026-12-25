// Data and rules shared by main.js, the window and the island.
(function (root) {
  const empty = () => ({ v: 1, profile: { name: '', at: 0 }, now: { at: 0 }, nodes: {}, diary: {}, sessions: {}, auto: {} });
  const newer = (a, b) => ((b?.at || 0) > (a?.at || 0) ? b : a);
  function mergeMap(a = {}, b = {}) {
    const out = { ...a };
    for (const k of Object.keys(b)) out[k] = k in out ? newer(out[k], b[k]) : b[k];
    return out;
  }
  function mergeState(a, b) {
    a = { ...empty(), ...a }; b = { ...empty(), ...b };
    const out = { v: 1, profile: newer(a.profile, b.profile), now: newer(a.now, b.now) };
    for (const k of ['nodes', 'diary', 'sessions', 'auto']) out[k] = mergeMap(a[k], b[k]);
    return out;
  }
  const pad = (n) => String(n).padStart(2, '0');
  const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = (now = Date.now()) => key(new Date(now - 4 * 3600e3)); // until 4 am it still counts as yesterday
  const alive = (S) => Object.entries(S.nodes).filter(([, n]) => !n.del).map(([id, n]) => ({ id, ...n }));
  const kids = (S, p) => alive(S).filter((n) => (n.p || null) === p).sort((a, b) => a.ord - b.ord);
  const leaves = (S, id) => kids(S, id).flatMap((k) => (kids(S, k.id).length ? leaves(S, k.id) : [k]));
  const rootOf = (S, id) => { let n = S.nodes[id]; while (n?.p) { id = n.p; n = S.nodes[id]; } return n && !n.del ? { id, ...n } : null; };
  function current(S) {
    const n = S.now.id && S.nodes[S.now.id];
    if (n && !n.del && !n.done) return { id: S.now.id, title: n.t, goal: n.p ? rootOf(S, S.now.id) : null };
    return S.now.title ? { id: null, title: S.now.title, goal: null } : null;
  }
  // The next step of the same goal, or of the next active goal if this one is finished.
  function next(S, id) {
    const home = id && rootOf(S, id), goals = kids(S, null).filter((g) => !g.done && g.state !== 'later'), open = (g) => leaves(S, g.id).filter((l) => !l.done && l.id !== id);
    if (home) { const l = leaves(S, home.id), i = l.findIndex((x) => x.id === id), after = l.slice(i + 1).concat(l.slice(0, Math.max(i, 0))).find((x) => !x.done); if (after) return after; }
    return goals.flatMap(open)[0] || null;
  }
  function complete(S, id, done, now = Date.now()) {
    S.nodes[id] = { ...S.nodes[id], done, doneAt: done ? now : null, at: now };
    if (done && S.now.id === id) S.now = { id: next(S, id)?.id || null, title: null, first: '', at: now };
  }
  const api = { empty, mergeState, Model: { key, today, alive, kids, leaves, rootOf, current, next, complete } };
  if (typeof module !== 'undefined') module.exports = api;
  else Object.assign(root, api);
})(globalThis);
