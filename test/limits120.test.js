// The spending limit is for the whole day and stops every paid AI; free AIs keep working. Saved files survive locks.
const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const os = require('os'); const path = require('path');
const spending = require('../src/main/spending'); const providers = require('../src/main/providers'); const { Library } = require('../src/main/library'); const safe = require('../src/main/safefile'); const care = require('../src/main/care');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'kp-lim-'));
test('at the daily limit paid AIs stop before anything is sent, and free ones do not', async () => {
  spending.init(tmp()); let cap = 2; let live = 0; spending.setLimit({ cap: () => cap, live: () => live });
  const real = global.fetch; const sent = []; global.fetch = async (u) => { sent.push(String(u)); throw new Error('fetch failed'); };
  try {
    spending.record('claude', 1.5); assert.equal(spending.over(), false); live = 0.6; assert.equal(spending.over(), true); // the call's own speech cost counts
    live = 0; spending.record('openai', 0.5); assert.equal(spending.over(), true);
    for (const model of ['claude-haiku-5-5', 'gpt-5-mini', 'gemini-3.8-flash']) await assert.rejects(providers.stream({ model, keys: { claude: 'k', openai: 'k', gemini: 'k' }, system: '', user: 'x' }), /today's spending limit/);
    await assert.rejects(providers.askImage({ keys: { claude: 'k' }, bytes: Buffer.from('x') }), /today's spending limit/);
    assert.deepEqual(sent, []);
    await assert.rejects(providers.stream({ model: 'openai/gpt-oss-120b', keys: { groq: 'k' }, system: '', user: 'x' }), (e) => !/limit/.test(e.message)); assert.ok(sent.length > 0);
    cap = 0; assert.equal(spending.over(), false); cap = 5; assert.equal(spending.over(), false);
  } finally { global.fetch = real; spending.setLimit({ cap: () => 0, live: () => 0 }); }
});
test('a locked library or money file is never taken for empty; a damaged one is moved aside once', () => {
  const d = tmp(); const lib = path.join(d, 'library'); fs.mkdirSync(lib); const f = path.join(lib, 'library.json'); fs.writeFileSync(f, '{"chats":[{"id":"c"}]}'); const m = path.join(d, 'spending.json'); fs.writeFileSync(m, '{"total":42}');
  const real = fs.readFileSync; let lock = true; fs.readFileSync = (p, ...a) => { if (lock && (p === f || p === m)) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); return real(p, ...a); };
  try { assert.throws(() => new Library(lib).data, (e) => e.unreadable); assert.throws(() => spending.init(d), (e) => e.unreadable); lock = false; assert.equal(new Library(lib).data.chats.length, 1); spending.init(d); assert.equal(spending.summary().total, 42); } finally { fs.readFileSync = real; }
  fs.writeFileSync(m, 'broken'); spending.init(d); spending.init(d); assert.equal(fs.readdirSync(d).filter((x) => /damaged/.test(x)).length, 1);
});
test('a short lock on a file the app knows uses the last saved text, not old text', () => {
  const f = path.join(tmp(), 's.json'); fs.writeFileSync(f, 'one'); assert.equal(safe.readSaved(f), 'one'); safe.remember(f, 'two');
  const real = fs.readFileSync; fs.readFileSync = () => { throw Object.assign(new Error('busy'), { code: 'EBUSY' }); }; const t0 = Date.now();
  try { assert.equal(safe.readSaved(f), 'two'); } finally { fs.readFileSync = real; } assert.ok(Date.now() - t0 < 500);
});
test('the safety check: more ways to say it, and no false alarm for accidents', () => {
  for (const t of ['kill myself', 'I want to end it all', "I've been thinking about suicide", 'sometimes I think about hurting myself and I might hurt myself', 'I want to kill my self', 'I have been cutting myself', 'I just want to end it.']) assert.ok(care.inTrouble(t), t);
  for (const t of ['I hurt myself climbing', 'I cut myself cooking once', 'I wrote a paper about suicide rates', 'we wanted to end it all on time', 'I was thinking about ending it with a demo', 'I might cut myself on the sheet metal so I wore gloves', 'I might hurt myself lifting that', 'I want to end it with a question']) assert.ok(!care.inTrouble(t), t);
});
