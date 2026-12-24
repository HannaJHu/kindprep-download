// 1.0.7: one screen only, sharper screenshots, better screen answers, a report that talks to her as "you".
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { pickScreen, shotSize } = require('../src/main/screenpick');

// Her setup: screen 1 is the laptop (main), screen 2 is the monitor on the right.
const LAPTOP = { id: 1, size: { width: 1600, height: 1000 }, scaleFactor: 2 };
const MONITOR = { id: 2, size: { width: 1920, height: 1080 }, scaleFactor: 1 };
const all = [LAPTOP, MONITOR];

test('the floating button takes the screen it is on, by default', () => {
  assert.equal(pickScreen({ all, primaryId: 1, mouseId: 2, buttonId: 2, from: 'float' }), 2);
  assert.equal(pickScreen({ all, primaryId: 1, mouseId: 1, buttonId: 1, from: 'float' }), 1);
  // Button hidden: the mouse's screen
  assert.equal(pickScreen({ all, primaryId: 1, mouseId: 2, buttonId: null, from: 'float' }), 2);
});

test('main and other screen choices win for every way of asking', () => {
  for (const from of ['float', 'key', 'button', 'grab', 'auto']) {
    assert.equal(pickScreen({ all, primaryId: 1, mouseId: 2, buttonId: 2, panelId: 2, which: 'main', from, lastId: 2 }), 1, from);
    assert.equal(pickScreen({ all, primaryId: 1, mouseId: 1, buttonId: 1, panelId: 1, which: 'other', from, lastId: 1 }), 2, from);
  }
  // One screen: always that one
  assert.equal(pickScreen({ all: [LAPTOP], primaryId: 1, mouseId: 1, which: 'other', from: 'float' }), 1);
  // An unknown saved value acts like the default
  assert.equal(pickScreen({ all, primaryId: 1, mouseId: 2, buttonId: 2, which: 'both', from: 'float' }), 2);
});

test('the key and the button in Kindprep keep their old rules', () => {
  // Key: the mouse's screen, unless the mouse is on Kindprep: then a screen Kindprep isn't on
  assert.equal(pickScreen({ all, primaryId: 1, mouseId: 2, panelId: 1, from: 'key' }), 2);
  assert.equal(pickScreen({ all, primaryId: 1, mouseId: 1, panelId: 1, mouseOnPanel: true, from: 'key' }), 2);
  // Button in Kindprep: Kindprep is on the monitor, so the laptop (main)
  assert.equal(pickScreen({ all, primaryId: 1, mouseId: 2, panelId: 2, from: 'button' }), 1);
  // Capture by itself keeps watching its screen
  assert.equal(pickScreen({ all, primaryId: 1, mouseId: 1, panelId: 1, lastId: 2, from: 'auto' }), 2);
});

test('the screenshot uses real pixels, long edge 1568', () => {
  const a = shotSize(LAPTOP); // 3200 x 2000 real pixels at 200%
  assert.equal(a.realWidth, 3200); assert.equal(a.realHeight, 2000);
  assert.equal(a.width, 1568); assert.equal(a.height, 980);
  const b = shotSize(MONITOR);
  assert.equal(b.width, 1568); assert.equal(b.height, 882);
  const small = shotSize({ size: { width: 1024, height: 768 }, scaleFactor: 1 });
  assert.equal(small.width, 1024); // never made bigger
  assert.equal(shotSize(LAPTOP, 320).width, 320);
});

