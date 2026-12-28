// The update pop-up, the sidebar button, and What's new after an update. Someone who is set up already.
const Q = require('./lib'); const { check: c, wait } = Q; Q.giveKeys('groq', 'deepgram', 'anthropic'); Q.seed({ settings: Q.READY });
let installs = 0; const up = Q.req('updater.js'); up.installNow = () => { installs++; return true; };
Q.start(async ({ js, until, shot, win, sent }) => {
  if (process.env.SIZE) { const [w, h] = process.env.SIZE.split('x').map(Number); win.setSize(w, h); }
  if (process.env.DARK) await js("save({theme:'dark'});true");
  const vis = (id) => js(`(()=>{const e=$('${id}');return !e.hidden&&e.getBoundingClientRect().height>0})()`);
  const spot = () => js("(()=>{const c=document.querySelector('.tcard').getBoundingClientRect();const hs=[...document.querySelectorAll('.tring')].map(h=>h.getBoundingClientRect());return hs.length>0&&c.left>=0&&c.top>=0&&c.right<=innerWidth&&c.bottom<=innerHeight&&!hs.some(h=>h.left<c.right&&h.right>c.left&&h.top<c.bottom&&h.bottom>c.top)})()");
  c(await until(() => js("$('newsDlg').open"), 9000), "What's new opens once after an update"); await shot('news');
  await js("$('newsGo').click();true"); await wait(1100); c(await js("$('tour').open") && await spot(), 'the walk lights up the first new thing, not covered'); await shot('walk1');
  const n = await js('WHATS_NEW[0].items.length'); for (let i = 1; i < n; i++) { await js("$('tourNext').click();true"); await wait(1100); c(await spot(), `stop ${i + 1} lit, not covered`); } await shot('walk2');
  await js("$('tourNext').click();true"); await wait(300); c(await js("!$('tour').open") && await js(`S.newsSeen==='${Q.PKG.version}'`), 'done, and it is remembered'); c(await js("page==='settings'"), 'stays where it ended');
  const ready = () => win.webContents.send('status', { update: { status: 'ready', latest: '9.9.9', current: Q.PKG.version, message: 'x' } });
  c(!(await vis('updatePop')) && !(await vis('updatePill')), 'no update: nothing shows'); await js("showTab('home');true"); ready(); await wait(500); c(await vis('updatePop') && /9\.9\.9 is ready/.test(await js("$('popText').textContent")), 'a new version: the pop-up shows'); await shot('pop');
  await js("$('popLater').click();true"); c(!(await vis('updatePop')) && await vis('updatePill'), 'Later hides it, the sidebar button stays'); ready(); await wait(200); c(!(await vis('updatePop')), 'and it does not nag'); await shot('later');
  await js("document.body.classList.add('incall');true"); await wait(200); c(!(await vis('updatePill')) && !(await vis('updatePop')), 'nothing during a call'); await js("document.body.classList.remove('incall');true"); await wait(200); c(await vis('updatePill'), 'back after the call');
  await js("$('updatePill').click();true"); await wait(900); c(installs === 1, 'one click updates');
  win.webContents.reload(); await wait(4500); c(await js("!$('newsDlg').open"), "What's new does not open twice"); await js("showTab('settings');setSection('help');$('newsAgain').click();true"); c(await js("$('newsDlg').open"), 'Settings can show it again');
  c(!Q.errors.length, `no errors ${Q.errors.slice(0, 3).join(' | ')}`);
});
