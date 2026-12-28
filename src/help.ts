import { EVENTS_OF, KINDS, VALUE_KINDS, type Kind } from './model.js';
import { renderMarkdown } from './render.js';

type Entry = {
  name: string;
  what: string;
  props?: Array<[string, string]>;
  pitfalls?: Array<[string, string]>;
};

/**
 * Справка по видам элементов — единственный источник.
 * Общая страница собирается из этих записей; у элемента — короткий итог и ссылка.
 */
const HELP: Record<Kind, Entry> = {
  label: {
    name: 'Текст',
    what: 'Блок текста: заголовок, пояснение, длинная инструкция. Длинный текст прокручивается внутри блока. Пользователь его не редактирует — для ввода есть «Абзац».',
    props: [
      ['данные', 'многострочный текст, переносы сохраняются, до 20 000 символов'],
      ['обмен', 'включён — появляются методы, и текст попадает в снимок формы; страница обновляет блок сразу, без перезагрузки'],
      ['формат', 'обычный текст или маркдаун: заголовки, жирный, списки, код, ссылки'],
      ['выравн.', 'слева, по центру или справа'],
    ],
    pitfalls: [
      ['401', 'для записи значений нужен PORTAL_TOKEN, а не токен админского API'],
      ['400', 'у текста не включён «обмен» или строка длиннее 20 000 символов'],
    ],
  },
  edit: {
    name: 'Строка',
    what: 'Однострочное поле ввода. Пользователь вводит текст, значение хранится на сервере по сессии и видно бэкенду.',
    props: [
      ['подсказка', 'серый текст внутри поля'],
      ['лимит', 'сколько символов разрешено'],
      ['значение', 'что показать по умолчанию'],
    ],
    pitfalls: [['401', 'нужен PORTAL_TOKEN'], ['400', 'строка длиннее лимита']],
  },
  memo: {
    name: 'Абзац',
    what: 'Многострочное поле ввода: промпты, сообщения, описания. Всё как у строки, но с переносами строк.',
    props: [
      ['подсказка', 'серый текст внутри поля'],
      ['лимит', 'сколько символов разрешено'],
      ['значение', 'что показать по умолчанию'],
    ],
    pitfalls: [['401', 'нужен PORTAL_TOKEN'], ['400', 'строка длиннее лимита']],
  },
  combo: {
    name: 'Выбор',
    what: 'Выпадающий список. Варианты из настроек — запасные: при загрузке страницы бэкенд может прислать свой список, и тогда показывается он. Если варианты поменять в админке и опубликовать, старый список бэкенда сбрасывается. Бэкенд получает выбранную строку; записать можно только строку из списка — произвольный текст не пройдёт.',
    props: [
      ['варианты', 'по одному в строке; запасной список, пока бэкенд не прислал свой'],
      ['значение', 'какой вариант выбран по умолчанию'],
    ],
    pitfalls: [
      ['400', 'записана строка, которой нет среди вариантов: сравнение точное'],
      ['400', 'в списке бэкенда пустой вариант, повтор или строка длиннее 80 символов'],
    ],
  },
  check: {
    name: 'Флажок',
    what: 'Галочка: true или false. Годится для согласий и переключателей.',
    pitfalls: [['400', 'ожидается true или false, не строка']],
  },
  button: {
    name: 'Кнопка',
    what: 'Ничего не хранит. По клику отправляет событие вместе со снимком всей формы. Результат появляется позже — записью других элементов.',
    props: [['подпись', 'текст на кнопке']],
    pitfalls: [
      ['событие не ушло', 'у кнопки не выбрана цель («куда уходит» в инспекторе)'],
      ['404', 'цель есть, но вебхук в бэкенде не зарегистрирован или путь другой'],
    ],
  },
  image: {
    name: 'Картинка',
    what: 'Место под одно изображение. Картинка живёт на бэкенде, портал показывает её через свой прокси. Бэкенд присылает адрес: { "url": "http://…", "note": "…" } (note — необязательно).',
    props: [
      ['вписывать', 'включено — без обрезки, выключено — заполняет блок'],
      ['по клику', 'открывать поверх страницы в затемнённом слое'],
      ['в новом окне', 'открывать отдельным окном без интерфейса портала'],
    ],
    pitfalls: [
      ['400', 'адрес не разрешён: хост не в списке «Хосты картинок с бэкенда» или значение не { url }'],
      ['заглушка', 'бэкенд недоступен или файл удалён — показывается «картинка недоступна»'],
    ],
  },
  gallery: {
    name: 'Галерея',
    what: 'Лента картинок с бэкенда. Значение — массив { "url": "…", "note": "…" }; при записи картинки в элемент «Картинка» она добавляется в начало галереи сама (в пределах «Штук»).',
    props: [
      ['штук', 'сколько последних показывать'],
      ['пусто', 'что показать, пока картинок нет'],
    ],
  },
  list: {
    name: 'Список',
    what: 'Строки от бэкенда: шаги обработки, статусы, названия. Это текст, а не картинки.',
    props: [['пусто', 'что показать, пока данных нет']],
    pitfalls: [['400', 'ожидается массив строк: до 100 штук по 300 символов']],
  },
  status: {
    name: 'Статус',
    what: 'Бейдж состояния: ожидание, в очереди, в работе, готово, ошибка. Страница обновляется сама, перезагружать не нужно.',
    pitfalls: [['400', 'state должен быть idle, queued, running, done или failed']],
  },
  onload: {
    name: 'Открытие',
    what: 'Невидимый на странице триггер: как только посетитель открыл страницу, портал отправляет событие со снимком формы. Нужен для дашбордов.',
    pitfalls: [
      ['событие не ушло', 'не выбрана цель («куда уходит» в инспекторе)'],
      ['событие не ушло', 'страница ещё не опубликована'],
    ],
  },
  link: {
    name: 'Ссылка',
    what: 'Кнопка-ссылка: ведёт на адрес в новой или текущей вкладке. Данных не хранит, событий не шлёт. Годится для «открыть документацию», «перейти в раздел».',
    props: [
      ['адрес', 'куда ведёт: http(s) или путь от корня, например /pages'],
      ['новая вкладка', 'открывать отдельно; по умолчанию да'],
      ['вид', 'основная кнопка или тихая ссылка'],
    ],
    pitfalls: [
      ['ссылка не работает', 'адрес должен начинаться с http(s):// или /; javascript: запрещён'],
    ],
  },
  hint: {
    name: 'Подсказка',
    what: 'Значок «?» в кружке: при наведении или клике показывает короткий текст — как заполнить поле, что означает кнопка. Данных не хранит.',
    props: [
      ['текст', 'до 500 символов'],
      ['положение', 'сверху, справа, снизу или слева от значка'],
      ['показ', 'по наведению или по клику (удобно на телефоне)'],
    ],
    pitfalls: [
      ['подсказка обрезается', 'у элемента мало места: увеличьте размер или смените положение'],
    ],
  },
  table: {
    name: 'Таблица',
    what: 'Таблица из данных бэкенда: колонки и строки. Портал к базе не подключается — бэкенд сам делает запрос и кладёт результат. Сортировка и фильтр работают в браузере.',
    props: [
      ['пусто', 'что показать, пока данных нет'],
    ],
    pitfalls: [
      ['400', 'значение не объект: ожидается { columns, rows }'],
      ['пусто', 'у колонок нет key или прислали больше 500 строк — лишнее отбрасывается'],
    ],
  },
  chart: {
    name: 'Диаграмма',
    what: 'Дорожная карта: секции-полосы, задачи со сроками, процентом и статусом, вехи. Данные — значение от бэкенда: плоский список задач, каждая ссылается на секцию по id или названию. Рисуется SVG, обновляется по SSE. Зависимости хранятся, но стрелки — вторым шагом.',
    props: [
      ['подпись', 'название диаграммы, показывается над ней'],
      ['пусто', 'что показать, пока данных нет'],
    ],
    pitfalls: [
      ['пусто', 'нет ни одной задачи и вехи или даты не разобрались'],
      ['400', 'значение не объект: ожидается { sections, tasks, milestones }'],
    ],
  },
  spoiler: {
    name: 'Спойлер',
    what: 'Свёрнутый блок: строка-заголовок и текст, который раскрывается по клику. Данных не хранит и событий не шлёт; вложенные элементы внутри пока не поддерживаются.',
    props: [
      ['данные', 'текст под заголовком, до 20 000 символов'],
      ['формат', 'обычный текст или маркдаун'],
      ['раскрыт', 'показывать развёрнутым сразу'],
    ],
    pitfalls: [
      ['пусто', 'не заполнены «данные» — раскрывать нечего'],
    ],
  },
};

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function kindAnchor(kind: Kind): string {
  return `kind-${kind}`;
}

