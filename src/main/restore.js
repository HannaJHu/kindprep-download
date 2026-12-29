// Find my old work. Looks for an earlier copy of the saved-work folder (a backup in Documents, OneDrive, the old
// Windows folder...), says what is in it, and brings it back. Nothing is ever deleted: what the app has now is moved
// to a "before-restore" folder first, and the copy it reads from is only read.
// The button leaves a note and restarts the app; the swap happens at the next start, before any file is open.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const NOTE = 'restore-my-work.json'; const DONE = 'restore-result.json';
// Everything a person typed, recorded or added. Not keys: Windows locks them to one computer, so an old copy can't be opened.
// Not the speech model or the search index: the app makes those again.
const ITEMS = ['settings.json', 'interviews.json', 'attachments.json', 'attachments', 'calls', 'pictures', 'photos', 'library', 'knowledge', 'calendar'];
const SKIP = new Set(['node_modules', '.git', 'src', 'AppData', 'Application Data', 'Cache', 'Code Cache', 'GPUCache', 'models', 'attachments', 'calls', 'pictures', 'library']);
const json = async (f) => { try { const v = JSON.parse((await fsp.readFile(f, 'utf8')).replace(/^\uFEFF/, '')); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; } };
const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

// What is in this folder? null when it is not a saved-work folder.
async function look(dir) {
  const [iv, st] = await Promise.all([json(path.join(dir, 'interviews.json')), json(path.join(dir, 'settings.json'))]);
  const okIv = iv && Array.isArray(iv.interviews); const okSt = st && 'settingsVersion' in st;
  if (!okIv && !okSt) return null;
  const list = okIv ? [...iv.interviews, ...Object.values(iv.drills || {})].filter((x) => x && Array.isArray(x.questions)) : [];
  const answers = list.reduce((n, x) => n + x.questions.filter((q) => q && (q.kept || q.answer || q.draft)).length, 0);
  let calls = 0; try { calls = (await fsp.readdir(path.join(dir, 'calls'))).filter((f) => f.endsWith('.json')).length; } catch { /* none */ }
  let when = 0; for (const f of ['interviews.json', 'settings.json']) try { when = Math.max(when, (await fsp.stat(path.join(dir, f))).mtimeMs); } catch { /* not there */ }
  return { dir, when, interviews: okIv ? iv.interviews.filter((x) => x && x.questions?.length).length : 0, questions: list.reduce((n, x) => n + x.questions.length, 0), answers, calls,
    facts: Boolean(okSt && String(st.factSheet || '').trim().length > 50), voice: okSt && Array.isArray(st.voiceSamples) ? st.voiceSamples.length : 0 };
}
const worth = (f) => Boolean(f && (f.questions || f.calls || f.facts || f.voice));
// Has this app been used for real? The empty About me page and the starter questions don't count.
const used = (f) => Boolean(f && (f.answers || f.calls || f.facts || f.voice));

// Looks in each place and a few folders below it. Best one first. Stops after a while, so it can never hang.
async function find(places, { live = '', deep = 3, ms = 15000, max = 6000 } = {}) {
  const found = new Map(); const seen = new Set(); const end = Date.now() + ms; let n = 0;
  let level = places.filter(Boolean).map((p) => path.resolve(p));
  for (let d = 0; d <= deep && level.length; d++) {
    const next = [];
    for (const dir of level) { // the app's own folder is not an old copy, but a copy pasted inside it is
      const id = dir.toLowerCase(); if (seen.has(id)) continue; seen.add(id);
      if (++n > max || Date.now() > end) return done();
      let names; try { names = await fsp.readdir(dir, { withFileTypes: true }); } catch { continue; } // locked or gone
      if (!(live && same(live, dir)) && names.some((x) => x.isFile() && (x.name === 'interviews.json' || x.name === 'settings.json'))) {
        const f = await look(dir); if (worth(f)) { found.set(id, f); continue; }
      }
      for (const x of names) if (x.isDirectory() && !SKIP.has(x.name) && !/^\$|^before-restore/.test(x.name)) next.push(path.join(dir, x.name));
    }
    level = next;
  }
  return done();
  function done() { return [...found.values()].sort((a, b) => (b.questions + b.calls * 3 + (b.facts ? 5 : 0)) - (a.questions + a.calls * 3 + (a.facts ? 5 : 0)) || b.when - a.when).slice(0, 6); }
}

const ask = (userData, from) => fs.writeFileSync(path.join(userData, NOTE), JSON.stringify({ from }));

