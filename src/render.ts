import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { EVENTS_OF, type Element, type Form } from './model.js';
import type { Values } from './state.js';
import { normalizeChart, type ChartMilestone, type ChartTask } from './chartops.js';

function asset(name: string): string {
  try {
    return readFileSync(join(process.cwd(), 'assets', name), 'utf8');
  } catch {
    return '';
  }
}

const CSS = asset('style.css');
const MARKUP = asset('markup.js');
const CLIENT = asset('client.js');

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const STATUS_TEXT: Record<string, string> = {
  idle: 'Ожидание',
  queued: 'В очереди',
  running: 'Рисует…',
  done: 'Готово',
  failed: 'Ошибка',
};

export type GalleryItem = { url: string; note?: string };

type StatusValue = { state?: string; text?: string };
type ImageValue = { url?: string } | null;

function sizeClass(el: Element): string {
  return `s-${el.props.size ?? 'm'}`;
}

function eventAttr(el: Element): string {
  const events = EVENTS_OF[el.kind];
  return events && events.length > 0 ? ` data-event="${events[0]}"` : '';
}

const MARKUP_LINK = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
const MARKUP_BOLD = /\*\*([^*]+)\*\*/g;
const MARKUP_EM = /(^|[^*])\*([^*]+)\*/g;
const MARKUP_CODE = /`([^`]+)`/g;
const MARKUP_MUTED = /%%([^%]+)%%/g;

/**
 * Минимальный маркдаун. Вход уже экранирован, поэтому сырой HTML не проходит:
 * можно только то, что перечислено ниже. Ссылки — лишь http(s).
 */
function markupInline(text: string): string {
  return text
    .replace(MARKUP_CODE, '<code>$1</code>')
    .replace(MARKUP_MUTED, '<span class="md-muted">$1</span>')
    .replace(MARKUP_BOLD, '<strong>$1</strong>')
    .replace(MARKUP_EM, '$1<em>$2</em>')
    .replace(MARKUP_LINK, '<a href="$2" target="_blank" rel="noopener">$1</a>');
}

/** Минимальный маркдаун: используется и страницами, и справкой в админке. */
export function renderMarkdown(source: string, startLevel = 2): string {
  return markupToHtml(source, startLevel);
}

function markupToHtml(source: string, startLevel = 2): string {
  const lines = escapeHtml(source).split('\n');
  const out: string[] = [];
  let list: string[] | null = null;
  let inCode = false;
  let inSpoiler = false;

  const flushList = (): void => {
    if (!list) return;
    out.push(`<ul>${list.map((item) => `<li>${item}</li>`).join('')}</ul>`);
    list = null;
  };

  for (const line of lines) {
    // ``` или ```bash — начало/конец блока кода; язык не подсвечиваем
    if (/^```/.test(line.trim())) {
      flushList();
      out.push(inCode ? '</code></pre>' : '<pre><code>');
      inCode = !inCode;
      continue;
    }
    if (inCode) {
      out.push(line);
      continue;
    }
    const spoiler = /^:::\s*spoiler\s*(.*)$/.exec(line.trim());
    if (spoiler) {
      flushList();
      const title = markupInline((spoiler[1] ?? '').trim()) || 'Подробнее';
      out.push(`<details class="md-spoiler"><summary>${title}</summary><div class="md-spoiler-body">`);
      inSpoiler = true;
      continue;
    }
    if (inSpoiler && line.trim() === ':::') {
      flushList();
      out.push('</div></details>');
      inSpoiler = false;
      continue;
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      flushList();
      const level = (heading[1] ?? '#').length - 1 + startLevel;
      out.push(`<h${level}>${markupInline(heading[2] ?? '')}</h${level}>`);
      continue;
    }
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    if (bullet) {
      if (!list) list = [];
      list.push(markupInline(bullet[1] ?? ''));
      continue;
    }
    flushList();
    out.push(markupInline(line));
  }
  flushList();
  if (inCode) out.push('</code></pre>');
  return out.join('\n');
}

type TableColumn = { key: string; title?: string; align?: string; width?: number; format?: string };
type TableValue = { columns?: TableColumn[]; rows?: Array<Record<string, unknown>>; total?: number };

