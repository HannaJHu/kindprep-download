// 1.0.17: safety before other people use the app.
const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const os = require('os'); const path = require('path');
const wipe = require('../src/main/wipe'); const { Library } = require('../src/main/library'); const { WordCounter } = require('../src/main/words'); const { migrateUserData } = require('../src/main/migrate-user-data');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'safe-'));
test('a made-up chat export cannot put anything but text in the date', () => {
  const dir = tmp(); const f = path.join(dir, 'conversations.json');
  fs.writeFileSync(f, JSON.stringify([{ uuid: 'x', name: 'n', updated_at: ['<iframe srcdoc="x">'], chat_messages: [{ sender: 'human', text: 'a long enough message to be kept by the importer, yes it is' }] }]));
  const lib = new Library(path.join(dir, 'lib')); lib.importClaudeExport(f);
  assert.equal(typeof lib.data.chats[0].date, 'string'); assert.ok(lib.data.chats[0].date.length <= 10);
  assert.match(fs.readFileSync(path.join(__dirname, '../src/renderer/panel.js'), 'utf8'), /class="date">\$\{esc\(/);
});
test('a zip that unpacks to a huge size is refused before it is opened', () => {
  const AdmZip = require('adm-zip'); const dir = tmp(); const z = new AdmZip(); z.addFile('conversations.json', Buffer.alloc(401e6)); const f = path.join(dir, 'b.zip'); z.writeZip(f);
  assert.throws(() => new Library(path.join(dir, 'lib')).importClaudeExport(f), /too big/);
});
test('Delete all my data: nothing goes without the note; then all goes, the old folder too, once', () => {
  const a = tmp(); const k = path.join(a, 'Kindprep'); const r = path.join(a, 'RecordMee');
  for (const d of [k, r]) { fs.mkdirSync(path.join(d, 'calls'), { recursive: true }); fs.writeFileSync(path.join(d, 'calls', '1.json'), '{}'); fs.writeFileSync(path.join(d, 'keys.json'), '{}'); }
  fs.mkdirSync(path.join(a, 'Other')); fs.writeFileSync(path.join(a, 'Other', 'x'), '1');
  assert.equal(wipe.wipeIfAsked(a), null); assert.ok(fs.existsSync(path.join(k, 'keys.json')));
  wipe.ask(k); assert.deepEqual(wipe.wipeIfAsked(a).left, []); assert.deepEqual(fs.readdirSync(k), []); assert.ok(!fs.existsSync(r)); assert.ok(fs.existsSync(path.join(a, 'Other', 'x')));
  assert.equal(migrateUserData(a), k); fs.writeFileSync(path.join(k, 'new'), '1'); assert.equal(wipe.wipeIfAsked(a), null); assert.ok(fs.existsSync(path.join(k, 'new')));
});
test('old pictures no question uses are removed; used, new and unsure ones stay', () => {
  const d = tmp(); fs.mkdirSync(path.join(d, 'pictures')); const old = new Date(Date.now() - 3 * 864e5);
  for (const f of ['used.png', 'gone.png', 'new.png']) { fs.writeFileSync(path.join(d, 'pictures', f), 'x'); if (f !== 'new.png') fs.utimesSync(path.join(d, 'pictures', f), old, old); }
  assert.equal(wipe.sweepPictures(d), 0); fs.writeFileSync(path.join(d, 'interviews.json'), 'broken'); assert.equal(wipe.sweepPictures(d), 0);
  fs.writeFileSync(path.join(d, 'interviews.json'), JSON.stringify({ interviews: [{ questions: [{ pictures: [{ file: 'used.png' }] }] }] }));
  fs.writeFileSync(path.join(d, 'interviews.json.damaged-1'), ''); assert.equal(wipe.sweepPictures(d), 0); fs.unlinkSync(path.join(d, 'interviews.json.damaged-1'));
  assert.equal(wipe.sweepPictures(d), 1); assert.deepEqual(fs.readdirSync(path.join(d, 'pictures')).sort(), ['new.png', 'used.png']);
});
test('built-in names count as words', () => { const w = new WordCounter([]); w.add('constructor constructor'); assert.equal(w.words.constructor, 2); });
