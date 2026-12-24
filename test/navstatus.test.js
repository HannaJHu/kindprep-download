const test = require('node:test');
const assert = require('node:assert/strict');
const NavStatus = require('../src/renderer/navstatus');

const catalog = {
  claude: { models: ['claude-fast', 'claude-smart'] },
  gemini: { models: ['gemini-fast'] },
  codex: { models: ['codex'] },
};

test('readiness waits until settings, model list and keys are loaded', () => {
  const settings = { fastModel: 'claude-fast', smartModel: 'claude-smart' };
  assert.equal(NavStatus.readiness(null, {}, catalog), null);
  assert.equal(NavStatus.readiness(settings, {}, {}, true), null);
  assert.equal(NavStatus.readiness(settings, {}, catalog, false), null);
});

test('Settings needs both answer AI access and speech-to-text access', () => {
  const settings = { fastModel: 'claude-fast', smartModel: 'gemini-fast', sttEngine: 'deepgram' };
  const missingSpeech = NavStatus.readiness(settings, { anthropic: true, gemini: true }, catalog);
  assert.equal(missingSpeech.ai, true);
  assert.equal(missingSpeech.speech, false);
  assert.equal(missingSpeech.settings, false);
  const ready = NavStatus.readiness(settings, { anthropic: true, gemini: true, deepgram: true }, catalog);
  assert.equal(ready.settings, true);
});

test('local speech-to-text needs no key, while both selected AI providers still do', () => {
  const settings = { fastModel: 'claude-fast', smartModel: 'gemini-fast', sttEngine: 'local' };
  assert.equal(NavStatus.readiness(settings, { anthropic: true }, catalog).settings, false);
  assert.equal(NavStatus.readiness(settings, { anthropic: true, gemini: true }, catalog).settings, true);
});

test('My facts and My voice turn ready at their setup targets', () => {
  const base = { fastModel: 'codex', smartModel: 'codex', sttEngine: 'local' };
  const early = NavStatus.readiness({ ...base, factSheet: 'x'.repeat(199), voiceSamples: [{}, {}] }, {}, catalog);
  assert.equal(early.facts, false);
  assert.equal(early.voice, false);
  const ready = NavStatus.readiness({ ...base, factSheet: `  ${'x'.repeat(200)}  `, voiceSamples: [{}, {}, {}] }, {}, catalog);
  assert.equal(ready.facts, true);
  assert.equal(ready.voice, true);
  assert.equal(ready.settings, true);
});

test('status dots show only when something needs doing', () => {
  const el = { setAttribute(name, value) { this[name] = value; }, removeAttribute(name) { delete this[name]; } };
  NavStatus.paint(el, true, 'My voice', 'three samples are saved.', 'save three samples.');
  assert.equal(el.hidden, true);
  assert.equal(el.title, '');
  assert.equal(el['aria-label'], undefined);
  NavStatus.paint(el, false, 'My voice', 'three samples are saved.', 'save three samples.');
  assert.equal(el.className, 'dot todo');
  assert.equal(el.hidden, false);
  assert.equal(el.title, 'To do. My voice: save three samples.');
  assert.equal(el['aria-label'], el.title);
});
