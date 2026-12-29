const test = require('node:test'); const assert = require('node:assert/strict'); const http = require('node:http');
process.env.KP_FREE_URL = ''; const free = require('../src/main/free'); const { DeepgramStream } = require('../src/main/deepgram'); const claude = require('../src/main/claude');
const PASS = `kpfree_${'A'.repeat(40)}`; let kept = ''; free._test({ read: (n) => (n === 'free' ? kept : ''), write: (_n, v) => { kept = v; } });
test('goes to our own server and nowhere else, and does nothing until a code was typed', () => { assert.equal(require('../src/main/free-config.json').url, 'https://kindprep-free.kindprep.workers.dev'); kept = ''; assert.equal(free.state().on, true); assert.equal(free.state().have, false); assert.equal(free.passFor('anthropic'), ''); assert.deepEqual(free.claude('sk-ant-api03-real'), {}); });
test('the pass covers Claude and Deepgram only, and stops when the minutes are gone', () => {
  process.env.KP_FREE_URL = 'https://free.example'; kept = PASS; free._test({ left: null });
  assert.equal(free.passFor('anthropic'), PASS); assert.equal(free.passFor('deepgram'), PASS); for (const n of ['openai', 'gemini', 'groq']) assert.equal(free.passFor(n), '');
  free._test({ left: { minutes: 0, of: 30, done: true } }); assert.equal(free.passFor('anthropic'), ''); free._test({ left: null });
});
test('the pass goes only to our server, and a real key never does', () => {
  process.env.KP_FREE_URL = 'https://free.example'; assert.deepEqual(free.claude(PASS), { baseURL: 'https://free.example' }); assert.deepEqual(free.claude('sk-ant-api03-real'), {}); assert.equal(free.listen(PASS), 'wss://free.example/v1/listen'); assert.equal(free.listen('dg-real'), '');
  process.env.KP_FREE_URL = 'http://evil.example'; assert.equal(free.state().on, false, 'only a safe https address'); assert.match(free.claude(PASS).baseURL, /127\.0\.0\.1/, 'with no server, the pass goes nowhere');
});
test('the words from the server are shown as they are', () => {
  const raw = '402 {"type":"error","error":{"type":"kindprep","message":"Your free minutes are used up. Add your own key in Settings, Keys, to keep going."}}';
  assert.equal(claude.friendlyError(new Error(raw)), 'Your free minutes are used up. Add your own key in Settings, Keys, to keep going.'); assert.equal(claude.friendlyError(new Error(`Claude: ${raw}`)), free.plain(raw));
});
test('a wrong code, no internet, and a good code', async () => {
  let reply = [404, { type: 'error', error: { type: 'kindprep', message: 'That code does not work.' } }]; const s = http.createServer((q, r) => { r.statusCode = reply[0]; r.end(JSON.stringify(reply[1])); }); await new Promise((r) => s.listen(0, '127.0.0.1', r));
  process.env.KP_FREE_URL = `http://127.0.0.1:${s.address().port}`; kept = ''; assert.equal((await free.redeem('abcd 2345')).error, 'That code does not work.'); assert.equal(kept, '');
  reply = [200, { pass: 'something else', minutes: 5, of: 5 }]; assert.equal((await free.redeem('abcd 2345')).ok, false, 'an odd reply is not kept');
  reply = [200, { pass: PASS, minutes: 31, of: 31 }]; const r = await free.redeem('abcd-2345'); assert.equal(r.ok, true); assert.equal(r.minutes, 31); assert.equal(kept, PASS); assert.match((await free.redeem('ZZZZ-2345')).error, /still have about 31/);
  reply = [200, { minutes: 0, of: 31 }]; assert.equal((await free.refresh(true)).done, false, 'not cut off while a call is going on'); assert.equal((await free.refresh()).done, true);
  assert.match((await free.redeem('sk-ant-api03-secret')).error, /You still|8 letters/);
  s.close(); s.closeAllConnections(); free._test({ left: null }); assert.equal((await free.refresh()).done, false, 'offline is not "used up"'); kept = ''; assert.match((await free.redeem('abcd 2345')).error, /internet/);
});
test('speech stops trying, with a clear reason, when the minutes are used up', async () => {
  const s = http.createServer(); s.on('upgrade', (_q, sock) => { sock.end('HTTP/1.1 402 Payment Required\r\ncontent-length: 0\r\n\r\n'); }); await new Promise((r) => s.listen(0, '127.0.0.1', r)); process.env.KP_FREE_URL = `http://127.0.0.1:${s.address().port}`;
  const said = await new Promise((r) => { const d = new DeepgramStream({ apiKey: PASS, speaker: 'me', onSegment() {}, onStatus: (_s, t) => { d.close(); r(t); } }); }); assert.match(said, /free minutes are used up/); s.close(); s.closeAllConnections();
});

test('every sound line and free minutes request says it is Kindprep, or Cloudflare may block it', () => {
  const fs = require('node:fs'); const path = require('node:path'); const src = (f) => fs.readFileSync(path.join(__dirname, '../src/main', f), 'utf8');
  const lines = src('deepgram.js').match(/new WebSocket\(.*/g); assert.ok(lines.length >= 2);
  for (const l of lines) assert.match(l, /'User-Agent': 'Kindprep'/);
  assert.match(src('free.js'), /'user-agent': 'Kindprep'/);
});
