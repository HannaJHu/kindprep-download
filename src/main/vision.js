// Pictures and the screen: Diagram practice (questions about a picture you pick) and Screen help (one screenshot,
// answered from your own prep). Nothing here runs until you click; screen help is off until you turn it on.
// Pure helpers are at the top so they can be tested without Electron.

const MAX_CONTEXT = 12000;

// Your own prep, short enough to send with a picture: facts, background, resume and the answers you kept.
function prepContext({ settings = {}, interview = null, max = MAX_CONTEXT } = {}) {
  const parts = [];
  const add = (title, text) => { text = String(text || '').trim(); if (text) parts.push(`## ${title}\n${text}`); };
  if (interview) add('The interview', [interview.company, interview.role].filter(Boolean).join(', '));
  add('My facts', settings.factSheet);
  add('My resume', settings.resumeText);
  add('Background', settings.background);
  if (interview) {
    const kept = (interview.questions || []).filter((q) => q.answer && q.answer.approved && (q.answer.full || (q.answer.cues || []).length))
      .map((q) => `Q: ${q.text}\nA: ${q.answer.full || q.answer.cues.join('; ')}`);
    add('Answers I kept', kept.join('\n\n'));
    add('My notes', interview.notes);
  }
  let out = parts.join('\n\n');
  if (out.length > max) out = `${out.slice(0, max)}\n[cut for length]`;
  return out;
}

const DIAGRAM_SYSTEM = [
  'You are a friendly interviewer in the person\'s own field, helping them practice for an interview.',
  'You get a picture (a chart, slide, diagram, schematic, product drawing or a screenshot) and the person\'s own prep notes.',
  'Write 3 questions an interviewer might ask while pointing at this picture, such as what a part does, why it is there,',
  'or what happens if it is removed or changed. Point at real things you can see, and say where they are in the picture',
  '(for example "the capacitor next to the regulator, top left").',
  'For each, write a model answer the person could say out loud in 3 to 5 short sentences. Use their notes where they fit.',
  'Never make up the person\'s experience: only mention their projects if their notes say so. If you are not sure what a part is, say so in the answer.',
  'Reply with JSON only: {"questions":[{"q":"...","where":"...","answer":"..."}]}',
].join(' ');

function diagramUser(context, note, asked = []) {
  const had = (asked || []).map((x) => String(x || '').slice(0, 200)).filter(Boolean).slice(0, 30);
  return [note ? `What the picture is, in the person's words: ${String(note).slice(0, 400)}` : '',
    context ? `The person's prep notes:\n${context}` : 'The person has no prep notes yet.',
    had.length ? `Already asked (ask about other parts of the picture, not these again):\n${had.map((x) => `- ${x}`).join('\n')}` : ''].filter(Boolean).join('\n\n');
}

// The model's reply as a list of { q, where, answer }. Takes JSON, JSON inside a code block, or plain numbered text.
function parseDiagram(text) {
  const raw = String(text || '').trim();
  const tryJson = (s) => { try { return JSON.parse(s); } catch { return null; } };
  let j = tryJson(raw);
  if (!j) { const m = raw.match(/\{[\s\S]*\}/); if (m) j = tryJson(m[0]); }
  let list = j && Array.isArray(j.questions) ? j.questions : Array.isArray(j) ? j : null;
  if (!list) {
    // Plain text: "1. question" then the answer under it.
    list = []; let cur = null;
    for (const line of raw.split(/\n/)) {
      const m = line.trim().match(/^(?:q(?:uestion)?\s*)?\d{1,2}\s*[.):]\s*(.+)$/i);
      if (m) { cur = { q: m[1], answer: '' }; list.push(cur); } else if (cur && line.trim()) cur.answer += `${cur.answer ? ' ' : ''}${line.trim().replace(/^(?:a(?:nswer)?\s*[:.]\s*)/i, '')}`;
    }
  }
  return list.map((x) => ({ q: String(x.q || x.question || '').trim(), where: String(x.where || '').trim(), answer: String(x.answer || x.a || '').trim() }))
    .filter((x) => x.q.length >= 6 && x.answer).slice(0, 5);
}

