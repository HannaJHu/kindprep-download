// A call must never break in the middle: an AI that fails, hangs or stops, the speech service dropping, the limit.
process.env.KP_STALL_MS ||= '3000'; // the real app waits 12 seconds, the test does not need to
const Q = require('./lib'); const { check: c, ai, wait } = Q;
Q.seed({ settings: Q.READY }); Q.giveKeys('deepgram', 'groq', 'anthropic');
Q.start(async ({ js, until, say, sent, socks }) => {
  await js('beginCall();true'); c(await until(() => js('inCall')), 'the call starts'); await until(() => socks.length >= 2);
  const ask = async (q) => { await wait(200); sent.length = 0; const t = Date.now(); await say('them', q); await js("$('askBtn').click();true"); return t; };
  const answers = () => JSON.stringify(sent.filter((x) => x.ch === 'answer').map((x) => x.data)); const got = (re, ms) => until(() => re.test(answers()), ms);
  await ask('Why do you want to be a nurse?'); c(await got(/Claude says/), 'the main AI answers');
  ai.claude.mode = 'error'; await ask('What is your biggest strength?'); c(await got(/Groq says/, 7000), 'main AI out of credit: the backup answers');
  ai.claude.mode = 'hang'; let t = await ask('How do you handle stress at work?'); c(await got(/Groq says/, 13000), 'main AI says nothing: the backup answers'); const s = (Date.now() - t) / 1000; c(s < 11, `and soon (${s.toFixed(1)} s)`);
  ai.claude.mode = 'stall'; await ask('Tell me about a hard day you had?'); c(await got(/"state":"done"/, 9000), 'main AI stops in the middle: the answer ends, what it wrote stays'); c(/Claude says/.test(answers()), 'its first words are on screen');
  ai.claude.mode = 'error'; ai.groq.mode = 'error'; await ask('What did you do for the food drive?'); c(await got(/"state":"fallback"/, 9000), 'no AI works: a line from my own facts shows'); c(await js('inCall'), 'the call is still on');
  ai.claude.mode = 'ok'; ai.groq.mode = 'ok'; await ask('Why should we hire you for this job?'); c(await got(/Claude says/), 'and the next question works again');
  Q.deepgram.down(); await wait(3000); Q.deepgram.up(); c(await until(() => socks.length >= 2, 15000), 'speech service gone for 3 seconds: it connects again'); c(await js('inCall'), 'the call stayed on');
  await ask('What are your goals for next year?'); c(await got(/Claude says/), 'and it hears the next question');
  await js('api.saveSettings({ dailyCapUSD: 0.01 });true'); Q.req('spending.js').record('claude', 50); await wait(200);
  await ask('How would a friend describe you?'); c(await got(/Groq says/, 8000), 'at the spending limit: free Groq still answers'); c(await js('inCall'), 'the call is still on at the limit');
  await js('stopCall();true'); c(await until(() => js('!inCall')), 'the call ends when I end it'); await wait(800);
  c(Q.errors.length === 0, `no errors ${Q.errors.slice(0, 2).join(' | ')}`);
});
