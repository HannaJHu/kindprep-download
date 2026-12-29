const test = require('node:test'); const assert = require('node:assert/strict'); const fs = require('fs'); const os = require('os'); const path = require('path');
const R = require('../src/main/restore');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'kp-restore-'));
const work = (dir, q = 'Tell me about yourself') => { fs.mkdirSync(path.join(dir, 'calls'), { recursive: true }); fs.mkdirSync(path.join(dir, 'pictures'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'interviews.json'), JSON.stringify({ interviews: [{ id: 'a', company: 'Acme', questions: [{ text: q, answer: { full: 'x' } }] }], drills: { general: { questions: [{ text: 'Q' }] } } }));
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ settingsVersion: 6, factSheet: 'f'.repeat(80), setupDone: true }));
  fs.writeFileSync(path.join(dir, 'keys.json'), '{"groq":{"enc":"old"}}'); fs.writeFileSync(path.join(dir, 'calls', '1.json'), '{}'); fs.writeFileSync(path.join(dir, 'pictures', 'p.png'), 'pic'); return dir; };
test('finds copies in Documents, in a folder below it, and pasted inside the app folder', async () => {
  const d = tmp(); const live = path.join(d, 'live'); fs.mkdirSync(live); work(path.join(d, 'docs', 'Backups', 'Kindprep')); work(path.join(live, 'Kindprep')); fs.writeFileSync(path.join(live, 'settings.json'), '{"settingsVersion":6}');
  fs.mkdirSync(path.join(d, 'docs', 'proj', 'node_modules', 'x'), { recursive: true }); fs.writeFileSync(path.join(d, 'docs', 'proj', 'settings.json'), '{"a":1}');
  const f = await R.find([path.join(d, 'docs'), live, path.join(d, 'nope')], { live });
  assert.equal(f.length, 2); assert.equal(f[0].interviews, 1); assert.equal(f[0].questions, 2); assert.equal(f[0].calls, 1); assert.equal(f[0].facts, true);
  assert.equal(R.worth(await R.look(live)), false);
});
test('brings the work back, keeps new keys, moves what was there aside, and never touches the copy', () => {
  const d = tmp(); const old = work(path.join(d, 'old')); const live = path.join(d, 'live'); fs.mkdirSync(live);
  fs.writeFileSync(path.join(live, 'interviews.json'), '{"interviews":[{"company":"New"}]}'); fs.writeFileSync(path.join(live, 'keys.json'), 'NEW');
  R.ask(live, old); const r = R.restoreIfAsked(live); assert.equal(r.ok, true);
  assert.match(fs.readFileSync(path.join(live, 'interviews.json'), 'utf8'), /Acme/); assert.equal(fs.readFileSync(path.join(live, 'keys.json'), 'utf8'), 'NEW');
  assert.ok(fs.existsSync(path.join(live, 'pictures', 'p.png')) && fs.existsSync(path.join(live, 'calls', '1.json')));
  assert.match(fs.readFileSync(path.join(r.aside, 'interviews.json'), 'utf8'), /New/); assert.ok(fs.existsSync(path.join(old, 'interviews.json')) && !fs.existsSync(path.join(live, 'restore-new')));
  assert.equal(R.restoreIfAsked(live), null); assert.equal(R.result(live).ok, true); assert.equal(R.result(live), null);
});
test('a cut-off copy changes nothing', () => {
  const d = tmp(); const old = work(path.join(d, 'old')); fs.writeFileSync(path.join(old, 'interviews.json'), '{"interviews":[{'); const live = path.join(d, 'live'); fs.mkdirSync(live); fs.writeFileSync(path.join(live, 'interviews.json'), 'MINE'); fs.writeFileSync(path.join(live, 'settings.json'), 'S');
  R.ask(live, old); assert.equal(R.restoreIfAsked(live).ok, false); assert.equal(fs.readFileSync(path.join(live, 'interviews.json'), 'utf8'), 'MINE'); assert.equal(fs.readFileSync(path.join(live, 'settings.json'), 'utf8'), 'S');
  assert.ok(!fs.readdirSync(live).some((f) => /^restore-new|^before-restore|^restore-my-work/.test(f)));
});

test('bringing back old work never brings back an old yes to sharing, or the other computer\'s code', () => {
  const yes = { settingsVersion: 7, factSheet: 'OLD', shareData: { use: true }, dataAsked: '2026-12', dataId: 'other-code', dataSent: { day: 'x' } };
  for (const mine of [null, { settingsVersion: 7, shareData: { use: false }, dataAsked: '2026-12' }]) {
    const old = tmp(); const live = tmp(); fs.writeFileSync(path.join(old, 'settings.json'), JSON.stringify(yes)); if (mine) fs.writeFileSync(path.join(live, 'settings.json'), JSON.stringify(mine));
    R.ask(live, old); assert.equal(R.restoreIfAsked(live).ok, true); const s = JSON.parse(fs.readFileSync(path.join(live, 'settings.json'), 'utf8'));
    assert.equal(s.factSheet, 'OLD'); assert.ok(!('dataId' in s) && !('dataSent' in s)); assert.deepEqual(s.shareData, mine ? { use: false } : undefined); assert.equal(s.dataAsked, mine ? '2026-12' : undefined);
    assert.match(fs.readFileSync(path.join(old, 'settings.json'), 'utf8'), /other-code/); // the copy itself is only read
  }
});
