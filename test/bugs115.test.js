// 1.0.15 bug fixes: moving to About me loses nothing, and Start call remembers the right round.
const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const os = require('os'); const path = require('path');
const { Interviews } = require('../src/main/interviews');
const make = () => new Interviews(fs.mkdtempSync(path.join(os.tmpdir(), 'b115-')));
const kept = (full, at) => ({ approved: true, full, cues: [], keptAt: at });
test('Move to About me: a kept answer beats a sample, and tries, pictures and follow-ups come along', () => {
  const db = make(); const iv = db.upsertInterview({ company: 'ASP', stage: 'final', status: 'active' }); const g = db.ensureGeneral();
  g.questions.push({ id: 'g1', text: 'Tell me about yourself.', attempts: [{ at: '2026-01-02' }], answer: kept('MY KEPT WORDS', '2026-01-01') });
  iv.questions = [{ id: 'a1', text: 'Tell me about yourself?', attempts: [{ at: '2026-01-01' }], pictures: [{ file: 'p.png' }], history: [{ full: 'older' }], draft: { full: 'AI SAMPLE', at: '2026-12-01' } },
    { id: 'a2', parentId: 'a1', text: 'And then?', attempts: [], answer: kept('FOLLOW', '2026-01-01') }, { id: 'a3', parentId: 'a2', text: 'Why?', attempts: [] }, { id: 'a4', text: 'Why ASP?', attempts: [] }];
  assert.deepEqual(db.moveToGeneral(iv.id, ['a1']), { moved: 2, merged: 1 });
  const q = g.questions.find((x) => x.id === 'g1');
  assert.equal(q.answer.full, 'MY KEPT WORDS'); assert.equal(q.draft.full, 'AI SAMPLE'); assert.equal(q.attempts.length, 2); assert.equal(q.pictures.length, 1); assert.ok(q.history.some((h) => h.full === 'older'));
  assert.equal(g.questions.find((x) => x.id === 'a2').parentId, 'g1'); assert.equal(g.questions.find((x) => x.id === 'a3').parentId, 'a2');
  assert.deepEqual(iv.questions.map((x) => x.id), ['a4']);
});
test('Move to About me: of two kept answers the newer shows and the other stays in the history', () => {
  const db = make(); const iv = db.upsertInterview({ company: 'ASP', stage: 'final', status: 'active' }); const g = db.ensureGeneral();
  g.questions.push({ id: 'g1', text: 'Your strengths?', attempts: [], answer: kept('OLD', '2026-01-01') });
  iv.questions = [{ id: 'a1', text: 'Your strengths?', attempts: [], answer: kept('NEW', '2026-02-01') }]; db.moveToGeneral(iv.id, ['a1']);
  assert.equal(g.questions[0].answer.full, 'NEW'); assert.equal(g.questions[0].history[0].full, 'OLD');
});
test('Start call follows the round, and Undo of an offer goes back to Real', () => {
  const db = make(); const iv = db.upsertInterview({ company: 'SpaceX', stage: 'recruiter', status: 'active' });
  db.data.lastCallPick = { ivId: iv.id, kind: 'real', stage: 'recruiter' };
  db.setOutcome(iv.id, 'next', 'final'); assert.equal(db.data.lastCallPick.stage, 'final');
  db.setOutcome(iv.id, 'offer'); assert.equal(db.data.lastCallPick.kind, 'practice');
  db.undoOutcome(iv.id); assert.equal(db.data.lastCallPick.kind, 'real'); assert.equal(db.data.lastCallPick.stage, 'final');
});
