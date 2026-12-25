const fs = require('node:fs');

const DEFAULT = [{ id: 'UCbRP3c757lWg9M-U7TyEkXA', name: 'Theo - t3.gg' }, { id: 'UCsBjURrPoezykLs9EqgamOA', name: 'Fireship' }];
const FRESH = 30 * 60_000, DAY = 864e5;
const get = async (url, type = 'json') => {
  const r = await fetch(url, { headers: { 'user-agent': 'Savepoint' }, signal: AbortSignal.timeout(12_000) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r[type]();
};
const text = (s = '') => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

function parseFeed(xml) {
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, e]) => {
    const pick = (re) => text(e.match(re)?.[1]), id = pick(/<yt:videoId>([\w-]+)</);
    return { kind: 'youtube', id, title: pick(/<title>([\s\S]*?)<\/title>/), from: pick(/<name>([\s\S]*?)<\/name>/), at: Date.parse(pick(/<published>([^<]+)</)), url: `https://www.youtube.com/watch?v=${id}`, img: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`, short: /\/shorts\//.test(e) };
  }).filter((v) => v.id && !v.short);
}
const video = async (c) => parseFeed(await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${c.id}`, 'text')).slice(0, 2);
const hacker = async () => (await get('https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=30')).hits.filter((h) => /^https:/.test(h.url || '')).sort((a, b) => b.points - a.points).slice(0, 4)
  .map((h) => ({ kind: 'hn', id: 'hn' + h.objectID, title: h.title, from: new URL(h.url).hostname.replace(/^www\./, ''), at: Date.parse(h.created_at), url: h.url, note: `${h.points}` }));
const github = async () => (await get(`https://api.github.com/search/repositories?q=${encodeURIComponent('created:>' + new Date(Date.now() - 7 * DAY).toISOString().slice(0, 10))}&sort=stars&order=desc&per_page=3`)).items
  .map((r) => ({ kind: 'github', id: 'gh' + r.id, title: r.description ? r.description.slice(0, 140) : r.name, from: r.full_name, at: Date.parse(r.created_at), url: r.html_url, note: r.stargazers_count.toLocaleString('en-GB') }));

// Exactly five stories: one source after another, newest first.
function pickFive(lists) {
  const q = lists.map((l) => [...l]), out = [];
  while (out.length < 5 && q.some((l) => l.length)) for (const l of q) if (l.length && out.length < 5) out.push(l.shift());
  return out;
}
async function load(file, channels, force) {
  let old = null; try { old = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* not loaded yet */ }
  const key = channels.map((c) => c.id).join();
  if (!force && old?.key === key && Date.now() - old.at < FRESH) return old;
  const done = await Promise.allSettled([Promise.all(channels.map((c) => video(c).catch(() => []))).then((l) => l.flat().sort((a, b) => b.at - a.at)), hacker(), github()]);
  const items = pickFive(done.map((d) => (d.status === 'fulfilled' ? d.value : [])));
  if (!items.length) return old ? { ...old, stale: true } : { at: 0, items: [], stale: true };
  const now = { key, at: Date.now(), items };
  fs.writeFileSync(file, JSON.stringify(now));
  return now;
}
// Takes an @name, a channel link or its ID
async function resolve(input) {
  let s = input.trim(); try { s = decodeURIComponent(s); } catch { /* a lone % */ }
  const id = s.match(/UC[\w-]{22}/)?.[0], handle = s.match(/youtube\.com\/(?!(?:shorts|watch|playlist|feed|live|embed|results)\b)((?:c\/|user\/|@)?[^/?#\s]+)/i)?.[1] || s.match(/@[\p{L}\p{N}._-]+/u)?.[0];
  if (!id && !handle) throw new Error('Paste a channel link or its @name.');
  let found = id;
  if (!found) found = (await get(`https://www.youtube.com/${encodeURI(handle)}`, 'text').catch((e) => { if (/^4/.test(e.message)) return ''; throw new Error('No internet connection. Try again later.'); })).match(/(?:"externalId":"|channel_id=|\/channel\/)(UC[\w-]{22})/)?.[1];
  if (!found) throw new Error('Couldn’t find that channel.');
  const xml = await get(`https://www.youtube.com/feeds/videos.xml?channel_id=${found}`, 'text').catch(() => { throw new Error('The channel isn’t responding.'); });
  return { id: found, name: text(xml.match(/<title>([\s\S]*?)<\/title>/)?.[1]) || handle?.replace(/^.*[/@]/, '') || found };
}
module.exports = { DEFAULT, load, resolve, parseFeed, pickFive };
