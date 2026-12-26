const { app, BrowserWindow, ipcMain, shell, dialog, safeStorage, protocol, net, globalShortcut, powerMonitor, screen, Tray, Menu, nativeImage, systemPreferences } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawn, execFile } = require('node:child_process');
const crypto = require('node:crypto');
const google = require('./google');
const news = require('./news');
const git = require('./git');
const claude = require('./claude');
const { empty, mergeState, Model } = require('./ui/merge');
const { Tracker, quick, KNOWN } = require('./work');

// A custom scheme instead of file://, so the pages have a real origin for fonts, images and fetch.
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
const UI = path.join(__dirname, 'ui');

if (process.env.SAVEPOINT_DATA) app.setPath('userData', process.env.SAVEPOINT_DATA);
const at = (...p) => path.join(app.getPath('userData'), ...p);
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
function writeJson(f, v) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f + '.tmp', JSON.stringify(v), { flush: true });
  fs.renameSync(f + '.tmp', f);
}

const MAC = process.platform === 'darwin', HOTKEYS = MAC ? ['Command+Shift+Space', 'Command+Shift+Enter'] : ['Control+Shift+Space', 'Control+Alt+Space', 'Control+Shift+Enter'];
let island, tray, tracker, quitting = false, front = '', hotkey = null, workNow = { active: false }, extra = [], sayUntil = 0, retry;
let win, state, device, session = null, client = null, sync = { status: 'off' }, syncTimer = null, syncing = null, again = false, retryDevice;

const dataFile = () => at('saves', `${device.account || 'local'}.json`);
// Only a missing file means "no data yet". A busy or damaged one must not be taken for empty and saved over.
function readSafe(f) {
  let text, d;
  for (let i = 0; text == null; i++) try { text = fs.readFileSync(f, 'utf8'); } catch (e) {
    if (e.code === 'ENOENT') return null;
    if (i < 20) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100); continue; }
    dialog.showErrorBox('Savepoint can’t open your data', `Another program is using this file:\n${f}\nClose it and open Savepoint again. Nothing is lost.`); app.exit(1); throw e;
  }
  try { d = JSON.parse(text); if (!d || typeof d !== 'object') throw 0; } catch { // damaged: keep it aside and take the copy from the last start
    fs.copyFileSync(f, f.replace(/json$/, `broken-${Date.now()}.json`)); d = readJson(f + '.bak', null);
    dialog.showErrorBox('A Savepoint file was damaged', d ? 'Savepoint opened the copy from the last start. The damaged file is kept next to it.' : 'Savepoint couldn’t read it. The damaged file is kept in the same folder.'); return d;
  }
  try { fs.copyFileSync(f, f + '.bak'); } catch { /* the copy is busy: next time */ }
  return d;
}
const loadState = () => mergeState(empty(), readSafe(dataFile()));
// Writes the state to the disk. If the disk is busy, tries again in two seconds.
function persist() {
  clearTimeout(retry); if (!device.account) return true;
  try { writeJson(dataFile(), state); return true; } catch { retry = setTimeout(persist, 2000); return false; }
}
function changed(tell = true) { persist(); queueSync(); if (tell) send('state', state); }
const setOf = (goal) => device.places?.[goal] || device.launch || []; // what opens for work on this goal
const isUrl = (s) => /^https:\/\//i.test(s);
const send = (ch, v) => { for (const w of [win, island]) if (w && !w.isDestroyed()) w.webContents.send(ch, v); };
const LOGIN = MAC ? {} : { args: ['--login'] }; // macOS itself says whether it opened the app at login
function saveDevice() { clearTimeout(retryDevice); try { writeJson(at('device.json'), device); } catch { retryDevice = setTimeout(saveDevice, 2000); } }

