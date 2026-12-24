const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vision = require('../src/main/vision');
const { parseQA } = require('../src/main/qaimport');
const { Interviews } = require('../src/main/interviews');

test('parseDiagram reads JSON, JSON in a code block, and numbered text', () => {
  const json = '{"questions":[{"q":"What does the TVS diode do?","where":"top left","answer":"It clamps spikes."},{"q":"What if you remove C4?","answer":"More ripple."}]}';
  const a = vision.parseDiagram(json);
  assert.equal(a.length, 2);
  assert.equal(a[0].where, 'top left');
  assert.equal(vision.parseDiagram('Here you go\n```json\n' + json + '\n```').length, 2);
  const b = vision.parseDiagram('1. What does R1 do?\nIt limits current.\n2. Why is there a ferrite bead?\nIt filters noise.');
  assert.ok(b.length >= 2);
  assert.match(b[0].q, /R1/);
  assert.deepEqual(vision.parseDiagram(''), []);
  assert.deepEqual(vision.parseDiagram('nothing useful here'), []);
  const many = { questions: Array.from({ length: 9 }, (_, i) => ({ q: `Question number ${i}?`, answer: 'x' })) };
  assert.ok(vision.parseDiagram(JSON.stringify(many)).length <= 5);
});

test('picture names are content hashes and checked strictly', () => {
  const buf = Buffer.from('a picture');
  const n = vision.pictureName(buf, 'image/png');
  assert.match(n, vision.PICTURE_NAME);
  assert.equal(n, vision.pictureName(Buffer.from('a picture'), 'image/png'));
  assert.notEqual(n, vision.pictureName(Buffer.from('another'), 'image/png'));
  assert.ok(vision.pictureName(buf, 'image/jpeg').endsWith('.jpg'));
  for (const bad of ['../x.png', 'abc.png', `${'a'.repeat(16)}.exe`, `${'a'.repeat(16)}.png/../../x`]) assert.ok(!vision.PICTURE_NAME.test(bad), bad);
  assert.equal(vision.mimeOf(n), 'image/png');
});

test('screen signature sees a new slide but not a tiny change', () => {
  const w = 64; const h = 36;
  const img = (fill) => { const b = Buffer.alloc(w * h * 4); for (let i = 0; i < w * h; i++) b.writeUInt32LE(fill(i % w, Math.floor(i / w)), i * 4); return b; };
  const a = vision.signature(img(() => 0xffffffff), w, h);
  const cursor = vision.signature(img((x, y) => (x === 3 && y === 3 ? 0 : 0xffffffff)), w, h);
  const slide = vision.signature(img((x) => (x < w / 2 ? 0xff000000 : 0xffffffff)), w, h);
  assert.ok(vision.difference(a, cursor) < vision.CHANGED);
  assert.ok(vision.difference(a, slide) >= vision.CHANGED);
  assert.ok(vision.difference(null, a) >= vision.CHANGED);
});

test('prompts carry the question and the prep', () => {
  const c = vision.prepContext({ settings: { profile: 'I build PCBs' }, interview: { company: 'ASP', role: 'EE intern', questions: [{ text: 'Tell me about yourself', answer: { full: 'I study EE.' } }] } });
  assert.equal(typeof c, 'string');
  assert.ok(vision.screenUser(c, 'What does this part do?').includes('What does this part do?'));
  assert.ok(vision.diagramUser(c, 'my board').includes('my board'));
  assert.ok(vision.prepContext({ max: 50, settings: { profile: 'x'.repeat(500) } }).length <= 60);
});

test('PDF picture markers attach to the right question and follow-up', () => {
  const text = [
    '1. What does the gate driver do on this board?',
    '@@picture-0@@',
    'It switches the MOSFETs fast.',
    '',
    'Likely follow-ups',
    '“What if you remove the bootstrap capacitor?” (Alex)',
    '@@picture-1@@',
    'The high side stops switching.',
    '',
    '@@picture-2@@',
    '2. Walk me through this layout.',
    'Ground plane first.',
  ].join('\n');
  const r = parseQA(text);
  assert.equal(r.questions.length, 2);
  assert.deepEqual(r.questions[0].pictures, [0]);
  assert.deepEqual(r.questions[0].followUps[0].pictures, [1]);
  assert.deepEqual(r.questions[1].pictures, [2]);
  assert.ok(!JSON.stringify(r).includes('@@picture'));
});

