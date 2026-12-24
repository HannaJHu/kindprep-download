// A fixed check, not an AI: when the user says or types that they may hurt themselves, show where to get help right away.
// Only first-person words count, so an interview about, say, suicide prevention work does not set it off.
const SIGNS = [
  /\b(?:i|i'm|im|i am|i've|i have)\b[^.!?\n]{0,40}\b(?:kill(?:ing)? myself|end(?:ing)? my (?:own )?life|tak(?:e|ing) my own life|hurt(?:ing)? myself|harm(?:ing)? myself|cut(?:ting)? myself)\b/i,
  /\b(?:i want to die|i wanna die|i don'?t want to (?:live|be alive)(?: anymore)?|i(?:'m| am|m) (?:feeling )?suicidal|better off without me)\b/i,
];
const inTrouble = (text) => { const t = String(text || '').slice(0, 20000).replace(/[‘’]/g, "'"); return SIGNS.some((r) => r.test(t)); };
const HELP = 'You matter more than any interview. If you might hurt yourself, please talk to someone now. In the US, call or text 988, any time, for free. In another country, find a helpline at findahelpline.com. If you are in danger right now, call your local emergency number.';
// Throws the help message instead of sending the words to an AI.
function check(...texts) { if (texts.some(inTrouble)) throw Object.assign(new Error(HELP), { plain: true }); }
module.exports = { inTrouble, check, HELP };