function loadClient() {
  for (const f of [at('google.json'), path.join(process.resourcesPath, 'google.json'), path.join(__dirname, 'google.json')]) {
    try { return google.parseClient(fs.readFileSync(f, 'utf8')); } catch { /* try the next one */ }
  }
  return null;
}
function saveSession() {
  if (!session) return fs.rmSync(at('session.bin'), { force: true });
  const text = JSON.stringify({ refresh: session.refresh, user: session.user });
  if (safeStorage.isEncryptionAvailable()) fs.writeFileSync(at('session.bin'), safeStorage.encryptString(text));
}
function loadSession() {
  try { return JSON.parse(safeStorage.decryptString(fs.readFileSync(at('session.bin')))); } catch { return null; }
}

function setSync(status, error, expired) { sync = { status, error, expired, at: status === 'ok' ? Date.now() : sync.at }; send('sync', sync); }
function queueSync(ms = 4000) { if (session) { clearTimeout(syncTimer); syncTimer = setTimeout(runSync, ms); } }
function runSync() {
  clearTimeout(syncTimer); syncTimer = null;
  if (!session || !client) return Promise.resolve();
  if (syncing) { again = true; return syncing; }
  return (syncing = syncOnce(session));
}
async function syncOnce(who) {
  setSync('busy');
  try {
    const token = await google.accessToken(client, who);
    const remote = await google.readRemote(token);
    if (who !== session) return;
    const merged = mergeState(state, remote.state);
    if (JSON.stringify(merged) !== JSON.stringify(state)) { state = merged; persist(); send('state', state); }
    if (JSON.stringify(merged) !== JSON.stringify(remote.state)) await google.writeRemote(token, remote.id, merged);
    if (who === session) setSync('ok');
  } catch (e) {
    if (e.status === 401) who.access = null; // the next sync asks for a new pass
    const old = e.code === 'invalid_grant'; if (who === session) setSync('error', old ? 'Your Google sign-in expired. Sign out and sign in again.' : 'Can’t reach Google Drive. Your notes are saved on this computer.', old);
  } finally {
    syncing = null;
    if (again) { again = false; queueSync(500); }
  }
}

const snapshot = () => ({
  state, sync, launch: device.launch || [], places: device.places || {}, account: device.account, user: session?.user || null, googleReady: !!client,
  autostart: app.getLoginItemSettings(LOGIN).openAtLogin, version: app.getVersion(), channels: device.channels || news.DEFAULT,
  claude: { on: !!device.claude, at: device.claude?.at || 0 }, hotkey, autorun: !!device.autorun, islandOn: device.island !== false, quickUsed: !!device.quickUsed, work: workNow,
});

