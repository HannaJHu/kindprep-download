// 0.9 features: question type tag, follow-up detector, My words (dictionary merge and cap), Ask your calls (search
// ranking), the word fix offer, and the Deepgram check used by Check my setup.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { WebSocketServer } = require('ws');
const { tagFor } = require('../src/main/qtype');
const { followUpKind, isFollowUp, herLastLines } = require('../src/main/followup');
const W = require('../src/main/mywords');
const L = require('../src/main/libindex');
const { suggestWords } = require('../src/renderer/wordfix');
const { Interviews } = require('../src/main/interviews');
const { probe, cleanKeyterms } = require('../src/main/deepgram');
const claude = require('../src/main/claude');

// ---------- question type tag ----------
test('question type tag: the kind of question and how to shape the answer', () => {
  assert.equal(tagFor('Tell me about a time you disagreed with a teammate.').text, 'Behavioral · use STAR');
  assert.equal(tagFor('Can you describe a situation where you had to learn something quickly?').type, 'behavioral');
  assert.equal(tagFor('How would you reduce the cycle time of a sterilizer on the production line?').text, 'Technical · answer, then why');
  assert.equal(tagFor('What is the difference between a buck and a boost converter?').type, 'technical');
  assert.equal(tagFor('Explain how a Halbach array works.').type, 'technical');
  assert.equal(tagFor('So could you start by telling me a little about yourself?', { kind: 'intro' }).label, 'About you');
  assert.equal(tagFor('What made you want to apply to ASP?', { kind: 'whyCompany' }).label, 'Why this company');
  assert.equal(tagFor('And how did you measure that?', { followUp: true }).label, 'Follow-up');
  assert.equal(tagFor('When would you be able to start?').label, 'Logistics');
  assert.equal(tagFor('Would you need visa sponsorship?').label, 'Logistics');
  assert.equal(tagFor('What is your greatest weakness?', { kind: 'weakness' }).label, 'Weakness');
  // Not every line gets a tag: personal facts are not technical questions, and small talk has none.
  assert.equal(tagFor('What is your GPA?'), null);
  assert.equal(tagFor('Okay great, thanks.'), null);
  assert.equal(tagFor(''), null);
});

test('question type tag uses the company question kinds (qmatch), even with misheard company names', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-qtype-'));
  const ivs = new Interviews(dir);
  ivs.upsertInterview({ company: 'ASP (Atlas Surgical Products)', stage: 'final' });
  ivs.upsertInterview({ company: 'SpaceX', stage: 'recruiter' });
  const k = (q) => tagFor(q, { kind: ivs.questionKindOf(q) });
  assert.equal(k('What made you want to apply to A S P?').label, 'Why this company');
  assert.equal(k('Why space x?').label, 'Why this company');
  assert.equal(k('Walk me through your background.').label, 'About you');
  assert.equal(k('Do you have any questions for us?').label, 'Your questions');
  assert.equal(k('Where do you see yourself in five years?').label, 'Your goals');
});