export function elementSummary(kind: Kind): { name: string; what: string; anchor: string } {
  return { name: HELP[kind].name, what: HELP[kind].what, anchor: kindAnchor(kind) };
}

/** Короткие итоги для инспектора: встраиваются в страницу админки. */
export function helpSummaries(): Record<string, { name: string; what: string }> {
  const out: Record<string, { name: string; what: string }> = {};
  for (const kind of KINDS) out[kind] = { name: HELP[kind].name, what: HELP[kind].what };
  return out;
}

function methodLines(kind: Kind): Array<[string, string, string]> {
  const lines: Array<[string, string, string]> = [];
  if (VALUE_KINDS.has(kind)) {
    lines.push(['прочитать', '<страница>.<id>', 'GET  <портал>/api/v1/forms/<страница>/values/<id>?sid=<sid>']);
    lines.push(['записать', '<страница>.post_<id>', 'POST <портал>/api/v1/forms/<страница>/values/<id>?sid=<sid>']);
  } else if (kind === 'label') {
    lines.push(['с галочкой «обмен»', '<страница>.<id>', 'GET  <портал>/api/v1/forms/<страница>/values/<id>?sid=<sid>']);
    lines.push(['с галочкой «обмен»', '<страница>.post_<id>', 'POST <портал>/api/v1/forms/<страница>/values/<id>?sid=<sid>']);
  }
  for (const event of EVENTS_OF[kind] ?? []) {
    lines.push([
      'событие',
      `<страница>.${event}_<id>`,
      `POST <портал>/api/v1/forms/<страница>/events/<id>?sid=<sid>`,
    ]);
  }
  if (kind === 'combo') {
    lines.push([
      'варианты: прочитать',
      '<страница>.options_<id>',
      'GET  <портал>/api/v1/forms/<страница>/values/<id>/options',
    ]);
    lines.push([
      'варианты: записать',
      '<страница>.post_options_<id>',
      'POST <портал>/api/v1/forms/<страница>/values/<id>/options?sid=<sid>',
    ]);
  }
  return lines;
}

