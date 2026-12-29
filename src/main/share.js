// "Share my stats": a short list of numbers a person can copy and send to the friend who gave them Kindprep.
// It is made on this laptop, only when they click, and the app never sends it. Counts only: no words, names, answers or keys.
const DAY = 864e5;
const wordsOf = (t) => (String(t || '').match(/\b[\w']+\b/g) || []).length;
const dayOf = (iso) => { const d = new Date(iso || NaN); return Number.isNaN(+d) ? 0 : Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY); }; // the day on their clock
const STEPS = ['hello', 'you', 'ai', 'hear', 'mic', 'facts', 'try', 'done']; // the setup steps (guide.js)
const HELP = { lot: 'Yes, a lot', little: 'A little', no: 'Not yet' };

// interviews: the interviews.json data. calls: the saved call records. Gives [name, value] pairs, in order.
function build({ version, interviews, calls = [], settings = {}, keys = {}, errors = 0 }) {
  const sets = [...(interviews?.interviews || []), ...Object.values(interviews?.drills || {})].filter((x) => x && Array.isArray(x.questions));
  const tries = sets.flatMap((iv) => iv.questions.flatMap((q) => (Array.isArray(q.attempts) ? q.attempts : []))).filter((a) => a && a.transcript && dayOf(a.at)).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const kind = (c) => (c.kind === 'real' || c.kind === 'practice' ? c.kind : c.ivId ? 'real' : 'practice');
  const real = calls.filter((c) => kind(c) === 'real').length;
  const days = [...new Set([...tries.map((a) => dayOf(a.at)), ...calls.map((c) => dayOf(c.startedAt))].filter(Boolean))].sort((a, b) => a - b);
  const after = (from, to) => days.some((d) => d - days[0] >= from && d - days[0] <= to);
  const fillers = (settings.fillerWords || []).filter(Boolean).map((w) => String(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = fillers.length ? new RegExp(`\\b(?:${fillers.join('|')})\\b`, 'gi') : null;
  const rate = (list) => { const w = list.reduce((n, a) => n + wordsOf(a.transcript), 0); return w && re ? Math.round(list.reduce((n, a) => n + (String(a.transcript).match(re) || []).length, 0) / w * 1000) / 10 : 0; };
  const ai = [['groq', 'Groq'], ['anthropic', 'Claude'], ['gemini', 'Gemini'], ['openai', 'OpenAI']].filter(([k]) => keys[k]).map(([, n]) => n);
  return [
    ['Kindprep version', String(version)],
    ['Finished setup', settings.setupDone ? 'yes' : 'not yet'],
    ['Setup stopped at', settings.setupDone ? 'done' : STEPS.includes(settings.guideStep) ? settings.guideStep : 'not started'],
    ['Practice answers', String(tries.length)],
    ['Practice calls', String(calls.length - real)],
    ['Real calls', String(real)],
    ['Days used', String(days.length)],
    ['Came back within a week', days.length ? (after(1, 7) ? 'yes' : 'no') : 'not used yet'],
    ['Still used it after a week', days.length ? (after(8, Infinity) ? 'yes' : 'no') : 'not used yet'],
    // Is it working? Only with enough answers for the two halves to be different ones.
    ...(tries.length >= 6 ? [['Filler words in 100, first 3 answers', String(rate(tries.slice(0, 3)))], ['Filler words in 100, last 3 answers', String(rate(tries.slice(-3)))]] : []),
    ['AI keys added', ai.join(', ') || 'none yet'],
    ['Speech-to-text', settings.sttEngine === 'local' ? 'on this laptop' : keys.deepgram ? 'Deepgram' : 'not picked yet'],
    ['App errors lately', String(errors)],
  ];
}
// The text to copy. What they typed themselves goes in only because they typed it here.
function text(list, { help = '', change = '', quote = false } = {}) {
  const said = String(change || '').replace(/\s+/g, ' ').trim().slice(0, 500);
  return ['My Kindprep stats', ...list.map(([k, v]) => `${k}: ${v}`), ...(Object.hasOwn(HELP, help) ? [`Has it helped: ${HELP[help]}`] : []), ...(said ? [`What should change: ${said}`, `You may quote my words: ${quote === true ? 'yes' : 'no'}`] : [])].join('\n');
}
module.exports = { build, text };