const START = 'shell:AppsFolder\\'; // how Windows addresses anything in the Start menu, Store apps included
function linkOf(target) { if (process.platform === 'win32' && /\.lnk$/i.test(target)) try { return shell.readShortcutLink(target); } catch { /* not every shortcut can be read */ } return {}; }
// Name → address of everything in the Start menu. Store apps have no shortcut files, only Windows can list them.
let menu;
const startMenu = () => (menu ||= new Promise((ok) => {
  if (process.platform !== 'win32') return ok(new Map());
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', "[Console]::OutputEncoding=[Text.Encoding]::UTF8;(New-Object -ComObject Shell.Application).NameSpace('shell:AppsFolder').Items()|%{$_.Name+[char]9+$_.Path}"], { windowsHide: true, timeout: 10_000, maxBuffer: 4e6 },
    (_e, out) => ok(new Map(String(out || '').split(/\r?\n/).filter((l) => l.includes('\t')).map((l) => l.split('\t')))));
}));
// The Start menu knows the sharpest icon. The file's own icon is only 32 pixels and sometimes blank.
async function iconOf(target) {
  if (isUrl(target)) return null;
  const l = linkOf(target), app_ = /\.(exe|lnk)$/i.test(target), tries = [() => target.startsWith(START) && target, () => l.appUserModelId && START + l.appUserModelId, async () => { const id = app_ && (await startMenu()).get(path.parse(target).name); return id && START + id; }, () => !app_ && target];
  for (const t of tries) { const id = await t(); if (id) try { return (await nativeImage.createThumbnailFromPath(id, { width: 96, height: 96 })).toDataURL(); } catch { /* try the next one */ } }
  try { return (await app.getFileIcon(l.target && fs.existsSync(l.target) ? l.target : target, { size: MAC ? 'normal' : 'large' })).toDataURL(); } catch { return null; }
}
const openTarget = (t) => (isUrl(t) ? shell.openExternal(t).then(() => '', (e) => e.message) : shell.openPath(t));
function shortcuts() {
  const seen = new Map();
  if (MAC) { // one folder deep: Utilities, and suites that keep their apps together
    const look = (dir, deep) => { let l = []; try { l = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; } for (const d of l) { const f = path.join(dir, d.name); if (/\.app$/.test(d.name)) seen.set(d.name.slice(0, -4), f); else if (deep && d.isDirectory()) look(f); } };
    for (const dir of ['/System/Applications', '/Applications', path.join(app.getPath('home'), 'Applications')]) look(dir, true);
  }
  for (const base of [process.env.ProgramData, process.env.APPDATA]) {
    if (!base) continue;
    const dir = path.join(base, 'Microsoft', 'Windows', 'Start Menu', 'Programs');
    let files = []; try { files = fs.readdirSync(dir, { recursive: true }); } catch { continue; }
    for (const f of files) if (/\.lnk$/i.test(f) && !/un-?install|удал|readme|help|справка|documentation|^startup\\/i.test(f)) seen.set(path.parse(f).name, path.join(dir, f));
  }
  return [...seen].map(([name, target]) => ({ name, target }));
}
// Everything that can be opened for work: shortcuts without manuals and web pages, plus Store apps. Work apps go first.
async function programs() {
  menu = null; const store = await startMenu();
  const list = shortcuts().flatMap((a) => { const exe = linkOf(a.target).target || ''; return /\.(pdf|html?|chm|txt|url)$/i.test(exe) ? [] : [{ ...a, work: KNOWN.test(a.name) || KNOWN.test(path.parse(exe).name) }]; }), have = new Set(list.map((a) => a.name));
  for (const [name, id] of store) if (/^[^\\]+_[a-z0-9]{13}!/i.test(id) && !have.has(name)) list.push({ name, target: START + id, work: KNOWN.test(name) });
  return list.sort((a, b) => b.work - a.work || a.name.localeCompare(b.name));
}
// First run: finds the apps the person works in.
async function detect() {
  const all = await programs(), want = [/^t3 ?code/i, /^cursor$/i, /^visual studio code$/i, /^claude$/i, /^chatgpt$/i, /^codex$/i, /^figma$/i];
  if (!device.launch) handlers.setLaunch({ list: want.flatMap((re) => all.find((a) => re.test(a.name)) || []).slice(0, 3) });
}
function readTargets() {
  extra = [device.launch || [], ...Object.values(device.places || {})].flat().filter((l) => !isUrl(l.target)).map(({ target }) => { const l = linkOf(target); return l.args?.match(/--processStart "?([^"]+?\.exe)/i)?.[1] || l.target || target; });
}