function writeExample(kind: Kind): string {
  if (!VALUE_KINDS.has(kind) && kind !== 'label') return '';
  if (kind === 'image') {
    return [
      'curl -X POST "<портал>/api/v1/forms/<страница>/values/<id>?sid=<sid>" \\',
      '  -H "Authorization: Bearer <PORTAL_TOKEN>" \\',
      '  -H "Content-Type: application/json" \\',
      '  -d \'{ "value": { "url": "http://192.168.1.95:5678/view/result.png", "note": "кот" } }\'',
    ].join('\n');
  }
  if (kind === 'gallery') {
    return [
      'curl -X POST "<портал>/api/v1/forms/<страница>/values/<id>?sid=<sid>" \\',
      '  -H "Authorization: Bearer <PORTAL_TOKEN>" \\',
      '  -H "Content-Type: application/json" \\',
      '  -d \'{ "value": [{ "url": "http://192.168.1.95:5678/view/1.png", "note": "первая" }] }\'',
    ].join('\n');
  }
  const body =
    kind === 'check'
      ? '{ "value": true }'
      : kind === 'list'
        ? '{ "value": ["строка", "ещё строка"] }'
        : kind === 'status'
          ? '{ "value": { "state": "running", "text": "работаю" } }'
          : kind === 'label'
            ? '{ "value": "текст до 20 000 символов" }'
            : kind === 'chart'
              ? CHART_SAMPLE
              : kind === 'table'
                ? TABLE_SAMPLE
                : '{ "value": "значение" }';
  return [
    'curl -X POST "<портал>/api/v1/forms/<страница>/values/<id>?sid=<sid>" \\',
    '  -H "Authorization: Bearer <PORTAL_TOKEN>" \\',
    '  -H "Content-Type: application/json" \\',
    `  -d '${body}'`,
  ].join('\n');
}

/** Тело для диаграммы: ровно то, что понимает элемент. */
const CHART_SAMPLE = [
  '{',
  '  "value": {',
  '    "sections": [',
  '      { "id": "sprint-1", "title": "Спринт 1" },',
  '      { "id": "sprint-2", "title": "Спринт 2" }',
  '    ],',
  '    "tasks": [',
  '      { "id": "api", "section": "Спринт 1", "title": "API заявок",',
  '        "start": "2026-01-05", "end": "2026-01-16", "progress": 100, "status": "done" },',
  '      { "id": "ui", "section": "Спринт 2", "title": "Интерфейс",',
  '        "start": "2026-01-19", "durationDays": 10, "progress": 40, "status": "active",',
  '        "deps": ["api"], "owner": "Аня" }',
  '    ],',
  '    "milestones": [',
  '      { "id": "demo", "date": "2026-01-30", "title": "Демо" }',
  '    ]',
  '  }',
  '}',
].join('\n');

const TABLE_SAMPLE = [
  '{',
  '  "value": {',
  '    "columns": [',
  '      { "key": "name", "title": "Имя" },',
  '      { "key": "status", "title": "Статус", "align": "left" },',
  '      { "key": "sum", "title": "Сумма", "align": "right" }',
  '    ],',
  '    "rows": [',
  '      { "name": "Заявка 1", "status": "в работе", "sum": 1200 },',
  '      { "name": "Заявка 2", "status": "закрыта", "sum": 800 }',
  '    ],',
  '    "total": 2',
  '  }',
  '}',
].join('\n');

