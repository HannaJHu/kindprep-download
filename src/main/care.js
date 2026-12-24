// A fixed check, not an AI: when the user says or types that they may hurt themselves, show where to get help right away.
// Only first-person words count, so an interview about, say, suicide prevention work does not set it off.
const SIGNS = [
  /\b(?:kill(?:ing)? my ?self|end(?:ing)? my (?:own )?life|tak(?:e|ing) my own life)\b/i,
  // Hurting yourself on purpose, not "I hurt myself climbing".
  /\b(?:want(?:ed|ing)? to|wanna|going to|gonna|plan(?:ning)? to|thinking (?:about|of)|thought (?:about|of)|urge to|keep) (?:just )?(?:hurt|harm|cut)(?:ting|ing)? my ?self\b/i,
  /\bmight (?:hurt|harm) myself(?! (?:on|with|if|by|while|lifting|doing))\b|\bbeen (?:hurting|harming|cutting) my ?self\b/i,
  /\b(?:i want to die|i wanna die|i don'?t want to (?:live|be alive)|i(?:'m| am|m) (?:feeling )?suicidal|better off without me|i (?:want|wanna|just want) (?:to )?end it all)\b/i,
  /\bi(?:'m| am|m|'ve| have)?(?: \w+){0,3} (?:thinking|thought) (?:about|of) (?:suicide|ending it all)\b/i,
  /\bi (?:just |really )?(?:want|wanna) (?:to )?end it\s*(?:[.!?]|$)/i,
];
const inTrouble = (text) => { const t = String(text || '').slice(0, 20000).replace(/[‘’]/g, "'"); return SIGNS.some((r) => r.test(t)); };
const HELP = 'You matter more than any interview. If you might hurt yourself, please talk to someone now. In the US, call or text 988, any time, for free. In another country, find a helpline at findahelpline.com. If you are in danger right now, call your local emergency number.';
// Throws the help message instead of sending the words to an AI.
function check(...texts) { if (texts.some(inTrouble)) throw Object.assign(new Error(HELP), { plain: true }); }
module.exports = { inTrouble, check, HELP };
