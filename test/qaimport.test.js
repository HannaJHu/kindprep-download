const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseQA, cuesFrom, pasteLooksLikeQA } = require('../src/main/qaimport');
const { Interviews } = require('../src/main/interviews');

const SAMPLE = [
  'ASP Final Round Prep',
  '',
  'Part 1. Questions for anyone',
  '',
  '1. Tell me about yourself. [Q1]',
  '',
  'I study electrical engineering at NSU. I build the levitation board for SolarXite.',
  '',
  'Likely follow-ups',
  '',
  '“Why SolarXite?” (Alex)',
  '',
  'I wanted hands-on hardware work.',
  '',
  '“What was hardest?” (Anyone)',
  '',
  'Getting the board to pass test.',
  '',
  '2. Walk me through a time something went wrong on a hardware project that you were leading',
  'for the team. [Q2]',
  '',
  'The first enclosure gave low readings. I covered the holes and the readings went up.',
  'My steps were',
  '1. Find the cause',
  '2. Fix it',
  '',
  'Question to ask:',
  '“Is the plasma supply in house?”',
  '',
  'Part 2. Questions to ask them',
  '',
  '1. What does a normal day look like?',
  '2. How is the team split?',
  '',
  'Part 3. Plain explainers',
  '',
  '1. What is a capacitor? A part that stores charge.',
  '',
  'Appendix',
  '',
  '1. Is this skipped?',
].join('\n');

test('reads numbered questions, answers and quoted follow-ups', () => {
  const r = parseQA(SAMPLE);
  assert.equal(r.questions.length, 2);
  const [a, b] = r.questions;
  assert.equal(a.text, 'Tell me about yourself.');
  assert.equal(a.ref, 'Q1');
  assert.match(a.answer, /^I study electrical engineering at NSU\./);
  assert.doesNotMatch(a.answer, /Why SolarXite/);
  assert.equal(a.followUps.length, 2);
  assert.deepEqual(a.followUps.map((f) => [f.text, f.who]), [['Why SolarXite?', 'Alex'], ['What was hardest?', 'Anyone']]);
  assert.equal(a.followUps[0].answer, 'I wanted hands-on hardware work.');
  // Wrapped title is joined, and a list inside the answer stays in the answer.
  assert.equal(b.text, 'Walk me through a time something went wrong on a hardware project that you were leading for the team.');
  assert.equal(b.ref, 'Q2');
  assert.match(b.answer, /Find the cause/);
  // A quoted line after "Question to ask:" is not a follow-up.
  assert.equal(b.followUps.length, 0);
  assert.deepEqual(r.askThem, ['What does a normal day look like?', 'How is the team split?']);
  assert.ok(r.skipped.some((s) => /Plain explainers/.test(s)));
  assert.ok(r.skipped.some((s) => /Appendix/.test(s)));
});

test('a stray PDF glyph after a closing quote keeps the follow-up', () => {
  const r = parseQA('1. What is power factor?\n\nIt is real power over apparent power.\n\nLikely follow-ups\n\n“How does it relate to cos ?”φ (Alex)\n\nFor a pure sine wave it equals cos φ.');
  assert.equal(r.questions[0].followUps.length, 1);
  assert.equal(r.questions[0].followUps[0].who, 'Alex');
  assert.match(r.questions[0].followUps[0].text, /cos φ\?$/);
});

test('reads Q and A and markdown heading formats', () => {
  const qa = parseQA('Q: Why this company?\nA: Your work on test tools.\n\nQ: When can you start?\nA: June 2027.');
  assert.deepEqual(qa.questions.map((q) => [q.text, q.answer]), [['Why this company?', 'Your work on test tools.'], ['When can you start?', 'June 2027.']]);
  const md = parseQA('## Part 1. Technical questions for Mateo\n\n### 1. **What is a PCB stackup?**\n\nThe order of copper and core layers.\n\n**Likely follow-ups**\n\n> “Why four layers?” (Mateo)\n\nOne full ground layer.');
  assert.equal(md.questions.length, 1);
  assert.equal(md.questions[0].text, 'What is a PCB stackup?');
  assert.equal(md.questions[0].for, 'Mateo');
  assert.equal(md.questions[0].followUps[0].answer, 'One full ground layer.');
});

test('text with no questions gives nothing', () => {
  const r = parseQA('Just some notes.\nNothing numbered here.');
  assert.equal(r.questions.length, 0);
});

