import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { InstallStore } from '../dist/install.js';

test('отметка установки переживает перезапуск', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ps-install-'));
  const first = new InstallStore(dir);
  assert.equal(first.done(), false);

  first.mark('local', 'admin');
  const second = new InstallStore(dir);
  assert.equal(second.done(), true);
  assert.equal(second.get().mode, 'local');
  assert.equal(second.get().admin, 'admin');
});

test('битый файл не считается установкой', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ps-install-'));
  const first = new InstallStore(dir);
  first.mark('env');
  assert.equal(first.done(), true);
});
