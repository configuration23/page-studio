import test from 'node:test';
import assert from 'node:assert/strict';
import { formSchema } from '../dist/model.js';
import { renderPage } from '../dist/render.js';

test('оформление элемента: фон, рамка и выравнивание', () => {
  const form = formSchema.parse({
    slug: 'd',
    title: 'D',
    canvas: { width: 800, height: 400 },
    elements: [
      {
        id: 'text',
        kind: 'label',
        x: 10,
        y: 10,
        w: 400,
        h: 80,
        props: {
          text: 'Привет',
          bg: '#ffeecc',
          border: true,
          borderColor: '#ff0000',
          corners: 'round',
          align: 'center',
        },
      },
    ],
  });
  const html = renderPage(form, {}, {}, {});
  assert.ok(html.includes('background:#ffeecc'));
  assert.ok(html.includes('border:1px solid #ff0000'));
  assert.ok(html.includes('text-align:center'));
  assert.ok(html.includes('box-sizing:border-box'));
  assert.ok(html.includes('padding:8px'));
  assert.ok(/class="el[^"]*el-corners-round/.test(html));
});

test('без оформления лишних стилей нет', () => {
  const form = formSchema.parse({
    slug: 'd',
    title: 'D',
    canvas: { width: 800, height: 400 },
    elements: [{ id: 'text', kind: 'label', x: 0, y: 0, w: 200, h: 40, props: { text: 'X' } }],
  });
  const html = renderPage(form, {}, {}, {});
  assert.ok(!/style="left:[^"]*background:/.test(html));
  assert.ok(!/style="left:[^"]*border:1px solid/.test(html));
});

test('прямые углы: класс square и без радиуса', () => {
  const form = formSchema.parse({
    slug: 'd',
    title: 'D',
    canvas: { width: 800, height: 400 },
    elements: [
      { id: 'text', kind: 'label', x: 0, y: 0, w: 200, h: 40, props: { text: 'X', corners: 'square', border: true } },
    ],
  });
  const html = renderPage(form, {}, {}, {});
  assert.ok(/class="el[^"]*el-corners-square/.test(html));
  assert.ok(!/class="el[^"]*el-corners-round/.test(html));
});