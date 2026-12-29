const test = require('node:test'); const assert = require('node:assert/strict'); const c = require('../src/main/collect'); const share = require('../src/main/share'); const store = require('../src/main/store');
const list = share.build({ version: '1', interviews: { interviews: [{ questions: [{ attempts: [1, 2, 3, 4, 5, 6].map((d) => ({ at: new Date(2026, 0, d, 21).toISOString(), transcript: 'um SECRET' })) }] }] }, settings: { fillerWords: ['um'], userName: 'SECRET' }, keys: { groq: 'SECRET' } });
test('nothing goes out unless a group was turned on', () => {
  for (const x of [undefined, null, {}, 'yes', true, c.NONE, { use: 'true' }, { use: 1 }, { other: true }]) { assert.deepEqual(c.allowed(list, x), []); assert.equal(c.any(x), false); }
});
test('each group lets out only its own lines, and never words', () => {
  for (const k of Object.keys(c.GROUPS)) { const out = c.allowed(list, { [k]: true }); assert.ok(out.length); assert.ok(out.every(([n]) => c.GROUPS[k].includes(n))); }
  const all = c.allowed(list, { use: true, help: true, setup: true, trouble: true }); assert.equal(all.length, list.length, 'every line belongs to a group'); assert.doesNotMatch(JSON.stringify(all), /SECRET/);
});
test('a new install, and an old one after an update, both start with everything off', () => { assert.deepEqual(store.DEFAULTS.shareData, { ...c.NONE }); assert.equal(store.DEFAULTS.dataAsked, ''); assert.equal(store.DEFAULTS.termsSeen, ''); });
test('sends only to the set address, and not at all without a key, a code or an allowed line', async () => {
  const seen = []; const get = async (url, o) => { seen.push([url, JSON.parse(o.body)]); return { ok: true }; }; const config = { posthogKey: 'k', posthogUrl: 'https://x/batch/' };
  for (const x of [{ config: { ...config, posthogKey: '' }, id: 'i', list }, { config, id: '', list }, { config, id: 'i', list: [] }]) assert.equal(await c.send({ ...x, get }), false);
  assert.equal(seen.length, 0); assert.equal(await c.send({ config, id: 'i', list: c.allowed(list, { setup: true }), get }), true);
  assert.deepEqual(Object.keys(seen[0][1].batch[0].properties), ['AI keys added', 'Speech-to-text', '$geoip_disable']);
});
test('only when something changed, two minutes apart, ten a day', () => {
  const at = (m) => new Date(2026, 0, 5, 9, m); const l = (n) => [['x', String(n)]]; let s = c.due(null, l(0), at(0)); assert.equal(s.n, 1);
  assert.equal(c.due(s, l(0), at(30)), null); assert.equal(c.due(s, l(1), at(1)), null); assert.ok(c.due(s, l(1), at(3))); assert.equal(c.due(s, [], at(3)), null);
  for (let i = 1; i < 10; i++) s = c.due(s, l(i), at(i * 3)); assert.equal(s.n, 10); assert.equal(c.due(s, l(99), at(50)), null); assert.equal(c.due(s, l(99), new Date(2026, 0, 6, 9)).n, 1);
});
test('a stopped send does not go through', async () => {
  const a = new AbortController(); const get = (u, o) => new Promise((_r, no) => { o.signal.addEventListener('abort', () => no(new Error('stopped'))); }); const p = c.send({ config: { posthogKey: 'k', posthogUrl: 'x' }, id: 'i', list, get, signal: a.signal }); a.abort(); await assert.rejects(p, /stopped/);
});
