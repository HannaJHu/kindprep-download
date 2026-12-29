// Run by the build, not by npm test. Sends one message named "build check" with only the version, to see that PostHog takes it.
const config = require('../src/main/collect-config.json'); const { body } = require('../src/main/collect');
(async () => {
  if (!config.posthogKey) { console.log('No PostHog key, so nothing to check.'); return; }
  const b = body(config.posthogKey, 'build-check', [['Kindprep version', require('../package.json').version]]); b.batch[0].event = 'build check';
  const r = await fetch(config.posthogUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b), signal: AbortSignal.timeout(30000) });
  console.log(r.status, (await r.text()).slice(0, 200)); if (!r.ok) throw new Error('PostHog did not take it.');
})().catch((e) => { console.error(e.message); process.exit(1); });
