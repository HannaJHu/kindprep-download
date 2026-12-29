// Updates must never lose what the user typed: keys, settings, fact sheet, voice samples.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-store-'));
// A tiny stand-in for Electron, so the real store code runs in plain Node.
const fakeElectron = {
  app: { getPath: () => dir },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (s) => Buffer.from(`enc:${s}`),
    decryptString: (b) => b.toString().replace(/^enc:/, ''),
  },
};
const realLoad = Module._load;
Module._load = function load(request, ...rest) { return request === 'electron' ? fakeElectron : realLoad.call(this, request, ...rest); };
const store = require('../src/main/store');
Module._load = realLoad;

test('keys and settings survive an update that adds new settings', () => {
  for (const [k, v] of [['anthropic', 'sk-ant-1'], ['gemini', 'g-2'], ['openai', 'sk-3'], ['groq', 'gsk-4'], ['deepgram', 'dg-5']]) store.setKey(k, v);
  store.saveSettings({ factSheet: 'My facts', voiceSamples: [{ q: 'Q', a: 'A' }], smartModel: 'gemini-2.5-flash', sttEngine: 'local', overlay: { fontSize: 30 } });

  // A future version adds a brand-new setting with a default.
  store.DEFAULTS.someNewFeature = 'on';
  store.DEFAULTS.overlay.someNewLook = 1;
  const s = store.getSettings();
  assert.equal(s.factSheet, 'My facts');
  assert.equal(s.voiceSamples[0].a, 'A');
  assert.equal(s.smartModel, 'gemini-2.5-flash');
  assert.equal(s.sttEngine, 'local'); // the 0.1 to 0.2 migration must not run again and reset this
  assert.equal(s.overlay.fontSize, 30);
  assert.equal(s.someNewFeature, 'on');
  assert.equal(s.overlay.someNewLook, 1);
  for (const [k, v] of [['anthropic', 'sk-ant-1'], ['gemini', 'g-2'], ['openai', 'sk-3'], ['groq', 'gsk-4'], ['deepgram', 'dg-5']]) assert.equal(store.getKey(k), v);
});

test('a damaged settings file is backed up, not thrown away', () => {
  fs.writeFileSync(path.join(dir, 'settings.json'), '{ broken');
  const s = store.getSettings();
  assert.equal(s.mode, store.DEFAULTS.mode);
  assert.ok(fs.readdirSync(dir).some((f) => f.startsWith('settings.json.damaged-')));
});

test('catches common key paste mistakes', () => {
  assert.match(store.keyProblem('anthropic', 'sk-ant-oat01-abc'), /Claude Code login token/);
  assert.match(store.keyProblem('anthropic', 'sk-ant-admin01-abc'), /admin key/);
  assert.match(store.keyProblem('anthropic', 'Kindprep'), /only part of the key, or its name/);
  assert.match(store.keyProblem('anthropic', 'sk-ant-api03-short'), /only part/);
  assert.equal(store.keyProblem('anthropic', `sk-ant-api03-${'x'.repeat(90)}`), '');
  assert.equal(store.keyProblem('gemini', 'AIzaSomething'), '');
});

test('shows only the start and end of a saved key', () => {
  store.setKey('anthropic', `sk-ant-api03-${'x'.repeat(80)}WXYZ`);
  assert.equal(store.keyHint('anthropic'), 'ends in WXYZ');
});

test('0.9.1: follow-up settings only add defaults, and saved values win', () => {
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({ settingsVersion: 5, factSheet: 'Old facts' })); // a file from 0.9.0
  let s = store.getSettings();
  assert.equal(s.prepFollowUps, true); assert.equal(s.followUpDrill, false); assert.equal(s.factSheet, 'Old facts');
  store.saveSettings({ prepFollowUps: false, followUpDrill: true });
  s = store.getSettings();
  assert.equal(s.prepFollowUps, false); assert.equal(s.followUpDrill, true); assert.equal(s.factSheet, 'Old facts');
});

test('a Claude key in any style is checked with Claude, not by how it looks', async () => {
  const k = `sk-ant-new-${'x'.repeat(60)}`;
  assert.equal(store.keyProblem('anthropic', k), ''); assert.equal(store.keyProblem('anthropic', 'z'.repeat(70)), '');
  assert.match(store.keyProblem('anthropic', `gsk_${'x'.repeat(50)}`), /Groq key/); assert.match(store.keyProblem('anthropic', 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz...wxyz'), /only part/);
  assert.equal(store.cleanKey('anthropic', `export ANTHROPIC_API_KEY="${k}"`), k); assert.equal(store.cleanKey('anthropic', ` ${k}\n`), k);
  let sent; const say = (status) => async (u, o) => { sent = [u, o.headers['x-api-key']]; return { status }; };
  assert.equal(await store.claudeKeyCheck(k, say(200)), ''); assert.ok(sent[0].endsWith('/v1/models?limit=1') && sent[1] === k);
  assert.match(await store.claudeKeyCheck(k, say(401)), /does not work/); assert.equal(await store.claudeKeyCheck(k, say(529)), '');
  const off = async () => { throw new Error('offline'); }; assert.equal(await store.claudeKeyCheck(k, off), ''); assert.match(await store.claudeKeyCheck('z'.repeat(70), off), /Could not reach Claude/);
});
