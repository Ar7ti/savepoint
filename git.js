// Finds repositories in the home folder and reads their commit log. Read-only, no network.
const fs = require('node:fs/promises');
const path = require('node:path');
const { Model } = require('./ui/merge');

const SKIP = /^(node_modules|AppData|Application Data|Library|venv|\.venv|dist|build|target|Saved Games|Music|Videos|OneDriveTemp|\$.*|\..*)$/i;
// On a Mac these folders make the system ask for access, so they are left alone.
const ASKS = /^(Desktop|Documents|Downloads|Pictures|Movies)$/;
async function findRepos(home, depth = 5, limit = 15000) {
  const repos = []; let level = [home], seen = 0;
  for (let d = 0; d < depth && level.length; d++) {
    const next = [];
    for (const dir of level) {
      if (++seen > limit) return repos;
      let items; try { items = await fs.readdir(dir, { withFileTypes: true }); } catch { continue; }
      if (items.some((i) => i.name === '.git' && i.isDirectory())) { repos.push(dir); if (dir !== home) continue; }
      for (const i of items) if (i.isDirectory() && !SKIP.test(i.name) && !(process.platform === 'darwin' && dir === home && ASKS.test(i.name))) next.push(path.join(dir, i.name));
    }
    level = next;
  }
  return repos;
}
async function readLog(file, repo, since, out, gone) {
  let text; try { text = await fs.readFile(file, 'utf8'); } catch { return; }
  for (const line of text.split('\n')) {
    const m = line.match(/^(\S+) (\S+) .*? (\d{9,}) [+-]\d{4}\tcommit(?: \(([^)]*)\))?: (.*)$/); if (!m || m[3] * 1000 < since) continue;
    if (m[4] === 'amend') gone.add(m[1].slice(0, 10)); // the commit was rewritten, the old one no longer counts
    out.set(m[2], { day: Model.today(m[3] * 1000), h: m[2].slice(0, 10), t: m[3] * 1000, r: repo, m: m[5].slice(0, 90) });
  }
}
// Adds new commits to the ones already known: a finished day or a deleted worktree must not take them away.
async function commits(repos, since, known = {}) {
  const out = new Map(), gone = new Set();
  for (const dir of repos) {
    const git = path.join(dir, '.git'), name = path.basename(dir);
    await readLog(path.join(git, 'logs', 'HEAD'), name, since, out, gone);
    let trees = []; try { trees = await fs.readdir(path.join(git, 'worktrees')); } catch { /* no worktrees */ }
    for (const t of trees) await readLog(path.join(git, 'worktrees', t, 'logs', 'HEAD'), name, since, out, gone);
  }
  const by = {}; for (const { day, ...g } of out.values()) (by[day] ||= []).push(g);
  for (const d in by) by[d] = [...new Map([...(known[d] || []), ...by[d]].map((g) => [g.h, g])).values()].filter((g) => !gone.has(g.h)).sort((a, b) => a.t - b.t);
  return by;
}
module.exports = { findRepos, commits };
