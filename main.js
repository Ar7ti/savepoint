const { app, BrowserWindow, ipcMain, shell, dialog, safeStorage, protocol, net, globalShortcut, powerMonitor, screen, Tray, Menu, nativeImage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const google = require('./google');
const news = require('./news');
const git = require('./git');
const claude = require('./claude');
const { empty, mergeState, Model } = require('./ui/merge');
const { Tracker, quick, KNOWN } = require('./work');

// A custom scheme instead of file://, otherwise WebGL can't use the scene images.
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
const UI = path.join(__dirname, 'ui');

if (process.env.SAVEPOINT_DATA) app.setPath('userData', process.env.SAVEPOINT_DATA);
const at = (...p) => path.join(app.getPath('userData'), ...p);
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
function writeJson(f, v) {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f + '.tmp', JSON.stringify(v));
  fs.renameSync(f + '.tmp', f);
}

const HOTKEYS = ['Control+Shift+Space', 'Control+Alt+Space', 'Control+Shift+Enter'];
let island, tray, tracker, quitting = false, front = '', hotkey = null, workNow = { active: false }, extra = [];
let win, state, device, session = null, client = null, sync = { status: 'off' }, syncTimer, syncing = false, again = false;

const dataFile = () => at('saves', `${device.account || 'local'}.json`);
const loadState = () => mergeState(empty(), readJson(dataFile(), null));
const isUrl = (s) => /^https:\/\//i.test(s);
const send = (ch, v) => { for (const w of [win, island]) if (w && !w.isDestroyed()) w.webContents.send(ch, v); };
const LOGIN = { args: ['--login'] };
const saveDevice = () => writeJson(at('device.json'), device);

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

function setSync(status, error) { sync = { status, error, at: status === 'ok' ? Date.now() : sync.at }; send('sync', sync); }
function queueSync(ms = 4000) { if (session) { clearTimeout(syncTimer); syncTimer = setTimeout(runSync, ms); } }
async function runSync() {
  if (!session || !client) return;
  if (syncing) { again = true; return; }
  syncing = true;
  const who = session;
  setSync('busy');
  try {
    const token = await google.accessToken(client, who);
    const remote = await google.readRemote(token);
    if (who !== session) return;
    const merged = mergeState(state, remote.state);
    if (JSON.stringify(merged) !== JSON.stringify(state)) { state = merged; writeJson(dataFile(), state); send('state', state); }
    if (JSON.stringify(merged) !== JSON.stringify(remote.state)) await google.writeRemote(token, remote.id, merged);
    if (who === session) setSync('ok');
  } catch (e) {
    if (who === session) setSync('error', e.code === 'invalid_grant' ? 'Your sign-in expired. Sign out and sign in again.' : 'Can’t reach Google Drive. Your notes are saved on this computer.');
  } finally {
    syncing = false;
    if (again) { again = false; queueSync(500); }
  }
}

const snapshot = () => ({
  state, sync, launch: device.launch || [], account: device.account, user: session?.user || null, googleReady: !!client,
  autostart: app.getLoginItemSettings(LOGIN).openAtLogin, version: app.getVersion(), channels: device.channels || news.DEFAULT,
  claude: { on: !!device.claude, at: device.claude?.at || 0 }, hotkey, autorun: !!device.autorun, islandOn: device.island !== false, quickUsed: !!device.quickUsed, work: workNow,
});

