// Sharing numbers with the makers of Kindprep. Off until the person turns a group on, one group at a time.
// It starts from the same list as "Share my stats" (counts only), and lets out only the lines in the groups they ticked.
const GROUPS = {
  use: ['Finished setup', 'Setup stopped at', 'Practice answers', 'Practice calls', 'Real calls', 'Days used'],
  help: ['Came back within a week', 'Still used it after a week', 'Filler words in 100, first 3 answers', 'Filler words in 100, last 3 answers'],
  setup: ['AI keys added', 'Speech-to-text'],
  trouble: ['Kindprep version', 'App errors lately'],
};
const NONE = Object.freeze({ use: false, help: false, setup: false, trouble: false });
// Only a real "true" counts as yes. Anything missing, odd or new is a no.
const clean = (c) => Object.fromEntries(Object.keys(NONE).map((k) => [k, Boolean(c) && typeof c === 'object' && Object.hasOwn(c, k) && c[k] === true]));
const any = (c) => Object.values(clean(c)).some(Boolean);
// list: [name, value] pairs from share.build. Returns only what they allowed.
function allowed(list, choices) {
  const c = clean(choices); const ok = new Set(Object.keys(GROUPS).filter((k) => c[k]).flatMap((k) => GROUPS[k]));
  return list.filter(([name]) => ok.has(name));
}
// A short message to PostHog, only when a number changed: two minutes apart, and ten a day at most. No PostHog code is in the app, so it cannot collect anything by itself.
// The code (id) is random. It only lets the makers delete these numbers when the person asks.
const today = (now = new Date()) => `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`; // the day on their clock
const GAP = 120000; const MAX = 10;
// May this list go out now? Gives the new record to save before sending, or null.
function due(sent, list, now = new Date()) {
  const s = sent && typeof sent === 'object' ? sent : {}; const n = s.day === today(now) ? Number(s.n) || 0 : 0; const last = JSON.stringify(list);
  return !list.length || s.last === last || n >= MAX || (n && Math.abs(now - (Number(s.at) || 0)) < GAP) ? null : { day: today(now), n: n + 1, at: +now, last };
}
const body = (key, id, list, now = new Date()) => ({ api_key: key, sent_at: now.toISOString(), batch: [{ type: 'capture', event: 'numbers', distinct_id: id, timestamp: now.toISOString(),
  properties: { ...Object.fromEntries(list), $geoip_disable: true } }] });
async function send({ config, id, list, get = fetch, now, signal }) {
  if (!config.posthogKey || !id || !list.length) return false;
  const r = await get(config.posthogUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body(config.posthogKey, id, list, now)), signal: AbortSignal.any([AbortSignal.timeout(15000), ...(signal ? [signal] : [])]) });
  return r.ok;
}
module.exports = { GROUPS, NONE, clean, any, allowed, today, due, body, send };