function chartHowTo(): string {
  const fieldRows: Array<[string, string]> = [
    ['from', 'начало шкалы, YYYY-MM-DD; можно не задавать — посчитается по задачам'],
    ['to', 'конец шкалы, YYYY-MM-DD; если не разобралось или раньше from — посчитается по задачам'],
    ['sections[].id', 'id секции (полосы): sprint-1; можно не задавать — выдастся s1'],
    ['sections[].title', 'название секции, до 80 символов'],
    ['tasks[].id', 'id задачи: api; можно не задавать — выдастся t1'],
    ['tasks[].section', 'id или название секции; неизвестное название создаст секцию'],
    ['tasks[].title', 'название задачи, до 120 символов'],
    ['tasks[].start', 'начало задачи, YYYY-MM-DD'],
    ['tasks[].end', 'конец задачи; вместо него можно durationDays'],
    ['tasks[].durationDays', 'длина задачи в днях: end = start + N'],
    ['tasks[].progress', 'готовность 0–100'],
    ['tasks[].status', 'planned, active, done, risk, blocked; done даёт 100'],
    ['tasks[].deps', 'id задач-предшественников; стрелки — вторым шагом'],
    ['tasks[].owner', 'кто делает, до 80 символов; виден в подсказке'],
    ['tasks[].color', 'цвет вида #2ea043; без него — по статусу'],
    ['milestones[].date', 'дата вехи, YYYY-MM-DD'],
    ['milestones[].title', 'подпись вехи, до 120 символов'],
  ];
  const fields = fieldRows
    .map(([name, desc]) => `<tr><td><code>${esc(name)}</code></td><td>${esc(desc)}</td></tr>`)
    .join('');

  const curl = [
    'curl -X POST "<портал>/api/v1/forms/<страница>/values/<id>?sid=<sid>" \\',
    '  -H "Authorization: Bearer <PORTAL_TOKEN>" \\',
    '  -H "Content-Type: application/json" \\',
    `  -d '${CHART_SAMPLE}'`,
  ].join('\n');

  return [
    '<h3>Что положить в тело</h3>',
    '<p>Тело запроса — один объект <code>{ "value": { … } }</code>. Внутри: <code>sections</code>',
    '(полосы), <code>tasks</code> (плоский список задач) и <code>milestones</code>. Задача',
    'ссылается на секцию по id или названию — отдельная вложенность не нужна. Каждый POST',
    'заменяет данные целиком.</p>',
    `<table>${fields}</table>`,
    '<h3>Пример целиком</h3>',
    `<pre>${esc(curl)}</pre>`,
    '<h3>Как это работает</h3>',
    '<ul>',
    '<li>Секции — строки диаграммы. Задача с незнакомым названием секции создаёт её сам:</li>',
    '<li>передали <code>"section": "Спринт 3"</code> — появится секция «Спринт 3» с id <code>s3</code>.</li>',
    '<li>Без <code>section</code> задача попадает в строку «Без раздела».</li>',
    '<li><code>progress</code> — проценты 0–100; <code>status</code> задаёт цвет, <code>done</code> даёт 100.</li>',
    '<li>Вместо <code>end</code> можно прислать <code>durationDays</code> — дату конца посчитает портал.</li>',
    '<li>Шкала — месяцы; без <code>from</code>/<code>to</code> диапазон считается по задачам и вехам, минимум — неделя.</li>',
    '<li>Задачи и вехи за пределами диапазона обрезаются. Линия «сегодня» рисуется, только если',
    'сегодня попадает в диапазон.</li>',
    '<li>Ограничения: секций до 20, задач до 200, вех до 30. Лишнее отбрасывается молча.</li>',
    '<li>Значение привязано к сессии посетителя (<code>sid</code>). После записи страница',
    'обновляется по SSE — перезагружать её не нужно.</li>',
    '<li>Если диаграмма должна заполняться при открытии, добавьте элемент «Открытие» с событием',
    '<code>on_open</code> и в ответ на событие запишите значение в <code>sid</code> из его тела.</li>',
    '<li>Пока данных нет, показывается текст из свойства «пусто» — по умолчанию «Пока нет данных».</li>',
    '</ul>',
  ].join('\n');
}
function kindSection(kind: Kind): string {
  const entry = HELP[kind];
  const methods = methodLines(kind)
    .map(
      ([title, name, line]) =>
        `<tr><td>${esc(title)}</td><td><code>${esc(name)}</code></td><td><code>${esc(line)}</code></td></tr>`,
    )
    .join('');
  const props = (entry.props ?? [])
    .map(([name, desc]) => `<tr><td><code>${esc(name)}</code></td><td>${esc(desc)}</td></tr>`)
    .join('');
  const pitfalls = (entry.pitfalls ?? [])
    .map(([code, text]) => `<tr><td><code>${esc(code)}</code></td><td>${esc(text)}</td></tr>`)
    .join('');
  const write = kind === 'chart' ? '' : writeExample(kind);

  return [
    `<section id="${kindAnchor(kind)}">`,
    `<h2>${esc(entry.name)} <span class="k">${esc(kind)}</span></h2>`,
    `<p>${esc(entry.what)}</p>`,
    props ? `<h3>Свойства</h3><table>${props}</table>` : '',
    methods ? `<h3>Методы</h3><table><tr><th>что</th><th>метод</th><th>вызов</th></tr>${methods}</table>` : `<h3>Методы</h3><p>Элемент только показывает — методов нет.</p>`,
    write ? `<h3>Как записать</h3><pre>${esc(write)}</pre>` : '',
    kind === 'chart' ? chartHowTo() : '',
    kind === 'combo'
      ? `<h3>Как заменить варианты</h3><pre>${esc(
          [
            'curl -X POST "<портал>/api/v1/forms/<страница>/values/<id>/options?sid=<sid>" \\',
            '  -H "Authorization: Bearer <PORTAL_TOKEN>" \\',
            '  -H "Content-Type: application/json" \\',
            '  -d \'{"options": ["Первый", "Второй"]}\'',
          ].join('\n'),
        )}</pre>
        <p class="muted">Список общий для всех посетителей. Если <code>value</code> не передали,
        выбирается первый вариант; остальным сессиям выбор чинится автоматически.
        После правки вариантов в форме и публикации старый список бэкенда сбрасывается:
        его повторная присылка с тем же составом вернёт <code>ignored: true</code> и не
        откатит новые варианты. Новый список с другим составом принимается.</p>`
      : '',
    pitfalls ? `<h3>Частые ошибки</h3><table>${pitfalls}</table>` : '',
    `<p class="muted">Скрыть или отключить этот элемент из бэкенда:
     <code>POST …/ui/&lt;id&gt;</code> — см.
     <a href="#visibility">«Видимость и активность»</a>.</p>`,
    `</section>`,
  ]
    .filter(Boolean)
    .join('\n');
}

