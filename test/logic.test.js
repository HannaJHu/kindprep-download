const test = require('node:test');
const assert = require('node:assert');
const { isQuestion } = require('../src/main/question');
const { WordCounter } = require('../src/main/words');
const { Turns, similar } = require('../src/main/turns');

test('question detection', () => {
  assert.equal(isQuestion('What is the price of your device?'), 'yes');
  assert.equal(isQuestion('Okay great. How long does shipping take'), 'yes');
  assert.equal(isQuestion('Tell me about a time you led a team.'), 'yes');
  assert.equal(isQuestion('Great, thanks. So tell me about yourself.'), 'yes');
  assert.equal(isQuestion("I was wondering, I'm curious about your project, the motor one."), 'maybe');
  assert.equal(isQuestion('That sounds good to me.'), 'no');
  assert.equal(isQuestion('Okay'), 'no');
});

test('filler and repeated words', () => {
  const c = new WordCounter(['um', 'like', 'you know']);
  c.add('Um, so the device is, like, really light. You know, like super light. Um light light.');
  const s = c.snapshot();
  assert.equal(s.filler.um, 2);
  assert.equal(s.filler.like, 2);
  assert.equal(s.filler['you know'], 1);
  assert.deepEqual(s.repeated[0], ['light', 4]);
});

test('turns join segments and drop echo', () => {
  const got = [];
  const t = new Turns((turn) => got.push(turn));
  t.segment({ speaker: 'them', text: 'What is the price', isFinal: true });
  t.segment({ speaker: 'them', text: 'of your device?', isFinal: true, endOfTurn: true });
  assert.equal(got[0].text, 'What is the price of your device?');
  // Mic hears the speaker playing the same words: dropped.
  assert.deepEqual(t.segment({ speaker: 'me', text: 'what is the price of your device', isFinal: true }), { echo: true });
  t.segment({ speaker: 'me', text: 'It costs 299 dollars.', isFinal: true, endOfTurn: true });
  assert.equal(got[1].speaker, 'me');
  assert.match(t.recent(), /THEM: What is the price/);
  assert.ok(similar('a b c', 'x y z') === 0);
});

test('tap before the pause still includes the question, without repeating it later', () => {
  const got = [];
  const t = new Turns((turn) => got.push(turn));
  t.segment({ speaker: 'them', text: 'What was the hardest part of your test stand', interim: true });
  assert.match(t.recent(), /THEM: What was the hardest part of your test stand/);
  const turn = t.flush('them');
  assert.equal(turn.text, 'What was the hardest part of your test stand');
  // The engine sends the final version a moment later. It must not become a second turn.
  assert.deepEqual(t.segment({ speaker: 'them', text: 'What was the hardest part of your test stand?', isFinal: true, endOfTurn: true }), { dup: true });
  assert.equal(got.length, 1);
});

test('0.8.9: echo lines are dropped even when a few words were heard differently; her answer that reuses their words is kept', () => {
  const { Turns, echoShare } = require('../src/main/turns');
  const t = new Turns(() => {});
  t.segment({ speaker: 'them', text: 'Can you walk me through the SolarXite levitation magnets you designed last year?', isFinal: true, endOfTurn: true });
  // The mic heard their words through the laptop speakers, a little differently
  assert.deepEqual(t.segment({ speaker: 'me', text: 'can you walk me through the solar excite levitation magnet you design last year', isFinal: true }), { echo: true });
  assert.deepEqual(t.segment({ speaker: 'me', text: 'walk me through the levitation magnets you designed', isFinal: true }), { echo: true });
  // Her own answer, using some of their words, is kept
  assert.deepEqual(t.segment({ speaker: 'me', text: 'Sure, so the levitation magnets were a Halbach array I designed in Ansys.', isFinal: true }), {});
  t.segment({ speaker: 'them', text: 'What is your greatest weakness?', isFinal: true, endOfTurn: true });
  assert.deepEqual(t.segment({ speaker: 'me', text: 'My greatest weakness is that I over prepare.', isFinal: true }), {});
  assert.ok(echoShare('my greatest weakness is', 'what is your greatest weakness') < 0.75);
  // 1.0.10: on laptop speakers, a short line that is exactly their last words is echo too ("At the ADC?" in her ASP call)
  t.segment({ speaker: 'them', text: 'Would you be interested in that?', isFinal: true, endOfTurn: true });
  assert.deepEqual(t.segment({ speaker: 'me', text: 'interested in that', isFinal: true }), { echo: true });
  // ... but 1 or 2 words ("Yes", "Okay sure") are always kept
  assert.deepEqual(t.segment({ speaker: 'me', text: 'in that', isFinal: true }), {});
});