test('cues are short lines from the answer', () => {
  const c = cuesFrom('So I study EE at NSU. And I build boards. I like hardware. I want to learn more. Extra.');
  assert.equal(c.length, 4);
  assert.ok(c.every((x) => x.split(/\s+/).length <= 8));
  assert.ok(!/^so\b/i.test(c[0]));
});

test('import keeps her own answers and is safe to run twice', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-qa-'));
  const ivs = new Interviews(dir);
  const iv = ivs.upsertInterview({ company: 'ASP', stage: 'final' });
  const [mine] = ivs.addQuestions(iv.id, ['Tell me about yourself.'], 'mine');
  ivs.keepAnswer(iv.id, mine.id, { cues: ['My own words'], full: 'My own words.' });
  const parsed = parseQA(SAMPLE);
  const r1 = ivs.importQA(iv.id, parsed);
  const qs = ivs.data.interviews.find((x) => x.id === iv.id).questions;
  const top = qs.filter((q) => !q.parentId);
  assert.equal(top.length, 2); // the same question was not added twice
  const me = top.find((q) => q.id === mine.id);
  assert.equal(me.answer.full, 'My own words.'); // her kept answer stays
  assert.equal(r1.samples, 1); // the file's answer sits next to it as a sample
  assert.equal(r1.questions, 1);
  assert.equal(r1.followUps, 2);
  assert.equal(r1.ask, 2);
  // Follow-ups come right after their question.
  const i = qs.findIndex((q) => q.id === mine.id);
  assert.equal(qs[i + 1].parentId, mine.id);
  assert.equal(qs[i + 1].askedBy, 'Alex');
  assert.equal(qs[i + 1].answer.full, 'I wanted hands-on hardware work.');
  const other = top.find((q) => q.id !== mine.id);
  assert.match(other.answer.full, /first enclosure/);
  // Saved to disk.
  const disk = JSON.parse(fs.readFileSync(path.join(dir, 'interviews.json'), 'utf8'));
  assert.equal(disk.interviews[0].questions.length, qs.length);
  // Running it again adds nothing new.
  const before = qs.length;
  const r2 = ivs.importQA(iv.id, parseQA(SAMPLE));
  assert.equal(ivs.data.interviews.find((x) => x.id === iv.id).questions.length, before);
  assert.equal(r2.questions + r2.followUps + r2.ask, 0);
});

test('a numbered list inside an answer is not a question, and numbering can restart under a heading', () => {
  const r = parseQA('1. Tell me about a failure.\n\nIt broke.\n1. What I checked first\n2. How I fixed it\n3. Why it worked\n\n2. Why ASP?\n\nGreat team.');
  assert.deepEqual(r.questions.map((q) => q.text), ['Tell me about a failure.', 'Why ASP?']);
  assert.match(r.questions[0].answer, /How I fixed it/);
  const md = parseQA('### Behavioral\n\n1. Tell me about a failure.\n\nIt broke.\n\n### Technical\n\n1. What is Ohm law?\n\nV equals IR.');
  assert.deepEqual(md.questions.map((q) => [q.text, q.answer]), [['Tell me about a failure.', 'It broke.'], ['What is Ohm law?', 'V equals IR.']]);
});

test('notes for her eyes only stay out of the answers', () => {
  const r = parseQA('1. What would you work on?\n\nThe reader.\n\nLikely follow-ups\n\n“Why that one?” (Alex)\n\nIt fits my lab work.\n\nOptions list, for you to read, not to say\n\n1. Reader front end.\n2. Dose monitoring.\n\n2. Any questions for us?\n\nYes, a few.');
  assert.equal(r.questions.length, 2);
  assert.equal(r.questions[0].followUps[0].answer, 'It fits my lab work.');
  assert.match(r.questions[0].notes, /^Options list/);
  assert.match(r.questions[0].notes, /Dose monitoring/);
  assert.equal(r.questions[1].text, 'Any questions for us?');
});