const COMMON = `# Справка портала

## Как всё устроено

Портал хранит состояние страницы и показывает то, что в него положили. Каждый элемент на
канвасе — это **метод**: имя элемента становится именем метода.

- пользователь открывает страницу и что-то вводит — значение хранится на сервере в рамках сессии;
- нажимает кнопку — портал отправляет **событие** на выбранную цель со снимком всей формы;
- бэкенд решает, что делать, и присылает обратно статус, картинку или текст;
- страница обновляется сама (SSE), перезагружать её не нужно.

## Маркдаун в тексте

У «Текста», «Спойлера» и подписи можно включить формат «маркдаун»:

- \`**жирный**\`, \`*курсив*\`, \`код\`, списки \`- пункт\`, ссылки \`[текст](https://…)\`;
- \`%%серый%%\` — приглушённый текст, как комментарий;
- \`::: spoiler Заголовок\` … \`:::\` — свёрнутый блок, раскрывается по клику.

Синтаксис одинаковый на страницах и в справке.

## Авторизация

| Что | Как | Для чего |
|---|---|---|
| Токен записи | \`Authorization: Bearer <PORTAL_TOKEN>\` | запись значений, картинок, состояния страницы |
| Токены админского API | \`Authorization: Bearer ps_…\` | скрипты: создать страницу, опубликовать, отозвать токен |
| Сессия админа | форма входа, кука | \`/admin\`, \`/admin/users\`, \`/admin/settings\` и предпросмотр |
| Сессия пользователя | форма входа, кука | закрытые страницы по группам |

Для записи значений нужен **токен записи**, а не токен API — это самая частая ошибка
при подключении.

## Первая настройка

Пока портал не настроен, на странице входа есть ссылка «Первичная настройка» — \`/setup\`.
Там создаётся первый администратор и решается, оставлять ли аварийный вход из \`.env\`.
Мастер проходится один раз; дальше изменения — в \`/admin/settings\`.

## Пользователи и доступ

- Пользователи заводятся на \`/admin/users\`: логин, имя, пароль, роль, группы.
- Роль \`admin\` пускает в конструктор, \`user\` — только на страницы.
- Пароли локальных хранятся хешем; у пользователей каталога пароля в портале нет.
- У страницы есть «Доступ по группам»: пусто — для всех, иначе нужен вход и членство
  хотя бы в одной из групп. Администратор видит всё.
- Скрытую страницу видит только администратор: остальным — 404.
- Страницу можно сделать ссылкой: «Редирект на другой ресурс» в настройках страницы.
  Плашка в списке ведёт на адрес, а \`/p/<страница>\` перенаправляет.
- Последнего администратора нельзя снять или выключить.

## Вложенность и адреса

- У страницы есть родитель: он задаёт дерево и адрес \`/p/<родитель>/<страница>\`.
- Slug и методы не меняются: \`страница.метод\` остаётся прежним, даже если страница
  переехала в дереве.
- Старый короткий адрес \`/p/<страница>\` перенаправляет на канонический.
- Если у страницы есть родитель, сверху показываются хлебные крошки.
- В списке страниц есть вид «дерево»; страницу с детьми удалить нельзя — сначала
  перенесите их.

## Картинки с бэкенда

- Картинки живут на бэкенде, портал их не хранит. Значение картинки:
  \`{ "url": "http://…", "note": "…" }\` — \`note\` необязательна.
- Галерея — массив таких же объектов \`{ "url": "…", "note": "…" }\`. Порядок — как в
  значении; пишется тем же \`POST …/values/<id>\` с JSON.
- Когда бэкенд записывает картинку в элемент «Картинка», она сама встаёт в начало
  всех галерей страницы (не больше «Штук» из свойств галереи).
- Адреса проверяются по белому списку: \`/admin/settings\` → «Хосты картинок с бэкенда»,
  формат \`host:port\` через запятую. Чужой хост при записи получает 400.
- Браузер получает картинку через прокси портала \`/media/proxy?url=…\`: один origin,
  без редиректов, png/jpeg/webp/gif/svg до 10 МБ, таймаут 5 с. SVG — в песочнице.
- Если бэкенд недоступен или файл удалён, на странице будет «картинка недоступна»,
  а страница продолжит работать.
- Старое хранилище \`/media/<id>\` отключено и отвечает 410; сохранённые в нём картинки
  удалены.

## Правка диаграммы по частям

Примеры — для страницы \`roadmap\`, элемента \`plan\` и сессии \`abc123\`. Чтение без токена,
запись — с \`Authorization: Bearer <PORTAL_TOKEN>\`.

### Прочитать значение и версию

\`\`\`bash
curl "<портал>/api/v1/forms/roadmap/values/plan/chart?sid=abc123"
\`\`\`

\`\`\`json
{
  "value": {
    "from": "2026-01-03", "to": "2026-02-01",
    "sections": [{ "id": "s1", "title": "Спринт 1" }],
    "tasks": [
      { "id": "t1", "section": "s1", "title": "API заявок",
        "start": "2026-01-05", "end": "2026-01-16",
        "progress": 100, "status": "done", "deps": [] }
    ],
    "milestones": [{ "id": "m1", "date": "2026-01-30", "title": "Демо" }]
  },
  "version": "sha256:34a31c23dff07e8b"
}
\`\`\`

### Примерить правку (ничего не пишет)

\`\`\`bash
curl -X POST "<портал>/api/v1/forms/roadmap/values/plan/chart/ops?sid=abc123&dry=1" \
  -H "Authorization: Bearer <PORTAL_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "ifVersion": "sha256:34a31c23dff07e8b",
    "ops": [
      { "op": "task.update", "task": "t1", "set": { "end": "2026-01-20", "progress": 100 } },
      { "op": "task.add", "section": "Спринт 2", "title": "Интерфейс",
        "start": "2026-01-19", "durationDays": 10, "status": "active" }
    ]
  }'
\`\`\`

В ответе \`"dry": true\`, новое значение и \`"changes"\`; секция «Спринт 2» появится с id \`s2\`.

### Применить

Тот же запрос без \`&dry=1\` — вернётся \`"dry": false\` и новая \`version\`.

### Короткие пути (одна операция за вызов)

\`\`\`bash
# секция
curl -X POST "<портал>/api/v1/forms/roadmap/values/plan/chart/sections?sid=abc123" \
  -H "Authorization: Bearer <PORTAL_TOKEN>" -H "Content-Type: application/json" \
  -d '{ "title": "Спринт 3" }'

# задача в секцию s2; section можно названием
curl -X POST "<портал>/api/v1/forms/roadmap/values/plan/chart/tasks?sid=abc123" \
  -H "Authorization: Bearer <PORTAL_TOKEN>" -H "Content-Type: application/json" \
  -d '{ "section": "Спринт 2", "title": "Тесты", "start": "2026-01-21",
        "end": "2026-01-29", "status": "planned" }'

# поправить задачу t2
curl -X PATCH "<портал>/api/v1/forms/roadmap/values/plan/chart/tasks/t2?sid=abc123" \
  -H "Authorization: Bearer <PORTAL_TOKEN>" -H "Content-Type: application/json" \
  -d '{ "progress": 60, "status": "active" }'

# удалить задачу t2
curl -X DELETE "<портал>/api/v1/forms/roadmap/values/plan/chart/tasks/t2?sid=abc123" \
  -H "Authorization: Bearer <PORTAL_TOKEN>"

# веха
curl -X POST "<портал>/api/v1/forms/roadmap/values/plan/chart/milestones?sid=abc123" \
  -H "Authorization: Bearer <PORTAL_TOKEN>" -H "Content-Type: application/json" \
  -d '{ "date": "2026-02-10", "title": "Релиз" }'

# сдвинуть все задачи и вехи на неделю
curl -X POST "<портал>/api/v1/forms/roadmap/values/plan/chart/ops?sid=abc123" \
  -H "Authorization: Bearer <PORTAL_TOKEN>" -H "Content-Type: application/json" \
  -d '{ "ops": [{ "op": "shift", "section": "all", "days": 7 }] }'
\`\`\`

### Если пришло 409

\`\`\`json
{ "error": "диаграмму уже изменили: перечитайте и повторите",
  "details": { "version": "sha256:cd34…" } }
\`\`\`

Перечитайте \`GET …/chart\` и повторите с новым \`ifVersion\`. Так чужая правка не затирается.

### Операции

| op | поля |
|---|---|
| \`section.add\` | \`title\` |
| \`section.update\` | \`section\`, \`set.title\` |
| \`section.delete\` | \`section\`, \`force?\` — с задачами только с \`force: true\` |
| \`section.move\` | \`section\`, \`index\` |
| \`task.add\` | \`title\`, \`start\`, \`end\` или \`durationDays\`, \`section?\`, \`progress?\`, \`status?\`, \`deps?\`, \`owner?\`, \`color?\`, \`id?\` |
| \`task.update\` | \`task\`, \`set.{title,start,end,durationDays,section,progress,status,deps,owner,color}\` |
| \`task.delete\` | \`task\` |
| \`task.move\` | \`task\`, \`index\` |
| \`milestone.add\` | \`date\`, \`title\` |
| \`milestone.update\` | \`milestone\`, \`set.{date,title,status}\` |
| \`milestone.delete\` | \`milestone\` |
| \`milestone.move\` | \`milestone\`, \`index\` |
| \`range.set\` | \`from\`, \`to\` |
| \`shift\` | \`section\` (\`all\`, \`tasks\`, \`milestones\`), \`days\` |
| \`replace\` | \`value\` — заменить целиком |
| \`clear\` | — |

\`task\` и \`milestone\` — id (\`t1\`, \`m1\`) или точное название. \`section\` — id или название;
незнакомое название в \`task.add\` создаёт новую секцию. Ограничения: секций 20, задач 200,
вех 30.

## Экспорт и снимки
## Экспорт и снимки
## Экспорт и снимки

\`/admin/settings\` → «Обслуживание»: скачать экспорт (один JSON со страницами,
настройками, целями, людьми и списками), сделать снимок, проверить и применить импорт.
Пользователи и API-токены при импорте **не перезаписываются**, а перед применением
портал сам делает снимок текущего состояния.

## Адреса

| Метод | Адрес | Что делает |
|---|---|---|
| GET | \`/p/<страница>\` | страница для пользователя |
| GET | \`/api/v1/forms/<страница>/manifest\` | элементы, методы, цели (без адресов) |
| GET | \`/api/v1/forms/<страница>/values/<id>?sid=<sid>\` | прочитать значение |
| GET | \`/api/v1/forms/<страница>/values?sid=<sid>\` | вся страница разом: значения, галереи, видимость |
| POST | \`/api/v1/forms/<страница>/values/<id>?sid=<sid>\` | записать значение (JSON) |
| POST | \`/api/v1/forms/<страница>/events/<id>?sid=<sid>\` | браузер: событие |
| GET | \`/api/v1/forms/<страница>/stream\` | SSE: изменения |
| GET | \`/api/v1/forms/<страница>/state\` | состояние страницы (общее) |
| POST | \`/api/v1/forms/<страница>/state\` | бэкенд: записать состояние страницы |
| GET | \`/api/v1/forms/<страница>/ui\` | что скрыто и что неактивно в сессии |
| POST | \`/api/v1/forms/<страница>/ui/<id>\` | бэкенд: скрыть/показать один элемент |
| GET | \`/media/proxy?url=<адрес>\` | картинка с бэкенда через белый список хостов |
| GET | \`/api/v1/pages\` | список страниц со статусами |

\`sid\` — идентификатор сессии посетителя: приходит в событии полем \`sid\` и в куке
\`ps_sid\`. Без него запись не поймёт, какой странице отдать значение.

## События и цели

Событие уходит на **цель** — именованный адрес из «Цели событий». В элементе хранится
только имя цели, поэтому страницу можно переносить между стендами, не выдавая адреса
вебхуков.

В теле события есть \`values\` (значения по id элемента), \`counts\` — сколько элементов
каждого вида на странице — и дубли в \`values\` вида \`total_<вид>\`. Например, если на
странице три диаграммы, в теле будет \`counts.chart: 3\` и \`values.total_chart: 3\`, а сами
диаграммы — в \`values\` по своим id. Так бэкенд сразу видит, что перебирать три штуки, а
не одну.

Рядом лежит \`labels\` — подписи элементов по id. Подпись задаётся в настройках элемента
(«Подпись»), в значения не входит, но бэкенду нужна: по ней удобно называть поля в
сообщениях, не завязываясь на id.

## Видимость и активность

Один параметр: галочки «скрыт на странице» и «неактивен» в инспекторе и те же поля из
бэкенда. Изменение общее — его видят все посетители, админка показывает новое значение.

\`\`\`bash
# скрыть элемент
curl -X POST "<портал>/api/v1/forms/<страница>/ui/<id>" \\
  -H "Authorization: Bearer <PORTAL_TOKEN>" \\
  -H "Content-Type: application/json" \\
  -d '{"hidden": true}'

# вернуть обратно (в том числе показать скрытый в настройках)
curl -X POST "<портал>/api/v1/forms/<страница>/ui/<id>" \\
  -H "Authorization: Bearer <PORTAL_TOKEN>" \\
  -H "Content-Type: application/json" \\
  -d '{"hidden": false}'
\`\`\`

\`disabled\` работает так же: элемент остаётся на месте, но серый и не реагирует. Прочитать
текущее состояние страницы: \`GET <портал>/api/v1/forms/<страница>/ui\` →
\`{"hidden":["a"],"disabled":["b"]}\`.

Открытые страницы получают изменение по SSE. Если у страницы есть черновик, публикация
вернёт его значения — API правит опубликованную версию.

## Частые ошибки

| Код | Причина | Что делать |
|---|---|---|
| 401 | не тот токен | для значений — токен записи, не токен API |
| 415 | не тот Content-Type | для значения — \`application/json\`; прокси берёт только картинки |
| 400 | нет \`sid\` | брать \`sid\` из тела события |
| 404 | нет такой страницы или элемента | проверить \`slug\` и \`id\` в манифесте |
`;

