// Control panel: settings, background, live transcript, stats, coach tips, report.
const $ = (id) => document.getElementById(id);
const progOk = (b) => { if (window.Progress) window.Progress.ok(b); }; // a short green "done" on a button that worked (motion.js)
const api = window.rm;
let lastMode = '';
let S = null; let inCall = false;

// ---------- logos ----------
// Fills every <i data-logo="..."> with the real app logo (logos.js).
function paintLogos(root = document) { root.querySelectorAll('[data-logo]').forEach((el) => { if (!el.dataset.done) { el.innerHTML = window.Logos ? Logos.logo(el.dataset.logo, Number(el.dataset.size) || 18) : ''; el.dataset.done = '1'; } }); }
paintLogos();

// ---------- one Save button for every box she types in (1.0.10) ----------
// Quiet and off when nothing changed. The main button when there are changes. Green "Saved ✓" for 2 seconds after.
// A box that saves by itself (as you type, or when you click away) still shows "Saved ✓", so she can trust it.
// read() gives the box's text now; write(text) saves it. reset() says the box now shows what is saved.
// auto: the one save pattern for text boxes. It saves by itself a moment after you stop typing (and when you click away);
// the button is only a small note: nothing when saved, "Save now" while you type, then a green "Saved ✓".
function SaveBtn(btn, { read, write, fields = [], autosave = 0, onBlur = false, label = 'Save', auto = false }) {
  if (auto && !autosave) autosave = 900;
  if (auto) onBlur = true;
  let base = read(); let busy = false; let doneT = 0; let autoT = 0; let again = false;
  btn.type = 'button'; btn.classList.add('savebtn'); btn.classList.toggle('autonote', auto);
  const paint = (state) => {
    btn.dataset.state = state; btn.textContent = state === 'saved' ? 'Saved ✓' : state === 'saving' ? 'Saving...' : auto ? (state === 'dirty' ? 'Save now' : '') : label;
    btn.disabled = state !== 'dirty';
    if (auto) { btn.classList.remove('primary'); btn.classList.add('linkbtn', 'small'); btn.classList.remove('ghost'); } else { btn.classList.toggle('primary', state === 'dirty'); btn.classList.toggle('ghost', state !== 'dirty'); }
    btn.setAttribute('aria-label', state === 'dirty' ? `${label}. You have changes that are not saved.` : state === 'saved' ? 'Saved' : `${label}. Nothing to save.`);
  };
  const dirty = () => read() !== base;
  const update = () => { if (busy) return; if (btn.dataset.state === 'saved' && !dirty()) return; clearTimeout(doneT); paint(dirty() ? 'dirty' : 'clean'); };
  async function save() {
    clearTimeout(autoT);
    if (busy) { again = true; return; }
    if (!dirty()) { if (btn.dataset.state === 'dirty') paint('clean'); return; }
    const v = read(); busy = true; paint('saving');
    try { await write(v); base = v; busy = false; paint('saved'); clearTimeout(doneT); doneT = setTimeout(() => { if (btn.dataset.state === 'saved') paint(dirty() ? 'dirty' : 'clean'); }, 2000); }
    catch (e) { busy = false; paint('dirty'); warn((e && e.message && !/invoking remote/.test(e.message) ? e.message : '') || 'Could not save. Try again.'); }
    if (again) { again = false; if (dirty()) save(); }
  }
  btn.addEventListener('click', save);
  for (const f of fields) {
    f.addEventListener('input', () => { update(); if (autosave) { clearTimeout(autoT); autoT = setTimeout(save, autosave); } });
    if (onBlur) f.addEventListener('change', save);
    f.addEventListener('keydown', (e) => { if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') { e.preventDefault(); save(); } });
  }
  paint('clean');
  return { update, save, dirty, reset(v = read()) { base = v; if (!busy && btn.dataset.state !== 'saved') paint(dirty() ? 'dirty' : 'clean'); },
    flash() { clearTimeout(doneT); paint('saved'); doneT = setTimeout(() => { if (btn.dataset.state === 'saved') paint(dirty() ? 'dirty' : 'clean'); }, 2000); } };
}
// A button that adds or saves right away (Add, Save this sample): green "Saved ✓" for 2 seconds, then its own words again.
function flashSaved(btn, text = 'Saved ✓') {
  if (!btn) return; const was = btn.dataset.label || btn.textContent; btn.dataset.label = was;
  btn.classList.add('savedflash'); btn.textContent = text; clearTimeout(btn._flashT);
  btn._flashT = setTimeout(() => { btn.classList.remove('savedflash'); btn.textContent = was; }, 2000);
}
window.SaveBtn = SaveBtn; window.flashSaved = flashSaved;

// ---------- your page photos ----------
// Each page's banner can show your own photo. The bytes come from %APPDATA%\Kindprep Beta\photos through the main process.
const PHOTO_SLOTS = [['home', 'Home'], ['background', 'Whole app', 'Soft and blurred'], ['practice', 'Practice'], ['questions', 'Inside an interview'], ['stories', 'My stories'],
  ['learned', 'What the app learned'], ['facts', 'My facts'], ['settings', 'Settings'], ['celebrate', 'Celebration', 'Your own GIF or video. Plays when you move on.']];
const photoUrls = {}; let photoKey = '';
async function applyPhotos(photos = {}) {
  const key = JSON.stringify(photos); if (key === photoKey) return; photoKey = key;
  for (const [slot] of [...PHOTO_SLOTS, ...SQUAD_SLOTS]) {
    if (photoUrls[slot]) { URL.revokeObjectURL(photoUrls[slot]); delete photoUrls[slot]; }
    if (photos[slot]) {
      const r = await api.photoGet(slot);
      if (r && r.bytes) photoUrls[slot] = URL.createObjectURL(new Blob([r.bytes], { type: r.mime }));
    }
    document.querySelectorAll(`[data-photo="${slot}"]`).forEach((el) => {
      el.classList.toggle('has-photo', Boolean(photoUrls[slot]));
      if (photoUrls[slot]) el.style.setProperty('--photo', `url("${photoUrls[slot]}")`); else el.style.removeProperty('--photo');
    });
  }
  document.body.classList.toggle('has-backdrop', Boolean(photoUrls.background));
  // Home banner: Add your photo, or Change photo and Remove once one is picked.
  $('homePhotoText').textContent = photoUrls.home ? 'Change photo' : 'Add your photo'; $('homePhotoRemove').hidden = !photoUrls.home;
  renderPhotoList(photos);
}
// ---------- cheer squad picker ----------
const SQUAD_SLOTS = [['cheer1', 'Your cheerleader 1'], ['cheer2', 'Your cheerleader 2'], ['cheer3', 'Your cheerleader 3']];
function renderSquad(s = S) {
  if (!s || !window.Squad) return;
  const picks = s.squadPicks || [];
  $('squadOn').checked = s.squadOn !== false; $('squadCount').value = String(s.squadCount || 3);
  $('squadGrid').innerHTML = Squad.CAST.map((c) => `<button class="squadtile" data-squad="${c.id}" aria-pressed="${picks.includes(c.id)}" aria-label="${esc(c.name)}. ${esc(c.line)}">
    <span class="sqart">${Squad.svg(c.id)}</span><b>${esc(c.name)}</b><span class="muted">${esc(c.line)}</span></button>`).join('');
  const photos = s.photos || {};
  $('squadOwn').innerHTML = SQUAD_SLOTS.map(([slot]) => photos[slot] && photoUrls[slot]
    ? `<div class="squadtile ownpic" aria-pressed="${picks.includes(slot)}"><button class="sqpick" data-squad="${slot}" title="Tap to pick"><img src="${photoUrls[slot]}" alt=""></button>
        <span class="row small"><button class="ghost small" data-own="${slot}">Change</button><button class="ghost small" data-ownx="${slot}">Remove</button></span></div>`
    : `<button class="squadtile add" data-own="${slot}"><span class="plus">+</span><span class="muted">Add a picture</span></button>`).join('');
  const box = $('squadCard');
  box.querySelectorAll('[data-squad]').forEach((b) => b.addEventListener('click', async () => {
    const id = b.dataset.squad; const cur = new Set(S.squadPicks || []);
    if (cur.has(id)) cur.delete(id); else cur.add(id);
    await save({ squadPicks: [...cur] });
    box.querySelector(`[data-squad="${id}"]`)?.focus(); // keep your place
  }));
  box.querySelectorAll('[data-own]').forEach((b) => b.addEventListener('click', async () => { const r = await api.photoPick(b.dataset.own); if (r && r.error) warn(r.error); }));
  box.querySelectorAll('[data-ownx]').forEach((b) => b.addEventListener('click', () => api.photoClear(b.dataset.ownx)));
  document.querySelectorAll('#squadGrid .sqart').forEach((el) => { Squad.joints(el); if (window.Glitter) Glitter.start(el, { step: 2, fps: 20 }); });
}
$('squadOn').addEventListener('change', () => save({ squadOn: $('squadOn').checked }));
$('squadCount').addEventListener('change', () => save({ squadCount: Number($('squadCount').value) }));
$('squadClear').addEventListener('click', () => save({ squadPicks: [] }));
$('squadTry').addEventListener('click', () => window.celebrate({ title: 'Whoop whoop!', text: 'This is how your squad cheers for you.', test: true }));

// A picture copied from a website (Pinterest, right-click, Copy image) or a screenshot.
async function pastePhoto(slot) { warn(''); const r = await api.photoPaste(slot); if (!r || !r.ok) warn((r && r.error) || 'That picture could not be pasted.'); }
function renderPhotoList(photos = {}) {
  renderSquad();
  $('photoList').innerHTML = PHOTO_SLOTS.map(([slot, name, note]) => `<div class="photorow"><span class="thumb" style="${photoUrls[slot] ? `background-image:url('${photoUrls[slot]}')` : ''}"></span>
    <span class="grow">${esc(name)}${note ? `<span class="muted small photonote">${esc(note)}</span>` : ''}</span><button class="ghost" data-pick="${slot}">${photos[slot] ? 'Change' : 'Choose a file'}</button>${slot === 'celebrate' ? '' : `<button class="ghost" data-pastepic="${slot}" aria-label="Paste a picture for ${esc(name)}">Paste</button>`}${photos[slot] ? `<button class="ghost" data-unpick="${slot}">Remove</button>` : ''}</div>`).join('');
  $('photoList').querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', async () => { const r = await api.photoPick(b.dataset.pick); if (r && r.error) warn(r.error); }));
  $('photoList').querySelectorAll('[data-pastepic]').forEach((b) => b.addEventListener('click', () => pastePhoto(b.dataset.pastepic)));
  $('photoList').querySelectorAll('[data-unpick]').forEach((b) => b.addEventListener('click', () => api.photoClear(b.dataset.unpick)));
}

// ---------- attachments: paste a screenshot or attach a file, shown as chips ----------
// Boxes marked data-attach get an "Attach file" button and Ctrl+V for screenshots, like a chat box.
// The file is saved on this laptop and its text is read once, so every AI can use it.
const CLIP = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21.4 11.1l-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5"/></svg>';
const boxKey = (box) => (box.dataset.attach === 'posting' ? `posting:${(window.IV && window.IV.postingId()) || 'new'}` : box.dataset.attach);
const thumbUrls = {};
async function renderChips(box, list) {
  const wrap = box._chips; if (!wrap) return;
  if (!list) list = await api.attach.list(boxKey(box));
  wrap.innerHTML = list.map((a) => `<span class="chip" data-id="${esc(a.id)}" title="${esc(a.name)} · ${a.chars.toLocaleString()} characters read">
    ${a.kind === 'image' ? `<i class="cthumb" data-thumb="${esc(a.id)}"></i>` : `<i class="cfile">${a.kind === 'pdf' ? 'PDF' : /\.kicad_/i.test(a.name) ? 'PCB' : 'TXT'}</i>`}
    <span class="cname">${esc(a.name)}</span><button type="button" class="cx" data-del="${esc(a.id)}" title="Remove">×</button></span>`).join('');
  wrap.hidden = !list.length;
  for (const el of wrap.querySelectorAll('[data-thumb]')) {
    const id = el.dataset.thumb;
    if (!thumbUrls[id]) { const r = await api.attach.bytes(id); if (r && r.bytes) thumbUrls[id] = URL.createObjectURL(new Blob([r.bytes], { type: r.mime })); }
    if (thumbUrls[id]) el.style.backgroundImage = `url("${thumbUrls[id]}")`;
  }
  wrap.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => renderChips(box, await api.attach.remove(b.dataset.del))));
}
function pendingChip(box, name) {
  const el = document.createElement('span'); el.className = 'chip busy'; el.innerHTML = `<i class="cfile">…</i><span class="cname">Reading ${esc(name)}...</span>`;
  box._chips.hidden = false; box._chips.appendChild(el); return el;
}
async function attachFiles(box, files) {
  for (const f of files) {
    const busy = pendingChip(box, f.name || 'screenshot');
    const r = await api.attach.add(boxKey(box), { name: f.name || '', mime: f.type, bytes: new Uint8Array(await f.arrayBuffer()) });
    busy.remove();
    if (!r.ok) { warn(r.error); continue; }
    await renderChips(box, r.list);
  }
}
document.querySelectorAll('textarea[data-attach]').forEach((box) => {
  const label = box.closest('label');
  const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'attachbtn'; btn.innerHTML = `${CLIP} Attach file`;
  btn.title = 'Attach a PDF, a picture or a text file. You can also paste a screenshot with Ctrl+V.';
  if (label) { label.classList.add('haslink'); label.insertBefore(btn, box); }
  else { const row = document.createElement('div'); row.className = 'attachrow'; row.appendChild(btn); box.before(row); } // a box without a label gets its own small row
  const chips = document.createElement('div'); chips.className = 'chips'; chips.hidden = true; box.after(chips); box._chips = chips;
  btn.addEventListener('click', async (e) => {
    e.preventDefault();
    const busy = pendingChip(box, 'your file');
    const r = await api.attach.pick(boxKey(box)); busy.remove();
    if (!r.ok && !r.canceled) warn(r.error);
    renderChips(box, r.list);
  });
  box.addEventListener('paste', (e) => {
    const files = [...(e.clipboardData?.files || [])];
    if (!files.length) return; // plain text pastes as usual
    e.preventDefault(); attachFiles(box, files);
  });
  box.addEventListener('dragover', (e) => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
  box.addEventListener('drop', (e) => { const files = [...(e.dataTransfer?.files || [])]; if (files.length) { e.preventDefault(); attachFiles(box, files); } });
  renderChips(box);
});
// Re-draw the chips for one kind of box (the interview notes change when you switch interviews).
window.refreshAttach = (kind) => document.querySelectorAll(`textarea[data-attach="${kind}"]`).forEach((b) => renderChips(b));
// Add my own questions: a pasted screenshot becomes question lines you can edit.
document.querySelectorAll('textarea[data-pastetext]').forEach((box) => box.addEventListener('paste', async (e) => {
  const item = [...(e.clipboardData?.items || [])].find((x) => x.type.startsWith('image/'));
  if (!item) return;
  e.preventDefault(); const file = item.getAsFile(); const was = box.placeholder; box.placeholder = 'Reading the screenshot...';
  const r = await api.imageText(new Uint8Array(await file.arrayBuffer()), file.type); box.placeholder = was;
  if (!r.ok) { warn(r.error); return; }
  box.value = `${box.value ? `${box.value.trim()}\n` : ''}${r.text.trim()}\n`;
}));

// ---------- pages ----------
// One page per item in the sidebar. Practice pages share one section; interview.js shows the right part.
// ---------- collapsible sidebar: icons only, remembered on this laptop. Ctrl+B toggles it, like other apps. ----------
function setNavMini(on) {
  document.body.classList.toggle('navmini', on);
  const t = $('navToggle'); t.title = on ? 'Expand the sidebar (Ctrl+B)' : 'Collapse the sidebar (Ctrl+B)'; t.setAttribute('aria-label', t.title);
  // In icon-only mode each button shows its name when you hover over it.
  document.querySelectorAll('#sidenav button[data-tab]').forEach((b) => { b.title = on ? (b.querySelector('span')?.textContent || '') : ''; });
  try { localStorage.setItem('rmNavMini', on ? '1' : '0'); } catch { /* ignore */ }
}
$('navToggle').addEventListener('click', () => setNavMini(!document.body.classList.contains('navmini')));
addEventListener('keydown', (e) => { if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) { e.preventDefault(); setNavMini(!document.body.classList.contains('navmini')); } });
try { if (localStorage.getItem('rmNavMini') === '1') setNavMini(true); } catch { /* ignore */ }
// Ctrl+A selects text inside a box only. On the page itself it would grey out every word.
addEventListener('keydown', (e) => { if (e.ctrlKey && e.key.toLowerCase() === 'a' && !/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '') && !document.activeElement?.isContentEditable) e.preventDefault(); });

const PAGES = {
  home: { title: 'Home' },
  interviews: { title: 'My interviews' },
  practice: { title: 'Practice out loud', sec: 'interview', sub: 'practice', group: 'practice', tab: 'My questions' },
  questions: { title: 'My interviews', sec: 'interview', sub: 'questions', nav: 'interviews' }, // one interview, opened from the My interviews list
  tech: { title: 'Practice out loud', sec: 'interview', sub: 'tech', group: 'practice', tab: 'Tech questions' },
  roast: { title: 'Practice out loud', sec: 'interview', sub: 'roast', group: 'practice', tab: 'Resume roast' },
  diagram: { title: 'Diagram practice' },
  stories: { title: 'My stories', sec: 'interview', sub: 'stories' },
  learned: { title: 'My voice', group: 'voice', tab: 'What it learned' },
  live: { title: 'Live call' },
  report: { title: 'Call reports' },
  past: { title: 'Past interviews' },
  facts: { title: 'My facts', group: 'facts', tab: 'Fact sheet' },
  voice: { title: 'My voice', group: 'voice', tab: 'Record answers' },
  library: { title: 'My facts', group: 'facts', tab: 'Claude chats' },
  background: { title: 'My facts', group: 'facts', tab: 'Files and notes' },
  arena: { title: 'Compare AIs', group: 'settings' }, // opened from Settings
  settings: { title: 'Settings' },
};
const ALIAS = { interview: 'practice' };
// One short name per interview round, used everywhere a round is shown (picker, My interviews, Diagram practice, Home).
const SHORT_STAGE = { recruiter: 'Recruiter screen', behavioral: 'Behavioral', technical: 'Technical', final: 'Final round' };
window.shortStage = (k, stages) => SHORT_STAGE[k] || (stages && stages[k]) || k || '';
const DESC = { facts: "What's true about you. The AI only says what is here.", voice: 'How you talk, so answers sound like you.', stories: '8 to 10 real stories that answer most questions.' };
var page = 'home'; // var: warn() may read it before this line runs
document.querySelectorAll('#sidenav button[data-tab]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
$('ivBack').addEventListener('click', () => showTab('interviews'));
function showTab(name) {
  name = ALIAS[name] || name; if (!PAGES[name]) name = 'home';
  const pg = PAGES[name]; const sec = pg.sec || name; const moved = page !== name; page = name;
  if (sec === 'interview' && window.IV && window.IV.leaveNew) window.IV.leaveNew();
  if (sec === 'live') renderBrief();
  const navOn = document.querySelector(`#sidenav button[data-tab="${name}"]:not([hidden])`) ? name : (pg.nav || pg.group || name); // its own sidebar button if it has one
  document.querySelectorAll('#sidenav button[data-tab]').forEach((x) => { const on = x.dataset.tab === navOn; x.classList.toggle('on', on); if (on) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current'); });
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.id === `tab-${sec}`));
  if (name === 'settings' && FREE.have) api.freeState(true);
  if (name === 'settings' && window.showSpending) { window.showSpending(); showPlans(); } // fresh numbers each time
  // The call controls in the top bar show on Home, Live call and Call reports (and on every page during a call).
  document.body.dataset.group = name === 'home' ? 'home' : ['live', 'report'].includes(name) ? 'live' : name;
  $('pageTitle').textContent = pg.title;
  // My facts and My voice each hold a few pages, shown as small tabs at the top.
  const ORDER = ['practice', 'tech', 'roast', 'diagram', 'facts', 'background', 'library', 'voice', 'learned'];
  const groupPages = pg.group ? ORDER.filter((k) => PAGES[k].group === pg.group).map((k) => [k, PAGES[k]]) : [];
  $('pageTabs').innerHTML = groupPages.map(([k, v]) => `<button data-page="${k}" class="${k === name ? 'on' : ''}">${v.tab}</button>`).join('');
  $('pageTabs').querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.page)));
  $('pageTabs').hidden = !groupPages.length;
  const desc = DESC[pg.group || name] || ''; $('pageDesc').textContent = desc; $('pageDesc').hidden = !desc;
  // A one-time message (like a failed download) ends when she goes to another page. What is missing for setup stays.
  if (moved && warnMsg && warnMsg !== warnSetup && !document.body.classList.contains('incall')) warn(warnSetup, warnSetupGo);
  else if (warnGo) warn(warnMsg, warnGo, warnForce); // the setup banner hides on Settings itself
  if (name !== 'practice' && window.IV && window.IV.leavePractice) window.IV.leavePractice(); // no mic left on in the background
  if (pg.sub && window.IV) window.IV.sub(pg.sub);
  if (name === 'interviews' && window.IV) window.IV.reload();
  if (name === 'home') refreshHome();
  $('ivBack').hidden = name !== 'questions';
  if (name === 'report' && !reportLoading) showCalls(callId, false);
  if (name === 'past') showPast();
  if (name === 'settings' && !window.codexChecked) { window.codexChecked = true; api.codexStatus().then((r) => showCodex(r)).catch(() => {}); }
}

