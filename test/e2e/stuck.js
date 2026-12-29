// Someone who skipped setup: every page says what to do next, and the button takes them right there.
const fs = require('fs'); const path = require('path'); const ud = path.join(process.env.XDG_CONFIG_HOME, require(path.join(process.env.APP_ROOT, 'package.json')).build.productName); fs.mkdirSync(ud, { recursive: true });
fs.writeFileSync(path.join(ud, 'settings.json'), JSON.stringify({ settingsVersion: 7, setupDone: true, privacySeen: '2026-12', sttEngine: 'local', newsSeen: '99.0.0' }));
const Q = require('./lib.js'); const { check: c, wait } = Q; const bar = "$('warn').hidden?'':$('warn').innerText";
Q.start(async ({ js, until, shot }) => {
  await js("showTab('practice');true"); c(await until(() => js(`/needs a free AI key/.test(${bar})`)), 'Practice says a key is missing'); c(await js("$('warnGo').textContent") === 'Get my free key', 'the button says what it does'); await shot('stuck-key');
  await js("$('warnGo').click();true"); c(await until(() => js("$('guide').open && /free AI key/.test($('gTitle').textContent)")), 'the button opens the key step'); await js("$('gClose').click();showTab('home');true"); await wait(300);
  c(await js("document.querySelectorAll('#setupCard .primary').length") === 1, 'Home has one teal button'); c(await js("[...document.querySelectorAll('#readiness b')].map(x=>x.textContent).join()") === 'AI key,Hearing,Facts about you,Practice one question,Your voice (optional),Your Claude chats (optional)', 'the list is in order'); await shot('stuck-home');
  await js("document.querySelector('#readiness [data-guide]').click();true"); c(await until(() => js("$('guide').open")), 'Home opens the key step too'); await js("$('gClose').click();showTab('settings');setSection('keys');true"); await wait(200);
  c(await js("[...document.querySelectorAll('.keyget')].length") === 5, 'each key has a link'); await shot('stuck-keys');
  await js("true"); require('electron').ipcMain.removeHandler('key:status'); require('electron').ipcMain.handle('key:status', () => ({ groq: true }));
  await js("showTab('practice');refreshKeys()"); c(await until(() => js(`/can't hear you yet/.test(${bar}) && $('warnGo').textContent === 'Download'`)), 'then it offers the download'); await shot('stuck-hear');
  await js("MODEL.busy=true;MODEL.pct=42;refreshKeys()"); await js("startMic(()=>{}, 'x')"); c(await until(() => js(`/42%/.test(${bar})`)), 'answering during the download says how far it is'); await js("MODEL.busy=false;true");
  for (const t of ['report', 'past']) { await js(`showTab('${t}');true`); await wait(500); await shot(`stuck-${t}`); } c(await js("!$('askCard').offsetParent && !!$('noCallsGo')"), 'no calls: one next step, no empty boxes');
  await js("$('noPastGo').click();true"); await wait(400); c(await js("page !== 'past' && !!document.querySelector('dialog[open], #ivForm:not([hidden]), #tab-interviews')"), 'Past interviews leads to a new one');
  // typing instead of talking, and text typed in setup
  await js("api.iv.general().then((st)=>api.iv.addQuestions(st.interviews.find((x)=>x.general).id,'Tell me about yourself.')).then(()=>IV.reload())"); await js("showTab('practice');true"); await wait(400);
  await js("$('ivTypeGo').click();$('ivType').value='I study nursing and I like helping people at the clinic.';$('ivTypeSend').click();true"); await until(() => js("!$('ivTypeSend').disabled")); await wait(300);
  const said = await js("$('ivLive').innerText + $('ivResult').textContent + ($('ivType').value||'')"); c(/One thing to fix/.test(said) && /no AI/.test(said) && /nursing/.test(said), `typed practice works with no key: ${said.replace(/\s+/g, ' ').slice(0, 120)}`); await shot('stuck-type');
  await js("Guide.open('facts');$('gFacts').value='I fix bikes on weekends.';$('guide').close();true"); await wait(400); await js("Guide.open('facts');true"); c(await js("$('gFacts').value") === 'I fix bikes on weekends.', 'text typed in setup is kept after Escape'); await js("$('guide').close();true");
  const w = require('electron').BrowserWindow.getAllWindows().find((x) => /panel\.html/.test(x.webContents.getURL())); const press = (k) => { w.webContents.sendInputEvent({ type: 'keyDown', keyCode: k, modifiers: ['control'] }); w.webContents.sendInputEvent({ type: 'keyUp', keyCode: k, modifiers: ['control'] }); };
  press('='); press('='); c(await until(() => w.webContents.getZoomLevel() >= 0.9), 'Ctrl and + makes it bigger'); press('0'); c(await until(() => w.webContents.getZoomLevel() === 0), 'Ctrl and 0 goes back');
  c(!Q.errors.length, `no errors ${Q.errors.slice(0, 3).join(' | ')}`);
});
