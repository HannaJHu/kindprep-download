// Save my work online: the sign-in box, the row in Settings, and bringing an online copy back.
(function () {
  const $ = (id) => document.getElementById(id); const api = window.rm; const dlg = $('cloudDlg');
  let st = { on: false }; let busy = false;
  const when = (t) => { const d = new Date(t); const day = d.toDateString() === new Date().toDateString() ? 'today' : d.toLocaleDateString(undefined, { month: 'long', day: 'numeric' }); return `${day} at ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`; };
  function paint(s) {
    st = s; $('cloudRow').hidden = !s.on; $('cloudHome').hidden = !s.on || s.signedIn;
    if (!s.on) return;
    $('cloudSaved').textContent = s.saving ? 'Saving...' : s.note || (s.again ? 'Google signed you out. Sign in again to keep saving.' : !s.signedIn ? 'Sign in with Google. If your computer breaks, sign in on a new one to get everything back.' : s.at ? `Last saved ${when(s.at)}.` : 'Nothing saved yet. Kindprep saves by itself.');
    $('cloudWho').hidden = !s.signedIn; $('cloudWho').textContent = s.signedIn ? `Signed in${s.email ? ` as ${s.email}` : ''}` : '';
    $('cloudIn').hidden = s.signedIn; $('cloudIn').textContent = s.again ? 'Sign in again' : 'Sign in with Google';
    $('cloudNow').hidden = $('cloudOut').hidden = $('cloudMore').hidden = !s.signedIn; $('cloudNow').disabled = Boolean(s.saving);
  }
  const step = (title, html, go = '') => { $('cloudTitle').textContent = title; $('cloudText').innerHTML = html; $('cloudGo').hidden = !go; $('cloudGo').textContent = go || ''; };
  function ask() {
    busy = false; step('Save my work online', `<p>A copy goes into your own Google Drive, in a hidden folder only Kindprep can open.</p>
      <p><b>What is saved</b></p><p>Your interviews, answers, facts, files, photos and settings. Also your call reports, with the words of everyone on the call.</p>
      <p><b>What is not saved</b></p><p>Your AI keys. You paste those again on a new computer.</p>
      <p class="muted small">You can sign out or delete the online copy any time in Settings, Help.</p>`, 'Sign in with Google');
    if (!dlg.open) dlg.showModal(); $('cloudGo').focus();
  }
  async function signIn() {
    if (busy) return; busy = true;
    step('Finish in your browser', '<p>Google opened in your browser. Pick your account and click Allow. Then come back here.</p>'); $('cloudClose').focus();
    const r = await api.cloud.signIn(); busy = false; if (!dlg.open) return;
    if (!r.ok) { if (r.error) step('You are not signed in', `<p>${window.RM.esc(r.error)}</p>`, 'Try again'); else dlg.close(); return; }
    if (r.empty) { dlg.close(); copies(true); return; }
    step('You are signed in', '<p>Kindprep is saving your work now. After this, it saves by itself.</p>'); $('cloudClose').focus();
  }
  // Online copies, in the same box as Find my old work.
  async function copies(fresh = false) {
    window.OldWork.say('Looking for your online copy...', 'Your work online'); const r = await api.cloud.copies();
    window.OldWork.show(r.list || [], r.error || (fresh ? 'There is no online copy yet. Kindprep saves one after you add your own work.' : 'There is no online copy yet.'), async (f) => { window.OldWork.note('Getting your work. This can take a few minutes. Kindprep will restart by itself.'); return api.cloud.use(f.id); });
  }
  $('cloudIn').addEventListener('click', ask); $('cloudHome').addEventListener('click', ask); $('cloudGo').addEventListener('click', signIn);
  $('cloudClose').addEventListener('click', () => dlg.close());
  dlg.addEventListener('close', () => { if (busy) api.cloud.cancel(); });
  $('cloudNow').addEventListener('click', async () => { const r = await api.cloud.save(); if (!r.ok && r.error) { paint({ ...st, saving: false, note: r.error }); } });
  $('cloudBack').addEventListener('click', () => copies());
  $('cloudOut').addEventListener('click', async () => { paint(await api.cloud.signOut()); });
  $('cloudDel').addEventListener('click', async () => { $('cloudSaved').textContent = 'Deleting your online copy...'; const r = await api.cloud.deleteCopy(); paint(await api.cloud.state()); $('cloudSaved').textContent = r.ok ? 'Your online copy is deleted, and you are signed out.' : r.error; });
  api.onStatus((s) => { if (s.cloud) paint(s.cloud); });
  api.cloud.state().then(paint).catch(() => {});
  window.Cloud = { ask, get on() { return st.on && !st.signedIn; } };
})();
