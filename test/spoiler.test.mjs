import test from 'node:test';
import assert from 'node:assert/strict';
import { formSchema } from '../dist/model.js';
import { renderPage } from '../dist/render.js';

test('спойлер рисуется свёрнутым и раскрытым', () => {
  const closed = formSchema.parse({
    slug: 's',
    title: 'S',
    canvas: { width: 800 },
    elements: [
      {
        id: 'more',
        kind: 'spoiler',
        x: 0,
        y: 0,
        w: 400,
        h: 100,
        label: 'Подробности',
        props: { text: 'Скрытый **текст**', format: 'markdown' },
      },
    ],
  });
  const closedHtml = renderPage(closed, {}, {}, {});
  assert.ok(closedHtml.includes('<details class="spoiler">'));
  assert.ok(closedHtml.includes('<summary>Подробности</summary>'));
  assert.ok(closedHtml.includes('<strong>текст</strong>'));

  const opened = formSchema.parse({
    slug: 's',
    title: 'S',
    canvas: { width: 800 },
    elements: [
      {
        id: 'more',
        kind: 'spoiler',
        x: 0,
        y: 0,
        w: 400,
        h: 100,
        label: 'Подробности',
        props: { text: 'Текст', open: true },
      },
    ],
  });
  assert.ok(renderPage(opened, {}, {}, {}).includes('<details class="spoiler" open>'));
});

test('текст спойлера экранируется', () => {
  const form = formSchema.parse({
    slug: 's',
    title: 'S',
    canvas: { width: 800 },
    elements: [
      {
        id: 'more',
        kind: 'spoiler',
        x: 0,
        y: 0,
        w: 400,
        h: 100,
        label: 'Подробности',
        props: { text: '<script>alert(1)</script>' },
      },
    ],
  });
  const html = renderPage(form, {}, {}, {});
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('&lt;script&gt;'));
});
