// Interview prep data: your interviews, their questions, your stories, kept answers and practice tries.
// Saved as one file in %APPDATA%\Kindprep Beta\interviews.json. Fields are only ever added, never removed.
const fs = require('fs');
const { readSaved } = require('./safefile');
const path = require('path');
const { normalize, questionKind, companyNames, vocabFrom, FAMILY, COMPANY_QUESTIONS } = require('./qmatch');
const { matchVocab } = require('./mywords');
const { cuesFrom } = require('./qaimport');

const STAGES = {
  recruiter: 'Recruiter or HR screen',
  behavioral: 'Behavioral',
  technical: 'Technical',
  final: 'Hiring manager or final round',
};

// Target spoken length in seconds, by question type (from the interview skill).
const TARGET = {
  intro: [60, 90], behavioral: [90, 150], project: [60, 120], technical: [30, 120],
  motivation: [45, 60], logistics: [15, 30], weakness: [45, 90], general: [30, 90],
};

// Quick, free guess of a question's type from its words.
function questionType(text) {
  const t = String(text).toLowerCase();
  if (/tell me about yourself|walk me through your (resume|background)|introduce yourself/.test(t)) return 'intro';
  if (/tell me about a time|give (me )?an example|describe a (time|situation)|how do you handle|have you ever|a time when/.test(t)) return 'behavioral';
  if (/weakness|failure|failed|mistake|what would you (do|change) differently/.test(t)) return 'weakness';
  if (/^why\b|why (do you want|this|our|us|here)|what interests you|what do you know about (us|the company)/.test(t)) return 'motivation';
  if (/salary|start date|when can you start|relocat|visa|sponsor|availability|hours/.test(t)) return 'logistics';
  if (/walk me through|your project|what did you (build|design|work on)|which part did you/.test(t)) return 'project';
  if (/how (does|do|would)|what is|explain|calculate|estimate|design a|derive|what happens if|why does/.test(t)) return 'technical';
  return 'general';
}

// Practice sets that don't belong to one interview: technical drills and resume roast.
const DRILLS = {
  tech: { company: 'Technical practice', stage: 'technical' },
  roast: { company: 'Resume roast', stage: 'final' },
};

const id = (p) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

// The words that tell questions apart. Little words ("tell me about a time") and endings ("projects", "designed") are ignored,
// so "Walk me through a project you designed" matches "Tell me about a project you design".
const STOP = new Set(('the and for are was were you your yours can could would will about tell that this with have has had did does our any some '
  + 'time there they them its from into like just also been being more most give describe walk through talk share what how why when where which who '
  + 'whom whose please really kind sort maybe okay yeah great thanks thank sure well one get got us we me my ever let lets youve youre im '
  + 'say wanna gonna something thing things example bit little lot start whats thats theres show showed shown demonstrate demonstrated').split(' '));
