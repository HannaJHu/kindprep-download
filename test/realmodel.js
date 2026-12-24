// Not part of npm test. The Windows build runs it: downloads the free speech model for real, unpacks it and checks it is complete.
const os = require('os'); const fs = require('fs'); const path = require('path');
const stt = require('../src/main/localstt');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kp-model-'));
stt.downloadModel(dir, () => {}).then(() => { if (!stt.modelReady(dir)) throw new Error('the model is not complete'); console.log('Speech model downloaded and ready.'); })
  .catch((e) => { console.error(`Speech model failed: ${e.message}`); process.exit(1); });
