/** Общие настройки портала: отдельный экран, доступен только администраторам. */
export function renderSettingsPage(options: {
  pages: Array<{ slug: string; title: string }>;
  users: number;
  groups: number;
}): string {
  const pageOptions = options.pages
    .map((page) => `<option value="${escapeHtml(page.slug)}">${escapeHtml(page.title)} (${escapeHtml(page.slug)})</option>`)
    .join('');

  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>page-studio · настройки</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='9' fill='%234f8cff'/></svg>">
<style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #0b0e13; color: #e6edf3;
    font: 14px/1.5 "Segoe UI", system-ui, -apple-system, Arial, sans-serif; }
  header { display: flex; align-items: center; gap: 12px; padding: 10px 16px;
    border-bottom: 1px solid #232c3b; background: #121722; }
  header .brand { font-weight: 600; }
  header .brand span { color: #8b949e; font-weight: 400; }
  header a { color: #8b949e; text-decoration: none; margin-left: auto; }
  header a:hover { color: #e6edf3; }
  main { padding: 20px 16px 60px; max-width: 860px; margin: 0 auto; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  p.lead { color: #8b949e; margin: 0 0 20px; font-size: 13px; }
  section { border: 1px solid #1d2532; border-radius: 12px; padding: 16px 18px; margin-bottom: 16px; background: #10151f; }
  section h2 { margin: 0 0 12px; font-size: 15px; }
  label { display: block; margin-bottom: 12px; font-size: 12px; color: #8b949e; }
  input, select { display: block; width: 100%; margin-top: 4px; padding: 8px 10px;
    background: #171d29; border: 1px solid #232c3b; border-radius: 8px; color: #e6edf3; font: inherit; outline: none; }
  input:focus, select:focus { border-color: #4f8cff; }
  input:disabled { opacity: .55; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 14px; }
  .grid3 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0 12px; }
  .check { display: flex; align-items: flex-start; gap: 8px; font-size: 13px; color: #c9d1d9; margin-bottom: 12px; }
  .check input { width: auto; margin: 2px 0 0; }
  .hint { font-size: 12px; color: #8b949e; margin: -6px 0 12px; }
  .warn { color: #e3b341; }
  .btn { background: #1b2432; color: #e6edf3; border: 1px solid #2b3749; border-radius: 8px;
    padding: 8px 12px; font: 13px/1 inherit; cursor: pointer; }
  .btn:hover { border-color: #4f8cff; }
  .btn.primary { background: #4f8cff; border-color: #4f8cff; color: #fff; font-weight: 600; }
  .actions { display: flex; align-items: center; gap: 12px; margin-top: 4px; }
  #status { font-size: 13px; color: #8b949e; }
  #status.ok { color: #2ea043; }
  #status.err { color: #ff8b84; }
  .stats { display: flex; gap: 18px; font-size: 13px; color: #8b949e; margin: 0 0 16px; }
  .stage { display: inline-block; padding: 1px 8px; border-radius: 999px; background: #1b2432;
    border: 1px solid #2b3749; font-size: 11px; color: #9fb2c8; margin-left: 8px; }
  .row-actions { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; margin-bottom: 10px; }
  #import-file { width: auto; padding: 6px; font-size: 12px; }
  .import-report { margin: 10px 0 0; padding: 10px 12px; border: 1px solid #232c3b; border-radius: 8px;
    background: #0b0e13; color: #9fb2c8; font: 12px/1.5 ui-monospace, Consolas, monospace; white-space: pre-wrap; max-height: 220px; overflow: auto; }
  .snapshot-list { margin: 0; padding: 0; list-style: none; font-size: 12px; }
  .snapshot-list li { padding: 2px 0; }
</style>
</head>
<body>
<header>
  <span class="brand">page-studio <span>· настройки портала</span></span>
  <a href="/admin">← в конструктор</a>
</header>
<main>
  <h1>Настройки портала</h1>
  <p class="lead">Общие для всех страниц. Доступ к страницам — в настройках самой страницы.</p>
  <div class="stats">
    <span>страниц: ${options.pages.length}</span>
    <span>пользователей: ${options.users}</span>
    <span>групп: ${options.groups}</span>
  </div>

  <section>
    <h2>Список страниц</h2>
    <div class="grid">
      <label>Заголовок<input id="index-title" autocomplete="off" placeholder="Страницы"></label>
      <label>Подпись<input id="index-lead" autocomplete="off" placeholder="короткое описание портала"></label>
    </div>
    <div class="grid">
      <label>Вид списка
        <select id="list-view">
          <option value="cards">плитка</option>
          <option value="rows">строки</option>
          <option value="compact">компактный список</option>
          <option value="tree">дерево</option>
        </select>
      </label>
      <label>Тема
        <select id="theme">
          <option value="dark">тёмная</option>
          <option value="light">светлая</option>
          <option value="auto">как в браузере</option>
        </select>
      </label>
    </div>
    <label>Отступ под содержимым в редакторе, клеток
      <input id="canvas-pad" type="number" min="0" max="40" step="1">
    </label>
    <p class="hint">Сколько клеток сетки (8 px) оставлять под последним элементом на канвасе. По умолчанию 2.</p>
    <label>Хосты картинок с бэкенда
      <input id="media-hosts" placeholder="192.168.1.95:5678, cdn.local">
    </label>
    <p class="hint">Через запятую, в виде host:port. Пусто — портал не проксирует внешние картинки.</p>
    <div class="grid">
      <label>Открывать при входе
        <select id="default-page"><option value="">список страниц</option>${pageOptions}</select>
      </label>
    </div>
    <label>«На связи» устаревает через, мин<input id="stale-minutes" type="number" min="1" max="1440" step="1" placeholder="30"></label>
    <p class="hint">Статус в списке свежий, пока были события. После этого срока — «давно не проверялось».</p>
  </section>

  <section>
    <h2>Вход и безопасность</h2>
    <label class="check">
      <input type="checkbox" id="env-admin">
      <span>Разрешить аварийный вход из <code>.env</code><br>
      <span class="hint">Нужен, если потерялись пароли или сломались настройки. Включайте, пока не убедитесь, что локальный админ работает.</span></span>
    </label>
    <div class="grid3">
      <label>Задержка с попытки<input id="bo-after" type="number" min="1" max="20" step="1"></label>
      <label>Пауза, мс<input id="bo-base" type="number" min="100" max="60000" step="100"></label>
      <label>Множитель<input id="bo-factor" type="number" min="1" max="10" step="0.1"></label>
      <label>Предел, мс<input id="bo-max" type="number" min="1000" max="3600000" step="1000"></label>
    </div>
    <p class="hint">После указанной неудачной попытки вход ждёт: пауза × множитель за каждую следующую, но не дольше предела.</p>
  </section>

  <section>
    <h2>Каталог LDAP <span class="stage">этап LDAP</span></h2>
    <p class="hint">Поля появятся, когда подключим FreeIPA. Пока вход только локальный, аварийный — из <code>.env</code>.</p>
    <div class="grid">
      <label>Адрес<input id="ldap-url" disabled placeholder="ldaps://ipa.example.local:636"></label>
      <label>Base DN<input id="ldap-base" disabled placeholder="cn=accounts,dc=example,dc=local"></label>
    </div>
    <div class="grid">
      <label>Сервисный bind DN<input id="ldap-bind" disabled placeholder="uid=portal,cn=users,cn=accounts,…"></label>
      <label>Группа админов<input id="ldap-admin-group" disabled placeholder="admins"></label>
    </div>
  </section>

  <section>
    <h2>Обслуживание</h2>
    <p class="hint">Экспорт и снимок — JSON без картинок: страницы, настройки, цели, пользователи, списки.
    Пользователи и API-токены при импорте не перезаписываются: иначе можно остаться без входа.
    Перед импортом портал сам делает снимок текущего состояния.</p>
    <div class="row-actions">
      <a class="btn" href="/api/v1/admin/export">скачать экспорт</a>
      <button class="btn" id="snapshot">сделать снимок</button>
    </div>
    <div id="snapshots" class="hint"></div>
    <div class="row-actions" style="margin-top:12px">
      <input type="file" id="import-file" accept="application/json,text/json">
      <button class="btn" id="import-dry">проверить импорт</button>
      <button class="btn primary" id="import-apply" disabled>применить</button>
    </div>
    <pre id="import-report" class="import-report" hidden></pre>
  </section>

  <div class="actions">
    <button class="btn primary" id="save">Сохранить</button>
    <span id="status"></span>
  </div>
</main>

<script>
(function () {
  var status = document.getElementById('status');
  var data = null;

  function setStatus(text, kind) {
    status.textContent = text;
    status.className = kind || '';
  }

  function fill(settings) {
    data = settings;
    document.getElementById('index-title').value = settings.indexTitle || '';
    document.getElementById('index-lead').value = settings.indexLead || '';
    document.getElementById('list-view').value = settings.listView || 'cards';
    document.getElementById('theme').value = settings.theme || 'dark';
    document.getElementById('media-hosts').value = (settings.mediaHosts || []).join(', ');
    document.getElementById('canvas-pad').value = settings.canvasPadCells ?? 2;
    document.getElementById('default-page').value = settings.defaultPage || '';
    document.getElementById('stale-minutes').value = settings.staleMinutes || 30;
    document.getElementById('env-admin').checked = settings.envAdmin !== false;
    var backoff = settings.backoff || {};
    document.getElementById('bo-after').value = backoff.after || 5;
    document.getElementById('bo-base').value = backoff.baseMs || 1000;
    document.getElementById('bo-factor').value = backoff.factor || 2;
    document.getElementById('bo-max').value = backoff.maxMs || 300000;
  }

  fetch('/api/v1/admin/settings')
    .then(function (res) { return res.json(); })
    .then(fill)
    .catch(function (err) { setStatus('не загрузилось: ' + err.message, 'err'); });

  // --- обслуживание: снимки и импорт -----------------------------------------
  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  var snapshotBox = document.getElementById('snapshots');
  var report = document.getElementById('import-report');
  var applyButton = document.getElementById('import-apply');
  var importBody = null;

  function loadSnapshots() {
    fetch('/api/v1/admin/snapshots')
      .then(function (res) { return res.json(); })
      .then(function (data) {
        var list = data.snapshots || [];
        if (!list.length) {
          snapshotBox.textContent = 'снимков пока нет';
          return;
        }
        snapshotBox.innerHTML = '<ul class="snapshot-list">' + list.slice(0, 5).map(function (item) {
          var size = Math.round(item.size / 1024) + ' КБ';
          return '<li>' + esc(item.name) + ' · ' + size + ' · ' +
            esc(item.createdAt ? new Date(item.createdAt).toLocaleString() : '') + '</li>';
        }).join('') + '</ul>';
      })
      .catch(function () { snapshotBox.textContent = ''; });
  }

  document.getElementById('snapshot').addEventListener('click', function () {
    fetch('/api/v1/admin/snapshots', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ note: 'вручную' })
    })
      .then(function (res) { return res.json(); })
      .then(function () { loadSnapshots(); setStatus('снимок сделан', 'ok'); })
      .catch(function (err) { setStatus('снимок не удался: ' + err.message, 'err'); });
  });

  function showReport(data, ok) {
    report.hidden = false;
    report.textContent = JSON.stringify(data, null, 2);
    applyButton.disabled = !ok;
  }

  document.getElementById('import-dry').addEventListener('click', function () {
    var file = document.getElementById('import-file').files[0];
    if (!file) { setStatus('выберите файл экспорта', 'err'); return; }
    file.text()
      .then(function (text) {
        importBody = JSON.parse(text);
        return fetch('/api/v1/admin/import?dry=1', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(importBody)
        });
      })
      .then(function (res) {
        return res.json().then(function (body) {
          if (!res.ok) throw new Error(body.error || ('HTTP ' + res.status));
          return body;
        });
      })
      .then(function (data) {
        var clean = !data.report.errors || data.report.errors.length === 0;
        showReport(data, clean);
        setStatus(clean ? 'проверка прошла — можно применять' : 'в снимке есть ошибки', clean ? 'ok' : 'err');
      })
      .catch(function (err) { setStatus('импорт не проверен: ' + err.message, 'err'); });
  });

  applyButton.addEventListener('click', function () {
    if (!importBody) return;
    if (!window.confirm('Применить импорт? Текущее состояние сохранится в снимок.')) return;
    fetch('/api/v1/admin/import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(importBody)
    })
      .then(function (res) {
        return res.json().then(function (body) {
          if (!res.ok) throw new Error(body.error || ('HTTP ' + res.status));
          return body;
        });
      })
      .then(function (data) {
        showReport(data, false);
        setStatus('импорт применён, снимок: ' + data.backup, 'ok');
        loadSnapshots();
      })
      .catch(function (err) { setStatus('импорт не применился: ' + err.message, 'err'); });
  });

  loadSnapshots();

  document.getElementById('save').addEventListener('click', function () {
    var payload = {
      indexTitle: document.getElementById('index-title').value.trim(),
      indexLead: document.getElementById('index-lead').value.trim(),
      listView: document.getElementById('list-view').value,
      theme: document.getElementById('theme').value,
      mediaHosts: document.getElementById('media-hosts').value.split(',').map(function (item) {
        return item.trim();
      }).filter(Boolean),
      canvasPadCells: parseInt(document.getElementById('canvas-pad').value, 10),
      defaultPage: document.getElementById('default-page').value,
      staleMinutes: parseInt(document.getElementById('stale-minutes').value, 10),
      envAdmin: document.getElementById('env-admin').checked,
      backoff: {
        after: parseInt(document.getElementById('bo-after').value, 10),
        baseMs: parseInt(document.getElementById('bo-base').value, 10),
        factor: parseFloat(document.getElementById('bo-factor').value),
        maxMs: parseInt(document.getElementById('bo-max').value, 10)
      }
    };
    setStatus('сохраняю…');
    fetch('/api/v1/admin/settings', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload)
    })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (body) {
          if (!res.ok) throw new Error(body.error || ('HTTP ' + res.status));
          return body;
        });
      })
      .then(function (settings) {
        fill(settings);
        setStatus('сохранено', 'ok');
      })
      .catch(function (err) { setStatus('не сохранилось: ' + err.message, 'err'); });
  });
})();
</script>
</body>
</html>`;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
