// Small shared pieces for how things move and respond (1.1.2).
// Undo: a toast at the bottom with Undo, and Ctrl+Z. Hold to delete. The tab pill that glides.
// Buttons that turn into a thin progress bar while they work. Each is one pattern used everywhere.
(() => {
  const reduce = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const typing = (t) => Boolean(t && t.closest && t.closest('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]), textarea, select, [contenteditable=""], [contenteditable="true"]'));
  const escHtml = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------- Undo ----------
  // Undo.offer({ text, commit, undo, hide, ms, key })
  //   commit: the real change. Runs when the toast times out, when the next undoable action starts,
  //           when she clicks Close, or when the window closes. Never runs if she undoes.
  //   undo:   for a change that already happened: puts it back.
  //   hide:   CSS selectors for things to hide until the change is committed (so they look gone at once).
  //   key:    a second offer with the same key replaces the first one without committing it (removes that add up).
  const UNDO_MS = 6000;
  const hideStyle = document.createElement('style'); hideStyle.id = 'undoHide'; document.head.appendChild(hideStyle);
  const hidden = new Map(); // entry -> selectors
  const paintHidden = () => { const sels = [...hidden.values()].flat(); hideStyle.textContent = sels.length ? `${sels.join(',\n')} { display: none !important; }` : ''; };
  let toast = null; let cur = null;
  function ensureToast() {
    if (toast) return toast;
    toast = document.createElement('div'); toast.className = 'undotoast'; toast.id = 'undoToast'; toast.hidden = true;
    toast.setAttribute('role', 'status'); toast.setAttribute('aria-live', 'polite');
    document.body.appendChild(toast);
    toast.addEventListener('click', (e) => {
      if (e.target.closest('[data-undoclose]')) { flush(); return; }
      if (e.target.closest('[data-undodel]')) undo();
    });
    return toast;
  }
  function closeToast() {
    if (!toast || toast.hidden) return;
    if (reduce()) { toast.hidden = true; return; }
    toast.classList.add('leaving');
    setTimeout(() => { if (!cur) { toast.hidden = true; } toast.classList.remove('leaving'); }, 160);
  }
  function settle(entry) { clearTimeout(entry.t); hidden.delete(entry); paintHidden(); if (cur === entry) { cur = null; closeToast(); } }
  // Runs the real change now. Returns a promise, so a test (or Open About me) can wait for it.
  function flush() {
    const e = cur; if (!e) return Promise.resolve();
    settle(e);
    if (!e.commit) return Promise.resolve();
    return Promise.resolve().then(() => e.commit()).catch((err) => { if (window.RM && window.RM.warn) window.RM.warn((err && err.message) || 'That change could not be saved. Try again.'); });
  }
  function undo() {
    const e = cur; if (!e) return Promise.resolve(false);
    settle(e);
    return Promise.resolve().then(() => (e.undo ? e.undo() : null)).then(() => true)
      .catch((err) => { if (window.RM && window.RM.warn) window.RM.warn((err && err.message) || 'Could not undo that.'); return false; });
  }
  function offer(o) {
    if (cur && o.key && cur.key === o.key) settle(cur); // the same kind of change again: this offer takes its place
    else if (cur) flush(); // a new undoable change: the earlier one is done for good
    const entry = { ...o, ms: o.ms || UNDO_MS };
    cur = entry;
    if (o.hide && o.hide.length) { hidden.set(entry, [].concat(o.hide)); paintHidden(); }
    const t = ensureToast();
    t.style.setProperty('--undo-ms', `${entry.ms}ms`);
    t.innerHTML = `<span class="grow">${escHtml(o.text)}</span><button type="button" class="primary small" data-undodel="1" title="Undo (Ctrl+Z)">${escHtml(o.undoLabel || 'Undo')}</button><button type="button" class="linkbtn small" data-undoclose="1" aria-label="Close">Close</button><i class="undotime" aria-hidden="true"></i>`;
    t.classList.remove('leaving'); t.hidden = false;
    entry.t = setTimeout(() => { if (cur === entry) flush(); }, entry.ms);
    return entry;
  }
  document.addEventListener('keydown', (e) => {
    if (!cur || e.defaultPrevented || e.shiftKey || e.altKey || !(e.ctrlKey || e.metaKey) || String(e.key).toLowerCase() !== 'z') return;
    if (typing(e.target)) return; // in a text box, Ctrl+Z undoes your typing as usual
    e.preventDefault(); undo();
  });
  // Closing the window: anything still waiting is saved for real.
  const flushAll = () => { if (cur) flush(); };
  window.addEventListener('beforeunload', flushAll);
  window.addEventListener('pagehide', flushAll);
  window.Undo = { offer, flush, undo, pending: () => Boolean(cur), current: () => cur, MS: UNDO_MS };

  // ---------- Hold to confirm ----------
  // A button with data-hold="Hold to delete" fills while you press and hold it (mouse, Space or Enter).
  // Letting go early drains it back and nothing happens. A full hold clicks it for real.
  const HOLD_MS = 800;
  let holding = null;
  const live = document.createElement('div'); live.className = 'srlive'; live.setAttribute('aria-live', 'polite'); document.body.appendChild(live);
  function hint(el) {
    el.classList.add('holdhint'); clearTimeout(el.__hintT);
    el.__hintT = setTimeout(() => el.classList.remove('holdhint'), 1600);
    live.textContent = ''; setTimeout(() => { live.textContent = el.dataset.hold || 'Hold to confirm'; }, 30);
  }
  // Blocks a click that is not a full hold. On the button itself too, so a click on a button
  // that was just redrawn away (and so is no longer in the page) can't slip through.
  function guard(e) {
    const el = e.currentTarget && e.currentTarget.nodeType === 1 ? e.currentTarget : e.target.closest && e.target.closest('[data-hold]');
    if (!el || !el.matches || !el.matches('[data-hold]') || el.__holdOk) return;
    e.stopImmediatePropagation(); e.preventDefault();
    if (!el.classList.contains('holding') && e.detail === 0 && !holding) hint(el); // keyboard or assistive click
  }
  function startHold(el) {
    if (!el.__holdGuard) { el.__holdGuard = true; el.addEventListener('click', guard, true); }
    if (el.disabled || holding) return;
    holding = { el, at: Date.now() };
    el.style.setProperty('--hold-ms', `${HOLD_MS}ms`);
    el.classList.remove('holdhint'); el.classList.add('holding');
    holding.t = setTimeout(() => {
      const h = holding; holding = null; if (!h) return; if (h.off) h.off();
      el.classList.remove('holding'); el.classList.add('held');
      el.__holdOk = true; try { el.click(); } finally { el.__holdOk = false; }
      setTimeout(() => el.classList.remove('held'), 260);
    }, HOLD_MS);
  }
  function endHold() {
    const h = holding; if (!h) return; holding = null;
    clearTimeout(h.t); if (h.off) h.off(); h.el.classList.remove('holding');
    hint(h.el); // let go early: say how it works
  }
  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return; const el = e.target.closest && e.target.closest('[data-hold]'); if (!el) return;
    startHold(el);
    if (holding && holding.el === el) { const out = () => endHold(); el.addEventListener('pointerleave', out, { once: true }); holding.off = () => el.removeEventListener('pointerleave', out); }
  }, true);
  document.addEventListener('pointerup', () => endHold(), true);
  document.addEventListener('pointercancel', () => endHold(), true);
  window.addEventListener('blur', () => endHold());
  document.addEventListener('keydown', (e) => {
    const el = e.target.closest && e.target.closest('[data-hold]'); if (!el || (e.key !== ' ' && e.key !== 'Enter')) return;
    e.preventDefault(); if (!e.repeat) startHold(el);
  }, true);
  document.addEventListener('keyup', (e) => {
    const el = e.target.closest && e.target.closest('[data-hold]'); if (!el || (e.key !== ' ' && e.key !== 'Enter')) return;
    e.preventDefault(); endHold();
  }, true);
  // A plain click (or a click from a screen reader) only shows the hint. Only a full hold gets through.
  document.addEventListener('click', (e) => {
    const el = e.target.closest && e.target.closest('[data-hold]'); if (!el || el.__holdOk) return;
    e.stopImmediatePropagation(); e.preventDefault();
    if (!el.classList.contains('holding') && e.detail === 0 && !holding) hint(el); // keyboard or assistive click
  }, true);
  document.addEventListener('focusin', (e) => { const el = e.target.closest && e.target.closest('[data-hold]'); if (el && !el.__holdGuard) { el.__holdGuard = true; el.addEventListener('click', guard, true); } });

  // ---------- Tab pill glide ----------
  // Segmented tabs get one pill behind the chosen tab. It slides to the new tab: the front edge goes first,
  // the back edge catches up, then it settles. It copies the chosen tab's own color and shadow.
  function glide(seg) {
    if (seg.__glide) return; seg.__glide = true; seg.classList.add('glide');
    const pill = document.createElement('i'); pill.className = 'segpill'; pill.setAttribute('aria-hidden', 'true');
    let last = null; let mo = null;
    const place = (animate) => {
      if (!pill.isConnected) seg.prepend(pill);
      const on = seg.querySelector(':scope > button.on:not([hidden])');
      if (!on || !seg.offsetWidth || !on.offsetWidth) { pill.style.opacity = '0'; last = null; if (mo) mo.takeRecords(); return; }
      on.classList.add('pm'); const cs = getComputedStyle(on);
      pill.style.background = cs.backgroundColor; pill.style.boxShadow = cs.boxShadow; pill.style.borderRadius = cs.borderRadius;
      on.classList.remove('pm');
      const L = on.offsetLeft; const R = seg.clientWidth - (on.offsetLeft + on.offsetWidth);
      const snap = !animate || last == null || reduce();
      seg.dataset.dir = snap || L === last ? '' : L > last ? 'r' : 'l';
      if (snap) pill.classList.add('snap');
      pill.style.top = `${on.offsetTop}px`; pill.style.height = `${on.offsetHeight}px`;
      pill.style.left = `${L}px`; pill.style.right = `${R}px`; pill.style.opacity = '1';
      if (snap) { void pill.offsetWidth; pill.classList.remove('snap'); }
      last = L;
      if (mo) mo.takeRecords(); // our own class changes are not tab changes
    };
    mo = new MutationObserver((recs) => { if (recs.some((r) => r.target !== pill && !(r.type === 'attributes' && r.attributeName === 'style'))) place(true); });
    mo.observe(seg, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden'] });
    if (window.ResizeObserver) new ResizeObserver(() => place(false)).observe(seg);
    place(false);
  }
  const GLIDE = '.seg:not(.outcomes):not(#callOutcome .seg)';
  const glideAll = () => document.querySelectorAll(GLIDE).forEach(glide);

  // ---------- Button to progress ----------
  // A button with data-progress turns into a thin bar while it works (while it is disabled),
  // then turns back into the button. Progress.ok(btn) shows a short green "done" after.
  const WAIT = 160; // quick jobs don't flash a bar
  function start(b) {
    if (b.__prog) return; b.__prog = setTimeout(() => {
      b.classList.add('prog'); void b.offsetWidth; b.classList.add('working'); b.setAttribute('aria-busy', 'true');
    }, WAIT);
  }
  function stop(b) {
    if (!b.__prog) return; clearTimeout(b.__prog); b.__prog = 0;
    b.removeAttribute('aria-busy'); b.classList.remove('determinate');
    if (!b.classList.contains('working')) { b.classList.remove('prog'); return; }
    b.classList.remove('working');
    setTimeout(() => { if (!b.__prog) b.classList.remove('prog'); }, reduce() ? 0 : 300);
  }
  function ok(b) {
    if (!b) return; b.classList.add('done-ok'); clearTimeout(b.__okT);
    b.__okT = setTimeout(() => b.classList.remove('done-ok'), 1100);
  }
  new MutationObserver((recs) => {
    for (const r of recs) {
      const b = r.target; if (!b.matches || !b.matches('button[data-progress]')) continue;
      if (b.disabled) start(b); else stop(b);
    }
  }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['disabled'] });
  // Real progress when the job reports it (0 to 1). Without it the bar just slides.
  function set(b, frac) { if (!b) return; b.classList.add('determinate'); b.style.setProperty('--prog', String(Math.max(0, Math.min(1, frac)))); }
  window.Progress = { start, stop, ok, set,
    // For jobs that don't disable their button: Progress.run(btn, promise)
    run: async (b, p) => { start(b); try { const r = await p; if (r && r.ok) ok(b); return r; } finally { stop(b); } } };

  // ---------- start ----------
  const boot = () => {
    glideAll();
    let q = 0; // new tabs drawn later (the page tabs, a call picker) get the pill too
    new MutationObserver(() => { if (!q) q = requestAnimationFrame(() => { q = 0; glideAll(); }); }).observe(document.body, { childList: true, subtree: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
