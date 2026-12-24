// 0.9.1: follow-ups that answer instantly (ready-made and kept), honest results, natural speech,
// the Follow-up drill's bank links, and asking the question in her own words.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const F = require('../src/main/followup');
const { findPrepared, herRestated } = require('../src/main/prepared');
const { Interviews } = require('../src/main/interviews');
const claude = require('../src/main/claude');
const interviewAI = require('../src/main/interviewAI');

// ---------- detection ----------
const FOLLOW = [
  'What was the result?', 'How did you measure that?', 'What would you do differently?', 'What was the hardest part?', 'What was your role?',
  'Why did you choose that?', 'What did you learn?', 'How did it turn out?', 'Did it work?', 'What were the numbers?', 'So what happened?', "How'd that go?",
  'How did that turn out?', 'What came of it?', 'What was the end result?', 'Were you successful?', 'What was the impact of that?', "How'd it go?", 'And the outcome?',
  'Okay. And what was the result?', 'Interesting, so what was the hardest part?', 'Nice. What did you learn from that?', 'Got it. What was your role in that?',
  'What was the outcome there?', 'So how did the testing go?', 'What were the results?', 'Did that work out?', 'How did things turn out?', 'And the end result?',
  'What was the biggest challenge?', 'Was it a success?', 'What did you end up doing?', 'what came out of that', 'how did it go',
];
const NEW = [
  'Tell me about a time you failed.', 'Tell me about a time you led a team.', 'What is a Halbach array?', 'Why this company?', 'Why do you want this role?',
  'What was the hardest project you worked on?', 'What did you learn in your last internship?', 'What happened when you disagreed with a teammate?',
  'How do you measure success?', 'What was your role at your last internship?', 'What is your biggest weakness?', 'How did you get into engineering?',
  'Why engineering?', 'What was your favorite class?', 'Tell me about a project that you are proud of.', 'What is the hardest part of being an engineer?',
  'Tell me about yourself.', 'Why should we hire you?', 'Where do you see yourself in five years?', 'Walk me through your resume.', 'What is a PID loop?',
];
test('follow-ups: the digging questions and their variants are caught', () => {
  for (const q of FOLLOW) assert.ok(F.isFollowUp(q), `should be a follow-up: ${q}`);
});
test('follow-ups: new questions are never follow-ups', () => {
  for (const q of NEW) assert.equal(F.followUpKind(q), '', `should be a new question: ${q}`);
});
test('follow-ups: never the first question of a call', () => {
  for (const q of ['What was the result?', "How'd that go?", 'So what happened?']) assert.equal(F.followUpKind(q, { hasContext: false }), '', q);
});

