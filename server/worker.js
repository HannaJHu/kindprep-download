// Kindprep's free minutes. A tester types a code once, and the app can use Claude and Deepgram without keys of its own.
// This small server adds the real keys, passes words and sound straight through, and counts what it costs.
// It never saves or logs words, sound or pictures. It keeps a scrambled pass and how much is left on it, nothing else about a person.
//
// Money safety, from the outside in: prepaid AI credit with auto-refill off, a cap for each month and day, and a limit for each person.
import { DurableObject } from 'cloudflare:workers';

// Prices in dollars per million tokens, which is the same as millionths of a dollar per token: input, output, cache read, cache write.
const PRICE = { 'claude-haiku-5-5': [0.10, 0.50, 0.01, 0.125], 'claude-sonnet-5-5': [2, 10, 0.2, 2.5] };
const LONG = { 'claude-haiku-5-5': [0.50, 2.50, 0.05, 0.625] }; // Haiku costs more when it reads over 100,000 tokens
const SOUND = 0.009 / 60 * 1e6; // Deepgram with special words, millionths of a dollar for one second of sound
const MINUTE = 34000; // what one minute of a live call costs with both voices and answers, used to show "minutes left"
const graceOf = (env) => (Number(env.GRACE) || 1.5) * 1e6; // a call that already started may go this far past the end, so it never stops in the middle
const LIVE_MS = 3 * 60000; // sound heard this recently means a call or practice is going on
const MAX_BODY = 8e6; const MAX_OUT = 8000; const MAX_REQUEST = 6e5; // bytes, tokens, millionths of a dollar for one request
const BURST = 60 * 32000; // no more than a minute of sound between two counts, 5 seconds apart
const DONE = 'Your free minutes are used up. Everything you made is still here. Add your own key in Settings, Keys, to keep going.';
const DOWN = 'The free minutes are not working right now. Try again soon, or add your own key in Settings, Keys.';

const say = (status, message, type = 'kindprep') => Response.json({ type: 'error', error: { type, message } }, { status, headers: { 'cache-control': 'no-store' } });
const json = (o) => Response.json(o, { headers: { 'cache-control': 'no-store' } });
const hash = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const passOf = (request) => request.headers.get('x-api-key') || (request.headers.get('authorization') || '').replace(/^(Token|Bearer) /, '');
const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 40);
const LETTERS = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'; // no I, L, O, U, 0 or 1, so a code is easy to read out loud
const random = (n) => { let s = ''; while (s.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n))) if (b < 240 && s.length < n) s += LETTERS[b % 30]; return s; };

