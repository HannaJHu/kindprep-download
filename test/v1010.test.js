// 1.0.10: About me bank, editing questions, length and math asks, earlier-in-the-call recall.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Interviews, GENERAL_ID } = require('../src/main/interviews');
const asks = require('../src/main/asks');
const { earlierLines } = require('../src/main/repeat');

const tmp = () => new Interviews(fs.mkdtempSync(path.join(os.tmpdir(), 'kp1010-')));
const kept = (full) => ({ full, cues: [], approved: true, at: new Date().toISOString() });
function setup() {
  const I = tmp();
  const asp = I.upsertInterview({ company: 'ASP Atlas Surgical Products', role: 'EE intern', stage: 'final' });
  const sx = I.upsertInterview({ company: 'SpaceX', role: 'Avionics intern', stage: 'recruiter' });
  const add = (iv, text, full) => { I.addQuestions(iv.id, [text], 'test'); const q = I.get(iv.id).questions.find((x) => x.text === text); I.keepAnswer(iv.id, q.id, kept(full)); return q; };
  add(asp, 'Tell me about yourself', 'ASP intro answer');
  add(asp, 'Why do you want to work at ASP?', 'Why ASP answer');
  add(asp, 'Tell me about a time you failed', 'Failure story answer');
  add(asp, 'How does the INA240 current sense amplifier work?', 'INA240 answer');
  add(sx, 'Why SpaceX?', 'Why SpaceX answer');
  return { I, asp, sx };
}

test('suggestGeneral keeps company questions in their interview', () => {
  const { I, asp } = setup();
  const ids = I.suggestGeneral(asp.id); const texts = I.get(asp.id).questions.filter((q) => ids.includes(q.id)).map((q) => q.text);
  assert.ok(texts.includes('Tell me about yourself'));
  assert.ok(texts.includes('Tell me about a time you failed'));
  assert.ok(texts.includes('How does the INA240 current sense amplifier work?'));
  assert.ok(!texts.includes('Why do you want to work at ASP?'));
});

test('moved questions answer in every interview, and Why ASP never leaks to SpaceX', () => {
  const { I, asp, sx } = setup();
  const r = I.moveToGeneral(asp.id, I.suggestGeneral(asp.id));
  assert.equal(r.moved, 3);
  assert.ok(I.get(GENERAL_ID).general);
  assert.equal(I.get(asp.id).questions.length, 1); // only Why ASP stays
  I.choose(sx.id, 'real');
  assert.equal(I.matchAnswer('Tell me about yourself').answer.full, 'ASP intro answer');
  assert.equal(I.matchAnswer('Can you tell me about a time you failed?').answer.full, 'Failure story answer');
  assert.equal(I.matchAnswer('Why SpaceX?').answer.full, 'Why SpaceX answer');
  const m = I.matchAnswer('Why do you want to work at ASP?');
  assert.ok(!m || m.answer.full !== 'Why ASP answer');
});

test("this interview's own answer beats the About me bank", () => {
  const { I, asp, sx } = setup();
  I.moveToGeneral(asp.id, I.suggestGeneral(asp.id));
  I.addQuestions(sx.id, ['Tell me about yourself'], 'test');
  const q = I.get(sx.id).questions.find((x) => x.text === 'Tell me about yourself');
  I.keepAnswer(sx.id, q.id, kept('SpaceX intro answer'));
  I.choose(sx.id, 'real');
  assert.equal(I.matchAnswer('Tell me about yourself').answer.full, 'SpaceX intro answer');
});

test('moving the same question twice keeps one copy and the older answer in history', () => {
  const { I, asp, sx } = setup();
  I.moveToGeneral(asp.id, I.suggestGeneral(asp.id));
  I.addQuestions(sx.id, ['Tell me about yourself'], 'test');
  const q = I.get(sx.id).questions.find((x) => x.text === 'Tell me about yourself');
  I.keepAnswer(sx.id, q.id, { ...kept('Newer intro'), at: new Date(Date.now() + 60000).toISOString() });
  const r = I.moveToGeneral(sx.id, [q.id]);
  assert.equal(r.merged, 1);
  const g = I.get(GENERAL_ID).questions.filter((x) => x.text === 'Tell me about yourself');
  assert.equal(g.length, 1);
  assert.equal(g[0].answer.full, 'Newer intro');
  assert.ok(g[0].history.some((h) => h.full === 'ASP intro answer'));
});

