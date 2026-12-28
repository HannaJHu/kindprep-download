const test = require('node:test'); const assert = require('node:assert/strict'); const fs = require('fs'); const os = require('os'); const path = require('path'); const crypto = require('crypto');
const { Cloud, safePath, keepers, SCOPE } = require('../src/main/cloud'); const R = require('../src/main/restore'); const { google } = require('./e2e/google');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'kp-cloud-'));
const work = (dir) => { for (const d of ['calls', 'photos', 'library']) fs.mkdirSync(path.join(dir, d), { recursive: true });
  fs.writeFileSync(path.join(dir, 'interviews.json'), JSON.stringify({ interviews: [{ company: 'Acme', questions: [{ text: 'Why?', answer: { full: 'Because.' } }] }] })); fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ settingsVersion: 6, factSheet: 'f'.repeat(80), photos: { home: 'h.png' } }));
  fs.writeFileSync(path.join(dir, 'photos', 'h.png'), crypto.randomBytes(5 << 20)); fs.writeFileSync(path.join(dir, 'calls', '1.json'), '{"a":1}'); fs.writeFileSync(path.join(dir, 'keys.json'), 'SECRET-KEY'); fs.writeFileSync(path.join(dir, 'library', 'library.json'), '{}'); fs.writeFileSync(path.join(dir, 'library', 'library-index.json'), 'INDEX'); return dir; };
const make = (g, dir, more = {}) => new Cloud({ dir, app: 'kp', config: { clientId: 'id' }, base: g.url, seal: (t) => `sealed:${Buffer.from(t).toString('hex')}`, open: (t) => Buffer.from(t.slice(7), 'hex').toString(), openBrowser: async (u) => { g.browser(u).catch(() => {}); }, ...more });
const run = (name, fn) => test(name, async () => { const g = await google().listen(); try { await fn(g); } finally { g.close(); } });

