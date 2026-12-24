// My words: her personal dictionary (Settings, Calls and audio). Names and project words speech-to-text often gets
// wrong ("SolarXite", "Halbach array", "Ansys Maxwell"). They feed three places:
// 1. Deepgram key terms, so the words are heard right (merged with the other key terms and her name, no repeats, capped).
// 2. The question matcher's list of her words, so a misheard word in a question still matches (qmatch.js).
// 3. The AI's instructions: these words are hers and the transcript may have them misheard.

// Deepgram key term prompting: each term is short, and the list is kept small (deepgram.js cleans and caps it too).
const MAX_TERMS = 100; // 1.0.10: Deepgram Nova-3 takes up to 100 key terms
const MAX_WORDS = 100; // the most My words she can keep

// One word or short phrase, tidied. '' when it is not usable.
function cleanWord(w) {
  const t = String(w || '').replace(/[^\p{L}\p{N} .+#&/'-]/gu, ' ').replace(/\s+/g, ' ').trim();
  return t.length >= 2 && t.length <= 40 && /\p{L}/u.test(t) ? t : '';
}

// Her list, tidied: no blanks, no repeats (ignoring case; the first spelling wins), at most MAX_WORDS.
function cleanList(list) {
  const seen = new Set(); const out = [];
  for (const w of Array.isArray(list) ? list : String(list || '').split(',')) {
    const c = cleanWord(w); const k = c.toLowerCase();
    if (!c || seen.has(k)) continue;
    seen.add(k); out.push(c);
    if (out.length >= MAX_WORDS) break;
  }
  return out;
}

// All the words Deepgram should expect, most important first: her name, My words, the special words she typed, then
// the key terms in her fact sheet. No repeats (ignoring case), capped to `cap`.
function mergeKeyterms({ name = [], myWords = [], typed = [], facts = [] } = {}, cap = MAX_TERMS) {
  const typedList = Array.isArray(typed) ? typed : String(typed || '').split(',');
  return cleanList([...name, ...cleanList(myWords), ...typedList, ...facts]).slice(0, cap);
}

// 1.0.10: technical terms found in her own text (fact sheet, this interview's questions and answers), so the speech
// service hears them right: acronyms and part numbers (INA240, STM32, PCB), mixed case (KiCad, PyAEDT), and proper
// names used mid-sentence (Halbach, Maxwell). Most used first. Never ordinary words.
const PLAIN = new Set(('The This That They There Then When What Where Which While With Your You Our And But For From Into About After Before '
  + 'Also Each Every Some Most More Many Much Very Just Only Once Here How Why Who Its His Her Their Them Then Than Monday Tuesday '
  + 'Wednesday Thursday Friday Saturday Sunday January February March April May June July August September October November December '
  + 'Situation Task Action Result Likely Question Answer Notice Part Tell Describe Walk Give Can Could Would Should Will Did Does Have Has').split(' '));
function autoTerms(text, n = 40) {
  const count = new Map(); const t = String(text || '');
  const add = (w) => { if (w.length < 2 || w.length > 30 || PLAIN.has(w)) return; count.set(w, (count.get(w) || 0) + 1); };
  for (const m of t.matchAll(/\b[A-Za-z]*[A-Z][A-Za-z]*\d+[A-Za-z0-9]*\b|\b[A-Z]{2,}[a-z]?\b|\b[a-z]*[A-Z][a-z]+[A-Z][A-Za-z]*\b/g)) add(m[0]);
  for (const m of t.matchAll(/(?<=[a-z,;] )([A-Z][a-z]{3,})\b/g)) add(m[1]); // a capitalized word in mid-sentence
  return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([w]) => w);
}

// Single lowercase words for the question matcher (5+ letters, like the words it learns from her fact sheet).
function matchVocab(myWords) {
  const out = new Set();
  for (const w of cleanList(myWords)) {
    const parts = w.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    const joined = parts.join('');
    if (parts.length > 1 && joined.length >= 5 && joined.length <= 24) out.add(joined); // "solar xite" -> "solarxite"
    for (const p of parts) if (p.length >= 5 && /[a-z]/.test(p)) out.add(p);
  }
  return out;
}

// A line for the AI's instructions ('' when the list is empty).
function promptLine(myWords) {
  const list = cleanList(myWords);
  return list.length ? `ME'S OWN WORDS (names and terms ME uses; speech-to-text may mishear them, so read close sounds as these words and spell them exactly like this): ${list.join(', ')}` : '';
}

module.exports = { autoTerms, MAX_TERMS, MAX_WORDS, cleanWord, cleanList, mergeKeyterms, matchVocab, promptLine };
