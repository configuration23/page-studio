import { createHash } from 'node:crypto';

/**
 * Дорожная карта: секции-полосы, задачи и вехи. Плоский список задач — так проще
 * править из n8n и LLM: одна задача = один объект, секция — ссылка.
 */

export const CHART_STATUSES = ['planned', 'active', 'done', 'risk', 'blocked'] as const;
export type ChartStatus = (typeof CHART_STATUSES)[number];

export type ChartSection = { id: string; title: string };

export type ChartTask = {
  id: string;
  /** id секции; пустая строка — «Без раздела» */
  section: string;
  title: string;
  start: string;
  end: string;
  /** 0–100 */
  progress: number;
  status: ChartStatus;
  /** id задач-предшественников; рисуются вторым шагом */
  deps: string[];
  color?: string;
  owner?: string;
};

export type ChartMilestone = { id: string; date: string; title: string; status?: ChartStatus };

export type ChartValue = {
  from?: string;
  to?: string;
  sections: ChartSection[];
  tasks: ChartTask[];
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

const LIMITS = { sections: 20, tasks: 200, milestones: 30 };
const TITLE_TASK = 120;
const TITLE_SECTION = 80;
const DAY = 24 * 60 * 60 * 1000;

function text(value: unknown, max: number, what: string): string {
  if (typeof value !== 'string') throw new ChartError(400, `${what}: нужна строка`);
  const trimmed = value.trim();
  if (!trimmed) throw new ChartError(400, `${what}: пусто`);
  if (trimmed.length > max) throw new ChartError(400, `${what}: не длиннее ${max} символов`);
  return trimmed;
}

function parseDate(value: unknown): number {
  return typeof value === 'string' ? Date.parse(value) : NaN;
}

function dateOf(value: unknown, what: string): string {
  const stamp = parseDate(value);
  if (!Number.isFinite(stamp)) throw new ChartError(400, `${what}: нужна дата вида 2026-01-31`);
  return String(value).trim();
}

function shiftIso(value: string, days: number): string {
  const stamp = Date.parse(value);
  if (!Number.isFinite(stamp)) return value;
  return new Date(stamp + days * DAY).toISOString().slice(0, 10);
}

function endOf(start: string, raw: Record<string, unknown>): string {
  if (raw.end !== undefined && raw.end !== null && raw.end !== '') {
    return dateOf(raw.end, 'end');
  }
  const duration = Number(raw.durationDays);
  if (!Number.isFinite(duration) || duration < 1 || duration > 3650) {
    throw new ChartError(400, 'нужен end или durationDays (1…3650)');
  }
  const startStamp = Date.parse(start);
  return new Date(startStamp + Math.round(duration) * DAY).toISOString().slice(0, 10);
}

function statusOf(value: unknown, fallback: ChartStatus = 'planned'): ChartStatus {
  if (value === undefined || value === null || value === '') return fallback;
  const status = String(value);
  if (!(CHART_STATUSES as readonly string[]).includes(status)) {
    throw new ChartError(400, `status: ${CHART_STATUSES.join(', ')}`);
  }
  return status as ChartStatus;
}

function progressOf(value: unknown, status: ChartStatus): number {
  if (value === undefined || value === null || value === '') return status === 'done' ? 100 : 0;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 100) {
    throw new ChartError(400, 'progress: число от 0 до 100');
  }
  return Math.round(number);
}

function colorOf(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string' || !/^#[0-9a-f]{3,8}$/i.test(value)) {
    throw new ChartError(400, 'color: цвет вида #2ea043');
  }
  return value;
}

function ownerOf(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  return text(value, 80, 'owner');
}

function depsOf(value: unknown): string[] {
  if (value === undefined || value === null || value === '') return [];
  if (!Array.isArray(value)) throw new ChartError(400, 'deps: массив id задач');
  return [...new Set(value.filter((item) => typeof item === 'string').map((item) => item.trim()).filter(Boolean))].slice(0, 20);
}

function nextId(prefix: string, taken: Set<string>): string {
  let index = 1;
  while (taken.has(`${prefix}${index}`)) index += 1;
  return `${prefix}${index}`;
}

