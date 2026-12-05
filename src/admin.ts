import { helpSummaries } from './help.js';

export function renderLogin(options: {
  next?: string;
  error?: string;
  disabled?: boolean;
  notice?: string;
  setup?: boolean;
} = {}): string {
  const error = options.error
    ? `<div class="err">${escapeLogin(options.error)}</div>`
    : '';
  const notice = options.notice
    ? `<div class="note">${escapeLogin(options.notice)}</div>`
    : '';
  const body = options.disabled
    ? `<div class="err">Вход выключен: не задан ADMIN_PASSWORD и нет ни одного администратора.</div>`
    : `<form method="post" action="/login">
      <input type="hidden" name="next" value="${escapeLogin(options.next ?? '/admin')}">
      <label>Логин<input name="user" autocomplete="username" autofocus></label>
      <label>Пароль<input name="password" type="password" autocomplete="current-password"></label>
      ${error}${notice}
      <button type="submit">Войти</button>
    </form>
    ${options.setup ? '<p class="setup"><a href="/setup">Портал ещё не настроен — пройти первичную настройку →</a></p>' : ''}`;

  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>page-studio · вход</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='9' fill='%234f8cff'/><rect x='7' y='10' width='18' height='4' rx='2' fill='white'/><rect x='7' y='18' width='12' height='4' rx='2' fill='white' opacity='.65'/></svg>">
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100vh; display: grid; place-items: center;
    background: #0b0e13; color: #e6edf3;
    font: 15px/1.5 "Segoe UI", system-ui, -apple-system, Arial, sans-serif;
  }
  .card {
    width: 340px; background: #121722; border: 1px solid #232c3b;
    border-radius: 14px; padding: 22px; box-shadow: 0 30px 80px rgba(0,0,0,.5);
  }
  h1 { margin: 0 0 4px; font-size: 20px; }
  p.sub { margin: 0 0 18px; color: #8b949e; font-size: 13px; }
  label { display: block; margin-bottom: 12px; font-size: 12px; color: #8b949e; }
  input {
    display: block; width: 100%; margin-top: 5px; padding: 9px 11px;
    background: #171d29; border: 1px solid #232c3b; border-radius: 8px;
    color: #e6edf3; font: inherit; outline: none;
  }
  input:focus { border-color: #4f8cff; }
  button {
    width: 100%; margin-top: 6px; padding: 10px; border: 0; border-radius: 8px;
    background: #4f8cff; color: #fff; font: 600 15px/1 inherit; cursor: pointer;
  }
  button:hover { filter: brightness(1.06); }
  .err {
    margin: 0 0 12px; padding: 8px 10px; border-radius: 8px;
    background: #2a1717; border: 1px solid #6b2a2a; color: #ff8b84; font-size: 13px;
  }
  .note {
    margin: 0 0 12px; padding: 8px 10px; border-radius: 8px;
    background: #16202b; border: 1px solid #243447; color: #9fb2c8; font-size: 13px;
  }
  .setup { margin: 14px 0 0; font-size: 12px; text-align: center; }
  .setup a { color: #4f8cff; text-decoration: none; }
</style>
</head>
<body>
  <div class="card">
    <h1>page-studio</h1>
    <p class="sub">Вход</p>
    ${body}
  </div>
</body>
</html>`;
}

function escapeLogin(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** 403 для вошедшего, но без прав: объясняем, а не прячем. */
export function renderForbidden(): string {
  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>page-studio · нет доступа</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='9' fill='%234f8cff'/></svg>">
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #0b0e13; color: #e6edf3;
    font: 15px/1.5 "Segoe UI", system-ui, -apple-system, Arial, sans-serif; }
  .card { width: 380px; background: #121722; border: 1px solid #232c3b; border-radius: 14px; padding: 24px; }
  h1 { margin: 0 0 8px; font-size: 20px; }
  p { margin: 0 0 16px; color: #8b949e; font-size: 14px; }
  a { color: #4f8cff; }
</style>
</head>
<body>
  <div class="card">
    <h1>Нет доступа</h1>
    <p>Эта часть портала доступна только администраторам. Попросите администратора выдать права.</p>
    <p><a href="/pages">К списку страниц</a> · <a href="/logout">Выйти</a></p>
  </div>
</body>
</html>`;
}

export function renderAdmin(): string {
  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>page-studio · админка</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='9' fill='%234f8cff'/><rect x='7' y='10' width='18' height='4' rx='2' fill='white'/><rect x='7' y='18' width='12' height='4' rx='2' fill='white' opacity='.65'/></svg>">
<link rel="stylesheet" href="/admin.css">
</head>
<body>
<header>
  <span class="brand">page-studio <span>· админка</span></span>
  <select id="form-select" title="страница"></select>
  <button class="btn" id="new-page" title="создать страницу">+ Страница</button>
  <button class="btn" id="page-settings" title="настройки страницы">Настройки</button>
  <button class="btn" id="integration-open" title="методы страницы: запросы, сниппеты, заготовки">Методы</button>
  <button class="btn" id="undo" title="отменить (Ctrl+Z)">↶</button>
  <button class="btn" id="redo" title="повторить (Ctrl+Shift+Z)">↷</button>
  <span class="zoom-controls">
    <button class="btn" id="zoom-out" title="уменьшить">−</button>
    <span id="zoom-value">100%</span>
    <button class="btn" id="zoom-in" title="увеличить">+</button>
  </span>
  <span class="spacer"></span>
  <a class="toplink" href="/admin/users">Пользователи</a>
  <button class="toplink" id="targets-open">Цели</button>
  <button class="toplink" id="tokens-open">Токены</button>
  <a class="toplink" href="/admin/settings">Настройки портала</a>
  <a class="toplink" href="/admin/help" target="_blank" rel="noopener">Справка</a>
  <a class="btn" href="/admin/logout" title="выйти из админки">Выйти</a>
</header>
<main>
  <aside class="panel">
    <h3>Палитра</h3>
    <div id="palette"></div>
    <div class="muted">Клик — элемент появляется на канвасе. Имя элемента станет именем метода.</div>
  </aside>
  <section id="stage">
    <div id="page-link-note" class="page-link-note is-empty"></div>
    <div id="canvas"></div>
    <div id="align-bar" hidden>
      <span class="muted">выравнять:</span>
      <button class="btn" data-align="left" title="по левому краю">⇤</button>
      <button class="btn" data-align="center" title="по центру">⇔</button>
      <button class="btn" data-align="right" title="по правому краю">⇥</button>
      <button class="btn" data-align="top" title="по верху">⤒</button>
      <button class="btn" data-align="middle" title="по середине">⇕</button>
      <button class="btn" data-align="bottom" title="по низу">⤓</button>
      <span id="align-count" class="muted"></span>
    </div>
  </section>
  <aside class="panel right" id="inspector"></aside>
</main>
<footer id="editor-footer">
  <button class="btn primary" id="publish">Опубликовать</button>
  <button class="btn" id="save">Сохранить</button>
  <a class="btn" id="preview" target="_blank" rel="noopener">Предпросмотр</a>
  <a class="btn" id="open" target="_blank" rel="noopener">Открыть</a>
  <span id="draft-badge" class="draft-badge" hidden>черновик</span>
  <span id="dirty-badge" class="dirty-badge" hidden>не сохранено</span>
  <span class="spacer"></span>
  <span id="saved-at" class="muted">—</span>
  <span id="status"></span>
</footer>
<div class="modal" id="modal" hidden>
  <div class="modal-box">
    <h3>Новая страница</h3>
    <label>Адрес (slug)<input id="new-slug" placeholder="recipes" autocomplete="off"></label>
    <label>Заголовок<input id="new-title" placeholder="Рецепты" autocomplete="off"></label>
    <p class="modal-hint">slug попадает в имена методов: <code>recipes.heading</code>. Менять его потом нельзя.</p>
    <div class="modal-actions">
      <button class="btn" id="new-cancel">Отмена</button>
      <button class="btn primary" id="new-create">Создать</button>
    </div>
  </div>
</div>
<div class="modal" id="page-modal" hidden>
  <div class="modal-box wide">
    <h3>Настройки страницы</h3>
    <div class="modal-grid">
      <section>
        <h4>Страница</h4>
        <label>Заголовок<input id="page-title" autocomplete="off"></label>
        <label>Подпись<input id="page-lead" autocomplete="off"></label>
        <p class="modal-hint">Заголовок виден в списке и в шапке страницы; подпись — под ним в списке.</p>
        <label>Родительская страница<select id="page-parent"><option value="">— корень —</option></select></label>
        <p class="modal-hint">Задаёт дерево и адрес: /p/&lt;родитель&gt;/&lt;страница&gt;. Методы страницы не меняются.</p>
        <label>Ширина канваса, px<input id="page-width" type="number" min="320" max="1920" step="10"></label>
        <label>Высота, px<input id="page-height" type="number" min="200" max="8000" step="10" placeholder="по содержимому"></label>
        <p class="modal-hint">Пустая высота — по содержимому. Заданная — фиксированная: элемент ниже границы подсвечивается на канвасе.</p>
        <label class="check-row"><input type="checkbox" id="page-redirect"> редирект на другой ресурс</label>
        <label>Адрес ссылки<input id="page-link" autocomplete="off" placeholder="https://… или /pages" disabled></label>
        <p class="modal-hint">Включите «редирект» — адрес станет активным. Плашка в списке будет вести туда, а <code>/p/&lt;slug&gt;</code> перенаправит. Страница может быть пустой: сохранится, но ничего не покажет.</p>
        <label>Логотип в списке<input type="file" id="page-logo-input" accept="image/png,image/jpeg"></label>
        <div class="logo-row">
          <img id="page-logo-preview" class="logo-preview" alt="" hidden>
          <button class="btn" id="page-logo-remove" type="button" hidden>убрать</button>
        </div>
        <p class="modal-hint">PNG или JPEG, до 600×600 пикселей и 200 КБ. Показывается в плитке, строках и компактном списке.</p>
      </section>
      <section>
        <h4>Доступ</h4>
        <label class="check-row"><input type="checkbox" id="page-hidden"> скрыть из списка страниц</label>
        <p class="modal-hint">Скрытую страницу видит только администратор: в списке её нет, по прямой ссылке остальным — 404.</p>
        <label>Группы<input id="page-access" autocomplete="off" placeholder="через запятую; пусто — для всех"></label>
        <p class="modal-hint" id="page-access-hint">Сейчас: для всех.</p>
        <p class="modal-hint">Страницу увидят участники любой из перечисленных групп. Группы назначаются на экране «Пользователи».</p>
      </section>
      <section>
        <h4>Редактор</h4>
        <div class="snap-panel">
          <label><input type="checkbox" id="snap-enabled" checked> <b>Магнит</b></label>
          <label><input type="checkbox" id="snap-edges" checked> края элементов</label>
          <label><input type="checkbox" id="snap-centers" checked> центры элементов</label>
          <label><input type="checkbox" id="snap-canvas" checked> края и центр канваса</label>
          <label><input type="checkbox" id="snap-resize" checked> изменение размера</label>
        </div>
        <p class="modal-hint">Магнит помогает ставить элементы ровно: при перетаскивании и растягивании края прилипают к выбранным целям. Настройки запоминаются в браузере.</p>
      </section>
    </div>
    <div class="modal-actions">
      <button class="btn danger" id="delete-page" style="margin-right:auto">Удалить страницу</button>
      <button class="btn" id="page-cancel">Отмена</button>
      <button class="btn primary" id="page-apply">Применить</button>
    </div>
  </div>
</div>
<div class="modal" id="tokens-modal" hidden>
  <div class="modal-box" style="width: 540px">
    <h3>Токены</h3>
    <div class="token-fresh" id="backend-token">
      <label>Токен записи для бэкенда<input id="portal-token" type="password" readonly value=""></label>
      <button class="btn" id="portal-token-reveal">показать</button>
      <button class="btn" id="portal-token-copy">копировать</button>
    </div>
    <p class="modal-hint">Этот токен бэкенд присылает как <code>Authorization: Bearer …</code>, когда пишет значения на страницу. Токены ниже — для админского API (скрипты, резервные копии), в n8n они не нужны.</p>
    <div id="token-fresh" class="token-fresh" hidden>
      <label>Новый токен API<input id="token-value" readonly></label>
      <button class="btn" id="token-copy">копировать</button>
    </div>
    <div id="token-list" class="token-list"></div>
    <div class="modal-actions">
      <input id="token-name" placeholder="имя, например n8n-backup" style="flex: 1; margin-right: 8px">
      <button class="btn primary" id="token-create">Создать</button>
      <button class="btn" id="token-close">Закрыть</button>
    </div>
  </div>
</div>
<div class="modal" id="targets-modal" hidden>
  <div class="modal-box" style="width: 580px">
    <h3>Цели событий</h3>
    <p class="modal-hint">Элемент хранит только имя цели. Адрес живёт здесь, поэтому страницу можно экспортировать, не выдавая адреса вебхуков.</p>
    <div id="target-list" class="token-list"></div>
    <div class="modal-actions">
      <input id="target-name" placeholder="имя, например n8n" style="flex: 1; margin-right: 6px">
      <input id="target-url" placeholder="http://…/webhook/…" style="flex: 2; margin-right: 6px">
      <button class="btn primary" id="target-save">Сохранить</button>
      <button class="btn" id="target-close">Закрыть</button>
    </div>
  </div>
</div>
<div class="modal" id="integration-modal" hidden>
  <div class="modal-box wide">
    <h3>Методы страницы</h3>
    <p class="modal-hint">Всё, что нужно бэкенду для этой страницы: адреса уже подставлены, токен — по кнопке. Запросы вставляются в n8n через «Import from cURL».</p>
    <div class="int-tools">
      <button class="btn" id="int-token">подставить токен</button>
      <button class="btn" id="int-http">скачать .http</button>
      <button class="btn" id="int-echo">включить эхо</button>
      <button class="btn" id="int-mock">подключить мок</button>
      <a class="btn" href="/admin/help" target="_blank" rel="noopener">справка</a>
      <span id="int-status" class="muted"></span>
    </div>
    <div class="int-journal">
      <div class="int-journal-head">
        <b>Журнал</b>
        <select id="int-log-page"></select>
        <label class="inline"><input type="checkbox" id="int-log-errors"> только ошибки</label>
        <button class="btn" id="int-log-refresh">обновить</button>
        <span id="int-log-status" class="muted"></span>
      </div>
      <div id="int-log-rows" class="int-log"></div>
    </div>
    <div id="int-body" class="int-body"><div class="muted">загружается…</div></div>
    <div class="modal-actions">
      <button class="btn" id="int-close">Закрыть</button>
    </div>
  </div>
</div>
<script>window.__HELP = ${JSON.stringify(helpSummaries()).replace(/</g, '\\u003c')};</script>
<script src="/admin.js"></script>
</body>
</html>`;
}