const STYLE = `
:root { --bg:#0b0e13; --text:#e6edf3; --muted:#8b949e; --line:#232c3b; --accent:#4f8cff; --panel:#121722; }
* { box-sizing: border-box; }
body { margin:0; background:var(--bg); color:var(--text); font:15px/1.6 "Segoe UI", system-ui, -apple-system, Arial, sans-serif; }
.layout { display:grid; grid-template-columns: 260px minmax(0, 900px); gap:36px; max-width:1250px; margin:0 auto; padding:28px 24px 80px; }
.toc { position:sticky; top:24px; align-self:start; font-size:13px; }
.toc a { display:block; color:var(--muted); text-decoration:none; padding:3px 0; }
.toc a:hover { color:var(--text); }
.toc .group { margin:16px 0 4px; color:#6b7787; text-transform:uppercase; letter-spacing:.07em; font-size:10px; }
main h1 { margin:0 0 14px; font-size:28px; }
main h2 { margin:34px 0 10px; font-size:20px; padding-top:10px; border-top:1px solid var(--line); }
main h3 { margin:20px 0 8px; font-size:15px; color:#c9d1d9; }
main p { margin:8px 0; }
main code { background:var(--panel); border:1px solid var(--line); border-radius:5px; padding:1px 5px; font-family:ui-monospace, Consolas, monospace; font-size:.92em; }
main pre { background:var(--panel); border:1px solid var(--line); border-radius:10px; padding:12px 14px; overflow:auto; }
main pre code { background:none; border:0; padding:0; }
main table { border-collapse:collapse; width:100%; margin:8px 0 4px; font-size:13px; }
main th, main td { border:1px solid var(--line); padding:6px 9px; text-align:left; vertical-align:top; }
main th { background:var(--panel); font-weight:600; }
main ul { margin:8px 0; padding-left:22px; }
main a { color:var(--accent); }
.k { font-size:11px; color:#6b7787; font-weight:400; }
section h2 { scroll-margin-top:20px; }
@media (max-width: 900px) { .layout { grid-template-columns: 1fr; } .toc { position:static; } }
.md-muted { color: #8b949e; }
.md-spoiler { border: 1px solid #2c3644; border-radius: 8px; background: #121722; margin: 8px 0; }
.md-spoiler summary { cursor: pointer; padding: 8px 12px; font-weight: 600; color: #e6edf3; }
.md-spoiler summary:hover { background: #171d29; }
.md-spoiler-body { padding: 0 12px 10px; }
`;

