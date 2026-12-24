// 1.0.8: how much of a text she already said out loud earlier in this call (0 to 1).
// Her lines from the last 20 seconds don't count, because she may be reading it right now.
const words = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9%.\s]/g, ' ').split(/\s+/).filter((w) => w.length > 3);

function saidShare(transcript, text, now = Date.now()) {
  const want = words(text); if (want.length < 12 || !Array.isArray(transcript)) return 0;
  const since = now - 20000; const have = new Set();
  for (const t of transcript) if (t && t.speaker === 'me' && t.end < since) for (const w of words(t.text)) have.add(w);
  if (!have.size) return 0;
  return want.filter((w) => have.has(w)).length / want.length;
}

// They already asked this follow-up (most of its words are in one of their recent lines).
function alreadyAsked(theirLines, question) {
  const qw = words(question).map((w) => w.replace(/[^a-z0-9]/g, '')).filter(Boolean);
  if (!qw.length) return false;
  return (theirLines || []).some((a) => { const s = String(a).toLowerCase(); return qw.filter((w) => s.includes(w)).length / qw.length > 0.7; });
}

// 1.0.10: earlier parts of the call that fit the question, when it points back ("earlier", "you mentioned", "go back to").
function earlierLines(all, q, now = Date.now()) {
  if (!Array.isArray(all) || !q) return [];
  const back = /\b(earlier|before|beginning|start of|you mentioned|you said|you talked about|go back|back to|remember|come back to)\b/i.test(q);
  const recentFrom = now - 4 * 60 * 1000; // the AI already reads the last minutes
  const old = all.filter((t) => t.end < recentFrom);
  if (!old.length) return [];
  const words = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length > 3);
  const qw = new Set(words(q).filter((w) => !['earlier', 'before', 'mentioned', 'remember', 'beginning', 'about', 'could', 'would', 'there', 'that', 'this', 'what', 'your', 'with'].includes(w)));
  if (!qw.size) return [];
  const scored = old.map((t, i) => ({ i, s: words(t.text).filter((w) => qw.has(w)).length })).filter((x) => x.s >= (back ? 1 : 3)).sort((a, b) => b.s - a.s).slice(0, back ? 3 : 1);
  return scored.sort((a, b) => a.i - b.i).map(({ i }) => ({ title: 'EARLIER IN THIS CALL (more than 4 minutes ago)',
    text: old.slice(Math.max(0, i - 1), i + 2).map((t) => `${t.speaker === 'me' ? 'ME' : 'THEM'}: ${t.text}`).join('\n') }));
}

// 1.0.17: the projects and stories already used in this call, counting answers she was SHOWN a moment ago, not only
// words she said minutes earlier. So two answers in a row don't both tell the same story.
// A project name is a name in her facts that starts a line ("Harbor Robotics - soil sensor", "## SolarXite") or a story title.
const plain = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function projectNames({ factSheet = '', background = '', stories = [] } = {}) {
  const out = new Map();
  const add = (n) => { const name = String(n || '').replace(/[*_`#]/g, '').trim(); const k = plain(name); if (k.length >= 4 && k.length <= 50 && !GENERIC.test(k) && !out.has(k)) out.set(k, name); };
  for (const line of `${factSheet}\n${background}`.slice(0, 60000).split('\n')) {
    const l = line.replace(/^[\s>#*\-•\d.)]+/, '').replace(/\*\*/g, '');
    // One to five words that start with a capital (or have a number or dash), then the end, a dash, a comma, a bracket or a colon.
    const m = l.slice(0, 90).match(/^((?:[A-Z][\w&+.'-]*|\d[\w-]*)(?: (?:[A-Z][\w&+.'-]*|\d[\w-]*|of|on|a|the|for|and)){0,4})\s*(?:$|[:,(|–—]| - )/);
    if (m) add(m[1]);
  }
  for (const s of stories) add(s && s.title);
  return [...out.values()];
}
const GENERIC = /^(name|skills?|education|experience|projects?|work|summary|about( me)?|contact|email|phone|school|university|college|courses?|awards?|languages?|tools?|software|hardware|numbers?|results?|goals?|interests?|leadership|activities|strengths?|weaknesses|coursework|gpa|major|minor|role|team|dates?|location|products?|prices?|company|notes?|facts?|resume|certifications?|publications?|research|internships?|volunteer(ing)?|hobbies|why|what|how|i|my|me)( .{0,12})?$/;
const names = (text, list) => { const t = ` ${plain(text)} `; return list.filter((n) => t.includes(` ${plain(n)} `)); };

// shown: [{ q, text }] answers shown in this call, oldest first. said: her longer lines. question: what they ask now.
// Returns { list: names used up, text: the block for the AI } or null when there is nothing to avoid.
function usedUp({ shown = [], said = [], question = '', projects = [] }) {
  const same = plain(question);
  const before = shown.filter((x) => x && x.text && plain(x.q) !== same); // the same question again: that answer may come back
  if (!before.length && !said.length) return null;
  const asked = new Set(names(question, projects).map(plain)); // they ask about it by name: it is allowed
  const list = names([...before.map((x) => x.text), ...said].join(' \n '), projects).filter((n) => !asked.has(plain(n)));
  const short = (t) => { const w = String(t).replace(/\s+/g, ' ').trim().split(' '); return `${w.slice(0, 45).join(' ')}${w.length > 45 ? '...' : ''}`; };
  if (!before.length && !list.length) return null;
  const free = projects.filter((n) => !list.includes(n) && !asked.has(plain(n))).slice(0, 12);
  return { list, text: `${before.length ? `ANSWERS ALREADY ON ME'S SCREEN IN THIS CALL (each used up its story, project and examples):\n${before.slice(-6).map((x) => `- ${short(x.text)}`).join('\n')}\n` : ''}`
    + `${list.length ? `ALREADY USED IN THIS CALL: ${list.join(', ')}. Do not bring up ${list.length > 1 ? 'any of these' : 'it'} in this answer.\n` : ''}`
    + 'Build this answer on a DIFFERENT project, team or example from ME\'s facts. Only if THEM asks about a used one by name, or nothing else in ME\'s facts truly answers the question, '
    + 'use it, in one short mention with a new detail, and never retell the story. Inside one answer, name a project once.'
    + `${free.length ? `\nNOT USED YET (pick from these only when one fits the question): ${free.join(', ')}` : ''}` };
}
// Notes about a used project go last and say so, so the AI reads fresh material first.
function freshFirst(notes, list) {
  if (!list || !list.length) return notes;
  const used = []; const fresh = [];
  for (const n of notes) (names(`${n.title} ${n.text}`, list).length ? used : fresh).push(n);
  return [...fresh, ...used.map((n) => ({ ...n, title: `${n.title} [ME ALREADY USED THIS PROJECT IN THIS CALL]` }))];
}

module.exports = { saidShare, alreadyAsked, earlierLines, projectNames, usedUp, freshFirst };
