// Sign in with Google, to keep a copy of the saved work online. The copy sits in a hidden folder in the person's own
// Google Drive that only this app can open. There is no server of ours. Off until the person signs in.
// Every file is stored once, zipped and named by its SHA-256, so a save sends only what changed. A small list (a
// "snapshot") says which files belong together. Keys, the sign-in and the speech model are never sent.
const crypto = require('crypto');
const fs = require('fs');
const fsp = fs.promises;
const http = require('http');
const path = require('path');
const zlib = require('zlib');
const { promisify } = require('util');
const gzip = promisify(zlib.gzip); const gunzip = promisify(zlib.gunzip);
const restore = require('./restore');

const SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const FILE = 'cloud.json'; const COPY = 'cloud-copy';
const LEAVE_OUT = /(^|\/)library-index\.json$|\.tmp$|\.damaged-\d+$/; // made again by the app, or half-written
const DAY = 864e5;
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });
const b64 = (buf) => buf.toString('base64url');
const problem = (kind, text) => Object.assign(new Error(text), { kind });
const TEXT = {
  offline: 'No internet right now. Kindprep will try again.',
  expired: 'Google signed you out. Sign in again to keep saving.',
  full: 'Your Google Drive is full. Make some room, then click Save now.',
  other: 'Google had a problem. Kindprep will try again.',
};
const page = (title, text) => `<!doctype html><meta charset="utf-8"><title>Kindprep</title><body style="font:18px system-ui;max-width:32em;margin:15vh auto;padding:0 1em;color:#2b2622;background:#fbf8f3"><h1 style="font-weight:500">${title}</h1><p>${text}</p>`;

// A file's hash, a piece at a time, so a big file never freezes the app.
async function hashOf(buf) {
  const h = crypto.createHash('sha256');
  for (let i = 0; i < buf.length; i += 4 << 20) { h.update(buf.subarray(i, i + (4 << 20))); if (buf.length > 4 << 20) await new Promise(setImmediate); }
  return h.digest('hex');
}
// Only plain paths inside the saved-work items. Anything else in a list from the internet is refused.
function safePath(p) {
  if (typeof p !== 'string' || !p || p.length > 400 || /[\\:*?"<>|\x00-\x1f]/.test(p)) return false;
  const parts = p.split('/'); return restore.ITEMS.includes(parts[0]) && parts.every((x) => x && !/^\.+$/.test(x) && !/[. ]$/.test(x)) && !LEAVE_OUT.test(p);
}
async function walk(dir, rel = '', out = []) {
  let names; try { names = await fsp.readdir(path.join(dir, rel), { withFileTypes: true }); } catch { return out; }
  for (const x of names) {
    const p = rel ? `${rel}/${x.name}` : x.name; if (!rel && !restore.ITEMS.includes(x.name)) continue;
    if (x.isDirectory()) await walk(dir, p, out); else if (x.isFile() && safePath(p)) out.push(p);
  }
  return out;
}
// n at a time. After a problem no new one starts, and it waits for the ones still running before it says so.
async function each(list, n, fn) {
  let i = 0; let bad = null;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length && !bad) try { await fn(list[i++]); } catch (e) { bad = bad || e; } }));
  if (bad) throw bad;
}
// Which of this computer's snapshots to keep: the newest 5, then the newest of each earlier day, 10 in all.
// Many saves in one bad day can never push out the good copy from the day before.
function keepers(snaps) {
  const s = [...snaps].sort((a, b) => b.at - a.at); const keep = new Set(s.slice(0, 5).map((x) => x.id)); const days = new Set(s.slice(0, 5).map((x) => Math.floor(x.at / DAY)));
  for (const x of s.slice(5)) { const d = Math.floor(x.at / DAY); if (keep.size >= 10) break; if (!days.has(d)) { days.add(d); keep.add(x.id); } }
  for (const x of s.slice(5)) { if (keep.size >= 10) break; keep.add(x.id); }
  return keep;
}

