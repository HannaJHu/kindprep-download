// First-run setup guide. One small step at a time, in plain words.
// It opens by itself until you finish it, and again from "Setup guide" in the sidebar.
(function () {
  const $ = (id) => document.getElementById(id);
  const api = window.rm;
  const dlg = $('guide'); const body = $('guideBody');
  let step = 0; let busy = false; let offs = []; // offs: things to stop when a step is left (the mic, listeners)

  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const keyField = (id, label, placeholder) => `<label>${label}<input id="${id}" type="password" autocomplete="off" placeholder="${placeholder}"></label>`;
  const link = (url, text, cls = 'linkbtn') => `<button type="button" class="${cls}" data-go="${url}">${text}</button>`;
  const first = () => (window.RM.S?.userName || '').trim().split(/\s+/)[0];
  const hasAi = () => { const k = window.RM.KEYS || {}; return Boolean(k.anthropic || k.groq || k.gemini || k.openai); };
  const codes = () => Boolean(window.RM.FREE?.on); const onFree = () => Boolean(window.RM.FREE?.have && !window.RM.FREE.done); // free minutes, from a code
  const canHear = () => (window.RM.S?.sttEngine === 'deepgram' ? Boolean(window.RM.KEYS?.deepgram) : Boolean(window.RM.MODEL.ready));
  const say = (id, text, cls = 'muted') => { const m = $(id); if (m) { m.textContent = text; m.className = cls; } };
  // Returns true when saved, false when it could not be saved, and null when the box was empty.
  async function saveKey(name, inputId, msgId) {
    const v = $(inputId)?.value.trim(); if (!v) return null;
    const r = await api.setKey(name, v);
    say(msgId, r.ok ? 'Saved.' : (r.error || 'Could not save.'), r.ok ? 'ok-msg' : 'warn-msg');
    if (r.ok && $(inputId)) $(inputId).value = ''; // a bad paste stays in the box with the reason next to it, so they can fix it
    await window.RM.refreshKeys();
    return r.ok;
  }
  const NAMES = { claude: 'Claude', groq: 'Groq', gemini: 'Gemini', openai: 'OpenAI', deepgram: 'Deepgram' };
  // Saves the pasted AI keys and really tries each one, so a wrong key is found now and not in a call.
  async function checkAiKeys() {
    await window.RM.save({ geminiKind: $('gKind').value });
    const added = [];
    for (const [n, id, t] of [['groq', 'gKeyQ', 'groq'], ['anthropic', 'gKeyA', 'claude'], ['gemini', 'gKeyG', 'gemini'], ['openai', 'gKeyO', 'openai']]) {
      const r = await saveKey(n, id, 'gMsgA'); if (r === false) return false; if (r) added.push([n, t]);
    }
    if (added.length) {
      say('gMsgA', 'Checking your key...');
      const r = await api.testKeys(); const bad = added.filter(([, t]) => r[t] && !r[t].ok);
      const no = bad.filter(([, t]) => r[t].kind === 'rejected'); // a wrong key is taken out again, so it never counts as set up
      let kept = false; for (const [n] of no) kept = (await api.removeKey(n, true)).kept || kept; // a key that worked before is put back
      if (no.length) await window.RM.refreshKeys();
      if (added.length > no.length && hasAi() && !window.RM.KEYS.anthropic) await api.setAiPlan('cheapest'); // no Claude key: use the AI they do have
      if (no.length) { say('gMsgA', `${NAMES[no[0][1]]} said no to that key. ${kept ? 'Your old key is still saved.' : 'Copy it again and paste it here.'}`, 'warn-msg'); return false; }
      if (bad.length) { const x = r[bad[0][1]]; say('gMsgA', x.kind === 'offline' ? "You look offline. Your key is saved. Click Next. The pretend call will show if it works." : `Your key is saved, but there is a problem. ${x.msg} You can still click Next.`, 'warn-msg'); return false; } // the next click goes on
      say('gMsgA', '✓ It works. Click Next.', 'ok-msg');
    }
    return true;
  }
  // A whole key was pasted: check it right away, no extra click.
  const onPaste = (id, check) => $(id).addEventListener('input', () => { clearTimeout(onPaste.t); if ($(id).value.trim().length > 25) onPaste.t = setTimeout(async () => { if (busy || !$(id)?.value.trim()) return; lock(true); try { await check(); } finally { lock(false); } }, 350); });
  const lock = (on) => { busy = on; $('gNext').disabled = on; $('gBack').disabled = on; $('gSkip').disabled = on; };

  function modelLine() {
    const M = window.RM.MODEL; const bar = $('gBar'); if (!$('gLocal')) return;
    bar.hidden = !M.busy; bar.value = M.pct || 0; $('gLocal').hidden = M.busy || (M.ready && window.RM.S?.sttEngine === 'local');
    if (M.busy) say('gMsgL', `Downloading, ${M.pct || 0}%. You can click Next while it runs.`);
    else if (M.ready && window.RM.S?.sttEngine === 'local') say('gMsgL', '✓ Ready. Kindprep can hear you.', 'ok-msg');
    else if (M.failed) say('gMsgL', 'The download stopped. Check your internet, then try again.', 'warn-msg');
    $('gLocal').textContent = M.failed ? 'Try again' : 'Get the free one';
  }

  // Setup fits what they picked: interviews, sales calls or everyday calls.
  const use = () => window.RM.S?.mode || 'interview-practice';
  const TRY_Q = { 'interview-practice': 'Tell me about yourself.', sales: 'What do you offer, and why should I pick you?', everyday: 'So, what have you been working on?' };
  const FACT_HINT = {
    'interview-practice': "I study nursing at City College and finish in May. I work weekends at a clinic, where I check in about 30 patients a day. I led a food drive that fed 60 families. I speak Spanish. My goal is to work in a children's hospital.",
    sales: 'I sell home water filters. The basic one is $180 and the large one is $320. Setup takes one hour and is free. Filters last 6 months. People ask if it works with well water. It does. We give refunds for 30 days.',
    everyday: 'I run a small bakery with 4 people. We open at 7. I am planning a second shop for spring. I like short, clear answers.',
  };
  const STEPS = [
    {
      id: 'hello', clip: 'how', title: 'Welcome to Kindprep', next: "Let's start",
      html: () => `<p class="lead">Practice interview answers out loud and get one thing to fix. On interview, sales and everyday calls where everyone agrees, Kindprep can also show you what to say.</p>
        <p>Setup has a few small steps and takes 5 to 10 minutes. You can stop any time, and it remembers where you were.</p>
        <p class="small">Used Kindprep before? <button id="gOld" class="linkbtn" type="button">Find my old work</button><span id="gCloudBox" hidden> or <button id="gCloud" class="linkbtn" type="button">sign in with Google</button></span></p>`,
      after: () => { $('gOld').addEventListener('click', () => { dlg.close(); window.OldWork.open(); }); $('gCloudBox').hidden = !window.Cloud?.on; $('gCloud').addEventListener('click', () => { dlg.close(); window.Cloud.ask(); }); },
    },
    {
      id: 'you', title: 'First, who are you?',
      art: () => '<div class="gprev"><span class="muted small" id="gPrevTop">Questions will fit you, like this one</span><p id="gPrev"></p></div>',
      html: () => `<p class="lead">So the questions and answers fit you.</p>
        <fieldset class="guse"><legend>What will you use it for most?</legend>
          <label class="check"><input type="radio" name="gUse" value="interview-practice"> Interviews</label>
          <label class="check"><input type="radio" name="gUse" value="sales"> Sales or customer calls</label>
          <label class="check"><input type="radio" name="gUse" value="everyday"> Everyday calls, like meetings</label></fieldset>
        <label>Your name<input id="gName" type="text" maxlength="60" autocomplete="off" placeholder="Sam Lee"></label>
        <label>What you do or study<input id="gField" type="text" maxlength="80" autocomplete="off" placeholder="nursing student"></label>`,
      after: () => {
        $('gName').value = window.RM.S?.userName || ''; $('gField').value = window.RM.S?.field || '';
        { const u = dlg.querySelector(`[name=gUse][value="${window.RM.S?.mode || ''}"]`); if (u) u.checked = true; }
        const show = () => { const n = $('gName').value.trim().split(/\s+/)[0]; const f = $('gField').value.trim(); if (picked() !== 'interview-practice') { $('gPrev').textContent = TRY_Q[picked()]; return; } $('gPrev').textContent = `Hi${n ? ` ${n}` : ''}! ${f ? `What made you pick ${/student|major/i.test(f) ? f.replace(/\b(student|major)\b/gi, '').trim() || 'your field' : `your work (${f})`}?` : 'Tell me about yourself.'}`; };
        const picked = () => dlg.querySelector('[name=gUse]:checked')?.value || 'interview-practice';
        const fit = () => { $('gPrevTop').textContent = picked() === 'interview-practice' ? 'Questions will fit you, like this one' : 'It helps you answer things like this'; show(); };
        dlg.querySelectorAll('[name=gUse]').forEach((r) => r.addEventListener('change', fit)); fit();
        $('gName').addEventListener('input', show); $('gField').addEventListener('input', show); show();
      },
      run: async () => { await window.RM.save({ mode: dlg.querySelector('[name=gUse]:checked')?.value || 'interview-practice', userName: $('gName').value.trim(), field: $('gField').value.trim() }); return true; },
    },
    {
      id: 'ai', get clip() { return codes() ? '' : 'key'; }, art: () => '<div class="gprev"><span class="muted small">Your friend sent you something like this</span><p>ABCD-2345</p></div>', skip: 'Do this later', title: () => `${first() ? `${esc(first())}, let's` : "Let's"} ${codes() ? 'turn on your free minutes' : 'get your free AI key'}`,
      html: () => (codes() ? `<p class="lead">Type the code your friend sent you. It gives you the best AI, with nothing else to sign up for.</p>
        <label>Your code<input id="gCode" type="text" maxlength="20" autocomplete="off" spellcheck="false" placeholder="ABCD-2345"></label>
        <p id="gMsgC" class="muted" role="status">${onFree() ? `✓ Your code is on.${window.RM.FREE.minutes === null ? '' : ` About ${window.RM.FREE.minutes} minutes left.`} Click Next.` : ''}</p>
        <p class="muted small">What you say and write goes through Kindprep's server to Claude and Deepgram. Kindprep passes it on and doesn't save it.</p>
        <details class="setfold"><summary>No code? Use your own key</summary>` : '') + `<p class="lead">A key is like a password that lets Kindprep use an AI. You copy it once. Groq gives you one for free.</p>
        <ol class="gsteps"><li>${link('https://console.groq.com/keys', 'Open Groq', 'primary')} and make a free account. You can use your Google account.</li><li>Click <b>Create API Key</b>. Name it Kindprep. Click <b>Copy</b>. Groq shows the key only once.</li><li>Come back here and paste it. It starts with <b>gsk_</b>.</li></ol>
        ${keyField('gKeyQ', 'Groq key', 'gsk_...')}
        <p class="muted small">Groq is a company that runs AI. It is not Grok from X. A ChatGPT or Claude plan is not a key. Not now? Click Do this later. You can still practice with a simple check.</p>
        <p id="gMsgA" class="muted" role="status">${hasAi() ? '✓ You already have a key. Click Next.' : ''}</p>
        <details class="setfold"><summary>Use Claude, Gemini or ChatGPT instead</summary>
          <p><b>Claude writes the best answers.</b> It costs about 1 cent an answer. Add $5 under Billing, then make a key. A Claude Pro plan doesn't include one. ${link('https://console.anthropic.com/settings/keys', 'Open Claude')}</p>
          ${keyField('gKeyA', 'Claude API key', 'sk-ant-...')}
          <p><b>Gemini.</b> Don't use a free Gemini key for private things. Google may use what you send. ${link('https://aistudio.google.com/apikey', 'Open Google AI Studio')}</p>
          ${keyField('gKeyG', 'Gemini key', 'Paste your Gemini key')}
          <label>This key is from<select id="gKind"><option value="studio">Google AI Studio</option><option value="vertex">Google Cloud express mode</option></select></label>
          <p><b>ChatGPT.</b> A ChatGPT plan is not an API key. You need credit under Billing. ${link('https://platform.openai.com/api-keys', 'Open OpenAI')}</p>
          ${keyField('gKeyO', 'OpenAI API key', 'sk-...')}
          <p class="muted small">Kindprep stops using paid AIs at $2 a day. You can change that in Settings. This is an estimate, so also check your bill on each company's site.</p>
        </details>${codes() ? '</details>' : ''}`,
      after: () => { $('gKind').value = window.RM.S?.geminiKind || 'studio'; for (const id of ['gKeyQ', 'gKeyA', 'gKeyG', 'gKeyO']) onPaste(id, checkAiKeys); },
      run: async () => {
        if ($('gCode')?.value.trim()) {
          say('gMsgC', 'Checking your code...'); const r = await api.freeRedeem($('gCode').value);
          if (!r.ok) { say('gMsgC', r.error, 'warn-msg'); $('gCode').focus(); return false; } await window.RM.refreshKeys();
        }
        if (await checkAiKeys() === false) return false;
        if (!hasAi() && codes()) { say('gMsgC', 'Type your code first, or click Do this later.', 'warn-msg'); $('gCode').focus(); return false; }
        if (!hasAi()) { say('gMsgA', 'Paste a key first, or click Do this later.', 'warn-msg'); $('gKeyQ').focus(); return false; }
        return true;
      },
    },
    {
      id: 'hear', skipIf: () => onFree() && canHear(), clip: 'hear', skip: 'Do this later', title: 'Let Kindprep hear you',
      html: () => `<p class="lead">The free one runs on this laptop, so the sound never leaves it. It is one 310 MB download.</p>
        <div class="row"><button id="gLocal" type="button" class="primary">Get the free one</button></div>
        <progress id="gBar" max="100" value="0" aria-label="Download" hidden></progress>
        <p id="gMsgL" class="muted" role="status"></p>
        <details class="setfold"><summary>Want better hearing? Use Deepgram</summary>
          <p>It hears a little better and faster. New accounts get free credit. Sound from your calls goes to Deepgram.</p>
          <ol><li>${link('https://console.deepgram.com', 'Open Deepgram')} and sign up.</li><li>Click <b>API Keys</b>, create one, and copy it.</li><li>Paste it here.</li></ol>
          ${keyField('gKeyD', 'Deepgram key', 'Paste your Deepgram key')}<p id="gMsgD" class="muted" role="status">${window.RM.KEYS.deepgram ? '✓ Already saved.' : ''}</p></details>`,
      after: () => {
        modelLine(); const t = setInterval(modelLine, 500); offs.push(() => clearInterval(t));
        $('gLocal').addEventListener('click', async () => { if (window.RM.MODEL.ready) await window.RM.save({ sttEngine: 'local' }); else window.RM.getModel(); modelLine(); });
        onPaste('gKeyD', STEPS.find((x) => x.id === 'hear').deepgram);
      },
      deepgram: async () => {
        const r = await saveKey('deepgram', 'gKeyD', 'gMsgD'); if (r === false) return false;
        if (r) {
          say('gMsgD', 'Checking your key...'); const t = await api.testKeys();
          if (t.deepgram?.kind === 'rejected') { const { kept } = await api.removeKey('deepgram', true); await window.RM.refreshKeys(); say('gMsgD', `Deepgram said no to that key. ${kept ? 'Your old key is still saved.' : 'Copy it again and paste it here.'}`, 'warn-msg'); return false; }
          await window.RM.save({ sttEngine: 'deepgram' });
          if (t.deepgram && !t.deepgram.ok) { say('gMsgD', 'You look offline. Your key is saved. You can click Next.', 'warn-msg'); return false; } say('gMsgD', '✓ It works. Click Next.', 'ok-msg');
        }
        return true;
      },
      run: async () => {
        if (await STEPS.find((x) => x.id === 'hear').deepgram() === false) return false;
        if (!canHear() && !window.RM.MODEL.busy) { say('gMsgL', `Click ${$('gLocal').textContent}, or click Do this later.`, 'warn-msg'); return false; }
        return true;
      },
    },
    {
      id: 'mic', skip: 'Skip', title: 'Say hello',
      art: () => `<div class="gmic" id="gMic" role="img" aria-label="Your mic level">${'<b></b>'.repeat(17)}</div>`,
      html: () => `<p class="lead">The bars should move when you talk. Nothing is saved or sent.</p>
        <p id="gMsgM" class="muted" role="status">Turning on your mic...</p>
        <div class="row" id="gMicFix" hidden><button type="button" class="ghost" id="gMicAgain">Try again</button>${link('ms-settings:privacy-microphone', 'Open Windows mic settings')}${link('ms-settings:sound', 'Pick another mic')}</div>`,
      after: () => {
        let stop = () => {}; offs.push(() => stop());
        const start = async () => {
          stop(); $('gMicFix').hidden = true; say('gMsgM', 'Turning on your mic...'); let gone = false; let raf = 0; let stream = null; let ctx = null;
          stop = () => { gone = true; cancelAnimationFrame(raf); clearTimeout(quiet); stream?.getTracks().forEach((t) => t.stop()); ctx?.close().catch(() => {}); };
          let quiet = 0;
          try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { if (!gone) { say('gMsgM', "Kindprep can't use a mic. Plug one in, or let desktop apps use your mic in Windows.", 'warn-msg'); $('gMicFix').hidden = false; } return; }
          if (gone) { stream.getTracks().forEach((t) => t.stop()); return; }
          ctx = new AudioContext(); const an = ctx.createAnalyser(); an.fftSize = 512; ctx.createMediaStreamSource(stream).connect(an); const buf = new Uint8Array(an.fftSize);
          const bars = [...$('gMic').children]; const name = stream.getAudioTracks()[0]?.label || 'your mic'; let loud = 0; let ok = false; say('gMsgM', `Listening on ${name}. Say hello.`);
          quiet = setTimeout(() => { if (!ok) { say('gMsgM', `It hears nothing yet on ${name}. Talk louder, or pick another mic.`, 'warn-msg'); $('gMicFix').hidden = false; } }, 7000);
          const draw = () => {
            an.getByteTimeDomainData(buf); let v = 0; for (const x of buf) v = Math.max(v, Math.abs(x - 128) / 128);
            bars.forEach((b, i) => { b.style.transform = `scaleY(${Math.max(0.08, Math.min(1, v * 2.4 * (1 - Math.abs(i - 8) / 11)))})`; });
            if (v > 0.06) loud++; if (loud > 12 && !ok) { ok = true; $('gMicFix').hidden = true; say('gMsgM', '✓ I can hear you. Click Next.', 'ok-msg'); }
            raf = requestAnimationFrame(draw);
          }; draw();
        };
        $('gMicAgain').addEventListener('click', start); start();
      },
    },
    {
      id: 'facts', clip: 'facts', skip: 'Do this later', title: 'Tell it about you',
      html: () => `<p class="lead">Answers are built only from what you write here, so they stay true.</p>
        <label>${use() === 'sales' ? 'Type what you sell, the prices, and what people ask most' : use() === 'everyday' ? 'Type a few lines about you and your work' : 'Paste your resume, or type a few lines'}<textarea id="gFacts" rows="7" placeholder="${FACT_HINT[use()] || FACT_HINT['interview-practice']}"></textarea></label>
        <p class="muted small">Have a PDF? Open it, press Ctrl+A, then Ctrl+C, and paste it here.</p>
        <p id="gMsgF" class="muted small" role="status"></p>`,
      after: () => {
        $('gFacts').value = window.RM.S?.factSheet || '';
        const n = () => { const l = $('gFacts').value.trim().length; say('gMsgF', l >= 200 ? '✓ Good. You can add more later in My facts.' : l ? `Good start. Add one or two more lines, like ${use() === 'sales' ? 'a price, how long it takes, or a common question' : 'a job, a project or a number'}.` : 'You can add more later in My facts.', l >= 200 ? 'ok-msg small' : 'muted small'); }; $('gFacts').addEventListener('input', n); n();
      },
      run: async () => { if ($('gFacts').value.trim() !== (window.RM.S?.factSheet || '').trim()) await window.RM.save({ factSheet: $('gFacts').value.trim() }); return true; },
    },
    {
      id: 'try', skip: 'Skip', title: 'Try it now, it\'s only pretend',
      art: () => `<div class="gcall"><div class="cask">${TRY_Q[use()] || TRY_Q['interview-practice']}</div><div class="gcapt" id="gCapt" role="status" aria-live="polite"></div><button type="button" id="gAsk" class="primary">Get answer</button></div>`,
      html: () => `<p class="lead">Someone just asked you a question.</p>
        <p class="gbig">Tap <kbd>Right Ctrl</kbd> on your keyboard, or click <b>Get answer</b>.</p>
        <p id="gMsgT" class="muted" role="status">${hasAi() ? '' : 'You have no AI key yet, so this shows a sample answer.'}</p>`,
      after: () => {
        let on = false; let got = ''; const off = api.onArena((a) => {
          if (!on || a.model !== window.RM.S.smartModel || !$('gCapt')) return;
          if (a.text) { got += a.text; $('gCapt').textContent = got.replace(/\n+/g, ' '); }
          if (a.error) end(false, a.error); else if (a.done) end(true);
        });
        const end = (ok, why = '') => { on = false; if (!$('gAsk')) return; $('gAsk').disabled = false; $('gAsk').textContent = 'Try again'; $('gNext').classList.add('ready');
          if (ok) say('gMsgT', '✓ That is all you do in a call. Read it in your own words, and check names and numbers.', 'ok-msg'); else say('gMsgT', `${why} You can go on, and try again later.`, 'warn-msg'); };
        const ask = async () => {
          if (on) return; on = true; got = ''; $('gCapt').textContent = ''; $('gAsk').disabled = true; $('gAsk').textContent = 'Thinking...'; say('gMsgT', '');
          if (!hasAi()) { $('gCapt').textContent = `Hi, I'm ${first() || 'Sam'}. I like helping people, and I learn fast. (Sample)`; end(true); return; }
          const r = await api.arenaRun(TRY_Q[use()] || TRY_Q['interview-practice'], [window.RM.S.smartModel]).catch(() => ({ ok: false, error: 'It did not answer.' })); if (r && r.ok === false && on) end(false, r.error || 'It did not answer.');
        };
        const key = (e) => { if (e.code === 'ControlRight' && !e.repeat) { e.preventDefault(); ask(); } };
        addEventListener('keydown', key); offs.push(off, () => removeEventListener('keydown', key)); $('gAsk').addEventListener('click', ask);
      },
    },
    {
      id: 'done', skip: "I'll look around myself", title: () => `${left().length ? 'Almost there' : "You're all set"}${first() ? `, ${esc(first())}` : ''}`, next: 'Show me around',
      art: () => { const S = window.RM.S || {}; const row = (ok, t, wait) => `<li class="${ok ? 'ok' : ''}">${ok ? '✓' : wait ? '…' : '○'} ${t}</li>`; return `<ul class="gcheck">${row(hasAi(), onFree() ? 'Free minutes' : 'An AI key')}${row(canHear(), window.RM.MODEL.busy ? 'Hearing (still downloading)' : 'Hearing', window.RM.MODEL.busy)}${row((S.factSheet || '').trim().length >= 200, 'Facts about you')}</ul>`; },
      html: () => `<p class="lead">${left().length ? `${left().length === 1 ? 'One thing is' : left().length === 2 ? 'Two things are' : 'Three things are'} left. Home shows you ${left().length === 1 ? 'what to do' : 'each one'}.` : 'Everything you need is ready.'}</p>
        <p>Next is a tour with ${use() === 'interview-practice' ? 4 : 3} quick stops. It takes under a minute.</p>
        <p class="muted small">Before a real call, tell everyone you use Kindprep and check that the rules allow it.</p>
        <p id="gMail" hidden>Want an email when there is a big update? It's optional. We may also send a few short surveys. <button id="gMailGo" type="button" class="linkbtn">Sign up in my browser</button></p>`,
      after: () => { const n = window.DataAsk?.news; $('gMail').hidden = !n; $('gMailGo').addEventListener('click', () => api.openLink(n)); },
      run: async () => { await finish(); window.Tour.open(); return true; },
      skipRun: () => finish(),
    },
  ];
  // What is still missing, in plain words.
  const left = () => [!hasAi() && 'The AI key', !canHear() && (window.RM.MODEL.busy ? 'The download' : 'Hearing'), (window.RM.S?.factSheet || '').trim().length < 200 && 'More facts about you'].filter(Boolean);
  // Practice starts with five common questions, so the first page is never empty. They can be changed or removed.
  const STARTERS = ['Tell me about yourself.', 'What are your strengths?', 'Tell me about a time you worked on a team.', 'Tell me about a time something went wrong. What did you do?', 'Where do you see yourself in five years?'];
  async function starters() {
    try {
      const st = await api.iv.general(); if (!st || st.interviews.some((x) => x.questions.length)) return;
      const g = st.interviews.find((x) => x.general); if (!g) return;
      await api.iv.addQuestions(g.id, STARTERS.join('\n')); await api.iv.setActive(g.id); await window.IV?.reload(g.id);
    } catch { /* Practice still offers to get questions */ }
  }
  async function finish() { dlg.close(); await window.RM.save({ setupDone: true, guideStep: '' }); window.RM.refreshHome(); }

  // What was typed is kept however the step is left: Back, Do this later, Escape or the X.
  function keepTyped() {
    const S = window.RM.S; if (!S) return; const p = {}; const v = (id) => $(id)?.value.trim();
    if ($('gName') && (v('gName') !== (S.userName || '') || v('gField') !== (S.field || ''))) { p.userName = v('gName'); p.field = v('gField'); }
    if ($('gFacts') && v('gFacts') !== (S.factSheet || '').trim()) p.factSheet = v('gFacts');
    if (Object.keys(p).length) window.RM.save(p);
  }
  const leave = () => { keepTyped(); offs.splice(0).forEach((f) => f()); clearTimeout(onPaste.t); };
  function render() {
    leave(); const s = STEPS[step]; const last = step === STEPS.length - 1;
    body.innerHTML = `<div class="gart">${s.clip ? `<div data-clip="${s.clip}"></div>` : s.art()}</div><div class="gmain"><h2 id="gTitle" tabindex="-1">${typeof s.title === 'function' ? s.title() : s.title}</h2>${s.html()}</div>`;
    window.Clips.mount(body); s.after?.(); body.scrollTop = 0;
    body.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => api.openLink(b.dataset.go)));
    $('gBack').hidden = !step;
    $('gStep').innerHTML = `<span class="gdots" aria-hidden="true">${STEPS.map((_, i) => `<i class="${i === step ? 'on' : i < step ? 'done' : ''}"></i>`).join('')}</span><span class="sr">Step ${step + 1} of ${STEPS.length}</span>${step === STEPS.length - 2 || step === STEPS.length - 3 ? ' Almost done' : ''}`;
    $('gNext').textContent = s.next || 'Next'; $('gNext').classList.remove('ready');
    $('gSkip').textContent = s.skip || ''; $('gSkip').style.display = s.skip ? '' : 'none';
    if (!last && window.RM.S && !window.RM.S.setupDone && window.RM.S.guideStep !== s.id) window.RM.save({ guideStep: s.id }); // come back to this step next time
    // Ready to type, or a screen reader reads the new title.
    (s.id === 'you' && !$('gName').value ? $('gName') : s.id === 'hello' || last ? $('gNext') : $('gTitle')).focus();
  }
  async function go(delta, runStep) {
    if (busy) return; const s = STEPS[step];
    if (runStep) {
      lock(true); let ok = true;
      try { ok = (await s.run?.()) !== false; } finally { lock(false); }
      if (!ok) return; // for example a pasted key that didn't work: the reason shows on this step
    } else if (delta > 0 && s.skipRun) { await s.skipRun(); return; }
    if (step + delta >= STEPS.length) return;
    step += delta; while (STEPS[step].skipIf?.()) step += delta; render(); // a step that is already done is passed over
  }
  $('gNext').addEventListener('click', () => go(1, true));
  $('gSkip').addEventListener('click', () => go(1, false));
  body.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); go(1, true); } });
  // The X: close the guide. It won't open by itself again; reopen it any time from "Setup guide" in the sidebar.
  $('gClose').addEventListener('click', () => { try { localStorage.setItem('rmGuideClosed', '1'); } catch { /* ignore */ } dlg.close(); });
  $('gBack').addEventListener('click', () => { if (step > 0) go(-1, false); });
  // Closing with Esc counts as "later": it opens again next time until finished.
  dlg.addEventListener('close', () => { leave(); body.replaceChildren(); starters().then(window.RM.refreshHome); }); // closed early: Practice still has questions

  // Opens where they stopped last time. After setup is done, it starts at the beginning.
  window.Guide = { refresh() { if (dlg.open && step === STEPS.length - 1) render(); else if (dlg.open) modelLine(); },
    open(at) { step = Number.isInteger(at) ? at : typeof at === 'string' ? Math.max(0, STEPS.findIndex((x) => x.id === at)) : Math.max(0, STEPS.findIndex((x) => x.id === window.RM.S?.guideStep)); if (!dlg.open) dlg.showModal(); render(); } };

  // The privacy notice comes first, once. Esc can't skip it: closing the window is the way to say no.
  const NOTICE = '2026-12'; const TERMS = '2026-12';
  const privacy = () => new Promise((done) => {
    const d = $('privacyDlg'); const ok = $('privacyOk'); const goBtn = $('privacyGo');
    ok.checked = false; goBtn.disabled = true;
    ok.addEventListener('change', () => { goBtn.disabled = !ok.checked; });
    $('termsMore').addEventListener('click', () => api.openLink('https://github.com/HannaJHu/kindprep-download/blob/main/TERMS.md'));
    $('privacyMore').addEventListener('click', () => api.openLink('https://github.com/HannaJHu/kindprep-download/blob/main/PRIVACY.md'));
    d.addEventListener('cancel', (e) => e.preventDefault());
    d.addEventListener('close', () => { if (!agreed) d.showModal(); });
    let agreed = false;
    goBtn.addEventListener('click', async () => { agreed = true; await window.RM.save({ privacySeen: NOTICE, termsSeen: TERMS }); d.close(); done(); });
    $('privacyNo').addEventListener('click', () => window.close()); // nothing is saved: it asks again next time
    d.showModal(); $('privacyH').focus(); d.scrollTop = 0;
  });

  // First launch: open by itself until the guide is finished. Waits until the main screen has loaded its settings.
  const autoOpen = async (tries = 0) => {
    if (!window.RM || !window.RM.S) { if (tries < 40) setTimeout(() => autoOpen(tries + 1), 250); return; }
    const s = await api.getSettings();
    if (!s.privacySeen || s.termsSeen !== TERMS) await privacy();
    await window.DataAsk?.first(); // only when there is somewhere to send it
    if (s.setupDone) return;
    if (await window.OldWork.offer()) return; // a saved copy is on this computer: show that instead of a new setup
    // The app was closed while the free speech download was running: carry on with it.
    if (s.sttEngine === 'local' && !(await api.modelStatus()).ready) window.RM.getModel();
    try { if (localStorage.getItem('rmGuideClosed') === '1') return; } catch { /* ignore */ }
    window.Guide.open();
  };
  autoOpen();
})();
