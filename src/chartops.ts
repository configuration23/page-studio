import { createHash } from 'node:crypto';

/**
 * Диаграмма как набор сущностей: строки (потоки), полосы внутри строк, вехи.
 * Портал правит их атомарно: одна операция — один проход по очереди, с проверкой версии.
 */

export type ChartBar = {
  id: string;
  title: string;
  start: string;
  end: string;
  progress: number;
  color?: string;
};

export type ChartRow = { id: string; title: string; bars: ChartBar[] };
export type ChartMilestone = { id: string; date: string; title: string };

export type ChartValue = {
  from?: string;
  to?: string;
  rows: ChartRow[];
  milestones: ChartMilestone[];
};

export type ChartOp = { op: string; [key: string]: unknown };

export type ChartChange = Record<string, unknown>;

export class ChartError extends Error {
  status: number;
  details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const LIMITS = { rows: 50, bars: 20, milestones: 30 };
const TITLE_ROW = 80;
const TITLE_BAR = 120;
const DAY = 24 * 60 * 60 * 1000;

function text(value: unknown, max: number, what: string): string {
  if (typeof value !== 'string') throw new ChartError(400, `${what}: нужна строка`);
  const trimmed = value.trim();
  if (!trimmed) throw new ChartError(400, `${what}: пусто`);
  if (trimmed.length > max) throw new ChartError(400, `${what}: не длиннее ${max} символов`);
  return trimmed;
}

function date(value: unknown, what: string): string {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) {
    throw new ChartError(400, `${what}: нужна дата вида 2026-01-31`);
  }
  return value;
}

function progressOf(value: unknown): number {
  if (value === undefined || value === null) return 0;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 1) {
    throw new ChartError(400, 'progress: число от 0 до 1');
  }
  return number;
}

function colorOf(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string' || !/^#[0-9a-f]{3,8}$/i.test(value)) {
    throw new ChartError(400, 'color: цвет вида #2ea043');
  }
  return value;
}

function nextId(prefix: string, taken: string[]): string {
  let max = 0;
  for (const id of taken) {
    const match = new RegExp(`^${prefix}(\\d+)$`).exec(id);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `${prefix}${max + 1}`;
}

/** Приводим значение к модели: строки, полосы и вехи получают постоянные id. */
export function normalizeChart(value: unknown): ChartValue {
  const source = (value ?? {}) as { from?: unknown; to?: unknown; rows?: unknown; milestones?: unknown };
  const rowsSource = Array.isArray(source.rows) ? source.rows.slice(0, LIMITS.rows) : [];
  const rows: ChartRow[] = rowsSource.map((raw, index) => {
    const row = (raw ?? {}) as { id?: unknown; title?: unknown; bars?: unknown };
    const id = typeof row.id === 'string' && row.id ? row.id : `r${index + 1}`;
    const barsSource = Array.isArray(row.bars) ? row.bars.slice(0, LIMITS.bars) : [];
    const bars: ChartBar[] = barsSource.map((rawBar, barIndex) => {
      const bar = (rawBar ?? {}) as Record<string, unknown>;
      return {
        id: typeof bar.id === 'string' && bar.id ? bar.id : `b${barIndex + 1}`,
        title: typeof bar.title === 'string' ? bar.title.slice(0, TITLE_BAR) : '',
        start: typeof bar.start === 'string' ? bar.start : '',
        end: typeof bar.end === 'string' ? bar.end : '',
        progress: Number.isFinite(Number(bar.progress)) ? Math.min(1, Math.max(0, Number(bar.progress))) : 0,
        ...(typeof bar.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(bar.color) ? { color: bar.color } : {}),
      };
    });
    return { id, title: typeof row.title === 'string' ? row.title.slice(0, TITLE_ROW) : '', bars };
  });

  const milestonesSource = Array.isArray(source.milestones) ? source.milestones.slice(0, LIMITS.milestones) : [];
  const milestones: ChartMilestone[] = milestonesSource.map((raw, index) => {
    const item = (raw ?? {}) as { id?: unknown; date?: unknown; title?: unknown };
    return {
      id: typeof item.id === 'string' && item.id ? item.id : `m${index + 1}`,
      date: typeof item.date === 'string' ? item.date : '',
      title: typeof item.title === 'string' ? item.title.slice(0, TITLE_ROW) : '',
    };
  });

  // id должны быть уникальны: иначе правка «по id» попадёт не туда
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.id)) row.id = nextId('r', [...seen]);
    seen.add(row.id);
    const barSeen = new Set<string>();
    for (const bar of row.bars) {
      if (barSeen.has(bar.id)) bar.id = nextId('b', [...barSeen]);
      barSeen.add(bar.id);
    }
  }

  return {
    ...(typeof source.from === 'string' && source.from ? { from: source.from } : {}),
    ...(typeof source.to === 'string' && source.to ? { to: source.to } : {}),
    rows,
    milestones,
  };
}

export function chartVersion(value: unknown): string {
  return `sha256:${createHash('sha256').update(JSON.stringify(normalizeChart(value))).digest('hex').slice(0, 16)}`;
}

