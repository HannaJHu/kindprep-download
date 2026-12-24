// The floating buttons over the call (their own small window): Get answer, and Answer about screen next to it.
// Click: get an answer (or a screen answer). Drag either one: both move (the app follows the mouse while it is down).
const ask = document.getElementById('ask');
const scr = document.getElementById('scr');
const btns = document.getElementById('btns');
let S = null; const busy = { ask: false, scr: false };

function label() {
  const words = !S || S.buttonStyle !== 'round';
  ask.querySelector('span').textContent = words ? (busy.ask ? 'Thinking...' : 'Get answer') : 'AI';
  scr.querySelector('span').textContent = busy.scr ? 'Looking...' : words ? 'Answer about screen' : 'Screen';
}
const guard = { ask: null, scr: null };
function setBusy(which, on) { busy[which] = on; (which === 'ask' ? ask : scr).classList.toggle('busy', on); label(); clearTimeout(guard[which]); }
// Clicked: busy at once. If no answer starts (the app saw a drag), go back after a moment.
function clicked(which) { setBusy(which, true); guard[which] = setTimeout(() => setBusy(which, false), which === 'scr' ? 5000 : 2500); }

function apply(settings) {
  S = settings; const o = settings.overlay || {};
  const r = document.documentElement.style;
  r.setProperty('--btn', `${o.buttonSize || 44}px`); r.setProperty('--fade', o.buttonFade ?? 0.3);
  ask.classList.toggle('pill', settings.buttonStyle !== 'round');
  scr.classList.toggle('roundstyle', settings.buttonStyle === 'round');
  ask.hidden = settings.showButton === false;
  scr.hidden = !settings.screenHelp;
  label();
}

// The window fits the buttons.
let lastFit = '';
function fit() {
  const size = { width: Math.ceil(btns.offsetWidth), height: Math.ceil(btns.offsetHeight) };
  const key = `${size.width}x${size.height}`; if (key === lastFit || !size.width) return;
  lastFit = key; window.rm.overlayFit(size);
}
new ResizeObserver(fit).observe(btns);

let press = null;
for (const [el, which] of [[ask, 'ask'], [scr, 'scr']]) {
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    try { el.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    press = { el, which, x: e.screenX, y: e.screenY, moved: false };
    window.rm.overlayDrag('start', which === 'scr' ? 'screen' : 'move');
  });
  el.addEventListener('pointermove', (e) => {
    if (!press || press.el !== el) return;
    if (!(e.buttons & 1)) { end(e); return; } // the mouse came up somewhere we didn't hear about
    if (!press.moved && Math.abs(e.screenX - press.x) + Math.abs(e.screenY - press.y) > 3) { press.moved = true; btns.classList.add('dragging'); }
  });
  el.addEventListener('pointerup', end);
  el.addEventListener('lostpointercapture', () => end());
  // Keyboard: Enter or Space (when it has focus) also asks.
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault(); clicked(which);
    if (which === 'scr') window.rm.vision.screenCall(); else window.rm.trigger();
  });
}
function end(e) {
  if (!press) return;
  const p = press; press = null; btns.classList.remove('dragging');
  const moved = p.moved || (e && Math.abs(e.screenX - p.x) + Math.abs(e.screenY - p.y) > 3);
  if (!moved) clicked(p.which); // busy right away; the app decides click or drag and asks for the answer
  window.rm.overlayDrag('end');
}

window.rm.onAnswer((a) => {
  const which = a.source === 'screen' ? 'scr' : 'ask';
  if (a.state === 'start') { setBusy(which, true); if (which === 'scr') setBusy('ask', false); else setBusy('scr', false); }
  else if (['done', 'fallback', 'error', 'clear'].includes(a.state)) { setBusy('ask', false); setBusy('scr', false); }
});
window.rm.onSettings(apply);
window.rm.getSettings().then(apply);
