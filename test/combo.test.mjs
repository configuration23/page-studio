import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ComboOptionsStore, sameOptions, validateOptions } from '../dist/combo.js';
import { formSchema, methodsOf } from '../dist/model.js';

test('варианты: пустая строка, повтор и слишком длинная строка не проходят', () => {
  assert.ok('error' in validateOptions(['a', '']));
  assert.ok('error' in validateOptions(['a', 'a']));
  assert.ok('error' in validateOptions(['a'.repeat(81)]));
  assert.ok('error' in validateOptions('строка'));
  assert.ok('error' in validateOptions([1, 2]));

  const ok = validateOptions(['  Первый ', 'Второй']);
  assert.deepEqual(ok, { options: ['Первый', 'Второй'] });
});

test('варианты хранятся отдельно от сессий и чистятся при удалении', () => {
  const store = new ComboOptionsStore(mkdtempSync(join(tmpdir(), 'ps-combo-')));
  assert.equal(store.get('page', 'pick'), null);

  store.set('page', 'pick', ['A', 'B']);
  assert.deepEqual(store.get('page', 'pick'), ['A', 'B']);

  store.set('other', 'pick', ['C']);
  store.removeForm('page');
  assert.equal(store.get('page', 'pick'), null);
  assert.deepEqual(store.get('other', 'pick'), ['C']);
});

test('старый список бэкенда блокируется после правки вариантов в форме', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ps-combo-'));
  const store = new ComboOptionsStore(dir);
  store.set('page', 'pick', ['MiT', 'ZiT']);
  store.removeElement('page', 'pick');
  store.block('page', 'pick', ['MiT', 'ZiT']);
  assert.equal(store.get('page', 'pick'), null);

  const loaded = new ComboOptionsStore(dir);
  assert.deepEqual(loaded.getBlocked('page', 'pick'), ['MiT', 'ZiT']);
  loaded.removeForm('page');
  assert.equal(loaded.getBlocked('page', 'pick'), null);

  assert.equal(sameOptions(['a', 'b'], ['a', 'b']), true);
  assert.equal(sameOptions(['a', 'b'], ['b', 'a']), false);
  assert.equal(sameOptions(['a'], ['a', 'b']), false);
});

test('у выбора есть методы списка вариантов', () => {
  const form = formSchema.parse({
    slug: 'gen',
    title: 'Тест',
    elements: [
      {
        id: 'pick',
        kind: 'combo',
        x: 0,
        y: 0,
        w: 200,
        h: 40,
        props: { options: ['A', 'B'] },
      },
    ],
  });
  const names = methodsOf(form).map((m) => m.name);
  assert.ok(names.includes('gen.options_pick'));
  assert.ok(names.includes('gen.post_options_pick'));
});