// The banner at the top. Setup problems get a button that goes to Settings; it hides while you're on Settings.
let warnMsg = ''; let warnGo = ''; let warnForce = false; let warnSetup = ''; let warnSetupGo = '';
const SETUP_GO = { settings: 'Go to Settings', aikey: 'Get my free key', code: 'Type my code', download: 'Download' }; // what the button in the message bar says
const canHear = () => Boolean(MODEL.ready || (S && S.sttEngine === 'deepgram' && KEYS.deepgram));
function warn(msg, go = '', force = false) { // force: show it on Settings too (she was just sent there because of it)
  if (!go && /in Settings/.test(msg || '')) go = 'settings'; // every "in Settings" message gets the button
  warnMsg = msg || ''; warnGo = go;
  const onSettings = !force && page === 'settings' && Boolean(SETUP_GO[go]); warnForce = force;
  // On Home, the setup checklist already says what is missing: no second yellow note about it.
  const setupShown = page === 'home' && SETUP_GO[go] && $('setupCard') && !$('setupCard').hidden;
  $('warn').hidden = !warnMsg || onSettings || setupShown;
  $('warn').innerHTML = warnMsg ? `<span>${esc(warnMsg)}</span>${go && !force ? `<button class="ghost small" id="warnGo">${SETUP_GO[go] || SETUP_GO.settings}</button>` : ''}` : '';
  if (go && $('warnGo')) $('warnGo').addEventListener('click', () => { // open the right part of Settings
    if (go === 'aikey' || go === 'code') { window.Guide.open('ai'); return; }
    if (go === 'download') { getModel(); return; }
    const m = warnMsg; showTab(go);
    if (go === 'settings') { if (/can't hear|speech model|speech download|speech-to-text/i.test(m)) setSection('calls'); else if (/key/i.test(m)) setSection('keys'); }
  });
}
// "I like helping" is a real word, not a filler (the same list as src/main/words.js).
const LIKE_WORD = /\b(?:i|you|we|they|people|would|i'd|we'd|they'd|to|don't|really|also|feel|feels|look|looks|sound|sounds|seem|seems|things|something|anything) (?=like\b)/g;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- settings ----------
const CHECKS = ['addonCueCards', 'addonChips', 'addonBrief', 'addonRoundModes', 'learnFromCalls', 'avoidRepeats', 'prepFollowUps', 'skipSilence', 'alwaysAnswer', 'coachLive', 'coachReport', 'triggerRightCtrl', 'showButton', 'hideFromShare', 'useCodex', 'screenHelp', 'screenAuto'];
const SELECTS = ['mode', 'fastModel', 'smartModel', 'backupModel', 'geminiKind', 'sttEngine', 'buttonStyle', 'screenMode', 'screenWhich'];
const LOOK = { color: (v) => v, fontSize: Number, width: Number, lines: Number, opacity: Number, buttonSize: Number, buttonFade: Number,
  scrollMode: (v) => v, wpm: Number, resumeAfter: Number, glide: Number };

let lastSquadKey = ''; let lastBrief = null;
function fill(s) {
  S = s;
  CHECKS.forEach((k) => { $(k).checked = Boolean(s[k]); });
  $('consentAgain').hidden = !s.consentRemembered;
  showAddons(s);
  const sqKey = JSON.stringify([s.squadPicks, s.squadOn, s.squadCount, s.photos]); if (sqKey !== lastSquadKey) { lastSquadKey = sqKey; renderSquad(s); }
  SELECTS.forEach((k) => {
    const el = $(k); el.querySelectorAll('option[data-gone]').forEach((o) => { if (o.value !== s[k]) o.remove(); });
    el.value = s[k];
    // A saved AI that is no longer in the list still shows by name, so the menu is never blank. The setting is not changed.
    if (el.selectedIndex < 0 && s[k] && /Model$/.test(k)) { const o = new Option(`${nameOf(s[k])} (saved, not in the list now)`, s[k]); o.dataset.gone = '1'; el.add(o); el.value = s[k]; }
  });
  if (!window.codexFoldSet) { window.codexFoldSet = true; $('codexFold').open = Boolean(s.useCodex) || ['fastModel', 'smartModel', 'backupModel', 'sampleWriter'].some((k) => /^codex/.test(s[k] || '')); }
  document.querySelectorAll('#modeSeg button, #liveModeSeg button').forEach((b) => { const on = b.dataset.mode === s.mode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  $('callSetup').classList.toggle('noiv', s.mode !== 'interview-practice'); if (lastMode !== s.mode) { lastMode = s.mode; window.IV?.renderLivePick?.(); }
  $('modeNote').textContent = $('liveModeNote').textContent = s.mode === 'sales' ? 'Answers like a helpful seller, using the products and prices in My facts.' : s.mode === 'everyday' ? 'For work meetings, appointments and chats. Short, friendly answers from My facts.' : 'Answers like you in an interview, using your stories and saved answers.';
  $('skipSilenceRow').hidden = s.sttEngine !== 'deepgram';
  $('triggerMouseButton').value = String(s.triggerMouseButton || 0);
  $('triggerAccelerator').value = s.triggerAccelerator || ''; $('expandAccelerator').value = s.expandAccelerator || '';
  $('panicAccelerator').value = s.panicAccelerator || ''; $('nextMatchAccelerator').value = s.nextMatchAccelerator || ''; $('screenAccelerator').value = s.screenAccelerator || '';
  const nk = s.nextMatchAccelerator ? ` (${s.nextMatchAccelerator})` : ''; $('nextMatchBtn').title = `Show the next saved answer for this question${nk}`;
  if (document.activeElement !== $('dailyCapUSD') && !SB.cap.dirty()) { $('dailyCapUSD').value = s.dailyCapUSD; SB.cap.reset(); }
  document.documentElement.dataset.theme = s.theme === 'dark' ? 'dark' : 'light';
  $('themeBtn').textContent = s.theme === 'dark' ? '☀ Light' : '☾ Dark';
  document.querySelectorAll('#themeSeg [data-theme-pick]').forEach((b) => b.classList.toggle('on', b.dataset.themePick === (s.theme === 'dark' ? 'dark' : 'light')));
  $('liveAuto').checked = Boolean(s.alwaysAnswer); $('liveHideHead').checked = Boolean(s.hideHeadline); $('liveExpand').checked = Boolean(s.expandPoints); $('liveEcho').checked = s.echoFilter !== false;
  $('talkCard').hidden = s.echoFilter !== false; // on laptop speakers both voices reach your mic, so talk time would be wrong
  if (window.Capture) Capture.echoFilter = s.echoFilter !== false;
  // Boxes with unsaved changes keep what she typed; the rest show what is saved.
  for (const k of ['keyterms', 'wordSwaps', 'answerRules']) if (document.activeElement !== $(k) && !SB[k].dirty()) { $(k).value = s[k] || ''; SB[k].reset(); }
  $('keytermsRow').hidden = true; // My words does the same job. Words in this older list are copied into My words below.
  if (!window.keytermsMerged) {
    const old = String(s.keyterms || '').split(/[,\n]/).map((w) => w.trim()).filter((w) => w.length >= 2);
    const key = (w) => String(w).trim().toLowerCase();
    const have = new Set((s.myWords || []).map(key));
    const missing = old.filter((w) => !have.has(key(w)));
    window.keytermsMerged = true; // once per start; only adds, and the old setting stays as it is
    if (missing.length) setTimeout(() => addMyWords(missing), 0);
  }
  renderMyWords(s.myWords || []);
  if (document.activeElement !== $('factSheet') && !SB.facts.dirty()) { $('factSheet').value = s.factSheet || ''; SB.facts.reset(); }
  showSamples(s.voiceSamples || []);
  if (document.activeElement !== $('background') && !SB.bg.dirty()) { $('background').value = s.background || ''; SB.bg.reset(); }
  if (document.activeElement !== $('fillerWords') && !SB.fillers.dirty()) { $('fillerWords').value = (s.fillerWords || []).join('\n'); SB.fillers.reset(); }
  for (const k of Object.keys(LOOK)) {
    if (document.activeElement !== $(k)) $(k).value = s.overlay[k];
    const v = $(`${k}V`); if (v) v.textContent = s.overlay[k];
  }
  $('showRules').checked = Boolean(s.overlay.showRules);
  applyPhotos(s.photos || {});
  renderLearned(s.styleNotes || []); renderBest(s.bestLines || []);
  if (document.activeElement !== $('resumeText') && !SB.resume.dirty()) { $('resumeText').value = s.resumeText || ''; SB.resume.reset(); }
  for (const k of ['userName', 'field', 'voicePhrases']) if (document.activeElement !== $(k)) $(k).value = s[k] || '';
  document.querySelectorAll('#techTopics input').forEach((c) => { c.checked = (s.techTopics || []).includes(c.value); });
  const eng = /engineer|electr|embedded|firmware|robot|hardware/i.test(s.field || ''); // these two topics only make sense for some fields
  document.querySelectorAll('#techTopics [data-eng]').forEach((l) => { l.hidden = !eng && !l.querySelector('input').checked; });
  document.querySelector('.codexgroup').hidden = !s.codexOn;
  if (window.Vision) window.Vision.settings(s); // Screen help and Diagrams follow the settings
}

// Delete one item from a saved list (notes, best lines, voice samples), with Undo.
// It is saved right away. Undo (or Ctrl+Z) puts it back in the same place.
function removeFromList(key, at, text) {
  const list = S[key] || []; if (!(at >= 0 && at < list.length)) return;
  const item = list[at];
  save({ [key]: list.filter((_, i) => i !== at) });
  if (window.Undo) window.Undo.offer({ text, undo: () => { const now = (S[key] || []).slice(); now.splice(Math.min(at, now.length), 0, item); return save({ [key]: now }); } });
}
// ---------- what I learned (style notes from practice) ----------
function renderLearned(list) {
  if (document.activeElement && document.activeElement.closest && document.activeElement.matches('#learnedList input')) return; // don't redraw while you type
  $('learnedList').innerHTML = list.length ? list.map((n) => `<div class="learned" data-id="${esc(n.id)}"><input value="${esc(n.text)}" aria-label="What the app learned" title="${esc(n.from ? `Learned from: ${n.from}` : '')}"><button data-lsave="1">Save</button><button class="ghost" data-ldel="${esc(n.id)}" data-hold="Hold to delete" title="Press and hold to delete">Delete</button></div>`).join('')
    : '<p class="muted">Nothing yet. Practice a few questions and this list fills in by itself.</p>';
  $('learnedList').querySelectorAll('.learned').forEach((row) => {
    const inp = row.querySelector('input'); const id = row.dataset.id;
    SaveBtn(row.querySelector('[data-lsave]'), { read: () => inp.value.trim(), fields: [inp], auto: true,
      write: (text) => { // an emptied box is you retyping it, not a delete (Delete has its own button)
        if (!text) return Promise.resolve();
        return api.saveSettings({ styleNotes: (S.styleNotes || []).map((n) => (n.id === id ? { ...n, text } : n)) }).then((s) => { S = s; });
      } });
  });
  $('learnedList').querySelectorAll('[data-ldel]').forEach((b) => b.addEventListener('click', () => removeFromList('styleNotes', (S.styleNotes || []).findIndex((n) => n.id === b.dataset.ldel), 'Deleted the note.')));
}
function renderBest(list) {
  $('bestList').innerHTML = list.length ? list.slice().reverse().map((b, i) => `<div class="bestline"><div class="grow"><div>“${esc(b.line)}”</div><div class="qsrc">${esc(b.q || '')}</div></div><button class="ghost" data-bdel="${list.length - 1 - i}" data-hold="Hold to delete" title="Press and hold to delete">Delete</button></div>`).join('')
    : '<p class="muted">Nothing yet. Your best line from each practice shows up here.</p>';
  $('bestList').querySelectorAll('[data-bdel]').forEach((b) => b.addEventListener('click', () => removeFromList('bestLines', Number(b.dataset.bdel), 'Deleted the line.')));
}
$('learnedAdd').addEventListener('click', () => {
  const text = $('learnedNew').value.trim(); if (!text) return;
  save({ styleNotes: [...(S.styleNotes || []), { id: `sn-${Date.now().toString(36)}`, text, from: 'added by you', at: new Date().toISOString() }] });
  $('learnedNew').value = '';
});
document.querySelectorAll('#techTopics input').forEach((c) => c.addEventListener('change', () => save({ techTopics: [...document.querySelectorAll('#techTopics input:checked')].map((x) => x.value) })));
const save = (patch) => api.saveSettings(patch).then(fill);
// The Save buttons for the text boxes in Settings, My facts and Resume roast (see SaveBtn above).
const tbox = (id, key, opts = {}) => SaveBtn($(opts.btn || `${id}Save`), { read: () => $(id).value, write: (v) => save({ [key]: opts.conv ? opts.conv(v) : v }), fields: [$(id)], auto: true, ...opts });
for (const k of ['userName', 'field', 'voicePhrases']) $(k).addEventListener('change', () => save({ [k]: $(k).value.trim() }));
document.querySelectorAll('[data-link]').forEach((b) => b.addEventListener('click', () => api.openLink(b.dataset.link)));
$('careClose').addEventListener('click', () => $('careDlg').close());
const SB = {
  wordSwaps: tbox('wordSwaps', 'wordSwaps', { conv: (v) => v.slice(0, 2000) }),
  answerRules: tbox('answerRules', 'answerRules', { conv: (v) => v.slice(0, 2000) }),
  keyterms: tbox('keyterms', 'keyterms'),
  resume: tbox('resumeText', 'resumeText', { btn: 'resumeSave' }),
  cap: tbox('dailyCapUSD', 'dailyCapUSD', { btn: 'dailyCapSave', conv: (v) => Number(v) || 0 }),
  fillers: tbox('fillerWords', 'fillerWords', { btn: 'saveFillers', conv: (v) => v.split('\n').map((w) => w.trim()).filter(Boolean) }),
  facts: tbox('factSheet', 'factSheet', { btn: 'saveFacts' }),
  bg: tbox('background', 'background', { btn: 'saveBg' }),
};
$('keyterms').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); SB.keyterms.save(); } });

// Turning Screen help off also turns off Capture by itself, so it never comes back on by surprise.
CHECKS.forEach((k) => $(k).addEventListener('change', () => save(k === 'screenHelp' ? ($(k).checked ? { screenHelp: true, screenHelpSeen: false } : { screenHelp: false, screenAuto: false }) : { [k]: $(k).checked })));
SELECTS.forEach((k) => $(k).addEventListener('change', () => save({ [k]: $(k).value, ...(/Model$/.test(k) ? { aiPlan: '' } : {}) }).then(() => { if (k === 'sttEngine') { refreshKeys(); modelState(); } if (/Model$/.test(k)) showPlans(); })));
// ---------- money-saving switch ----------
const PLAN_TEXT = { cheapest: 'Free AIs first (Groq, then Gemini).', balanced: 'Claude Haiku: fast, careful, very cheap.', best: 'Claude Sonnet: the most natural answers.' };
const perAnswerText = (usd) => (usd <= 0 ? 'free' : usd < 0.001 ? 'under 0.1 cent per answer' : `about ${(usd * 100).toFixed(usd < 0.01 ? 2 : 1)} cents per answer`);
async function showPlans() {
  const { plans, chosen } = await api.aiPlans();
  const p = plans[chosen];
  const priced = plans.cheapest.smart || plans.balanced.smart || plans.best.smart;
  const NAMES = { cheapest: 'Save money', balanced: 'Balanced', best: 'Best answers' };
  const cur = chosen && p ? chosen : 'custom';
  // Each choice shows its own price. One is always marked: Custom when you picked the AIs yourself.
  document.querySelectorAll('#aiPlan button').forEach((b) => {
    const k = b.dataset.plan; b.classList.toggle('on', k === cur); b.setAttribute('aria-pressed', String(k === cur));
    b.innerHTML = k === 'custom' ? 'Custom<small>your own mix</small>' : `${NAMES[k]}${priced ? `<small>${esc(perAnswerText(plans[k].usd))}</small>` : ''}`;
  });
  $('aiPlanNote').innerHTML = cur === 'custom'
    ? '<p class="small">You picked the AIs yourself, under More AI choices. Pick one of the others to let the app choose.</p>'
    : `<p class="small">${esc(PLAN_TEXT[cur])}${p.smart ? ` Answers from ${esc(p.smartName.replace(/\s*\(.*\)$/, '').split(',')[0])}.` : ''} If it runs out of credit, the backup AI answers instead.</p>${priced ? '' : '<p class="muted small">Add a key in the Keys section to see prices.</p>'}`;
}
document.querySelectorAll('#aiPlan button').forEach((b) => b.addEventListener('click', async () => {
  if (b.dataset.plan === 'custom') { const f = $('smartModel').closest('details'); if (f) { f.open = true; f.scrollIntoView({ block: 'nearest' }); } return; }
  const r = await api.setAiPlan(b.dataset.plan);
  if (!r.ok) { warn(r.error, 'settings'); return; }
  showPlans();
}));
$('triggerMouseButton').addEventListener('change', () => save({ triggerMouseButton: Number($('triggerMouseButton').value) }));
$('liveAuto').addEventListener('change', () => save({ alwaysAnswer: $('liveAuto').checked }));
$('liveHideHead').addEventListener('change', () => save({ hideHeadline: $('liveHideHead').checked }));
$('liveExpand').addEventListener('change', () => save({ expandPoints: $('liveExpand').checked }));
$('resetCaptions').addEventListener('click', () => save({ overlay: { x: null, y: null, width: 620, lines: 3, buttonX: null, buttonY: null } }));
$('liveEcho').addEventListener('change', () => save({ echoFilter: $('liveEcho').checked }));
// ---------- money spent ----------
const SPEND_NAMES = { claude: 'Claude', openai: 'ChatGPT (OpenAI)', gemini: 'Gemini', groq: 'Groq', deepgram: 'Deepgram (hearing the call)' };
const money = (n) => (n > 0 && n < 0.01 ? 'under $0.01' : `$${(n || 0).toFixed(2)}`);
async function showSpending() {
  const s = await api.spending(); if (!s) return;
  const rows = Object.entries(s.byAi).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  $('spendBox').innerHTML = `<div class="spendtop"><div><b>${money(s.total)}</b><span>In total</span></div><div><b>${money(s.month)}</b><span>This month</span></div><div><b>${money(s.today)}</b><span>Today</span></div></div>
    ${rows.length ? `<div class="spendrows">${rows.map(([k, v]) => `<div class="row"><span>${esc(SPEND_NAMES[k] || k)}</span><span class="muted">${money(v)}</span></div>`).join('')}</div>` : ''}
    ${s.since ? `<p class="muted small">Counting since ${new Date(s.since).toLocaleDateString()}.</p>` : ''}`;
}
window.showSpending = showSpending;
showSpending();
for (const [k, conv] of Object.entries(LOOK)) {
  $(k).addEventListener('input', () => {
    const v = $(`${k}V`); if (v) v.textContent = $(k).value;
    save({ overlay: { [k]: conv($(k).value) } });
  });
}
$('showRules').addEventListener('change', () => save({ overlay: { showRules: $('showRules').checked } }));
$('resetPos').addEventListener('click', () => save({ overlay: { x: null, y: null, buttonX: null, buttonY: null } }));