type Target = string | { id?: unknown; title?: unknown; byTitle?: unknown };

function targetTitle(target: Target): string | undefined {
  if (typeof target !== 'object' || target === null) return undefined;
  const value = target.title ?? target.byTitle;
  return typeof value === 'string' ? value : undefined;
}

function targetId(target: Target): string | undefined {
  if (typeof target === 'string') return target;
  return typeof target.id === 'string' ? target.id : undefined;
}

function titleIndex<T extends { title: string }>(items: T[], title: string, what: string): number {
  const matches = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.title.trim().toLowerCase() === title.trim().toLowerCase());
  if (matches.length === 0) throw new ChartError(404, `${what} «${title}» нет`);
  if (matches.length > 1) {
    throw new ChartError(409, `${what} «${title}»: несколько совпадений`, {
      candidates: matches.map(({ item }) => ({ id: (item as { id?: string }).id, title: item.title })),
    });
  }
  return matches[0]!.index;
}

function findIndex<T extends { id: string; title: string }>(
  items: T[],
  target: Target,
  what: string,
): number {
  const id = targetId(target);
  if (id) {
    const index = items.findIndex((item) => item.id === id);
    if (index >= 0) return index;
    // Строкой можно передать и id, и название: сначала ищем id, потом точное название.
    return titleIndex(items, id, what);
  }

  const title = targetTitle(target);
  if (!title) throw new ChartError(400, `${what}: укажите id или title`);
  return titleIndex(items, title, what);
}

function rowOf(rows: ChartRow[], target: Target): ChartRow {
  return rows[findIndex(rows, target, 'строки')]!;
}

function barOf(row: ChartRow, target: Target): ChartBar {
  return row.bars[findIndex(row.bars, target, 'полосы')]!;
}

function setFields(bar: ChartBar, set: Record<string, unknown>): ChartBar {
  const next: ChartBar = { ...bar };
  if (set.title !== undefined) next.title = text(set.title, TITLE_BAR, 'title полосы');
  if (set.start !== undefined) next.start = date(set.start, 'start');
  if (set.end !== undefined) next.end = date(set.end, 'end');
  if (set.progress !== undefined) next.progress = progressOf(set.progress);
  if (set.color !== undefined) {
    const color = colorOf(set.color);
    if (color) next.color = color;
    else delete next.color;
  }
  if (next.start && next.end && Date.parse(next.end) < Date.parse(next.start)) {
    throw new ChartError(400, `полоса «${next.title || next.id}»: end раньше start`);
  }
  return next;
}

function shiftDate(value: string, days: number): string {
  const stamp = Date.parse(value);
  if (!Number.isFinite(stamp)) return value;
  return new Date(stamp + days * DAY).toISOString().slice(0, 10);
}