test('pictures on questions and questions made from a picture', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-vision-'));
  const ivs = new Interviews(dir);
  const iv = ivs.upsertInterview({ company: 'ASP', stage: 'final' });
  ivs.addQuestions(iv.id, ['Tell me about your levitation board'], 'mine');
  const q = ivs.get(iv.id).questions.find((x) => /levitation/.test(x.text));
  ivs.addPicture(iv.id, q.id, 'aaaaaaaaaaaaaaaa.png');
  ivs.addPicture(iv.id, q.id, 'aaaaaaaaaaaaaaaa.png');
  assert.equal(ivs.get(iv.id).questions.find((x) => x.id === q.id).pictures.length, 1);
  const list = [{ q: 'What does U3 do?', where: 'middle', answer: 'It is the motor driver. It takes PWM in.' }, { q: 'Why two ground pours?', answer: 'To keep motor noise away.' }, { q: 'no' }];
  assert.equal(ivs.addPictureQuestions(iv.id, q.id, 'aaaaaaaaaaaaaaaa.png', list), 2);
  assert.equal(ivs.addPictureQuestions(iv.id, q.id, 'aaaaaaaaaaaaaaaa.png', list), 0, 'no duplicates');
  const all = ivs.get(iv.id).questions;
  const kids = all.filter((x) => x.parentId === q.id);
  assert.equal(kids.length, 2);
  assert.equal(all.indexOf(kids[0]), all.indexOf(all.find((x) => x.id === q.id)) + 1);
  assert.equal(kids[0].source, 'picture');
  assert.equal(kids[0].notes, 'Where to look: middle');
  assert.ok(kids[0].draft.full.includes('motor driver'));
  assert.equal(ivs.addPictureQuestions(iv.id, null, null, [{ q: 'What is this connector for?' }]), 1);
  assert.ok(!('pictures' in all.concat(ivs.get(iv.id).questions).find((x) => /connector/.test(x.text))));
  ivs.removePicture(iv.id, q.id, 'aaaaaaaaaaaaaaaa.png');
  assert.ok(!ivs.get(iv.id).questions.find((x) => x.id === q.id).pictures);
  // Saved and loaded back the same.
  const again = new Interviews(dir);
  assert.equal(again.get(iv.id).questions.filter((x) => x.source === 'picture').length, 3);
  // Remove question takes its follow-ups with it, so none are left with no question.
  ivs.removeQuestion(iv.id, q.id);
  assert.equal(ivs.get(iv.id).questions.filter((x) => x.id === q.id || x.parentId === q.id).length, 0);
  assert.ok(ivs.get(iv.id).questions.some((x) => /connector/.test(x.text)), 'other questions stay');
});

