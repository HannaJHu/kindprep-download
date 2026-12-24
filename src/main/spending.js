// Money spent on paid AIs and speech-to-text, added up over time. Saved in %APPDATA%\Kindprep Beta\spending.json.
// These are estimates from each service's published prices. Your real bill is on each service's own website.
// Free choices (Groq and Gemini free tiers, Codex on your ChatGPT plan, the on-laptop speech model) add $0.
const fs = require('fs');
const path = require('path');
const { readSaved, keepDamaged } = require('./safefile');

let file = ''; let data = null;
const fresh = () => ({ since: new Date().toISOString(), total: 0, byAi: {}, months: {}, days: {} });
const two = (n) => String(n).padStart(2, '0');
const day = (d = new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; // your own day, so the limit starts over at your midnight

function init(dir) {
  file = path.join(dir, 'spending.json');
  const text = readSaved(file); data = null; // throws if the file is locked, so the total never starts over by mistake
  if (text !== null) { try { data = JSON.parse(text); if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('not an object'); } catch { keepDamaged(file); data = null; } }
  if (!data) data = fresh();
  for (const k of ['byAi', 'months', 'days']) if (!data[k] || typeof data[k] !== 'object') data[k] = {};
  if (typeof data.total !== 'number') data.total = 0;
}

let timer = null;
function save() {
  if (!file || timer) return;
  timer = setTimeout(() => { timer = null; try { fs.writeFileSync(`${file}.tmp`, JSON.stringify(data)); fs.renameSync(`${file}.tmp`, file); } catch { /* try next time */ } }, 1500);
}

// who: 'claude', 'openai', 'gemini', 'groq' or 'deepgram'. usd: the estimated cost of one request.
function record(who, usd) {
  if (!data || !(usd > 0) || !Number.isFinite(usd)) return;
  const d = day(); const m = d.slice(0, 7);
  data.total += usd; data.byAi[who] = (data.byAi[who] || 0) + usd;
  data.months[m] = (data.months[m] || 0) + usd; data.days[d] = (data.days[d] || 0) + usd;
  const keep = Object.keys(data.days).sort().slice(-62); data.days = Object.fromEntries(keep.map((k) => [k, data.days[k]])); // about 2 months
  save();
}

function summary() {
  if (!data) return { since: '', total: 0, today: 0, month: 0, byAi: {}, months: {} };
  const d = day();
  return { since: data.since, total: data.total, today: data.days[d] || 0, month: data.months[d.slice(0, 7)] || 0, byAi: { ...data.byAi }, months: { ...data.months } };
}

function flush() { if (timer) { clearTimeout(timer); timer = null; } if (file && data) try { fs.writeFileSync(file, JSON.stringify(data)); } catch { /* ignore */ } }

// The spending limit for one day. cap(): dollars, 0 for none. live(): speech-to-text in the call right now, not recorded yet.
let cap = () => 0; let live = () => 0;
function setLimit(o) { cap = o.cap; live = o.live; }
const over = () => { const c = Number(cap()) || 0; return c > 0 && summary().today + (Number(live()) || 0) >= c; };
const LIMIT = "You reached today's spending limit. Raise it in Settings, Spending, or wait until tomorrow.";
// Every paid AI request asks this first. Free AIs don't need to.
function check() { if (over()) throw Object.assign(new Error(LIMIT), { plain: true }); }

module.exports = { init, record, summary, flush, setLimit, over, check, LIMIT };