test('import never replaces a sample she is working on, and keeps notes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-qa-'));
  const ivs = new Interviews(dir);
  const iv = ivs.upsertInterview({ company: 'ASP', stage: 'final' });
  const [q] = ivs.addQuestions(iv.id, ['What’s your goal this summer?'], 'mine');
  ivs.keepAnswer(iv.id, q.id, { cues: ['Mine'], full: 'Mine.' });
  ivs.saveDraft(iv.id, q.id, { full: 'call words', model: 'What you said in the call' });
  const before = JSON.stringify(ivs.question(iv.id, q.id).draft);
  const r = ivs.importQA(iv.id, { questions: [{ text: "What's your goal this summer?", answer: 'File answer.', notes: 'For you.', followUps: [] }], askThem: [] });
  const all = ivs.data.interviews.find((x) => x.id === iv.id).questions;
  assert.equal(all.length, 1); // curly and straight apostrophes are the same question
  assert.equal(JSON.stringify(ivs.question(iv.id, q.id).draft), before);
  assert.equal(r.samples, 0);
  assert.equal(ivs.question(iv.id, q.id).notes, 'For you.');
});

test('a failed import leaves the interview as it was', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-qa-'));
  const ivs = new Interviews(dir);
  const iv = ivs.upsertInterview({ company: 'ASP', stage: 'final' });
  const bad = { questions: [{ text: 'Why ASP and this team?', answer: 'Good.', followUps: [] }, { text: 'Tell me about yourself.', answer: 'Me.', followUps: [null] }], askThem: [] };
  assert.throws(() => ivs.importQA(iv.id, bad));
  assert.equal(ivs.data.interviews.find((x) => x.id === iv.id).questions.length, 0);
  assert.equal(ivs.holdSave, false);
});

test('edge cases from the second check', () => {
  // A question right under an answer's numbered step is still a question.
  const a = parseQA('1. How do you debug a dead board?\nI check:\n1. The power rails.\n2. Why ASP?\nThe mission.');
  assert.deepEqual(a.questions.map((q) => q.text), ['How do you debug a dead board?', 'Why ASP?']);
  const b = parseQA('1. How do you debug a dead board?\n\nI check:\n1. The power rails.\n2. The clock.\n3. Why ASP?\n\nThe mission.');
  assert.deepEqual(b.questions.map((q) => q.text), ['How do you debug a dead board?', 'Why ASP?']);
  assert.match(b.questions[0].answer, /^I check:\n\n1\. The power rails\.\n\n2\. The clock\.$/);
  // A small #### heading doesn't hide the answer.
  const c = parseQA('### 1. Why ASP?\n\n#### My answer\n\nMission matters to me.');
  assert.equal(c.questions[0].answer, 'Mission matters to me.');
  // A Q and A list with no blank lines.
  const d = parseQA('1. Why SpaceX?\nI love rockets.\n2. What is your biggest weakness?\nI over-prepare.');
  assert.deepEqual(d.questions.map((q) => [q.text, q.answer]), [['Why SpaceX?', 'I love rockets.'], ['What is your biggest weakness?', 'I over-prepare.']]);
});

test('an ordinary paste stays one question per line', () => {
  const plain = [
    "1. Tell me about yourself\n2. Why do you want this job\nWhat's your weakness?",
    '1. Why SpaceX?\n2. My biggest weakness\n3. Leadership example\nOne more about teamwork',
    'Tell me about yourself.\n1. Why SpaceX?\nWhat would you do in the first 90 days?',
    'Q1. Why SpaceX?\nQ2. Biggest weakness',
    '1. Walk me through a project where you had to\nwork with a difficult teammate.\n2. Why SpaceX?',
    'Round 1\n1. Why SpaceX?\n2. Biggest weakness\nRound 2\n1. Explain Ohm\'s law.',
    'Q: Why SpaceX?\nTell me about yourself.',
    'Why SpaceX?\nTell me about a time you failed.',
    '## Behavioral\n1. Tell me about yourself\nWhy do you want to work at SpaceX and not Blue Origin or another company\n2. What is your biggest weakness\nDescribe a time you disagreed with a teammate and how you handled it',
    '# My questions\n1. Tell me about yourself\n2. Why do you want this internship\nAlso ask them about the team culture and what a typical day looks like for interns\n3. Biggest weakness',
    '## Behavioral\n1. Walk me through a project where you had to\nwork with a difficult teammate and what you did about it\n2. Why SpaceX?',
    'Follow-up questions\n1. Tell me more about that project\nWhat was the hardest part of the project and how did you get through it\n2. How did you measure success on it',
    '1. Tell me about a project you are proud of\na. Your role on the team and the main technical challenge you solved\nb. What you would do differently next time\n2. Why EE?\na. What got you into it\nb. Which classes you liked most',
    '## Behavioral\n1. Tell me about a time you failed.\nA time you showed leadership on a team project.\nA time you had to learn something new very quickly.\n2. Why SpaceX?',
  ];
  for (const t of plain) assert.equal(pasteLooksLikeQA(t, parseQA(t)), false, t);
  assert.equal(pasteLooksLikeQA(SAMPLE, parseQA(SAMPLE)), true); // a real prep doc still brings its answers in
  const md = '# My prep\n\nShort intro line.\n\n## 1. Why ASP?\n\nI like building test hardware that ships and helps real teams. ASP builds the test stands I want to learn from, and the team is small enough that I would own real parts of a project.\n\n## 2. Tell me about a project.\n\nI led the levitation board for SolarXite and brought it up on the bench. I picked the parts, laid out the four-layer board and tested each power rail before we ran the magnets.';
  assert.equal(pasteLooksLikeQA(md, parseQA(md)), true);
});