test('0.8.9: with headphones (laptop speakers off) her lines are never dropped as echo', () => {
  const { Turns } = require('../src/main/turns');
  const t = new Turns(() => {}, { textEcho: false });
  t.segment({ speaker: 'them', text: 'Tell me about a time you worked on a team project.', isFinal: true, endOfTurn: true });
  assert.deepEqual(t.segment({ speaker: 'me', text: 'Okay a time I worked on a team project', isFinal: true }), {});
  t.segment({ speaker: 'them', text: 'What would you say is your biggest weakness?', isFinal: true, endOfTurn: true });
  assert.deepEqual(t.segment({ speaker: 'me', text: 'What would I say is my biggest weakness? Hmm.', isFinal: true }), {});
});

test('1.0.10: an echo line heard on her mic before their line arrives is taken back out', () => {
  const { Turns } = require('../src/main/turns');
  const t = new Turns(() => {});
  t.segment({ speaker: 'me', text: 'and you know electromagnet draws seven amps right so how much voltage can expect', isFinal: true, endOfTurn: true });
  t.segment({ speaker: 'me', text: 'at the ADC', isFinal: true, endOfTurn: true });
  assert.equal(t.transcript.length, 2);
  t.segment({ speaker: 'them', text: 'And you know, electromagnet draws seven amps. Right? So how much voltage you can expect at the ADC?', isFinal: true, endOfTurn: true });
  assert.deepEqual(t.transcript.map((x) => x.speaker), ['them']);
  // Her real answer after it stays
  t.segment({ speaker: 'me', text: 'So the voltage at the ADC is current times resistance times gain, which is about one volt.', isFinal: true, endOfTurn: true });
  assert.equal(t.transcript.length, 2);
});

test('1.0.10: a question said in pieces is read as one question', () => {
  const { Turns } = require('../src/main/turns');
  const t = new Turns(() => {}, { textEcho: false });
  t.segment({ speaker: 'me', text: 'I used an INA240 on each coil for the current sense.', isFinal: true, endOfTurn: true });
  t.segment({ speaker: 'them', text: 'So if your amplifier gain is 50 and you have a three milliohm shunt resistor,', isFinal: true, endOfTurn: true });
  t.segment({ speaker: 'me', text: 'Yeah.', isFinal: true, endOfTurn: true });
  t.segment({ speaker: 'them', text: 'and the electromagnet draws seven amps,', isFinal: true, endOfTurn: true });
  t.segment({ speaker: 'them', text: 'how much voltage can you expect at the ADC?', isFinal: true, endOfTurn: true });
  const q = t.lastQuestion();
  assert.match(q, /gain is 50/); assert.match(q, /seven amps/); assert.match(q, /at the ADC/);
  assert.doesNotMatch(q, /INA240/);
});

test('1.0.10: a full question is not glued to the next full question', () => {
  const { Turns } = require('../src/main/turns');
  const t = new Turns(() => {}); const now = Date.now();
  t.transcript.push({ speaker: 'them', text: 'What does this resistor do?', start: now - 3000, end: now - 2500 });
  t.transcript.push({ speaker: 'them', text: 'Tell me about a project you are proud of.', start: now - 1500, end: now - 500 });
  assert.equal(t.lastQuestion(now), 'Tell me about a project you are proud of.');
  t.transcript.push({ speaker: 'them', text: 'What is the amount of heat drawn?', start: now - 400, end: now - 300 });
  t.transcript.push({ speaker: 'them', text: 'Like, over thirty minutes?', start: now - 200, end: now - 100 });
  assert.equal(t.lastQuestion(now), 'What is the amount of heat drawn? Like, over thirty minutes?');
});

test('1.0.10: a setup line still joins the question after it', () => {
  const { Turns } = require('../src/main/turns');
  const t = new Turns(() => {}); const now = Date.now();
  t.transcript.push({ speaker: 'them', text: 'So we have a 24 volt supply and a 2 ohm coil.', start: now - 3000, end: now - 2500 });
  t.transcript.push({ speaker: 'them', text: 'What current would you expect at startup?', start: now - 1500, end: now - 500 });
  assert.equal(t.lastQuestion(now), 'So we have a 24 volt supply and a 2 ohm coil. What current would you expect at startup?');
});

test('1.0.11: a question said in 5 short pieces keeps its numbers', () => {
  const { Turns } = require('../src/main/turns');
  const t = new Turns(() => {}); const now = Date.now();
  ['The coil is 24 volts.', 'Resistance is 3 ohms.', 'It runs for 30 minutes.', 'It warms up.', 'How much heat is drawn?'].forEach((x, i) => t.transcript.push({ speaker: 'them', text: x, start: now - 9000 + i * 1500, end: now - 8000 + i * 1500 }));
  const q = t.lastQuestion(now); assert.match(q, /24 volts/); assert.match(q, /heat/);
});
