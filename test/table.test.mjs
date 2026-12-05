import test from 'node:test';
import assert from 'node:assert/strict';
import { formSchema } from '../dist/model.js';
import { renderPage, tableData } from '../dist/render.js';

const form = formSchema.parse({
  slug: 't',
  title: 'T',
  canvas: { width: 960 },
  elements: [
    { id: 'grid', kind: 'table', x: 0, y: 0, w: 800, h: 400, props: { empty: 'Нет данных' } },
  ],
});

const value = {
  columns: [
    { key: 'id', title: '№', align: 'right', width: 60 },
    { key: 'name', title: 'Имя' },
    { key: 'date', title: 'Дата', format: 'date' },
  ],
  rows: [
    { id: 1, name: 'Первый', date: '2026-01-02' },
    { id: 2, name: 'Второй', date: '2026-02-03' },
  ],
  total: 2,
};

test('таблица рисуется из значения', () => {
  const html = renderPage(form, { grid: value }, {}, {});
  assert.ok(html.includes('data-table="') || html.includes('tbl-data'));
  assert.ok(html.includes('data-key="id"'));
  assert.ok(html.includes('class="ta-right"'));
  assert.ok(html.includes('Первый'));
  assert.ok(html.includes('всего: 2'));
});

test('пустая таблица показывает текст из настроек', () => {
  const html = renderPage(form, {}, {}, {});
  assert.ok(html.includes('Нет данных'));
});

test('данные таблицы нормализуются и ограничиваются', () => {
  const normalized = tableData({
    columns: [{ key: 'a', title: 'A' }, { bogus: true }, { key: 'b' }],
    rows: Array.from({ length: 600 }, (_, i) => ({ a: i, b: i })),
  });
  assert.equal(normalized.columns.length, 2);
  assert.equal(normalized.rows.length, 500);
  assert.equal(normalized.columns[0].align, 'left');
});

test('битые данные таблицы не роняют страницу', () => {
  const html = renderPage(form, { grid: { columns: 'нет', rows: 5 } }, {}, {});
  assert.ok(html.includes('Нет данных'));
});