test('Undo for Remove question puts it and its follow-ups back in place; picture questions go in one step', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-vision-'));
  const ivs = new Interviews(dir);
  const iv = ivs.upsertInterview({ company: 'ASP', stage: 'final' });
  ivs.addQuestions(iv.id, ['First question', 'Tell me about your board', 'Last question'], 'mine');
  const q = ivs.get(iv.id).questions.find((x) => /board/.test(x.text));
  ivs.addPicture(iv.id, q.id, 'bbbbbbbbbbbbbbbb.png');
  ivs.addPictureQuestions(iv.id, q.id, 'bbbbbbbbbbbbbbbb.png', [{ q: 'What does U3 do?', answer: 'Motor driver.' }, { q: 'Why two pours?', answer: 'Noise.' }]);
  const before = ivs.get(iv.id).questions.map((x) => x.id);
  const items = ivs.get(iv.id).questions.map((x, at) => ({ q: JSON.parse(JSON.stringify(x)), at })).filter((x) => ivs.family(iv.id, q.id).has(x.q.id));
  assert.equal(items.length, 3, 'the question and its 2 follow-ups');
  ivs.removeQuestion(iv.id, q.id);
  assert.equal(ivs.get(iv.id).questions.length, before.length - 3);
  ivs.restoreQuestions(iv.id, items);
  assert.deepEqual(ivs.get(iv.id).questions.map((x) => x.id), before, 'back in the same order');
  ivs.restoreQuestions(iv.id, items);
  assert.equal(ivs.get(iv.id).questions.length, before.length, 'no doubles');
  // A practiced picture question stays; the rest go, and Undo puts them back where they were.
  const kids = ivs.get(iv.id).questions.filter((x) => x.parentId === q.id);
  kids[1].attempts = [{ at: 'x' }]; ivs.save();
  const gone = ivs.removePictureQuestions(iv.id, 'bbbbbbbbbbbbbbbb.png');
  assert.equal(gone.length, 1, 'the practiced one stays');
  assert.ok(ivs.get(iv.id).questions.some((x) => x.id === q.id), 'the question from the file stays');
  assert.equal(new Interviews(dir).get(iv.id).questions.length, before.length - 1, 'saved');
  ivs.restoreQuestions(iv.id, gone);
  assert.deepEqual(ivs.get(iv.id).questions.map((x) => x.id), before, 'Undo puts it back in place');
  // Undo for Remove picture: the question's old copy (with its picture) replaces the new one.
  const old = ivs.snapshot(iv.id, new Set([q.id]));
  ivs.removePicture(iv.id, q.id, 'bbbbbbbbbbbbbbbb.png');
  ivs.restoreQuestions(iv.id, old);
  assert.equal(ivs.get(iv.id).questions.find((x) => x.id === q.id).pictures.length, 1);
  assert.equal(ivs.get(iv.id).questions.length, before.length);
  // An answer kept after Remove picture stays when Undo puts the picture back.
  const old2 = ivs.snapshot(iv.id, new Set([q.id]));
  ivs.removePicture(iv.id, q.id, 'bbbbbbbbbbbbbbbb.png');
  ivs.get(iv.id).questions.find((x) => x.id === q.id).answer = { approved: true, full: 'Kept since.' }; ivs.save();
  ivs.restoreQuestions(iv.id, old2);
  const back = ivs.get(iv.id).questions.find((x) => x.id === q.id);
  assert.equal(back.pictures.length, 1, 'picture back');
  assert.equal(back.answer.full, 'Kept since.', 'the kept answer stays');
});

test('a practiced picture question keeps its own follow-ups when the picture questions are removed', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-vision-'));
  const ivs = new Interviews(dir);
  const iv = ivs.upsertInterview({ company: 'ASP', stage: 'final' });
  ivs.addQuestions(iv.id, ['Tell me about your board'], 'mine');
  const q = ivs.get(iv.id).questions[0];
  ivs.addPicture(iv.id, q.id, 'cccccccccccccccc.png');
  ivs.addPictureQuestions(iv.id, q.id, 'cccccccccccccccc.png', [{ q: 'What does U3 do?', answer: 'Motor driver.' }, { q: 'Why two pours?', answer: 'Noise.' }]);
  const kids = ivs.get(iv.id).questions.filter((x) => x.parentId === q.id);
  // a follow-up under the practiced one
  ivs.get(iv.id).questions.push({ ...JSON.parse(JSON.stringify(kids[0])), id: 'kidfu', parentId: kids[0].id, source: 'mine', pictures: [], text: 'And then?' });
  kids[0].attempts = [{ at: 'x' }]; ivs.save();
  const ids = ivs.pictureQuestionIds(iv.id, 'cccccccccccccccc.png');
  assert.ok(!ids.has('kidfu'), 'its follow-up stays');
  assert.ok(!ids.has(kids[0].id) && !ids.has(q.id), 'it and the question above it stay');
  assert.ok(ids.has(kids[1].id), 'the unpracticed one goes');
  const gone = ivs.removePictureQuestions(iv.id, 'cccccccccccccccc.png');
  assert.equal(gone.length, 1);
});

