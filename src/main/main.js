// Kindprep main process: windows, call flow, speech-to-text, Claude, coach.
const path = require('path');
const fs = require('fs');
const { app, BrowserWindow, ipcMain, screen, session, desktopCapturer, dialog, shell, clipboard, nativeImage, globalShortcut, powerMonitor } = require('electron');
const os = require('os');
const { userDataDir } = require('./migrate-user-data');
const wipe = require('./wipe');
const restore = require('./restore');
const { Cloud } = require('./cloud');
const share = require('./share');
const free = require('./free'); const collect = require('./collect'); const collectConfig = require('./collect-config.json');
// The installed app only ever talks to the real services: a computer-wide setting for another AI tool must not send her
// keys and words to a different server.
if (app.isPackaged) for (const k of ['ANTHROPIC_BASE_URL', 'ANTHROPIC_AUTH_TOKEN', 'OPENAI_BASE_URL', 'GEMINI_BASE_URL', 'GROQ_BASE_URL', 'DEEPGRAM_URL']) delete process.env[k];
const store = require('./store');
const { flushSaved, onStuck } = require('./safefile');
const claude = require('./claude');
const triggers = require('./triggers');
const { DeepgramStream, costPerMinute, probe: probeDeepgram } = require('./deepgram');
const { Turns, waitForWords, waitForQuiet } = require('./turns');
const { WordCounter } = require('./words');
const { isQuestion } = require('./question');
const { Library } = require('./library');
const { helperScript } = require('./helperpath');
const providers = require('./providers');
const codex = require('./codex');
const care = require('./care');
const { Attachments, EXTENSIONS: ATTACH_EXT } = require('./attachments');
const { fileText, pdfParagraphText } = require('./filetext');
const { parseQA, pasteLooksLikeQA } = require('./qaimport');
const spending = require('./spending');
const { qaHtml } = require('./qapdf');
const { calendarEvent } = require('./calendar');
const { autoTitle, summaryLine, turns, callHtml, callKind } = require('./callnotes');
const results = require('./results');
const { createOutcomes } = require('./outcomes');
const updater = require('./updater');
const { addBestLine, mergeStyleNotes, DRILLS, Interviews, STAGES, TARGET } = require('./interviews');
const interviewAI = require('./interviewAI');
const stats = require('./stats');
let interviews = null;
const localstt = require('./localstt');
const perf = require('./perf');
const { Overlay } = require('./overlay');
const { findPrepared, looksLikeQuestion, herRestated } = require('./prepared');
const { pickScreen, shotSize } = require('./screenpick');
const { followUpKind, followUpKindOfHers, herLastLines, pickFollowUp } = require('./followup');
const { tagFor, CODES: QTYPE_CODES } = require('./qtype');
const myWords = require('./mywords');
const vision = require('./vision');
// A follow-up only gets a saved answer when a saved question clearly matches (not just shares a few words).
const FOLLOWUP_MATCH = 0.9;
const modelsRoot = () => path.join(app.getPath('userData'), 'models');
let library = null;
let voice = null; // a sample-answer recording in progress

let panel = null; let ov = null; // ov: the captions and the "Get answer" button (overlay.js)
let settings = null;
let cloud = null; // Save my work online
let call = null; // state of the current call

const NUDGE_GAP_MS = 120000; // at most one live nudge every 2 minutes

function send(win, ch, data) { if (win && !win.isDestroyed()) win.webContents.send(ch, data); }
const swaps = require('./swaps');
const sendBoth = (ch, data) => { send(panel, ch, data); ov?.send(ch, data); };
// 1.0.9: Word swaps on every answer on screen, even while it streams in (see swaps.js).
const swapper = { head: null, body: null };
let shownAt = 0; // when answer words last came on screen
const both = (ch, data) => {
  if (ch !== 'answer' || !data) return sendBoth(ch, data);
  if (/^(head|body|done)$/.test(data.state)) shownAt = Date.now();
  const list = swaps.withBuiltIns(settings);
  if (!list.length) return sendBoth(ch, data);
  const st = data.state;
  if (st === 'start') { swapper.head = swaps.streamer(list); swapper.body = swaps.streamer(list); return sendBoth(ch, data); }
  if (st === 'head' || st === 'body') {
    if (!swapper[st]) swapper[st] = swaps.streamer(list);
    if (st === 'body' && swapper.head) { const h = swapper.head.flush(); if (h) sendBoth(ch, { state: 'head', text: h }); }
    const text = swapper[st].push(data.text || ''); if (text) sendBoth(ch, { ...data, text }); return;
  }
  for (const k of ['head', 'body']) { const rest = swapper[k] ? swapper[k].flush() : ''; if (rest) sendBoth(ch, { state: k, text: rest }); }
  return sendBoth(ch, typeof data.text === 'string' ? { ...data, text: swaps.swapAll(data.text, list) } : data);
};

function createWindows() {
  const webPreferences = { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, spellcheck: false };

  panel = new BrowserWindow({ width: 1000, height: 760, title: 'Kindprep Beta', backgroundColor: '#0f1115',
    icon: path.join(__dirname, '../../build', process.platform === 'win32' ? 'icon.ico' : 'icon.png'), webPreferences });
  panel.removeMenu();
  // Ctrl and + makes everything bigger, Ctrl and - smaller, Ctrl and 0 goes back. It is remembered.
  const zoomTo = (z) => { if (panel && !panel.isDestroyed()) panel.webContents.setZoomLevel(z); };
  panel.webContents.on('did-finish-load', () => zoomTo(Number(settings.uiZoom) || 0));
  panel.webContents.on('before-input-event', (e, k) => {
    if (k.type !== 'keyDown' || !(k.control || k.meta) || k.alt || !['=', '+', '-', '_', '0'].includes(k.key)) return;
    e.preventDefault(); const now = Number(settings.uiZoom) || 0;
    const z = k.key === '0' ? 0 : Math.max(-2, Math.min(4, now + (k.key === '-' || k.key === '_' ? -0.5 : 0.5)));
    settings = store.saveSettings({ uiZoom: z }); zoomTo(z);
  });
  panel.loadFile(path.join(__dirname, '../renderer/panel.html'));

  // The captions and the button: two small windows made now (hidden), so they show instantly when a call starts.
  // The floating window has two buttons: Get answer, and Answer about screen (Screen help) next to it.
  ov = new Overlay({ getSettings: () => settings, perf, onClick: (target) => (target === 'screen' ? screenCall('float') : askAnswer('button')),
    onSave: (patch) => { settings = store.saveSettings({ overlay: patch }); both('settings', settings); } });
  ov.create();
  applyShareHiding();
  // A monitor plugged in or out, or a new scaling setting: keep the captions on a screen you can see.
  for (const ev of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(ev, () => { ov.place(); cacheScreens(); });

  // The window is closed by accident during a call: ask first.
  let sure = false; let asking = false;
  panel.on('close', (e) => {
    if (!call || sure) return; e.preventDefault(); if (asking) return; asking = true;
    dialog.showMessageBox(panel, { type: 'question', message: 'You are in a call. End it and close Kindprep?', buttons: ['Keep the call on', 'End and close'], defaultId: 0, cancelId: 0, noLink: true })
      .then((x) => { asking = false; if (x.response === 1) { sure = true; panel?.close(); } });
  });
  // A window that crashed loads again by itself. In a call, it picks the sound back up.
  const heal = (w, after) => { let n = 0; w?.webContents.on('render-process-gone', (_e, d) => { perf.log('window.gone', { reason: d?.reason }); if (d?.reason === 'clean-exit' || w.isDestroyed() || ++n > 5) return;
    w.webContents.once('did-finish-load', () => setTimeout(after, 500)); setTimeout(() => { if (!w.isDestroyed()) w.webContents.reload(); }, 200); }); };
  heal(panel, () => { both('settings', settings); if (call) send(panel, 'capture', { resume: true }); });
  for (const w of ov.windows()) heal(w, () => { ov.send('settings', settings); if (call) ov.showCaptions(); });
  // The laptop woke up during a call: connect the speech service and the sound again.
  powerMonitor.on('resume', () => { if (!call) return; perf.log('call.wake'); for (const x of Object.values(call.streams)) x.refresh?.(); send(panel, 'capture', { restart: 'me' }); send(panel, 'capture', { restart: 'them' }); });
  // The mic normally sends sound all the time, even silence. None for 6 seconds: open it again and say so.
  setInterval(() => { if (!call || !call.micAt || Date.now() - call.micAt < 6000) return; call.micAt = Date.now(); perf.log('audio.lost'); callNote("Can't hear your mic. Trying again..."); send(panel, 'capture', { restart: 'me' }); }, 3000);
  panel.on('closed', () => { stopCall(); app.quit(); });
}

// A short note under the captions, for trouble during a call (at most one every 8 seconds).
let noteAt = 0;
function callNote(text, now = false) { if (!call || (!now && Date.now() - noteAt < 8000)) return; noteAt = Date.now(); ov?.sendCaptions('nudge', { nudge: text }); }

// Only the captions over the call are hidden from screen share (and from screenshots).
// The main window stays visible, so you can take screenshots of it.
function applyShareHiding() {
  ov?.applyShareHiding();
  if (panel && !panel.isDestroyed()) panel.setContentProtection(false);
}

// System audio ("them") without a screen picker: pick the screen in code, return loopback audio.
// Finding the screens can take a second on Windows, so they are looked up ahead of time (at launch and when a monitor
// changes) and the request is answered at once with the saved one.
let screens = null; let screensAt = 0;
function cacheScreens() {
  const t0 = Date.now();
  // No thumbnails: making a picture of every screen is slow and only a picker would show them.
  return desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } })
    .then((sources) => { screens = sources; screensAt = Date.now(); perf.log('loopback.sources', { ms: Date.now() - t0, count: sources.length }); return sources; })
    .catch(() => { screens = null; return []; });
}
function setupLoopback() {
  // The pages may use the mic and the call's sound. Nothing else (location, camera alerts, MIDI, notifications).
  const okPerm = (p) => ['media', 'display-capture', 'clipboard-sanitized-write', 'speaker-selection'].includes(p);
  session.defaultSession.setPermissionRequestHandler((_wc, p, cb) => cb(okPerm(p)));
  session.defaultSession.setPermissionCheckHandler((_wc, p) => okPerm(p));
  session.defaultSession.setDisplayMediaRequestHandler((_req, callback) => {
    const t0 = Date.now();
    // If no screen is found, say no (an empty answer) instead of leaving the request hanging.
    const answer = (sources, cached) => { perf.log('loopback.request', { ms: Date.now() - t0, cached }); callback(sources[0] ? { video: sources[0], audio: 'loopback' } : {}); };
    // The saved screen is used as is: looking the screens up again here (0.8.6) took 2.5 s of the call's start.
    // They are looked up again when a monitor changes, and after a call ends.
    if (screens && screens.length) { answer(screens, true); return; }
    cacheScreens().then((sources) => answer(sources, false)).catch(() => callback({}));
  });
}

let screenKey = () => {}; // set once the Screen help handlers are ready
let updateSign = () => {}; // the always-on-top sign that says the screen is being captured
let screenStop = () => {}; // stops a Screen help answer that is still coming
let screenCall = () => {}; // Answer about screen during a call: one screenshot plus their last question
let screenEnd = () => {}; // the call ended: a screen answer still coming stops quietly
let screenTap = () => false;
let screenBusy = () => false; // a screen answer is on its way (hands-free answers wait, so two never mix) // a tapped question that points at the screen ("What is this part?"): answered from a screenshot
function setupTriggers() {
  triggers.setup(settings, {
    onTrigger: () => { send(panel, 'status', { keyHeard: Date.now() }); if (!call && settings.guideStep === 'try' && !settings.setupDone) return; askAnswer('manual'); },
    onExpand: () => askAnswer('expand'),
    onNextMatch: () => nextMatch(),
    onRegen: () => regenAnswer(),
    // The Stop and hide key: every press stops a Screen help answer and Capture by itself. Only the captions toggle.
    onPanic: () => { ov?.panic(); screenStop(); if (settings.screenAuto) { settings = store.saveSettings({ screenAuto: false }); both('settings', settings); updateSign(); } },
    onScreen: () => screenKey(),
    onStatus: (notes) => send(panel, 'status', { triggers: notes, hasHook: triggers.hasHook() }),
  });
}

// ---------- the call ----------
function spend() {
  // Everything counted by the money tracker, whichever AI it went to (1.0.17: before, only Claude counted).
  const ai = spending.summary().total;
  if (!call) return Math.max(0, ai - (spend.base ??= ai)); // since the app opened
  const dgMin = settings.sttEngine === 'local' ? 0 : (call.streams.me?.seconds || 0) / 60 + (call.streams.them?.seconds || 0) / 60;
  return ai - call.usdAtStart + dgMin * costPerMinute;
}
const liveSpeech = () => (!call || settings.sttEngine === 'local' ? 0 : ((call.streams.me?.seconds || 0) + (call.streams.them?.seconds || 0)) / 60 * costPerMinute);
spending.setLimit({ cap: () => settings?.dailyCapUSD || 0, live: () => (onFree('deepgram') ? 0 : liveSpeech()) });
const keyFor = (name) => store.getKey(name) || free.passFor(name); const hasKeyFor = (name) => Boolean(keyFor(name)); // their own key first, then free minutes (free.js)
const onFree = (name) => free.isPass(keyFor(name));
const overCap = () => spending.over() && !onFree('anthropic'); // the limit is for the whole day, not one call
const aiDone = () => overCap() && !aiKeys().groq; // at the limit, free Groq can still answer