function sameTitle(left: string, right: string): boolean {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

/** Лояльная нормализация: мусор отбрасываем, недостающее считаем. */
export function normalizeChart(value: unknown): ChartValue {
  const source = (value ?? {}) as Record<string, unknown>;
  const sections: ChartSection[] = [];
  const sectionIds = new Set<string>();

  for (const raw of Array.isArray(source.sections) ? source.sections.slice(0, LIMITS.sections) : []) {
    const item = (raw ?? {}) as Record<string, unknown>;
    const title = typeof item.title === 'string' ? item.title.trim().slice(0, TITLE_SECTION) : '';
    if (!title) continue;
    let id = typeof item.id === 'string' && item.id ? item.id : nextId('s', sectionIds);
    if (sectionIds.has(id)) id = nextId('s', sectionIds);
    sectionIds.add(id);
    sections.push({ id, title });
  }

  const sectionByTitle = (title: string): string => {
    const found = sections.find((section) => sameTitle(section.title, title));
    return found ? found.id : '';
  };

  const tasks: ChartTask[] = [];
  const taskIds = new Set<string>();
  for (const raw of Array.isArray(source.tasks) ? source.tasks.slice(0, LIMITS.tasks) : []) {
    const item = (raw ?? {}) as Record<string, unknown>;
    const title = typeof item.title === 'string' ? item.title.trim().slice(0, TITLE_TASK) : '';
    const start = typeof item.start === 'string' ? item.start.trim() : '';
    if (!title || !Number.isFinite(Date.parse(start))) continue;
    let end = typeof item.end === 'string' ? item.end.trim() : '';
    if (!Number.isFinite(Date.parse(end))) {
      const duration = Number(item.durationDays);
      if (!Number.isFinite(duration) || duration < 1) continue;
      end = new Date(Date.parse(start) + Math.round(duration) * DAY).toISOString().slice(0, 10);
    }
    if (Date.parse(end) < Date.parse(start)) continue;
    const status = statusOf(item.status);
    let section = '';
    if (typeof item.section === 'string' && item.section.trim()) {
      const ref = item.section.trim();
      section = sectionIds.has(ref) ? ref : sectionByTitle(ref);
      if (!section) {
        if (sections.length >= LIMITS.sections) continue;
        const id = nextId('s', sectionIds);
        sectionIds.add(id);
        sections.push({ id, title: ref.slice(0, TITLE_SECTION) });
        section = id;
      }
    }
    let id = typeof item.id === 'string' && item.id ? item.id : nextId('t', taskIds);
    if (taskIds.has(id)) id = nextId('t', taskIds);
    taskIds.add(id);
    tasks.push({
      id,
      section,
      title,
      start,
      end,
      progress: Math.min(100, Math.max(0, Math.round(Number(item.progress) || (status === 'done' ? 100 : 0)))),
      status,
      deps: Array.isArray(item.deps) ? depsOf(item.deps) : [],
      ...(colorOf(item.color) ? { color: colorOf(item.color) } : {}),
      ...(ownerOf(item.owner) ? { owner: ownerOf(item.owner) } : {}),
    });
  }

  const milestones: ChartMilestone[] = [];
  const milestoneIds = new Set<string>();
  for (const raw of Array.isArray(source.milestones) ? source.milestones.slice(0, LIMITS.milestones) : []) {
    const item = (raw ?? {}) as Record<string, unknown>;
    if (!Number.isFinite(parseDate(item.date))) continue;
    const title = typeof item.title === 'string' ? item.title.trim().slice(0, TITLE_TASK) : '';
    if (!title) continue;
    let id = typeof item.id === 'string' && item.id ? item.id : nextId('m', milestoneIds);
    if (milestoneIds.has(id)) id = nextId('m', milestoneIds);
    milestoneIds.add(id);
    const status = item.status === undefined ? undefined : statusOf(item.status);
    milestones.push({ id, date: String(item.date), title, ...(status ? { status } : {}) });
  }

  const stamps: number[] = [];
  for (const task of tasks) stamps.push(Date.parse(task.start), Date.parse(task.end));
  for (const milestone of milestones) {
    const stamp = parseDate(milestone.date);
    if (Number.isFinite(stamp)) stamps.push(stamp);
  }

  let from = parseDate(source.from);
  let to = parseDate(source.to);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) {
    if (stamps.length === 0) return { sections, tasks, milestones };
    from = Math.min(...stamps);
    to = Math.max(...stamps);
  }
  if (to - from < 7 * DAY) to = from + 7 * DAY;
  return {
    from: new Date(from - 2 * DAY).toISOString().slice(0, 10),
    to: new Date(to + 2 * DAY).toISOString().slice(0, 10),
    sections,
    tasks,
    milestones,
  };
}

export function chartVersion(value: unknown): string {
  return `sha256:${createHash('sha256').update(JSON.stringify(normalizeChart(value))).digest('hex').slice(0, 16)}`;
}

type TaskTarget = string | { id?: unknown; title?: unknown };

function targetId(target: TaskTarget): string | undefined {
  if (typeof target === 'string') return target.trim() || undefined;
  return typeof target.id === 'string' ? target.id : undefined;
}