// ---------- what a follow-up asks for ----------
test('follow-up intent: same meaning, different words', () => {
  const same = [['result', ['What was the result?', "How'd that go?", 'How did it turn out?', 'Were you successful?', 'What came of it?', 'So what happened?', 'What was the impact of that?', 'Did it work?']],
    ['measure', ['How did you measure that?', 'How did you know it was working?', 'How did you validate it?']],
    ['different', ['What would you do differently?', 'Looking back, would you change anything?', 'If you could do it again, what would you change?']],
    ['hardest', ['What was the hardest part?', 'What was the biggest challenge?', 'What went wrong?']],
    ['role', ['What was your role?', 'Which part did you personally do?', 'Was that your idea?']],
    ['why', ['Why did you choose that?', 'Why steel over aluminum?', 'What made you pick that?']],
    ['learn', ['What did you learn?', 'What was your biggest takeaway?']],
    ['numbers', ['What were the numbers?', 'By how much?']]];
  for (const [intent, list] of same) for (const q of list) assert.equal(F.fuIntent(q), intent, q);
});
const READY = [
  { q: 'What was the result?', a: 'We cut drag by 23 percent. The pod passed the levitation test.' },
  { q: 'How did you measure that?', a: 'I compared the Ansys Maxwell force numbers with a load cell on the bench.' },
  { q: 'What would you do differently?', a: 'I would test the mount earlier. We found the crack late.' },
  { q: 'What was the hardest part?', a: 'Getting the magnets to sit flat. The epoxy kept shifting.' },
  { q: 'Why did you choose a Halbach array?', a: 'It puts the field on one side, so we got more lift for the weight.' },
  { q: 'What did you learn?', a: 'To check the simulation against a real test early.' },
];
test('ready-made follow-ups: the closest one is picked by meaning', () => {
  const pick = (heard) => F.pickFollowUp(READY, heard)?.item.q || null;
  assert.equal(pick("How'd that go?"), 'What was the result?');
  assert.equal(pick('So, how did it turn out?'), 'What was the result?');
  assert.equal(pick('And the outcome?'), 'What was the result?');
  assert.equal(pick('How did you know it worked?'), 'How did you measure that?');
  assert.equal(pick('If you did it again, what would you change?'), 'What would you do differently?');
  assert.equal(pick('What was the toughest part?'), 'What was the hardest part?');
  assert.equal(pick('Why that approach?'), 'Why did you choose a Halbach array?');
  assert.equal(pick('Biggest takeaway?'), 'What did you learn?');
  assert.equal(pick('What were the numbers?'), 'What was the result?'); // close enough when nothing fits better
});
test('ready-made follow-ups: none fits, so the AI answers instead', () => {
  assert.equal(F.pickFollowUp(READY, 'How did the team react?'), null);
  assert.equal(F.pickFollowUp(READY, 'How long did that take?'), null);
  assert.equal(F.pickFollowUp([], 'What was the result?'), null);
  assert.equal(F.pickFollowUp([{ q: 'What was your role?', a: 'I led the magnet group.' }], 'What was the result?'), null);
  assert.equal(F.pickFollowUp([null, { q: '', a: 'x' }, { q: 'What was the result?' }], 'What was the result?'), null); // broken items are skipped
});

// ---------- reading the AI's reply ----------
test('ready-made follow-ups: the Q and A reply is read defensively', () => {
  const plain = 'Q: What was the result?\nA: We cut drag by 23 percent.\n\nQ: How did you measure that?\nA: With a load cell.\nIt matched the sim.\n\nQ: What was your role?\nA:';
  const r = claude.parseFollowUps(plain);
  assert.deepEqual(r.map((x) => x.q), ['What was the result?', 'How did you measure that?']);
  assert.equal(r[1].a, 'With a load cell. It matched the sim.');
  const md = '1. **Q:** What was the hardest part?\n**A:** The epoxy kept shifting.\n2) Question: Why steel?\nAnswer: It was cheaper.';
  assert.deepEqual(claude.parseFollowUps(md).map((x) => x.q), ['What was the hardest part?', 'Why steel?']);
  const json = JSON.stringify([{ question: 'What did you learn?', answer: 'To test early, always.' }, { q: 'x', a: 'too short q' }]);
  assert.deepEqual(claude.parseFollowUps(json), [{ q: 'What did you learn?', a: 'To test early, always.' }]);
  assert.deepEqual(claude.parseFollowUps('```json\n{"followUps":[{"q":"What was the result?","a":"It worked well in the end."}]}\n```').length, 1);
  for (const junk of ['', '{}', 'Sorry, I cannot help.', '{"broken": ', null, undefined, 42]) assert.deepEqual(claude.parseFollowUps(junk), [], String(junk));
  const many = Array.from({ length: 10 }, (_, i) => `Q: Follow-up number ${i}?\nA: Answer number ${i} here.`).join('\n\n');
  assert.equal(claude.parseFollowUps(many).length, 6);
  assert.equal(claude.parseFollowUps('Q: What was the result?\nA: One.\nQ: what was the result?\nA: Two two two.').length, 1); // no repeats
});