// ---------- Settings layout: a list of sections on the left, one section on the right (like macOS and Linear) ----------
const SET_SECS = [...document.querySelectorAll('#setNav [data-sec]')].map((b) => b.dataset.sec);
const foldWasOpen = new Map(); // folds that search opened, so they close again after
function setSection(name, focus = false) {
  if (!SET_SECS.includes(name)) name = SET_SECS[0];
  if ($('setSearch').value) { $('setSearch').value = ''; filterSettings(''); }
  document.querySelectorAll('#setNav [data-sec]').forEach((b) => {
    const on = b.dataset.sec === name; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
    if (on && focus) b.focus();
  });
  document.querySelectorAll('#setBody .setsec').forEach((s) => s.classList.toggle('on', s.dataset.sec === name));
  try { localStorage.setItem('rmSetSec', name); } catch { /* ignore */ }
  const c = document.querySelector('.content'); if (c) c.scrollTop = 0;
}
window.setSection = setSection;
// Search shows every matching row from every section. Folds with a match open while you search.
function filterSettings(raw) {
  const q = raw.trim().toLowerCase(); const body = $('setBody'); let any = false;
  body.classList.toggle('searching', Boolean(q));
  const has = (el) => Boolean(el) && el.textContent.toLowerCase().includes(q);
  body.querySelectorAll('.setsec').forEach((sec) => {
    const secHit = q && has(sec.querySelector('.sethead')); let secAny = false;
    sec.querySelectorAll('.setgroup').forEach((g) => {
      const title = g.previousElementSibling && g.previousElementSibling.matches('.setgtitle') ? g.previousElementSibling : null;
      const gHit = secHit || (q && has(title)); let gAny = false;
      g.querySelectorAll('.setrow').forEach((r) => {
        const hit = !q || gHit || has(r); r.classList.toggle('nomatch', !hit);
        if (hit && !r.hidden) gAny = true;
      });
      g.querySelectorAll('details.setfold').forEach((d) => {
        const inside = [...d.querySelectorAll('.setrow')].some((r) => !r.classList.contains('nomatch')) || (q && has(d.querySelector('summary')));
        d.classList.toggle('nomatch', Boolean(q) && !inside && !gHit);
        if (q && inside && !d.open) { foldWasOpen.set(d, false); d.open = true; }
        if (!q && foldWasOpen.has(d)) { d.open = foldWasOpen.get(d); foldWasOpen.delete(d); }
        if (q && inside) gAny = true;
      });
      g.classList.toggle('nomatch', Boolean(q) && !gAny); if (title) title.classList.toggle('nomatch', Boolean(q) && !gAny);
      if (gAny) secAny = true;
    });
    sec.classList.toggle('found', Boolean(q) && secAny); if (secAny) any = true;
  });
  $('setNoMatch').hidden = !q || any;
}
document.querySelectorAll('#setNav [data-sec]').forEach((b) => b.addEventListener('click', () => setSection(b.dataset.sec)));
$('setNav').addEventListener('keydown', (e) => { // arrow keys move through the list
  const i = SET_SECS.indexOf(document.activeElement && document.activeElement.dataset.sec); if (i < 0) return;
  const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!step) return;
  e.preventDefault(); setSection(SET_SECS[(i + step + SET_SECS.length) % SET_SECS.length], true);
});
$('setSearch').addEventListener('input', () => filterSettings($('setSearch').value));
$('setSearch').addEventListener('keydown', (e) => { if (e.key === 'Escape') { $('setSearch').value = ''; filterSettings(''); } });
let savedSec = 'general'; try { savedSec = localStorage.getItem('rmSetSec') || 'general'; } catch { /* ignore */ }
setSection(savedSec);
$('readiness').addEventListener('click', (e) => { const b = e.target.closest('[data-go="settings"]'); if (b) setSection(b.dataset.sec || 'keys'); });
$('keysLocal').addEventListener('click', () => setSection('calls'));
// The Codex logo's color comes from a gradient with a fixed id. The same logo also sits in hidden menus,
// and a gradient inside a hidden copy paints nothing, so the logo looked like an empty square. Give it its own id.
document.querySelectorAll('#tab-settings [data-logo="codex"] svg').forEach((svg, i) => {
  svg.querySelectorAll('[id]').forEach((el) => {
    const old = el.id; el.id = `${old}-set${i}`;
    svg.querySelectorAll(`[fill="url(#${old})"]`).forEach((x) => x.setAttribute('fill', `url(#${el.id})`));
  });
});

// Key recorder: click the box, press a key. Turns it into an Electron accelerator. Backspace clears it.
const NAMES = { ' ': 'Space', ScrollLock: 'Scrolllock', NumLock: 'Numlock', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Escape: 'Esc' };
const SHORTCUT_NAMES = { triggerAccelerator: 'Extra key', panicAccelerator: 'Stop and hide', expandAccelerator: 'Expand', nextMatchAccelerator: 'Next match', screenAccelerator: 'Screen help', regenAccelerator: 'New answer' };
for (const id of ['triggerAccelerator', 'panicAccelerator', 'expandAccelerator', 'nextMatchAccelerator', 'screenAccelerator']) {
  $(id).addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && !e.ctrlKey && !e.altKey) return; // Tab moves on, it is never the shortcut
    e.preventDefault();
    if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey) { $(id).blur(); return; }
    if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
    if (e.key === 'Backspace' || e.key === 'Delete') { $(id).value = ''; save({ [id]: '' }); return; }
    const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean);
    // With Shift, the number keys give ! @ # and so on: use the number itself.
    const key = /^Digit\d$/.test(e.code || '') ? e.code.slice(5) : NAMES[e.key] || (e.key.length === 1 ? e.key.toUpperCase() : e.key);
    const acc = [...mods, key].join('+');
    // A plain letter would stop working in every other app, so it needs Ctrl or Alt with it.
    if (!e.ctrlKey && !e.altKey && !/^(F([1-9]|1\d|2[0-4])|ScrollLock|Pause|Insert)$/.test(e.key)) { warn('Hold Ctrl or Alt with that key, so it still works in your other apps.'); return; }
    const taken = Object.entries(SHORTCUT_NAMES).find(([k]) => k !== id && S && S[k] && S[k].toLowerCase() === acc.toLowerCase());
    if (taken) { warn(`${acc} is already the key for "${taken[1]}". Pick a different one.`); return; }
    $(id).value = acc; warn(''); save({ [id]: acc });
  });
}

// ---------- keys ----------
let KEYS = {}; let FREE = { on: false };
let keysLoaded = false;
async function refreshKeys() {
  const k = await api.keyStatus(); KEYS = k;
  keysLoaded = true;
  FREE = await api.freeState(); showFree();
  const h = await api.keyHints();
  const tag = (name, need) => (k[name] && !h[name] ? '(using free minutes)' : k[name] ? `(saved: ${h[name]})` : need ? '(or use the free one)' : '(optional)');
  const anyKey = Boolean(k.anthropic || k.gemini || k.openai || k.groq);
  $('kA').textContent = tag('anthropic'); $('kD').textContent = tag('deepgram', S ? S.sttEngine === 'deepgram' : true);
  $('kG').textContent = tag('gemini'); $('kO').textContent = tag('openai'); $('kQ').textContent = k.groq || anyKey ? tag('groq') : '(free, start here)';
  document.querySelectorAll('[data-keydel]').forEach((b) => { b.hidden = !h[b.dataset.keydel]; });
  if (S && Object.keys(CATALOG).length) renderArenaPicks();
  refreshHome();
  const deaf = S && !canHear() && (S.sttEngine === 'deepgram' || MODEL.known);
  [warnSetup, warnSetupGo] = !anyKey && FREE.done ? ['Your free minutes are used up. Everything you made is still here. Get your own free key to keep going.', 'aikey'] : !anyKey && FREE.on ? ['Type your free code, or add an AI key, so Kindprep can answer.', 'code'] : !anyKey ? ['Kindprep needs a free AI key first. It takes about 2 minutes.', 'aikey']
    : deaf && MODEL.busy ? ['Getting ready to hear you. Keep Kindprep open until the speech download ends.', '']
      : deaf ? ["Kindprep can't hear you yet. Get the free download. It is 310 MB, one time.", 'download'] : ['', ''];
  warn(warnSetup, warnSetupGo);
}
// Free minutes (Settings, Keys). Hidden until this version has them.
function showFree() {
  const f = FREE; $('freeBox').hidden = !f.on; if (!f.on) return; const using = f.have && !f.done;
  if (using) $('keysLead').textContent = 'Your free minutes are on, so you need no keys right now. When they run out, you can add your own here.'; else $('keysLead').textContent = 'Type a free code, or add one AI key. Groq is free to start. Claude writes the best answers. Keys stay locked on this laptop, and you pay each company yourself.';
  $('freeCtl').hidden = using; $('freeStop').hidden = !f.have;
  $('freeNote').textContent = using ? (f.minutes === null ? 'Your code is on.' : `About ${f.minutes} of ${f.of} minutes left. A live call uses them fastest. Practice uses less.`) : f.done ? 'Your free minutes are used up. Type a new code, or add your own key below.' : "Got a code from a friend? Type it here. You don't need any keys.";
}
$('freeUse').addEventListener('click', async () => {
  const b = $('freeUse'); if (!$('freeCode').value.trim()) { $('freeCode').focus(); return; } b.disabled = true; $('freeMsg').textContent = 'Checking your code...';
  const r = await api.freeRedeem($('freeCode').value); b.disabled = false; $('freeMsg').textContent = r.ok ? `✓ It works. You have about ${r.minutes} minutes.` : r.error; $('freeMsg').className = `small setgrow ${r.ok ? 'ok-msg' : 'warn-msg'}`;
  if (r.ok) { $('freeCode').value = ''; await refreshKeys(); showPlans(); }
});
$('freeCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('freeUse').click(); } });
$('freeStop').addEventListener('click', async () => { const r = await api.freeRemove(); if (!r.ok) { warn(r.error); return; } $('freeMsg').textContent = 'Removed.'; await refreshKeys(); });
// Save keys: on when a key box has something in it. The boxes empty after saving (keys are never shown again).
document.querySelectorAll('[data-keydel]').forEach((b) => b.addEventListener('click', async (e) => {
  e.preventDefault(); const r = await api.removeKey(b.dataset.keydel); await refreshKeys(); if (!r.ok) warn(r.error || 'That key could not be removed.');
}));
const KEY_BOXES = [['anthropic', 'keyAnthropic'], ['deepgram', 'keyDeepgram'], ['gemini', 'keyGemini'], ['openai', 'keyOpenai'], ['groq', 'keyGroq']];
const keysBtn = SaveBtn($('saveKeys'), { read: () => KEY_BOXES.map(([, id]) => $(id).value.trim()).join(''), fields: KEY_BOXES.map(([, id]) => $(id)),
  write: async () => {
    let bad = '';
    for (const [name, id] of KEY_BOXES) {
      const v = $(id).value.trim(); if (!v) continue;
      const r = await api.setKey(name, v);
      if (!r.ok) bad = r.error || 'Could not save key.'; else $(id).value = '';
    }
    // The AI picked for answers has no key, but another one does: use that one.
    const st = await api.keyStatus(); const has = (m) => m === 'codex' || st[keyName[providerOf(m)]];
    if (S && ![S.smartModel, S.fastModel].every(has) && (st.anthropic || st.groq || st.gemini || st.openai)) await api.setAiPlan('cheapest');
    await refreshKeys(); if (bad) throw new Error(bad); // wait first: refreshKeys clears the message bar
  } });
keysBtn.reset('');
for (const [, id] of KEY_BOXES) $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); keysBtn.save(); } });

// ---------- background ----------

$('bgFile').addEventListener('change', async (e) => {
  const f = e.target.files[0]; if (!f) return;
  const text = await f.text();
  $('background').value = `${$('background').value}\n\n--- ${f.name} ---\n${text}`.trim(); SB.bg.update();
});

// ---------- my files ----------
// Reading a big PDF takes a moment: look again until every file is read.
let filesTimer = 0;
function loadFiles() { return api.listKnowledge().then(showFiles); }
function showFiles(files) {
  clearTimeout(filesTimer); if (files.some((f) => f.chars == null)) filesTimer = setTimeout(loadFiles, 1500);
  const total = files.reduce((a, f) => a + f.bytes, 0);
  const read = (f) => (f.chars == null ? 'reading...' : f.chars ? `read ${f.chars.toLocaleString()} letters` : 'no text found (a scan? attach a screenshot instead)');
  $('kFiles').innerHTML = files.length ? files.map((f) => `<div class="row"><span>${esc(f.name)}</span><span class="muted">${(f.bytes / 1024).toFixed(0)} KB · ${read(f)}</span><button class="ghost" data-rm="${esc(f.name)}" data-hold="Hold to remove" title="Press and hold to remove this file">Remove</button></div>`).join('') : 'No files yet';
  $('kFiles').querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => {
    const name = b.dataset.rm; const row = `#kFiles .row:has(> [data-rm="${CSS.escape(name)}"])`;
    // Hidden now, deleted for real when the Undo toast goes away.
    if (window.Undo) window.Undo.offer({ text: `Removed ${name}.`, hide: [row], commit: async () => showFiles(await api.removeKnowledge(name)) });
    else api.removeKnowledge(name).then(showFiles);
  }));
  $('kNote').textContent = total > 3 * 1024 * 1024 ? 'Large files slow the first answer. Keep only what you need for calls.' : '';
}
$('addFiles').addEventListener('click', async () => {
  const r = await api.addKnowledge(); showFiles(r.files);
  if (r.skipped.length) $('kNote').textContent = `Skipped ${r.skipped.join(', ')}. Save Word files as PDF first.`;
});
$('copyDiag').addEventListener('click', async () => {
  $('copyDiag').disabled = true;
  try { await api.copyDiagnostics(); $('diagState').textContent = 'Copied. Paste it in your message to us.'; }
  catch { $('diagState').textContent = 'Could not copy. Try again.'; }
  finally { $('copyDiag').disabled = false; setTimeout(() => { $('diagState').textContent = ''; }, 6000); }
});
$('copyPrompt').addEventListener('click', () => {
  $('exportPrompt').select(); document.execCommand('copy');
  $('copied').textContent = 'Copied'; setTimeout(() => { $('copied').textContent = ''; }, 2000);
});
loadFiles();
// Get the audio engine ready a moment after the window opens (the mic stays off), so Start is quick.
setTimeout(() => { Capture.warm().catch(() => {}); }, 600);

