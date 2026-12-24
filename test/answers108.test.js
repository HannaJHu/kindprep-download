// 1.0.8: New answer, Expand from prep, no repeats, long calls.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { saidShare, alreadyAsked } = require('../src/main/repeat');
const claude = require('../src/main/claude');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const story = 'I built the levitation magnet model in Maxwell from the datasheet, ran seventy eight simulations, and fit the force curve with least squares so the controller could use it.';

test('saidShare finds an answer she already said earlier', () => {
  const now = 100000;
  const tr = [{ speaker: 'me', text: story, end: now - 60000 }];
  assert.ok(saidShare(tr, story, now) > 0.9);
});

test('saidShare ignores what she is saying right now and what they said', () => {
  const now = 100000;
  assert.equal(saidShare([{ speaker: 'me', text: story, end: now - 5000 }], story, now), 0);
  assert.equal(saidShare([{ speaker: 'them', text: story, end: now - 60000 }], story, now), 0);
  assert.equal(saidShare([], story, now), 0);
  assert.equal(saidShare([{ speaker: 'me', text: story, end: 0 }], 'Too short to judge.', now), 0);
});

test('saidShare stays low for a different story', () => {
  const now = 100000;
  const other = 'For the lab on a chip, our team lead role meant I designed the photodiode reader board and calibrated nitrate between two fifty and one thousand ppm using Beer law.';
  assert.ok(saidShare([{ speaker: 'me', text: story, end: now - 60000 }], other, now) < 0.3);
});

test('alreadyAsked spots a follow-up they asked', () => {
  assert.equal(alreadyAsked(['so how did you know the housing fixed it'], 'How did you know the housing fixed it?'), true);
  assert.equal(alreadyAsked(['tell me about yourself'], 'How did you know the housing fixed it?'), false);
  assert.equal(alreadyAsked([], 'How did you measure that?'), false);
});

test('New answer tells the AI to use a different story', () => {
  const t = claude.regenTask(['I built the magnet model in Maxwell.']);
  assert.match(t, /DIFFERENT/);
  assert.match(t, /Maxwell/);
  assert.ok(claude.regenTask([]).length > 50);
});

test('New answer is wired from both windows and the key', () => {
  assert.match(read('src/main/preload.js'), /regen: \(\) => ipcRenderer\.send\('regen'\)/);
  assert.match(read('src/main/store.js'), /regenAccelerator: 'Ctrl\+Shift\+R'/);
  assert.match(read('src/main/triggers.js'), /regenAccelerator, handlers\.onRegen/);
  assert.match(read('src/main/main.js'), /ipcMain\.on\('regen'/);
  assert.match(read('src/renderer/overlay.html'), /id="chipNew"/);
  assert.match(read('src/renderer/overlay.html'), /id="chipExpand"/);
  assert.match(read('src/renderer/panel.html'), /id="regenBtn"/);
  assert.match(read('src/renderer/panel.js'), /\$\('regenBtn'\)\.addEventListener/);
});

test('the live transcript on screen is capped for long calls', () => {
  assert.match(read('src/renderer/panel.js'), /childElementCount > 400/);
});
