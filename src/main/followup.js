// Is what they just said a follow-up to her last answer? ("And then what?", "How did you measure that?",
// "Why did you choose that?", "What would you do differently?", "Can you go deeper on the magnets?")
// Free and instant: word patterns only, no AI call.
// A follow-up only counts when there is an answer to follow up on (hasContext), so the first question of a call never is one.
// New questions ("Tell me about a time...", "Tell me about yourself", "What is a Halbach array?") are never follow-ups.

// Words people say before the real question: "Okay, interesting. So..."
const LEAD = /^(?:(?:okay|ok|alright|all right|interesting|got it|gotcha|great|nice|cool|cool cool|wow|right|sure|i see|makes sense|that makes sense|that's (?:great|cool|interesting|awesome)|awesome|perfect|thanks|thank you|mm+|hm+|uh+|um+|so|and|but|well|now)[,.!]?\s+)+/i;

// Clearly a new question, whatever else it says.
const NEW_QUESTION = [
  /\bhow did you handle it when\b/,
  /\b(?:tell|telling) (?:me|us) about (?:a time|an? (?:example|situation|project|experience))\b/,
  /\b(?:give|share|walk) (?:me |us )?(?:an? |another )?(?:example|time|situation)\b(?! of (?:that|it|this)\b)/,
  /\bdescribe (?:a|an) (?:time|situation|project|experience)\b/,
  /\b(?:a|another) time (?:when|where) you\b/,
  /\btell (?:me|us) (?:a (?:little )?(?:bit )?|more )?about (?:yourself|you)\b/, /\bintroduce yourself\b/, /\bwalk (?:me|us) through your (?:resume|background)\b/,
  /\bwhy (?:do|did|would) you want to (?:work|join|intern|apply)\b/, /\bwhy should we hire you\b/, /\bwhere do you see yourself\b/,
  /\bwhat (?:are|is) your (?:greatest |biggest |main )?(?:strengths?|weakness(?:es)?)\b/,
  /\bdo you have (?:any )?questions\b/,
  /\bwhat (?:is|are) (?:a|an)\b/, // "What is a Halbach array?": a new technical question
];

// Follow-ups, however long the line.
const STRONG = [
  /^(?:and |so |okay |ok )?what (?:was|were) the (?:result|outcome|impact|numbers?)\??$/, // just that short question, nothing else
  /\b(?:and )?then what\b/, /\bwhat happened (?:next|after(?:wards?)?|then|in the end|after that)\b/, /\bwhat did you do (?:next|after that|then|about (?:it|that))\b/,
  /\bwhat would you (?:do|have done|change) differently\b/, /\bwould you (?:do|change) (?:anything|it|that|something) differently\b/,
  /\bif you (?:could|had to) do (?:it|that|this|the project) (?:again|over)\b/, /\blooking back\b/, /\bin hindsight\b/,
  /\b(?:go|dive|dig|get) (?:a (?:little )?(?:bit )?)?deeper\b/, /\b(?:elaborate|expand) (?:on|a (?:little )?bit|a little|more)\b/, /\b(?:can|could) you elaborate\b/,
  /\b(?:tell|say) (?:me |us )?(?:a (?:little )?(?:bit )?)?more about (?:that|it|this|those|the|how|why|what)\b/, /\b(?:tell|say) (?:me |us )?(?:a (?:little )?(?:bit )?)?more\s*$/,
  /\bgo into (?:more|a (?:little )?bit more|some more) detail\b/, /\bmore details? (?:on|about) (?:that|it|this|how|why)\b/,
  /\bwalk (?:me|us) through (?:that|it|this|how you (?:did|built|made|tested|measured|fixed|decided|solved|got))\b/,
  /\bhow did (?:the team|your team|your manager|your boss|your lead|they|people|it|that) (?:react|respond|take it|feel|go)\b/,
  /\b(?:did|does) (?:it|that|this) (?:work|help|fix it)\b/, /\bhow long did (?:that|it|this) take\b/, /\bwho else was (?:involved|on (?:it|that|the team))\b/,
  /\bwhat do you mean (?:by|when)\b/, /\bwhat does that mean\b/, /\b(?:can|could) you clarify\b/,
  /\bwhy (?:that|this one|not)\b(?! (?:company|role|job|position))/,
  /^(?:the|your|and the|and your) (?:result|results|outcome|impact|numbers?|takeaway|lesson|end result|final result)$/, // "And the result?"
  // 0.9.1: the short digging questions, said as the whole line ("What was the hardest part?", "What did you learn?").
  /^what (?:was|were|is) (?:the|your) (?:end |final |main |overall )?(?:result|results|outcome|impact|numbers?|takeaway|lesson|role|part|reasoning|hardest part|toughest part|most difficult part|trickiest part|biggest challenge|hardest thing|biggest takeaway|biggest lesson)$/,
  /^what did you (?:learn|take away|end up (?:doing|with|finding))$/, /^what was (?:it|that) like$/,
  /^(?:so )?what happened$/, /\bwhat came (?:of|out of) (?:it|that|this)\b/, /\bwhat was the end result\b/,
  /\bhow did (?:it|that|this|things|everything|the project|the test|the testing|the launch|the demo) (?:turn out|go|end up|work out|pan out|end)\b/,
  /^(?:and )?(?:were|was) (?:you|it|that|the project|the team|they) (?:successful|a success)$/, /^(?:and )?did (?:you|it|that) (?:succeed|pay off|make a difference)$/,
  /^(?:and )?(?:the|what was the|what's the) (?:outcome|result|end result|impact)$/,
  /^how did you (?:measure|know|quantify|track|test|prove|verify|validate|decide|choose|pick)$/, // the whole line: "How did you measure?"
  /^why did you (?:choose|pick|decide|go with|use)$/, /^why$/,
];

// Follow-up openings that need a word pointing back ("that", "it", "this", "there") to count.
const NEEDS_REF = [
  /\bhow did you (?:measure|quantify|track|know|validate|verify|test|prove|calculate|figure|decide|choose|pick|get to|come up with|arrive at|handle|fix|solve|deal with|convince)\b/,
  /\bwhy did you (?:choose|pick|decide|go with|use|opt|select|want|do)\b/,
  /\bwhat (?:was|were) (?:the|your) (?:result|results|outcome|impact|takeaway|role|hardest part|biggest challenge|lesson|tradeoffs?|trade offs?|numbers?|reasoning)\b/,
  /\bwhat did you learn\b/, /\bwhat (?:was|is) the (?:tradeoff|trade off|alternative)\b/, /\bwhat made you (?:choose|pick|decide|go with)\b/,
  /\bhow (?:did|do) you (?:feel|think) about (?:that|it|this)\b/, /\bwhat (?:other|else) (?:options|approaches|alternatives)\b/,
];

// A word that points back at what she just said. Not "that you..." (a new question: "a project that you're proud of"),
// not "this role" or "this company" (the job), not "what is it like".
const REF = /\b(?:that(?! (?:i|you|we|they|he|she|you're|youre|was|is)\b)|it(?! (?:when|if|like|true|possible|okay|ok)\b)|this(?! (?:role|company|position|job|team|internship|opportunity|program|week|year|summer|semester|kind|major|type|sort)\b)|those|these|there|then|the project)\b/;

const words = (t) => String(t).trim().split(/\s+/).filter(Boolean).length;

// text: their latest line. hasContext: an answer was shown in this call (there is something to follow up on).
// Returns '' (not a follow-up) or a short reason ('strong', 'ref', 'short'), for perf.log.
function followUpKind(text, { hasContext = true } = {}) {
  text = String(text || '').slice(0, 2000); // pasted walls of text
  if (!hasContext) return '';
  let t = String(text || '').toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim()
    .replace(/\bhow'd\b/g, 'how did').replace(/\bwhat'd\b/g, 'what did').replace(/\bwhy'd\b/g, 'why did').replace(/\bwhere'd\b/g, 'where did');
  if (!t) return '';
  t = t.replace(LEAD, '').trim();
  // Only the last question in the line: "That's cool. So how did you measure that?"
  const parts = t.split(/(?<=[.!?])\s+/).filter(Boolean);
  const asks = parts.filter((p) => /\?\s*$/.test(p));
  const q = (asks.length ? asks[asks.length - 1] : parts[parts.length - 1] || t).replace(LEAD, '').replace(/[?.!]+\s*$/, '').trim();
  if (!q || NEW_QUESTION.some((re) => re.test(q))) return '';
  if (STRONG.some((re) => re.test(q))) return 'strong';
  const ref = REF.test(q);
  if (ref && NEEDS_REF.some((re) => re.test(q))) return 'ref';
  // Very short questions that point back: "Why that?", "How so?", "And the result?", "Was it hard?"
  const n = words(q);
  if (n <= 3 && /^(?:how so|why so|and (?:the |your )?\w+|what for|like what|such as|for example|how come|meaning)\b/.test(q)) return 'short';
  if (n <= 9 && ref && /^(?:how|why|what|was|were|did|do|does|is|and|so|can|could|would)\b/.test(q) && !/\byourself\b/.test(q) && (n <= 6 || !/\byour\b/.test(q))) return 'short';
  return '';
}

const isFollowUp = (text, opts) => Boolean(followUpKind(text, opts));

// Her own words for their follow-up ("what the hardest part was", "how I measured that", "why I chose steel"):
// turned back into their question ("what was the hardest part", "how did you measure that") before checking.
function fromHer(text) {
  let t = String(text || '').toLowerCase().replace(/[’`]/g, "'").replace(/[?.!]+\s*$/, '').trim();
  t = t.replace(/\bi'd\b/g, 'you would').replace(/\bi'm\b/g, 'you are').replace(/\bi've\b/g, 'you have')
    .replace(/\bi\b/g, 'you').replace(/\bmy\b/g, 'your').replace(/\bme\b/g, 'you').replace(/\bwe\b/g, 'you').replace(/\bour\b/g, 'your');
  // "what the hardest part was" -> "what was the hardest part"
  t = t.replace(/^(what|how|why|who|when|where)\s+((?:the|your|that|this|it)\b.*?)\s+(was|were|is|went)$/, (m, w, rest, v) => `${w} ${v === 'went' ? 'did' : v} ${rest}${v === 'went' ? ' go' : ''}`);
  // "how you measured that" -> "how did you measure that", "why you chose steel" -> "why did you choose steel"
  const past = { measured: 'measure', chose: 'choose', picked: 'pick', decided: 'decide', tested: 'test', knew: 'know', learned: 'learn', learnt: 'learn', did: 'do', handled: 'handle', fixed: 'fix', used: 'use', went: 'go', validated: 'validate', verified: 'verify', changed: 'change' };
  t = t.replace(/^(how|why|what) you (\w+)\b/, (m, w, v) => (past[v] ? `${w} did you ${past[v]}` : m));
  return t;
}
// A follow-up said in her words. hasContext as in followUpKind.
function followUpKindOfHers(text, { hasContext = true } = {}) {
  if (!hasContext) return '';
  const t = fromHer(text);
  const k = followUpKind(t, { hasContext });
  if (k) return k;
  if (NEW_QUESTION.some((re) => re.test(t))) return '';
  // Short and about a follow-up detail ("how you measured drag", "the hardest part"), or pointing back at her answer.
  if (fuIntent(t) && (words(t) <= 5 || REF.test(t))) return 'hers';
  return '';
}

// What she said in her last answer, for the AI: her last few lines (newest last), at most about `maxWords` words.
function herLastLines(transcript = [], { maxWords = 140, since = 0 } = {}) {
  const out = []; let n = 0;
  for (let i = transcript.length - 1; i >= 0; i--) {
    const t = transcript[i];
    if (t.speaker === 'them') { if (out.length) break; continue; } // her lines right before their follow-up
    if (since && t.end && t.end < since) break;
    const w = String(t.text || '').split(/\s+/).filter(Boolean);
    if (!w.length) continue;
    out.unshift(w.slice(-Math.max(0, maxWords - n)).join(' ')); n += w.length;
    if (n >= maxWords) break;
  }
  return out.join(' ').trim();
}

// ---------- what a follow-up asks for ----------
// The kind of detail a follow-up wants, so a ready-made or saved follow-up answer can be picked by meaning,
// not only by shared words ("How'd that go?" and "What was the result?" both want the result).
// Checked in order: the first that fits wins. '' when none fits.
const INTENTS = [
  ['next', /\b(?:then what|what happened (?:next|after|then)|what did you do (?:next|after|then)|and after that|what came next)\b/],
  ['different', /\b(?:differently|do (?:it|that|this) (?:again|over)|change anything|would you change|what would you change|in hindsight|looking back|improve (?:it|on it|that)|next time)\b/],
  ['hardest', /\b(?:hardest|toughest|most difficult|trickiest|biggest challenge|main challenge|challenges?|struggle|go wrong|went wrong|obstacles?)\b/],
  ['learn', /\b(?:learn|learned|learnt|takeaway|take away|lessons?)\b/],
  ['role', /\b(?:your role|your part|you personally|personally do|you own|did you own|your contribution|your responsibilit|you specifically|was that your idea|your idea)\b/],
  ['team', /\b(?:team react|team respond|teammates?|who else|work with|worked with|collaborat|disagree|your manager|your lead|stakeholders?)\b/],
  ['time', /\b(?:how long|how much time|timeline|deadline)\b/],
  ['measure', /\b(?:measure|measured|quantify|track|metrics?|how did you know|how do you know|validate|verify|prove|test (?:it|that|this)|tested)\b/],
  ['numbers', /\b(?:numbers?|how much|how many|percent|percentage|by how much|figures?|data)\b/],
  ['why', /\b(?:why|choose|chose|pick|picked|decide|decided|go with|went with|reasoning|alternatives?|trade ?offs?|instead of|over the other)\b/],
  ['result', /\b(?:result|results|outcome|impact|turn out|turned out|how did (?:it|that|this|things|the \w+) go|successful|success|succeed|did (?:it|that) work|work out|came of|pay off|paid off|end up|what happened|in the end|difference)\b/],
  ['detail', /\b(?:deeper|elaborate|expand|more about|more detail|walk me through|tell me more|say more|how did you do|how does it work|how did it work|explain)\b/],
];
function fuIntent(text) {
  const t = String(text || '').toLowerCase().replace(/[’`]/g, "'").replace(/\bhow'd\b/g, 'how did').replace(/\bwhat'd\b/g, 'what did');
  for (const [name, re] of INTENTS) if (re.test(t)) return name;
  return '';
}

// Words that carry meaning (not "what", "was", "the"), for comparing two follow-up questions.
const FU_STOP = new Set(('what was were the your you did does that this those then and how why would could can about with from for its it '
  + 'is are a an of to in on at so ok okay me us tell say they them there have had has been be do of just really so').split(' '));
const fuWords = (t) => new Set((String(t || '').toLowerCase().replace(/[’']/g, '').match(/[a-z0-9]{3,}/g) || []).filter((w) => !FU_STOP.has(w)).map((w) => w.replace(/(?:ing|ed|es|s)$/, '')));
// How close a follow-up they asked is to a prepared one (0 to 1). Same intent counts most.
function fuScore(asked, prepared) {
  const a = fuIntent(asked); const b = fuIntent(prepared);
  const A = fuWords(asked); const B = fuWords(prepared);
  let both = 0; for (const w of A) if (B.has(w)) both++;
  const words = A.size && B.size ? both / Math.min(A.size, B.size) : 0;
  if (a && b && a === b) return Math.max(0.85, 0.85 + 0.15 * words);
  if (a && b && RELATED.has(`${a}|${b}`)) return 0.62; // close enough ("the numbers" and "the result"), only when nothing fits better
  if (a && b && a !== b) return Math.min(0.4, words * 0.5); // they ask for a different thing: never a good fit
  return words * 0.8;
}
const RELATED = new Set(['numbers|result', 'result|numbers', 'numbers|measure', 'measure|numbers', 'next|result', 'result|next']);
const FU_PICK = 0.6;
// The closest prepared follow-up for what they asked, or null. items: [{ q, a }].
function pickFollowUp(items, asked, { min = FU_PICK } = {}) {
  let best = null; let score = 0;
  for (const it of items || []) {
    if (!it || !it.q || !it.a) continue;
    const s = fuScore(asked, it.q);
    if (s > score) { score = s; best = it; }
  }
  return best && score >= min ? { item: best, score } : null;
}

module.exports = { followUpKind, followUpKindOfHers, fromHer, isFollowUp, herLastLines, fuIntent, fuScore, pickFollowUp, FU_PICK };