// ——— time tracking ———
let sinceSave = 0;
function startWatch() {
  if (MAC) { // the system says which app is in front, without a permission, and only when it changes
    const ask = () => execFile('/bin/sh', ['-c', '/usr/bin/lsappinfo info -only bundlepath "$(/usr/bin/lsappinfo front)"'], (_e, out) => { front = String(out).match(/="(.+)"/)?.[1] || ''; });
    systemPreferences.subscribeWorkspaceNotification('NSWorkspaceDidActivateApplicationNotification', ask); ask();
  }
  const fake = !app.isPackaged && process.env.SAVEPOINT_FG; // for development checks only
  if (process.platform === 'win32' || fake) {
    const exe = [fake, path.join(process.resourcesPath, 'fg.exe'), path.join(__dirname, 'native', 'fg.exe')].find((f) => f && fs.existsSync(f));
    if (exe) {
      const p = spawn(exe, [], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }); let rest = '';
      p.stdout.setEncoding('utf8').on('data', (d) => { const l = (rest + d).split('\n'); rest = l.pop(); if (l.length) front = l.at(-1).trim(); });
      p.on('error', () => {}); app.on('will-quit', () => p.kill());
    }
  }
  setInterval(beat, 3000);
}
function beat(now = Date.now()) {
  if (!device.account || quitting) return; // the windows are already closing
  const was = workNow.active;
  const idle = locked ? Infinity : powerMonitor.getSystemIdleTime(), goal = Model.current(state)?.goal?.id;
  workNow = { ...tracker.tick(state, { now, exe: front, idle, extra, web: setOf(goal).some((l) => isUrl(l.target)) }), manual: tracker.manual };
  const day = Model.today(now), mine = Object.fromEntries(Object.entries(state.sessions).filter(([, s]) => s.day === day));
  workNow.today = Object.values(mine).reduce((a, s) => a + (s.sec || s.min * 60), 0);
  send('work', { ...workNow, sessions: mine, quickUsed: !!device.quickUsed, launch: device.launch });
  if ((workNow.active && now - sinceSave > 30_000) || (was && !workNow.active)) { sinceSave = now; persist(); if (was && !workNow.active) queueSync(); }
  showIsland(was !== workNow.active); drift(idle);
}
// One quiet reminder after ten minutes in something else, no sound and no second one.
let reminded = false;
function drift(idle) {
  if (!workNow.away) reminded = false;
  const c = Model.current(state);
  if (reminded || workNow.away < 600 || !workNow.away || idle > 60 || !c || device.island === false || mode === 'input' || win.isFocused()) return;
  reminded = true; say(`Back to: ${c.title}`, 9000);
}
let locked = false, repos = null, scanned = 0;
async function commits() {
  if (!device.account) return;
  if (!repos || Date.now() - scanned > 6 * 3600e3) { scanned = Date.now(); repos = await git.findRepos(app.getPath('home')); }
  let fresh = false;
  const mine = (d) => `${d}.${device.machine}`, since = Date.now() - 3 * 864e5, known = Object.fromEntries([0, 1, 2, 3, 4].map((i) => Model.today(Date.now() - i * 864e5)).map((d) => [d, state.auto[mine(d)]?.git]));
  const got = await git.commits(repos, since, known); if (!device.account) return;
  for (const [d, list] of Object.entries(got)) if (JSON.stringify(state.auto[mine(d)]?.git) !== JSON.stringify(list)) { state.auto[mine(d)] = { git: list, at: Model.tick(state.auto[mine(d)]) }; fresh = true; }
  if (fresh) changed();
}

