// Teleprompter captions over the call. This page is its own small window (the app sizes it to fit).
// Scroll modes:
//   voice  = follows where you are in the answer as you say it
//   auto   = moves at a steady pace you set (words per minute)
//   manual = only moves when you scroll
// Scrolling with the mouse wheel always takes over. It goes back to following after a few seconds,
// or right away when you click "paused".
const $ = (id) => document.getElementById(id);
const box = $('prompter'); const view = $('view'); const track = $('track'); const wrap = $('wrap');
const stateEl = $('state'); const timing = $('timing'); const nudge = $('nudge');

let S = null; let o = {};
let answer = ''; let spans = []; let pos = 0;
let headText = ''; let bodyText = ''; let tag = ''; // headline (fast model), script (smart model), label like "offline"
const follower = new window.Follow.Follower('');
let heardFinal = ''; let heardInterim = '';
let paused = false; let pauseTimer = null; let manualOffset = 0;
let autoTimer = null; let autoAcc = 0; let clearTimer = null; let nudgeTimer = null; let done = false;

const lineHeight = () => o.fontSize * 1.35;
const mode = () => o.scrollMode || 'voice';

// ---------- look ----------
function apply(settings) {
  S = settings; o = settings.overlay;
  const r = document.documentElement.style;
  r.setProperty('--text', o.color); r.setProperty('--size', `${o.fontSize}px`); r.setProperty('--lines', o.lines);
  r.setProperty('--bg', `rgba(0,0,0,${o.opacity})`); r.setProperty('--glide', `${o.glide}s`);
  box.classList.toggle('rules', o.showRules);
  box.style.width = `${o.width}px`; wrap.style.width = `${o.width}px`;
  showState(); layout(true);
}

// ---------- the window fits what it shows ----------
// The app keeps the window's top-left still and only changes its size, so the headline never moves.
let lastFit = '';
function fit() {
  const size = { width: Math.ceil(wrap.offsetWidth), height: Math.ceil(wrap.offsetHeight) };
  const key = `${size.width}x${size.height}`;
  if (key === lastFit) return;
  lastFit = key; window.rm.overlayFit(size);
}
new ResizeObserver(fit).observe(wrap);

// ---------- words and scrolling ----------
// The headline stays fixed once shown. The script only ever adds words below it, so your eyes never lose their place.
function render(hint = '') {
  answer = `${headText} ${bodyText}`.trim();
  track.innerHTML = ''; spans = [];
  const block = (cls, text) => {
    const div = document.createElement('div'); div.className = cls;
    if (cls === 'head' && tag) { const t = document.createElement('span'); t.className = 'tag'; t.textContent = tag; div.appendChild(t); }
    for (const w of text.split(/\s+/).filter(Boolean)) { const s = document.createElement('span'); s.textContent = w; div.append(s, ' '); spans.push(s); }
    track.appendChild(div);
  };
  if (headText) block('head', headText);
  if (bodyText) block('body', bodyText);
  if (hint) { const h = document.createElement('div'); h.className = 'hint'; h.textContent = hint; track.appendChild(h); }
  if (!answer && !hint) { const h = document.createElement('div'); h.className = 'hint placeholder'; h.textContent = 'Your answer shows here. Drag to move.'; track.appendChild(h); }
  follower.setScript(answer);
  box.classList.toggle('empty', !answer && !hint);
  highlight(); layout();
}
function setText(text, hint = '') { headText = text; bodyText = ''; tag = ''; render(hint); }

// Numbers that are not in your notes get a yellow wavy underline: double check before you say them.
function markUnchecked(list) {
  if (!list || !list.length) return;
  const want = list.map((n) => n.replace(/[^\d.]/g, ''));
  for (const s of spans) { const d = s.textContent.replace(/[^\d.]/g, '').replace(/\.$/, ''); if (d && want.includes(d)) s.classList.add('check'); }
}

function highlight() {
  spans.forEach((s, i) => { s.classList.toggle('read', i < pos); s.classList.toggle('now', i === pos); });
}

