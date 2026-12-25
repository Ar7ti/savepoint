// Works out whether the person is working: from the app in front and whether they are using the computer.
const path = require('node:path');
const { Model } = require('./ui/merge');

const KNOWN = /^(t3 ?code|code|cursor|windsurf|zed|antigravity|devenv|rider(64)?|idea(64)?|pycharm(64)?|webstorm(64)?|clion(64)?|sublime_text|notepad\+\+|blender|claude|chatgpt|codex|figma|photoshop|illustrator|afterfx|adobe premiere( pro)?|resolve|capcut|unity|godot|unrealeditor|obsidian|notion|(windows)?terminal|wezterm-gui|alacritty|warp|githubdesktop|gitkraken|docker desktop|postman|winword|excel|powerpnt|visual studio code|xcode|android studio|intellij idea|sublime text|iterm2?|ghostty|kitty|docker|github desktop|davinci resolve|final cut pro|logic pro|sketch|pages|numbers|keynote|adobe (photoshop|illustrator|after effects)|microsoft (word|excel|powerpoint))(\b|_|$)/i;
const WEB = /^((google )?chrome|msedge|microsoft edge|safari|firefox|brave( browser)?|opera|vivaldi|arc|zen|browser)$/i; // counts as work when the goal has a page to open
const NAMES = { code: 'VS Code', pycharm: 'PyCharm', idea: 'IntelliJ IDEA', webstorm: 'WebStorm', clion: 'CLion', sublime_text: 'Sublime Text', devenv: 'Visual Studio', windowsterminal: 'Terminal', winword: 'Word', excel: 'Excel', powerpnt: 'PowerPoint', chatgpt: 'ChatGPT', githubdesktop: 'GitHub Desktop', afterfx: 'After Effects', resolve: 'DaVinci Resolve', 'wezterm-gui': 'WezTerm',
  'visual studio code': 'VS Code', iterm: 'iTerm2', 'google chrome': 'Chrome', msedge: 'Edge', 'microsoft edge': 'Edge', 'brave browser': 'Brave', 'microsoft word': 'Word', 'microsoft excel': 'Excel', 'microsoft powerpoint': 'PowerPoint', 'adobe photoshop': 'Photoshop', 'adobe illustrator': 'Illustrator', 'adobe after effects': 'After Effects' }; // the same app has one name on both systems
const IDLE = 180, GRACE = 180, LONG_IDLE = 1800;

const base = (exe) => path.win32.basename(exe || '').replace(/\.(exe|app)$/i, '');
function nameOf(exe) { const b = base(exe).replace(/(_v\d.*|64| 20\d\d)$/i, ''); return NAMES[b.toLowerCase()] || b.replace(/\s*\(.*\)$/, '').replace(/^./, (c) => c.toUpperCase()); }
const hash = (s) => { let h = 5381; for (const c of s) h = (h * 33 ^ c.codePointAt(0)) >>> 0; return h.toString(36); };

class Tracker {
  constructor(machine) { Object.assign(this, { machine, manual: false, lastTick: 0, lastWork: 0, stretch: 0, app: '', seen: 0, long: false }); }
  // A Store app is known by its package: shell:AppsFolder\Name_publisher!App runs from ...\WindowsApps\Name_version...
  isWork(exe, extra) { const b = base(exe), full = String(exe).toLowerCase(); return !!b && (KNOWN.test(b) || extra.some((e) => { const pack = e.match(/AppsFolder\\(.+)_\w+!/i)?.[1]; return pack ? full.includes(`\\windowsapps\\${pack.toLowerCase()}_`) : base(e).toLowerCase() === b.toLowerCase(); })); }
  // Returns whether work is going on and adds the time to S.sessions.
  tick(S, { now, exe, idle, extra = [], web = false }) {
    const dt = this.lastTick ? Math.min(10, Math.max(0, (now - this.lastTick) / 1000)) : 0; this.lastTick = now;
    const app = this.isWork(exe, extra) || web && WEB.test(base(exe)), own = /^(savepoint|electron)$/i.test(base(exe)), on = this.manual ? idle < LONG_IDLE : app && idle < IDLE;
    if (on) {
      if (now - this.lastWork > GRACE * 1000) this.stretch = 0;
      this.lastWork = now; this.stretch += dt; this.app = app ? nameOf(exe) : own ? 'Savepoint' : idle < IDLE ? 'Other apps' : '';
      const step = Model.current(S), title = step?.title || 'No step', day = Model.today(now), id = `${day}.${this.machine}.${hash(title + '|' + this.app)}`, old = S.sessions[id], sec = (old?.sec || 0) + dt;
      S.sessions[id] = { day, title, ...(step?.id && { step: step.id }), app: this.app, sec: Math.round(sec * 10) / 10, min: Math.round(sec / 60), at: Model.tick(old, now) };
    }
    // After a real stretch of work: how long the person has been in something else.
    if (app || own) { this.seen = now; this.long ||= this.stretch >= 300; } else if (now - this.seen > 3600e3) this.long = false;
    return { here: this.manual || app, active: on || now - this.lastWork < GRACE * 1000 && this.lastWork > 0, app: this.app, away: this.long && !app && !own ? (now - this.seen) / 1000 : 0 };
  }
}

// The line from any app: "done" (or its Russian forms) closes the step, the rest waits for later, unless it is meant for the goal's steps or the diary.
function quick(S, text, mode, uid, now = Date.now()) {
  text = text.trim(); if (!text) return null;
  const cur = Model.current(S);
  if (/^(готов[оа]?|сделал[ао]?|сделано|закончил[аи]?|законч[ие]но|выполнил[аи]?|выполнен[оа]?|done|finished|\+)[.!]*$/i.test(text)) {
    if (!cur) return { say: 'There is no main step right now' };
    if (cur.id) Model.complete(S, cur.id, true, now); else Model.choose(S, { id: Model.next(S, null)?.id || null }, now);
    return { say: `Done: ${cur.title}`, done: true, next: Model.current(S)?.title || null };
  }
  if (mode === 'step') {
    const goal = cur?.goal || Model.kids(S, null).find(Model.active);
    if (!goal) { Model.choose(S, { title: text }, now); return { say: 'Made it the main step' }; }
    S.nodes[uid] = { t: text, p: cur?.id ? S.nodes[cur.id].p : goal.id, ord: now, at: now };
    return { say: `New step: ${goal.t}` };
  }
  if (mode !== 'diary') { S.nodes[uid] = { t: text, p: 'later', ord: now, at: now }; return { say: 'Kept for later' }; }
  const day = Model.today(now), e = S.diary[day] || {};
  S.diary[day] = Model.edit(e, { did: [e.did, text].filter(Boolean).join('\n') }, now);
  return { say: 'Saved to the diary' };
}
module.exports = { Tracker, quick, nameOf, KNOWN };
