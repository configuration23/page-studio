import test from 'node:test';
import assert from 'node:assert/strict';
import { renderIndex } from '../dist/render.js';

const items = [
  { slug: 'a', title: 'Короткая', elements: 1, href: '/p/a' },
  { slug: 'b', title: 'Очень длинное название страницы', elements: 12, href: '/p/b' },
];

test('компактный список: счётчик по центру строки', () => {
  const html = renderIndex(items, 'compact', {});
  assert.ok(html.includes('grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr)'));
  assert.ok(html.includes('.index.view-compact .page .meta { grid-column: 2;'));
  assert.ok(html.includes('.index.view-compact .card-state { grid-column: 3;'));
});

test('компактный список: счётчик и статус в разметке', () => {
  const html = renderIndex(items, 'compact', {});
  assert.ok(html.includes('12 элемент(ов)'));
  assert.ok(html.includes('card-state'));
});

test('карточка: логотип справа сверху, текст слева', () => {
  const html = renderIndex(
    [{ slug: 'a', title: 'A', elements: 1, logo: 'a-12345678.png', href: '/p/a' }],
    'cards',
    {},
  );
  assert.ok(html.includes('grid-template-areas'));
  assert.ok(html.includes('"slug logo"'));
  assert.ok(html.includes('.index.view-cards .page-logo {'));
  assert.ok(html.includes('grid-row: 1 / span 3'));
});