function targetTitle(target: TaskTarget): string | undefined {
  if (typeof target === 'object' && target) {
    return typeof target.title === 'string' ? target.title : undefined;
  }
  return undefined;
}

function taskIndex(tasks: ChartTask[], target: TaskTarget): number {
  const id = targetId(target);
  if (id) {
    const index = tasks.findIndex((task) => task.id === id);
    if (index >= 0) return index;
    return taskTitleIndex(tasks, id);
  }
  const title = targetTitle(target);
  if (!title) throw new ChartError(400, 'task: укажите id или title');
  return taskTitleIndex(tasks, title);
}

function taskTitleIndex(tasks: ChartTask[], title: string): number {
  const matches = tasks
    .map((task, index) => ({ task, index }))
    .filter(({ task }) => sameTitle(task.title, title));
  if (matches.length === 0) throw new ChartError(404, `задачи «${title}» нет`);
  if (matches.length > 1) {
    throw new ChartError(409, `задачи «${title}»: несколько совпадений`, {
      candidates: matches.map(({ task }) => ({ id: task.id, title: task.title })),
    });
  }
  return matches[0]!.index;
}

function sectionIndex(chart: ChartValue, target: TaskTarget): number {
  const id = targetId(target);
  if (id) {
    const index = chart.sections.findIndex((section) => section.id === id);
    if (index >= 0) return index;
    return sectionTitleIndex(chart, id);
  }
  const title = targetTitle(target);
  if (!title) throw new ChartError(400, 'section: укажите id или title');
  return sectionTitleIndex(chart, title);
}

function sectionTitleIndex(chart: ChartValue, title: string): number {
  const matches = chart.sections
    .map((section, index) => ({ section, index }))
    .filter(({ section }) => sameTitle(section.title, title));
  if (matches.length === 0) throw new ChartError(404, `секции «${title}» нет`);
  if (matches.length > 1) {
    throw new ChartError(409, `секции «${title}»: несколько совпадений`, {
      candidates: matches.map(({ section }) => ({ id: section.id, title: section.title })),
    });
  }
  return matches[0]!.index;
}

/** Найти секцию по id/названию или создать новую (как приходит из LLM). */
function sectionRef(chart: ChartValue, value: unknown, create: boolean): string {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string') throw new ChartError(400, 'section: строка (id или название)');
  const ref = value.trim();
  if (!ref) return '';
  const byId = chart.sections.findIndex((section) => section.id === ref);
  if (byId >= 0) return chart.sections[byId]!.id;
  const byTitle = chart.sections.findIndex((section) => sameTitle(section.title, ref));
  if (byTitle >= 0) return chart.sections[byTitle]!.id;
  if (!create) throw new ChartError(404, `секции «${ref}» нет`);
  if (chart.sections.length >= LIMITS.sections) {
    throw new ChartError(400, `секций уже ${LIMITS.sections}`);
  }
  const ids = new Set(chart.sections.map((section) => section.id));
  const section = { id: nextId('s', ids), title: ref.slice(0, TITLE_SECTION) };
  chart.sections.push(section);
  return section.id;
}

function milestoneIndex(milestones: ChartMilestone[], target: TaskTarget): number {
  const id = targetId(target);
  if (id) {
    const index = milestones.findIndex((item) => item.id === id);
    if (index >= 0) return index;
  }
  const title = targetTitle(target) ?? (typeof target === 'string' ? target : undefined);
  if (!title) throw new ChartError(400, 'milestone: укажите id или title');
  const matches = milestones
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => sameTitle(item.title, title));
  if (matches.length === 0) throw new ChartError(404, `вехи «${title}» нет`);
  if (matches.length > 1) {
    throw new ChartError(409, `вехи «${title}»: несколько совпадений`, {
      candidates: matches.map(({ item }) => ({ id: item.id, title: item.title })),
    });
  }
  return matches[0]!.index;
}

function clampIndex(value: unknown, length: number): number {
  const number = Number(value);
  if (!Number.isFinite(number)) throw new ChartError(400, 'index: число');
  return Math.max(0, Math.min(length - 1, Math.round(number)));
}