// Keep the word you are on near the top of the window (second line when 3+ lines show).
function layout(instant) {
  track.classList.toggle('instant', Boolean(instant));
  let y;
  if (paused) y = manualOffset;
  else {
    const cur = spans[Math.min(pos, spans.length - 1)];
    const row = o.lines >= 3 ? 1 : 0;
    y = cur ? Math.max(0, cur.offsetTop - 4 - row * lineHeight()) : 0;
    manualOffset = y;
  }
  track.style.transform = `translateY(${-y}px)`;
  if (instant) requestAnimationFrame(() => track.classList.remove('instant'));
}

function moveTo(next) {
  next = Math.max(0, Math.min(next, spans.length));
  if (next === pos) return;
  pos = next; highlight(); layout();
  if (done && pos >= spans.length) { clearTimeout(clearTimer); clearTimer = setTimeout(clear, 12000); }
}

function clear() { answer = ''; pos = 0; setText(''); $('heard').textContent = ''; showType(null); showMatch(null); timing.textContent = ''; stopAuto(); $('chips').hidden = true; }

// The question type tag ("Behavioral · use STAR"), on the same line as the match, set before the words come,
// so the headline below it never moves.
function showType(t) {
  const el = $('qType');
  if (!t || !t.label) { el.hidden = true; el.textContent = ''; } else { el.textContent = t.hint ? `${t.label} · ${t.hint}` : t.label; el.dataset.type = t.type || ''; el.hidden = false; }
  topOn();
}
const topOn = () => $('matchTop').classList.toggle('on', Boolean($('matchText').textContent || !$('chipNext').hidden || !$('qType').hidden));

// Which saved answer this is, on top: "ASP · Tell me about yourself · 92%", and the Next match chip
// (the next saved answer for the same question, then a fresh AI answer). Shown before the words, so they never move.
function showMatch(m) {
  const line = $('matchText'); const chip = $('chipNext');
  if (!m) { line.textContent = ''; chip.hidden = true; topOn(); return; }
  const of = m.total > 1 ? ` · ${m.n + 1} of ${m.total}` : '';
  line.textContent = m.screen ? 'Answer about your screen' : m.matched ? `${m.line || m.question}${of}` : m.viaNext ? 'New AI answer'
    : m.followUp && m.ready === 'kept' ? 'Follow-up · your kept answer' : m.followUp && m.ready ? 'Follow-up · ready' : m.followUp ? '' : m.total ? 'New AI answer · saved answers are close' : '';
  chip.hidden = !(m.matched || m.total || m.ready);
  chip.textContent = m.ready || (m.matched && m.n + 1 >= m.total) ? 'Fresh AI answer' : 'Next match'; // after the last saved answer: a fresh AI answer
  chip.title = chip.textContent === 'Fresh AI answer' ? 'Write a fresh AI answer to this question instead' : `Show ${m.matched ? 'the next' : 'a'} saved answer for this question`;
  topOn();
}
$('chipNext').addEventListener('click', (e) => { e.stopPropagation(); window.rm.nextMatch(); });

function showState() {
  stateEl.classList.toggle('paused', paused);
  if (!answer) { stateEl.textContent = ''; return; }
  stateEl.textContent = paused ? 'Paused · click to follow' : { voice: 'Following your voice', auto: `Auto ${o.wpm} wpm`, manual: 'Scroll to move' }[mode()];
}

// ---------- auto pace ----------
function startAuto() {
  stopAuto();
  if (mode() !== 'auto') return;
  autoTimer = setInterval(() => {
    if (paused) return;
    autoAcc += o.wpm / 600; // ticks every 100 ms
    if (autoAcc >= 1) { const n = Math.floor(autoAcc); autoAcc -= n; moveTo(pos + n); }
  }, 100);
}
function stopAuto() { clearInterval(autoTimer); autoTimer = null; autoAcc = 0; }

// ---------- you take over with the scroll wheel ----------
box.addEventListener('wheel', (e) => {
  if (!spans.length) return;
  e.preventDefault();
  paused = true; showState();
  const max = Math.max(0, track.scrollHeight - view.clientHeight);
  manualOffset = Math.max(0, Math.min(max, manualOffset + e.deltaY * 0.6));
  layout(true);
  clearTimeout(pauseTimer);
  if (mode() !== 'manual' && o.resumeAfter > 0) pauseTimer = setTimeout(resume, o.resumeAfter * 1000);
}, { passive: false });