test('screen help keeps the prep in the cached system part', () => {
  const v = require('../src/main/vision.js');
  const p = v.screenParts('My board has a 3.3 V test point.', 'What does this do?');
  assert.ok(p.system.includes('My board has a 3.3 V test point.'));
  assert.ok(p.prompt.includes('What does this do?'));
  assert.ok(!p.prompt.includes('My board has'));
});

test('screen answers are words she says, in her voice, not notes to her', () => {
  const v = require('../src/main/vision.js');
  assert.match(v.SCREEN_SYSTEM, /first person/);
  assert.match(v.SCREEN_SYSTEM, /never mention a screenshot/);
  assert.match(v.SCREEN_SYSTEM, /\[check\]/);
});

test('the main process loads the picture helpers it uses', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/main/main.js'), 'utf8');
  assert.match(src, /const vision = require\('\.\/vision'\)/);
});

test('the Screen help key works only during a call, so it never takes Ctrl+Alt+1 from Word the rest of the time', () => {
  const Module = require('module');
  const registered = new Set();
  const fake = { globalShortcut: { register: (a) => { registered.add(a); return true; }, unregister: (a) => registered.delete(a), unregisterAll: () => registered.clear() } };
  const load = Module._load;
  Module._load = function (req, ...rest) { return req === 'electron' ? fake : load.call(this, req, ...rest); };
  process.env.KINDPREP_NO_HOOK = '1';
  let triggers;
  try { delete require.cache[require.resolve('../src/main/triggers')]; triggers = require('../src/main/triggers'); } finally { Module._load = load; }
  const h = { onTrigger() {}, onPanic() {}, onExpand() {}, onScreen() {}, onNextMatch() {}, onStatus() {} };
  const settings = { triggerAccelerator: 'F9', panicAccelerator: 'Ctrl+Shift+H', screenHelp: true, screenAccelerator: 'Ctrl+Alt+1', nextMatchAccelerator: 'Ctrl+Shift+N' };
  triggers.setup(settings, h);
  assert.ok(!registered.has('Ctrl+Alt+1'), 'not outside a call');
  triggers.setCallKeys(true);
  assert.ok(registered.has('Ctrl+Alt+1'), 'on during a call');
  triggers.setup({ ...settings, screenHelp: false }, h); // turned off during the call
  assert.ok(!registered.has('Ctrl+Alt+1'), 'off when Screen help is off');
  triggers.setCallKeys(false);
  triggers.stop();
});

test('More questions tells the AI what was already asked, and saved picture questions sit next to their question', () => {
  const u = vision.diagramUser('notes', '', ['What does U3 do?']);
  assert.match(u, /Already asked/); assert.match(u, /U3/);
  assert.doesNotMatch(vision.diagramUser('notes', ''), /Already asked/);
  assert.doesNotMatch(vision.DIAGRAM_SYSTEM + vision.diagramUser('', 'x'), /\bher\b|\bshe\b/i);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-vision-'));
  const ivs = new Interviews(dir);
  const iv = ivs.upsertInterview({ company: 'ASP', stage: 'final' });
  ivs.addQuestions(iv.id, ['First question', 'Tell me about your board', 'Last question'], 'mine');
  const q = ivs.get(iv.id).questions[1];
  ivs.addPictureQuestions(iv.id, null, 'dddddddddddddddd.png', [{ q: 'What does R7 do?' }, { q: 'Why a 4-layer board?' }], q.id);
  const texts = ivs.get(iv.id).questions.map((x) => x.text);
  assert.deepEqual(texts.slice(1, 4), ['Tell me about your board', 'What does R7 do?', 'Why a 4-layer board?']);
  assert.ok(ivs.get(iv.id).questions.slice(2, 4).every((x) => !x.parentId), 'their own questions, not follow-ups');
  // A second Save about the same picture goes after the first one's questions, so the order stays.
  ivs.addPictureQuestions(iv.id, null, 'dddddddddddddddd.png', [{ q: 'Where is the ground pour?' }], q.id);
  assert.deepEqual(ivs.get(iv.id).questions.map((x) => x.text).slice(1, 6), ['Tell me about your board', 'What does R7 do?', 'Why a 4-layer board?', 'Where is the ground pour?', 'Last question']);
  // Undo for Remove picture adds back the missing picture and keeps one added since.
  ivs.addPicture(iv.id, q.id, 'eeeeeeeeeeeeeeee.png');
  const old = ivs.snapshot(iv.id, new Set([q.id]));
  ivs.removePicture(iv.id, q.id, 'eeeeeeeeeeeeeeee.png');
  ivs.addPicture(iv.id, q.id, 'ffffffffffffffff.png');
  ivs.restoreQuestions(iv.id, old);
  assert.deepEqual(ivs.get(iv.id).questions[1].pictures.map((p) => p.file).sort(), ['eeeeeeeeeeeeeeee.png', 'ffffffffffffffff.png']);
});