/** Полная страница справки: общие разделы + раздел на каждый вид элемента. */
export function guidePage(): string {
  const kinds = KINDS.map((kind) => `<a href="#${kindAnchor(kind)}">${esc(HELP[kind].name)}</a>`).join('');
  const sections = KINDS.map((kind) => kindSection(kind)).join('\n');
  const commonHtml = renderMarkdown(COMMON, 1)
    .replace('<h2>Как всё устроено</h2>', '<h2 id="how">Как всё устроено</h2>')
    .replace('<h2>Маркдаун в тексте</h2>', '<h2 id="markdown">Маркдаун в тексте</h2>')
    .replace('<h2>Авторизация</h2>', '<h2 id="auth">Авторизация</h2>')
    .replace('<h2>Первая настройка</h2>', '<h2 id="setup">Первая настройка</h2>')
    .replace('<h2>Пользователи и доступ</h2>', '<h2 id="access">Пользователи и доступ</h2>')
    .replace('<h2>Вложенность и адреса</h2>', '<h2 id="nesting">Вложенность и адреса</h2>')
    .replace('<h2>Картинки с бэкенда</h2>', '<h2 id="media">Картинки с бэкенда</h2>')
    .replace('<h2>Правка диаграммы по частям</h2>', '<h2 id="chart-ops">Правка диаграммы по частям</h2>')
    .replace('<h2>Экспорт и снимки</h2>', '<h2 id="export">Экспорт и снимки</h2>')
    .replace('<h2>Адреса</h2>', '<h2 id="api">Адреса</h2>')
    .replace('<h2>События и цели</h2>', '<h2 id="events">События и цели</h2>')
    .replace('<h2>Видимость и активность</h2>', '<h2 id="visibility">Видимость и активность</h2>')
    .replace('<h2>Частые ошибки</h2>', '<h2 id="errors">Частые ошибки</h2>');

  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Справка портала</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='9' fill='%234f8cff'/><rect x='7' y='10' width='18' height='4' rx='2' fill='white'/><rect x='7' y='18' width='12' height='4' rx='2' fill='white' opacity='.65'/></svg>">
<style>${STYLE}</style>
</head>
<body>
<div class="layout">
  <nav class="toc">
    <a href="#top"><b>Справка</b></a>
    <div class="group">Общее</div>
    <a href="#how">Как всё устроено</a>
    <a href="#markdown">Маркдаун в тексте</a>
    <a href="#auth">Авторизация</a>
    <a href="#setup">Первая настройка</a>
    <a href="#access">Пользователи и доступ</a>
    <a href="#api">Адреса</a>
    <a href="#events">События и цели</a>
    <a href="#visibility">Видимость и активность</a>
    <a href="#nesting">Вложенность и адреса</a>
    <a href="#media">Картинки с бэкенда</a>
    <a href="#chart-ops">Правка диаграммы по частям</a>
    <a href="#export">Экспорт и снимки</a>
    <a href="#errors">Частые ошибки</a>
    <div class="group">Элементы</div>
    ${kinds}
  </nav>
  <main id="top">
    ${commonHtml}
    <section id="kinds">
      <h2>Элементы</h2>
      <p>У каждого вида — что это, свойства, методы и частые ошибки. Методы показаны шаблоном:
      <code>&lt;страница&gt;</code>, <code>&lt;id&gt;</code>, <code>&lt;sid&gt;</code> подставляются по вашей странице.</p>
    </section>
    ${sections}
  </main>
</div>
</body>
</html>`;
}