// ——— the island on top of windows ———
const SIZE = { mini: [118, 38], full: [400, 52], input: [620, 116] };
let mode = 'mini', fold, moved = false;
function place(m) {
  if (quitting) return;
  mode = m; const [w, h] = SIZE[m], d = screen.getDisplayMatching(island.getBounds()), a = (device.islandAt ? screen.getDisplayNearestPoint(device.islandAt) : d).workArea, c = device.islandAt || { x: a.x + a.width / 2, y: a.y + 8 };
  island.setBounds({ x: Math.round(Math.min(a.x + a.width - w, Math.max(a.x, c.x - w / 2))), y: Math.round(Math.min(a.y + a.height - h, Math.max(a.y, c.y))), width: w, height: h });
  island.webContents.send('mode', m);
}
function unfold(ms) { clearTimeout(fold); if (mode !== 'full') place('full'); fold = setTimeout(() => { if (mode === 'full') place('mini'); }, ms); }
function islandInfo(text, ms) { island.webContents.send('info', { title: Model.current(state)?.title || 'No step picked', today: workNow.today || 0, say: text, ms }); }
function say(text, ms = 4500) {
  if (quitting) return;
  islandInfo(text, ms); sayUntil = Date.now() + ms; place('full'); island.setFocusable(false);
  if (!island.isVisible()) island.showInactive(); unfold(ms); setTimeout(showIsland, ms + 50);
}
function showIsland(changed) {
  if (!island || quitting || mode === 'input' || Date.now() < sayUntil) return;
  const want = device.island !== false && workNow.active && workNow.here && !(win.isVisible() && win.isFocused());
  if (want) { islandInfo(); if (!island.isVisible()) { place('full'); island.showInactive(); unfold(7000); } else if (changed) unfold(5000); } else if (island.isVisible()) island.hide();
}
function openQuick() {
  if (!device.account) return void win.show();
  if (mode === 'input' && island.isVisible()) return closeQuick();
  sayUntil = 0;
  clearTimeout(fold); islandInfo(); place('input'); island.setFocusable(true); island.show(); island.focus();
}
function closeQuick() { island.setFocusable(false); mode = 'full'; island.hide(); showIsland(true); }
function makeIsland() {
  island = new BrowserWindow({ width: 400, height: 52, show: false, frame: false, transparent: true, resizable: false, maximizable: false, minimizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, focusable: false, hasShadow: false, title: 'Savepoint', ...(MAC && { type: 'panel' }), // a panel takes the keyboard without bringing Savepoint to the front
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false } });
  island.setAlwaysOnTop(true, 'screen-saver');
  island.on('close', (e) => { if (!quitting) { e.preventDefault(); closeQuick(); } });
  island.on('blur', () => { if (mode === 'input' && !quitting) closeQuick(); });
  island.on('will-move', () => { moved = true; });
  island.on('moved', () => { if (!moved) return; moved = false; const b = island.getBounds(); device.islandAt = { x: Math.round(b.x + b.width / 2), y: b.y }; saveDevice(); });
  island.loadURL('app://savepoint/island.html');
}
function makeTray() {
  tray = new Tray(MAC ? path.join(__dirname, 'build', 'trayTemplate.png') : nativeImage.createFromPath(path.join(__dirname, 'build', 'icon.png')).resize({ width: 32, height: 32 }));
  tray.setToolTip('Savepoint');
  tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open Savepoint', click: () => { win.show(); win.focus(); } }, { label: 'Quick note', click: openQuick }, { type: 'separator' }, { label: 'Quit', click: () => { quitting = true; app.quit(); } }]));
  if (!MAC) tray.on('click', () => { win.show(); win.focus(); });
}

// The first unlock of a new day shows the home screen once, if Savepoint is allowed to open by itself.
function seen() { const d = Model.today(), first = device.seen !== d; if (first) { device.seen = d; saveDevice(); } return first; }
function greet() { queueSync(0); if (device.account && app.getLoginItemSettings(LOGIN).openAtLogin && seen()) { send('morning'); win.show(); win.focus(); } }

// ——— Claude ———
let stopClaude = null; const claudeDid = [];
function startClaude() { if (device.claude && !stopClaude) stopClaude = claude.serve(app.getPath('userData'), fromClaude); }
function fromClaude(op, args) {
  device.claude = { ...device.claude, at: Date.now() }; saveDevice();
  if (op === 'hello') { send('claude', device.claude); return true; }
  if (!device.account) throw new Error('Savepoint is open but not set up yet. Ask the user to choose how to start on its first screen.');
  const next = structuredClone(state), r = claude.run(next, op, args);
  if (r.back) { state = next; claudeDid.push({ ...r.back, say: r.say }); if (claudeDid.length > 30) claudeDid.shift(); changed(); }
  send('claude', { ...device.claude, say: r.say });
  return r.out;
}