test('A used-up Gemini limit says so in plain words', () => {
  // claude.js needs packages these tests don't install: stand-ins are enough for friendlyError.
  const Module = require('module'); const load = Module._load;
  Module._load = function (req, ...rest) { try { return load.call(this, req, ...rest); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND' || req.startsWith('.')) throw e; return function Stub() {}; } };
  let friendlyError; try { ({ friendlyError } = require('../src/main/claude')); } finally { Module._load = load; }
  assert.match(friendlyError(new Error('Gemini error 429: {"error":{"status":"RESOURCE_EXHAUSTED","message":"You exceeded your current quota"}}')), /Gemini limit is used up/);
  assert.match(friendlyError(new Error('Claude error 429: rate limited')), /busy right now/);
});

test('pointsAtScreen: questions about the screen get a screenshot, story questions do not', () => {
  const yes = ['What is this part?', 'What is the function of this part?', 'Walk me through this schematic.', 'What does this do?', "What's this?",
    'Why is that resistor there?', 'What happens if you remove this capacitor?', 'Can you explain this diagram', 'What are these traces for?',
    'Tell me what you see here', 'What is on the screen right now?', 'What does the block on the top left do?', 'Explain this slide',
    'Look at this graph. Why does it dip?', 'What would this little red component do', 'what is this connected to', 'I am sharing my screen, what is this circuit',
    'Why did you pick this op-amp?', 'What does this function return?', 'What is that one there?'];
  const no = ['Tell me about yourself', 'What is your greatest weakness?', 'Why did this project fail?', 'Why do you want to work here?',
    'What is this role about?', 'Why this company?', 'What did you learn from that experience?', 'How did you get that number?',
    'Tell me about a time you led a team', 'What is this internship looking for', 'What would you change about that decision?', '', 'Hi',
    'What was the hardest part of the project?', 'Why did you choose this path?', 'What is your biggest strength', 'How did you get that result?', 'Tell me about that model you built', 'Why did you make that switch to EE?'];
  for (const q of yes) assert.ok(vision.pointsAtScreen(q), `should point at the screen: ${q}`);
  for (const q of no) assert.ok(!vision.pointsAtScreen(q), `should not point at the screen: ${q}`);
});

test('the bridge passes what Diagram practice already asked, and has the 1.0.5 screen calls', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/main/preload.js'), 'utf8');
  assert.match(src, /diagram: \(ivId, image, note, asked\) => ipcRenderer\.invoke\('vision:diagram', ivId, image, note, asked\)/);
  assert.match(src, /saveQuestions: \(ivId, image, questions, parentId, afterId\)/);
  assert.match(src, /screenCall: \(\) => ipcRenderer\.invoke\('vision:screenCall'\)/);
  assert.match(src, /grab: \(\) => ipcRenderer\.invoke\('vision:grab'\)/);
  const btn = fs.readFileSync(path.join(__dirname, '../src/renderer/button.html'), 'utf8');
  assert.match(btn, /id="ask"/); assert.match(btn, /id="scr"/);
});
