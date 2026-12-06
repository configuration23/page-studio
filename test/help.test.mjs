import test from 'node:test';
import assert from 'node:assert/strict';
import { guidePage } from '../dist/help.js';

const html = guidePage();
const chart = html.slice(html.indexOf('id="kind-chart"'), html.indexOf('id="kind-spoiler"'));

test('справка: у диаграммы есть тело запроса', () => {
  assert.ok(chart.includes('Что положить в тело'));
  assert.ok(chart.includes('Как это работает'));
  assert.ok(chart.includes('milestones'));
  assert.ok(chart.includes('progress'));
  assert.ok(chart.includes('2026-01-10'));
  assert.ok(chart.includes('YYYY-MM-DD'));
});

test('справка: пример диаграммы с полосами и вехами', () => {
  assert.ok(chart.includes('Спринт 1'));
  assert.ok(chart.includes('Релиз'));
  assert.ok(chart.includes('sid'));
});

test('справка: у таблицы есть пример тела', () => {
  const table = html.slice(html.indexOf('id="kind-table"'), html.indexOf('id="kind-chart"'));
  assert.ok(table.includes('columns'));
  assert.ok(table.includes('rows'));
  assert.ok(!table.includes('value\\": \\"значение'));
});
