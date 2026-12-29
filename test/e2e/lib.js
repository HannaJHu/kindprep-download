// Real-app journeys: the whole app in a hidden window, with pretend servers for speech and AI. No real network, no real keys.
// Run one:  test/e2e/run.sh call.js      Another copy of the app:  APP_ROOT=/path/to/app test/e2e/run.sh call.js
const electron = require('electron'); const { app, BrowserWindow, dialog } = electron; const fs = require('fs'); const path = require('path'); const http = require('http');
const ROOT = process.env.APP_ROOT; const OUT = process.env.OUT; fs.mkdirSync(OUT, { recursive: true });
const PKG = require(path.join(ROOT, 'package.json')); const TITLE = PKG.build.productName;
const req = (m) => require(path.join(ROOT, 'src/main', m));
{ const c = req('collect-config.json'); c.posthogKey = ''; c.newsUrl = ''; } // tests never send to the real place. data.js sets a pretend one
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = []; const fails = []; let passes = 0;
const check = (ok, what) => { console.log(ok ? 'PASS' : 'FAIL', what); if (ok) passes++; else fails.push(what); return ok; };
app.on('web-contents-created', (_e, wc) => wc.on('console-message', (ev) => { if (ev.level === 'error') { errors.push(ev.message); console.log('CONSOLE', ev.message); } }));
for (const k of ['unhandledRejection', 'uncaughtException']) process.on(k, (e) => { errors.push(`${k}: ${e?.message}`); console.log('MAIN', k, e?.stack); });
const ud = path.join(process.env.XDG_CONFIG_HOME, TITLE);

// ---- pretend servers. mode: ok | error | hang (never answers) | stall (starts, then stops) | long (refuses big requests)
const ai = { claude: { mode: 'ok', n: 0, text: 'Claude says I like helping people.' }, groq: { mode: 'ok', n: 0, text: 'Groq says I like helping people.' } };
const body = (q) => new Promise((r) => { let b = ''; q.on('data', (d) => { b += d; }); q.on('end', () => r(b)); });
const sse = (r) => r.writeHead(200, { 'content-type': 'text/event-stream' });
const servers = [
  http.createServer(async (q, r) => { const b = await body(q); const a = ai.claude; if (!/messages/.test(q.url)) { r.writeHead(404); r.end('{}'); return; }
    a.n++; a.last = b; if (a.mode === 'hang') return;
    if (a.mode === 'error') { r.writeHead(400, { 'content-type': 'application/json' }); r.end('{"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low"}}'); return; }
    const text = typeof a.text === 'function' ? a.text(b) : a.text; const j = JSON.parse(b);
    if (!j.stream) { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: j.model, content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 10 } })); return; }
    sse(r); const ev = (o) => r.write(`event: ${o.type}\ndata: ${JSON.stringify(o)}\n\n`);
    ev({ type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: j.model, content: [], stop_reason: null, usage: { input_tokens: 10, output_tokens: 1 } } });
    ev({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }); ev({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } }); if (a.mode === 'stall') return;
    ev({ type: 'content_block_stop', index: 0 }); ev({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 10 } }); ev({ type: 'message_stop' }); r.end(); }),
  http.createServer(async (q, r) => { const b = await body(q); const a = ai.groq; if (/models/.test(q.url)) { r.writeHead(200, { 'content-type': 'application/json' }); r.end('{"data":[]}'); return; }
    a.n++; a.last = b; if (a.mode === 'hang') return;
    if (a.mode === 'error') { r.writeHead(429, { 'content-type': 'application/json' }); r.end('{"error":{"message":"Rate limit reached"}}'); return; }
    if (a.mode === 'reject') { r.writeHead(401, { 'content-type': 'application/json' }); r.end('{"error":{"message":"Invalid API Key"}}'); return; }
    if (a.mode === 'offline') { q.socket.destroy(); return; }
    if (a.mode === 'long' && b.length > 30000) { r.writeHead(413, { 'content-type': 'application/json' }); r.end('{"error":{"message":"Request too large"}}'); return; }
    sse(r); r.write(`data: ${JSON.stringify({ choices: [{ delta: { content: typeof a.text === 'function' ? a.text(b) : a.text } }] })}\n\n`); if (a.mode === 'stall') return; r.end('data: [DONE]\n\n'); }),
];
const port = 18000 + (process.pid % 900) * 3; servers[0].listen(port); servers[1].listen(port + 1);
process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${port}`; process.env.GROQ_BASE_URL = `http://127.0.0.1:${port + 1}/v1`; process.env.DEEPGRAM_URL = `ws://127.0.0.1:${port + 2}/v1/listen`;
const socks = []; const { WebSocketServer } = require(path.join(ROOT, 'node_modules/ws'));
let wss = null; const deepgram = { up() { wss = new WebSocketServer({ port: port + 2 }); wss.on('connection', (ws, rq) => { socks.push({ ws, url: rq.url }); ws.on('message', () => {}); }); },
  down() { for (const s of socks.splice(0)) s.ws.terminate(); wss?.close(); } };
