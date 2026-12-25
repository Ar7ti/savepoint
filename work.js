// Works out whether the person is working: from the app in front and whether they are using the computer.
const path = require('node:path');
const { Model } = require('./ui/merge');

const KNOWN = /^(t3 ?code|code|cursor|windsurf|zed|antigravity|devenv|rider(64)?|idea(64)?|pycharm(64)?|webstorm(64)?|clion(64)?|sublime_text|notepad\+\+|blender|claude|chatgpt|codex|figma|photoshop|illustrator|afterfx|adobe premiere( pro)?|resolve|capcut|unity|godot|unrealeditor|obsidian|notion|windowsterminal|wezterm-gui|alacritty|warp|githubdesktop|gitkraken|docker desktop|postman|winword|excel|powerpnt)(\b|_|$)/i;
const NAMES = { code: 'VS Code', devenv: 'Visual Studio', windowsterminal: 'Terminal', winword: 'Word', excel: 'Excel', powerpnt: 'PowerPoint', chatgpt: 'ChatGPT', githubdesktop: 'GitHub Desktop', afterfx: 'After Effects', resolve: 'DaVinci Resolve', 'wezterm-gui': 'WezTerm' };
const IDLE = 180, GRACE = 180, LONG_IDLE = 1800;

const base = (exe) => path.win32.basename(exe || '').replace(/\.exe$/i, '');
function nameOf(exe) { const b = base(exe); return NAMES[b.toLowerCase()] || b.replace(/\s*\(.*\)$/, '').replace(/^./, (c) => c.toUpperCase()); }
const hash = (s) => { let h = 5381; for (const c of s) h = (h * 33 ^ c.codePointAt(0)) >>> 0; return h.toString(36); };

class Tracker {
  constructor(machine) { Object.assign(this, { machine, manual: false, lastTick: 0, lastWork: 0, stretch: 0, app: '' }); }
  isWork(exe, extra) { const b = base(exe); return !!b && (KNOWN.test(b) || extra.some((e) => base(e).toLowerCase() === b.toLowerCase())); }
  // Returns whether work is going on and adds the time to S.sessions.
  tick(S, { now, exe, idle, extra = [] }) {
    const dt = Math.min(10, Math.max(0, (now - this.lastTick) / 1000)); this.lastTick = now;
    const app = this.isWork(exe, extra), on = this.manual ? idle < LONG_IDLE : app && idle < IDLE;
    if (on) {
      if (now - this.lastWork > GRACE * 1000) this.stretch = 0;
      this.lastWork = now; this.stretch += dt; if (app) this.app = nameOf(exe); else if (this.manual && !this.app) this.app = 'Away from computer';
      const step = Model.current(S), title = step?.title || 'No step', day = Model.today(now), id = `${day}.${this.machine}.${hash(title + '|' + (app ? this.app : ''))}`, old = S.sessions[id], sec = (old?.sec || 0) + dt;
      S.sessions[id] = { day, title, app: app ? this.app : '', sec: Math.round(sec * 10) / 10, min: Math.round(sec / 60), at: now };
    }
    return { here: this.manual || app, active: on || now - this.lastWork < GRACE * 1000 && this.lastWork > 0, app: this.app, stretch: Math.round(this.stretch) };
  }
}

// The line from any app: "done" (or its Russian forms) closes the step, the rest goes to the diary or the goal's steps.
function quick(S, text, mode, uid, now = Date.now()) {
  text = text.trim(); if (!text) return null;
  const cur = Model.current(S);
  if (/^(готово|готов|сделал|сделано|закончил|done|finished|\+)[.!]*$/i.test(text)) {
    if (!cur) return { say: 'There is no main step right now' };
    if (cur.id) Model.complete(S, cur.id, true, now); else S.now = { id: Model.next(S, null)?.id || null, title: null, first: '', at: now };
    return { say: `Done: ${cur.title}`, done: true, next: Model.current(S)?.title || null };
  }
  if (mode === 'step') {
    const goal = cur?.goal || Model.kids(S, null).find((g) => !g.done && g.state !== 'later');
    if (!goal) { S.now = { id: null, title: text, first: '', at: now }; return { say: 'Made it the main step' }; }
    S.nodes[uid] = { t: text, p: cur?.id ? S.nodes[cur.id].p : goal.id, ord: now, at: now };
    return { say: `New step: ${goal.t}` };
  }
  const day = Model.today(now), e = S.diary[day] || {};
  S.diary[day] = { ...e, did: [e.did, text].filter(Boolean).join('\n'), at: now };
  return { say: 'Saved to the diary' };
}
module.exports = { Tracker, quick, nameOf, KNOWN };
