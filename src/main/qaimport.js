// Reads a document of interview questions and answers (the text of a PDF, or a .md or .txt file) and splits it into
// questions, their answers and their likely follow-ups, each follow-up with its own answer.
// No AI: plain rules, so the same file always gives the same result, and nothing is sent anywhere.
//
// What it understands (the layout of the prep PDFs Claude makes, and most hand-made ones):
//   Part 2. Technical questions for Alex            <- a section (questions under it remember "for Alex")
//   16. What is RF, in your own words? [Q4]          <- a numbered question (a long one may wrap to a second line)
//   So RF means ...                                   <- the answer, any number of paragraphs
//   Likely follow-ups                                 <- the follow-ups of that question start here
//   "Why 13.56 MHz?" (Riya)                           <- a follow-up in quotes, with who may ask it
//   It's one of the ISM bands ...                     <- the follow-up's answer
//   Part 8. Questions to ask them                    <- numbered or bulleted lines here become "Questions to ask them"
//   Part 9. Plain explainers / Appendix / Videos      <- skipped, they are not questions
// It also takes "Q: ... A: ..." pairs, "Follow-up: ..." lines and Markdown headings (### 1. Question).

const QUOTE_OPEN = /^["“„«]/;
const QUOTE_CLOSE = /["”»]/;
const BULLET = /^(?:[-*•·▪◦‣]|•)\s+/;
const TAG = /\s*\[\s*(Q\s*\d+(?:\s*(?:,|and|&|\/)\s*Q?\s*\d+)*)\s*\]\s*$/i; // [Q4] or [Q28, Q37] at the end of a question
const TAG_ONLY = /^\[\s*Q\s*\d+(?:\s*(?:,|and|&|\/)\s*Q?\s*\d+)*\s*\]$/i;
const FOLLOW_MARK = /^(?:likely|possible|probable|expected|common|potential|their|good|top)?\s*follow[\s-]?ups?(?:\s+(?:questions?|to expect))?\s*:?$/i;
const FOLLOW_PREFIX = /^(?:follow[\s-]?up(?:\s+question)?|fu)\s*\d*\s*[:.)-]\s*(.+)$/i;
const SECTION = /^(?:part|section|round|chapter|module)\s+(?:\d{1,3}|[ivx]{1,6}|[a-h])\b\s*[.:)\-–—]?\s*(.*)$/i;
const APPENDIX = /^appendix\b\s*[.:\-–—]?\s*(.*)$/i;
const PICTURE = /^@@picture-(\d{1,4})@@$/; // where a picture sat in a PDF (filetext.js puts it there)
const NUMBERED = /^(?:q(?:uestion)?\s*)?(\d{1,3})\s*[.):]\s+(.+)$/i;
const Q_PREFIX = /^(?:q|question)\s*[:.\-–]\s*(.+)$/i;
const A_PREFIX = /^(?:a|answer|my answer|sample answer)\s*[:.\-–]\s*(.*)$/i;
const PAGE_NUMBER = /^(?:page\s+)?\d{1,3}(?:\s*(?:of|\/)\s*\d{1,3})?$/i;
// Words a question starts with ("Tell me about...", "Why...", "Walk me through...").
const ASKS = /^(?:tell|walk|describe|explain|give|share|talk|what|what's|whats|how|why|when|where|which|who|whom|whose|can|could|do|does|did|have|has|had|is|are|was|were|would|will|should|if|in|imagine|suppose|say|name|list|compare|define|estimate|design|calculate|draw|sketch|outline|discuss|introduce|pitch|teach|help|show|let's|lets|so,?\s+(?:what|how|why|tell))\b/i;
// Sections that are not questions: skipped.
const SKIP_SECTION = /explainer|glossar|appendix|video|watch|resource|reading|links?\b|definition|cheat\s*sheet|vocab|terms\b|where (?:your|my)|research|about the (?:company|team|interviewers?|panel|role)|who(?:'s| is) (?:on the panel|interviewing)|background on|sources|checklist|timeline|schedule|agenda|study (?:plan|list)|what to (?:bring|wear)|thank[- ]you/i;
// Sections of questions she asks them.
const ASK_SECTION = /(?:questions?\s+(?:to|i\s+(?:can|could|will|should|might)|you\s+(?:can|could|should))\s+ask)|(?:ask\s+(?:them|the\s+(?:panel|interviewers?|team)|your\s+interviewers?|us))|(?:questions?\s+for\s+(?:them|the\s+(?:panel|interviewers?|team)))|reverse\s+questions?/i;

const clean = (s) => String(s || '').replace(/ /g, ' ').replace(/[​﻿]/g, '').replace(/\s+/g, ' ').trim();
// Markdown bold and italics around a whole line or phrase: **"Why?"** (Riya) -> "Why?" (Riya).
const unmark = (s) => s.replace(/\*\*|__/g, '').replace(/(^|\s)[*_](\S[^*_]*?)[*_](?=\s|$|[.,:;?!)])/g, '$1$2');
const isQuestionLike = (t) => /\?\s*$/.test(t) || TAG.test(t) || ASKS.test(t.replace(/^["“]/, ''));
const endsSentence = (t) => /[.!?:;"”')\]]$/.test(t);

// Splits a document into lines, each with its Markdown heading level (0 for none) and whether a blank line came before.
function readLines(text) {
  const out = []; let blank = true;
  // A Markdown heading printed in the middle of a line ("...I drafted. ## Part 4. Technical questions") starts its own line.
  const src = String(text || '').replace(/\r\n?/g, '\n')
    .replace(/([.!?:”"')\]])[ \t]+(#{1,6}[ \t]+(?=(?:part|section|round|appendix|chapter)\b|\d{1,3}[.)][ \t]|q[ \t]*\d{1,3}[.)][ \t]))/gi, '$1\n\n$2');
  for (const raw of src.split('\n')) {
    let s = raw.replace(/ /g, ' ').replace(/[​﻿]/g, '').trimEnd(); // not a regex: a long run of spaces would freeze the app
    if (!s.trim()) { blank = true; continue; }
    s = s.trim();
    let level = 0; const h = s.match(/^(#{1,6})\s+(.*)$/); if (h) { level = h[1].length; s = h[2]; }
    s = s.replace(/^>\s?/, '');
    s = clean(unmark(s));
    if (!s || PAGE_NUMBER.test(s) || /^[-=_*]{3,}$/.test(s)) { blank = true; continue; }
    out.push({ text: s, raw: raw.trim(), level, blankBefore: blank }); blank = false;
  }
  return out;
}

// How wide a full line is in this document, so a short line can be read as the end of a paragraph
// and a long question can be read as wrapping onto the next line.
function wrapWidth(lines) {
  const lens = lines.map((l) => l.raw.length).filter((n) => n > 20).sort((a, b) => a - b);
  if (lens.length < 8) return 0; // too little text to tell; treat every line as its own paragraph
  return lens[Math.floor(lens.length * 0.9)];
}

// Joins wrapped lines into paragraphs. A line ends a paragraph when a blank line follows, or when it is clearly
// shorter than a full line and ends a sentence.
function paragraphs(list, W, gaps = false) {
  const paras = []; let cur = '';
  list.forEach((l, i) => {
    const t = l.text;
    if (!cur) cur = t;
    else if (/[A-Za-z]-$/.test(cur) && /^[a-z]/.test(t)) cur += t; // "Re-" + "running" -> "Re-running"
    else cur += ` ${t}`;
    const next = list[i + 1];
    const short = !W || l.raw.length < W * 0.82;
    // When the document marks paragraphs with blank lines, only those (and list items) end a paragraph.
    const ends = !next || next.blankBefore || BULLET.test(next.text) || /^\d{1,3}[.)]\s/.test(next.text) || (!gaps && ((short && endsSentence(t)) || (BULLET.test(t) && short)));
    if (ends) { paras.push(cur); cur = ''; }
  });
  if (cur) paras.push(cur);
  return paras.map((p) => p.replace(BULLET, '• ')).filter(Boolean);
}

// True when line i starts a new paragraph: a blank line before it, or the line before it was short and ended a sentence.
function startsParagraph(lines, i, W) {
  if (i === 0 || lines[i].blankBefore || lines[i].level) return true;
  const prev = lines[i - 1];
  if (prev.level || FOLLOW_MARK.test(prev.text)) return true;
  return (!W || prev.raw.length < W * 0.82) && endsSentence(prev.text);
}

// A short cue card from a full answer: the opening words of the first sentences, so the live captions have cues.
function cuesFrom(full) {
  const sentences = String(full || '').split(/\n+/).flatMap((p) => p.split(/(?<=[.!?])\s+/)).map((s) => s.trim()).filter((s) => s.length > 3);
  return sentences.slice(0, 4).map((s) => {
    const w = s.replace(/^(?:so|and|but|also|then|honestly|well|okay|ok|yeah),?\s+/i, '').split(/\s+/);
    return w.slice(0, 8).join(' ').replace(/[,.;:]$/, '');
  }).filter(Boolean);
}

// Who a section is for: "Technical questions for Alex" -> "Alex".
function sectionFor(title) {
  const m = String(title || '').match(/\bfor\s+([A-Z][\w'’.-]*(?:\s+[A-Z][\w'’.-]*)?)\s*$/);
  return m && !/^(the|this|your|my|our)$/i.test(m[1]) ? m[1] : '';
}

// A follow-up in quotes: "Why 13.56 MHz?" (Riya). Returns { text, who, used } or null. used: how many lines it took.
function quotedFollowUp(lines, i, W) {
  const first = lines[i].text.replace(BULLET, '');
  if (!QUOTE_OPEN.test(first)) return null;
  let body = first.replace(QUOTE_OPEN, ''); let used = 1;
  while (!QUOTE_CLOSE.test(body) && used < 4 && lines[i + used] && !lines[i + used].blankBefore) { body += ` ${lines[i + used].text}`; used++; }
  const close = body.search(QUOTE_CLOSE); if (close < 0) return null;
  let text = clean(body.slice(0, close)); const rest = clean(body.slice(close + 1));
  // (Riya) after the quote. A PDF can print a symbol from inside the quote just after it ("cos ?"φ (Alex)): put it back.
  const m = rest.match(/^([^\s()A-Za-z0-9]{0,2})\s*(?:\(([^()]{1,40})\))?\s*\.?$/);
  if (!m) return null; // a quote inside a sentence, not a follow-up heading
  const who = m[2] || '';
  if (m[1]) text = /\?$/.test(text) ? `${text.replace(/\s*\?$/, '')} ${m[1]}?` : `${text} ${m[1]}`;
  if (text.length < 4 || text.length > 300) return null;
  if (!/\?$/.test(text) && !who && !ASKS.test(text)) return null;
  // With no (name) after it, the quote must start its own paragraph: "Question to ask: “...?”" is part of a sentence.
  if (!who && (!startsParagraph(lines, i, W) || /:$/.test(lines[i - 1]?.text || ''))) return null;
  return { text, who: clean(who), used };
}

// A follow-up written as a plain line ending in a question mark, under a "Likely follow-ups" heading:
//   Which classes have you taken? (Riya)
function plainFollowUp(lines, i, W) {
  const l = lines[i]; const t = l.text.replace(BULLET, '');
  const m = t.match(/^(.{6,300}?\?)\s*(?:\(([^()]{1,40})\))?\s*$/); if (!m) return null;
  if (W && l.raw.length >= W * 0.97 && !m[2]) return null; // a full-width line is the middle of a paragraph
  return { text: clean(m[1]), who: clean(m[2] || ''), used: 1 };
}

// Notes for her eyes only, inside a question: "Options list, for you to read, not to say".
const NOTES_MARK = /\b(?:for you to read|not to say|not for saying|notes? (?:for|to) (?:you|yourself|me)|reminders? for (?:you|me)|don'?t say (?:this|these))\b/i;

// The last words of a long question can land at the start of its answer ("prevention? [Q2]"). Put them back.
function mendWrap(text, answer) {
  const m = !/[?.!”"]$/.test(text) && answer.match(/^((?:(?!\.\s)[^\n?!]){1,90}\?)[ \t]*(\[Q\d+\])?[ \t]*(?:\n+|$)/);
  if (m) return { text: `${text} ${m[1]}`, answer: answer.slice(m[0].length).replace(/^\[Q\d+\]\s*/, '') };
  return { text, answer: answer.replace(/^\[Q\d+\]\s*/, '') };
}

function parseQA(text) {
  const lines = readLines(text);
  const W = wrapWidth(lines);
  const gaps = lines.filter((l, i) => i > 0 && l.blankBefore).length > lines.length * 0.08; // paragraphs are marked with blank lines
  const questions = []; const askThem = []; const skipped = [];
  let mode = 'q'; let section = ''; let sectionFresh = true; let lastNum = 0;
  let cur = null; let fu = null; let inFollow = false; let ask = null;
  let answerOpen = false; // a "Q:" question waits for its "A:" or its first answer line

  let inNotes = false; // lines under a notes heading go to the question's notes, not to an answer
  let pics = []; // pictures from a PDF that come before their question: they go to the next question
  const closeFollow = () => { if (fu && cur) { cur.followUps.push(fu); } fu = null; };
  const closeQuestion = () => { closeFollow(); if (cur) questions.push(cur); cur = null; inFollow = false; inNotes = false; answerOpen = false; };
  const closeAsk = () => { if (ask) { const t = clean(ask.replace(/^\d{1,3}\s*[.)]\s*/, '').replace(BULLET, '')); if (t.length >= 8) askThem.push(t); } ask = null; };
  const startSection = (title) => {
    closeQuestion(); closeAsk();
    section = clean(title); sectionFresh = true;
    mode = SKIP_SECTION.test(section) ? 'skip' : ASK_SECTION.test(section) ? 'ask' : 'q';
    if (mode === 'skip' && section) skipped.push(section);
  };
  const startQuestion = (num, title, ref = '') => {
    closeQuestion();
    const tag = title.match(TAG);
    cur = { num, text: clean(title.replace(TAG, '')), ref: clean(ref || (tag ? tag[1] : '')).replace(/\s+/g, ''), section, for: sectionFor(section), lines: [], notes: [], followUps: [], pictures: pics };
    pics = [];
    if (num) lastNum = num; sectionFresh = false;
  };

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]; const t = l.text;

    // A picture from a PDF (see filetext.js): it stays with the question it sits under, or the next one.
    const pic = t.match(PICTURE);
    if (pic) {
      const n = Number(pic[1]);
      if (mode !== 'q') continue;
      const next = lines[i + 1] && lines[i + 1].text;
      const beforeNext = !cur || (next && (NUMBERED.test(next) || Q_PREFIX.test(next)) && (cur.lines.length || fu));
      if (beforeNext) pics.push(n); else (fu || cur).pictures = [...((fu || cur).pictures || []), n];
      continue;
    }

    // A section heading: "Part 3. Technical questions for Riya", "Appendix ...", or a # / ## Markdown heading.
    const sec = t.match(SECTION) || t.match(APPENDIX);
    const mdSection = l.level && l.level <= 2 && !NUMBERED.test(t) && !(l.level === 2 && isQuestionLike(t) && /\?$/.test(t));
    const secTitle = sec ? sec[1] : '';
    // A heading is short, starts its title with a capital and doesn't end like a sentence.
    const realSection = sec && t.length <= 90 && (!secTitle || /^[A-Z0-9"“(]/.test(secTitle)) && !/[,;.]$/.test(t)
      && (l.level || !W || l.raw.length < W * 0.75 || startsParagraph(lines, i, W));
    if (realSection || mdSection) {
      if (i === 0 && l.level === 1) continue; // the document title
      startSection(sec ? (APPENDIX.test(t) ? `Appendix ${sec[1]}` : sec[1] || t) : t);
      continue;
    }

    if (mode === 'skip') continue;

    // A ### heading that isn't a question ("### Behavioral"): a new part inside this section, so numbering can restart.
    if (l.level === 3 && !NUMBERED.test(t) && !isQuestionLike(t) && !FOLLOW_MARK.test(t) && !/^for\s+/i.test(t)) {
      if (mode === 'q') { closeQuestion(); sectionFresh = true; }
      continue;
    }

    if (mode === 'ask') {
      const item = t.match(/^\d{1,3}\s*[.)]\s+/) || BULLET.test(l.raw.replace(/^>\s?/, '')) || BULLET.test(t);
      if (item) { closeAsk(); ask = t; continue; }
      if (ask && !/[?.!]$/.test(ask) && !l.blankBefore) { ask += ` ${t}`; continue; }
      closeAsk(); // a sub-heading ("For Alex") or a note: not a question to ask
      continue;
    }

    // A numbered question: "16. What is RF?" (also "Q16." and "### 16. ...").
    const num = t.match(NUMBERED);
    if (num && !BULLET.test(l.raw)) {
      const n = Number(num[1]);
      let title = num[2]; let used = 0;
      // A long question wraps: keep reading while the line is full width and the question hasn't ended.
      let width = l.raw.length;
      while (W && width >= W * 0.72 && !/[?.!\]]$/.test(title) && lines[i + used + 1] && !lines[i + used + 1].blankBefore && used < 2) {
        const nx = lines[i + used + 1].text;
        if (NUMBERED.test(nx) || FOLLOW_MARK.test(nx) || QUOTE_OPEN.test(nx)) break;
        title += ` ${nx}`; width = lines[i + used + 1].raw.length; used++;
      }
      if (lines[i + used + 1] && TAG_ONLY.test(lines[i + used + 1].text)) { title += ` ${lines[i + used + 1].text}`; used++; }
      // "5." inside the answer to question 60 is a list, not a question. So is a numbered line right under another
      // numbered line inside an answer, when the file marks its paragraphs with blank lines.
      const prev = lines[i - 1];
      const inList = gaps && cur && !l.blankBefore && (cur.lines.length || fu || inNotes) && prev && /^\d{1,3}\s*[.)]\s/.test(prev.text) && !/\?\s*(?:\[[^\]]*\])?$/.test(title);
      const okNumber = (sectionFresh || n > lastNum) && !inList && (!inNotes || n === lastNum + 1);
      if (okNumber && isQuestionLike(title) && title.length >= 6) {
        startQuestion(n, title); i += used; continue;
      }
    }

    // A Markdown heading that is a question, with no number: "### Why ASP?"
    if (l.level >= 3 && mode === 'q' && isQuestionLike(t) && !FOLLOW_MARK.test(t)) { startQuestion(0, t); continue; }

    // "Q: Why ASP?" then "A: ..."
    const qp = t.match(Q_PREFIX);
    if (qp && isQuestionLike(qp[1])) { startQuestion(0, qp[1]); answerOpen = true; continue; }

    if (!cur) continue; // text before the first question of a section (an introduction): not an answer

    if (FOLLOW_MARK.test(t)) { closeFollow(); inFollow = true; inNotes = false; continue; }
    const notesHead = (NOTES_MARK.test(t) && t.length <= 90 && !/[.?!]$/.test(t) && startsParagraph(lines, i, W));
    if (notesHead) { closeFollow(); inFollow = false; inNotes = true; cur.notes.push({ ...l, text: t, blankBefore: true }); continue; }
    if (inNotes) { cur.notes.push(l); continue; }
    if (l.level >= 4 && !isQuestionLike(t)) continue; // a small heading ("#### My answer") is not part of the answer
    if (l.level >= 3 && /^for\s+/i.test(t)) continue;

    let f = null;
    const fp = t.match(FOLLOW_PREFIX);
    if (fp) {
      const who = (fp[1].match(/\(([^()]{1,40})\)\s*$/) || [])[1] || '';
      f = { text: clean(fp[1].replace(/\s*\(([^()]{1,40})\)\s*$/, '')).replace(/^["“](.*)["”]$/, '$1'), who: clean(who), used: 1 };
    } else if (inFollow) {
      f = quotedFollowUp(lines, i, W);
      if (!f && startsParagraph(lines, i, W)) f = plainFollowUp(lines, i, W);
    }
    if (f && f.text.length >= 4) {
      closeFollow(); inFollow = true;
      fu = { text: f.text, who: f.who, lines: [] }; i += f.used - 1; continue;
    }

    let line = l;
    const ap = t.match(A_PREFIX);
    if (ap && (answerOpen || !cur.lines.length)) { answerOpen = false; if (!ap[1]) continue; line = { ...l, text: ap[1] }; }
    answerOpen = false;
    (fu ? fu.lines : cur.lines).push(line);
  }
  closeQuestion(); closeAsk();

  const out = questions.map((q) => {
    let answer = paragraphs(q.lines, W, gaps).join('\n\n');
    const followUps = q.followUps.map((x) => ({ text: x.text, who: x.who, answer: paragraphs(x.lines, W, gaps).join('\n\n'), ...(x.pictures && x.pictures.length ? { pictures: x.pictures } : {}) }));
    const notes = paragraphs(q.notes, W, gaps).join('\n\n');
    const fixed = mendWrap(q.text, answer); answer = fixed.answer;
    for (const x of followUps) Object.assign(x, mendWrap(x.text, x.answer));
    return { num: q.num, text: fixed.text, ref: q.ref, section: q.section, for: q.for, answer, followUps, ...(notes ? { notes } : {}), ...(q.pictures.length ? { pictures: q.pictures } : {}) };
  }).filter((q) => q.text.length >= 6);
  return { questions: out, askThem, skipped };
}

// Short summary for the message after an import.
// A paste only brings in answers when it clearly is a prep doc: every answer reads like an answer (long, not a
// question, not the next numbered line), and the text has a doc's shape (headings, "Answer" lines or follow-ups),
// with no question before the first one it found (a title or intro is fine). Anything else stays one question per line, as before.
function pasteLooksLikeQA(text, parsed) {
  const qs = (parsed && parsed.questions) || [];
  const answered = qs.filter((q) => q.answer);
  if (!qs.length || answered.length < Math.max(1, qs.length / 2)) return false;
  for (const q of answered) {
    const first = String(q.answer).split(/\n\s*\n/)[0].trim();
    if (String(q.answer).trim().length < 40) return false;
    if (NUMBERED.test(first) || Q_PREFIX.test(first) || (/\?\s*$/.test(first) && first.length < 160)) return false;
    if (/^[a-z]/.test(first)) return false; // the second line of a wrapped question
    if (q.num && String(q.answer).split(/\n\s*\n/).some((p) => Number((p.trim().match(/^(\d{1,3})\s*[.)]\s/) || [])[1]) === q.num + 1)) return false; // the next question swallowed
  }
  const listy = answered.filter((q) => { const f = String(q.answer).split(/\n\s*\n/)[0].trim(); return !/[.!"”')\]]$/.test(f) || (!/[.!?]\s+\S/.test(f) && f.length < 120 && (ASKS.test(f) || /^(?:a|an|the|your|my)\s/i.test(f))); });
  if (listy.length * 2 > answered.length) return false; // most "answers" are list lines, not answers
  if (answered.reduce((n, q) => n + String(q.answer).trim().length, 0) / answered.length < 120) return false; // real answers are a few sentences
  const lines = readLines(text);
  const shaped = lines.some((l) => l.level) || lines.some((l) => /^(?:a\s*:|(?:my |sample )?answer\b)/i.test(l.text) || FOLLOW_MARK.test(l.text))
    || qs.some((q) => (q.followUps || []).length);
  if (!shaped) return false;
  if (lines.some((l) => l.level)) return true; // a doc with headings may open with a short intro
  const firstQ = qs[0].text.toLowerCase().slice(0, 30);
  for (const l of lines) {
    if (l.text.toLowerCase().includes(firstQ)) break;
    if (isQuestionLike(l.text) || NUMBERED.test(l.text)) return false; // a question before the first one: a plain list, not a doc
  }
  return true;
}

function importSummary(parsed) {
  const q = parsed.questions.length;
  const a = parsed.questions.filter((x) => x.answer).length;
  const f = parsed.questions.reduce((n, x) => n + x.followUps.length, 0);
  return { questions: q, answers: a, followUps: f, ask: parsed.askThem.length };
}

module.exports = { PICTURE, mendWrap, parseQA, pasteLooksLikeQA, importSummary, cuesFrom, readLines, wrapWidth, paragraphs, sectionFor };