// ---------- call ----------
// Start call: the mic and their audio start opening the moment she clicks, while she reads the "Before you start"
// check (opening a mic on Windows can take over a second). Nothing is sent anywhere until she clicks Start;
// Cancel turns them off again. With "Don't ask me again for practice" ticked, only real calls show the check.
// The check itself. withPick: also ask which interview this is (not when that was just answered).
function openConsent(withPick) {
  const ask = withPick;
  $('consentWhere').textContent = S.sttEngine === 'local' ? 'The sound of this call stays on this laptop. The words, including what the other person says, and your notes go to the AI you picked, such as Claude.'
    : 'Kindprep sends the sound of this call, including the other person\'s voice, to Deepgram to turn it into words. The words and your notes then go to the AI you picked, such as Claude.';
  $('interviewNote').hidden = S.mode !== 'interview-practice';
  $('consentPick').hidden = !ask; $('consentRememberRow').hidden = !ask; if (ask) window.IV.renderCallPick($('consentPick'));
  $('consentOk').checked = false; $('consentRemember').checked = false; $('consentGo').disabled = true;
  consentGoing = false; $('consent').showModal();
}
let consentGoing = false;
let goPending = false; // Start was clicked in the check and the interview pick is being saved (a few ms): a second click waits
$('callBtn').addEventListener('click', () => {
  if (goPending) return;
  if (inCall || starting) { stopCall(); return; }
  if (Capture.streams.length) { warn('Stop the sample recording first.'); return; }
  // Say what is missing before any questions, not after.
  if (S && (S.sttEngine === 'deepgram' ? !KEYS.deepgram : !MODEL.ready)) { if (!MODEL.busy) { showTab('settings'); setSection('calls', true); } warn(MODEL.busy ? 'The speech download is still running. Try again in a few minutes.' : "Kindprep can't hear calls yet. Get the free speech-to-text in Settings, Calls and audio.", MODEL.busy ? '' : 'settings', true); return; }
  Capture.open();
  // One question first: which interview is this? (Its answer holds for this call only.)
  // Sales and everyday calls have no interview, so there is nothing to ask.
  const ask = S.mode === 'interview-practice' && window.IV;
  if (S && S.consentRemembered && ask) { // 1.0.17: remembered for practice only. A real call always asks.
    window.IV.renderCallPick($('callPickBox')); consentGoing = false; $('callPickDlg').showModal(); $('callPickGo').focus(); return;
  }
  openConsent(ask);
});
$('consentOk').addEventListener('change', () => { $('consentGo').disabled = !$('consentOk').checked; });
$('consentCancel').addEventListener('click', () => $('consent').close());
// Closed without Start (Cancel or Esc): the mic that was opening early goes off.
for (const d of ['consent', 'callPickDlg']) $(d).addEventListener('close', () => { if (!consentGoing && !inCall && !starting) { Capture.stop(); window.IV?.clearPreselect(); } });
$('consentGo').addEventListener('click', async () => {
  if (goPending) return;
  consentGoing = true; goPending = true; $('consent').close();
  try {
    if ($('consentRemember').checked) save({ consentRemembered: true });
    if (!$('consentPick').hidden) await window.IV.applyCallPick($('consentPick'));
  } finally { goPending = false; }
  beginCall();
});
$('callPickCancel').addEventListener('click', () => $('callPickDlg').close());
$('callPickGo').addEventListener('click', async () => {
  if (goPending) return;
  consentGoing = true; goPending = true; $('callPickDlg').close();
  let p = null; try { p = await window.IV.applyCallPick($('callPickBox')); } finally { goPending = false; }
  if (p && p.kind === 'real') { openConsent(false); return; }
  beginCall();
});
$('consentAgain').addEventListener('click', () => save({ consentRemembered: false }));
// "Live" shows as soon as the mic works. The speech service keeps the first seconds until it is connected.
let starting = false;
// 1.0.7: their side silent. When she has talked for a while but no sound at all came from their side, their voice is
// probably going to a speaker or headset Kindprep isn't listening to. Then answers can't hear their questions. Said once.
// sysFailed: their audio could not be captured at all; that already has its own warning, so this one stays quiet.
// If their sound shows up after the warning (they were just quiet, or she was practicing alone), the warning goes away.
const THEM_SILENT = 'Kindprep hasn\'t heard any sound from their side yet. If they are talking, their voice may go to a different speaker or headset. In Teams or Zoom, set the speaker to your Windows default.';
const themCheck = { t0: 0, me: 0, them: 0, said: false, sysFailed: false };
function themSilentCheck(sp, lv) {
  if (!inCall || themCheck.sysFailed) return;
  if (themCheck.said) { if (sp === 'them' && lv >= 0.03 && warnMsg === THEM_SILENT) warn(''); return; }
  if (!themCheck.t0) themCheck.t0 = performance.now();
  if (sp === 'them' && lv >= 0.03) themCheck.them++;
  if (sp === 'me' && lv >= 0.06) themCheck.me++;
  if (themCheck.them || themCheck.me < 80 || performance.now() - themCheck.t0 < 60000) return;
  themCheck.said = true;
  api.perf('call.themSilent', { s: Math.round((performance.now() - themCheck.t0) / 1000), me: themCheck.me });
  warn(THEM_SILENT);
}
const callMeter = (sp, lv) => { $(sp === 'me' ? 'lvMe' : 'lvThem').style.setProperty('--lv', `${Math.min(100, lv * 300)}%`); themSilentCheck(sp, lv); };
let startRun = 0; // Cancel (or End call) while a call is still starting bumps this, so the start stops where it is
async function beginCall() {
  if (starting || inCall) return;
  starting = true; const t0 = performance.now(); const run = ++startRun;
  const cancelled = () => run !== startRun;
  $('callState').textContent = 'Starting your mic...'; $('callBtn').textContent = 'Cancel';
  document.body.classList.add('incall'); // the call buttons and the bank picker show right away
  try {
    // The call in the app first (a few ms; the captions and the button appear now), then the mic that is already opening,
    // so no sound is lost before the call is ready for it.
    const r = await api.startCall();
    const ipcMs = performance.now() - t0;
    if (cancelled()) { if (r.ok) await api.stopCall(); return; } // she clicked Cancel meanwhile: never open the mic again
    if (!r.ok) {
      Capture.stop(); setLive(false);
      const fix = /key|Settings|model/i.test(r.error || '');
      if (fix) { showTab('settings'); setSection(/speech|Deepgram/i.test(r.error) ? 'calls' : 'keys'); }
      warn(`The call didn't start. ${r.error}`, fix ? 'settings' : '', fix); return;
    }
    if (page === 'home') { showTab('live'); const box = document.querySelector('.content'); if (box) box.scrollTop = 0; } // the call shows here
    warn(r.warning || '');
    interim.me = null; interim.them = null; // lines from the last call are gone
    $('transcript').innerHTML = '';
    $('tips').innerHTML = '<span class="muted">Tips show here after you answer a question.</span>';
    $('matchLine').hidden = true; showType(null);
    themCheck.sysFailed = false;
    const c = await Capture.start(callMeter, { onWarn: (t) => { themCheck.sysFailed = true; warn(t); } }).then((ok) => ({ ok }), (e) => ({ ok: false, error: e }));
    if (c.ok && cancelled()) { Capture.stop(); await api.stopCall(); return; }
    if (c.ok) { setLive(true); api.perf('call.live', { ms: performance.now() - t0, ipc: ipcMs, at: Date.now() }); }
    else {
      Capture.stop(); setLive(false); await api.stopCall();
      if (c.error) warn(`Could not capture audio: ${c.error.message}`);
    }
  } catch (e) { Capture.stop(); setLive(false); warn(e?.message || 'The call could not start.'); } finally { starting = false; }
}
$('askBtn').addEventListener('click', () => api.trigger());
$('expandBtn').addEventListener('click', () => api.expand());
$('nextMatchBtn').addEventListener('click', () => api.nextMatch());
$('regenBtn').addEventListener('click', () => api.regen());
$('recapBtn').addEventListener('click', () => { closeCallMore(); api.recap(); });
$('shorterBtn').addEventListener('click', () => { closeCallMore(); api.shorter(); });
// More: What they asked and Shorter sit in a small menu on smaller windows (on wide windows they show in the bar).
function closeCallMore() { $('callMore').classList.remove('open'); $('callMoreBtn').setAttribute('aria-expanded', 'false'); }
$('callMoreBtn').addEventListener('click', (e) => {
  e.stopPropagation(); const open = !$('callMore').classList.contains('open');
  $('callMore').classList.toggle('open', open); $('callMoreBtn').setAttribute('aria-expanded', String(open));
  if (open) { const first = $('callMoreList').querySelector('button:not([hidden])'); if (first) first.focus(); }
});
document.addEventListener('click', (e) => { if (!$('callMore').contains(e.target)) closeCallMore(); });
$('callMore').addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('callMore').classList.contains('open')) { closeCallMore(); $('callMoreBtn').focus(); } });
document.querySelectorAll('#cueMode button').forEach((b) => b.addEventListener('click', () => save({ cueMode: b.dataset.cue })));

// ---------- add-ons ----------
function showAddons(s) {
  $('recapBtn').hidden = !s.addonChips; $('shorterBtn').hidden = !s.addonChips; $('callMore').classList.toggle('none', !s.addonChips);
  $('cueModeRow').hidden = !s.addonCueCards;
  document.querySelectorAll('#cueMode button').forEach((b) => b.classList.toggle('on', b.dataset.cue === (s.cueMode || 'full')));
  $('ivRoundTypeWrap').hidden = !s.addonRoundModes;
  if (lastBrief !== Boolean(s.addonBrief)) { lastBrief = Boolean(s.addonBrief); renderBrief(s); }
}
// Before you join (add-on): a calm summary card on the Live call page, for the interview picked in
// "Which interview is this call?". Just practice shows no card. It changes as soon as the pick changes.
let briefRun = 0;
async function renderBrief(s = S) {
  const run = ++briefRun;
  const box = $('liveBrief'); $('homeBrief').hidden = true; // Home has no Before you join card
  const pick = (window.IV && window.IV.livePick) ? window.IV.livePick() : null;
  if (!s || s.mode !== 'interview-practice' || !s.addonBrief || !pick || !pick.ivId) { box.hidden = true; return; }
  let b = null; try { b = await api.iv.brief(); } catch { b = null; }
  if (run !== briefRun) return; // a newer pick already drew the card
  if (!b || b.id !== pick.ivId) { box.hidden = true; return; }
  const stage = (window.IV.roundName && pick.stage) ? window.IV.roundName(pick.stage) : b.stage;
  const when = b.when ? new Date(b.when).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : '';
  const list = (items) => `<ul>${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;
  box.innerHTML = `<h2>Before you join</h2>
    <p class="brieftop"><b title="${esc(b.company)}">${esc(shortCompany(b.company))}</b> · ${esc(stage)}${b.interviewer ? ` · with ${esc(b.interviewer)}` : ''}${when ? ` · ${esc(when)}` : ''}</p>
    <div class="briefgrid">
      ${b.tips.length ? `<div><h3>From last time</h3>${list(b.tips)}</div>` : ''}
      ${b.stories.length ? `<div><h3>Your top stories</h3>${list(b.stories.map((x) => x.number ? `${x.title} (${x.number})` : x.title))}</div>` : ''}
      ${b.askThem.length ? `<div><h3>Ask them</h3>${list(b.askThem)}</div>` : ''}
    </div>
    <p class="muted small">Breathe. Lead with the point. You know this.</p>`;
  box.hidden = false;
}

$('expandBtn').disabled = true;
$('askBtn').textContent = 'Get answer'; $('askBtn').disabled = true; $('askBtn').title = 'Start a call first';
$('recapBtn').disabled = true; $('shorterBtn').disabled = true;

async function stopCall() { startRun++; Capture.stop(); setLive(false); await api.stopCall(); }
function setLive(on) {
  if (on !== inCall) { if (!on && themCheck.said && warnMsg === THEM_SILENT) warn(''); Object.assign(themCheck, { t0: 0, me: 0, them: 0, said: false }); }
  inCall = on; $('callBtn').textContent = on ? 'End call' : 'Start call'; $('homeStart').textContent = on ? 'End call' : 'Start call';
  $('askBtn').disabled = !on; $('askBtn').title = on ? 'Show an answer to their last question now (Right Ctrl)' : 'Start a call first'; $('expandBtn').disabled = !on;
  $('callState').textContent = on ? 'Live' : 'Not in a call'; $('callState').classList.toggle('live', on);
  document.body.classList.toggle('incall', on); // during a call, Answer now and End call stay on every page
  $('recapBtn').disabled = !on; $('shorterBtn').disabled = !on; if (!on) closeCallMore();
  $('transcriptEmpty').hidden = on || $('transcript').childElementCount > 0;
  $('transcript').classList.toggle('canask', on); $('transcriptTip').hidden = !on; // lines answer when clicked only during a call
  $('transcript').querySelectorAll('.line').forEach((l) => lineAskable(l, on));
  $('liveCallDot').hidden = true; // the top bar already says Live
  if (!on) { $('nextMatchBtn').hidden = true; $('regenBtn').hidden = true; }
  window.IV?.reload(); // the call's interview shows during the call and is cleared after it
}

// The call ended from the app side (for example the window closed): turn the mic off.
api.onCapture((c) => { if (c.stop) { Capture.stop(); setLive(false); }  if (c.restart) Capture.reopen(c.restart); if (c.resume) resumeCall(); });
// This window had to load again during a call: pick the sound up where it was.
async function resumeCall() {
  if (inCall) return;
  const c = await Capture.start(callMeter, { onWarn: (t) => warn(t) }).then((ok) => ({ ok }), (e) => ({ ok: false, error: e }));
  setLive(true); if (!c.ok) warn(`Kindprep can't use your mic (${c.error?.message || 'no sound'}). Check it, then end and start the call.`);
}

// ---------- live data ----------
const interim = { me: null, them: null };
// A quiet call: after 20 minutes without a word it only says so. A coding task can be that quiet, so the call goes on.
// After 90 minutes it is a forgotten call: it ends by itself and stops costing money.
const QUIET_SAY_MS = 20 * 60e3; const QUIET_END_MS = 90 * 60e3; let lastWords = 0; const QUIET_SAID = 'Nobody has spoken for 20 minutes. The call is still on. Click End call if you are done.';
function endIfQuiet(now = Date.now()) {
  if (!inCall) { lastWords = 0; return; }
  if (!lastWords) lastWords = now;
  if (now - lastWords > QUIET_SAY_MS && now - lastWords < QUIET_SAY_MS + 60000 && warnMsg !== QUIET_SAID) warn(QUIET_SAID);
  if (now - lastWords > QUIET_END_MS) { lastWords = 0; stopCall().then(() => warn('Nobody spoke for 90 minutes, so Kindprep ended the call.')); }
}
setInterval(endIfQuiet, 30000);
api.onTranscript((t) => {
  if (t.text) lastWords = Date.now();
  const box = $('transcript'); const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  if (!interim[t.speaker]) {
    const el = document.createElement('div'); el.className = `line ${t.speaker}`;
    el.innerHTML = `<b>${t.speaker === 'me' ? 'You' : 'Them'}</b><span></span><i class="askchip" aria-hidden="true">Answer this</i>`;
    lineAskable(el, inCall);
    box.appendChild(el); interim[t.speaker] = el;
    // 1.0.8: a long call keeps the newest 400 lines on screen (the full transcript is still saved for the report).
    while (box.childElementCount > 400 && box.firstElementChild !== interim.me && box.firstElementChild !== interim.them) box.firstElementChild.remove();
  }
  const el = interim[t.speaker]; $('transcriptEmpty').hidden = true;
  el.querySelector('span').textContent = t.text; el.classList.toggle('interim', !t.final);
  if (t.final) interim[t.speaker] = null;
  if (atBottom) box.scrollTop = box.scrollHeight;
});
try { localStorage.removeItem('rmTheirLines'); } catch { /* old 1.0.11 build stored their lines here: clear it */ }

// 1.0.10: during a call, click a line (or Tab to it and press Enter) to get an answer to exactly that line.
function lineAskable(el, on) {
  if (on) { el.tabIndex = 0; el.setAttribute('role', 'button'); el.title = 'Answer this line'; }
  else { el.removeAttribute('tabindex'); el.removeAttribute('role'); el.removeAttribute('title'); }
}
function askLine(el) {
  if (!inCall || !el) return;
  const text = (el.querySelector('span')?.textContent || '').trim(); if (!text) return;
  $('transcript').querySelectorAll('.line.asked').forEach((x) => x.classList.remove('asked')); el.classList.add('asked');
  Promise.resolve(api.answerLine(text)).catch((e) => warn(e?.message || 'Could not answer that line.'));
}
$('transcript').addEventListener('click', (e) => { const el = e.target.closest('.line'); if (el && !(getSelection && String(getSelection()).length > 2)) askLine(el); });
$('transcript').addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList?.contains('line')) { e.preventDefault(); askLine(e.target); } });

api.onStats((s) => {
  const f = Object.entries(s.filler).sort((a, b) => b[1] - a[1]);
  if (f.length || s.repeated.length) $('liveWordsCard').hidden = false; // the filler card shows once there is something in it
  $('fillers').innerHTML = f.length ? f.map(([w, n]) => `<span class="chip ${n >= 5 ? 'hot' : ''}">${esc(w)} ${n}</span>`).join('') : 'None yet';
  $('repeats').innerHTML = s.repeated.length ? s.repeated.map(([w, n]) => `<span class="chip">${esc(w)} ${n}</span>`).join('') : 'None yet';
  const total = s.talkMs.me + s.talkMs.them; const me = total ? Math.round((s.talkMs.me / total) * 100) : 0;
  $('talkMe').style.width = `${me}%`;
  $('talkText').textContent = `You ${me}% · Them ${total ? 100 - me : 0}%${me > 65 ? ' · let them talk more' : ''}`;
  $('spend').textContent = `This call about $${s.spendUSD.toFixed(3)}`;
});

// The answer comes in two parts: a headline (fast model) and the script below it (smart model).
let headText = ''; let bodyText = '';
const showAnswer = (extra = '') => { $('answer').textContent = `${headText}${bodyText ? `\n\n${bodyText}` : ''}${extra}` || '...'; };
api.onAnswer((a) => {
  $('answer').classList.remove('muted'); // real text: full contrast
  if (a.state === 'start') { headText = ''; bodyText = ''; $('answer').textContent = a.heard ? `${a.heardFrom === 'me' ? 'You asked' : 'Heard'}: ${a.heard}\n\n...` : '...'; }
  if (a.state === 'start' && a.source !== 'recap') { showMatch(a.match); showType(a.qtype); }
  // An error (or a Fresh AI answer that failed): the old saved answer's match line goes, so it never sits over the wrong text.
  if (a.state === 'error') { showMatch(a.match || null); if (!a.match) showType(null); }
  if (a.state === 'fallback' && a.clearMatch) { showMatch(null); }
  if (a.state === 'clear') { showMatch(null); showType(null); }
  if (a.state === 'head') { headText += a.text; showAnswer(); }
  if (a.state === 'body') { bodyText += a.text; showAnswer(); }
  if (a.state === 'done') $('regenBtn').hidden = !inCall || a.partial === 'recap';
  if (a.state === 'clear') $('regenBtn').hidden = true;
  if (a.state === 'done') {
    const check = a.unchecked && a.unchecked.length ? `\nCheck these numbers: ${a.unchecked.join(', ')}` : '';
    // A saved answer: the match line above already says where it came from, so it is not repeated here.
    // A screen answer: the line above already says it came from a screenshot.
    const part = a.partial && a.partial !== 'recap' && !$('matchLine').classList.contains('hit') && !$('matchLine').classList.contains('screen') ? a.partial : '';
    if (check || part) showAnswer(`\n${check}${part ? `\n${part}` : ''}`);
  }
  if (a.state === 'fallback') $('answer').textContent = `${a.text ? `From your notes: ${a.text}` : 'Nothing in your notes matches.'}\n\n(${a.reason || 'offline'})`;
  if (a.state === 'error') $('answer').textContent = a.text;
});

// Why this answer: which saved question matched (and how closely), or the closest one when none did.
function showMatch(m) {
  const el = $('matchLine');
  if (!m) { el.hidden = true; $('nextMatchBtn').hidden = true; return; }
  el.hidden = false; el.classList.toggle('hit', Boolean(m.matched)); el.classList.toggle('screen', Boolean(m.screen));
  const q = (t) => `<b>${esc(t.length > 120 ? `${t.slice(0, 117)}...` : t)}</b>`;
  const of = m.total > 1 ? ` · ${m.n + 1} of ${m.total}` : '';
  // "ASP · Tell me about yourself · 92%", then where it came from.
  el.innerHTML = m.screen ? 'Answer about your screen, from one screenshot and your prep.'
    : m.matched
    ? `${q(`${m.line || `${m.question} · ${m.pct}%`}${of}`)}${m.from === 'me' ? ' · heard in your voice' : ''}${m.where ? `<br>${esc(m.where)}${m.kind === 'draft' ? '. Keep it on the Interview page to make it yours.' : ''}` : ''}`
    : m.followUp && m.ready === 'kept' ? 'A follow-up. Your kept answer from the Follow-up drill.'
    : m.followUp && m.ready ? 'A follow-up. This answer was made ready during your last one.'
    : m.followUp ? `${m.viaNext ? 'New AI answer. ' : ''}A follow-up, so the answer builds on your last one.`
    : `${m.viaNext ? 'New AI answer. ' : ''}${m.question ? `No saved answer fits. Closest: ${q(m.question)}` : 'No saved answers to match yet.'}`;
  const btn = $('nextMatchBtn');
  btn.hidden = !inCall || !(m.matched || m.total || m.ready);
  if (m.ready) { btn.textContent = 'Fresh AI answer'; return; }
  btn.textContent = m.matched && m.n + 1 >= m.total ? 'Fresh AI answer' : 'Next match';
}

// The question type tag ("Behavioral · use STAR"), decided in the app from the words. Nothing is sent anywhere for it.
function showType(t) {
  const el = $('qTypeTag');
  if (!t || !t.label) { el.hidden = true; el.textContent = ''; el.removeAttribute('data-type'); return; }
  el.innerHTML = `<b>${esc(t.label)}</b>${t.hint ? ` · ${esc(t.hint)}` : ''}`;
  el.dataset.type = t.type || ''; el.title = 'The kind of question, and a simple way to shape your answer'; el.hidden = false;
}

api.onNudge((n) => {
  const el = document.createElement('div'); el.className = 'tip';
  el.textContent = `${n.nudge}${n.line ? ` · Try: ${n.line}` : ''}`;
  if ($('tips').querySelector('.muted')) $('tips').innerHTML = '';
  $('tips').prepend(el); $('liveTipsCard').hidden = false;
});

