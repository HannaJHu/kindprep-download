const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { migrateUserData } = require('../src/main/migrate-user-data');

// These RecordMee paths are deliberate fixtures for the 1.0.1-to-1.0.2 data migration.
test('copies the old app data into Kindprep and keeps the backup', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kindprep-migration-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const oldData = path.join(root, 'RecordMee');
  fs.mkdirSync(path.join(oldData, 'nested'), { recursive: true });
  fs.writeFileSync(path.join(oldData, 'nested', 'settings.json'), '{"saved":true}');
  fs.writeFileSync(path.join(oldData, 'keys.json'), 'encrypted key bytes');

  const selected = migrateUserData(root);
  assert.equal(selected, path.join(root, 'Kindprep'));
  assert.equal(fs.readFileSync(path.join(selected, 'nested', 'settings.json'), 'utf8'), '{"saved":true}');
  assert.equal(fs.readFileSync(path.join(selected, 'keys.json'), 'utf8'), 'encrypted key bytes');
  assert.equal(fs.existsSync(path.join(oldData, 'keys.json')), true);
});

test('keeps using the old folder if copying fails', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kindprep-migration-fail-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'RecordMee'));
  const io = { ...fs, existsSync: fs.existsSync, cpSync() { throw new Error('copy failed'); } };
  assert.equal(migrateUserData(root, io), path.join(root, 'RecordMee'));
});

test('uses existing Kindprep data without overwriting it', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kindprep-migration-existing-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'RecordMee'));
  fs.mkdirSync(path.join(root, 'Kindprep'));
  fs.writeFileSync(path.join(root, 'Kindprep', 'current.txt'), 'new');
  assert.equal(migrateUserData(root), path.join(root, 'Kindprep'));
  assert.equal(fs.existsSync(path.join(root, 'Kindprep', 'current.txt')), true);
});
