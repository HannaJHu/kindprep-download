// Find my old work: shows saved copies on this computer in plain words, and brings one back.
(function () {
  const $ = (id) => document.getElementById(id); const api = window.rm; const dlg = $('oldDlg');
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const n = (x, one, many) => (x ? `${x} ${x === 1 ? one : many}` : '');
  const has = (f) => [n(f.interviews, 'interview', 'interviews'), n(f.questions, 'question', 'questions'), n(f.calls, 'call report', 'call reports'), n(f.voice, 'voice sample', 'voice samples'), f.facts ? 'your facts' : ''].filter(Boolean).join(', ');
  let busy = false;
  const useFolder = (f) => api.useOldWork(f.dir);
  function show(list, empty, use = useFolder) {
    const online = use !== useFolder;
    $('oldMsg').textContent = list.length ? (online ? 'Pick the copy you want. Kindprep will bring it back and restart.' : 'Found it. Kindprep will copy it in and restart. Your old folder stays as it is.') : empty;
    $('oldList').innerHTML = list.map((f, i) => `<div class="setrow"><div class="setinfo"><b>Saved ${esc(new Date(f.when).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' }))}</b><span>${esc(has(f))}</span><span class="muted small oldpath">${online ? `Online copy, ${esc(new Date(f.when).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))}${f.here ? ', from this computer' : ''}` : esc(f.dir)}</span></div><div class="setctl"><button class="${i ? 'ghost' : 'primary'}" data-old="${i}">Bring this back</button></div></div>`).join('');
    $('oldList').querySelectorAll('[data-old]').forEach((b) => b.addEventListener('click', async () => {
      if (busy) return; busy = true; $('oldMsg').textContent = 'Bringing it back. Kindprep will restart.'; window.Undo?.flush();
      const r = await use(list[+b.dataset.old]); busy = false; if (!r.ok) $('oldMsg').textContent = r.error;
    }));
  }
  const NONE = 'No saved copy found yet. If you know where it is, click Choose a folder.';
  async function open() {
    if (!dlg.open) dlg.showModal(); $('oldList').innerHTML = ''; $('oldMsg').textContent = 'Looking in Documents, Desktop, Downloads and OneDrive...';
    show(await api.findOldWork().catch(() => []), NONE);
  }
  $('oldPick').addEventListener('click', async () => { const r = await api.pickOldWork(); if (!r.canceled) show(r.found, 'There is no Kindprep work in that folder. Try the folder that has a file called interviews in it.'); });
  $('oldClose').addEventListener('click', () => dlg.close());
  $('oldWorkSet').addEventListener('click', open); $('oldWorkHome').addEventListener('click', open);
  // A new or empty app: true when a copy was found and shown.
  async function offer() {
    if (window.OldWork.told) return true;
    try { if (localStorage.getItem('rmOldAsked') === '1') return false; } catch { /* ignore */ }
    const list = await api.findOldWork(true).catch(() => []); if (!list.length) return false; // true: only when this app is still empty
    dlg.showModal(); show(list, NONE); $('oldList').querySelector('button').focus(); dlg.addEventListener('close', () => { try { localStorage.setItem('rmOldAsked', '1'); } catch { /* ignore */ } }, { once: true }); return true;
  }
  const say = (text, title) => { $('oldTitle').textContent = title; $('oldPick').hidden = true; $('oldList').innerHTML = ''; $('oldMsg').textContent = text; if (!dlg.open) dlg.showModal(); dlg.addEventListener('close', () => { $('oldPick').hidden = false; $('oldTitle').textContent = 'Find my old work'; }, { once: true }); };
  window.OldWork = { open, offer, show, say, note: (t) => { $('oldMsg').textContent = t; }, told: false };
  // After the restart: say how it went, once.
  api.oldWorkResult().then((r) => {
    if (!r) return; window.OldWork.told = true; $('oldList').innerHTML = '';
    $('oldTitle').textContent = r.ok ? 'Your work is back' : 'That did not work';
    $('oldMsg').textContent = r.ok ? 'Check My interviews and Call reports. On a new computer, paste your keys again in Settings, Keys.' : 'Nothing was changed. Your old folder is still there. Close other apps that may use it, then try again.';
    $('oldPick').hidden = r.ok; dlg.showModal(); $('oldClose').focus(); dlg.addEventListener('close', () => { $('oldPick').hidden = false; $('oldTitle').textContent = 'Find my old work'; }, { once: true });
  }).catch(() => {});
})();
