// Tells people about updates. A pop-up when a new version is ready, a small button that stays in the sidebar, and
// "What's new" after an update: a short walk to each big new thing. Only versions listed in whatsnew.js get one.
(function () {
  const $ = (id) => document.getElementById(id); const api = window.rm; const pop = $('updatePop'); const pill = $('updatePill');
  let u = {}; let later = ''; // the version "Later" was clicked for, until the app opens again
  const incall = () => document.body.classList.contains('incall');
  const cmp = (a, b) => { const x = String(a).split('.').map(Number); const y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
  function paint() {
    const ready = u.status === 'ready' && !incall(); // never on top of a call; it comes back when the call ends
    pill.hidden = !ready; const show = ready && later !== u.latest;
    if (show && pop.hidden) { $('popText').textContent = `Version ${u.latest} is ready. Your saved work stays. Kindprep closes and opens again.`; $('popMsg').textContent = ''; }
    pop.hidden = !show;
  }
  async function install() {
    const b = $('popGo'); b.disabled = true; $('popMsg').textContent = 'Updating. Kindprep will open again by itself.'; window.Undo?.flush();
    document.activeElement?.blur?.(); await new Promise((r) => setTimeout(r, 400)); // the box she was typing in saves first
    if (!(await api.updateInstall())) { later = ''; paint(); $('popMsg').textContent = incall() ? 'Finish your call first.' : 'It is not ready yet. Try again in a minute.'; b.disabled = false; }
  }
  $('popGo').addEventListener('click', install); pill.addEventListener('click', install);
  $('popLater').addEventListener('click', () => { later = u.latest; paint(); });
  new MutationObserver(paint).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  // ---- What's new
  const LIST = window.WHATS_NEW || []; const dlg = $('newsDlg');
  const since = (seen, now) => LIST.filter((x) => cmp(x.version, now) <= 0 && (seen ? cmp(x.version, seen) > 0 : true)).sort((a, b) => cmp(b.version, a.version)).slice(0, seen ? 3 : 1);
  function open(list) {
    const items = list.flatMap((x) => x.items); if (!items.length) return false;
    $('newsList').replaceChildren(...items.map((x) => { const li = document.createElement('li'); const b = document.createElement('b'); const s = document.createElement('span'); b.textContent = x.title; s.textContent = x.text; li.append(b, s); return li; }));
    $('newsGo').onclick = () => { dlg.close(); window.Tour.open(items, { skip: 'Skip', last: 'Done' }); };
    dlg.showModal(); $('newsGo').focus(); return true;
  }
  $('newsClose').addEventListener('click', () => dlg.close());
  $('newsAgain').hidden = !LIST.length;
  $('newsAgain').addEventListener('click', () => { if (incall()) { window.RM.warn('End the call first.'); return; } open(since('', u.current)); });
  // After an update, once. Waits for a quiet moment: no call and no other box open.
  async function start(tries = 0) {
    const S = window.RM?.S; if (!S || !u.current) { if (tries < 60) setTimeout(() => start(tries + 1), 500); return; }
    if (S.newsSeen && cmp(S.newsSeen, u.current) >= 0) return;
    const list = S.setupDone ? since(S.newsSeen, u.current) : []; // a new person gets setup, not news
    if (list.length && (incall() || document.querySelector('dialog[open]'))) { setTimeout(start, 2000); return; }
    await window.RM.save({ newsSeen: u.current }); if (list.length) open(list);
  }
  window.News = { update(x) { u = x || {}; paint(); } };
  api.updateState().then((x) => { window.News.update(x); setTimeout(start, 1500); });
})();