// ---------- follow-up detector ----------
const FOLLOW = [
  'And then what?', 'Then what happened?', 'What happened next?', 'So what did you do after that?',
  'How did you measure that?', 'Okay, and how did you know it was working?', 'How did you validate it?',
  'Why did you choose that?', 'Interesting. Why did you go with that approach instead of a PID loop?', 'What made you choose that over steel?',
  'What would you do differently?', 'Looking back, would you change anything?', 'If you could do it again, what would you change?',
  'Can you go deeper on the magnets?', 'Could you dig a little deeper into the thermal part?', 'Can you elaborate on that?',
  'Tell me more about that.', 'Can you say a bit more about how you tested it?', 'Walk me through how you did that.',
  'What was the result?', 'What was the hardest part of that?', 'What did you learn from it?', 'How did the team react?',
  'Did it work?', 'How long did that take?', 'Why that?', 'How so?', 'Was that your idea?', 'And the result?',
  "That's cool. So how did you measure that?", 'What do you mean by stiffness there?', 'Why not just use a bigger motor?',
];
const NEW = [
  'Tell me about yourself.', 'So could you start by telling me a little about yourself?', 'Tell me about a time you failed.',
  'Can you give me an example of a time you led a team?', 'Describe a situation where you had a conflict with a teammate.',
  'What is a Halbach array?', 'What is your greatest weakness?', 'Why SpaceX?', 'Why do you want to work here?',
  'How do you measure success?', 'What is it like working on a big team?', 'Tell me about a project that you are proud of.',
  'How would you reduce the cycle time of a sterilizer?', 'Do you have any questions for me?', 'When can you start?',
  'Why do you want this role?', 'What do you know about our company?', 'Where do you see yourself in five years?',
  'What was your favorite class and why?', 'How do you prioritize when everything is urgent?', 'Walk me through your resume.',
];
test('follow-up detector: realistic follow-ups are caught', () => {
  for (const q of FOLLOW) assert.ok(isFollowUp(q), `should be a follow-up: ${q}`);
});
test('follow-up detector: new questions are never follow-ups', () => {
  for (const q of NEW) assert.equal(followUpKind(q), '', `should be a new question: ${q}`);
});
test('follow-up detector: nothing to follow up on (first question of the call) means no follow-up', () => {
  assert.equal(followUpKind('And then what?', { hasContext: false }), '');
  assert.equal(followUpKind('', { hasContext: true }), '');
});
test('her last lines: what she said right before their follow-up, newest last, capped', () => {
  const t = [
    { speaker: 'them', text: 'Tell me about a time you failed.' },
    { speaker: 'me', text: 'On SolarXite our first magnet array cracked during testing.' },
    { speaker: 'me', text: 'So I redesigned the mount and we cut the stress by forty percent.' },
    { speaker: 'them', text: 'How did you measure that?' },
  ];
  assert.equal(herLastLines(t), 'On SolarXite our first magnet array cracked during testing. So I redesigned the mount and we cut the stress by forty percent.');
  assert.ok(herLastLines([{ speaker: 'me', text: 'word '.repeat(400) }, { speaker: 'them', text: 'why?' }], { maxWords: 50 }).split(' ').length <= 50);
  assert.equal(herLastLines([{ speaker: 'them', text: 'Hi' }]), '');
});
test('a follow-up goes into the AI prompt with her last answer and her own words', () => {
  const [u] = claude.userTurn([], 'THEM: How did you measure that?', 'TASK', '', { lastAnswer: 'I cut drag by 2.3 percent with a Halbach array.', herLines: 'we cut drag a lot' });
  assert.match(u.content, /FOLLOW-UP to ME's last answer/);
  assert.match(u.content, /cut drag by 2\.3 percent/);
  assert.match(u.content, /we cut drag a lot/);
  assert.doesNotMatch(claude.userTurn([], 'THEM: Why SpaceX?', 'TASK')[0].content, /FOLLOW-UP/);
});

// ---------- My words ----------
test('My words: merged with her name, typed special words and fact sheet terms, no repeats, capped', () => {
  const out = W.mergeKeyterms({ name: ['Arina Wu', 'Arina'], myWords: ['SolarXite', 'solarxite', 'Halbach array', ''], typed: 'Ansys, halbach ARRAY, PID loop', facts: ['SolidWorks', 'Ansys'] });
  assert.deepEqual(out, ['Arina Wu', 'Arina', 'SolarXite', 'Halbach array', 'Ansys', 'PID loop', 'SolidWorks']);
  const many = Array.from({ length: 120 }, (_, i) => `Word${i}`);
  const capped = W.mergeKeyterms({ name: ['Arina'], myWords: many, typed: 'Extra', facts: ['Fact'] });
  assert.equal(capped.length, W.MAX_TERMS);
  assert.equal(capped[0], 'Arina'); assert.equal(capped[1], 'Word0'); // her name first, then My words
  assert.ok(cleanKeyterms(capped).length <= 100); // within what Deepgram Nova-3 takes (1.0.10: 100)
  assert.deepEqual(W.mergeKeyterms({}), []);
  assert.deepEqual(W.cleanList(['  A  ', 'x', 'Ok!!', '<b>', 'ok']), ['Ok']); // too short, symbols only, repeats: gone
});
test('My words: single words for the question matcher, and a line for the AI', () => {
  assert.deepEqual([...W.matchVocab(['SolarXite', 'Halbach array', 'PCB', 'Ansys Maxwell'])].sort(), ['ansys', 'ansysmaxwell', 'array', 'halbach', 'halbacharray', 'maxwell', 'solarxite']);
  assert.equal(W.promptLine([]), '');
  assert.match(W.promptLine(['SolarXite']), /SolarXite/);
  const sys = claude.systemBlocks({ mode: 'interview-practice', myWords: ['SolarXite', 'Halbach array'] })[0].text;
  assert.match(sys, /ME'S OWN WORDS[^\n]*SolarXite, Halbach array/);
  assert.doesNotMatch(claude.systemBlocks({ mode: 'interview-practice' })[0].text, /ME'S OWN WORDS/);
});
test('My words fix a misheard word in a question so her saved answer still matches', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-words-'));
  const ivs = new Interviews(dir);
  const iv = ivs.upsertInterview({ company: 'Tesla', stage: 'technical' });
  const [q] = ivs.addQuestions(iv.id, ['what did you build on the solarxite pod levitation system'], 'mine');
  ivs.keepAnswer(iv.id, q.id, { cues: ['I built the magnets'], full: 'I built the levitation magnets.' });
  const heard = 'What did you build on the solar excite pod levitation system?';
  const before = ivs.matchCandidates(heard, 1)[0];
  ivs.setWords(['SolarXite']);
  const after = ivs.matchCandidates(heard, 1)[0];
  assert.ok(after && after.score >= (before ? before.score : 0));
  assert.ok(after.score > 0.9, `score ${after.score}`);
});
test('word fix offer: a fixed misheard word is offered, plain edits are not', () => {
  assert.deepEqual(suggestWords('On solar excite I designed the magnets.', 'On SolarXite I designed the magnets.'), ['SolarXite']);
  assert.deepEqual(suggestWords('I modeled it in and sis.', 'I modeled it in Ansys.'), ['Ansys']);
  assert.deepEqual(suggestWords('we used an stm 32 board', 'we used an STM32 board'), ['STM32']);
  assert.deepEqual(suggestWords('i led the solarxite team', 'i led the SolarXite team'), ['SolarXite']); // only the capitals changed
  assert.deepEqual(suggestWords('On solar excite I designed it.', 'On SolarXite I designed it.', ['solarxite']), []); // already in My words
  assert.deepEqual(suggestWords('It was fun. the team was nice.', 'It was fun. The team was nice.'), []); // a capital at the start of a sentence
  assert.deepEqual(suggestWords('I liked it.', 'I liked it. I also learned a lot about Kalman filters and teamwork.'), []); // new text, not a fix
  assert.deepEqual(suggestWords('I worked hard on it.', 'I worked very hard on it.'), []);
  assert.deepEqual(suggestWords('', 'SolarXite'), []);
});

// ---------- Ask your calls: search ranking ----------
const callFile = (dir, name, rec) => fs.writeFileSync(path.join(dir, name), JSON.stringify(rec));
test('Ask your calls: the right call and the right line come first; damaged files are skipped', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-calls-'));
  callFile(dir, '2026-11-01T10-00-00-000Z.json', { startedAt: '2026-11-01T10:00:00Z', name: 'SpaceX Recruiter or HR screen', transcript: [
    'THEM: Thanks for joining. Tell me about yourself.', 'ME: I study electrical engineering at State University and I work on SolarXite.',
    'THEM: Great. Our summer internships have a start date in early June, usually June 9th, and they run twelve weeks.',
    'ME: That works for me, my finals end June 6th.', 'THEM: Perfect. Any questions for me?', 'ME: What does the team work on day to day?'].join('\n') });
  callFile(dir, '2026-11-05T10-00-00-000Z.json', { startedAt: '2026-11-05T10:00:00Z', name: 'ASP Hiring manager or final round', transcript: [
    'THEM: Why ASP?', 'ME: Sterilization keeps patients safe.', 'THEM: When could you start?', 'ME: I could start in June after finals.',
    'THEM: How would you reduce the cycle time of a sterilizer?', 'ME: I would look at the heat up phase first.'].join('\n') });
  callFile(dir, '2026-11-07T10-00-00-000Z.json', { startedAt: '2026-11-07T10:00:00Z', name: 'Practice call', transcript: 'ME: Practicing my intro about magnets and levitation.\nME: Halbach arrays focus the field on one side.' });
  callFile(dir, '2026-11-08T10-00-00-000Z.json', '{ broken');
  const idx = L.callsIndexFor(dir);
  const hits = L.searchCalls(idx.ms, idx.p, 'What did the SpaceX recruiter say about start dates?', { transcripts: idx.transcripts });
  assert.ok(hits.length >= 1);
  assert.equal(hits[0].id, '2026-11-01T10-00-00-000Z.json');
  assert.equal(hits[0].turn, 2); // "Our summer internships have a start date in early June..."
  assert.match(hits[0].quote, /June 9th/);
  const h2 = L.searchCalls(idx.ms, idx.p, 'Halbach arrays', { transcripts: idx.transcripts });
  assert.equal(h2[0].id, '2026-11-07T10-00-00-000Z.json');
  assert.deepEqual(L.searchCalls(idx.ms, idx.p, 'quantum chromodynamics lattice', { transcripts: idx.transcripts }), []);
  assert.deepEqual(L.searchCalls(idx.ms, idx.p, 'the and of', { transcripts: idx.transcripts }), []); // only filler words: nothing to search
  // At most 3 spots from one call, so other calls can show too.
  const per = {}; for (const h of L.searchCalls(idx.ms, idx.p, 'start June', { limit: 10, transcripts: idx.transcripts })) per[h.id] = (per[h.id] || 0) + 1;
  assert.ok(Object.values(per).every((n) => n <= 3));
  // The index is reused until a call file changes.
  assert.equal(L.callsIndexFor(dir, idx), idx);
  callFile(dir, '2026-11-09T10-00-00-000Z.json', { startedAt: '2026-11-09T10:00:00Z', transcript: 'THEM: Your offer letter arrives Friday.' });
  assert.notEqual(L.callsIndexFor(dir, idx), idx);
});
test('Ask your calls: turn numbers match the call page (lines without a label join the line before)', () => {
  const t = L.callTurns('ME: one\ncontinued\nTHEM: two\n\nME: three');
  assert.deepEqual(t.map((x) => x.text), ['one continued', 'two', 'three']);
  const p = L.callPiecesOf([{ id: 'a', title: 'A', transcript: Array.from({ length: 7 }, (_, i) => `${i % 2 ? 'THEM' : 'ME'}: line ${i}`).join('\n'), report: '## Report\nGood call.' }]);
  assert.deepEqual(p.turn, [0, 2, 4, -1]); // 3 turns a piece, overlapping by one, then the report
});
test('Ask your calls: many long calls build quickly', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-calls-big-'));
  const line = (i) => `${i % 2 ? 'THEM' : 'ME'}: ${'we talked about magnets thermal design testing schedules and the internship plan '.repeat(3)} number ${i}`;
  for (let c = 0; c < 120; c++) callFile(dir, `2026-10-${String(c).padStart(3, '0')}.json`, { startedAt: '2026-10-01T00:00:00Z', transcript: Array.from({ length: 200 }, (_, i) => line(i)).join('\n') });
  callFile(dir, '2026-12-01.json', { startedAt: '2026-12-01T00:00:00Z', name: 'Lockheed recruiter', transcript: 'THEM: Relocation to Sunnyvale is covered with a stipend.' });
  const t0 = Date.now(); const idx = L.callsIndexFor(dir); const built = Date.now() - t0;
  const hits = L.searchCalls(idx.ms, idx.p, 'Did Lockheed cover relocation?', { transcripts: idx.transcripts });
  assert.equal(hits[0].id, '2026-12-01.json');
  assert.ok(built < 15000, `built in ${built} ms`);
});