// ---------- the ledger: one place that counts, so two requests can never spend the same cent ----------
export class Ledger extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql; this.lines = new Map(); this.holdMs = Number(env.HOLD_MS) || 10 * 60000;
    this.sql.exec('CREATE TABLE IF NOT EXISTS holds (k TEXT PRIMARY KEY, id TEXT, max REAL, at INTEGER)'); // on disk, so a restart never forgets one
    this.sql.exec('CREATE TABLE IF NOT EXISTS codes (id TEXT PRIMARY KEY, uses INTEGER, amount REAL, ends INTEGER)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS people (id TEXT PRIMARY KEY, amount REAL, spent REAL, live INTEGER, made INTEGER)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS days (day TEXT PRIMARY KEY, spent REAL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS tries (id TEXT PRIMARY KEY, n INTEGER, hour INTEGER)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS flags (id TEXT PRIMARY KEY, v TEXT)');
  }
  one(q, ...a) { return this.sql.exec(q, ...a).toArray()[0] || null; }
  // 0 on, 1 no new calls (one that is going on may finish), 2 stop everything now
  off() { return Number(this.one("SELECT v FROM flags WHERE id = 'off'")?.v || 0); }
  setOff(n) { this.sql.exec("INSERT OR REPLACE INTO flags VALUES ('off', ?)", String(n)); }
  // Wakes up by itself to charge forgotten requests and clear old guesses, even if nobody comes back.
  async arm() { if (await this.ctx.storage.getAlarm() === null) await this.ctx.storage.setAlarm(Date.now() + this.holdMs + 1000); }
  async alarm() { this.sweep(); this.sql.exec('DELETE FROM tries WHERE hour < ?', Math.floor(Date.now() / 3600000)); if (this.one('SELECT (SELECT count(*) FROM holds) + (SELECT count(*) FROM tries) AS n').n) await this.arm(); }
  today() { return new Date().toISOString().slice(0, 10); }
  spent() { const d = this.today(); return { day: this.one('SELECT spent FROM days WHERE day = ?', d)?.spent || 0, month: this.one("SELECT sum(spent) AS s FROM days WHERE day LIKE ? || '%'", d.slice(0, 7))?.s || 0 }; }
  charge(id, usd6) {
    if (!(usd6 > 0)) return;
    this.sql.exec('UPDATE people SET spent = spent + ? WHERE id = ?', usd6, id);
    this.sql.exec('INSERT INTO days VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET spent = spent + excluded.spent', this.today(), usd6);
  }
  // A request that never reported back is charged at its highest price, so money is never lost track of.
  sweep(now = Date.now()) {
    for (const h of this.sql.exec('SELECT * FROM holds WHERE at < ?', now - this.holdMs).toArray()) { this.sql.exec('DELETE FROM holds WHERE k = ?', h.k); this.charge(h.id, h.max); }
    for (const [k, l] of this.lines) if (now - l.at > 60000) this.lines.delete(k);
  }
  // May this person spend now? Someone in the middle of a call gets the grace, everyone else needs something left.
  gate(id) {
    this.sweep(); const p = this.one('SELECT * FROM people WHERE id = ?', id); const off = this.off();
    if (!p) return { no: 401, why: 'This code is no longer active. Ask for a new one, or add your own key in Settings, Keys.' };
    const live = Date.now() - p.live < LIVE_MS; if (off === 2 || (off && !live)) return { no: 503, why: DOWN };
    // A call that is going on may pass the day and month caps by a quarter, and other people's open requests never close it.
    const s = this.spent(); const more = live ? 1.25 : 1; const held = live ? 0 : this.one('SELECT sum(max) AS n FROM holds')?.n || 0;
    if (s.day + held >= this.env.CAP_DAY * 1e6 * more || s.month + held >= this.env.CAP_MONTH * 1e6 * more) return { no: 503, why: DOWN };
    const left = p.amount - p.spent + (live ? graceOf(this.env) : 0); if (left <= 0) return { no: 402, why: DONE };
    return { ok: true, left, live };
  }
  // Sets money aside before a request starts. Together they never go past what is left, except the very last one on its own.
  async hold(id, max) {
    const g = this.gate(id); if (g.no) return g; const m = this.one('SELECT count(*) AS n, sum(max) AS s FROM holds WHERE id = ?', id);
    if (m.n >= 6) return { no: 429, why: 'Too many questions at once. Try again in a moment.' };
    if (m.n && (m.s || 0) + max > g.left) return { no: 429, why: 'Your free minutes are almost used up. Try again in a moment.' };
    const k = crypto.randomUUID(); this.sql.exec('INSERT INTO holds VALUES (?, ?, ?, ?)', k, id, max, Date.now()); await this.arm(); return { ok: true, k };
  }
  settle(k, usd6) { const h = this.one('SELECT id FROM holds WHERE k = ?', k); if (!h) return; this.sql.exec('DELETE FROM holds WHERE k = ?', k); this.charge(h.id, usd6); }
  // The app says a call is going on (when the laptop does the hearing, no sound comes here).
  ping(id) { const g = this.gate(id); if (g.ok) this.sql.exec('UPDATE people SET live = ? WHERE id = ?', Date.now(), id); return g; }
  // One line of sound (a call has two). Checked when it opens and every few seconds after that.
  openLine(id) { const g = this.gate(id); if (g.no) return g; if ([...this.lines.values()].filter((l) => l.id === id).length >= 4) return { no: 429, why: 'Kindprep is already listening somewhere else. End that call first.' }; const k = crypto.randomUUID(); this.lines.set(k, { id, at: Date.now() }); return { ok: true, k }; }
  sound(k, id, usd6, end, heard) { // heard: real sound came on this line, so a quiet stretch in a call still counts as the call
    this.charge(id, usd6); if (end) this.lines.delete(k); else this.lines.set(k, { id, at: Date.now() });
    if (heard) this.sql.exec('UPDATE people SET live = ? WHERE id = ?', Date.now(), id);
    return end ? { ok: true } : this.gate(id);
  }
  async tryIt(who) { // guesses: 10 an hour from one place, 200 an hour from everywhere
    const hour = Math.floor(Date.now() / 3600000); this.sql.exec('DELETE FROM tries WHERE hour < ?', hour);
    for (const [id, max] of [[who, 10], ['all', 200]]) { if ((this.one('SELECT n FROM tries WHERE id = ?', id)?.n || 0) >= max) return false; }
    await this.arm(); for (const id of [who, 'all']) this.sql.exec('INSERT INTO tries VALUES (?, 1, ?) ON CONFLICT(id) DO UPDATE SET n = n + 1', id, hour);
    return true;
  }
  async redeem(code, id, who) {
    if (!await this.tryIt(who)) return { no: 429, why: 'Too many tries. Wait an hour, then type the code again.' };
    if (this.off()) return { no: 503, why: DOWN };
    const c = this.one('SELECT * FROM codes WHERE id = ?', code);
    if (!c) return { no: 404, why: 'That code does not work. Check each letter and try again.' };
    if (c.ends < Date.now()) return { no: 410, why: 'That code has ended. Ask for a new one.' };
    if (c.uses < 1) return { no: 410, why: 'That code was already used. Ask for a new one.' };
    this.sql.exec('UPDATE codes SET uses = uses - 1 WHERE id = ?', code);
    this.sql.exec('INSERT INTO people VALUES (?, ?, 0, 0, ?)', id, c.amount, Date.now());
    return { ok: true, ...this.me(id) };
  }
  me(id) { const p = this.one('SELECT amount, spent FROM people WHERE id = ?', id); return p ? { minutes: Math.max(0, Math.floor((p.amount - p.spent) / MINUTE)), of: Math.floor(p.amount / MINUTE) } : null; }
  forget(id) { this.sql.exec('DELETE FROM people WHERE id = ?', id); }
  addCodes(ids, amount, ends) { for (const id of ids) this.sql.exec('INSERT INTO codes VALUES (?, 1, ?, ?)', id, amount, ends); }
  summary() { const s = this.spent(); const p = this.one('SELECT count(*) AS n, sum(spent > 0) AS used, sum(spent >= amount) AS done, sum(spent) AS spent FROM people'); return { off: this.off(), today: s.day / 1e6, month: s.month / 1e6, people: p.n, used: p.used || 0, finished: p.done || 0, spent: (p.spent || 0) / 1e6, codesLeft: this.one('SELECT sum(uses) AS n FROM codes WHERE ends > ?', Date.now())?.n || 0 }; }
}