const SCREEN_SYSTEM = [
  'You write the exact words the user will say out loud on a call, in the first person, as the user, talking to the person who asked.',
  'Never talk to the user, never say "you" to mean the user, and never mention a screenshot, notes, prep, an AI or what you can or cannot see.',
  'You get one picture of the screen, the question (it may be empty), the last few lines of the call, and the user\'s own prep notes. The call lines come from speech-to-text, so words may be misheard and the ME and THEM labels may be wrong. On a call, the asker is looking at the same thing.',
  'First decide if the question is about the screen. It is when it points at something ("this", "this part", "help me understand this", "what is on the screen") or names something you can see. If it is not (a general question, a definition, a follow-up like "how do you build a DCF model" or "what discount rate would you use"), answer it plainly and do not bring up the screen or "the example on the screen".',
  'When it is about the screen, look carefully first. Read the labels and text that are really there (part names like Q1, L1, C1, D1, values like 10 uF, titles, axis names) and call things by those names. Say only what you can actually read. Never say "on the left" or "on the right" unless the picture clearly shows it; use the label instead. If a label is too small to read, don\'t guess it; describe the part in general words, like "the switch" or "the inductor".',
  'If you are not sure what something is, say only the part you are sure of. Being right matters more than sounding complete.',
  'Answer in 2 to 4 short, warm, plain sentences. Lead with the answer. Sound like a person, not a report. No lists, no headings.',
  'Never invent the user\'s reasons, plans, projects, experience, numbers or results. Don\'t add lines like "the kind of thing I\'d want for my project" or "I\'m comparing that to..." unless the prep notes say it. When asked to explain something on the screen, just explain it.',
  'If the question is about the user\'s own work or choices (why they designed it that way) and the notes don\'t say, give a short, honest first-person answer from what is clearly visible and add [check] at the very end, so the user knows to make it true before saying it.',
  'Ignore the user\'s own call helper app (Kindprep captions, buttons) unless the question is about it.',
].join(' ');

// recent: the last lines of the call ("ME: ...", "THEM: ..."), so a missed or cut-off question can still be worked out.
function screenUser(context, question, recent = '') {
  const q = String(question || '').trim();
  const lines = String(recent || '').trim().split('\n').slice(-8).join('\n').slice(-1500);
  return [q ? `The question: ${q.slice(0, 600)}` : (lines
    ? 'No clear question was heard. Use the last lines of the call to work out what they want and answer that. If they want nothing in particular, in 2 or 3 first-person sentences, explain the main thing on the screen by its real labels.'
    : 'No question was asked out loud. In 2 or 3 first-person sentences, explain the main thing on the screen by its real labels, the way the user would present it.'),
    lines ? `The last lines of the call:\n${lines}` : '',
    context ? `My prep notes:\n${context}` : ''].filter(Boolean).join('\n\n');
}

// Screen help: instructions and prep notes go in the system prompt (cached between clicks), the question in the message.
function screenParts(context, question, recent = '') {
  return { system: context ? `${SCREEN_SYSTEM}\n\nTheir prep notes:\n${context}` : SCREEN_SYSTEM, prompt: screenUser('', question, recent) };
}

// For capturing by itself: a tiny grey picture of the screen, and how different two of them are (0 to 1).
function signature(bitmap, width, height, cols = 32, rows = 18) {
  const out = new Uint8Array(cols * rows); if (!bitmap || !width || !height) return out;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = Math.min(width - 1, Math.floor((c + 0.5) * width / cols)); const y = Math.min(height - 1, Math.floor((r + 0.5) * height / rows));
      const i = (y * width + x) * 4; out[r * cols + c] = (bitmap[i] + bitmap[i + 1] + bitmap[i + 2]) / 3; // BGRA or RGBA: the mean is the same
    }
  }
  return out;
}
function difference(a, b) {
  if (!a || !b || a.length !== b.length || !a.length) return 1;
  let changed = 0; for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 24) changed++;
  return changed / a.length;
}
const CHANGED = 0.08; // about one cell in twelve: a new slide or a new picture, not a moving cursor or a clock

const MAX_IMAGE = 10 * 1024 * 1024;
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };

// Pictures kept on questions are saved under a name made from their bytes, so the same picture saved twice is one file.
const PICTURE_NAME = /^[a-f0-9]{16}\.(png|jpg|jpeg|webp|gif)$/;
function pictureName(buf, mime = 'image/png') {
  const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }[mime] || 'png';
  return `${require('crypto').createHash('sha1').update(buf).digest('hex').slice(0, 16)}.${ext}`;
}
// What to say when the file isn't a picture Kindprep can use. iPhone photos get the way to make a JPG.
const notPicture = (file) => (/\.(heic|heif)$/i.test(String(file || ''))
  ? 'Kindprep can\'t read iPhone photos (HEIC) yet. Open the photo in the Windows Photos app, click Save as, and pick JPG. Then pick the JPG here.'
  : 'Pick a PNG, JPG, WEBP or GIF picture.');
