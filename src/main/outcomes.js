// 1.0.14: marking how an interview went, from My interviews or from a call report. Both pages go through here,
// so the interview's rounds and the saved calls never disagree, and Undo puts everything back exactly.
//
// A call remembers what it said before the interview's result was written on it (outcomeBefore, newest last),
// so taking a result back never erases a mark the call already had.
const { callKind } = require('./callnotes');
const { callResults } = require('./results');
const { reopenPick } = require('./interviews');
const KEEP = ['rounds', 'stage', 'status', 'when'];
const copy = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

// io: { interviews, stages, calls(): [{ id, ...record }], write(id, change) } - write reads the file, runs change(record), saves it.
function createOutcomes({ interviews, stages, calls, write }) {
  const undos = new Map(); // call id -> what to put back
  const roundsOf = (ivId) => interviews.get(ivId)?.rounds || [];
  const state = () => { const list = calls(); return { list, res: callResults(interviews.data.interviews, list) }; };
  const lastRoundCalls = (ivId) => {
    const last = roundsOf(ivId).length - 1; if (last < 0) return [];
    const { list, res } = state(); return list.filter((c) => { const x = res.get(c.id); return x.ivId === ivId && x.round === last; }).map((c) => ({ c, x: res.get(c.id) }));
  };
  // Before the newest round is taken back: its calls go back to what they said before it.
  function unmarkLast(ivId) {
    const r = roundsOf(ivId)[roundsOf(ivId).length - 1]; if (!r) return;
    for (const { c } of lastRoundCalls(ivId)) {
      if ((c.outcome || '') !== r.outcome) continue;
      write(c.id, (rec) => { const b = Array.isArray(rec.outcomeBefore) ? rec.outcomeBefore : []; rec.outcome = b.length ? b.pop() : ''; if (b.length) rec.outcomeBefore = b; else delete rec.outcomeBefore; });
    }
  }
  // After a round is added: write its result on the calls it is about.
  function markLast(ivId, skip) {
    const r = roundsOf(ivId)[roundsOf(ivId).length - 1]; if (!r) return;
    for (const { c, x } of lastRoundCalls(ivId)) {
      if (c.id === skip || x.outcome !== r.outcome) continue;
      write(c.id, (rec) => { rec.outcomeBefore = [...(Array.isArray(rec.outcomeBefore) ? rec.outcomeBefore : []), rec.outcome || '']; rec.outcome = r.outcome; });
    }
  }
  function add(ivId, outcome, stage, skip) {
    const n = roundsOf(ivId).length; const iv = interviews.setOutcome(ivId, outcome, stage);
    if (iv && roundsOf(ivId).length > n) markLast(ivId, skip);
    return iv;
  }
  const takeBack = (ivId) => { unmarkLast(ivId); interviews.undoOutcome(ivId); };

  function markInterview(ivId, outcome, stage) { if (outcome === 'undo') takeBack(ivId); else add(ivId, outcome, stage); }

  const ivShot = (iv) => (iv ? Object.fromEntries(KEEP.map((k) => [k, copy(iv[k])])) : null);
  function snapshot(id, ivId) {
    const { list, res } = state();
    return { ivId, iv: ivShot(interviews.get(ivId)), calls: list.filter((c) => c.id === id || (ivId && res.get(c.id).ivId === ivId && callKind(c) === 'real')).map((c) => ({ id: c.id, outcome: c.outcome, before: copy(c.outcomeBefore) })) };
  }
  const put = (rec, k, v) => { if (v === undefined) delete rec[k]; else rec[k] = v; };
  function undoCall(id) {
    const u = undos.get(id); if (!u) return { ok: false, error: 'There is nothing to undo here.' };
    undos.delete(id); const iv = interviews.get(u.shot.ivId);
    if (JSON.stringify(ivShot(iv)) !== u.after) return { ok: false, error: 'This interview was changed since then, so it was left as it is.' };
    if (iv) { for (const k of KEEP) put(iv, k, u.shot.iv[k]); if (!['done', 'rejected', 'offer'].includes(iv.status)) reopenPick(interviews.data, iv); interviews.save(); }
    for (const c of u.shot.calls) write(c.id, (rec) => { put(rec, 'outcome', c.outcome); put(rec, 'outcomeBefore', c.before); });
    return { ok: true };
  }

  function markCall(id, outcome, stage) {
    if (stage === 'undo') return undoCall(id);
    const { list, res: all } = state(); const me = list.find((c) => c.id === id); if (!me) return { ok: false, error: 'This call file could not be read.' };
    const res = all.get(id); const was = res.outcome || ''; const iv = interviews.get(res.ivId || me.ivId);
    // Only the newest round can be changed from a call. Taking back an older one would undo the wrong round.
    if (iv && res.round >= 0 && res.round < (iv.rounds || []).length - 1 && outcome !== was) return { ok: false, error: `A later round is already marked for ${iv.company}. Open it in My interviews and take that one back first.` };
    if (outcome === was) return { ok: true };
    const shot = snapshot(id, iv && iv.id); const linked = Boolean(iv) && res.round >= 0; // this call is what the newest round is about
    // Two calls can share one round when results are marked late. A result on the newer one is a new round, not a change of mind.
    const mates = linked ? list.filter((c) => c.id !== id && callKind(c) === 'real' && all.get(c.id).ivId === iv.id && all.get(c.id).round === res.round) : [];
    const newRound = Boolean(outcome) && was === 'next' && mates.length > 0 && mates.every((c) => Date.parse(c.startedAt) < Date.parse(me.startedAt));
    if (was && linked && !newRound) takeBack(iv.id); // took it back, or changed your mind
    write(id, (rec) => { rec.outcome = outcome; delete rec.outcomeBefore; });
    if (iv && outcome) {
      const keys = Object.keys(stages); const next = keys[Math.min(keys.indexOf(iv.stage) + 1, keys.length - 1)];
      add(iv.id, outcome, outcome === 'next' ? (stages[stage] ? stage : next === iv.stage ? 'final' : next) : undefined, id);
    }
    undos.set(id, { shot, after: JSON.stringify(ivShot(iv)) });
    return { ok: true };
  }
  return { markInterview, markCall };
}
module.exports = { createOutcomes };
