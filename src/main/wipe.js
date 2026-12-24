// Delete all my data (Settings, Help). The button leaves a note and restarts the app; the data goes at the next start,
// before anything has those files open. The old RecordMee folder (the backup from the name change) goes too,
// so nothing is copied back from it.
const fs = require('fs');
const path = require('path');
const NOTE = 'delete-all-my-data';
const ask = (userData) => fs.writeFileSync(path.join(userData, NOTE), new Date().toISOString());

function wipeIfAsked(appData) {
  const dirs = ['Kindprep', 'RecordMee'].map((d) => path.join(appData, d));
  if (!dirs.some((d) => fs.existsSync(path.join(d, NOTE)))) return null;
  const left = [];
  const rm = (p) => { try { fs.rmSync(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { left.push(p); } };
  for (const d of dirs) {
    rm(path.join(d, NOTE)); // the note first, so a file that will not go can never cause a second wipe later
    if (fs.existsSync(d)) for (const f of fs.readdirSync(d)) rm(path.join(d, f));
  }
  try { fs.rmdirSync(dirs[1]); } catch { /* not there, or not empty */ }
  fs.mkdirSync(dirs[0], { recursive: true }); // it exists, so the old folder is never copied in again
  return { left };
}

// Pictures no question uses any more (their question or interview was deleted, and Undo is long gone).
// Only when interviews.json reads fine and there is no damaged copy that may still need them.
function sweepPictures(userData, now = Date.now()) {
  let used; const dir = path.join(userData, 'pictures');
  try {
    used = fs.readFileSync(path.join(userData, 'interviews.json'), 'utf8');
    if (!Array.isArray(JSON.parse(used).interviews) || fs.readdirSync(userData).some((f) => /^interviews\.json\.damaged/.test(f))) return 0;
  } catch { return 0; }
  let n = 0; let names = []; try { names = fs.readdirSync(dir); } catch { return 0; }
  for (const f of names) try {
    const p = path.join(dir, f); const st = fs.statSync(p);
    if (st.isFile() && now - st.mtimeMs > 24 * 3600e3 && !used.includes(JSON.stringify(f))) { fs.unlinkSync(p); n++; }
  } catch { /* next time */ }
  return n;
}
module.exports = { ask, wipeIfAsked, sweepPictures, NOTE };