// ---------- Claude ----------
const OK_FIELDS = ['model', 'max_tokens', 'system', 'messages', 'stream', 'thinking', 'output_config']; // no tools: those can cost extra
const only = (o, keys) => o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).every((k) => keys.includes(k));
const bytes = (t) => new TextEncoder().encode(t).length;
const priceOf = (model, input) => (input > 1e5 && LONG[model]) || PRICE[model];
const ODD = { no: 'That request could not be read.' };
// Builds a clean copy of the request from the few things the app really sends, and works out what it could cost.
// Pictures and PDFs must be inside the request, never a web link. Anything unknown is refused, so nothing can hide a cost.
export function readRequest(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return ODD;
  for (const k of Object.keys(b)) if (!OK_FIELDS.includes(k)) return { no: `The free minutes do not cover "${k.slice(0, 30)}".` };
  if (!Object.hasOwn(PRICE, b.model)) return { no: 'The free minutes work with Claude Haiku and Claude Sonnet. Pick one in Settings, AI answers.' };
  if (!Array.isArray(b.messages) || !b.messages.length || !Number.isInteger(b.max_tokens) || b.max_tokens < 1) return ODD;
  if (b.thinking !== undefined && !(only(b.thinking, ['type']) && ['disabled', 'between_tools'].includes(b.thinking.type))) return ODD;
  if (b.output_config !== undefined && !(only(b.output_config, ['effort', 'format']) && [undefined, 'low', 'medium'].includes(b.output_config.effort))) return ODD;
  let tokens = 200; let pdf = false; let bad = null; const count = (t) => { tokens += bytes(t) / 2.5; };
  const block = (x) => {
    const keys = { text: ['type', 'text', 'cache_control'], image: ['type', 'source', 'cache_control'], document: ['type', 'source', 'title', 'cache_control'] }[x?.type];
    if (!keys) { bad = { no: 'The free minutes cover words, pictures and PDFs only.' }; return null; } if (!only(x, keys)) { bad = ODD; return null; }
    const out = { type: x.type }; if (x.cache_control) out.cache_control = { type: 'ephemeral' };
    if (x.type === 'text') { if (typeof x.text !== 'string') { bad = ODD; return null; } count(x.text); return { ...out, text: x.text }; }
    const s = x.source; if (!only(s, ['type', 'media_type', 'data']) || !['base64', 'text'].includes(s.type) || typeof s.data !== 'string') { bad = { no: 'Pictures and files must be sent from the app.' }; return null; }
    if (x.title !== undefined) { if (typeof x.title !== 'string') { bad = ODD; return null; } out.title = x.title.slice(0, 200); count(out.title); }
    if (s.type === 'text') count(s.data); else if (x.type === 'image') tokens += 5000; else pdf = true;
    return { ...out, source: { type: s.type, media_type: s.media_type, data: s.data } };
  };
  const content = (c) => { if (typeof c === 'string') { count(c); return c; } if (!Array.isArray(c)) { bad = ODD; return ''; } return c.map(block); };
  const body = { model: b.model, max_tokens: Math.min(b.max_tokens, MAX_OUT), messages: b.messages.map((m) => { if (!only(m, ['role', 'content'])) bad = ODD; return { role: m?.role, content: content(m?.content) }; }) };
  if (b.system !== undefined) body.system = content(b.system); if (b.stream !== undefined) body.stream = b.stream === true;
  if (b.thinking) body.thinking = { type: b.thinking.type }; if (b.output_config) { body.output_config = b.output_config; count(JSON.stringify(b.output_config)); }
  if (bad) return bad; const max = most(body, tokens); return max > MAX_REQUEST ? BIG : { body, max, pdf };
}
const BIG = { no: 'That is too much to read at once. Use a shorter file.' };
const most = (body, tokens) => { const p = priceOf(body.model, tokens); return tokens * p[3] + body.max_tokens * p[1]; };
const price = (model, u, spare) => { const i = u.input_tokens || 0; const c = u.cache_read_input_tokens || 0; const w = u.cache_creation_input_tokens || 0; const p = priceOf(model, i + c + w); return i * p[0] + c * p[2] + w * p[3] + Math.max(u.output_tokens || 0, spare || 0) * p[1]; };

