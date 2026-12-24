const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { userDataDir } = require('../src/main/migrate-user-data');
const { readSaved } = require('../src/main/safefile');
const { Interviews } = require('../src/main/interviews');
const { Attachments } = require('../src/main/attachments');
const pkg = require('../package.json');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'kp-data-'));

test('the beta is its own app, with its own folder and its own updates', () => {
  assert.equal(userDataDir('/x'), path.join('/x', 'Kindprep Beta'));
  assert.equal(pkg.build.appId, 'com.kindprep.beta'); assert.equal(pkg.build.productName, 'Kindprep Beta');
  assert.equal(pkg.build.publish[0].repo, 'kindprep-download'); assert.equal(pkg.name, 'kindprep-beta');
  const main = fs.readFileSync(path.join(__dirname, '../src/main/main.js'), 'utf8');
  assert.match(main, /setAppUserModelId\('com\.kindprep\.beta'\)/); assert.doesNotMatch(main, /recordmee/i);
});
test('a locked file is waited for, and never taken for empty', () => {
  const d = tmp(); const f = path.join(d, 'interviews.json'); fs.writeFileSync(f, '{"interviews":[{"id":"a","company":"Acme","questions":[]}]}');
  const real = fs.readFileSync; let blocked = 2;
  fs.readFileSync = (p, ...a) => { if (p === f && blocked-- > 0) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); return real(p, ...a); };
  try {
    assert.equal(new Interviews(d).data.interviews[0].company, 'Acme'); // free again after two tries
    blocked = 1e9;
    assert.throws(() => readSaved(f, { tries: 2, waitMs: 1 }), (e) => e.unreadable === true);
  } finally { fs.readFileSync = real; }
  assert.match(fs.readFileSync(f, 'utf8'), /Acme/); assert.equal(readSaved(path.join(d, 'none.json')), null);
});
test('a damaged list of attached files is kept as a copy', () => {
  const d = tmp(); fs.writeFileSync(path.join(d, 'attachments.json'), '{broken'); const a = new Attachments(d); a.save();
  const copy = fs.readdirSync(d).find((x) => /attachments\.json\.damaged-/.test(x)); assert.ok(copy); assert.equal(fs.readFileSync(path.join(d, copy), 'utf8'), '{broken');
});
