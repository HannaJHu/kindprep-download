// 1.0.14: one place that knows how each interview went. My interviews, Call reports and Past interviews all read this,
// so a result marked in one place shows in the others. Nothing here changes saved data. Marking and undoing are in outcomes.js.
//
// An interview keeps its rounds: [{ stage, outcome: 'next' | 'rejected' | 'offer', at }]. A call belongs to the first
// round that was marked after the call started. The last real call before an interview closed belongs to the closing round.
const { autoTitle, callKind } = require('./callnotes');

const CLOSED = ['offer', 'rejected'];
const time = (x) => Date.parse(x || '') || 0;

// "ASP (Atlas Surgical Products) ..." -> "asp". Used only for old real calls saved without an interview.
function shortKey(company) {
  const t = String(company || '').split('(')[0].trim(); const w = t.split(/\s+/);
  return (w.length >= 3 && /^[A-Z0-9&]{2,7}$/.test(w[0]) ? w[0] : t).toLowerCase();
}
// The interview a call was for: the saved one, or (old calls) the only company named in the call's title.
function linkOf(call, list) {
  if (call.ivId) return list.find((x) => x.id === call.ivId && !x.general) || null;
  if (callKind(call) !== 'real') return null;
  const title = ` ${autoTitle(call).toLowerCase().replace(/[^a-z0-9&]+/g, ' ')} `;
  const hit = list.filter((x) => { const k = shortKey(x.company).replace(/[^a-z0-9&]+/g, ' ').trim(); return !x.general && k.length > 1 && title.includes(` ${k} `); });
  return hit.length === 1 ? hit[0] : null;
}

// calls: [{ id, startedAt, ivId, kind, outcome, title, name, report, transcript }]
// Returns Map(call id -> { ivId, outcome, round }). round is the index in iv.rounds, or -1 when no round fits.
function callResults(interviews, calls) {
  const list = (interviews || []).filter((x) => !x.general); const out = new Map(); const byIv = new Map();
  for (const c of calls || []) {
    const iv = linkOf(c, list);
    out.set(c.id, { ivId: iv ? iv.id : '', outcome: c.outcome || '', round: -1 });
    if (iv && callKind(c) === 'real') byIv.set(iv, [...(byIv.get(iv) || []), c]);
  }
  for (const [iv, mine] of byIv) {
    const rounds = iv.rounds || []; if (!rounds.length) continue;
    const end = rounds.length - 1; const closed = CLOSED.includes(rounds[end].outcome);
    const before = mine.filter((c) => time(c.startedAt) <= time(rounds[end].at)).sort((a, b) => time(b.startedAt) - time(a.startedAt));
    for (const c of before) {
      let i = rounds.findIndex((r) => time(r.at) >= time(c.startedAt));
      if (closed && c === before[0]) i = end;
      const r = rounds[i]; if (!r) continue;
      // Only the newest call takes the newest round's result over its own mark. Earlier calls keep what they were marked.
      out.set(c.id, { ivId: iv.id, outcome: c.outcome && (i !== end || c !== before[0]) ? c.outcome : r.outcome, round: i });
    }
  }
  return out;
}

// The rounds to show, oldest first. "Final round ✓ → Final round ✓ → Offer" is one final round, not two:
// a round that only moved on to the same final round is folded into the one after it.
function shownRounds(iv) {
  const r = iv.rounds || [];
  return r.filter((x, i) => !(x.outcome === 'next' && x.stage === 'final' && r[i + 1] && r[i + 1].stage === 'final'));
}

// One row per interview that has happened: it was closed, a round was marked, its date has passed, or a real call was saved.
function pastInterviews(interviews, calls, now = Date.now()) {
  const res = callResults(interviews, calls); const rows = [];
  for (const iv of (interviews || []).filter((x) => !x.general)) {
    const mine = (calls || []).filter((c) => res.get(c.id).ivId === iv.id && callKind(c) === 'real').sort((a, b) => time(a.startedAt) - time(b.startedAt));
    const passed = iv.when && time(iv.when) < now - 3 * 3600e3;
    if (!mine.length && !(iv.rounds || []).length && !passed && !['done', ...CLOSED].includes(iv.status)) continue;
    const last = Math.max(0, ...mine.map((c) => time(c.startedAt)), passed ? time(iv.when) : 0) || Math.max(0, ...(iv.rounds || []).map((r) => time(r.at)));
    rows.push({ ivId: iv.id, company: iv.company || '', role: iv.role || '', stage: iv.stage || '', at: last ? new Date(last).toISOString() : '',
      result: CLOSED.includes(iv.status) ? iv.status : iv.status === 'done' ? 'done' : 'open',
      rounds: shownRounds(iv).map((r) => ({ stage: r.stage, outcome: r.outcome })),
      movedOn: !(iv.rounds || []).length && mine.some((c) => res.get(c.id).outcome === 'next'), // marked only on the call
      calls: mine.map((c) => ({ id: c.id, startedAt: c.startedAt, title: autoTitle(c) })) });
  }
  // Real calls that are not tied to any interview still count.
  for (const c of calls || []) {
    if (callKind(c) !== 'real' || res.get(c.id).ivId || c.mode === 'sales' || c.mode === 'everyday') continue;
    rows.push({ ivId: '', company: autoTitle(c), role: '', stage: '', at: c.startedAt, result: CLOSED.includes(c.outcome) ? c.outcome : 'open',
      rounds: [], movedOn: c.outcome === 'next', calls: [{ id: c.id, startedAt: c.startedAt, title: autoTitle(c) }] });
  }
  return rows.sort((a, b) => time(b.at) - time(a.at));
}

module.exports = { callResults, pastInterviews, shownRounds, linkOf };
