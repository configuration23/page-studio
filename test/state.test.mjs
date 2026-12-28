import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { formSchema } from '../dist/model.js';
import { StateStore } from '../dist/state.js';

const form = formSchema.parse({
  slug: 'gen',
  title: 'Тест',
  elements: [
    { id: 'prompt', kind: 'memo', x: 0, y: 0, w: 300, h: 80, props: { value: 'старт' } },
    { id: 'done', kind: 'check', x: 0, y: 100, w: 200, h: 40 },
    { id: 'status', kind: 'status', x: 0, y: 160, w: 200, h: 40 },
  ],
});

test('начальные значения берутся из формы', () => {
  const store = new StateStore(mkdtempSync(join(tmpdir(), 'ps-')));
  const values = store.values(form, 'sid00001');
  assert.equal(values.prompt, 'старт');
  assert.equal(values.done, false);
  assert.deepEqual(values.status, { state: 'idle', text: '' });
});

test('combo: устаревшее значение заменяется первым вариантом', () => {
  const store = new StateStore(mkdtempSync(join(tmpdir(), 'ps-')));
  const withCombo = formSchema.parse({
    slug: 'pick',
    title: 'Выбор',
    elements: [
      {
        id: 'kind',
        kind: 'combo',
        x: 0,
        y: 0,
        w: 300,
        h: 40,
        props: { options: ['Первый', 'Второй'] },
      },
    ],
  });
  assert.equal(store.values(withCombo, 'sid00001').kind, 'Первый');

  // схема не пустит такое значение, но состояние обязано не показывать пустоту:
  // строим объект напрямую, как будто форма осталась с прежних настроек
  const stale = {
    slug: 'pick',
    title: 'Выбор',
    canvas: { width: 960 },
    elements: [
      {
        id: 'kind',
        kind: 'combo',
        x: 0,
        y: 0,
        w: 300,
        h: 40,
        hidden: false,
        disabled: false,
        props: { options: ['Первый', 'Второй'], value: 'старое' },
      },
    ],
    aliases: {},
  };
  assert.equal(store.values(stale, 'sid00002').kind, 'Первый');
});

test('запись и подписка: изменение уходит слушателю', () => {
  const store = new StateStore(mkdtempSync(join(tmpdir(), 'ps-')));
  const received = [];
  const off = store.subscribe('gen', 'sid00001', (change) => received.push(change));
  store.set(form, 'sid00001', 'prompt', 'два');
  store.set(form, 'sid00001', 'done', true);
  off();
  store.set(form, 'sid00001', 'prompt', 'три');
  assert.equal(received.length, 2);
  assert.equal(received[0].id, 'prompt');
  assert.equal(received[1].value, true);
});

test('сессии не видят значения друг друга', () => {
  const store = new StateStore(mkdtempSync(join(tmpdir(), 'ps-')));
  store.set(form, 'sid00001', 'prompt', 'первый');
  assert.equal(store.get(form, 'sid00002', 'prompt'), 'старт');
});

test('состояние переживает перезапуск', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ps-'));
  const first = new StateStore(dir);
  first.set(form, 'sid00001', 'prompt', 'сохранился');

  const second = new StateStore(dir);
  assert.equal(second.get(form, 'sid00001', 'prompt'), 'сохранился');
});

test('неизвестное значение не записать', () => {
  const store = new StateStore(mkdtempSync(join(tmpdir(), 'ps-')));
  assert.throws(() => store.set(form, 'sid00001', 'нет_такого', 1), /нет значения/);
});

test('загруженная сессия: устаревший вариант заменяется допустимым', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ps-'));
  const sid = 'sid00003';
  const oldForm = {
    slug: 'pick',
    title: 'Выбор',
    canvas: { width: 960 },
    elements: [
      {
        id: 'kind',
        kind: 'combo',
        x: 0,
        y: 0,
        w: 300,
        h: 40,
        hidden: false,
        disabled: false,
        props: { options: ['loras', 'Второй'] },
      },
    ],
    aliases: {},
  };
  const first = new StateStore(dir);
  first.set(oldForm, sid, 'kind', 'loras');

  const newForm = {
    ...oldForm,
    elements: [{ ...oldForm.elements[0], props: { options: ['Первый', 'Второй'] } }],
  };
  const second = new StateStore(dir);
  assert.equal(second.values(newForm, sid).kind, 'Первый');
});

test('новый элемент появляется у сессии, которая уже в памяти', () => {
  const store = new StateStore(mkdtempSync(join(tmpdir(), 'ps-')));
  const before = formSchema.parse({
    slug: 'gen',
    title: 'Тест',
    elements: [{ id: 'prompt', kind: 'memo', x: 0, y: 0, w: 300, h: 80 }],
  });
  const after = formSchema.parse({
    slug: 'gen',
    title: 'Тест',
    elements: [
      { id: 'prompt', kind: 'memo', x: 0, y: 0, w: 300, h: 80 },
      { id: 'status', kind: 'status', x: 0, y: 100, w: 200, h: 40 },
    ],
  });

  // сессия создана до публикации нового элемента
  store.set(before, 'sid00001', 'prompt', 'старое');

  const values = store.values(after, 'sid00001');
  assert.deepEqual(values.status, { state: 'idle', text: '' }, 'новый элемент должен появиться');
  assert.doesNotThrow(() => store.set(after, 'sid00001', 'status', { state: 'running', text: 'идёт' }));
  assert.deepEqual(store.values(after, 'sid00001').status, { state: 'running', text: 'идёт' });
});

test('новый элемент появляется у старой сессии, удалённый — исчезает', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ps-'));
  const before = formSchema.parse({
    slug: 'gen',
    title: 'Тест',
    elements: [{ id: 'prompt', kind: 'memo', x: 0, y: 0, w: 300, h: 80 }],
  });
  const first = new StateStore(dir);
  first.set(before, 'sid00001', 'prompt', 'старое');

  const after = formSchema.parse({
    slug: 'gen',
    title: 'Тест',
    elements: [
      { id: 'prompt', kind: 'memo', x: 0, y: 0, w: 300, h: 80 },
      { id: 'trace', kind: 'list', x: 0, y: 100, w: 300, h: 120 },
    ],
  });
  const second = new StateStore(dir);
  const values = second.values(after, 'sid00001');
  assert.equal(values.prompt, 'старое');
  assert.deepEqual(values.trace, []);
  second.set(after, 'sid00001', 'trace', ['строка']);
});

test('старые imageId сбрасываются, галерея получает пустой список', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ps-'));
  mkdirSync(join(dir, 'state'), { recursive: true });
  writeFileSync(
    join(dir, 'state', 'pic.sid00001.json'),
    JSON.stringify({ pic: { imageId: 'abc123' }, gal: [{ imageId: 'abc123' }] }),
    'utf8',
  );
  const withImages = formSchema.parse({
    slug: 'pic',
    title: 'Картинки',
    elements: [
      { id: 'pic', kind: 'image', x: 0, y: 0, w: 300, h: 200 },
      { id: 'gal', kind: 'gallery', x: 0, y: 220, w: 300, h: 200 },
    ],
  });
  const store = new StateStore(dir);
  const values = store.values(withImages, 'sid00001');
  assert.equal(values.pic, null);
  assert.deepEqual(values.gal, []);
});
