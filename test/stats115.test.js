// 1.0.15: pace only counts words with a known speaking time, and days are days on her clock.
const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const os = require('os'); const path = require('path');
const { summary, streak } = require('../src/main/stats');
test('an old call without timing does not blow up words per minute', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'st-')); const say = (n) => Array(n).fill('word').join(' ');
  fs.writeFileSync(path.join(dir, 'a.json'), JSON.stringify({ startedAt: '2026-12-01T12:00:00Z', transcript: `ME: ${say(3000)}` }));
  const s = summary({ interviews: { interviews: [{ company: 'A', questions: [{ text: 'q', attempts: [{ at: '2026-12-01T12:00:00Z', transcript: say(140), seconds: 60 }] }] }] }, callsDir: dir });
  assert.equal(s.wpm, 140); assert.equal(s.totalWords, 3140);
});
test('afternoon and evening of one local day count as one day', () => {
  const at = (h) => new Date(2026, 11, 16, h).toISOString(); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'st-'));
  const s = summary({ interviews: { interviews: [{ company: 'A', questions: [{ text: 'q', attempts: [{ at: at(15), transcript: 'a', seconds: 5 }, { at: at(18), transcript: 'a', seconds: 5 }, { at: at(23), transcript: 'a', seconds: 5 }] }] }] }, callsDir: dir, today: new Date(2026, 11, 16, 23, 30) });
  assert.equal(s.streak, 1); assert.equal(streak(['2026-12-15', '2026-12-16'], new Date(2026, 11, 17, 8)), 2);
});
