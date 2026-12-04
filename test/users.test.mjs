import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { UserStore, hashPassword, verifyPassword } from '../dist/users.js';

function store() {
  return new UserStore(mkdtempSync(join(tmpdir(), 'ps-users-')));
}

test('пароль: хеш проверяется, чужой — нет', () => {
  const stored = hashPassword('правильный пароль');
  assert.equal(verifyPassword('правильный пароль', stored), true);
  assert.equal(verifyPassword('другой пароль', stored), false);
  assert.equal(verifyPassword('', stored), false);
  assert.equal(verifyPassword('x', 'мусор'), false);
});

test('создание, вход и нормализация логина', () => {
  const users = store();
  const created = users.create({ login: ' Ivan.Petrov ', password: 'пароль-123', role: 'admin', groups: ['ИТ'] });
  assert.equal(created.login, 'ivan.petrov');
  assert.equal(created.role, 'admin');
  assert.deepEqual(created.groups, ['ИТ']);

  assert.equal(users.checkPassword('IVAN.PETROV', 'пароль-123')?.login, 'ivan.petrov');
  assert.equal(users.checkPassword('ivan.petrov', 'неверный'), null);
  assert.equal(users.checkPassword('нет такого', 'пароль-123'), null);
});

test('повтор логина и короткий пароль отклоняются', () => {
  const users = store();
  users.create({ login: 'a1', password: '12345678' });
  assert.throws(() => users.create({ login: 'a1', password: '12345678' }), /уже есть/);
  assert.throws(() => users.create({ login: 'b1', password: '123' }), /короче/);
  assert.throws(() => users.create({ login: 'плохой логин', password: '12345678' }), /логин/);
});

test('правка, выключение и удаление', () => {
  const users = store();
  users.create({ login: 'a1', password: '12345678', groups: ['A'] });
  users.update('a1', { groups: ['B', 'B'], name: '  Имя  ' });
  const updated = users.get('a1');
  assert.deepEqual(updated?.groups, ['B']);
  assert.equal(updated?.name, 'Имя');

  users.update('a1', { disabled: true });
  assert.equal(users.checkPassword('a1', '12345678'), null);

  users.remove('a1');
  assert.equal(users.get('a1'), null);
});

test('наружу не уходят хеши', () => {
  const users = store();
  users.create({ login: 'a1', password: '12345678' });
  const list = users.publicList();
  assert.equal(list.length, 1);
  assert.equal('passwordHash' in list[0], false);
});

test('счётчик админов не считает выключенных', () => {
  const users = store();
  users.create({ login: 'a1', password: '12345678', role: 'admin' });
  users.create({ login: 'b1', password: '12345678', role: 'admin' });
  users.create({ login: 'c1', password: '12345678' });
  assert.equal(users.countAdmins(), 2);
  users.update('b1', { disabled: true });
  assert.equal(users.countAdmins(), 1);
});