let sttWarned = false;
api.onStatus((st) => {
  if (st.saveStuck) warn('Your last change is not saved yet. Another program is holding the file. Kindprep keeps trying. Leave it open.');
  if (st.keyHeard) { $('trigNotes').textContent = `Your answer key works. Heard it at ${new Date(st.keyHeard).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}.${inCall ? '' : ' Start a call to get answers.'}`; if (!inCall) warn('Your answer key works. Start a call first to get answers.'); return; }
  if (st.triggers) $('trigNotes').textContent = st.triggers.length ? st.triggers.join('. ') : (st.hasHook ? 'Your shortcut keys work.' : '');
  if (st.model) { const was = MODEL.pct; MODEL.pct = st.model.stage === 'download' ? st.model.pct : 99; if (MODEL.busy && was !== MODEL.pct) { if (page === 'home') refreshHome(); if (hearNote()) $('ivLive').textContent = `Getting ready to hear you, ${MODEL.pct || 0}%. Keep Kindprep open.`; } }
  if (st.model) $('modelState').textContent = st.model.stage === 'download' ? `Downloading ${st.model.pct}%` : st.model.stage === 'unpack' ? 'Unpacking...' : 'Checking...';
  if (st.catalog) buildModelMenus(st.catalog);
  if (st.free) { const was = `${FREE.have}${FREE.done}`; FREE = st.free; showFree(); if (was !== `${FREE.have}${FREE.done}`) refreshKeys(); }
  if (st.modelChanges && st.modelChanges.length) warn(`Some AI models were retired, so Kindprep switched to current ones: ${st.modelChanges.join(', ')}.`);
  if (st.update) showUpdate(st.update);
  if (st.care && !$('careDlg').open) { $('careText').textContent = st.care; $('careDlg').showModal(); }
  if (st.stt) {
    const who = st.stt.speaker === 'me' ? 'your mic' : 'their audio';
    if (st.stt.status.startsWith('error')) { sttWarned = true; warn(`Listening to ${who}: ${st.stt.status.replace(/^error:\s*/, '')}`); }
    else if (st.stt.status.startsWith('connected') && sttWarned) { sttWarned = false; warn(''); } // fixed itself
  }
});

// ---------- call reports: the newest call shows first; pick any earlier call from the list ----------
var reportLoading = false; // var: showTab may run before this line
let CALLS = []; let callId = '';
const callWhen = (t) => new Date(t).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
// Call reports: a list of cards; click one to open it, "All call reports" goes back.
function callView(detail) { $('callListView').hidden = detail; $('askCard').hidden = detail; $('callDetailView').hidden = !detail; }
async function showCalls(pick, open = false) {
  CALLS = await api.callsList();
  if (pick && CALLS.some((c) => c.id === pick)) callId = pick;
  if (!CALLS.some((c) => c.id === callId)) callId = '';
  renderCallCards();
  if (open && callId) { callView(true); showCall(callId); } else callView(false);
}
// One row per call, in groups: Real interviews first, then Practice (then other calls), each newest first.
// Search looks at the name, the summary and the date. The tag on each row switches Practice and Real interview.
const OUTCOME_WORD = { next: 'Moved on', rejected: "Didn't move on", offer: 'Offer 🎉' };
const resultBadge = (o, word) => `<i class="resbadge ${o}">${word || OUTCOME_WORD[o]}</i>`;
const notInterview = (c) => c.mode === 'sales' || c.mode === 'everyday';
const callGroup = (c) => (c.kind === 'real' ? 'real' : notInterview(c) ? 'other' : 'practice');
function callRow(c) {
  const real = c.kind === 'real'; const canTag = !c.broken && !notInterview(c);
  const meta = `${esc(callWhen(c.startedAt))}${CALLS[0].id === c.id ? ' · latest' : ''}${c.broken ? '' : ` · ${c.words.toLocaleString()} words`}`;
  const tag = canTag ? `<button type="button" class="kindtoggle ${real ? 'real' : 'practice'}" data-kind-toggle="${real ? 'real' : 'practice'}" aria-label="${real ? 'Real interview' : 'Practice'}. Click to mark it as ${real ? 'practice' : 'a real interview'}." title="Click to mark it as ${real ? 'practice' : 'a real interview'}">${real ? 'Real interview' : 'Practice'}<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 4h7.5M7.5 2l2 2-2 2M10 8H2.5M4.5 6l-2 2 2 2" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg></button>` : '<span></span>';
  return `<div class="callcard ${c.id === callId ? 'on' : ''}" data-call="${esc(c.id)}">
      <button type="button" class="callopen" title="${esc(c.title)}"><b class="ctitle">${esc(c.title)}</b></button>${real && OUTCOME_WORD[c.outcome] ? resultBadge(c.outcome) : ''}
      <span class="cmeta muted small">${meta}</span>${tag}
      ${c.summary ? `<span class="small sum">${esc(c.summary)}</span>` : ''}</div>`;
}
// The day on your clock, not the UTC day (an evening call in California is already tomorrow in UTC).
const localDay = (iso) => { const d = new Date(iso); return Number.isNaN(+d) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function renderCallCards(focusId) {
  const term = $('callSearch').value.trim().toLowerCase();
  const minW = Number($('fWords').value) || 0; const from = $('fFrom').value; const to = $('fTo').value;
  $('askCard').hidden = !CALLS.length; document.querySelector('.calllisthead').hidden = !CALLS.length; // no calls: no empty search boxes
  const list = CALLS.filter((c) => (!term || `${c.title} ${c.summary} ${callWhen(c.startedAt)}`.toLowerCase().includes(term))
    && ((c.kind === 'real' && $('fReal').checked) || (c.kind !== 'real' && $('fPractice').checked))
    && (c.words || 0) >= minW && (!from || localDay(c.startedAt) >= from) && (!to || localDay(c.startedAt) <= to));
  const filtered = minW || from || to || !$('fReal').checked || !$('fPractice').checked;
  $('callFilterBtn').textContent = filtered ? 'Filters on' : 'Filters'; $('callFilterBtn').classList.toggle('active', filtered);
  const groups = [['real', 'Real interviews'], ['practice', 'Practice'], ['other', 'Other calls']]
    .map(([k, name]) => [name, list.filter((c) => callGroup(c) === k)]).filter(([, l]) => l.length);
  $('callCards').innerHTML = list.length ? groups.map(([name, l]) => `<section class="callgroup"><h3>${name} <span class="muted">${l.length}</span></h3><div class="callrows">${l.map(callRow).join('')}</div></section>`).join('')
    : CALLS.length ? '<p class="muted small">No calls match that search.</p>' : '<div class="nothing"><p class="muted">No calls yet. Practice first, or start a call. Each call shows here after it ends.</p><button type="button" class="ghost" id="noCallsGo">Practice out loud</button></div>';
  $('noCallsGo')?.addEventListener('click', () => showTab('practice'));
  $('callCards').querySelectorAll('[data-call]').forEach((b) => {
    b.addEventListener('click', () => { callId = b.dataset.call; callView(true); showCall(callId); });
  });
  $('callCards').querySelectorAll('[data-kind-toggle]').forEach((t) => t.addEventListener('click', (e) => { e.stopPropagation(); tagFromList(t.closest('[data-call]').dataset.call); }));
  if (typeof focusId === 'string') { const t = [...$('callCards').querySelectorAll('[data-call]')].find((x) => x.dataset.call === focusId); if (t && t.querySelector('[data-kind-toggle]')) t.querySelector('[data-kind-toggle]').focus(); }
}
// Switch a call between Practice and Real interview right from the list. It moves to its group at once.
async function tagFromList(id) {
  const c = CALLS.find((x) => x.id === id); if (!c) return;
  const kind = c.kind === 'real' ? 'practice' : 'real'; const was = c.kind;
  c.kind = kind; renderCallCards(id);
  const r = await api.callTag(id, kind);
  if (!r || !r.ok) { c.kind = was; renderCallCards(id); warn((r && r.error) || 'Could not change the tag.'); return; }
  if (CALL && CALL.id === id) { CALL.kind = kind; }
  await showCalls('', false); renderCallCards(id); // the result can change with the tag
}
let CALL = null;
async function showCall(id) {
  const c = await api.callGet(id);
  if (!c) { CALL = null; $('callTitle').textContent = 'Damaged call file'; $('report').textContent = 'This call file could not be read. Your other calls are fine.'; $('callMeta').textContent = ''; ['callRename', 'callPdfBtn', 'callAnalyzeBtn', 'callTranscriptBox', 'callAnalysis', 'callLengths', 'callKindRow', 'callOutcome', 'callNextPick'].forEach((x) => { $(x).hidden = true; }); return; }
  CALL = c; $('callNextPick').hidden = true; $('callOutcome').hidden = false;
  $('callKindRow').hidden = notInterview(c); // real or practice is only for interviews
  $('callTitle').textContent = c.title; ['callRename', 'callPdfBtn', 'callAnalyzeBtn'].forEach((x) => { $(x).hidden = false; }); $('callRenameRow').hidden = true;
  renderAnalysis(c.analysis); renderOutcome(c); renderKind(c);
  $('report').classList.toggle('muted', !c.report);
  $('report').innerHTML = c.report ? window.mdLite(c.report) : '<p>No report for this call. Reports need an AI key, and "After-call report" turned on in Settings.</p>';
  if (/^Could not make the report/.test(c.report || '')) {
    const b = document.createElement('button'); b.className = 'ghost small'; b.textContent = 'Try again'; $('report').append(b);
    b.addEventListener('click', async () => { b.disabled = true; b.textContent = 'Writing the report...'; const r = await api.callReport(c.id); if (!CALL || CALL.id !== c.id) return; if (!r.ok) { b.disabled = false; b.textContent = 'Try again'; warn(r.error); return; } showCall(c.id); });
  }
  $('callMeta').textContent = `${callWhen(c.startedAt)} · ${String(c.transcript).split(/\s+/).filter(Boolean).length.toLocaleString()} words`;
  $('callTranscriptBox').hidden = !c.transcript;
  renderTranscript();
}
// The transcript as turns. When every line came through your mic (so it all says ME), names are hidden,
// unless a free AI has guessed who said what.
function renderTranscript() {
  const lines = []; for (const l of String(CALL.transcript || '').split('\n')) { const m = l.match(/^(ME|THEM):\s?(.*)$/); if (m) lines.push({ who: m[1], text: m[2] }); else if (l.trim() && lines.length) lines[lines.length - 1].text += ` ${l.trim()}`; }
  const sp = CALL.speakers && CALL.speakers.length === lines.length ? CALL.speakers : null;
  const allMe = !sp && lines.every((x) => x.who === 'ME');
  const name = (w) => (w === 'ME' ? 'You' : 'Them');
  $('callTranscript').innerHTML = lines.map((x, i) => { const w = sp ? sp[i] : x.who; return `<p class="turn ${allMe ? '' : w === 'ME' ? 'me' : 'them'}" data-i="${i}">${allMe ? '' : `<b>${name(w)}${sp ? '*' : ''}</b> `}${esc(x.text)}</p>`; }).join('');
  // Your answers: how long each one was (at about 150 words a minute) and the words you used most.
  const mine = lines.filter((x, i) => (sp ? sp[i] : x.who) === 'ME').map((x) => x.text).filter((t) => t.split(/\s+/).length >= 8);
  if (!allMe && mine.length) {
    const secs = mine.map((t) => Math.round(t.split(/\s+/).length / 2.5));
    const fmt = (n) => (n >= 60 ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}` : `${n} s`);
    const fill = (S && S.fillerWords) || []; const count = {};
    for (const t of mine) for (const f of fill) { const n = (t.toLowerCase().match(new RegExp(`\\b${f.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g')) || []).length - (f === 'like' ? (t.toLowerCase().match(LIKE_WORD) || []).length : 0); if (n > 0) count[f] = (count[f] || 0) + n; }
    const top = Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([w, n]) => `${w} ${n}`).join(', ');
    const long = secs.filter((x) => x > 120).length;
    $('callLengths').innerHTML = `<b>Your answers</b> · ${mine.length} ${mine.length === 1 ? 'answer' : 'answers'} · about ${fmt(Math.round(secs.reduce((a, b) => a + b, 0) / secs.length))} each · longest ${fmt(Math.max(...secs))}${long ? ` · <span class="warnword">${long} over 2 minutes</span>` : ''}${top ? ` · filler words ${esc(top)}` : ''}`;
    $('callLengths').hidden = false;
  } else $('callLengths').hidden = true;
  $('callWho').hidden = !(allMe || sp);
  $('callWho').textContent = sp ? 'Guess again' : 'Guess who said what (free AI)';
  $('callWhoState').textContent = sp ? '* Guessed by AI. It can be wrong.' : allMe ? 'Both voices came through your mic, so the app could not tell who spoke.' : '';
}
$('callWho').addEventListener('click', async () => {
  if (!CALL) return; $('callWho').disabled = true; $('callWhoState').textContent = 'Reading the transcript...';
  const r = await api.callSpeakers(CALL.id); $('callWho').disabled = false;
  if (!r.ok) { $('callWhoState').textContent = ''; warn(r.error); return; }
  CALL.speakers = r.speakers; renderTranscript();
});
function startRename() { $('callRenameRow').hidden = false; $('callRenameInput').value = CALL?.title || ''; $('callRenameInput').focus(); $('callRenameInput').select(); }
async function saveRename() {
  if (!CALL) return; const r = await api.callRename(CALL.id, $('callRenameInput').value);
  if (!r.ok) { warn(r.error); return; } $('callRenameRow').hidden = true; showCalls(CALL.id, true); // stay on this call
}
$('callRename').addEventListener('click', startRename);
$('callBack').addEventListener('click', () => { callView(false); renderCallCards(); });
// Delete: gone from the list at once, and from this laptop when the Undo bar closes.
$('callDelete').addEventListener('click', () => {
  const id = callId; if (!id) return; const c = CALLS.find((x) => x.id === id);
  callId = ''; showCalls();
  window.Undo.offer({ text: `Deleted ${c && c.title ? `"${String(c.title).slice(0, 50)}"` : 'the call'}.`, hide: [`#callCards [data-call="${CSS.escape(id)}"]`],
    commit: async () => { const r = await api.callDelete(id); await showCalls(callId, !$('callDetailView').hidden); if (!r.ok) throw new Error(r.error); } });
});
$('callPdfBtn').addEventListener('click', async () => {
  if (!CALL) return; const b = $('callPdfBtn'); b.disabled = true; b.textContent = 'Making it...';
  const r = await api.callPdf(CALL.id); b.disabled = false; b.textContent = 'Save as PDF'; if (!r.ok) warn(r.error); else progOk(b);
});
// What the app learned from this call (Find questions and tips runs by itself after each call, or with the button).
function renderAnalysis(a) {
  $('callAnalysis').hidden = !a;
  if (!a) return;
  $('callAnalysis').innerHTML = `<b>What the app learned from this call</b>
    <p class="small">${a.learned.lines} strong lines and ${a.learned.notes} style notes went to My voice${a.learned.samples ? `, plus ${a.learned.samples} of your real answers as voice samples` : ''}. ${a.addedQuestions ? `${a.addedQuestions} questions (the ones they asked, plus likely next ones) were added to your interview, with what you said as a sample.` : ''}</p>
    ${(a.improve || []).length ? `<b>What to work on</b><ul>${a.improve.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}`;
}
// How did it go? One tap. It moves the interview along and teaches the AI what works for you.
const OUTCOME_NOTE = { next: 'Nice! The interview moved to its next round, and the app learned what worked.', rejected: "Sorry. The app will learn from this so it doesn't happen again.", offer: 'Congratulations! 🎉' };
function renderOutcome(c) {
  $('callOutcome').hidden = !c || c.mode !== 'interview-practice' || c.kind !== 'real'; // a practice call has no result
  document.querySelectorAll('#callOutcome [data-co]').forEach((b) => b.classList.toggle('on', Boolean(c) && b.dataset.co === c.outcome));
  $('callOutcomeNote').textContent = c && c.outcome ? (c.analysis ? OUTCOME_NOTE[c.outcome] : `${OUTCOME_NOTE[c.outcome]} Click Find questions and tips so the app can learn from it.`.replace('and the app learned what worked. ', '')) : '';
}
// Real interview or Practice (set by itself when the call started; tap to change)
function renderKind(c) { document.querySelectorAll('#callKind [data-kind]').forEach((b) => b.classList.toggle('on', Boolean(c) && b.dataset.kind === c.kind)); }
document.querySelectorAll('#callKind [data-kind]').forEach((b) => b.addEventListener('click', async () => {
  if (!CALL) return; const r = await api.callTag(CALL.id, b.dataset.kind); if (!r.ok) { warn(r.error); return; }
  CALL.kind = b.dataset.kind; renderKind(CALL); renderOutcome(CALL); if (CALL.kind !== 'real') $('callNextPick').hidden = true; 
  const id = CALL.id; await reloadOutcomes(); const c = CALLS.find((x) => x.id === id); // the switch can change which call holds the result
  if (c && CALL && CALL.id === id) { CALL.outcome = c.outcome; renderOutcome(CALL); }
}));
// One result can change other calls and the interview too, so read them again.
async function reloadOutcomes() { CALLS = await api.callsList(); renderCallCards(); if (window.IV) await window.IV.reload(); }
async function setCallOutcome(next, stage, quiet) {
  const was = CALL.outcome || ''; const id = CALL.id;
  const r = await api.callOutcome(CALL.id, next, stage); if (!r.ok) { warn(r.error); return; }
  // Undo (or Ctrl+Z) puts the earlier choice back.
  if (!quiet && window.Undo) window.Undo.offer({ text: next ? `Marked as ${OUTCOME_WORD[next] || next}.` : 'Took the choice back.',
    undo: async () => { // 'undo' puts back the round, the next stage, the date and every call it touched
      if (CALL && CALL.id === id) { await setCallOutcome(was, 'undo', true); return; }
      const u = await api.callOutcome(id, was, 'undo'); if (!u.ok) warn(u.error); await reloadOutcomes();
    } });
  $('callNextPick').hidden = true; if (CALL && CALL.id === id) { CALL.outcome = r.outcome; renderOutcome(CALL); } await reloadOutcomes();
  if (quiet) return; // undone: no celebration
  if (next === 'next') { const st = await api.iv.state(); const iv = st.interviews.find((x) => x.id === CALL.ivId); window.celebrate({ title: 'Congratulations!', text: iv ? `You made it to the ${st.stages[iv.stage] || 'next round'} at ${iv.company}. All that prep paid off!` : 'You made it to the next round. All that prep paid off!' }); }
  if (next === 'offer') window.celebrate({ title: 'You got the job!', text: 'Congratulations! You earned every bit of this.' });
}
document.querySelectorAll('#callOutcome [data-co]').forEach((b) => b.addEventListener('click', async () => {
  if (!CALL) return; const next = CALL.outcome === b.dataset.co ? '' : b.dataset.co; // tap again to undo
  if (next !== 'next') { await setCallOutcome(next); return; }
  // Moved on: pick the next round (the final round is first, since it's the most common next step after a screen)
  const st = await api.iv.state(); const iv = st.interviews.find((x) => x.id === CALL.ivId);
  if (!iv) { setCallOutcome('next'); return; }
  const keys = Object.keys(st.stages); const order = ['final', ...keys.filter((k) => k !== 'final')].filter((k) => k !== iv.stage); // never the round you just did
  $('callNextStage').innerHTML = order.map((k) => `<option value="${k}">${esc(st.stages[k])}</option>`).join('');
  $('callNextPick').hidden = false;
}));
$('callNextGo').addEventListener('click', () => setCallOutcome('next', $('callNextStage').value));
// Past interviews: one row per interview, with its rounds, its calls and how it ended.
const PAST_WORD = { offer: 'Offer 🎉', rejected: "Didn't get it", open: 'Waiting to hear', done: 'No result yet' };
async function showPast() {
  const [rows, st] = await Promise.all([api.callsPast(), api.iv.state()]);
  const n = (k) => rows.filter((r) => k.includes(r.result)).length;
  const stat = (num, label, cls = '') => `<div class="paststat ${cls}"><b>${num}</b><span>${label}</span></div>`;
  $('pastStats').innerHTML = stat(rows.length, rows.length === 1 ? 'interview' : 'interviews') + stat(n(['offer']), n(['offer']) === 1 ? 'offer' : 'offers', 'offer') + stat(n(['rejected']), "didn't get it") + stat(n(['open', 'done']), 'no result yet');
  $('pastStats').hidden = !rows.length;
  const day = (t) => (t ? new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : 'No date');
  const path = (r) => r.rounds.map((x) => `<span class="rstep ${x.outcome}">${esc(window.shortStage(x.stage, st.stages))} ${x.outcome === 'rejected' ? '✗' : '✓'}</span>`)
    .concat(r.result === 'open' && r.stage ? [`<span class="rstep now">${esc(window.shortStage(r.stage, st.stages))}</span>`] : []).join('<span class="rarrow" aria-hidden="true">→</span>') || (r.movedOn ? resultBadge('next', 'Moved on') : '<span class="muted small">No rounds marked</span>');
  $('pastRows').innerHTML = rows.length ? `<table class="pasttable"><thead><tr><th>Interview</th><th>Rounds</th><th>Last date</th><th>Call reports</th><th>Result</th></tr></thead><tbody>${rows.map((r) => `<tr>
      <td class="pname">${r.ivId ? `<button type="button" class="linkbtn" data-past-iv="${esc(r.ivId)}" title="Open this interview">${esc(shortCompany(r.company))}</button>` : `<b>${esc(r.company)}</b>`}${r.role ? `<span class="muted small">${esc(r.role)}</span>` : ''}</td>
      <td><div class="pathrow">${path(r)}</div></td>
      <td class="pdate">${day(r.at)}</td>
      <td>${r.calls.length ? r.calls.map((c) => `<button type="button" class="linkbtn small" data-past-call="${esc(c.id)}" title="${esc(c.title)}">${esc(new Date(c.startedAt).toLocaleDateString([], { month: 'short', day: 'numeric' }))} report</button>`).join('') : '<span class="muted small">None</span>'}</td>
      <td>${resultBadge(r.result, PAST_WORD[r.result])}${['open', 'done'].includes(r.result) && r.ivId ? `<button type="button" class="linkbtn small addres" data-past-iv="${esc(r.ivId)}">Add the result</button>` : ''}</td></tr>`).join('')}</tbody></table>`
    : '<div class="nothing"><p class="muted">No past interviews yet. After a real interview, it shows here with how it went.</p><button type="button" class="ghost" id="noPastGo">Add your first interview</button></div>';
  $('noPastGo')?.addEventListener('click', () => { showTab('home'); $('homeNewIv').click(); });
  $('pastRows').querySelectorAll('[data-past-iv]').forEach((b) => b.addEventListener('click', async () => { await api.iv.setActive(b.dataset.pastIv); if (window.IV) await window.IV.reload(b.dataset.pastIv); showTab('questions'); }));
  $('pastRows').querySelectorAll('[data-past-call]').forEach((b) => b.addEventListener('click', async () => { callId = b.dataset.pastCall; reportLoading = true; showTab('report'); reportLoading = false; await showCalls(callId, true); }));
}
$('callAnalyzeBtn').addEventListener('click', async () => {
  if (!CALL) return; const b = $('callAnalyzeBtn'); b.disabled = true; b.textContent = 'Analyzing...';
  const r = await api.callAnalyze(CALL.id); b.disabled = false; b.textContent = 'Find questions and tips';
  if (!r.ok) { warn(r.error); return; } progOk(b); renderAnalysis(r); CALL.analysis = r; renderOutcome(CALL); window.IV && window.IV.reload();
});
api.onCallAnalyzed((d) => { if (CALL && d.file && d.file.endsWith(CALL.id)) renderAnalysis(d); window.IV && window.IV.reload(); });
$('callRenameSave').addEventListener('click', saveRename);
$('callRenameCancel').addEventListener('click', () => { $('callRenameRow').hidden = true; });
$('callRenameInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') saveRename(); if (e.key === 'Escape') $('callRenameRow').hidden = true; });
$('callSearch').addEventListener('input', renderCallCards);
$('callFilterBtn').addEventListener('click', () => { $('callFilters').hidden = !$('callFilters').hidden; });
['fReal', 'fPractice', 'fWords', 'fFrom', 'fTo'].forEach((id) => $(id).addEventListener('input', renderCallCards));
$('fClear').addEventListener('click', () => { $('fReal').checked = true; $('fPractice').checked = true; $('fWords').value = ''; $('fFrom').value = ''; $('fTo').value = ''; renderCallCards(); });
['brandHome', 'brandName'].forEach((id) => $(id).addEventListener('click', () => showTab('home')));
api.onReport((r) => {
  if (r.loading) {
    // A brand-new call: don't show the last call's name, buttons or transcript while its report is written.
    reportLoading = true; showTab('report'); CALL = null; callView(true);
    $('callTitle').textContent = 'New call'; $('callMeta').textContent = ''; $('report').textContent = 'Writing your report...';
    ['callRename', 'callRenameRow', 'callPdfBtn', 'callAnalyzeBtn', 'callTranscriptBox', 'callAnalysis', 'callLengths', 'callKindRow', 'callOutcome', 'callNextPick'].forEach((x) => { $(x).hidden = true; });
    return;
  }
  reportLoading = false; showTab('report'); showCalls(r.file ? r.file.split(/[\\/]/).pop() : '', true);
});

api.onSettings((s) => { fill(s); refreshHome(); });
// Load the list of AIs first, so the model menus have their options before settings fill them in.
let CATALOG = {}; let PRACTICED = 0;
function buildModelMenus(catalog) {
  CATALOG = catalog;
  for (const sel of document.querySelectorAll('.modelpick')) {
    const keep = sel.id === 'backupModel' ? '<option value="">None</option>' : '';
    sel.innerHTML = keep + Object.entries(catalog).map(([, c]) => `<optgroup label="${esc(c.name)}">${c.models.map((m) => `<option value="${esc(m)}">${esc((c.labels && c.labels[m]) || m)}</option>`).join('')}</optgroup>`).join('');
  }
  if (S) { fill(S); renderArenaPicks(); }
}
api.aiCatalog().then(({ catalog, version }) => {
  buildModelMenus(catalog); $('version').textContent = `Version ${version}`;
  return api.getSettings();
}).then((s) => { fill(s); modelState(); refreshKeys(); renderArenaPicks(); renderBoard(); });

// ---------- library and prep packs ----------
let CAT = { chats: [], notes: [], folders: [], packs: [], activePack: '' };
let checked = new Set();

function allItems() {
  return [
    ...CAT.folders.map((f) => ({ ...f, kind: f.kind === 'claude-code' ? 'Claude Code' : 'Folder' })),
    ...CAT.notes.map((n) => ({ ...n, kind: 'Memory' })),
    ...CAT.chats.map((c) => ({ ...c, kind: 'Chat' })),
  ];
}

function showCatalog(cat) {
  CAT = cat;
  $('libSummary').textContent = cat.chats.length || cat.notes.length || cat.folders.length
    ? `${cat.chats.length} chats, ${cat.notes.length} project and memory notes, ${cat.folders.length} folders` : 'Nothing imported yet';
  $('libFolders').innerHTML = cat.folders.map((f) => `<div class="row small"><span>${esc(f.title)}</span><button class="ghost" data-folder="${esc(f.title)}">Remove</button></div>`).join('');
  $('libFolders').querySelectorAll('[data-folder]').forEach((b) => b.addEventListener('click', async () => showCatalog(await api.lib.removeFolder(b.dataset.folder))));
  const opts = cat.packs.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
  // Topics with the same name get a number, so "spacex" saved twice doesn't look like one choice.
  const seen = {}; const named = cat.packs.map((p) => { seen[p.name] = (seen[p.name] || 0) + 1; return { ...p, shown: seen[p.name] > 1 ? `${p.name} (${seen[p.name]})` : p.name }; });
  $('activePack').innerHTML = `<option value="">All my chats (best for most calls)</option>${named.map((p) => `<option value="${esc(p.id)}">Only the topic ${esc(p.shown)}</option>`).join('')}`;
  $('activePack').value = cat.activePack || '';
  $('activePack').closest('label').hidden = !named.length; $('packNote').hidden = !named.length;
  const act = named.find((p) => p.id === cat.activePack);
  $('packNote').textContent = act ? `Only the chats in your "${act.shown}" topic are searched during calls. Topics are made on My facts, Claude chats.` : 'Live answers search all your imported Claude chats. You can narrow it to one topic here.';
  const pick = $('packPick').value;
  $('packPick').innerHTML = `<option value="">New topic</option>${opts}`;
  $('packPick').value = cat.packs.some((p) => p.id === pick) ? pick : '';
  renderItems();
}

function renderItems() {
  const f = $('packFilter').value.toLowerCase().trim();
  const items = allItems().filter((i) => !f || i.title.toLowerCase().includes(f));
  $('packItems').innerHTML = items.slice(0, 400).map((i) => `<label><input type="checkbox" data-id="${esc(i.id)}" ${checked.has(i.id) ? 'checked' : ''}><span class="kind">${esc(i.kind)}</span><span>${esc(i.title)}</span><span class="date">${esc(i.date || '')}</span></label>`).join('')
    || '<p class="muted">Nothing yet. Import your Claude chats or add a folder.</p>';
  $('packItems').querySelectorAll('input').forEach((c) => c.addEventListener('change', () => { c.checked ? checked.add(c.dataset.id) : checked.delete(c.dataset.id); countChecked(); }));
  countChecked();
}
function countChecked() { $('packCount').textContent = `${checked.size} selected`; }

$('packFilter').addEventListener('input', renderItems);
$('checkShown').addEventListener('click', () => { $('packItems').querySelectorAll('input').forEach((c) => checked.add(c.dataset.id)); renderItems(); });
$('uncheckAll').addEventListener('click', () => { checked = new Set(); renderItems(); });
$('packPick').addEventListener('change', () => {
  const p = CAT.packs.find((x) => x.id === $('packPick').value);
  $('packName').value = p ? p.name : ''; checked = new Set(p ? p.items : []); renderItems();
});
$('savePack').addEventListener('click', async () => {
  const name = $('packName').value.trim(); if (!name) { $('packName').focus(); return; }
  const id = $('packPick').value || `pack-${Date.now()}`;
  const cat = await api.lib.savePack({ id, name, items: [...checked] });
  $('packPick').value = id; showCatalog(cat);
});
$('deletePack').addEventListener('click', () => {
  const id = $('packPick').value; if (!id) return;
  const name = $('packPick').selectedOptions[0] ? $('packPick').selectedOptions[0].textContent : 'the topic';
  const go = async () => { showCatalog(await api.lib.deletePack(id)); };
  // Gone from the lists now, deleted for real when the Undo toast goes away.
  $('packPick').value = ''; checked = new Set(); $('packName').value = ''; renderItems();
  if (window.Undo) window.Undo.offer({ text: `Deleted the topic ${name}.`, hide: [`#packPick option[value="${CSS.escape(id)}"]`, `#activePack option[value="${CSS.escape(id)}"]`], commit: go });
  else go();
});
$('activePack').addEventListener('change', async () => showCatalog(await api.lib.setActive($('activePack').value)));

