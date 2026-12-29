// A brand-new person: privacy notice, every setup step, the pretend call, the tour.
const Q = require('./lib'); const { check: c, wait } = Q; const store = Q.req('store.js');
Q.req('localstt.js'); // the free speech download is not run here
Q.start(async ({ js, until, shot, win, sent }) => {
  if (process.env.SIZE) { const [w, h] = process.env.SIZE.split('x').map(Number); win.setSize(w, h); }
  if (process.env.DARK) await js("save({theme:'dark'});true");
  const title = () => js("$('gTitle')?.textContent"); const next = async (re, ms = 6000) => { await js("$('gNext').click();true"); return c(await until(async () => re.test(await title() || ''), ms), `next screen: ${re}`); };
  c(await until(() => js("$('privacyDlg').open")), 'privacy notice first'); await js("$('privacyOk').click();$('privacyGo').click();true");
  c(await until(() => js("$('guide').open")), 'setup opens'); await wait(5200); await shot('s0'); c(await js("document.querySelector('.cplay').textContent==='Pause'"), 'the moving picture can be paused');
  await next(/who are you/); c(await js("document.activeElement.id==='gName'"), 'ready to type the name');
  await js("$('gName').value='Sam Lee';$('gField').value='nursing student';$('gField').dispatchEvent(new Event('input'));true"); await shot('s1');
  await next(/Sam, let's turn on your free minutes/); await wait(7500); await shot('s2');
  await js("$('gNext').click();true"); c(await until(async () => /Type your code first/.test(await js("$('gMsgC').textContent"))), 'no code: says what to do'); c(await js("const d=$('gKeyQ').closest('details');const shut=!d.open;d.querySelector('summary').click();shut&&d.open"), 'no code: your own key is one click away'); await wait(300); await shot('s2own');
  // A wrong key never counts as set up. A good key pasted offline is kept.
  const paste = (v) => js(`$('gKeyQ').value='${v}';$('gKeyQ').dispatchEvent(new Event('input'));true`); const msgA = () => js("$('gMsgA').textContent");
  Q.ai.groq.mode = 'reject'; await paste('gsk_WRONGWRONGWRONGWRONGWRONG'); c(await until(async () => /Groq said no/.test(await msgA()), 9000), `wrong key: ${await msgA()}`); c(!Q.keys.groq, 'the wrong key is taken out again');
  Q.ai.groq.mode = 'offline'; await paste('gsk_GOODGOODGOODGOODGOODGOOD'); c(await until(async () => /look offline/.test(await msgA()), 9000), `offline: ${await msgA()}`); c(Boolean(Q.keys.groq) && /gpt-oss|llama/.test(await js('S.smartModel')), 'the key is kept and Groq is picked'); Q.ai.groq.mode = 'ok'; 
  await js("$('gKeyQ').value='gsk_FAKEFAKEFAKEFAKEFAKEFAKEFAKE';$('gKeyQ').dispatchEvent(new Event('input'));true"); c(await until(async () => /It works/.test(await js("$('gMsgA').textContent")), 9000), `a pasted key is checked by itself: ${await js("$('gMsgA').textContent")}`); await shot('s2ok');
  { const good = Q.keys.groq; Q.ai.groq.mode = 'reject'; await paste('gsk_BADBADBADBADBADBADBADBADBAD'); c(await until(async () => /old key is still saved/.test(await msgA()), 9000) && Q.keys.groq === good, `a bad paste keeps the good key: ${await msgA()}`); Q.ai.groq.mode = 'ok'; await js("$('gKeyQ').value='';true"); }
  await next(/hear you/); await wait(5000); await shot('s3'); await js("$('gNext').click();true"); await wait(400); c(/free one/.test(await js("$('gMsgL').textContent")), 'no speech yet: says what to do');
  await js("$('gSkip').click();true"); c(await until(async () => /Say hello/.test(await title())), 'later works'); c(await until(async () => /I can hear you/.test(await js("$('gMsgM').textContent")), 9000), `the mic check hears sound: ${await js("$('gMsgM').textContent")}`); await shot('s4');
  await next(/about you/); await js("$('gFacts').value='I study nursing. '.repeat(20);$('gFacts').dispatchEvent(new Event('input'));true"); await wait(5500); await shot('s5');
  await next(/only pretend/); await shot('s6'); win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Control', modifiers: ['right'] }); await wait(300);
  await js("dispatchEvent(new KeyboardEvent('keydown',{code:'ControlRight'}));true"); c(await until(async () => /Groq says/.test(await js("$('gCapt').textContent"))), 'Right Ctrl: the real AI answers'); c(await until(async () => /all you do/.test(await js("$('gMsgT').textContent"))), 'and it says well done'); await shot('s6ok');
  await js("$('guide').close();true"); await wait(200); await js("$('openGuide').click();true"); c(/only pretend/.test(await title()), 'closed and opened again: the same step');
  await next(/Almost there|all set/); await shot('s7'); await js("$('gNext').click();true"); c(await until(() => js("$('tour').open && !$('guide').open")), 'the tour opens'); c(await js('S.setupDone && !S.guideStep'), 'setup is saved as done');
  for (let i = 0; i < 4; i++) {
    await wait(5200); await shot(`t${i}`); const g = JSON.parse(await js("(()=>{const c=document.querySelector('.tcard').getBoundingClientRect();const hs=[...document.querySelectorAll('.tring')].map(h=>h.getBoundingClientRect());return JSON.stringify({in:c.left>=0&&c.top>=0&&c.right<=innerWidth&&c.bottom<=innerHeight,over:hs.some(h=>h.left<c.right&&h.right>c.left&&h.top<c.bottom&&h.bottom>c.top),n:hs.length,scroll:document.querySelector('.tcard').scrollHeight-document.querySelector('.tcard').clientHeight})})()"));
    c(g.in && !g.over && g.n >= (i === 3 ? 1 : 2), `stop ${i + 1}: the card is inside the window and not on the spot ${JSON.stringify(g)}`);
    await js("$('tourNext').click();true"); await wait(300);
  }
  c(await js("!$('tour').open && page==='practice' && S.tourDone"), 'ends on Practice'); await wait(600); c(/Tell me about yourself/.test(await js("$('ivQ').textContent")) && await js("$('ivRec').getBoundingClientRect().height>10"), 'with a question ready to answer'); await shot('after');
  await js("$('tourAgain').click();true"); c(await js("$('tour').open"), 'Settings can play it again'); win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' }); await wait(400); c(await js("!$('tour').open"), 'Esc closes it');
  const sec = () => js("page + ' ' + ([...document.querySelectorAll('.setsec')].find((x) => x.offsetParent)||{dataset:{}}).dataset.sec"); await js("showTab('home');$('callBtn').click();true"); await wait(400); c(/can't hear calls yet/.test(await js("$('warn').hidden?'':$('warn').textContent")), `Start call says what is missing: ${await js("$('warn').textContent")}`); c(await sec() === 'settings calls', `on the right page: ${await sec()}`);
  await js("setSection('keys');showTab('practice');warn(\"Kindprep can't hear you yet. Get the free speech-to-text in Settings, Calls and audio.\");$('warnGo').click();true"); await wait(300); c(await sec() === 'settings calls', `Go to Settings opens Calls and audio: ${await sec()}`);
  c(await js("('i like helping kids. it was, like, hard'.match(LIKE_WORD)||[]).length===1"), 'the report leaves out "I like" too');
  c(!sent.some((x) => x.ch === 'answer' && x.data.state === 'error'), 'no "Start a call first" behind the setup'); c(Q.errors.length === 0, `no errors ${Q.errors.slice(0, 3).join(' | ')}`);
}, 0);