async function iconOf(target) {
  if (isUrl(target)) return null;
  let file = target;
  if (process.platform === 'win32' && /\.lnk$/i.test(target)) { try { const l = shell.readShortcutLink(target); if (l.target && fs.existsSync(l.target)) file = l.target; } catch { /* keep the shortcut icon */ } }
  try { return (await app.getFileIcon(file, { size: 'large' })).toDataURL(); } catch { return null; }
}
const openTarget = (t) => (isUrl(t) ? shell.openExternal(t).then(() => '', (e) => e.message) : shell.openPath(t));
function shortcuts() {
  const seen = new Map();
  for (const base of [process.env.ProgramData, process.env.APPDATA]) {
    if (!base) continue;
    const dir = path.join(base, 'Microsoft', 'Windows', 'Start Menu', 'Programs');
    let files = []; try { files = fs.readdirSync(dir, { recursive: true }); } catch { continue; }
    for (const f of files) if (/\.lnk$/i.test(f) && !/uninstall|удал|readme|help|справка|documentation/i.test(f)) seen.set(path.parse(f).name, path.join(dir, f));
  }
  return [...seen].map(([name, target]) => ({ name, target })).sort((a, b) => a.name.localeCompare(b.name));
}
// First run: finds the apps the person works in.
function detect() {
  const all = shortcuts(), want = [/^t3 ?code/i, /^cursor$/i, /^visual studio code$/i, /^claude$/i, /^chatgpt$/i, /^codex$/i, /^figma$/i];
  return want.flatMap((re) => all.find((a) => re.test(a.name)) || []).slice(0, 3);
}
function readTargets() {
  extra = (device.launch || []).filter((l) => !isUrl(l.target)).map(({ target }) => { if (process.platform === 'win32' && /\.lnk$/i.test(target)) { try { return shell.readShortcutLink(target).target || target; } catch { /* keep the shortcut name */ } } return target; });
}

// ——— time tracking ———
let sinceSave = 0;
function startWatch() {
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
  if (!device.account) return;
  const was = workNow.active;
  workNow = { ...tracker.tick(state, { now, exe: front, idle: powerMonitor.getSystemIdleTime(), extra }), manual: tracker.manual };
  const day = Model.today(now), mine = Object.fromEntries(Object.entries(state.sessions).filter(([, s]) => s.day === day));
  workNow.today = Object.values(mine).reduce((a, s) => a + (s.sec || s.min * 60), 0);
  send('work', { ...workNow, sessions: mine });
  if ((workNow.active && now - sinceSave > 30_000) || (was && !workNow.active)) { sinceSave = now; writeJson(dataFile(), state); if (was && !workNow.active) queueSync(); }
  showIsland(was !== workNow.active);
}
let repos = null, scanned = 0;
async function commits() {
  if (!device.account) return;
  if (!repos || Date.now() - scanned > 6 * 3600e3) { scanned = Date.now(); repos = await git.findRepos(app.getPath('home')); }
  let fresh = false;
  for (const [d, list] of Object.entries(await git.commits(repos, Date.now() - 3 * 864e5))) if (JSON.stringify(state.auto[d]?.git) !== JSON.stringify(list)) { state.auto[d] = { git: list, at: Date.now() }; fresh = true; }
  if (fresh) { writeJson(dataFile(), state); send('state', state); }
}

// ——— the island on top of windows ———
const SIZE = { mini: [118, 38], full: [400, 52], input: [620, 116] };
let mode = 'mini', fold, moved = false;
function place(m) {
  mode = m; const [w, h] = SIZE[m], d = screen.getDisplayMatching(island.getBounds()), a = (device.islandAt ? screen.getDisplayNearestPoint(device.islandAt) : d).workArea, c = device.islandAt || { x: a.x + a.width / 2, y: a.y + 8 };
  island.setBounds({ x: Math.round(Math.min(a.x + a.width - w, Math.max(a.x, c.x - w / 2))), y: Math.round(Math.min(a.y + a.height - h, Math.max(a.y, c.y))), width: w, height: h });
  island.webContents.send('mode', m);
}
function unfold(ms) { clearTimeout(fold); if (mode !== 'full') place('full'); fold = setTimeout(() => { if (mode === 'full') place('mini'); }, ms); }
function islandInfo(say) { const c = Model.current(state); island.webContents.send('info', { title: c?.title || 'No step picked', goal: c?.goal?.t || '', today: workNow.today || 0, app: workNow.app, hotkey, say }); }
function showIsland(changed) {
  if (!island || mode === 'input') return;
  const want = device.island !== false && workNow.active && workNow.here && !(win.isVisible() && win.isFocused());
  if (want) { islandInfo(); if (!island.isVisible()) { place('full'); island.showInactive(); unfold(7000); } else if (changed) unfold(5000); } else if (island.isVisible()) island.hide();
}
function openQuick() {
  if (!device.account) return void win.show();
  if (mode === 'input' && island.isVisible()) return closeQuick();
  clearTimeout(fold); islandInfo(); place('input'); island.setFocusable(true); island.show(); island.focus();
}
function closeQuick() { island.setFocusable(false); mode = 'full'; island.hide(); showIsland(true); }
function makeIsland() {
  island = new BrowserWindow({ width: 400, height: 52, show: false, frame: false, transparent: true, resizable: false, maximizable: false, minimizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, focusable: false, hasShadow: false, title: 'Savepoint',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false } });
  island.setAlwaysOnTop(true, 'screen-saver');
  island.on('blur', () => { if (mode === 'input') closeQuick(); });
  island.on('will-move', () => { moved = true; });
  island.on('moved', () => { if (!moved) return; moved = false; const b = island.getBounds(); device.islandAt = { x: Math.round(b.x + b.width / 2), y: b.y }; saveDevice(); });
  island.loadURL('app://savepoint/island.html');
}
function makeTray() {
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'build', 'icon.png')).resize({ width: 32, height: 32 }));
  tray.setToolTip('Savepoint');
  tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open Savepoint', click: () => { win.show(); win.focus(); } }, { label: 'Quick note', click: openQuick }, { type: 'separator' }, { label: 'Quit', click: () => { quitting = true; app.quit(); } }]));
  tray.on('click', () => { win.show(); win.focus(); });
}

