// 1.0.10: what kind of answer their question wants, read from their words.
// lengthAsk: "In two sentences, what was your lab-on-a-chip about?" -> { sentences: 2 }
// isCalc: "If the gain is 50 and the shunt is 3 milliohms, how much voltage at the ADC with 7 amps?" -> true
const NUM = { one: 1, a: 1, single: 1, two: 2, couple: 2, three: 3, few: 3, four: 4, five: 5 };

function lengthAsk(q) {
  const t = String(q || '').toLowerCase();
  let m = t.match(/\bin (?:just |only )?(one|a single|a|two|a couple(?: of)?|three|a few|four|five|\d)\s+(?:short\s+)?sentences?\b/);
  if (m) { const w = m[1].replace(/^a single$/, 'single').replace(/^a couple(?: of)?$/, 'couple').replace(/^a few$/, 'few'); return { sentences: Number(w) || NUM[w] || 2 }; }
  m = t.match(/\b(?:in|under|about)\s+(\d+|thirty|sixty|ten|twenty)\s+seconds?\b/);
  if (m) { const s = Number(m[1]) || { ten: 10, twenty: 20, thirty: 30, sixty: 60 }[m[1]]; return { sentences: Math.max(1, Math.min(6, Math.round(s / 8))) }; }
  if (/\b(in one word|one word answer|yes or no)\b/.test(t)) return { sentences: 1 };
  if (/\b(briefly|brief(?:ly)? (?:describe|explain|tell)|quick(?:ly)? (?:summary|overview|intro)|short version|in a nutshell|high[- ]level|elevator pitch|tl;?dr)\b/.test(t)) return { sentences: 3 };
  return null;
}

function isCalc(q) {
  const t = String(q || '').toLowerCase();
  const hasNum = /\d|\b(one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifty|hundred|thousand|milli|kilo|mega)\w*\b/.test(t);
  const asks = /\b(how much|how many|what (?:is|would be|will be|'s) the (?:value|voltage|current|resistance|power|gain|frequency|cutoff|ripple|force|energy|time constant)|calculate|compute|what voltage|what current|what power|expect at)\b/.test(t);
  return hasNum && asks;
}

module.exports = { lengthAsk, isCalc };
