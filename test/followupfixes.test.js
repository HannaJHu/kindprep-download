// Fixes after 0.9.1 for the follow-up features: "You asked" misfires, and practicing a follow-up on its own.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { herRestated, findPrepared } = require('../src/main/prepared');
const { Interviews } = require('../src/main/interviews');

const T = (...l) => l.map(([speaker, text]) => ({ speaker, text }));

test('"You asked": after their real question, her question to them is never taken as the question', () => {
  for (const said of ['Sure, where should I start?', 'Do you want me to talk about the hardware side?', 'Can I take a second to think?',
    'Would you like the short version or the long one?', 'How much detail do you want?', 'What was the hardest part of the project?']) {
    assert.equal(herRestated(T(['them', 'Tell me about yourself.'], ['me', said])), null, said);
  }
  // Their question was quiet or misheard: her plain question counts, unless she is asking them something.
  assert.ok(herRestated(T(['them', 'mm hmm'], ['me', 'What was the hardest part of the project?'])));
  for (const said of ['Sure, where should I start?', 'Do you want me to talk about the hardware side?', 'How much detail do you want?'])
    assert.equal(herRestated(T(['them', 'mm hmm'], ['me', said])), null, said);
  // With a cue ("So you're asking...") her words win even after a real question of theirs (it was misheard).
  assert.equal(herRestated(T(['them', 'Tell me about yourself.'], ['me', "So you're asking what the hardest part was?"])).text, 'what the hardest part was?');
  // A question of theirs from long ago does not block her question.
  const now = Date.now();
  assert.ok(herRestated([{ speaker: 'them', text: 'Tell me about yourself.', end: now - 60000 }, { speaker: 'me', text: 'What was the hardest part of the project?', end: now - 1000 }], { now }));
});

test('"You asked": on a tap their question is answered, not her "where should I start?"', () => {
  const match = (t) => (/yourself/i.test(t) ? { id: 'intro' } : null);
  const r = findPrepared({ turns: T(['them', 'Tell me about yourself.'], ['me', 'Sure, where should I start?']), source: 'button', match });
  assert.equal(r.prepared.id, 'intro'); assert.equal(r.from, 'them');
});

test('Answer their follow-up: a kept follow-up with the same words does not stop it from being added on its own', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rm-fx-'));
  fs.writeFileSync(path.join(dir, 'interviews.json'), JSON.stringify({ interviews: [{ id: 'asp', company: 'ASP', questions: [
    { id: 'q5', text: 'Tell me about a time you worked on a team.', type: 'behavioral', source: 'mine', attempts: [], answer: { approved: true, cues: ['x'], full: 'We shipped the pod.' } }] }] }));
  const iv = new Interviews(dir);
  iv.keepFollowUp('asp', 'q5', 'What was the result?', { cues: ['x'], full: 'It levitated at the competition.' });
  // Other ways of adding questions still treat it as already there (unchanged).
  assert.equal(iv.addQuestions('asp', ['What was the result?'], 'heard').length, 0);
  const [q] = iv.addQuestions('asp', ['What was the result?'], 'followup', { own: true });
  assert.ok(q && !q.parentId, 'added as a question of its own');
  assert.equal(iv.addQuestions('asp', ['What was the result?'], 'followup', { own: true }).length, 0, 'never twice');
  assert.equal(iv.followUpsOf('q5').length, 1, 'the kept follow-up is untouched');
});
