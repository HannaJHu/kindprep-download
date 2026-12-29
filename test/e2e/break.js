// Break things on purpose in the middle of a call. The call has to go on each time.
process.env.KP_PING_MS ||= '1000'; process.env.KP_STALL_MS ||= '3000'; // short waits, so the test is quick
const Q = require('./lib'); const { check: c, ai, wait, socks } = Q; const fs = require('fs'); const path = require('path'); const { dialog, BrowserWindow } = require('electron');
Q.seed({ settings: { ...Q.READY, alwaysAnswer: false } }); Q.giveKeys('deepgram', 'groq', 'anthropic');
Q.start(async ({ win, js, until, say, sent }) => {
  await js('beginCall();true'); c(await until(() => js('inCall')), 'the call starts'); await until(() => socks.length >= 2);
  const answers = () => JSON.stringify(sent.filter((x) => x.ch === 'answer').map((x) => x.data)); const got = (re, ms) => until(() => re.test(answers()), ms);
  const ask = async (q) => { await wait(200); sent.length = 0; await say('them', q); await js("$('askBtn').click();true"); };
  // A line that is dead without saying so (after sleep, or a new Wi-Fi)
  let n = socks.length; socks[socks.length - 1].ws._socket.pause(); c(await until(() => socks.length >= n + 1, 9000), 'speech line frozen: it notices and connects again'); await wait(500);
  await ask('What are your goals for the year?'); c(await got(/Claude says/), 'and it hears the next question');
  // Only a few words, then nothing: a clean answer from the backup
  ai.claude.text = 'I led the'; ai.claude.mode = 'stall'; await ask('What is your biggest strength at work?'); c(await got(/Groq says/, 9000), 'a cut-off answer: the backup writes a whole one'); const a = sent.filter((x) => x.ch === 'answer').map((x) => x.data); c(a.filter((x) => x.state === 'start').length === 2, 'the half sentence is cleared first');
  ai.claude.text = 'I led a food drive that fed 60 families.'; await ask('What are you proud of so far?'); await wait(5500); c(/60 families/.test(answers()) && !/Groq says/.test(answers()), 'a whole short answer stays, even when the end signal is late');
  // An empty reply
  ai.claude.mode = 'ok'; ai.claude.text = ' '; await ask('How do you handle a busy day?'); c(await got(/Groq says/, 6000), 'an empty reply: the backup answers');
  // Two taps: the newer one wins, also while a backup is writing
  ai.claude.mode = 'error'; ai.groq.text = 'OLD ONE'; ai.groq.mode = 'hang'; await ask('Why did you leave your last job?'); await wait(1500); ai.claude.mode = 'ok'; ai.claude.text = 'Claude says the new one.'; ai.groq.mode = 'ok'; await ask('What do you do for fun on weekends?'); c(await got(/the new one/), 'a second tap while the backup is thinking'); await wait(1500); c(!/OLD ONE/.test(answers()), 'the old answer never mixes in');
  // Hands-free with Claude out of credit
  await js('api.saveSettings({ alwaysAnswer: true });true'); await wait(300); ai.claude.mode = 'error'; ai.groq.text = 'Groq says yes.'; sent.length = 0; await say('them', "Alright, let's start. Please walk me through your resume."); c(await got(/Groq says/, 9000), `hands-free: it still answers by itself when Claude is down`);
  sent.length = 0; await say('them', 'Let me explain how our team works on projects.'); await wait(2800); c(!/"start"/.test(answers()), 'and a plain "let me explain" never replaces the answer being read');
  ai.claude.mode = 'ok'; ai.claude.text = 'Claude says hi.'; await js('api.saveSettings({ alwaysAnswer: false });true');
  // A saved file that is held by another program
  const f = path.join(Q.ud, 'settings.json'); const was = fs.readFileSync(f, 'utf8'); fs.mkdirSync(`${f}.tmp`); await js("api.saveSettings({ theme: 'dark' });true"); await wait(400); c((await js('api.getSettings()')).theme === 'dark', 'settings file held: the change is kept in memory'); c(fs.readFileSync(f, 'utf8') === was, 'and the file is not damaged');
  fs.rmdirSync(`${f}.tmp`); c(await until(() => JSON.parse(fs.readFileSync(f, 'utf8')).theme === 'dark', 5000), 'then it is saved by itself'); c(JSON.parse(fs.readFileSync(f, 'utf8')).factSheet === Q.READY.factSheet, 'my facts are still there');
  // The mic goes away
  n = socks.length; await js("Capture.streams[0].getAudioTracks()[0].stop();Capture.streams[0].getAudioTracks()[0].dispatchEvent(new Event('ended'));true"); await wait(1500); c(await js("Capture.streams.some(s=>s.getAudioTracks().some(t=>t.readyState==='live'))&&Capture.parts.me.tracks[0].readyState==='live'"), 'mic unplugged: it opens the mic again'); c(await js('inCall'), 'the call is still on');
  // The window crashes
  let asked = 0; dialog.showMessageBox = async () => { asked++; return { response: 0 }; }; win.close(); await wait(400); c(asked === 1 && !win.isDestroyed() && await js('inCall'), 'closing the window: it asks first, and the call stays on');
  win.webContents.forcefullyCrashRenderer(); c(await until(() => js('inCall'), 12000), 'the main window crashed: it loads again and the call goes on'); c(await until(() => js("Boolean(Capture.parts.me?.tracks[0].readyState==='live')"), 5000), 'with the mic on'); await ask('Tell me about your last project?'); c(await got(/Claude says/), 'and it answers');
  const cap = BrowserWindow.getAllWindows().find((w) => /overlay\.html/.test(w.webContents.getURL())); cap.webContents.forcefullyCrashRenderer(); await wait(2500); c(await cap.webContents.executeJavaScript("Boolean(document.getElementById('state'))"), 'the captions crashed: they load again');
  await js('stopCall();true'); c(await until(() => js('!inCall')), 'the call ends when I end it');
});
