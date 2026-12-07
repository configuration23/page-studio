import test from 'node:test';
import assert from 'node:assert/strict';
import { formSchema } from '../dist/model.js';
import { chartData, renderPage } from '../dist/render.js';

const form = formSchema.parse({
  slug: 'c',
  title: 'C',
  canvas: { width: 960, height: 600 },
  elements: [
    { id: 'plan', kind: 'chart', x: 0, y: 0, w: 880, h: 300, props: { empty: 'Нет плана' } },
  ],
});

const value = {
  from: '2026-01-01',
  to: '2026-06-30',
  rows: [
    {
      title: 'Разработка',
      bars: [
        { title: 'Сбор требований', start: '2026-01-10', end: '2026-02-10', progress: 0.5 },
        { title: 'Реализация', start: '2026-02-11', end: '2026-05-01', progress: 0.2 },
      ],
    },
    { title: 'Тесты', bars: [{ title: 'Проверки', start: '2026-04-01', end: '2026-06-01' }] },
  ],
  milestones: [{ date: '2026-03-01', title: 'Релиз MVP' }],
};

test('данные диаграммы нормализуются', () => {
  const data = chartData(value);
  assert.equal(data.rows.length, 2);
  assert.equal(data.rows[0].bars?.length, 2);
  assert.equal(data.milestones.length, 1);
  assert.ok(data.from < Date.parse('2026-01-01'));
  assert.ok(data.to > Date.parse('2026-06-30'));
});

test('битые даты и лишние строки отбрасываются', () => {
  const data = chartData({
    rows: [
      { title: 'ok', bars: [{ start: '2026-01-01', end: '2026-02-01' }, { start: 'мусор', end: 'тоже' }] },
      { title: 'нет полос', bars: [] },
    ],
    milestones: [{ date: 'не дата', title: 'x' }],
  });
  assert.equal(data.rows.length, 2);
  assert.equal(data.rows[0].bars?.length, 2);
  assert.equal(data.milestones.length, 0);
});

test('диаграмма рисуется как SVG', () => {
  const html = renderPage(form, { plan: value }, {}, {});
  assert.ok(html.includes('<svg class="chart"'));
  assert.ok(html.includes('Разработка'));
  assert.ok(html.includes('Релиз MVP'));
  assert.ok(html.includes('today') || html.includes('grid'));
});

test('пустая диаграмма показывает текст из настроек', () => {
  const html = renderPage(form, {}, {}, {});
  assert.ok(html.includes('Нет плана'));
});

test('подпись диаграммы показывается названием сверху', () => {
  const withLabel = formSchema.parse({
    slug: 'c',
    title: 'C',
    canvas: { width: 960, height: 600 },
    elements: [
      { id: 'plan', kind: 'chart', x: 0, y: 0, w: 880, h: 300, label: 'План проекта', props: {} },
    ],
  });
  const html = renderPage(withLabel, { plan: value }, {}, {});
  assert.ok(html.includes('<div class="cap">План проекта</div>'));
  assert.ok(html.includes('<div class="chart-box">'));
  assert.ok(html.includes('<svg class="chart"'));
});

test('пустая диаграмма тоже показывает подпись', () => {
  const withLabel = formSchema.parse({
    slug: 'c',
    title: 'C',
    canvas: { width: 960, height: 600 },
    elements: [
      { id: 'plan', kind: 'chart', x: 0, y: 0, w: 880, h: 300, label: 'План проекта', props: { empty: 'Нет плана' } },
    ],
  });
  const html = renderPage(withLabel, {}, {}, {});
  assert.ok(html.includes('<div class="cap">План проекта</div>'));
  assert.ok(html.includes('Нет плана'));
});