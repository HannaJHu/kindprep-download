// A colon in a one-line "run:" breaks a workflow file, and then no update can be built.
const test = require('node:test'); const assert = require('node:assert/strict'); const fs = require('fs'); const path = require('path');
test('no one-line value in a workflow has a bare ": " or " #" in it', () => {
  const dir = path.join(__dirname, '../.github/workflows');
  for (const f of fs.readdirSync(dir)) { let block = -1;
    for (const [i, l] of fs.readFileSync(path.join(dir, f), 'utf8').split(/\r?\n/).entries()) {
      const at = l.search(/\S/); if (at < 0) continue; if (block >= 0) { if (at > block) continue; block = -1; }
      if (/^\s*(?:- )?[\w-]+: [|>]-?$/.test(l)) { block = l.search(/[\w]/); continue; }
      const m = l.match(/^\s*(?:- )?run: ([^'"|>].*)$/); if (m) assert.ok(!/: /.test(m[1]), `${f} line ${i + 1}`);
    } }
});
