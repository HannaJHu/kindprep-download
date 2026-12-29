// The spotlight tour: 4 short stops, after setup. Skip on every stop, Esc closes, arrow keys move.
// It never opens by itself twice. Settings, Help can play it again. What's new (news.js) uses the same spotlight.
(function () {
  const FIRST = [
    { tab: 'practice', at: ['[data-tab="practice"]', '#ivRec'], clip: 'practice', title: 'Start here, on your own', text: 'Answer out loud. Kindprep tells you one thing to fix.' },
    { tab: 'interviews', at: ['#navIv', '#ivNewFromList'], clip: 'ivs', title: 'One card for each interview', text: 'Save your best answers. They show word for word in a call.' },
    { tab: 'live', at: ['[data-tab="live"]', '#callBtn'], clip: 'how', title: 'Press this before a real call', text: 'Tell everyone first, put on headphones, then click Start call.' },
    { tab: 'settings', at: ['[data-tab="settings"]'], clip: 'set', title: 'Change anything here', text: 'Your key, the captions, and this tour again.' },
  ];
  // Sales and everyday calls: the interview stop is left out, and facts come first.
  const calls = () => ['sales', 'everyday'].includes(window.RM.S?.mode);
  const forCalls = () => [{ tab: 'facts', at: ['[data-tab="facts"]'], title: 'Start with your facts', text: 'Answers come from what you write here. Add prices, products and names.' }, { ...FIRST[2], title: 'Press this before a call' }, FIRST[3]];
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const d = document.createElement('dialog'); d.id = 'tour'; d.setAttribute('aria-labelledby', 'tourTitle'); d.setAttribute('aria-describedby', 'tourText');
  d.innerHTML = `<svg class="tshade" aria-hidden="true"><defs><mask id="tmask"><rect width="100%" height="100%" fill="#fff"/><g id="tholes"></g></mask></defs><rect class="tdark" width="100%" height="100%" mask="url(#tmask)"/><g id="trings"></g></svg>
    <div class="tcard"><div id="tourClip"></div><p class="tcount" id="tourCount"></p><h2 id="tourTitle"></h2><p id="tourText"></p>
    <div class="row"><button type="button" class="linkbtn" id="tourSkip">Skip the tour</button><span class="grow"></span><button type="button" class="ghost" id="tourBack">Back</button><button type="button" class="primary" id="tourNext">Next</button></div></div>`;
  document.body.append(d); const $ = (id) => document.getElementById(id); const card = d.querySelector('.tcard');
  let i = 0; let before = null; let STOPS = FIRST; let own = null; // own: { skip, last, done } for another list of stops
  const seen = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth ? r : null; };
  function place() {
    if (!d.open) return; card.classList.remove('mini'); // mini: no room beside the spot, so the picture is left out
    const rs = STOPS[i].at.map((q) => seen(document.querySelector(q))).filter(Boolean).map((r) => ({ x: r.left - 6, y: r.top - 6, w: r.width + 12, h: r.height + 12 }));
    const draw = (cls) => rs.map((r) => `<rect class="${cls}" x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="12"/>`).join('');
    $('tholes').innerHTML = draw('thole'); $('trings').innerHTML = draw('tring');
    // The card goes next to the spot, inside the window, and never on top of a spot.
    if (put(rs) > 0) { card.classList.add('mini'); put(rs); }
  }
  function put(rs) {
    const w = card.offsetWidth; const h = card.offsetHeight; const gap = 18; const M = 12;
    const fit = (x, y) => [Math.min(Math.max(M, x), innerWidth - w - M), Math.min(Math.max(M, y), innerHeight - h - M)];
    const hits = ([x, y]) => rs.reduce((n, r) => n + Math.max(0, Math.min(x + w, r.x + r.w) - Math.max(x, r.x)) * Math.max(0, Math.min(y + h, r.y + r.h) - Math.max(y, r.y)), 0);
    const t = rs[0]; const u = rs[1];
    const spots = t ? [...(u ? [fit(u.x, u.y + u.h + gap), fit(u.x + u.w - w, u.y + u.h + gap), fit(u.x, u.y - h - gap)] : []), fit(t.x + t.w + gap, t.y - 20), ...[[1, 0], [0, 1], [1, 1], [0, 0], [0.5, 0.5]].map(([a, b]) => fit(a ? (innerWidth - w - M) * a : t.x + t.w + gap, (innerHeight - h - M) * b))] : [fit((innerWidth - w) / 2, (innerHeight - h) / 2)];
    const best = spots.reduce((a, b) => (hits(b) < hits(a) ? b : a)); card.style.left = `${best[0]}px`; card.style.top = `${best[1]}px`; return hits(best);
  }
  function show(n) {
    i = n; const s = STOPS[i]; window.RM.showTab(s.tab); if (s.sec) window.setSection?.(s.sec);
    $('tourTitle').textContent = s.title; $('tourText').textContent = s.text; $('tourCount').textContent = `${i + 1} of ${STOPS.length}`;
    $('tourClip').hidden = !s.clip || !window.Clips; $('tourClip').innerHTML = s.clip ? `<div data-clip="${s.clip}"></div>` : ''; if (s.clip) window.Clips?.mount($('tourClip'));
    $('tourBack').hidden = !i; $('tourSkip').hidden = i === STOPS.length - 1; $('tourNext').textContent = i === STOPS.length - 1 ? own?.last || (calls() ? 'Go to Live call' : 'Start practicing') : 'Next'; $('tourSkip').textContent = own?.skip || 'Skip the tour';
    const el = document.querySelector(s.at[s.at.length - 1]); el?.scrollIntoView({ block: 'center', behavior: 'instant' });
    place(); [120, 400, 900].forEach((ms) => setTimeout(place, ms)); // the page may still be filling in
    if (!calm()) card.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' });
    $('tourNext').focus();
  }
  async function end(done) { d.close(); if (own) { const f = own.done; own = null; if (before?.isConnected) before.focus(); f?.(); return; } if (!window.RM.S?.tourDone) await window.RM.save({ tourDone: true }); if (done) window.RM.showTab(calls() ? 'live' : 'practice'); else if (before?.isConnected) before.focus(); }
  $('tourNext').addEventListener('click', () => (i === STOPS.length - 1 ? end(true) : show(i + 1)));
  $('tourBack').addEventListener('click', () => show(Math.max(0, i - 1)));
  $('tourSkip').addEventListener('click', () => end(false));
  d.addEventListener('cancel', (e) => { e.preventDefault(); end(false); });
  d.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' && i < STOPS.length - 1) show(i + 1); if (e.key === 'ArrowLeft' && i) show(i - 1); });
  addEventListener('resize', place); document.addEventListener('scroll', place, true);
  // A call never gets a tour on top of it.
  window.Tour = { open(stops, opts) { if (document.body.classList.contains('incall')) { window.RM.warn('End the call first, then play the tour.'); return; } STOPS = stops || (calls() ? forCalls() : FIRST); own = stops ? opts || {} : null; before = document.activeElement; if (!d.open) d.showModal(); show(0); }, get isOpen() { return d.open; } };
  $('tourAgain')?.addEventListener('click', () => window.Tour.open());
})();
