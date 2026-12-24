// The small tag on the captions that names the kind of question and how to shape the answer:
// "Behavioral · use STAR", "Technical · answer, then why", "About you · now, past, next", "Follow-up · build on your last answer".
// Decided here, instantly, from the words. No AI call, nothing sent anywhere.
const { questionType } = require('./interviews');

const TAGS = {
  followUp: ['Follow-up', 'build on your last answer'],
  behavioral: ['Behavioral', 'use STAR'],
  technical: ['Technical', 'answer, then why'],
  intro: ['About you', 'now, past, next'],
  whyCompany: ['Why this company', 'them, then you'],
  whyRole: ['Why this role', 'the work, then your fit'],
  fit: ['Why you', 'three clear reasons'],
  knowUs: ['About them', 'one fact, then why it matters'],
  questionsForUs: ['Your questions', 'ask one or two'],
  fiveYears: ['Your goals', 'tie it to this role'],
  strength: ['Strength', 'claim, then proof'],
  weakness: ['Weakness', 'a real one, then the fix'],
  project: ['Project', 'goal, your part, result'],
  logistics: ['Logistics', 'short and clear'],
  motivation: ['Motivation', 'what pulls you, then proof'],
};

const LOGISTICS = /\b(?:salary|pay range|compensation|start date|when (?:can|could|would) you (?:be able to )?start|able to start|available to start|availability|relocat\w*|visa|sponsor\w*|graduat(?:e|ion) date|when do you graduate|how many hours|hours a week|remote|hybrid|in person|on site|onsite|full time|part time|notice period|work authori[sz]ation)\b/;
const PERSONAL = /\b(?:you|your|yourself)\b/;
// "How would you design...", "How do you calculate...": a problem to solve, even though it says "you".
const SOLVE = /\b(?:how (?:would|could|do|did) you (?:design|calculate|estimate|size|model|reduce|increase|improve|test|debug|measure|choose|pick|select|find|derive|approach|solve|optimi[sz]e|troubleshoot|implement|build|make)|walk (?:me|us) through how (?:a|an|the|you would)|what would happen if|what happens if|explain how|explain why|explain the|how does (?:a|an|the)|what is the difference|what's the difference|why does (?:a|an|the))\b/;

// text: their question. kind: the company question kind from qmatch.questionKind ('' when not one).
// followUp: true when it follows up on her last answer (see followup.js).
// Returns { type, label, hint, text } or null when there is nothing useful to say.
function tagFor(text, { kind = '', followUp = false } = {}) {
  const t = String(text || '').trim();
  if (!t) return null;
  let type = '';
  if (followUp) type = 'followUp';
  else if (kind && TAGS[kind]) type = kind;
  else if (LOGISTICS.test(t.toLowerCase())) type = 'logistics';
  else {
    type = questionType(t);
    // "What is your GPA?" is not a technical question: only problems to solve are.
    if (type === 'technical' && PERSONAL.test(t.toLowerCase()) && !SOLVE.test(t.toLowerCase())) type = '';
    if (!type || type === 'general') type = SOLVE.test(t.toLowerCase()) ? 'technical' : '';
  }
  if (!type || !TAGS[type]) return null;
  const [label, hint] = TAGS[type];
  return { type, label, hint, text: `${label} · ${hint}` };
}

// Short codes for perf.log, so it never holds question words (only that a tag of this kind was shown).
const CODES = { followUp: 'fu', behavioral: 'beh', technical: 'tech', intro: 'me', whyCompany: 'whyco', whyRole: 'whyrole', fit: 'fit', knowUs: 'them',
  questionsForUs: 'ask', fiveYears: 'goals', strength: 'str', weakness: 'wk', project: 'proj', logistics: 'log', motivation: 'mot' };

module.exports = { tagFor, TAGS, CODES };
