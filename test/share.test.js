const test = require('node:test'); const assert = require('node:assert/strict'); const { build, text } = require('../src/main/share');
const at = (d) => new Date(2026, 0, d, 21).toISOString(); // evenings, so a UTC day would be wrong
const get = (l, k) => l.find(([n]) => n === k)?.[1];
const data = (days) => ({ interviews: [{ company: 'SECRETCO', questions: [{ text: 'SECRETQ', answer: { full: 'SECRETANSWER' }, attempts: days.map((d, i) => ({ at: at(d), transcript: i < 3 ? 'um like SECRETWORD I um did it' : 'I led the team and we did it' })) }] }], drills: {} });
const S = { setupDone: true, sttEngine: 'local', fillerWords: ['um', 'like'], userName: 'SECRETNAME', factSheet: 'SECRETFACT' };
test('counts, coming back, and whether filler words went down', () => {
  const l = build({ version: '1.2.3', interviews: data([1, 1, 2, 9, 9, 9]), calls: [{ kind: 'real', startedAt: at(3) }, { kind: 'practice', startedAt: at(3) }], settings: S, keys: { groq: true }, errors: 2 });
  assert.equal(get(l, 'Practice answers'), '6'); assert.equal(get(l, 'Real calls'), '1'); assert.equal(get(l, 'Practice calls'), '1'); assert.equal(get(l, 'Days used'), '4');
  assert.equal(get(l, 'Came back within a week'), 'yes'); assert.equal(get(l, 'Still used it after a week'), 'yes'); assert.equal(get(l, 'AI keys added'), 'Groq');
  assert.ok(+get(l, 'Filler words in 100, first 3 answers') > 30); assert.equal(get(l, 'Filler words in 100, last 3 answers'), '0');
});
test('nothing private is ever in it, whatever is saved', () => {
  const l = build({ version: '1', interviews: data([1, 2, 3, 4, 5, 6]), calls: [{ startedAt: at(1), name: 'SECRETCALL', transcript: 'ME: SECRETLINE', report: 'SECRETREPORT' }], settings: S, keys: { anthropic: 'SECRETKEY' } });
  assert.doesNotMatch(text(l), /SECRET/);
});
test('one day only is not coming back; empty and broken data do not crash', () => {
  assert.equal(get(build({ interviews: data([1, 1]) }), 'Came back within a week'), 'no'); assert.equal(get(build({ interviews: null }), 'Days used'), '0');
  assert.equal(get(build({ interviews: { interviews: [{ questions: [{}] }, null] }, calls: [{}] }), 'Practice answers'), '0');
});
test('their own words go in only when typed, on one line, with whether they may be quoted', () => {
  const l = build({ interviews: null }); assert.doesNotMatch(text(l), /helped|quote/);
  const t = text(l, { help: 'lot', change: ' Bigger\ntext ', quote: true }); assert.match(t, /Has it helped: Yes, a lot\nWhat should change: Bigger text\nYou may quote my words: yes$/);
  assert.match(text(l, { change: 'x', quote: 'yes' }), /quote my words: no/); assert.doesNotMatch(text(l, { help: 'constructor' }), /helped/);
});

test('practice with no AI key gives one plain thing to fix', () => {
  const { quickCheck } = require('../src/main/interviewAI'); const q = { type: 'general' };
  assert.match(quickCheck({ question: q, transcript: 'I like people.', seconds: 3 }).fix, /Say a little more/);
  assert.match(quickCheck({ question: q, transcript: 'We had a busy clinic and it went well for everyone there.', seconds: 40 }).fix, /did yourself/);
  assert.match(quickCheck({ question: q, transcript: 'I led a food drive and it went well.', seconds: 40 }).fix, /number/);
  const good = quickCheck({ question: q, transcript: 'I led a food drive that fed 60 families.', seconds: 40, typed: true });
  assert.ok(good.quick && good.beats.every((b) => b.hit) && !/undefined/.test(good.fix));
});
