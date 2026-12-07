import test from 'node:test';
import assert from 'node:assert/strict';
import { guidePage } from '../dist/help.js';

const html = guidePage();
const chart = html.slice(html.indexOf('id="kind-chart"'), html.indexOf('id="kind-spoiler"'));

test('справка: у диаграммы есть тело запроса', () => {
  assert.ok(chart.includes('Что положить в тело'));
  assert.ok(chart.includes('Как это работает'));
  assert.ok(chart.includes('sections'));
  assert.ok(chart.includes('tasks'));
  assert.ok(chart.includes('milestones'));
  assert.ok(chart.includes('durationDays'));
  assert.ok(chart.includes('2026-01-05'));
});

test('справка: пример диаграммы с задачами и вехами', () => {
  assert.ok(chart.includes('API заявок'));
  assert.ok(chart.includes('Интерфейс'));
  assert.ok(chart.includes('Демо'));
  assert.ok(chart.includes('sid'));
});

test('справка: старых rows/bars у диаграммы не осталось', () => {
  assert.ok(!chart.includes('rows'));
  assert.ok(!chart.includes('bars'));
  assert.ok(!chart.includes('строка-поток'));
});

test('справка: правка диаграммы — секции и задачи, не строки', () => {
  const start = html.indexOf('id="chart-ops"');
  const end = html.indexOf('id="export"');
  const block = html.slice(start, end);
  assert.ok(block.includes('/chart/sections'));
  assert.ok(block.includes('/chart/tasks'));
  assert.ok(block.includes('task.add'));
  assert.ok(!block.includes('/chart/rows'));
  assert.ok(!block.includes('bar.add'));
});

test('справка: у таблицы есть пример тела', () => {
  const table = html.slice(html.indexOf('id="kind-table"'), html.indexOf('id="kind-chart"'));
  assert.ok(table.includes('columns'));
  assert.ok(table.includes('rows'));
});
