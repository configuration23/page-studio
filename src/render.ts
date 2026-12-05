import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { EVENTS_OF, type Element, type Form } from './model.js';
import type { Values } from './state.js';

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

export type GalleryItem = { imageId: string; note?: string; createdAt?: string };

type StatusValue = { state?: string; text?: string };
type ImageValue = { imageId?: string } | null;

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

/**
 * Минимальный маркдаун. Вход уже экранирован, поэтому сырой HTML не проходит:
 * можно только то, что перечислено ниже. Ссылки — лишь http(s).
 */
function markupInline(text: string): string {
  return text
    .replace(MARKUP_CODE, '<code>$1</code>')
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

  const flushList = (): void => {
    if (!list) return;
    out.push(`<ul>${list.map((item) => `<li>${item}</li>`).join('')}</ul>`);
    list = null;
  };

  for (const line of lines) {
    if (line.trim() === '```') {
      flushList();
      out.push(inCode ? '</code></pre>' : '<pre><code>');
      inCode = !inCode;
      continue;
    }
    if (inCode) {
      out.push(line);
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
    case 'image': {
      const imageValue = value as ImageValue;
      const imageId = imageValue?.imageId ? String(imageValue.imageId) : '';
      const img = imageId
        ? `<img src="/media/${escapeHtml(imageId)}" alt="${escapeHtml(el.label ?? '')}">`
        : '<div class="ph">картинки пока нет</div>';
      // «вписывать целиком» включено по умолчанию; выключено — заполняет с обрезкой
      const box = p.preview === false ? 'imgbox cover' : 'imgbox';
      if (!imageId) return `${label}<div class="${box}">${img}</div>`;

      const src = `/media/${escapeHtml(imageId)}`;
      if (p.zoom) {
        const href = p.newWindow ? ` data-href="${src}"` : '';
        return `${label}<div class="${box}"><button type="button" class="img-open" data-zoom="1"${href} aria-label="Увеличить">${img}</button></div>`;
      }
      if (p.newWindow) {
        return `${label}<div class="${box}"><a class="img-open" href="${src}" target="_blank" rel="noopener" aria-label="Открыть в новом окне">${img}</a></div>`;
      }
      return `${label}<div class="${box}">${img}</div>`;
    }
    case 'gallery': {
      const limit = p.limit ?? 24;
      const shown = items.slice(0, limit);
      const cards = shown
        .map(
          (item) =>
            `<a class="card" href="/media/${escapeHtml(item.imageId)}" target="_blank" rel="noopener"${item.note ? ` title="${escapeHtml(item.note)}"` : ''}><img src="/media/${escapeHtml(item.imageId)}" alt="${escapeHtml(item.note ?? '')}" loading="lazy"></a>`,
        )
        .join('');
      const empty = `<div class="empty">${escapeHtml(p.empty ?? 'Пока пусто')}</div>`;
      return `${label}<div class="gal" data-empty="${escapeHtml(p.empty ?? 'Пока пусто')}">${shown.length ? cards : empty}</div>`;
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
  const style = [
    `left:${el.x}px`,
    `top:${el.y}px`,
    `width:${el.w}px`,
    `height:${el.h}px`,
    // триггер открытия на странице не виден: он только отправляет событие
    isOnload ? 'display:none' : '',
  ]
    .filter(Boolean)
    .join(';');
  const onload = isOnload ? ' data-onload="1"' : '';
  const classes = ['el', `k-${el.kind}`, sizeClass(el), hidden ? 'is-hidden' : '', disabled ? 'is-disabled' : '']
    .filter(Boolean)
    .join(' ');

  return `<div class="${classes}" data-id="${escapeHtml(el.id)}" data-kind="${el.kind}"${eventAttr(el)}${onload} style="${style}">${renderInner(el, value, items, comboOptions)}</div>`;
}

export type UiState = { hidden: string[]; disabled: string[] };

export type PageOptions = {
  footer?: string;
  /** Ссылки в верхней панели: возврат к списку, выход в админку. */
  nav?: Array<{ href: string; label: string }>;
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

  const elements = form.elements
    .map((el) =>
      renderElement(el, values[el.id], galleries[el.id] ?? [], options.ui, options.comboOptions?.[el.id]),
    )
    .join('\n      ');

  const nav = (options.nav ?? [])
    .map((item) => `<a class="navlink" href="${escapeHtml(item.href)}">${escapeHtml(item.label)}</a>`)
    .join('');
  const topbar = nav || options.badge
    ? `<div class="topbar">${nav}${options.badge ? `<span class="badge-note">${escapeHtml(options.badge)}</span>` : ''}</div>`
    : '';
  const footer = options.footer ?? '';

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
    <h1>${escapeHtml(form.title)}</h1>
    ${form.lead ? `<p>${escapeHtml(form.lead)}</p>` : ''}
  </header>
  <div class="stage">
    <div class="canvas" style="width:${width}px;height:${height}px">
      ${elements}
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
  }>,
  view: 'cards' | 'rows' | 'compact' = 'cards',
  heading: { title?: string; lead?: string } = {},
): string {
  const indexTitle = heading.title || 'Страницы';
  const indexLead =
    heading.lead || 'Портал-конструктор: элементы — это методы, обвязка — в бэкенде.';
  const cards = items
    .map((item) => {
      const external = Boolean(item.link);
      const href = external ? escapeHtml(item.link) : `/p/${escapeHtml(item.slug)}`;
      const target = external ? ' target="_blank" rel="noopener"' : '';
      const meta = external ? '↗ ссылка' : `${item.elements} элемент(ов)`;
      return `<a class="page" href="${href}"${target} data-state-for="${escapeHtml(item.slug)}">
      <div class="slug">${escapeHtml(item.slug)}</div>
      <h2>${escapeHtml(item.title)}</h2>
      ${item.lead ? `<p>${escapeHtml(item.lead)}</p>` : ''}
      <div class="meta">${meta}</div>
      ${stateBadge(item.health ?? item.state)}
    </a>`;
    })
    .join('\n    ');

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
.hint-wrap { position: relative; display: inline-flex; align-items: center; }
.hint-mark { width: 22px; height: 22px; border-radius: 50%; border: 1px solid #3d5a86; background: #1b2432;
  color: #9ec1ff; font: 600 12px/1 inherit; cursor: pointer; }
.hint-mark:hover { border-color: #4f8cff; }
.hint-body { position: absolute; z-index: 40; width: max-content; max-width: 280px; padding: 8px 10px;
  border-radius: 8px; background: #121722; border: 1px solid #2b3749; color: #d7dee7; font-size: 12px;
  line-height: 1.45; box-shadow: 0 12px 30px rgba(0, 0, 0, 0.45); display: none; text-align: left; }
.hint-wrap:hover .hint-body,
.hint-wrap:focus-within .hint-body,
.hint-wrap.is-open .hint-body { display: block; }
.hint-wrap[data-trigger="click"]:hover .hint-body { display: none; }
.hint-wrap[data-trigger="click"].is-open .hint-body { display: block; }
.hint-top .hint-body { bottom: 28px; left: 50%; transform: translateX(-50%); }
.hint-bottom .hint-body { top: 28px; left: 50%; transform: translateX(-50%); }
.hint-right .hint-body { left: 30px; top: 50%; transform: translateY(-50%); }
.hint-left .hint-body { right: 30px; top: 50%; transform: translateY(-50%); }
.index .admin { margin-top: 28px; font-size: 13px; }
.index .admin a { color: var(--muted); }

/* вид списка: плитка — сетка квадратов, а не колонка широких строк */
.index.view-cards .list {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}
.index.view-cards .page {
  display: flex;
  flex-direction: column;
  aspect-ratio: 1 / 1;
  padding: 16px 18px;
  overflow: hidden;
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

/* вид списка: компактный */
.index.view-compact .list { gap: 4px; }
.index.view-compact .page {
  padding: 8px 12px;
  border-radius: 8px;
  box-shadow: none;
  display: flex;
  align-items: baseline;
  gap: 10px;
}
.index.view-compact .page:hover { transform: none; box-shadow: none; background: #eef1f6; }
.index.view-compact .page .slug,
.index.view-compact .page p { display: none; }
.index.view-compact .page h2 { font-size: 14px; margin: 0; }
.index.view-compact .page .meta { margin-left: auto; }
.index.view-compact .card-state { margin-top: 0; margin-left: auto; }
</style>
</head>
<body>
<div class="index view-${view}">
  <span class="tag">page-studio</span>
  <h1>${escapeHtml(indexTitle)}</h1>
  <p class="sub">${escapeHtml(indexLead)}</p>
  <div class="list">
    ${cards}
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
