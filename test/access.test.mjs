import test from 'node:test';
import assert from 'node:assert/strict';
import { LoginBackoff, DEFAULT_BACKOFF } from '../dist/backoff.js';
import { SessionStore } from '../dist/sessions.js';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('задержка включается после порога и растёт', () => {
  const backoff = new LoginBackoff(() => ({ after: 3, baseMs: 1000, factor: 2, maxMs: 8000 }));
  assert.equal(backoff.waitMs('a|1'), 0);

  backoff.fail('a|1');
  backoff.fail('a|1');
  assert.equal(backoff.waitMs('a|1'), 0, 'до порога не ждём');

  backoff.fail('a|1');
  const first = backoff.waitMs('a|1');
  assert.ok(first > 500 && first <= 1000, `первая пауза ~1 с, а не ${first}`);

  backoff.fail('a|1');
  backoff.fail('a|1');
  const later = backoff.waitMs('a|1');
  assert.ok(later > first, 'следующая пауза больше');

  for (let i = 0; i < 10; i += 1) backoff.fail('a|1');
  assert.ok(backoff.waitMs('a|1') <= 8000, 'предел соблюдается');
});

test('успешный вход сбрасывает задержку', () => {
  const backoff = new LoginBackoff(() => ({ ...DEFAULT_BACKOFF, after: 1 }));
  backoff.fail('b|2');
  assert.ok(backoff.waitMs('b|2') > 0);
  backoff.reset('b|2');
  assert.equal(backoff.waitMs('b|2'), 0);
});

test('сессии: создание, чтение, отзыв по пользователю', () => {
  const sessions = new SessionStore(mkdtempSync(join(tmpdir(), 'ps-sess-')));
  const id = sessions.create('ivan', 60_000);
  assert.equal(sessions.get(id)?.login, 'ivan');

  const second = sessions.create('ivan', 60_000);
  sessions.destroyUser('ivan');
  assert.equal(sessions.get(id), null);
  assert.equal(sessions.get(second), null);

  const third = sessions.create('petr', 60_000);
  sessions.destroy(third);
  assert.equal(sessions.get(third), null);
});

test('сессия с истёкшим сроком не читается', () => {
  const sessions = new SessionStore(mkdtempSync(join(tmpdir(), 'ps-sess-')));
  const id = sessions.create('ivan', -1000);
  assert.equal(sessions.get(id), null);
});