// The main window starts the mic and their audio itself, at the same time as this (see panel.js), so nothing here waits for it.
let freeEnded = 0; // when the last call or practice ended: the pass keeps working until its report is written
const freeLeft = async () => { const s = await free.refresh(Boolean(call || voice) || Date.now() - freeEnded < (Number(process.env.KP_FREE_LINGER) || 3 * 60000)); send(panel, 'status', { free: s }); return s; };
let sending = null; // numbers on their way out (collect.js)
const stopNumbers = () => { sending?.abort(); sending = null; };
function startCall() {
  if (call) return { ok: true };
  stopNumbers();
  const sw = perf.stopwatch('call.main');
  if (voice) return { ok: false, error: 'Stop the sample recording on the "My voice" tab first.' };
  const local = settings.sttEngine === 'local';
  if (local && !localstt.modelReady(modelsRoot())) return { ok: false, error: 'Download the free speech model in Settings first (one time, about 310 MB).' };
  const dgKey = local ? '' : keyFor('deepgram');
  if (!local && !dgKey) return { ok: false, error: free.state().done ? 'Your free minutes are used up. Add your own Deepgram key in Settings, or switch speech-to-text to "On this laptop (free)".' : 'Add your Deepgram key in Settings, or switch speech-to-text to "On this laptop (free)".' };

  const counter = new WordCounter(settings.fillerWords);
  call = {
    startedAt: Date.now(), free: free.isPass(dgKey), counter, coachLog: [], lastNudge: 0, answering: null, usdAtStart: spending.summary().total,
    turns: new Turns(onTurn, { textEcho: settings.echoFilter !== false }), streams: {}, meSpeakingAt: 0, flushing: false,
    // "Which interview is this?" was answered when Start call was clicked: it holds for this call only (see beginCall).
    ivAtStart: '',
  };
  const pick = interviews ? interviews.beginCall(settings.mode !== 'interview-practice' ? { ivId: '', kind: 'practice' } : null) : null;
  call.ivAtStart = pick && pick.kind === 'real' ? pick.ivId : '';
  // The library search is NOT built here. Its helper process loads the saved index when the app opens and
  // rebuilds it in the background only when the library changes (0.8.6 built it here: a minute of frozen call).
  library.startHelper(); // in case it stopped; does nothing when it is running
  const onSegment = (seg) => {
    if (!call) return;
    if (seg.speaker === 'me' && (seg.interim || seg.speechStarted)) call.meSpeakingAt = Date.now();
    const r = call.turns.segment(seg);
    if (!r.echo && seg.text) {
      send(panel, 'transcript', { speaker: seg.speaker, text: seg.text, final: seg.isFinal });
      if (seg.speaker === 'me' && seg.isFinal && !call.cared && care.inTrouble(seg.text)) { call.cared = true; send(panel, 'status', { care: care.HELP }); }
      if (seg.speaker === 'me') ov?.sendCaptions('heard', { text: seg.text, final: seg.isFinal }); // moves the teleprompter
      else if (seg.isFinal) ov?.sendCaptions('transcript', { speaker: 'them', text: seg.text, final: true }); // 1.0.11: their last lines, kept in memory only
    }
  };
  // How long each speech service takes to be ready (Deepgram connect, or the free model in its helper).
  const opened = {}; const engine = local ? 'local' : 'deepgram';
  const onStatus = (speaker, status) => {
    // Free minutes gone in a very long call: carry on with the speech model on this laptop, if it is there.
    if (call?.free && /free minutes are used up/.test(status) && localstt.modelReady(modelsRoot())) {
      call.streams[speaker]?.close(); call.streams[speaker] = new localstt.LocalStream({ root: modelsRoot(), speaker, onSegment, onStatus }); return;
    }
    if (opened[speaker] && /^connected/.test(status)) { perf.log('stt.ready', { speaker, engine, ms: Date.now() - opened[speaker] }); opened[speaker] = 0; }
    else if (/^error/.test(status)) perf.log('stt.error', { speaker, engine });
    send(panel, 'status', { stt: { speaker, status } });
    // Trouble hearing shows on the captions too, not only in the main window.
    if (/^(error|reconnecting \()/.test(status) || status === 'reconnecting') { if (call) call.sttDown = true; callNote(/key|credit/.test(status) ? status.replace(/^error: /, '') : 'Lost the sound for a moment. Connecting again...'); }
    else if (/^connected/.test(status) && call?.sttDown) { call.sttDown = false; callNote('Hearing the call again.', true); }
  };
  try {
    for (const speaker of ['me', 'them']) {
      opened[speaker] = Date.now();
      call.streams[speaker] = local
        ? new localstt.LocalStream({ root: modelsRoot(), speaker, onSegment, onStatus })
        : new DeepgramStream({ apiKey: dgKey, speaker, onSegment, onStatus, keyterms: keyterms(), skipSilence: speaker === 'me' && settings.skipSilence !== false }); // 1.0.11: never gate their side, a soft voice was cut off
    }
  } catch (e) {
    for (const s of Object.values(call.streams)) s.close(); // don't leave the first one open
    interviews?.endCall(); call = null; return { ok: false, error: `Speech-to-text could not start: ${e.message}` };
  }
  sw.step('streams');
  // Answers without a fact sheet are generic. Say so up front.
  const warning = (settings.factSheet || '').trim().length < 200
    ? 'Your fact sheet is empty or very short, so answers will be generic. Fill it in on the "My facts" tab.' : '';
  if (!call.free && onFree('anthropic')) { free.live(); const mine = call; const t = setInterval(() => { if (call !== mine) clearInterval(t); else free.live(); }, 60000); }
  const f = free.state(); const low = f.have && !f.done && f.minutes !== null && f.minutes <= 10 && (call.free || onFree('anthropic')) ? `About ${f.minutes} free ${f.minutes === 1 ? 'minute is' : 'minutes are'} left. You can still finish a call of up to 45 minutes.` : '';
  ov?.startCall(); // the captions and the button appear for the call
  const keyNotes = []; triggers.setCallKeys(true, keyNotes); // Next match and Screen help keys, during calls only
  const keyWarn = keyNotes.length ? `A call key could not be set (${keyNotes[0]}). Use the buttons in Kindprep, or pick another key in Settings.` : '';
  sw.done({ engine });
  updateSign();
  return { ok: true, warning: [warning, keyWarn, low].filter(Boolean).join(' ') };
}

async function stopCall() {
  if (!call) return;
  const ended = call; call = null; updateSign(); ov?.sendCaptions('transcript', { reset: true });
  screenEnd(); // a screen answer still on its way stops, and Capture by itself starts fresh next call
  // The call's interview, as it was at the end (she can switch it during the call). Cleared now: nothing lingers.
  const pick = interviews ? interviews.endCall() : null;
  ov?.endCall(); // call over: captions and button go away
  triggers.setCallKeys(false);
  setTimeout(() => { if (!call && Date.now() - screensAt > 10 * 60000) cacheScreens(); }, 5000); // fresh for the next call, never during one
  send(panel, 'capture', { stop: true });
  ended.answering?.abort();
  ended.fuPrepCtrl?.abort(); ended.fuGen = (ended.fuGen || 0) + 1; ended.fuPrep = null; // ready-made follow-ups end with the call
  for (const s of Object.values(ended.streams)) s.close();
  freeEnded = Date.now();
  if (!ended.free && settings.sttEngine !== 'local') spending.record('deepgram', ((ended.streams.me?.seconds || 0) + (ended.streams.them?.seconds || 0)) / 60 * costPerMinute);
  // Words heard but not yet closed as a line (she tapped End right after speaking) still belong in the transcript.
  // Closed quietly: no hands-free answer or coaching for a call that is over.
  ended.turns.onTurn = () => {};
  try { ended.turns.flush('them'); ended.turns.flush('me'); } catch { /* keep what is there */ }
  const transcript = ended.turns.full();
  if (!transcript) return;
  const stats = ended.counter.snapshot(15);
  const pickIv = pick && pick.ivId && interviews ? interviews.get(pick.ivId) : null;
  const realIv = pickIv && pick.kind === 'real' ? pickIv : null;
  const record = { startedAt: new Date(ended.startedAt).toISOString(), mode: settings.mode, transcript, stats, coachLog: ended.coachLog,
    ivId: pickIv ? pickIv.id : '', kind: realIv ? 'real' : 'practice',
    // A clear name: "ASP Recruiter or HR screen", "ASP practice", or "Practice call"
    name: realIv ? `${realIv.company} ${STAGES[pick.stage || realIv.stage] || realIv.stage}` : pickIv ? `${pickIv.company} practice` : 'Practice call' };
  const dir = path.join(app.getPath('userData'), 'calls');
  const file = path.join(dir, `${record.startedAt.replace(/[:.]/g, '-')}.json`);
  // Save the transcript right away, so closing the app while the report is written doesn't lose the call.
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(record, null, 2));
  let text = '';
  if (settings.coachReport && (hasKeyFor('anthropic') || anyAi().models.length)) {
    send(panel, 'report', { loading: true });
    try { text = await writeReport({ transcript, stats }); }
    catch (e) { text = `Could not make the report. ${claude.friendlyError(e)}`; }
  }
  // Re-read first: you may have renamed the call (or guessed speakers) while the report was being written.
  let saved = record; try { saved = { ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { /* keep record */ }
  saved.report = text;
  fs.writeFileSync(file, JSON.stringify(saved, null, 2));
  send(panel, 'report', { text, stats, file });
  // Learn from the call: your strongest lines and style go to My voice; questions asked go to the interview.
  if (settings.learnFromCalls !== false && transcript.split(/\s+/).length > 80) analyzeCall(file).then((r) => send(panel, 'callAnalyzed', { file, ...r })).catch(() => {});
}

// ---------- Check my setup ----------
// Each item: { id, state: 'ok' | 'warn', title, text, fix, ms }. Never throws. About 3 seconds at most.
async function preflight() {
  const t0 = Date.now(); const items = [];
  const item = (id, state, title, text, fix = '', ms = 0) => items.push({ id, state, title, text, fix, ms });
  const speech = (async () => {
    if (settings.sttEngine === 'local') {
      const ready = localstt.modelReady(modelsRoot());
      return item('speech', ready ? 'ok' : 'warn', 'Speech-to-text', ready ? 'The free speech model on this laptop is ready.' : 'The free speech model is not downloaded yet.', ready ? '' : 'Download it in Settings, Calls and audio.');
    }
    const key = keyFor('deepgram');
    if (!key) return item('speech', 'warn', 'Speech-to-text', 'No Deepgram key saved.', 'Add your Deepgram key in Settings, Keys.');
    const r = await probeDeepgram({ apiKey: key, keyterms: keyterms(), timeoutMs: 2600 });
    const fix = { key: 'Deepgram said no to your key. Paste it again in Settings, Keys.', credit: 'Your Deepgram credit is used up. Add credit, or switch to free speech-to-text in Settings.',
      words: 'Deepgram did not accept one of your special words. Remove odd symbols from My words.', slow: 'Deepgram is slow right now. Check your internet.', network: 'Can\'t reach Deepgram. Check your internet.', refused: 'Deepgram said no. Try again in a minute.' }[r.why] || '';
    return item('speech', r.ok ? 'ok' : 'warn', 'Speech-to-text', r.ok ? `Deepgram connected in ${(r.ms / 1000).toFixed(1)} s.` : 'Deepgram did not connect.', fix, r.ms);
  })();
  const ai = (async () => {
    const keys = aiKeys(); const model = settings.smartModel; const p = providers.providerOf(model);
    const name = providers.CATALOG[p]?.name || 'AI';
    const others = [settings.hideHeadline ? '' : settings.fastModel].filter(Boolean).map(providers.providerOf).filter((x) => x !== p && !keys[x]);
    if (p === 'codex') return item('ai', keys.codex ? 'ok' : 'warn', 'AI answers', keys.codex ? 'Codex is set up.' : 'Codex is not ready.', keys.codex ? '' : 'Check Codex in Settings, or pick another AI.');
    if (!keys[p]) return item('ai', 'warn', 'AI answers', `No ${name} key saved.`, `Add your ${name} key in Settings, Keys, or pick another AI.`);
    const t1 = Date.now();
    try {
      await providers.stream({ model, keys, geminiKind: settings.geminiKind, system: 'Reply with OK.', user: 'Say OK.', maxTokens: 64, timeoutMs: 2800 });
      const ms = Date.now() - t1;
      if (others.length) return item('ai', 'warn', 'AI answers', `${name} works. The headline AI has no key.`, `Add its key in Settings, or hide the headline on the Live call page.`, ms);
      return item('ai', 'ok', 'AI answers', `${name} answered in ${(ms / 1000).toFixed(1)} s.`, '', ms);
    } catch (e) {
      const ms = Date.now() - t1; const m = claude.friendlyError(e);
      const busy = /busy|no answer after/i.test(m);
      return item('ai', 'warn', 'AI answers', busy ? `${name} is slow right now.` : m, busy ? 'It usually clears in a few minutes. Your backup AI takes over meanwhile.' : 'Use "Test my keys" in Settings, Keys.', ms);
    }
  })();
  // Right Ctrl: the system-wide key helper, when Right Ctrl is turned on.
  const mode = triggers.hookMode(); const keyName = settings.triggerAccelerator || 'Ctrl+Shift+Space';
  if (!settings.triggerRightCtrl) item('key', 'ok', 'Answer key', `Right Ctrl is off. Your answer key is ${keyName}.`);
  else if (mode === 'helper' || mode === 'in-process') item('key', 'ok', 'Answer key', 'Right Ctrl is ready.');
  else item('key', 'warn', 'Answer key', 'Right Ctrl can\'t be heard on this laptop.', `Use ${keyName} or the on-screen button instead.`);
  // The captions window: made, working, and on a screen you can see.
  const cap = ov && ov.captions;
  const capOk = Boolean(cap && !cap.isDestroyed() && !cap.webContents.isCrashed());
  let onScreen = false;
  if (capOk) { const b = ov.capBounds(); onScreen = screen.getAllDisplays().some((d) => { const a = d.workArea; return b.x < a.x + a.width && b.x + b.width > a.x && b.y < a.y + a.height && b.y + b.height > a.y; }); }
  if (!capOk) item('captions', 'warn', 'Captions', 'The captions window is not working.', 'Restart Kindprep.');
  else if (!onScreen) item('captions', 'warn', 'Captions', 'The captions are off the screen.', 'Click "Reset captions to the middle" below.');
  else item('captions', 'ok', 'Captions', settings.hideFromShare ? 'Ready, and hidden from screen share.' : 'Ready. They show in screen share.', settings.hideFromShare ? '' : 'Turn on "Hide the captions when I share my screen" in Settings, Captions.');
  await Promise.all([speech, ai]);
  const order = ['speech', 'ai', 'key', 'captions'];
  items.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  perf.log('preflight', { ms: Date.now() - t0, speech: items.find((x) => x.id === 'speech')?.state, speechMs: items.find((x) => x.id === 'speech')?.ms,
    ai: items.find((x) => x.id === 'ai')?.state, aiMs: items.find((x) => x.id === 'ai')?.ms, hook: mode, captions: items.find((x) => x.id === 'captions')?.state });
  return items;
}

// Smart analyze: one AI pass over a finished call.
// - Your strongest sentences become best lines, and a few of your real answers become voice samples (My voice).
// - Lasting style patterns become style notes.
// - The questions they asked (with your answer, cleaned of filler words) and likely next questions go to the interview.
// - What to improve is saved with the call report.
// The call report: Claude first if there is a key. If that fails (busy, no credit, today's limit), the other AIs get a turn,
// unless the backup AI is set to None.
async function writeReport({ transcript, stats }) {
  const o = { settings: aiSettings(), transcript, stats }; const ai = anyAi();
  if (!hasKeyFor('anthropic')) return claude.report({ ...o, apiKey: '', ai });
  try { return await claude.report({ ...o, apiKey: keyFor('anthropic') }); }
  catch (e) { if (!settings.backupModel || !ai.models.length) throw e; return claude.report({ ...o, apiKey: '', ai }).catch(() => { throw e; }); }
}
// The AIs this person has a key for, best first, for jobs that normally use Claude.
function anyAi() {
  const keys = aiKeys(); const cat = liveCatalog();
  return { keys, geminiKind: settings.geminiKind, models: [cat.gemini?.models[0], cat.openai?.models[0], cat.groq?.models[0]].filter((m) => m && keys[providers.providerOf(m)]) };
}

async function analyzeCall(file) {
  const r = JSON.parse(fs.readFileSync(file, 'utf8'));
  // The interview picked for this call (real or practice). "Just practice, any bank": no interview gets its questions.
  const iv = interviews && r.ivId ? interviews.get(r.ivId) : null;
  const { keys, models, geminiKind } = (() => { const k = aiKeys(); const cat = liveCatalog(); return { keys: k, geminiKind: settings.geminiKind,
    models: [...new Set([settings.sampleWriter, cat.groq?.models[0], cat.gemini?.models[0], 'claude-haiku-5-5'].filter((m) => m && k[providers.providerOf(m)]))] }; })();
  if (!models.length) throw new Error('Add an AI key in Settings first (Groq and Gemini are free).');
  const words = String(r.transcript).split(/\s+/); const transcript = words.slice(-9000).join(' ');
  const user = `This is the transcript of ME's ${r.mode === 'interview-practice' ? 'job interview' : 'call'}${iv ? ` with ${iv.company} (${STAGES[iv.stage] || iv.stage})` : ''}.
Speaker labels may all say ME even when the other person was talking, because both voices went through one mic. Work out who said what from the content.
In "improve" and "worked", write to ME as "you" and call the other person "${r.mode === 'sales' ? 'the customer' : r.mode === 'everyday' ? 'they' : 'the interviewer'}". Never write the words ME or THEM there.
TRANSCRIPT:
${transcript}

Return JSON only:
{"asked":[{"q":"each question the other person asked, cleanly worded","answer":"ME's actual answer, in ME's own words, with filler words (like, um, uh, you know, kind of) removed and nothing invented, 60 to 220 words"}],
 "bestLines":["ME's 3 to 6 strongest, most natural sentences, copied word for word except filler words removed"],
 "styleNotes":["1 to 4 lasting patterns in how ME talks that future answers should copy, e.g. 'Opens with the result, then explains how'"],
 "likelyNext":["6 to 10 questions the next round will likely ask, based on what came up"],
 "improve":["3 to 5 specific, kind tips for next time"],
 "worked":["2 to 4 specific things ME did well that likely helped (e.g. 'Explained the idea simply, then gave the number')"]}`;
  let out = null; let last = null;
  for (const model of models) {
    try { const t = await providers.stream({ model, keys, geminiKind, system: 'You analyze interview transcripts for the user. Reply with JSON only.', user, maxTokens: 4000, timeoutMs: 90000 }); out = { ...interviewAI.parseJson(t.text), model }; break; } catch (e) { last = e; }
  }
  if (!out) throw last || new Error('No AI could read this call.');
  const asked = (out.asked || []).filter((a) => a && a.q && a.answer);
  // My voice
  let best = settings.bestLines || [];
  for (const line of (out.bestLines || []).slice(0, 6)) best = addBestLine(best, String(line), 'From a real call') || best;
  const { all: styleNotes } = mergeStyleNotes(settings.styleNotes || [], (out.styleNotes || []).slice(0, 4), 'a real call');
  const samples = (settings.voiceSamples || []).filter((x) => !asked.some((a) => a.q === x.q));
  const fresh = asked.filter((a) => String(a.answer).split(/\s+/).length >= 40).slice(0, 3).map((a) => ({ q: a.q, a: String(a.answer) }));
  settings = store.saveSettings({ bestLines: best, styleNotes, voiceSamples: [...samples, ...fresh].slice(-12) }); both('settings', settings);
  // The interview: questions asked (your answer as a sample to keep or edit), then likely next questions
  let addedQ = 0;
  if (iv) {
    for (const a of asked) {
      const [q] = interviews.addQuestions(iv.id, [{ text: a.q }], 'heard');
      const target = q || iv.questions.find((x) => x.text.toLowerCase() === a.q.toLowerCase());
      if (q) addedQ++;
      if (target) target.heardIn = [...new Set([...(target.heardIn || []), path.basename(file)])]; // for the "Asked in N calls" tag
      if (target && !target.answer?.approved && !target.draft) interviews.saveDraft(iv.id, target.id, { cues: cueLinesOf(a.answer), full: a.answer, model: 'What you said in the call', fromCall: true });
    }
    addedQ += interviews.addQuestions(iv.id, (out.likelyNext || []).slice(0, 10).map(String), 'ai').length;
    interviews.save();
  }
  const analysis = { at: new Date().toISOString(), model: providers.label(out.model).replace(/\s*\(.*\)$/, ''), asked: asked.map((a) => a.q), improve: (out.improve || []).map(String).slice(0, 5), worked: (out.worked || []).map(String).slice(0, 4),
    learned: { lines: (out.bestLines || []).length, notes: (out.styleNotes || []).length, samples: fresh.length }, addedQuestions: addedQ, ivId: iv?.id || '' };
  const cur = JSON.parse(fs.readFileSync(file, 'utf8')); cur.analysis = analysis; fs.writeFileSync(file, JSON.stringify(cur, null, 2));
  return analysis;
}
// Lessons across interviews, from calls you marked: what worked when you moved on, what to avoid when you didn't.
function lessonsFromCalls() {
  const dir = path.join(app.getPath('userData'), 'calls'); const worked = []; const avoid = [];
  let files = []; try { files = fs.readdirSync(dir).filter((x) => x.endsWith('.json')).sort().reverse(); } catch { return { worked, avoid }; }
  for (const f of files) {
    let r; try { r = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { continue; }
    if (!r || typeof r !== 'object') continue; // a damaged call file
    const a = r.analysis; if (!a || !r.outcome) continue;
    if (r.outcome === 'next' || r.outcome === 'offer') worked.push(...(a.worked || []));
    if (r.outcome === 'rejected') avoid.push(...(a.improve || []));
  }
  const uniq = (l) => [...new Set(l.map((x) => String(x).trim()).filter(Boolean))].slice(0, 10);
  return { worked: uniq(worked), avoid: uniq(avoid) };
}
const cueLinesOf = (full) => String(full).split(/(?<=[.!?])\s+/).filter(Boolean).slice(0, 5).map((x) => x.split(/\s+/).slice(0, 7).join(' ').replace(/[,.;]$/, ''));

function pushStats() {
  if (!call) return;
  both('stats', { ...call.counter.snapshot(), spendUSD: spend() });
}

async function onTurn(turn) {
  const ms = turn.end - turn.start;
  call.counter.talkMs[turn.speaker] += ms;
  if (turn.speaker === 'me') {
    call.counter.add(turn.text);
    pushStats();
    maybeCoach(turn);
    maybeExpand(turn);
    // Practice calls: she often reads the question out loud herself. If her line is a question that matches
    // a saved answer, show it (hands-free mode only, and only for question-like lines).
    if (settings.alwaysAnswer && !aiDone() && !call.flushing && !call.answering && looksLikeQuestion(turn.text)) askAnswer('auto-me');
  } else {
    pushStats();
    if (!settings.alwaysAnswer || aiDone() || call.flushing) return;
    let q = isQuestion(turn.text);
    if (q === 'maybe' && hasKeyFor('anthropic')) {
      // No reply in 2 seconds, or Claude has a problem: answer. Answering by mistake beats staying quiet,
      let t; try { q = (await Promise.race([claude.isQuestionLLM({ apiKey: keyFor('anthropic'), settings, text: turn.text }), new Promise((_r, no) => { t = setTimeout(() => no(new Error('slow')), 2000); })])) ? 'yes' : 'no'; } catch { q = /\b(walk|tell|talk|take|give|show) (me|us)\b|\bdescribe\b/i.test(turn.text) || !(call?.answering || Date.now() - shownAt < 20000) ? 'yes' : 'no'; } finally { clearTimeout(t); } // but never over an answer being read
    } else if (q === 'maybe') q = 'yes'; // no Claude key to decide: answering by mistake beats staying quiet
    if (q === 'yes' && call) askAnswer('auto'); // the call may have ended while Claude was deciding
  }
}

// Search the active prep pack with their last question plus the last few lines.
// The search runs in the library helper and never takes longer than LIVE_SEARCH_MS: if the index is still loading
// (or slow), the answer comes without library notes instead of waiting.
const LIVE_SEARCH_MS = 400;
async function findNotes(heard) {
  try {
    const q = [heard || call.turns.lastThem()?.text || '', call.turns.recent(30)].join(' ');
    return await library.searchAsync(q, {}, { timeoutMs: LIVE_SEARCH_MS, live: true });
  } catch { return []; }
}

// Words the speech-to-text engine should expect: your fact sheet's key terms plus any you typed in Settings.
// Her own name first, so it is spelled right in transcripts and in answers saved from calls, then My words (Settings),
// then the special words she typed, then her fact sheet's key terms. No repeats, capped to what Deepgram takes (mywords.js).
function keyterms() {
  // 1.0.10: plus this call's company and interviewer, and the technical terms in her fact sheet and this interview's prep
  let iv = null; try { iv = interviews && interviews.get(interviews.liveId()); } catch { iv = null; }
  const ivText = iv ? (iv.questions || []).map((q) => `${q.text}. ${q.answer?.full || q.draft?.full || ''}`).join('\n') : '';
  const people = iv ? [iv.company && String(iv.company).split(/[(,]/)[0].trim().split(/\s+/)[0], ...String(iv.interviewer || '').split(/[,;&]| and /)].map((x) => String(x || '').trim()).filter((x) => x && x.length <= 30) : [];
  const auto = myWords.autoTerms(`${settings.factSheet || ''}\n${ivText}`, 45);
  return myWords.mergeKeyterms({ name: claude.nameTermsFrom(settings), myWords: settings.myWords, typed: settings.keyterms, facts: [...claude.keyTermsFrom(settings.factSheet), ...people, ...auto] });
}

// The model lists, using what each service says your key can use (saved in settings.liveModels).
function liveCatalog() {
  const live = settings.liveModels || {};
  const out = {};
  const gone = new Set(settings.retiredModels || []);
  for (const [p, c] of Object.entries(providers.CATALOG)) {
    const list = (live[p] && live[p].length ? live[p] : c.models).filter((m) => !gone.has(m));
    const models = (list.length ? list : c.models).slice(0, 12);
    out[p] = { ...c, models, labels: Object.fromEntries(models.map((m) => [m, providers.label(m)])) };
  }
  // Codex on your ChatGPT plan, when it's installed: pick it in any AI menu. It takes 5 to 15 seconds.
  if (codexFound()) out.codex = { name: 'Codex (your ChatGPT plan, 5 to 15 seconds)', models: ['codex'], labels: { codex: providers.label('codex') } };
  return out;
}

// Asks each service with a saved key which models it offers. If a model you were using was retired,
// it switches to the best one that still exists and tells you. Everything else you chose stays the same.
async function refreshModels() {
  const keys = aiKeys(); const live = { ...(settings.liveModels || {}) };
  await Promise.all(Object.keys(providers.CATALOG).map(async (p) => {
    if (!keys[p]) return;
    const list = await providers.listModels(p, keys[p], { kind: settings.geminiKind });
    if (list && list.length) live[p] = list;
  }));
  const cat = { ...liveCatalog(), ...Object.fromEntries(Object.entries(live).map(([p, l]) => [p, { models: l }])) };
  const fix = (m) => {
    if (!m) return m;
    const p = providers.providerOf(m);
    const gone = (settings.retiredModels || []).includes(m);
    return gone || (live[p] && !live[p].includes(m)) ? (liveCatalog()[p].models.find((x) => x !== m) || m) : m;
  };
  const patch = { liveModels: live };
  const changed = [];
  for (const k of ['fastModel', 'smartModel', 'backupModel']) { const n = fix(settings[k]); if (n !== settings[k]) { patch[k] = n; changed.push(`${settings[k]} → ${n}`); } }
  const arena = [...new Set((settings.arenaModels || []).map(fix))];
  if (arena.join() !== (settings.arenaModels || []).join()) patch.arenaModels = arena;
  settings = store.saveSettings(patch);
  both('settings', settings);
  send(panel, 'status', { catalog: liveCatalog(), modelChanges: changed });
}

// All your AI keys, by provider.
function aiKeys() {
  return { claude: keyFor('anthropic'), openai: keyFor('openai'), gemini: keyFor('gemini'), groq: keyFor('groq'),
    codex: codex.paused() ? null : codexFound() };
}
// Codex on this laptop (your ChatGPT plan). Looked up once, again when you press Check in Settings.
let codexCache;
function codexFound(fresh = false) {
  if (!settings.codexOn) return null;
  if (fresh || codexCache === undefined) codexCache = codex.find({ override: settings.codexPath });
  return codexCache;
}
// Everything a number is allowed to come from.
// Your settings as the AI sees them: each box plus the files and screenshots attached to it.
let attachments = null;
const joinText = (a, b) => [a, b].map((x) => String(x || '').trim()).filter(Boolean).join('\n\n');
// "My files" (Notes and files page): their text is read once and kept here, so every AI can use it.
let filesText = { all: '', chars: {} };
async function readMyFiles() {
  const chars = {}; let all = '';
  for (const { name } of store.listKnowledge()) {
    let t = '';
    try { t = (await fileText(name, fs.readFileSync(store.knowledgePath(name)))) || ''; } catch { t = ''; }
    chars[name] = t.length;
    if (t && all.length < 30000) all += `\n\n[My file: ${name}]\n${t}`.slice(0, 30000 - all.length);
  }
  filesText = { all: all.trim(), chars };
}
const filesList = () => store.listKnowledge().map((f) => ({ ...f, chars: filesText.chars[f.name] ?? null }));
// Live answers: your settings plus the rules you wrote for the interview this call is for.
// Round modes (add-on): shape live answers for the kind of round.
const ROUND_SHAPES = {
  behavioral: 'THIS IS A BEHAVIORAL ROUND: answer experience questions as a short story (what happened, what ME did, the result with a number, what ME learned).',
  technical: "THIS IS A TECHNICAL ROUND: give the direct answer first, then the reasoning step by step, the key equation with units, and any assumption. Tie it to ME's project where it fits.",
  design: 'THIS IS A DESIGN REVIEW ROUND: state the goal and limits, the design choice, the tradeoffs ME weighed, and how ME would test it.',
};
function liveSettings() {
  const base = aiSettings({ live: true });
  const iv = interviews && interviews.get(interviews.liveId());
  if (!iv) return base;
  const shape = settings.addonRoundModes ? ROUND_SHAPES[iv.roundType] || '' : '';
  const rules = iv.rules ? `RULES ME SET FOR THIS INTERVIEW (${iv.company}). Always follow them:\n${iv.rules}` : '';
  return shape || rules ? { ...base, background: joinText(joinText(shape, rules), base.background) } : base;
}
// live: a shorter slice of your files, so live answers stay fast (the library search adds the best bits).
function aiSettings({ live = false } = {}) {
  const files = live ? filesText.all.slice(0, 12000) : filesText.all;
  if (!attachments) return files ? { ...settings, background: joinText(settings.background, files) } : settings;
  return { ...settings, factSheet: joinText(settings.factSheet, attachments.text('facts')),
    background: joinText(joinText(settings.background, attachments.text('background')), files), resumeText: joinText(settings.resumeText, attachments.text('resume')) };
}
// An interview with the files attached to its Relevant notes added in.
function withAttach(iv) {
  if (!iv || !attachments) return iv;
  const extra = attachments.text(`posting:${iv.id}`);
  return extra ? { ...iv, posting: joinText(iv.posting, extra) } : iv;
}
function sourcesFor(notes, transcript) {
  return [aiSettings().factSheet, aiSettings().background, ...(settings.voiceSamples || []).map((x) => x.a),
    ...notes.map((n) => n.text), transcript].join('\n');
}

// Her own answers so far, as plain lines (6 words or more), except the last 20 seconds: she may be reading one right now.
const herLongLines = (c) => c.turns.transcript.filter((t) => t.speaker === 'me' && t.end < Date.now() - 20000 && t.text.split(/\s+/).length >= 6).map((t) => t.text);

// What ME already said earlier in this call (before the last 2.5 minutes the AI sees anyway), short, so new answers
// bring new examples. About 1,200 words at most.
function alreadySaid(c) {
  const since = Date.now() - 150000; const out = []; let words = 0;
  for (const t of c.turns.transcript) {
    if (t.speaker !== 'me' || t.end >= since) continue;
    const w = t.text.split(/\s+/); if (w.length < 6) continue;
    out.push(`- ${w.slice(0, 40).join(' ')}${w.length > 40 ? '...' : ''}`); words += Math.min(w.length, 40);
    if (words > 1200) break;
  }
  return out.join('\n');
}

// Where a saved answer came from, for the match line and the captions' status line:
// "From your ASP bank · your kept answer" or "From your SpaceX bank · AI draft (not kept yet)".
function whereFrom(p) {
  const co = String(p.company || '').split('(')[0].trim() || p.company;
  const bank = co ? `From your ${co} bank` : 'From your saved answers';
  return `${bank}${p.otherBank ? ' (another interview)' : ''} · ${p.kind === 'kept' ? 'your kept answer' : 'AI draft (not kept yet)'}`;
}

// The short match line: "ASP · Tell me about yourself · 92%", plus which of the saved answers this is.
const shortCo = (c) => String(c || '').split('(')[0].trim();
function matchOf(p, from, n) {
  const pct = Math.round(Math.min(1, p.score) * 100);
  return { matched: true, question: p.question.text, pct, from, bank: p.company, kind: p.kind, otherBank: p.otherBank, where: whereFrom(p),
    line: [shortCo(p.company), p.question.text, `${pct}%`].filter(Boolean).join(' · '), n, total: call && call.match ? call.match.cands.length : 1 };
}
// A saved answer on screen: her own words, no AI call.
function showPrepared(prepared, { source, heard, matchInfo, from, qtype = null }) {
  const a = prepared.answer; const cues = Array.isArray(a.cues) ? a.cues : [];
  const points = settings.addonCueCards && settings.cueMode === 'points';
  call.answering?.abort(); call.answering = null;
  call.lastPreparedQ = prepared.question.id;
  if (!/^auto/.test(String(source || ''))) screenEnd(); // her tap wins over a screen answer still coming
  ov?.showCaptions(); // hidden with the X: show again
  both('answer', { state: 'start', source, heard, heardFrom: from === 'me' ? 'me' : 'them', match: matchInfo, qtype });
  if (!settings.hideHeadline) both('answer', { state: 'head', text: cues[0] || prepared.question.text });
  // Your own full answer, word for word, so you can read it out. Just the key points if there is no full answer.
  const rest = a.full && !points ? a.full : [...(points ? cues : cues.slice(1)), a.number && `Number ${a.number}`].filter(Boolean).join(' · ');
  call.lastAnswer = rest;
  if (rest) both('answer', { state: 'body', text: rest });
  both('answer', { state: 'done', firstMs: 0, totalMs: 0, unchecked: [], partial: whereFrom(prepared) });
  perf.log('answer.prepared', { source, from, pct: matchInfo.pct, bank: prepared.ivId, kind: prepared.kind, other: prepared.otherBank, n: matchInfo.n });
  remember(call, rest);
  if (!points) prepFollowUps(call, { question: heard, answerText: a.full || rest });
  else { call.fuGen = (call.fuGen || 0) + 1; call.fuPrepCtrl?.abort(); call.fuPrep = null; } // key points only: no ready-made follow-ups
}

// ---------- follow-ups ----------
// How each answer in this call started, so the next AI answer starts differently.
// question: what it answered, so the next answer can skip its story (see usedUp in repeat.js).
function remember(c, text, question = '') {
  if (!c || !text) return;
  const q = question || (c.match && c.match.heard) || '';
  c.told = [...(c.told || []).filter((x) => x.q !== q || !q), { q, text: String(text).slice(0, 2500) }].slice(-12);
  c.openers = [...(c.openers || []), claude.openerOf(text)].slice(-6);
  c.shown = [...(c.shown || []), String(text).slice(0, 1200)].slice(-8); // 1.0.8: what was on screen, so New answer can differ
}

const repeat = require('./repeat');
const saidShare = (c, text) => (c ? repeat.saidShare(c.turns.transcript, text) : 0);
const ADAPT_MATCH = 0.7; // 1.0.10: below this, a saved answer is adapted by the AI instead of shown word for word
const earlierLines = (c, q) => (c ? repeat.earlierLines(c.turns.transcript, q) : []);

// 1.0.8: Expand from her prep. The saved question on screen has follow-ups from her guide or drill (like "How did you know
// the housing fixed it?"): the first one that wasn't asked or shown yet, and that she hasn't already said, continues the
// answer, word for word. Instant, no AI call. Returns true when one showed.
function expandFromPrep() {
  const c = call; if (!c || !interviews) return false;
  const parent = c.parentQ; if (!parent) return false;
  let list = []; try { list = interviews.followUpsOf(parent); } catch { list = []; }
  c.usedFu = c.usedFu || new Set();
  const asked = c.turns.transcript.filter((t) => t.speaker === 'them').slice(-12).map((t) => t.text.toLowerCase());
  const pick = list.find((x) => {
    if (c.usedFu.has(x.question.id)) return false;
    const full = x.answer.full || (x.answer.cues || []).join(' · '); if (!full) return false;
    if (repeat.alreadyAsked(asked, x.question.text)) return false; // they already asked it
    return saidShare(c, full) < 0.6;
  });
  if (!pick) return false;
  c.usedFu.add(pick.question.id);
  const text = pick.answer.full || (pick.answer.cues || []).join(' · ');
  c.answering?.abort(); c.answering = null; screenEnd(); ov?.showCaptions();
  both('answer', { state: 'start', source: 'expand', heard: '', heardFrom: 'them', match: null, qtype: c.match ? c.match.qtype || null : null });
  const parts = text.split(/(?<=[.!?])\s+/);
  if (!settings.hideHeadline && parts.length > 1) { both('answer', { state: 'head', text: parts[0] }); both('answer', { state: 'body', text: parts.slice(1).join(' ') }); }
  else both('answer', { state: 'body', text });
  c.lastAnswer = text; remember(c, text);
  both('answer', { state: 'done', firstMs: 0, totalMs: 0, unchecked: [], partial: `More from your prep · ${pick.question.text}` });
  perf.log('answer.expand.prep', { n: c.usedFu.size });
  pushStats();
  return true;
}

// 1.0.8: New answer. A completely different answer to the same question, from something not used yet in this call.
function regenAnswer() {
  if (!call) { both('answer', { state: 'error', text: 'Start a call first.' }); return; }
  if (!(call.match && call.match.heard) && !call.turns.lastThem()) { both('answer', { state: 'error', text: 'Ask for an answer first. Then New answer writes a different one.' }); return; }
  askAnswer('regen');
}

// Ready-made follow-ups: right after an answer shows, one cheap call on the fast model writes short answers to the
// ~6 follow-ups most likely to come about THAT answer. When one comes, the closest shows instantly (no AI wait).
// Never blocks the live answer; errors go to perf.log only (numbers and names, never what was said).
// keepOld: this answer was itself a follow-up, so the earlier ready-made ones still fit (same story) until new ones arrive.
function prepFollowUps(c, { question = '', answerText = '', keepOld = false } = {}) {
  if (!c || call !== c || !answerText) return;
  const gen = (c.fuGen = (c.fuGen || 0) + 1);
  c.fuPrepCtrl?.abort(); c.fuPrepCtrl = null;
  if (!keepOld) c.fuPrep = null;
  if (settings.prepFollowUps === false || settings.mode !== 'interview-practice' || aiDone()) return;
  const keys = aiKeys(); const p = providers.providerOf(settings.fastModel);
  if (!keys[p] || p === 'codex') { perf.log('followups.skip', { why: p === 'codex' ? 'codex' : 'nokey' }); return; } // Codex is too slow for this
  const ctrl = new AbortController(); c.fuPrepCtrl = ctrl;
  const t0 = Date.now();
  let notes = []; try { notes = interviews ? interviews.closeAnswers(question) : []; } catch { notes = []; }
  claude.prepFollowUps({ keys, settings: liveSettings(), question, answerText, notes, signal: ctrl.signal })
    .then((items) => {
      if (call !== c || c.fuGen !== gen || ctrl.signal.aborted) { perf.log('followups.stale', { ms: Date.now() - t0 }); return; }
      const old = keepOld && c.fuPrep ? c.fuPrep.items.filter((x) => !items.some((y) => y.q.toLowerCase() === x.q.toLowerCase())) : [];
      c.fuPrep = { items: [...items, ...old].slice(0, 10), at: Date.now() };
      c.fuPrepCtrl = null;
      perf.log('followups.ready', { ms: Date.now() - t0, n: items.length, kept: old.length });
    })
    .catch((e) => {
      if (ctrl.signal.aborted) return;
      const code = (String(e && e.message).match(/\b[45]\d\d\b/) || [])[0] || 'error';
      perf.log('followups.error', { ms: Date.now() - t0, code, model: settings.fastModel });
    });
}

// A follow-up answer that is ready without an AI call: her kept follow-up for this question first (the Follow-up drill),
// then a ready-made one. Shows it and returns true; false when none fits well.
function showReadyFollowUp({ source, heard, heardFrom, fu, qtype }) {
  const c = call; if (!c) return false;
  let text = ''; let partial = ''; let kind = '';
  const kept = interviews && c.parentQ ? interviews.followUpFor(c.parentQ, heard, pickFollowUp) : null;
  if (kept) { text = kept.answer.full || (kept.answer.cues || []).join(' · '); partial = 'Your kept follow-up answer'; kind = 'kept'; }
  else if (c.fuPrep && c.fuPrep.items.length) {
    const r = pickFollowUp(c.fuPrep.items, heard);
    if (r) { text = r.item.a; partial = 'Follow-up answer, made ready during your last answer'; kind = 'ready'; c.fuPrep.items = c.fuPrep.items.filter((x) => x !== r.item); }
  }
  if (!text) return false;
  c.answering?.abort(); c.answering = null; screenEnd();
  ov?.showCaptions();
  const matchInfo = interviews ? { matched: false, question: '', pct: 0, total: 0, n: 0, followUp: true, ready: kind } : null;
  c.match = { heard, from: heardFrom, cands: [], idx: -1, fu, qtype, ready: true };
  both('answer', { state: 'start', source, heard, heardFrom, match: matchInfo, qtype });
  // The direct answer first. With the headline on, its first sentence is the headline (it never moves).
  const parts = text.split(/(?<=[.!?])\s+/);
  if (!settings.hideHeadline && parts.length > 1) { both('answer', { state: 'head', text: parts[0] }); both('answer', { state: 'body', text: parts.slice(1).join(' ') }); }
  else both('answer', { state: 'body', text });
  c.lastAnswer = text;
  both('answer', { state: 'done', firstMs: 0, totalMs: 0, unchecked: [], partial });
  perf.log('answer.followup.ready', { kind, source, from: heardFrom });
  remember(c, text);
  prepFollowUps(c, { question: heard, answerText: text, keepOld: true });
  pushStats();
  return true;
}
// "Next match" (key or the chip on the captions): the next saved answer for the same question, up to 3,
// then a fresh AI answer, then back to the first.
function nextMatch() {
  if (!call) { both('answer', { state: 'error', text: 'Start a call first.' }); return; }
  const m = call.match;
  if (!m || !m.heard) { both('answer', { state: 'error', text: 'Ask for an answer first. Then Next match shows other saved answers.' }); return; }
  const show = (i) => { m.idx = i; const p = m.cands[i]; showPrepared(p, { source: 'next', heard: m.heard, from: m.from, matchInfo: matchOf(p, m.from, i), qtype: m.qtype }); };
  if (m.ready) { m.ready = false; m.idx = m.cands.length; askAnswer('next-ai'); return; } // a ready follow-up on screen: a fresh AI answer
  // m.idx: the saved answer on screen (0, 1, 2), -1 = an AI answer came first, cands.length = the AI answer after them.
  if (m.idx >= m.cands.length || m.idx < 0) {
    if (m.cands.length) { show(0); return; }
    ov?.sendCaptions('nudge', { nudge: 'No saved answer is close to this question.' }); return; // the answer on screen stays
  }
  if (m.idx + 1 < m.cands.length) { show(m.idx + 1); return; }
  m.idx = m.cands.length; askAnswer('next-ai'); // a fresh AI answer to the same question
}

async function askAnswer(source, line = '') {
  // An answer she asked for brings back captions hidden by the Stop and hide key. Automatic ones don't.
  if (ov && ov.panicHidden && !/^auto/.test(String(source || ''))) ov.panic();
  if (!call) { both('answer', { state: 'error', text: 'Start a call first.' }); return; }
  if (/^auto/.test(String(source || '')) && screenBusy()) return; // a screen answer she asked for is still coming

  // You tapped, so the question just ended. Close it now instead of waiting for the speech engine's pause.
  // If only a few words were heard so far ("Tell me"), the rest is probably still coming: wait for it (1.2 s at most).
  if (source !== 'auto' && source !== 'auto-me' && source !== 'next-ai' && source !== 'regen' && source !== 'line') {
    const c = call; const tap = (c.taps = (c.taps || 0) + 1);
    // Wait for a cut-off question only on the first tap, and not for Expand or Shorter. A second tap answers right away.
    if (!c.waiting && source !== 'expand' && source !== 'shorter') {
      c.waiting = true;
      let waited = 0;
      try { waited = await waitForWords(c.turns, { maxMs: 1200, alive: () => call === c && c.taps === tap }); } finally { c.waiting = false; }
      if (call !== c || c.taps !== tap) return; // the call ended, or you tapped again (that tap answers)
      if (waited) perf.log('answer.wait', { ms: waited, source });
    }
    call.flushing = true; try { call.turns.flush('them'); call.turns.flush('me'); } finally { call.flushing = false; }
  }
  // 0.9.1: she said the question herself after their last line ("So you're asking what the hardest part was?"):
  // her words are the question for the saved-answer match and the AI (their audio may have been quiet or misheard).
  const tapped = !['auto', 'auto-me', 'next-ai', 'regen', 'expand', 'shorter'].includes(source);
  const mine = tapped && source !== 'line' ? herRestated(call.turns.transcript, { lastAnswer: call.lastAnswer }) : null;
  // 1.0.10: she clicked a line in the transcript: answer exactly that line.
  let heard = source === 'line' && line ? String(line).slice(0, 600) : mine ? mine.text : (call.turns.lastQuestion() || call.turns.lastThem()?.text || '');
  let heardFrom = mine ? 'me' : 'them';
  if (mine) perf.log('answer.restated', { cue: mine.cue, source });
  // 1.0.5: their question points at the screen ("What is this part?"): answer from one screenshot and the question,
  // unless a saved answer clearly matches it (her own words still win). Only with Screen help on and a picture AI key.
  const toScreen = tapped && screenTap(heard, { check: true });

  // Your saved answer for this question (a Q&A bank: kept answers and answers prepared before the call).
  // Shows instantly, no AI call. This call's interview first (see matchCandidates in interviews.js).
  // source 'next-ai': "Next match" ran out of saved answers, so write a fresh AI answer to the same question.
  const expand = source === 'expand';
  const shorter = source === 'shorter';
  const regen = source === 'regen';
  const nextAi = source === 'next-ai' || regen; // New answer: like a fresh AI answer to the same question, but told to differ
  if (expand && expandFromPrep()) return; // 1.0.8: Expand continues with a prepared follow-up she hasn't used yet
  const points = settings.addonCueCards && settings.cueMode === 'points';
  if (shorter && !call.lastAnswer) { both('answer', { state: 'error', text: 'There is no answer to shorten yet.' }); return; }
  // A follow-up ("And then what?", "How did you measure that?"): the answer continues from her last answer instead of
  // starting over, and a saved answer only shows when a saved question clearly matches (followup.js). Instant, no AI call.
  const interviewCall = settings.mode === 'interview-practice';
  // Her restated follow-up counts too ("So you're asking what the result was?").
  const fuKind = !toScreen && !expand && !shorter && !nextAi && interviewCall && source !== 'auto-me'
    ? (mine ? followUpKindOfHers(heard, { hasContext: Boolean(call.lastAnswer) }) : followUpKind(heard, { hasContext: Boolean(call.lastAnswer) })) : '';
  // herLines: her words before the follow-up (not her restated question itself).
  const fuTurns = mine ? call.turns.transcript.slice(0, -1) : call.turns.transcript;
  const fu = fuKind ? { kind: fuKind, lastAnswer: call.lastAnswer, herLines: herLastLines(fuTurns), question: heard }
    : nextAi && call.match ? call.match.fu || null : null;
  if (fuKind) perf.log('answer.followup', { kind: fuKind, source });
  // A follow-up with an answer ready (her kept follow-up, or one made ready during her last answer): instant, no AI call.
  if (fuKind && showReadyFollowUp({ source, heard, heardFrom, fu, qtype: interviews ? tagFor(heard, { kind: '', followUp: true }) : null })) return;
  let asked = ''; // the text that was looked up (their question, or the question part of her line)
  const found = !expand && !shorter && !nextAi && interviews
    ? source === 'line' ? ((m) => (m && !(fuKind && m.score < FOLLOWUP_MATCH) ? { prepared: m, heard, from: heardFrom } : null))(interviews.matchAnswer(asked = heard))
    : findPrepared({ turns: call.turns.transcript, source, lastAnswer: source === 'auto-me' ? call.lastAnswer : '', shown: call.lastAnswer || '',
      match: (t) => { asked = t; const m = interviews.matchAnswer(t); return m && fuKind && m.score < FOLLOWUP_MATCH ? null : m; } })
    : null;
  if (source === 'auto-me' && !found) return; // her own line only ever brings up a saved answer, never a new AI answer
  let prepared = found && found.prepared;
  // 1.0.10: her saved answer shows word for word only when the question clearly is that saved question. A question that is
  // only close ("How big was the team?" vs "Tell me about your team") gets an AI answer that adapts her saved answer.
  let adaptFrom = null;
  if (prepared && !fuKind && (prepared.score || 0) < ADAPT_MATCH && source !== 'auto-me') {
    adaptFrom = prepared; prepared = null;
    perf.log('answer.adapt', { pct: Math.round(Math.min(1, adaptFrom.score || 0) * 100), source });
  }
  // 1.0.8: no repeats. She already said this saved answer earlier in the call: write a fresh angle instead of showing it again.
  if (prepared && tapped && settings.avoidRepeats !== false && saidShare(call, prepared.answer.full || (prepared.answer.cues || []).join(' ')) >= 0.6) {
    perf.log('answer.prepared.repeat', { source }); prepared = null;
  }
  if (found) { heard = found.heard; heardFrom = found.from === 'me' ? 'me' : 'them'; }
  if (nextAi && call.match && call.match.heard) { heard = call.match.heard; heardFrom = call.match.from === 'me' ? 'me' : 'them'; }
  if (source === 'auto-me' && prepared && prepared.question.id === call.lastPreparedQ) return; // she repeated the question while answering
  // "Next match": up to 3 saved answers for this question, best first, then a fresh AI answer.
  if (!expand && !shorter && !nextAi && interviews) {
    // Nothing matched: the question on screen is their last line, not an older line that was tried.
    const q = found ? asked : heard;
    const all = interviews.matchCandidates(q, 3);
    const cands = fu ? all.filter((c) => c.score >= FOLLOWUP_MATCH) : all; // a follow-up: only clear matches for Next match
    // The question type tag on the captions ("Behavioral · use STAR"). Interview calls only.
    const qtype = interviewCall ? tagFor(q, { kind: interviews.questionKindOf(q), followUp: Boolean(fu) }) : null;
    call.match = { heard: q, from: found ? found.from : heardFrom, cands, idx: prepared ? 0 : -1, fu, qtype };
    if (qtype) perf.log('answer.qtype', { tag: QTYPE_CODES[qtype.type] || 'other' }); // a short code, never the question's words
    // A new question (not a follow-up): the saved question it is, so her kept follow-ups of it can show later.
    if (!fu) {
      try { call.parentQ = prepared && interviews.followUpsOf(prepared.question.id).length ? prepared.question.id : interviews.parentFor(q) || (prepared ? prepared.question.id : ''); }
      catch { call.parentQ = ''; }
    }
  }
  const qtype = call.match ? call.match.qtype || null : null; // Expand and Shorter keep the question's tag
  // Why this answer: shown under "Latest answer" on the Live call page and on top of the captions.
  const matchInfo = expand || shorter || !interviews ? null
    : prepared ? matchOf(prepared, found.from, 0)
    : (() => {
      const total = call.match ? call.match.cands.length : 0;
      if (fu) return { matched: false, question: '', pct: 0, total, n: 0, viaNext: nextAi, followUp: true }; // no "closest" for a follow-up
      const c = interviews.closest(heard);
      return { matched: false, question: c ? c.question : '', pct: c ? c.pct : 0, total, n: 0, viaNext: nextAi };
    })();
  if (prepared) { showPrepared(prepared, { source, heard, matchInfo, from: found.from, qtype }); return; }
  if (toScreen) { perf.log('answer.screen', { source }); call.answering?.abort(); call.answering = null; screenTap(heard, { from: heardFrom, source }); return; }
  const transcript = call.turns.recent(150);
  // A new AI answer needs your AI keys (your own prepared answers above don't).
  const keys = aiKeys();
  const needed = [settings.fastModel, settings.smartModel].map(providers.providerOf).filter((p) => !keys[p]);
  if (needed.length) { both('answer', { state: 'error', match: nextAi ? null : matchInfo, clearMatch: nextAi, text: needed[0] === 'codex' ? 'Codex is not ready. Check it in Settings, or pick another AI.' : `Add your ${providers.CATALOG[needed[0]].name} key in Settings.` }); return; }

  call.answering?.abort();
  if (tapped || expand || shorter || nextAi) screenEnd(); // one answer in the captions at a time
  const ctrl = new AbortController(); call.answering = ctrl;
  const t0 = Date.now(); let first = 0; let headText = ''; let bodyText = '';
  const mark = () => { if (!first) first = Date.now() - t0; };
  ov?.showCaptions(); // hidden with the X: show again for a new answer
  both('answer', { state: 'start', source, heard, heardFrom, match: matchInfo, qtype });
  // A new question: ready-made follow-ups of the last answer no longer fit. Stop any still being made.
  if (!fu && !shorter && !expand) { call.fuGen = (call.fuGen || 0) + 1; call.fuPrepCtrl?.abort(); call.fuPrepCtrl = null; call.fuPrep = null; }
  // Your library notes for this question: at most LIVE_SEARCH_MS, never longer (see findNotes).
  const libNotes = await findNotes(heard);
  if (ctrl.signal.aborted || call?.answering !== ctrl) { if (!call) both('answer', { state: 'clear' }); return; } // the call ended, or a newer answer started
  // Your kept answers that are close to this question come first, so the AI can reuse your words.
  const notes = [...(interviews ? interviews.closeAnswers(heard) : []), ...libNotes];
  // 1.0.10: the saved answer to a similar question comes first, to adapt (her facts and wording, their exact question).
  if (adaptFrom && adaptFrom.answer) {
    const t = adaptFrom.answer.full || (adaptFrom.answer.cues || []).join(' · ');
    const i = notes.findIndex((n) => n.text === t); if (i >= 0) notes.splice(i, 1);
    notes.unshift({ title: `ME'S PREPARED ANSWER to a SIMILAR question "${adaptFrom.question.text}" (reuse ME's facts and words, but answer THEM's exact question)`, text: t });
  }
  // 1.0.10: "Remember at the start you mentioned..." The AI only reads the last part of the call, so earlier lines
  // that fit the question are added from the whole call.
  for (const r of earlierLines(call, heard)) notes.push(r);
  // New answer: her prepared follow-up answers for this question are fresh material too.
  if (regen && interviews && call.parentQ) { try { for (const x of interviews.followUpsOf(call.parentQ).slice(0, 6)) notes.push({ title: `ME'S PREPARED FOLLOW-UP ANSWER to "${x.question.text}"`, text: x.answer.full || (x.answer.cues || []).join(' · ') }); } catch { /* none */ } }
  // 1.0.17: no story twice, even seconds apart. Not for a follow-up, Expand or Shorter: those stay on the same story.
  const used = settings.avoidRepeats === false || fu || expand || shorter ? null : repeat.usedUp({ shown: call.told || [], said: herLongLines(call), question: heard,
    projects: repeat.projectNames({ factSheet: settings.factSheet, background: settings.background, stories: interviews ? (interviews.data.stories || []) : [] }) });
  if (used) { const sorted = repeat.freshFirst(notes, used.list); notes.splice(0, notes.length, ...sorted); perf.log('answer.fresh', { used: used.list.length, shown: (call.told || []).length }); }
  const said = settings.avoidRepeats === false ? '' : alreadySaid(call);
  const openers = call.openers || [];
  const task = shorter ? claude.shorterTask(call.lastAnswer) : regen ? claude.regenTask(call.shown || []) : points && !expand ? claude.POINTS_TASK : '';
  const cat = liveCatalog();
  // Backup AI set to None: nothing else sees the question.
  const backups = !settings.backupModel ? [] : [...new Set([settings.backupModel, ...Object.keys(cat).filter((p) => p !== 'codex').map((p) => cat[p].models[0])])]
      .filter((m) => m && keys[providers.providerOf(m)] && ![settings.fastModel, settings.smartModel].includes(m));
  // An AI that gives no first word soon is treated as busy, so a backup answers instead. With no backup there is more time.
  const wait = !backups.length ? 25000 : /opus/.test(settings.smartModel) ? 14000 : 8000;
  const { head, body } = claude.answer({
    timeoutMs: wait, keys, settings: liveSettings(), transcript, notes, signal: ctrl.signal, said, used: used ? used.text : '', expand, followUp: fu, openers, question: heard,
    task,
    onHead: (t) => { mark(); headText += t; both('answer', { state: 'head', text: t }); },
    onBody: (t) => { mark(); bodyText += t; both('answer', { state: 'body', text: t }); },
  });
  const [h, b] = await Promise.allSettled([head, body]);
  // Stopped. If the call ended (not a newer answer), clear the "thinking..." state on screen.
  if (ctrl.signal.aborted) { if (!call) both('answer', { state: 'clear' }); return; }
  const over = () => { if (call && call.answering === ctrl) call.answering = null; }; // until then, a new tap stops this one, backups too

  // It stopped after only a few words: start clean with a backup instead of leaving half a sentence.
  if (b.status === 'rejected' && backups.length && (headText + bodyText).trim() && (headText + bodyText).trim().split(/\s+/).length < 15 && !/[.!?]["')]?$/.test((headText + bodyText).trim())) {
    headText = ''; bodyText = ''; both('answer', { state: 'start', source, heard, heardFrom, match: matchInfo, qtype });
  }
  // Failed with nothing on screen: the backups get a turn. With no headline (the usual setting), only the body can fail.
  if (b.status === 'rejected' && (h.status === 'rejected' || !(headText + bodyText).trim())) {
    const reason = claude.friendlyError(h.reason || b.reason);
    // 1. Try backups for the whole answer: your backup AI first, then any other AI you have a key for.
    //    If one is busy or out of credit, the next one gets a turn.
    for (const bm of backups) {
      both('answer', { state: 'backup', model: bm, reason });
      let all = '';
      try {
        await claude.answerWith({ timeoutMs: 10000, keys, settings: liveSettings(), model: bm, task: expand ? claude.EXPAND_TASK : task, transcript, notes, signal: ctrl.signal, said, used: used ? used.text : '', followUp: fu, openers, onText: (t) => {
          if (ctrl.signal.aborted) return; mark(); const before = all; all += t;
          if (settings.hideHeadline) { const b = t.replace(/\n+/g, ' '); bodyText += b; both('answer', { state: 'body', text: b }); return; } // no headline: all one answer
          // Line 1 is the headline, the rest is the script.
          const cut = all.indexOf('\n'); const was = before.indexOf('\n');
          if (cut < 0) { headText += t; both('answer', { state: 'head', text: t }); }
          else if (was >= 0) { bodyText += t; both('answer', { state: 'body', text: t }); }
          else { const h1 = all.slice(before.length, cut); const b1 = all.slice(cut).trimStart();
            if (h1) { headText += h1; both('answer', { state: 'head', text: h1 }); }
            if (b1) { bodyText += b1; both('answer', { state: 'body', text: b1 }); } }
        } });
        if (ctrl.signal.aborted) return;
        const unchecked = claude.uncheckedNumbers(all, sourcesFor(notes, transcript));
        if (call && all.trim()) { // so Shorter works on a backup AI's answer too
          call.lastAnswer = all.trim(); remember(call, all.trim(), heard);
          if (!shorter && !points) prepFollowUps(call, { question: heard, answerText: call.lastAnswer, keepOld: Boolean(fu) });
        }
        both('answer', { state: 'done', firstMs: first, totalMs: Date.now() - t0, unchecked, partial: `backup: ${providers.CATALOG[providers.providerOf(bm)].name}` });
        over(); pushStats(); return;
      } catch (e) {
        if (ctrl.signal.aborted) return;
        if (all) break; // it already showed part of an answer; don't mix two answers on screen
      }
    }
    over();
    // 2. No AI can be reached. Show the closest line from your own notes instead.
    const line = claude.fallbackLine(heard, settings.factSheet, notes);
    both('answer', { state: 'fallback', text: line, reason, clearMatch: nextAi }); // Fresh AI answer failed: no old match line
    pushStats(); return;
  }
  over();
  // Flag numbers that are not in your fact sheet, notes, samples or the call itself.
  const unchecked = claude.uncheckedNumbers(`${headText} ${bodyText}`, sourcesFor(notes, transcript));
  if (call && (headText || bodyText)) {
    call.lastAnswer = `${headText} ${bodyText}`.trim();
    remember(call, call.lastAnswer, heard); // the whole answer, not only its first line
    if (!shorter && !points) prepFollowUps(call, { question: heard, answerText: call.lastAnswer, keepOld: Boolean(fu) });
  }
  both('answer', { state: 'done', firstMs: first, totalMs: Date.now() - t0, unchecked,
    partial: h.status === 'rejected' || b.status === 'rejected' ? claude.friendlyError((h.reason || b.reason)) : '' });
  pushStats();
}

// Free AIs first (Groq, then Gemini), Claude Haiku last.
function freeModels() {
  const keys = aiKeys(); const cat = liveCatalog();
  return { keys, geminiKind: settings.geminiKind, models: [cat.groq.models[0], cat.gemini.models[0], 'claude-haiku-5-5'].filter((m) => m && keys[providers.providerOf(m)]) };
}

// Hands-free hint while you talk: when you pause mid-answer, one short next point (at most every 20 seconds).
async function maybeExpand(turn) {
  if (!settings.expandPoints || !call || aiDone()) return;
  const q = call.turns.lastThem();
  if (!q || turn.text.split(/\s+/).length < 10 || Date.now() - (call.lastExpand || 0) < 20000) return;
  call.lastExpand = Date.now();
  const { keys, models, geminiKind } = freeModels();
  for (const model of models) {
    try {
      const r = await providers.stream({ model, keys, geminiKind, maxTokens: 40,
        system: 'You help ME during a live interview or call. Reply with ONE short next point ME could add, at most 10 words, using only facts from the fact sheet. If ME already answered well, reply NONE. No quotes, no labels.',
        user: `FACT SHEET:\n${settings.factSheet || '(empty)'}\n\nTHEY ASKED: ${q.text}\n\nME SO FAR: ${call.turns.recent(60)}` });
      const hint = r.text.trim().replace(/[*_`#]+/g, '').replace(/^["'-]+|["']+$/g, '').trim();
      // Only a real hint: not "NONE", "N/A", "{}", "Nothing to add" or a single word.
      const junk = !/\p{L}{2,}/u.test(hint) || /^(?:none|n\/?a|null|nothing|no (?:additional|further|more|other|next)|\{|\[)/i.test(hint) || hint.split(/\s+/).length < 2;
      if (call && !junk && hint.length < 120) both('nudge', { nudge: `Next point: ${hint}`, kind: 'hint' });
      return;
    } catch { /* try the next free AI */ }
  }
}

async function maybeCoach(turn) {
  if (!settings.coachLive && !settings.coachReport) return;
  const q = call.turns.lastThem();
  if (!q || turn.text.split(/\s+/).length < 12 || overCap()) return;
  const apiKey = keyFor('anthropic'); if (!apiKey) return;
  let r;
  try {
    const notes = await library.searchAsync(q.text, { limit: 3, maxChars: 2500 }, { timeoutMs: 400 });
    if (!call) return;
    r = await claude.coach({ apiKey, settings: aiSettings(), question: q.text, answerText: turn.text, context: call.turns.recent(120), notes });
  } catch { return; }
  if (!r || !call) return;
  call.coachLog.push({ question: q.text, answer: turn.text, ...r });
  const bad = r.answered_question === 'no' || r.relevance <= 2 || r.clarity <= 2 || r.concise <= 2;
  if (!settings.coachLive || !bad || Date.now() - call.lastNudge < NUDGE_GAP_MS) return;
  // Wait until you stop talking, so the tip never pops up mid-sentence.
  const show = () => {
    if (!call) return;
    if (Date.now() - call.meSpeakingAt < 1500) return setTimeout(show, 700);
    call.lastNudge = Date.now();
    both('nudge', { nudge: r.nudge, line: r.suggested_line, issue: r.issue });
  };
  show();
}

function warmLocal() {
  const t0 = Date.now();
  try { localstt.warm(modelsRoot()); perf.log('stt.warm', { ms: Date.now() - t0 }); } catch { /* loads on first use instead */ }
}

// The "Copy diagnostics" text: versions, screens, speech engine, which keys are set (yes or no), and the last timing lines.
function diagnostics() {
  const yn = (b) => (b ? 'yes' : 'no');
  const lines = [
    `Kindprep ${require('../../package.json').version}`,
    `Windows ${process.platform === 'win32' ? process.getSystemVersion() : `n/a (${process.platform} ${os.release()})`} · Electron ${process.versions.electron} · ${os.cpus().length} CPU threads · ${Math.round(os.totalmem() / 1073741824)} GB RAM`,
    ...screen.getAllDisplays().map((d, i) => `Screen ${i + 1}: ${d.size.width}x${d.size.height} points, scaling ${Math.round(d.scaleFactor * 100)}%${d.id === screen.getPrimaryDisplay().id ? ' (main)' : ''}`),
    `Speech engine: ${settings.sttEngine === 'local' ? 'on this laptop' : 'Deepgram'} · free model downloaded: ${yn(localstt.modelReady(modelsRoot()))}`,
    `Keys set: Deepgram ${yn(hasKeyFor('deepgram'))}, Claude ${yn(hasKeyFor('anthropic'))}, OpenAI ${yn(hasKeyFor('openai'))}, Gemini ${yn(hasKeyFor('gemini'))}, Groq ${yn(hasKeyFor('groq'))}`,
    `Answer AIs: ${settings.fastModel} / ${settings.smartModel} · hands-free ${yn(settings.alwaysAnswer)} · hide from share ${yn(settings.hideFromShare)}`,
    `Right Ctrl ${yn(settings.triggerRightCtrl)} · mouse button ${settings.triggerMouseButton || 'off'} · key hook ${triggers.hookMode()}${triggers.hookError() ? ` (${triggers.hookError().slice(0, 80)})` : ''}`,
    `Library search: ${library.helper ? 'helper running' : library.helperBroken ? 'helper could not start' : 'helper not started'} · ready ${yn(library.ready)} · ${library.count} pieces`,
    '', 'Last timings (perf.log):', ...perf.tail(80),
  ];
  return lines.join('\n');
}

// ---------- IPC ----------
function setupIPC() {
  ipcMain.handle('settings:get', () => settings);
  ipcMain.handle('settings:save', (_e, patch) => {
    const was = settings;
    patch = { ...(patch || {}) }; delete patch.codexPath; delete patch.codexOn; // a program to run: no screen sets it, so no page may
    settings = store.saveSettings(patch);
    applyShareHiding(); setupTriggers(); updateSign();
    if ('factSheet' in patch) interviews?.setFacts(settings.factSheet);
    if ('myWords' in patch) interviews?.setWords(settings.myWords);
    if (patch.overlay || 'showButton' in patch || 'buttonStyle' in patch || 'screenHelp' in patch) ov?.place();
    if (patch.sttEngine === 'local' && was.sttEngine !== 'local') warmLocal();
    if (call) { call.counter.setFillers(settings.fillerWords); call.turns.textEcho = settings.echoFilter !== false; }
    if (patch.useCodex) codex.status(codexFound(true)).catch(() => {}); // turned on: see if it's signed in
    both('settings', settings);
    return settings;
  });
  const oldKeys = {}; // the key each new one replaced, in memory only, so a wrong paste can be undone
  ipcMain.handle('key:set', async (_e, name, value) => {
    if (!['anthropic', 'deepgram', 'openai', 'gemini', 'groq'].includes(name)) return { ok: false };
    const key = store.cleanKey(name, value);
    const problem = store.keyProblem(name, key) || (name === 'anthropic' ? await store.claudeKeyCheck(key) : '');
    if (problem) return { ok: false, error: problem }; // the old saved key stays
    const old = store.getKey(name);
    try { store.setKey(name, key); if (old !== key) oldKeys[name] = old; return { ok: true }; } catch (e) { return { ok: false, error: e.message }; }
  });
  ipcMain.handle('key:remove', (_e, name, undo) => { // undo: put back the key it replaced, if there was one
    if (!['anthropic', 'deepgram', 'openai', 'gemini', 'groq'].includes(name)) return { ok: false };
    const back = undo ? oldKeys[name] || '' : ''; delete oldKeys[name];
    try { store.setKey(name, back); return { ok: true, kept: Boolean(back) }; } catch (e) { return { ok: false, error: e.message }; }
  });
  ipcMain.handle('key:status', () => Object.fromEntries(['anthropic', 'deepgram', 'openai', 'gemini', 'groq'].map((k) => [k, hasKeyFor(k)])));
  ipcMain.handle('key:hints', () => Object.fromEntries(['anthropic', 'deepgram', 'openai', 'gemini', 'groq'].map((k) => [k, store.keyHint(k)])));

  // ---------- Test my keys: a tiny request to each service ----------
  ipcMain.handle('keys:test', async () => {
    const keys = aiKeys(); const out = {};
    const retired = new Set(settings.retiredModels || []);
    // Tries the best model first. If the service says that model is retired, notes it and tries the next one.
    const tryAi = async (p, candidates) => {
      if (!keys[p]) { out[p] = { ok: false, msg: 'No key saved.' }; return; }
      let last = null;
      for (const model of candidates.slice(0, 4)) {
        try {
          await providers.stream({ model, keys, geminiKind: settings.geminiKind, system: 'Reply with OK.', user: 'Say OK.', maxTokens: 20 });
          out[p] = { ok: true, msg: `Works (using ${model}).` }; return;
        } catch (e) {
          last = e;
          if (/404|not_found|no longer available|does not exist|model_not_found/i.test(String(e.message))) { retired.add(model); continue; }
          if (/503|529|high demand|UNAVAILABLE|overloaded|empty answer/i.test(String(e.message))) continue; // busy or empty: try the next model
          break; // a key or billing problem: trying other models won't help
        }
      }
      const why = claude.friendlyError(last);
      out[p] = { ok: false, msg: why, kind: /was rejected/.test(why) ? 'rejected' : /No internet/.test(why) ? 'offline' : 'other', detail: /is busy right now/.test(claude.friendlyError(last)) ? '' : String(last?.message || last).slice(0, 300) };
    };
    const dg = async () => {
      const k = keyFor('deepgram');
      if (!k) { out.deepgram = { ok: false, msg: 'No key saved.' }; return; }
      if (free.isPass(k)) { const f = await free.refresh(true); out.deepgram = { ok: true, msg: `Works (free minutes, about ${f.minutes} left).` }; return; }
      try {
        const r = await fetch('https://api.deepgram.com/v1/projects', { headers: { Authorization: `Token ${k}` } });
        out.deepgram = r.ok ? { ok: true, msg: 'Works.' } : { ok: false, kind: r.status === 401 || r.status === 403 ? 'rejected' : 'other', msg: `Deepgram rejected the key (${r.status}).` };
      } catch (e) { out.deepgram = { ok: false, kind: 'offline', msg: `No internet connection to Deepgram. ${e.message}` }; }
    };
    await refreshModels();
    const cat = liveCatalog();
    await Promise.all([tryAi('claude', cat.claude.models), tryAi('gemini', cat.gemini.models),
      tryAi('openai', cat.openai.models), tryAi('groq', cat.groq.models), dg()]);
    if (retired.size !== (settings.retiredModels || []).length) {
      settings = store.saveSettings({ retiredModels: [...retired] });
      await refreshModels(); // moves anything you had picked off a retired model
    }
    return out;
  });

  // ---------- AIs and the practice arena ----------
  // ---------- Interview prep ----------
  // Free AIs first (Groq, then Gemini), Claude Haiku last, so practice doesn't use your Claude credit.
  // Interview prep: Codex on your ChatGPT plan first (if turned on), then the free AIs, then Claude Haiku.
  // The AIs that write samples and coach practice. The one you picked goes first; the rest are backups.
  const prepModels = (only = '') => {
    const keys = aiKeys(); const cat = liveCatalog();
    const usable = (m) => m && keys[providers.providerOf(m)];
    if (only) { if (!usable(only)) throw new Error(only === 'codex' ? 'Codex is not ready. Check it in Settings, or pick another AI.' : `Add your ${providers.CATALOG[providers.providerOf(only)]?.name || 'AI'} key in Settings, or pick another AI.`); return { keys, geminiKind: settings.geminiKind, models: [only] }; }
    const list = [settings.sampleWriter, settings.useCodex && 'codex', cat.groq.models[0], cat.gemini.models[0], 'claude-haiku-5-5'];
    return { keys, geminiKind: settings.geminiKind, models: [...new Set(list.filter(usable))] };
  };
  // The menu of AIs that can write a sample answer: the best model from each service you have a key for.
  const writers = () => {
    const keys = aiKeys(); const cat = liveCatalog(); const out = [];
    for (const p of ['codex', 'groq', 'gemini', 'claude', 'openai']) {
      if (!cat[p] || !keys[p]) continue;
      const ms = p === 'claude' ? ['claude-haiku-5-5', 'claude-sonnet-5-5'] : cat[p].models.slice(0, p === 'gemini' ? 2 : 1);
      for (const m of ms) out.push({ id: m, label: providers.label(m) });
    }
    return out;
  };
  const writerName = (m) => (providers.providerOf(m) === 'groq' ? 'Groq' : providers.label(m).replace(/\s*\(.*\)$/, ''));
  // Money-saving switch: pick the AIs for live answers by how you want to spend.
  //   cheapest: free AIs first (Groq, then Gemini).  balanced: Claude Haiku.  best: Claude Sonnet.
  // Whatever runs out of credit, the backup AI answers instead.
  const planModels = (plan) => {
    const keys = aiKeys(); const cat = liveCatalog(); const has = (p) => Boolean(keys[p] && cat[p]);
    const free = [has('groq') && cat.groq.models[0], has('gemini') && cat.gemini.models[0]].filter(Boolean);
    const haiku = has('claude') && 'claude-haiku-5-5'; const sonnet = has('claude') && 'claude-sonnet-5-5'; const gpt = has('openai') && cat.openai.models[0];
    const pick = (...l) => l.find(Boolean) || '';
    const smart = plan === 'cheapest' ? pick(free[0], haiku, gpt) : plan === 'balanced' ? pick(haiku, gpt, free[0]) : pick(sonnet, gpt, haiku, free[0]);
    const fast = plan === 'cheapest' ? pick(free[0], haiku, gpt) : pick(haiku, free[0], gpt);
    const backup = pick(...[...free, haiku, gpt].filter((m) => m && m !== smart));
    return { smart, fast, backup };
  };
  // About how much one live answer costs with a model (most of the prompt is cached after the first answer).
  const perAnswer = (m) => providers.cost(m, 6000, 350, 5000);
  const planInfo = () => Object.fromEntries(['cheapest', 'balanced', 'best'].map((p) => {
    const m = planModels(p); const usd = m.smart ? perAnswer(m.smart) + (settings.hideHeadline ? 0 : perAnswer(m.fast)) : 0;
    return [p, { ...m, smartName: m.smart ? providers.label(m.smart) : '', usd }];
  }));
  ipcMain.handle('ai:plans', () => ({ plans: planInfo(), chosen: settings.aiPlan || '' }));
  ipcMain.handle('ai:plan', (_e, plan) => {
    if (!['cheapest', 'balanced', 'best'].includes(plan)) return { ok: false, error: 'Unknown choice.' };
    const m = planModels(plan);
    if (!m.smart) return { ok: false, error: 'Add an AI key in Settings first (Groq and Gemini are free).' };
    settings = store.saveSettings({ aiPlan: plan, smartModel: m.smart, fastModel: m.fast || m.smart, backupModel: m.backup || '' }); both('settings', settings);
    return { ok: true, settings, plans: planInfo() };
  });
  ipcMain.handle('iv:writers', () => ({ list: writers(), chosen: settings.sampleWriter || '' }));
  ipcMain.handle('codex:status', async () => {
    const found = codexFound(true);
    return { ...(await codex.status(found)), path: found ? found.exe : '', on: Boolean(settings.useCodex) };
  });
  ipcMain.handle('codex:login', async () => {
    const r = await codex.login(codexFound(true));
    return { ...r, ...(await codex.status(codexFound())) };
  });
  ipcMain.handle('codex:test', async () => {
    const found = codexFound(true); codex.resume(); // a test always really tries
    const t0 = Date.now();
    try {
      const r = await codex.run({ found, system: 'Reply with the single word OK.', user: 'Say OK.', timeoutMs: 120000 });
      return { ok: true, msg: `Works. It answered "${r.text.trim().slice(0, 40)}" in ${Math.round((Date.now() - t0) / 1000)} seconds.` };
    } catch (e) { return { ok: false, msg: e.message }; }
  });
  const ivState = () => {
    for (const d of Object.keys(DRILLS)) interviews.get(d); // make sure both practice sets exist
    return { ...interviews.data, stages: STAGES, targets: TARGET, callPick: interviews.inCall ? interviews.callPick : null, inCall: Boolean(interviews.inCall),
      progress: Object.fromEntries([...interviews.data.interviews.map((iv) => iv.id), ...Object.keys(DRILLS)].map((id) => [id, interviews.progress(id)])) };
  };
  const wrap = (fn) => async (...a) => { try { return { ok: true, ...(await fn(...a)) }; } catch (e) { return { ok: false, error: claude.friendlyError(e) }; } };
  ipcMain.handle('iv:state', () => ivState());
  ipcMain.handle('stats:summary', () => stats.summary({ interviews: interviews.data, callsDir: path.join(app.getPath('userData'), 'calls'), fillerWords: settings.fillerWords }));
  ipcMain.handle('iv:save', (_e, iv) => {
    const saved = interviews.upsertInterview(iv);
    if (!iv.id) attachments.move('posting:new', `posting:${saved.id}`); // files attached while the interview was new
    return ivState();
  });
  // Deletes the interview for real: its job-post files and the pictures no other question uses go too.
  ipcMain.handle('iv:delete', (_e, id) => {
    const iv = interviews.get(id); if (!iv || iv.general) return ivState();
    const pics = [...new Set((iv.questions || []).flatMap((q) => (q.pictures || []).map((p) => p.file)).filter(Boolean))];
    interviews.deleteInterview(id);
    for (const a of attachments.list(`posting:${id}`)) attachments.remove(a.id);
    const left = JSON.stringify(interviews.data);
    for (const f of pics) if (!left.includes(JSON.stringify(f))) try { fs.unlinkSync(path.join(picturesDir(), path.basename(f))); } catch { /* already gone */ }
    return ivState();
  });
  ipcMain.handle('iv:active', (_e, id) => { interviews.setActive(id); return ivState(); });
  // The interview this call is for (Start call question, Join call, or the switcher during a call). kind: 'real' | 'practice'.
  ipcMain.handle('iv:live', (_e, id, kind, stage) => { interviews.choose(id, kind === 'practice' ? 'practice' : 'real', stage || ''); return ivState(); });
  // 1.0.10: the About me bank, editing a question, and moving general questions into About me
  ipcMain.handle('iv:general', () => { interviews.ensureGeneral(); return ivState(); });
  ipcMain.handle('iv:suggestGeneral', (_e, ivId) => interviews.suggestGeneral(ivId));
  ipcMain.handle('iv:moveToGeneral', (_e, ivId, qIds) => { const r = interviews.moveToGeneral(ivId, qIds); return { ...r, state: ivState() }; });
  ipcMain.handle('iv:editQuestion', (_e, ivId, qId, text) => { if (!interviews.editQuestion(ivId, qId, text)) throw new Error('Type the question first.'); return ivState(); });
  // "Ask AI to change it": rewrite one saved answer from what she likes or doesn't like. Never during a call's answer path.
  ipcMain.handle('iv:consult', wrap(async (_e, ivId, qId, feedback, current) => {
    const q = interviews.question(ivId, qId); if (!q) throw new Error('That question was removed.');
    const fb = String(feedback || '').trim(); if (!fb) throw new Error('Say what you would like changed first.');
    care.check(fb);
    const text = String(current || q.answer?.full || q.draft?.full || '').trim();
    return await interviewAI.consult({ ...prepModels(), question: q, current: text, feedback: fb, facts: settings.factSheet || '', rules: settings.answerRules || '' });
  }));
  ipcMain.handle('iv:bank', (_e, id) => { interviews.setBank(id); return ivState(); });
  // Add an interview to your calendar: a calendar file (opens Outlook or Windows Calendar), or Google Calendar in your browser.
  ipcMain.handle('iv:calendar', wrap(async (_e, ivId, kind) => {
    const iv = interviews.get(ivId); if (!iv) throw new Error('That interview was removed.');
    if (!iv.when || Number.isNaN(+new Date(iv.when))) throw new Error('Set a date and time for this interview first.');
    const ev = calendarEvent(iv, STAGES);
    if (kind === 'google') { await shell.openExternal(ev.googleUrl); return {}; }
    const dir = path.join(app.getPath('userData'), 'calendar'); fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${iv.company.replace(/[^\w -]/g, '').trim() || 'interview'} interview.ics`);
    fs.writeFileSync(file, ev.ics); const err = await shell.openPath(file);
    if (err) throw new Error(`Could not open your calendar app (${err}). The file is saved in ${dir}.`);
    return {};
  }));
  // Your questions and answers as a PDF, to keep open next to the call.
  ipcMain.handle('iv:pdf', wrap(async (_e, ivId) => {
    const iv = interviews.get(ivId); if (!iv) throw new Error('Pick an interview first.');
    const r = await dialog.showSaveDialog(panel, { title: 'Save your questions and answers', defaultPath: path.join(app.getPath('documents'), `${iv.company.replace(/[\\/:*?"<>|]/g, '')} questions and answers.pdf`), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (r.canceled || !r.filePath) return { canceled: true };
    const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
    try {
      await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(qaHtml(iv, STAGES))}`);
      fs.writeFileSync(r.filePath, await win.webContents.printToPDF({ pageSize: 'Letter', printBackground: true, margins: { marginType: 'default' }, generateTaggedPDF: true, generateDocumentOutline: true }));
    } finally { win.destroy(); }
    shell.openPath(r.filePath);
    return { file: r.filePath };
  }));
  ipcMain.handle('iv:addQuestions', (_e, ivId, text) => {
    // A pasted prep guide ("### Q:" blocks) brings its answers and questions-to-ask along. Anything else is one question per line.
    if (/^###\s*(Q|Ask):/m.test(String(text))) { const r = interviews.importGuide(ivId, text); return { ...ivState(), imported: r }; }
    // Pasted questions with their answers (the text of a prep file): each question keeps its answer and follow-ups.
    // A plain list ("1. Why SpaceX?" then "2. My biggest weakness") stays one question per line.
    // A list where every line is numbered (or a bullet) is only questions.
    const onlyList = String(text).split(/\n/).filter((x) => x.trim()).every((x) => /^\s*(?:\d{1,4}\s*[.)]|[-*•])\s+/.test(x));
    try {
      const qa = onlyList ? null : parseQA(text);
      if (qa && pasteLooksLikeQA(text, qa)) return { ...ivState(), importedFile: interviews.importQA(ivId, qa, { by: 'From your pasted text', source: 'mine' }) };
    } catch (e) { console.warn('Pasted text could not be read as questions and answers', e); } // nothing was changed, so add it line by line
    interviews.addQuestions(ivId, String(text).split(/\n+/), 'mine'); return ivState();
  });
  // Bring in a file of questions and answers (PDF, Markdown or text). Read on this laptop, no AI: every question with its
  // answer, every likely follow-up with its answer, and the questions to ask them. See qaimport.js.
  ipcMain.handle('iv:importFile', async (_e, ivId) => {
    try {
      if (!interviews.get(ivId)) return { ok: false, error: 'Pick an interview first.' };
      const r = await dialog.showOpenDialog(panel, { title: 'Pick a file of questions and answers', properties: ['openFile'],
        filters: [{ name: 'PDF, Markdown or text', extensions: ['pdf', 'md', 'txt'] }] });
      if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
      const file = r.filePaths[0]; const name = path.basename(file);
      const ext = path.extname(file).toLowerCase();
      if (!['.pdf', '.md', '.txt'].includes(ext)) return { ok: false, error: 'Pick a PDF, a .md or a .txt file.' };
      if (fs.statSync(file).size > 40 * 1024 * 1024) return { ok: false, error: 'That file is too big (over 40 MB). Save the questions part as its own PDF.' };
      const buf = fs.readFileSync(file);
      let text = '';
      let pics = [];
      try {
        if (ext === '.pdf') { const r2 = await pdfParagraphText(buf, { pictures: true }); text = r2.text; pics = r2.pictures; }
        else text = (buf[0] === 0xff && buf[1] === 0xfe ? buf.toString('utf16le') : buf.toString('utf8')).replace(/^\ufeff/, '');
      } catch { return { ok: false, error: `Kindprep couldn't open ${name}. If it has a password, save a copy without one.` }; }
      if (!text.replace(/^@@picture-\d+@@$/gm, '').trim()) return { ok: false, error: ext === '.pdf'
        ? `${name} has no text to read, only pictures of pages (a scanned PDF). If you have the Word or Google Doc, save it as a PDF again from there, or paste the text in the box.`
        : `${name} is empty.` };
      let parsed = parseQA(text);
      // Kindprep's own reader found nothing: let the AI split it (it may only copy the file's words).
      if (!parsed.questions.length) {
        let models = null; try { models = prepModels(); } catch { /* no AI key */ }
        if (models && models.models.length) { try { parsed = await interviewAI.splitQA({ ...models, text }); } catch (e) { console.warn('AI split failed', e); } }
      }
      if (!parsed.questions.length) return { ok: false, error: `No questions found in ${name}. Number each question (1. Why this company?) and put its answer under it. Follow-ups go in quotes under "Likely follow-ups".` };
      // Save only the pictures that sit with a question, then point each question at its picture files.
      const saved = new Map();
      const files = (nums) => (nums || []).map((n) => {
        if (!saved.has(n) && pics[n]) { try { saved.set(n, savePicture(pics[n].png, 'image/png')); } catch (e) { console.warn('Picture not saved', e); saved.set(n, null); } }
        return saved.get(n) ? { file: saved.get(n) } : null;
      }).filter(Boolean);
      for (const q of parsed.questions) { q.pictures = files(q.pictures); for (const f of q.followUps || []) f.pictures = files(f.pictures); }
      // 1.0.9: the file has newer answers for questions she already kept: ask which to use.
      let replace = false; const changed = interviews.changedAnswers(ivId, parsed);
      if (changed) {
        const pick = await dialog.showMessageBox(panel, { type: 'question', buttons: ['Use the new answers', 'Keep my old answers'], defaultId: 0, cancelId: 1,
          title: 'Newer answers in this file', message: `This file has different answers for ${changed} question${changed === 1 ? '' : 's'} you already kept.`,
          detail: 'Use the new answers from this file? Your old answers stay in each question\'s history, so you can bring one back.' });
        replace = pick.response === 0;
      }
      const imported = interviews.importQA(ivId, parsed, { replace });
      // Pictures not next to any question (a cover logo, say). Not counted when an AI split the file, since it drops the picture marks.
      const leftOutPictures = parsed.byAI ? 0 : Math.max(0, pics.length - [...saved.values()].filter(Boolean).length);
      const aiDroppedPictures = parsed.byAI ? pics.length : 0; // an AI split loses where the pictures were
      return { ok: true, state: ivState(), imported, file: name, skipped: parsed.skipped, byAI: Boolean(parsed.byAI), leftOutPictures, aiDroppedPictures };
    } catch (e) { console.warn('File import failed', e); return { ok: false, error: `That file couldn't be brought in, and nothing was changed. Try saving it again as a PDF, or paste the text in the box.` }; }
  });
  // ---------- Diagram practice and Screen help (see vision.js) ----------
  const picturesDir = () => path.join(app.getPath('userData'), 'pictures');
  function savePicture(buf, mime) {
    const name = vision.pictureName(buf, mime); const dir = picturesDir();
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, name); if (!fs.existsSync(file)) fs.writeFileSync(file, buf);
    return name;
  }
  ipcMain.handle('vision:picture', (_e, name) => {
    if (!vision.PICTURE_NAME.test(String(name || ''))) return { ok: false };
    try { return { ok: true, mime: vision.mimeOf(name), data: fs.readFileSync(path.join(picturesDir(), name)).toString('base64') }; } catch { return { ok: false, error: 'This picture is missing.' }; }
  });
  // The picture that was just copied, if there is one.
  const copiedPicture = async () => {
    for (const it of await clipboard.read()) { // Electron 45: the clipboard answers later (async)
      const t = (it.types || []).find((x) => /^image\/(png|jpeg|webp|gif)$/.test(x));
      if (t) return { buf: Buffer.from(await (await it.getType(t)).arrayBuffer()), mime: t };
    }
    return {};
  };
  // Add a picture to a question: one you pick, or the one open in Diagram practice.
  ipcMain.handle('iv:addPicture', async (_e, ivId, qId, image) => {
    try {
      if (!interviews.get(ivId)) return { ok: false, error: 'Pick an interview first.' };
      let buf; let mime;
      if (image && image.data) { buf = Buffer.from(String(image.data), 'base64'); mime = image.mime; }
      else if (image && image.clipboard) {
        ({ buf, mime } = await copiedPicture());
        if (!buf) return { ok: false, error: 'No picture to paste. Copy a screenshot first (Windows key + Shift + S), then click Paste a picture.' };
      } else {
        const r = await dialog.showOpenDialog(panel, { title: 'Pick a picture for this question', properties: ['openFile'], filters: [{ name: 'Pictures', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'heic', 'heif'] }] });
        if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
        const file = r.filePaths[0]; mime = vision.MIME[path.extname(file).toLowerCase()];
        if (!mime) return { ok: false, error: vision.notPicture(file) };
        if (fs.statSync(file).size > vision.MAX_IMAGE) return { ok: false, error: 'That picture is too big (over 10 MB). Crop it, or take a screenshot of the part you want.' };
        buf = fs.readFileSync(file);
      }
      if (!buf || buf.length < 50 || buf.length > vision.MAX_IMAGE || !/^image\/(png|jpeg|webp|gif)$/.test(mime || '')) return { ok: false, error: 'That picture can\'t be used. Try a PNG or JPG.' };
      interviews.addPicture(ivId, qId, savePicture(buf, mime));
      return { ok: true, state: ivState() };
    } catch (e) { console.warn('Add picture failed', e); return { ok: false, error: 'Kindprep couldn\'t add that picture. Try another one.' }; }
  });
  // Undo for Save on Diagram practice: takes back only the questions that Save just added.
  ipcMain.handle('vision:unsaveQuestions', (_e, ivId, ids) => {
    const iv = interviews.get(ivId); const drop = new Set((ids || []).map(String));
    // A question she has since kept an answer for, or practiced, stays, so Undo never takes her work.
    const kept = (q) => q.answer?.approved || (q.attempts || []).length;
    let removed = 0; let stayed = 0;
    if (iv && drop.size) {
      // Each question goes with its follow-ups (made later from the list), unless she kept or practiced one of them.
      const gone = new Set();
      for (const q of iv.questions) {
        if (!drop.has(q.id) || q.source !== 'picture') continue;
        const fam = [...interviews.family(ivId, q.id)];
        if (fam.some((id) => kept(iv.questions.find((x) => x.id === id) || {}))) { stayed++; continue; }
        fam.forEach((id) => gone.add(id)); removed++;
      }
      iv.questions = iv.questions.filter((q) => !gone.has(q.id)); interviews.save();
    }
    return { ok: true, removed, stayed, state: ivState() };
  });
  ipcMain.handle('iv:removePictureQuestions', (_e, ivId, file) => { const items = interviews.removePictureQuestions(ivId, file); return { ok: true, removed: items.length, items, state: ivState() }; });
  ipcMain.handle('iv:restoreQuestions', (_e, ivId, items) => { interviews.restoreQuestions(ivId, items); return ivState(); });
  // Check my setup: is the Screen help key free? Taken by another app means it won't work during the call.
  // The Stop and hide key too: if another app (like Teams) has it, pressing it there does that app's thing.
  const isFree = (k) => { try { if (globalShortcut.isRegistered(k)) return true; const ok = globalShortcut.register(k, () => {}); if (ok) globalShortcut.unregister(k); return ok; } catch { return false; } };
  ipcMain.handle('vision:keyFree', () => {
    const k = settings.screenHelp && settings.screenAccelerator; const p = settings.panicAccelerator || '';
    const held = p ? globalShortcut.isRegistered(p) : true;
    const panicFree = p ? isFree(p) : undefined;
    if (p && !held && panicFree) setupTriggers(); // it was taken before and is free now: give it the real Stop and hide handler
    return { key: k || '', free: k ? isFree(k) : undefined, panic: p, panicFree };
  });
  // Can the AI look at pictures? any: for Diagram practice (Codex counts). fast: for Screen help (Codex is too slow).
  ipcMain.handle('vision:canSee', () => { const k = aiKeys(); const fast = Boolean(k.claude || k.gemini || k.openai); return { fast, any: fast || Boolean(k.codex) }; });
  ipcMain.handle('iv:removePicture', (_e, ivId, qId, file) => { interviews.removePicture(ivId, qId, file); return { ok: true, state: ivState() }; });
  // Questions from Diagram practice, saved to the interview with their picture and sample answers.
  ipcMain.handle('vision:saveQuestions', (_e, ivId, image, questions, parentId, afterId) => {
    try {
      if (!interviews.get(ivId)) { ivId = interviews.get(interviews.data.activeInterview) ? interviews.data.activeInterview : interviews.liveId(); parentId = null; }
      if (!interviews.get(ivId)) return { ok: false, error: 'Add an interview on My interviews first, then save these to it.' };
      let file = image && image.file && vision.PICTURE_NAME.test(image.file) ? image.file : null;
      if (!file && goodImage(image)) file = savePicture(Buffer.from(String(image.data), 'base64'), image.mime);
      // As their own questions (not follow-ups), so they show on Practice like any other question.
      const before = new Set((interviews.get(ivId).questions || []).map((q) => q.id));
      // Only new ones are sent (ones already saved are left out on the page), up to 40 so a long list stays usable.
      const n = interviews.addPictureQuestions(ivId, null, file, (questions || []).slice(0, 40), afterId && interviews.get(ivId).questions.some((q) => q.id === afterId) ? afterId : '');
      const ids = interviews.get(ivId).questions.filter((q) => !before.has(q.id)).map((q) => q.id);
      return { ok: true, added: n, ids, ivId, file, state: ivState() };
    } catch (e) { console.warn('Save picture questions failed', e); return { ok: false, error: 'Kindprep couldn\'t save those questions. Try again.' }; }
  });
  const visionError = (e) => (e && e.noKey ? e.message
    : e && (e.name === 'TimeoutError' || /timed? ?out|aborted/i.test(String(e.first || e.message || ''))) ? 'That took too long, so Kindprep stopped. Try again.'
    : `The AI couldn't look at the picture. ${claude.friendlyError(new Error((e && (e.first || e.message)) || ''))}`);
  const visionIv = (ivId) => interviews?.get(ivId) || interviews?.get(interviews?.liveId?.()) || interviews?.get(interviews?.data?.activeInterview) || null;
  const lookAt = (image, system, prompt, maxTokens, more = {}) => providers.askImage({ keys: aiKeys(), geminiKind: settings.geminiKind, geminiModels: (settings.liveModels && settings.liveModels.gemini) || [],
    bytes: Buffer.from(String(image && image.data || ''), 'base64'), mime: image && image.mime || 'image/png', system, prompt, maxTokens,
    signal: more.signal || AbortSignal.timeout(90000), fast: Boolean(more.fast), onText: more.onText || null, model: more.model || '' })
    .then((r) => { if (r.usage) try { claude.track(r.usage.model, r.usage.u); } catch { /* the money tracker is best effort */ } return r; });
  const goodImage = (image) => image && typeof image.data === 'string' && image.data.length > 100 && image.data.length < vision.MAX_IMAGE * 1.4 && /^image\/(png|jpeg|webp|gif)$/.test(image.mime || '');
  // One screenshot of the screen your mouse is on, made smaller so it sends quickly. Uses the normal screen-capture
  // permission. This feature doesn't hide Kindprep from screen sharing. When you click the button in Kindprep,
  // Kindprep's own window fades out for a moment so the screenshot shows the call and not Kindprep.
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  // Which ONE screen (1.0.7: never both, see screenpick.js). Settings, "Which screen to look at" (screenWhich):
  // the floating button's screen (default; the key and the button in Kindprep keep their own rules), the main screen,
  // or the other screen.
  function pickDisplay(from) {
    const all = screen.getAllDisplays();
    const cursor = screen.getCursorScreenPoint();
    const mouse = screen.getDisplayNearestPoint(cursor);
    const panelUp = panel && !panel.isDestroyed() && panel.isVisible() && !panel.isMinimized();
    const pb = panelUp ? panel.getBounds() : null;
    const btn = ov && ov.button && !ov.button.isDestroyed() && ov.button.isVisible() ? ov.button.getBounds() : null;
    const id = pickScreen({ all, primaryId: screen.getPrimaryDisplay().id, mouseId: mouse.id,
      buttonId: btn ? screen.getDisplayMatching(btn).id : null, panelId: pb ? screen.getDisplayMatching(pb).id : null,
      mouseOnPanel: Boolean(pb && cursor.x >= pb.x && cursor.x < pb.x + pb.width && cursor.y >= pb.y && cursor.y < pb.y + pb.height),
      lastId: shotDisplay ? shotDisplay.id : null, which: settings.screenWhich, from });
    return all.find((x) => String(x.id) === String(id)) || mouse;
  }
  let shotDisplay = null; // the screen of the last screenshot, where the red sign shows
  let shotScreenNo = ''; // "your right screen", shown after a capture when there are two or more screens
  // maxEdge: the long edge of the picture in pixels. 1568 for answers: Claude reads that size without shrinking it again,
  // so small labels on a schematic (Q1, L1, 10 uF) stay readable.
  async function grabScreen(maxEdge = 1568, { stepAside = false, from = 'key', wait = 0 } = {}) {
    const d = pickDisplay(from); shotDisplay = d;
    const all = screen.getAllDisplays();
    if (all.length < 2) shotScreenNo = '';
    else {
      // Side by side: left and right. One above the other: top and bottom.
      const [a, b] = all; const stacked = all.length === 2 && a.bounds.x < b.bounds.x + b.bounds.width && b.bounds.x < a.bounds.x + a.bounds.width;
      const xs = [...all].sort((p, q) => (stacked ? p.bounds.y - q.bounds.y : p.bounds.x - q.bounds.x)); const n = xs.findIndex((x) => x.id === d.id);
      const side = all.length === 2 ? `your ${stacked ? (n === 0 ? 'top' : 'bottom') : (n === 0 ? 'left' : 'right')} screen` : `screen ${n + 1} of ${all.length}, counting from the left`;
      const main = d.id === screen.getPrimaryDisplay().id ? ', your main screen' : '';
      const onMine = panel && !panel.isDestroyed() && panel.isVisible() && !panel.isMinimized() && screen.getDisplayMatching(panel.getBounds()).id === d.id;
      shotScreenNo = `${side}${main}, ${onMine ? 'the one Kindprep is on' : 'not the one Kindprep is on'}`;
    }
    // The real pixels of that screen (a 1600 x 1000 laptop at 200% is 3200 x 2000), made smaller to maxEdge.
    const size = shotSize(d, maxEdge);
    const aside = stepAside && panel && !panel.isDestroyed() && panel.isVisible() && !panel.isMinimized() && screen.getDisplayMatching(panel.getBounds()).id === d.id;
    const signUp = signWin && !signWin.isDestroyed() && signWin.isVisible();
    if (signUp) signWin.setOpacity(0); // the sign stays out of the screenshot; it comes back right after
    if (aside) panel.setOpacity(0);
    // 1.0.5: the captions and the floating buttons fade out too, so Kindprep's own windows are never in the picture.
    const faded = from !== 'auto' && ov ? ov.fadeForShot(true) : false;
    // Windows needs a moment to redraw what was behind. Longer when Kindprep's own window stepped aside.
    if (aside || signUp || faded) await pause(aside ? Math.max(wait, 180) : Math.max(wait, 80));
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: size.width, height: size.height } });
      // Only the picked screen. With one screen, display_id can be empty on some Windows setups: then the only one.
      // Some Windows setups give no display_id for any screen: then the screen in the same place in the list
      // (still one screen, never an error just because the id is missing).
      const src = sources.find((x) => String(x.display_id) === String(d.id))
        || (all.length < 2 || sources.length === 1 ? sources[0] : sources[all.findIndex((x) => x.id === d.id)] || sources[0]);
      if (src && String(src.display_id) !== String(d.id)) perf.log('screen.noDisplayId', { displays: all.length, sources: sources.length });
      if (!src || src.thumbnail.isEmpty()) throw new Error(process.platform === 'darwin' ? 'Kindprep couldn\'t see the screen. Allow screen recording for Kindprep in System Settings, Privacy.' : 'Kindprep couldn\'t see the screen. Try again. If it keeps happening, restart Kindprep.');
      perf.log('screen.shot', { from, which: settings.screenWhich || 'button', displays: all.length, w: src.thumbnail.getSize().width, h: src.thumbnail.getSize().height, scale: d.scaleFactor });
      return src.thumbnail;
    } finally {
      if (aside && !panel.isDestroyed()) panel.setOpacity(1);
      if (signUp && !signWin.isDestroyed()) signWin.setOpacity(1);
      if (faded) ov.fadeForShot(false);
    }
  }
  // The sign over every app: "Kindprep is capturing your screen" for a moment after each capture, and the whole
  // time Capture by itself is running. It is a small always-on-top window at the top of the screen.
  let signWin = null; let flashUntil = 0; let flashTimer = null;
  function signText() {
    if (settings.screenHelp && settings.screenAuto && call) return settings.panicAccelerator ? `Kindprep is checking your screen. Press ${settings.panicAccelerator} to stop.` : 'Kindprep is checking your screen. Turn it off on Live call in Kindprep.';
    if (Date.now() < flashUntil) return 'Kindprep took one screenshot';
    return '';
  }
  updateSign = () => {
    const text = signText();
    if (!text) { if (signWin && !signWin.isDestroyed()) signWin.hide(); return; }
    try {
      if (!signWin || signWin.isDestroyed()) {
        signWin = new BrowserWindow({ width: 480, height: 34, frame: false, transparent: true, resizable: false, movable: false, focusable: false, skipTaskbar: true,
          alwaysOnTop: true, show: false, hasShadow: false, backgroundColor: '#00000000', ...(process.platform === 'win32' ? { type: 'toolbar' } : {}),
          webPreferences: { contextIsolation: true, sandbox: true } });
        signWin.setAlwaysOnTop(true, 'screen-saver'); signWin.setVisibleOnAllWorkspaces(true); // small, in the top-right corner, so it covers no call buttons
      }
      const d = (shotDisplay && screen.getAllDisplays().find((x) => x.id === shotDisplay.id) || screen.getDisplayNearestPoint(screen.getCursorScreenPoint())).workArea;
      signWin.setBounds({ x: d.x + d.width - 480 - 12, y: d.y + 12, width: 480, height: 34 });
      signWin.loadFile(path.join(__dirname, '../renderer/sign.html'), { query: { t: text } }).catch(() => {});
      signWin.showInactive();
    } catch (e) { console.warn('Capture sign failed', e); }
  };
  function flashSign() { flashUntil = Date.now() + 2500; updateSign(); clearTimeout(flashTimer); flashTimer = setTimeout(updateSign, 2600); }
  ipcMain.handle('vision:pickImage', async () => {
    try {
      const r = await dialog.showOpenDialog(panel, { title: 'Pick a picture to practice with', properties: ['openFile'], filters: [{ name: 'Pictures', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'heic', 'heif'] }] });
      if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
      const file = r.filePaths[0]; const mime = vision.MIME[path.extname(file).toLowerCase()];
      if (!mime) return { ok: false, error: vision.notPicture(file) };
      if (fs.statSync(file).size > 4 * 1024 * 1024) {
        // A big photo or a 4K schematic: made smaller (2400 pixels wide at most) instead of refused.
        const big = nativeImage.createFromPath(file);
        const small = big.isEmpty() ? null : big.getSize().width > 2400 ? big.resize({ width: 2400, quality: 'good' }) : big;
        // PNG first, so a schematic with a see-through background doesn't turn black. JPEG only if PNG is still too big.
        let buf = small && small.toPNG(); if (buf && buf.length > 4 * 1024 * 1024) buf = small.toJPEG(88); // Claude takes up to about 5 MB
        if (!buf || buf.length > vision.MAX_IMAGE) return { ok: false, error: 'That picture is too big (over 10 MB). Crop it, or take a screenshot of the part you want.' };
        const png = buf[0] === 0x89 && buf[1] === 0x50;
        return { ok: true, name: path.basename(file), mime: png ? 'image/png' : 'image/jpeg', data: buf.toString('base64'), shrunk: true };
      }
      return { ok: true, name: path.basename(file), mime, data: fs.readFileSync(file).toString('base64') };
    } catch { return { ok: false, error: 'Kindprep couldn\'t open that picture. Try another one.' }; }
  });
  let diagramCtl = null;
  ipcMain.handle('vision:diagram', async (_e, ivId, image, note, asked) => {
    if (image && image.file && vision.PICTURE_NAME.test(image.file) && !image.data) {
      try { image = { mime: vision.mimeOf(image.file), data: fs.readFileSync(path.join(picturesDir(), image.file)).toString('base64') }; } catch { return { ok: false, error: 'This picture is missing.' }; }
    }
    if (care.inTrouble(note)) return { ok: false, error: care.HELP };
    if (!goodImage(image)) return { ok: false, error: 'Pick a picture first (PNG, JPG, WEBP or GIF, up to 10 MB).' };
    diagramCtl?.abort(); const ctl = new AbortController(); diagramCtl = ctl;
    const timer = setTimeout(() => ctl.abort(), 90000);
    try {
      const context = vision.prepContext({ settings: aiSettings(), interview: visionIv(ivId) });
      const r = await lookAt(image, vision.DIAGRAM_SYSTEM, vision.diagramUser(context, note, Array.isArray(asked) ? asked : []), 1600, { signal: ctl.signal });
      if (ctl.stopped) return { ok: false, canceled: true };
      const questions = vision.parseDiagram(r.text);
      if (!questions.length) return { ok: false, error: 'The AI didn\'t give questions this time. Try again, or add a few words about what the picture is.' };
      return { ok: true, questions, model: r.model };
    } catch (e) { return ctl.stopped ? { ok: false, canceled: true } : { ok: false, error: visionError(e) }; } finally { clearTimeout(timer); if (diagramCtl === ctl) diagramCtl = null; }
  });
  // Stop on Diagram practice ends the AI request too, so it doesn't keep running (or cost money).
  ipcMain.handle('vision:diagramStop', () => { if (diagramCtl) { diagramCtl.stopped = true; diagramCtl.abort(); } return { ok: true }; });
  // Screen help: one click captures the screen and answers (or only captures, if you picked that in Settings).
  // Words stream to Kindprep as they come; during a call they also show in the captions.
  let heldShot = null; let heldWaiting = false; let screenCtl = null;
  let typedQuestion = ''; // what's in the question box on Live call, so the key sends it too
  ipcMain.on('vision:setQuestion', (_e, q) => { typedQuestion = String(q || '').slice(0, 600); });
  async function screenGo(ivId, question, mode = 'answer', from = 'button', { heardFrom = 'typed' } = {}) {
    if (ov && ov.panicHidden && mode !== 'hold' && from !== 'auto') ov.panic(); // an answer she asked for shows in the captions, so bring them back
    if (!settings.screenHelp) return { ok: false, error: 'Turn on Screen help first.' };
    if (overCap()) return { ok: false, error: spending.LIMIT };
    if (care.inTrouble(question)) return { ok: false, error: care.HELP };
    const t0 = Date.now(); const tell = (x) => send(panel, 'screenhelp', x);
    let ctl = null;
    try {
      if (mode !== 'held') {
        const img = await grabScreen(1568, { from, stepAside: from === 'button' || from === 'float' || (from === 'auto' && panel?.isFocused()) });
        heldShot = { mime: 'image/jpeg', data: img.toJPEG(90).toString('base64'), at: Date.now() }; // high quality, so thin lines and small labels stay sharp
        flashSign();
        if (from === 'key') showPanelQuietly(); // after the screenshot, so Kindprep isn't in it
        heldWaiting = mode === 'hold';
        if (mode === 'hold') {
          tell({ state: 'shot', image: heldShot, from, ms: Date.now() - t0, held: true, screenNo: shotScreenNo });
          if (call) { ov?.showCaptions?.(); ov?.send('answer', { state: 'start', source: 'screen', heard: 'Screenshot taken' }); ov?.send('answer', { state: 'done', partial: 'Screenshot taken. Press the Screen help key again, or click Answer from this screenshot in Kindprep.', firstMs: 0, totalMs: 0, unchecked: [] }); }
          return { ok: true, held: true };
        }
      }
      if (!heldShot) return { ok: false, error: 'Capture the screen first.' };
      const shot = heldShot; heldWaiting = false;
      screenCtl?.abort(); ctl = new AbortController(); screenCtl = ctl;
      const timer = setTimeout(() => ctl.abort(), 60000);
      const inCall = Boolean(call); const q = String(question || '').trim();
      tell({ state: 'start', question: q, from, heardFrom });
      // In a call: one answer in the captions at a time, and they say which question this answers.
      if (inCall) {
        call.answering?.abort(); call.answering = null;
        ov?.showCaptions?.();
        both('answer', { state: 'start', source: 'screen', heard: q, heardFrom: heardFrom === 'them' ? 'them' : 'me', match: { screen: true, matched: false, total: 0, n: 0, question: '', pct: 0 } });
      }
      let first = 0;
      try {
        const context = vision.prepContext({ settings: aiSettings(), interview: visionIv(ivId), max: 6000 });
        // The last lines of the call too, so a missed or cut-off question can still be worked out (1.0.7).
        const parts = vision.screenParts(context, q, inCall && call ? call.turns.recent(60) : '');
        // 1.0.7: her smart model when it can read pictures (or Claude Sonnet), not the fast one: small labels on a
        // schematic need the better reader. The words still stream, so the first ones come quickly.
        const asking = lookAt(shot, parts.system, parts.prompt, 900, { fast: true, model: screenModel(), signal: ctl.signal,
          onText: (t) => { if (screenCtl !== ctl) return; if (!first) first = Date.now() - t0; tell({ state: 'text', text: t }); if (inCall && call) both('answer', { state: 'body', text: t }); } });
        if (mode !== 'held') tell({ state: 'shot', image: shot, from, ms: Date.now() - t0, held: false, screenNo: shotScreenNo }); // the preview goes after the request is on its way
        const r = await asking;
        if (screenCtl !== ctl) return { ok: false, canceled: true };
        const totalMs = Date.now() - t0; first = first || totalMs;
        if (!r.streamed) { tell({ state: 'text', text: r.text }); if (inCall && call) both('answer', { state: 'body', text: r.text }); }
        if (inCall && call) {
          both('answer', { state: 'done', firstMs: first, totalMs, unchecked: [], partial: 'From a screenshot and your prep' });
          if (r.text && r.text.trim()) { call.lastAnswer = r.text.trim(); remember(call, call.lastAnswer); } // so Shorter works on it
        }
        tell({ state: 'done', model: r.model, firstMs: first, totalMs, from, question: q });
        if (from === 'auto') lastLook = null; // a fresh start for the next check, so the answer itself doesn't count as a change
        return { ok: true, answer: r.text.trim(), model: r.model, firstMs: first, totalMs };
      } finally { clearTimeout(timer); if (screenCtl === ctl) { screenCtl = null; if (heldShot === shot) heldShot = null; } } // a newer Capture only screenshot stays
    } catch (e) {
      if (ctl && ((screenCtl && screenCtl !== ctl) || ctl.quiet)) return { ok: false, canceled: true }; // a newer capture or answer took over: say nothing
      if (ctl && ctl.stopped) { tell({ state: 'error', error: 'Stopped.' }); if (call) both('answer', { state: 'error', text: 'Stopped.' }); return { ok: false, canceled: true }; }
      const error = ctl && ctl.signal.aborted ? 'That took too long, so Kindprep stopped. Try again.' : /couldn't see the screen/.test(String(e && e.message)) ? e.message : visionError(e);
      tell({ state: 'error', error }); if (call) { ov?.showCaptions?.(); both('answer', { state: 'error', text: error }); }
      return { ok: false, error };
    }
  }
  ipcMain.handle('vision:screenGo', (_e, ivId, question, mode) => screenGo(ivId, question, ['answer', 'hold', 'held'].includes(mode) ? mode : 'answer', 'button'));
  // Also drops a Capture only screenshot that is waiting, so the next key press takes a fresh one.
  screenStop = () => { if (screenCtl) { screenCtl.stopped = true; screenCtl.abort(); } const had = heldShot || heldWaiting; heldShot = null; heldWaiting = false; if (had) send(panel, 'screenhelp', { state: 'cleared' }); };
  ipcMain.handle('vision:screenStop', () => { screenStop(); return { ok: true }; });
  // Quietly: a newer answer took the captions, or the call ended. No "Stopped." over the new answer.
  screenEnd = () => {
    if (screenCtl) { const c = screenCtl; c.quiet = true; screenCtl = null; c.abort(); send(panel, 'screenhelp', { state: 'error', error: call ? 'A newer answer took over.' : 'The call ended.' }); }
    if (!call) { lastLook = null; heldShot = null; heldWaiting = false; }
  };
  screenBusy = () => Boolean(screenCtl);
  // Answer about screen (the floating button, the button on Live call, or the Screen help key), during a call.
  // The question: what she typed in the Screen help box, or else their last question (the same one a tap answers).
  // No question at all: it says what the screen shows.
  const canSeeFast = () => { const k = aiKeys(); return Boolean(k.claude || k.gemini || k.openai); };
  let screenAsks = 0; // bumped by each Answer about screen click, so only the newest one answers
  // The model for screen answers: her smart model when it can read pictures (Claude, Gemini or ChatGPT) and its key is
  // saved, else Claude Sonnet when there is a Claude key, else '' (the first picture AI with a key, as before).
  function screenModel() {
    const k = aiKeys(); const sm = String(settings.smartModel || ''); const p = providers.providerOf(sm);
    if (['claude', 'gemini', 'openai'].includes(p) && k[p] && /^(claude-|gemini-|gpt-|o\d)/.test(sm)) return sm;
    return k.claude ? 'claude-sonnet-5-5' : '';
  }
  function lastAsked() {
    if (!call) return { text: '', from: 'them' };
    call.flushing = true; try { call.turns.flush('them'); call.turns.flush('me'); } finally { call.flushing = false; }
    const mine = herRestated(call.turns.transcript, { lastAnswer: call.lastAnswer });
    const theirs = call.turns.lastThem();
    const fresh = theirs && Date.now() - theirs.end < 30000;
    // 1.0.7: their fresh line that points at the screen ("Can you help me understand this") beats a line of hers
    // without a "you're asking" cue: her own remark is not the question about the screen.
    if (mine && !mine.cue && fresh && vision.pointsAtScreen(theirs.text)) return { text: theirs.text, from: 'them' };
    if (mine) return { text: mine.text, from: 'me' };
    return { text: theirs?.text || '', from: 'them' };
  }
  function screenQuestion() {
    const typed = String(typedQuestion || '').trim();
    if (typed) return { q: typed, from: 'typed' };
    const a = lastAsked(); return { q: a.text, from: a.from };
  }
  screenCall = (from = 'float') => {
    if (!settings.screenHelp) return Promise.resolve({ ok: false, error: 'Turn on Screen help first.' });
    if (!canSeeFast()) {
      const error = 'Answer about screen needs a Claude, Gemini or ChatGPT (OpenAI) API key. Add one in Settings.';
      if (call) { ov?.showCaptions?.(); both('answer', { state: 'error', text: error }); }
      return Promise.resolve({ ok: false, error });
    }
    return (async () => {
      // 1.0.7: like a tap, wait a moment for words still coming (a cut-off "Can you help me" ...), then read the question.
      const c = call; const mine = ++screenAsks;
      if (c && !String(typedQuestion || '').trim()) {
        // A second click while waiting answers right away (the first one stops here).
        const waited = await waitForQuiet(c.turns, { maxMs: 1200, alive: () => call === c && screenAsks === mine });
        if (waited) perf.log('answer.wait', { ms: waited, source: `screen-${from}` });
        if (call !== c || screenAsks !== mine) return { ok: false, canceled: true };
      }
      const { q, from: qFrom } = screenQuestion();
      // How much of their side was heard: no lines at all usually means their audio isn't reaching Kindprep.
      const t = c ? c.turns : null; const last = t ? t.lastThem() : null;
      perf.log('screen.call', { from, hasQ: Boolean(q), q: qFrom, themLines: t ? t.transcript.filter((x) => x.speaker === 'them').length : 0,
        themAgoS: last ? Math.round((Date.now() - last.end) / 1000) : -1, which: settings.screenWhich || 'button' });
      return screenGo(interviews?.liveId?.(), q, 'answer', from, { heardFrom: qFrom });
    })();
  };
  ipcMain.handle('vision:screenCall', () => (call ? screenCall('button') : { ok: false, error: 'Start a call first.' }));
  // A tapped question that points at the screen. check: only say whether it would go to the screen.
  screenTap = (question, { check = false, from = 'them', source = 'manual' } = {}) => {
    if (!call || !settings.screenHelp || !canSeeFast() || !vision.pointsAtScreen(question)) return false;
    if (check) return true;
    // Which screen: the Get answer button in Kindprep (Kindprep has focus) takes the call's screen, like Answer about screen
    // there; the floating button takes the screen it is on; Right Ctrl takes the screen the mouse is on.
    const where = source === 'button' ? (panel && !panel.isDestroyed() && panel.isFocused() ? 'button' : 'float') : 'key';
    screenGo(interviews?.liveId?.(), question, 'answer', where, { heardFrom: from === 'me' ? 'me' : 'them' }).catch(() => {});
    return true;
  };
  // One screenshot for practice (Practice and Diagram practice). Kindprep's window steps aside for a moment,
  // so the picture shows what is behind it (your slides or schematic), then comes back.
  let grabbing = false;
  ipcMain.handle('vision:grab', async () => {
    if (grabbing) return { ok: false, busy: true }; // a double-click takes one screenshot, not two
    grabbing = true;
    try {
      const img = await grabScreen(1568, { from: 'grab', stepAside: true, wait: 450 });
      flashSign();
      return { ok: true, mime: 'image/jpeg', data: img.toJPEG(90).toString('base64'), screenNo: shotScreenNo };
    } catch (e) { return { ok: false, error: /couldn't see the screen/.test(String(e && e.message)) ? e.message : 'Kindprep couldn\'t take a screenshot. Try again.' }; } finally { grabbing = false; }
  });
  ipcMain.handle('vision:screenAuto', (_e, ivId) => (settings.screenAuto && call ? screenGo(ivId, '', 'answer', 'auto') : { ok: false }));
  // No captions outside a call, so a key press shows the answer in Kindprep, without taking the focus.
  function showPanelQuietly() { if (!call && panel && !panel.isDestroyed() && (!panel.isVisible() || panel.isMinimized())) panel.showInactive(); }
  screenKey = () => {
    if (!settings.screenHelp) return;
    // Capture only: the first press captures, the next press (within 3 minutes) answers.
    const answerHeld = settings.screenMode === 'hold' && heldWaiting && heldShot && Date.now() - heldShot.at < 180000;
    const mode = answerHeld ? 'held' : settings.screenMode === 'hold' ? 'hold' : 'answer';
    // In a call the key answers their last question too (or what she typed), like the floating button.
    // 1.0.7: like the button, it waits a moment for words still coming before it reads the question.
    if (call && mode !== 'hold') {
      const c = call; const mine = ++screenAsks;
      return (async () => {
        if (!String(typedQuestion || '').trim()) {
          const waited = await waitForQuiet(c.turns, { maxMs: 1200, alive: () => call === c && screenAsks === mine });
          if (waited) perf.log('answer.wait', { ms: waited, source: 'screen-key' });
          if (call !== c || screenAsks !== mine) return { ok: false, canceled: true };
        }
        const sq = screenQuestion();
        const going = screenGo(interviews?.liveId?.(), sq.q, mode, 'key', { heardFrom: sq.from });
        if (answerHeld) showPanelQuietly();
        return going;
      })();
    }
    const going = screenGo(interviews?.liveId?.(), typedQuestion, mode, 'key', { heardFrom: 'typed' });
    if (answerHeld) showPanelQuietly(); // no new screenshot, so Kindprep can show right away
    return going;
  };
  // Capture by itself: a tiny look at the screen to see whether it changed. Only during a call, with both switches on.
  let lastLook = null;
  ipcMain.handle('vision:screenChanged', async (_e, reset) => {
    if (!settings.screenHelp || !settings.screenAuto || !call) { lastLook = null; return { ok: false }; }
    if (reset) lastLook = null;
    try {
      const img = await grabScreen(320, { from: 'auto' }); const { width, height } = img.getSize();
      const sig = vision.signature(img.toBitmap(), width, height);
      const changed = vision.difference(lastLook, sig) >= vision.CHANGED && lastLook !== null; lastLook = sig;
      return { ok: true, changed };
    } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
  });
  // The result is also written on the real call it is about, so Call reports shows it and the app learns from it.
  ipcMain.handle('iv:outcome', (_e, ivId, outcome, nextStage) => {
    outcomes.markInterview(ivId, outcome, nextStage);
    settings = store.saveSettings({ interviewLessons: lessonsFromCalls() }); both('settings', settings);
    return ivState();
  });
  ipcMain.handle('iv:askThem', wrap(async (_e, ivId) => {
    const iv = interviews.get(ivId); if (!iv) throw new Error('Pick an interview first.');
    const r = await interviewAI.askThemQuestions({ ...prepModels(), settings: aiSettings(), interview: withAttach(iv), avoid: (iv.askThem || []).map((x) => x.text) });
    const list = [...(iv.askThem || [])]; for (const t of r.questions) if (!list.some((x) => x.text.toLowerCase() === t.toLowerCase())) list.push({ id: `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, text: t });
    interviews.upsertInterview({ id: ivId, askThem: list });
    return { state: ivState(), model: writerName(r.model) };
  }));
  ipcMain.handle('iv:removeQuestion', (_e, ivId, qId) => { interviews.removeQuestion(ivId, qId); return ivState(); });
  ipcMain.handle('iv:guess', wrap(async (_e, ivId) => {
    if (!interviews.get(ivId)) throw new Error('Pick an interview first.');
    const r = await interviewAI.guessQuestions({ ...prepModels(), interview: withAttach(interviews.get(ivId)) });
    interviews.addQuestions(ivId, r.questions, 'ai'); return { state: ivState(), model: writerName(r.model) };
  }));
  ipcMain.handle('iv:draftStories', wrap(async () => {
    const notes = await library.searchAsync('project built designed led team problem result failed learned internship', { limit: 10, maxChars: 14000 }, { timeoutMs: 3000 });
    const r = await interviewAI.draftStories({ ...prepModels(), settings: aiSettings(), notes });
    interviews.saveStories(r.stories.map((s) => ({ ...s, kept: false }))); return { state: ivState(), model: writerName(r.model) };
  }));
  ipcMain.handle('iv:saveStory', (_e, story) => { interviews.saveStories([story]); return ivState(); });
  ipcMain.handle('iv:deleteStory', (_e, id) => { interviews.deleteStory(id); return ivState(); });
  ipcMain.handle('iv:draftAnswer', wrap(async (_e, ivId, qId, model) => {
    const q = interviews.question(ivId, qId); if (!q) throw new Error('That question was removed.');
    const notes = await library.searchAsync(q.text, { limit: 6, maxChars: 7000 }, { timeoutMs: 3000 });
    const stories = interviews.data.stories.filter((s) => s.kept !== false);
    if (model === 'codex') codex.resume(); // you picked Codex on purpose: really try it
    const r0 = await interviewAI.draftAnswer({ ...prepModels(model || ''), settings: aiSettings(), interview: withAttach(interviews.get(ivId)), question: q, notes, stories });
    const r = { ...r0, model: writerName(r0.model) };
    const unchecked = claude.uncheckedNumbers(`${(r.cues || []).join(' ')} ${r.number || ''} ${r.full || ''}`, sourcesFor(notes, stories.map((s) => `${s.result} ${s.number}`).join('\n')));
    interviews.saveDraft(ivId, qId, { ...r, unchecked });
    return { draft: { ...r, unchecked }, state: ivState() };
  }));
  // New technical questions, or resume roast questions, added to their practice set.
  ipcMain.handle('iv:drill', wrap(async (_e, kind, ivId) => {
    if (!DRILLS[kind]) throw new Error('Unknown practice set.');
    const set = interviews.get(kind); const avoid = set.questions.map((q) => q.text);
    // "Matched to my interview" uses the interview you picked on the Tech questions page (else the live or open one).
    const job = interviews.data.interviews.find((x) => x.id === (ivId || interviews.liveId()));
    const notes = await library.searchAsync(kind === 'roast' ? 'resume project internship built designed result' : 'project design circuit firmware sensor test', { limit: 6, maxChars: 8000 }, { timeoutMs: 3000 });
    const r = kind === 'roast'
      ? await interviewAI.roastQuestions({ ...prepModels(), settings: aiSettings(), avoid, notes })
      : await interviewAI.techQuestions({ ...prepModels(), settings: aiSettings(), interview: withAttach(job), topics: settings.techTopics, avoid, notes });
    const added = interviews.addQuestions(kind, r.questions, kind === 'roast' ? 'roast' : 'tech');
    return { state: ivState(), model: writerName(r.model), firstId: added[0]?.id || '' };
  }));
  // Prepare before the call: sample answers for every question in this interview, saved so they show instantly live.
  ipcMain.handle('iv:prepare', wrap(async (_e, ivId) => {
    const iv = interviews.get(ivId); if (!iv) throw new Error('Pick an interview first.');
    const todo = iv.questions.filter((q) => !q.answer?.approved && (!q.draft || q.draft.fromCall)); // her call words are not a prepared answer (saved in q.callAnswer)
    const stories = interviews.data.stories.filter((s) => s.kept !== false);
    let done = 0; let model = ''; let lastErr = null;
    for (const q of todo) {
      if (aiDone()) { lastErr = Object.assign(new Error(spending.LIMIT), { plain: true }); break; }
      send(panel, 'prep', { done, total: todo.length, text: q.text });
      const notes = await library.searchAsync(q.text, { limit: 6, maxChars: 7000 }, { timeoutMs: 3000 });
      try {
        const r = await interviewAI.draftAnswer({ ...prepModels(), settings: aiSettings(), interview: withAttach(iv), question: q, notes, stories });
        const unchecked = claude.uncheckedNumbers(`${(r.cues || []).join(' ')} ${r.number || ''} ${r.full || ''}`, sourcesFor(notes, stories.map((s) => `${s.result} ${s.number}`).join('\n')));
        interviews.saveDraft(ivId, q.id, { ...r, model: writerName(r.model), unchecked }); model = writerName(r.model); done++;
      } catch (e) { lastErr = e; }
    }
    send(panel, 'prep', { done, total: todo.length, finished: true });
    if (todo.length && !done) throw new Error(lastErr ? claude.friendlyError(lastErr) : 'No sample answers could be written. Check your AI keys in Settings.');
    return { state: ivState(), done, total: todo.length, model };
  }));
  // Style notes learned automatically after each practice. Kept short, no repeats, newest 30.
  const learnStyle = (list, from) => {
    const { all, fresh } = mergeStyleNotes(settings.styleNotes || [], list, from);
    if (fresh.length) { settings = store.saveSettings({ styleNotes: all }); both('settings', settings); }
    return fresh.map((n) => n.text);
  };
  ipcMain.handle('iv:points', wrap(async (_e, setId, qId) => {
    const q = interviews.question(setId, qId); if (!q) throw new Error('That question was removed.');
    const notes = await library.searchAsync(q.text, { limit: 5, maxChars: 6000 }, { timeoutMs: 3000 });
    const stories = interviews.data.stories.filter((s) => s.kept !== false);
    return await interviewAI.talkingPoints({ ...prepModels(), settings: aiSettings(), interview: withAttach(interviews.get(setId)), question: q, notes, stories });
  }));
  ipcMain.handle('iv:keep', (_e, ivId, qId, answer) => {
    const q = interviews.keepAnswer(ivId, qId, answer);
    // Your kept answer is in your own voice, so the AI learns from it too (not for technical questions).
    if (q && q.type !== 'technical' && answer.full && String(answer.full).split(/\s+/).length > 25) {
      const samples = (settings.voiceSamples || []).filter((x) => x.q !== q.text);
      settings = store.saveSettings({ voiceSamples: [...samples, { q: q.text, a: String(answer.full) }].slice(-12) }); both('settings', settings);
    }
    return ivState();
  });
  ipcMain.handle('iv:editDraft', (_e, ivId, qId, fields) => { interviews.editDraft(ivId, qId, fields || {}); return ivState(); });
  ipcMain.handle('iv:dropDraft', (_e, ivId, qId) => { interviews.dropDraft(ivId, qId); return ivState(); });
  // "Rewrite key points": your full answer turned into 3 to 5 short cue lines.
  ipcMain.handle('iv:cues', wrap(async (_e, ivId, qId, full) => {
    const q = interviews.question(ivId, qId); if (!q) throw new Error('That question was removed.');
    if (!String(full || '').trim()) throw new Error('Write the full answer first.');
    return await interviewAI.keyPoints({ ...prepModels(), question: q, full: String(full) });
  }));
  ipcMain.handle('iv:grade', wrap(async (_e, ivId, qId, transcript, seconds, typed) => {
    const iv = interviews.get(ivId); const q = interviews.question(ivId, qId); if (!q) throw new Error('That question was removed.');
    care.check(transcript);
    const prev = (q.attempts || [])[q.attempts.length - 1] || null;
    const fillerCount = (() => { const c = new WordCounter(settings.fillerWords); c.add(transcript); return Object.values(c.snapshot().filler || {}).reduce((a, b) => a + (Number(b) || 0), 0); })();
    const pm = prepModels(); // no key yet: a simple check on this laptop
    const r = !pm.models.length ? interviewAI.quickCheck({ question: q, transcript, seconds, fillers: fillerCount, typed: typed === true }) : await interviewAI.grade({ ...pm, settings: aiSettings(), interview: withAttach(iv), question: q, transcript, seconds, typed: typed === true, persona: settings.practicePersona || '' });
    interviews.addAttempt(ivId, qId, { transcript, seconds, beats: r.beats, fix: r.fix, scores: r.scores || null, fillers: fillerCount });
    // What you fixed since your last try at this question: shown as small pills.
    const hits = (b) => (b || []).filter((x) => x.hit).length;
    const avg = (s) => { const v = Object.values(s || {}).map(Number).filter((x) => x > 0); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; };
    const fixed = [];
    if (prev) {
      if (typeof prev.fillers === 'number' && fillerCount < prev.fillers) fixed.push(`${prev.fillers - fillerCount} fewer filler words`);
      const [lo, hi] = TARGET[q.type] || TARGET.general;
      const off = (s) => (s < lo ? lo - s : s > hi ? s - hi : 0);
      if (off(seconds) + 5 < off(prev.seconds || 0)) fixed.push(`Closer to ${lo} to ${hi} seconds`);
      if (hits(r.beats) > hits(prev.beats)) fixed.push(`Hit ${hits(r.beats) - hits(prev.beats)} more part${hits(r.beats) - hits(prev.beats) > 1 ? 's' : ''}`);
      if (prev.scores && avg(r.scores) - avg(prev.scores) >= 0.4) fixed.push(`Score up ${(avg(r.scores) - avg(prev.scores)).toFixed(1)}`);
    }
    const learnedNow = learnStyle(r.styleNotes, q.text);
    const best = addBestLine(settings.bestLines || [], r.goodLine, q.text);
    if (best) { settings = store.saveSettings({ bestLines: best }); both('settings', settings); }
    // Count filler words in this try, for free, on this laptop.
    const counter = new WordCounter(settings.fillerWords); counter.add(transcript);
    return { result: { ...r, model: r.model ? writerName(r.model) : '', fillers: counter.snapshot().filler, learnedNow, fixed, firstTry: !prev }, state: ivState() };
  }));
  ipcMain.handle('iv:followUp', (_e, ivId, text) => {
    const [q] = interviews.addQuestions(ivId, [text], 'followup', { own: true });
    // Already in her list: that question (never a kept follow-up of another question, which Practice does not list).
    const have = q || (interviews.get(ivId)?.questions || []).find((x) => !x.parentId && x.text.toLowerCase() === String(text || '').trim().toLowerCase());
    return { state: ivState(), qId: have?.id };
  });
  // 0.9.1 Follow-up drill: one follow-up about her practice answer (n: 0, 1, 2 rotates result, why, what she'd change).
  // Never fails for her: with no AI (no key, all busy) a plain follow-up is asked instead. tip: short feedback on her last follow-up answer.
  ipcMain.handle('iv:drillAsk', async (_e, ivId, qId, opts = {}) => {
    const q = interviews.question(ivId, qId); if (!q) return { ok: false, error: 'That question was removed.' };
    const history = (Array.isArray(opts.history) ? opts.history : []).slice(-3).map((h) => ({ q: String(h?.q || '').slice(0, 300), a: String(h?.a || '').slice(0, 2000) }));
    const n = Math.max(0, Number(opts.n) || 0);
    const last = history[history.length - 1];
    if ([opts.said, ...history.map((h) => h.a)].some(care.inTrouble)) return { ok: false, error: care.HELP };
    const tip = last && last.a ? interviewAI.drillTip(last.q, last.a) : '';
    if (opts.tipOnly) return { ok: true, followUp: '', tip, model: '' };
    try {
      const r = await interviewAI.drillFollowUp({ ...prepModels(), settings: aiSettings(), interview: interviews.get(ivId), question: q, said: String(opts.said || ''), history, n });
      return { ok: true, followUp: r.followUp, tip, model: r.model };
    } catch (e) {
      perf.log('drill.fallback', { code: (String(e && e.message).match(/\b[45]\d\d\b/) || [])[0] || 'error' });
      return { ok: true, followUp: interviewAI.drillFallback(n), tip, model: '' };
    }
  });
  // Keep her answer to a drill follow-up: saved in her bank as a follow-up of that question, used first on live calls.
  ipcMain.handle('iv:keepFollowUp', (_e, ivId, parentId, text, full) => {
    const answer = String(full || '').trim();
    const cues = answer.split(/(?<=[.!?])\s+/).filter(Boolean).slice(0, 4).map((x) => x.split(/\s+/).slice(0, 7).join(' ').replace(/[,.;]$/, ''));
    const q = interviews.keepFollowUp(ivId, parentId, text, { cues, full: answer, by: 'Follow-up drill' });
    return { ok: Boolean(q), qId: q?.id || '', state: ivState(), error: q ? '' : 'That answer could not be kept. Try again.' };
  });

  ipcMain.handle('update:check', () => updater.check());
  ipcMain.handle('update:state', () => updater.getState());
  ipcMain.handle('update:install', () => updater.installNow());
  ipcMain.handle('ai:catalog', () => ({ catalog: liveCatalog(), version: require('../../package.json').version }));
  ipcMain.handle('ai:refreshModels', async () => { await refreshModels(); return liveCatalog(); });
  ipcMain.handle('arena:run', async (_e, question, models) => {
    if (care.inTrouble(question)) { send(panel, 'status', { care: care.HELP }); return { ok: false, error: care.HELP }; }
    const keys = aiKeys(); const notes = await library.searchAsync(question, {}, { timeoutMs: 1500 });
    const transcript = `THEM: ${question}`; const sources = sourcesFor(notes, transcript);
    await Promise.all(models.map(async (model) => {
      const p = providers.providerOf(model);
      if (!keys[p]) { send(panel, 'arena', { model, error: p === 'codex' ? 'Codex is not ready. Check it in Settings.' : `No ${providers.CATALOG[p].name} key yet. Add it in Settings.` }); return; }
      const t0 = Date.now(); let first = 0; let usd = 0; let last = null;
      // If this model is retired or busy, quietly try the next one from the same company.
      const tries = [model, ...liveCatalog()[p].models.filter((m) => m !== model)].slice(0, 3);
      for (const m of tries) {
        try {
          const out = await claude.answerWith({ keys, settings: aiSettings({ live: true }), model: m, transcript, notes, onCost: (c) => { usd = c; },
            onText: (t) => { if (!first) first = Date.now() - t0; send(panel, 'arena', { model, text: t }); } });
          send(panel, 'arena', { model, asked: model, done: true, firstMs: first, totalMs: Date.now() - t0, usd, used: m, unchecked: claude.uncheckedNumbers(out, sources) });
          return;
        } catch (e) {
          last = e;
          if (first || !/404|not_found|no longer available|does not exist|model_not_found|503|529|high demand|UNAVAILABLE|overloaded|empty answer/i.test(String(e.message))) break;
        }
      }
      send(panel, 'arena', { model, error: claude.friendlyError(last) });
    }));
    return { ok: true };
  });
  // You picked a winner. Keep score, and offer it for live answers.
  ipcMain.handle('arena:pick', (_e, model) => {
    const wins = { ...(settings.arenaWins || {}) }; wins[model] = (wins[model] || 0) + 1;
    settings = store.saveSettings({ arenaWins: wins }); both('settings', settings); return settings;
  });
  ipcMain.handle('data:wipe', async () => {
    if (call) return { ok: false, error: 'End your call first.' };
    const r = await dialog.showMessageBox(panel, { type: 'warning', buttons: ['Cancel', 'Delete everything'], defaultId: 0, cancelId: 0, title: 'Delete all my data',
      message: 'Delete everything Kindprep saved on this laptop?', detail: 'Your interviews, answers, calls, facts, files, photos, settings and keys will be gone. This cannot be undone. Kindprep will restart.' + (cloud.signedIn ? '\n\nYour online copy in Google Drive stays. To delete it too, click Cancel, then use Delete my online copy first.' : '') });
    if (r.response !== 1) return { ok: false, canceled: true };
    await cloud.signOut().catch(() => {}); // the online copy stays: it is deleted with its own button
    await free.remove().catch(() => {});
    try { wipe.ask(app.getPath('userData')); } catch { return { ok: false, error: 'That did not work. Close Kindprep, open it and try again.' }; }
    app.relaunch(); app.exit(0); return { ok: true };
  });
  // ---------- Find my old work ----------
  const livePlace = () => app.getPath('userData');
  const okToRestore = new Set(); // only folders this window was shown can be brought back
  const keep = (l) => { for (const f of l) okToRestore.add(f.dir); return l; };
  ipcMain.handle('restore:find', async (_e, ifEmpty) => {
    if (ifEmpty && restore.used(await restore.look(livePlace()))) return [];
    const p = (n) => { try { return app.getPath(n); } catch { return ''; } };
    const w = restore.places({ documents: p('documents'), desktop: p('desktop'), downloads: p('downloads'), home: p('home'), appData: p('appData'), skipName: /^(?!.*beta)/i });
    return keep(await restore.find(w.list, { live: livePlace() }));
  });
  ipcMain.handle('restore:pick', async () => {
    const r = await dialog.showOpenDialog(panel, { title: 'Pick the folder with your old work', properties: ['openDirectory'] });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    return { found: keep(await restore.find([r.filePaths[0]], { live: livePlace(), deep: 4 })) };
  });
  ipcMain.handle('restore:use', (_e, dir) => {
    if (call) return { ok: false, error: 'End your call first.' };
    if (!okToRestore.has(dir)) return { ok: false, error: 'Pick the folder again.' };
    if (!flushSaved()) return { ok: false, error: 'Kindprep is still saving. Wait a few seconds, then try again.' };
    try { restore.ask(livePlace(), dir); } catch { return { ok: false, error: 'That did not work. Close Kindprep, open it and try again.' }; }
    app.relaunch(); app.exit(0); return { ok: true };
  });
  // ---------- Save my work online (Google Drive), only after signing in ----------
  const cloudTry = async (fn) => { try { return { ok: true, ...(await fn()) }; } catch (e) { return { ok: false, error: e.kind ? e.message : 'That did not work. Try again.' }; } };
  ipcMain.handle('cloud:state', () => cloud.state());
  ipcMain.handle('cloud:signin', () => cloudTry(async () => {
    await cloud.signIn(); if (panel && !panel.isDestroyed()) { if (panel.isMinimized()) panel.restore(); panel.focus(); }
    if (!restore.used(await restore.look(livePlace()))) return { empty: true };
    cloud.save({ byHand: true }).catch(() => {}); return {};
  }));
  ipcMain.handle('cloud:cancel', () => { cloud.cancel?.(); });
  ipcMain.handle('cloud:save', () => cloud.save({ byHand: true }));
  ipcMain.handle('cloud:copies', () => cloudTry(async () => ({ list: await cloud.copies() })));
  ipcMain.handle('cloud:use', async (_e, id) => {
    if (call) return { ok: false, error: 'End your call first.' };
    const r = await cloudTry(async () => ({ dir: await cloud.fetchCopy(String(id)) })); if (!r.ok) return r;
    if (call) return { ok: false, error: 'End your call first.' };
    if (!flushSaved()) return { ok: false, error: 'Kindprep is still saving. Wait a few seconds, then try again.' };
    try { restore.ask(livePlace(), r.dir); } catch { return { ok: false, error: 'That did not work. Close Kindprep, open it and try again.' }; }
    app.relaunch(); app.exit(0); return { ok: true };
  });
  ipcMain.handle('cloud:signout', () => cloud.signOut());
  ipcMain.handle('cloud:delete', () => cloud.deleteCopy());
  ipcMain.handle('restore:result', () => restore.result(livePlace()));
  ipcMain.handle('spending:summary', () => spending.summary());
  // Call reports: every saved call, newest first, and one call in full.
  const callsDir = () => path.join(app.getPath('userData'), 'calls');
  const readCall = (id) => { const f = path.join(callsDir(), path.basename(String(id || ''))); return { f, r: JSON.parse(fs.readFileSync(f, 'utf8')) }; };
  // Before you join (add-on): the interview picked for this call, or one starting within about 2 hours.
  // Company, round, who you meet, tips from your last call for it, your top 3 stories and 2 questions to ask.
  ipcMain.handle('iv:brief', () => {
    if (!interviews) return null;
    const open = (x) => x && !['rejected', 'offer', 'done'].includes(x.status);
    const now = Date.now();
    let iv = interviews.get(interviews.liveId());
    if (iv && !open(iv)) return null; // practicing with a finished interview: there is nothing to join
    let soon = false;
    if (!open(iv)) {
      iv = interviews.data.interviews.filter((x) => open(x) && x.when).map((x) => ({ x, t: +new Date(x.when) }))
        .filter(({ t }) => t - now < 2 * 3600e3 && now - t < 3600e3).sort((a, b) => a.t - b.t)[0]?.x;
      soon = Boolean(iv);
    }
    if (!iv) return null;
    let tips = [];
    try {
      const files = fs.readdirSync(callsDir()).filter((f) => f.endsWith('.json')).sort().reverse();
      for (const f of files.slice(0, 200)) {
        let r; try { r = JSON.parse(fs.readFileSync(path.join(callsDir(), f), 'utf8')); } catch { continue; }
        if (r && r.ivId === iv.id && r.analysis?.improve?.length) { tips = r.analysis.improve.slice(0, 3); break; }
      }
    } catch { /* no calls yet */ }
    const st = interviews.data.stories || [];
    const stories = [...st.filter((x) => x.kept), ...st.filter((x) => !x.kept)].slice(0, 3).map((x) => ({ title: x.title, number: x.number || '' }));
    return { id: iv.id, company: iv.company, stage: STAGES[iv.stage] || iv.stage, interviewer: iv.interviewer || '', when: iv.when || '', soon,
      tips, stories, askThem: (iv.askThem || []).slice(0, 2).map((x) => x.text) };
  });
  // Every readable call, for working out how each interview went (see results.js).
  const allCalls = () => {
    let names = []; try { names = fs.readdirSync(callsDir()).filter((f) => f.endsWith('.json')); } catch { return []; }
    return names.map((f) => { try { const r = JSON.parse(fs.readFileSync(path.join(callsDir(), f), 'utf8')); return r && typeof r === 'object' ? { ...r, id: f } : null; } catch { return null; } }).filter(Boolean);
  };
  const resultsNow = () => results.callResults(interviews.data.interviews, allCalls());
  const outcomes = createOutcomes({ interviews, stages: STAGES, calls: allCalls,
    write: (id, change) => { try { const { f, r } = readCall(id); change(r); fs.writeFileSync(f, JSON.stringify(r, null, 2)); } catch { /* a damaged call file is left alone */ } } });
  ipcMain.handle('calls:past', () => results.pastInterviews(interviews.data.interviews, allCalls()));
  ipcMain.handle('calls:list', () => {
    let names = []; try { names = fs.readdirSync(callsDir()).filter((f) => f.endsWith('.json')); } catch { return []; }
    const res = resultsNow();
    return names.sort().reverse().slice(0, 300).map((f) => {
      try {
        const r = JSON.parse(fs.readFileSync(path.join(callsDir(), f), 'utf8'));
        return { id: f, startedAt: r.startedAt, mode: r.mode || '', title: autoTitle(r), named: Boolean(r.title), summary: summaryLine(r.report), outcome: res.get(f)?.outcome || '', kind: callKind(r),
          hasReport: Boolean(r.report), words: String(r.transcript || '').split(/\s+/).filter(Boolean).length };
      } catch { // a damaged file still shows, so a call never disappears without a word
        const t = (f.match(/^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)/) || []); return { id: f, startedAt: t[1] ? `${t[1]}T${t[2]}:${t[3]}:00Z` : new Date(0).toISOString(), title: 'Damaged call file', broken: true, summary: 'This file could not be read.', words: 0 };
      }
    }).filter(Boolean);
  });
  ipcMain.handle('calls:get', (_e, id) => {
    try { const { f, r } = readCall(id); return { id: path.basename(f), startedAt: r.startedAt, mode: r.mode, title: autoTitle(r), report: r.report || '', transcript: r.transcript || '', speakers: r.speakers || null, analysis: r.analysis || null, outcome: resultsNow().get(path.basename(f))?.outcome || '', ivId: resultsNow().get(path.basename(f))?.ivId || r.ivId || '', kind: callKind(r), stats: r.stats || null, file: f }; } catch { return null; }
  });
  // How did it go? Marks the call, moves the interview to its next round (or closes it), and updates what the AI
  // learned across all your interviews: what worked in ones that moved on, and what to avoid from ones that didn't.
  ipcMain.handle('calls:outcome', (_e, id, outcome, stage) => {
    if (!['next', 'rejected', 'offer', ''].includes(outcome)) return { ok: false, error: 'Unknown choice.' };
    let key; try { key = path.basename(readCall(id).f); } catch { return { ok: false, error: 'This call file could not be read.' }; }
    const done = outcomes.markCall(key, outcome, stage); if (!done.ok) return done;
    settings = store.saveSettings({ interviewLessons: lessonsFromCalls() }); both('settings', settings);
    return { ok: true, outcome: resultsNow().get(key)?.outcome || '', state: ivState(), lessons: settings.interviewLessons };
  });
  // Real interview or Practice: set by itself when the call starts, and you can change it.
  ipcMain.handle('calls:tag', (_e, id, kind) => {
    if (!['real', 'practice'].includes(kind)) return { ok: false, error: 'Unknown tag.' };
    try { const { f, r } = readCall(id); r.kind = kind; fs.writeFileSync(f, JSON.stringify(r, null, 2)); return { ok: true }; } catch { return { ok: false, error: 'This call file could not be read.' }; }
  });
  // Deletes one call: its transcript, report and coaching. Only a .json file inside the calls folder.
  ipcMain.handle('calls:delete', (_e, id) => {
    const name = path.basename(String(id || '')); if (!/^[^\\/:]+\.json$/.test(name)) return { ok: false, error: 'Unknown call.' };
    try { fs.unlinkSync(path.join(callsDir(), name)); return { ok: true }; } catch (e) { return e.code === 'ENOENT' ? { ok: true } : { ok: false, error: 'This call could not be deleted. Close any app that has it open and try again.' }; }
  });
  ipcMain.handle('calls:tally', () => {
    const t = { next: 0, rejected: 0, offer: 0 };
    for (const f of (() => { try { return fs.readdirSync(callsDir()).filter((x) => x.endsWith('.json')); } catch { return []; } })()) {
      try { const o = JSON.parse(fs.readFileSync(path.join(callsDir(), f), 'utf8')).outcome; if (t[o] !== undefined) t[o]++; } catch { /* skip */ }
    }
    return t;
  });
  ipcMain.handle('calls:analyze', wrap(async (_e, id) => analyzeCall(readCall(id).f)));
  // The report failed when the call ended (the AI was busy): write it again from the saved transcript.
  ipcMain.handle('calls:report', wrap(async (_e, id) => {
    const { f, r } = readCall(id);
    const text = await writeReport({ transcript: r.transcript, stats: r.stats || {} }).catch((e) => { throw Object.assign(new Error(claude.friendlyError(e)), { plain: true }); });
    fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), report: text }, null, 2)); return { report: text };
  }));
  // A call report and its transcript as a PDF.
  ipcMain.handle('calls:pdf', wrap(async (_e, id) => {
    const { r } = readCall(id); const title = autoTitle(r);
    const out = await dialog.showSaveDialog(panel, { title: 'Save this call report', defaultPath: path.join(app.getPath('documents'), `${title.replace(/[\\/:*?"<>|]/g, '').slice(0, 60)} call report.pdf`), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (out.canceled || !out.filePath) return { canceled: true };
    const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
    try {
      await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(callHtml(r, title, turns))}`);
      fs.writeFileSync(out.filePath, await win.webContents.printToPDF({ pageSize: 'Letter', printBackground: true, margins: { marginType: 'default' }, generateTaggedPDF: true, generateDocumentOutline: true }));
    } finally { win.destroy(); }
    shell.openPath(out.filePath);
    return { file: out.filePath };
  }));
  // Rename a call (empty name = back to the automatic one). Only the name changes; the transcript stays as it was.
  ipcMain.handle('calls:rename', (_e, id, title) => {
    try { const { f, r } = readCall(id); r.title = String(title || '').trim().slice(0, 120); fs.writeFileSync(f, JSON.stringify(r, null, 2)); return { ok: true }; } catch (e) { return { ok: false, error: e.message }; }
  });
  // Who said what: when both voices came through the mic, every line says ME. A free AI guesses each line's speaker.
  // The guess is saved next to the transcript (the original lines are never changed).
  ipcMain.handle('calls:speakers', wrap(async (_e, id) => {
    const { f, r } = readCall(id);
    const lines = turns(r.transcript);
    if (!lines.length) throw new Error('This call has no transcript.');
    const { keys, models, geminiKind } = prepModels(); if (!models.length) throw new Error('Add an AI key in Settings first (Groq and Gemini are free).');
    const user = `This is a speech-to-text transcript of a ${r.mode === 'interview-practice' ? 'job interview' : 'call'} between ME (the user) and THEM (the other person). The speaker labels may be wrong, because both voices went through one mic.
For each numbered line, say who most likely said it: ME or THEM. Questions and prompts are usually THEM; answers about ME's own background are ME.
${lines.map((l, i) => `${i + 1}. ${l.text}`).join('\n')}
Return JSON only: {"speakers":["ME","THEM", ...]} with exactly ${lines.length} items.`;
    // Long calls go in parts of 250 lines, so every line gets a guess.
    const all = []; let used = '';
    for (let i = 0; i < lines.length; i += 250) {
      const part = lines.slice(i, i + 250); let got = null; let last = null;
      const ask = user.replace(/\n(\d+\. [\s\S]*)Return JSON only/, () => `\n${part.map((l, j) => `${j + 1}. ${l.text}`).join('\n')}\nReturn JSON only`).replace(/exactly \d+ items/, () => `exactly ${part.length} items`); // a function, so "$1,000" stays as typed
      for (const model of models) {
        try {
          const out = await providers.stream({ model, keys, geminiKind, system: 'You label speakers in transcripts. Reply with JSON only.', user: ask, maxTokens: 2500, timeoutMs: 90000 });
          const sp = (interviewAI.parseJson(out.text).speakers || []).map((x) => (/them/i.test(x) ? 'THEM' : 'ME'));
          // A count that is a little off: pad or trim, so one slip doesn't throw the whole guess away
          if (Math.abs(sp.length - part.length) > Math.max(3, part.length * 0.1)) throw new Error('The AI returned the wrong number of lines. Try again.');
          got = part.map((_, j) => sp[j] || sp[sp.length - 1] || 'ME'); used = model; break;
        } catch (e) { last = e; }
      }
      if (!got) throw last || new Error('No AI could read this transcript.');
      all.push(...got);
    }
    const cur = JSON.parse(fs.readFileSync(f, 'utf8')); cur.speakers = all; fs.writeFileSync(f, JSON.stringify(cur, null, 2));
    return { speakers: all, model: writerName(used) };
  }));
  // Ask your calls (Call reports): search her saved calls (in the library helper), then send only the best few snippets
  // to a free AI first, and answer with links to the calls and the spot in each one.
  ipcMain.handle('calls:ask', wrap(async (_e, question) => {
    const q = String(question || '').replace(/\s+/g, ' ').trim().slice(0, 500);
    if (!q) throw new Error('Type a question about your calls first.');
    care.check(q);
    if (call) throw new Error('Ask your calls after this call ends, so the live answers stay fast.');
    const t0 = Date.now();
    const hits = await library.searchCallsAsync(callsDir(), q, { limit: 6 });
    perf.log('calls.ask', { ms: Date.now() - t0, hits: hits.length });
    if (!hits.length) return { answer: '', hits: [], noMatch: true };
    let models = []; let keys = {}; let geminiKind = settings.geminiKind;
    try { ({ keys, models, geminiKind } = prepModels()); } catch { models = []; }
    if (!models.length) return { answer: '', hits, noKey: true };
    const snip = hits.map((h, i) => `[${i + 1}] ${h.title} (${String(h.startedAt).slice(0, 10)})\n${h.text}`).join('\n\n');
    const user = `ME asks about ME's own past calls (interviews and practice). Below are the only parts of ME's saved call transcripts that matched.
"You" is ME, "Them" is the other person.

${snip}

ME'S QUESTION: ${q}

Answer in 1 to 4 short, plain sentences, using only these snippets. Put the snippet number in brackets after each fact, like [1].
If the snippets don't answer the question, say so plainly and say what they do mention. Never make anything up. No markdown.`;
    let last = null;
    for (const model of models) {
      try {
        const t1 = Date.now();
        const out = await providers.stream({ model, keys, geminiKind, system: 'You answer questions about the user\'s own saved call transcripts. Be short, plain and exact.', user, maxTokens: 350, timeoutMs: 30000 });
        perf.log('calls.ask.ai', { ms: Date.now() - t1, snippets: hits.length });
        return { answer: String(out.text || '').trim(), hits, model: writerName(model) };
      } catch (e) { last = e; }
    }
    return { answer: '', hits, aiError: claude.friendlyError(last) };
  }));
  // Check my setup (Live call page and the Start call picker): Deepgram, the AI key, the answer key and the captions,
  // in about 3 seconds. The mic and their audio are checked in the window (panel.js). Timings go to perf.log.
  ipcMain.handle('preflight:run', async () => {
    if (call) return { ok: false, error: 'End the call first, then check your setup.' };
    return { ok: true, items: await preflight() };
  });
  ipcMain.handle('knowledge:list', () => filesList());
  ipcMain.handle('knowledge:add', async () => {
    const r = await dialog.showOpenDialog(panel, { properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Documents and KiCad files', extensions: ['pdf', 'txt', 'md', 'csv', 'json', 'kicad_pcb', 'kicad_sch'] }] });
    const skipped = r.canceled ? [] : store.addKnowledge(r.filePaths);
    await readMyFiles();
    return { files: filesList(), skipped };
  });
  // Your own page photos. Copied into %APPDATA%\Kindprep Beta\photos, so they stay on this laptop only.
  const PHOTO_SLOTS = ['home', 'practice', 'live', 'questions', 'stories', 'learned', 'facts', 'settings', 'background', 'celebrate', 'cheer1', 'cheer2', 'cheer3'];
  const MOVING = (slot) => slot === 'celebrate' || /^cheer/.test(slot); // GIFs allowed
  const photoDir = () => path.join(app.getPath('userData'), 'photos');
  // The celebration slot also takes a GIF or a short video (your own congratulations animation).
  const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.mp4': 'video/mp4', '.webm': 'video/webm' };
  ipcMain.handle('photo:pick', async (_e, slot) => {
    if (!PHOTO_SLOTS.includes(slot)) return { ok: false };
    const exts = slot === 'celebrate' ? ['gif', 'mp4', 'webm', 'png', 'jpg', 'jpeg', 'webp'] : MOVING(slot) ? ['png', 'gif', 'webp', 'jpg', 'jpeg'] : ['jpg', 'jpeg', 'png', 'webp'];
    const title = slot === 'celebrate' ? 'Pick your celebration GIF or video' : MOVING(slot) ? 'Pick your cheerleader (a PNG with a see-through background looks best)' : 'Pick a photo';
    const r = await dialog.showOpenDialog(panel, { title, properties: ['openFile'], filters: [{ name: MOVING(slot) ? 'GIF or picture' : 'Photos', extensions: exts }] });
    if (r.canceled || !r.filePaths[0]) return { ok: false };
    const ext = path.extname(r.filePaths[0]).toLowerCase(); if (!MIME[ext] || !exts.includes(ext.slice(1))) return { ok: false, error: MOVING(slot) ? 'Pick a PNG, GIF, WEBP or JPG.' : 'Pick a JPG, PNG or WEBP photo.' };
    if (fs.statSync(r.filePaths[0]).size > 40 * 1024 * 1024) return { ok: false, error: 'That file is over 40 MB. Try a shorter clip.' };
    usePhoto(slot, fs.readFileSync(r.filePaths[0]), ext);
    return { ok: true };
  });
  // Saves the new picture first, then takes the old one away.
  const usePhoto = (slot, bytes, ext) => {
    fs.mkdirSync(photoDir(), { recursive: true });
    const name = `${slot}-${Date.now().toString(36)}${ext}`;
    fs.writeFileSync(path.join(photoDir(), name), bytes);
    const old = (settings.photos || {})[slot]; if (old) try { fs.unlinkSync(path.join(photoDir(), path.basename(old))); } catch { /* already gone */ }
    settings = store.saveSettings({ photos: { ...(settings.photos || {}), [slot]: name } }); both('settings', settings);
  };
  ipcMain.handle('photo:paste', async (_e, slot) => {
    if (!PHOTO_SLOTS.includes(slot)) return { ok: false };
    try {
      const { buf, mime } = await copiedPicture();
      if (!buf) return { ok: false, error: 'There is no picture to paste. Right-click the picture and pick Copy image (not Copy link), then click Paste.' };
      if (buf.length < 50 || buf.length > 40 * 1024 * 1024) return { ok: false, error: 'That picture is too big or did not copy fully. Try another one.' };
      usePhoto(slot, buf, { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif' }[mime]);
      return { ok: true };
    } catch (e) { console.warn('Paste photo failed', e); return { ok: false, error: 'Kindprep could not paste that picture. Save it to your laptop, then click Choose a file.' }; }
  });
  ipcMain.handle('photo:get', (_e, slot) => {
    const name = (settings.photos || {})[slot]; if (!name) return null;
    try { const file = path.join(photoDir(), path.basename(name)); return { mime: MIME[path.extname(file).toLowerCase()] || 'image/jpeg', bytes: fs.readFileSync(file) }; } catch { return null; }
  });
  ipcMain.handle('photo:clear', (_e, slot) => {
    const name = (settings.photos || {})[slot];
    if (name) try { fs.unlinkSync(path.join(photoDir(), path.basename(name))); } catch { /* already gone */ }
    const photos = { ...(settings.photos || {}) }; delete photos[slot];
    settings = store.saveSettings({ photos }); both('settings', settings); return { ok: true };
  });
  // ---------- attachments: files and screenshots on a notes box (shown as chips) ----------
  const readShot = async (bytes, mime) => (await providers.readImage({ keys: aiKeys(), geminiKind: settings.geminiKind, bytes, mime })).text;
  const okBox = (box) => /^(facts|background|resume|posting:[\w-]+)$/.test(String(box));
  ipcMain.handle('attach:list', (_e, box) => (okBox(box) ? attachments.list(box) : []));
  ipcMain.handle('attach:add', async (_e, box, file) => {
    if (!okBox(box)) return { ok: false, error: 'Unknown box.' };
    try { return { ok: true, list: await attachments.add(box, file, readShot) }; } catch (e) { return { ok: false, error: claude.friendlyError(e) }; }
  });
  ipcMain.handle('attach:pick', async (_e, box) => {
    if (!okBox(box)) return { ok: false, error: 'Unknown box.' };
    const r = await dialog.showOpenDialog(panel, { title: 'Attach files', properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'PDF, pictures, KiCad and text', extensions: ATTACH_EXT }] });
    if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
    let list = attachments.list(box);
    try { for (const f of r.filePaths.slice(0, 10)) list = await attachments.add(box, { name: path.basename(f), bytes: fs.readFileSync(f) }, readShot); }
    catch (e) { return { ok: false, error: claude.friendlyError(e), list: attachments.list(box) }; }
    return { ok: true, list };
  });
  ipcMain.handle('attach:remove', (_e, id) => attachments.remove(id));
  ipcMain.handle('attach:bytes', (_e, id) => attachments.bytes(id));
  // Screenshot to text: pick image files (or paste one), and an AI copies the text out of it.
  ipcMain.handle('image:pickText', async () => {
    const r = await dialog.showOpenDialog(panel, { title: 'Pick screenshots', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] });
    if (r.canceled || !r.filePaths.length) return { ok: false, canceled: true };
    const parts = []; let model = '';
    try {
      for (const f of r.filePaths.slice(0, 6)) {
        const ext = path.extname(f).toLowerCase().replace('.', '').replace('jpg', 'jpeg');
        const out = await providers.readImage({ keys: aiKeys(), geminiKind: settings.geminiKind, bytes: fs.readFileSync(f), mime: `image/${ext}` });
        parts.push(out.text); model = out.model;
      }
    } catch (e) { return { ok: false, error: claude.friendlyError(e) }; }
    return { ok: true, text: parts.join('\n\n'), model };
  });
  ipcMain.handle('image:text', async (_e, bytes, mime) => {
    try { const out = await providers.readImage({ keys: aiKeys(), geminiKind: settings.geminiKind, bytes, mime }); return { ok: true, ...out }; }
    catch (e) { return { ok: false, error: claude.friendlyError(e) }; }
  });
  ipcMain.handle('knowledge:remove', async (_e, name) => { store.removeKnowledge(name); await readMyFiles(); return filesList(); });
  // Free local speech model
  ipcMain.handle('model:status', () => ({ ready: localstt.modelReady(modelsRoot()), sizeMB: localstt.MODEL.sizeMB }));
  ipcMain.handle('model:download', async () => {
    try { await localstt.downloadModel(modelsRoot(), (p) => send(panel, 'status', { model: p })); return { ok: true }; }
    catch (e) { return { ok: false, error: e.message }; }
  });
  // Library and prep packs
  ipcMain.handle('lib:catalog', () => library.catalogAsync()); // from the helper, so a big library isn't read here at start
  // kind 'files': pick one or more .zip or .json files. kind 'folder': pick an unzipped export folder.
  ipcMain.handle('lib:importExport', async (_e, kind = 'files') => {
    const r = kind === 'folder'
      ? await dialog.showOpenDialog(panel, { title: 'Pick the folder you unzipped', properties: ['openDirectory'] })
      : await dialog.showOpenDialog(panel, { title: 'Pick your Claude export files (you can pick several)', properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Claude export', extensions: ['zip', 'json'] }] });
    if (r.canceled) return { canceled: true };
    try { return { ok: true, ...library.importClaudeExport(r.filePaths) }; } catch (e) { return { ok: false, error: e.message }; }
  });
  ipcMain.handle('lib:addFolder', async (_e, kind) => {
    if (kind === 'claude-code') {
      const p = library.claudeCodeFolder();
      if (!fs.existsSync(p)) return { ok: false, error: `No Claude Code folder at ${p}` };
      library.addFolder(p, 'claude-code'); return { ok: true };
    }
    const r = await dialog.showOpenDialog(panel, { title: 'Pick a folder of notes', properties: ['openDirectory'] });
    if (r.canceled) return { canceled: true };
    library.addFolder(r.filePaths[0]); return { ok: true };
  });
  ipcMain.handle('lib:removeFolder', (_e, p) => { library.removeFolder(p); return library.catalog(); });
  ipcMain.handle('lib:savePack', (_e, pack) => { library.savePack(pack); return library.catalog(); });
  ipcMain.handle('lib:deletePack', (_e, id) => { library.deletePack(id); return library.catalog(); });
  ipcMain.handle('lib:setActive', (_e, id) => { library.setActive(id); return library.catalog(); });
  ipcMain.handle('lib:test', async (_e, q) => { const t0 = Date.now(); const hits = await library.searchAsync(q, {}, { timeoutMs: 5000 }); return { hits, ms: Date.now() - t0, pieces: library.count }; });
  ipcMain.handle('call:start', () => startCall());
  ipcMain.handle('call:stop', () => stopCall());
  ipcMain.on('audio', (_e, speaker, buf) => {
    const pcm = Buffer.from(buf);
    if (voice && speaker === 'me') voice.stream.write(pcm);
    else if (call?.streams[speaker]) { if (speaker === 'me') call.micAt = Date.now(); call.streams[speaker].write(pcm); }
  });

  // ---------- My voice: record a sample answer out loud ----------
  ipcMain.handle('voice:start', () => {
    if (call) return { ok: false, error: 'End the call before recording a sample.' };
    if (voice) { voice.stream.close(); voice = null; } // a second click before the first finished
    const dgKey = keyFor('deepgram');
    const useLocal = settings.sttEngine === 'local' || !dgKey; // follow your Settings choice
    if (useLocal && !localstt.modelReady(modelsRoot())) return { ok: false, error: dgKey ? 'Download the free speech model in Settings first, or switch speech-to-text to Deepgram.' : 'Kindprep can\'t hear you yet. Get the free speech-to-text in Settings, Calls and audio.' };
    const finals = []; let live = '';
    const onSegment = (seg) => {
      if (!seg.text) return;
      if (seg.isFinal) { finals.push(seg.text); live = ''; } else live = seg.text;
      send(panel, 'voice', { text: [...finals, live].join(' ').trim() });
    };
    // Speech-to-text problems (no credit, rejected key, no internet) show on screen instead of failing silently.
    const opened = Date.now(); let readyLogged = false;
    const opts = { speaker: 'me', onSegment, onStatus: (_sp, status) => {
      if (!readyLogged && /^connected/.test(status)) { readyLogged = true; perf.log('stt.ready', { speaker: 'voice', engine: useLocal ? 'local' : 'deepgram', ms: Date.now() - opened }); }
      if (/^error/.test(status)) send(panel, 'voice', { error: status.replace(/^error:\s*/, '') });
    } };
    try {
      const stream = useLocal ? new localstt.LocalStream({ root: modelsRoot(), ...opts }) : new DeepgramStream({ apiKey: dgKey, keyterms: keyterms(), ...opts });
      voice = { stream, paid: !useLocal && !free.isPass(dgKey), text: () => [...finals, live].join(' ').trim() };
    } catch (e) { return { ok: false, error: `Speech-to-text could not start: ${e.message}` }; }
    return { ok: true };
  });
  ipcMain.handle('voice:stop', async () => {
    if (!voice) return { text: '' };
    const v = voice; voice = null; freeEnded = Date.now(); setTimeout(freeLeft, 1500);
    if (v.paid) spending.record('deepgram', (v.stream.seconds || 0) / 60 * costPerMinute); // practice counts too
    v.stream.close(); // asks Deepgram to send its last words now
    await new Promise((r) => setTimeout(r, 900)); // let the last words arrive
    return { text: v.text() };
  });

  // ---------- My facts: draft a fact sheet from your library ----------
  ipcMain.handle('facts:draft', async () => {
    const apiKey = keyFor('anthropic'); const ai = apiKey ? null : anyAi();
    if (!apiKey && !ai.models.length) return { ok: false, error: 'Add an AI key in Settings first. Groq is free to start.' };
    let budget = 300000; const sources = [];
    for (const d of library.docsForPack()) {
      if (budget <= 0) break;
      const t = d.text.slice(0, Math.min(20000, budget)); budget -= t.length;
      sources.push({ title: d.title, text: t });
    }
    const docs = store.knowledgeBlocks(); const fileTexts = [];
    if (settings.resumeText) fileTexts.push({ title: 'Resume', text: settings.resumeText.slice(0, 20000) });
    if (!apiKey) for (const d of docs) try { fileTexts.push({ title: d.title, text: (d.source.type === 'text' ? d.source.data : await fileText(d.title, Buffer.from(d.source.data, 'base64')) || '').slice(0, 20000) }); } catch { /* skip a file that can't be read */ }
    if (apiKey && settings.resumeText) sources.unshift(fileTexts[0]);
    if (!sources.length && !docs.length && !fileTexts.length) return { ok: false, error: 'Import your Claude chats or add files first, so there is something to read.' };
    try { return { ok: true, text: await claude.draftFactSheet({ apiKey, settings, sources, docs, ai, fileTexts }) }; }
    catch (e) { return { ok: false, error: claude.friendlyError(e) }; }
  });
  ipcMain.on('trigger', () => askAnswer('button'));
  ipcMain.on('expand', () => askAnswer('expand'));
  ipcMain.on('answerLine', (_e, text) => { if (String(text || '').trim()) askAnswer('line', String(text)); }); // 1.0.10: click a transcript line
  ipcMain.on('nextMatch', () => nextMatch());
  ipcMain.on('regen', () => regenAnswer());
  ipcMain.on('shorter', () => askAnswer('shorter'));
  // A link you clicked in a text box opens in your browser (web links only).
  ipcMain.on('link:open', (_e, url) => { try { if (['ms-settings:privacy-microphone', 'ms-settings:sound'].includes(url)) { shell.openExternal(url); return; } const u = new URL(String(url)); if (u.protocol === 'https:' || u.protocol === 'http:') shell.openExternal(u.href); } catch { /* not a link */ } });
  // Recap: show what they just asked, from the transcript (no AI, instant).
  ipcMain.on('recap', () => {
    if (!call) { both('answer', { state: 'error', text: 'Start a call first.' }); return; }
    call.flushing = true; try { call.turns.flush('them'); } finally { call.flushing = false; }
    const all = call.turns.transcript || [];
    const last = [...all].reverse().find((t) => t.speaker === 'them') || [...all].reverse().find((t) => /\?\s*$/.test(t.text)) || all[all.length - 1];
    ov?.showCaptions();
    both('answer', { state: 'start', source: 'recap', heard: last?.text || '' });
    both('answer', { state: 'body', text: last ? `They asked: ${last.text}` : 'Nothing heard yet.' });
    both('answer', { state: 'done', firstMs: 0, totalMs: 0, unchecked: [], partial: 'recap' });
  });
  // The captions and the button: drag (main follows the cursor only while the mouse is down), fit to what they show,
  // and the X. No mouse watching outside a drag.
  ipcMain.on('overlay:drag', (e, phase, kind) => {
    const win = ov?.which(e.sender); if (!win) return;
    if (phase === 'start') ov.startDrag(win, kind); else if (phase === 'end') ov.endDrag(win);
  });
  ipcMain.on('overlay:fit', (e, size) => { const win = ov?.which(e.sender); if (win) ov.fit(win, size); });
  ipcMain.on('overlay:dismiss', () => both('answer', { state: 'clear' }));
  // The X on the captions: clear and hide them. They come back with the next answer (Right Ctrl or the panel).
  ipcMain.on('overlay:hide', () => { both('answer', { state: 'clear' }); ov?.hideCaptions(); });
  // Timings from the windows (mic, system audio, first sound). Only step names and numbers are kept.
  ipcMain.on('perf:log', (_e, event, data) => { if (typeof event === 'string') perf.log(`ui.${event}`, data); });
  // Settings, Advanced, Help us fix it: a short report she can paste to us. No transcripts, keys or notes.
  const numbers = () => share.build({ version: require('../../package.json').version, interviews: interviews.data, calls: stats.readCalls(path.join(app.getPath('userData'), 'calls')), settings,
    keys: Object.fromEntries(['groq', 'anthropic', 'gemini', 'openai', 'deepgram'].map((k) => [k, store.hasKey(k)])), errors: perf.tail(400).filter((l) => / app\.error /.test(l)).length });
  // Numbers they let Kindprep share (collect.js). Nothing goes out unless they turned a group on, and never during a call.
  ipcMain.handle('data:state', () => { const list = numbers(); return { on: Boolean(collectConfig.posthogKey), news: /^https:\/\//.test(collectConfig.newsUrl) ? collectConfig.newsUrl : '', code: settings.dataId || '',
    choices: collect.clean(settings.shareData), lines: Object.fromEntries(Object.keys(collect.GROUPS).map((k) => [k, collect.allowed(list, { [k]: true })])) }; });
  ipcMain.handle('data:set', (_e, asked, choices) => {
    stopNumbers(); const shareData = collect.clean(choices); const patch = { shareData, dataAsked: String(asked || '').slice(0, 20) };
    if (collect.any(shareData) && !settings.dataId) patch.dataId = require('crypto').randomUUID();
    settings = store.saveSettings(patch); both('settings', settings); return true;
  });
  const sendNumbers = async () => {
    if (call || sending || !collectConfig.posthogKey || !settings.dataId || !collect.any(settings.shareData)) return;
    const list = collect.allowed(numbers(), settings.shareData); const next = collect.due(settings.dataSent, list); if (!next) return;
    settings = store.saveSettings({ dataSent: next }); const mine = sending = new AbortController(); let ok = false; // counted before it goes, so a lost reply never means an extra one
    try { ok = await collect.send({ config: collectConfig, id: settings.dataId, list, signal: mine.signal }); } catch { /* offline, or stopped */ }
    if (sending === mine) sending = null; if (!ok) settings = store.saveSettings({ dataSent: { ...next, last: '' } }); // tries again later
  };
  const every = Number(process.env.KP_DATA_MS) || 60000; setInterval(() => { sendNumbers().catch(() => {}); }, every).unref?.();
  // Share my stats: made here on a click, copied on a click, never sent.
  ipcMain.handle('share:stats', (_e, said, copy) => {
    const list = numbers();
    const t = share.text(list, said || {}); if (copy === true) clipboard.writeText(t); return t;
  });
  // ---------- free minutes ----------
  ipcMain.handle('free:state', (_e, look) => (look ? freeLeft() : free.state()));
  ipcMain.handle('free:redeem', async (_e, code) => {
    const r = await free.redeem(code); if (!r.ok) return r;
    // The best answers, and hearing that works right away. Someone who already has the laptop speech model or their own key keeps it.
    const patch = {}; if (!store.hasKey('anthropic')) Object.assign(patch, { aiPlan: 'best', smartModel: 'claude-sonnet-5-5', fastModel: 'claude-haiku-5-5' }); if (!localstt.modelReady(modelsRoot())) patch.sttEngine = 'deepgram';
    settings = store.saveSettings(patch); both('settings', settings); refreshModels().catch(() => {}); return r;
  });
  ipcMain.handle('free:remove', async () => { if (call || voice) return { ok: false, error: 'End the call first.' }; await free.remove(); return { ok: true }; });
  ipcMain.handle('diag:copy', () => { const text = diagnostics(); clipboard.writeText(text); return text; });
}

// Its own app id and its own folder, so it never touches another Kindprep app on the same laptop.
wipe.wipeIfAsked(app.getPath('appData')); // only after Delete all my data
app.setPath('userData', userDataDir(app.getPath('appData')));
restore.restoreIfAsked(app.getPath('userData')); // only after Find my old work, before any file is open

if (process.platform === 'win32') app.setAppUserModelId('com.kindprep.beta');

// Only one copy of the app. A second double-click shows the first window instead of a second overlay.
const firstCopy = app.requestSingleInstanceLock();
if (!firstCopy) app.quit();
app.on('second-instance', () => { if (panel && !panel.isDestroyed()) { if (panel.isMinimized()) panel.restore(); panel.focus(); } });

// The windows only show our own pages. A dropped file or a link can't load another page or open a window.
app.on('web-contents-created', (_e, wc) => {
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (e) => e.preventDefault());
});

process.on('uncaughtException', (e) => {
  try { perf.log('app.error', { at: String(e?.stack || e).split('\n').slice(0, 2).join(' ').replace(/[^\w .:()/-]/g, '').slice(0, 160) }); } catch { /* the log is not ready */ }
  if (!call) dialog.showErrorBox('Kindprep had a problem', `${e?.message || e}\n\nYour work is saved. If something looks wrong, close Kindprep and open it again.`);
});
app.whenReady().then(() => {
  if (!firstCopy) return;
  session.defaultSession.setSpellCheckerLanguages([]); session.defaultSession.setSpellCheckerEnabled(false); // no spelling list is fetched from Google
  try {
    settings = store.getSettings();
    library = new Library(path.join(app.getPath('userData'), 'library'));
    interviews = new Interviews(app.getPath('userData'));
    attachments = new Attachments(app.getPath('userData'));
    spending.init(app.getPath('userData'));
  } catch (e) {
    if (!e.unreadable) {
      dialog.showErrorBox('Kindprep could not start', `Something is wrong with a saved file. Your files were not deleted.\n\n${String(e.message || e).slice(0, 300)}\n\nPlease report this on the Kindprep Beta GitHub page.`);
      app.exit(1); return;
    }
    // Another program is holding a saved file. Stop here: starting empty could save over it.
    dialog.showErrorBox('Kindprep can\'t open your saved work yet', 'Another program is using the files, like antivirus or a backup app. Your work is safe. Wait a minute, then open Kindprep again.');
    app.exit(1); return;
  }
  setTimeout(() => { try { wipe.sweepPictures(app.getPath('userData')); } catch { /* next time */ } }, 20000);
  interviews.setFacts(settings.factSheet); // her project words fix misheard words in questions
  interviews.setWords(settings.myWords); // and so do My words
  readMyFiles().catch(() => {});
  app.on('before-quit', () => { spending.flush(); if (!flushSaved()) dialog.showErrorBox('Your last change was not saved', 'Another program is holding the file, like antivirus or a backup app. Your older work is safe.'); });
  onStuck(() => send(panel, 'status', { saveStuck: true }));
  { // Save my work online. The client ID is added when the installer is built. Without one, none of this shows.
    const { safeStorage } = require('electron'); const test = app.isPackaged ? '' : process.env.KINDPREP_GOOGLE_URL || '';
    cloud = new Cloud({ dir: app.getPath('userData'), app: require('../../package.json').name, config: test ? { clientId: 'test-client' } : require('./cloud-config.json'), base: test, busy: () => Boolean(call), openBrowser: (u) => shell.openExternal(u),
      onState: (s) => send(panel, 'status', { cloud: s }), seal: (t) => { if (!safeStorage.isEncryptionAvailable()) throw new Error('no encryption'); return safeStorage.encryptString(t).toString('base64'); },
      open: (t) => { try { return safeStorage.decryptString(Buffer.from(t, 'base64')); } catch { return ''; } } });
    cloud.start(); app.on('will-quit', () => cloud.stop());
  }
  setupLoopback();
  perf.init(app.getPath('userData'));
  perf.log('app.start', { version: require('../../package.json').version, displays: screen.getAllDisplays().length });
  app.on('will-quit', () => perf.flush());
  updater.startUpdater((state) => send(panel, 'status', { update: state }), { busy: () => Boolean(call), early: () => settings.earlyVersions }); setupIPC(); createWindows(); setupTriggers();
  // The library search lives in its own helper process: it loads the saved index (or builds it once) off the main process.
  library.startHelper({ log: perf.log, fork: () => require('electron').utilityProcess.fork(helperScript('library-host.js'), [], { serviceName: 'Kindprep library' }) });
  setTimeout(freeLeft, 1500); setInterval(() => { if (free.state().have && !free.state().done) freeLeft(); }, 5 * 60000).unref?.();
  setTimeout(() => refreshModels().catch(() => {}), 3000); // check which models your keys can use
  // Free speech-to-text: load the model in its helper process soon after start, so Start call and Record are instant.
  setTimeout(() => { if (settings.sttEngine === 'local' || !hasKeyFor('deepgram')) warmLocal(); }, 1500);
  setTimeout(() => cacheScreens(), 2000); // so their audio starts at once when a call starts
  setTimeout(() => perf.log('keys.hook', { mode: triggers.hookMode(), rightCtrl: Boolean(settings.triggerRightCtrl), mouse: Boolean(settings.triggerMouseButton) }), 4000);
  if (settings.useCodex) codex.status(codexFound()).catch(() => {}); // skips Codex in prep if it isn't signed in
});
app.on('will-quit', () => triggers.stop());
app.on('will-quit', () => { try { library?.stopHelper?.(); } catch { /* not started */ } });
