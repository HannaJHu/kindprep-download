// Someone who sells: setup asks what it is for, the call has no interview question, the AI hears it is a sales call.
const Q = require('./lib'); const { check: c, wait } = Q; const claude = Q.req('claude.js');
const iv = { id: 'a', company: 'City Hospital', role: 'Nurse', stage: 'final', questions: [] };
Q.seed({ settings: { ...Q.READY, tourDone: false, dataAsked: '2026-12', shareAsked: true, newsSeen: '99.0.0' }, interviews: { interviews: [iv] } }); Q.giveKeys('deepgram', 'groq', 'anthropic');
Q.start(async ({ js, until, shot, say, sent }) => {
  await js("document.querySelectorAll('dialog[open]').forEach(d=>d.close());$('openGuide').click();true"); await wait(300); await js("$('gNext')&&/Welcome/.test($('gTitle').textContent)&&$('gNext').click();true");
  c(await until(() => js("/who are you/.test($('gTitle').textContent)")), 'setup asks who you are'); c(await js("document.querySelector('[name=gUse]:checked').value==='interview-practice' && !/pick you\\?/.test($('gPrev').textContent)"), 'Interviews is picked at first');
  await js("document.querySelector('[name=gUse][value=sales]').click();$('gField').value='water filter seller';true"); await shot('ct-you'); c(await js("/pick you\\?/.test($('gPrev').textContent)"), 'a customer question for a seller');
  await js("$('gNext').click();true"); c(await until(() => js("S.mode==='sales'")), 'the choice is saved');
  for (let i = 0; i < 6 && !await js("/about you/.test($('gTitle').textContent)"); i++) { await js("($('gSkip')&&!$('gSkip').hidden?$('gSkip'):$('gNext')).click();true"); await wait(500); }
  c(await js("/what you sell/.test(document.querySelector('#guide').textContent) && /water filters/.test($('gFacts').placeholder)"), 'the facts step asks what you sell'); await shot('ct-facts');
  await js("$('guide').close();window.Tour.open();true"); await wait(500); c(await js("$('tourCount').textContent==='1 of 3' && page==='facts'"), 'a shorter tour, facts first'); await js("$('tourNext').click();$('tourNext').click();true"); await wait(300); await js("$('tourNext').click();true"); await wait(500); c(await js("page==='live'"), 'it ends on Live call');
  c(await js("$('liveIv').getBoundingClientRect().height===0 && $('liveBrief').hidden"), 'no interview to pick'); await shot('ct-live-sales');
  await js("$('callBtn').click();true"); await wait(500); c(await js("$('consent').open && $('interviewNote').hidden && $('consentPick').hidden && $('consentGo').disabled"), 'it always asks if everyone agreed, even after "Don\'t ask me again"'); await js("$('consent').close();true");
  await js('beginCall();true'); c(await until(() => js('inCall')), 'the call starts'); await until(() => Q.socks.length >= 2); await wait(300); c(await js("/Sales call/.test($('liveIvChip').textContent)"), 'it says Sales call');
  sent.length = 0; await say('them', 'How much does the large filter cost?'); await js("$('askBtn').click();true"); c(await until(() => /Claude says/.test(JSON.stringify(sent.filter((x) => x.ch === 'answer')))), 'an answer shows');
  await js('stopCall();true'); await until(() => js('!inCall')); await wait(500);
  await js("showTab('live');document.querySelector('#liveModeSeg [data-mode=everyday]').click();true"); c(await until(() => js("S.mode==='everyday' && /meetings/.test($('liveModeNote').textContent)")), 'Everyday can be picked on Live call'); await shot('ct-live-everyday');
  await js("document.querySelector('#liveModeSeg [data-mode=interview-practice]').click();true"); await wait(500); c(await js("$('liveIv').getBoundingClientRect().height>10"), 'Interview brings the interview picker back'); await shot('ct-live-iv');
  await js("showTab('settings');setSection('general');true"); await wait(300); c(await js("[...document.querySelectorAll('#modeSeg button')].length===3 && document.querySelector('#modeSeg .on').dataset.mode==='interview-practice'"), 'Settings shows the same three');
  c(typeof claude.reportRules === 'function' && !Q.errors.length, `no errors ${Q.errors.slice(0, 3)}`);
});