function resume() { if (mode() === 'manual') return; paused = false; showState(); layout(); }
stateEl.addEventListener('click', resume);

// ---------- drag and resize ----------
// Mouse down tells the app to follow the cursor and move (or resize) this window until the mouse comes up.
// A press that doesn't move is a normal click: on a word, it jumps the prompter there.
let press = null;
function startPress(e, kind) {
  if (e.button !== 0) return;
  e.preventDefault();
  try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
  press = { kind, x: e.screenX, y: e.screenY, target: e.target, moved: false };
  box.classList.add('editing');
  window.rm.overlayDrag('start', kind);
}
function endPress(e) {
  if (!press) return;
  const p = press; press = null; box.classList.remove('editing');
  window.rm.overlayDrag('end');
  const moved = p.moved || (e && Math.abs(e.screenX - p.x) + Math.abs(e.screenY - p.y) > 3);
  if (!moved && p.kind === 'move') {
    const i = spans.indexOf(p.target);
    if (i >= 0) { paused = false; showState(); moveTo(follower.jump(i)); }
  }
}
for (const [el, kind] of [[$('grip'), 'move'], [view, 'move'], [$('heard'), 'move'], [$('matchText'), 'move'], [$('resize'), 'resize']]) {
  el.addEventListener('pointerdown', (e) => { e.stopPropagation(); startPress(e, kind); });
  el.addEventListener('pointermove', (e) => {
    if (!press) return;
    if (!(e.buttons & 1)) { endPress(e); return; } // the mouse came up somewhere we didn't hear about
    if (Math.abs(e.screenX - press.x) + Math.abs(e.screenY - press.y) > 3) press.moved = true;
  });
  el.addEventListener('pointerup', endPress);
  el.addEventListener('lostpointercapture', () => endPress());
}
addEventListener('blur', () => endPress());
// While you resize, the app sends the new width and number of lines.
window.rm.onOverlayLive((r) => {
  if (!o) return;
  if (r.width) { o.width = r.width; box.style.width = `${r.width}px`; wrap.style.width = `${r.width}px`; }
  if (r.lines) { o.lines = r.lines; document.documentElement.style.setProperty('--lines', r.lines); }
  layout(true);
});
view.addEventListener('dblclick', () => window.rm.dismiss());
// The X closes the captions until the next answer.
$('closeX').addEventListener('click', (e) => { e.stopPropagation(); window.rm.hideOverlay(); });
addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (!$('linesPop').hidden) { $('linesPop').hidden = true; $('chipLines').setAttribute('aria-expanded', 'false'); $('chipLines').focus(); return; } window.rm.hideOverlay(); });

// ---------- events from the app ----------
// Add-on chips: Recap and Shorter, small buttons under the answer.
$('chipRecap').addEventListener('click', () => window.rm.recap());
$('chipShorter').addEventListener('click', () => window.rm.shorter());
// 1.0.8: Expand and New answer, always there once an answer is on screen.
$('chipExpand').addEventListener('click', (e) => { e.stopPropagation(); window.rm.expand(); });
$('chipNew').addEventListener('click', (e) => { e.stopPropagation(); window.rm.regen(); });
const showMain = (on) => { $('chipsMain').hidden = !on; };
const showChips = () => { $('chips').hidden = !(S && S.addonChips) || !answer; };
window.rm.onAnswer((a) => {
  clearTimeout(clearTimer);
  if (a.state === 'start') {
    pos = 0; done = false; paused = false; heardFinal = ''; heardInterim = ''; follower.reset('');
    stopAuto(); setText('', 'Thinking...'); $('chips').hidden = true; showMain(false); // a soft hint in the captions until the first words come
    $('heard').textContent = a.heard ? `${a.heardFrom === 'me' ? 'You asked' : 'Heard'}: ${a.heard}` : ''; // 0.9.1: her own words for the question
    if (a.source !== 'recap') { showType(a.qtype); showMatch(a.match); }
    timing.textContent = a.source === 'auto' ? 'auto answer' : 'thinking...';
    box.classList.remove('empty');
  } else if (a.state === 'head') {
    // Headline hidden: a backup AI still writes its first line as a "headline", so show it as the start of the answer instead.
    if (S && S.hideHeadline) bodyText += a.text; else headText += a.text;
    render(); showState();
  } else if (a.state === 'body') { bodyText += a.text; render(); showState(); }
  else if (a.state === 'done') {
    done = true; markUnchecked(a.unchecked);
    const warn = a.unchecked && a.unchecked.length ? ` · Double check ${a.unchecked.join(', ')}` : '';
    timing.textContent = a.partial === 'recap' ? '' : [a.partial, warn.replace(/^ · /, '')].filter(Boolean).join(' · ');
    showChips(); showMain(a.partial !== 'recap' && Boolean(answer));
    showState(); if (mode() === 'auto') setTimeout(startAuto, 800);
  } else if (a.state === 'fallback') {
    if (a.clearMatch) showMatch(null); // a Fresh AI answer that failed: the old saved answer's line goes
    done = true; tag = 'from your notes';
    headText = a.text || ''; bodyText = ''; render(a.text ? '' : 'Nothing in your notes matches.');
    timing.textContent = a.reason || 'offline';
  } else if (a.state === 'error') { showMatch(a.match || null); if (!a.match) showType(null); answer = ''; setText('', a.text); timing.textContent = ''; clearTimer = setTimeout(clear, 6000); }
  else if (a.state === 'clear') clear();
});