deepgram.up();

// ---- pretend keys
const keys = {}; { const store = req('store.js'); const NAMES = { anthropic: 'sk-ant-api03-FAKE', groq: 'gsk_FAKE', deepgram: 'dg-FAKE' };
  store.getKey = (n) => keys[n] || ''; store.hasKey = (n) => Boolean(keys[n]); store.keyHint = (n) => (keys[n] ? 'fake…123' : ''); store.setKey = (n, v) => { keys[n] = v; return { ok: true }; };
  req('providers.js').listModels = async () => null; exports.giveKeys = (...l) => l.forEach((n) => { keys[n] = NAMES[n]; }); }
const queue = { open: [], save: [] }; dialog.showOpenDialog = async () => queue.open.shift() || { canceled: true, filePaths: [] }; dialog.showSaveDialog = async () => queue.save.shift() || { canceled: true };
const links = []; electron.shell.openExternal = async (u) => { links.push(u); }; electron.shell.openPath = async () => '';

function seed({ settings, interviews, calls = {} } = {}) {
  fs.mkdirSync(path.join(ud, 'calls'), { recursive: true });
  if (settings) fs.writeFileSync(path.join(ud, 'settings.json'), JSON.stringify(settings));
  if (interviews) fs.writeFileSync(path.join(ud, 'interviews.json'), JSON.stringify(interviews));
  for (const [n, c] of Object.entries(calls)) fs.writeFileSync(path.join(ud, 'calls', n), JSON.stringify(c));
}
// Someone who is set up already.
const READY = { settingsVersion: 7, termsSeen: '2026-12', setupDone: true, tourDone: true, privacySeen: '2026-12', mode: 'interview-practice', userName: 'Sam Lee', field: 'nursing', factSheet: 'I like helping people. I led a food drive that fed 60 families. '.repeat(5), consentRemembered: true,
  sttEngine: 'deepgram', smartModel: 'claude-sonnet-5-5', fastModel: 'claude-haiku-5-5', backupModel: 'openai/gpt-oss-120b', alwaysAnswer: false, prepFollowUps: false, expandPoints: false, coachLive: false, learnFromCalls: false };

function start(fn) {
  require(path.join(ROOT, 'src/main/main.js'));
  app.whenReady().then(async () => {
    const find = () => BrowserWindow.getAllWindows().find((w) => /panel\.html/.test(w.webContents.getURL()));
    for (let i = 0; i < 60 && !(find() && !find().webContents.isLoading()); i++) await wait(200);
    await wait(1200); const win = find(); const sent = [];
    const send = win.webContents.send.bind(win.webContents); win.webContents.send = (ch, data) => { sent.push({ ch, data, at: Date.now() }); return send(ch, data); };
    const js = (c) => win.webContents.executeJavaScript(c, true);
    const until = async (f, ms = 5000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await f()) return true; } catch { /* not yet */ } await wait(120); } return false; };
    const shot = async (n) => { await wait(350); fs.writeFileSync(path.join(OUT, `${n}.png`), (await win.webContents.capturePage()).toPNG()); };
    // Speech from them ('them') or me ('me').
    const say = async (who, text) => { const s = socks.filter((x) => x.ws.readyState === 1 && !x.ws._socket.isPaused()); const i = who === 'me' ? 0 : 1; const S = s.slice(-2);
      S[i]?.ws.send(JSON.stringify({ type: 'Results', channel: { alternatives: [{ transcript: text }] }, is_final: true, speech_final: true })); await wait(300); };
    try { await fn({ win, js, until, shot, say, sent, socks }); } catch (e) { check(false, `the test itself stopped: ${e.stack}`); }
    console.log(`SUMMARY passes=${passes} fails=${fails.length}`); app.exit(fails.length ? 1 : 0);
  });
}
Object.assign(exports, { start, seed, READY, check, wait, errors, ai, deepgram, socks, keys, links, queue, ud, req, TITLE, PKG });
