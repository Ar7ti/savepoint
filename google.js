const http = require('node:http');
const crypto = require('node:crypto');

const SCOPE = 'openid email profile https://www.googleapis.com/auth/drive.appdata';
const FILE = 'savepoint.json';
const b64 = (buf) => buf.toString('base64url');

const page = (title, text) => `<!doctype html><html lang="en"><meta charset="utf-8"><title>Savepoint</title>
<body style="margin:0;height:100vh;display:grid;place-content:center;text-align:center;background:#10302f;color:#edf1e6;font:18px/1.5 system-ui">
<h1 style="font-size:32px;margin:0 0 8px">${title}</h1><p style="margin:0">${text}</p></body></html>`;

// File from Google Cloud Console: { "installed": { client_id, client_secret } }
function parseClient(json) {
  const c = JSON.parse(json).installed;
  if (!c?.client_id) throw new Error('This needs a client file of the Desktop app type.');
  return { id: c.client_id, secret: c.client_secret };
}

const wait = () => AbortSignal.timeout(20_000);
async function post(url, params) {
  const r = await fetch(url, { method: 'POST', body: new URLSearchParams(params), signal: wait() });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(body.error_description || body.error || `Google answered ${r.status}`);
    e.code = body.error;
    throw e;
  }
  return body;
}

// Sign-in in the regular browser: loopback address + PKCE. A second attempt cancels the first.
let cancel;
function signIn(client, openBrowser, timeoutMs = 5 * 60_000) {
  cancel?.();
  const verifier = b64(crypto.randomBytes(48));
  const state = b64(crypto.randomBytes(24));
  return new Promise((resolve, reject) => {
    let redirect;
    const finish = (fn, v) => { clearTimeout(timer); server.close(); fn(v); };
    cancel = () => finish(reject, new Error('Sign-in was started again.'));
    const server = http.createServer(async (req, res) => {
      const q = new URL(req.url, redirect);
      if (q.pathname !== '/' || (!q.searchParams.has('code') && !q.searchParams.has('error'))) return res.writeHead(404).end();
      const reply = (t, s) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', connection: 'close' }).end(page(t, s));
      if (q.searchParams.get('state') !== state) return res.writeHead(400).end();
      if (q.searchParams.has('error')) {
        reply('Sign-in cancelled', 'Go back to Savepoint and try again.');
        return finish(reject, new Error('Sign-in was cancelled.'));
      }
      try {
        const t = await post('https://oauth2.googleapis.com/token', {
          client_id: client.id, client_secret: client.secret || '', code: q.searchParams.get('code'),
          code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: redirect,
        });
        if (!t.scope?.includes('drive.appdata')) throw new Error('Without access to its app folder Savepoint can’t save your data. Sign in again and tick the box.');
        const r = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { authorization: `Bearer ${t.access_token}` }, signal: wait() });
        if (!r.ok) throw new Error('Couldn’t tell whose account this is.');
        const u = await r.json();
        reply('Done', 'You can close this tab and go back to Savepoint.');
        finish(resolve, { refresh: t.refresh_token, access: t.access_token, expires: Date.now() + t.expires_in * 1000, user: { id: u.sub, name: u.given_name || u.name || '', email: u.email } });
      } catch (e) {
        reply('That didn’t work', 'See the Savepoint window for details.');
        finish(reject, e);
      }
    });
    const timer = setTimeout(() => finish(reject, new Error('Sign-in timed out.')), timeoutMs);
    server.on('error', (e) => finish(reject, e));
    server.listen(0, '127.0.0.1', () => {
      redirect = `http://127.0.0.1:${server.address().port}`;
      Promise.resolve(openBrowser('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
        client_id: client.id, redirect_uri: redirect, response_type: 'code', scope: SCOPE, state,
        code_challenge: b64(crypto.createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256',
        access_type: 'offline', prompt: 'consent',
      }))).catch(() => finish(reject, new Error('Couldn’t open your browser.')));
    });
  });
}

async function accessToken(client, session) {
  if (session.access && session.expires - Date.now() > 60_000) return session.access;
  const t = await post('https://oauth2.googleapis.com/token', {
    client_id: client.id, client_secret: client.secret || '', refresh_token: session.refresh, grant_type: 'refresh_token',
  });
  session.access = t.access_token;
  session.expires = Date.now() + t.expires_in * 1000;
  return session.access;
}

async function drive(token, url, init = {}) {
  const r = await fetch(url, { ...init, signal: wait(), headers: { ...init.headers, authorization: `Bearer ${token}` } });
  if (!r.ok) throw Object.assign(new Error(`Google Drive answered ${r.status}`), { status: r.status });
  return r.json();
}

async function readRemote(token) {
  const q = new URLSearchParams({ spaces: 'appDataFolder', q: `name='${FILE}'`, orderBy: 'createdTime', fields: 'files(id)' });
  const { files } = await drive(token, `https://www.googleapis.com/drive/v3/files?${q}`);
  if (!files.length) return { id: null, state: null };
  const state = await drive(token, `https://www.googleapis.com/drive/v3/files/${files[0].id}?alt=media`).catch((e) => {
    if (e instanceof SyntaxError) return null; // the file exists but is still empty
    throw e;
  });
  return { id: files[0].id, state };
}

async function writeRemote(token, id, state) {
  const json = { 'content-type': 'application/json' };
  if (!id) id = (await drive(token, 'https://www.googleapis.com/drive/v3/files', { method: 'POST', headers: json, body: JSON.stringify({ name: FILE, parents: ['appDataFolder'] }) })).id;
  await drive(token, `https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, { method: 'PATCH', headers: json, body: JSON.stringify(state) });
}

module.exports = { parseClient, signIn, accessToken, readRemote, writeRemote };