const mimeOf = (name) => MIME[`.${String(name).split('.').pop().toLowerCase()}`] || 'image/png';

// Does a spoken question point at something on the screen ("What is this part?", "Walk me through this schematic")?
// Then a tap answers from a screenshot instead of from words alone. Careful with "this project", "this role" and
// "work here": they are about her story or the job, not the screen, so they stay plain answers.
const SEEN = ['part', 'parts', 'component', 'components', 'diagram', 'diagrams', 'schematic', 'schematics', 'slide', 'slides', 'graph', 'graphs',
  'chart', 'charts', 'plot', 'board', 'pcb', 'circuit', 'circuits', 'block', 'blocks', 'figure', 'image', 'picture', 'photo', 'screenshot', 'drawing',
  'layout', 'trace', 'traces', 'net', 'node', 'pin', 'pins', 'chip', 'ic', 'resistor', 'resistors', 'capacitor', 'capacitors', 'cap', 'inductor',
  'diode', 'diodes', 'transistor', 'transistors', 'mosfet', 'fet', 'bjt', 'op-amp', 'opamp', 'amplifier', 'regulator', 'connector', 'wire', 'wires',
  'curve', 'waveform', 'axis', 'peak', 'spike', 'label', 'box', 'arrow', 'arrows', 'symbol', 'equation', 'formula', 'code', 'snippet', 'function',
  'loop', 'variable', 'table', 'module', 'sensor', 'motor', 'magnet', 'magnets', 'coil', 'pad', 'pads', 'via', 'vias', 'footprint', 'terminal',
  'port', 'header', 'gate', 'bus', 'layer', 'filter', 'mcu', 'microcontroller', 'battery', 'led', 'fuse', 'transformer', 'heatsink',
  'cad', 'assembly', 'sketch', 'mesh', 'icon', 'button', 'screen', 'window'];
const SEEN_RE = new RegExp(`\\b(?:this|that|these|those)\\s+(?:(?:little|small|big|tiny|red|blue|green|yellow|black|white|top|bottom|left|right|middle|upper|lower|highlighted|circled|first|second|third|last|other)\\s+){0,2}(?:${SEEN.map((w) => w.replace(/[-]/g, '\\-')).join('|')})\\b`, 'i');
const PLACE_RE = /\b(?:on (?:the |my |your |this )?screen|screen ?share|what you (?:can )?see|you(?:'re| are)? (?:can )?see(?:ing)? (?:here|there)|(?:right|over|up|down) here|shown here|here on the|i'?m (?:showing|sharing|pointing)|i am (?:showing|sharing|pointing)|pointing (?:at|to)|my (?:cursor|mouse|pointer)|highlighted|circled|(?:top|bottom|upper|lower)[- ](?:left|right)|can you see (?:this|my screen|it)|look(?:ing)? at (?:this|that|these|the screen|my screen)|this here|that one there)\b/i;
// "What is this?", "What does this do?", "What are these?" with nothing after, or a word about the thing itself.
const WHAT_RE = /\bwhat(?:'s| is| are| does| do)\s+(?:this|that|these|those)\b(?:\s+([a-z'-]+))?/i;
// "Can you help me understand this?", "Explain this", "Walk me through that": the thing on the screen, with no noun.
const HELP_RE = /\b(?:understand|explain|walk (?:me |us )?through|go (?:over|through)|talk (?:me |us )?through|describe|break down)\s+(?:this|that|these|those)\s*(?:[?.!,]|$|one\b|here\b|there\b|for me\b|to me\b|a (?:bit|little)\b)/i;
const WHAT_OK = new Set(['do', 'does', 'mean', 'means', 'show', 'shows', 'represent', 'represents', 'one', 'ones', 'here', 'there', 'thing', 'things', 'for', 'called', 'doing', 'connected', 'connect']);
function pointsAtScreen(question) {
  const q = String(question || '').replace(/[’`]/g, "'").trim();
  if (q.length < 4) return false;
  if (SEEN_RE.test(q) || PLACE_RE.test(q) || HELP_RE.test(q)) return true;
  const m = q.match(WHAT_RE);
  return Boolean(m && (!m[1] || WHAT_OK.has(m[1].toLowerCase())));
}

module.exports = { PICTURE_NAME, pictureName, mimeOf, prepContext, DIAGRAM_SYSTEM, diagramUser, parseDiagram, SCREEN_SYSTEM, screenUser, screenParts, signature, difference, CHANGED, MAX_IMAGE, MIME, notPicture, pointsAtScreen };
