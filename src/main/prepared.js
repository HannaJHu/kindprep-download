// Which recent line of the call to look up in her saved answers (her Q&A banks).
// In practice calls she often reads the question out loud herself, so it is labeled ME, not THEM.
// Her own lines only count when they look like a question, and only the question part is matched,
// so her answer (which shares words with many saved questions) never pulls up a different saved answer.
const { similar } = require('./turns');
const { isQuestion } = require('./question');

const LEAD = /^(?:(?:so|okay|ok|alright|all right|great|and|now|um|uh|well|next|first|then|question|(?:the|my|next|first|this|here is the|here's the) question(?: is)?|question is)[,.:]?\s+)*/i;
const QWORD = /^(what|what's|whats|how|how's|why|when|where|which|who|whose|can|could|would|will|do|does|did|is|are|was|were|have|has|should|tell me|walk me through|describe|explain|give me an example|talk (?:to me )?about)\b/i;

const sentences = (t) => String(t || '').trim().split(/(?<=[.!?])\s+/).filter(Boolean);
// "What I did was..." and "How we fixed it..." start like questions but are her answer.
const STATEMENT = /^(?:what|how|why|when|where|which|who)\s+(?:i|we|my|our|i'm|im|i've)\b/i;
const isAsk = (s) => { const t = s.replace(LEAD, ''); return /\?\s*$/.test(s) || (QWORD.test(t) && !STATEMENT.test(t)); };

// The question in one of her lines ('' when there is none). Only the first 3 sentences are looked at:
// she reads the question first and then starts her answer. With no punctuation (free speech-to-text)
// the start of the line is used, if it starts like a question.
function questionPart(text) {
  const all = sentences(text);
  if (!all.length) return '';
  if (all.length === 1 && !/[.!?]/.test(all[0].slice(0, -1))) {
    const s = all[0];
    if (!isAsk(s)) return '';
    return s.split(/\s+/).slice(0, 30).join(' ');
  }
  const asks = all.slice(0, 3).filter(isAsk);
  return asks.join(' ');
}

// Is this line of hers a question worth looking up by itself (hands-free mode)?
const looksLikeQuestion = (text) => Boolean(questionPart(text)) && String(text).trim().split(/\s+/).length >= 3;

// ---------- she asks it in her own words ----------
// When their question was missed (quiet or misheard), she can say it herself and tap:
// "So you're asking what the hardest part was?", "The question is how I'd test a motor driver".
// Words she says before the question itself. Removed, so only the question is matched and answered.
const RESTATE = /^(?:(?:so|okay|ok|um|uh|right|sure|yeah|alright|and|great question|good question)[,.]?\s+)*(?:(?:so |and )?(?:you'?re|you are) (?:asking|wondering|curious)(?: (?:me )?(?:about|if|whether))?|(?:you|do you) mean(?: like)?|(?:so )?(?:the|your) question (?:is|was)|(?:so )?(?:what )?you(?:'re| are)? want(?:ing)? to know(?: (?:about|if|whether))?|just to make sure(?: i (?:understand|got (?:it|that)|heard (?:you|that)(?: right)?))?(?:,? you(?:'re| are) asking)?|if i understand(?: (?:you|that|the question))?(?: correctly| right)?(?:,? you(?:'re| are) asking)?|(?:just )?to clarify(?:,? you(?:'re| are) asking)?|let me make sure i (?:understand|got (?:it|that))(?:,? you(?:'re| are) asking)?)[,:]?\s*/i;
const fresh30 = (t, now) => !t.end || now - t.end <= RECENT_MS;

// Her newest line, when it comes after their last line and reads as a question or as her saying their question back.
// Returns { text, cue } (text: only the question, cue words removed) or null.
// Not when she has started answering ("So what I did was..."), and not when she reads the answer on screen.
function herRestated(turns, { lastAnswer = '', now = Date.now() } = {}) {
  const list = turns || [];
  const t = list[list.length - 1];
  if (!t || t.speaker !== 'me' || !t.text || !fresh30(t, now)) return null;
  const raw = String(t.text).replace(/[’`]/g, "'").trim();
  // A cue anywhere in her first sentences: "Okay. So you're asking what the hardest part was?"
  const parts = sentences(raw);
  for (let i = 0; i < Math.min(parts.length, 3); i++) {
    const m = parts[i].match(RESTATE);
    if (m && m[0].trim()) {
      let rest = parts[i].slice(m[0].length).replace(/^[,\s]+/, '');
      const again = rest.match(RESTATE); if (again && again[0].trim()) rest = rest.slice(again[0].length); // "If I understand, you want to know..."
      const q = [rest, ...(/[?]\s*$/.test(parts[i]) ? [] : parts.slice(i + 1, i + 2).filter((x) => /\?\s*$/.test(x)))]
        .join(' ').replace(/^(?:that|like|if|whether|about)\s+/i, '').replace(/[,\s]+$/, '').trim();
      if (q.split(/\s+/).length >= 2) return { text: q.split(/\s+/).slice(0, 30).join(' '), cue: true };
    }
  }
  // Reading the answer on screen out loud is not a question of hers.
  if (lastAnswer && raw.split(/\s+/).length >= 8 && similar(raw, lastAnswer) > 0.5) return null;
  // No cue: only when their last line was not a question (quiet, misheard, "mm hmm"). After a real question of theirs,
  // a question of hers is her asking them something ("Where should I start?"), not the question to answer.
  let theirs = null; for (let i = list.length - 2; i >= 0; i--) if (list[i].speaker === 'them') { theirs = list[i]; break; }
  if (theirs && fresh30(theirs, now) && isQuestion(String(theirs.text || '')) !== 'no') return null;
  // No cue: only a real question of hers ("What was the hardest part of the project?"), never a tag like "right?".
  const q = questionPart(raw);
  if (!q) return null;
  const plain = q.replace(/(?:,?\s*(?:right|you know|okay|ok|yeah|correct|isn't it|does that make sense|make sense))\?\s*$/i, '').trim();
  const tagged = plain !== q.trim(); // "...we built a pod, right?" is her answer with a tag, not a question
  const starts = QWORD.test(plain.replace(LEAD, '')) && !STATEMENT.test(plain.replace(LEAD, ''));
  // Her asking THEM to repeat or explain ("Sorry, what do you mean?") is not the question to answer: theirs is.
  if (/^(?:sorry|pardon|is that what you mean|what do you mean|did you mean|do you mean|can you (?:repeat|say that|rephrase|clarify)|could you (?:repeat|say that|rephrase|clarify)|what was the question|what did you say|does that (?:answer|make sense)|is that (?:okay|ok|right|correct|good|what you)|am i (?:right|making sense)|should i|(?:sure,? )?(?:where|how) should i (?:start|begin)|(?:do|would) you (?:want|like|prefer)|can i|could i|may i|is it (?:okay|ok|alright) if|how (?:much|long|deep) (?:detail|time|should)|how much do you want)\b/i.test(plain.replace(LEAD, ''))) return null;
  if (plain.split(/\s+/).length < 3 || ((tagged || !/\?\s*$/.test(q)) && !starts)) return null;
  return { text: plain.replace(LEAD, '').trim() || plain, cue: false };
}

// turns: the call transcript [{ speaker, text }]. match(text) -> saved answer or null.
// source: 'auto' (they just finished a line), 'auto-me' (she just finished a line), anything else = she tapped.
// lastAnswer: the answer on screen now, so reading it out loud never triggers another one.
// Returns { prepared, heard, from: 'them'|'me' } or null.
const RECENT_MS = 30000; // their question counts for about 30 s
// shown: the answer on screen (for taps), so reading it out loud is never taken as her question.
function findPrepared({ turns, source, match, lastAnswer = '', shown = '', now = Date.now() }) {
  const list = turns || [];
  const reading = (t) => lastAnswer && similar(t, lastAnswer) > 0.5;
  if (source === 'auto') {
    let last = null; for (let i = list.length - 1; i >= 0; i--) if (list[i].speaker === 'them') { last = list[i]; break; }
    const m = last && match(last.text);
    return m ? { prepared: m, heard: last.text, from: 'them' } : null;
  }
  if (source === 'auto-me') {
    const t = list[list.length - 1];
    if (!t || t.speaker !== 'me' || reading(t.text)) return null;
    const q = questionPart(t.text); if (!q) return null;
    const m = match(q);
    return m ? { prepared: m, heard: q, from: 'me' } : null;
  }
  // Tapped. Their newest question in the last ~30 s is the one to answer, even when she has started answering
  // ("So what I did was..."): her line is never picked over their question.
  // Only when they asked nothing lately does her own line count, and only if it reads as a question
  // (in practice calls she reads the question out loud herself).
  // An older question is never answered instead, so a new question with no saved answer gets a fresh AI answer.
  // 0.9.1: she said the question herself after their last line ("So you're asking what the hardest part was?"):
  // her words are the question (their audio may have been quiet or misheard). Her answer never counts as one.
  const mine = herRestated(list, { lastAnswer: shown || lastAnswer, now });
  if (mine) { const m = match(mine.text); return m ? { prepared: m, heard: mine.text, from: 'me', restated: true } : null; }
  const recent = list.slice(-6).reverse();
  const fresh = (t) => !t.end || now - t.end <= RECENT_MS;
  const theirs = recent.filter((t) => t.speaker === 'them' && fresh(t));
  const ask = theirs.find((t) => isQuestion(t.text) !== 'no');
  if (ask) { const m = match(ask.text); return m ? { prepared: m, heard: ask.text, from: 'them' } : null; }
  for (const t of recent) {
    if (t.speaker !== 'me' || reading(t.text)) continue;
    const q = questionPart(t.text); if (!q) continue;
    const m = match(q);
    return m ? { prepared: m, heard: q, from: 'me' } : null;
  }
  // No line looks like a question: try their recent lines whole, newest first (a question without question words).
  // Her whole lines only when they said nothing lately (their voice can land in her mic on laptop speakers).
  for (const t of theirs) { const m = match(t.text); if (m) return { prepared: m, heard: t.text, from: 'them' }; }
  if (!theirs.length) {
    for (const t of recent) {
      if (t.speaker !== 'me' || reading(t.text) || !fresh(t)) continue;
      const m = match(t.text);
      if (m) return { prepared: m, heard: t.text, from: 'me' };
    }
  }
  return null;
}

module.exports = { questionPart, looksLikeQuestion, findPrepared, herRestated, RECENT_MS };
