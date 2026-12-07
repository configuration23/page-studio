import test from 'node:test';
import assert from 'node:assert/strict';
import { ChartError, applyChartOps, chartVersion, normalizeChart } from '../dist/chartops.js';

const base = {
  from: '2026-01-01',
  to: '2026-06-30',
  rows: [{ title: 'Разработка', bars: [{ title: 'Спринт 1', start: '2026-01-10', end: '2026-02-01' }] }],
  milestones: [{ date: '2026-05-01', title: 'Релиз' }],
};

const ids = (value) => normalizeChart(value);

test('нормализация выдаёт постоянные id', () => {
  const chart = ids(base);
  assert.equal(chart.rows[0].id, 'r1');
  assert.equal(chart.rows[0].bars[0].id, 'b1');
  assert.equal(chart.milestones[0].id, 'm1');
});

test('добавление и правка строки и полосы', () => {
  let { value } = applyChartOps(base, [{ op: 'row.add', title: 'Тесты' }]);
  assert.equal(value.rows.length, 2);
  const rowId = value.rows[1].id;

  ({ value } = applyChartOps(value, [
    { op: 'row.update', row: rowId, set: { title: 'Проверка' } },
    { op: 'bar.add', row: rowId, title: 'Регресс', start: '2026-03-01', end: '2026-04-01', progress: 0.5 },
  ]));
  assert.equal(value.rows[1].title, 'Проверка');
  assert.equal(value.rows[1].bars[0].progress, 0.5);

  const barId = value.rows[1].bars[0].id;
  ({ value } = applyChartOps(value, [
    { op: 'bar.update', row: rowId, bar: barId, set: { end: '2026-04-15', color: '#2ea043' } },
  ]));
  assert.equal(value.rows[1].bars[0].end, '2026-04-15');
  assert.equal(value.rows[1].bars[0].color, '#2ea043');

  // поиск по названию
  ({ value } = applyChartOps(value, [{ op: 'bar.delete', row: 'Проверка', bar: 'Регресс' }]));
  assert.equal(value.rows[1].bars.length, 0);
});

test('вехи: добавление, правка, удаление', () => {
  let { value } = applyChartOps(base, [{ op: 'milestone.add', date: '2026-06-01', title: 'Демо' }]);
  assert.equal(value.milestones.length, 2);
  const id = value.milestones[1].id;

  ({ value } = applyChartOps(value, [{ op: 'milestone.update', milestone: id, set: { date: '2026-06-02' } }]));
  assert.equal(value.milestones[1].date, '2026-06-02');

  ({ value } = applyChartOps(value, [{ op: 'milestone.delete', milestone: 'Демо' }]));
  assert.equal(value.milestones.length, 1);
});

test('сдвиг полос и вех', () => {
  const { value } = applyChartOps(base, [{ op: 'shift', section: 'all', days: 7 }]);
  assert.equal(value.rows[0].bars[0].start, '2026-01-17');
  assert.equal(value.milestones[0].date, '2026-05-08');
  assert.equal(value.from, '2026-01-08');
});

test('ошибки: даты, цвет, прогресс, неизвестная операция', () => {
  assert.throws(() => applyChartOps(base, [{ op: 'bar.add', row: 'r1', title: 'X', start: '2026-02-01', end: '2026-01-01' }]), ChartError);
  assert.throws(() => applyChartOps(base, [{ op: 'bar.update', row: 'r1', bar: 'b1', set: { color: 'red' } }]), ChartError);
  assert.throws(() => applyChartOps(base, [{ op: 'bar.update', row: 'r1', bar: 'b1', set: { progress: 2 } }]), ChartError);
  assert.throws(() => applyChartOps(base, [{ op: 'nope' }]), ChartError);
});

test('неоднозначность по названию — 409', () => {
  const value = {
    rows: [
      { title: 'A', bars: [] },
      { title: 'A', bars: [] },
    ],
    milestones: [],
  };
  try {
    applyChartOps(value, [{ op: 'row.delete', row: 'A' }]);
    assert.fail('должно было упасть');
  } catch (error) {
    assert.equal(error.status, 409);
    assert.equal(error.details.candidates.length, 2);
  }
});

test('версия меняется вместе с данными', () => {
  const first = chartVersion(base);
  const second = chartVersion(applyChartOps(base, [{ op: 'row.add', title: 'X' }]).value);
  assert.notEqual(first, second);
  assert.equal(first, chartVersion(base));
});
