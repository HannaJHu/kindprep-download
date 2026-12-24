// Delete all my data (Settings, Help). The button leaves a note and restarts the app; the data goes at the next start,
// before anything has those files open.
const fs = require('fs');
const path = require('path');
const { userDataDir } = require('./migrate-user-data');
const NOTE = 'delete-all-my-data';
const ask = (userData) => fs.writeFileSync(path.join(userData, NOTE), new Date().toISOString());

function wipeIfAsked(appData) {
  const d = userDataDir(appData); // only this app's own folder
  if (!fs.existsSync(path.join(d, NOTE))) return null;
  const left = [];
  const rm = (p) => { try { fs.rmSync(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { left.push(p); } };
  rm(path.join(d, NOTE)); // the note first, so a file that will not go can never cause a second wipe later
  for (const f of fs.readdirSync(d)) rm(path.join(d, f));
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
