// All Claude calls. Runs in the main process so the API key never reaches the UI.
//
// Kindprep 0.2 answer pipeline (from the council review):
//   On tap, two calls start at the same moment.
//   1. HEADLINE  - fast model (Haiku 5.5). One bold line with the key fact. Shows in about 1 s and never changes.
//   2. SCRIPT    - smart model (Sonnet 5.5). 2 to 4 spoken sentences in your voice. Added below the headline.
//   Both share one cached prefix: rules, your voice, your fact sheet and your recorded sample answers.
//   Every number in the answer is checked against your sources. Unknown numbers are flagged "check".
const Anthropic = require('@anthropic-ai/sdk');
const providers = require('./providers');
const free = require('./free');
const { promptLine } = require('./mywords');
const swaps = require('./swaps');
const asks = require('./asks');

const PRICES = { // USD per million tokens: [input, output, cache read]
  'claude-haiku-5-5': [0.10, 0.50, 0.01],
  'claude-sonnet-5-5': [2, 10, 0.10],
  'claude-opus-5-5': [4, 20, 0.20],
};

let client = null; let clientKey = '';
const usage = { usd: 0, calls: 0 };

function getClient(apiKey) {
  if (!apiKey) throw new Error('Add your Claude API key in Settings first.');
  if (!free.isPass(apiKey)) require('./spending').check();
  if (!client || clientKey !== apiKey) { client = new Anthropic({ apiKey, maxRetries: 1, ...free.claude(apiKey) }); clientKey = apiKey; }
  return client;
}

function track(model, u) {
  if (!u || free.isPass(clientKey)) return; // free minutes cost them nothing
  const [i, o, c] = PRICES[model] || PRICES['claude-sonnet-5-5'];
  const cacheWrite = (u.cache_creation_input_tokens || 0) * i * 1.25;
  const usd = ((u.input_tokens || 0) * i + (u.output_tokens || 0) * o + (u.cache_read_input_tokens || 0) * c + cacheWrite) / 1e6;
  usage.usd += usd; usage.calls++;
  require('./spending').record('claude', usd); // the money tracker (Settings)
}

// Fastest settings: no thinking, low effort.
// Haiku 5.5 takes thinking "disabled". Sonnet 5.5 and Opus 5.5 reject "disabled"; Sonnet uses "between_tools".
function fast(model) {
  if (model.startsWith('claude-haiku')) return { thinking: { type: 'disabled' }, output_config: { effort: 'low' } };
  if (model.startsWith('claude-sonnet')) return { thinking: { type: 'between_tools' }, output_config: { effort: 'low' } };
  return { output_config: { effort: 'low' } }; // Opus 5.5: thinking can't be turned off, low effort keeps it quick
}

// Coaching, reports and fact-sheet drafts use Claude. If you picked another AI for answers, use a Claude model here.
const claudeOnly = (model, fallback) => (/^claude-/.test(model || '') ? model : fallback);

const text = (msg) => msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');

