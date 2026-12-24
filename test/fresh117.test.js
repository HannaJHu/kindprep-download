// 1.0.17: no project or story twice in one call, even seconds apart; and a small library change no longer rebuilds everything.
const test = require('node:test'); const assert = require('node:assert'); const fs = require('fs'); const os = require('os'); const path = require('path');
const R = require('../src/main/repeat'); const claude = require('../src/main/claude'); const L = require('../src/main/libindex');
const facts = '# Projects\n- Rover Club: I wired a soil sensor to a Raspberry Pi.\n- **Maglev Pod** (2026), magnets and PCB\n## Chip Lab\nI made a sensor chip.\nSkills: Python\nEducation\nI worked with Raspberry Pi a lot.';
const projects = R.projectNames({ factSheet: facts, stories: [{ title: 'The late shipment' }] });
test('project names come from her facts and stories, not from skills or plain sentences', () => {
  assert.deepEqual(projects, ['Rover Club', 'Maglev Pod', 'Chip Lab', 'The late shipment']);
});
test('an answer shown seconds ago uses up its project', () => {
  const u = R.usedUp({ shown: [{ q: 'Tell me about a team.', text: 'So at Rover Club we fixed a sensor.' }], question: 'Tell me about a time you failed.', projects });
  assert.deepEqual(u.list, ['Rover Club']); assert.match(u.text, /ALREADY USED IN THIS CALL: Rover Club/); assert.match(u.text, /NOT USED YET.*Maglev Pod, Chip Lab/);
  const [m] = claude.userTurn([], 'THEM: hi', 'TASK', '', null, [], { question: 'Tell me about a time you failed.' }, u.text);
  assert.ok(m.content.indexOf('ALREADY USED') > m.content.indexOf('CALL TRANSCRIPT')); assert.ok(m.content.endsWith('TASK'));
});
test('what she said counts too; asking by name, or the same question again, does not block it', () => {
  assert.deepEqual(R.usedUp({ said: ['I was on the maglev pod team for a year'], question: 'Why us?', projects }).list, ['Maglev Pod']);
  assert.deepEqual(R.usedUp({ shown: [{ q: 'a', text: 'Rover Club was fun' }], question: 'What did you do at Rover Club?', projects }).list, []);
  assert.equal(R.usedUp({ shown: [{ q: 'Why us?', text: 'Rover Club' }], question: 'why us', projects }), null);
  assert.equal(R.usedUp({ question: 'Why us?', projects }), null);
});
test('notes about a used project go last and are marked', () => {
  const n = R.freshFirst([{ title: 'Chat', text: 'rover club soil sensor' }, { title: 'Chat', text: 'chip lab' }], ['Rover Club']);
  assert.equal(n[0].text, 'chip lab'); assert.match(n[1].title, /ALREADY USED/);
});
const docs = (n, extra = []) => [...Array.from({ length: n }, (_, i) => ({ title: `Chat ${i}`, text: `piece ${i} about topic${i} and weather` })), ...extra];
test('one new chat: the saved index is reused, only the change is added, and it survives saving again', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ix-')), 'library-index.json');
  const a = L.piecesOf(docs(300)); L.saveIndex(file, a, L.buildIndex(a));
  // two removed, one edited, one new, and the order changed
  const next = [{ title: 'New', text: 'zebra crossing sensor' }, ...docs(300).filter((_, i) => i !== 5 && i !== 6)]; next[20] = { title: 'Edited', text: 'giraffe amplifier' };
  const b = L.piecesOf(next); assert.equal(L.loadIndex(file, b), null);
  let early = null; const ms = await L.updateIndexAsync(file, b, { onReady: (m) => { early = L.searchIndex(m, b, 'topic200')[0].text; } });
  assert.match(early, /topic200/); assert.equal(ms.documentCount, b.count);
  const has = (m, p, q) => L.searchIndex(m, p, q).map((x) => x.text).join('|');
  for (const [m, p] of [[ms, b], (() => { L.saveIndex(file, b, ms); const c = L.piecesOf(next); return [L.loadIndex(file, c), c]; })()]) {
    assert.match(has(m, p, 'zebra'), /zebra crossing/); assert.match(has(m, p, 'giraffe'), /giraffe/); assert.match(has(m, p, 'topic299'), /topic299 /); assert.doesNotMatch(has(m, p, 'topic5'), /topic5 /);
  }
  assert.equal(await L.updateIndexAsync(file, L.piecesOf(docs(3).map((d) => ({ ...d, text: `other ${d.text}` })))), null); // mostly different: build fresh
});
