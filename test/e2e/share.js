// Share my stats: asked once on Home after real use, shows all of it first, copies only on a click, and holds nothing private.
const fs = require('fs'); const path = require('path'); const ud = path.join(process.env.XDG_CONFIG_HOME, require(path.join(process.env.APP_ROOT, 'package.json')).build.productName); fs.mkdirSync(ud, { recursive: true });
const t = (d) => new Date(Date.now() - d * 864e5).toISOString();
fs.writeFileSync(path.join(ud, 'settings.json'), JSON.stringify({ settingsVersion: 6, setupDone: true, userName: 'Zelda Private', factSheet: 'Zelda secret facts. '.repeat(8) }));
fs.writeFileSync(path.join(ud, 'interviews.json'), JSON.stringify({ interviews: [{ id: 'a', company: 'Zeldacorp', stage: 'final', questions: [{ id: 'q', text: 'Why Zelda?', attempts: [9, 8, 1].map((d) => ({ at: t(d), seconds: 30, transcript: 'um my zelda answer is here' })) }] }] }));
const Q = require('./lib.js'); const { clipboard } = require('electron'); let clip = 'before'; clipboard.writeText = (t) => { clip = t; }; const { check: c, wait } = Q;
Q.start(async ({ js, until, shot }) => {
  if (await until(() => js("!!document.getElementById('privacyDlg')?.open"), 3000)) await js("$('privacyOk').click();$('privacyGo').click();true");
  c(await until(() => js("!$('shareCard').hidden")), 'Home asks after 3 answers'); await js("document.querySelectorAll('dialog[open]').forEach(d=>d.close());$('shareCard').scrollIntoView({block:'center'});true"); await wait(400); await shot('share-home');
  await js("$('shareYes').click();true"); c(await until(() => js("$('shareDlg').open")), 'the box opens'); const seen = await js("$('shareText').textContent");
  c(/Practice answers: 3/.test(seen) && /Came back within a week: yes/.test(seen), seen.replace(/\n/g, ' | ')); c(clip === 'before', 'nothing is copied before a click');
  await js("document.querySelector('[name=shareHelp][value=lot]').click();$('shareChange').value='Bigger text';$('shareChange').dispatchEvent(new Event('input',{bubbles:true}));true"); c(await until(() => js("/Yes, a lot[^]*Bigger text/.test($('shareText').textContent)")), 'what they type shows in the list'); await shot('share-box');
  await js("$('shareCopy').click();true"); await until(() => clip !== 'before'); c(clip === await js("$('shareText').textContent"), 'copies exactly what is shown'); c(!/zelda/i.test(clip), 'no name, company, question, facts or words');
  await js("$('shareClose').click();true"); c(await js("$('shareCard').hidden"), 'Home does not ask again'); c(!Q.errors.length, `no errors ${Q.errors.slice(0, 3).join(' | ')}`);
});