const handlers = {
  init: () => snapshot(),
  save(next) { if (!device.account) return; state = mergeState(state, next); queueSync(); if (!persist()) throw new Error('Can’t write to the disk. Trying again.'); },
  focus(on) { Object.assign(tracker, { manual: !!on, lastWork: 0, stretch: 0, long: false }); beat(); },
  quick({ text, mode }) {
    const r = quick(state, String(text), mode, crypto.randomUUID().slice(0, 8)); if (!r) return null;
    changed(); if (!device.quickUsed) { device.quickUsed = true; saveDevice(); }
    say(r.say); return r;
  },
  quickClose: () => closeQuick(),
  islandHover(on) { if (mode === 'input') return; if (on) { clearTimeout(fold); if (mode !== 'full') place('full'); } else unfold(900); },
  openMain() { win.show(); win.focus(); },
  setOption({ name, value }) { if (['island', 'autorun'].includes(name)) { device[name] = !!value; saveDevice(); showIsland(true); } },
  startLocal() { device.account = 'local'; saveDevice(); state = loadState(); commits(); return snapshot(); },
  async signIn() {
    if (!client) throw new Error('Google sign-in isn’t set up yet.');
    const s = await google.signIn(client, (url) => shell.openExternal(url));
    const local = device.account === 'local' ? state : null;
    session = s;
    saveSession();
    device.account = 'g' + s.user.id;
    saveDevice();
    state = mergeState(loadState(), local);
    if (!state.profile.name) state.profile = { name: s.user.name, at: 1 }; // the name chosen on another computer wins
    if (persist() && local) fs.rmSync(at('saves', 'local.json'), { force: true });
    await runSync(); commits();
    win.show();
    return snapshot();
  },
  async signOut() {
    // The access itself is not revoked: that would sign out the person's other computers too.
    await syncing; await runSync(); if (!persist()) throw new Error('Your notes couldn’t be saved to the disk. Try again in a moment'); claudeDid.length = 0;
    session = null;
    saveSession();
    device.account = null; device.machine = tracker.machine = crypto.randomUUID().slice(0, 6); // what comes next is counted apart, so a later sign-in adds to the account instead of replacing
    saveDevice();
    state = empty(); workNow = { active: false }; tracker.manual = false; showIsland(); island.reload(); // a line typed there and not sent belongs to the one who leaves
    setSync('off');
    return snapshot();
  },
  async claudeConnect() {
    device.claude ||= {}; saveDevice(); startClaude();
    if (!app.getApplicationNameForProtocol('claude://')) return 'missing';
    const file = [path.join(process.resourcesPath, 'savepoint.mcpb'), path.join(__dirname, 'connector', 'savepoint.mcpb')].find((f) => fs.existsSync(f));
    // Claude from the Microsoft Store doesn't register .mcpb, so hand the file straight to its executable.
    const store = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WindowsApps', 'claude-desktop.exe');
    if (await new Promise((ok) => { spawn(store, [file], { detached: true, stdio: 'ignore' }).once('spawn', () => ok(true)).once('error', () => ok(false)).unref(); })) return 'opened';
    if (!(await shell.openPath(file))) return 'opened';
    shell.showItemInFolder(file); return 'folder';
  },
  claudeAsk({ kind, title }) { return shell.openExternal('claude://claude.ai/new?q=' + encodeURIComponent(claude.PROMPTS[kind](String(title || '')))); },
  claudeUndo() { claude.undo(state, claudeDid); changed(); return claudeDid.at(-1)?.say; }, // undo goes one by one, newest first
  claudeOff() { stopClaude?.(); stopClaude = null; delete device.claude; saveDevice(); },
  syncNow: () => runSync(),
  async pickClient() {
    const r = await dialog.showOpenDialog(win, { title: 'Client file from Google Cloud', filters: [{ name: 'JSON', extensions: ['json'] }], properties: ['openFile'] });
    if (r.canceled) return false;
    const text = fs.readFileSync(r.filePaths[0], 'utf8');
    client = google.parseClient(text);
    fs.writeFileSync(at('google.json'), text);
    return true;
  },
  // A program, a document or a whole folder
  async pickProgram(folder) {
    const r = await dialog.showOpenDialog(win, { title: 'What to open when you start working', ...(MAC && !folder && { defaultPath: '/Applications' }), properties: [folder ? 'openDirectory' : 'openFile'] });
    return r.canceled ? null : r.filePaths[0];
  },
  // A goal can have its own set. Without a list it goes back to the common one.
  setLaunch({ list, goal }) {
    const l = list?.map(({ name, target }) => ({ name: String(name), target: String(target) }));
    if (!goal) device.launch = l; else if (l) (device.places ||= {})[goal] = l; else delete device.places?.[goal];
    saveDevice(); readTargets();
  },
  // Only launches what is saved on this computer: these lists never go to the cloud and never come from it.
  async runLaunch(goal) {
    const failed = [];
    for (const { name, target } of setOf(goal)) if (await openTarget(target)) failed.push(name);
    return failed;
  },
  async runOne({ i, goal }) { const l = setOf(goal)[i]; return l ? openTarget(l.target) : ''; },
  programs,
  icons: async (targets) => Object.fromEntries(await Promise.all(targets.map(async (t) => [t, await iconOf(t)]))),
  news: (force) => news.load(at('news.json'), device.channels || news.DEFAULT, force),
  async addChannel(text) { const c = await news.resolve(text); device.channels = [...(device.channels || news.DEFAULT).filter((x) => x.id !== c.id), c]; saveDevice(); return device.channels; },
  removeChannel(id) { device.channels = (device.channels || news.DEFAULT).filter((x) => x.id !== id); saveDevice(); return device.channels; },
  openLink(url) { if (isUrl(url)) return shell.openExternal(url); },
  setAutostart(on) { app.setLoginItemSettings({ openAtLogin: !!on, ...LOGIN }); return app.getLoginItemSettings(LOGIN).openAtLogin; },
  async exportData() {
    const r = await dialog.showSaveDialog(win, { defaultPath: 'savepoint-data.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (r.canceled) return false;
    fs.writeFileSync(r.filePath, JSON.stringify(state, null, 2));
    return true;
  },
  async importData() {
    const r = await dialog.showOpenDialog(win, { title: 'Savepoint data file', filters: [{ name: 'JSON', extensions: ['json'] }], properties: ['openFile'] });
    if (r.canceled) return null;
    const d = readJson(r.filePaths[0], null);
    const fits = (m, ...texts) => Object.values(m || {}).every((x) => x && typeof x === 'object' && texts.every((k) => x[k] == null || typeof x[k] === 'string'));
    if (d?.v !== 1 || !d.nodes || !fits(d.nodes, 't', 'why', 'p') || !fits(d.diary, 'did', 'good', 'bad', 'next') || !fits(d.sessions, 'title', 'app') || !fits(d.auto) || !fits(d.practice, 'day')) throw new Error('This isn’t a Savepoint data file.');
    if (!device.account) { device.account = 'local'; saveDevice(); state = loadState(); }
    // A copy is loaded to get things back: what was deleted after it was made returns.
    const was = JSON.stringify(state), back = Object.keys(d.nodes).filter((id) => !d.nodes[id].del && state.nodes[id]?.del);
    state = mergeState(state, d); for (const id of back) state.nodes[id] = Model.edit(state.nodes[id], { del: false });
    changed(false);
    return { ...snapshot(), back, same: JSON.stringify(state) === was };
  },
};

if (!app.requestSingleInstanceLock()) app.quit();
else {
  for (const e of ['second-instance', 'activate']) app.on(e, () => { if (win?.isMinimized()) win.restore(); win?.show(); win?.focus(); });
  app.on('before-quit', () => { quitting = true; });
  if (!MAC) app.setAppUserModelId('fi.jegosin.savepoint');
  app.whenReady().then(() => {
    // No page may leave the app or open windows. A crashed page comes back by itself, at most once a minute.
    app.on('web-contents-created', (_e, w) => {
      let last = 0; w.setWindowOpenHandler(({ url }) => { if (isUrl(url)) shell.openExternal(url); return { action: 'deny' }; }); w.on('will-navigate', (e) => e.preventDefault());
      w.on('render-process-gone', (_x, d) => { if (d.reason !== 'clean-exit' && Date.now() - last > 60_000) { last = Date.now(); w.reload(); } });
    });
    device = readSafe(at('device.json')) || {};
    device.machine ||= crypto.randomUUID().slice(0, 6);
    if (device.launch) readTargets(); else detect();
    saveDevice();
    tracker = new Tracker(device.machine);
    client = loadClient();
    session = device.account?.startsWith('g') ? loadSession() : null;
    if (device.account?.startsWith('g') && !session) device.account = null;
    state = device.account ? loadState() : empty();

    protocol.handle('app', (req) => {
      const file = path.join(UI, decodeURIComponent(new URL(req.url).pathname));
      return file.startsWith(UI + path.sep) ? net.fetch(pathToFileURL(file).toString()) : new Response(null, { status: 404 });
    });
    for (const [name, fn] of Object.entries(handlers)) {
      ipcMain.handle(name, async (e, arg) => {
        if (![win, island].some((w) => e.senderFrame === w?.webContents.mainFrame)) throw new Error('forbidden');
        try { return { ok: await fn(arg) }; } catch (err) { return { error: err.message }; }
      });
    }
    const room = screen.getPrimaryDisplay().workAreaSize; // a small laptop screen gets a smaller window
    win = new BrowserWindow({
      width: Math.min(1376, room.width), height: Math.min(900, room.height), minWidth: 1040, minHeight: 680, show: false, backgroundColor: '#070708', title: 'Savepoint',
      icon: path.join(__dirname, 'build', 'icon.png'),
      titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#ededee', height: 40 },
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    if (MAC) Menu.setApplicationMenu(Menu.buildFromTemplate(['appMenu', 'fileMenu', 'editMenu', 'windowMenu'].map((role) => ({ role })))); else win.setMenu(null);
    win.once('ready-to-show', () => win.show());
    win.on('close', (e) => {
      if (quitting) return;
      e.preventDefault(); // stays next to the clock and keeps counting time
      if (win.isFullScreen()) { win.once('leave-full-screen', () => win.hide()); win.setFullScreen(false); } else win.hide();
      showIsland(true);
      if (!MAC && !device.trayTold) { device.trayTold = true; saveDevice(); tray.displayBalloon({ title: 'Savepoint is still running', content: 'It sits next to the clock and keeps track of time. Right-click the icon to quit.', iconType: 'none' }); }
    });
    win.on('session-end', () => { quitting = true; if (state) persist(); }); // Windows is really shutting down
    const leave = () => { showIsland(true); if (syncTimer) queueSync(0); };
    win.on('blur', leave); win.on('hide', leave);
    win.on('focus', () => { if (seen()) send('morning'); showIsland(false); if (Date.now() - (sync.at || 0) > 60_000) queueSync(0); });
    win.loadURL('app://savepoint/index.html');
    makeIsland(); makeTray(); startWatch(); startClaude(); queueSync(0); seen();
    for (const e of ['unlock-screen', 'resume']) powerMonitor.on(e, () => { locked = false; setTimeout(greet, 1500); });
    powerMonitor.on('lock-screen', () => { locked = true; tracker.lastWork = 0; beat(); }); // a locked computer is a break: the clock stops at once
    setInterval(() => { if (powerMonitor.getSystemIdleTime() < 600) queueSync(0); }, 5 * 60_000); // what other computers wrote
    hotkey = HOTKEYS.find((k) => globalShortcut.register(k, openQuick)) || null;
    setTimeout(commits, 4000); setInterval(commits, 5 * 60_000);
    if ((MAC ? app.getLoginItemSettings().wasOpenedAtLogin : process.argv.includes('--login')) && device.autorun && device.account) handlers.runLaunch(Model.current(state)?.goal?.id);
  });
  app.on('will-quit', () => { globalShortcut.unregisterAll(); stopClaude?.(); if (device && state) persist(); });
  app.on('window-all-closed', () => app.quit());
}
