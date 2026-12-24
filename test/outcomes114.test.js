// 1.0.14: marking and undoing results never loses a mark or undoes the wrong round.
const test = require('node:test'); const assert = require('node:assert');
const { createOutcomes } = require('../src/main/outcomes'); const { callResults, pastInterviews } = require('../src/main/results');
const Mod = require('../src/main/interviews'); const os = require('os'); const fs = require('fs'); const path = require('path');
const { STAGES } = Mod;
function setup(iv, files) {
  const proto = (Mod.Interviews || Mod.InterviewStore || Mod).prototype;
  const data = { interviews: [{ id: 'a', company: 'Gamma', stage: 'recruiter', status: 'active', when: '', rounds: [], ...iv }] };
  const interviews = { data, save() {}, get(id) { return data.interviews.find((x) => x.id === id) || null; }, setOutcome: proto.setOutcome, undoOutcome: proto.undoOutcome };
  const calls = () => Object.entries(files).map(([id, r]) => ({ ...JSON.parse(JSON.stringify(r)), id }));
  const o = createOutcomes({ interviews, stages: STAGES, calls, write: (id, f) => f(files[id]) });
  return { o, iv: data.interviews[0], files, shown: (id) => callResults(data.interviews, calls()).get(id).outcome, rounds: () => data.interviews[0].rounds.map((r) => `${r.stage}:${r.outcome}`), past: () => pastInterviews(data.interviews, calls()) };
}
const call = (d, x = {}) => ({ startedAt: `2026-01-${d}T10:00:00Z`, kind: 'real', ivId: 'a', ...x });

test('an offer on the newest of two calls in one round adds a round', () => {
  const t = setup({}, { c1: call('02'), c2: call('16') });
  t.o.markInterview('a', 'next', 'final'); assert.equal(t.shown('c1'), 'next'); assert.equal(t.shown('c2'), 'next');
  assert.ok(t.o.markCall('c2', 'offer').ok);
  assert.deepEqual(t.rounds(), ['recruiter:next', 'final:offer']); assert.equal(t.shown('c1'), 'next'); assert.equal(t.shown('c2'), 'offer');
  assert.ok(t.o.markCall('c2', 'offer', 'undo').ok); assert.deepEqual(t.rounds(), ['recruiter:next']); assert.equal(t.iv.stage, 'final'); assert.equal(t.shown('c2'), 'next');
});
test('taking a result back on one call clears the other call of that round', () => {
  const t = setup({}, { c1: call('02'), c2: call('16') });
  t.o.markInterview('a', 'next', 'final'); t.o.markCall('c1', '');
  assert.deepEqual(t.rounds(), []); assert.equal(t.files.c1.outcome, ''); assert.equal(t.files.c2.outcome, ''); assert.equal(t.shown('c2'), '');
});
test('a mark an old call already had survives marking and undoing the interview', () => {
  for (const own of ['next', 'offer']) {
    const t = setup({}, { old: call('02', { ivId: '', title: 'Gamma recruiter', outcome: own }), c2: call('16') });
    t.o.markInterview('a', 'offer'); assert.equal(t.shown('old'), own); assert.equal(t.shown('c2'), 'offer');
    t.o.markInterview('a', 'undo'); assert.equal(t.files.old.outcome, own); assert.equal(t.files.c2.outcome, ''); assert.deepEqual(t.rounds(), []);
  }
});
test('two results in a row on the same call undo one step at a time', () => {
  const t = setup({}, { c: call('02') });
  t.o.markInterview('a', 'next', 'final'); t.o.markInterview('a', 'offer'); assert.equal(t.files.c.outcome, 'offer');
  t.o.markInterview('a', 'undo'); assert.equal(t.files.c.outcome, 'next'); t.o.markInterview('a', 'undo'); assert.equal(t.files.c.outcome, ''); assert.equal('outcomeBefore' in t.files.c, false);
});
test('undo puts back the picked round and the date', () => {
  const t = setup({ when: '2026-01-20T10:00' }, { c: call('02') });
  t.o.markCall('c', 'next', 'technical'); assert.equal(t.iv.stage, 'technical'); assert.equal(t.iv.when, '');
  t.iv.when = ''; t.o.markCall('c', ''); assert.equal(t.iv.when, '2026-01-20T10:00'); assert.equal(t.iv.stage, 'recruiter');
  assert.ok(t.o.markCall('c', 'next', 'undo').ok); assert.equal(t.iv.stage, 'technical'); assert.deepEqual(t.rounds(), ['recruiter:next']); assert.equal(t.files.c.outcome, 'next');
  t.o.markInterview('a', 'undo'); assert.equal(t.iv.when, '2026-01-20T10:00');
});
test('undo leaves an interview alone if it was changed in between, and older rounds are refused', () => {
  const t = setup({}, { c1: call('02') });
  t.o.markCall('c1', 'next', 'final'); t.iv.when = '2026-02-01T09:00'; assert.equal(t.o.markCall('c1', '', 'undo').ok, false); assert.deepEqual(t.rounds(), ['recruiter:next']);
  t.files.c2 = { ...call('16'), startedAt: new Date(Date.now() + 1000).toISOString() }; t.iv.rounds.push({ stage: 'final', outcome: 'rejected', at: new Date(Date.now() + 5000).toISOString() });
  assert.equal(t.o.markCall('c1', 'rejected').ok, false);
});
test('changing your mind on the only call replaces the result', () => {
  const t = setup({}, { c: call('02') }); t.o.markCall('c', 'next', 'final'); t.o.markCall('c', 'rejected');
  assert.deepEqual(t.rounds(), ['recruiter:rejected']); assert.equal(t.files.c.outcome, 'rejected');
});
test('Past interviews shows Moved on when only the call was marked', () => {
  const t = setup({ id: 'other', company: 'Zeta' }, { c: call('02', { ivId: 'gone', title: 'Old company', outcome: 'next' }) });
  assert.equal(t.past()[0].movedOn, true);
});
