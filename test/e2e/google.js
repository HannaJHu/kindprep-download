// A pretend Google on this computer: sign-in page, tokens and the hidden Drive folder. Used by cloud.test.js and cloud.js.
const http = require('http'); const crypto = require('crypto');
function google() {
  const g = { files: new Map(), codes: new Map(), refresh: new Set(), access: new Set(), puts: [], mode: 'ok', scope: 'https://www.googleapis.com/auth/drive.appdata', asked: null, n: 0, email: 'sam@example.com', url: '' };
  const pend = new Map(); const id = () => `f${++g.n}`;
  const srv = http.createServer((q, r) => { const bits = []; q.on('data', (d) => bits.push(d)); q.on('end', () => {
    const body = Buffer.concat(bits); const u = new URL(q.url, g.url); const send = (n, o, h = {}) => { r.writeHead(n, { 'content-type': 'application/json', ...h }); r.end(typeof o === 'string' || Buffer.isBuffer(o) ? o : JSON.stringify(o)); };
    if (g.mode === 'offline') { q.socket.destroy(); return; }
    if (u.pathname === '/token') { const f = new URLSearchParams(body.toString());
      if (f.get('grant_type') === 'authorization_code') { const c = g.codes.get(f.get('code')); g.codes.delete(f.get('code')); const ok = c && c.redirect === f.get('redirect_uri') && crypto.createHash('sha256').update(f.get('code_verifier') || '').digest('base64url') === c.challenge; if (!ok) { send(400, { error: 'invalid_grant' }); return; } const rt = `r${++g.n}`; g.refresh.add(rt); const at = `a${++g.n}`; g.access.add(at); send(200, { access_token: at, refresh_token: rt, expires_in: 3600, scope: g.scope }); return; }
      if (!g.refresh.has(f.get('refresh_token'))) { send(400, { error: 'invalid_grant' }); return; } const at = `a${++g.n}`; g.access.add(at); send(200, { access_token: at, expires_in: 3600, scope: g.scope }); return; }
    if (u.pathname === '/revoke') { g.refresh.delete(new URLSearchParams(body.toString()).get('token')); send(200, {}); return; }
    if (!g.access.has(String(q.headers.authorization).replace('Bearer ', ''))) { send(401, { error: 'unauthorized' }); return; }
    if (g.mode === 'full' && q.method === 'POST') { send(403, { error: { errors: [{ reason: 'storageQuotaExceeded' }] } }); return; }
    const add = (meta, data) => { if (meta.parents?.[0] !== 'appDataFolder') { send(403, {}); return; } const f = { id: id(), name: meta.name, data, createdTime: new Date().toISOString() }; g.files.set(f.id, f); g.puts.push(f.name); send(200, { id: f.id }); };
    if (u.pathname === '/upload/drive/v3/files' && u.searchParams.get('uploadType') === 'multipart') { const b = `--${q.headers['content-type'].split('boundary=')[1]}`; const s = body.toString('latin1'); const one = s.indexOf('\r\n\r\n') + 4; const mid = s.indexOf(`\r\n${b}`, one); const two = s.indexOf('\r\n\r\n', mid + 2) + 4; add(JSON.parse(body.subarray(one, mid).toString()), body.subarray(two, s.lastIndexOf(`\r\n${b}--`))); return; }
    if (u.pathname === '/upload/drive/v3/files' && q.method === 'POST') { const k = id(); pend.set(k, JSON.parse(body)); send(200, {}, { location: `${g.url}/big/${k}` }); return; }
    if (u.pathname.startsWith('/big/')) { g.big = (g.big || 0) + 1; add(pend.get(u.pathname.slice(5)), body); return; }
    if (u.pathname === '/drive/v3/about') { send(200, { user: { emailAddress: g.email } }); return; }
    if (u.pathname === '/drive/v3/files') { if (u.searchParams.get('spaces') !== 'appDataFolder') { send(400, {}); return; } const all = [...g.files.values()]; const at = +(u.searchParams.get('pageToken') || 0); send(200, { files: all.slice(at, at + 7).map(({ id: i, name, createdTime }) => ({ id: i, name, createdTime })), ...(at + 7 < all.length ? { nextPageToken: String(at + 7) } : {}) }); return; }
    const f = g.files.get(u.pathname.split('/').pop()); if (!f) { send(404, {}); return; }
    if (q.method === 'DELETE') { g.files.delete(f.id); r.writeHead(204); r.end(); } else send(200, f.data, { 'content-type': 'application/octet-stream' });
  }); });
  // What the person's browser does: opens the address, says yes, and goes back to the app.
  g.browser = async (address, { state, deny } = {}) => { const u = new URL(address); g.asked = u.searchParams; const code = `c${++g.n}`; g.codes.set(code, { redirect: u.searchParams.get('redirect_uri'), challenge: u.searchParams.get('code_challenge') });
    const back = new URL(u.searchParams.get('redirect_uri')); back.searchParams.set('state', state || u.searchParams.get('state')); if (deny) back.searchParams.set('error', 'access_denied'); else back.searchParams.set('code', code); const r = await fetch(back); return { status: r.status, text: await r.text() }; };
  g.names = (p) => [...g.files.values()].filter((f) => f.name.startsWith(p)).map((f) => f.name);
  g.listen = () => new Promise((ok) => srv.listen(0, '127.0.0.1', () => { g.url = `http://127.0.0.1:${srv.address().port}`; ok(g); })); g.close = () => { srv.closeAllConnections(); srv.close(); };
  return g;
}
module.exports = { google };