/** Приводим данные таблицы к безопасному виду: без доверия к тому, что прислал бэкенд. */
export function tableData(value: unknown): {
  columns: TableColumn[];
  rows: Array<Record<string, unknown>>;
  total?: number;
} {
  const data = (value ?? {}) as TableValue;
  const columns = Array.isArray(data.columns)
    ? data.columns
        .filter((column) => column && typeof column.key === 'string')
        .slice(0, 20)
        .map((column) => ({
          key: column.key,
          title: typeof column.title === 'string' ? column.title : column.key,
          align: column.align === 'right' || column.align === 'center' ? column.align : 'left',
          width: Number.isFinite(Number(column.width)) ? Number(column.width) : undefined,
          format: typeof column.format === 'string' ? column.format : undefined,
        }))
    : [];
  const rows = Array.isArray(data.rows)
    ? data.rows.filter((row) => row && typeof row === 'object').slice(0, 500)
    : [];
  const total = Number.isFinite(Number(data.total)) ? Number(data.total) : undefined;
  return { columns, rows, total };
}

export function tableCell(value: unknown, format?: string): string {
  if (value === null || value === undefined) return '';
  if (format === 'date') {
    const date = new Date(String(value));
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString('ru-RU');
  }
  if (typeof value === 'boolean') return value ? 'да' : 'нет';
  return String(value).slice(0, 500);
}

/** Разметка таблицы: та же логика повторяется в assets/client.js для живых обновлений. */
function tableHtml(value: unknown): string {
  const { columns, rows, total } = tableData(value);
  if (columns.length === 0) return '';
  const head = columns
    .map(
      (column) =>
        `<th data-key="${escapeHtml(column.key)}" class="ta-${column.align}"${
          column.width ? ` style="width:${column.width}px"` : ''
        }>${escapeHtml(column.title ?? column.key)}</th>`,
    )
    .join('');
  const body = rows
    .map(
      (row) =>
        `<tr>${columns
          .map(
            (column) =>
              `<td class="ta-${column.align}">${escapeHtml(tableCell(row[column.key], column.format))}</td>`,
          )
          .join('')}</tr>`,
    )
    .join('');
  const foot = total !== undefined ? `<div class="tbl-foot">всего: ${total}</div>` : '';
  return `<div class="tbl-filter"><input type="text" placeholder="фильтр по строкам" aria-label="фильтр"></div><table class="tbl"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>${foot}`;

}

export type ChartLane = { id: string; title: string; tasks: ChartTask[] };

const CHART_STATUS_COLORS: Record<ChartTask['status'], string> = {
  planned: '#8b949e',
  active: '#4f8cff',
  done: '#2ea043',
  risk: '#d29922',
  blocked: '#f85149',
};

const MONTHS = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const DAY = 24 * 60 * 60 * 1000;

/** Дорожная карта: данные уже нормализованы chartops; здесь только раскладка. */
export function chartData(value: unknown): {
  from: number;
  to: number;
  lanes: ChartLane[];
  milestones: ChartMilestone[];
} {
  const chart = normalizeChart(value);
  const lanes: ChartLane[] = chart.sections.map((section) => ({
    id: section.id,
    title: section.title,
    tasks: chart.tasks.filter((task) => task.section === section.id),
  }));
  const orphans = chart.tasks.filter((task) => !task.section);
  if (orphans.length > 0) lanes.push({ id: '', title: 'Без раздела', tasks: orphans });
  const from = Date.parse(chart.from ?? '');
  const to = Date.parse(chart.to ?? '');
  return {
    from: Number.isFinite(from) ? from : 0,
    to: Number.isFinite(to) ? to : 0,
    lanes,
    milestones: chart.milestones,
  };
}