run('sign in, save, save only the change, and get it all back on a new computer', async (g) => {
  const a = work(tmp()); const c = make(g, a); const s = await c.signIn(); assert.equal(s.email, 'sam@example.com'); assert.equal(g.asked.get('scope'), SCOPE); assert.equal(g.asked.get('code_challenge_method'), 'S256'); assert.match(g.asked.get('redirect_uri'), /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.doesNotMatch(fs.readFileSync(path.join(a, 'cloud.json'), 'utf8'), /"r\d+"/); // the sign-in is sealed
  assert.equal((await c.save()).sent, 5); assert.equal(g.big, 1); const all = Buffer.concat([...g.files.values()].map((f) => { try { return require('zlib').gunzipSync(f.data); } catch { return f.data; } })).toString('latin1'); assert.doesNotMatch(all, /SECRET-KEY|INDEX|cloud\.json/);
  assert.equal((await c.save()).same, true); fs.writeFileSync(path.join(a, 'calls', '2.json'), '{"b":2}'); g.puts.length = 0; assert.equal((await c.save()).sent, 1); assert.equal(g.puts.length, 2);
  const b = tmp(); fs.writeFileSync(path.join(b, 'interviews.json'), '{"interviews":[{"id":"general","questions":[]}]}'); const d = make(g, b); await d.signIn(); assert.equal((await d.save()).empty, true); assert.equal(g.names('s-').length, 2);
  const [top] = await d.copies(); assert.deepEqual([top.calls, top.interviews, top.facts, top.here], [2, 1, true, false]); const dir = await d.fetchCopy(top.id); R.ask(b, dir); assert.equal(R.restoreIfAsked(b).ok, true);
  for (const f of ['photos/h.png', 'calls/2.json', 'settings.json', 'interviews.json']) assert.ok(fs.readFileSync(path.join(a, f)).equals(fs.readFileSync(path.join(b, f))), f); assert.equal(d.signedIn, true);
});
run('a page with the wrong state is refused, and the real one still works', async (g) => {
  const out = []; const c = make(g, work(tmp()), { openBrowser: async (u) => { out.push(await g.browser(u, { state: 'wrong' })); assert.equal(c.signedIn, false); out.push(await g.browser(u)); } }); await c.signIn(); assert.equal(out[0].status, 400); assert.equal(c.signedIn, true);
});
run('saying no, or not ticking the box, does not sign in', async (g) => {
  const c = make(g, work(tmp()), { openBrowser: async (u) => { g.browser(u, { deny: true }).catch(() => {}); } }); await assert.rejects(c.signIn(), /did not sign in/); g.scope = 'openid'; const d = make(g, work(tmp())); await assert.rejects(d.signIn(), /tick the box/); assert.equal(d.signedIn, false);
});
run('offline waits quietly; a full Drive says so; a revoked sign-in asks again', async (g) => {
  const c = make(g, work(tmp())); await c.signIn(); g.mode = 'offline'; assert.equal((await c.save()).kind, 'offline'); assert.equal(c.signedIn, true); g.mode = 'full'; assert.equal((await c.save()).kind, 'full'); g.mode = 'ok'; assert.equal((await c.save()).ok, true); assert.equal(c.state().note, '');
  g.access.clear(); g.refresh.clear(); fs.writeFileSync(path.join(c.dir, 'calls', '9.json'), '{}'); assert.equal((await c.save()).kind, 'expired'); assert.equal(c.signedIn, false); assert.equal(c.state().again, true); await c.signIn(); assert.equal((await c.save()).ok, true); assert.equal(c.state().again, false);
});
run('never saves during a call, and stops when one starts', async (g) => {
  let on = true; const c = make(g, work(tmp()), { busy: () => on }); await c.signIn(); assert.equal((await c.save()).ok, false); assert.equal(g.files.size, 0); on = false; const put = c.put.bind(c); c.put = async (...a) => { const r = await put(...a); on = true; return r; }; assert.equal((await c.save()).later, true); assert.equal(g.names('s-').length, 0);
});
run('old copies are tidied, never another computer\'s, and files still in use stay', async (g) => {
  const a = make(g, work(tmp())); const b = make(g, work(tmp())); await a.signIn(); await b.signIn(); await b.save();
  for (let i = 0; i < 13; i++) { fs.writeFileSync(path.join(a.dir, 'calls', 'x.json'), `{"n":${i}}`); assert.equal((await a.save()).ok, true); for (const f of g.files.values()) f.createdTime = '2020-01-01T00:00:00Z'; }
  fs.writeFileSync(path.join(a.dir, 'calls', 'x.json'), '{"n":99}'); await a.save(); assert.equal(g.names('s-').length, 11); assert.ok(g.names(`s-kp-${b.data.device}`).length === 1);
  for (const s of await a.copies()) await a.fetchCopy(s.id); await b.fetchCopy((await b.copies()).find((x) => x.here).id);
});
run('delete my online copy removes every file and signs out', async (g) => {
  const a = make(g, work(tmp())); await a.signIn(); await a.save(); const other = make(g, work(tmp()), { app: 'other' }); await other.signIn(); await other.save(); const [o] = await other.copies();
  assert.equal((await a.deleteCopy()).ok, true); assert.equal(a.signedIn, false); assert.equal(g.names('s-kp-').length, 0); await other.fetchCopy(o.id); await other.deleteCopy(); assert.equal(g.files.size, 0); assert.equal(g.refresh.size, 0);
});
run('a damaged file or a list that points outside is refused', async (g) => {
  const a = make(g, work(tmp())); await a.signIn(); await a.save(); const [s] = await a.copies(); const f = [...g.files.values()].find((x) => x.name.startsWith('b-')); f.data = require('zlib').gzipSync('evil'); await assert.rejects(a.fetchCopy(s.id), /damaged/); assert.equal(fs.existsSync(path.join(a.dir, 'cloud-copy')), false);
  for (const p of ['../x', 'calls/../../x', '/etc/x', 'C:\\x', 'calls\\x', 'keys.json', 'cloud.json', 'calls//x', 'library/library-index.json', 'calls/x.', '']) assert.equal(safePath(p), false, p); assert.equal(safePath('calls/1.json'), true);
});
test('a bad day never pushes out the copy from the day before', () => {
  const day = 864e5; const t = 20000 * day + day / 2; const s = [...Array.from({ length: 30 }, (_, i) => ({ id: `n${i}`, at: t - i * 60e3 })), { id: 'y', at: t - day }, { id: 'z', at: t - 3 * day }]; const k = keepers(s); assert.equal(k.size, 10); assert.ok(k.has('y') && k.has('z') && k.has('n0'));
});
test('no sign-in ID is saved in the public code', () => { const c = require('../src/main/cloud-config.json'); assert.deepEqual(c, { clientId: '', clientSecret: '' }); assert.equal(new Cloud({ dir: tmp(), app: 'kp', config: c }).state().on, false); });