test('bringing the same file in again never replaces a sample she edited', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-qa-'));
  const ivs = new Interviews(dir);
  const iv = ivs.upsertInterview({ company: 'ASP', stage: 'final' });
  const [q] = ivs.addQuestions(iv.id, ['Why do you want to work here?'], 'mine');
  ivs.keepAnswer(iv.id, q.id, { cues: ['Mine'], full: 'Mine.' });
  const file = (a) => ({ questions: [{ text: 'Why do you want to work here?', answer: a, followUps: [] }], askThem: [] });
  ivs.importQA(iv.id, file('File answer v1.'));
  assert.equal(ivs.question(iv.id, q.id).draft.full, 'File answer v1.');
  ivs.editDraft(iv.id, q.id, { full: 'v1 plus my edits' });
  const r = ivs.importQA(iv.id, file('File answer v2.'));
  assert.equal(ivs.question(iv.id, q.id).draft.full, 'v1 plus my edits');
  assert.equal(r.samples, 0);
  assert.equal(ivs.question(iv.id, q.id).answer.full, 'Mine.');
});

test('pasted questions are labelled as yours, and a long run of spaces is quick', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-qa-'));
  const ivs = new Interviews(dir);
  const iv = ivs.upsertInterview({ company: 'ASP', stage: 'final' });
  ivs.importQA(iv.id, parseQA(SAMPLE), { by: 'From your pasted text', source: 'mine' });
  const qs = ivs.data.interviews.find((x) => x.id === iv.id).questions;
  assert.ok(qs.length && qs.every((x) => x.source === 'mine'));
  const t0 = Date.now(); parseQA(`${' '.repeat(100000)}x\n1. Why SpaceX?`); assert.ok(Date.now() - t0 < 500);
});

test('the end of a wrapped question goes back to the question', () => {
  const { mendWrap } = require('../src/main/qaimport');
  assert.deepEqual(mendWrap('How would you test a part for infection', 'prevention? [Q2]\n\nI would start with the plan.'), { text: 'How would you test a part for infection prevention?', answer: 'I would start with the plan.' });
  assert.deepEqual(mendWrap('What is RF?', 'Why does it matter? It carries power.'), { text: 'What is RF?', answer: 'Why does it matter? It carries power.' });
  assert.deepEqual(mendWrap('Tell me about yourself', 'I study nursing. Want more?'), { text: 'Tell me about yourself', answer: 'I study nursing. Want more?' });
});

// A file that asks for a missing file would stop the app from opening.
test('every file the app loads is there', () => {
  const fs = require('node:fs'); const path = require('node:path'); const root = path.join(__dirname, '../src');
  for (const f of fs.readdirSync(path.join(root, 'main')).filter((x) => x.endsWith('.js'))) {
    for (const [, r] of fs.readFileSync(path.join(root, 'main', f), 'utf8').matchAll(/require\('(\.[^']+)'\)/g)) assert.doesNotThrow(() => require.resolve(path.join(root, 'main', r)), `${f} needs ${r}`);
  }
  const html = fs.readFileSync(path.join(root, 'renderer/panel.html'), 'utf8');
  for (const [, r] of html.matchAll(/<(?:script|link)[^>]+(?:src|href)="([^":#]+)"/g)) assert.ok(fs.existsSync(path.join(root, 'renderer', r)), `panel.html needs ${r}`);
});
