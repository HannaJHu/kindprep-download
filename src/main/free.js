// Free minutes: a tester types a code once, and Claude and Deepgram work without keys of their own.
// The app's small server (see the server folder) adds the real keys. Hidden while free-config.json has no address.
// A person's own key always wins. The pass only ever goes to our server, and a real key never does.
const config = require('./free-config.json');
const { getKey, setKey } = require('./store');

const PASS = /^kpfree_[A-Z0-9]{40}$/; const COVERS = ['anthropic', 'deepgram'];
const isPass = (key) => PASS.test(String(key || ''));
const url = () => { const u = String(process.env.KP_FREE_URL || config.url || '').replace(/\/+$/, ''); return /^https:\/\/|^http:\/\/127\.0\.0\.1:/.test(u) ? u : ''; };
const wsUrl = () => `${url().replace(/^http/, 'ws')}/v1/listen`;
let left = null; // { minutes, of, done }: what the server said last
let read = getKey; let write = setKey; // tests swap these
const pass = () => { if (!url()) return ''; const p = read('free'); return isPass(p) ? p : ''; };
// The pass, for a key this person does not have. Nothing once the minutes are used up.
const passFor = (name) => (COVERS.includes(name) && !left?.done ? pass() : '');
const state = () => ({ on: Boolean(url()), have: Boolean(pass()), minutes: left ? left.minutes : null, of: left ? left.of : null, done: Boolean(left?.done) });

// Anything the server says is already in plain words.
function plain(text) { const m = String(text || '').match(/"type"\s*:\s*"kindprep"\s*,\s*"message"\s*:\s*"((?:[^"\\]|\\.)*)"/); return m ? m[1].replace(/\\"/g, '"') : ''; }
// Cloudflare turns away anything that does not say what it is, so every request (and the sound line) gives the app's name.
async function ask(path, o = {}) {
  const r = await fetch(url() + path, { ...o, headers: { 'user-agent': 'Kindprep', ...o.headers }, signal: AbortSignal.timeout(8000) }); const t = await r.text();
  if (!r.ok) throw Object.assign(new Error(plain(t) || 'The free minutes are not working right now. Try again soon.'), { status: r.status, plain: true });
  return JSON.parse(t);
}
async function redeem(code) {
  if (!url()) return { ok: false, error: 'Free minutes are not on in this version.' };
  if (pass() && left && !left.done && left.minutes > 0) return { ok: false, error: `You still have about ${left.minutes} free minutes. Use the new code when they run out.` };
  // Only something shaped like a code is sent, so a key pasted here by mistake stays on this laptop.
  code = String(code || '').toUpperCase().replace(/[\s-]/g, ''); if (!/^[A-Z0-9]{8}$/.test(code)) return { ok: false, error: 'A code has 8 letters and numbers, like ABCD-2345.' };
  try {
    const r = await ask('/v1/redeem', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) });
    if (!isPass(r.pass)) throw new Error('bad pass');
    write('free', r.pass); left = { minutes: r.minutes, of: r.of, done: false }; return { ok: true, ...state() };
  } catch (e) { return { ok: false, error: e.plain ? e.message : /Windows encryption/.test(e.message) ? e.message : 'Could not reach Kindprep. Check your internet and try again.' }; }
}
// How much is left. busy: a call is going on or just ended, so the pass keeps working until its report is written.
async function refresh(busy = false) {
  const p = pass(); if (!p) return state();
  try { const r = await ask('/v1/me', { headers: { 'x-api-key': p } }); left = { minutes: r.minutes, of: r.of, done: !busy && r.minutes < 1 }; } catch (e) { if (e.status === 401 && !busy) left = { minutes: 0, of: left?.of || 0, done: true }; }
  return state();
}
// Tells the server a call is going on, for when the laptop does the hearing: then the call is not stopped in the middle.
async function live() { const p = pass(); if (p) try { await ask('/v1/live', { method: 'POST', headers: { 'x-api-key': p } }); } catch { /* the answer itself will say */ } }
// The server's note about this pass is deleted too. Offline: it is taken off this laptop anyway.
async function remove() { const p = pass(); if (p) { try { await ask('/v1/me', { method: 'DELETE', headers: { 'x-api-key': p } }); } catch { /* offline */ } write('free', ''); } left = null; return state(); }
const claude = (key) => (isPass(key) ? { baseURL: url() || 'http://127.0.0.1:9' } : {}); // never falls back to the usual address
const listen = (key) => (isPass(key) ? wsUrl() : '');

module.exports = { isPass, passFor, state, plain, redeem, refresh, live, remove, claude, listen, _test: (o) => { if (o.read) read = o.read; if (o.write) write = o.write; if ('left' in o) left = o.left; } };
