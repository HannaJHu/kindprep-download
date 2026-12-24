// 1.0.18: the app fits any person and any field, with nothing about its maker inside, and a fixed safety check.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const Module = require('module');
const claude = require('../src/main/claude');
const care = require('../src/main/care');
const root = path.join(__dirname, '..');

function storeIn(saved) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kp-store-'));
  if (saved) fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify(saved));
  const load = Module._load; Module._load = function (id, ...a) { return id === 'electron' ? { app: { getPath: () => dir }, safeStorage: {} } : load.call(this, id, ...a); };
  try { delete require.cache[require.resolve('../src/main/store')]; return require('../src/main/store').getSettings(); } finally { Module._load = load; delete require.cache[require.resolve('../src/main/store')]; }
}
test('new people start blank; people who already use the app keep what they had', () => {
  const fresh = storeIn(null);
  assert.equal(fresh.field, ''); assert.equal(fresh.voicePhrases, ''); assert.equal(fresh.earlyVersions, false); assert.equal(fresh.codexOn, false); assert.equal(fresh.privacySeen, '');
  assert.deepEqual(fresh.techTopics, ['resume', 'field', 'job']);
  const old = storeIn({ settingsVersion: 6, factSheet: 'mine', userName: '' });
  assert.equal(old.field, 'engineering student'); assert.match(old.voicePhrases, /I resonate with/); assert.equal(old.earlyVersions, true); assert.equal(old.codexOn, true); assert.equal(old.factSheet, 'mine');
  assert.deepEqual(old.techTopics, ['resume', 'ee', 'embedded', 'job']);
  assert.deepEqual(storeIn({ settingsVersion: 6, techTopics: ['job'] }).techTopics, ['job']); // their own pick wins
  const blanked = storeIn({ settingsVersion: 7, field: '', voicePhrases: '' }); // cleared on purpose: stays blank
  assert.equal(blanked.field, ''); assert.equal(blanked.earlyVersions, false);
});
test('the AI is told the field you typed, and nothing is assumed when it is blank', () => {
  const blank = claude.systemBlocks({ mode: 'interview-practice' })[0].text;
  assert.doesNotMatch(blank, /student|engineer|electron|shunt|TVS|undefined/i);
  const nurse = claude.systemBlocks({ mode: 'interview-practice', field: 'nursing student', voicePhrases: 'to be fair, `x`' })[0].text;
  assert.match(nurse, /ME is: nursing student\./); assert.match(nurse, /"to be fair"/);
});
test('the safety check catches first-person words, not interview topics', () => {
  for (const t of ['I want to kill myself', "I don't want to live anymore", 'I’m suicidal', 'lately I have been thinking about ending my life']) assert.ok(care.inTrouble(t), t);
  for (const t of ['I worked on a suicide prevention hotline', 'I killed it in that interview', 'My patient was suicidal', 'I would die for that job', '', null]) assert.ok(!care.inTrouble(t), String(t));
  assert.throws(() => care.check('fine', 'I want to die'), /988/);
  try { care.check('I want to die'); } catch (e) { assert.equal(claude.friendlyError(e), care.HELP); }
});
test('the fonts in the app are free to share', () => {
  assert.deepEqual(fs.readdirSync(path.join(root, 'src/renderer/fonts')).sort(), ['SchibstedGrotesk-LICENSE.txt', 'SchibstedGrotesk-Medium.woff2']);
});