// Plain-language error for the screen. Out of credit is the one she is most likely to hit.
// Names the right AI. Errors from providers.js start with "Gemini error", "OpenAI error" or "Groq error".
function friendlyError(e) {
  let m = String(e?.message || e);
  if (e?.plain) return m; // already written for the user
  if (free.plain(m)) return free.plain(m); // from our own server, already in plain words
  const raw = m; // before the JSON is trimmed, so a Gemini 429 is still seen as one
  // Errors often hold JSON like {"error":{"message":"..."}}. Keep just the message.
  const inner = m.match(/"message"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  if (inner) m = `${m.split(/[:{]/)[0].trim()}: ${inner[1].replace(/\\n/g, ' ').replace(/\\"/g, '"')}`;
  const who = /^Gemini/.test(m) ? 'Gemini' : /^OpenAI/.test(m) ? 'ChatGPT (OpenAI)' : /^Groq/.test(m) ? 'Groq' : 'Claude';
  if (/^No .* key (yet|works yet)/.test(m) || /^Codex/.test(m)) return m; // Codex messages are already in plain words
  if (/404|not_found|no longer available|does not exist|model_not_found/i.test(m)) return `That ${who} model was retired or isn't open to you. Click "Test my keys" in Settings to switch to a current one.`;
  if (who === 'Gemini' && /429|RESOURCE_EXHAUSTED|exhausted/i.test(raw)) return /PerDay|per day/i.test(raw) ? 'Your free Gemini limit is used up for today. Add another AI key in Settings, or try again tomorrow.' : 'Your Gemini limit is used up for now (this is common on a free key). Wait a minute, or add another AI key in Settings.';
  if (/credit balance|insufficient_quota|exceeded your current quota|billing/i.test(m)) return `Out of ${who} credit, or billing is not set up.`;
  if (/api.key|authentication|unauthori[sz]ed|permission|invalid.*key|401|403/i.test(m)) return `Your ${who} key was rejected. Paste it again in Settings, Keys.`;
  if (/overloaded|high demand|UNAVAILABLE|503|529|rate|429|RESOURCE_EXHAUSTED/i.test(m)) return `${who} is busy right now (not your key). It usually clears in a few minutes.`;
  if (/fetch failed|connection error|ENOTFOUND|ECONNRESET|network|timed? ?out/i.test(m)) return `No internet connection to ${who}.`;
  if (/empty answer/i.test(m)) return `${who} returned an empty answer. Try again, or pick another AI.`;
  if (/\b400\b/.test(m)) return `${who} couldn't handle that request. Try another AI. (${m.replace(/^[^:]*:\s*/, '').slice(0, 140)})`;
  return m;
}

// ---------- the shared, cached prefix ----------
// What ME does or studies, from Settings. Blank: nothing is assumed.
const fieldOf = (settings) => String((settings && settings.field) || '').replace(/[\r\n`]+/g, ' ').trim().slice(0, 80);
const voiceRules = (settings = {}) => {
  const field = fieldOf(settings); const phrases = String(settings.voicePhrases || '').split(/[,\n]/).map((x) => x.trim().slice(0, 60)).filter(Boolean).slice(0, 12);
  return `HOW ME TALKS (match this voice):
- Sound like ME in a real interview: a warm, curious ${field || 'person'} talking, not writing. First person.
- Every sentence must make sense on its own and follow from the one before. Full thoughts, never fragments,
  never a list of buzzwords. If a sentence would not make sense said out loud to a person, rewrite it.
- Natural spoken sentences. Mix short and medium ones. Contractions are good.
- ME shows real feeling in ME's own plain words, where it is true, not in every sentence.
${phrases.length ? `- Phrases ME really uses (now and then, never all at once): ${phrases.map((p) => `"${p}"`).join(', ')}.\n` : ''}- ME connects things: a company detail, then a project of ME's that is like it, then what ME can bring. And ME's future goals.
- ME's connectors: "For example,", "Also,", "So overall,", "I think".
- Give real details: what ME did, why, and the result. Say numbers the way ME would say them out loud.
- Never use: leverage, delve, circle back, touch base, synergy, additionally, utilize, robust, seamless, spearheaded,
  "passionate about", "in today's world", "I'm excited to", "aligns with", "drive impact", "cutting-edge", or "honestly" as filler.
- No dashes, no semicolons, no lists, no markdown in what ME says.
- ME's own answers below (recorded and kept answers) are the best guide. Copy their rhythm, phrases and level of detail.

SOUND LIKE REAL SPEECH, NEVER SCRIPTED:
- Write it the way ME would say it out loud, not the way an essay reads. Short spoken sentences.
- Open naturally and vary it. Sometimes "Yeah, so...", sometimes "Good question, so...", sometimes "So basically...",
  and often just start with the point itself. Never use the same opening as an earlier answer in this call.
- Give one concrete detail (a part, a number from ME's facts, a moment) instead of a pile of general claims.
- Never say the STAR labels out loud. Never write the words "Situation", "Task", "Action" or "Result" as labels,
  and never "The situation was", "My task was", "The result was". Just tell it like a story.
- No perfect list-like structure: no "First... Second... Third...", no "There are three reasons". Let it flow like talking.
- No polished closers like "Overall, this experience taught me" or "In conclusion".`;
};

// What the app learned about how ME talks, from practice (the "What I learned" page). ME can edit or delete these.
function styleText(settings) {
  const notes = (settings.styleNotes || []).filter((n) => n && n.text);
  const lines = (settings.bestLines || []).slice(-10).map((b) => `- ${b.line}`).join('\n');
  const L = settings.interviewLessons || {};
  const lessons = [(L.worked || []).length ? `WHAT WORKED IN ME'S INTERVIEWS THAT MOVED ON (do more of this):\n${L.worked.map((x) => `- ${x}`).join('\n')}` : '',
    (L.avoid || []).length ? `WHAT TO AVOID, FROM ME'S INTERVIEWS THAT DID NOT MOVE ON:\n${L.avoid.map((x) => `- ${x}`).join('\n')}` : ''].filter(Boolean).join('\n\n');
  return [lessons, notes.length ? `HOW ME LIKES TO SAY THINGS (learned from ME's practice, follow these):\n${notes.map((n) => `- ${n.text}`).join('\n')}` : '',
    lines ? `ME'S BEST LINES FROM PRACTICE (copy this phrasing):\n${lines}` : ''].filter(Boolean).join('\n\n');
}

function systemBlocks(settings) {
  const role = settings.mode === 'everyday'
    ? 'ME is on an everyday call, like a work meeting, an appointment or a chat. THEM is everyone else on the call. Nobody is being interviewed and ME is not selling anything. Keep it short, natural and friendly.'
    : settings.mode !== 'interview-practice'
    ? 'ME is on a sales or customer call. THEM is the customer. ME sells the product. Answer what they asked first, then say how it helps them, in plain words. Never push. Never promise a price, discount, date or result that is not in the fact sheet, notes or transcript: say ME will check and get back to them.'
    : `ME is in a job or internship interview. THEM is the interviewer.${fieldOf(settings) ? ` ME is: ${fieldOf(settings)}.` : ''}`;
  const samples = (settings.voiceSamples || []).filter((s) => s.a && s.a.trim());
  const rules = `You are Kindprep, a live assistant. Your words appear as captions over a video call.
ME reads them in a glance and says them out loud. ${role}

WHAT TO ANSWER
- Answer the most recent question or request from THEM. The transcript comes from speech-to-text, so words may be
  misheard. Work out what they meant.
${swaps.promptRules(settings) ? `${swaps.promptRules(settings)}\n\n` : ''}${promptLine(settings.myWords) ? `- ${promptLine(settings.myWords)}\n` : ''}- Use what ME already said earlier in the call. Build on it. Never contradict it.
- THEM's question is often split over several lines, broken off, or misheard. Read their last lines together as one question.
  A ME line that just repeats THEM's words is their voice leaking into ME's mic, not ME talking: ignore it.
- Your first sentence answers THEM's exact question directly (the number, the yes or no, the reason, the name). Then support it.
- If a library note is ME'S PREPARED ANSWER to THE SAME question THEM asked, use it word for word and keep its numbers.
  If it is for a SIMILAR question, reuse ME's facts and wording from it, but answer what THEM actually asked.
- If THEM asks for a length ("in two sentences", "briefly", "in 30 seconds"), that length wins over every other length rule.
- A calculation: say the formula in words, then the numbers with units step by step, then the result with units.
  Example: "It's distance divided by time. 150 miles over 2.5 hours is 60 miles an hour."
- A question about ME's project that the notes don't cover (limits, what fails, what changes over time): reason it
  out with real knowledge of the field, and say plainly what ME has not measured yet and how ME would check it. Never invent a test result.
- Never end with a question to THEM, and never ask THEM what interests them, unless THEM asked if ME has questions for them.
- Talk about ME's startup or side projects only when THEM asks about them. Stay on what THEM asked.
- Never tell the same story or project twice in one call unless THEM asks about it again. If the message lists what is ALREADY USED,
  follow that list, even when a library note or prepared answer is about a used project.
- A safety question (what could go wrong, protection, what happens if something fails) always gets a serious answer with a plan.
  Never say it doesn't matter.
- If a term could be misheard as another (two abbreviations that sound alike), say the term back in the first sentence so ME answers the right one.
- If the notes say a number on ME's resume was corrected or outdated, use the corrected number and say it changed.
- Credit teammates by their role when the notes say who did what. Never claim their part as ME's.
- With no length asked, follow the length the task below gives. Never pad an answer to make it longer.
- For ME's own projects, experience, prices and specs, use ONLY the fact sheet, the library notes, the sample answers
  and the transcript.
- For general questions about ME's field (concepts, methods, math), answer correctly from your own
  knowledge, and explain it the way a well-prepared person would say it out loud.

NUMBERS ARE SACRED
- Every number about ME or the product (measurements, percent, money, dates, counts, part numbers) must be copied
  exactly from the fact sheet, library notes, sample answers or transcript.
- If you need a number you do not have, write [check] in its place. Never guess a number.

${voiceRules(settings)}

ME'S FACT SHEET:
${settings.factSheet?.trim() || '(empty: ME has not written a fact sheet yet)'}

${samples.length ? `ME'S RECORDED SAMPLE ANSWERS (this is exactly how ME talks):\n${samples.map((s, i) => `Q${i + 1}: ${s.q}\nME: ${s.a}`).join('\n\n')}` : ''}

${styleText(settings)}

${settings.background?.trim() ? `MORE NOTES FROM ME:\n${settings.background.trim()}` : ''}`;
  return [{ type: 'text', text: rules, cache_control: { type: 'ephemeral' } }];
}

// Library pieces that match the question. Not cached, because they change every question.
function notesText(notes) {
  if (!notes || !notes.length) return '';
  return `LIBRARY NOTES that match this question (ME's past chats, prep, memory and files):
${notes.map((n, i) => `[${i + 1}] ${n.title}\n${n.text}`).join('\n\n')}

`;
}

// said: what ME already talked about earlier in this call, so answers bring new examples instead of repeating.
// followUp: THEM's latest line follows up on ME's last answer (see followup.js), with that answer and what ME said.
// HONEST_RESULTS: results, numbers and outcomes only from what ME really has. Shared by live follow-ups and ready-made ones.
const HONEST_RESULTS = `HONEST RESULTS (very important):
- Results, numbers and outcomes come ONLY from ME's fact sheet, notes, saved answers, ME's last answer or what ME said in the call.
- A number ME does not have becomes [check]. Never guess one.
- If no result is known, do not invent one. Say what ME would measure to know, or what ME learned, instead.
- Never invent a project, a team, a test or an outcome.`;
const FOLLOWUP_STYLE = `Answer it in 2 or 3 short spoken sentences. Put the direct answer first (for "what was the result?", the result first),
then one supporting detail. No long setup and no recap of the story.`;
function followUpText(f) {
  if (!f || !f.lastAnswer) return '';
  return `THEM'S LATEST LINE IS A FOLLOW-UP to ME's last answer. Continue from that answer: do not start over, do not retell the story from
the top, and do not switch to a different story. Answer the follow-up directly, with the new detail it asks for (how, why, the
number, what ME would change), building on what ME already said. Keep every fact consistent with it.
${FOLLOWUP_STYLE}
${HONEST_RESULTS}
${f.question ? `THE FOLLOW-UP: ${String(f.question).slice(0, 300)}\n` : ''}ME'S LAST ANSWER (shown on ME's screen):
<<${String(f.lastAnswer).slice(0, 2500)}>>
${f.herLines ? `WHAT ME ACTUALLY SAID OUT LOUD JUST NOW:\n<<${String(f.herLines).slice(0, 1500)}>>\n` : ''}
`;
}
// openers: how ME's earlier answers in this call started ("Yeah, so", "Good question"), so this one starts differently.
function openersText(openers) {
  const list = [...new Set((openers || []).map((o) => String(o || '').trim()).filter(Boolean))].slice(-6);
  return list.length ? `ME'S EARLIER ANSWERS IN THIS CALL STARTED LIKE THIS (start this one differently):\n${list.map((o) => `- "${o}..."`).join('\n')}\n\n` : '';
}
// The first few words of an answer, to remember how it started.
const openerOf = (t) => String(t || '').replace(/\s+/g, ' ').trim().split(' ').slice(0, 3).join(' ').replace(/[,.;!?]+$/, '');
function userTurn(notes, transcript, task, said = '', followUp = null, openers = [], ask = null, used = '') {
  const q = ask && ask.question ? `THEM'S QUESTION (their last lines joined, from speech-to-text, may be misheard):\n<<${String(ask.question).slice(0, 600)}>>\n\n` : '';
  const len = ask && ask.length ? `THEM ASKED FOR A SHORT ANSWER: exactly ${ask.length.sentences} sentence${ask.length.sentences === 1 ? '' : 's'} in total. This beats every other length rule.\n\n` : '';
  task = `${used ? `${used}\n\n` : ''}${q}${len}${task}`; // right before the task, where the AI reads it last
  const earlier = said ? `EARLIER IN THIS CALL ME ALREADY TALKED ABOUT (do not reuse these stories, projects or examples unless THEM asks to go deeper on one of them; pick a different project or example from ME's facts instead):\n${said}\n\n` : '';
  return [{ role: 'user', content: `${notesText(notes)}${earlier}${openersText(openers)}${followUpText(followUp)}CALL TRANSCRIPT (most recent last):\n${transcript || '(silence)'}\n\n${task}` }];
}

const HEADLINE_TASK = `Write the HEADLINE only. One line, at most 12 words. It is the direct answer or the key fact ME says first,
in ME's voice. No quotes, no label, no markdown.`;

const SCRIPT_TASK = `Write what ME says out loud right after a one-line headline that already states the key fact.
4 to 7 sentences, about 90 to 160 words, in ME's voice. Add the how, the why, a concrete detail or result.
Do not repeat the headline word for word. No label, no quotes, no markdown.
If a PREPARED ANSWER is to THEM's same question, say it word for word and in full; for a similar question, adapt it.`;

// No headline: jump right into the answer.
const DIRECT_TASK = `Write what ME says out loud to answer, starting right away with the answer itself (no summary line first).
5 to 8 sentences, about 110 to 180 words (45 to 75 seconds out loud), in ME's voice. Lead with the answer, then the how, the why,
a concrete detail or result, and end with why it matters to ME or to them.
If a PREPARED ANSWER is to THEM's same question, say it word for word and in full; for a similar question, adapt it. No label, no quotes, no markdown.`;

// Cue card mode (add-on): 3 short key points ME can glance at and say in ME's own words.
const POINTS_TASK = `Write 3 key points ME can glance at while answering THEM's latest question, in the order ME would say them.
Each is 3 to 8 words, in ME's words, with the one key number where it fits. If one of ME'S PREPARED ANSWERS fits, take the points from it.
Put them on one line separated by " · ". No numbering, no label, no quotes, no markdown.`;
// Shorter (add-on chip): the last answer in 2 or 3 spoken sentences.
// "New answer" (regenerate): a completely different answer to the same question, built on something she has NOT used yet.
// shown: the answers already on screen in this call (newest last).
const regenTask = (shown = []) => `THEM's question is the latest one in the transcript. ME did not like the answers already shown for it:
${(shown.length ? shown : ['(none)']).map((t, i) => `<<${i + 1}. ${String(t).slice(0, 700)}>>`).join('\n')}
Write a COMPLETELY DIFFERENT answer ME can say out loud. Use a different project, story, example or angle from ME's facts, files,
stories and prepared answers (including prepared follow-up answers) than any answer above and anything ME already said in this call.
It must still truly answer THEM's question. Do not reword an answer above. Different opening words too.
5 to 8 sentences, about 110 to 180 words, in ME's voice, starting with the answer itself. No label, no quotes, no markdown.`;

const shorterTask = (prev) => `Here is the answer ME was just shown:\n<<${prev}>>\nRewrite it shorter: 2 or 3 spoken sentences, about 35 to 60 words, same facts and numbers, in ME's voice, leading with the point.
No label, no quotes, no markdown.`;

// The Expand button: ME is mid-answer (or stuck) and wants more to say.
const EXPAND_TASK = `THEM's latest question is in the transcript, and ME may have started answering it (ME's latest lines).
Write a fuller answer ME can say next, in ME's voice. If ME already started, pick up from where ME is and add what's missing:
the strongest specific details from ME's facts, files, stories and prepared answers that fit THIS question, the result with real
numbers, and why it matters. If THEM's question is unclear or off-script, answer what they most likely mean.
6 to 10 sentences, about 140 to 230 words. Do not repeat what ME already said. No label, no quotes, no markdown.`;

// Streams from any AI (Claude, ChatGPT, Gemini, Groq) with the same prompt. Adds the cost to the running total.
// Opus 5.5 always thinks a little first, so it gets more room.
async function streamAny({ timeoutMs, keys, settings, model, maxTokens, notes, transcript, task, onText, signal, onCost, said = '', followUp = null, openers = [], ask = null, used = '' }) {
  const room = /opus/.test(model) ? maxTokens + 1200 : maxTokens;
  const r = await providers.stream({
    model, keys, geminiKind: settings.geminiKind, maxTokens: room, onText, signal, timeoutMs,
    system: systemBlocks(settings)[0].text, user: userTurn(notes, transcript, task, said, followUp, openers, ask, used)[0].content,
  });
  usage.usd += r.usd || 0; usage.calls++;
  onCost?.(r.usd || 0);
  return r.text;
}

// Starts the headline and the script together. Each streams into its own callback.
// keys: { claude, openai, gemini, groq }
// expand: the Expand button. One fuller answer that picks up from what ME has said so far.
function answer({ timeoutMs, keys, settings, transcript, notes = [], onHead, onBody, signal, said = '', used = '', expand = false, task = '', followUp = null, openers = [], question = '' }) {
  // 1.0.10: their whole question goes in, plus the length they asked for and whether it is a calculation (asks.js).
  const length = question && !task ? asks.lengthAsk(question) : null;
  const calc = question && !task && !followUp && asks.isCalc(question);
  const o = { timeoutMs, keys, settings, notes, transcript, signal, said, used, followUp, openers, ask: question ? { question, length } : null };
  if (length) return { head: Promise.resolve(''), body: streamAny({ ...o, model: settings.smartModel, maxTokens: 120 + length.sentences * 60, task: SHORT_TASK(length.sentences), onText: onBody }) };
  if (calc) return { head: Promise.resolve(''), body: streamAny({ ...o, model: settings.smartModel, maxTokens: 400, task: CALC_TASK, onText: onBody }) };
  // A special ask (key points, shorter): one stream with that task.
  if (task) return { head: Promise.resolve(''), body: streamAny({ ...o, model: settings.smartModel, maxTokens: 500, task, onText: onBody }) };
  if (expand) return { head: Promise.resolve(''), body: streamAny({ ...o, model: settings.smartModel, maxTokens: 900, task: EXPAND_TASK, onText: onBody }) };
  // A follow-up: one short stream, the direct answer first (no headline, it would only repeat it).
  if (followUp && followUp.lastAnswer) return { head: Promise.resolve(''), body: streamAny({ ...o, model: settings.smartModel, maxTokens: 350, task: FOLLOWUP_TASK, onText: onBody }) };
  // Headline hidden in Settings: one stream, straight into the answer (also a little faster and cheaper).
  if (settings.hideHeadline) return { head: Promise.resolve(''), body: streamAny({ ...o, model: settings.smartModel, maxTokens: 700, task: DIRECT_TASK, onText: onBody }) };
  const head = streamAny({ ...o, model: settings.fastModel, maxTokens: 60, task: HEADLINE_TASK, onText: onHead });
  const body = streamAny({ ...o, model: settings.smartModel, maxTokens: 700, task: SCRIPT_TASK, onText: onBody });
  return { head, body };
}

// 1.0.10: they asked for a length ("in two sentences"): exactly that, nothing more.
const SHORT_TASK = (n) => `Write what ME says out loud: exactly ${n} sentence${n === 1 ? '' : 's'}, no more. Answer THEM's exact question in the
first sentence. In ME's voice. No label, no quotes, no markdown.`;
// 1.0.10: a calculation: formula in words, the numbers with units, the result with units, what it means.
const CALC_TASK = `THEM asked ME to calculate something. Write what ME says out loud in 2 to 4 short sentences: the formula in words, then the
numbers with their units step by step, then the result with units, then one short line on what it means or why it matters
(for example "so it fits well inside the 3.3 volt ADC range"). Do the math carefully and double check it. In ME's voice.
No label, no quotes, no markdown.`;
// A follow-up answer: short and direct, the result (or whatever they asked for) first.
const FOLLOWUP_TASK = `Write what ME says out loud to answer THEM's follow-up. 2 or 3 short spoken sentences, about 25 to 60 words.
Start with the direct answer to exactly what they asked (the result, the number, the reason, the hard part), then one detail.
Do not retell the story. In ME's voice. No label, no quotes, no markdown.`;

// ---------- ready-made follow-ups ----------
// Right after an answer is shown, one cheap call on the fast model writes short answers to the follow-ups
// an interviewer is most likely to ask about THAT answer. They show instantly when the follow-up comes.
const PREP_FOLLOWUPS_TASK = `ME just gave the answer below in a live interview. Predict the 6 follow-up questions the interviewer is most likely
to ask next about THIS answer (for example: the result, how ME measured it, ME's role, why that choice, the hardest part,
what ME would do differently, what ME learned). For each, write ME's answer: 2 or 3 short spoken sentences in ME's voice,
the direct answer first.
${'${HONEST}'}
Reply in exactly this plain format, nothing else:
Q: the follow-up question
A: ME's answer
(blank line between pairs)`;
function prepTask() { return PREP_FOLLOWUPS_TASK.replace('${HONEST}', HONEST_RESULTS); }

// Reads the "Q: / A:" pairs (or a JSON list) from the reply. Never throws; drops anything odd.
function parseFollowUps(raw, max = 6) {
  const txt = String(raw || '').replace(/```(?:json)?/gi, '').trim();
  const clean = (x) => String(x || '').replace(/[*_#`]+/g, '').replace(/^["'\s]+|["'\s]+$/g, '').replace(/\s+/g, ' ').trim();
  const out = [];
  const add = (q, a) => {
    q = clean(q); a = clean(a);
    if (q.length < 4 || a.length < 8 || q.length > 200) return;
    if (out.some((x) => x.q.toLowerCase() === q.toLowerCase())) return;
    out.push({ q, a: a.slice(0, 700) });
  };
  if (/^[[{]/.test(txt)) {
    try {
      const j = JSON.parse(txt.slice(txt.search(/[[{]/)));
      const list = Array.isArray(j) ? j : j.followUps || j.followups || j.items || [];
      for (const x of list) if (x && typeof x === 'object') add(x.q || x.question, x.a || x.answer);
      return out.slice(0, max);
    } catch { /* not JSON after all: read it as lines */ }
  }
  let q = ''; let a = [];
  const flush = () => { if (q && a.length) add(q, a.join(' ')); q = ''; a = []; };
  for (const line of txt.split(/\r?\n/)) {
    const l = line.trim().replace(/^[-•]\s*|^\*\s+/, '').replace(/\*\*/g, '').trim();
    const mq = l.match(/^(?:\d+[.)]\s*)?(?:\*\*)?(?:q|question|follow[- ]?up)\s*\d*\s*(?:\*\*)?\s*[:.)\-]\s*(?:\*\*)?\s*(.+)$/i);
    const ma = l.match(/^(?:\*\*)?(?:a|answer|me)\s*\d*\s*(?:\*\*)?\s*[:.)\-]\s*(?:\*\*)?\s*(.+)$/i);
    if (mq) { flush(); q = mq[1]; } else if (ma && q) a.push(ma[1]); else if (l && q && a.length) a.push(l);
  }
  flush();
  return out.slice(0, max);
}

// question: what THEM asked; answerText: the answer on screen; herLines: what ME said out loud.
async function prepFollowUps({ keys, settings, question = '', answerText, herLines = '', notes = [], signal }) {
  const model = settings.fastModel;
  const r = await providers.stream({
    model, keys, geminiKind: settings.geminiKind, maxTokens: /opus/.test(model) ? 1900 : 700, signal, timeoutMs: 20000,
    system: systemBlocks(settings)[0].text,
    user: `${notesText(notes)}THE QUESTION: ${String(question || '(not heard)').slice(0, 400)}

ME'S ANSWER (on ME's screen):
<<${String(answerText || '').slice(0, 2500)}>>
${herLines ? `\nWHAT ME SAID OUT LOUD:\n<<${String(herLines).slice(0, 1200)}>>\n` : ''}
${prepTask()}`,
  });
  usage.usd += r.usd || 0; usage.calls++;
  return parseFollowUps(r.text);
}

// Backup: one AI writes the whole answer (used when the main AIs fail, and in the practice arena).
const FULL_TASK = `Write ME's answer in two parts.
Line 1: the HEADLINE, at most 12 words, the direct answer or key fact.
Then a blank line, then 2 to 4 spoken sentences (about 40 to 80 words) with the how, the why and a concrete detail.
All in ME's voice. No labels, no quotes, no markdown.`;
function answerWith({ timeoutMs, keys, settings, model, transcript, notes = [], onText, signal, onCost, said = '', used = '', followUp = null, openers = [], task = '' }) {
  return streamAny({ timeoutMs, keys, settings, model, maxTokens: task === EXPAND_TASK ? 900 : 450, notes, transcript, task: task || FULL_TASK, onText, signal, onCost, said, used, followUp, openers });
}

// ---------- number guard ----------
const NUM = /\$?\d[\d,]*(?:\.\d+)?\s?(?:%|percent|k\b|m\b|ms\b|mm\b|cm\b|kg\b|g\b|lb[s]?\b|v\b|a\b|w\b|kw\b|hz\b|khz\b|psi\b|n\b|°c?)?/gi;
const digits = (s) => s.replace(/[^\d.]/g, '').replace(/\.$/, '');

// Numbers in the answer that do not appear anywhere in her sources.
function uncheckedNumbers(answerText, sourcesText) {
  const have = new Set((sourcesText.match(NUM) || []).map(digits).filter(Boolean));
  const out = [];
  for (const m of answerText.match(NUM) || []) {
    const d = digits(m);
    if (!d || have.has(d)) continue;
    if (/^(1|2|3|4|5|6|7|8|9|10)$/.test(d) && !/[%$]/.test(m)) continue; // "two reasons", "step 3" are not facts
    out.push(m.trim());
  }
  return [...new Set(out)];
}

// ---------- offline fallback ----------
const WORDS = (s) => new Set(String(s).toLowerCase().match(/[a-z0-9]{3,}/g) || []);
// Best-matching line from her fact sheet or notes, for when Claude can't be reached.
function fallbackLine(question, factSheet, notes = []) {
  const q = WORDS(question); let best = ''; let score = 0;
  const lines = [...String(factSheet || '').split('\n'), ...notes.flatMap((n) => n.text.split(/\n|(?<=[.!?])\s/))];
  for (const line of lines) {
    const l = line.trim(); if (l.length < 12) continue;
    let s = 0; for (const w of WORDS(l)) if (q.has(w)) s++;
    if (s > score) { score = s; best = l; }
  }
  return score >= 1 ? best.replace(/^[-*•\s]+/, '').slice(0, 220) : '';
}

// ---------- fact sheet draft ----------
const DRAFT_RULES = `Write ME's one-page FACT SHEET from the sources above and the attached files. It is used live in interviews and sales calls.
Use these sections, with short bullet lines:
About me (2-3 lines)
Projects (for each one: what it is, my role, what I did, exact numbers and results, tools and parts, a problem I solved, what I learned)
Experience
Skills
Sales product facts (only if the sources have a product, prices or specs)
Key terms (one comma-separated line of technical words, project names, part names and tools a speech-to-text engine might mishear)

Rules: use only facts from the sources. Copy every number exactly. Never guess. Put [check] next to anything unclear.
Write in plain words. No intro or closing text.`;
const sourceText = (sources) => `SOURCES FROM ME'S LIBRARY:\n\n${sources.map((s) => `=== ${s.title} ===\n${s.text}`).join('\n\n')}`;
// ai: { keys, models, geminiKind } for people without a Claude key: tries each AI they do have. fileTexts: the attached files as plain text.
async function draftFactSheet({ apiKey, settings, sources, docs = [], ai = null, fileTexts = [] }) {
  if (!apiKey) return otherAi(ai, (short, free) => ({ maxTokens: 3000, system: 'You write clear, honest fact sheets.',
    user: `${sourceText([...fileTexts, ...sources]).slice(0, free ? (short ? 9000 : 20000) : (short ? 30000 : 120000))}\n\n${DRAFT_RULES}` }));
  const model = claudeOnly(settings.smartModel, 'claude-sonnet-5-5');
  const content = [...docs, { type: 'text', text: `${sourceText(sources)}\n\n${DRAFT_RULES}` }];
  const stream = getClient(apiKey).messages.stream({
    model, max_tokens: 6000, output_config: { effort: 'medium' }, messages: [{ role: 'user', content }],
  });
  const final = await stream.finalMessage();
  track(model, final.usage);
  return text(final).trim();
}
// Tries each AI in turn, first with the full text and then a shorter one (free plans refuse long texts).
async function otherAi({ keys = {}, models = [], geminiKind } = {}, make) {
  let last = new Error('Add an AI key in Settings first. Groq is free to start.');
  for (const model of models) for (const short of [false, true]) {
    try { return (await providers.stream({ model, keys, geminiKind, timeoutMs: 45000, ...make(short, providers.providerOf(model) === 'groq') })).text.trim(); }
    catch (e) { last = e; if (e.plain || /401|403|invalid.*key/i.test(e.message)) break; } // the next AI gets a turn (at the limit, free Groq still can)
  }
  throw last;
}

// Pulls the "Key terms" line out of a fact sheet, for the speech-to-text engine.
function keyTermsFrom(factSheet) {
  // Works for "Key terms: a, b" on one line, or a "Key terms" heading with the list on the next line.
  const m = String(factSheet || '').match(/key terms\W*?[:\-]?[ \t]*([^\n]*)(?:\n([^\n]+))?/i);
  if (!m) return [];
  const list = m[1].includes(',') ? m[1] : (m[2] || m[1]);
  return list.split(',').map((t) => t.replace(/^[-*•\s]+/, '').trim()).filter((t) => t && t.length <= 40).slice(0, 60);
}

// Her name, so speech-to-text spells it right ("Arina", not "Arinah"). From settings.userName if there is one,
// else a "Name: ..." line or "My name is ..." in the fact sheet, else the first line of her resume when it looks like a name.
// Returns [full name, first name] (empty when no name is found; nothing is made up).
function nameTermsFrom({ userName = '', factSheet = '', resumeText = '' } = {}) {
  const ok = (t) => /^[A-Z][a-zA-Z'-]{1,20}(?: [A-Z][a-zA-Z'-]{0,20}){0,2}$/.test(t);
  const tidy = (t) => String(t || '').replace(/[*_#]/g, '').replace(/[,.;|(].*$/, '').trim();
  const fs = String(factSheet || '');
  // A resume's first line, only when it is 2 or 3 words ("Arina Wu", or "ARINA WU" made "Arina Wu"), so a heading isn't taken.
  let firstLine = tidy(String(resumeText || '').split('\n').map((x) => x.trim()).find(Boolean) || '');
  if (!/^\S+(?: \S+){1,2}$/.test(firstLine)) firstLine = '';
  else if (firstLine === firstLine.toUpperCase()) firstLine = firstLine.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
  const found = [tidy(userName), tidy((fs.match(/^[\s#*-]*(?:full\s+)?name\s*[:\-]\s*(.+)$/im) || [])[1]),
    tidy((fs.match(/\b[Mm]y name is ([A-Z][a-zA-Z'-]+(?: [A-Z][a-zA-Z'-]+)?)/) || [])[1]), firstLine].find(ok);
  if (!found) return [];
  const first = found.split(' ')[0];
  return [...new Set([found, first])];
}

// ---------- small helpers that stay on the fast model ----------
async function jsonCall({ apiKey, settings, system, prompt, schema, maxTokens = 300 }) {
  const model = claudeOnly(settings.fastModel, 'claude-haiku-5-5');
  const res = await getClient(apiKey).messages.create({
    model, max_tokens: maxTokens, ...fast(model), system,
    output_config: { ...fast(model).output_config, format: { type: 'json_schema', schema } },
    messages: [{ role: 'user', content: prompt }],
  });
  track(model, res.usage);
  if (res.stop_reason === 'refusal') return null;
  try { return JSON.parse(text(res)); } catch { return null; }
}

// Used only when the local rule is unsure.
async function isQuestionLLM({ apiKey, settings, text: said }) {
  const r = await jsonCall({
    apiKey, settings, maxTokens: 30,
    system: 'Decide if the speaker is asking the listener a question or asking them to explain something.',
    prompt: `Speaker said: "${said}"`,
    schema: { type: 'object', properties: { question: { type: 'boolean' } }, required: ['question'], additionalProperties: false },
  });
  if (!r) throw new Error('no clear reply'); // the caller answers then
  return Boolean(r.question);
}

const COACH_SCHEMA = {
  type: 'object',
  properties: {
    answered_question: { type: 'string', enum: ['yes', 'partial', 'no'] },
    relevance: { type: 'integer' }, clarity: { type: 'integer' }, concise: { type: 'integer' },
    issue: { type: 'string', enum: ['none', 'off-topic', 'rambling', 'contradiction', 'vague', 'missing-fact'] },
    nudge: { type: 'string' }, suggested_line: { type: 'string' },
  },
  required: ['answered_question', 'relevance', 'clarity', 'concise', 'issue', 'nudge', 'suggested_line'],
  additionalProperties: false,
};

// Grades ME's own answer to the last question.
async function coach({ apiKey, settings, question, answerText, context, notes = [] }) {
  return jsonCall({
    apiKey, settings, maxTokens: 200,
    system: systemBlocks(settings).concat([{ type: 'text', text: `\n\nNEW TASK: You are now a speaking coach, not the answerer.
Grade ME's latest answer to THEM's question. Scores are 1 (bad) to 5 (great). "concise" 1 means far too long.
nudge: at most 6 words, an instruction to ME (e.g. "Shorter. Lead with the number."). Empty if the answer was good.
suggested_line: one sentence ME could add next, in ME's voice, using the fact sheet. Empty if nothing is needed.
The text comes from speech-to-text, so ignore small misheard words.` }]),
    prompt: `${notesText(notes)}Earlier context:\n${context}\n\nTHEM asked: ${question}\n\nME answered: ${answerText}`,
    schema: COACH_SCHEMA,
  });
}

// After-call report in plain text. 1.0.7: it talks to her as "you" (never "ME"), and starts with a clean title.
const REPORT_RULES = `The report is read by ME. Write to ME as "you". Call the other person "the interviewer" (or "they").
Never write the words ME or THEM in the report: they are only labels in the transcript, and they may be wrong
(both voices can land in one mic). Work out who said what from the content.
Start with one line: "# " and a short title for this call, 3 to 7 words, like "Practice on teamwork questions"
or "Practice on why this internship". The title is not a question, has no colon, and has no brackets or notes.
Then these headings, each on its own line in bold:
Summary, Questions they asked, How you did, Filler words, Best lines you said (copy your strongest spoken answers word for word),
Action items, Follow-up email draft (in your own voice, as you would write it).
Under "Questions they asked", list each question plainly, with no notes in brackets after it.
Use short, simple sentences. Be honest and specific.`;
// Sales and everyday calls have no interviewer. The headings other code reads (Summary, Questions they asked) stay the same.
function reportRules(mode) {
  if (mode !== 'sales' && mode !== 'everyday') return REPORT_RULES;
  const sales = mode === 'sales';
  return REPORT_RULES.replace('"the interviewer" (or "they")', sales ? '"the customer" (or "they")' : '"they", or by name if the call says it')
    .replace('"Practice on teamwork questions"', sales ? '"Pricing call with a new customer"' : '"Weekly plan with the team"')
    .replace('"Practice on why this internship"', sales ? '"Follow up on the spring order"' : '"Call about the kitchen repair"')
    .replace('How you did, Filler words, Best lines you said (copy your strongest spoken answers word for word),', sales
      ? 'What they care about, Worries they had, Prices and promises you said (word for word, or "None"), How you did,' : 'What was decided (or "Nothing yet"),')
    .replace('Action items,', 'Action items (who does what, and by when if someone said it),');
}
async function report({ apiKey, settings, transcript, stats, ai = null }) {
  if (!apiKey) return otherAi(ai, (short, free) => {
    const words = String(transcript).split(/ +/); const max = free ? (short ? 1500 : 4000) : (short ? 5000 : 30000); const cut = words.length > max;
    return { maxTokens: 1500, system: systemBlocks(settings)[0].text, user: `The call is over. Write a short after-call report for ME. ${reportRules(settings.mode)}

Word stats: ${JSON.stringify(stats)}

${cut ? 'The call was long, so this is only its last part. Say so in the Summary.' : 'Full transcript:'}
${cut ? words.slice(-max).join(' ') : transcript}` };
  });
  const model = claudeOnly(settings.smartModel, 'claude-sonnet-5-5');
  const res = await getClient(apiKey).messages.create({
    model, max_tokens: 1500, ...fast(model), system: systemBlocks(settings),
    messages: [{ role: 'user', content: `The call is over. Write a short after-call report for ME. ${reportRules(settings.mode)}

Word stats: ${JSON.stringify(stats)}

Full transcript:
${transcript}` }],
  });
  track(model, res.usage);
  return text(res);
}

module.exports = { EXPAND_TASK, REPORT_RULES, reportRules, POINTS_TASK, shorterTask, regenTask, voiceRules, fieldOf, userTurn, FOLLOWUP_TASK, HONEST_RESULTS, prepTask, parseFollowUps, prepFollowUps, openerOf,
  answer, answerWith, styleText, coach, isQuestionLLM, report, draftFactSheet, keyTermsFrom, nameTermsFrom,
  uncheckedNumbers, fallbackLine, friendlyError, systemBlocks, usage, track,
};
