// 1.0.14: one result per interview, the same on every page.
const test = require('node:test'); const assert = require('node:assert');
const { callResults, pastInterviews, shownRounds } = require('../src/main/results');
const { autoTitle } = require('../src/main/callnotes');
const NOW = Date.parse('2026-12-23T00:00:00Z');
const rec = { id: 'rec', startedAt: '2026-12-01T21:34:00Z', kind: 'real', title: 'REAL ASP Interview with Recruiter', outcome: 'next' }; // an old call with no interview saved
const fin = { id: 'fin', startedAt: '2026-12-16T21:26:00Z', kind: 'real', ivId: 'asp', name: 'ASP final round' };
const prac = { id: 'prac', startedAt: '2026-12-14T21:00:00Z', kind: 'practice', ivId: 'asp' };
const asp = (rounds, status = 'offer') => ({ id: 'asp', company: 'ASP (Atlas Surgical Products)', stage: 'final', status, rounds });
const R = (stage, outcome, at) => ({ stage, outcome, at });
const offerRounds = [R('recruiter', 'next', '2026-12-02T00:00:00Z'), R('final', 'next', '2026-12-17T00:00:00Z'), R('final', 'offer', '2026-12-22T00:00:00Z')];

test('an offer marked on the interview shows on its real call, not on practice', () => {
  const m = callResults([asp(offerRounds)], [prac, fin, rec]);
  assert.equal(m.get('fin').outcome, 'offer'); assert.equal(m.get('fin').round, 2);
  assert.equal(m.get('rec').outcome, 'next'); assert.equal(m.get('rec').ivId, 'asp');
  assert.equal(m.get('prac').outcome, ''); assert.equal(m.get('prac').round, -1);
});
test('rounds all marked long after the calls: the last call still gets the final result', () => {
  const m = callResults([asp([R('recruiter', 'next', '2026-12-22T00:00:00Z'), R('final', 'offer', '2026-12-22T00:01:00Z')])], [fin, rec]);
  assert.equal(m.get('fin').outcome, 'offer'); assert.equal(m.get('rec').outcome, 'next');
});
test('a call after the last mark has no result yet', () => {
  const m = callResults([asp([R('recruiter', 'next', '2026-12-02T00:00:00Z')], 'active')], [fin, rec]);
  assert.equal(m.get('fin').outcome, ''); assert.equal(m.get('fin').round, -1);
});
test('final round twice in a row shows once; two technical rounds both show', () => {
  assert.deepEqual(shownRounds(asp(offerRounds)).map((r) => `${r.stage} ${r.outcome}`), ['recruiter next', 'final offer']);
  assert.equal(shownRounds({ rounds: [R('technical', 'next'), R('technical', 'next')] }).length, 2);
});
test('past interviews: one row each, upcoming ones left out, loose real calls kept', () => {
  const rows = pastInterviews([asp(offerRounds), { id: 'g', general: true, company: 'About me' }, { id: 'spx', company: 'SpaceX', status: 'done' }, { id: 'new', company: 'Tesla', status: 'active', when: '2027-01-05T10:00' }],
    [prac, fin, rec, { id: 'x', startedAt: '2026-11-01T00:00:00Z', kind: 'real', title: 'Boeing chat' }], NOW);
  assert.deepEqual(rows.map((r) => [r.company.split(' ')[0], r.result, r.calls.length]), [['ASP', 'offer', 2], ['Boeing', 'open', 1], ['SpaceX', 'done', 0]]);
});
test('a report heading with a name after it is not a call title', () => {
  assert.notEqual(autoTitle({ report: '# After-Call Report Arina Wu\n', transcript: 'THEM: What is the K on the screen?', mode: 'interview-practice' }), 'After-Call Report Arina Wu');
});
