// Practice pages: Practice, Questions and answers, Tech questions, Resume roast, My stories.
// Practice out loud, get one fix, see a sample answer, keep your best version. The app learns your style as you go.
(function () {
  const $ = (id) => document.getElementById(id);
  const api = window.rm;
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const TYPE_NAMES = { intro: 'Tell me about yourself', behavioral: 'Behavioral (STAR)', project: 'Project deep dive', technical: 'Technical', motivation: 'Why this company', logistics: 'Logistics', weakness: 'Weakness or failure', general: 'General' };
  const SRC = { file: 'From your file', guide: 'From your prep guide', mine: 'Added by you', ai: 'Suggested by AI', followup: 'Follow-up', heard: 'Asked in a real call', tech: 'Tech question', roast: 'Resume roast', picture: 'Made from a picture' };
  const TOPIC = { resume: 'My projects', field: 'My field', ee: 'EE fundamentals', embedded: 'Embedded and firmware', job: 'For my interview' };
  const DRILL_NAMES = { tech: 'Tech questions', roast: 'Resume roast' };

  let ST = null; let editing = false; let currentQ = ''; let pset = ''; let psetChosen = false; let page = 'practice';
  const loading = {}; // questions with an AI draft on the way
  const editQ = {}; // kept answers you are editing: true, or the words typed so far (a redraw must not lose them)
  const editBase = {}; // what each one said before you typed
  const storyTyped = {}; // the same for stories not kept yet
  const typedFor = {}; const statusText = {}; // half-typed boxes of each interview, and the usual hint lines
  const fresh = {}; // samples written just now (shown open)
  let techIv = ''; // the interview whose job description "Matched to this interview" uses
  let WR = { list: [], chosen: '' }; // the AIs you can pick to write sample answers
  async function loadWriters() { try { WR = await api.iv.writers(); } catch { /* keep the old list */ } render(); }
  const writerSelect = () => `<select class="writerpick" title="Which AI writes the sample answer"><option value="">Let the app pick (free ones first)</option>${WR.list.map((w) => `<option value="${esc(w.id)}" ${w.id === WR.chosen ? 'selected' : ''}>${esc(w.label)}</option>`).join('')}${WR.chosen && !WR.list.some((w) => w.id === WR.chosen) ? `<option value="${esc(WR.chosen)}" selected>${esc(WR.chosen)} (no key yet)</option>` : ''}</select>`;

  const iv = () => ST && ST.interviews.find((x) => x.id === ST.activeInterview);
  // The interview of the call going on now ('' when none, or Just practice).
  const liveNow = () => (ST && ST.inCall && ST.callPick ? ST.callPick.ivId : '');
  const setObj = (id) => (ST && (DRILL_NAMES[id] ? (ST.drills || {})[id] : ST.interviews.find((x) => x.id === id))) || null;
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const warn = (m) => window.RM && window.RM.warn(m);
  const go = (name) => window.showTab && window.showTab(name);
  // 1.0.10: the About me bank (general: true) is used by every interview. It is never a call pick, has no date or rounds.
  const isGen = (x) => Boolean(x && x.general);
  const realIvs = () => (ST ? ST.interviews.filter((x) => !x.general) : []);
  const ivLabel = (x) => (isGen(x) ? 'About me' : `${shortCo(x.company)} · ${window.shortStage(x.stage, ST.stages)}`);
  const PEN = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M11.3 2.3a1.4 1.4 0 0 1 2 2L5.6 12 2.5 13l1-3.1z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>';
  // A small green "Saved ✓" next to something that just saved and redrew (an edited question, a kept answer).
  function savedChip(sel) { setTimeout(() => { const el = document.querySelector(sel); if (!el) return; const c = document.createElement('span'); c.className = 'savedchip'; c.textContent = 'Saved ✓'; c.setAttribute('role', 'status'); el.appendChild(c); setTimeout(() => c.remove(), 2000); }, 30); }
  let genAsked = false; // asked the main process once to make the About me bank

  function render(state) {
    if (state) ST = state;
    if (!ST) return;
    // Practice your current interview, unless you picked another set yourself.
    if (!ST.interviews.some(isGen) && !genAsked) { genAsked = true; api.iv.general().then((st) => st && render(st)).catch(() => {}); }
    if (!psetChosen || !setObj(pset)) pset = ST.activeInterview || (realIvs()[0] || ST.interviews[0] || {}).id || 'tech';
    if (!$('ivStage').options.length) $('ivStage').innerHTML = Object.entries(ST.stages).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join(''); // once, so Edit details keeps your pick
    // Back to My interviews, then your most recent interviews to jump between.
    const near = ST.interviews.filter((x) => !isGen(x) || x.id === ST.activeInterview); const rank = (x) => (x.id === ST.activeInterview ? 0 : isOpen(x) ? 1 : 2);
    const recent = [...near].sort((x, y) => rank(x) - rank(y)).slice(0, 4); // finished ones last
    // ("All my interviews" at the top of the page goes back to the list.)
    $('ivList').innerHTML = ST.interviews.length ? `${recent.length > 1 ? '<span class="muted small ivrecent">Switch to</span>' : ''}`
      + (recent.length > 1 ? recent : []).map((x) => `<button class="ivchip ${x.id === ST.activeInterview && !editing ? 'on' : ''}" data-iv="${x.id}">${x.id === liveNow() ? '<i class="livedot"></i>' : ''}${esc(ivLabel(x))}</button>`).join('') : '';
    $('ivList').querySelector('[data-back]')?.addEventListener('click', () => { if (formOnList()) cancelNew(); window.RM.showTab('interviews'); });
    $('ivList').querySelectorAll('[data-iv]').forEach((b) => b.addEventListener('click', async () => {
      editing = false; $('ivCreate').textContent = 'Create interview';
      pset = b.dataset.iv; psetChosen = false; render(await api.iv.setActive(b.dataset.iv));
    }));
    const cur = iv();
    $('ivNew').hidden = Boolean(cur) && !editing;
    $('ivMain').hidden = !cur || editing;
    const qTools = document.querySelector('#sub-questions > .card'); if (qTools) qTools.hidden = !cur || editing; // no question tools until the interview is saved
    $('ivNotesCard').hidden = !cur || editing;
    $('ivQList').hidden = editing; // a new interview has no questions yet: don't show the old one's
    $('ivMore').hidden = !cur || editing; $('ivAskCard').hidden = !cur || editing || isGen(cur); // they need an open interview
    if (cur) {
      const g = isGen(cur);
      $('ivTitle').textContent = g ? 'About me' : `${shortCo(cur.company)}${cur.role ? `, ${cur.role}` : ''}`;
      $('ivTitle').title = g ? '' : `${cur.company}${cur.role ? `, ${cur.role}` : ''}`;
      // About me has no rounds, date, call or company questions. Its questions are used in every interview.
      for (const id of ['ivRound', 'ivEdit', 'ivGuess']) $(id).hidden = g;
      $('ivStartCall').hidden = g;
      if (g) $('ivTechJD').hidden = true;
      $('ivRoundTypeWrap').hidden = g || !(window.RM && window.RM.S && window.RM.S.addonRoundModes);
      $('ivGuessState').hidden = g;
      renderMoveGen(cur);
      $('ivProgress').innerHTML = progressText(cur.stage, ST.progress[cur.id] || {}).split(' · ').map((x) => `<span class="nw">${esc(x)}</span>`).join(' · '); // each part stays on one line
      $('ivRoundType').value = cur.roundType || '';
      $('ivPdfTop').hidden = !cur.questions.length;
      const short = shortCo(cur.company);
      $('ivPaste').placeholder = g ? 'Tell me about yourself.\nWalk me through a project on your resume.\nOr paste a whole prep guide to bring in its answers too.'
        : `${short ? `Why ${short}?` : 'Why this company?'}\nTell me about a time you failed.\nOr paste a whole prep guide to bring in its answers too.`;
      // Adding your own questions is open only while the interview is empty. It is set once per interview, so it never folds while you type.
      if ($('sub-questions').dataset.iv !== cur.id) {
        // Half-typed questions and "Added..." lines belong to one interview: put them away, and bring this one's back.
        const was = $('sub-questions').dataset.iv; if (was) typedFor[was] = { ivPaste: $('ivPaste').value, ivAskNew: $('ivAskNew').value };
        for (const k of ['ivPaste', 'ivAskNew']) $(k).value = (typedFor[cur.id] || {})[k] || '';
        for (const k of ['ivGuessState', 'ivImportState', 'ivAskState']) { if (statusText[k] === undefined) statusText[k] = $(k).textContent; else if (was) $(k).textContent = statusText[k]; }
        $('sub-questions').dataset.iv = cur.id; $('ivAddOwn').open = !g && !cur.questions.length; }
      $('sub-questions').classList.toggle('isgen', g);
      renderQuestions(cur, $('ivQList'), cur.id);
      const live = liveNow() === cur.id;
      $('ivLiveNow').innerHTML = live ? '<i class="livedot"></i>Live now' : 'This call is happening now';
      $('ivLiveNow').title = live ? 'This call is for this interview' : ST.inCall ? 'Switch the call to this interview' : 'Start a call for this interview';
      $('ivLiveNow').classList.toggle('islive', live);
      $('ivStartCall').textContent = live ? 'This call is for this interview' : ST.inCall ? 'Use this interview for my call' : 'Start a call for this interview';
      $('ivStartCall').disabled = live; $('ivStartCall').classList.toggle('islive', live);
      $('ivStartCall').hidden = g || (!live && !isOpen(cur)); // a finished interview has no next call
      $('ivPdfRow').hidden = !cur.questions.length || editing;
      renderRound(cur); renderAsk(cur);
      if (document.activeElement !== $('ivNotes') && $('ivNotes').dataset.iv !== cur.id) { $('ivNotes').value = cur.notes || ''; $('ivNotes').dataset.iv = cur.id; notesSB.reset(); }
      if (document.activeElement !== $('ivRules') && $('ivRules').dataset.iv !== cur.id) { $('ivRules').value = cur.rules || ''; $('ivRules').dataset.iv = cur.id; rulesSB.reset(); }
    } else { $('ivQList').innerHTML = ''; $('ivMoveGen').hidden = true; }
    renderDrill('tech'); renderDrill('roast');
    renderCards(); renderLivePick();
    renderPractice();
    renderStories();
  }

  const plural = (n, w) => `${n || 0} ${w}${n === 1 ? '' : 's'}`;
  function progressText(stage, p) { return `${stage ? `${window.shortStage(stage, ST.stages)} · ` : 'Used in every interview · '}${plural(p.questions, 'question')} · ${plural(p.kept, 'answer')} kept · ${plural(p.tries, 'practice try')}`.replace('practice trys', 'practice tries'); }
  function target(q) { return (ST.targets[q.type] || ST.targets.general); }

  // ---------- which part of the page shows ----------
  function sub(name) {
    page = name;
    document.querySelectorAll('#ivSubnav button').forEach((b) => b.classList.toggle('on', b.dataset.sub === name));
    document.querySelectorAll('.ivsub').forEach((s) => s.classList.toggle('on', s.id === `sub-${name}`));
    $('ivSetup').hidden = name !== 'questions'; // the interview details only matter on Questions and answers
    if (['questions', 'tech', 'roast'].includes(name)) loadWriters(); // keys may have changed in Settings
  }

  // ---------- practice ----------
  // Recording state lives up here: hideDrill and the Next buttons read it from the first render on.
  let recording = false; let starting = false; let started = 0; let tick = null; let recQ = null; let recSet = '';
  const DRILL_MAX = 3;
  let drill = null; // { setId, qId, said, history: [{ q, a, kept }], next: { followUp } | null, pending: Promise | null }
  let drillRec = false; let drillStarting = false; let drillStarted = 0; let drillTick = null;
  let nav = 0; // goes up each time she moves to another question, so late answers (mic, coaching) never land on the wrong one
  function practiceSet() { return setObj(pset); }
  const practiceQs = (set) => (set ? set.questions.filter((q) => !q.parentId) : []);
  function question() { return practiceSet()?.questions.find((q) => q.id === currentQ); }

  function renderPractice() {
    const sets = [...ST.interviews.filter(isGen).map((x) => [x.id, 'About me (every interview)']), ...realIvs().map((x) => [x.id, ivLabel(x)]), ['tech', 'Tech questions'], ['roast', 'Resume roast']];
    const opt = ([id, name]) => `<option value="${id}">${esc(name)}${(setObj(id)?.questions.length || 0) ? '' : ' (no questions yet)'}</option>`;
    $('ivSet').innerHTML = `${ST.interviews.length ? `<optgroup label="My interviews">${sets.filter(([id]) => !DRILL_NAMES[id]).map(opt).join('')}</optgroup>` : ''}<optgroup label="Other practice">${sets.filter(([id]) => DRILL_NAMES[id]).map(opt).join('')}</optgroup>`;
    $('ivSet').value = pset;
    const set = practiceSet(); const qs = set ? practiceQs(set) : []; // kept follow-ups are practiced in the Follow-up drill
    $('ivEmpty').hidden = qs.length > 0; $('ivPractice').hidden = qs.length === 0;
    if (!qs.length) {
      if (drill && !drillRec) hideDrill();
      const what = pset === 'tech' ? 'Get some tech questions first.' : pset === 'roast' ? 'Paste your resume and get roast questions first.' : ST.interviews.length ? 'This interview has no questions yet.' : 'Start by adding an interview, or practice tech questions or a resume roast.';
      $('ivEmpty').innerHTML = `<p class="muted">${esc(what)}</p><div class="row">
        ${pset === 'tech' ? '<button class="primary" data-goto="tech">Get tech questions</button>' : pset === 'roast' ? '<button class="primary" data-goto="roast">Roast my resume</button>'
          : '<button class="primary" data-goto="questions">Get practice questions</button><button class="ghost" data-goto="tech">Tech questions</button><button class="ghost" data-goto="roast">Resume roast</button>'}</div>`;
      $('ivEmpty').querySelectorAll('[data-goto]').forEach((b) => b.addEventListener('click', () => go(b.dataset.goto)));
      return;
    }
    if (!qs.some((q) => q.id === currentQ)) currentQ = (qs.find((q) => !q.attempts.length) || qs[0]).id;
    if (drill && !drillRec && (drill.setId !== pset || drill.qId !== currentQ)) hideDrill(); // its question changed or was removed
    $('ivPick').innerHTML = qs.map((q, i) => `<option value="${q.id}">${i + 1}. ${esc(q.text.slice(0, 80))}${q.attempts.length ? ' ✓' : ''}</option>`).join('');
    $('ivPick').value = currentQ;
    showQuestion(); renderNextList(qs);
  }
  // Practice these next: low scores or missed parts on the last try, and real-call questions with no kept answer.
  function renderNextList(qs) {
    const avg = (s) => { const v = Object.values(s || {}).map(Number).filter((x) => x > 0); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; };
    const items = [];
    for (const q of qs) {
      const last = q.attempts[q.attempts.length - 1];
      if (last) {
        const a = avg(last.scores); const missed = (last.beats || []).filter((b) => !b.hit).length;
        if ((a && a < 3.5) || missed >= 2) items.push({ q, why: a && a < 3.5 ? `Last score ${a.toFixed(1)} of 5` : `Missed ${missed} parts last time`, rank: (a || 3) - missed * 0.3 });
      } else if ((q.heardIn || []).length && !q.answer?.approved) items.push({ q, why: `Asked in a real call, no answer kept`, rank: 1 });
    }
    items.sort((a, b) => a.rank - b.rank);
    $('ivNextCard').hidden = !items.length;
    $('ivNextList').innerHTML = items.slice(0, 5).map((x) => `<button class="nextq" data-nextq="${x.q.id}"><b>${esc(x.q.text)}</b><span class="muted small">${esc(x.why)}</span></button>`).join('');
    $('ivNextList').querySelectorAll('[data-nextq]').forEach((b) => b.addEventListener('click', () => {
      leaveQuestion(); currentQ = b.dataset.nextq; $('ivPick').value = currentQ; showQuestion();
      if ($('ivAutoRead').checked) speak(question().text); $('ivQ').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }));
  }
  function showQuestion() {
    const q = question();
    $('ivQ').textContent = q ? q.text : '';
    // The question's diagram, so you answer while looking at it.
    const pics = (q && q.pictures) || [];
    $('ivQPics').hidden = !pics.length || !window.Vision;
    $('ivQPics').innerHTML = pics.map((p) => `<button class="qpicopen" data-piczoom="${esc(p.file)}" title="Show the full picture" aria-label="Show the full picture"><img data-pic="${esc(p.file)}" alt="Picture for this question" loading="lazy" decoding="async"></button>`).join('');
    $('ivQPics').querySelectorAll('[data-piczoom]').forEach((b) => b.addEventListener('click', () => window.Vision && window.Vision.zoomFile(b.dataset.piczoom)));
    if (window.Vision) $('ivQPics').querySelectorAll('img[data-pic]').forEach((img) => window.Vision.showPicture(img, img.dataset.pic));
    $('ivQMeta').textContent = q ? `${typeof PRACTICED === 'number' && !PRACTICED && !q.attempts.length ? "Click Start answering and talk for about a minute. Then click Stop. You get one thing to fix." : `Try to talk for ${fmt(target(q)[0])} to ${fmt(target(q)[1])}`}${q.answer?.approved ? ' · you kept an answer for this' : q.draft?.fromCall ? ' · has what you said in a call (not checked yet)' : q.draft ? ' · has a sample answer' : ''}` : '';
    $('ivRec').disabled = !q; $('ivPoints').disabled = !q;
    $('ivPointsBox').hidden = true; $('ivPointsBox').innerHTML = '';
    // Your own kept answer, so practice starts from what you wrote. Closed, so you can try without looking first.
    const a = q?.answer?.approved ? q.answer : null;
    $('ivMine').hidden = !a;
    $('ivMineBody').innerHTML = a ? `<ul class="cues">${a.cues.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>${a.number ? `<p class="small">Key number: <b>${esc(a.number)}</b></p>` : ''}${a.full ? `<p class="fullans">${esc(a.full)}</p>` : ''}<p class="muted small">Your coaching compares your try with this answer.</p>` : '';
  }
  $('ivSet').addEventListener('change', () => { leaveQuestion(); pset = $('ivSet').value; psetChosen = true; currentQ = ''; renderPractice(); });

  // Talking points before you answer: a few cue words, in order.
  $('ivPoints').addEventListener('click', async () => {
    const q = question(); if (!q) return;
    $('ivPointsBox').hidden = false; $('ivPointsBox').innerHTML = '<span class="muted">Thinking of ideas...</span>';
    const r = await api.iv.points(pset, q.id);
    if (!r.ok) { $('ivPointsBox').hidden = true; warn(r.error); return; }
    $('ivPointsBox').innerHTML = `<ol>${r.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ol>${r.number ? `<p class="small">Key number: <b>${esc(r.number)}</b></p>` : ''}<p class="muted small">Glance at these, then answer in your own words.</p>`;
  });

  // ---------- reading aloud (free, built into Windows) ----------
  function speak(text) {
    try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = 0.98; speechSynthesis.speak(u); } catch { /* no voice installed */ }
  }
  $('ivSpeak').addEventListener('click', () => { const q = question(); if (q) speak(q.text); });
  $('ivPick').addEventListener('change', () => { leaveQuestion(); currentQ = $('ivPick').value; showQuestion(); if ($('ivAutoRead').checked) speak(question().text); });
  // Next question always moves on: a try or follow-up answer in progress is dropped (0.9.1 ignored the click then).
  $('ivNext').addEventListener('click', () => {
    const qs = practiceQs(practiceSet()); if (!qs.length) return;
    leaveQuestion();
    const i = qs.findIndex((q) => q.id === currentQ);
    currentQ = qs[(i + 1) % qs.length].id; $('ivPick').value = currentQ; showQuestion();
    if (qs.length === 1) $('ivLive').textContent = 'This is the only question here. Open the interview to add more.';
    if ($('ivAutoRead').checked) speak(question().text);
    $('ivQ').scrollIntoView({ behavior: 'smooth', block: 'center' }); // the new question is in view, even from the feedback below
  });
  function practice(setId, qId) {
    // A kept follow-up is practiced with its question (and the Follow-up drill), not on its own.
    const fq = qId && setObj(setId)?.questions.find((q) => q.id === qId);
    if (fq && fq.parentId) qId = fq.parentId;
    leaveQuestion(); pset = setId; psetChosen = true; currentQ = qId || '';
    go('practice'); render();
    const q = question(); if (q && $('ivAutoRead').checked) speak(q.text);
  }

  // ---------- answering out loud ----------
  let waitAgain = null;
  const meter = (speaker, level) => { if (speaker === 'me') $('ivMeter').style.setProperty('--lv', `${Math.round(level * 100)}%`); };
  $('ivRec').addEventListener('click', async () => {
    if (starting) return; // a second click while the mic is still starting
    if (!recording) {
      const q = question(); if (!q || drillStarting) return;
      waitAgain?.(); // a new try takes the place of one waiting for feedback
      cancelTake(); speechSynthesis.cancel(); hideDrill();
      starting = true; $('ivRec').textContent = 'Starting your mic...'; const myNav = nav;
      try {
        // The speech service and the mic start together (see startMic in panel.js).
        if (!(await window.startMic(meter, 'practice'))) { $('ivRec').textContent = 'Start answering'; return; }
      } finally { starting = false; }
      if (nav !== myNav) { Capture.stop(); meter('me', 0); api.voiceStop().catch(() => {}); $('ivRec').textContent = 'Start answering'; return; } // she moved on while the mic started
      recording = true; recQ = q; recSet = pset; started = Date.now();
      $('ivPick').disabled = true; $('ivSet').disabled = true;
      $('ivRec').textContent = 'Stop'; $('ivResult').innerHTML = ''; $('ivLive').textContent = "Listening... Click Stop when you're done. Your feedback shows below.";
      tick = setInterval(() => {
        const s = (Date.now() - started) / 1000; const [lo, hi] = target(q);
        $('ivTimer').textContent = fmt(s); $('ivTimer').className = `timer ${s >= lo && s <= hi ? 'good' : s > hi ? 'long' : ''}`;
      }, 250);
      return;
    }
    recording = false; clearInterval(tick); Capture.stop(); meter('me', 0);
    $('ivPick').disabled = false; $('ivSet').disabled = false;
    const q = recQ; const setId = recSet; const seconds = (Date.now() - started) / 1000; const myNav = nav;
    $('ivRec').textContent = 'Start answering'; $('ivLive').textContent = 'Writing down what you said...';
    const { text } = await api.voiceStop();
    if (nav !== myNav) return; // she moved to another question meanwhile
    if (!text || text.split(/\s+/).length < 4) {
      $('ivLive').textContent = "I didn't hear much. Check that the Mic bar moves when you talk. If it doesn't, pick your mic in Windows sound settings.";
      return;
    }
    await feedback(q, setId, text, seconds, myNav);
  });
  // The AI looks at one answer, spoken or typed.
  async function feedback(q, setId, text, seconds, myNav, typed = false) {
    $('ivLive').textContent = 'Coaching your answer...';
    let r = await api.iv.grade(setId, q.id, text, seconds, typed);
    // The AI was busy: her words stay on the page, with a button to ask again.
    while (!r.ok && nav === myNav) {
      warn(r.error);
      $('ivLive').innerHTML = `<b>What you said</b> <span>${esc(text)}</span> <button type="button" class="ghost small" id="ivAgain">Get feedback again</button>`;
      await new Promise((go) => { $('ivAgain').addEventListener('click', go); waitAgain = go; });
      waitAgain = null; if (nav !== myNav || recording || starting) return;
      warn(''); $('ivLive').textContent = 'Coaching your answer...';
      r = await api.iv.grade(setId, q.id, text, seconds, typed);
    }
    if (nav !== myNav) { if (r.ok) render(r.state); return; } // she moved on: the try is saved, its feedback is not shown over another question
    $('ivLive').textContent = '';
    if (!r.ok) { warn(r.error); return; }
    ST = r.state; showResult(q, setId, text, seconds, r.result);
    render();
    if ($('ivDrill').checked && !r.result.quick) startDrill(q, setId, text); // Follow-up drill: the AI digs into this answer
    $('ivResult').scrollIntoView({ behavior: 'smooth', block: 'start' });
    return true;
  }
  // Type it instead: practice works before the speech download, or in a quiet library.
  const typeBox = (on) => { $('ivTypeBox').hidden = !on; $('ivTypeGo').setAttribute('aria-expanded', String(on)); if (on) $('ivType').focus(); };
  $('ivTypeGo').addEventListener('click', () => typeBox($('ivTypeBox').hidden));
  $('ivTypeSend').addEventListener('click', async () => {
    const q = question(); const text = $('ivType').value.trim(); if (!q || recording || starting) return;
    if (text.split(/\s+/).length < 4) { $('ivLive').textContent = 'Write a sentence or two first.'; $('ivType').focus(); return; }
    waitAgain?.(); cancelTake(); hideDrill(); $('ivTypeSend').disabled = true; $('ivResult').innerHTML = ''; const myNav = nav;
    try { if (await feedback(q, pset, text, Math.round(text.split(/\s+/).length / 2.5), myNav, true)) { $('ivType').value = ''; typeBox(false); } } finally { $('ivTypeSend').disabled = false; } // the words stay until there is feedback
  });
  api.onVoice((v) => {
    if (drillRec) { if (v.error) warn(`Speech-to-text: ${v.error}`); else if (v.text) $('ivDrillLive').textContent = v.text; return; }
    if (!recording) return;
    if (v.error) { warn(`Speech-to-text: ${v.error}`); return; }
    if (v.text) $('ivLive').textContent = v.text;
  });

  const TIPS = { Situation: 'Where and when. One or two sentences of background.', Task: 'What your job was, or the goal.', Action: 'What YOU did, step by step. The biggest part.', Result: 'What changed, with a number if you have one.',
    Present: 'Who you are now.', Past: 'What you did before that led here.', Future: 'What you want next, and why this job.', Answer: 'The direct answer, said first.', Reasoning: 'Why it is true, step by step.',
    Assumptions: 'What you took for granted, said out loud.', Tradeoffs: 'What you gave up, and why it was worth it.', Check: 'How you would test that the answer is right.', Ownership: 'The part you personally did.', Proof: 'How you know the number is real.' };
  function showResult(q, setId, said, seconds, r) {
    const [lo, hi] = target(q);
    const technical = q.type === 'technical';
    const timeNote = seconds < lo ? `a bit short (${fmt(seconds)}, aim for ${fmt(lo)} to ${fmt(hi)})` : seconds > hi ? `a bit long (${fmt(seconds)}, aim for ${fmt(lo)} to ${fmt(hi)})` : `a good length (${fmt(seconds)})`;
    const fillers = Object.entries(r.fillers || {}).map(([w, n]) => `${w} ${n}`).join(', ');
    const sample = q.answer?.full || q.draft?.full || '';
    const SC = { answered: 'Answered it', structure: 'Structure', specific: 'Specific', impact: 'Impact', delivery: 'Delivery' };
    const scores = r.scores && typeof r.scores === 'object' ? Object.entries(SC).filter(([k]) => r.scores[k]) : [];
    $('ivResult').innerHTML = `<div class="card">
      ${(r.fixed || []).length ? `<div class="fixedpills"><span class="muted small">What you fixed</span>${r.fixed.map((f) => `<span class="fixedpill">✓ ${esc(f)}</span>`).join('')}</div>` : ''}
      ${scores.length ? `<div class="scores">${scores.map(([k, n]) => { const v = Math.max(1, Math.min(5, Math.round(Number(r.scores[k]) || 0))); return `<div class="score s${v}"><b>${v}<i>/5</i></b><span>${n}</span></div>`; }).join('')}</div>` : ''}
      <div class="beats">${(r.beats || []).map((b) => `<span class="beat ${b.hit ? 'hit' : ''}"${TIPS[b.name] ? ` data-tip="${esc(TIPS[b.name])}"` : ''}>${b.hit ? '✓' : '○'} ${esc(b.name)}</span>`).join('')}</div>
      ${r.goodLine ? `<p class="muted small" style="margin:12px 0 4px">Your best line</p><div class="goodline">${esc(r.goodLine)}</div>` : ''}
      ${r.praise ? `<p>${esc(r.praise)}</p>` : ''}
      <p class="muted small" style="margin:12px 0 4px">One thing to fix</p><div class="fix">${esc(r.fix)}</div>
      <p class="muted small">Your answer was ${timeNote}.${fillers ? ` Filler words: ${esc(fillers)}.` : ''}</p>
      ${r.better ? `<details open><summary>${technical ? 'A model answer' : 'A stronger version, built from your own words'}</summary>
        <textarea id="ivBetter" rows="6">${esc(r.better)}</textarea>
        ${(r.changed || []).length ? `<p class="muted small">Changed or added: ${r.changed.map(esc).join(' / ')}</p>` : ''}
        <div class="row"><button id="ivKeepBetter" class="primary">Keep this version</button><span class="muted small">Edit it first if you like. You can stray from it when you say it.</span></div></details>` : ''}
      ${sample ? `<details><summary>The sample answer, to compare with what you said</summary><p>${esc(sample)}</p><p class="muted small">What you said: ${esc(said)}</p></details>` : `<details><summary>What you said</summary><p>${esc(said)}</p></details>`}
      ${(r.learnedNow || []).length ? `<div class="learnednote"><b>New about your style</b> · ${r.learnedNow.map(esc).join(' · ')} <a href="#" id="ivSeeLearned">See all</a></div>` : ''}
      <div class="row">
        <button id="ivRetry" class="primary">Try again without looking</button>
        ${r.followUp && !$('ivDrill').checked ? '<button id="ivFollow" class="ghost">Answer their follow-up</button>' : ''}
        <button id="ivNext2" class="ghost">Next question</button>
      </div>
      ${r.followUp && !$('ivDrill').checked ? `<p class="muted small">Follow-up: ${esc(r.followUp)}</p>` : ''}
      ${r.quick ? '<p class="muted small">This is a simple check on your laptop, with no AI. With a free AI key, you also get a stronger version of your own answer.</p><button type="button" id="ivGetKey" class="ghost">Get my free key</button>' : `<p class="muted small">Coached by ${esc(r.model || 'AI')}.</p>`}</div>`;
    $('ivGetKey')?.addEventListener('click', () => window.Guide.open('ai'));
    $('ivRetry').addEventListener('click', () => { $('ivResult').innerHTML = ''; currentQ = q.id; showQuestion(); $('ivRec').click(); });
    $('ivNext2').addEventListener('click', () => $('ivNext').click());
    if ($('ivSeeLearned')) $('ivSeeLearned').addEventListener('click', (e) => { e.preventDefault(); go('learned'); });
    if (r.followUp && $('ivFollow')) $('ivFollow').addEventListener('click', async () => {
      const f = await api.iv.followUp(setId, r.followUp);
      render(f.state);
      const asked = practiceSet()?.questions.find((x) => x.id === f.qId) || practiceQs(practiceSet()).find((x) => x.text.toLowerCase() === r.followUp.toLowerCase());
      if (asked) currentQ = asked.id; render(); $('ivResult').innerHTML = '';
      if ($('ivAutoRead').checked) speak(r.followUp);
    });
    if (r.better) $('ivKeepBetter').addEventListener('click', async () => {
      const full = $('ivBetter').value.trim();
      $('ivLive').textContent = 'Keeping it and rewriting your key points...';
      const rc = await api.iv.cues(setId, q.id, full); // key points that match the new version
      const cues = rc.ok && rc.cues.length ? rc.cues : cueLines(full);
      // Kept answers also teach the AI how you talk (the app saves it as a voice sample).
      render(await api.iv.keep(setId, q.id, { cues, number: q.answer?.number || '', storyId: q.answer?.storyId || '', full, by: 'From practice' }));
      $('ivLive').textContent = 'Kept. Your cue card is updated, and the AI learned from how you said it.';
    });
  }
  // ---------- Follow-up drill ----------
  // After a practice answer, the AI asks a follow-up about it (result, why, what she'd change, in turn), up to 3.
  // She answers out loud; each answer can be kept as a follow-up of that question, which live calls use first.
  function hideDrill() {
    if (drillRec) return; // never cut off a recording
    if (drill) { try { speechSynthesis.cancel(); } catch { /* no voice */ } } // stop reading the old follow-up
    drill = null; $('ivDrillBox').hidden = true;
  }
  // She moved on while answering (Next question, another question or interview): that try is dropped, the mic is freed.
  function cancelTake() {
    if (recording) {
      recording = false; clearInterval(tick); Capture.stop(); meter('me', 0); api.voiceStop().catch(() => {});
      $('ivPick').disabled = false; $('ivSet').disabled = false; $('ivRec').textContent = 'Start answering';
      $('ivLive').textContent = 'Skipped. That try was not saved.';
    }
    if (drillRec) {
      drillRec = false; clearInterval(drillTick); Capture.stop(); meter('me', 0); api.voiceStop().catch(() => {});
      $('ivDrillEnd').disabled = false; $('ivDrillRec').textContent = 'Answer out loud';
    }
  }
  // Moving to another question: any try in progress stops, old feedback and the old follow-up go away.
  function leaveQuestion() { nav++; $('ivLive').textContent = ''; cancelTake(); hideDrill(); $('ivResult').innerHTML = ''; }
  function drillButtons(answered) {
    const last = drill.history[drill.history.length - 1];
    $('ivDrillAfter').hidden = !answered;
    $('ivDrillKeep').hidden = !answered; $('ivDrillKeep').disabled = false; $('ivDrillKeep').textContent = last && last.kept ? 'Kept' : 'Keep this answer';
    if (last && last.kept) $('ivDrillKeep').disabled = true;
    $('ivDrillNext').hidden = !answered || drill.history.length >= DRILL_MAX;
    $('ivDrillRec').textContent = answered ? 'Answer again' : 'Answer out loud';
  }
  async function askDrill() {
    const d = drill; if (!d) return;
    $('ivDrillBox').hidden = false; $('ivDrillAfter').hidden = true; $('ivDrillKept').textContent = ''; $('ivDrillTip').hidden = true;
    $('ivDrillCount').textContent = `${d.history.length + 1} of ${DRILL_MAX}`;
    $('ivDrillQ').textContent = 'Thinking of a follow-up...'; $('ivDrillRec').disabled = true; $('ivDrillSpeak').disabled = true;
    $('ivDrillKeep').hidden = true; $('ivDrillNext').hidden = true; $('ivDrillLive').textContent = ''; $('ivDrillSaid').value = '';
    // The follow-up made ready while she read the feedback, or the one still on its way (never asked for twice).
    let r = d.next && d.next.followUp ? d.next : null;
    if (!r) { try { r = await (d.pending || api.iv.drillAsk(d.setId, d.qId, { said: d.said, history: d.history, n: d.history.length })); } catch { r = null; } }
    if (drill !== d) return; // she moved on
    d.next = null; d.pending = null;
    if (r && r.ok === false) { hideDrill(); warn(r.error); return; } // the question was removed
    const f = (r && r.followUp) || ['What was the result?', 'Why did you choose that approach?', 'What would you do differently next time?'][d.history.length % 3];
    d.history.push({ q: f, a: '' });
    $('ivDrillQ').textContent = f; $('ivDrillRec').disabled = false; $('ivDrillSpeak').disabled = false;
    drillButtons(false);
    if ($('ivAutoRead').checked && onPractice()) speak(f);
  }
  const onPractice = () => Boolean($('sub-practice').offsetParent); // the Practice page is on screen
  function startDrill(q, setId, said) {
    drill = { setId, qId: q.id, said, history: [], next: null, pending: null };
    askDrill();
  }
  $('ivDrillSpeak').addEventListener('click', () => { const t = $('ivDrillQ').textContent; if (t && drill) speak(t); });
  $('ivDrillRec').addEventListener('click', async () => {
    if (!drill || drillStarting || recording) return;
    if (!drillRec) {
      speechSynthesis.cancel();
      const d0 = drill;
      drillStarting = true; $('ivDrillRec').textContent = 'Starting your mic...';
      try {
        if (!(await window.startMic(meter, 'practice'))) { if (drill === d0) drillButtons(Boolean(d0.history[d0.history.length - 1]?.a)); return; }
      } finally { drillStarting = false; }
      if (drill !== d0) { Capture.stop(); meter('me', 0); api.voiceStop().catch(() => {}); return; } // she moved on while the mic started
      drillRec = true; drillStarted = Date.now();
      $('ivDrillRec').textContent = 'Stop'; $('ivDrillLive').textContent = "Listening... Click Stop when you're done.";
      $('ivDrillAfter').hidden = true; $('ivDrillKeep').hidden = true; $('ivDrillNext').hidden = true; $('ivDrillEnd').disabled = true;
      drillTick = setInterval(() => { $('ivDrillTimer').textContent = fmt((Date.now() - drillStarted) / 1000); }, 250);
      return;
    }
    drillRec = false; clearInterval(drillTick); Capture.stop(); meter('me', 0); $('ivDrillEnd').disabled = false;
    const d = drill; const last = d.history[d.history.length - 1];
    $('ivDrillRec').textContent = 'Answer out loud'; $('ivDrillLive').textContent = 'Writing down what you said...';
    const { text } = await api.voiceStop();
    if (drill !== d) return;
    if (!text || text.split(/\s+/).length < 3) {
      $('ivDrillLive').textContent = "I didn't hear much. Check that the Mic bar moves when you talk.";
      drillButtons(Boolean(last.a)); return;
    }
    last.a = text; last.kept = false; const take = (last.take = (last.take || 0) + 1);
    $('ivDrillSaid').value = text; $('ivDrillLive').textContent = '';
    drillButtons(true);
    // Short feedback on this answer, and the next follow-up made ready while she reads it (asked for once only).
    const more = d.history.length < DRILL_MAX && !d.next && !d.pending;
    const p = api.iv.drillAsk(d.setId, d.qId, { said: d.said, history: d.history.map((h) => ({ q: h.q, a: h.a })), n: d.history.length, tipOnly: !more });
    if (more) d.pending = p;
    let r = null; try { r = await p; } catch { r = null; }
    if (drill !== d) return;
    if (more && d.pending === p) { d.pending = null; if (r && r.followUp && last === d.history[d.history.length - 1]) d.next = { followUp: r.followUp }; }
    if (last !== d.history[d.history.length - 1] || last.take !== take) return; // a newer answer or follow-up is on screen
    if (r && r.tip) { $('ivDrillTip').textContent = r.tip; $('ivDrillTip').hidden = false; }
  });
  $('ivDrillKeep').addEventListener('click', async () => {
    const d = drill; if (!d) return;
    const last = d.history[d.history.length - 1]; const full = $('ivDrillSaid').value.trim();
    if (!last || !full) return;
    $('ivDrillKeep').disabled = true;
    let r = null; try { r = await api.iv.keepFollowUp(d.setId, d.qId, last.q, full); } catch (e) { r = { ok: false, error: 'That answer could not be kept. Try again.' }; }
    if (!r.ok) { if (drill === d) $('ivDrillKeep').disabled = false; warn(r.error); return; }
    render(r.state); // Interview questions shows the kept follow-up right away
    if (drill !== d) return;
    last.kept = true; last.a = full;
    $('ivDrillKeep').textContent = 'Kept';
    $('ivDrillKept').textContent = 'Kept. On a live call, this shows first when they ask this follow-up.';
  });
  $('ivDrillNext').addEventListener('click', () => { if (drill && !drillRec && drill.history.length < DRILL_MAX) askDrill(); });
  $('ivDrillEnd').addEventListener('click', () => { if (!drillRec) { speechSynthesis.cancel(); hideDrill(); render(); } });

  // A quick cue card from a full answer: the first few words of each sentence.
  const cueLines = (full) => full.split(/(?<=[.!?])\s+/).filter(Boolean).slice(0, 5).map((s) => s.split(/\s+/).slice(0, 6).join(' ').replace(/[,.;]$/, ''));

  // ---------- question lists (an interview, tech questions, resume roast) ----------
  // How likely a question is: it matches the job post, or they asked it in real calls.
  const STOP = new Set('about would could should their there which where what when your yours with from have this that tell describe time give example experience project work team'.split(' '));
  const keys = (t) => [...new Set(String(t).toLowerCase().match(/[a-z][a-z0-9+-]{4,}/g) || [])].filter((w) => !STOP.has(w));
  function oddsTags(q, set) {
    const out = []; const post = String(set.posting || '').toLowerCase();
    if (post) { const k = keys(q.text); const hit = k.filter((w) => post.includes(w)).length; if (hit >= 2 || (k.length === 1 && hit === 1)) out.push('In the job post'); }
    const n = (q.heardIn || []).length; if (n) out.push(n === 1 ? 'Asked in 1 call' : `Asked in ${n} calls`);
    return out;
  }
  let qFilter = 'all'; // All / Need an answer / Kept / With pictures, above the question list
  // Undo for removing: the shared toast at the bottom of the window (motion.js), so it shows wherever she is in a long list.
  // Removes within 20 seconds add up, and Undo (or Ctrl+Z) puts them all back (newest first, so each lands where it was).
  // These are removed for real right away; Undo brings them back with restoreQuestions.
  let undoDel = null; let lastDel = 0;
  function offerUndo(setId, items, text) {
    if (!items || !items.length || !window.Undo) return;
    const still = undoDel && undoDel.setId === setId && window.Undo.current() === undoDel.entry; // the last toast is still ours
    if (!still) undoDel = { setId, groups: [], n: 0 };
    undoDel.groups.push(items); undoDel.n += 1; undoDel.first = items[0].q.id;
    const u = undoDel;
    u.entry = window.Undo.offer({ key: `q:${setId}`, ms: 20000, text: u.n > 1 ? `${text} (${u.n} removes)` : text, undoLabel: u.n > 1 ? `Undo all ${u.n}` : 'Undo',
      undo: async () => {
        if (undoDel === u) undoDel = null;
        render(await api.iv.restoreQuestions(u.setId, [...u.groups].reverse().flat()));
        if (DRILL_NAMES[u.setId]) { window.RM.showTab(u.setId); return; }
        if (window.RM && window.RM.showTab) window.RM.showTab('questions');
        if (window.IV && window.IV.showQuestion) window.IV.showQuestion(u.setId, u.first);
      } });
  }
  // The questions with where each was, for Undo.
  const snap = (set, ids) => set.questions.map((q, at) => ({ q: JSON.parse(JSON.stringify(q)), at, after: at ? set.questions[at - 1].id : null })).filter((x) => ids.has(x.q.id));
  function renderQuestions(set, box, setId) {
    // Right after a remove, the next question moves up under the mouse: a quick second click does nothing.
    if (!box.dataset.delguard) { box.dataset.delguard = '1'; box.addEventListener('click', (e) => { if (Date.now() - lastDel < 700 && e.target.closest('button')) { e.stopPropagation(); e.preventDefault(); } }, true); }
    const isKept = (q) => Boolean(q.answer?.approved);
    const hasPic = (q) => Boolean((q.pictures || []).length);
    if (qFilter === 'pics' && !set.questions.some(hasPic)) qFilter = 'all'; // no pictures in this list: show them all
    // Questions Diagram practice made from a picture (without a kept answer), so they can all go in one step.
    // The button to remove them shows once, on the first question with that picture.
    const firstWith = (file) => (set.questions.find((x) => (x.pictures || []).some((p) => p.file === file)) || {}).id;
    // Same rule as removePictureQuestions in the main process: a kept or practiced question stays,
    // with the questions above it and its own follow-ups.
    const fam = (id) => { const g = new Set([id]); for (let grew = true; grew;) { grew = false; for (const x of set.questions) if (x.parentId && g.has(x.parentId) && !g.has(x.id)) { g.add(x.id); grew = true; } } return g; };
    const picGone = (file) => {
      const gone = new Set(); const byId = new Map(set.questions.map((x) => [x.id, x]));
      for (const x of set.questions) if (x.source === 'picture' && (x.pictures || []).some((p) => p.file === file)) for (const id of fam(x.id)) gone.add(id);
      for (const x of set.questions) if (gone.has(x.id) && (x.answer?.approved || (x.attempts || []).length)) {
        for (let y = x; y; y = y.parentId ? byId.get(y.parentId) : null) gone.delete(y.id);
        for (const id of fam(x.id)) gone.delete(id);
      }
      return gone.size;
    };
    const counts = new Map(); const madeFrom = (file) => { if (!counts.has(file)) counts.set(file, picGone(file)); return counts.get(file); };
    const shown = set.questions.filter((q) => qFilter === 'all' || (qFilter === 'pics' ? hasPic(q) : qFilter === 'kept' ? isKept(q) : !isKept(q)));
    box.innerHTML = shown.length ? shown.map((q) => {
      const a = q.answer?.approved ? q.answer : null; const d = q.draft || null;
      const type = TYPE_NAMES[q.type] || q.type;
      const typeShown = type && !q.text.toLowerCase().includes(type.toLowerCase()) ? type : '';
      const odds = oddsTags(q, set);
      const qhead = qEditing[q.id] ? `<div class="qedit" data-qe="${esc(q.id)}"><input class="qeditin" value="${esc(qEditing[q.id].text)}" aria-label="The question. Enter saves. Esc cancels." title="Enter saves. Esc cancels." maxlength="600"><button data-qsave="${esc(q.id)}">Save</button><button class="ghost" data-qcancel="${esc(q.id)}">Cancel</button></div>`
        : `<b class="qtext">${esc(q.text)}</b><button class="qpen" data-qedit="${esc(q.id)}" title="Edit the question" aria-label="Edit the question">${PEN}<span>Edit</span></button>`;
      return `<div class="card${q.parentId ? ' fucard' : ''}${qEditing[q.id] ? ' qediting' : ''}" data-qcard="${esc(q.id)}"><div class="qrow"><div class="grow">${qhead}${odds.map((t) => `<i class="oddstag">${esc(t)}</i>`).join('')}
        <div class="qsrc" style="margin-top:6px">${[q.parentId && `Follow-up to "${(set.questions.find((x) => x.id === q.parentId)?.text || 'a question').slice(0, 60)}"`, q.askedBy && (/^any/i.test(q.askedBy) ? 'Anyone may ask this' : `${q.askedBy} may ask this`), typeShown, q.source === 'heard' && (q.heardIn || []).length ? '' : SRC[q.source] || q.source, q.topic && TOPIC[q.topic], a && '✓ Answer kept', d && (d.fromCall ? 'What you said in the call, not checked yet' : a ? 'New sample ready' : 'Sample answer ready'), q.attempts.length && plural(q.attempts.length, 'try').replace('trys', 'tries')].filter(Boolean).map(esc).join(' · ')}</div></div>
        <div class="row qacts" style="margin:0">${!a && !d ? `<button class="ghost" data-draft="${q.id}" ${loading[q.id] ? 'disabled' : ''}>Write a sample answer</button>` : ''}<button class="ghost" data-prac="${q.id}">${q.parentId ? 'Practice with its question' : (q.pictures || []).length ? 'Say it out loud' : 'Practice'}</button>
          <details class="dotmenu"><summary aria-label="More for this question" title="More">⋯</summary><div class="dotlist">${a ? '' : `<button class="ghost" data-own="${q.id}">Write my own</button>`}${a || d ? `<button class="ghost" data-draft="${q.id}" ${loading[q.id] ? 'disabled' : ''}>Write a new sample</button>` : ''}${(q.pictures || []).length ? '' : `<button class="ghost" data-picadd="${q.id}" data-picone="1" title="Adds the screenshot you copied (Windows key + Shift + S). Nothing copied? You pick a file.">Add a picture</button>`}<button class="ghost qremove" data-del="${q.id}" data-hold="Hold to remove" title="Press and hold to remove this question. You can undo it for 20 seconds.">Remove question</button></div></details><span class="muted small" data-picmsg="${q.id}" role="status"></span></div></div>
        ${(q.pictures || []).length ? `<div class="qpics">${q.pictures.map((p) => `<figure class="qpic"><button class="qpicopen" data-piczoom="${esc(p.file)}" title="Show the full picture" aria-label="Show the full picture"><img data-pic="${esc(p.file)}" alt="Picture for this question" loading="lazy" decoding="async"></button><figcaption><button class="ghost small" data-picprac="${q.id}" data-file="${esc(p.file)}">Practice in Diagram practice</button>${q.source === 'picture' ? '' : `<button class="linkbtn small" data-picdel="${q.id}" data-file="${esc(p.file)}" data-hold="Hold to remove" title="Press and hold to remove this picture">Remove picture</button>`}${firstWith(p.file) === q.id && madeFrom(p.file) ? `<button class="linkbtn small" data-picqdel="${esc(p.file)}" data-hold="Hold to remove" title="Press and hold to remove these questions">${q.source === 'picture' ? `Remove the ${plural(madeFrom(p.file), 'question')} made from this picture` : `Remove the ${plural(madeFrom(p.file), 'new picture question')}`}</button>` : ''}</figcaption></figure>`).join('')}</div>` : ''}
        ${loading[q.id] ? `<p class="muted">Writing a new sample answer from your facts, files and stories... ${(WR.chosen === 'codex' || (!WR.chosen && window.RM?.S?.useCodex)) ? '(Codex can take up to a minute.)' : ''}</p>` : ''}
        ${editQ[q.id] ? editorHtml(q, typeof editQ[q.id] === 'object' ? editQ[q.id] : a || { cues: [], number: '', full: '' }, 'kept') : a ? keptHtml(q, a) : ''}
        ${q.notes ? `<details class="qnotes"><summary>${q.source === 'picture' ? 'Where to look in the picture' : 'Your notes from the file (not to say out loud)'}</summary>${String(q.source === 'picture' ? String(q.notes).replace(/^Where to look: /, '') : q.notes).split(/\n{2,}/).map((p) => `<p>${esc(p)}</p>`).join('')}</details>` : ''}
        ${(q.history || []).length ? historyHtml(q) : ''}
        ${d && !loading[q.id] ? editorHtml(q, d, 'draft') : ''}
        ${consultSt[q.id] ? consultHtml(q) : ''}</div>`;
    }).join('') : set.questions.length ? `<p class="muted qnone">${qFilter === 'kept' ? 'No kept answers yet.' : qFilter === 'pics' ? 'No questions with pictures yet.' : 'Every question has an answer you kept.'}</p>` : '';
    if (set.questions.length) {
      const n = { all: set.questions.length, need: set.questions.filter((q) => !isKept(q)).length, kept: set.questions.filter(isKept).length, pics: set.questions.filter(hasPic).length };
      const seg = [['all', 'All'], ['need', 'Need an answer'], ['kept', 'Kept'], ...(n.pics ? [['pics', 'With pictures']] : [])].map(([k, t]) => `<button data-qf="${k}" class="${qFilter === k ? 'on' : ''}">${t} ${n[k]}</button>`).join('');
      box.insertAdjacentHTML('afterbegin', `<div class="card qtools"><div class="seg qfilter" role="group" aria-label="Show questions">${seg}</div><span class="grow"></span><div class="row writerrow"><span class="muted small">Sample answers written by</span>${writerSelect()}</div></div>`);
      box.querySelectorAll('[data-qf]').forEach((b) => b.addEventListener('click', () => { qFilter = b.dataset.qf; renderQuestions(set, box, setId); }));
    }
    box.querySelectorAll('select.writerpick').forEach((sel) => sel.addEventListener('change', () => {
      WR.chosen = sel.value; document.querySelectorAll('select.writerpick').forEach((x) => { x.value = sel.value; });
      window.RM.save({ sampleWriter: sel.value });
    }));
    box.querySelectorAll('[data-again]').forEach((b) => b.addEventListener('click', () => draft(setId, b.dataset.again)));
    box.querySelectorAll('[data-draft]').forEach((b) => b.addEventListener('click', () => draft(setId, b.dataset.draft)));
    box.querySelectorAll('[data-prac]').forEach((b) => b.addEventListener('click', () => practice(setId, b.dataset.prac)));
    // Remove question: gone at once, with its follow-ups, and Undo puts them all back for 20 seconds.
    box.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
      if (Date.now() - lastDel < 700) return; // a double-click doesn't also remove the next question
      lastDel = Date.now();
      const id = b.dataset.del; const gone = new Set([id]);
      for (let grew = true; grew;) { grew = false; for (const x of set.questions) if (x.parentId && gone.has(x.parentId) && !gone.has(x.id)) { gone.add(x.id); grew = true; } }
      const items = snap(set, gone);
      const q0 = set.questions.find((x) => x.id === id);
      render(await api.iv.removeQuestion(setId, id));
      offerUndo(setId, items, `Removed "${(q0 ? q0.text : '').slice(0, 60)}"${gone.size > 1 ? ` and ${plural(gone.size - 1, 'follow-up')}` : ''}.`);
    }));
    box.querySelectorAll('[data-picqdel]').forEach((b) => b.addEventListener('click', async () => {
      if (Date.now() - lastDel < 700) return; lastDel = Date.now();
      const r = await api.iv.removePictureQuestions(setId, b.dataset.picqdel);
      if (!r || !r.ok) return;
      render(r.state);
      if (!r.removed) { window.RM.warn('Nothing to remove. You practiced or kept answers for those questions, so they stay.'); return; }
      offerUndo(setId, r.items, `Removed ${plural(r.removed, 'question')} made from that picture.`);
    }));
    // Pictures on questions: add one, remove one, or practice with it on the Diagrams page.
    box.querySelectorAll('[data-picadd],[data-picpaste]').forEach((b) => b.addEventListener('click', async () => {
      if (b.disabled) return; b.disabled = true; // a double-click opens one file window, not two
      let r; try {
        if (b.dataset.picone) { // one button: the copied screenshot if there is one, else pick a file
          r = await api.iv.addPicture(setId, b.dataset.picadd, { clipboard: true });
          if (r && !r.ok && /^No picture to paste/.test(r.error || '')) r = await api.iv.addPicture(setId, b.dataset.picadd);
        } else r = await api.iv.addPicture(setId, b.dataset.picadd || b.dataset.picpaste, b.dataset.picpaste ? { clipboard: true } : undefined);
      } catch { r = { ok: false, error: 'Kindprep couldn\'t add that picture. Try another one.' }; } finally { b.disabled = false; }
      if (r && r.ok) { render(r.state); return; }
      if (r && r.error) { const m = box.querySelector(`[data-picmsg="${CSS.escape(b.dataset.picadd || b.dataset.picpaste)}"]`); if (m) m.textContent = r.error; else window.RM.warn(r.error); } // the message shows next to this question's buttons
    }));
    box.querySelectorAll('[data-picdel]').forEach((b) => b.addEventListener('click', async () => {
      if (Date.now() - lastDel < 700) return; lastDel = Date.now();
      const items = snap(set, new Set([b.dataset.picdel])); // the question as it was, picture and all
      const r = await api.iv.removePicture(setId, b.dataset.picdel, b.dataset.file);
      if (r && r.ok) { render(r.state); offerUndo(setId, items, 'Removed the picture. The question stays.'); }
    }));
    box.querySelectorAll('[data-piczoom]').forEach((b) => b.addEventListener('click', () => window.Vision && window.Vision.zoomFile(b.dataset.piczoom)));
    box.querySelectorAll('[data-picprac]').forEach((b) => b.addEventListener('click', () => {
      const q = set.questions.find((x) => x.id === b.dataset.picprac);
      // Opens on this question itself, with the file's answer as the model answer. More questions about the picture are one click away there.
      const own = q ? { q: q.text, answer: (q.answer && q.answer.full) || (q.draft && q.draft.full) || '', own: true } : null;
      if (window.Vision) window.Vision.openPicture({ file: b.dataset.file, ivId: setId, qId: q ? q.id : '', note: q ? q.text : '', own });
    }));
    if (window.Vision) box.querySelectorAll('img[data-pic]').forEach((img) => window.Vision.showPicture(img, img.dataset.pic));
    box.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => { editQ[b.dataset.edit] = true; render(); }));
    box.querySelectorAll('[data-own]').forEach((b) => b.addEventListener('click', () => { editQ[b.dataset.own] = true; render(); const t = document.querySelector(`.ed[data-q="${b.dataset.own}"][data-kind="kept"] .dfull`); if (t) t.focus(); }));
    // Go back to an earlier version. The current one moves into the history, so nothing is lost.
    box.querySelectorAll('[data-restore]').forEach((b) => b.addEventListener('click', async () => {
      const [id, i] = b.dataset.restore.split('|'); const q = set.questions.find((x) => x.id === id); const h = q?.history?.[Number(i)]; if (!h) return;
      render(await api.iv.keep(setId, id, { ...h, by: h.by || '', keepDraft: true }));
    }));
    box.querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', () => { delete editQ[b.dataset.cancel]; render(); }));
    box.querySelectorAll('[data-drop]').forEach((b) => b.addEventListener('click', async () => { delete fresh[b.dataset.drop]; render(await api.iv.dropDraft(setId, b.dataset.drop)); }));
    // Save what you typed in a sample answer right away, so nothing is lost if you leave before keeping it.
    box.querySelectorAll('.ed[data-kind="draft"]').forEach((ed) => {
      const fields = [...ed.querySelectorAll('textarea, input')];
      window.SaveBtn(ed.querySelector('[data-dsave]'), { read: () => JSON.stringify(edFields(ed)), fields, auto: true,
        write: async () => {
          const q = set.questions.find((x) => x.id === ed.dataset.q); const was = q?.draft?.full || '';
          const f = edFields(ed);
          const st = await api.iv.editDraft(setId, ed.dataset.q, f); if (st) ST = st;
          if (was && f.full && was !== f.full) window.offerMyWords?.(was, f.full); // she fixed a misheard word: offer My words
        } });
    });
    // Your kept answer being edited: Save my answer turns on once something changed.
    box.querySelectorAll('.ed[data-kind="kept"]').forEach((ed) => {
      const b = ed.querySelector('[data-keep]'); const id = ed.dataset.q; if (typeof editQ[id] !== 'object') editBase[id] = JSON.stringify(edFields(ed)); const base = editBase[id]; b.classList.add('savebtn');
      const sync = () => { const dirty = JSON.stringify(edFields(ed)) !== base; b.disabled = !dirty; b.classList.toggle('primary', dirty); b.classList.toggle('ghost', !dirty); };
      ed.addEventListener('input', () => { if (editQ[id]) editQ[id] = edFields(ed); sync(); }); sync();
    });
    box.querySelectorAll('[data-keep]').forEach((b) => b.addEventListener('click', async () => {
      const ed = b.closest('.ed'); const id = ed.dataset.q; const q = set.questions.find((x) => x.id === id);
      const f = edFields(ed); if (!f.full && !f.cues.length) { warn('Write your answer first.'); return; }
      const from = ed.dataset.kind === 'kept' ? q?.answer : q?.draft;
      if (from?.full && f.full) window.offerMyWords?.(from.full, f.full); // "Add SolarXite to My words?"
      if (!f.cues.length) f.cues = cueLines(f.full);
      delete editQ[id]; delete fresh[id];
      render(await api.iv.keep(setId, id, { ...f, storyId: from?.storyId || '', keepDraft: ed.dataset.kind === 'kept', by: ed.dataset.kind === 'kept' ? 'Me' : (q?.draft?.model || 'AI sample') }));
      savedChip(`[data-qcard="${CSS.escape(id)}"] .keptline`);
    }));
    // Rewrite key points: an AI sums up the full answer into short cue lines.
    box.querySelectorAll('[data-recue]').forEach((b) => b.addEventListener('click', async () => {
      const id = b.dataset.recue; const ed = b.closest('.ed'); const q = set.questions.find((x) => x.id === id);
      const full = ed ? ed.querySelector('.dfull').value.trim() : q?.answer?.full || '';
      if (!full) { warn('Write the full answer first. The key points are made from it.'); return; }
      const label = b.textContent; b.disabled = true; b.textContent = 'Rewriting...';
      const r = await api.iv.cues(setId, id, full);
      b.disabled = false; b.textContent = label;
      if (!r.ok) { warn(r.error); return; }
      if (ed) {
        ed.querySelector('.dcues').value = r.cues.join('\n');
        if (r.number && !ed.querySelector('.dnum').value.trim()) ed.querySelector('.dnum').value = r.number;
        ed.querySelector('.dcues').dispatchEvent(new Event('change'));
        const note = ed.querySelector('.ednote'); if (note) note.textContent = 'Key points rewritten. Check them, then click Keep.';
      } else {
        const a = q.answer; render(await api.iv.keep(setId, id, { cues: r.cues, number: a.number || r.number || '', storyId: a.storyId || '', full: a.full, keepDraft: true }));
      }
    }));
    wireQuestionTools(set, box, setId);
  }
  // ---------- 1.0.10: edit a question's words, and Ask AI to change an answer ----------
  const qEditing = {}; // qId -> { text } while its words are being edited
  const consultSt = {}; // qId -> { fb, busy, res: { full, why, question }, err }
  function consultHtml(q) {
    const c = consultSt[q.id]; const r = c.res;
    return `<div class="consult" data-cq="${esc(q.id)}">
      <label>What would you like changed?<textarea class="cfb" rows="2" placeholder="Shorter. Say team lead, not captain. Don't name the class.">${esc(c.fb || '')}</textarea></label>
      <div class="row"><button class="${r ? 'ghost' : 'primary'}" data-cgo="${esc(q.id)}" ${c.busy ? 'disabled' : ''}>${c.busy ? 'Rewriting...' : r ? 'Ask again' : 'Ask AI'}</button><button class="ghost" data-cclose="${esc(q.id)}">Close</button><span class="muted small" role="status">${c.err ? esc(c.err) : c.busy ? 'About 10 to 20 seconds.' : ''}</span></div>
      ${r ? `<div class="consultres"><p class="small consultlbl">New version${r.model ? ` · by ${esc(r.model)}` : ''}</p><p class="fullans">${esc(r.full)}</p>
        ${r.why ? `<p class="muted small">What changed. ${esc(r.why)}</p>` : ''}
        ${r.question && r.question.trim() !== q.text.trim() ? `<label class="check small"><input type="checkbox" class="cqchange" checked> Also change the question to "${esc(r.question)}"</label>` : ''}
        <div class="row"><button class="primary" data-cuse="${esc(q.id)}">Use it</button><button class="ghost" data-cdiscard="${esc(q.id)}">Discard</button></div></div>` : ''}
    </div>`;
  }
  function wireQuestionTools(set, box, setId) {
    const qOf = (id) => set.questions.find((x) => x.id === id);
    box.querySelectorAll('[data-qedit]').forEach((b) => b.addEventListener('click', () => {
      const q = qOf(b.dataset.qedit); if (!q) return; qEditing[q.id] = { text: q.text }; render();
      const inp = document.querySelector(`[data-qe="${CSS.escape(q.id)}"] .qeditin`); if (inp) { inp.focus(); inp.select(); }
    }));
    box.querySelectorAll('.qedit').forEach((row) => {
      const id = row.dataset.qe; const inp = row.querySelector('.qeditin'); const btn = row.querySelector('[data-qsave]'); const q = qOf(id);
      const sb = window.SaveBtn(btn, { read: () => inp.value.trim(), fields: [inp],
        write: async (text) => { if (!text) throw new Error('Type the question first.'); const st = await api.iv.editQuestion(setId, id, text); delete qEditing[id]; render(st); savedChip(`[data-qcard="${CSS.escape(id)}"] .qrow > .grow`); } });
      sb.reset(q ? q.text : '');
      inp.addEventListener('input', () => { if (qEditing[id]) qEditing[id].text = inp.value; });
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); if (!sb.dirty()) { delete qEditing[id]; render(); } else sb.save(); }
        if (e.key === 'Escape') { e.preventDefault(); delete qEditing[id]; render(); const p = document.querySelector(`[data-qedit="${CSS.escape(id)}"]`); if (p) p.focus(); }
      });
    });
    box.querySelectorAll('[data-qcancel]').forEach((b) => b.addEventListener('click', () => { delete qEditing[b.dataset.qcancel]; render(); }));
    // Ask AI to change it: she says what she wants, the AI writes a new version, she picks Use it or Discard.
    box.querySelectorAll('[data-consult]').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.consult; consultSt[id] = consultSt[id] || { fb: '' }; const q0 = qOf(id);
      const kind = b.closest('.ed')?.dataset.kind; consultSt[id].on = kind || (q0?.answer?.approved || !q0?.draft ? 'kept' : 'draft'); // change the one you clicked on
      render();
      const t = document.querySelector(`[data-cq="${CSS.escape(id)}"] .cfb`); if (t) { t.focus(); t.closest('.consult').scrollIntoView({ block: 'nearest' }); }
    }));
    box.querySelectorAll('.consult .cfb').forEach((t) => {
      const id = t.closest('.consult').dataset.cq;
      t.addEventListener('input', () => { if (consultSt[id]) consultSt[id].fb = t.value; });
      t.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || !e.shiftKey)) { e.preventDefault(); t.closest('.consult').querySelector('[data-cgo]').click(); } });
    });
    box.querySelectorAll('[data-cclose],[data-cdiscard]').forEach((b) => b.addEventListener('click', () => { const id = b.dataset.cclose || b.dataset.cdiscard; if (b.dataset.cdiscard && consultSt[id]) { delete consultSt[id].res; } else delete consultSt[id]; render(); }));
    box.querySelectorAll('[data-cgo]').forEach((b) => b.addEventListener('click', async () => {
      const id = b.dataset.cgo; const c = consultSt[id]; const q = qOf(id); if (!c || !q) return;
      c.fb = (b.closest('.consult').querySelector('.cfb').value || '').trim();
      if (!c.fb) { c.err = 'Say what you would like changed first.'; render(); return; }
      const ed = document.querySelector(`.ed[data-q="${CSS.escape(id)}"][data-kind="${c.on}"] .dfull`);
      const current = (ed && ed.value.trim()) || (c.on === 'draft' ? q.draft?.full : q.answer?.full) || q.answer?.full || q.draft?.full || '';
      c.busy = true; c.err = ''; render();
      let r; try { r = await api.iv.consult(setId, id, c.fb, current); } catch (e) { r = { ok: false, error: e?.message }; }
      c.busy = false;
      if (!r || r.ok === false || !r.full) { c.err = (r && r.error) || 'The AI could not rewrite it. Try again.'; render(); return; }
      c.res = { full: r.full, why: r.why || '', question: r.question || '', model: r.model || '' }; render();
    }));
    box.querySelectorAll('[data-cuse]').forEach((b) => b.addEventListener('click', async () => {
      const id = b.dataset.cuse; const c = consultSt[id]; const q = qOf(id); if (!c || !c.res || !q) return;
      const change = b.closest('.consult').querySelector('.cqchange'); const newQ = change && change.checked ? c.res.question : '';
      b.disabled = true;
      try {
        const full = c.res.full; const cues = cueLines(full);
        let st;
        const onDraft = c.on === 'draft' && q.draft;
        if (!onDraft) st = await api.iv.keep(setId, id, { cues, number: q.answer?.number || '', storyId: q.answer?.storyId || '', full, by: 'Me with AI', keepDraft: true });
        else st = await api.iv.editDraft(setId, id, { cues, number: q.draft?.number || q.answer?.number || '', full });
        if (newQ) st = await api.iv.editQuestion(setId, id, newQ);
        delete consultSt[id]; if (!onDraft) delete editQ[id]; else fresh[id] = true;
        render(st); savedChip(`[data-qcard="${CSS.escape(id)}"] .qrow > .grow`);
      } catch (e) { b.disabled = false; warn(e?.message || 'Could not save it. Try again.'); }
    }));
  }
  // ---------- 1.0.10: Move general questions to About me ----------
  const genSug = { key: '', ids: [], busy: false }; const genSkip = {}; let genOpen = ''; let genDone = null;
  const GENERIC = new Set('intern internship interns engineer engineering engineers manufacturing team teams company role work job jobs project projects the and for with you your this that about time tell what why how would could have from into over their they them our are was were will can more most some any each than then also just like make made good best great new skills skill experience problem problems process processes design data people working student students school class classes years year week weeks summer full part hiring manager round final screen recruiter interview interviews question questions answer answers'.split(' '));
  function specificWords(cur) {
    const out = new Set(); const words = (t) => String(t || '').toLowerCase().match(/[a-z0-9][a-z0-9+&-]{2,}/g) || [];
    const add = (w) => { out.add(w.replace(/s$/, '')); if (w.length >= 7) out.add(w.slice(0, 7)); };
    for (const w of [...words(cur.company), ...words(cur.role)]) if (!GENERIC.has(w)) add(w);
    const counts = new Map(); for (const w of words([cur.posting, cur.notes].join(' '))) if (w.length >= 6 && !GENERIC.has(w)) counts.set(w, (counts.get(w) || 0) + 1);
    for (const [w, n] of counts) if (n >= 2) add(w);
    return out;
  }
  function renderMoveGen(cur) {
    const box = $('ivMoveGen');
    if (!cur || isGen(cur) || editing) { box.hidden = true; return; }
    if (genDone && genDone.ivId === cur.id) {
      box.hidden = false;
      box.innerHTML = `<div class="movegenhead"><div class="grow"><b>Moved to About me ✓</b><p class="muted small">${esc(genDone.text)}</p></div><button class="ghost" data-mg-about>Open About me</button><button class="ghost" data-mg-ok>OK</button></div>`;
      box.querySelector('[data-mg-ok]').addEventListener('click', () => { genDone = null; render(); });
      box.querySelector('[data-mg-about]').addEventListener('click', async () => { if (window.Undo && window.Undo.pending()) await window.Undo.flush(); const g = ST.interviews.find(isGen); genDone = null; if (g) { pset = g.id; psetChosen = false; render(await api.iv.setActive(g.id)); go('questions'); } });
      return;
    }
    const key = `${cur.id}:${cur.questions.map((q) => `${q.id}${q.text.length}`).join(',')}`;
    if (genSug.key !== key && !genSug.busy) {
      genSug.busy = true;
      Promise.resolve(api.iv.suggestGeneral(cur.id)).then((ids) => { genSug.ids = Array.isArray(ids) ? ids : []; }).catch(() => { genSug.ids = []; })
        .finally(() => { genSug.key = key; genSug.busy = false; const c = iv(); if (c && c.id === cur.id) renderMoveGen(c); });
    }
    const ids = genSug.key === key ? genSug.ids.filter((id) => cur.questions.some((q) => q.id === id)) : [];
    if (!ids.length || genSkip[cur.id]) { box.hidden = true; return; }
    box.hidden = false;
    const n = ids.length; const word = plural(n, 'question');
    if (genOpen !== cur.id) {
      box.innerHTML = `<div class="movegenhead"><div class="grow"><b>Move general questions to About me</b><p class="muted small">${esc(word)} here fit every interview. Moving them means one fix updates every interview.</p></div><button class="primary" data-mg-open>Review ${esc(word)}</button><button class="ghost" data-mg-skip>Not now</button></div>`;
      box.querySelector('[data-mg-open]').addEventListener('click', () => { genOpen = cur.id; renderMoveGen(cur); });
      box.querySelector('[data-mg-skip]').addEventListener('click', () => { genSkip[cur.id] = true; renderMoveGen(cur); });
      return;
    }
    const qs = ids.map((id) => cur.questions.find((q) => q.id === id)).filter(Boolean);
    // Tick only questions with no words from this company: its name, role, or the topic words its notes repeat
    // (a sterilizer question stays here). She can still tick the others.
    const own = specificWords(cur);
    const plain = (q) => !(q.text.toLowerCase().match(/[a-z0-9][a-z0-9+&-]{2,}/g) || []).some((w) => !GENERIC.has(w) && (own.has(w) || own.has(w.replace(/s$/, '')) || (w.length >= 7 && own.has(w.slice(0, 7)))));
    box.innerHTML = `<div class="movegenhead"><div class="grow"><b>Move general questions to About me</b><p class="muted small">These fit every interview. Moving them means one fix updates every interview. Uncheck any that are only for ${esc(String(cur.company).split('(')[0].trim())}.</p></div></div>
      <ul class="movelist">${qs.map((q) => `<li><label class="check small"><input type="checkbox" value="${esc(q.id)}" ${plain(q) ? 'checked' : ''}> ${esc(q.text)}${q.answer?.approved ? ' <span class="muted">· answer kept</span>' : ''}</label></li>`).join('')}</ul>
      <div class="row"><button class="primary" data-mg-go>Move ${esc(word)}</button><button class="ghost" data-mg-cancel>Cancel</button><span class="muted small">Their answers and practice tries move too.</span></div>`;
    const go2 = box.querySelector('[data-mg-go]');
    const count = () => { const k = box.querySelectorAll('.movelist input:checked').length; go2.textContent = `Move ${plural(k, 'question')}`; go2.disabled = !k; };
    box.querySelectorAll('.movelist input').forEach((c) => c.addEventListener('change', count));
    count();
    box.querySelector('[data-mg-cancel]').addEventListener('click', () => { genOpen = ''; renderMoveGen(cur); });
    go2.addEventListener('click', () => {
      const pick = [...box.querySelectorAll('.movelist input:checked')].map((c) => c.value); if (!pick.length) return;
      const ivId = cur.id;
      const move = async () => {
        try {
          const r = await api.iv.moveToGeneral(ivId, pick);
          genSug.key = '';
          if (genDone && genDone.ivId === ivId) genDone.text = `${plural(r.moved + r.merged, 'question')} now live in About me${r.merged ? `. ${plural(r.merged, 'one')} was already there, so the answers were joined and nothing was lost` : ''}. Every interview uses them.`;
          render(r.state);
        } catch (e) { genDone = null; render(); warn(e?.message || 'Could not move them. Try again.'); }
      };
      genOpen = '';
      genDone = { ivId, text: `${plural(pick.length, 'question')} now live in About me. Every interview uses them.` };
      if (!window.Undo) { move(); return; }
      // They leave this list now and move for real when the Undo toast goes away (or when she opens About me).
      window.Undo.offer({ text: `Moved ${plural(pick.length, 'question')} to About me.`, hide: pick.map((id) => `#ivQList [data-qcard="${CSS.escape(id)}"]`), commit: move,
        undo: () => { genDone = null; genOpen = ivId; render(); } });
      render();
    });
  }
  // Earlier kept versions of an answer, newest first, with a button to bring one back.
  function historyHtml(q) {
    const when = (t) => (t ? new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'earlier');
    const hist = q.history.map((h, i) => [h, i]).filter(([h]) => h.full || (h.cues || []).length); // an edited question also leaves its old words here
    if (!hist.length) return '';
    return `<details class="history"><summary>Earlier versions (${hist.length})</summary>${hist.map(([h, i]) => `<div class="hist">
      <div class="muted small">${esc(when(h.keptAt))}${h.by ? ` · ${esc(h.by)}` : ''}</div>
      <p class="fullans">${esc(h.full || (h.cues || []).join(' · '))}</p>
      <button class="ghost" data-restore="${q.id}|${i}">Use this version again</button></div>`).join('')}</details>`;
  }
  const edFields = (ed) => ({ cues: ed.querySelector('.dcues').value.split('\n').map((x) => x.trim()).filter(Boolean), number: ed.querySelector('.dnum').value.trim(), full: ed.querySelector('.dfull').value.trim() });
  // Your kept answer: key points on top, the full answer below, and buttons to change it.
  function keptHtml(q, a) {
    const cues = a.cues || [];
    return `<details class="kept keptfold"><summary><span class="keptline"><b>My answer</b> · ${esc(cues.join(' · ') || (a.full || '').slice(0, 140))}</span><span class="keptshow">Show my answer</span></summary>
      <p class="muted small" style="margin:12px 0 4px">Key points</p>
      <ul class="cues">${cues.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>${a.number ? `<p class="small">Key number <b>${esc(a.number)}</b></p>` : ''}
      ${a.full ? `<details><summary>Full answer</summary><p class="fullans">${esc(a.full)}</p></details>` : ''}
      <div class="row"><button class="ghost" data-edit="${q.id}">Edit this</button><button class="ghost" data-consult="${q.id}" ${a.full ? '' : 'disabled title="Add a full answer first"'}>Ask AI to change it</button><button class="ghost" data-recue="${q.id}" ${a.full ? '' : 'disabled title="Add a full answer first"'}>Rewrite key points</button></div></details>`;
  }
  // An answer you can change: a new AI sample (kind "draft") or your kept answer (kind "kept").
  function editorHtml(q, d, kind) {
    const kept = kind === 'kept'; const hasKept = Boolean(q.answer?.approved);
    const title = kept ? 'Edit your answer' : d.fromCall ? 'What you said in the call, not checked yet (fix it and click Keep to use it in calls)' : hasKept ? 'New sample answer (compare it with yours, then keep the one you like)' : 'Sample answer (read it, then say it your own way)';
    const body = `<div class="ed" data-q="${q.id}" data-kind="${kind}">
      <label>Full answer${kept ? ' (write it the way you would say it)' : ''}<textarea class="dfull" rows="9">${esc(d.full || '')}</textarea></label>
      <label>Key points (what you glance at, one per line)<textarea class="dcues" rows="5">${esc((d.cues || []).join('\n'))}</textarea></label>
      <label>Key number <span class="muted small">(optional)</span><input class="dnum" value="${esc(d.number || '')}" placeholder="The one number to remember, like 2.3% or 40 hours"></label>
      ${!kept && (d.unchecked || []).length ? `<p class="small" style="color:var(--warn)">Check these numbers, they're not in your notes: ${d.unchecked.map(esc).join(', ')}</p>` : ''}
      ${!kept && (d.sources || []).length ? `<details><summary>Where the facts came from</summary>${d.sources.map((x) => `<div class="src">${esc(x)}</div>`).join('')}</details>` : ''}
      <div class="row"><button class="primary" data-keep="${q.id}">${kept ? 'Save my answer' : hasKept ? 'Keep this one instead' : 'Keep this version'}</button>${kept ? '' : `<button data-dsave="${q.id}">Save</button>`}
        <button class="ghost" data-consult="${q.id}">Ask AI to change it</button>${kept ? `<button class="ghost" data-cancel="${q.id}">Cancel</button>` : ''}
        <details class="dotmenu"><summary aria-label="More for this answer" title="More">⋯</summary><div class="dotlist"><button class="ghost" data-recue="${q.id}">Rewrite key points</button>${kept ? '' : `<button class="ghost" data-again="${q.id}" title="Don't like it? Write a different one. Pick the AI at the top of the list.">Write another one</button>${hasKept || d.fromCall ? `<button class="ghost" data-drop="${q.id}">Throw it away</button>` : ''}`}</div></details>
        <span class="muted small ednote">${kept ? 'Changed the full answer? Rewrite key points (in ⋯) updates the bullets.' : d.fromCall ? 'From the call transcript, so words and names may be wrong. Not used in live calls until you keep it.' : `Written by ${esc(d.model || 'AI')}. Your changes save by themselves.`}</span></div></div>`;
    return kept ? `<div class="kept">${body}</div>` : `<details class="draftbox" ${fresh[q.id] || !hasKept ? 'open' : ''} style="margin-top:10px"><summary>${title}</summary>${body}</details>`;
  }
  async function draft(setId, qId) {
    loading[qId] = true; render();
    const r = await api.iv.draftAnswer(setId, qId, WR.chosen);
    delete loading[qId];
    if (!r.ok) { render(); warn(r.error); return; }
    fresh[qId] = true; render(r.state);
  }
  $('ivGuess').addEventListener('click', async () => {
    const cur = iv(); if (!cur) return;
    $('ivGuess').disabled = true; $('ivGuessState').textContent = `Thinking of likely questions...${window.RM?.S?.useCodex ? ' Codex can take up to a minute.' : ''}`;
    const r = await api.iv.guess(cur.id);
    $('ivGuess').disabled = false;
    if (iv()?.id === cur.id) $('ivGuessState').textContent = r.ok ? `Added questions (by ${r.model}). Common questions, not leaked ones.` : '';
    if (!r.ok) { warn(r.error); return; } render(r.state);
  });
  // Sample answers for every question that doesn't have one yet. Saved, so they also show instantly in a live call.
  let prepBtn = null;
  async function prepareAll(ivId, stateEl, btn) {
    prepBtn = btn; btn.disabled = true; stateEl.textContent = 'Starting...';
    const r = await api.iv.prepare(ivId);
    btn.disabled = false;
    if (!r.ok) { warn(r.error); stateEl.textContent = ''; return; }
    if (r.total && window.Progress) window.Progress.ok(btn);
    stateEl.textContent = r.total ? `Done. ${r.done} of ${r.total} sample answers written${r.model ? ` by ${r.model}` : ''}. Read them below.` : 'Every question already has a sample answer.';
    render(r.state);
  }
  let prepEl = null;
  api.onPrep((p) => { if (!prepEl) return; if (p.error) warn(p.error); else if (!p.finished) { prepEl.textContent = `Writing sample answer ${p.done + 1} of ${p.total}...`; if (prepBtn && window.Progress && p.total) window.Progress.set(prepBtn, p.done / p.total); } });
  // ---------- rounds: how did it go? ----------
  const STATUS = { next: 'moved on', rejected: "didn't get it", offer: 'got an offer' };
  function renderRound(cur) {
    // Two final rounds in a row, the first only moved on: one final round (the same rule as results.js).
    const all = cur.rounds || []; const rounds = all.filter((r, i) => !(r.outcome === 'next' && r.stage === 'final' && all[i + 1] && all[i + 1].stage === 'final'));
    const done = cur.status === 'rejected' || cur.status === 'offer';
    // Oldest first, like a path: Recruiter ✓ → Technical ✓ → Final (now)
    const name = (st) => esc(window.shortStage(st, ST.stages));
    const steps = rounds.map((r) => `<span class="rstep ${r.outcome}" title="${name(r.stage)} ${STATUS[r.outcome]}">${name(r.stage)} ${r.outcome === 'rejected' ? '✗' : '✓'}</span>`);
    if (!done) steps.push(`<span class="rstep now">${name(cur.stage)} (now)</span>`);
    if (cur.status === 'offer') steps.push('<span class="rstep offer">Offer 🎉</span>');
    if (cur.status === 'rejected') steps.push('<span class="rstep">Didn\'t get it</span>');
    $('ivRoundState').innerHTML = steps.join('<span class="rarrow" aria-hidden="true">→</span>');
    $('ivRound').querySelectorAll('[data-outcome]').forEach((b) => { b.hidden = done && b.dataset.outcome !== cur.status; b.classList.toggle('on', done ? b.dataset.outcome === cur.status : false); b.disabled = done; });
    $('ivRound').classList.toggle('closed', done); $('ivRoundAsk').textContent = done ? 'Result' : 'After this round, mark how it went';
    $('ivUndo').textContent = done ? 'Change result' : 'Undo last';
    $('ivUndo').hidden = !rounds.length;
    if (pickFor !== cur.id) $('ivNextPick').hidden = true; // the picker belongs to the interview you opened it on
  }
  let pickFor = '';
  // Marked an outcome: Undo (or Ctrl+Z) takes it back, the same as the Undo button next to the rounds.
  function offerOutcomeUndo(ivId, what) {
    if (window.Undo) window.Undo.offer({ key: `outcome:${ivId}`, text: `Marked as ${what}.`, undo: async () => { $('ivNextPick').hidden = true; render(await api.iv.outcome(ivId, 'undo')); } });
  }
  $('ivUndo').addEventListener('click', async () => { const cur = iv(); if (!cur) return;
    if (window.Undo?.current()?.key === `outcome:${cur.id}`) { await window.Undo.undo(); return; } // the same undo as the bar, so it never runs twice
    $('ivNextPick').hidden = true; render(await api.iv.outcome(cur.id, 'undo')); });
  $('ivRound').querySelectorAll('[data-outcome]').forEach((b) => b.addEventListener('click', async () => {
    const cur = iv(); if (!cur) return;
    if (b.dataset.outcome !== 'next') {
      render(await api.iv.outcome(cur.id, b.dataset.outcome));
      offerOutcomeUndo(cur.id, b.textContent.trim());
      if (b.dataset.outcome === 'offer') window.celebrate && window.celebrate({ title: 'You got the job!', text: `Congratulations on ${cur.company}! You earned every bit of this.` });
      return;
    }
    const keys = Object.keys(ST.stages); const next = keys[Math.min(keys.indexOf(cur.stage) + 1, keys.length - 1)];
    $('ivNextStage').innerHTML = keys.map((k) => `<option value="${k}" ${k === next ? 'selected' : ''}>${esc(ST.stages[k])}</option>`).join('');
    $('ivNextPick').hidden = false; pickFor = cur.id;
  }));
  $('ivNextCancel').addEventListener('click', () => { $('ivNextPick').hidden = true; });
  // Next round: same interview, answers and notes carry over, then likely questions for the new round.
  $('ivNextGo').addEventListener('click', async () => {
    const cur = iv(); if (!cur) return; $('ivNextPick').hidden = true;
    const stage = $('ivNextStage').value;
    render(await api.iv.outcome(cur.id, 'next', stage)); go('questions');
    offerOutcomeUndo(cur.id, `Got the next round, ${ST.stages[stage] || 'next round'}`);
    window.celebrate && window.celebrate({ title: 'Congratulations!', text: `You made it to the ${ST.stages[stage] || 'next round'} at ${cur.company}. All that prep paid off!` });
    $('ivGuess').click();
  });
  // ---------- questions I'll ask them ----------
  function renderAsk(cur) {
    const list = cur.askThem || [];
    $('ivAskList').innerHTML = list.length ? list.map((a) => `<div class="askrow"><span>${esc(a.text)}</span><button class="ghost small" data-askdel="${a.id}" title="Remove">×</button></div>`).join('') : '<p class="muted small">None yet. Add your own, or click Suggest questions.</p>';
    $('ivAskList').querySelectorAll('[data-askdel]').forEach((b) => b.addEventListener('click', async () => {
      const c = iv(); render(await api.iv.save({ id: c.id, askThem: (c.askThem || []).filter((x) => x.id !== b.dataset.askdel) }));
    }));
  }
  $('ivAskNew').addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter') return; const t = $('ivAskNew').value.trim(); const c = iv(); if (!t || !c) return;
    $('ivAskNew').value = ''; render(await api.iv.save({ id: c.id, askThem: [...(c.askThem || []), { id: `a${Date.now().toString(36)}`, text: t }] }));
  });
  $('ivAskSuggest').addEventListener('click', async () => {
    const c = iv(); if (!c) return; $('ivAskSuggest').disabled = true; $('ivAskState').textContent = 'Thinking of good questions...';
    const r = await api.iv.askThem(c.id); $('ivAskSuggest').disabled = false;
    if (iv()?.id === c.id) $('ivAskState').textContent = r.ok ? `Added by ${r.model}. Remove any you don't like.` : '';
    if (!r.ok) { warn(r.error); return; } render(r.state);
  });

  // "This call is happening now" (hidden since 0.9: the interview is picked at Start call; the button and its id stay).
  $('ivLiveNow').addEventListener('click', () => { const cur = iv(); if (cur && liveNow() !== cur.id) joinCall(cur.id); });
  // "Start a call for this interview": opens Start call with this interview picked (Join call). During a call it
  // switches the call to this interview.
  $('ivStartCall').addEventListener('click', () => { const cur = iv(); if (cur) joinCall(cur.id); });
  const makePdf = async (btn) => {
    const cur = iv(); if (!cur) return;
    const label = btn.textContent; btn.disabled = true; btn.textContent = 'Making the PDF...';
    const r = await api.iv.pdf(cur.id);
    btn.disabled = false; btn.textContent = label;
    if (!r.ok) warn(r.error); else if (!r.canceled && window.Progress) window.Progress.ok(btn);
  };
  // My notes and rules for this interview: saved a moment after you stop typing (and the Save button shows it).
  // The interview they belong to is the one that was open when you typed.
  const ivBox = (box, key) => {
    let forId = '';
    box.addEventListener('input', () => { forId = box.dataset.iv || ''; });
    return window.SaveBtn($(`${box.id}Save`), { read: () => box.value, fields: [box], auto: true, autosave: 700,
      write: async (v) => { const id = forId || box.dataset.iv; if (!id) return; const st = await api.iv.save({ id, [key]: v }); if (st) { ST = st; } } });
  };
  const notesSB = ivBox($('ivNotes'), 'notes');
  const rulesSB = ivBox($('ivRules'), 'rules');
  // Likely technical questions: open Tech questions matched to this interview, and write a set right away.
  $('ivTechJD').addEventListener('click', async () => {
    const cur = iv(); if (!cur) return;
    techIv = cur.id;
    const job = document.querySelector('#techTopics input[value="job"]');
    if (job && !job.checked) { job.checked = true; job.dispatchEvent(new Event('change')); }
    go('tech'); render(); getDrill('tech');
  });
  $('ivPdfTop').addEventListener('click', () => makePdf($('ivPdfTop')));
  $('ivPdfBottom').addEventListener('click', () => makePdf($('ivPdfBottom')));
  $('ivDraftAll').addEventListener('click', () => { const cur = iv(); if (cur) { prepEl = $('ivGuessState'); prepareAll(cur.id, prepEl, $('ivDraftAll')); } });
  $('livePrep').addEventListener('click', () => {
    const cur = (ST && ST.interviews.find((x) => x.id === currentPick().ivId)) || iv(); if (!cur) { $('livePrepState').textContent = 'Add an interview in My interviews first.'; return; }
    prepEl = $('livePrepState'); prepareAll(cur.id, prepEl, $('livePrep'));
  });
  $('ivPracticeAll').addEventListener('click', () => { const cur = iv(); if (cur) practice(cur.id); });
  $('ivAddQs').addEventListener('click', async () => {
    const t = $('ivPaste').value.trim(); if (!t || !iv()) return;
    const st = await api.iv.addQuestions(iv().id, t); if (st.importedFile) qFilter = 'all'; render(st); $('ivPaste').value = '';
    if (st.imported) warn(`Brought in ${st.imported.questions} questions with sample answers and ${st.imported.ask} questions to ask them. Keep the answers you like.`);
    if (st.importedFile) setImportNote(importNote(st.importedFile, ''), st.importedFile.pictures || 0);
  });
  // What a file import brought in, in one or two plain sentences.
  function importNote(r, file, skipped, byAI = false, leftOut = 0, aiDropped = 0) {
    if (!r.questions && !r.answers && !r.followUps && !r.ask && !r.samples && !r.pictures && !r.replaced) return `Everything in ${file || 'it'} was already here. Nothing new to add.`;
    const parts = [plural(r.questions, 'new question'), plural(r.answers, 'answer'), r.followUps ? plural(r.followUps, 'follow-up') : ''].filter(Boolean);
    let m = `${file ? `From ${file}, ` : 'Added '}${parts.join(', ')}${r.ask ? ` and ${plural(r.ask, 'question')} to ask them` : ''}.`;
    if (r.pictures) m += ` ${plural(r.pictures, 'picture')} came in with ${r.pictures === 1 ? 'its question' : 'their questions'}.`;
    else if (aiDropped) m += ` The questions weren't numbered, so an AI split the file and its ${plural(aiDropped, 'picture')} were left out. Number the questions (1. Why this company?) to bring pictures in.`;
    else if (/\.pdf$/i.test(file || '')) m += ' No pictures came in. For a diagram drawn with lines, take a screenshot and click Add a picture on its question.';
    if (leftOut) m += ` ${plural(leftOut, 'picture')} ${leftOut === 1 ? 'wasn\'t' : 'weren\'t'} next to a question, so Kindprep left ${leftOut === 1 ? 'it' : 'them'} out.`;
    if (r.replaced) m += ` ${plural(r.replaced, 'answer')} now use the file's newer words. Your old ones are in each question's history.`;
    if (r.samples) m += ` ${plural(r.samples, 'question')} already had your own answer, so the file's answer is next to it to compare.`;
    if (byAI && !aiDropped) m += ' The questions weren\'t numbered, so an AI split the file using only its own words. Check the list.';
    if (skipped && skipped.length) m += ` Left out parts that aren't questions (${skipped.slice(0, 3).join(', ')}${skipped.length > 3 ? ', and more' : ''}).`;
    if (!r.pictures) m += ' Scroll down to see them.';
    if (r.ask) m += ' Questions to ask them are in the card above the list.';
    return m;
  }
  $('ivImportFile').addEventListener('click', async () => {
    const cur = iv(); if (!cur) { warn('Pick an interview first.'); return; }
    const b = $('ivImportFile'); b.disabled = true; $('ivImportState').textContent = 'Pick your file. Reading it takes a few seconds, up to about 10 for a long PDF with pictures.';
    let r = null; try { r = await api.iv.importFile(cur.id); } catch { r = { ok: false, error: 'That file could not be brought in. Try again.' }; }
    b.disabled = false;
    if (iv()?.id !== cur.id) { if (r.ok) render(r.state); return; } // you opened another interview meanwhile
    if (r.canceled) { $('ivImportState').textContent = 'Each numbered question comes in with its answer. Follow-ups in quotes under "Likely follow-ups" come in with their answers too.'; return; }
    if (!r.ok) { $('ivImportState').textContent = r.error; return; } // the status line says it once (screen readers read it too)
    qFilter = 'all'; render(r.state); // so nothing new hides behind the Kept or Need an answer filter
    setImportNote(importNote(r.imported, r.file, r.skipped, r.byAI, r.leftOutPictures || 0, r.aiDroppedPictures || 0), (r.imported || {}).pictures || 0);
  });
  // The note, with a button that shows just the questions with pictures when some came in.
  function setImportNote(text, pics) {
    const el = $('ivImportState'); el.textContent = text;
    if (!pics) return;
    const b = document.createElement('button'); b.className = 'linkbtn small'; b.textContent = 'Show the questions with pictures';
    b.addEventListener('click', () => { qFilter = 'pics'; render(); const box = document.querySelector('.qfilter'); if (box) box.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
    el.append(' ', b);
  }

  // ---------- tech questions and resume roast ----------
  function renderDrill(kind) {
    const set = (ST.drills || {})[kind]; const box = $(`${kind}List`);
    $(`${kind}Practice`).disabled = !(set && set.questions.length);
    if (kind === 'tech') {
      const R = realIvs();
      if (!R.some((x) => x.id === techIv)) techIv = [liveNow(), ST.activeInterview, R[0]?.id].find((id) => R.some((x) => x.id === id)) || '';
      $('techIv').innerHTML = R.length ? R.map((x) => `<option value="${x.id}" ${x.id === techIv ? 'selected' : ''}>${esc(ivLabel(x))}</option>`).join('') : '<option value="">No interviews yet</option>';
    }
    if (!set || !set.questions.length) { box.innerHTML = `<div class="card muted">No questions yet. Click "${kind === 'tech' ? 'Get tech questions' : 'Roast my resume'}".</div>`; return; }
    renderQuestions(set, box, kind);
  }
  async function getDrill(kind) {
    const btn = $(`${kind}Get`); const state = $(`${kind}State`);
    if (kind === 'roast' && !(window.RM.S.resumeText || '').trim() && !(window.RM.S.factSheet || '').trim()) { warn('Paste your resume in the box first.'); return; }
    btn.disabled = true; state.textContent = `Writing questions...${window.RM?.S?.useCodex ? ' Codex can take up to a minute.' : ''}`;
    const r = await api.iv.drill(kind, kind === 'tech' ? techIv : '');
    btn.disabled = false; state.textContent = r.ok ? `Added by ${r.model}.` : '';
    if (!r.ok) { warn(r.error); return; }
    render(r.state);
  }
  $('techGet').addEventListener('click', () => getDrill('tech'));
  $('techIv').addEventListener('change', () => { techIv = $('techIv').value; });
  $('roastGet').addEventListener('click', async () => { await window.RM.save({ resumeText: $('resumeText').value }); getDrill('roast'); });
  $('techPractice').addEventListener('click', () => practice('tech'));
  $('roastPractice').addEventListener('click', () => practice('roast'));

  // ---------- my stories ----------
  function renderStories() {
    const list = (ST.stories || []).map((s) => (s.kept || !storyTyped[s.id] ? s : { ...s, ...storyTyped[s.id] }));
    $('ivStories').innerHTML = list.map((s) => `<div class="card story" data-st="${s.id}">
      <div class="qrow"><div class="grow"><h3>${esc(s.title)}</h3><div class="qsrc">${[...(s.tags || []), s.kept && '✓ Kept'].filter(Boolean).map(esc).join(' · ')}</div></div>
      <div class="row" style="margin:0"><button class="${s.kept ? 'ghost' : 'primary'}" data-skeep="${s.id}">${s.kept ? 'Save' : 'Keep this story'}</button><button class="linkbtn small" data-sdel="${s.id}" data-hold="Hold to remove" title="Press and hold to remove this story">Remove</button></div></div>
      ${['situation', 'task', 'action', 'result'].map((k) => `<label>${k[0].toUpperCase() + k.slice(1)}<textarea data-f="${k}" rows="2">${esc(s[k])}</textarea></label>`).join('')}
      <label>Key number<input data-f="number" value="${esc(s.number || '')}"></label>
      ${(s.sources || []).length ? `<details><summary>Where the facts came from</summary>${s.sources.map((x) => `<div class="src">${esc(x)}</div>`).join('')}</details>` : ''}</div>`).join('');
    // A kept story: Save turns into the main button once you change something, then says Saved ✓.
    const sFields = (box) => { const s = {}; box.querySelectorAll('[data-f]').forEach((f) => { s[f.dataset.f] = f.value.trim(); }); return s; };
    $('ivStories').querySelectorAll('.story').forEach((box) => {
      const b = box.querySelector('[data-skeep]'); if (!b || !list.find((x) => x.id === b.dataset.skeep)?.kept) return;
      b.dataset.kept = '1';
      window.SaveBtn(b, { read: () => JSON.stringify(sFields(box)), fields: [...box.querySelectorAll('[data-f]')], auto: true,
        write: async () => { const st = await api.iv.saveStory({ id: b.dataset.skeep, kept: true, ...sFields(box) }); if (st) ST = st; } });
    });
    $('ivStories').querySelectorAll('[data-skeep]:not([data-kept])').forEach((b) => b.closest('.story').addEventListener('input', () => { storyTyped[b.dataset.skeep] = sFields(b.closest('.story')); }));
    $('ivStories').querySelectorAll('[data-skeep]:not([data-kept])').forEach((b) => b.addEventListener('click', async () => {
      const box = b.closest('.story'); const s = { id: b.dataset.skeep, kept: true };
      box.querySelectorAll('[data-f]').forEach((f) => { s[f.dataset.f] = f.value.trim(); });
      render(await api.iv.saveStory(s));
    }));
    // Hidden now, deleted for real when the Undo toast goes away (motion.js).
    $('ivStories').querySelectorAll('[data-sdel]').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.sdel; const st = (ST.stories || []).find((x) => x.id === id);
      if (!window.Undo) { api.iv.deleteStory(id).then(render); return; }
      window.Undo.offer({ text: `Removed the story${st && st.title ? ` "${String(st.title).slice(0, 50)}"` : ''}.`, hide: [`#ivStories [data-st="${CSS.escape(id)}"]`],
        commit: async () => render(await api.iv.deleteStory(id)) });
    }));
  }
  $('ivFindStories').addEventListener('click', async () => {
    $('ivFindStories').disabled = true; $('ivStoryState').textContent = 'Reading your fact sheet and chats. About 30 seconds...';
    const r = await api.iv.draftStories();
    $('ivFindStories').disabled = false; if (r.ok && window.Progress) window.Progress.ok($('ivFindStories'));
    $('ivStoryState').textContent = r.ok ? `Drafted by ${r.model}. Check every fact before you keep a story.` : '';
    if (!r.ok) { warn(r.error); return; } render(r.state);
  });

  // ---------- My interviews: every interview, searchable, with a date and calendar buttons ----------
  const sameDay = (w) => Boolean(w) && new Date(w).toDateString() === new Date().toDateString();
  // "⋯" menus: close when you click anywhere else.
  document.addEventListener('click', (e) => { document.querySelectorAll('details.dotmenu[open]').forEach((d) => { if (!d.contains(e.target)) d.open = false; }); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') document.querySelectorAll('details.dotmenu[open]').forEach((d) => { d.open = false; }); });
  const whenText = (w) => (w ? new Date(w).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'No date yet');
  function renderCards() {
    if (!ST) return;
    const term = $('ivSearch').value.trim().toLowerCase();
    const at = (x) => (x.when ? +new Date(x.when) : Infinity);
    const list = realIvs().filter((x) => !term || [x.company, x.role, ST.stages[x.stage], x.notes, x.interviewer].join(' ').toLowerCase().includes(term))
      .sort((a, b) => ((a.status === 'done' || a.status === 'rejected') - (b.status === 'done' || b.status === 'rejected')) || at(a) - at(b));
    $('ivCards').innerHTML = list.length ? list.map((x) => {
      const p = ST.progress[x.id] || {};
      const roundNo = (x.rounds || []).filter((r) => r.outcome === 'next').length + 1;
      const badge = x.status === 'offer' ? '<i class="ivbadge offer">Offer 🎉</i>' : x.status === 'rejected' ? '<i class="ivbadge closed">Didn\'t move on</i>' : x.status === 'done' ? '<i class="ivbadge closed">Done</i>' : `<i class="ivbadge">Round ${roundNo} · ${esc(window.shortStage(x.stage, ST.stages))}</i>`;
      const ready = p.questions ? Math.round(100 * (p.kept || 0) / p.questions) : 0;
      const ring = `<div class="ringwrap" title="${ready}% of questions have an answer you kept"><div class="ring"><svg viewBox="0 0 36 36" width="46" height="46"><circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--line)" stroke-width="3.5"/><circle cx="18" cy="18" r="15.5" fill="none" stroke="var(--accent)" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="${(ready * 0.974).toFixed(1)} 100" transform="rotate(-90 18 18)" ${ready ? '' : 'hidden'}/></svg><b>${ready}%</b></div><span class="ringlbl">answers ready</span></div>`;
      return `<div class="ivcard ${x.status === 'done' || x.status === 'rejected' ? 'isdone' : ''}">${ring}<div class="grow">
          <div class="t">${x.id === liveNow() ? '<i class="livedot"></i>' : ''}<button class="ivlink" data-openq="${x.id}" title="Open this interview"><b title="${esc(x.company)}">${esc(shortCo(x.company))}</b>${x.role ? `, ${esc(x.role)}` : ''}<span class="arrow" aria-hidden="true">→</span></button> ${badge}</div>
          <div class="muted small">${esc(whenText(x.when))} · ${p.kept || 0} of ${p.questions || 0} answers ready</div>
        </div>
        <div class="ivcardbtns"><button class="ghost" data-openp="${x.id}">Practice</button><button class="${sameDay(x.when) ? 'primary' : 'ghost'}" data-join="${x.id}" title="Same as Start call, with this interview already picked" ${['done', 'rejected', 'offer'].includes(x.status) ? 'hidden' : ''}>Join call</button>
          <details class="dotmenu"><summary aria-label="More for this interview" title="More">⋯</summary><div class="dotlist">
            <label class="small">Date and time<input type="datetime-local" data-when="${x.id}" value="${esc(x.when || '')}"></label>
            <button class="ghost" data-gcal="${x.id}" ${x.when ? '' : 'hidden'}>Add to Google Calendar</button>
            <button class="ghost" data-pdf="${x.id}" data-progress ${x.questions.length ? '' : 'disabled title="Add questions first"'}>Save as PDF</button>
            ${x.status === 'offer' || x.status === 'rejected' ? '' : `<button class="ghost doneBtn ${x.status === 'done' ? 'isdone' : ''}" data-done="${x.id}" title="${x.status === 'done' ? 'Click to open it again' : 'Move it to the bottom as finished'}">${x.status === 'done' ? '✓ Done. Open it again' : 'Mark as done'}</button>`}
            <button class="ghost" data-ivdel="${x.id}" data-hold="Hold to delete">Delete interview</button>
          </div></details></div></div>`;
    }).join('') : `<p class="muted">${realIvs().length ? 'No interviews match that search.' : 'No interviews yet. Click "+ New interview" to start.'}</p>`;
    // About me: pinned first. Questions about you, your resume, projects and diagrams, used in every interview.
    const g = ST.interviews.find(isGen);
    if (term && !$('ivCards').querySelector('.ivcard') && g && ('about me every interview'.includes(term) || g.questions.some((q) => q.text.toLowerCase().includes(term)))) $('ivCards').innerHTML = '';
    if (g && (!term || 'about me every interview'.includes(term) || g.questions.some((q) => q.text.toLowerCase().includes(term)))) {
      const p = ST.progress[g.id] || {};
      $('ivCards').insertAdjacentHTML('afterbegin', `<div class="ivcard aboutme"><span class="aboutico" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22"><circle cx="12" cy="8.5" r="3.6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M4.8 19.5c1.2-3.6 4-5.2 7.2-5.2s6 1.6 7.2 5.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></span><div class="grow">
          <div class="t"><button class="ivlink" data-openq="${g.id}" title="Open About me"><b>About me</b><span class="arrow" aria-hidden="true">→</span></button> <i class="ivbadge pin">Pinned</i></div>
          <div class="muted small">Used in every interview · ${plural(p.questions, 'question')} · ${p.kept || 0} answers kept</div></div>
        <div class="ivcardbtns"><button class="ghost" data-openp="${g.id}">Practice</button></div></div>`);
    }
    const open = async (id, page) => { pset = id; psetChosen = false; render(await api.iv.setActive(id)); go(page); };
    $('ivCards').querySelectorAll('[data-ivdel]').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.ivdel; const iv = ST.interviews.find((x) => x.id === id); b.closest('details').open = false;
      window.Undo.offer({ text: `Deleted ${iv ? shortCo(iv.company) : 'the interview'} and its questions. Its call reports stay.`, hide: [`#ivCards .ivcard:has([data-ivdel="${CSS.escape(id)}"])`],
        commit: async () => { if (pset === id) { pset = ''; psetChosen = false; } render(await api.iv.remove(id)); } });
    }));
    $('ivCards').querySelectorAll('[data-openq]').forEach((b) => b.addEventListener('click', () => open(b.dataset.openq, 'questions')));
    $('ivCards').querySelectorAll('[data-openp]').forEach((b) => b.addEventListener('click', () => open(b.dataset.openp, 'practice')));
    $('ivCards').querySelectorAll('[data-when]').forEach((el) => {
      // Each part of the date you type counts as a change: save it, and draw the list again only when the menu closes.
      const menu = el.closest('details'); let changed = false;
      el.addEventListener('change', async () => {
        changed = true; const st = await api.iv.save({ id: el.dataset.when, when: el.value }); if (st) ST = st;
        const g = menu.querySelector('[data-gcal]'); if (g) g.hidden = !el.value;
      });
      menu.addEventListener('toggle', () => { if (!menu.open && changed) { changed = false; render(); } });
    });
    const cal = (b, kind) => b.addEventListener('click', async () => { const r = await api.iv.calendar(b.dataset[kind === 'google' ? 'gcal' : 'cal'], kind); if (!r.ok) warn(r.error); });
    $('ivCards').querySelectorAll('[data-done]').forEach((b) => b.addEventListener('click', async () => {
      const x = ST.interviews.find((i) => i.id === b.dataset.done); if (!x) return;
      render(await api.iv.save({ id: x.id, status: x.status === 'done' ? 'active' : 'done' }));
    }));
    $('ivCards').querySelectorAll('[data-pdf]').forEach((b) => b.addEventListener('click', async () => {
      b.disabled = true; const t = b.textContent; b.textContent = 'Making it...';
      const r = await api.iv.pdf(b.dataset.pdf); b.disabled = false; b.textContent = t; if (!r.ok) warn(r.error); else if (!r.canceled && window.Progress) window.Progress.ok(b);
    }));
    $('ivCards').querySelectorAll('[data-join]').forEach((b) => b.addEventListener('click', () => joinCall(b.dataset.join)));
    $('ivCards').querySelectorAll('[data-gcal]').forEach((b) => cal(b, 'google'));
  }
  $('ivSearch').addEventListener('input', renderCards);
  // Join call (and "This call is happening now"): the Start call question opens with this interview picked.
  // During a call it switches the call to this interview.
  async function joinCall(id) {
    go('live');
    if (ST && ST.inCall) {
      const x = ST.interviews.find((i) => i.id === id);
      render(await api.iv.setPick(id, 'real', x ? x.stage : ''));
      if (x) warn(`This call is now your ${x.company} interview.`);
      return;
    }
    preselect = id;
    if (!document.body.classList.contains('incall')) $('callBtn').click();
  }
  let preselect = ''; // set by Join call: picked first in the Start call question

  // ---------- which interview is this call ----------
  // One question at Start call. The answer decides the Q&A bank, whether the call is saved as a real interview,
  // the notes and rules on Live call, and where the call's questions are saved. It ends with the call.
  const savedCount = (x) => (x.questions || []).filter((q) => q.answer?.approved || (!q.draft?.fromCall && (q.draft?.full || q.draft?.cues?.length))).length;
  const isOpen = (x) => !['done', 'rejected', 'offer'].includes(x.status);
  // "ASP Atlas Surgical Products" → "ASP". "SpaceX (Starlink)" → "SpaceX". Long names are cut.
  const shortCo = (c) => {
    const t = String(c || '').split('(')[0].trim(); const w = t.split(/\s+/);
    if (w.length >= 3 && /^[A-Z0-9&]{2,7}$/.test(w[0])) return w[0];
    return t.length > 28 ? `${t.slice(0, 26).trim()}...` : t || String(c || '');
  };
  const STAGE_ORDER = ['recruiter', 'behavioral', 'technical', 'final'];
  // The rounds you can pick for an interview: its past rounds and the one it is on now.
  const roundsOf = (x) => { const r = [...(x.rounds || []).map((y) => y.stage), x.stage].filter((k) => k && ST.stages[k]); return [...new Set(r)].sort((a, b) => STAGE_ORDER.indexOf(a) - STAGE_ORDER.indexOf(b)); };
  const roundName = (k) => window.shortStage(k, ST.stages);
  const hasGeneral = () => ST.interviews.some((x) => isGen(x) && x.questions.length);
  const lastDay = (x) => Math.max(Date.parse(x.when || '') || 0, ...(x.rounds || []).map((r) => Date.parse(r.at || '') || 0));
  // A finished interview starts as practice, an open one as real. Between two of the same kind, your choice stays.
  const kindFor = (ivId, was) => { if (ivId && ivId === was.ivId) return was.kind; const x = ST.interviews.find((i) => i.id === ivId); const w = ST.interviews.find((i) => i.id === was.ivId); if (!x || !isOpen(x)) return 'practice'; return w && isOpen(w) ? was.kind : 'real'; };
  // One option per interview per round, then Just practice. Value "ivId|stage" ("|" for Just practice).
  function pickOptions(p) {
    // Finished interviews stay here too (1.0.15): their answers are good for practice and for the next interview.
    const opts = (list) => list.flatMap((x) => roundsOf(x).map((k) => `<option value="${esc(`${x.id}|${k}`)}" ${p.ivId === x.id && p.stage === k ? 'selected' : ''}>${esc(`${shortCo(x.company)} · ${roundName(k)}`)}</option>`)).join('');
    const open = realIvs().filter(isOpen);
    const past = realIvs().filter((x) => !isOpen(x)).sort((a, b) => lastDay(b) - lastDay(a));
    const group = (label, list) => (list.length ? `<optgroup label="${label}">${opts(list)}</optgroup>` : '');
    return `${past.length ? group('My interviews', open) : opts(open)}${group('Past interviews', past)}<option value="|" ${p.ivId ? '' : 'selected'}>Just practice · any answers</option>`;
  }
  // The pick shown now: the call's (during a call), else the default for the next Start call.
  function currentPick() {
    const has = (id) => ST.interviews.some((x) => x.id === id);
    const p = ST.inCall ? ST.callPick : ST.lastCallPick;
    if (!(p && p.ivId && has(p.ivId))) return { ivId: '', kind: 'practice', stage: '' };
    const x = ST.interviews.find((i) => i.id === p.ivId);
    const stage = p.stage && roundsOf(x).includes(p.stage) ? p.stage : x.stage;
    return { ivId: p.ivId, kind: p.kind === 'practice' ? 'practice' : 'real', stage };
  }
  function pickHint(p) {
    const x = ST.interviews.find((i) => i.id === p.ivId);
    if (!x) return 'Answers can come from any of your interviews. The call is saved as practice.';
    const co = shortCo(x.company); const n = savedCount(x);
    return `Uses answers from ${co}${hasGeneral() ? ' and About me' : ''}${n || hasGeneral() ? '' : ' (no answers saved yet)'}. ${p.kind === 'real' ? 'Saved as a real interview.' : 'Saved as practice.'}`;
  }
  // The radio list for the Start call question (in the "Before you start" check, or on its own).
  function renderCallPick(box) {
    if (!ST) return;
    const pre = preselect && realIvs().find((x) => x.id === preselect);
    const want = pre ? { ivId: pre.id, kind: isOpen(pre) ? 'real' : 'practice', stage: pre.stage } : currentPick();
    const id = `${box.id}-iv`;
    box.innerHTML = `<label class="pickq" for="${id}">Which interview is this?</label>
      <div class="row pickline"><select id="${id}" class="pickselect">${pickOptions(want)}</select>
      <div class="seg pickkind" role="group" aria-label="Real interview or practice"><button type="button" data-kind="real">Real interview</button><button type="button" data-kind="practice">Practice</button></div></div>
      <p class="muted small pickhint"></p>`;
    box.dataset.kind = want.kind; let last = want.ivId;
    const sync = () => {
      const ivId = box.querySelector('select').value.split('|')[0];
      box.querySelector('.pickkind').hidden = !ivId;
      box.querySelectorAll('.pickkind button').forEach((b) => { b.classList.toggle('on', b.dataset.kind === box.dataset.kind); b.setAttribute('aria-pressed', String(b.dataset.kind === box.dataset.kind)); });
      box.querySelector('.pickhint').textContent = pickHint(readPick(box));
    };
    box.querySelector('select').addEventListener('change', (e) => { const v = e.target.value.split('|')[0]; const x = ST.interviews.find((i) => i.id === v);
      if (v && v !== last) { if (!isOpen(x)) delete box.dataset.touched; if (!box.dataset.touched) box.dataset.kind = kindFor(v, { ivId: '' }); }
      last = v; sync(); });
    box.querySelectorAll('.pickkind button').forEach((b) => b.addEventListener('click', () => { box.dataset.kind = b.dataset.kind; box.dataset.touched = '1'; sync(); }));
    delete box.dataset.touched;
    sync();
  }
  function readPick(box) { const [ivId = '', stage = ''] = (box.querySelector('select')?.value || '|').split('|'); return { ivId, stage, kind: ivId ? (box.dataset.kind === 'practice' ? 'practice' : 'real') : 'practice' }; }
  // Start call: save the answer to "Which interview is this?" (it holds for this call only).
  async function applyCallPick(box) { const p = readPick(box); preselect = ''; render(await api.iv.setPick(p.ivId, p.kind, p.stage)); return p; }

  // Live call page: the same choice as a dropdown (#liveIv on the page, #liveIvTop in the call bar).
  // During a call it switches this call's interview. Before a call it changes what Start call suggests.
  $('liveIvChip').addEventListener('click', () => { const open = $('callSetup').classList.toggle('open'); $('liveIvChip').setAttribute('aria-expanded', String(open)); });
  function renderLivePick() {
    if (!ST) return;
    const mode = window.RM?.S?.mode; const other = mode === 'sales' ? 'Sales call' : mode === 'everyday' ? 'Everyday call' : ''; // these have no interview
    const p = other ? { ...currentPick(), ivId: '', stage: '', kind: 'practice' } : currentPick();
    const opts = pickOptions(p);
    for (const id of ['liveIv', 'liveIvTop']) { if (document.activeElement !== $(id)) $(id).innerHTML = opts; }
    $('liveKind').hidden = !p.ivId;
    $('liveKind').querySelectorAll('button').forEach((b) => { b.classList.toggle('on', b.dataset.kind === p.kind); b.setAttribute('aria-pressed', String(b.dataset.kind === p.kind)); });
    $('liveIvState').textContent = ST.inCall ? pickHint(p) : `${pickHint(p)} You can change it when you start the call.`;
    { const o = $('liveIv').selectedOptions[0]; const chip = $('liveIvChip');
      chip.innerHTML = `<span class="muted">This call</span> <b>${esc(other || (o ? o.textContent : 'Just practice'))}</b>${p.ivId ? ` · ${p.kind === 'real' ? 'Real interview' : 'Practice'}` : ''} <span class="chipchange">Change</span>`;
      if (!ST.inCall) { $('callSetup').classList.remove('open'); chip.setAttribute('aria-expanded', 'false'); } }
    const cur = ST.interviews.find((x) => x.id === p.ivId);
    $('livePrepCard').hidden = !cur || !(cur.questions || []).some((q) => !q.answer?.approved && (!q.draft?.cues?.length || q.draft.fromCall));
    // Your notes, rules and questions to ask, right where you are during the call (only the interview picked for it).
    const L = cur;
    const parts = L ? [L.notes && `<h3>Notes</h3><p>${esc(L.notes).replace(/\n/g, '<br>')}</p>`, L.rules && `<h3>Rules for my answers</h3><p>${esc(L.rules).replace(/\n/g, '<br>')}</p>`,
      (L.askThem || []).length && `<h3>Questions to ask them</h3><ol>${L.askThem.map((a) => `<li>${esc(a.text)}</li>`).join('')}</ol>`].filter(Boolean) : [];
    $('liveNotesCard').hidden = !parts.length;
    $('liveNotes').innerHTML = parts.length ? `<p class="muted small">From ${esc(shortCo(L.company))}</p>${parts.join('')}` : '';
    if (window.renderBrief) window.renderBrief(); // Before you join follows this pick (none for Just practice)
  }
  for (const id of ['liveIv', 'liveIvTop']) $(id).addEventListener('change', async () => {
    const [ivId, stage] = $(id).value.split('|'); const was = currentPick();
    render(await api.iv.setPick(ivId, kindFor(ivId, was), stage));
  });
  $('liveKind').querySelectorAll('button').forEach((b) => b.addEventListener('click', async () => {
    const p = currentPick(); if (!p.ivId) return; render(await api.iv.setPick(p.ivId, b.dataset.kind, p.stage));
  }));
  $('ivNewFromList').addEventListener('click', () => window.IV.startNew());

  // ---------- new interview ----------
  function clearForm() { ['ivCompany', 'ivRole', 'ivPosting', 'ivInterviewer', 'ivWhen'].forEach((k) => { $(k).value = ''; }); $('ivStage').selectedIndex = 0; }
  // The new-interview form opens on My interviews (or on this page when you have no interviews yet).
  const formOnList = () => $('ivNew').parentElement === $('ivNewSlot');
  function placeForm(onList) {
    const home = onList ? $('ivNewSlot') : $('ivSetup');
    if ($('ivNew').parentElement !== home) home.insertBefore($('ivNew'), home.firstChild);
    $('ivCancel').hidden = !onList && !($('ivCreate').textContent === 'Save details');
  }
  function startNew() {
    editing = true; clearForm(); $('ivCreate').textContent = 'Create interview';
    const onList = Boolean(ST && ST.interviews.length);
    placeForm(onList); $('ivNew').hidden = false;
    if (onList) window.RM.showTab('interviews'); else go('questions');
    if (ST) render(); $('ivCompany').focus(); window.refreshAttach && window.refreshAttach('posting');
  }
  function cancelNew() { window.picWaiting = false; editing = false; $('ivCreate').textContent = 'Create interview'; placeForm(false); render(); }
  $('ivCancel').addEventListener('click', cancelNew);
  document.querySelectorAll('#ivSubnav button').forEach((b) => b.addEventListener('click', () => sub(b.dataset.sub)));
  let creating = false;
  $('ivCreate').addEventListener('click', async () => {
    const company = $('ivCompany').value.trim(); if (!company) { $('ivCompany').focus(); $('ivCompany').reportValidity(); return; }
    if (creating) return; creating = true; // a double click makes one interview, not two
    const data = { company, stage: $('ivStage').value, role: $('ivRole').value.trim(), posting: $('ivPosting').value.trim(), interviewer: $('ivInterviewer').value.trim(), when: $('ivWhen').value };
    const isEdit = $('ivCreate').textContent === 'Save details' && iv();
    if (isEdit) data.id = iv().id;
    editing = false; $('ivCreate').textContent = 'Create interview';
    const wasOnList = formOnList(); placeForm(false);
    let st; try { st = await api.iv.save(data); } finally { creating = false; }
    pset = st.activeInterview; psetChosen = false; render(st);
    if (wasOnList) go('questions'); // open the interview you just made
    window.refreshAttach && window.refreshAttach('posting');
    const fromPic = !isEdit && window.picWaiting && Date.now() - window.picWaiting < 600000;
    if (!isEdit && !fromPic) $('ivGuess').click(); // start with likely questions right away, so practice can begin (not when Diagram practice is waiting to save)
    if (!isEdit && window.picWaiting && window.Vision && window.Vision.interviewAdded) window.Vision.interviewAdded(st.activeInterview); // came from Save on Diagram practice
  });
  window.RM && window.rm.getSettings().then((s) => { $('ivPersona').value = s.practicePersona || ''; $('ivDrill').checked = Boolean(s.followUpDrill); });
  $('ivDrill').addEventListener('change', () => { window.rm.saveSettings({ followUpDrill: $('ivDrill').checked }); if (!$('ivDrill').checked) hideDrill(); });
  $('ivPersona').addEventListener('change', () => window.rm.saveSettings({ practicePersona: $('ivPersona').value }));
  $('ivRoundType').addEventListener('change', async () => { const cur = iv(); if (cur) render(await api.iv.save({ id: cur.id, roundType: $('ivRoundType').value })); });
  $('ivEdit').addEventListener('click', () => {
    const cur = iv(); editing = true;
    $('ivCompany').value = cur.company; $('ivStage').value = cur.stage; $('ivRole').value = cur.role || '';
    $('ivPosting').value = cur.posting || ''; $('ivInterviewer').value = cur.interviewer || ''; $('ivWhen').value = cur.when || '';
    $('ivCreate').textContent = 'Save details'; placeForm(false); $('ivCancel').hidden = false; render(); window.refreshAttach && window.refreshAttach('posting');
  });

  // Used by the sidebar and the Home screen.
  window.IV = {
    sub,
    // The Live call pick ({ ivId, kind, stage }; ivId '' is Just practice) and the short round names, for Before you join.
    renderLivePick,
    livePick: () => (ST ? currentPick() : null),
    roundName: (k) => (ST ? roundName(k) : k),
    // Leaving Practice while answering: the answer stops and is still coached (the mic never stays on in the background).
    leavePractice: () => { if (recording) $('ivRec').click(); if (drillRec) $('ivDrillRec').click(); },
    // Which interview the Relevant notes box belongs to: the one you're editing, or '' for a new one.
    postingId: () => ($('ivCreate').textContent === 'Save details' && iv() ? iv().id : ''),
    joinCall: (id) => joinCall(id),
    renderCallPick: (box) => renderCallPick(box),
    applyCallPick: (box) => applyCallPick(box),
    clearPreselect: () => { preselect = ''; },
    // Back from Diagram practice: show this question in the list, with nothing filtered out, and point it out.
    showQuestion: async (ivId, qId) => {
      const st = await api.iv.state();
      if (ivId && st.interviews.some((x) => x.id === ivId) && st.activeInterview !== ivId) { try { await api.iv.setActive?.(ivId); } catch { /* stays on the open interview */ } }
      // Keeps the filter you picked, unless it would hide this question.
      const st2 = await api.iv.state(); const iv2 = st2.interviews.find((x) => x.id === (ivId || st2.activeInterview)); const q2 = iv2 && iv2.questions.find((x) => x.id === qId);
      const fits = q2 && (qFilter === 'all' || (qFilter === 'pics' ? (q2.pictures || []).length : qFilter === 'kept' ? q2.answer?.approved : !q2.answer?.approved));
      if (!fits) qFilter = 'all';
      render(st2);
      setTimeout(() => { const c = document.querySelector(`#ivQList [data-qcard="${CSS.escape(qId || '')}"]`); if (c) { c.scrollIntoView({ block: 'center' }); c.classList.add('flashcard'); setTimeout(() => c.classList.remove('flashcard'), 1600); } }, 60);
    },
    // 1.0.5 Interviewer asks about my screen: which interview Practice is on ('' for Tech questions or Resume roast),
    // and open a question that was just saved (with its screenshot) as the question to answer now.
    practiceSet: () => (pset && !DRILL_NAMES[pset] ? pset : ''),
    practiceNew: (setId, qId, state) => { if (state) ST = state; practice(setId, qId); },
    reload: async (ivId) => { const st = await api.iv.state(); if (ivId) { pset = ivId; psetChosen = false; } render(st); },
    // Leaving for another interview page cancels a half-made new interview, so pages never get stuck on the empty form.
    leaveNew: () => { if (editing && formOnList()) cancelNew(); else if (editing && $('ivCreate').textContent === 'Save details') cancelNew(); },
    startNew: () => { if (!ST) { api.iv.state().then((st) => { ST = st; startNew(); }); return; } startNew(); },
  };
  sub('practice');
  api.iv.state().then(render); loadWriters();
})();
