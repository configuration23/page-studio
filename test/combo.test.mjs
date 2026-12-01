import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ComboOptionsStore, validateOptions } from '../dist/combo.js';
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