test('main.js takes one screen, never both side by side', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/main/main.js'), 'utf8');
  assert.doesNotMatch(src, /Both screens, side by side/);
  assert.doesNotMatch(src, /createFromBitmap\(out/);
  assert.match(src, /pickScreen\(/);
  assert.match(src, /toJPEG\(90\)/);
});

test('the setting has a safe default and a Settings row', () => {
  const store = fs.readFileSync(path.join(__dirname, '../src/main/store.js'), 'utf8');
  assert.match(store, /screenWhich: 'button'/);
  const html = fs.readFileSync(path.join(__dirname, '../src/renderer/panel.html'), 'utf8');
  assert.match(html, /id="screenWhich"/);
  assert.match(html, /Which screen to look at/);
  for (const v of ['button', 'main', 'other']) assert.match(html, new RegExp(`<option value="${v}">`));
});

test('screen answers read labels, never guess a side, and invent no motives', () => {
  const v = require('../src/main/vision');
  assert.match(v.SCREEN_SYSTEM, /Q1, L1/);
  assert.match(v.SCREEN_SYSTEM, /Never say "on the left" or "on the right"/);
  assert.doesNotMatch(v.SCREEN_SYSTEM, /The part on the left is/);
  assert.doesNotMatch(v.SCREEN_SYSTEM, /two screens side by side/);
  assert.match(v.SCREEN_SYSTEM, /Never invent the user's reasons/);
  assert.match(v.SCREEN_SYSTEM, /do not bring up the screen/);
});

test('the call lines go with the screen question, so a missed question can be worked out', () => {
  const v = require('../src/main/vision');
  const p = v.screenParts('', '', 'THEM: so this is a buck converter\nME: okay');
  assert.match(p.prompt, /No clear question was heard/);
  assert.match(p.prompt, /THEM: so this is a buck converter/);
  const q = v.screenParts('', 'What is this part?', '');
  assert.doesNotMatch(q.prompt, /last lines/);
});

test('"Can you help me understand this" points at the screen', () => {
  const v = require('../src/main/vision');
  for (const q of ['Can you help me to understand this', 'Can you help me understand this?', 'Explain this to me', 'Walk me through that.']) assert.ok(v.pointsAtScreen(q), q);
  for (const q of ['Tell me about this project', 'How do you do a DCF model', 'Explain this role to me', 'Why this company?']) assert.ok(!v.pointsAtScreen(q), q);
});

test('screen answers use her smart model first when it can read pictures', () => {
  const { imageOrder } = require('../src/main/providers');
  assert.deepEqual(imageOrder('claude-sonnet-5-5'), { order: ['claude', 'gemini', 'openai'], first: 'claude' });
  assert.deepEqual(imageOrder('gemini-2.5-pro'), { order: ['gemini', 'claude', 'openai'], first: 'gemini' });
  assert.deepEqual(imageOrder('gpt-5-mini'), { order: ['openai', 'claude', 'gemini'], first: 'openai' });
  assert.deepEqual(imageOrder('openai/gpt-oss-120b'), { order: ['claude', 'gemini', 'openai'], first: '' });
  assert.deepEqual(imageOrder(''), { order: ['claude', 'gemini', 'openai'], first: '' });
});

test('askImage asks the wanted Claude model, and falls back to Haiku when it fails before any words', async () => {
  const http = require('http');
  const asked = [];
  const sse = (ev, data) => `event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`;
  const server = http.createServer((req, res) => {
    let body = ''; req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const j = JSON.parse(body || '{}'); asked.push(j.model);
      if (j.model !== 'claude-haiku-5-5') { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'nope' } })); return; }
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.end([
        sse('message_start', { type: 'message_start', message: { id: 'm1', type: 'message', role: 'assistant', model: j.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 0 } } }),
        sse('content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }),
        sse('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Q1 is the switch.' } }),
        sse('content_block_stop', { type: 'content_block_stop', index: 0 }),
        sse('message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 5 } }),
        sse('message_stop', { type: 'message_stop' }),
      ].join(''));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const old = process.env.ANTHROPIC_BASE_URL;
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${server.address().port}`;
  try {
    const providers = require('../src/main/providers');
    const got = [];
    const r = await providers.askImage({ keys: { claude: `sk-ant-test-${Date.now()}` }, bytes: Buffer.from('x'), mime: 'image/jpeg', system: 's', prompt: 'p', fast: true, model: 'claude-sonnet-5-5', onText: (t) => got.push(t) });
    assert.deepEqual(asked, ['claude-sonnet-5-5', 'claude-haiku-5-5']);
    assert.equal(r.text, 'Q1 is the switch.');
    assert.equal(got.join(''), 'Q1 is the switch.');
  } finally {
    if (old === undefined) delete process.env.ANTHROPIC_BASE_URL; else process.env.ANTHROPIC_BASE_URL = old;
    server.close();
  }
});

test('waitForQuiet waits while someone is mid-sentence, and not when nobody is', async () => {
  const { Turns, waitForQuiet } = require('../src/main/turns');
  const t = new Turns(() => {});
  assert.equal(await waitForQuiet(t, { maxMs: 500 }), 0);
  t.segment({ speaker: 'them', text: 'Can you help me', interim: true });
  const p = waitForQuiet(t, { maxMs: 1200, quiet: 300, step: 30 });
  setTimeout(() => t.segment({ speaker: 'them', text: 'Can you help me to understand this', interim: true }), 150);
  const ms = await p;
  assert.ok(ms >= 300 && ms < 1200, `waited ${ms}`);
  t.flush('them');
  assert.equal(t.lastThem().text, 'Can you help me to understand this');
});

test('the after-call report talks to her as you, with a clean title', () => {
  const { REPORT_RULES } = require('../src/main/claude');
  assert.match(REPORT_RULES, /Write to ME as "you"/);
  assert.match(REPORT_RULES, /Never write the words ME or THEM/);
  assert.match(REPORT_RULES, /not a question, has no colon/);
  const { autoTitle, cleanTitle } = require('../src/main/callnotes');
  assert.equal(autoTitle({ report: '# Buck converter walkthrough with a mentor\n\n**Summary**\nYou explained it well.' }), 'Buck converter walkthrough with a mentor');
  assert.equal(autoTitle({ report: '**Questions they asked**\n1. Why are you interested in this opportunity? (the one real interview question)\n' }), 'Why are you interested in this opportunity?');
  assert.equal(cleanTitle('Title: Practice call [draft]'), 'Practice call');
  assert.equal(cleanTitle('Mock interview: ASP'), 'Mock interview ASP');
  // Her own name still wins
  assert.equal(autoTitle({ title: 'Dad call', report: '# Something else' }), 'Dad call');
});

test('their audio: the screen video track stops the moment it arrives', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/renderer/capture.js'), 'utf8');
  assert.match(src, /getDisplayMedia\(SYS\)\.then\(\(s\) => \{ s\.getVideoTracks\(\)\.forEach\(\(t\) => t\.stop\(\)\)/);
});

test('the mic check listens longer, stops when it hears her, and tells silence from a dead mic', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/renderer/panel.js'), 'utf8');
  assert.match(src, /PF_MIC_MS = 6000/);
  assert.match(src, /didn't hear you talk/);
  assert.match(src, /Bluetooth headset mic/);
  assert.match(src, /call\.themSilent/);
});

test('old reports that start with "# After-Call Report" keep their question title; summary skips the title line', () => {
  const { autoTitle, summaryLine } = require('../src/main/callnotes');
  assert.equal(autoTitle({ report: '# After-Call Report\n\n**Questions they asked**\n1. Why this job? (answered)\n' }), 'Why this job?');
  assert.equal(autoTitle({ report: '# Buck converter walkthrough with a mentor\n\n**Summary**\nGood.' }), 'Buck converter walkthrough with a mentor');
  assert.equal(summaryLine('# Call summary with a mentor\n\n**Summary**\nIt went well. More.'), 'It went well.');
});