// What you are saying, from your mic. Moves the prompter in voice mode.
window.rm.onHeard((h) => {
  if (!answer || mode() !== 'voice') return;
  if (h.final) { heardFinal = `${heardFinal} ${h.text}`.trim().split(/\s+/).slice(-40).join(' '); heardInterim = ''; }
  else heardInterim = h.text;
  moveTo(follower.update(`${heardFinal} ${heardInterim}`));
});

// Coach nudge: shows under the captions (the window grows down, so the words above never move).
window.rm.onNudge((n) => {
  nudge.innerHTML = ''; nudge.append(n.nudge || 'Check your answer');
  if (n.line) { const s = document.createElement('small'); s.textContent = `Try: ${n.line}`; nudge.appendChild(s); }
  nudge.classList.add('show'); clearTimeout(nudgeTimer);
  nudgeTimer = setTimeout(() => nudge.classList.remove('show'), n.line ? 9000 : 5000);
});

// 1.0.11: Their last lines. The app sends the captions their last 3 lines during a call. They live only in this
// window's memory and are cleared when the call ends; nothing is saved to disk. Click the chip, then a line, to answer that line, like clicking it in Live call.
// The list opens under the captions, so the headline never moves.
const linesBtn = $('chipLines'); const linesPop = $('linesPop');
let lastLines = [];
function theirLines() { return lastLines; }
function closeLines() { linesPop.hidden = true; linesBtn.setAttribute('aria-expanded', 'false'); }
function showLinesChip() { const n = theirLines().length; linesBtn.hidden = !n; if (!n) closeLines(); else if (!linesPop.hidden) fillLines(); }
function fillLines() {
  linesPop.innerHTML = '';
  const head = document.createElement('div'); head.className = 'lineshead'; head.textContent = 'Click a line to answer it'; linesPop.appendChild(head);
  for (const text of theirLines().slice(-3).reverse()) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'lineitem'; b.setAttribute('role', 'menuitem'); b.textContent = text; b.title = text;
    b.addEventListener('click', (e) => { e.stopPropagation(); closeLines(); window.rm.answerLine(text); });
    linesPop.appendChild(b);
  }
}
linesBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!linesPop.hidden) { closeLines(); return; }
  fillLines(); linesPop.hidden = false; linesBtn.setAttribute('aria-expanded', 'true'); linesPop.querySelector('.lineitem')?.focus();
});
window.rm.onTranscript((t) => {
  if (!t || t.reset) lastLines = [];
  else if (t.speaker === 'them' && t.final && String(t.text || '').trim()) lastLines = [...lastLines, String(t.text).trim().slice(0, 400)].slice(-3);
  showLinesChip();
});
showLinesChip();

window.rm.onSettings(apply);
window.rm.getSettings().then((s) => { apply(s); render(); });
