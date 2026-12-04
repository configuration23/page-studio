/** Экран пользователей: список, создание, правка, пароль, выключение. */
export function renderUsersPage(): string {
  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>page-studio · пользователи</title>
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
  main { padding: 20px 16px 60px; max-width: 1100px; margin: 0 auto; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  p.lead { color: #8b949e; margin: 0 0 18px; font-size: 13px; }
  .btn { background: #1b2432; color: #e6edf3; border: 1px solid #2b3749; border-radius: 8px;
    padding: 7px 11px; font: 13px/1 inherit; cursor: pointer; }
  .btn:hover { border-color: #4f8cff; }
  .btn.primary { background: #4f8cff; border-color: #4f8cff; color: #fff; font-weight: 600; }
  .btn.danger { color: #ff8b84; border-color: #5a2b2b; }
  table { width: 100%; border-collapse: collapse; margin-top: 14px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #1d2532; font-size: 13px; }
  th { color: #8b949e; font-weight: 500; }
  td.actions { text-align: right; white-space: nowrap; }
  td.actions .btn { margin-left: 6px; }
  .tag { display: inline-block; padding: 1px 7px; border-radius: 999px; background: #1b2432;
    border: 1px solid #2b3749; font-size: 11px; color: #9fb2c8; margin-right: 4px; }
  .tag.admin { background: #1d2a44; border-color: #2f4a7a; color: #9cc0ff; }
  .tag.off { background: #2a1717; border-color: #5a2b2b; color: #ff8b84; }
  .muted { color: #8b949e; }
  .modal { position: fixed; inset: 0; background: rgba(4, 7, 12, .7); display: grid; place-items: center; }
  .modal[hidden] { display: none; }
  .box { width: 460px; max-width: calc(100vw - 32px); background: #121722; border: 1px solid #232c3b;
    border-radius: 14px; padding: 20px; box-shadow: 0 30px 80px rgba(0,0,0,.5); }
  .box h2 { margin: 0 0 14px; font-size: 17px; }
  .box label { display: block; margin-bottom: 10px; font-size: 12px; color: #8b949e; }
  .box input, .box select { display: block; width: 100%; margin-top: 4px; padding: 8px 10px;
    background: #171d29; border: 1px solid #232c3b; border-radius: 8px; color: #e6edf3; font: inherit; outline: none; }
  .box input:focus, .box select:focus { border-color: #4f8cff; }
  .row { display: flex; gap: 10px; }
  .row > * { flex: 1; }
  .actions-row { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
  .err { margin: 0 0 10px; padding: 8px 10px; border-radius: 8px; background: #2a1717;
    border: 1px solid #6b2a2a; color: #ff8b84; font-size: 13px; }
  .hint { font-size: 12px; color: #8b949e; margin: -4px 0 10px; }
</style>
</head>
<body>
<header>
  <span class="brand">page-studio <span>· пользователи</span></span>
  <a href="/admin">← в конструктор</a>
</header>
<main>
  <h1>Пользователи</h1>
  <p class="lead">Вход в портал и группы доступа. Группы потом выбираются у страниц.</p>
  <button class="btn primary" id="add">+ Пользователь</button>
  <table>
    <thead>
      <tr><th>Логин</th><th>Имя</th><th>Роль</th><th>Группы</th><th>Источник</th><th>Вход</th><th></th></tr>
    </thead>
    <tbody id="rows"><tr><td colspan="7" class="muted">загружаю…</td></tr></tbody>
  </table>
</main>

<div class="modal" id="modal" hidden>
  <div class="box">
    <h2 id="modal-title">Пользователь</h2>
    <div class="err" id="error" hidden></div>
    <div class="row">
      <label>Логин<input id="f-login" autocomplete="off" maxlength="32"></label>
      <label>Имя<input id="f-name" autocomplete="off" maxlength="80"></label>
    </div>
    <div class="row">
      <label>Роль
        <select id="f-role">
          <option value="user">пользователь</option>
          <option value="admin">администратор</option>
        </select>
      </label>
      <label>Пароль<input id="f-password" type="password" autocomplete="new-password" placeholder="оставьте пустым — не менять"></label>
    </div>
    <label>Группы<input id="f-groups" autocomplete="off" placeholder="через запятую: бухгалтерия, отдел ИТ"></label>
    <p class="hint" id="groups-hint"></p>
    <label id="disabled-row"><input type="checkbox" id="f-disabled" style="width:auto;margin-right:6px"> выключен</label>
    <div class="actions-row">
      <button class="btn" id="cancel">Отмена</button>
      <button class="btn primary" id="save">Сохранить</button>
    </div>
  </div>
</div>

<script>
(function () {
  var rows = document.getElementById('rows');
  var modal = document.getElementById('modal');
  var editing = null;
  var knownGroups = [];

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function api(url, options) {
    return fetch(url, Object.assign({ headers: { 'content-type': 'application/json' } }, options || {}))
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (body) {
          if (!res.ok) throw new Error(body.error || ('HTTP ' + res.status));
          return body;
        });
      });
  }

  function render(list) {
    if (!list.length) {
      rows.innerHTML = '<tr><td colspan="7" class="muted">пока никого — добавьте первого</td></tr>';
      return;
    }
    rows.innerHTML = list.map(function (user) {
      var groups = user.groups.length
        ? user.groups.map(function (g) { return '<span class="tag">' + esc(g) + '</span>'; }).join('')
        : '<span class="muted">—</span>';
      var role = user.role === 'admin' ? '<span class="tag admin">админ</span>' : '<span class="muted">пользователь</span>';
      var state = user.disabled ? '<span class="tag off">выключен</span>' : '<span class="muted">активен</span>';
      var source = user.source === 'ldap' ? 'каталог' : user.source === 'env' ? 'аварийный' : 'локальный';
      return '<tr>' +
        '<td>' + esc(user.login) + '</td>' +
        '<td>' + esc(user.name || '') + '</td>' +
        '<td>' + role + '</td>' +
        '<td>' + groups + '</td>' +
        '<td class="muted">' + source + '</td>' +
        '<td class="muted">' + (user.lastLogin ? esc(new Date(user.lastLogin).toLocaleString()) : '—') + '</td>' +
        '<td class="actions">' +
          '<button class="btn" data-edit="' + esc(user.login) + '">изменить</button>' +
          '<button class="btn danger" data-del="' + esc(user.login) + '">удалить</button>' +
        '</td>' +
      '</tr>';
    }).join('');
  }

  function load() {
    return api('/api/v1/admin/users').then(function (data) {
      knownGroups = data.groups || [];
      render(data.users || []);
    }).catch(function (err) {
      rows.innerHTML = '<tr><td colspan="7" class="err">' + esc(err.message) + '</td></tr>';
    });
  }

  function open(user) {
    editing = user || null;
    document.getElementById('modal-title').textContent = user ? 'Изменить: ' + user.login : 'Новый пользователь';
    document.getElementById('error').hidden = true;
    document.getElementById('f-login').value = user ? user.login : '';
    document.getElementById('f-login').disabled = Boolean(user);
    document.getElementById('f-name').value = user ? (user.name || '') : '';
    document.getElementById('f-role').value = user ? user.role : 'user';
    document.getElementById('f-password').value = '';
    document.getElementById('f-groups').value = user ? user.groups.join(', ') : '';
    document.getElementById('f-disabled').checked = Boolean(user && user.disabled);
    document.getElementById('disabled-row').hidden = !user;
    document.getElementById('groups-hint').textContent = knownGroups.length
      ? 'уже есть: ' + knownGroups.join(', ')
      : 'групп пока нет — впишите название, оно появится у страниц';
    modal.hidden = false;
    document.getElementById('f-name').focus();
  }

  function groupsFromInput() {
    return document.getElementById('f-groups').value.split(',').map(function (item) {
      return item.trim();
    }).filter(Boolean);
  }

  function save() {
    var login = document.getElementById('f-login').value.trim().toLowerCase();
    var password = document.getElementById('f-password').value;
    var payload = {
      name: document.getElementById('f-name').value.trim(),
      role: document.getElementById('f-role').value,
      groups: groupsFromInput(),
    };
    if (password) payload.password = password;

    var request = editing
      ? api('/api/v1/admin/users/' + encodeURIComponent(editing.login), {
          method: 'PUT',
          body: JSON.stringify(Object.assign({ disabled: document.getElementById('f-disabled').checked }, payload)),
        })
      : api('/api/v1/admin/users', {
          method: 'POST',
          body: JSON.stringify(Object.assign({ login: login }, payload)),
        });

    request.then(function () {
      modal.hidden = true;
      return load();
    }).catch(function (err) {
      var box = document.getElementById('error');
      box.hidden = false;
      box.textContent = err.message;
    });
  }

  document.getElementById('add').addEventListener('click', function () { open(null); });
  document.getElementById('cancel').addEventListener('click', function () { modal.hidden = true; });
  document.getElementById('save').addEventListener('click', save);
  document.getElementById('modal').addEventListener('keydown', function (event) {
    if (event.key === 'Escape') modal.hidden = true;
  });

  rows.addEventListener('click', function (event) {
    var edit = event.target.closest('button[data-edit]');
    if (edit) {
      var login = edit.getAttribute('data-edit');
      api('/api/v1/admin/users').then(function (data) {
        var user = (data.users || []).find(function (item) { return item.login === login; });
        if (user) open(user);
      });
      return;
    }
    var del = event.target.closest('button[data-del]');
    if (del) {
      var name = del.getAttribute('data-del');
      if (!window.confirm('Удалить пользователя «' + name + '»?')) return;
      api('/api/v1/admin/users/' + encodeURIComponent(name), { method: 'DELETE' })
        .then(load)
        .catch(function (err) { window.alert(err.message); });
    }
  });

  load();
})();
</script>
</body>
</html>`;
}
