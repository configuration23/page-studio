import test from 'node:test';
import assert from 'node:assert/strict';
import { ChartError, applyChartOps, chartVersion, normalizeChart } from '../dist/chartops.js';

const base = {
  sections: [{ id: 's1', title: 'Спринт 1' }],
  tasks: [
    {
      id: 't1',
      section: 's1',
      title: 'API заявок',
      start: '2026-01-05',
      end: '2026-01-16',
      progress: 50,
      status: 'active',
    },
  ],
  milestones: [{ id: 'm1', date: '2026-01-30', title: 'Демо' }],
};

test('нормализация выдаёт постоянные id', () => {
  const chart = normalizeChart({
    sections: [{ title: 'Спринт 1' }],
    tasks: [{ section: 'Спринт 1', title: 'API', start: '2026-01-05', durationDays: 5 }],
    milestones: [{ date: '2026-01-30', title: 'Демо' }],
  });
  assert.equal(chart.sections[0].id, 's1');
  assert.equal(chart.tasks[0].id, 't1');
  assert.equal(chart.tasks[0].end, '2026-01-10');
  assert.equal(chart.milestones[0].id, 'm1');
});

test('задача с названием секции создаёт секцию', () => {
  const { value, changes } = applyChartOps(base, [
    { op: 'task.add', section: 'Спринт 2', title: 'Интерфейс', start: '2026-01-19', durationDays: 10 },
  ]);
  assert.equal(value.sections.length, 2);
  assert.equal(value.sections[1].title, 'Спринт 2');
  assert.equal(value.tasks.length, 2);
  assert.equal(value.tasks[1].section, value.sections[1].id);
  assert.equal(changes.length, 1);
});

test('правка и удаление задачи, поиск по названию', () => {
  let { value } = applyChartOps(base, [
    { op: 'task.update', task: 'API заявок', set: { progress: 80, status: 'active', end: '2026-01-20' } },
  ]);
  assert.equal(value.tasks[0].progress, 80);
  assert.equal(value.tasks[0].end, '2026-01-20');

  ({ value } = applyChartOps(value, [{ op: 'task.delete', task: 't1' }]));
  assert.equal(value.tasks.length, 0);
});

test('секции: добавление, переименование, удаление с задачами', () => {
  let { value } = applyChartOps(base, [{ op: 'section.add', title: 'Спринт 2' }]);
  assert.equal(value.sections.length, 2);

  ({ value } = applyChartOps(value, [
    { op: 'section.update', section: 'Спринт 2', set: { title: 'Спринт 2 (тесты)' } },
  ]));
  assert.equal(value.sections[1].title, 'Спринт 2 (тесты)');

  try {
    applyChartOps(base, [{ op: 'section.delete', section: 'Спринт 1' }]);
    assert.fail('должно было упасть');
  } catch (error) {
    assert.equal(error.status, 409);
  }

  const forced = applyChartOps(base, [{ op: 'section.delete', section: 'Спринт 1', force: true }]);
  assert.equal(forced.value.sections.length, 0);
  assert.equal(forced.value.tasks[0].section, '');
});

test('вехи: добавление, правка, удаление', () => {
  let { value } = applyChartOps(base, [{ op: 'milestone.add', date: '2026-02-10', title: 'Релиз' }]);
  assert.equal(value.milestones.length, 2);

  ({ value } = applyChartOps(value, [
    { op: 'milestone.update', milestone: 'Релиз', set: { date: '2026-02-11' } },
  ]));
  assert.equal(value.milestones[1].date, '2026-02-11');

  ({ value } = applyChartOps(value, [{ op: 'milestone.delete', milestone: 'm2' }]));
  assert.equal(value.milestones.length, 1);
});

test('сдвиг задач и вех', () => {
  const { value } = applyChartOps(base, [{ op: 'shift', section: 'all', days: 7 }]);
  assert.equal(value.tasks[0].start, '2026-01-12');
  assert.equal(value.milestones[0].date, '2026-02-06');
});

test('ошибки: даты, цвет, прогресс, неизвестная операция', () => {
  assert.throws(
    () => applyChartOps(base, [{ op: 'task.add', title: 'X', start: '2026-02-01', end: '2026-01-01' }]),
    ChartError,
  );
  assert.throws(
    () => applyChartOps(base, [{ op: 'task.update', task: 't1', set: { color: 'red' } }]),
    ChartError,
  );
  assert.throws(
    () => applyChartOps(base, [{ op: 'task.update', task: 't1', set: { progress: 200 } }]),
    ChartError,
  );
  assert.throws(() => applyChartOps(base, [{ op: 'row.add', title: 'X' }]), ChartError);
});

test('неоднозначность по названию — 409', () => {
  const value = {
    sections: [{ title: 'A' }],
    tasks: [
      { section: 'A', title: 'X', start: '2026-01-01', end: '2026-01-02' },
      { section: 'A', title: 'X', start: '2026-01-03', end: '2026-01-04' },
    ],
    milestones: [],
  };
  try {
    applyChartOps(value, [{ op: 'task.delete', task: 'X' }]);
    assert.fail('должно было упасть');
  } catch (error) {
    assert.equal(error.status, 409);
    assert.equal(error.details.candidates.length, 2);
  }
});

test('версия меняется вместе с данными', () => {
  const first = chartVersion(base);
  const second = chartVersion(applyChartOps(base, [{ op: 'task.add', title: 'X', start: '2026-02-01', durationDays: 3 }]).value);
  assert.notEqual(first, second);
  assert.equal(first, chartVersion(base));
});
