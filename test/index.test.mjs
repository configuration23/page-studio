import test from 'node:test';
import assert from 'node:assert/strict';
import { renderIndex } from '../dist/render.js';

const items = [
  { slug: 'a', title: 'Короткая', elements: 1, href: '/p/a' },
  { slug: 'b', title: 'Очень длинное название страницы', elements: 12, href: '/p/b' },
];

test('компактный список: счётчик в фиксированной колонке', () => {
  const html = renderIndex(items, 'compact', {});
  assert.ok(html.includes('grid-template-columns: auto minmax(0, 1fr) 110px 150px'));
  assert.ok(html.includes('.index.view-compact .page .meta { grid-column: 3;'));
  assert.ok(html.includes('.index.view-compact .card-state { grid-column: 4;'));
});

test('компактный список: счётчик и статус в разметке', () => {
  const html = renderIndex(items, 'compact', {});
  assert.ok(html.includes('12 элемент(ов)'));
  assert.ok(html.includes('card-state'));
});
