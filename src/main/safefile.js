// Reads a saved file without ever mistaking "locked right now" for "empty".
// Antivirus and sync apps can hold a file for a moment. Then this waits and tries again. A file this app already read or
// saved is remembered, so a short lock in the middle of a call never freezes the app. If it can't be read at all, it
// throws an error marked .unreadable, so nothing starts empty and saves over your work.
const fs = require('fs');
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const path = require('path');
const known = new Map(); // file -> the text last read or saved
const waiting = new Map(); // file -> newer text that could not be saved yet

function readSaved(file, { tries = known.has(file) ? 3 : 15, waitMs = known.has(file) ? 40 : 200, keep = true } = {}) {
  if (waiting.has(file)) return waiting.get(file); // not on disk yet, but it is the newest
  let last;
  for (let i = 0; i < tries; i++) {
    try { const text = fs.readFileSync(file, 'utf8'); if (keep) known.set(file, text); return text; } catch (e) {
      if (e.code === 'ENOENT') { known.delete(file); return null; } // no file yet
      last = e; if (i < tries - 1) pause(waitMs);
    }
  }
  if (known.has(file)) return known.get(file);
  throw Object.assign(new Error(`Kindprep can't open ${file} right now (${last.code || last.message}).`), { unreadable: true });
}
const remember = (file, text) => known.set(file, text);
// Saves a file: writes a copy first, then swaps it in, so a crash mid-save can't empty it. If another program holds the
// file, the new text is kept in memory and saved again every 2 seconds. A save in the middle of a call never throws.
function writeSaved(file, text) {
  const go = () => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(`${file}.tmp`, text); fs.renameSync(`${file}.tmp`, file); };
  known.set(file, text);
  for (let i = 0; i < 3; i++) { try { go(); waiting.delete(file); return true; } catch { if (i < 2) pause(30); } }
  const first = !waiting.has(file); waiting.set(file, text);
  if (first) { let n = 0; const t = setInterval(() => { if (!waiting.has(file)) { clearInterval(t); return; } flushFile(file); if (++n === 5 && waiting.has(file)) stuck?.(); }, 2000); t.unref?.(); }
  return false;
}
function flushFile(file) {
  const text = waiting.get(file); if (text === undefined) return;
  try { fs.writeFileSync(`${file}.tmp`, text); fs.renameSync(`${file}.tmp`, file); waiting.delete(file); } catch { /* still held: next time */ }
}
const flushSaved = () => { for (const f of [...waiting.keys()]) flushFile(f); return !waiting.size; };
let stuck = null; const onStuck = (fn) => { stuck = fn; }; // still not saved after 10 seconds: say so
// A damaged file is moved aside once, so nothing in it is lost and it isn't found again. If it can't move, a copy is made.
function keepDamaged(file) {
  const to = `${file}.damaged-${Date.now()}`; known.delete(file);
  try { fs.renameSync(file, to); } catch { try { fs.copyFileSync(file, to); } catch { /* ignore */ } }
}
module.exports = { readSaved, writeSaved, flushSaved, onStuck, remember, keepDamaged };
