// Finds repositories in the home folder and reads their commit log. Read-only, no network.
const fs = require('node:fs/promises');
const path = require('node:path');
const { Model } = require('./ui/merge');

const SKIP = /^(node_modules|AppData|Application Data|Library|venv|\.venv|dist|build|target|Saved Games|Music|Videos|OneDriveTemp|\$.*|\..*)$/i;
async function findRepos(home, depth = 5, limit = 15000) {
  const repos = []; let level = [home], seen = 0;
  for (let d = 0; d < depth && level.length; d++) {
    const next = [];
    for (const dir of level) {
      if (++seen > limit) return repos;
      let items; try { items = await fs.readdir(dir, { withFileTypes: true }); } catch { continue; }
      if (items.some((i) => i.name === '.git' && i.isDirectory())) { repos.push(dir); continue; }
      for (const i of items) if (i.isDirectory() && !SKIP.test(i.name)) next.push(path.join(dir, i.name));
    }
    level = next;
  }
  return repos;
}
async function readLog(file, repo, since, out) {
  let text; try { text = await fs.readFile(file, 'utf8'); } catch { return; }
  for (const line of text.split('\n')) {
    const m = line.match(/^\S+ (\S+) .*? (\d{9,}) [+-]\d{4}\tcommit(?: \([^)]*\))?: (.*)$/);
    if (m && m[2] * 1000 >= since) out.set(m[1], { day: Model.today(m[2] * 1000), r: repo, m: m[3].slice(0, 90) });
  }
}
async function commits(repos, since) {
  const out = new Map();
  for (const dir of repos) {
    const git = path.join(dir, '.git'), name = path.basename(dir);
    await readLog(path.join(git, 'logs', 'HEAD'), name, since, out);
    let trees = []; try { trees = await fs.readdir(path.join(git, 'worktrees')); } catch { /* no worktrees */ }
    for (const t of trees) await readLog(path.join(git, 'worktrees', t, 'logs', 'HEAD'), name, since, out);
  }
  const by = {}; for (const { day, r, m } of out.values()) (by[day] ||= []).push({ r, m });
  return by;
}
module.exports = { findRepos, commits };