async function importChats(kind) {
  $('importMsg').textContent = 'Reading your export. Big exports can take a minute...';
  const btn = $(kind === 'folder' ? 'importFolder' : 'importExport');
  const r = window.Progress ? await window.Progress.run(btn, api.lib.importExport(kind)) : await api.lib.importExport(kind);
  $('importMsg').textContent = r.canceled ? '' : r.ok ? `Done. You now have ${r.chats} chats in your library.` : '';
  if (r.ok === false) warn(r.error);
  showCatalog(await api.lib.catalog()); refreshHome();
}
$('importExport').addEventListener('click', () => importChats('files'));
$('importFolder').addEventListener('click', () => importChats('folder'));
$('addClaudeCode').addEventListener('click', async () => { const r = await api.lib.addFolder('claude-code'); if (r.ok === false) warn(r.error); showCatalog(await api.lib.catalog()); });
$('addFolder').addEventListener('click', async () => { await api.lib.addFolder('folder'); showCatalog(await api.lib.catalog()); });

let qTimer = null;
$('libQuery').addEventListener('input', () => {
  clearTimeout(qTimer);
  qTimer = setTimeout(async () => {
    const r = await api.lib.test($('libQuery').value);
    $('libHits').innerHTML = r.hits.length
      ? `<p class="muted small">Found in ${r.ms} ms, searching ${r.pieces} pieces in the active pack.</p>${r.hits.map((h) => `<div class="hit"><b>${esc(h.title)}</b>${esc(h.text.slice(0, 500))}${h.text.length > 500 ? '...' : ''}</div>`).join('')}`
      : 'No matches in the active pack.';
  }, 250);
});

api.lib.catalog().then(showCatalog);

// ---------- free speech model ----------
var MODEL = { ready: true, busy: false, failed: false, pct: 0 }; // var: Home may read it before this line runs
async function modelState() {
  const m = await api.modelStatus(); const was = MODEL.ready; MODEL.ready = m.ready; if (m.ready) MODEL.failed = false; const fresh = !MODEL.known; MODEL.known = true; if (was !== m.ready) refreshHome(); if (fresh && S && keysLoaded) refreshKeys();
  $('modelState').textContent = m.ready ? 'Installed. Speech-to-text can run free on this laptop.' : `Not installed (one-time ${m.sizeMB} MB download).`;
  $('dlModel').hidden = m.ready; $('dlModel').textContent = S && S.sttEngine === 'local' ? 'Download free speech model' : 'Use the free one';
  $('modelState').hidden = false;
}
async function getModel() { // also used by the setup guide and Home
  if (MODEL.busy) return { ok: false, error: 'It is already downloading.' };
  MODEL.busy = true; MODEL.failed = false; MODEL.pct = 0; $('dlModel').disabled = true;
  if (S && S.sttEngine !== 'local') await save({ sttEngine: 'local' });
  refreshHome();
  if (warnMsg.startsWith('The speech download')) warn('');
  refreshKeys(); // the message bar says it is getting ready
  const r = await api.downloadModel();
  MODEL.busy = false; MODEL.failed = !r.ok; $('dlModel').disabled = false; await modelState(); refreshHome(); window.Guide?.refresh();
  if (!r.ok) { await refreshKeys(); r.error = 'Check your internet and try again.'; warn('The speech download stopped. Check your internet, then try again in Settings, Calls and audio.', 'settings', page === 'settings'); }
  else { await refreshKeys(); if (hearNote()) $('ivLive').textContent = '✓ Ready. Click Start answering.'; } // an old message about it goes away
  return r;
}
$('dlModel').addEventListener('click', getModel);
modelState();

// ---------- my facts ----------

$('draftFacts').addEventListener('click', async () => {
  if ($('factSheet').value.trim() && !confirm('Replace what is in the box with a new draft?')) return;
  $('draftFacts').disabled = true; $('factsState').textContent = 'Reading your library. This takes about 30 to 60 seconds...';
  const r = await api.draftFacts();
  $('draftFacts').disabled = false;
  if (!r.ok) { $('factsState').textContent = ''; warn(r.error); return; }
  progOk($('draftFacts')); $('factSheet').value = r.text; SB.facts.update();
  $('factsState').textContent = 'Draft ready. Check every number.';
});

// ---------- my voice ----------
// Record (My voice) and Start answering (Practice): the speech service and the mic start at the same time.
// True when listening. Shows the problem and cleans up when either one fails.
const hearNote = () => !canHear() || /^(Getting ready to hear|✓ Ready)/.test($('ivLive').textContent) ? $('ivRec').textContent === 'Start answering' && !MODEL.failed : false; // Practice shows the download only while nothing else is going on
async function startMic(meter, label) {
  if (inCall || starting) { warn('End the call before recording a sample.'); return false; }
  if (!canHear() && MODEL.known) {
    if (MODEL.busy) warn(`Almost ready. The speech download is at ${MODEL.pct || 0}%. Keep Kindprep open and try again soon.`); else warn("Kindprep can't hear you yet. Get the free download. It is 310 MB, one time. Or type your answer.", 'download');
    return false;
  }
  const t0 = performance.now();
  const capP = Capture.start(meter, { micOnly: true, label }).then((ok) => ({ ok }), (e) => ({ ok: false, error: e }));
  const r = await api.voiceStart();
  if (!r.ok) { Capture.stop(); await capP; Capture.stop(); warn(r.error); return false; }
  const c = await capP;
  if (!c.ok) { Capture.stop(); await api.voiceStop(); if (c.error) warn(`Could not use the mic: ${c.error.message}`); return false; }
  api.perf(`${label}.live`, { ms: performance.now() - t0, at: Date.now() });
  return true;
}
window.startMic = startMic;
let recording = false;
function showSamples(list) {
  $('vList').innerHTML = list.length ? list.map((x, i) => `<div class="tip"><b>${esc(x.q)}</b><br>${esc(x.a)}<div class="row sampleact"><button class="linkbtn small" data-del="${i}" data-hold="Hold to delete" title="Press and hold to delete">Delete</button></div></div>`).join('') : 'None yet.';
  $('vList').querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => removeFromList('voiceSamples', Number(b.dataset.del), 'Deleted the sample.')));
}
let vStarting = false;
$('vRec').addEventListener('click', async () => {
  if (vStarting) return; // a second click while the mic is still starting
  if (!recording) {
    vStarting = true; $('vRec').textContent = 'Starting your mic...';
    try {
      if (!(await startMic((sp, lv) => $('lvMe').style.setProperty('--lv', `${Math.min(100, lv * 300)}%`), 'voice'))) { $('vRec').textContent = 'Start recording'; return; }
    } finally { vStarting = false; }
    recording = true; $('vText').value = ''; $('vRec').textContent = 'Stop recording'; $('vState').textContent = 'Listening. Answer like you would in a real interview.';
  } else {
    Capture.stop(); recording = false; $('vRec').textContent = 'Start recording'; $('vState').textContent = 'Finishing...';
    const r = await api.voiceStop();
    $('vText').value = r.text || $('vText').value; vHeard = $('vText').value; vSaveState(); $('vState').textContent = 'Fix any misheard words, then Save.';
  }
});
let vHeard = ''; // what speech-to-text wrote, before her fixes (for "Add SolarXite to My words?")
api.onVoice((v) => { if (recording) { $('vText').value = v.text; vHeard = v.text || ''; vSaveState(); } });
// Save this sample: only when there is something to save.
function vSaveState() { $('vSave').disabled = !$('vText').value.trim(); }
$('vText').addEventListener('input', vSaveState);
$('vSave').addEventListener('click', () => {
  const a = $('vText').value.trim(); if (!a) return;
  const q = $('vqCustom').value.trim() || $('vq').value;
  save({ voiceSamples: [...(S.voiceSamples || []), { q, a }] });
  if (vHeard) offerMyWords(vHeard, a); vHeard = '';
  $('vText').value = ''; vSaveState(); $('vqCustom').value = ''; $('vState').textContent = 'Saved. Record another, or you are done.'; flashSaved($('vSave'));
});

