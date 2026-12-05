import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SnapshotStore } from '../dist/snapshot.js';

function empty() {
  return {
    app: 'page-studio',
    version: 1,
    pages: [],
    settings: {},
    targets: {},
    users: [],
    combos: {},
    pageState: {},
  };
}

test('снимок создаётся, читается и переживает перезапуск', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ps-snap-'));
  const store = new SnapshotStore(dir);
  const name = store.create(empty(), 'тест');
  assert.match(name, /^snapshot-.*\.json$/);

  const again = new SnapshotStore(dir);
  const list = again.list();
  assert.equal(list.length, 1);
  const snapshot = again.read(name);
  assert.equal(snapshot?.note, 'тест');
  assert.equal(snapshot?.app, 'page-studio');
});

test('снимков не больше десяти', () => {
  const store = new SnapshotStore(mkdtempSync(join(tmpdir(), 'ps-snap-')));
  for (let i = 0; i < 14; i += 1) store.create(empty(), `снимок ${i}`);
  assert.ok(store.list().length <= 10, `осталось ${store.list().length}`);
});

test('чужое имя файла не читается', () => {
  const store = new SnapshotStore(mkdtempSync(join(tmpdir(), 'ps-snap-')));
  assert.equal(store.read('../secret.json'), null);
  assert.equal(store.read('нет-такого.json'), null);
});
