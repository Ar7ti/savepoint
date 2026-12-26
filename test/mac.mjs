// Installs the built Savepoint.dmg on this Mac, opens it the way a person would and checks that it works. For the Mac runner: it replaces /Applications/Savepoint.app.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert';

const APP = '/Applications/Savepoint.app', BIN = `${APP}/Contents/MacOS/Savepoint`, DATA = path.join(os.homedir(), 'Library/Application Support/Savepoint'), PORT = '--remote-debugging-port=9333';
const sh = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120_000 }).trim(), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, fn, ms = 30_000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(300)) try { const v = await fn(); if (v) return v; } catch { /* not yet */ } shot('timeout'); throw new Error(`Timed out: ${what}`); };
const alive = () => { try { return sh('pgrep', '-f', BIN).split('\n').length > 0; } catch { return false; } };
const step = (name, v = 'ok') => console.log(`${name}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
fs.mkdirSync('dist/shots', { recursive: true }); const shot = (name) => { try { sh('screencapture', '-x', `dist/shots/${name}.png`); } catch (e) { step('no screenshot', e.message); } };

async function page(ms) {
  const target = await until('the window', async () => (await (await fetch('http://127.0.0.1:9333/json')).json()).find((t) => t.url.endsWith('/index.html')), ms);
  const ws = new WebSocket(target.webSocketDebuggerUrl), wait = new Map(); let n = 0; await new Promise((ok) => { ws.onopen = ok; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); wait.get(m.id)?.(m); };
  return (expression) => new Promise((ok, no) => { wait.set(++n, ({ result: r }) => (r.exceptionDetails ? no(new Error(r.exceptionDetails.exception?.description)) : ok(r.result.value))); ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } })); });
}
const quit = async () => { sh('osascript', '-e', 'quit app "Savepoint"'); await until('quitting', () => !alive()); };

const volume = sh('hdiutil', 'attach', '-nobrowse', 'dist/Savepoint.dmg').match(/\/Volumes\/.+$/m)[0];
sh('rm', '-rf', APP); sh('cp', '-R', `${volume}/Savepoint.app`, '/Applications/'); step('disk image', fs.readdirSync(volume).filter((f) => f[0] !== '.')); sh('hdiutil', 'detach', volume);
step('processors', sh('lipo', '-archs', BIN)); assert.match(sh('lipo', '-archs', BIN), /x86_64 arm64|arm64 x86_64/);
step('needs macOS', sh('plutil', '-extract', 'LSMinimumSystemVersion', 'raw', `${APP}/Contents/Info.plist`)); step('size, bytes', String(fs.statSync('dist/Savepoint.dmg').size));
sh('codesign', '--verify', '--deep', '--strict', APP); step('signature');

sh('open', '-a', APP, '--args', PORT); let run = await page();
await until('the first screen', () => run(`!!document.querySelector('.hi')`)); await sleep(1500); shot('first');
const info = await run('api.init()'); step('version', info.version); step('Google sign-in', info.googleReady); step('quick note', info.hotkey);
assert.equal(info.googleReady, !!process.env.CI && fs.existsSync('google.json')); assert.match(info.hotkey, /^Command/);
await run(`[...document.querySelectorAll('button')].find((b) => b.textContent === 'Start without an account').click()`);
await until('the first goal', () => run(`!!document.querySelector('#s')`));
await run(`for (const [id, v] of [['n', 'Lena'], ['g', 'Open my own studio'], ['s', 'Make the first website mockup']]) document.getElementById(id).value = v; document.querySelector('form button').click()`);
await run(`document.querySelector('#had').value = '400'; document.querySelector('.had button').click()`); await sleep(1500);
step('hours', await run(`document.querySelector('.sum b').textContent`)); assert.equal(await run(`document.querySelector('.sum b').textContent`), '400');
const bar = await run(`({ controls: navigator.windowControlsOverlay.getTitlebarAreaRect().x, icon: document.querySelector('#bar img').getBoundingClientRect().x })`); step('window buttons end, title starts', bar); assert.ok(bar.controls > 40 && bar.icon >= bar.controls);
await sleep(5000); shot('home');

const list = await run('api.programs()'), find = (n) => list.find((a) => a.name === n); step('programs', `${list.length}, first: ${list.slice(0, 6).map((a) => a.name).join(', ')}`);
assert.ok(find('Terminal') && find('Safari'));
const pics = await run(`api.icons(${JSON.stringify([find('Terminal').target, find('Safari').target])})`); step('icons', Object.values(pics).map((p) => p?.length)); assert.ok(Object.values(pics).every((p) => p?.length > 1000));

// Work by hand is on, so the clock runs although nobody touches this computer. Without a person an app that is not for work has no name.
await run('api.focus(true)');
for (const [app, name] of [['Terminal', /^Terminal$/], ['Safari', /^(Other apps)?$/], ['Savepoint', /^Savepoint$/]]) { sh('open', '-a', app); await until(`${app} in front`, async () => name.test((await run('api.init()')).work.app), 20_000); step('in front', app); }
await run('api.focus(false)');

await run('api.quick({ text: "Ask about fonts", mode: "" })'); await sleep(700); shot('island');
sh('osascript', '-e', 'tell application "System Events" to keystroke "w" using command down'); await until('closing hides the window', () => run('document.hidden')); step('closed, still running', String(alive())); assert.ok(alive());
sh('open', '-a', APP); await until('the Dock brings it back', () => run('!document.hidden')); step('opened again');
assert.equal(await run('api.setAutostart(true).then(async (on) => { await api.setAutostart(false); return on; })'), true); step('open at login');

// The Claude extension finds the app without being told where the data is.
await run('api.claudeConnect()'); const claude = path.join(DATA, 'claude.json'); await until('the Claude connection', () => fs.existsSync(claude));
const ext = spawn(process.execPath, ['connector/bundle/server/index.js'], { stdio: ['pipe', 'ignore', 'inherit'] }); await until('Claude says hello', () => run('api.init().then((i) => i.claude.at > 0)')); ext.kill(); step('Claude extension');
await quit(); step('quit'); assert.equal(JSON.parse(fs.readFileSync(path.join(DATA, 'saves/local.json'), 'utf8')).practice.start.min, 24000);

// The same bundle on an Intel Mac
if (os.arch() === 'arm64') { spawn('arch', ['-x86_64', BIN, PORT], { detached: true, stdio: ['ignore', 'ignore', 'inherit'] }).unref(); run = await page(180_000); /* the first start is translated */ await until('the Intel half', () => run(`document.querySelector('.sum b')?.textContent === '400'`)); step('Intel'); await quit(); }

const logs = path.join(os.homedir(), 'Library/Logs/DiagnosticReports'), crashes = fs.existsSync(logs) ? fs.readdirSync(logs).filter((f) => /^Savepoint/.test(f)) : []; step('crashes', crashes); assert.equal(crashes.length, 0);

// What a person sees after a download: macOS has to stop it as an unknown app, not call it damaged.
sh('xattr', '-w', '-r', 'com.apple.quarantine', `0081;${Math.floor(Date.now() / 1000).toString(16)};Safari;`, APP); spawn('open', ['-a', APP], { stdio: 'ignore' }); // waits for a click on the warning
const warning = await until('the warning', () => { const t = sh('osascript', '-e', 'tell application "System Events" to tell process "CoreServicesUIAgent" to get value of every static text of window 1'); return !/Verifying/.test(t) && t; }, 120_000); shot('gatekeeper'); step('warning', warning); assert.doesNotMatch(warning, /damaged/i);

let verdict = ''; try { sh('spctl', '-a', '-vv', APP); } catch (e) { verdict = e.stderr.trim(); } step('Gatekeeper', verdict);
process.exit(0);