class Cloud {
  // seal/open: Windows encryption for the sign-in. busy: true during a call. ready: false while a save to disk is waiting.
  constructor({ dir, app, config, seal, open, openBrowser, busy = () => false, onState = () => {}, base = '', every = 10 * 60e3, first = 60e3, wait = 3 * 60e3 }) {
    Object.assign(this, { dir, app, seal, open, openBrowser, busy, onState, every, first, wait });
    this.id = String(config?.clientId || '').trim(); this.secret = String(config?.clientSecret || '').trim(); this.on = Boolean(this.id);
    this.url = base ? { auth: `${base}/auth`, token: `${base}/token`, revoke: `${base}/revoke`, api: `${base}/drive/v3`, up: `${base}/upload/drive/v3` }
      : { auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', revoke: 'https://oauth2.googleapis.com/revoke', api: 'https://www.googleapis.com/drive/v3', up: 'https://www.googleapis.com/upload/drive/v3' };
    this.file = path.join(dir, FILE); this.data = {}; this.access = null; this.note = ''; this.saving = false; this.tag = `s-${app.replace(/[^\w]/g, '')}-`;
    try { const d = JSON.parse(fs.readFileSync(this.file, 'utf8')); if (d && typeof d === 'object' && !Array.isArray(d)) this.data = d; } catch { /* never signed in */ }
    if (!this.data.device) this.data.device = crypto.randomUUID();
    this.gen = 0; // goes up at every sign in or out, so an old job can't write under a new account
  }
  write() { try { fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.data)); fs.renameSync(`${this.file}.tmp`, this.file); } catch { /* next time */ } }
  get signedIn() { return Boolean(this.data.token); }
  state() { return { on: this.on, signedIn: this.signedIn, email: this.data.email || '', at: this.data.at || 0, saving: this.saving, note: this.note, again: Boolean(this.data.again) }; }
  tell(note) { if (note !== undefined) this.note = note; this.onState(this.state()); }

  // ---- signing in
  async signIn() {
    if (!this.on) throw problem('other', 'Sign in is not set up in this version.');
    this.cancel?.();
    const state = b64(crypto.randomBytes(32)); const verifier = b64(crypto.randomBytes(48)); const challenge = b64(crypto.createHash('sha256').update(verifier).digest());
    const same = (s) => { const a = Buffer.from(String(s || '')); const b = Buffer.from(state); return a.length === b.length && crypto.timingSafeEqual(a, b); };
    const server = http.createServer(); let redirect = '';
    const code = await new Promise((ok, no) => {
      const stop = (e) => { clearTimeout(t); server.close(); server.closeIdleConnections?.(); this.cancel = null; if (e) no(e); };
      const t = setTimeout(() => stop(problem('late', 'That took too long. Click Sign in with Google to try again.')), this.wait);
      this.cancel = () => stop(problem('canceled', ''));
      server.on('error', () => stop(problem('other', 'Kindprep could not open the sign-in page. Try again.')));
      server.on('request', (q, r) => {
        const u = new URL(q.url, 'http://127.0.0.1'); const say = (n, a, b) => { r.writeHead(n, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'", 'cache-control': 'no-store', connection: 'close' }); r.end(page(a, b)); };
        if (q.method !== 'GET' || u.pathname !== '/') { say(404, 'Nothing here', 'Go back to Kindprep.'); return; }
        // Only the answer to our own question counts. Anything else is refused, and we keep waiting for the real one.
        if (!same(u.searchParams.get('state'))) { say(400, 'That did not match', 'Go back to Kindprep and click Sign in with Google again.'); return; }
        const got = u.searchParams.get('code');
        if (got) { say(200, 'You are signed in', 'You can close this page and go back to Kindprep.'); stop(); ok(got); } else { say(200, 'Not signed in', 'Go back to Kindprep if you want to try again.'); stop(problem('canceled', 'You did not sign in. Nothing was saved online.')); }
      });
      server.listen(0, '127.0.0.1', () => {
        redirect = `http://127.0.0.1:${server.address().port}`;
        const q = new URLSearchParams({ client_id: this.id, redirect_uri: redirect, response_type: 'code', scope: SCOPE, state, code_challenge: challenge, code_challenge_method: 'S256', access_type: 'offline', prompt: 'consent select_account' });
        Promise.resolve(this.openBrowser(`${this.url.auth}?${q}`)).catch(() => stop(problem('other', 'Kindprep could not open your browser.')));
      });
    });
    const j = await this.token({ grant_type: 'authorization_code', code, redirect_uri: redirect, code_verifier: verifier });
    if (!String(j.scope || '').split(' ').includes(SCOPE)) { this.revoke(j.refresh_token || j.access_token); throw problem('other', 'Google needs your OK to save. Sign in again and tick the box about Kindprep\'s own data.'); }
    if (!j.refresh_token) throw problem('other', 'Google did not finish the sign in. Try again.');
    this.gen++; this.access = { token: j.access_token, until: Date.now() + (j.expires_in - 60) * 1000 };
    let email = ''; try { email = (await this.api('/about?fields=user(emailAddress)')).user.emailAddress; } catch { /* only for show */ }
    const { device } = this.data; this.data = { device, token: this.seal(j.refresh_token), email }; this.write(); this.tell('');
    return this.state();
  }
  async token(form) {
    let r; try { r = await fetch(this.url.token, { method: 'POST', signal: AbortSignal.timeout(30e3), body: new URLSearchParams({ client_id: this.id, ...(this.secret ? { client_secret: this.secret } : {}), ...form }) }); } catch { throw problem('offline', TEXT.offline); }
    const j = await r.json().catch(() => ({}));
    if (r.ok) return j;
    throw problem(j.error === 'invalid_grant' ? 'expired' : 'other', j.error === 'invalid_grant' ? TEXT.expired : TEXT.other);
  }
  async bearer() {
    if (this.access && this.access.until > Date.now()) return this.access.token;
    const t = this.data.token && this.open(this.data.token); if (!t) throw problem('expired', TEXT.expired);
    const j = await this.token({ grant_type: 'refresh_token', refresh_token: t }); this.access = { token: j.access_token, until: Date.now() + (j.expires_in - 60) * 1000 };
    return this.access.token;
  }
  async revoke(t) { if (t) try { return (await fetch(this.url.revoke, { method: 'POST', signal: AbortSignal.timeout(10e3), body: new URLSearchParams({ token: t }) })).ok; } catch { /* offline */ } return false; }
  async signOut() {
    this.gen++; this.cancel?.(); const t = this.data.token && this.open(this.data.token);
    this.data = { device: this.data.device }; this.access = null; this.write(); this.tell(''); await this.revoke(t); return this.state();
  }

  // ---- talking to Drive
  async call(url, opt = {}, ms = 60e3) {
    for (let i = 0; ; i++) {
      const token = await this.bearer(); let r;
      try { r = await fetch(url, { ...opt, headers: { ...opt.headers, authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(ms) }); } catch { if (i < 1) { await pause(500); continue; } throw problem('offline', TEXT.offline); }
      if (r.ok) return r;
      const text = await r.text().catch(() => '');
      if (r.status === 401 && i < 1) { this.access = null; continue; }
      if (r.status === 401) throw problem('expired', TEXT.expired);
      if (/storageQuotaExceeded/.test(text)) throw problem('full', TEXT.full);
      if ((r.status >= 500 || r.status === 429 || /rateLimitExceeded/i.test(text)) && i < 3) { await pause(600 * 2 ** i); continue; }
      throw Object.assign(problem('other', TEXT.other), { status: r.status });
    }
  }
  async api(p, opt) { return (await this.call(`${this.url.api}${p}`, opt)).json(); }
  async list() {
    const out = []; let next = '';
    do { const j = await this.api(`/files?${new URLSearchParams({ spaces: 'appDataFolder', pageSize: '1000', fields: 'nextPageToken,files(id,name,createdTime)', ...(next ? { pageToken: next } : {}) })}`); out.push(...(j.files || [])); next = j.nextPageToken || ''; } while (next);
    return out;
  }
  async put(name, buf, type) {
    const meta = JSON.stringify({ name, parents: ['appDataFolder'] });
    if (buf.length <= 4 << 20) {
      const b = `kp${b64(crypto.randomBytes(12))}`;
      const body = Buffer.concat([Buffer.from(`--${b}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${b}\r\ncontent-type: ${type}\r\n\r\n`), buf, Buffer.from(`\r\n--${b}--`)]);
      return (await this.call(`${this.url.up}/files?uploadType=multipart&fields=id`, { method: 'POST', headers: { 'content-type': `multipart/related; boundary=${b}` }, body }, 180e3)).json();
    }
    const r = await this.call(`${this.url.up}/files?uploadType=resumable&fields=id`, { method: 'POST', headers: { 'content-type': 'application/json; charset=UTF-8', 'x-upload-content-type': type }, body: meta });
    return (await this.call(r.headers.get('location'), { method: 'PUT', headers: { 'content-type': type }, body: buf }, 20 * 60e3)).json();
  }
  async get(id) { return Buffer.from(await (await this.call(`${this.url.api}/files/${encodeURIComponent(id)}?alt=media`, {}, 20 * 60e3)).arrayBuffer()); }
  async del(id) { try { await this.call(`${this.url.api}/files/${encodeURIComponent(id)}`, { method: 'DELETE' }); } catch (e) { if (e.status !== 404) throw e; } }
  // A snapshot's name holds its computer and time, so most work needs only the names.
  snap(f) { const m = f.name.startsWith(this.tag) && f.name.slice(this.tag.length).match(/^([\w-]{36})-(\d{13})$/); return m ? { id: f.id, name: f.name, device: m[1], at: +m[2] } : null; }
  async read(id) { const m = JSON.parse((await gunzip(await this.get(id))).toString('utf8')); if (!m || !Array.isArray(m.files) || !m.files.every((x) => x && safePath(x.p) && /^[0-9a-f]{64}$/.test(x.h))) throw problem('other', 'That saved copy is not complete. Try another one.'); return m; }

  // ---- saving
  async save({ byHand = false } = {}) {
    if (!this.on || !this.signedIn || this.saving) return { ok: false, busy: this.saving };
    if (this.busy()) return { ok: false, error: 'Kindprep saves online after your call ends.' };
    const found = await restore.look(this.dir);
    if (!restore.used(found)) return { ok: false, empty: true, error: 'There is nothing to save yet.' }; // an empty app never takes a place online
    const gen = this.gen; const ok = () => { if (gen !== this.gen) throw problem('canceled', ''); if (this.busy()) throw problem('call', ''); };
    this.saving = true; if (byHand) this.tell('');
    try {
      const old = this.data.seen || {}; const seen = {}; const files = [];
      for (const p of (await walk(this.dir)).sort()) {
        ok(); const f = path.join(this.dir, ...p.split('/')); let st; try { st = await fsp.stat(f); } catch { continue; }
        const k = `${st.mtimeMs}-${st.size}`; let h = old[p]?.k === k ? old[p].h : '';
        if (!h) { let buf; try { buf = await fsp.readFile(f); } catch (e) { if (e.code === 'ENOENT') continue; throw problem('locked', 'Another program is using a file. Kindprep will try again.'); } h = await hashOf(buf); }
        seen[p] = { k, h }; files.push({ p, h });
      }
      const sum = await hashOf(Buffer.from(JSON.stringify(files)));
      if (sum === this.data.sum && !byHand && this.checked) { this.data.seen = seen; if (this.note) this.tell(''); return { ok: true, same: true }; }
      const send = async (have) => { const todo = [...new Map(files.filter((x) => !have.has(`b-${x.h}`)).map((x) => [x.h, x])).values()]; await each(todo, 4, async (x) => {
        ok(); const buf = await fsp.readFile(path.join(this.dir, ...x.p.split('/')));
        if (await hashOf(buf) !== x.h) throw problem('moving', ''); // changed while saving: the next round takes the new one
        const z = await gzip(buf); ok(); await this.put(`b-${x.h}`, z, 'application/gzip');
      }); return todo.length; };
      let all = await this.list(); this.checked = true; const mine = all.map((f) => this.snap(f)).filter((s) => s && s.device === this.data.device);
      if (sum === this.data.sum && mine.length) { this.data.at = Date.now(); this.data.seen = seen; this.write(); return { ok: true, same: true }; }
      const sent = await send(new Set(all.map((f) => f.name)));
      const at = Date.now(); ok();
      const m = { v: 1, app: this.app, at, interviews: found.interviews, questions: found.questions, calls: found.calls, facts: found.facts, voice: found.voice, files };
      const { id } = await this.put(`${this.tag}${this.data.device}-${at}`, await gzip(Buffer.from(JSON.stringify(m))), 'application/gzip');
      // Another computer may have tidied a file away while this was saving. Look once more.
      all = await this.list(); await send(new Set(all.map((f) => f.name)));
      if (gen !== this.gen) { await this.del(id).catch(() => {}); return { ok: false }; }
      Object.assign(this.data, { at, sum, seen }); delete this.data.again; this.write(); this.note = '';
      await this.tidy(all).catch(() => {});
      return { ok: true, sent };
    } catch (e) {
      if (['canceled', 'call', 'moving'].includes(e.kind)) return { ok: false, later: true };
      if (e.kind === 'expired' && gen === this.gen) { const { device, email } = this.data; this.data = { device, email, again: true }; this.access = null; this.write(); }
      this.note = e.kind ? e.message : TEXT.other; return { ok: false, kind: e.kind || 'other', error: this.note };
    } finally { this.saving = false; this.tell(); }
  }
  // Old snapshots of this computer go. Then files no snapshot of any app or computer uses, if they are over a day old
  // (a newer one may belong to a save that is still running somewhere else).
  async tidy(all, { mine = false } = {}) {
    const isSnap = (f) => /^s-/.test(f.name); const snaps = all.map((f) => this.snap(f)).filter(Boolean); const gone = new Set();
    const own = snaps.filter((s) => s.device === this.data.device); const keep = mine ? new Set() : keepers(own);
    for (const s of mine ? snaps : own) if (!keep.has(s.id)) { await this.del(s.id); gone.add(s.id); }
    if (!gone.size && !mine) return;
    const used = new Set();
    for (const f of all) if (isSnap(f) && !gone.has(f.id)) for (const x of (JSON.parse((await gunzip(await this.get(f.id))).toString('utf8')).files || [])) used.add(`b-${x.h}`); // one that can't be read stops the tidy
    await each(all.filter((f) => /^b-/.test(f.name) && !used.has(f.name) && (mine || Date.now() - Date.parse(f.createdTime) > DAY)), 4, (f) => this.del(f.id));
  }
  // Deletes this app's whole online copy, from every computer, then signs out so it isn't saved again.
  async deleteCopy() {
    if (!this.signedIn) return { ok: false, error: 'Sign in first.' };
    this.gen++; for (let i = 0; this.saving && i < 100; i++) await pause(100);
    try { await this.tidy(await this.list(), { mine: true }); } catch (e) { return { ok: false, error: e.kind === 'offline' ? 'No internet right now. Your online copy was not fully deleted. Try again.' : 'That did not finish. Try again.' }; }
    await this.signOut(); return { ok: true };
  }

  // ---- bringing it back
  async copies() {
    const snaps = (await this.list()).map((f) => this.snap(f)).filter(Boolean).sort((a, b) => b.at - a.at); const out = [];
    const first = snaps.filter((s, i) => snaps.findIndex((x) => x.device === s.device) === i).slice(0, 5); // the newest from every computer always shows
    for (const s of [...first, ...snaps.filter((x) => !first.includes(x))].slice(0, 12)) { if (out.length >= 6) break; try { const m = await this.read(s.id); out.push({ id: s.id, when: s.at, here: s.device === this.data.device, interviews: +m.interviews || 0, questions: +m.questions || 0, calls: +m.calls || 0, facts: Boolean(m.facts), voice: +m.voice || 0 }); } catch (e) { if (['offline', 'expired'].includes(e.kind)) throw e; } }
    return out.sort((a, b) => b.when - a.when);
  }
  // Downloads one copy into a folder, checks every file, and gives back the folder. Nothing in the app changes yet.
  async fetchCopy(id) {
    const m = await this.read(id); const at = new Map((await this.list()).map((f) => [f.name, f.id])); const to = path.join(this.dir, COPY);
    await fsp.rm(to, { recursive: true, force: true }); await fsp.mkdir(to, { recursive: true });
    const by = new Map(); for (const x of m.files) by.set(x.h, [...(by.get(x.h) || []), x.p]);
    try {
      await each([...by], 4, async ([h, ps]) => {
        if (!at.has(`b-${h}`)) throw problem('other', 'That saved copy is not complete. Try another one.');
        const buf = await gunzip(await this.get(at.get(`b-${h}`))); if (await hashOf(buf) !== h) throw problem('other', 'That saved copy is damaged. Try another one.');
        for (const p of ps) { const f = path.join(to, ...p.split('/')); await fsp.mkdir(path.dirname(f), { recursive: true }); await fsp.writeFile(f, buf); }
      });
    } catch (e) { await fsp.rm(to, { recursive: true, force: true }).catch(() => {}); throw e; }
    return to;
  }

  // Saves by itself, quietly. A problem waits for the next round.
  start() {
    fs.rm(path.join(this.dir, COPY), { recursive: true, force: true }, () => {}); // left from the last restore
    if (!this.on) return;
    const go = () => { this.save().catch(() => {}).finally(() => { this.timer = setTimeout(go, this.every); this.timer.unref?.(); }); };
    this.timer = setTimeout(go, this.first); this.timer.unref?.();
  }
  stop() { clearTimeout(this.timer); this.cancel?.(); }
}
module.exports = { Cloud, safePath, keepers, SCOPE, FILE };
