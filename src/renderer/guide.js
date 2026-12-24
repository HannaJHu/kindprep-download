// First-run setup guide. One small step at a time, in plain words.
// It opens by itself until you finish it, and again from "Setup guide" in the sidebar.
(function () {
  const $ = (id) => document.getElementById(id);
  const api = window.rm;
  const dlg = $('guide'); const body = $('guideBody');
  let step = 0;

  const keyField = (id, label, placeholder) => `<label>${label}<input id="${id}" type="password" placeholder="${placeholder}"></label>`;
  const link = (url, text) => `<button type="button" class="linkbtn" data-go="${url}">${text}</button>`;
  // What is still missing, in plain words.
  const left = () => { const S = window.RM.S || {}; const k = window.RM.KEYS || {}; return [!hasAi() && 'An AI key', (S.sttEngine === 'deepgram' ? !k.deepgram : !window.RM.MODEL.ready) && (window.RM.MODEL.busy ? 'Speech-to-text (still downloading)' : 'Speech-to-text'), (S.factSheet || '').trim().length < 200 && 'More about you in My facts'].filter(Boolean); };
  const hasAi = () => { const k = window.RM.KEYS || {}; return Boolean(k.anthropic || k.groq || k.gemini || k.openai); };
  // Returns true when saved, false when it could not be saved, and null when the box was empty.
  async function saveKey(name, inputId, msgId) {
    const v = $(inputId).value.trim(); if (!v) return null;
    const r = await api.setKey(name, v);
    $(msgId).textContent = r.ok ? 'Saved.' : (r.error || 'Could not save.');
    $(msgId).className = r.ok ? 'ok-msg' : 'warn-msg';
    if (r.ok) $(inputId).value = ''; // a bad paste stays in the box with the reason next to it, so she can fix it
    await window.RM.refreshKeys();
    return r.ok;
  }

  const STEPS = [
    {
      title: 'Welcome to Kindprep',
      html: () => `<p class="lead">Kindprep listens to your calls and shows you what to say, in your own voice. Let's set it up together. It takes about 10 minutes.</p>
        <p>First, tell it a little about you.</p>
        <label>Your name<input id="gName" type="text" maxlength="60" autocomplete="off" placeholder="Sam Lee"></label>
        <label>What you do or study<input id="gField" type="text" maxlength="80" autocomplete="off" placeholder="nursing student"></label>
        <p class="muted small">Answers and practice questions will fit this field. You can change it any time in Settings.</p>`,
      after: () => { $('gName').value = window.RM.S?.userName || ''; $('gField').value = window.RM.S?.field || ''; },
      next: async () => { await window.RM.save({ userName: $('gName').value.trim(), field: $('gField').value.trim() }); return true; },
    },
    {
      title: 'Pick who writes your answers',
      html: () => `<p class="lead">You need one key. A key is like a password that lets Kindprep use an AI for you. You pay the AI company, never Kindprep.</p>
        <p><b>Free to start, Groq.</b> Sign in, click <b>Create API Key</b>, copy it and paste it here. ${link('https://console.groq.com/keys', 'Open Groq')}</p>
        ${keyField('gKeyQ', 'Groq key', 'gsk_...')}
        <p><b>Best answers, Claude.</b> Costs about 1 cent an answer. Add $5 under Billing, then make a key. A Claude Pro plan doesn't include one. ${link('https://console.anthropic.com/settings/keys', 'Open Claude')}</p>
        ${keyField('gKeyA', 'Claude API key', 'sk-ant-...')}
        <details class="setfold"><summary>Use Gemini or ChatGPT instead</summary>
          <p><b>Gemini.</b> Don't use a free Gemini key for private things. Google may use what you send. ${link('https://aistudio.google.com/apikey', 'Open Google AI Studio')}</p>
          ${keyField('gKeyG', 'Gemini key', 'Paste your Gemini key')}
          <label>This key is from<select id="gKind"><option value="studio">Google AI Studio</option><option value="vertex">Google Cloud express mode</option></select></label>
          <p><b>ChatGPT.</b> A ChatGPT plan is not an API key. You need credit under Billing. ${link('https://platform.openai.com/api-keys', 'Open OpenAI')}</p>
          ${keyField('gKeyO', 'OpenAI API key', 'sk-...')}
        </details>
        <p id="gMsgA" class="muted" role="status">${hasAi() ? 'You already saved a key.' : ''}</p>
        <p class="muted small">At $2 a day, Kindprep stops using paid AIs until tomorrow. You can change that in Settings. These are estimates, so also check your bill on each company's site.</p>`,
      after: () => { $('gKind').value = window.RM.S?.geminiKind || 'studio'; },
      next: async () => {
        await window.RM.save({ geminiKind: $('gKind').value });
        const added = [];
        for (const [n, id, t] of [['groq', 'gKeyQ', 'groq'], ['anthropic', 'gKeyA', 'claude'], ['gemini', 'gKeyG', 'gemini'], ['openai', 'gKeyO', 'openai']]) {
          const r = await saveKey(n, id, 'gMsgA'); if (r === false) return false; if (r) added.push([n, t]);
        }
        if (added.length) {
          // Really try each new key, so a wrong one is found now and not in a call.
          $('gMsgA').textContent = 'Checking your key...'; $('gMsgA').className = 'muted';
          const r = await api.testKeys();
          const bad = added.find(([, t]) => r[t] && !r[t].ok);
          if (bad) { $('gMsgA').textContent = `That key didn't work. ${r[bad[1]].msg} Paste it again, or click Skip for now.`; $('gMsgA').className = 'warn-msg'; return false; }
        }
        if (!hasAi()) { $('gMsgA').textContent = 'Paste at least one key, or click Skip for now.'; $('gMsgA').className = 'warn-msg'; return false; }
        if (added.length && !window.RM.KEYS.anthropic) await api.setAiPlan('cheapest'); // no Claude key: use the AI they do have
        return true;
      },
    },
    {
      title: 'Let it hear the call',
      html: () => `<p class="lead">Speech-to-text turns voices into words. Deepgram hears best, and new accounts get $200 of free credit.</p>
        <ol><li>Sign up at Deepgram. ${link('https://console.deepgram.com', 'Open Deepgram')}</li><li>Click <b>API Keys</b>, create one, and copy it.</li><li>Paste it here.</li></ol>
        ${keyField('gKeyD', 'Deepgram key', 'Paste your Deepgram key')}<p id="gMsgD" class="muted" role="status">${window.RM.KEYS.deepgram ? 'Already saved.' : ''}</p>
        <p><b>No Deepgram? Use the free one.</b> It runs on this laptop, so the sound never leaves it. It hears a little less well and needs one 310 MB download.</p>
        <div class="row"><button id="gLocal" type="button" class="ghost">Use the free one on this laptop</button></div><p id="gMsgL" class="muted" role="status">${window.RM.S?.sttEngine === 'local' ? (window.RM.MODEL.ready ? 'You picked the free one, and it is ready.' : window.RM.MODEL.busy ? 'Downloading now.' : 'You picked the free one, but it is not downloaded yet.') : ''}</p>`,
      after: () => $('gLocal').addEventListener('click', async () => {
        $('gLocal').disabled = true; if (window.RM.MODEL.ready) { await window.RM.save({ sttEngine: 'local' }); $('gLocal').disabled = false; $('gMsgL').className = 'ok-msg'; $('gMsgL').textContent = 'Ready. Kindprep can hear you.'; return; }
        $('gMsgL').className = 'muted'; $('gMsgL').textContent = 'Downloading. This can take a few minutes. You can click Next while it runs.';
        const r = await window.RM.getModel(); const m = $('gMsgL'); if (!m) return; // she is on another step by now
        $('gLocal').disabled = false; m.className = r.ok ? 'ok-msg' : 'warn-msg'; m.textContent = r.ok ? 'Ready. Kindprep can hear you.' : `The download stopped. ${r.error} Click the button to try again.`;
      }),
      next: async () => {
        const r = await saveKey('deepgram', 'gKeyD', 'gMsgD'); if (r === false) return false;
        if (r) {
          await window.RM.save({ sttEngine: 'deepgram' });
          $('gMsgD').textContent = 'Checking your key...'; const t = await api.testKeys();
          if (t.deepgram && !t.deepgram.ok) { $('gMsgD').textContent = `That key didn't work. ${t.deepgram.msg}`; $('gMsgD').className = 'warn-msg'; return false; }
        }
        return true;
      },
    },
    {
      title: 'Bring in your Claude chats (optional)',
      html: () => `<p class="lead">This is how Kindprep learns about you, from chats you already had. No Claude account? Skip this.</p>
        <ol><li>On claude.ai in a web browser, open <b>Settings</b>, then <b>Privacy</b>, then <b>Export data</b>.</li>
        <li>You get an email with a download link. Download the .zip file. If there are several (000, 001 ...), download them all.</li>
        <li>Click the first button and pick the .zip file. If there are several, hold <b>Ctrl</b> and click each one.</li>
        <li>Already unzipped it? Click the second button and pick that folder instead.</li></ol>
        <div class="row"><button id="gImport" class="primary">Import .zip files</button><button id="gImportFolder" class="ghost">Import an unzipped folder</button></div>
        <p id="gMsgI" class="muted"></p>
        <p class="muted small">Email not here yet? Click "Skip for now". Home will remind you.</p>`,
      after: () => {
        const run = async (kind) => {
          $('gMsgI').textContent = 'Reading. Big exports can take a minute...'; $('gMsgI').className = 'muted';
          const r = await api.lib.importExport(kind);
          $('gMsgI').textContent = r.canceled ? '' : r.ok ? `Done. You now have ${r.chats} ${r.chats === 1 ? 'chat' : 'chats'} in your library.` : r.error;
          if (r.ok) { window.RM.showCatalog(await api.lib.catalog()); window.RM.refreshHome(); }
          $('gMsgI').className = r.ok ? 'ok-msg' : 'muted';
        };
        $('gImport').addEventListener('click', () => run('files'));
        $('gImportFolder').addEventListener('click', () => run('folder'));
      },
      next: async () => true,
    },
    {
      title: 'Your facts',
      html: () => `<p class="lead">This is the most important step. Answers are built from what you write here. Always check names and numbers before you say them.</p>
        <label>Paste your resume, or type a few lines about you<textarea id="gFacts" rows="8" placeholder="Where I study or work, jobs I had, things I did, and any numbers"></textarea></label>
        <p class="muted small">You can add more later in <b>My facts</b>. It can also write a draft from your files and chats.</p>`,
      after: () => { $('gFacts').value = window.RM.S?.factSheet || ''; },
      next: async () => { if ($('gFacts').value.trim() !== (window.RM.S?.factSheet || '').trim()) await window.RM.save({ factSheet: $('gFacts').value.trim() }); return true; },
    },
    {
      title: 'Teach it your voice (later is fine)',
      html: () => `<p class="lead">Record 3 short answers, and what Kindprep writes will sound like you.</p>
        <p>You do this on the <b>My voice</b> page. Open it now, or do it any time from the menu on the left.</p>
        <div class="row"><button id="gVoice" type="button" class="ghost">Open My voice now</button></div>
        <p class="muted small">To come back here, click <b>Setup guide</b> at the bottom of the menu.</p>`,
      after: () => $('gVoice').addEventListener('click', () => { dlg.close(); window.RM.showTab('voice'); }),
      next: async () => true,
    },
    {
      title: () => (left().length ? 'Almost ready' : "You're ready"),
      html: () => `${left().length ? `<p class="lead">Still to do. ${left().map((x) => `<b>${x}</b>`).join(', ')}. Click Back to do it now, or find it later on Home.</p>` : ''}
        <p><b>Practice alone.</b> Open <b>Practice out loud</b>, answer a question out loud, and get one thing to fix. This is the best place to begin.</p>
        <p><b>On a call.</b> You need another person, like a friend on Zoom.</p>
        <ol><li>Tell everyone you use Kindprep, and check that the rules allow it.</li><li>Put on <b>headphones</b> and click <b>Start call</b>.</li>
        <li>When they ask something, tap <b>Right Ctrl</b> or click <b>Get answer</b> on your screen. Your answer shows as captions.</li>
        <li>Yellow wavy numbers mean "double check this".</li></ol>
        <p class="muted small">The captions are left out when you share your screen. You can change that in Settings, Shortcuts and screen help.</p>`,
      next: async () => { await window.RM.save({ setupDone: true }); return true; },
    },
  ];

  function render() {
    const s = STEPS[step];
    body.innerHTML = `<h2>${typeof s.title === 'function' ? s.title() : s.title}</h2>${s.html()}`;
    s.after?.();
    body.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => api.openLink(b.dataset.go)));
    $('gBack').hidden = !step; // no empty slot on step 1
    // Small dots for the steps. The words stay for screen readers.
    const last = step >= STEPS.length - 1;
    $('gStep').innerHTML = last ? '' : `<span class="gdots" aria-hidden="true">${STEPS.map((_, i) => `<i class="${i === step ? 'on' : i < step ? 'done' : ''}"></i>`).join('')}</span><span class="sr">Step ${step + 1} of ${STEPS.length}</span>`;
    $('gNext').textContent = step === STEPS.length - 1 ? 'Finish' : step === 0 ? "Let's start" : 'Next';
    $('gSkip').style.display = step === 0 || step === STEPS.length - 1 ? 'none' : '';
  }
  async function go(delta, runNext) {
    if (runNext) {
      $('gNext').disabled = true; let ok = true;
      try { ok = (await STEPS[step].next()) !== false; } finally { $('gNext').disabled = false; }
      if (!ok) return; // e.g. a pasted key that could not be saved: the reason shows on this step
    }
    step += delta;
    if (step >= STEPS.length) { dlg.close(); window.RM.refreshHome(); return; }
    render();
  }
  $('gNext').addEventListener('click', () => go(1, true));
  $('gSkip').addEventListener('click', () => go(1, false));
  // The X: close the guide. It won't open by itself again; reopen it any time from "Setup guide" in the sidebar.
  $('gClose').addEventListener('click', () => { try { localStorage.setItem('rmGuideClosed', '1'); } catch { /* ignore */ } dlg.close(); });
  $('gBack').addEventListener('click', () => { if (step > 0) go(-1, false); });
  // Closing with Esc counts as "later": it opens again next time until finished.
  dlg.addEventListener('close', () => window.RM.refreshHome());

  window.Guide = { refresh() { if (dlg.open && step === STEPS.length - 1) render(); }, open(at = 0) { step = at; render(); if (!dlg.open) dlg.showModal(); $('gNext').focus(); } }; // focus the next step, not the ×

  // The privacy notice comes first, once. Esc can't skip it: closing the window is the way to say no.
  const NOTICE = '2026-12';
  const privacy = () => new Promise((done) => {
    const d = $('privacyDlg'); const ok = $('privacyOk'); const goBtn = $('privacyGo');
    ok.checked = false; goBtn.disabled = true;
    ok.addEventListener('change', () => { goBtn.disabled = !ok.checked; });
    $('privacyMore').addEventListener('click', () => api.openLink('https://github.com/HannaJHu/kindprep-download/blob/main/PRIVACY.md'));
    d.addEventListener('cancel', (e) => e.preventDefault());
    d.addEventListener('close', () => { if (!agreed) d.showModal(); });
    let agreed = false;
    goBtn.addEventListener('click', async () => { agreed = true; await window.RM.save({ privacySeen: NOTICE }); d.close(); done(); });
    d.showModal(); ok.focus();
  });

  // First launch: open by itself until the guide is finished. Waits until the main screen has loaded its settings.
  const autoOpen = async (tries = 0) => {
    if (!window.RM || !window.RM.S) { if (tries < 40) setTimeout(() => autoOpen(tries + 1), 250); return; }
    const s = await api.getSettings();
    if (!s.privacySeen) await privacy();
    if (s.setupDone) return;
    try { if (localStorage.getItem('rmGuideClosed') === '1') return; } catch { /* ignore */ }
    window.Guide.open(0);
  };
  autoOpen();
})();