/** Применить операции к диаграмме. Возвращает новое значение и список изменений. */
export function applyChartOps(value: unknown, ops: unknown): { value: ChartValue; changes: ChartChange[] } {
  if (!Array.isArray(ops) || ops.length === 0) throw new ChartError(400, 'ops: нужен непустой массив');
  if (ops.length > 50) throw new ChartError(400, 'ops: не больше 50 операций за раз');

  let chart = normalizeChart(value);
  const changes: ChartChange[] = [];

  for (const raw of ops) {
    const op = (raw ?? {}) as ChartOp;
    const name = String(op.op ?? '');
    const set = (op.set ?? {}) as Record<string, unknown>;

    switch (name) {
      case 'row.add': {
        if (chart.rows.length >= LIMITS.rows) throw new ChartError(400, `строк уже ${LIMITS.rows}`);
        const title = text(op.title, TITLE_ROW, 'title строки');
        const id = nextId('r', chart.rows.map((row) => row.id));
        chart.rows.push({ id, title, bars: [] });
        changes.push({ op: name, id, title });
        break;
      }
      case 'row.update': {
        const row = rowOf(chart.rows, op.row as Target);
        if (set.title !== undefined) row.title = text(set.title, TITLE_ROW, 'title строки');
        changes.push({ op: name, id: row.id, title: row.title });
        break;
      }
      case 'row.delete': {
        const row = rowOf(chart.rows, op.row as Target);
        chart.rows = chart.rows.filter((item) => item.id !== row.id);
        changes.push({ op: name, id: row.id, title: row.title });
        break;
      }
      case 'row.move': {
        const row = rowOf(chart.rows, op.row as Target);
        const index = Math.max(0, Math.min(chart.rows.length - 1, Number(op.index)));
        chart.rows = chart.rows.filter((item) => item.id !== row.id);
        chart.rows.splice(index, 0, row);
        changes.push({ op: name, id: row.id, index });
        break;
      }
      case 'bar.add': {
        const row = rowOf(chart.rows, op.row as Target);
        if (row.bars.length >= LIMITS.bars) throw new ChartError(400, `в строке уже ${LIMITS.bars} полос`);
        const bar: ChartBar = {
          id: nextId('b', row.bars.map((item) => item.id)),
          title: text(op.title, TITLE_BAR, 'title полосы'),
          start: date(op.start, 'start'),
          end: date(op.end, 'end'),
          progress: progressOf(op.progress),
          ...(colorOf(op.color) ? { color: colorOf(op.color) } : {}),
        };
        if (Date.parse(bar.end) < Date.parse(bar.start)) {
          throw new ChartError(400, `полоса «${bar.title}»: end раньше start`);
        }
        row.bars.push(bar);
        changes.push({ op: name, row: row.id, id: bar.id, title: bar.title });
        break;
      }
      case 'bar.update': {
        const row = rowOf(chart.rows, op.row as Target);
        const bar = barOf(row, op.bar as Target);
        const next = setFields(bar, set);
        Object.assign(bar, next);
        changes.push({ op: name, row: row.id, id: bar.id, fields: Object.keys(set) });
        break;
      }
      case 'bar.delete': {
        const row = rowOf(chart.rows, op.row as Target);
        const bar = barOf(row, op.bar as Target);
        row.bars = row.bars.filter((item) => item.id !== bar.id);
        changes.push({ op: name, row: row.id, id: bar.id, title: bar.title });
        break;
      }
      case 'bar.move': {
        const row = rowOf(chart.rows, op.row as Target);
        const bar = barOf(row, op.bar as Target);
        const index = Math.max(0, Math.min(row.bars.length - 1, Number(op.index)));
        row.bars = row.bars.filter((item) => item.id !== bar.id);
        row.bars.splice(index, 0, bar);
        changes.push({ op: name, row: row.id, id: bar.id, index });
        break;
      }
      case 'milestone.add': {
        if (chart.milestones.length >= LIMITS.milestones) {
          throw new ChartError(400, `вех уже ${LIMITS.milestones}`);
        }
        const item: ChartMilestone = {
          id: nextId('m', chart.milestones.map((milestone) => milestone.id)),
          date: date(op.date, 'date вехи'),
          title: text(op.title, TITLE_ROW, 'title вехи'),
        };
        chart.milestones.push(item);
        changes.push({ op: name, id: item.id, date: item.date, title: item.title });
        break;
      }
      case 'milestone.update': {
        const index = findIndex(chart.milestones, op.milestone as Target, 'вехи');
        const item = chart.milestones[index]!;
        if (set.date !== undefined) item.date = date(set.date, 'date вехи');
        if (set.title !== undefined) item.title = text(set.title, TITLE_ROW, 'title вехи');
        changes.push({ op: name, id: item.id, date: item.date, title: item.title });
        break;
      }
      case 'milestone.delete': {
        const index = findIndex(chart.milestones, op.milestone as Target, 'вехи');
        const [item] = chart.milestones.splice(index, 1);
        changes.push({ op: name, id: item!.id, title: item!.title });
        break;
      }
      case 'milestone.move': {
        const index = findIndex(chart.milestones, op.milestone as Target, 'вехи');
        const item = chart.milestones[index]!;
        const target = Math.max(0, Math.min(chart.milestones.length - 1, Number(op.index)));
        chart.milestones.splice(index, 1);
        chart.milestones.splice(target, 0, item);
        changes.push({ op: name, id: item.id, index: target });
        break;
      }
      case 'range.set': {
        if (op.from !== undefined) chart.from = date(op.from, 'from');
        if (op.to !== undefined) chart.to = date(op.to, 'to');
        if (chart.from && chart.to && Date.parse(chart.to) <= Date.parse(chart.from)) {
          throw new ChartError(400, 'to должно быть позже from');
        }
        changes.push({ op: name, from: chart.from, to: chart.to });
        break;
      }
      case 'shift': {
        const days = Number(op.days);
        if (!Number.isFinite(days) || Math.abs(days) > 3650) throw new ChartError(400, 'days: от -3650 до 3650');
        const section = String(op.section ?? 'all');
        if (section !== 'all' && section !== 'bars' && section !== 'milestones') {
          throw new ChartError(400, 'section: all, bars или milestones');
        }
        if (section !== 'milestones') {
          for (const row of chart.rows) {
            for (const bar of row.bars) {
              bar.start = shiftDate(bar.start, days);
              bar.end = shiftDate(bar.end, days);
            }
          }
          if (chart.from) chart.from = shiftDate(chart.from, days);
          if (chart.to) chart.to = shiftDate(chart.to, days);
        }
        if (section !== 'bars') {
          for (const item of chart.milestones) item.date = shiftDate(item.date, days);
        }
        changes.push({ op: name, section, days });
        break;
      }
      case 'replace': {
        chart = normalizeChart(op.value);
        changes.push({ op: name, rows: chart.rows.length, milestones: chart.milestones.length });
        break;
      }
      case 'clear': {
        chart = { rows: [], milestones: [] };
        changes.push({ op: name });
        break;
      }
      default:
        throw new ChartError(400, `неизвестная операция «${name}»`);
    }
  }

  return { value: chart, changes };
}
