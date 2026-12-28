// An empty app with a saved copy in Documents: it is offered at the first start, comes back after a restart, and the app shows it.
const Q = require('./lib.js'); const { app } = require('electron'); const fs = require('fs'); const path = require('path'); const { check: c, wait } = Q;
const docs = fs.mkdtempSync(path.join(require('os').tmpdir(), 'kp-docs-')); const old = path.join(docs, 'Kindprep'); fs.mkdirSync(path.join(old, 'calls'), { recursive: true });
  fs.writeFileSync(path.join(old, 'interviews.json'), JSON.stringify({ interviews: [{ id: 'iv1', company: 'City Hospital', stage: 'final', questions: [{ id: 'q1', text: 'Why nursing?', attempts: [], answer: { full: 'I like helping people.', approved: true } }] }], stories: [], drills: {} }));
  fs.writeFileSync(path.join(old, 'settings.json'), JSON.stringify({ settingsVersion: 6, setupDone: true, factSheet: 'I study nursing. '.repeat(20) })); fs.writeFileSync(path.join(old, 'keys.json'), '{"groq":{"enc":"AAAA"}}');
  for (const p of ['documents', 'desktop', 'downloads', 'home']) app.setPath(p, docs);
let relaunched = 0; const quit = app.exit.bind(app); app.relaunch = () => { relaunched++; }; app.exit = () => {};
setTimeout(() => { app.exit = quit; }, 45000).unref(); // a failed check still ends the test
Q.start(async ({ win, js, until, shot }) => {
  if (await js("!!document.getElementById('privacyDlg')") && await until(() => js("$('privacyDlg').open"))) await js("$('privacyOk').click();$('privacyGo').click();true");
  c(await until(() => js("$('oldDlg').open")), 'offered by itself'); const txt = await js("$('oldDlg').innerText"); c(/1 interview, 1 question, your facts/.test(txt), txt.replace(/\s+/g, ' ')); c(await js("!$('guide').open"), 'no setup in the way');
  await shot('offer');
  await js("document.querySelector('[data-old]').click();true"); await until(async () => relaunched); c(relaunched === 1, 'restarts');
  const R = Q.req('restore.js'); const r = R.restoreIfAsked(app.getPath('userData')); c(r.ok, `swapped at the next start ${JSON.stringify(r)}`); c(/City Hospital/.test(fs.readFileSync(path.join(app.getPath('userData'), 'interviews.json'), 'utf8')), 'the interviews are back');
  win.webContents.reload(); await wait(1500); c(await until(() => js("$('oldDlg').open && /work is back/.test($('oldTitle').textContent)")), 'says it worked'); await shot('back');
  c(!Q.errors.length, `no errors ${Q.errors.slice(0, 3).join(' | ')}`); app.exit = quit;
});