function withTask(base: Partial<ChartTask>, set: Record<string, unknown>, chart: ChartValue): ChartTask {
  const task: ChartTask = {
    id: base.id ?? '',
    section: base.section ?? '',
    title: base.title ?? '',
    start: base.start ?? '',
    end: base.end ?? '',
    progress: base.progress ?? 0,
    status: base.status ?? 'planned',
    deps: base.deps ?? [],
    ...(base.color ? { color: base.color } : {}),
    ...(base.owner ? { owner: base.owner } : {}),
  };

  if (set.title !== undefined) task.title = text(set.title, TITLE_TASK, 'title задачи');
  if (set.start !== undefined) task.start = dateOf(set.start, 'start');
  if (set.section !== undefined) task.section = sectionRef(chart, set.section, true);
  if (set.status !== undefined) task.status = statusOf(set.status, task.status);
  if (set.progress !== undefined) task.progress = progressOf(set.progress, task.status);
  if (set.deps !== undefined) task.deps = depsOf(set.deps);
  if (set.owner !== undefined) task.owner = ownerOf(set.owner);
  if (set.color !== undefined) {
    const color = colorOf(set.color);
    if (color) task.color = color;
    else delete task.color;
  }

  if (set.end !== undefined || set.durationDays !== undefined) {
    task.end = endOf(task.start, { end: set.end, durationDays: set.durationDays });
  }
  if (!task.start) throw new ChartError(400, 'start: обязателен');
  if (!task.end) throw new ChartError(400, 'end или durationDays: обязательны');
  if (Date.parse(task.end) < Date.parse(task.start)) {
    throw new ChartError(400, `задача «${task.title || task.id}»: end раньше start`);
  }
  if (task.status === 'done' && task.progress === 0 && set.progress === undefined) task.progress = 100;
  return task;
}

