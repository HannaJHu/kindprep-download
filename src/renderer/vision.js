// Pictures: Diagram practice (Practice > Diagrams), and Screen help on the Live call page.
// Screen help captures only when you click, press its key, or turn on Capture by itself in Settings (off by default).
(function () {
  const $ = (id) => document.getElementById(id);
  const api = window.rm;
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const warn = (m) => window.RM && window.RM.warn(m);
  // Screen help's state (used by the key check below too).
  let S = {}; let busy = false; let answer = ''; let shotUrl = ''; let autoTimer = 0; let held = false; let heldT = 0;

  // Pictures are shown from Blob URLs (the page only allows self and blob: images). One read per file.
  const files = new Map(); // file -> Promise of { url } or null. Only the Blob URL stays, not the picture's data, so memory stays small.
  function blobUrl(data, mime) {
    const bin = atob(data); const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return URL.createObjectURL(new Blob([bytes], { type: mime }));
  }
  function loadFile(file) {
    if (!files.has(file)) {
      const p = Promise.resolve().then(() => api.vision.picture(file))
        .then((r) => (r && r.ok ? { url: blobUrl(r.data, r.mime) } : null))
        .catch(() => null)
        .then((x) => { if (!x) files.delete(file); return x; }); // a missing picture can be tried again later
      files.set(file, p);
    }
    return files.get(file);
  }
  async function showPicture(img, file) {
    const x = await loadFile(file);
    if (x) img.src = x.url; else { img.alt = 'This picture is missing'; img.closest('figure')?.classList.add('missing'); }
  }

  // A picture at full size, over the page. Click anywhere or press Escape to close.
  let zoomBox = null; let zoomFrom = null;
  const HINT_FIT = 'Click the picture to make it bigger. Click outside it or press Escape to go back.';
  const HINT_BIG = 'Scroll to look around. Click the picture to make it bigger again. Click outside it or press Escape to go back.';
  const HINT_MAX = 'Scroll to look around. Click the picture to make it fit again. Click outside it or press Escape to go back.';
  let zoomAt = 0;
  function zoom(src) {
    if (!src) return;
    if (!zoomBox) {
      zoomBox = document.createElement('div'); zoomBox.className = 'piczoom'; zoomBox.hidden = true;
      zoomBox.setAttribute('role', 'dialog'); zoomBox.setAttribute('aria-modal', 'true'); zoomBox.setAttribute('aria-label', 'Full picture. Click or press Escape to close.');
      zoomBox.tabIndex = -1; zoomBox.innerHTML = `<div class="piczoomwrap"><img alt="The full picture"></div><p class="small">${HINT_FIT}</p>`;
      // Click the picture: twice as big, and you can scroll around it. Click again: back to fit. Click outside: close.
      zoomBox.addEventListener('click', (e) => {
        if (Date.now() - zoomAt < 400) return; // the second click of a double-click that opened it
        const img = zoomBox.querySelector('img');
        if (e.target !== img) { closeZoom(); return; }
        const hint = zoomBox.querySelector('p');
        // Three sizes: fit, twice as big, four times as big (for small labels on a dense schematic).
        if (zoomBox.dataset.level === '2') { zoomBox.classList.remove('big'); zoomBox.dataset.level = '0'; img.style.width = ''; hint.textContent = HINT_FIT; return; }
        const r = img.getBoundingClientRect(); const fx = (e.clientX - r.left) / r.width; const fy = (e.clientY - r.top) / r.height;
        const up = zoomBox.dataset.level === '1' ? 2 : 1;
        zoomBox.classList.add('big'); zoomBox.dataset.level = String(up); img.style.width = `${Math.round(r.width * 2)}px`; hint.textContent = up === 2 ? HINT_MAX : HINT_BIG;
        const wrap = zoomBox.querySelector('.piczoomwrap'); // keep the spot you clicked in the middle
        wrap.scrollLeft = fx * img.offsetWidth - wrap.clientWidth / 2; wrap.scrollTop = fy * img.offsetHeight - wrap.clientHeight / 2;
      });
      // Escape closes it; Tab stays on it, so focus doesn't wander behind the dark cover.
      document.addEventListener('keydown', (e) => { if (!zoomBox || zoomBox.hidden) return; if (e.key === 'Escape') closeZoom(); else if (e.key === 'Tab') { e.preventDefault(); zoomBox.focus(); } });
      document.body.appendChild(zoomBox);
    }
    zoomAt = Date.now(); zoomFrom = document.activeElement; zoomBox.classList.remove('big'); zoomBox.dataset.level = '0'; zoomBox.querySelector('p').textContent = HINT_FIT; const img = zoomBox.querySelector('img'); img.style.width = ''; img.src = src; zoomBox.hidden = false; zoomBox.focus();
  }
  function closeZoom() { zoomBox.hidden = true; if (zoomFrom && zoomFrom.focus) zoomFrom.focus(); zoomFrom = null; }
  async function zoomFile(file) { const x = await loadFile(file); if (x) zoom(x.url); else warn('This picture is missing.'); }

  // Pictures need a Claude, Gemini or ChatGPT key. Say so before anything is clicked, not after a wait.
  // The main process says which keys can look at a picture (it knows about Codex too). Asked again when Settings change.
  let CAN = null;
  async function askCan() { try { CAN = await api.vision.canSee(); } catch { CAN = null; } keyCheck(); }
  function hasKey() { if (CAN) return CAN.fast; const R = window.RM || {}; const k = R.KEYS || {}; if (!Object.keys(k).length) return true; return Boolean(k.anthropic || k.gemini || k.openai); }
  const picKey = () => (CAN ? CAN.any : hasKey()); // Diagram practice can use Codex too; Screen help can't (too slow)
  const onlyCodex = () => Boolean(CAN && CAN.any && !CAN.fast);
  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-keysgo],[data-codexgo]')) return;
    window.RM.showTab('settings'); if (window.setSection) window.setSection('keys');
    if (e.target.closest('[data-codexgo]')) { const c = $('useCodex'); if (c) c.scrollIntoView({ block: 'center' }); return; }
    const fold = document.querySelector('#keyGemini') && document.querySelector('#keyGemini').closest('details'); if (fold) fold.open = true; // Gemini and ChatGPT keys are in the fold
  });
  function keyCheck() {
    const ok = hasKey(); const pk = picKey(); screenFacts();
    $('picKeyNote').hidden = pk; $('screenKeyMissing').hidden = ok || !S.screenHelp;
    $('screenKeyText').textContent = onlyCodex() ? 'Codex works for Diagram practice, but it is too slow for Screen help. Screen help needs a Claude, Gemini or ChatGPT (OpenAI) API key. Your ChatGPT login is not an API key.' : 'Screen help needs a Claude, Gemini or ChatGPT (OpenAI) API key.';
    $('picAsk').disabled = !pk || !D.image || D.busy; $('screenGo').disabled = !ok || busy;
    $('picMore').hidden = !pk || $('picQCard').hidden; // with no key it would do nothing
    return ok;
  }
  // What the picture AI is doing, shown at the top and next to the buttons in the question card.
  function picSay(t) { $('picState').textContent = t; $('picCardState').textContent = D.busy || /^Stopped|^Still/.test(t) ? t : ''; }
  // Labels that change once questions are saved, so it's clear what Ask does to them.
  function askLabel() {
    // New questions are added after the ones already here, so nothing on screen is lost.
    $('picAsk').textContent = D.own || D.list.length ? 'More questions about this picture' : 'Ask me about it';
  }

  // Screen help with no fact sheet and no interview picked gives general answers: say so.
  function screenFacts() { const S0 = (window.RM && window.RM.S) || {}; const n = $('screenFactsNote'); if (n) n.hidden = !S.screenHelp || Boolean(liveNow() || String(S0.factSheet || '').trim() || String(S0.resumeText || '').trim()); }

  // The interview picked on the Live call page (the one Screen help uses).
  const liveNow = () => (($('liveIv') && $('liveIv').value) || '').split('|')[0] || '';

  // ---------- Diagram practice ----------
  const D = { image: null, file: '', qId: '', list: [], i: 0, url: '', saved: false, ask: 0, busy: false, from: null, own: null, savedIds: [], savedIv: '', open: 0 };
  let ownUrl = ''; // Blob URL made for a picked or pasted picture. Saved pictures keep theirs in the cache.

  // Which interview's prep to use, and where Save puts the questions.
  // Same short name as the call picker: "ASP Atlas Surgical Products" → "ASP".
  const shortCo = (c) => {
    const t = String(c || '').split('(')[0].trim(); const w = t.split(/\s+/);
    if (w.length >= 3 && /^[A-Z0-9&]{2,7}$/.test(w[0])) return w[0];
    return t.length > 28 ? `${t.slice(0, 26).trim()}...` : t || String(c || '');
  };
  async function fillIv(prefer) {
    let st = null; try { st = await api.iv.state(); } catch { return; }
    // About me first (pictures, projects and technical questions fit every interview), then each interview.
    const all = (st && st.interviews) || [];
    const list = [...all.filter((x) => x.general), ...all.filter((x) => !x.general)];
    const gen = list.find((x) => x.general);
    const want = prefer || $('picIv').value || liveNow() || (gen && gen.id) || st.activeInterview || '';
    const stage = (x) => (x.stage ? window.shortStage(x.stage, st.stages) : '');
    $('picIv').innerHTML = list.length
      ? list.map((x) => `<option value="${esc(x.id)}">${x.general ? 'About me (every interview)' : `${esc(shortCo(x.company))}${stage(x) ? ` · ${esc(stage(x))}` : ''}`}</option>`).join('')
      : '<option value="">No interview yet (uses your fact sheet)</option>';
    if (list.some((x) => x.id === want)) $('picIv').value = want;
    saveLabel(); factsNote(); savedPics(list.find((x) => x.id === $('picIv').value)); keyCheck();
  }
  const ivName = () => { const o = $('picIv').selectedOptions[0]; return o && o.value ? o.textContent.replace(/ \(every interview\)$/, '') : ''; };
  function saveLabel() {
    if (D.saved) return;
    const n = ivName();
    $('picSave').textContent = n ? `Save these questions to ${n}` : 'Save these questions to my interview';
    $('picSave').disabled = !n;
    if (!n && !D.list.length) return;
    $('picSaveState').textContent = n ? '' : 'Add an interview to save these.';
    $('picAddIv').hidden = Boolean(n);
  }
  function factsNote() { const S0 = (window.RM && window.RM.S) || {}; $('picFactsNote').hidden = Boolean(String(S0.factSheet || '').trim() || String(S0.resumeText || '').trim()); }
  $('picAddIv').addEventListener('click', () => { window.picWaiting = Date.now(); window.RM.showTab('interviews'); if (window.IV && window.IV.startNew) window.IV.startNew(); });
  // After the new interview is made, back here with Save ready (interview.js calls this).
  function interviewAdded(id) {
    const w = window.picWaiting; window.picWaiting = 0;
    if (!w || Date.now() - w > 600000) return; // only right after Add an interview here (within 10 minutes)
    if (!D.list.some((x) => !x.own && !x.saved)) return;
    window.RM.showTab('diagram'); fillIv(id).then(() => { $('picSaveState').textContent = `Now click ${$('picSave').textContent}.`; $('picSave').focus(); });
  }
  function hideSaved() { D.savedIds = []; $('picUndo').hidden = true; $('picShowSaved').hidden = true; }
  $('picIv').addEventListener('change', () => { D.list.forEach((x) => { x.saved = false; }); D.saved = false; hideSaved(); $('picSaveState').textContent = ''; saveLabel(); askLabel(); fillIv(); });
  $('picFactsGo').addEventListener('click', () => window.RM.showTab('facts'));
  $('picPdfGo').addEventListener('click', () => window.RM.showTab('questions'));
  // The pictures already in this interview's questions (from a PDF or added by hand), to practice with in one click.
  function savedPics(iv) {
    const seen = new Set(); const pics = [];
    for (const q of (iv && iv.questions) || []) for (const p of q.pictures || []) if (!seen.has(p.file)) { seen.add(p.file); pics.push({ file: p.file, qId: q.id, text: q.text, answer: (q.answer && q.answer.full) || (q.draft && q.draft.full) || '' }); }
    const box = $('picSaved');
    if (!pics.length) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = `<p class="small"><b>Or pick a picture from ${esc(ivName())} (${pics.length})</b> <span class="muted">Point at one to see its question.</span></p><div class="pracpicrow">${pics.slice(0, 60).map((p) => `<button class="qpicopen pracpick" data-savedpic="${esc(p.file)}" data-q="${esc(p.qId)}" title="${esc(p.text.slice(0, 120))}" aria-label="Practice with the picture for: ${esc(p.text.slice(0, 120))}"><img data-pic="${esc(p.file)}" alt="" loading="lazy" decoding="async"></button>`).join('')}</div>`;
    // Load each small picture only when it scrolls into view, so the page opens fast.
    const seeIt = new IntersectionObserver((es) => es.forEach((x) => { if (x.isIntersecting) { seeIt.unobserve(x.target); showPicture(x.target, x.target.dataset.pic); } }), { root: box.querySelector('.pracpicrow') });
    box.querySelectorAll('img[data-pic]').forEach((img) => seeIt.observe(img));
    box.querySelectorAll('[data-savedpic]').forEach((b) => b.addEventListener('click', () => {
      const p = pics.find((x) => x.file === b.dataset.savedpic && x.qId === b.dataset.q);
      // Opens on that picture's own question first, like it does from the question list.
      openPicture({ file: b.dataset.savedpic, ivId: $('picIv').value, qId: b.dataset.q, note: p ? p.text : '', from: 'strip', own: p ? { q: p.text, answer: p.answer, own: true } : null });
    }));
  }

  function setPicture(image, url) {
    if (ownUrl && ownUrl !== url) { URL.revokeObjectURL(ownUrl); ownUrl = ''; }
    if (D.busy) api.vision.diagramStop(); // an answer still on its way belongs to the old picture
    D.ask++; D.busy = false; $('picStop').hidden = true; closeReplace();
    D.image = image; D.url = url; D.list = []; D.i = 0; D.saved = false; D.own = null; hideSaved(); $('picSaveState').textContent = '';
    $('picTall').hidden = true; $('picImg').onload = () => { const im = $('picImg'); $('picTall').hidden = !(im.naturalHeight > im.naturalWidth * 1.8); };
    $('picImg').src = url; $('picQThumb').src = url; $('picBox').hidden = false; $('picAsk').disabled = !picKey(); askLabel();
    $('picQCard').hidden = true; $('picSaveState').textContent = ''; D.wantNew = false; layout();
    $('picState').textContent = picKey() ? 'Now click Ask me about it.' : 'Add an AI key first (see the note above).';
  }
  function useData(data, mime) {
    D.open++; D.file = ''; D.qId = ''; D.from = null; $('picBack').hidden = true;
    const u = blobUrl(data, mime); setPicture({ data, mime }, u); ownUrl = u;
    fillIv();
  }

  // A new picture replaces the questions on screen. Unsaved ones are asked about first, so a stray Ctrl+V can't wipe them.
  let pending = null;
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  const unsaved = () => D.list.some((x) => !x.own && !x.saved);
  function newPicture(data, mime) { confirmReplace(() => useData(data, mime)); }
  const typed = () => D.list.filter((x) => String(x.mine || '').trim()).length;
  function confirmReplace(run) {
    if (!unsaved() && !typed()) { run(); return; }
    pending = run; $('picReplaceErr').textContent = '';
    const n = D.list.filter((x) => !x.own && !x.saved).length; const t = typed();
    $('picReplaceText').textContent = `Use the new picture?${n ? ` Your ${plural(n, 'question')} about this one aren't saved yet.` : ''}${t ? ` Your ${plural(t, 'typed answer')} will go away.` : ''}`;
    $('picReplaceSave').hidden = !n || $('picSave').hidden || $('picSave').disabled;
    $('picReplace').hidden = false; $('picReplaceNo').focus(); // the safe choice is the one Enter picks
  }
  function closeReplace() { pending = null; $('picReplace').hidden = true; }
  $('picReplaceYes').addEventListener('click', () => { const p = pending; closeReplace(); if (p) p(); });
  $('picReplaceNo').addEventListener('click', closeReplace);
  // Save first: if the save fails, the question stays up so nothing is lost.
  $('picReplaceSave').addEventListener('click', async () => {
    const p = pending; await saveNow();
    if (!D.saved) { $('picReplaceErr').textContent = $('picSaveState').textContent || 'Could not save. Try again.'; return; }
    closeReplace(); if (p) p();
  });
  // Capture my screen: Kindprep steps aside for a moment and takes one screenshot of what is behind it.
  $('picGrab').addEventListener('click', async () => {
    if ($('picGrab').disabled) return;
    $('picGrab').disabled = true; $('picState').textContent = 'Taking a screenshot...'; let r = null;
    try { r = await api.vision.grab(); } catch { r = { ok: false, error: 'Kindprep couldn\'t take a screenshot. Try again.' }; } finally { $('picGrab').disabled = false; }
    if (!r || r.busy) return;
    if (!r.ok) { $('picState').textContent = r.error; return; }
    newPicture(r.data, r.mime);
    if ($('picReplace').hidden) $('picState').textContent = picKey() ? 'Screenshot taken. Check it above, then click Ask me about it.' : 'Add an AI key first (see the note above).';
  });
  $('picPick').addEventListener('click', async () => {
    if ($('picPick').disabled) return;
    $('picPick').disabled = true; let r = null; // a double-click doesn't open two file windows
    try { r = await api.vision.pickImage(); } catch { r = { ok: false, error: 'Kindprep couldn\'t open that picture. Try another one.' }; } finally { $('picPick').disabled = false; }
    if (r.canceled) return;
    if (!r.ok) { $('picState').textContent = r.error; return; }
    newPicture(r.data, r.mime);
    if (r.shrunk && $('picReplace').hidden) $('picState').textContent = 'That picture was big, so Kindprep made a smaller copy. Now click Ask me about it.';
  });
  // A big pasted or dropped picture is made smaller here (at most 2400 pixels wide), instead of turned away.
  async function shrink(blob) {
    try {
      const probe = await createImageBitmap(blob); const k = Math.min(1, 2400 / probe.width); const w = Math.round(probe.width * k); const h = Math.round(probe.height * k); probe.close();
      const bmp = await createImageBitmap(blob, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); // a see-through schematic stays readable (JPEG has no see-through)
      g.drawImage(bmp, 0, 0); bmp.close();
      const u = c.toDataURL('image/jpeg', 0.88); const data = u.slice(u.indexOf(',') + 1);
      return data.length * 0.75 > 4.5 * 1024 * 1024 ? null : data;
    } catch { return null; }
  }
  // One picture from a paste or a drop, with the same messages for both.
  function takeFile(f, type) {
    if (!f) return;
    if (/hei[cf]/i.test(type || f.type) || /\.hei[cf]$/i.test(f.name || '')) { $('picState').textContent = 'Kindprep can\'t read iPhone photos (HEIC) yet. Open the photo in the Windows Photos app, click Save as, and pick JPG.'; return; }
    if (!/^image\/(png|jpeg|webp|gif)$/.test(type || f.type)) { $('picState').textContent = 'Kindprep can\'t use that. Use a PNG or JPG picture.'; return; }
    if (f.size > 4 * 1024 * 1024) { // the same size rule as Pick a picture file, so Claude takes it
      $('picState').textContent = 'That picture is big. Making a smaller copy...';
      shrink(f).then((data) => { if (!data) { $('picState').textContent = 'That picture is too big. Crop it, or take a screenshot of the part you want.'; return; } newPicture(data, 'image/jpeg'); if ($('picReplace').hidden) $('picState').textContent = 'Kindprep made a smaller copy of that big picture. Now click Ask me about it.'; });
      return;
    }
    const rd = new FileReader();
    rd.onload = () => { const s2 = String(rd.result); newPicture(s2.slice(s2.indexOf(',') + 1), type || f.type); };
    rd.readAsDataURL(f);
  }
  // Drag a picture file onto the Diagrams page.
  $('tab-diagram').addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); });
  $('tab-diagram').addEventListener('drop', (e) => { const f = e.dataTransfer?.files?.[0]; if (!f) return; e.preventDefault(); takeFile(f, f.type); });
  // A file dropped anywhere else would do nothing: say where pictures go.
  document.addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); });
  document.addEventListener('drop', (e) => {
    if (e.defaultPrevented || !e.dataTransfer?.files?.length) return; e.preventDefault();
    warn('To practice with a picture, drop it on the Diagram practice page.');
  });
  // Paste a screenshot anywhere on the Diagrams page.
  document.addEventListener('paste', (e) => {
    if (!$('tab-diagram').classList.contains('on')) return;
    const files = [...(e.clipboardData?.items || [])].filter((x) => x.kind === 'file');
    const item = files.find((x) => /^image\/(png|jpeg|webp|gif)$/.test(x.type));
    if (!item) {
      if (!files.length) return; // plain text pastes as usual
      e.preventDefault();
      takeFile(files[0].getAsFile(), files[0].type);
      return;
    }
    e.preventDefault();
    takeFile(item.getAsFile(), item.type);
  });

  $('picAsk').addEventListener('click', async () => {
    keyCheck(); if (!D.image || !picKey()) return;
    const mine = ++D.ask;
    D.busy = true; $('picAsk').disabled = true; $('picMore').disabled = true; $('picStop').hidden = false; $('picStop2').hidden = $('picQCard').hidden;
    picSay(onlyCodex() ? 'Looking at the picture. Codex can take up to a minute.' : 'Looking at the picture. This takes a few seconds.');
    const slow = setTimeout(() => { if (mine === D.ask) picSay('Still working. The AI is slow right now. Click Stop to cancel.'); }, 12000);
    let failed = false;
    try {
      let r; try { r = await api.vision.diagram($('picIv').value, D.image, $('picNote').value.trim() || (D.own ? D.own.q : ''), D.list.map((x) => x.q)); } // so More asks about other things
      catch { r = { ok: false, error: 'The AI couldn\'t look at the picture. Try again.' }; }
      if (mine !== D.ask || r.canceled) return; // a new picture was picked, or Stop was clicked
      if (!r.ok) { failed = true; picSay(r.error); $('picCardState').textContent = r.error; return; }
      // Added after the questions already here. Saved ones stay saved; Save again adds only the new ones.
      const had = D.list.length ? D.list : D.own ? [D.own] : [];
      const seen = new Set(had.map((x) => String(x.q).toLowerCase().trim()));
      const fresh = r.questions.filter((x) => !seen.has(String(x.q).toLowerCase().trim()));
      if (!fresh.length) { picSay('The AI asked the same questions again. Click More questions about this picture to try once more, or add a few words in What is it.'); return; }
      D.list = [...had, ...fresh]; D.i = had.length; D.saved = false; $('picSaveState').textContent = '';
      if (!D.saved) { $('picSave').disabled = false; saveLabel(); }
      picSay(`${plural(fresh.length, 'new question')} ready below.`); D.added = `${plural(fresh.length, 'new question')} added. You're on question ${had.length + 1} of ${had.length + fresh.length}.`;
      askLabel();
      $('picQCard').hidden = false; showQ(); saveLabel();
      $('picQCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } finally { clearTimeout(slow); if (mine === D.ask) { D.busy = false; $('picStop').hidden = true; $('picStop2').hidden = true; $('picAsk').disabled = !D.image || !picKey(); $('picMore').disabled = false; if (!failed) { $('picCardState').textContent = D.added || ''; D.added = ''; } } }
  });
  $('picStop').addEventListener('click', () => { api.vision.diagramStop(); D.ask++; D.busy = false; $('picStop').hidden = true; $('picStop2').hidden = true; $('picAsk').disabled = !D.image || !picKey(); $('picMore').disabled = false; picSay(`Stopped. Click ${$('picAsk').textContent} to try again.`); });
  $('picStop2').addEventListener('click', () => $('picStop').click());
  const DRILLS = ['tech', 'roast']; // Tech questions and Resume roast have their own pages
  function backToQuestions() {
    const f = D.from; if (!f) return;
    if (DRILLS.includes(f.ivId)) { window.RM.showTab(f.ivId); return; }
    window.RM.showTab('questions');
    if (window.IV && window.IV.showQuestion) window.IV.showQuestion(f.ivId, f.qId);
  }
  $('picMore').addEventListener('click', () => $('picAsk').click());
  // Back with new questions not saved: a nudge first (they stay here, but are easy to forget). A second click goes.
  $('picBack2').addEventListener('click', () => {
    if (unsaved() && !D.nudged && !$('picSave').hidden && !$('picSave').disabled) { D.nudged = true; $('picBackNote').textContent = 'Your new questions are not saved yet. Click Save at the bottom, or click Back again to leave them here for now.'; return; }
    D.nudged = false; $('picBackNote').textContent = ''; backToQuestions();
  });
  // With a question open, the top card shows just the picture. This brings back the ways to pick another one.
  function layout() {
    const open = !$('picQCard').hidden && !D.wantNew;
    $('picCard').classList.toggle('picopen', open); $('picOther').hidden = !open;
  }
  $('picOtherBtn').addEventListener('click', () => { D.wantNew = true; layout(); $('picPick').focus(); });
  function showQ() {
    const q = D.list[D.i]; if (!q) return;
    $('picCount').textContent = `Question ${D.i + 1} of ${D.list.length}`;
    $('picQ').textContent = q.q;
    $('picWhere').textContent = q.where ? `Look at ${q.where}` : '';
    $('picWhere').hidden = !q.where;
    $('picMine').value = q.mine || ''; $('picModel').hidden = true; $('picModel').textContent = ''; $('picHint').hidden = true;
    $('picCheck').hidden = true; $('picCheck').innerHTML = ''; $('picSayRow').hidden = true; $('picShow').textContent = 'Show the model answer';
    answered(false);
    $('picNext').textContent = D.i + 1 < D.list.length ? 'Next question' : 'Back to question 1'; $('picNext').hidden = D.list.length < 2;
    $('picSave').hidden = !D.list.some((x) => !x.own); // the file's own question is already in the list
    $('picBack').hidden = !D.from; $('picBack2').textContent = D.from && D.from.strip ? 'Show its question in the list' : 'Back to my questions'; D.nudged = false; $('picBackNote').textContent = '';
    layout();
    $('picMore').hidden = !picKey(); // more questions are added after these, right here
    $('picPrev').hidden = D.i === 0;
    $('picMineNote').hidden = D.list.length < 2 && !D.list.some((x) => !x.own);
  }
  // After the model answer shows, Next question is the one main button. Check my answer, More questions and Say it out loud stay quiet.
  // Say it out loud sits in the quiet row with More questions.
  { const quiet = document.querySelector('#picQCard .picquiet'); if (quiet && $('picSay').parentElement !== quiet) quiet.appendChild($('picSay')); }
  function answered(on) {
    const many = !$('picNext').hidden;
    $('picShow').classList.toggle('primary', !on || !many); $('picShow').classList.toggle('ghost', on && many);
    $('picNext').classList.toggle('primary', on && many); $('picNext').classList.toggle('ghost', !(on && many));
    if (!on) $('picSay').hidden = true;
  }
  $('picMine').addEventListener('input', () => { const q = D.list[D.i]; if (q) q.mine = $('picMine').value; }); // kept while she moves between questions
  $('picQThumbBtn').addEventListener('click', () => zoom(D.url));
  $('picZoom').addEventListener('click', () => zoom(D.url));
  $('picShow').addEventListener('click', () => {
    const q = D.list[D.i]; if (!q) return;
    // First click with nothing typed: a nudge. Second click shows it anyway.
    if (!$('picMine').value.trim() && $('picHint').hidden) { $('picHint').hidden = false; $('picMine').focus(); return; }
    $('picHint').hidden = true;
    $('picModel').textContent = q.answer || (q.own ? 'Your file has no answer for this question yet. Click More questions about this picture for ones with model answers.' : 'The AI gave no model answer for this one. Try the next question.');
    $('picModel').hidden = false;
    showCheck(q, $('picMine').value);
    $('picSay').hidden = !$('picIv').value; // say it out loud needs an interview (or About me) to save the question to
    answered(true);
  });
  // Quick feedback on a typed answer: which key words of the model answer she used, and which she left out.
  // Made right here from the words. Nothing is sent anywhere for it.
  const STOP = new Set('about above after again against because before being below between could doing during each first from further have having here into itself just more most other over same should some such than that their them then there these they this those through under until very were what when where which while will with would your yours also make made like used uses using into onto only both well'.split(' '));
  function keyTerms(text) {
    const seen = new Map();
    for (const m of String(text || '').matchAll(/[A-Za-z][A-Za-z0-9\-]{3,}|\d+(?:\.\d+)?\s?(?:%|[a-zA-Z]{1,3})?/g)) {
      const w = m[0].trim(); const k = w.toLowerCase(); if (STOP.has(k) || (k.length < 6 && !/\d|[A-Z]{2}/.test(w))) continue;
      if (!seen.has(k)) seen.set(k, { w, n: 0 }); seen.get(k).n += 1 + (/[A-Z]{2}|\d/.test(w) ? 1 : 0);
    }
    return [...seen.values()].sort((a, b) => b.n - a.n).slice(0, 8).map((x) => x.w);
  }
  function showCheck(q, mine) {
    const box = $('picCheck'); const said = String(mine || '').toLowerCase().trim();
    if (!q.answer || !said) { box.hidden = !q.answer; box.innerHTML = q.answer ? '<p class="small"><b>Your turn.</b> Type your answer above, then click Check my answer to see which key points you hit.</p>' : ''; $('picShow').textContent = 'Check my answer'; return; }
    const terms = keyTerms(q.answer); if (!terms.length) { box.hidden = true; return; }
    const stem = (w) => w.toLowerCase().replace(/(ing|ed|es|s)$/, '');
    const hit = terms.filter((t) => said.includes(stem(t))); const miss = terms.filter((t) => !hit.includes(t));
    const chips = (list, cls) => list.map((t) => `<span class="chip ${cls}">${esc(t)}</span>`).join('');
    const verdict = !miss.length ? 'You hit every key point. Nice work.' : hit.length >= miss.length ? 'Good start. Add the missing points and say it again.' : 'Read the model answer, then try again in your own words.';
    box.innerHTML = `<p class="small"><b>${esc(verdict)}</b></p>${hit.length ? `<p class="small checkline">You said ${chips(hit, 'good')}</p>` : ''}${miss.length ? `<p class="small checkline">Try to mention ${chips(miss, 'hot')}</p>` : ''}<p class="muted small">A quick word check, not an AI grade. Next question, or More questions about this picture, keeps you going.</p>`;
    box.hidden = false; $('picShow').textContent = 'Check my answer';
  }
  // Say it out loud with coaching: save this question (with the picture) to the picked interview, then practice it there.
  $('picSay').addEventListener('click', async () => {
    const q = D.list[D.i]; const ivId = q && q.own && D.from && DRILLS.includes(D.from.ivId) ? D.from.ivId : $('picIv').value; if (!q || !ivId) return;
    const b = $('picSay'); b.disabled = true; const t = b.textContent; b.textContent = 'Opening...';
    try {
      let qId = q.own && D.from && D.from.ivId === ivId ? D.from.qId : ''; let st = null;
      if (!qId) {
        const image = D.file ? { file: D.file } : D.image;
        const r = await api.vision.saveQuestions(ivId, image, [q], null, D.from && D.from.ivId === ivId ? D.from.qId : '');
        if (!r || !r.ok) { $('picSaveState').textContent = (r && r.error) || 'Could not save that question. Try again.'; return; }
        if (r.file) D.file = r.file; q.saved = true; st = r.state;
        const iv = ((st && st.interviews) || []).find((x) => x.id === (r.ivId || ivId));
        qId = (r.ids || [])[0] || (iv && (iv.questions.find((x) => x.text.toLowerCase().trim() === q.q.toLowerCase().trim()) || {}).id) || '';
      }
      if (!qId) { $('picSaveState').textContent = 'Could not find that question. Try Save first.'; return; }
      window.RM.showTab('practice');
      if (window.IV && window.IV.practiceNew) window.IV.practiceNew(ivId, qId, st);
    } finally { b.disabled = false; b.textContent = t; }
  });
  $('picPrev').addEventListener('click', () => { if (D.i > 0) { D.i -= 1; showQ(); $('picMine').focus(); } });
  $('picNext').addEventListener('click', () => { D.i = D.i + 1 < D.list.length ? D.i + 1 : 0; showQ(); $('picMine').focus(); });
  $('picSave').addEventListener('click', () => saveNow());
  async function saveNow() {
    const ivId = $('picIv').value;
    if (!D.list.length || D.saved || !ivId || D.saving) return;
    const toSave = D.list.filter((x) => !x.own && !x.saved); if (!toSave.length) { D.saved = true; return; }
    $('picSave').disabled = true; $('picSaveState').textContent = 'Saving...'; D.saving = true;
    const image = D.file ? { file: D.file } : D.image; const mine = D.open;
    let r; try { r = await api.vision.saveQuestions(ivId, image, toSave, null, D.from && D.from.ivId === ivId ? D.from.qId : ''); } finally { D.saving = false; }
    if (r && r.ok) toSave.forEach((x) => { x.saved = true; }); // saved even if More added new questions meanwhile
    if (mine !== D.open) { if (window.IV && window.IV.reload) window.IV.reload(); return; } // a new picture came in meanwhile; the save still counts
    if (!r || !r.ok) { $('picSave').disabled = false; $('picSaveState').textContent = (r && r.error) || 'Could not save. Try again.'; return; }
    // A second save (after More questions) adds to what Undo takes back, so Undo never leaves some behind.
    if (D.savedIv !== (r.ivId || ivId)) D.savedIds = [];
    D.savedIds = [...D.savedIds, ...(r.ids || [])]; D.savedIv = r.ivId || ivId;
    if (r.file) D.file = r.file; // a pasted picture now has a file, so the next save reuses it
    D.saved = !unsaved();
    if (D.saved) $('picSave').textContent = `Saved to ${ivName() || 'my interview'}`; else { $('picSave').disabled = false; saveLabel(); }
    $('picSaveState').textContent = (r.added ? `Added ${plural(r.added, 'question')} to this interview, with this picture. To take them out later, use the Remove link under the picture there.` : 'They were already there.')
      + (D.saved ? '' : ' The newest questions are not saved yet.');
    $('picUndo').hidden = !D.savedIds.length; $('picShowSaved').hidden = !(r.ids || []).length;
    D.firstSaved = (r.ids || [])[0] || '';
    askLabel();
    if (window.IV && window.IV.reload) window.IV.reload();
  }

  $('picShowSaved').addEventListener('click', () => {
    window.RM.showTab('questions');
    if (window.IV && window.IV.showQuestion) window.IV.showQuestion(D.savedIv, D.firstSaved);
  });
  // Undo save: takes back only the questions this Save added.
  $('picUndo').addEventListener('click', async () => {
    if (!D.savedIds.length) return;
    const r = await api.vision.unsaveQuestions(D.savedIv, D.savedIds);
    if (!r || !r.ok) { $('picSaveState').textContent = (r && r.error) || 'Could not take them back out. Try again.'; return; }
    D.list.forEach((x) => { x.saved = false; });
    D.saved = false; hideSaved(); saveLabel(); askLabel();
    $('picSaveState').textContent = r.stayed ? `Took ${r.removed} back out. ${r.stayed} stayed because you already practiced or kept an answer for them.` : 'Took them back out.';
    if (window.IV && window.IV.reload) window.IV.reload();
  });

  // Opened from a question's picture on the Interview questions page. With own (that question and the file's
  // answer), it opens on that question first; Ask adds more questions about the picture. Without it, it asks right away.
  // from: 'strip' when picked from the row of saved pictures; otherwise the question it was opened from.
  function openPicture(args) {
    // The same picture is already open: just go there, on that question if it's in the list.
    if (args && args.file && args.file === D.file && D.list.length) {
      window.RM.showTab('diagram');
      const k = args.own ? D.list.findIndex((x) => x.q === args.own.q) : -1; if (k >= 0) { D.i = k; showQ(); }
      return;
    }
    if (unsaved() || typed()) { window.RM.showTab('diagram'); confirmReplace(() => openNow(args)); return; }
    openNow(args);
  }
  async function openNow({ file, ivId, qId, note, from = undefined, own = null }) {
    const mine = ++D.open; // a second click while this one loads wins
    const x = await loadFile(file);
    if (mine !== D.open) return;
    if (!x) { warn('This picture is missing.'); return; }
    setPicture({ file }, x.url); // the main process reads the file itself, so the page doesn't keep a copy
    D.file = file; D.qId = qId || '';
    D.from = qId ? { ivId, qId, strip: from === 'strip' } : null;
    await fillIv(ivId);
    if (mine !== D.open) return;
    window.RM.showTab('diagram');
    if (own && own.q) {
      D.own = own; D.list = [own]; D.i = 0; $('picNote').value = '';
      askLabel();
      $('picState').textContent = ''; $('picCardState').textContent = 'This is your question from the list. Click More questions about this picture for new ones.';
      $('picQCard').hidden = false; showQ(); saveLabel(); keyCheck();
      $('picQCard').scrollIntoView({ block: 'start' }); $('picMine').focus({ preventScroll: true });
      return;
    }
    $('picNote').value = note ? String(note).slice(0, 300) : '';
    if (picKey()) $('picAsk').click(); else keyCheck();
  }
  fillIv();
  // Fresh list each time the Diagrams page opens, so a new interview shows up.
  new MutationObserver(() => { if ($('tab-diagram').classList.contains('on')) fillIv(); else if (D.saved) hideSaved(); }).observe($('tab-diagram'), { attributes: true, attributeFilter: ['class'] });

  // ---------- Screen help ----------
  function settings(s) {
    S = s || {};
    const on = Boolean(S.screenHelp);
    $('screenHelpOn').checked = on;
    $('screenTools').hidden = !on; $('screenOffNote').hidden = on;
    $('screenReminder').hidden = !on || Boolean(S.screenHelpSeen); // shown once, until Got it
    $('screenRule').hidden = !on || !S.screenHelpSeen; // then one short line, folded away
    document.body.classList.toggle('screenon', on); // Answer about screen in the top bar, during a call
    const hold = S.screenMode === 'hold';
    $('screenGo').textContent = hold ? 'Capture only' : 'Answer about screen';
    $('screenNow').hidden = !hold || !held;
    const key = S.screenAccelerator;
    $('screenKeyNote').innerHTML = (key ? `<span class="keyline">During a call you can also press <kbd>${esc(key)}</kbd> from Teams or Zoom.${hold ? ' Press once to capture, again to answer.' : ''}</span>`
      + '<span class="keyline">The key takes the screen your mouse is on.</span>' : '')
      + `<span class="keyline">To stop an answer, click Stop${S.panicAccelerator ? ` or press <kbd>${esc(S.panicAccelerator)}</kbd>. That key also hides the captions until you press it again` : ''}.</span>`;
    $('screenAutoStop').hidden = !(on && S.screenAuto);
    $('screenWhenRow').hidden = !(on && S.screenAuto); // only when Capture by itself is on, so it's never missed
    $('screenWhen').textContent = S.screenAuto
      ? 'Capture by itself is on. During a call Kindprep checks the screen every 10 seconds, and a red sign shows over every app.'
      : 'Not capturing now. Kindprep captures only when you ask.';
    $('screenAuto').disabled = !on; $('screenAutoNote').hidden = on;
    askCan();
    autoLoop();
  }
  $('screenHelpOn').addEventListener('change', () => {
    // Turning it on shows the reminder again, so it's there before each interview.
    if (!$('screenHelpOn').checked) api.vision.screenStop(); // off means off: an answer on its way stops too
    window.RM.save($('screenHelpOn').checked ? { screenHelp: true, screenHelpSeen: false } : { screenHelp: false, screenAuto: false });
  });
  $('screenReminderOk').addEventListener('click', () => window.RM.save({ screenHelpSeen: true }));
  $('screenReminderOff').addEventListener('click', () => window.RM.save({ screenHelp: false, screenAuto: false }));
  $('screenMore').addEventListener('click', () => { window.RM.showTab('settings'); if (window.setSection) window.setSection('trigger'); setTimeout(() => $('screenSettings')?.scrollIntoView({ block: 'start' }), 60); });
  let qT = 0;
  $('screenQ').addEventListener('input', () => { clearTimeout(qT); qT = setTimeout(() => api.vision.setQuestion($('screenQ').value.trim()), 150); });
  $('screenQ').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $(held && S.screenMode === 'hold' ? 'screenNow' : 'screenGo').click(); } });

  const inCall = () => document.body.classList.contains('incall');
  async function go(mode) {
    if ((busy && mode !== 'hold') || !keyCheck()) return;
    if (mode !== 'hold') { busy = true; $('screenGo').disabled = true; } // a double-click takes one screenshot, not two
    let r;
    try {
      // In a call: what she typed, or else their last question (the same one a tap answers).
      if (mode === 'answer' && inCall()) { api.vision.setQuestion($('screenQ').value.trim()); r = await api.vision.screenCall(); }
      else r = await api.vision.screenGo(liveNow(), $('screenQ').value.trim(), mode);
    } catch { r = { ok: false, error: 'Kindprep couldn\'t take a screenshot. Try again.' }; }
    if (r && !r.ok && !r.canceled) { busy = false; $('screenGo').disabled = !hasKey(); if (r.error) $('screenState').textContent = r.error; } // canceled: a newer capture or Stop handles the state
  }
  $('screenGo').addEventListener('click', () => go(S.screenMode === 'hold' ? 'hold' : 'answer'));
  $('screenCallBtn').addEventListener('click', () => go('answer')); // the top bar, during a call
  $('screenNow').addEventListener('click', () => go('held'));
  $('screenShotZoom').addEventListener('click', () => zoom(shotUrl));
  $('screenStop').addEventListener('click', () => api.vision.screenStop());
  $('screenAutoStop').addEventListener('click', () => window.RM.save({ screenAuto: false }));
  $('screenFactsGo').addEventListener('click', () => window.RM.showTab('facts'));
  $('liveIv') && $('liveIv').addEventListener('change', screenFacts);
  let slowT = 0;

  // A short sign inside Kindprep after each capture (the sign over every app comes from the main process).
  let flashT = 0;
  function flash() {
    clearTimeout(flashT);
    $('captureSignText').textContent = 'Kindprep took one screenshot'; $('captureSign').hidden = false;
    flashT = setTimeout(() => { $('captureSign').hidden = true; }, 1500);
  }

  api.onScreenHelp((m) => {
    if (!m) return;
    if (m.state === 'shot') {
      flash();
      $('screenShotNo').hidden = !m.screenNo; $('screenShotNo').textContent = m.screenNo ? `Captured ${m.screenNo}. Click the screenshot to check it.` : '';
      if (shotUrl) URL.revokeObjectURL(shotUrl);
      shotUrl = blobUrl(m.image.data, m.image.mime); $('screenShot').src = shotUrl;
      $('screenOut').hidden = false;
      if (m.held) {
        held = true;
        $('screenAnswer').textContent = '';
        $('screenState').textContent = 'Screenshot taken. Type their question if you like, then click Answer from this screenshot.';
        $('screenNow').hidden = false;
        clearTimeout(heldT); // the saved screenshot is kept 3 minutes, like the key
        heldT = setTimeout(() => { if (held) { held = false; $('screenNow').hidden = true; $('screenState').textContent = 'That screenshot is too old. Capture again.'; } }, 180000);
      }
    } else if (m.state === 'start') {
      busy = true; answer = ''; held = false; $('screenNow').hidden = true;
      $('screenAnswer').textContent = ''; $('screenOut').hidden = false;
      $('screenAsked').hidden = false;
      $('screenAsked').textContent = m.question ? `${m.heardFrom === 'them' ? 'Heard' : 'You asked'}: ${m.question}` : 'No question yet, so it says what the screen shows.';
      $('screenState').textContent = 'Answering from your prep...'; $('screenAnswer').setAttribute('aria-busy', 'true');
      $('screenGo').disabled = true; $('screenStop').hidden = false;
      clearTimeout(slowT); slowT = setTimeout(() => { if (busy && !answer) $('screenState').textContent = 'Still working. The AI is slow right now. Click Stop to cancel.'; }, 10000);
    } else if (m.state === 'text') {
      answer += m.text; $('screenAnswer').textContent = answer; // each piece adds to the answer
      if (/^Still working/.test($('screenState').textContent)) $('screenState').textContent = 'Answering from your prep...';
    } else if (m.state === 'done') {
      busy = false; $('screenGo').disabled = !hasKey(); $('screenStop').hidden = true; clearTimeout(slowT);
      $('screenAnswer').setAttribute('aria-busy', 'false');
      $('screenState').textContent = `Answer ready below. Done in ${(m.totalMs / 1000).toFixed(1)} seconds.`;
      // The next screenshot starts with an empty question, unless she typed a new one meanwhile (or it was an automatic answer).
      if (m.from !== 'auto' && m.question === $('screenQ').value.trim()) { $('screenQ').value = ''; api.vision.setQuestion(''); }
    } else if (m.state === 'cleared') {
      held = false; clearTimeout(heldT); $('screenNow').hidden = true;
      if (!busy) $('screenState').textContent = 'Stopped. The waiting screenshot was cleared. Capture again when you need it.';
    } else if (m.state === 'error') {
      busy = false; $('screenGo').disabled = !hasKey(); $('screenStop').hidden = true; clearTimeout(slowT); $('screenAnswer').setAttribute('aria-busy', 'false'); $('screenState').textContent = m.error;
    }
  });

  // Capture by itself: every 10 seconds a tiny look at the screen, only during a call (the main process checks).
  // A new answer only when the screen changed, never while one is on the way.
  function autoLoop() {
    if (!(S.screenHelp && S.screenAuto)) { clearInterval(autoTimer); autoTimer = 0; return; }
    if (autoTimer) return;
    autoTimer = setInterval(async () => {
      if (busy || !inCall()) return; // only during a call
      const r = await api.vision.screenChanged(false);
      if (r && r.ok && r.changed && !busy) api.vision.screenAuto(liveNow());
    }, 10000);
  }

  // Keys can change in Settings: check again each time Live call or the Diagrams page opens.
  for (const id of ['tab-live', 'tab-diagram']) { const t = $(id); if (t) new MutationObserver(() => { if (t.classList.contains('on')) askCan(); }).observe(t, { attributes: true, attributeFilter: ['class'] }); }

  // ---------- Practice: Interviewer asks about my screen ----------
  // One screenshot (Kindprep steps aside for a moment), then the AI writes questions an interviewer might ask while
  // pointing at it. The first one is saved to the interview with the screenshot and becomes the question to answer now,
  // with the normal Start answering and coaching. The rest wait for Ask another.
  const P = { busy: false, ivId: '', image: null, file: '', rest: [], asked: [], q: null };
  const psay = (t) => { $('ivScreenState').textContent = t; };
  function pracButtons() { for (const id of ['ivScreenAsk', 'ivScreenAgain', 'ivScreenPick']) $(id).disabled = P.busy; }
  async function pracStart(fromFile) {
    if (P.busy) return;
    const ivId = (window.IV && window.IV.practiceSet && window.IV.practiceSet()) || '';
    if (!ivId) { psay('Pick one of your interviews at the top first. The question is saved to it, so you can practice it again.'); return; }
    if (!picKey()) { psay('This needs a Claude, Gemini or ChatGPT (OpenAI) API key, or Codex. Add one in Settings.'); return; }
    P.busy = true; pracButtons(); $('ivScreenAnswer').hidden = true;
    try {
      let r;
      if (fromFile) { psay(''); r = await api.vision.pickImage(); if (r && r.canceled) return; }
      else { psay('Taking a screenshot...'); r = await api.vision.grab(); if (r && r.busy) return; }
      if (!r || !r.ok) { psay((r && r.error) || 'Kindprep couldn\'t take a screenshot. Try again.'); return; }
      Object.assign(P, { ivId, image: { data: r.data, mime: r.mime }, file: '', rest: [], asked: [], q: null });
      await pracNext();
    } catch { psay('Something went wrong. Try again.'); } finally { P.busy = false; pracButtons(); }
  }
  async function pracNext() {
    const image = P.file ? { file: P.file } : P.image;
    if (!P.rest.length) {
      psay(onlyCodex() ? 'Looking at it. Codex can take up to a minute.' : 'Looking at it. This takes a few seconds.');
      const r = await api.vision.diagram(P.ivId, image, '', P.asked);
      if (!r || !r.ok) { if (!(r && r.canceled)) psay((r && r.error) || 'The AI couldn\'t look at the picture. Try again.'); return; }
      const seen = new Set(P.asked.map((x) => x.toLowerCase().trim()));
      P.rest = r.questions.filter((x) => !seen.has(x.q.toLowerCase().trim()));
      if (!P.rest.length) { psay('The AI asked the same question again. Click Ask another about it to try once more.'); return; }
    }
    const q = P.rest.shift(); P.asked.push(q.q);
    const s = await api.vision.saveQuestions(P.ivId, image, [q]);
    if (!s || !s.ok) { psay((s && s.error) || 'Kindprep couldn\'t save that question. Try again.'); return; }
    if (s.file) P.file = s.file;
    const iv = ((s.state && s.state.interviews) || []).find((x) => x.id === (s.ivId || P.ivId));
    const qId = (s.ids || [])[0] || (iv && (iv.questions.find((x) => x.text.toLowerCase().trim() === q.q.toLowerCase().trim()) || {}).id) || '';
    P.q = { ...q, id: qId }; P.ivId = s.ivId || P.ivId;
    if (window.IV && window.IV.practiceNew && qId) window.IV.practiceNew(P.ivId, qId, s.state);
    $('ivScreenMore').hidden = false; $('ivScreenAnswer').hidden = true; $('ivScreenModel').textContent = 'Show the model answer';
    psay(`Your question is above, with the screenshot.${q.where ? ` Look at ${q.where}.` : ''} Click Start answering when you're ready. It's saved to your questions too.`);
    const top = $('ivQ'); if (top) top.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  $('ivScreenAsk').addEventListener('click', () => pracStart(false));
  $('ivScreenPick').addEventListener('click', () => pracStart(true));
  $('ivScreenAgain').addEventListener('click', async () => {
    if (P.busy || !P.image) return;
    P.busy = true; pracButtons();
    try { await pracNext(); } catch { psay('Something went wrong. Try again.'); } finally { P.busy = false; pracButtons(); }
  });
  $('ivScreenModel').addEventListener('click', () => {
    if (!P.q) return;
    const box = $('ivScreenAnswer'); const open = !box.hidden;
    box.textContent = P.q.answer || 'The AI gave no model answer for this one. Click Ask another about it.';
    box.hidden = open; $('ivScreenModel').textContent = open ? 'Show the model answer' : 'Hide the model answer';
  });
  // Another question picked: the screen question's buttons and model answer go, so they never sit under the wrong question.
  const pracLeft = () => { if (P.q && $('ivPick').value !== P.q.id) { $('ivScreenMore').hidden = true; $('ivScreenAnswer').hidden = true; psay(''); } };
  $('ivPick').addEventListener('change', pracLeft);
  $('ivNext').addEventListener('click', () => setTimeout(pracLeft, 0));
  $('ivSet').addEventListener('change', pracLeft);

  window.Vision = { settings, openPicture, showPicture, zoomFile, interviewAdded };
  api.getSettings().then((s) => { if (s && !Object.keys(S).length) settings(s); }).catch(() => {});
})();