// ---------- honest results and natural speech in the prompts ----------
test('follow-up prompt: honest results, short, direct answer first', () => {
  const [u] = claude.userTurn([], 'THEM: What was the result?', claude.FOLLOWUP_TASK, '', { lastAnswer: 'I designed the magnets.', herLines: 'we built it', question: 'What was the result?' });
  assert.match(u.content, /ONLY from ME's fact sheet, notes, saved answers/);
  assert.match(u.content, /\[check\]/);
  assert.match(u.content, /what ME would measure to know, or what ME learned/);
  assert.match(u.content, /Never invent a project/);
  assert.match(u.content, /2 or 3 short spoken sentences/);
  assert.match(u.content, /the result first/);
  assert.match(u.content, /THE FOLLOW-UP: What was the result\?/);
  assert.match(claude.prepTask(), /Never invent/);
  assert.match(claude.prepTask(), /^Q: /m);
});
test('voice rules: natural speech, no STAR labels, varied openers, and her own rules stay', () => {
  const v = claude.voiceRules({ field: 'engineering student', voicePhrases: 'I resonate with, I love' });
  assert.match(v, /"Yeah, so\.\.\."/); assert.match(v, /"Good question, so\.\.\."/);
  assert.match(v, /Never use the same opening as an earlier answer in this call/);
  assert.match(v, /Never say the STAR labels out loud/); assert.match(v, /"Situation", "Task", "Action" or "Result"/);
  assert.match(v, /one concrete detail/i); assert.match(v, /No perfect list-like structure/);
  // A new person: no field and no phrases are assumed.
  const blank = claude.voiceRules({}); assert.doesNotMatch(blank, /student|engineer|resonate/); assert.match(v, /curious engineering student talking/);
  // Her existing preferences are still there.
  assert.match(v, /I resonate with/); assert.match(v, /Never use: leverage, delve/); assert.match(v, /No dashes, no semicolons/);
  const sys = claude.systemBlocks({ factSheet: 'x' })[0].text;
  assert.match(sys, /use it word for word/); assert.match(sys, /SOUND LIKE REAL SPEECH/);
});
test('openers: earlier openings go into the prompt so the next answer starts differently', () => {
  assert.equal(claude.openerOf('Yeah, so on SolarXite I built...'), 'Yeah, so on');
  const [u] = claude.userTurn([], 'THEM: Why SpaceX?', 'TASK', '', null, ['Yeah, so on', 'Good question, so']);
  assert.match(u.content, /start this one differently/); assert.match(u.content, /"Yeah, so on\.\.\."/);
  assert.doesNotMatch(claude.userTurn([], 'THEM: Why SpaceX?', 'TASK')[0].content, /start this one differently/);
});
test('a follow-up is one short stream with the follow-up task (no headline)', async () => {
  const providers = require('../src/main/providers');
  const orig = providers.stream; const seen = [];
  providers.stream = async (o) => { seen.push(o); o.onText && o.onText('We cut drag by 23 percent.'); return { text: 'We cut drag by 23 percent.', usd: 0 }; };
  try {
    const r = claude.answer({ keys: { claude: 'k' }, settings: { fastModel: 'claude-haiku-5-5', smartModel: 'claude-sonnet-5-5', hideHeadline: false },
      transcript: 'THEM: What was the result?', onHead: () => {}, onBody: () => {}, followUp: { lastAnswer: 'I built magnets.', question: 'What was the result?' } });
    await Promise.all([r.head, r.body]);
    assert.equal(seen.length, 1); assert.match(seen[0].user, /2 or 3 short spoken sentences, about 25 to 60 words/);
    seen.length = 0;
    const items = await claude.prepFollowUps({ keys: { claude: 'k' }, settings: { fastModel: 'claude-haiku-5-5' }, question: 'Tell me about a team.', answerText: 'I led the magnet group.' });
    assert.equal(seen[0].model, 'claude-haiku-5-5'); assert.ok(seen[0].maxTokens <= 800, 'low max tokens');
    assert.deepEqual(items, []); // the reply had no Q and A pairs: nothing, and no error
  } finally { providers.stream = orig; }
});

// ---------- asking in her own words ----------
const T = (...l) => l.map(([speaker, text]) => ({ speaker, text }));
test('ask in your own words: her restated question after their line is used, cue words removed', () => {
  const cases = [
    ["So you're asking what the hardest part was?", 'what the hardest part was?'],
    ["The question is how I'd test a motor driver", "how I'd test a motor driver"],
    ['What was the hardest part of the project?', 'What was the hardest part of the project?'],
    ['Just to make sure I understand, you are asking how I measured drag?', 'how I measured drag?'],
    ['If I understand correctly, you want to know why I picked steel?', 'why I picked steel?'],
    ['You mean how long the test took?', 'how long the test took?'],
    ['Okay. So the question was why I chose Halbach arrays.', 'why I chose Halbach arrays.'],
  ];
  for (const [said, q] of cases) {
    const r = herRestated(T(['them', 'mumble mumble'], ['me', said]));
    assert.ok(r, said); assert.equal(r.text, q, said);
  }
});
test('ask in your own words: her answer, small talk, or asking them to repeat never counts', () => {
  for (const said of ['So what I did was rebuild the mount.', 'Yeah so on SolarXite we built a pod, right?', 'Um, let me think.',
    'Great question. How I approached it was by testing first.', 'Sorry, what do you mean?', 'Can you repeat the question?', 'Does that make sense?', 'Is that okay?']) {
    assert.equal(herRestated(T(['them', 'What was the hardest part?'], ['me', said])), null, said);
  }
  assert.equal(herRestated(T(['me', "So you're asking what the result was?"], ['them', 'Yes.'])), null); // their line came after hers
  const now = Date.now();
  assert.equal(herRestated([{ speaker: 'them', text: 'x', end: now - 50000 }, { speaker: 'me', text: 'What was the hardest part of it?', end: now - 40000 }], { now }), null); // too old
  // Reading the answer on screen out loud is not a question of hers.
  const shown = 'How did I measure it? I compared the Maxwell numbers with a load cell on the bench every week.';
  assert.equal(herRestated(T(['them', 'x'], ['me', 'How did I measure it? I compared the Maxwell numbers with a load cell on the bench.']), { lastAnswer: shown }), null);
});
test('ask in your own words: saved-answer matching uses her words; their question wins once she is answering', () => {
  const match = (t) => (/hardest part/i.test(t) ? { id: 'hard' } : /weakness/i.test(t) ? { id: 'weak' } : /motor driver/i.test(t) ? { id: 'motor' } : null);
  let r = findPrepared({ turns: T(['them', 'what is your weakness'], ['me', "So you're asking what the hardest part was?"]), source: 'manual', match });
  assert.equal(r.prepared.id, 'hard'); assert.equal(r.from, 'me'); assert.equal(r.restated, true); assert.equal(r.heard, 'what the hardest part was?');
  r = findPrepared({ turns: T(['them', 'mumble'], ['me', "The question is how I'd test a motor driver"]), source: 'button', match });
  assert.equal(r.prepared.id, 'motor');
  r = findPrepared({ turns: T(['them', 'What is your greatest weakness?'], ['me', 'So what I did was work on the hardest part first.']), source: 'manual', match });
  assert.equal(r.prepared.id, 'weak'); assert.equal(r.from, 'them');
  // Her restated question with no saved answer: nothing saved (the AI answers her words), never their older question.
  r = findPrepared({ turns: T(['them', 'What is your greatest weakness?'], ['me', 'You mean why I picked steel?']), source: 'manual', match });
  assert.equal(r, null);
  // Hands-free on their line is unchanged.
  r = findPrepared({ turns: T(['them', 'What is your greatest weakness?']), source: 'auto', match });
  assert.equal(r.prepared.id, 'weak');
});
test('ask in your own words: a restated follow-up counts as a follow-up', () => {
  for (const s of ['what the hardest part was?', 'how I measured that', 'why I chose steel', 'what the result was', 'how it went', 'what I learned from it'])
    assert.ok(F.followUpKindOfHers(s), s);
  for (const s of ['why I want to work at SpaceX', 'what my biggest weakness is', "how I'd test a motor driver", 'what is a Halbach array'])
    assert.equal(F.followUpKindOfHers(s), '', s);
  assert.equal(F.followUpKindOfHers('what the result was', { hasContext: false }), '');
  assert.equal(F.fromHer('what the hardest part was?'), 'what was the hardest part');
});

// ---------- kept follow-ups in her bank (the Follow-up drill) ----------
const ivDir = (data) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-fu-')); if (data) fs.writeFileSync(path.join(d, 'interviews.json'), JSON.stringify(data)); return d; };
const K = (id, text, full) => ({ id, text, type: 'behavioral', source: 'mine', attempts: [], answer: { approved: true, cues: ['x'], full } });
test('kept follow-ups: linked to their question, used for that question only, never as a general match', () => {
  const dir = ivDir({ interviews: [{ id: 'asp', company: 'ASP', questions: [K('q5', 'Tell me about a time you worked on a team.', 'On SolarXite our team of twelve shipped the pod.'),
    K('q6', 'Tell me about a time you failed.', 'Our first mount cracked.'), { id: 'q7', text: 'Describe a project you are proud of.', type: 'project', source: 'ai', attempts: [] }] }] });
  const iv = new Interviews(dir);
  const k = iv.keepFollowUp('asp', 'q5', 'What was the result?', { cues: ['Shipped'], full: 'We shipped the pod on time and it levitated at the competition.' });
  assert.ok(k && k.parentId === 'q5' && k.source === 'followup' && k.answer.approved);
  // Keeping again updates it (no second copy); the same words for another question are a separate follow-up.
  iv.keepFollowUp('asp', 'q5', 'What was the result?', { full: 'We shipped it on time.' });
  iv.keepFollowUp('asp', 'q6', 'What was the result?', { full: 'I redesigned the mount and it held.' });
  iv.keepFollowUp('asp', 'q7', 'What did you learn?', { full: 'Test early.' }); // a question with no kept answer of its own
  assert.equal(iv.get('asp').questions.filter((q) => q.parentId === 'q5').length, 1);
  assert.equal(iv.followUpsOf('q5')[0].answer.full, 'We shipped it on time.');
  assert.equal(iv.followUpFor('q5', "How'd that go?", F.pickFollowUp).answer.full, 'We shipped it on time.');
  assert.equal(iv.followUpFor('q6', 'How did it turn out?', F.pickFollowUp).answer.full, 'I redesigned the mount and it held.');
  assert.equal(iv.followUpFor('q5', 'What would you do differently?', F.pickFollowUp), null);
  assert.equal(iv.followUpFor('', 'What was the result?', F.pickFollowUp), null);
  // Never shown as a general saved answer for a bare "What was the result?".
  assert.equal(iv.matchAnswer('What was the result?'), null);
  assert.ok(iv.matchCandidates('What was the result?', 3).every((c) => !c.question.parentId));
  // Which saved question an AI-answered question is, so its kept follow-ups can show.
  assert.equal(iv.parentFor('Describe a project that you are really proud of.'), 'q7');
  assert.equal(iv.parentFor('What is a Halbach array?'), '');
  // Bad input: nothing kept.
  assert.equal(iv.keepFollowUp('asp', 'nope', 'What was the result?', { full: 'x' }), null);
  assert.equal(iv.keepFollowUp('asp', 'q5', 'What was the result?', { full: '  ' }), null);
  // Saved and loaded again: the link stays.
  const again = new Interviews(dir);
  assert.equal(again.followUpsOf('q5').length, 1); assert.equal(again.followUpsOf('q6').length, 1);
});
test('kept follow-ups: an old file without the new field loads and works the same (migration safe)', () => {
  const dir = ivDir({ interviews: [{ id: 'asp', company: 'ASP', questions: [K('q5', 'Tell me about a time you worked on a team.', 'Team of twelve.'),
    { id: 'f1', text: 'What was the result?', type: 'general', source: 'followup', attempts: [], answer: { approved: true, cues: [], full: 'An old follow-up kept as a plain question.' } }] }] });
  const before = fs.readFileSync(path.join(dir, 'interviews.json'), 'utf8');
  const iv = new Interviews(dir);
  assert.equal(iv.matchAnswer('What was the result?').answer.full, 'An old follow-up kept as a plain question.'); // old behavior kept
  assert.deepEqual(iv.followUpsOf('q5'), []);
  assert.equal(fs.readFileSync(path.join(dir, 'interviews.json'), 'utf8'), before); // loading changes nothing on disk
  // Tech and resume roast sets work too.
  const [tq] = iv.addQuestions('tech', ['How does a buck converter work?'], 'tech');
  assert.ok(iv.keepFollowUp('tech', tq.id, 'Why that switching frequency?', { full: 'Smaller inductor, but more switching loss.' }));
  assert.equal(iv.followUpFor(tq.id, 'Why did you pick that frequency?', F.pickFollowUp).answer.full, 'Smaller inductor, but more switching loss.');
});

// ---------- settings ----------
test('settings: Get follow-up answers ready is on by default, the drill is off, and saved values win', () => {
  const store = require('../src/main/store');
  assert.equal(store.DEFAULTS.prepFollowUps, true); assert.equal(store.DEFAULTS.followUpDrill, false);
  const merged = { ...store.DEFAULTS, ...{ prepFollowUps: false, followUpDrill: true } }; // getSettings: saved values over defaults
  assert.equal(merged.prepFollowUps, false); assert.equal(merged.followUpDrill, true);
});

// ---------- the Follow-up drill ----------
test('drill: follow-ups rotate result, why, what she would change, and work with no AI', () => {
  assert.equal(interviewAI.drillFallback(0), 'What was the result?');
  assert.equal(interviewAI.drillFallback(1), 'Why did you choose that approach?');
  assert.equal(interviewAI.drillFallback(2), 'What would you do differently next time?');
  assert.match(interviewAI.drillTip('What was the result?', 'So basically the situation was that we had a team and then we built a thing over the year'), /result in your first sentence/);
  assert.match(interviewAI.drillTip('What was the result?', 'We cut drag by 23 percent, and the pod passed the test.'), /Good/);
  assert.match(interviewAI.drillTip('Why?', 'word '.repeat(120)), /long/);
  assert.equal(interviewAI.drillTip('Why?', 'no'), '');
});
test('drill: the AI is asked for one follow-up about her answer, with the focus for this turn', async () => {
  const providers = require('../src/main/providers');
  const orig = providers.stream; let user = '';
  providers.stream = async (o) => { user = o.user; return { text: '{"followUp":"How did you know the drag went down?"}', usd: 0 }; };
  try {
    const r = await interviewAI.drillFollowUp({ keys: { groq: 'k' }, models: ['llama-3.3-70b-versatile'], settings: { factSheet: 'facts' }, interview: { company: 'ASP' },
      question: { text: 'Tell me about a project.' }, said: 'I built magnets.', history: [{ q: 'What was the result?', a: 'Drag went down.' }], n: 1 });
    assert.equal(r.followUp, 'How did you know the drag went down?');
    assert.match(user, /why ME made a choice/); assert.match(user, /Do not repeat a follow-up already asked/); assert.match(user, /Drag went down/);
    providers.stream = async () => ({ text: '{"followUp":""}', usd: 0 });
    assert.equal((await interviewAI.drillFollowUp({ keys: {}, models: ['m'], settings: {}, question: { text: 'Q' }, said: '', n: 2 })).followUp, 'What would you do differently next time?');
  } finally { providers.stream = orig; }
});