// ---------- Ask your calls (Call reports) ----------
// Her calls are searched on this laptop (in the library helper). Only the best few snippets go to her AI.
// Each answer links to the calls and the spot: the call opens with that line highlighted.
let ASK = null;
const shortDate = (t) => { const d = new Date(t); return Number.isNaN(+d) ? '' : d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }); };
const callTitleOf = (h) => (CALLS.find((c) => c.id === h.id) || {}).title || h.title || 'Call';
async function askCalls() {
  const q = $('askCallsInput').value.trim();
  if (!q) { $('askCallsInput').focus(); return; }
  const out = $('askCallsOut'); const btn = $('askCallsGo');
  out.hidden = false; out.innerHTML = '<p class="muted small">Searching your calls...</p>'; btn.disabled = true;
  if (!CALLS.length) { try { CALLS = await api.callsList(); } catch { /* fine */ } }
  let r; try { r = await api.callAsk(q); } catch (e) { r = { ok: false, error: e.message }; } finally { btn.disabled = false; }
  ASK = r; if (r && r.ok) progOk(btn);
  if (!r || !r.ok) { out.innerHTML = `<p class="small">${esc((r && r.error) || 'Something went wrong. Try again.')}</p>`; return; }
  if (r.noMatch) { out.innerHTML = `<p class="small">${CALLS.length ? 'Nothing in your saved calls matches that. Try other words, like the company name or a topic.' : 'No calls yet. Your calls show here after they end.'}</p>`; return; }
  const cite = (txt) => esc(txt).replace(/\[(\d{1,2})\]/g, (m, n) => (r.hits[n - 1] ? `<button type="button" class="cite" data-hit="${n - 1}" title="Open ${esc(callTitleOf(r.hits[n - 1]))} at this spot">${n}</button>` : m));
  const lead = r.answer ? `<p class="askanswer">${cite(r.answer)}</p>${r.model ? `<p class="muted small">Answered by ${esc(r.model)} from ${r.hits.length} snippet${r.hits.length === 1 ? '' : 's'}.</p>` : ''}`
    : r.noKey ? '<p class="small">Add a free AI key (Groq or Gemini) in Settings for a short answer. Here are the best matches.</p>'
      : `<p class="small">${esc(r.aiError || 'Your AI could not answer right now.')} Here are the best matches.</p>`;
  out.innerHTML = `${lead}<ol class="askhits">${r.hits.map((h, i) => `<li><button type="button" class="askhit" data-hit="${i}"><span class="n">${i + 1}</span><span class="askbody"><b>${esc(callTitleOf(h))}</b> <span class="muted small">${esc(shortDate(h.startedAt))}${h.turn < 0 ? ' · report' : ''}</span><span class="askquote">${esc(h.quote)}</span></span></button></li>`).join('')}</ol>`;
  out.querySelectorAll('[data-hit]').forEach((b) => b.addEventListener('click', () => { const h = r.hits[Number(b.dataset.hit)]; if (h) openCallAt(h.id, h.turn); }));
}
// Open a call with one line of its transcript highlighted (from Ask your calls).
async function openCallAt(id, turn) {
  callId = id; callView(true); await showCall(id);
  if (!CALL) return;
  if (turn >= 0) {
    $('callTranscriptBox').open = true;
    const el = $('callTranscript').querySelector(`[data-i="${turn}"]`);
    if (el) { $('callTranscript').querySelectorAll('.hl').forEach((x) => x.classList.remove('hl')); el.classList.add('hl'); el.scrollIntoView({ block: 'center' }); el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }); }
  } else $('report').scrollIntoView({ block: 'start' });
}
window.openCallAt = openCallAt;
$('askCallsForm').addEventListener('submit', (e) => { e.preventDefault(); askCalls(); });

// ---------- My words (Settings, Calls and audio) ----------
// Her names and terms: Deepgram hears them right, misheard ones in questions still match, and the AI spells them right.
const wordKey = (w) => String(w).trim().toLowerCase();
function renderMyWords(list) {
  const box = $('myWordsList');
  const key = JSON.stringify(list); if (box.dataset.key === key) return; box.dataset.key = key;
  box.innerHTML = list.length ? list.map((w) => `<span class="wordchip">${esc(w)}<button type="button" class="wordx" data-word="${esc(w)}" aria-label="Remove ${esc(w)}" title="Remove">×</button></span>`).join('')
    : '<span class="muted small">None yet. Add names and project words, like a project, a tool or a professor.</span>';
  box.querySelectorAll('[data-word]').forEach((b) => b.addEventListener('click', () => { const k = wordKey(b.dataset.word); const old = String(S.keyterms || '').split(/[,\n]/).map((w) => w.trim()).filter(Boolean);
    save({ myWords: (S.myWords || []).filter((x) => wordKey(x) !== k), ...(old.some((w) => wordKey(w) === k) ? { keyterms: old.filter((w) => wordKey(w) !== k).join(', ') } : {}) }); })); // also from the older list, or it would come back
}
function addMyWords(words) {
  const cur = [...(S.myWords || [])];
  for (const w of words) {
    const t = String(w).replace(/\s+/g, ' ').trim().slice(0, 40);
    if (t.length >= 2 && !cur.some((x) => wordKey(x) === wordKey(t))) cur.push(t);
  }
  return save({ myWords: cur.slice(0, 100) });
}
$('keytermsMove').addEventListener('click', async () => {
  const words = $('keyterms').value.split(/[,\n]/).map((w) => w.trim()).filter(Boolean);
  if (words.length) await addMyWords(words);
  $('keyterms').value = ''; await save({ keyterms: '' });
});
$('myWordsAdd').addEventListener('click', () => { const v = $('myWordsNew').value; if (!v.trim()) { $('myWordsNew').focus(); return; } addMyWords(v.split(',')).then(() => flashSaved($('myWordsAdd'))); $('myWordsNew').value = ''; $('myWordsNew').focus(); });
$('myWordsNew').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('myWordsAdd').click(); } });
// "Add SolarXite to My words?" after she fixes a misheard word (a saved answer, or a sample's transcript).
const wordsSkipped = new Set(); let offerTimer = null;
function offerMyWords(before, after) {
  if (!window.WordFix || !S) return [];
  const words = WordFix.suggestWords(before, after, S.myWords || []).filter((w) => !wordsSkipped.has(wordKey(w)));
  if (!words.length) return [];
  const box = $('wordOffer'); const list = words.map((w) => `<b>${esc(w)}</b>`).join(' and ');
  box.innerHTML = `<span>Add ${list} to My words? It helps the app hear ${words.length > 1 ? 'them' : 'it'} right.</span><button type="button" class="primary small" id="wordOfferAdd">Add</button><button type="button" class="ghost small" id="wordOfferNo">No thanks</button>`;
  box.hidden = false; clearTimeout(offerTimer);
  const close = () => { box.hidden = true; clearTimeout(offerTimer); };
  $('wordOfferAdd').addEventListener('click', () => { addMyWords(words); close(); });
  $('wordOfferNo').addEventListener('click', () => { words.forEach((w) => wordsSkipped.add(wordKey(w))); close(); });
  offerTimer = setTimeout(close, 15000);
  return words;
}
window.offerMyWords = offerMyWords;

// ---------- Check my setup (Live call page, and the Start call picker) ----------
// About 3 seconds: mic level (say a few words), their audio (nothing is played; it checks the capture works),
// Deepgram, the AI key, Right Ctrl and the captions (main.js). Mic and screen capture are always turned off after.
// 1.0.7: the check hears the mic as it is (no clean-up), so a quiet room still shows a tiny hiss and a muted mic shows none.
const PF_MIC = { audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 1 } } };
const PF_SYS = { video: { width: { max: 320 }, height: { max: 180 }, frameRate: { max: 1 } }, audio: true };
const PF_MS = 2600;
const PF_MIC_MS = 6000; // the mic check listens up to this long, and stops as soon as she is heard
let pfRunning = false;
function renderPf(items) {
  $('pfList').hidden = false;
  $('pfList').innerHTML = items.map((x) => `<li class="pf" data-state="${esc(x.state)}" data-pf="${esc(x.id)}"><span class="pfi" aria-hidden="true">${x.state === 'ok' ? '<svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7"/></svg>' : x.state === 'warn' ? '!' : ''}</span>
    <span class="pft"><b>${esc(x.title)}</b><span class="pftext">${esc(x.text)}</span>${x.fix ? `<span class="pffix">${esc(x.fix)}</span>` : ''}</span>
    <span class="sr">${x.state === 'ok' ? 'Works' : x.state === 'warn' ? 'Needs a look' : 'Checking'}</span></li>`).join('');
}
// The loudest moment in `ms` (0 to 1). onLevel(level) while it listens.
// 1.0.7: stops early once `enough` is reached (she spoke), and says whether any sound at all came in (a muted or
// wrong mic sends exact zeros; a working mic in a quiet room still has a tiny hiss).
async function pfLevel(stream, ms, onLevel, { enough = Infinity, minMs = 0 } = {}) {
  const ctx = new AudioContext(); let peak = 0; let any = false; const t0 = performance.now();
  try {
    const src = ctx.createMediaStreamSource(stream); const an = ctx.createAnalyser(); an.fftSize = 1024; src.connect(an);
    const buf = new Float32Array(an.fftSize); const end = t0 + ms;
    try { await ctx.resume(); } catch { /* fine */ }
    while (performance.now() < end) {
      an.getFloatTimeDomainData(buf); let sum = 0; for (let i = 0; i < buf.length; i++) { sum += buf[i] * buf[i]; if (buf[i] !== 0) any = true; }
      const rms = Math.sqrt(sum / buf.length); if (rms > peak) peak = rms; onLevel?.(rms);
      if (peak >= enough && performance.now() - t0 >= minMs) break;
      await new Promise((r) => setTimeout(r, 100));
    }
  } finally { try { await ctx.close(); } catch { /* fine */ } }
  pfLevel.any = any;
  return peak;
}
async function runPreflight() {
  if (pfRunning) return;
  if (inCall || starting) { warn('End the call first, then check your setup.'); return; }
  if (Capture.streams.length || recording) { warn('Stop the recording first, then check your setup.'); return; }
  pfRunning = true; $('pfRun').disabled = true; $('pfRun').textContent = 'Checking...';
  const t0 = performance.now(); const opened = [];
  const waiting = (id, title) => ({ id, state: 'wait', title, text: 'Checking...' });
  const shown = { mic: waiting('mic', 'Your mic'), system: waiting('system', 'Their audio'), speech: waiting('speech', 'Speech-to-text'), ai: waiting('ai', 'AI answers'), key: waiting('key', 'Answer key'), captions: waiting('captions', 'Captions') };
  const paint = () => renderPf(Object.values(shown));
  $('pfState').textContent = 'Say a few words now, like "testing, one, two, three".'; paint();
  const perf = { };
  const mic = (async () => {
    const m0 = performance.now(); let stream;
    try { stream = await navigator.mediaDevices.getUserMedia(PF_MIC); opened.push(stream); } catch (e) {
      perf.mic = 'fail'; shown.mic = { id: 'mic', state: 'warn', title: 'Your mic', text: 'Kindprep can\'t use your mic.', fix: 'Allow mic access in Windows Settings, Privacy, Microphone. Then try again.' }; paint(); return;
    }
    perf.micOpenMs = Math.round(performance.now() - m0);
    let lastPaint = 0;
    // 1.0.7: up to 6 s (2.6 s was often over before she started talking), and done as soon as she is heard clearly.
    const peak = await pfLevel(stream, PF_MIC_MS, (lv) => { const now = performance.now(); if (now - lastPaint > 250) { lastPaint = now; shown.mic.text = `Listening... level ${Math.min(100, Math.round(lv * 400))}%`; paint(); } }, { enough: 0.02, minMs: 600 });
    const any = pfLevel.any;
    stream.getTracks().forEach((t) => t.stop());
    perf.micLevel = Math.round(peak * 10000) / 10000; perf.micAny = any;
    const label = stream.getAudioTracks()[0]?.label || '';
    // A Bluetooth headset mic: while any app uses it, Windows switches the headset to phone-quality sound (both ways).
    const bt = /hands-?free|bluetooth|airpods|buds|\bbt\b/i.test(label); perf.micBt = bt;
    const btFix = bt ? 'This is a Bluetooth headset mic. While any app uses it, Windows plays all sound on the headset at phone quality, so the call can sound worse. For the best sound, use your laptop mic (pick it in Windows sound settings and in Teams or Zoom), or a wired headset.' : '';
    shown.mic = peak >= 0.01 ? { id: 'mic', state: 'ok', title: 'Your mic', text: `Heard you clearly${label ? ` (${label.slice(0, 40)})` : ''}.`, fix: btFix }
      : peak >= 0.003 ? { id: 'mic', state: 'warn', title: 'Your mic', text: 'Your mic is quiet.', fix: 'Move closer, or turn the mic up in Windows sound settings.' }
        : any ? { id: 'mic', state: 'warn', title: 'Your mic', text: `Your mic works${label ? ` (${label.slice(0, 40)})` : ''}, but Kindprep didn't hear you talk.`, fix: 'Click Check again and say a few words right away.' }
          : { id: 'mic', state: 'warn', title: 'Your mic', text: 'No sound at all from your mic.', fix: 'Check it is not muted, and that the right mic is picked in Windows sound settings.' };
    perf.mic = shown.mic.state; paint();
  })();
  const system = (async () => {
    let stream;
    try { stream = await navigator.mediaDevices.getDisplayMedia(PF_SYS); opened.push(stream); } catch (e) {
      perf.system = 'fail'; shown.system = { id: 'system', state: 'warn', title: 'Their audio', text: 'Can\'t capture their side of the call.', fix: 'Windows 10 or newer is needed. Restart Kindprep if it keeps happening.' }; paint(); return;
    }
    stream.getVideoTracks().forEach((t) => t.stop());
    const audio = stream.getAudioTracks();
    if (!audio.length) { stream.getTracks().forEach((t) => t.stop()); perf.system = 'none'; shown.system = { id: 'system', state: 'warn', title: 'Their audio', text: 'No system audio came through.', fix: 'Windows 10 or newer is needed for their side of the call.' }; paint(); return; }
    const peak = await pfLevel(new MediaStream(audio), PF_MS - 400);
    stream.getTracks().forEach((t) => t.stop());
    perf.system = 'ok'; perf.sysLevel = Math.round(peak * 1000) / 1000;
    shown.system = { id: 'system', state: 'ok', title: 'Their audio', text: peak >= 0.003 ? 'Works. Sound is playing and the app hears it.' : 'Ready. Nothing is playing now, so there is no level to show.' }; paint();
  })();
  // Screen help, when it's on: can the AI see a screenshot, and which key works during the call.
  let scr = Promise.resolve();
  if (S && S.screenHelp) {
    shown.screen = waiting('screen', 'Screen help');
    scr = Promise.all([api.vision.canSee(), api.vision.keyFree ? api.vision.keyFree().catch(() => null) : null]).then(([c, kf]) => {
      // Another app (Teams, a game bar) may already use the key; then only the button works.
      const key = (!S.screenAccelerator ? '' : kf && kf.free === false ? ` Another app already uses ${S.screenAccelerator}, so use the button, or pick a new key in Settings, Screen help.` : ` The key ${S.screenAccelerator} works after you click Start call.`)
        + (kf && kf.panic && kf.panicFree === false ? ` Another app already uses ${kf.panic} (the Stop and hide key). Pick a new Stop key in Settings before the call.` : '');
      shown.screen = c && c.fast ? { id: 'screen', state: 'ok', title: 'Screen help', text: `Ready. Your AI can read screenshots.${key}` }
        : { id: 'screen', state: 'warn', title: 'Screen help', text: c && c.any ? 'Codex is too slow for Screen help.' : 'No AI key can read screenshots.', fix: 'Add a Claude, Gemini or ChatGPT (OpenAI) API key in Settings, Keys.' };
      paint();
    }, () => { shown.screen = { id: 'screen', state: 'warn', title: 'Screen help', text: 'Could not check this.' }; paint(); });
  }
  const main = api.preflight().then((r) => {
    if (r && r.ok) for (const x of r.items) shown[x.id] = x;
    else for (const id of ['speech', 'ai', 'key', 'captions']) shown[id] = { ...shown[id], state: 'warn', text: (r && r.error) || 'Could not check this.' };
    paint();
  }, () => {});
  try { await Promise.all([mic, system, main, scr]); } finally {
    for (const st of opened) st.getTracks().forEach((t) => t.stop()); // never leave the mic or the screen capture on
    pfRunning = false; $('pfRun').disabled = false; $('pfRun').textContent = 'Check again';
  }
  const items = Object.values(shown); const bad = items.filter((x) => x.state !== 'ok').length;
  $('pfState').textContent = bad ? `${bad} thing${bad === 1 ? '' : 's'} to look at. Each one has a fix below.` : 'All set. You are ready for your call.';
  api.perf('preflight.audio', { ms: Math.round(performance.now() - t0), ...perf, bad });
}
window.runPreflight = runPreflight;
$('pfRun').addEventListener('click', runPreflight);
// The small "Check my setup" link in the Start call picker: closes it (the mic it opened turns off) and runs the check.
for (const [btn, dlg] of [['consentCheck', 'consent'], ['callPickCheck', 'callPickDlg']]) {
  $(btn).addEventListener('click', () => { $(dlg).close(); showTab('live'); $('liveMore').open = true; $('pfCard').scrollIntoView({ block: 'start' }); setTimeout(runPreflight, 150); });
}

