// 1.1.2: one switch, Undo, hold to delete, tab pill, progress buttons. Checks the page keeps its ids and wiring.
// (The full behavior runs in the Electron journey e2e-motion112.)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const R = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', f), 'utf8').replace(/\r\n/g, '\n'); // Windows checks files out with CRLF
const html = R('panel.html'); const css = R('theme.css'); const motion = R('motion.js');

test('motion.js loads before panel.js, so Undo and Progress exist when the page starts', () => {
  const at = (s) => html.indexOf(`<script src="${s}"></script>`);
  assert.ok(at('motion.js') > 0 && at('motion.js') < at('panel.js') && at('motion.js') < at('interview.js'));
});

test('settings-style checkboxes are switches, still real checkboxes with the same ids', () => {
  for (const id of ['liveAuto', 'avoidRepeats', 'prepFollowUps', 'liveEcho', 'liveHideHead', 'liveExpand', 'ivAutoRead', 'ivDrill', 'skipSilence', 'coachLive', 'screenHelpOn']) {
    const m = new RegExp(`<input type="checkbox" id="${id}"[^>]*>`).exec(html);
    assert.ok(m, `${id} is still a checkbox`);
    assert.match(m[0], /class="switch"/, `${id} is a switch`);
    assert.match(m[0], /role="switch"/, `${id} says it is a switch`);
  }
  // consent stays a plain checkbox: it is an agreement, not a setting
  assert.doesNotMatch(/<input type="checkbox" id="consentOk"[^>]*>/.exec(html)[0], /switch/);
});

test('the switch is green when on, in light and dark, and holds still with reduced motion', () => {
  assert.match(css, /--switch-on: #2F7D55/);
  assert.match(css, /:root\[data-theme="dark"\] \{ --switch-on: #2F8A5B/);
  assert.match(css, /input\.switch:checked \{ background: var\(--switch-on\); \}/);
  const rm = css.slice(css.lastIndexOf('@media (prefers-reduced-motion: reduce) {\n  input.switch'));
  assert.match(rm, /input\.switch, input\.switch::before, input\.switch:checked::before \{ transition: none; \}/);
});

test('Undo flushes waiting changes when the window closes, and Ctrl+Z skips text boxes', () => {
  assert.match(motion, /addEventListener\('beforeunload', flushAll\)/);
  assert.match(motion, /if \(typing\(e\.target\)\) return;/);
  assert.match(motion, /window\.Undo = \{ offer, flush, undo/);
});

test('progress buttons keep their ids', () => {
  for (const id of ['pfRun', 'askCallsGo', 'callPdfBtn', 'draftFacts', 'ivGuess', 'ivImportFile', 'importExport']) assert.match(html, new RegExp(`<button id="${id}" data-progress`));
});