// ——— Claude ———
let stopClaude = null; const claudeDid = [];
function startClaude() { if (device.claude && !stopClaude) stopClaude = claude.serve(app.getPath('userData'), fromClaude); }
function fromClaude(op, args) {
  device.claude = { ...device.claude, at: Date.now() }; saveDevice();
  if (op === 'hello') { send('claude', device.claude); return true; }
  if (!device.account) throw new Error('Savepoint is open but not set up yet. Ask the user to choose how to start on its first screen.');
  const next = structuredClone(state), r = claude.run(next, op, args);
  if (r.back) { state = next; claudeDid.push({ ...r.back, say: r.say }); if (claudeDid.length > 30) claudeDid.shift(); writeJson(dataFile(), state); queueSync(); send('state', state); }
  send('claude', { ...device.claude, say: r.say });
  return r.out;
}

const handlers = {
  init: () => snapshot(),
  save(next) { state = mergeState(state, next); writeJson(dataFile(), state); queueSync(); },
  focus(on) { tracker.manual = !!on; if (on) { tracker.stretch = 0; tracker.lastWork = 0; } beat(); },
  quick({ text, step }) {
    const r = quick(state, String(text), step ? 'step' : '', crypto.randomUUID().slice(0, 8)); if (!r) return null;
    writeJson(dataFile(), state); queueSync(); send('state', state);
    if (!device.quickUsed) { device.quickUsed = true; saveDevice(); }
    islandInfo(r.say); island.setFocusable(false); place('full'); unfold(4500); return r;
  },
  quickClose: () => closeQuick(),
  islandHover(on) { if (mode === 'input') return; if (on) { clearTimeout(fold); if (mode !== 'full') place('full'); } else unfold(900); },
  openMain() { win.show(); win.focus(); },
  setOption({ name, value }) { if (['island', 'autorun'].includes(name)) { device[name] = !!value; saveDevice(); showIsland(true); } },
  startLocal() { device.account = 'local'; writeJson(at('device.json'), device); state = loadState(); return snapshot(); },
  async signIn() {
    if (!client) throw new Error('Google sign-in isn’t set up yet.');
    const s = await google.signIn(client, (url) => shell.openExternal(url));
    const local = device.account === 'local' ? state : null;
    session = s;
    saveSession();
    device.account = 'g' + s.user.id;
    writeJson(at('device.json'), device);
    state = mergeState(loadState(), local);
    if (!state.profile.name) state.profile = { name: s.user.name, at: Date.now() };
    writeJson(dataFile(), state);
    if (local) fs.rmSync(at('saves', 'local.json'), { force: true });
    await runSync();
    win.show();
    return snapshot();
  },
  async signOut() {
    await runSync(); claudeDid.length = 0;
    const old = session;
    session = null;
    saveSession();
    if (old) google.revoke(old);
    device.account = null;
    writeJson(at('device.json'), device);
    state = empty();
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
  claudeUndo() { claude.undo(state, claudeDid); writeJson(dataFile(), state); queueSync(); send('state', state); return claudeDid.at(-1)?.say; }, // undo goes one by one, newest first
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
  async pickProgram() {
    const r = await dialog.showOpenDialog(win, { title: 'What to open when you start working', filters: [{ name: 'Programs', extensions: ['exe', 'lnk', 'bat', 'url'] }], properties: ['openFile'] });
    return r.canceled ? null : { name: path.parse(r.filePaths[0]).name, target: r.filePaths[0] };
  },
  setLaunch(list) { device.launch = list.map(({ name, target }) => ({ name: String(name), target: String(target) })); saveDevice(); readTargets(); },
  // Only launches what is saved on this computer: this list never comes from the cloud.
  async runLaunch() {
    const failed = [];
    for (const { name, target } of device.launch || []) if (await openTarget(target)) failed.push(name);
    return failed;
  },
  async runOne(i) { const l = device.launch?.[i]; return l ? openTarget(l.target) : ''; },
  programs: () => shortcuts(),
  icons: async (targets) => Object.fromEntries(await Promise.all(targets.map(async (t) => [t, await iconOf(t)]))),
  news: (force) => news.load(at('news.json'), device.channels || news.DEFAULT, force),
  async addChannel(text) { const c = await news.resolve(text); device.channels = [...(device.channels || news.DEFAULT).filter((x) => x.id !== c.id), c]; writeJson(at('device.json'), device); return device.channels; },
  removeChannel(id) { device.channels = (device.channels || news.DEFAULT).filter((x) => x.id !== id); writeJson(at('device.json'), device); return device.channels; },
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
    if (d?.v !== 1 || !d.nodes) throw new Error('This isn’t a Savepoint data file.');
    if (!device.account) { device.account = 'local'; writeJson(at('device.json'), device); state = loadState(); }
    state = mergeState(state, d);
    writeJson(dataFile(), state);
    queueSync();
    return snapshot();
  },
};

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win?.isMinimized()) win.restore(); win?.show(); win?.focus(); });
  app.on('before-quit', () => { quitting = true; });
  app.setAppUserModelId('fi.jegosin.savepoint');
  app.whenReady().then(() => {
    device = readJson(at('device.json'), {});
    device.machine ||= crypto.randomUUID().slice(0, 6);
    device.launch ||= detect();
    saveDevice(); readTargets();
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
    win = new BrowserWindow({
      width: 1376, height: 900, minWidth: 1040, minHeight: 680, show: false, backgroundColor: '#1a2127', title: 'Savepoint',
      icon: path.join(__dirname, 'build', 'icon.png'),
      titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#f4f1ec', height: 40 },
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    win.setMenu(null);
    win.once('ready-to-show', () => win.show());
    win.webContents.setWindowOpenHandler(({ url }) => { if (isUrl(url)) shell.openExternal(url); return { action: 'deny' }; });
    win.webContents.on('will-navigate', (e) => e.preventDefault());
    win.on('close', (e) => {
      if (quitting) return;
      e.preventDefault(); win.hide(); showIsland(true); // stays next to the clock and keeps counting time
      if (!device.trayTold) { device.trayTold = true; saveDevice(); tray.displayBalloon({ title: 'Savepoint is still running', content: 'It sits next to the clock and keeps track of time. Right-click the icon to quit.', iconType: 'none' }); }
    });
    win.on('query-session-end', () => { quitting = true; });
    win.on('blur', () => showIsland(true)); win.on('hide', () => showIsland(true));
    win.on('focus', () => { showIsland(false); if (Date.now() - (sync.at || 0) > 60_000) queueSync(0); });
    win.loadURL('app://savepoint/index.html');
    makeIsland(); makeTray(); startWatch(); startClaude(); queueSync(0);
    hotkey = HOTKEYS.find((k) => globalShortcut.register(k, openQuick)) || null;
    setTimeout(commits, 4000); setInterval(commits, 5 * 60_000);
    if (process.argv.includes('--login') && device.autorun && device.account) handlers.runLaunch();
  });
  app.on('will-quit', () => { globalShortcut.unregisterAll(); stopClaude?.(); if (device?.account) writeJson(dataFile(), state); });
  app.on('window-all-closed', () => app.quit());
}
