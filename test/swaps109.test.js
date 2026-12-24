// 1.0.9: Word swaps, Rules for every answer, and replacing old kept answers on import.
const test = require('node:test');
const assert = require('node:assert');
const { parseSwaps, swapAll, streamer, promptRules } = require('../src/main/swaps');

const list = parseSwaps('team captain -> team lead\ncaptain => team lead\n\nEngineering 12A -> a project\nnot a rule');
test('swap lines are read, longest first', () => {
  assert.deepEqual(list.map((s) => s.from), ['Engineering 12A', 'team captain', 'captain']);
});
test('every form gets swapped, with capitals kept', () => {
  assert.equal(swapAll('I was team captain.', list), 'I was team lead.');
  assert.equal(swapAll('Team Captain of SolarXite', list), 'Team lead of SolarXite');
  assert.equal(swapAll('As captain, I led it.', list), 'As team lead, I led it.');
  assert.equal(swapAll('In Engineering 12A we built it.', list), 'In a project we built it.');
  assert.equal(swapAll('The captains club', list), 'The captains club'); // only whole words
});
test('a word split across streamed pieces still gets swapped', () => {
  const s = streamer(list); let out = '';
  for (const piece of ['I was the te', 'am capt', 'ain on our lab', ' project.']) out += s.push(piece);
  out += s.flush();
  assert.equal(out, 'I was the team lead on our lab project.');
});
test('a swap right after held-back text stays lower case mid-sentence', () => {
  const s = streamer(list); let out = '';
  for (const piece of ['I was the very long first part of a sentence and then ', 'captain', ' of it.']) out += s.push(piece);
  out += s.flush();
  assert.equal(out, 'I was the very long first part of a sentence and then team lead of it.');
});
test('no swaps: text passes straight through', () => {
  const s = streamer([]); assert.equal(s.push('hello'), 'hello'); assert.equal(s.flush(), '');
});
test('the AI is told the rules and swaps', () => {
  const p = promptRules({ wordSwaps: 'team captain -> team lead', answerRules: 'Call it a project.' });
  assert.match(p, /Call it a project/); assert.match(p, /Never say "team captain". Say "team lead"/);
  // 1.0.11: the team lead swap and the no-class rule are always on
  assert.equal(promptRules({}), ''); // nothing built in for new users
});

test('a re-import can replace old kept answers, and keeps them in history', () => {
  const os = require('os'); const fs = require('fs'); const path = require('path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kp-'));
  const { Interviews } = require('../src/main/interviews');
  const iv = new Interviews(dir);
  const it = iv.upsertInterview({ company: 'ASP', questions: [] });
  const parsed = (a) => ({ questions: [{ text: 'Tell me about your lab project', answer: a, followUps: [] }], askThem: [] });
  iv.importQA(it.id, parsed('I was team captain.'));
  assert.equal(iv.changedAnswers(it.id, parsed('I was team lead.')), 1);
  const r1 = iv.importQA(it.id, parsed('I was team lead.'));
  assert.equal(r1.samples, 1);
  const r2 = iv.importQA(it.id, parsed('I was team lead.'), { replace: true });
  assert.equal(r2.replaced, 1);
  const q = iv.get(it.id).questions[0];
  assert.equal(q.answer.full, 'I was team lead.');
  assert.ok(q.history.some((h) => h.full === 'I was team captain.'));
});

test('1.0.17: the old always-on rules live in that person\'s own settings; new users start with none', () => {
  const { keepOldRules, withBuiltIns } = require('../src/main/swaps');
  assert.equal(swapAll('I was team captain.', withBuiltIns({})), 'I was team captain.');
  const old = { wordSwaps: 'captain -> lead', answerRules: 'Be brief.' }; keepOldRules(old); const once = { ...old }; keepOldRules(old);
  assert.deepEqual(old, once); // running it twice adds nothing
  assert.equal(swapAll('I was team captain of six engineers.', withBuiltIns(old)), 'I was team lead of six engineers.');
  assert.match(promptRules(old), /class, course/); assert.match(promptRules(old), /Be brief/);
  const own = { wordSwaps: 'team captain -> project lead' }; keepOldRules(own); assert.equal(withBuiltIns(own).length, 1);
});