// ---------- home: what's ready and what's left ----------
const providerOf = (m) => { for (const [p, c] of Object.entries(CATALOG)) if (c.models.includes(m)) return p; return 'claude'; };
const keyName = { claude: 'anthropic', openai: 'openai', gemini: 'gemini', groq: 'groq' };
function readiness() {
  if (!S) return [];
  const status = NavStatus.readiness(S, KEYS, CATALOG, keysLoaded, MODEL.ready);
  if (!status) return [];
  return [
    { ok: status.ai, title: 'AI key', text: status.ai ? 'The AI that writes your answers is ready.' : FREE.done ? 'Your free minutes are used up. Type a new code, or get your own free key.' : FREE.on ? 'Type your free code, or get a free key. We show you how.' : 'Free, and it takes about 2 minutes. We show you each step.', tab: 'settings', guide: 'ai' },
    { ok: status.speech, title: 'Hearing', text: S.sttEngine !== 'deepgram' ? (MODEL.ready ? 'Free speech-to-text on this laptop.' : MODEL.busy ? `Downloading the free one, ${MODEL.pct || 0}%. Keep Kindprep open.` : MODEL.failed ? 'The download stopped. Check your internet, then try again.' : 'Download the free one, one time, 310 MB.') : status.speech ? 'Deepgram hears the call.' : 'Use the free one on this laptop, or add a Deepgram key.', tab: 'settings', sec: 'calls', busy: S.sttEngine === 'local' && MODEL.busy, model: S.sttEngine === 'local' },
    { ok: status.facts, title: 'Facts about you', text: 'Your school, jobs and results. The most important step.', tab: 'facts' },
    { ok: PRACTICED > 0 || Object.keys(S.arenaWins || {}).length > 0, title: 'Practice one question', text: 'Answer a question out loud and get one thing to fix.', tab: 'practice', optional: true, plain: true },
    { ok: status.voice, title: 'Your voice', text: `${(S.voiceSamples || []).length} of 3 sample answers recorded.`, tab: 'voice', optional: true },
    { ok: (CAT.chats || []).length > 0, title: 'Your Claude chats', text: (CAT.chats || []).length ? `${CAT.chats.length} chats imported.` : 'Bring in your Claude chats so answers can use your notes. Claude emails you a download link.', tab: 'library', optional: true },
  ];
}
function refreshHome() {
  refreshHomeExtras();
  const items = readiness(); if (!items.length) return;
  // Not set up yet? Put "Start here" at the top of Home, above the call banner.
  const needed = items.filter((x) => !x.optional && !x.ok).length;
  const card = $('setupCard'); const main = card.parentElement;
  if (needed) { $('setupTitle').textContent = 'Start here'; if (main.firstElementChild !== card) main.insertBefore(card, main.firstElementChild); }
  else { $('setupTitle').textContent = 'Your setup'; if (main.lastElementChild !== card) main.appendChild(card); }
  $('oldWorkRow').hidden = !needed || Boolean(S && String(S.factSheet || '').trim()); // an empty app: offer the old work first
  card.hidden = !needed && Boolean(S && S.setupHidden); // all set: you can hide it; opening the Setup guide brings it back
  $('setupHide').hidden = Boolean(needed);
  placeGuideButton(!needed);
  // Everything needed is done: only the optional steps that are left.
  const firstLeft = items.find((x) => !x.ok && !x.busy); // the one teal button
  const show = needed ? items : items.filter((x) => !x.ok);
  $('readiness').innerHTML = (needed ? '' : `<p class="muted setupdone">Everything you need is set up.${show.length ? ' These are extra.' : ''}</p>`) + show.map((x, i) => `<div class="step ${x.ok ? 'ok' : x.optional ? '' : 'todo'}"><span class="icon">${x.ok ? '✓' : i + 1}</span>
    <span class="grow"><b>${esc(x.title)}${x.optional && !x.plain ? ' <span class="muted small">(optional)</span>' : ''}</b><span class="muted small">${esc(x.text)}</span></span>
    ${x.ok || x.busy ? '' : x.model ? `<button class="${x === firstLeft ? 'primary' : 'ghost'}" data-getmodel>${MODEL.failed ? 'Try again' : 'Download'}</button>` : `<button class="${x === firstLeft ? 'primary' : 'ghost'}" data-go="${x.tab}"${x.guide ? ` data-guide="${x.guide}"` : ''}${x.sec ? ` data-sec="${x.sec}"` : ''}>${x.tab === 'practice' ? 'Practice' : 'Set up'}</button>`}</div>`).join('');
  $('readiness').querySelector('[data-getmodel]')?.addEventListener('click', () => getModel());
  $('readiness').querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => (b.dataset.guide ? window.Guide.open(b.dataset.guide) : showTab(b.dataset.go))));
  const status = NavStatus.readiness(S, KEYS, CATALOG, keysLoaded, MODEL.ready);
  if (!status) return;
  NavStatus.paint($('dotKeys'), status.settings, 'Settings',
    'the answer AI and speech-to-text are ready.', 'finish setting up the answer AI and speech-to-text.');
  NavStatus.paint($('dotFacts'), status.facts, 'My facts',
    'your fact sheet has at least 200 characters.', 'add 200 characters to your fact sheet and save it.');
  NavStatus.paint($('dotVoice'), true, // extra, so no dot
    'My voice',
    'three or more samples are saved.', 'save three voice samples.');
  NavStatus.paint($('dotLib'), items.find((x) => x.tab === 'library').ok, 'Claude chats and folders',
    'chats are imported.', 'no chats are imported yet.');
  // The same to-do in plain words at the top of the page the dot points to.
  $('keysTodo').hidden = status.settings; $('factsTodo').hidden = status.facts; $('voiceTodo').hidden = status.voice;
  { const n = (S.voiceSamples || []).length; $('voiceTodoText').textContent = `Optional. Record and save ${3 - Math.min(n, 3)} more ${3 - n === 1 ? 'answer' : 'answers'} below (${n} of 3 saved), so answers sound more like you.`; }
}
$('homeStart').addEventListener('click', () => $('callBtn').click());
$('openGuide').addEventListener('click', () => { if (S && S.setupHidden) save({ setupHidden: false }); if (window.Guide) window.Guide.open(); });
$('setupHide').addEventListener('click', () => save({ setupHidden: true }).then(refreshHome));
// The Setup guide button sits in the sidebar until you are set up, then moves to Settings.
function placeGuideButton(done) {
  // Settings, Look and help always has "Open setup guide" too.
  $('openGuide').hidden = done; // only the guide button: Update ready sits next to it
}
$('openArena').addEventListener('click', () => showTab('arena'));
document.querySelectorAll('#modeSeg button, #liveModeSeg button').forEach((b) => b.addEventListener('click', () => save({ mode: b.dataset.mode })));

// ---------- practice arena ----------
const nameOf = (m) => { for (const c of Object.values(CATALOG)) if (c.labels && c.labels[m]) return c.labels[m]; return m; };
// Shows only AIs you have a key for: the best two from each company.
function renderArenaPicks() {
  const keyed = Object.entries(CATALOG).filter(([p]) => p === 'codex' || KEYS[keyName[p]]);
  const offer = keyed.flatMap(([, c]) => c.models.slice(0, 2));
  const saved = (S.arenaModels || []).filter((m) => offer.includes(m));
  const chosen = new Set(saved.length ? saved : keyed.map(([, c]) => c.models[0]));
  const missing = Object.entries(CATALOG).filter(([p]) => p !== 'codex' && !KEYS[keyName[p]]).map(([, c]) => c.name);
  $('arenaModels').innerHTML = offer.map((m) =>
    `<label class="check aipick"><input type="checkbox" value="${esc(m)}" ${chosen.has(m) ? 'checked' : ''}> ${window.Logos ? Logos.logo(Logos.forProvider[providerOf(m)], 18) : ''} ${esc(nameOf(m))}</label>`).join('')
    + (missing.length ? `<p class="muted small" style="width:100%">To try ${esc(missing.join(', '))}, add a key in Settings.</p>` : '');
  $('arenaModels').querySelectorAll('input').forEach((c) => c.addEventListener('change', () => {
    save({ arenaModels: [...$('arenaModels').querySelectorAll('input:checked')].map((x) => x.value) });
  }));
}
function renderBoard() {
  const wins = Object.entries((S && S.arenaWins) || {}).sort((a, b) => b[1] - a[1]);
  $('arenaBoard').innerHTML = wins.length ? `<table class="board"><tr><th>AI</th><th>Times picked</th><th></th></tr>${wins.map(([m, n]) =>
    `<tr><td>${esc(nameOf(m))}</td><td>${n}</td><td><button class="ghost" data-use="${esc(m)}">${S.smartModel === m ? 'Writing live answers' : 'Use for live answers'}</button></td></tr>`).join('')}</table>` : 'Pick a winner to start keeping score.';
  $('arenaBoard').querySelectorAll('[data-use]').forEach((b) => b.addEventListener('click', () => save({ smartModel: b.dataset.use }).then(renderBoard)));
}
const arenaCards = {};
$('arenaRun').addEventListener('click', async () => {
  const q = $('arenaQ').value.trim(); if (!q) { $('arenaQ').focus(); return; }
  const models = [...$('arenaModels').querySelectorAll('input:checked')].map((x) => x.value);
  Object.keys(arenaCards).forEach((k) => delete arenaCards[k]); // late words from an earlier run go nowhere
  if (!models.length) { $('arenaState').textContent = 'Check at least one AI.'; return; }
  $('arenaOut').innerHTML = '';
  for (const m of models) {
    const card = document.createElement('div'); card.className = 'ans';
    card.innerHTML = `<div class="who"><span>${esc(nameOf(m))}</span><span class="muted small">thinking...</span></div><div class="txt"></div><div class="stats"></div><button class="ghost">This one sounds most like me</button>`;
    const pick = card.querySelector('button');
    pick.disabled = true;
    pick.addEventListener('click', async () => {
      document.querySelectorAll('.ans').forEach((c) => c.classList.toggle('win', c === card));
      fill(await api.arenaPick(m)); renderBoard(); refreshHome();
    });
    $('arenaOut').appendChild(card); arenaCards[m] = card;
  }
  $('arenaState').textContent = 'Asking...';
  await api.arenaRun(q, models);
  const worked = models.filter((m) => arenaCards[m] && !arenaCards[m].classList.contains('failed')).length;
  $('arenaState').textContent = worked ? 'Done. Pick the one that sounds most like you.' : 'None of them worked. Click "Test my keys" in Settings to see why.';
});
api.onArena((a) => {
  const card = arenaCards[a.model]; if (!card) return;
  const txt = card.querySelector('.txt');
  if (a.text) txt.textContent += a.text;
  if (a.error) { card.classList.add('failed'); card.querySelector('.who span:last-child').textContent = ''; txt.innerHTML = `<span class="err">${esc(a.error)}</span>`; card.querySelector('button').hidden = true; }
  if (a.done) {
    card.querySelector('.who span:last-child').textContent = '';
    card.querySelector('button').disabled = false;
    const flags = a.unchecked && a.unchecked.length ? ` · check ${a.unchecked.join(', ')}` : '';
    const price = (a.usd || 0) > 0 ? `about $${a.usd.toFixed(4)}` : 'free';
    card.querySelector('.stats').textContent = `First word ${((a.firstMs || 0) / 1000).toFixed(1)} s · done in ${((a.totalMs || 0) / 1000).toFixed(1)} s · ${price}${a.used && a.used !== a.asked ? ` · used ${nameOf(a.used)}` : ''}${flags}`;
  }
});

// Shared with the setup guide (guide.js).
window.RM = { esc, getModel, get MODEL() { return MODEL; }, save, showTab, showCatalog, refreshKeys, refreshHome, warn, get S() { return S; }, get KEYS() { return KEYS; }, get FREE() { return FREE; } };

// ---------- test my keys ----------
$('testKeys').addEventListener('click', async () => {
  $('keyTest').textContent = 'Testing each key...';
  const r = await api.testKeys();
  const names = { claude: 'Claude', gemini: 'Gemini', openai: 'ChatGPT (OpenAI)', groq: 'Groq', deepgram: 'Deepgram' };
  $('keyTest').innerHTML = Object.entries(names).map(([k, n]) => {
    const x = r[k] || { ok: false, msg: '' };
    return `<div class="row" style="margin-top:6px"><b style="min-width:130px">${n}</b><span style="color:${x.ok ? 'var(--good)' : x.msg === 'No key saved.' ? 'var(--muted)' : 'var(--warn)'}">${x.ok ? '✓ ' : ''}${esc(x.msg)}</span></div>${x.detail && x.detail !== x.msg ? `<div class="muted small">${esc(x.detail)}</div>` : ''}`;
  }).join('');
});

// ---------- Codex with your ChatGPT plan ----------
function showCodex(r, extra = '') {
  const line = !r.found ? 'Not installed on this laptop. That is fine. Codex is optional, for advanced users.'
    : r.signedIn ? `✓ Installed and signed in. ${r.msg && r.msg !== 'Signed in.' ? r.msg : ''}` : 'Installed, but not signed in. Click Sign in with ChatGPT.';
  $('codexState').innerHTML = `<span style="color:${!r.found ? 'var(--muted)' : r.signedIn ? 'var(--good)' : 'var(--warn)'}">${esc(line)}</span>${extra ? `<div class="muted">${esc(extra)}</div>` : ''}`;
  // The install steps stay folded (for advanced users). The status line above says where to look.
}
$('codexCheck').addEventListener('click', async () => { $('codexState').textContent = 'Checking...'; showCodex(await api.codexStatus()); });
$('codexSignIn').addEventListener('click', async () => {
  $('codexState').textContent = 'A ChatGPT sign-in page opens in your browser. Finish signing in there, then come back.';
  const r = await api.codexLogin(); showCodex(r, r.ok ? '' : r.msg);
});
$('codexTest').addEventListener('click', async () => {
  $('codexState').textContent = 'Asking Codex a tiny question. This can take up to a minute...';
  const r = await api.codexTest();
  $('codexState').innerHTML = `<span style="color:${r.ok ? 'var(--good)' : 'var(--warn)'}">${r.ok ? '✓ ' : ''}${esc(r.msg)}</span>`;
});

// ---------- updates ----------
function showUpdate(u) {
  window.News?.update(u);
  $('updateState').textContent = u.status === 'ready' ? 'An update is ready.' : (u.message && u.message.length < 40 ? u.message : '');
  $('updateInstall').hidden = u.status !== 'ready';
  $('sideUpdateReady').hidden = true; // the Update ready button (news.js) replaced it
  $('version').textContent = `Version ${u.current}${u.status === 'ready' ? ` (${u.latest} ready)` : ''}`;
}
$('wipeAll').addEventListener('click', async () => { window.Undo?.flush(); const r = await api.deleteAllData(); if (!r.ok && r.error) warn(r.error); });
$('updateCheck').addEventListener('click', async () => { $('updateState').textContent = 'Checking for updates...'; showUpdate(await api.updateCheck()); });
$('updateInstall').addEventListener('click', async () => { $('updateState').textContent = 'Restarting to update...'; if (!(await api.updateInstall())) $('updateState').textContent = inCall ? 'Finish your call first. Then update.' : 'The update is not ready yet.'; });
api.updateState().then(showUpdate);
$('sideUpdateReady').addEventListener('click', () => { showTab('settings'); setSection('help'); });

// ---------- Home: upcoming interviews, recent activity, stats (like Wispr Flow's home) ----------
let upMode = 'upcoming';
const ago = (iso) => {
  const d = new Date(iso); if (Number.isNaN(+d)) return '';
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86400000); // calendar days
  return days <= 0 ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : days === 1 ? 'Yesterday' : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
};
// Home stats. Pace and streak only show once they mean something; all zero (a new install) shows one gentle line.
function renderStats(st) {
  // The four columns always show once there is any data, so the strip keeps one shape. No pace yet shows a dash.
  $('stWords').textContent = st.totalWords.toLocaleString(); $('stWpm').textContent = st.wpm > 0 ? st.wpm : '—';
  $('stStreak').textContent = st.streak; $('stFillers').textContent = st.fillersPer100; $('stKept').textContent = st.answersKept; $('stKeptWord').textContent = st.answersKept === 1 ? 'answer' : 'answers';
  const none = !st.totalWords && !st.wpm && !st.streak && !Number(st.fillersPer100) && !st.answersKept;
  $('stWordsTile').hidden = none; $('stLine').hidden = none; $('stEmpty').hidden = !none;
  $('stWpmTile').hidden = none; $('stStreakTile').hidden = none;
}
// "ASP (Atlas Surgical Products) Manufacturing..." → "ASP". Long names are cut. Same rule as the call picker.
function shortCompany(c) {
  const t = String(c || '').split('(')[0].trim(); const w = t.split(/\s+/);
  if (w.length >= 3 && /^[A-Z0-9&]{2,7}$/.test(w[0])) return w[0];
  return t.length > 40 ? `${t.slice(0, 38).trim()}...` : t || String(c || '');
}
const isToday = (w) => Boolean(w) && new Date(w).toDateString() === new Date().toDateString();
async function refreshHomeExtras() {
  const [st, iv] = await Promise.all([api.statsSummary(), api.iv.state()]);
  PRACTICED = st.practiceTries || 0;
  renderStats(st);
  window.Share?.home(st.practiceTries || 0, st.callCount || 0);
  // Upcoming = interviews you're still preparing. Past = ones where every question has a kept answer.
  const past = (x) => x.when && new Date(x.when) < new Date(Date.now() - 3 * 3600000);
  // Ready = the date has passed, or (no date set) every question has a kept answer. A future date is always upcoming.
  const closed = (x) => ['done', 'rejected', 'offer'].includes(x.status);
  const done = (x) => closed(x) || past(x);
  const at = (x) => (x.when ? +new Date(x.when) : Infinity);
  const list = iv.interviews.filter((x) => !x.general && (upMode === 'past' ? done(x) : !done(x))).sort((a, b) => at(a) - at(b));
  // An interview that just happened and has no result yet: ask how it went, on both lists.
  const ask = iv.interviews.filter((x) => !x.general && !closed(x) && past(x) && Date.now() - new Date(x.when) < 60 * 864e5).sort((a, b) => at(b) - at(a)).slice(0, 2);
  const asks = upMode === 'past' ? '' : ask.map((x) => `<div class="up askres"><span class="ava">${esc(x.company[0] || '?')}</span><span class="grow"><div class="t" title="${esc(x.company)}">How did ${esc(shortCompany(x.company))} go?</div><div class="s">${esc(new Date(x.when).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }))} · ${esc(window.shortStage(x.stage, iv.stages))}</div></span><button class="ghost" data-result="${x.id}">Add the result</button></div>`).join('');
  const badge = (x) => (closed(x) ? ` ${resultBadge(x.status, x.status === 'done' ? 'Done' : '')}` : '');
  $('upList').innerHTML = asks + (list.length ? list.map((x) => {
    const p = iv.progress[x.id] || {};
    return `<div class="up"><span class="bar2"></span><span class="ava">${esc(x.company[0] || '?')}</span>
      <span class="grow"><div class="t" title="${esc(x.company)}">${esc(shortCompany(x.company))}${x.role ? `, ${esc(x.role)}` : ''}${badge(x)}</div><div class="s">${x.when ? `${esc(new Date(x.when).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))} · ` : ''}${esc(window.shortStage(x.stage, iv.stages))} · ${p.kept || 0} of ${p.questions || 0} answers ready${p.tries ? ` · ${p.tries} practice ${p.tries === 1 ? 'try' : 'tries'}` : ''}</div></span>
      ${upMode === 'past' ? '' : `<button class="${isToday(x.when) ? 'primary' : 'ghost'}" data-join="${x.id}" title="Same as Start call, with this interview already picked. Open Zoom or Teams yourself.">Start listening</button>`}<button class="ghost" data-open="${x.id}">${upMode === 'past' ? 'Review' : 'Practice'}</button></div>`;
  }).join('') : asks ? '' : `<p class="muted">${upMode === 'past' ? 'No finished interviews yet. Ones you mark done, or whose date has passed, show here.' : iv.interviews.some((x) => !x.general) ? 'Nothing coming up. Click "+ New interview" to start preparing.' : 'No interviews yet. Click "+ New interview" to start preparing.'}</p>`);
  $('upList').querySelectorAll('[data-result]').forEach((b) => b.addEventListener('click', async () => { await api.iv.setActive(b.dataset.result); window.IV && await window.IV.reload(b.dataset.result); showTab('questions'); }));
  $('upList').querySelectorAll('[data-join]').forEach((b) => b.addEventListener('click', () => window.IV && window.IV.joinCall(b.dataset.join)));
  $('upList').querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', async () => { await api.iv.setActive(b.dataset.open); window.IV && await window.IV.reload(b.dataset.open); showTab('practice'); }));
  $('recentList').innerHTML = st.recent.length ? st.recent.map((r) => `<div class="item"><span class="when">${esc(ago(r.at))}</span><span class="what"><b>${r.kind === 'practice' && !/^practic/i.test(r.title) ? 'Practiced · ' : ''}${esc(r.title)}</b>${r.detail && !/^0 words/.test(r.detail) ? `<span>${esc(r.detail)}</span>` : ''}</span></div>`).join('')
    : 'Nothing yet. Practice a question or start a call.';
}
document.querySelectorAll('#upSeg button').forEach((b) => b.addEventListener('click', () => {
  upMode = b.dataset.up; document.querySelectorAll('#upSeg button').forEach((x) => x.classList.toggle('on', x === b)); refreshHomeExtras();
}));
$('homeNewIv').addEventListener('click', () => { window.IV && window.IV.startNew(); });
// The Home banner always shows now: it holds your own photo and the Start call button (the old × is gone).
$('homePhoto').addEventListener('click', async () => { const r = await api.photoPick('home'); if (r && r.error) warn(r.error); });
$('homePhotoPaste').addEventListener('click', () => pastePhoto('home'));
$('homePhotoRemove').addEventListener('click', () => api.photoClear('home'));
$('keysTodoGo').addEventListener('click', () => setSection('keys', true));
$('themeBtn').addEventListener('click', () => save({ theme: (S && S.theme === 'dark') ? 'light' : 'dark' }));
document.querySelectorAll('#themeSeg [data-theme-pick]').forEach((b) => b.addEventListener('click', () => save({ theme: b.dataset.themePick })));
$('keysGuide').addEventListener('click', () => window.Guide.open('ai'));
$('guideAgain').addEventListener('click', () => $('openGuide').click());
