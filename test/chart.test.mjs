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
  sections: [{ title: 'Разработка' }, { title: 'Тесты' }],
  tasks: [
    { section: 'Разработка', title: 'Сбор требований', start: '2026-01-10', end: '2026-02-10', progress: 100, status: 'done' },
    { section: 'Разработка', title: 'Реализация', start: '2026-02-11', end: '2026-05-01', progress: 20, status: 'active' },
    { section: 'Тесты', title: 'Проверки', start: '2026-04-01', end: '2026-06-01', status: 'planned' },
  ],
  milestones: [{ date: '2026-03-01', title: 'Релиз MVP' }],
};

test('секции становятся полосами, задачи — по секциям', () => {
  const data = chartData(value);
  assert.equal(data.lanes.length, 2);
  assert.equal(data.lanes[0].title, 'Разработка');
  assert.equal(data.lanes[0].tasks.length, 2);
  assert.equal(data.lanes[1].tasks.length, 1);
  assert.equal(data.milestones.length, 1);
});

test('задача без секции попадает в «Без раздела»', () => {
  const data = chartData({
    tasks: [{ title: 'Одна', start: '2026-01-01', end: '2026-01-10' }],
  });
  assert.equal(data.lanes.length, 1);
  assert.equal(data.lanes[0].title, 'Без раздела');
});

test('диаграмма рисуется и диапазон считается сам', () => {
  const html = renderPage(form, { plan: value }, {}, {});
  assert.ok(html.includes('<svg class="chart"'));
  assert.ok(html.includes('Разработка'));
  assert.ok(html.includes('Релиз MVP'));
  const data = chartData(value);
  assert.ok(data.from < Date.parse('2026-01-10'));
  assert.ok(data.to > Date.parse('2026-06-01'));
});

test('пустая диаграмма показывает текст из «пусто»', () => {
  const html = renderPage(form, { plan: {} }, {}, {});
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
