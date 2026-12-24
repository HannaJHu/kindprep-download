// 0.8.6: perf.log times, her name for speech-to-text, the library built in small steps, the consent setting.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('perf.log lines carry the time the event happened, not the time they were written', () => {
  const perf = require('../src/main/perf');
  const at = Date.now() - 60000; // a minute ago (a fixed date would fail once it is more than a day old)
  const l = perf.line('ui.call.live', { ms: 1684, at });
  assert.equal(l, `${new Date(at).toISOString()} ui.call.live ms=1684`);
  assert.doesNotMatch(l, /at=/);
  assert.match(perf.line('x', { at: 'junk' }), new RegExp(`^${new Date().toISOString().slice(0, 13)}`)); // odd value: now
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-perf-'));
  perf.init(dir);
  perf.log('later', {}, at + 5000); perf.log('earlier', {}, at);
  const lines = perf.tail(5);
  assert.ok(lines.indexOf(lines.find((x) => x.includes('earlier'))) < lines.indexOf(lines.find((x) => x.includes('later'))), 'written in time order');
});

test('her name for speech-to-text comes from her own data, never made up', () => {
  const { nameTermsFrom } = require('../src/main/claude');
  assert.deepEqual(nameTermsFrom({ factSheet: 'Name: Arina Wu\nSchool: NSU' }), ['Arina Wu', 'Arina']);
  assert.deepEqual(nameTermsFrom({ factSheet: 'About me. My name is Arina and I study EE.' }), ['Arina']);
  assert.deepEqual(nameTermsFrom({ resumeText: '\nArina Wu\nSpringfield, CA | arina@example.com' }), ['Arina Wu', 'Arina']);
  assert.deepEqual(nameTermsFrom({ userName: 'Arina', factSheet: 'Name: Someone Else' }), ['Arina']);
  assert.deepEqual(nameTermsFrom({ factSheet: 'Projects: SolarXite levitation', resumeText: 'EDUCATION' }), []);
  assert.deepEqual(nameTermsFrom({}), []);
});

test('the notes search builds in small steps and swaps in when ready', async () => {
  const { Library } = require('../src/main/library');
  const lib = new Library(fs.mkdtempSync(path.join(os.tmpdir(), 'rm-lib086-')));
  lib.data.notes = Array.from({ length: 30 }, (_, i) => ({ id: `n${i}`, title: `Note ${i}`, text: `SolarXite magnet note number ${i} levitation gap` }));
  const n = await lib.buildAsync();
  assert.ok(n >= 30); assert.equal(lib.count, n);
  assert.ok(lib.search('levitation').length > 0);
});

test('the consent setting is new and off by default (saved values still win)', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/main/store.js'), 'utf8');
  assert.match(src, /consentRemembered: false/);
});
