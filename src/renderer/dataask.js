// Asks once which numbers Kindprep may share. Every box starts empty, and the three buttons look the same.
// Hidden until there is somewhere to send them (collect-config.json).
(function () {
  const $ = (id) => document.getElementById(id); const api = window.rm; const dlg = $('dataDlg');
  const ASK = '2026-12'; const BOX = { use: 'dataUse', help: 'dataHelp', setup: 'dataSetup', trouble: 'dataTrouble' }; const NAME = { use: 'how much I use it', help: 'if it helps me', setup: 'what I set up', trouble: 'problems' };
  const all = (v) => Object.fromEntries(Object.keys(BOX).map((k) => [k, v])); let st = null; let then = null;
  const ticked = () => Object.fromEntries(Object.entries(BOX).map(([k, id]) => [k, $(id).checked]));
  function see() { const c = $('dataList').hidden ? all(true) : ticked(); $('dataText').textContent = Object.keys(BOX).filter((k) => c[k]).flatMap((k) => st.lines[k].map(([n, v]) => `${n}: ${v}`)).join('\n') || 'Nothing is checked, so nothing is sent.'; }
  function choose(on) { $('dataList').hidden = !on; $('dataWhat').hidden = on; $('dataAsk').hidden = on; $('dataSaveRow').hidden = !on; see(); if (on) $('dataUse').focus(); }
  async function refresh() {
    st = await api.dataState(); window.DataAsk.news = st.news; $('newsRow').hidden = !st.news; $('dataRow').hidden = !st.on; $('dataCode').hidden = !st.code; $('dataStop').hidden = !Object.values(st.choices).some(Boolean);
    const on = Object.keys(BOX).filter((k) => st.choices[k]).map((k) => NAME[k]); $('dataNow').textContent = on.length ? `Sent now: ${on.join(', ')}.` : 'Nothing is sent.';
  }
  async function save(choices) { await api.dataSet(ASK, choices); dlg.close(); await refresh(); }
  function open(change) { for (const [k, id] of Object.entries(BOX)) $(id).checked = change && st.choices[k]; choose(change); $('dataSee').open = false; dlg.showModal(); if (!change) $('dataH').focus(); }
  $('dataNo').addEventListener('click', () => save(all(false))); $('dataAll').addEventListener('click', () => save(all(true)));
  $('dataPick').addEventListener('click', () => choose(true)); $('dataBack').addEventListener('click', () => { if (then) { choose(false); $('dataPick').focus(); } else dlg.close(); });
  $('dataStop').addEventListener('click', async () => { await save(all(false)); $('dataChange').focus(); }); $('dataSave').addEventListener('click', () => save(ticked())); $('dataList').addEventListener('change', see);
  dlg.addEventListener('cancel', (e) => { if (then) { e.preventDefault(); save(all(false)); } }); // Esc on the first ask means no
  dlg.addEventListener('close', () => { const f = then; then = null; f?.(); });
  $('dataChange').addEventListener('click', async () => { await refresh(); open(true); });
  $('dataCode').addEventListener('click', async () => { try { await navigator.clipboard.writeText(st.code); $('dataNow').textContent = 'A code is copied. Send it to the friend who gave you Kindprep, and they will delete what was sent. Nothing on your laptop is deleted.'; } catch { $('dataNow').textContent = 'Could not copy. Try again.'; } });
  $('mailGo').addEventListener('click', () => api.openLink(st.news));
  window.DataAsk = { news: '', async first() { await refresh(); if (!st.on || window.RM.S?.dataAsked === ASK) return; await new Promise((done) => { then = done; open(false); }); } };
})();