// An old copy never brings back an old yes to sharing numbers, or another computer's code. This computer's own answer
// stays. With no answer here yet, Kindprep asks again.
const DATA = ['shareData', 'dataAsked', 'dataId', 'dataSent'];
function keepDataChoice(staged, live) {
  const next = JSON.parse(fs.readFileSync(staged, 'utf8').replace(/^\uFEFF/, '')); let mine = {};
  try { mine = JSON.parse(fs.readFileSync(live, 'utf8').replace(/^\uFEFF/, '')) || {}; } catch { /* none here */ }
  if (!DATA.some((k) => Object.hasOwn(next, k) || Object.hasOwn(mine, k))) return; // nothing about sharing: leave the file exactly as it was
  for (const k of DATA) { delete next[k]; if (Object.hasOwn(mine, k)) next[k] = mine[k]; }
  fs.writeFileSync(staged, JSON.stringify(next, null, 2));
}

// At startup, before anything is open. Copies first; only a complete copy is swapped in. Any problem puts everything back.
function restoreIfAsked(userData, now = new Date()) {
  const note = path.join(userData, NOTE); let from;
  try { from = JSON.parse(fs.readFileSync(note, 'utf8')).from; } catch { return null; }
  try { fs.rmSync(note, { force: true }); } catch { return null; } // the note first, so a problem can never repeat
  const stage = path.join(userData, 'restore-new'); const aside = path.join(userData, `before-restore-${now.toISOString().slice(0, 19).replace(/[:T]/g, '-')}`);
  const moved = []; const placed = []; let out;
  try {
    const rename = (a, b) => { for (let i = 0; ; i++) try { fs.renameSync(a, b); return; } catch (e) { if (i > 12) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250); } }; // the closing app or antivirus may still hold it
    if (!from || same(from, userData)) throw new Error('no folder');
    fs.rmSync(stage, { recursive: true, force: true }); fs.mkdirSync(stage, { recursive: true });
    const items = ITEMS.filter((x) => fs.existsSync(path.join(from, x)));
    if (!items.includes('interviews.json') && !items.includes('settings.json')) throw new Error('nothing to bring back');
    for (const x of items) {
      fs.cpSync(path.join(from, x), path.join(stage, x), { recursive: true });
      if (x === 'interviews.json' || x === 'settings.json') JSON.parse(fs.readFileSync(path.join(stage, x), 'utf8').replace(/^\uFEFF/, '')); // whole, not cut off
    }
    if (items.includes('settings.json')) keepDataChoice(path.join(stage, 'settings.json'), path.join(userData, 'settings.json'));
    fs.mkdirSync(aside, { recursive: true });
    for (const x of items) {
      const live = path.join(userData, x);
      if (fs.existsSync(live)) { rename(live, path.join(aside, x)); moved.push(x); }
      rename(path.join(stage, x), live); placed.push(x);
    }
    out = { ok: true, from, aside: moved.length ? aside : '' };
  } catch (e) {
    for (const x of placed) try { fs.rmSync(path.join(userData, x), { recursive: true, force: true }); } catch { /* the old one is still aside */ }
    for (const x of moved) try { fs.renameSync(path.join(aside, x), path.join(userData, x)); } catch { /* still in the aside folder */ }
    out = { ok: false, from, error: String(e.message || e).slice(0, 200) };
  }
  try { fs.rmSync(stage, { recursive: true, force: true }); if (!fs.readdirSync(aside).length) fs.rmdirSync(aside); } catch { /* ignore */ }
  try { fs.writeFileSync(path.join(userData, DONE), JSON.stringify(out)); } catch { /* only the message is lost */ }
  return out;
}
// How the last restore went, told once.
function result(userData) { const f = path.join(userData, DONE); try { const r = JSON.parse(fs.readFileSync(f, 'utf8')); fs.rmSync(f, { force: true }); return r; } catch { return null; } }

// Where a copy could be on this computer.
function places({ documents, desktop, downloads, home, appData, env = process.env, skipName = /^$/ }) {
  const named = (dir) => { try { return fs.readdirSync(dir).filter((f) => /kindprep|recordmee/i.test(f) && !skipName.test(f)).map((f) => path.join(dir, f)); } catch { return []; } }; // in Roaming, only our own folders
  const out = [...named(appData), documents, desktop, downloads, path.join(home, 'Documents'), path.join(home, 'Desktop'), env.OneDrive, env.OneDriveConsumer, env.OneDriveCommercial];
  const old = path.join(env.SystemDrive || 'C:', path.sep, 'Windows.old', 'Users'); // Windows keeps the old files here for 10 days after a reset
  try { for (const u of fs.readdirSync(old)) out.push(...named(path.join(old, u, 'AppData', 'Roaming')), path.join(old, u, 'Documents')); } catch { /* no reset */ }
  return { list: [...new Set(out.filter(Boolean))] };
}
module.exports = { find, look, worth, used, ask, restoreIfAsked, result, places, ITEMS, NOTE };