function chartSvg(value: unknown, width: number, height: number): string {
  const data = chartData(value);
  if (data.lanes.length === 0 && data.milestones.length === 0) return '';
  const lanes = data.lanes.length > 0 ? data.lanes : [{ id: '', title: '', tasks: [] as ChartTask[] }];
  const padLeft = Math.min(190, Math.round(width * 0.3));
  const padRight = 16;
  const padTop = 34;
  const padBottom = 20;
  const plotW = Math.max(60, width - padLeft - padRight);
  const x = (stamp: number): number => padLeft + ((stamp - data.from) / (data.to - data.from)) * plotW;

  const parts: string[] = [];

  // сетка по месяцам
  const cursor = new Date(data.from);
  cursor.setDate(1);
  cursor.setHours(0, 0, 0, 0);
  for (let i = 0; i < 60; i += 1) {
    const stamp = cursor.getTime();
    if (stamp > data.to) break;
    const monthEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1).getTime();
    if (monthEnd > data.from) {
      if (stamp >= data.from) {
        const lineX = Math.round(x(stamp));
        parts.push(`<line x1="${lineX}" y1="${padTop}" x2="${lineX}" y2="${height - padBottom}" class="grid"/>`);
      }
      const month = MONTHS[cursor.getMonth()] ?? '';
      const label = cursor.getMonth() === 0 ? `${month} ${cursor.getFullYear()}` : month;
      const labelX = Math.max(padLeft + 3, Math.round(x(stamp)) + 3);
      if (labelX < width - padRight) {
        parts.push(`<text x="${labelX}" y="${padTop - 10}" class="axis">${label}</text>`);
      }
    }
    cursor.setMonth(cursor.getMonth() + 1);
  }

  // линия «сегодня»
  const today = Date.now();
  if (today >= data.from && today <= data.to) {
    const todayX = Math.round(x(today));
    parts.push(`<line x1="${todayX}" y1="${padTop}" x2="${todayX}" y2="${height - padBottom}" class="today"/>`);
  }

  // вехи
  for (const milestone of data.milestones) {
    const stamp = Date.parse(milestone.date);
    if (!Number.isFinite(stamp) || stamp < data.from || stamp > data.to) continue;
    const markX = x(stamp);
    parts.push(
      `<g class="milestone"><path d="M${markX} ${padTop - 16} l5 5 -5 5 -5 -5 z"><title>${escapeHtml(
        `${milestone.title} · ${milestone.date}`,
      )}</title></path></g>`,
    );
  }

  // строки: заголовок секции + по строке на задачу — иначе задачи в секции перекрываются
  type Row = { label: string; bold: boolean; task?: ChartTask };
  const rows: Row[] = [];
  for (const lane of lanes) {
    rows.push({ label: lane.title, bold: true });
    for (const task of lane.tasks) rows.push({ label: task.title, bold: false, task });
  }
  const rowH = Math.max(14, Math.min(40, (height - padTop - padBottom) / Math.max(1, rows.length)));

  rows.forEach((row, rowIndex) => {
    const top = padTop + rowIndex * rowH;
    const mid = top + rowH / 2;
    const cls = row.bold ? 'row-title' : 'task-title';
    const labelX = row.bold ? 8 : 18;
    parts.push(`<text x="${labelX}" y="${mid + 4}" class="${cls}">${escapeHtml(row.label.slice(0, 26))}</text>`);
    const task = row.task;
    if (!task) return;
    const start = Date.parse(task.start);
    const end = Date.parse(task.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return;
    const x1 = x(start);
    const x2 = Math.max(x1 + 3, x(end));
    const color = task.color || CHART_STATUS_COLORS[task.status] || CHART_STATUS_COLORS.planned;
    const barHeight = Math.max(6, Math.min(16, rowH - 6));
    const y = mid - barHeight / 2;
    parts.push(
      `<g class="bar"><rect x="${x1.toFixed(1)}" y="${y.toFixed(1)}" width="${(x2 - x1).toFixed(1)}" height="${barHeight}" rx="4" fill="${color}" opacity="0.35"><title>${escapeHtml(
        `${task.title} · ${task.start} — ${task.end} · ${task.progress}%`,
      )}</title></rect>`,
    );
    if (task.progress > 0) {
      parts.push(
        `<rect x="${x1.toFixed(1)}" y="${y.toFixed(1)}" width="${(((x2 - x1) * task.progress) / 100).toFixed(1)}" height="${barHeight}" rx="4" fill="${color}"><title>${escapeHtml(
          `${task.progress}%`,
        )}</title></rect>`,
      );
    }
    parts.push(`</g>`);
  });

  return `<svg class="chart" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMinYMin meet" role="img" aria-label="Дорожная карта">${parts.join('')}</svg>`;
}

