const fs = require('fs');
const path = require('path');

// Keep existing installs' files and encrypted keys when the app's visible name changes.
function migrateUserData(appDataPath, io = fs) {
  const current = path.join(appDataPath, 'Kindprep');
  const legacy = path.join(appDataPath, 'RecordMee'); // Deliberate: this is the previous app-data folder.
  if (io.existsSync(current) || !io.existsSync(legacy)) return current;
  try {
    io.cpSync(legacy, current, { recursive: true });
    return current;
  } catch {
    // Keep using the original folder if the copy fails, so the user's data remains available.
    return legacy;
  }
}

module.exports = { migrateUserData };
