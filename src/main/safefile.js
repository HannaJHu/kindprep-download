// Reads a saved file without ever mistaking "locked right now" for "empty".
// Antivirus and sync apps can hold a file for a moment. Then this waits and tries again. A file this app already read or
// saved is remembered, so a short lock in the middle of a call never freezes the app. If it can't be read at all, it
// throws an error marked .unreadable, so nothing starts empty and saves over your work.
const fs = require('fs');
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const known = new Map(); // file -> the text last read or saved

function readSaved(file, { tries = known.has(file) ? 3 : 15, waitMs = known.has(file) ? 40 : 200, keep = true } = {}) {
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
// A damaged file is moved aside once, so nothing in it is lost and it isn't found again. If it can't move, a copy is made.
function keepDamaged(file) {
  const to = `${file}.damaged-${Date.now()}`; known.delete(file);
  try { fs.renameSync(file, to); } catch { try { fs.copyFileSync(file, to); } catch { /* ignore */ } }
}
module.exports = { readSaved, remember, keepDamaged };