function renderInner(el: Element, value: unknown, items: GalleryItem[], comboOptions?: string[]): string {
  const p = el.props;
  const label = el.label ? `<div class="cap">${escapeHtml(el.label)}</div>` : '';

  switch (el.kind) {
    case 'label': {
      // если у текста включён обмен, показываем присланное значение, иначе — данные из настроек
      const shown =
        value !== undefined && value !== null ? String(value) : (p.text ?? el.label ?? '');
      const align = p.align ?? 'left';
      const body = p.format === 'markdown' ? markupToHtml(shown) : escapeHtml(shown);
      const plain = p.text ?? el.label ?? '';
      // формат и исходный текст нужны клиенту: он обновляет блок по SSE, не перезагружая страницу
      return `<div class="txt" data-text="${escapeHtml(plain)}" data-format="${escapeHtml(p.format ?? '')}" style="text-align:${align}">${body}</div>`;
    }
    case 'edit': {
      const max = p.max ? ` maxlength="${p.max}"` : '';
      return `${label}<input class="inp" type="text" value="${escapeHtml(value)}" placeholder="${escapeHtml(p.placeholder ?? '')}"${max}>`;
    }
    case 'memo': {
      const max = p.max ? ` maxlength="${p.max}"` : '';
      return `${label}<textarea class="inp" placeholder="${escapeHtml(p.placeholder ?? '')}"${max}>${escapeHtml(value)}</textarea>`;
    }
    case 'combo': {
      // список от бэкенда важнее статического из настроек
      const list = comboOptions ?? p.options ?? [];
      const options = list
        .map(
          (opt) =>
            `<option value="${escapeHtml(opt)}"${opt === value ? ' selected' : ''}>${escapeHtml(opt)}</option>`,
        )
        .join('');
      const empty = list.length ? '' : '<option value="" selected disabled>— нет вариантов —</option>';
      return `${label}<select class="inp">${empty}${options}</select>`;
    }
    case 'check': {
      return `<label class="check"><input type="checkbox"${value ? ' checked' : ''}><span>${escapeHtml(el.label ?? '')}</span></label>`;
    }
    case 'button': {
      const cls = p.primary === false ? 'btn ghost' : 'btn';
      return `<button class="${cls}" type="button">${escapeHtml(el.label ?? 'Кнопка')}</button>`;
    }
    case 'link': {
      const href = p.href && /^(https?:\/\/|\/)/.test(p.href) ? p.href : '';
      const cls = p.primary === false ? 'btn ghost' : 'btn';
      const text = escapeHtml(el.label ?? 'Ссылка');
      if (!href) return `<span class="${cls}" aria-disabled="true">${text}</span>`;
      const target = p.newTab === false ? '' : ' target="_blank" rel="noopener"';
      return `<a class="${cls}" href="${escapeHtml(href)}"${target}>${text}</a>`;
    }
    case 'hint': {
      const place = p.place ?? 'top';
      const trigger = p.trigger ?? 'hover';
      const text = escapeHtml(p.text ?? el.label ?? 'Подсказка');
      return `<span class="hint-wrap hint-${place}" data-trigger="${trigger}"><button type="button" class="hint-mark" aria-label="Подсказка" aria-expanded="false">?</button><span class="hint-body" role="tooltip">${text}</span></span>`;
    }
    case 'table': {
      const empty = escapeHtml(p.empty ?? 'Пока нет данных');
      const html = tableHtml(value);
      const payload = JSON.stringify(tableData(value)).replace(/</g, '\\u003c');
      return `<div class="table-wrap" data-empty="${empty}"><script type="application/json" class="tbl-data">${payload}</script>${html || `<div class="tbl-empty">${empty}</div>`}</div>`;
    }
    case 'spoiler': {
      const title = escapeHtml(el.label ?? 'Подробнее');
      const source = p.text ?? el.label ?? '';
      const body = p.format === 'markdown' ? markupToHtml(source) : escapeHtml(source);
      return `<details class="spoiler"${p.open ? ' open' : ''}><summary>${title}</summary><div class="txt">${body}</div></details>`;
    }
    case 'chart': {
      // подпись — название диаграммы; на неё резервируем строку, чтобы SVG не вылезал
      const title = label;
      const height = Math.max(80, el.h - (label ? 22 : 0));
      const svg = chartSvg(value, Math.max(200, el.w), height);
      const empty = escapeHtml(p.empty ?? 'Пока нет данных');
      const body = svg ? `<div class="chart-wrap">${svg}</div>` : `<div class="chart-empty">${empty}</div>`;
      return `<div class="chart-box">${title}${body}</div>`;
    }
    case 'image': {
      const imageValue = value as ImageValue;
      const remote = imageValue?.url ? String(imageValue.url) : '';
      // Картинка с бэкенда идёт через прокси портала: один источник, кэш, проверка хоста.
      const src = remote ? `/media/proxy?url=${encodeURIComponent(remote)}` : '';
      const img = src
        ? `<img src="${src}" alt="${escapeHtml(el.label ?? '')}" onerror="this.closest('.imgbox').classList.add('img-missing');this.remove()">`
        : '';
      const body = img || '<div class="ph">картинки пока нет</div>';
      // «вписывать целиком» включено по умолчанию; выключено — заполняет с обрезкой
      const box = p.preview === false ? 'imgbox cover' : 'imgbox';
      // Обёртка клика есть всегда, даже пока картинки нет: SSE-обновление вставит
      // изображение внутрь неё, и просмотр заработает без перезагрузки страницы.
      if (p.zoom) {
        const href = p.newWindow ? ` data-href="${src}" data-new-window="1"` : '';
        return `${label}<div class="${box}"><button type="button" class="img-open" data-zoom="1"${href} aria-label="Увеличить">${body}</button></div>`;
      }
      if (p.newWindow) {
        const href = src ? ` href="${src}"` : '';
        return `${label}<div class="${box}"><a class="img-open"${href} target="_blank" rel="noopener" aria-label="Открыть в новом окне">${body}</a></div>`;
      }
      return `${label}<div class="${box}">${body}</div>`;
    }
    case 'gallery': {
      const limit = p.limit ?? 24;
      const shown = items.slice(0, limit);
      const cards = shown
        .filter((item) => item.url)
        .map((item) => {
          const src = `/media/proxy?url=${encodeURIComponent(item.url)}`;
          return `<a class="card" href="${escapeHtml(src)}" target="_blank" rel="noopener"${
            item.note ? ` title="${escapeHtml(item.note)}"` : ''
          }><img src="${escapeHtml(src)}" alt="${escapeHtml(item.note ?? '')}" loading="lazy"></a>`;
        })
        .join('');
      const empty = `<div class="empty">${escapeHtml(p.empty ?? 'Пока пусто')}</div>`;
      return `${label}<div class="gal" data-empty="${escapeHtml(p.empty ?? 'Пока пусто')}">${cards || empty}</div>`;
    }
    case 'list': {
      const items = Array.isArray(value) ? (value as string[]) : [];
      const list = items
        .map((item) => `<li>${escapeHtml(item)}</li>`)
        .join('');
      const empty = `<li class="empty">${escapeHtml(p.empty ?? 'Пока пусто')}</li>`;
      return `${label}<ul class="items" data-empty="${escapeHtml(p.empty ?? 'Пока пусто')}">${items.length ? list : empty}</ul>`;
    }
    case 'status': {
      const status = (value ?? {}) as StatusValue;
      const state = status.state ?? 'idle';
      const text = status.text || STATUS_TEXT[state] || STATUS_TEXT.idle;
      return `<div class="badge state-${escapeHtml(state)}"><i class="dot"></i><span class="txt">${escapeHtml(text)}</span></div>`;
    }
    case 'onload':
      return '';
    default:
      return '';
  }
}

