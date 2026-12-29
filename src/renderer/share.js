// Share my stats: shows the exact text first. Nothing leaves the laptop until they paste it somewhere themselves.
(function () {
  const $ = (id) => document.getElementById(id); const api = window.rm; const dlg = $('shareDlg');
  const picked = () => ({ help: document.querySelector('input[name="shareHelp"]:checked')?.value || '', change: $('shareChange').value, quote: $('shareQuote').checked });
  let n = 0; const paint = async () => { const i = ++n; const t = await api.shareStats(picked()); if (i === n) $('shareText').textContent = t; };
  async function open() { $('shareMsg').textContent = ''; await paint(); if (!dlg.open) dlg.showModal(); }
  dlg.addEventListener('input', paint);
  $('shareClose').addEventListener('click', () => dlg.close());
  $('shareCopy').addEventListener('click', async () => { $('shareText').textContent = await api.shareStats(picked(), true); $('shareMsg').textContent = 'Copied. Now paste it in a text to your friend.'; });
  $('shareOpen').addEventListener('click', open);
  // One quiet card on Home, once, after they have really used it.
  const done = async () => { $('shareCard').hidden = true; await window.RM.save({ shareAsked: true }); };
  $('shareYes').addEventListener('click', async () => { await done(); open(); }); $('shareNo').addEventListener('click', done);
  window.Share = { home(tries, calls) { $('shareCard').hidden = Boolean(window.RM.S?.shareAsked) || tries + calls < 3; } };
})();