test('the About me bank is never a call pick and is not a company', () => {
  const { I } = setup();
  I.ensureGeneral();
  I.choose(GENERAL_ID, 'real');
  assert.equal(I.bankId(), '');
  assert.ok(!I.matchCtx().keys.includes('about'));
});

test('a call pick keeps its round', () => {
  const { I, asp } = setup();
  I.choose(asp.id, 'practice', 'recruiter');
  assert.deepEqual(I.pick(), { ivId: asp.id, kind: 'practice', stage: 'recruiter' });
  I.choose(asp.id, 'real', 'nonsense');
  assert.deepEqual(I.pick(), { ivId: asp.id, kind: 'real' });
});

test('editQuestion changes the words, keeps the answer, and the new words match', () => {
  const { I, asp } = setup();
  const q = I.get(asp.id).questions.find((x) => x.text.startsWith('How does the INA240'));
  I.editQuestion(asp.id, q.id, 'Walk me through your current sensing circuit');
  const q2 = I.question(asp.id, q.id);
  assert.equal(q2.answer.full, 'INA240 answer');
  assert.equal(q2.history[0].question, 'How does the INA240 current sense amplifier work?');
  I.choose(asp.id, 'real');
  assert.equal(I.matchAnswer('Walk me through your current sensing circuit').answer.full, 'INA240 answer');
  assert.equal(I.editQuestion(asp.id, q.id, '   '), null);
});

test('length asks are read from what they said', () => {
  assert.deepEqual(asks.lengthAsk('Explain to me in 2 sentences what your lab on a chip project was about'), { sentences: 2 });
  assert.equal(asks.lengthAsk('In two sentences, what is a Halbach array?').sentences, 2);
  assert.ok(asks.lengthAsk('Briefly, why did you pick that sensor?'));
  assert.equal(asks.lengthAsk('Tell me about your lab on a chip project'), null);
});

test('calculation questions are spotted, plain questions are not', () => {
  assert.ok(asks.isCalc('With 7 amps through a 3 milliohm shunt and a gain of 50, what voltage would you expect at the ADC?'));
  assert.ok(asks.isCalc('How much heat does 20 amps through 0.1 ohms make?'));
  assert.ok(!asks.isCalc('What did you learn from that project?'));
  assert.ok(!asks.isCalc('Tell me about the 3 projects on your resume'));
});

test('earlierLines finds what she said long ago when they point back', () => {
  const now = 3600000;
  const tr = [
    { speaker: 'me', text: 'On SolarXite I modeled the Halbach array in Ansys Maxwell and ran seventy eight simulations.', end: now - 40 * 60000 },
    { speaker: 'them', text: 'Nice. What tools do you use for PCB layout?', end: now - 39 * 60000 },
    { speaker: 'me', text: 'Mostly KiCad and some Altium.', end: now - 38 * 60000 },
    { speaker: 'me', text: 'Something recent.', end: now - 60000 },
  ];
  const r = earlierLines(tr, 'Earlier you mentioned the Halbach simulations, can you add on to that?', now);
  assert.equal(r.length, 1);
  assert.match(r[0].text, /seventy eight simulations/);
  assert.deepEqual(earlierLines(tr, 'What is your favorite color?', now), []);
  assert.deepEqual(earlierLines([], 'earlier you said', now), []);
});

test('autoTerms finds her technical terms, not ordinary words', () => {
  const W = require('../src/main/mywords');
  const t = W.autoTerms('I built the INA240 current sense on our STM32 board in KiCad. We modeled the Halbach array in Ansys Maxwell with PyAEDT. The PCB uses a TVS diode. The team met on Monday.');
  for (const w of ['INA240', 'STM32', 'KiCad', 'PyAEDT', 'PCB', 'TVS', 'Halbach', 'Ansys', 'Maxwell']) assert.ok(t.includes(w), w);
  for (const w of ['The', 'Monday', 'We', 'I']) assert.ok(!t.includes(w), w);
});