async function claude(request, env, ctx, id, ledger) {
  if (Number(request.headers.get('content-length')) > MAX_BODY) return say(413, 'That file is too big.');
  const raw = await request.text(); if (raw.length > MAX_BODY) return say(413, 'That file is too big.');
  let b; try { b = JSON.parse(raw); } catch { return say(400, 'That request could not be read.'); }
  const r = readRequest(b); if (r.no) return say(400, r.no);
  const headers = { 'content-type': 'application/json', 'anthropic-version': '2023-06-01', 'x-api-key': env.ANTHROPIC_KEY }; const base = env.ANTHROPIC_URL || 'https://api.anthropic.com';
  if (r.pdf) { // a small PDF can hold hundreds of pages, so Claude counts it first. Counting is free.
    const g = await ledger.gate(id); if (g.no) return say(g.no, g.why);
    const { max_tokens: _m, stream: _s, ...rest } = r.body; let n = 0;
    try { const c = await fetch(`${base}/v1/messages/count_tokens`, { method: 'POST', headers, body: JSON.stringify(rest) }); if (c.ok) n = (await c.json()).input_tokens; else if (c.status !== 400) return say(503, DOWN); } catch { return say(503, DOWN); }
    if (!(n > 0)) return say(400, 'That file could not be read. Try a different one.'); r.max = most(r.body, n * 1.05); if (r.max > MAX_REQUEST) return say(400, BIG.no);
  }
  const h = await ledger.hold(id, r.max); if (h.no) return say(h.no, h.why);
  // Asked for up front, so the server stays awake long enough to write the cost down even when they hang up at once.
  let closed = false; let written; ctx.waitUntil(new Promise((ok) => { written = ok; })); const close = (usd6) => { if (closed) return; closed = true; ledger.settle(h.k, usd6).then(written, written); };
  const stop = new AbortController(); let up; request.signal?.addEventListener('abort', () => stop.abort()); // they hung up: Claude stops writing
  try {
    up = await fetch(`${base}/v1/messages`, { method: 'POST', signal: stop.signal, body: JSON.stringify(r.body), headers });
  } catch { close(stop.signal.aborted ? r.max : 0); return say(503, DOWN); }
  if (!up.ok) {
    const why = (await up.text().catch(() => '')).slice(0, 2000); close(0);
    // Our own key or credit is the problem: that is ours to fix, so the app must not tell them their key is wrong.
    if (up.status === 401 || up.status === 403 || /credit balance|billing/i.test(why)) return say(503, DOWN);
    return new Response(why, { status: up.status, headers: { 'content-type': up.headers.get('content-type') || 'application/json', 'cache-control': 'no-store' } });
  }
  const model = r.body.model;
  if (!r.body.stream) { let t; try { t = await up.text(); } catch { close(r.max); return say(503, DOWN); } try { close(price(model, JSON.parse(t).usage || {})); } catch { close(r.max); } return new Response(t, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } }); }
  // Streamed: every piece goes to the app at once. The counts Claude sends along are read on the way past.
  const reader = up.body.getReader(); const dec = new TextDecoder(); let rest = ''; let use = null; let wrote = 0; let whole = false;
  const note = (chunk) => {
    rest += dec.decode(chunk, { stream: true }); const lines = rest.split('\n'); rest = lines.pop();
    for (const l of lines) {
      if (!l.startsWith('data:')) continue; let e; try { e = JSON.parse(l.slice(5)); } catch { continue; }
      if (e.type === 'message_start') use = { ...(e.message?.usage || {}) };
      else if (e.type === 'message_delta') whole = true, use = { ...(use || {}), ...Object.fromEntries(Object.entries(e.usage || {}).filter(([, v]) => typeof v === 'number')) };
      else if (e.type === 'content_block_delta') wrote += bytes(e.delta?.text || e.delta?.thinking || '');
    }
  };
  // Stopped early: what it read, plus what it had written. If it may have been thinking out of sight, the most it could be.
  const total = () => (!use ? r.max : whole ? price(model, use) : price(model, use, r.body.thinking ? wrote / 2 : r.body.max_tokens));
  const gone = () => close(total()); if (stop.signal.aborted) gone(); else request.signal?.addEventListener('abort', gone);
  return new Response(new ReadableStream({
    async pull(c) { try { const { done, value } = await reader.read(); if (done) { close(total()); c.close(); return; } note(value); c.enqueue(value); } catch (e) { close(total()); c.error(e); } },
    cancel() { close(total()); stop.abort(); reader.cancel().catch(() => {}); },
  }), { headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store' } });
}

// ---------- Deepgram ----------
const LISTEN = { model: 'nova-3', language: 'en-US', encoding: 'linear16', sample_rate: '16000', channels: '1', punctuate: 'true', smart_format: 'true', filler_words: 'true', interim_results: 'true', endpointing: '400', utterance_end_ms: '1000', vad_events: 'true' };
async function listen(request, env, ctx, id, ledger, url) {
  if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return say(426, 'This address is for sound only.');
  if (request.headers.get('origin')) return say(403, 'Only the app can use this.'); // a web page can never open a line
  const o = await ledger.openLine(id); if (o.no) return say(o.no, o.why);
  const q = new URLSearchParams(LISTEN); for (const k of url.searchParams.getAll('keyterm').slice(0, 100)) q.append('keyterm', k.slice(0, 40)); // the price settings are always ours
  let up; try { up = await fetch(`${env.DEEPGRAM_URL || 'https://api.deepgram.com'}/v1/listen?${q}`, { headers: { upgrade: 'websocket', authorization: `Token ${env.DEEPGRAM_KEY}` } }); } catch { up = null; }
  const far = up?.webSocket;
  if (!far) { await ledger.sound(o.k, id, 0, true); return up?.status === 400 ? say(400, 'One of the special words was not accepted.') : say(503, DOWN); }
  const [near, mine] = Object.values(new WebSocketPair()); far.accept(); mine.accept();
  far.binaryType = 'arraybuffer'; mine.binaryType = 'arraybuffer';
  let got = 0; let heard = false; let over = false; const since = Date.now();
  const count = async (end) => { const n = got; got = 0; try { return await ledger.sound(o.k, id, n / 32000 * SOUND, end, heard); } catch (e) { got += n; throw e; } };
  const finish = (code, why) => { if (over) return; over = true; clearInterval(timer); ctx.waitUntil(count(true)); for (const s of [mine, far]) try { s.close(code, why); } catch { /* already closed */ } };
  const timer = setInterval(async () => { if (over) return; if (Date.now() - since > 4 * 3600000) { finish(4408, 'Too long'); return; } try { const g = await count(false); if (g.no) finish(4000 + g.no, 'done'); } catch { /* counted next time */ } }, Number(env.COUNT_MS) || 5000);
  mine.addEventListener('message', (e) => {
    if (typeof e.data === 'string') { if (/^\{"type":"(KeepAlive|CloseStream|Finalize)"\}$/.test(e.data)) far.send(e.data); return; }
    if (e.data.byteLength > 1e6) { finish(1009, 'Too big'); return; }
    got += e.data.byteLength; heard ||= got > 0; if (got > BURST) { finish(1008, 'Too fast'); return; } try { far.send(e.data); } catch { finish(1011, 'lost'); }
  });
  far.addEventListener('message', (e) => { try { mine.send(e.data); } catch { finish(1011, 'lost'); } });
  mine.addEventListener('close', () => finish(1000, '')); far.addEventListener('close', () => finish(1011, 'lost'));
  mine.addEventListener('error', () => finish(1011, '')); far.addEventListener('error', () => finish(1011, 'lost'));
  return new Response(null, { status: 101, webSocket: near });
}

// ---------- one worker for each question and each line of sound ----------
// A plain server on the free plan gets 10 ms of computer time, and a call of a few minutes needs more, so it could be cut off in the middle.
// Here each new piece of sound gives it 30 seconds again. It saves nothing. The pass was checked for its shape before this, and the ledger checks the rest.
export class Work extends DurableObject {
  async fetch(request) {
    const { env, ctx } = this; const url = new URL(request.url); const ledger = env.LEDGER.get(env.LEDGER.idFromName('one'));
    try { const id = await hash(passOf(request)); return url.pathname === '/v1/listen' ? await listen(request, env, ctx, id, ledger, url) : await claude(request, env, ctx, id, ledger); } catch { return say(503, DOWN); }
  }
}

// ---------- the owner's own page: make codes, see totals, turn it off ----------
async function admin(request, env, ledger, path) {
  const key = (request.headers.get('authorization') || '').replace(/^Bearer /, ''); const e = new TextEncoder();
  const [a, b] = await Promise.all([crypto.subtle.digest('SHA-256', e.encode(key)), crypto.subtle.digest('SHA-256', e.encode(env.ADMIN_KEY || ''))]);
  if (!env.ADMIN_KEY || env.ADMIN_KEY.length < 24 || !crypto.subtle.timingSafeEqual(a, b)) return say(404, 'Not found');
  if (path === '/admin/summary' && request.method === 'GET') return json(await ledger.summary());
  if (request.method !== 'POST') return say(404, 'Not found');
  if (path === '/admin/off') { await ledger.setOff(1); return json({ off: 1 }); }
  if (path === '/admin/on') { await ledger.setOff(0); return json({ off: 0 }); }
  if (path === '/admin/stop') { await ledger.setOff(2); return json({ off: 2 }); }
  if (path === '/admin/codes') {
    // Each code works once, so nobody can use up a friend's.
    const b = await request.json().catch(() => ({})); const people = Math.min(50, Math.max(1, Math.floor(b.people) || 1)); const dollars = Math.min(5, Math.max(0.1, Number(b.dollars) || 1.1)); const days = Math.min(180, Math.max(1, Math.floor(b.days) || 60));
    const codes = Array.from({ length: people }, () => random(8)); await ledger.addCodes(await Promise.all(codes.map(hash)), dollars * 1e6, Date.now() + days * 864e5);
    return json({ codes: codes.map((c) => `${c.slice(0, 4)}-${c.slice(4)}`), minutesEach: Math.floor(dollars * 1e6 / MINUTE), aboutTheMost: people * (dollars + graceOf(env) / 1e6 + MAX_REQUEST / 1e6), days });
  }
  return say(404, 'Not found');
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url); const path = url.pathname; const ledger = env.LEDGER.get(env.LEDGER.idFromName('one'));
    try {
      if (path.startsWith('/admin/')) return await admin(request, env, ledger, path);
      if (path === '/v1/redeem' && request.method === 'POST') {
        if (Number(request.headers.get('content-length')) > 1000) return say(413, 'Too big');
        const b = await request.json().catch(() => ({})); const code = cleanCode(b?.code); if (code.length < 8) return say(404, 'That code does not work. Check each letter and try again.');
        const pass = `kpfree_${random(40)}`; const who = await hash(`${env.ADMIN_KEY}|${request.headers.get('cf-connecting-ip') || ''}`); // the address is scrambled, kept for about an hour, and only used to count guesses
        const r = await ledger.redeem(await hash(code), await hash(pass), who); return r.no ? say(r.no, r.why) : json({ pass, minutes: r.minutes, of: r.of });
      }
      const pass = passOf(request);
      if (!/^kpfree_[A-Z0-9]{40}$/.test(pass)) return say(401, 'No code yet.');
      const id = await hash(pass);
      if ((path === '/v1/messages' && request.method === 'POST') || path === '/v1/listen') return await env.WORK.get(env.WORK.newUniqueId()).fetch(request);
      if (path === '/v1/live' && request.method === 'POST') { const g = await ledger.ping(id); return g.no ? say(g.no, g.why) : json({ ok: true }); }
      if (path === '/v1/models' && request.method === 'GET') return json({ data: Object.keys(PRICE).map((m) => ({ type: 'model', id: m, display_name: m, created_at: '2026-01-01T00:00:00Z' })), has_more: false, first_id: null, last_id: null });
      if (path === '/v1/me' && request.method === 'GET') { const m = await ledger.me(id); return m ? json(m) : say(401, 'This code is no longer active.'); }
      if (path === '/v1/me' && request.method === 'DELETE') { await ledger.forget(id); return json({ ok: true }); }
      return say(404, 'Not found');
    } catch { return say(503, DOWN); } // never a word about what was sent
  },
};