// Word endings: "projects", "designed", "challenges", "studies" all come down to one root.
// The final "e" goes too, so "challenge" and "challenges" (or "issue" and "issues") are the same word.
const stem = (w) => {
  if (/ss$/.test(w)) return w; // "class", "process", "weakness": not a plural
  let r = w.replace(/sses$/, 'ss').replace(/(ies|ied)$/, (m) => (w.length - m.length >= 3 ? 'y' : m));
  if (r === w) r = w.replace(/(ings?|edly|ed|es|s)$/, (m) => (w.length - m.length >= 4 ? '' : m));
  return r.length > 4 ? r.replace(/e$/, '') : r;
};
// Words that mean the same thing in an interview question, so a speech-to-text paraphrase still matches.
const SAME = {
  teammate: 'team', teammates: 'team', coworker: 'team', coworkers: 'team', colleague: 'team', colleagues: 'team', group: 'team', groups: 'team',
  disagreement: 'conflict', disagreements: 'conflict', disagree: 'conflict', disagreed: 'conflict', argument: 'conflict', conflicts: 'conflict',
  failure: 'fail', failures: 'fail', failed: 'fail', mistake: 'fail', mistakes: 'fail',
  difficult: 'challeng', hard: 'challeng', obstacle: 'challeng', obstacles: 'challeng', tough: 'challeng', challenging: 'challeng',
  led: 'lead', leader: 'lead', leadership: 'lead', leading: 'lead',
  boss: 'manager', supervisor: 'manager', proudest: 'proud', greatest: 'biggest', hardest: 'challeng', toughest: 'challeng', setback: 'fail', setbacks: 'fail', quickly: 'quick', quick: 'quick', main: 'biggest', favourite: 'favorite', weak: 'weakness', weaknesses: 'weakness', strong: 'strength', strengths: 'strength',
  job: 'role', position: 'role', internship: 'role', company: 'here', organization: 'here',
};
const SOFT = new Set(['biggest', 'best', 'worst', 'top', 'favorite']); // words that only rank the main word
const root = (w) => SAME[w] || stem(w);
function keyWords(text) {
  return new Set((String(text).toLowerCase().replace(/[’']/g, '').match(/[a-z0-9]{3,}/g) || []).filter((w) => !STOP.has(w)).map(root));
}
// How much of the saved question's key words were heard. Needs at least 2 shared key words. A question with only one key word
// ("Why ASP?") must also match most of its plain words ("why", "asp"), or be the only key word they said,
// so "what does an intern at ASP do" doesn't count.
const STORY = /\b(?:tell (?:me|us) about a time|give (?:me |us )?an example|describe (?:a|an) |a time (?:when|where|that)|an example of (?:a time |when )?|share a time)\b/i;
const plainWords = (t) => new Set((String(t).toLowerCase().replace(/[’']/g, '').match(/[a-z0-9]{3,}/g) || []).map(root));
function matchScore(question, heard, h = keyWords(heard)) {
  const w = keyWords(question); let both = 0; for (const x of w) if (h.has(x)) both++;
  if (w.size >= 2) {
    if (both >= 2) return both / w.size;
    // A short saved question whose second key word only says "biggest" or "best", and a heard question that is
    // just the main word: "What are your weaknesses?" for "What is your greatest weakness?".
    // ("Which team are you on?" still doesn't match "a time you worked with a team": "worked" is not a soft word.)
    if (w.size === 2 && both === 1 && h.size === 1) { const [x] = h; return [...w].some((k) => k !== x && SOFT.has(k)) ? 0.6 : 0; }
    return 0;
  }
  if (!both) return 0;
  // One key word on both sides, asked as a story ("Give me an example of when you led" for "a time you showed leadership").
  // A short follow-up ("Who led it?") is not a story prompt, so it still doesn't match.
  if (h.size <= 3 && STORY.test(String(heard)) && STORY.test(String(question))) return 0.8;
  // One shared key word: it still needs most of the plain words too, so short follow-ups ("Why did it fail?") don't match a story.
  const pw = plainWords(question); const ph = plainWords(heard); let p = 0; for (const x of pw) if (ph.has(x)) p++;
  return pw.size && p / pw.size >= (h.size === 1 ? 0.5 : 0.75) ? 1 : 0;
}
const GENERAL_ID = 'iv-general'; // 1.0.10: the About me bank, used by every interview
// Questions about her (not about one company) that the About me bank may answer in any interview.
const PERSONAL = new Set(['intro', 'fiveYears', 'strength', 'weakness']);
const LIVE_MATCH = 0.45; // the same for every bank (0.8.8 asked 60% from other banks)
// A "draft" saved from a call transcript: what she said, as speech-to-text heard it (short, unchecked, names misspelled).
// Kept on the Interview page so she can keep, edit or drop it, but NEVER shown live as a prepared answer.
const FROM_CALL = 'What you said in the call';
const fromCall = (d) => Boolean(d && (d.fromCall || d.model === FROM_CALL));

// Open again (Undo, or Done taken back): the next Start call suggests what it did before, on the round it is on now.
function reopenPick(data, iv) {
  const p = data.lastCallPick; if (!p || p.ivId !== iv.id) return;
  p.stage = iv.stage; if (p.wasReal) { p.kind = 'real'; delete p.wasReal; }
}

class Interviews {
  constructor(dir) { this.file = path.join(dir, 'interviews.json'); this.data = this.load(); }

  load() {
    const empty = { interviews: [], stories: [], activeInterview: '', drills: {} };
    const text = readSaved(this.file, { keep: false }); // throws if the file is locked, so it is never taken for empty
    if (text === null) return empty;
    try {
      const raw = JSON.parse(text);
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('not an object');
      const data = { ...empty, ...raw };
      // A hand-edited or half-synced file: lists that are missing or not lists get empty ones, so nothing crashes.
      // Only missing fields are added; every value that is there stays as it was.
      const list = (x) => (Array.isArray(x) ? x.filter((v) => v && typeof v === 'object') : []);
      data.interviews = list(data.interviews); data.stories = list(data.stories);
      if (!data.drills || typeof data.drills !== 'object') data.drills = {};
      for (const iv of [...data.interviews, ...Object.values(data.drills).filter((v) => v && typeof v === 'object')]) {
        iv.questions = list(iv.questions);
        for (const q of iv.questions) { if (typeof q.text !== 'string') q.text = String(q.text || ''); if (!Array.isArray(q.attempts)) q.attempts = []; }
      }
      // Drafts saved from a call by 0.8.5 and before had only the label: mark them (a field added, nothing removed).
      for (const iv of data.interviews || []) for (const q of iv.questions || []) if (q.draft && q.draft.model === FROM_CALL) q.draft.fromCall = true;
      // 0.8.9: the interview picked for calls is chosen at Start call and cleared when the call ends.
      // The old live interview / bank only become the default choice (the old fields stay in the file).
      if (!('lastCallPick' in data)) {
        const has = (x) => x && x !== 'none' && (data.interviews || []).some((iv) => iv.id === x);
        data.lastCallPick = has(data.liveInterview) ? { ivId: data.liveInterview, kind: 'real' } : has(data.bankInterview) ? { ivId: data.bankInterview, kind: 'practice' } : null;
      }
      return data;
    } catch {
      try { fs.copyFileSync(this.file, `${this.file}.damaged-${Date.now()}`); } catch { /* ignore */ }
      return empty;
    }
  }
  save() {
    if (this.holdSave) return this.data; // a big import saves once at the end
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.data, null, 1));
    fs.renameSync(`${this.file}.tmp`, this.file);
    return this.data;
  }

  get(ivId) {
    if (DRILLS[ivId]) { // made the first time it's used
      this.data.drills = this.data.drills || {};
      if (!this.data.drills[ivId]) this.data.drills[ivId] = { id: ivId, ...DRILLS[ivId], questions: [] };
      return this.data.drills[ivId];
    }
    return this.data.interviews.find((x) => x.id === ivId);
  }
  question(ivId, qId) { return this.get(ivId)?.questions.find((q) => q.id === qId); }

  // ---------- 1.0.10: the About me bank ----------
  // One shared bank for questions about her, her resume, projects, technical topics and diagrams.
  // Every interview uses it; each interview keeps only its own company questions (Why ASP, about the company).
  general() { return this.data.interviews.find((x) => x.id === GENERAL_ID || x.general) || null; }
  ensureGeneral() {
    let g = this.general(); if (g) return g;
    g = { id: GENERAL_ID, general: true, company: 'About me', role: 'Used in every interview', stage: '', status: 'active', questions: [], createdAt: new Date().toISOString() };
    this.data.interviews.push(g); this.save(); return g;
  }
  // Which of an interview's questions fit every interview (not about this company): ids, for "Move to About me".
  suggestGeneral(ivId) {
    const iv = this.get(ivId); if (!iv || iv.general) return [];
    const ctx = this.matchCtx(); const key = ctx.byIv[iv.id] || '';
    const words = (iv.company || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !['and', 'the', 'inc', 'llc', 'products', 'company'].includes(w));
    return iv.questions.filter((q) => {
      if (q.parentId) return false; // follow-ups move with their question
      const S = this.savedInfo(q, ctx);
      if (S.kind && !PERSONAL.has(S.kind)) return false; // Why this company, about the company, questions for them
      if (key && S.named.has(key)) return false;
      const t = q.text.toLowerCase();
      return !words.some((w) => new RegExp(`\\b${w}\\b`).test(t));
    }).map((q) => q.id);
  }
  // Move questions (with their follow-ups) into the About me bank. When the bank already has the same question,
  // the newer kept answer wins and the older one goes into the question's history. Nothing is deleted.
  moveToGeneral(ivId, qIds) {
    const iv = this.get(ivId); if (!iv || iv.general) return { moved: 0, merged: 0 };
    const g = this.ensureGeneral(); const want = new Set(qIds || []);
    const norm = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    const stamp = (a) => Date.parse(a?.at || a?.keptAt || 0) || 0;
    const all = new Set(); for (const id of want) for (const x of this.family(ivId, id)) all.add(x); // the follow-ups go along, at any depth
    const kept = (q) => (q.answer?.approved ? q.answer : null);
    let moved = 0; let merged = 0; const keep = []; const toId = new Map(); // toId: old id to its id in About me
    for (const q of iv.questions) {
      if (!all.has(q.id)) { keep.push(q); continue; }
      const same = !q.parentId && g.questions.find((x) => !x.parentId && norm(x.text) === norm(q.text));
      if (same) {
        toId.set(q.id, same.id);
        // A kept answer always beats a sample. Between two kept ones the newer wins and the other goes into the history.
        const mine = kept(q); const there = kept(same); const older = mine && there ? (stamp(mine) >= stamp(there) ? there : mine) : null;
        same.answer = mine && older !== mine ? mine : there || same.answer || q.answer;
        if (!same.draft && q.draft) same.draft = q.draft;
        const old = older && older.full && older.full !== same.answer.full ? [{ ...older, from: iv.company || '', at: older.at || older.keptAt || new Date().toISOString() }] : [];
        same.history = [...old, ...(same.history || []), ...(q.history || [])];
        same.attempts = [...(same.attempts || []), ...(q.attempts || [])].sort((a, b) => String(a.at).localeCompare(String(b.at)));
        for (const p of q.pictures || []) if (!(same.pictures || []).some((x) => x.file === p.file)) (same.pictures || (same.pictures = [])).push(p);
        if (!same.notes && q.notes) same.notes = q.notes;
        merged++;
      } else { g.questions.push({ ...q, from: q.from || iv.company || '' }); moved++; }
    }
    for (const q of g.questions) if (toId.has(q.parentId)) q.parentId = toId.get(q.parentId);
    iv.questions = keep; this.ctxKey = '';
    this.save(); return { moved, merged };
  }
  // Fix the words of a saved question (what they asked). The answer stays.
  editQuestion(ivId, qId, text) {
    const q = this.question(ivId, qId); const t = String(text || '').trim();
    if (!q || !t) return null;
    if (q.text !== t) { q.history = [...(q.history || []), { question: q.text, at: new Date().toISOString() }]; q.text = t; this.ctxKey = ''; }
    this.save(); return q;
  }

  upsertInterview(iv) {
    const old = iv.id && this.get(iv.id);
    // Small changes (status, date, round type) don't switch which interview you are working on.
    const small = old && Object.keys(iv).every((k) => ['id', 'status', 'when', 'roundType', 'notes', 'rules', 'askThem'].includes(k));
    const prevActive = this.data.activeInterview;
    if (old) Object.assign(old, iv, { questions: old.questions });
    else this.data.interviews.unshift({ id: id('iv'), questions: [], createdAt: new Date().toISOString(), ...iv, questions: [] });
    const saved = old || this.data.interviews[0]; const p = this.data.lastCallPick;
    if (old && p && p.ivId === old.id && iv.status === 'done' && p.kind === 'real') { p.kind = 'practice'; p.wasReal = true; }
    if (old && iv.status === 'active') reopenPick(this.data, old);
    this.data.activeInterview = small ? prevActive : saved.id;
    this.save();
    return saved;
  }
  deleteInterview(ivId) {
    this.data.interviews = this.data.interviews.filter((x) => x.id !== ivId);
    if (this.data.lastCallPick && this.data.lastCallPick.ivId === ivId) this.data.lastCallPick = null; // no pick of a deleted interview
    if (this.callPick && this.callPick.ivId === ivId) this.callPick = { ivId: '', kind: 'practice' };
    if (this.data.activeInterview === ivId) this.data.activeInterview = '';
    return this.save();
  }
  setActive(ivId) { this.data.activeInterview = ivId; return this.save(); }

  // Adds questions, skipping ones already there. source: 'mine' | 'ai' | 'followup' | 'heard'
  // How a round went. 'next' moves the interview to the next stage (answers and notes carry over);
  // 'rejected' and 'offer' close it out. Every round is kept in iv.rounds.
  // Undo the last round: back to the stage it was, open again.
  undoOutcome(ivId) {
    const iv = this.get(ivId); if (!iv || !(iv.rounds || []).length) return null;
    const last = iv.rounds.pop(); iv.stage = last.stage; iv.status = 'active'; if (!iv.when && last.when) iv.when = last.when;
    reopenPick(this.data, iv);
    this.save(); return iv;
  }
  setOutcome(ivId, outcome, nextStage) {
    const iv = this.get(ivId); if (!iv || !['next', 'rejected', 'offer'].includes(outcome)) return null;
    if (outcome !== 'next' && iv.status === outcome) return iv; // already saved: don't add the same round twice
    iv.rounds = [...(iv.rounds || []), { stage: iv.stage, outcome, at: new Date().toISOString(), ...(iv.when ? { when: iv.when } : {}) }]; // when: so Undo can put the date back
    if (outcome === 'next' && STAGES[nextStage]) { iv.stage = nextStage; iv.status = 'active'; iv.when = ''; const p = this.data.lastCallPick; if (p && p.ivId === ivId) p.stage = nextStage; }
    else {
      iv.status = outcome; const p = this.data.lastCallPick;
      if (p && p.ivId === ivId && p.kind !== 'practice') { p.kind = 'practice'; p.wasReal = true; } // it's over: the next Start call suggests practice, not a real interview
    }
    this.save(); return iv;
  }

  // A prep guide pasted in (### Q: ... Points: a | b ... A: ...). Questions get the guide's answer as a sample to review;
  // "### Ask:" lines become questions to ask them. Returns how many were added.
  importGuide(ivId, text) {
    const iv = this.get(ivId); if (!iv) return { questions: 0, ask: 0 };
    const blocks = String(text).split(/\n(?=###\s)/);
    let nq = 0; let na = 0;
    for (const b of blocks) {
      const ask = b.match(/^###\s*Ask:\s*(.+)/m);
      if (ask) { const t = ask[1].trim(); const list = iv.askThem || (iv.askThem = []); if (!list.some((x) => x.text.toLowerCase() === t.toLowerCase())) { list.push({ id: id('a'), text: t }); na++; } continue; }
      const q = b.match(/^###\s*Q:\s*(.+)/m); if (!q) continue;
      const type = (b.match(/^Type:\s*(\w+)/m) || [])[1];
      const [added] = this.addQuestions(ivId, [{ text: q[1].trim(), type: TARGET[type] ? type : undefined }], 'guide');
      const target = added || iv.questions.find((x) => x.text.toLowerCase() === q[1].trim().toLowerCase());
      const full = (b.match(/^A:\s*([\s\S]+?)\s*$/m) || [])[1] || '';
      const cues = ((b.match(/^Points:\s*(.+)$/m) || [])[1] || '').split('|').map((x) => x.trim()).filter(Boolean);
      if (target && (full || cues.length) && !target.answer?.approved) { target.draft = { cues, number: '', storyId: '', full: full.trim(), sources: [], unchecked: [], model: 'Prep guide', at: new Date().toISOString() }; }
      if (added) nq++;
    }
    this.save(); return { questions: nq, ask: na };
  }

  // A file of questions and answers (a PDF, .md or .txt, read by qaimport.js): every question with its answer, and every
  // likely follow-up with its own answer, kept as a follow-up of that question (so a live call shows it when they ask it).
  // Her own answers are kept. If a question already has a different kept answer, nothing is replaced: the file's answer
  // waits next to it as a sample to compare. Bringing in the same file again adds nothing twice.
  // 1.0.9: how many questions in the file have a different answer than the one she already kept. Then the import can ask
  // whether the file's newer answers should replace them (the old ones stay in each question's history).
  changedAnswers(ivId, parsed) {
    const iv = this.get(ivId); if (!iv) return 0;
    const low = (t) => String(t || '').toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
    const tops = new Map(); const fus = new Map();
    for (const x of iv.questions) { if (x.parentId) fus.set(`${x.parentId}\n${low(x.text)}`, x); else if (!tops.has(low(x.text))) tops.set(low(x.text), x); }
    const differs = (q, full) => q && q.answer?.approved && String(full || '').trim() && low(q.answer.full) !== low(full);
    let n = 0;
    for (const item of (parsed && parsed.questions) || []) {
      const q = tops.get(low(item.text)); if (differs(q, item.answer)) n++;
      if (q) for (const f of item.followUps || []) if (differs(fus.get(`${q.id}\n${low(f.text)}`), f.answer)) n++;
    }
    return n;
  }

  importQA(ivId, parsed, { by = 'From your file', source = 'file', replace = false } = {}) {
    const iv = this.get(ivId); if (!iv) return null;
    const r = { questions: 0, answers: 0, followUps: 0, ask: 0, samples: 0, same: 0, pictures: 0 };
    // Pictures from the file (already saved, see main.js) stay with their question. The same picture is not added twice.
    const pin = (q, list) => { for (const p of list || []) if (p && p.file && !(q.pictures || []).some((x) => x.file === p.file)) { (q.pictures || (q.pictures = [])).push({ file: p.file, from: 'file' }); r.pictures++; } };
    const low = (t) => String(t || '').toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
    const sample = (full) => ({ cues: cuesFrom(full), number: '', storyId: '', full, sources: [], unchecked: [], model: by, at: new Date().toISOString() });
    // Keeps the file's answer, or leaves it as a sample when she already kept a different one.
    const give = (q, full, counted) => {
      full = String(full || '').trim(); if (!full) return;
      if (q.answer?.approved) {
        if (low(q.answer.full) === low(full)) { r.same++; return; }
        // 1.0.9: she chose the file's newer answers. Her old one goes into the question's history, so nothing is lost.
        if (replace) { this.keepAnswer(ivId, q.id, { cues: cuesFrom(full), number: '', full, by, keepDraft: true }); r.replaced = (r.replaced || 0) + 1; return; }
        // Only into an empty sample spot, or over an earlier sample from a file. A sample she is editing, or her
        // words from a call, are never replaced.
        if (q.draft && (q.draft.model !== by || q.draft.edited)) return;
        if (!q.draft || low(q.draft.full) !== low(full)) { q.draft = sample(full); r.samples++; }
        return;
      }
      this.keepAnswer(ivId, q.id, { cues: cuesFrom(full), number: '', full, by, keepDraft: true });
      if (counted) r[counted]++;
    };
    // If anything fails partway, the interview goes back to how it was, so nothing half done is saved later.
    const before = JSON.stringify(iv.questions); const beforeAsk = JSON.stringify(iv.askThem || null);
    this.holdSave = true;
    // Looked up once, so a big file into a big interview stays quick.
    const tops = new Map(); const fus = new Map();
    for (const x of iv.questions) { if (x.parentId) { const k = `${x.parentId}\n${low(x.text)}`; if (!fus.has(k)) fus.set(k, x); } else if (!tops.has(low(x.text))) tops.set(low(x.text), x); }
    try {
      for (const item of (parsed && parsed.questions) || []) {
        const text = String(item.text || '').trim(); if (text.length < 6) continue;
        // The same question already here (curly or straight apostrophes, any case) is used, not added again.
        let q = tops.get(low(text)); let added = null;
        if (!q) { [added] = this.addQuestions(ivId, [{ text }], source, { own: true }); q = added; if (q) tops.set(low(q.text), q); } // a follow-up with the same words doesn't block it
        if (!q) continue;
        if (added) r.questions++;
        if (item.ref && !q.ref) q.ref = item.ref;
        if (item.section && !q.section) q.section = item.section;
        if (item.for && !q.askedBy) q.askedBy = item.for;
        if (item.notes && !q.notes) q.notes = String(item.notes);
        pin(q, item.pictures);
        give(q, item.answer, 'answers');
        for (const f of item.followUps || []) {
          const ft = String(f.text || '').trim(); if (ft.length < 4) continue;
          let fq = fus.get(`${q.id}\n${low(ft)}`);
          if (!fq) {
            fq = { id: id('q'), text: ft, type: questionType(ft), source, parentId: q.id, answer: null, attempts: [] };
            fus.set(`${q.id}\n${low(ft)}`, fq);
            // Right after its question and that question's other follow-ups, so the list reads in order.
            let at = iv.questions.indexOf(q);
            while (at + 1 < iv.questions.length && iv.questions[at + 1].parentId === q.id) at++;
            iv.questions.splice(at + 1, 0, fq);
          }
          if (f.who && !fq.askedBy) fq.askedBy = String(f.who).trim();
          pin(fq, f.pictures);
          give(fq, f.answer, 'followUps');
        }
      }
      const list = iv.askThem || (iv.askThem = []);
      for (const t of (parsed && parsed.askThem) || []) {
        const text = String(t || '').trim();
        if (text.length >= 8 && !list.some((x) => low(x.text) === low(text))) { list.push({ id: id('a'), text }); r.ask++; }
      }
    } catch (e) {
      iv.questions = JSON.parse(before); const a = JSON.parse(beforeAsk); if (a) iv.askThem = a; else delete iv.askThem;
      throw e;
    } finally { this.holdSave = false; }
    this.save();
    return r;
  }

  // own: practicing a follow-up on its own (Practice, Answer their follow-up). A kept follow-up of one question
  // ("What was the result?") is not that same question, so it does not stop it from being added.
  addQuestions(ivId, list, source, { own = false } = {}) {
    const iv = this.get(ivId); if (!iv) return [];
    const have = new Set(iv.questions.filter((q) => !own || !q.parentId).map((q) => q.text.toLowerCase().trim()));
    const added = [];
    for (const item of list) {
      const text = String(item.text || item).trim().replace(/^\d+[.)]\s*|^[-*•]\s*/, '');
      if (text.length < 6 || have.has(text.toLowerCase())) continue;
      const q = { id: id('q'), text, type: item.type || questionType(text), source, answer: null, attempts: [] };
      iv.questions.push(q); have.add(text.toLowerCase()); added.push(q);
    }
    this.save();
    return added;
  }
  // Pictures on a question: a diagram, a schematic or a screenshot she adds, or one that came in with a PDF.
  addPicture(ivId, qId, file) {
    const q = this.get(ivId)?.questions.find((x) => x.id === qId); if (!q || !file) return this.save();
    if (!(q.pictures || []).some((x) => x.file === file)) (q.pictures || (q.pictures = [])).push({ file, from: 'mine' });
    return this.save();
  }
  removePicture(ivId, qId, file) {
    const q = this.get(ivId)?.questions.find((x) => x.id === qId);
    if (q && q.pictures) { q.pictures = q.pictures.filter((x) => x.file !== file); if (!q.pictures.length) delete q.pictures; }
    return this.save();
  }
  // Practice questions the AI made from a picture: each comes with the picture and a sample answer to check.
  // Under parentId when they came from a question's picture, otherwise as new questions.
  // afterId: put them (as their own questions) right after that question and its follow-ups, so they sit next to
  // the question the picture came from instead of at the end of a long list.
  addPictureQuestions(ivId, parentId, file, list, afterId = '') {
    const iv = this.get(ivId); if (!iv) return 0;
    const parent = parentId ? iv.questions.find((x) => x.id === parentId) : null;
    const have = new Set(iv.questions.map((q) => `${q.parentId || ''}\n${q.text.toLowerCase().trim()}`));
    let n = 0; let at = parent ? iv.questions.indexOf(parent) : -1;
    if (parent) while (at + 1 < iv.questions.length && iv.questions[at + 1].parentId === parent.id) at++;
    let after = !parent && afterId ? iv.questions.findIndex((x) => x.id === afterId) : -1;
    if (after >= 0) {
      const fam = this.family(ivId, afterId); while (after + 1 < iv.questions.length && fam.has(iv.questions[after + 1].id)) after++;
      // A second Save goes after the first one's questions about the same picture (and their follow-ups), so the order stays.
      const same = (q) => q && !q.parentId && q.source === 'picture' && (q.pictures || []).some((p) => p.file === file);
      while (same(iv.questions[after + 1])) { const f2 = this.family(ivId, iv.questions[after + 1].id); after++; while (after + 1 < iv.questions.length && f2.has(iv.questions[after + 1].id)) after++; }
    }
    for (const item of list || []) {
      const text = String(item.q || '').trim(); const full = String(item.answer || '').trim();
      if (text.length < 6 || have.has(`${parent ? parent.id : ''}\n${text.toLowerCase()}`)) continue;
      const q = { id: id('q'), text, type: questionType(text), source: 'picture', answer: null, attempts: [], pictures: file ? [{ file, from: 'ai' }] : undefined,
        ...(item.where ? { notes: `Where to look: ${item.where}` } : {}),
        ...(full ? { draft: { cues: cuesFrom(full), number: '', storyId: '', full, sources: [], unchecked: [], model: 'From the picture', at: new Date().toISOString() } } : {}) };
      if (!q.pictures) delete q.pictures;
      if (parent) { q.parentId = parent.id; iv.questions.splice(++at, 0, q); } else if (after >= 0) iv.questions.splice(++after, 0, q); else iv.questions.push(q);
      have.add(`${parent ? parent.id : ''}\n${text.toLowerCase()}`); n++;
    }
    this.save(); return n;
  }
  // A question goes with its follow-ups (and theirs), so none are left behind with no question to practice them under.
  family(ivId, qId) {
    const iv = this.get(ivId); const out = new Set([qId]); if (!iv) return out;
    for (let grew = true; grew;) { grew = false; for (const q of iv.questions) if (q.parentId && out.has(q.parentId) && !out.has(q.id)) { out.add(q.id); grew = true; } }
    return out;
  }
  removeQuestion(ivId, qId) { const iv = this.get(ivId); if (iv) { const gone = this.family(ivId, qId); iv.questions = iv.questions.filter((q) => !gone.has(q.id)); } return this.save(); }
  // Undo: puts questions back as they were. A question still in the list is replaced by its old copy (Undo for
  // Remove picture); a missing one goes back right after the question it followed (after), or at its old place.
  restoreQuestions(ivId, items) {
    const iv = this.get(ivId); if (!iv || !Array.isArray(items)) return this.save();
    for (const { q, at, after } of items) {
      if (!q || !q.id) continue;
      const i = iv.questions.findIndex((x) => x.id === q.id);
      // Still there (Undo for Remove picture): only its pictures go back, so an answer kept since stays.
      if (i >= 0) { // only the missing pictures go back, so one added since stays too
        const cur = iv.questions[i]; const have = new Set((cur.pictures || []).map((p) => p.file));
        const back = (q.pictures || []).filter((p) => !have.has(p.file)); if (back.length) cur.pictures = [...(cur.pictures || []), ...back];
        continue;
      }
      const j = after ? iv.questions.findIndex((x) => x.id === after) : -1;
      const pos = after === null ? 0 : j >= 0 ? j + 1 : Math.min(Math.max(0, Number(at) || 0), iv.questions.length);
      iv.questions.splice(pos, 0, q);
    }
    return this.save();
  }
  // Each question with where it was, so Undo can put it back: { q, at, after }.
  snapshot(ivId, ids) {
    const iv = this.get(ivId); if (!iv) return [];
    return iv.questions.map((q, at) => ({ q: JSON.parse(JSON.stringify(q)), at, after: at ? iv.questions[at - 1].id : null })).filter((x) => ids.has(x.q.id));
  }
  // The questions Diagram practice made from one picture, and their follow-ups, all at once. Ones she kept an
  // answer for or practiced stay (with the questions above them). Returns what went, so it can be undone.
  removePictureQuestions(ivId, file) {
    const iv = this.get(ivId); if (!iv || !file) return [];
    const gone = this.pictureQuestionIds(ivId, file);
    const items = this.snapshot(ivId, gone);
    iv.questions = iv.questions.filter((q) => !gone.has(q.id));
    this.save(); return items;
  }
  // The same rule is in the question list (interview.js picGone), for the button's count.
  pictureQuestionIds(ivId, file) {
    const iv = this.get(ivId); if (!iv || !file) return new Set();
    const kept = (q) => q.answer?.approved || (q.attempts || []).length;
    const gone = new Set();
    for (const q of iv.questions) if (q.source === 'picture' && (q.pictures || []).some((p) => p.file === file)) for (const id of this.family(ivId, q.id)) gone.add(id);
    const byId = new Map(iv.questions.map((q) => [q.id, q]));
    // A kept or practiced question stays with the questions above it and its own follow-ups.
    for (const q of iv.questions) if (gone.has(q.id) && kept(q)) {
      for (let x = q; x; x = x.parentId ? byId.get(x.parentId) : null) gone.delete(x.id);
      for (const id of this.family(ivId, q.id)) gone.delete(id);
    }
    return gone;
  }

  // A sample answer the AI wrote, saved so it isn't lost and can show instantly in a live call.
  saveDraft(ivId, qId, draft) {
    const q = this.question(ivId, qId); if (!q) return null;
    const call = fromCall(draft);
    if (!call && fromCall(q.draft)) q.callAnswer = { full: q.draft.full, cues: q.draft.cues, at: q.draft.at }; // her words from the call are kept, not lost
    q.draft = { cues: draft.cues || [], number: draft.number || '', storyId: draft.storyId || '', full: draft.full || '', sources: draft.sources || [], unchecked: draft.unchecked || [], model: draft.model || '', at: new Date().toISOString(), ...(call ? { fromCall: true } : {}) };
    this.save();
    return q;
  }

  // Your approved answer: a cue card (always) and an optional full version.
  // You typed in the sample answer: keep your changes even before you click Keep.
  editDraft(ivId, qId, fields) {
    const q = this.question(ivId, qId); if (!q || !q.draft) return null;
    for (const k of ['cues', 'number', 'full']) if (fields[k] !== undefined) q.draft[k] = k === 'cues' ? [].concat(fields.cues).map(String).filter(Boolean) : String(fields[k]);
    q.draft.edited = true; // her words now: bringing the same file in again never replaces them
    this.save(); return q;
  }
  dropDraft(ivId, qId) { const q = this.question(ivId, qId); if (q && q.draft) { delete q.draft; this.save(); } return q; }

  keepAnswer(ivId, qId, answer) {
    const q = this.question(ivId, qId); if (!q) return null;
    // Every answer you replace is saved in its history (newest first, up to 20), so you can go back to it.
    const old = q.answer?.approved ? q.answer : null;
    const next = { cues: answer.cues || [], number: answer.number || '', storyId: answer.storyId || '', full: answer.full || '', by: answer.by || '', approved: true, keptAt: new Date().toISOString() };
    if (old && !Array.isArray(old.cues)) old.cues = [];
    if (old && (old.full !== next.full || old.cues.join('|') !== next.cues.join('|') || old.number !== next.number)) {
      q.history = [{ cues: old.cues, number: old.number, storyId: old.storyId || '', full: old.full, by: old.by || '', keptAt: old.keptAt || '' }, ...(q.history || [])].slice(0, 20);
    }
    if (q.history) q.history = q.history.filter((h) => h.full !== next.full || (h.cues || []).join('|') !== next.cues.join('|')); // brought back: not listed twice
    q.answer = next;
    if (!answer.keepDraft) delete q.draft; // editing your own answer leaves a new AI sample alone
    this.save();
    return q;
  }
  addAttempt(ivId, qId, attempt) {
    const q = this.question(ivId, qId); if (!q) return null;
    q.attempts.push({ at: new Date().toISOString(), ...attempt });
    this.save();
    return q;
  }

  saveStories(stories) {
    for (const s of stories) {
      const old = s.id && this.data.stories.find((x) => x.id === s.id);
      if (old) Object.assign(old, s); else this.data.stories.push({ id: id('st'), kept: false, ...s });
    }
    return this.save();
  }
  deleteStory(stId) { this.data.stories = this.data.stories.filter((s) => s.id !== stId); return this.save(); }

  // ---------- which interview this call is for ----------
  // One question when a call starts: "Which interview is this?" The answer is the call's pick:
  //   { ivId, kind: 'real' | 'practice' }, or { ivId: '', kind: 'practice' } for "Just practice, any bank".
  // It decides the Q&A bank, whether the call is saved as a real interview, the rules and notes on Live call,
  // and where the call's questions are saved. It is cleared when the call ends (nothing lingers to the next call).
  // The last pick is remembered only as the default choice for the next Start call (lastCallPick).
  // liveInterview and bankInterview (0.8.8 and before) are kept in the file but no longer used.
  validPick(p) {
    if (!p || typeof p !== 'object') return null;
    const iv = p.ivId && !DRILLS[p.ivId] ? this.get(p.ivId) : null;
    if (!iv || iv.general) return { ivId: '', kind: 'practice' };
    const out = { ivId: iv.id, kind: p.kind === 'practice' ? 'practice' : 'real' };
    if (p.stage && STAGES[p.stage]) out.stage = p.stage; // 1.0.10: which round this call is
    return out;
  }
  pick() { return this.inCall ? this.callPick : this.validPick(this.data.lastCallPick); }
  choose(ivId, kind = 'real', stage = '') {
    const p = this.validPick({ ivId: ivId === 'none' ? '' : ivId, kind, stage });
    this.data.lastCallPick = p;
    if (this.inCall) this.callPick = p;
    return this.save();
  }
  // override: a pick for this call only (sales calls have no interview), the default stays as it is.
  beginCall(override = null) { this.inCall = true; this.callPick = this.validPick(override || this.data.lastCallPick) || { ivId: '', kind: 'practice' }; return this.callPick; }
  endCall() { const p = this.callPick; this.inCall = false; this.callPick = null; return p || null; }
  // The interview whose rules, notes and prep show for this call ('' for Just practice). Outside a call: the default pick.
  // Never the interview you last opened (0.8.8 used it quietly).
  liveId() { const p = this.pick(); return p ? p.ivId : ''; }
  // The Q&A bank for exact answers in this call ('' = Just practice, any bank). Never the interview you last practiced.
  bankId() { const p = this.pick(); return p ? p.ivId : ''; }
  // "This call is happening now" / Join call: pick this interview as a real interview.
  setLive(ivId, kind = 'real') { return this.choose(ivId, kind); }
  // The old bank picker: picks the bank, keeps real or practice as it was.
  setBank(ivId) { const p = this.pick(); return this.choose(ivId, p && p.ivId ? p.kind : 'practice'); }

  // ---------- matching a heard question to a saved answer ----------
  // Fact sheet words (project names) help fix misheard words. Set by main when settings load or change.
  setFacts(text) { this.factText = String(text || ''); this.ctxKey = ''; }
  // My words (Settings): her names and terms, so a misheard one in a question still matches (see mywords.js).
  setWords(list) { this.myWords = matchVocab(list); this.ctxKey = ''; }
  matchCtx() {
    const ivs = this.data.interviews;
    const key = `${ivs.length}|${ivs.map((iv) => `${iv.id}:${iv.company}:${iv.questions.length}`).join(',')}|${(this.factText || '').length}|${[...(this.myWords || [])].join(',')}`;
    if (this.ctxKey === key && this.ctx) return this.ctx;
    const companies = []; const byIv = {};
    for (const iv of ivs) { if (iv.general) continue; const c = companyNames(iv.company); if (c) { byIv[iv.id] = c.key; if (!companies.some((x) => x.key === c.key)) companies.push(c); else c.names.forEach((n) => companies.find((x) => x.key === c.key).names.add(n)); } }
    const vocab = vocabFrom([this.factText || '', ...ivs.flatMap((iv) => iv.questions.map((q) => q.text))].join('\n'));
    for (const w of this.myWords || []) vocab.add(w);
    for (const c of companies) vocab.delete(c.key);
    this.ctx = { companies, vocab, byIv, keys: companies.map((c) => c.key), saved: new Map() };
    this.ctxKey = key;
    return this.ctx;
  }
  // A saved question, understood once: its words, its company question kind, and the companies it names.
  savedInfo(q, ctx) {
    const hit = ctx.saved.get(q.text); if (hit) return hit;
    const n = normalize(q.text, ctx);
    const info = { norm: n.text, named: n.named, kind: questionKind(n.text, ctx.keys) || (n.named.size ? 'named' : '') };
    ctx.saved.set(q.text, info);
    return info;
  }

  // Which company question this is ("intro", "whyCompany", ...), or '' (for the question type tag, qtype.js).
  questionKindOf(heard) {
    if (!heard) return '';
    const ctx = this.matchCtx(); return questionKind(normalize(heard, ctx).text, ctx.keys);
  }

  // Every saved answer that may be used for what they asked, with its score. Company questions (about her or the
  // company, see COMPANY_QUESTIONS in qmatch.js) only ever come from this call's interview, or, with no interview
  // picked, from the company they named (or any bank when they named none). Other questions may use any bank.
  scored(heard) {
    const ctx = this.matchCtx(); const H = normalize(heard, ctx); const h = keyWords(H.text);
    const hKind = questionKind(H.text, ctx.keys);
    const picked = this.bankId(); const pickedKey = picked ? ctx.byIv[picked] : '';
    // They named another company than this call's, or this call's company as the other choice ("instead of SpaceX").
    const otherCo = picked && ((H.named.size && !H.named.has(pickedKey)) || H.contrast.has(pickedKey));
    const out = [];
    for (const iv of this.data.interviews) {
      const ivKey = ctx.byIv[iv.id] || '';
      const live = picked ? iv.id === picked : Boolean(ivKey && H.named.has(ivKey));
      const gen = Boolean(iv.general);
      for (const q of iv.questions) {
        if (q.parentId) continue; // a kept follow-up ("What was the result?") belongs to its question: only used by followUpFor
        const kept = Boolean(q.answer?.approved);
        if (!kept && !q.draft?.cues?.length && !q.draft?.full) continue; // a kept answer, or one prepared before the call
        if (!kept && fromCall(q.draft)) continue; // what she said in an earlier call (a transcript): never a live answer
        const S = this.savedInfo(q, ctx);
        const company = Boolean(S.kind);
        if (company && gen && !PERSONAL.has(S.kind)) continue; // the About me bank never answers "Why ASP?"
        if (company && !gen) {
          if (picked && (iv.id !== picked || otherCo)) continue;
          if (!picked && ((H.named.size && !H.named.has(ivKey)) || H.contrast.has(ivKey))) continue;
          if (S.named.size && H.named.size && ![...S.named].some((k) => H.named.has(k))) continue;
        }
        let score = 0; let family = false;
        if (hKind) { // a company question: only a saved company question of the same (or a close) kind
          if (!company) continue;
          family = S.kind !== hKind && (FAMILY[hKind] || []).includes(S.kind);
          score = S.kind === hKind ? 0.95 : family ? 0.7 : (S.kind === 'named' ? matchScore(S.norm, H.text, h) : 0);
        } else if (S.kind && S.kind !== 'named') continue; // a question about her or the company: only by its kind, never by shared words
        else score = matchScore(S.norm, H.text, h);
        const w = keyWords(S.norm); let both = 0; for (const x of w) if (h.has(x)) both++;
        out.push({ question: q, ivId: iv.id, live, gen, kept, company, family, score: score + (kept ? 0.01 : 0),
          loose: both / Math.max(2, Math.min(w.size, h.size)) }); // loose: only for hints to the AI and "next match", never shown as is
      }
    }
    return out.sort((a, b) => (b.live - a.live) || (b.score - a.score));
  }

  // Her saved answers for what they asked, best first, at most n:
  // kept answers (this interview's, then other banks'), then drafts (this interview's, then other banks').
  // Ties: the better score, then the company they named, then an open interview.
  // Weaker matches come after the good ones, so "Next match" can offer them (they are never shown on their own).
  matchCandidates(heard, n = 3) {
    if (!heard) return [];
    const all = this.scored(heard);
    const open = (x) => (['done', 'rejected', 'offer'].includes(this.get(x.ivId)?.status) ? 0 : 1);
    // Her kept answers first (this interview's, then other interviews'), then drafts (this interview's, then others').
    // Company questions only ever come from this interview (see scored()). A close kind ("Why ASP?" for
    // "Why are you a good fit?") comes after the exact kind.
    const tier = (x) => (x.kept ? 0 : 2) + (x.live ? 0 : x.gen ? 0.5 : 1) + (x.family ? 4 : 0); // 1.0.10: then the About me bank
    const order = (a, b) => (tier(a) - tier(b)) || (b.score - a.score) || (open(b) - open(a));
    const good = all.filter((x) => x.score >= LIVE_MATCH).sort(order);
    const weak = all.filter((x) => x.score < LIVE_MATCH && (x.score >= 0.3 || x.loose >= 0.5)).sort((a, b) => (b.score - a.score) || (b.loose - a.loose) || order(a, b));
    const picked = this.bankId(); const seen = new Set(); const out = [];
    for (const x of [...good, ...weak]) {
      const q = x.question; const a = x.kept ? q.answer : q.draft;
      const sig = `${a.full || ''}|${(a.cues || []).join('|')}`; if (seen.has(sig)) continue; seen.add(sig);
      const iv = this.get(x.ivId);
      out.push({ question: q, ivId: x.ivId, company: iv?.company || '', score: x.score, answer: a, prepared: !x.kept, kind: x.kept ? 'kept' : 'draft',
        otherBank: Boolean(picked) && x.ivId !== picked && !x.gen, general: Boolean(x.gen), strong: x.score >= LIVE_MATCH });
      if (out.length >= n) break;
    }
    return out;
  }

  // The saved answer to show word for word, or null (then a fresh AI answer is written).
  matchAnswer(heard) {
    const [best] = this.matchCandidates(heard, 1);
    if (!best || !best.strong) return null;
    const { strong, ...m } = best; return m;
  }

  // The saved question that came closest, even when it was not close enough, so the Live call page can say why
  // ("No saved answer matched. Closest: ... (38%)"). Uses the same score as matchAnswer.
  closest(heard) {
    if (!heard) return null;
    const raw = (x) => Math.max(0, x.score - (x.kept ? 0.01 : 0)); // without the small tie-break bonus for kept answers
    const close = (x) => Math.min(1, Math.max(raw(x), x.loose * 0.99));
    const best = this.scored(heard).sort((a, b) => (close(b) - close(a)) || (b.live - a.live))[0];
    if (!best) return null;
    return { question: best.question.text, ivId: best.ivId, pct: Math.round(close(best) * 100) };
  }

  // Your kept answers that are somewhat like the question, for the AI to reuse word for word where they fit.
  closeAnswers(heard, n = 2) {
    if (!heard) return [];
    const own = this.scored(heard).filter((x) => x.kept && x.question.answer.full && x.loose >= 0.3)
      .sort((a, b) => (b.live - a.live) || (b.score - a.score)).slice(0, n)
      .map((x) => ({ title: `ME'S PREPARED ANSWER to "${x.question.text}"`, text: x.question.answer.full }));
    // "Tell me about yourself" or "your weakness" with no answer in this interview or About me: the AI gets the one
    // from another interview to adapt. It never shows word for word (see scored()).
    const ctx = this.matchCtx(); const kind = this.questionKindOf(heard); const picked = this.bankId();
    if (!picked || own.length || !PERSONAL.has(kind)) return own;
    for (const iv of this.data.interviews) if (iv.id !== picked) for (const q of iv.questions) {
      if (q.parentId || !q.answer?.approved || !q.answer.full || this.savedInfo(q, ctx).kind !== kind) continue;
      return [{ title: `ME'S ANSWER to "${q.text}" from ANOTHER interview${iv.general ? '' : ` (${iv.company})`}. Reuse ME's facts and words for this interview. Never mention that other company`, text: q.answer.full }];
    }
    return own;
  }

  // ---------- kept follow-ups (the Follow-up drill in Practice) ----------
  // Every bank: her interviews and the tech and resume roast sets.
  allSets() { return [...this.data.interviews, ...Object.values(this.data.drills || {}).filter((v) => v && Array.isArray(v.questions))]; }
  // Keeps her answer to a follow-up as a question of its own, linked to the question it follows (parentId).
  // The same follow-up of the same question is updated, not added twice. Returns the follow-up question.
  keepFollowUp(ivId, parentId, text, answer) {
    const iv = this.get(ivId); const parent = this.question(ivId, parentId);
    const t = String(text || '').trim();
    if (!iv || !parent || t.length < 4 || !String(answer?.full || '').trim()) return null;
    let q = iv.questions.find((x) => x.parentId === parentId && x.text.toLowerCase() === t.toLowerCase());
    if (!q) { q = { id: id('q'), text: t, type: questionType(t), source: 'followup', parentId, answer: null, attempts: [] }; iv.questions.push(q); }
    return this.keepAnswer(ivId, q.id, { ...answer, by: answer.by || 'Follow-up drill' });
  }
  // Her kept follow-ups of one question: [{ question, ivId, answer }].
  followUpsOf(parentId) {
    if (!parentId) return [];
    const out = [];
    for (const iv of this.allSets()) for (const q of iv.questions) {
      if (q.parentId === parentId && q.answer?.approved && (q.answer.full || (q.answer.cues || []).length)) out.push({ question: q, ivId: iv.id, answer: q.answer });
    }
    return out;
  }
  // The saved question whose kept follow-ups fit what was asked (even one without a kept answer of its own). '' if none.
  parentFor(heard) {
    if (!heard) return '';
    const parents = new Set(); for (const iv of this.allSets()) for (const q of iv.questions) if (q.parentId && q.answer?.approved) parents.add(q.parentId);
    if (!parents.size) return '';
    const ctx = this.matchCtx(); const H = normalize(heard, ctx); const h = keyWords(H.text);
    const picked = this.bankId(); let best = ''; let score = 0;
    for (const iv of this.allSets()) for (const q of iv.questions) {
      if (!parents.has(q.id)) continue;
      // "Why ASP?" and its follow-ups never answer "Why SpaceX?" (the same rule as scored()).
      if (this.savedInfo(q, ctx).kind && !iv.general && (picked ? iv.id !== picked : H.named.size && !H.named.has(ctx.byIv[iv.id]))) continue;
      const s = matchScore(normalize(q.text, ctx).text, H.text, h);
      if (s > score) { score = s; best = q.id; }
    }
    return score >= LIVE_MATCH ? best : '';
  }
  // Her kept answer for a follow-up of that question, when one fits what they asked; else null. pick: followup.js pickFollowUp.
  followUpFor(parentId, heard, pick) {
    const list = this.followUpsOf(parentId);
    if (!list.length || !heard) return null;
    const r = pick(list.map((x) => ({ q: x.question.text, a: x.answer.full || x.answer.cues.join(' · '), ref: x })), heard);
    return r ? { ...r.item.ref, score: r.score } : null;
  }

  // Progress for one interview: questions with a kept answer and practice tries.
  progress(ivId) {
    const iv = this.get(ivId); if (!iv) return null;
    const qs = iv.questions;
    return { questions: qs.length, kept: qs.filter((q) => q.answer?.approved).length, practiced: qs.filter((q) => q.attempts.length).length, tries: qs.reduce((n, q) => n + q.attempts.length, 0) };
  }
}

// Adds up to 3 new style notes learned from a practice try. Skips repeats; keeps the newest 30.
function mergeStyleNotes(have = [], list, from = '') {
  const seen = new Set(have.map((n) => String(n.text).toLowerCase().trim()));
  const fresh = (Array.isArray(list) ? list : []).map((t) => String(t || '').trim())
    .filter((t) => t.length > 8 && t.length < 200 && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()))
    .slice(0, 3).map((text) => ({ id: id('sn'), text, from: String(from).slice(0, 120), at: new Date().toISOString() }));
  return { all: [...have, ...fresh].slice(-30), fresh };
}

// Your best sentence from a practice try goes into a bank every AI copies. No repeats; newest 20 kept.
function addBestLine(have = [], line, q = '') {
  const t = String(line || '').trim();
  if (t.split(/\s+/).length < 5 || t.length > 300 || have.some((b) => b.line.toLowerCase() === t.toLowerCase())) return null;
  return [...have, { q: String(q).slice(0, 160), line: t, at: new Date().toISOString() }].slice(-20);
}

module.exports = { reopenPick, GENERAL_ID, PERSONAL, COMPANY_QUESTIONS, FROM_CALL, fromCall, matchScore, keyWords, addBestLine, mergeStyleNotes, DRILLS, Interviews, STAGES, TARGET, questionType };