// ---------- Check my setup: the Deepgram check ----------
async function fakeDeepgram(answer) {
  const server = http.createServer(); const wss = new WebSocketServer({ noServer: true }); const seen = [];
  server.on('upgrade', (req, socket, head) => {
    seen.push(req.url); const a = answer(req);
    if (a) { socket.end(`HTTP/1.1 ${a}\r\nContent-Length: 0\r\n\r\n`); return; }
    wss.handleUpgrade(req, socket, head, (ws) => ws.on('message', (m) => seen.push(String(m))));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `ws://127.0.0.1:${server.address().port}/v1/listen`, seen, close: () => { wss.close(); server.close(); } };
}
test('Check my setup: Deepgram connects (with My words as key terms), a bad key and no internet are told apart', async () => {
  const ok = await fakeDeepgram(() => null);
  const r1 = await probe({ apiKey: 'k', url: ok.url, keyterms: ['SolarXite', 'Halbach array'] });
  assert.equal(r1.ok, true); assert.ok(r1.ms >= 0);
  assert.match(ok.seen[0], /keyterm=SolarXite/); assert.match(ok.seen[0], /keyterm=Halbach\+array/);
  ok.close();
  const bad = await fakeDeepgram(() => '401 Unauthorized');
  const r2 = await probe({ apiKey: 'bad', url: bad.url }); bad.close();
  assert.equal(r2.ok, false); assert.equal(r2.why, 'key');
  const r3 = await probe({ apiKey: 'k', url: 'ws://127.0.0.1:9/v1/listen', timeoutMs: 1500 });
  assert.equal(r3.ok, false); assert.ok(['network', 'slow'].includes(r3.why));
});