/** Применить операции к диаграмме. Возвращает новое значение и список изменений. */
export function applyChartOps(value: unknown, ops: unknown): { value: ChartValue; changes: ChartChange[] } {
  if (!Array.isArray(ops) || ops.length === 0) throw new ChartError(400, 'ops: нужен непустой массив');
  if (ops.length > 50) throw new ChartError(400, 'ops: не больше 50 операций за раз');

  const chart = normalizeChart(value);
  const changes: ChartChange[] = [];

  for (const raw of ops) {
    const op = (raw ?? {}) as ChartOp;
    const name = String(op.op ?? '');
    const set = (op.set ?? {}) as Record<string, unknown>;

    switch (name) {
      case 'section.add': {
        if (chart.sections.length >= LIMITS.sections) throw new ChartError(400, `секций уже ${LIMITS.sections}`);
        const title = text(op.title, TITLE_SECTION, 'title секции');
        const ids = new Set(chart.sections.map((section) => section.id));
        const section = { id: nextId('s', ids), title };
        chart.sections.push(section);
        changes.push({ op: name, id: section.id, title: section.title });
        break;
      }
      case 'section.update': {
        const index = sectionIndex(chart, op.section as TaskTarget);
        if (set.title !== undefined) {
          chart.sections[index]!.title = text(set.title, TITLE_SECTION, 'title секции');
        }
        changes.push({ op: name, id: chart.sections[index]!.id, title: chart.sections[index]!.title });
        break;
      }
      case 'section.delete': {
        const index = sectionIndex(chart, op.section as TaskTarget);
        const section = chart.sections[index]!;
        const own = chart.tasks.filter((task) => task.section === section.id);
        if (own.length > 0 && op.force !== true) {
          throw new ChartError(409, `в секции «${section.title}» ${own.length} задач: удалите их или force: true`, {
            tasks: own.map((task) => ({ id: task.id, title: task.title })),
          });
        }
        for (const task of own) task.section = '';
        chart.sections.splice(index, 1);
        changes.push({ op: name, id: section.id, title: section.title, moved: own.length });
        break;
      }
      case 'section.move': {
        const index = sectionIndex(chart, op.section as TaskTarget);
        const section = chart.sections[index]!;
        const target = clampIndex(op.index, chart.sections.length);
        chart.sections.splice(index, 1);
        chart.sections.splice(target, 0, section);
        changes.push({ op: name, id: section.id, index: target });
        break;
      }
      case 'task.add': {
        if (chart.tasks.length >= LIMITS.tasks) throw new ChartError(400, `задач уже ${LIMITS.tasks}`);
        const title = text(op.title, TITLE_TASK, 'title задачи');
        const start = dateOf(op.start, 'start');
        const end = endOf(start, op);
        const status = statusOf(op.status);
        const ids = new Set(chart.tasks.map((task) => task.id));
        const id = typeof op.id === 'string' && op.id ? text(op.id, 40, 'id задачи') : nextId('t', ids);
        if (ids.has(id)) throw new ChartError(409, `задача «${id}» уже есть`);
        const task: ChartTask = {
          id,
          section: sectionRef(chart, op.section, true),
          title,
          start,
          end,
          progress: progressOf(op.progress, status),
          status,
          deps: depsOf(op.deps),
          ...(colorOf(op.color) ? { color: colorOf(op.color) } : {}),
          ...(ownerOf(op.owner) ? { owner: ownerOf(op.owner) } : {}),
        };
        if (Date.parse(task.end) < Date.parse(task.start)) {
          throw new ChartError(400, `задача «${task.title}»: end раньше start`);
        }
        chart.tasks.push(task);
        changes.push({ op: name, id: task.id, section: task.section, title: task.title });
        break;
      }
      case 'task.update': {
        const index = taskIndex(chart.tasks, op.task as TaskTarget);
        const next = withTask(chart.tasks[index]!, set, chart);
        chart.tasks[index] = next;
        changes.push({ op: name, id: next.id, fields: Object.keys(set) });
        break;
      }
      case 'task.delete': {
        const index = taskIndex(chart.tasks, op.task as TaskTarget);
        const [task] = chart.tasks.splice(index, 1);
        changes.push({ op: name, id: task!.id, title: task!.title });
        break;
      }
      case 'task.move': {
        const index = taskIndex(chart.tasks, op.task as TaskTarget);
        const task = chart.tasks[index]!;
        const target = clampIndex(op.index, chart.tasks.length);
        chart.tasks.splice(index, 1);
        chart.tasks.splice(target, 0, task);
        changes.push({ op: name, id: task.id, index: target });
        break;
      }
      case 'milestone.add': {
        if (chart.milestones.length >= LIMITS.milestones) {
          throw new ChartError(400, `вех уже ${LIMITS.milestones}`);
        }
        const ids = new Set(chart.milestones.map((item) => item.id));
        const item: ChartMilestone = {
          id: nextId('m', ids),
          date: dateOf(op.date, 'date вехи'),
          title: text(op.title, TITLE_TASK, 'title вехи'),
          ...(op.status === undefined ? {} : { status: statusOf(op.status) }),
        };
        chart.milestones.push(item);
        changes.push({ op: name, id: item.id, date: item.date, title: item.title });
        break;
      }
      case 'milestone.update': {
        const index = milestoneIndex(chart.milestones, op.milestone as TaskTarget);
        const item = chart.milestones[index]!;
        if (set.date !== undefined) item.date = dateOf(set.date, 'date вехи');
        if (set.title !== undefined) item.title = text(set.title, TITLE_TASK, 'title вехи');
        if (set.status !== undefined) item.status = statusOf(set.status);
        changes.push({ op: name, id: item.id, date: item.date, title: item.title });
        break;
      }
      case 'milestone.delete': {
        const index = milestoneIndex(chart.milestones, op.milestone as TaskTarget);
        const [item] = chart.milestones.splice(index, 1);
        changes.push({ op: name, id: item!.id, title: item!.title });
        break;
      }
      case 'milestone.move': {
        const index = milestoneIndex(chart.milestones, op.milestone as TaskTarget);
        const item = chart.milestones[index]!;
        const target = clampIndex(op.index, chart.milestones.length);
        chart.milestones.splice(index, 1);
        chart.milestones.splice(target, 0, item);
        changes.push({ op: name, id: item.id, index: target });
        break;
      }
      case 'range.set': {
        if (op.from !== undefined) chart.from = dateOf(op.from, 'from');
        if (op.to !== undefined) chart.to = dateOf(op.to, 'to');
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
        if (section !== 'all' && section !== 'tasks' && section !== 'milestones') {
          throw new ChartError(400, 'section: all, tasks или milestones');
        }
        if (section !== 'milestones') {
          for (const task of chart.tasks) {
            task.start = shiftIso(task.start, days);
            task.end = shiftIso(task.end, days);
          }
          if (chart.from) chart.from = shiftIso(chart.from, days);
          if (chart.to) chart.to = shiftIso(chart.to, days);
        }
        if (section !== 'tasks') {
          for (const item of chart.milestones) item.date = shiftIso(item.date, days);
        }
        changes.push({ op: name, section, days });
        break;
      }
      case 'replace': {
        const next = normalizeChart(op.value);
        chart.sections = next.sections;
        chart.tasks = next.tasks;
        chart.milestones = next.milestones;
        chart.from = next.from;
        chart.to = next.to;
        changes.push({ op: name, sections: chart.sections.length, tasks: chart.tasks.length });
        break;
      }
      case 'clear': {
        chart.sections = [];
        chart.tasks = [];
        chart.milestones = [];
        delete chart.from;
        delete chart.to;
        changes.push({ op: name });
        break;
      }
      default:
        throw new ChartError(400, `неизвестная операция «${name}»`);
    }
  }

  return { value: chart, changes };
}