function renderElement(
  el: Element,
  value: unknown,
  items: GalleryItem[],
  ui?: UiState,
  comboOptions?: string[],
): string {
  const isOnload = el.kind === 'onload';
  // ui — уже итог: настройки элемента с учётом переопределений бэкенда
  const hidden = ui ? ui.hidden.includes(el.id) : el.hidden;
  const disabled = ui ? ui.disabled.includes(el.id) : el.disabled;
  const props = el.props;
  const corners = props.corners ?? (props.rounded ? 'round' : 'auto');
  const style = [
    `left:${el.x}px`,
    `top:${el.y}px`,
    `width:${el.w}px`,
    `height:${el.h}px`,
    `--h:${el.h}px`,
    props.bg ? `background:${props.bg}` : '',
    props.border ? `border:1px solid ${props.borderColor ?? '#d7dde5'}` : '',
    props.border ? 'box-sizing:border-box' : '',
    props.border ? 'padding:8px' : '',
    props.align ? `text-align:${props.align}` : '',
    // триггер открытия на странице не виден: он только отправляет событие
    isOnload ? 'display:none' : '',
  ]
    .filter(Boolean)
    .join(';');
  const onload = isOnload ? ' data-onload="1"' : '';
  const classes = [
    'el',
    `k-${el.kind}`,
    sizeClass(el),
    corners === 'round' ? 'el-corners-round' : '',
    corners === 'square' ? 'el-corners-square' : '',
    hidden ? 'is-hidden' : '',
    disabled ? 'is-disabled' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return `<div class="${classes}" data-id="${escapeHtml(el.id)}" data-kind="${el.kind}"${eventAttr(el)}${onload} style="${style}">${renderInner(el, value, items, comboOptions)}</div>`;
}

export type UiState = { hidden: string[]; disabled: string[] };

/** Внутренняя разметка элемента — для точечного обновления по SSE. */
export function renderElementBody(
  el: Element,
  value: unknown,
  items: GalleryItem[],
  comboOptions?: string[],
): string {
  return renderInner(el, value, items, comboOptions);
}

export type PageOptions = {
  footer?: string;
  /** Ссылки в верхней панели: возврат к списку, выход в админку. */
  nav?: Array<{ href: string; label: string }>;
  /** Хлебные крошки: предки страницы от корня. */
  parents?: Array<{ href: string; label: string }>;
  badge?: string;
  /** Видимость и активность, которой управляет бэкенд. */
  ui?: UiState;
  /** Списки вариантов от бэкенда: id элемента → варианты. */
  comboOptions?: Record<string, string[]>;
};

export function renderPage(
  form: Form,
  values: Values,
  galleries: Record<string, GalleryItem[]>,
  options: PageOptions = {},
): string {
  const width = form.canvas.width;
  const bottom = Math.max(...form.elements.map((el) => el.y + el.h), 320);
  const height = form.canvas.height ?? bottom + 40;

  // порядок в DOM — визуальный: так на узком экране автопоток идёт сверху вниз, слева направо
  const elements = [...form.elements]
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((el) =>
      renderElement(el, values[el.id], galleries[el.id] ?? [], options.ui, options.comboOptions?.[el.id]),
    )
    .join('\n      ');
  // пустая страница — это нормально: показываем, что смотреть нечего, а не пустой блок
  const emptyPage =
    form.elements.length === 0
      ? '<div class="page-empty">Страница пуста</div>'
      : '';

  const nav = (options.nav ?? [])
    .map((item) => `<a class="navlink" href="${escapeHtml(item.href)}">${escapeHtml(item.label)}</a>`)
    .join('');
  const topbar = nav || options.badge
    ? `<div class="topbar">${nav}${options.badge ? `<span class="badge-note">${escapeHtml(options.badge)}</span>` : ''}</div>`
    : '';
  const footer = options.footer ?? '';
  const crumbs =
    options.parents && options.parents.length > 0
      ? `<nav class="crumbs" aria-label="путь"><a href="/pages">Страницы</a>${options.parents
          .map(
            (item) =>
              `<span class="sep">/</span><a href="${escapeHtml(item.href)}">${escapeHtml(item.label)}</a>`,
          )
          .join('')}<span class="sep">/</span><span aria-current="page">${escapeHtml(form.title)}</span></nav>`
      : '';

  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(form.title)}</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='9' fill='%234f8cff'/><rect x='7' y='10' width='18' height='4' rx='2' fill='white'/><rect x='7' y='18' width='12' height='4' rx='2' fill='white' opacity='.65'/></svg>">
<style>
${CSS}
</style>
</head>
<body>
<div class="wrap" data-page="${escapeHtml(form.slug)}">
  ${topbar}
  <header class="head">
    <span class="tag">page-studio</span>
    ${crumbs}
    <h1>${escapeHtml(form.title)}</h1>
    ${form.lead ? `<p>${escapeHtml(form.lead)}</p>` : ''}
  </header>
  <div class="stage">
    <div class="canvas" style="width:${width}px;height:${height}px">
      ${emptyPage}${elements}
    </div>
  </div>
  ${footer ? `<div class="foot">${escapeHtml(footer)}</div>` : ''}
</div>
<script>
${MARKUP}
</script>
<script>
${CLIENT}
</script>
</body>
</html>`;
}

const STATE_LABEL: Record<string, string> = {
  idle: 'нет данных',
  queued: 'в очереди',
  running: 'в работе',
  done: 'работает',
  failed: 'ошибка',
  ok: 'на связи',
  off: 'не проверяется',
  stale: 'давно не проверялось',
};

/** Статус страницы в списке: считается на сервере, а не берётся из записи бэкенда. */
function stateBadge(state?: { state: string; text?: string }): string {
  const name = state?.state ?? 'idle';
  const text = state?.text || STATE_LABEL[name] || STATE_LABEL.idle;
  return `<div class="card-state state-${escapeHtml(name)}"><i></i><span>${escapeHtml(text)}</span></div>`;
}

export function renderIndex(
  items: Array<{
    slug: string;
    title: string;
    lead?: string;
    elements: number;
    state?: { state: string; text?: string; ts?: string };
    health?: { state: string; text?: string; ts?: string };
    accessNote?: string;
    hidden?: boolean;
    link?: string;
    logo?: string;
    parent?: string;
    href?: string;
  }>,
  view: 'cards' | 'rows' | 'compact' | 'tree' = 'cards',
  heading: { title?: string; lead?: string } = {},
): string {
  const indexTitle = heading.title || 'Страницы';
  const indexLead =
    heading.lead || 'Портал-конструктор: элементы — это методы, обвязка — в бэкенде.';
  const hrefOf = (item: { slug: string; href?: string; link?: string }): string =>
    item.href ?? `/p/${item.slug}`;
  const cards = items
    .map((item) => {
      const external = Boolean(item.link);
      const href = external ? escapeHtml(item.link!) : escapeHtml(hrefOf(item));
      const target = external ? ' target="_blank" rel="noopener"' : '';
      const meta = external ? '↗ ссылка' : `${item.elements} элемент(ов)`;
      return `<a class="page" href="${href}"${target} data-state-for="${escapeHtml(item.slug)}">
      ${item.logo ? `<img class="page-logo" src="/logo/${escapeHtml(item.logo)}" alt="">` : ''}
      <div class="slug">${escapeHtml(item.slug)}</div>
      <h2>${escapeHtml(item.title)}</h2>
      ${item.lead ? `<p>${escapeHtml(item.lead)}</p>` : ''}
      <div class="meta">${meta}</div>
      ${stateBadge(item.health ?? item.state)}
    </a>`;
    })
    .join('\n    ');

  const tree = (() => {
    const known = new Set(items.map((item) => item.slug));
    const children = new Map<string | undefined, typeof items>();
    for (const item of items) {
      const parent = item.parent && known.has(item.parent) ? item.parent : undefined;
      const list = children.get(parent) ?? [];
      list.push(item);
      children.set(parent, list);
    }
    const render = (parent: string | undefined): string => {
      const list = children.get(parent) ?? [];
      if (list.length === 0) return '';
      return `<ul class="tree">${list
        .map((item) => {
          const link = `<a href="${escapeHtml(hrefOf(item))}"><span class="slug">${escapeHtml(item.slug)}</span> ${escapeHtml(item.title)}</a>`;
          const kids = children.get(item.slug) ?? [];
          return kids.length > 0
            ? `<li><details open><summary>${link}</summary>${render(item.slug)}</details></li>`
            : `<li>${link}</li>`;
        })
        .join('')}</ul>`;
    };
    return render(undefined);
  })();

  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>page-studio · страницы</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='9' fill='%234f8cff'/><rect x='7' y='10' width='18' height='4' rx='2' fill='white'/><rect x='7' y='18' width='12' height='4' rx='2' fill='white' opacity='.65'/></svg>">
<style>
${CSS}
.index { max-width: 960px; margin: 0 auto; padding: 48px 24px 64px; }
.index h1 { font-size: 26px; margin: 10px 0 4px; }
.index .sub { color: var(--muted); margin: 0 0 28px; }
.list { display: grid; gap: 14px; }
.page {
  display: block;
  text-decoration: none;
  color: inherit;
  background: var(--form);
  color: var(--ink);
  border-radius: 14px;
  padding: 18px 20px;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
  transition: transform 0.12s, box-shadow 0.12s;
}
.page:hover { transform: translateY(-2px); box-shadow: 0 16px 40px rgba(0, 0, 0, 0.45); }
.page h2 { margin: 4px 0 6px; font-size: 18px; }
.page p { margin: 0 0 10px; color: #4b5563; font-size: 14px; }
.page .slug { font: 600 11px/1 ui-monospace, Consolas, monospace; letter-spacing: 0.08em; text-transform: uppercase; color: #4f8cff; }
.page .meta { font-size: 12px; color: #6b7280; }
.card-state { display: flex; align-items: center; gap: 7px; margin-top: 10px; font-size: 12px; color: #6b7280; }
.card-state i { width: 8px; height: 8px; border-radius: 50%; background: #9aa3ae; flex: none; }
.card-state.state-done i,
.card-state.state-ok i { background: #2ea043; }
.card-state.state-queued i,
.card-state.state-running i { background: #4f8cff; }
.card-state.state-failed i,
.card-state.state-fail i { background: #f85149; }
.card-state.state-stale i { background: #d29922; }
.card-state.state-off i { background: #6b7787; }
.access-note { margin-top: 6px; font-size: 11px; color: #7d8794; }

.index .admin { margin-top: 28px; font-size: 13px; }
.index .admin a { color: var(--muted); }

/* вид списка: плитка — сетка квадратов, а не колонка широких строк */
.index.view-cards .list {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}
.index.view-cards .page {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-rows: auto auto auto 1fr auto;
  grid-template-areas:
    "slug logo"
    "title logo"
    "lead logo"
    "meta meta"
    "state state";
  column-gap: 12px;
  aspect-ratio: 1 / 1;
  padding: 16px 18px;
  overflow: hidden;
}
.index.view-cards .page .slug { grid-area: slug; }
.index.view-cards .page h2 { grid-area: title; }
.index.view-cards .page p { grid-area: lead; }
.index.view-cards .page .meta { grid-area: meta; }
.index.view-cards .page .card-state { grid-area: state; margin-top: 8px; }
.index.view-cards .page-logo {
  grid-area: logo;
  grid-row: 1 / span 3;
  align-self: start;
  justify-self: end;
  margin: 0;
}
.index.view-cards .page h2 {
  font-size: 17px;
  margin: 2px 0 8px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.index.view-cards .page p {
  margin: 0 0 10px;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 13px;
}
.index.view-cards .card-state { margin-top: auto; }
@media (max-width: 880px) {
  .index.view-cards .list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 600px) {
  .index.view-cards .list { grid-template-columns: 1fr; }
  .index.view-cards .page { aspect-ratio: auto; min-height: 170px; }
}

/* вид списка: строки */
.index.view-rows .list { gap: 8px; }
.index.view-rows .page { padding: 12px 16px; border-radius: 10px; }
.index.view-rows .page h2 { font-size: 16px; margin: 2px 0 0; }
.index.view-rows .page p { display: none; }
.index.view-rows .page .slug { font-size: 10px; }
.index.view-rows .card-state { margin-top: 6px; }

/* вид списка: компактный — счётчик по центру строки, статус справа */
.index.view-compact .list { gap: 4px; }
.index.view-compact .page {
  padding: 8px 12px;
  border-radius: 8px;
  box-shadow: none;
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  column-gap: 12px;
}
.index.view-compact .page:hover { transform: none; box-shadow: none; background: #eef1f6; }
.index.view-compact .page .slug,
.index.view-compact .page p { display: none; }
.index.view-compact .page-logo {
  position: absolute;
  left: 12px;
  top: 50%;
  transform: translateY(-50%);
  display: block;
  width: 24px;
  height: 24px;
  margin: 0;
}
.index.view-compact .page:has(.page-logo) h2 { padding-left: 36px; }
.index.view-compact .page h2 {
  grid-column: 1;
  font-size: 14px;
  margin: 0;
  padding-left: 36px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.index.view-compact .page .meta { grid-column: 2; margin: 0; text-align: center; white-space: nowrap; }
.index.view-compact .card-state { grid-column: 3; margin: 0; justify-content: flex-end; white-space: nowrap; }
</style>
</head>
<body>
<div class="index view-${view}">
  <span class="tag">page-studio</span>
  <h1>${escapeHtml(indexTitle)}</h1>
  <p class="sub">${escapeHtml(indexLead)}</p>
  <div class="list">
    ${view === 'tree' ? tree : cards}
  </div>
  <div class="admin"><a href="/admin">Конструктор страниц</a></div>
</div>
<script>
(function () {
  var LABEL = { idle: 'нет данных', queued: 'в очереди', running: 'в работе', done: 'работает', failed: 'ошибка' };
  function paint(slug, state) {
    var card = document.querySelector('[data-state-for="' + slug + '"]');
    if (!card) return;
    var box = card.querySelector('.card-state');
    if (!box) return;
    var name = (state && state.state) || 'idle';
    box.className = 'card-state state-' + name;
    var span = box.querySelector('span');
    if (span) span.textContent = (state && state.text) || LABEL[name] || LABEL.idle;
  }
  function poll() {
    fetch('/api/v1/pages')
      .then(function (res) { return res.json(); })
      .then(function (data) {
        (data.pages || []).forEach(function (page) { paint(page.slug, page.health || page.state); });
      })
      .catch(function () { /* список просто останется прежним */ });
  }
  poll();
  setInterval(poll, 15000);
})();
</script>
</body>
</html>`;
}

export function renderNotFound(): string {  return `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>Нет такой страницы</title>
<style>body{background:#0e1116;color:#e6edf3;font:15px/1.5 "Segoe UI",system-ui,sans-serif;display:grid;place-items:center;height:100vh;margin:0}
a{color:#4f8cff}</style></head><body><div><h1>404</h1><p>Такой формы нет. <a href="/">На главную</a></p></div></body></html>`;
}
