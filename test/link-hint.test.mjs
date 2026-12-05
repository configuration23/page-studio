import test from 'node:test';
import assert from 'node:assert/strict';
import { formSchema, KINDS } from '../dist/model.js';
import { renderPage } from '../dist/render.js';

test('виды: ссылка и подсказка на месте', () => {
  assert.ok(KINDS.includes('link'));
  assert.ok(KINDS.includes('hint'));
});

test('адрес ссылки: только http(s) или путь от корня', () => {
  const base = { slug: 'l', title: 'L', canvas: { width: 960 } };
  const element = (href) => ({
    id: 'go',
    kind: 'link',
    x: 0,
    y: 0,
    w: 200,
    h: 40,
    props: { href },
  });

  assert.equal(formSchema.safeParse({ ...base, elements: [element('https://example.com')] }).success, true);
  assert.equal(formSchema.safeParse({ ...base, elements: [element('/pages')] }).success, true);
  assert.equal(formSchema.safeParse({ ...base, elements: [element('javascript:alert(1)')] }).success, false);

  assert.equal(formSchema.safeParse({ ...base, link: 'https://example.com', elements: [element('/pages')] }).success, true);
  assert.equal(formSchema.safeParse({ ...base, link: 'javascript:alert(1)', elements: [element('/pages')] }).success, false);
});

test('пустая страница допустима и показывает заглушку', () => {
  const form = formSchema.parse({ slug: 'e', title: 'E', canvas: { width: 960 }, elements: [] });
  const html = renderPage(form, {}, {}, {});
  assert.ok(html.includes('Страница пуста'));
});

test('страница рисует ссылку и подсказку', () => {
  const form = formSchema.parse({
    slug: 'l',
    title: 'L',
    canvas: { width: 960 },
    elements: [
      { id: 'go', kind: 'link', x: 0, y: 0, w: 200, h: 40, label: 'Документация', props: { href: 'https://example.com/doc' } },
      {
        id: 'tip',
        kind: 'hint',
        x: 220,
        y: 0,
        w: 40,
        h: 40,
        props: { text: 'Как заполнить', place: 'right', trigger: 'click' },
      },
    ],
  });
  const html = renderPage(form, {}, {}, {});
  assert.ok(html.includes('href="https://example.com/doc"'));
  assert.ok(html.includes('target="_blank"'));
  assert.ok(html.includes('class="hint-wrap hint-right"'));
  assert.ok(html.includes('data-trigger="click"'));
  assert.ok(html.includes('Как заполнить'));
});
