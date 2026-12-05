/** Мастер первичной настройки: первый администратор и аварийный вход. */
export function renderSetup(options: {
  defaultLogin: string;
  envAvailable: boolean;
  error?: string;
  notice?: string;
}): string {
  const error = options.error
    ? `<div class="err">${escapeHtml(options.error)}</div>`
    : '';
  const notice = options.notice
    ? `<div class="note">${escapeHtml(options.notice)}</div>`
    : '';
  const skip = options.envAvailable
    ? `<form method="post" action="/setup/skip" class="skip">
        <button type="submit" class="link">Оставить аварийный вход из .env и перейти к работе</button>
      </form>`
    : '';

  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>page-studio · первичная настройка</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='9' fill='%234f8cff'/><rect x='7' y='10' width='18' height='4' rx='2' fill='white'/><rect x='7' y='18' width='12' height='4' rx='2' fill='white' opacity='.65'/></svg>">
<style>
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #0b0e13; color: #e6edf3;
    font: 15px/1.5 "Segoe UI", system-ui, -apple-system, Arial, sans-serif; padding: 24px; }
  .card { width: 460px; max-width: 100%; background: #121722; border: 1px solid #232c3b; border-radius: 14px;
    padding: 24px; box-shadow: 0 30px 80px rgba(0,0,0,.5); }
  h1 { margin: 0 0 4px; font-size: 20px; }
  p.sub { margin: 0 0 16px; color: #8b949e; font-size: 13px; }
  h2 { margin: 18px 0 10px; font-size: 12px; text-transform: uppercase; letter-spacing: .07em; color: #8b949e; }
  label { display: block; margin-bottom: 12px; font-size: 12px; color: #8b949e; }
  input[type=text], input[type=password] { display: block; width: 100%; margin-top: 5px; padding: 9px 11px;
    background: #171d29; border: 1px solid #232c3b; border-radius: 8px; color: #e6edf3; font: inherit; outline: none; }
  input:focus { border-color: #4f8cff; }
  .check { display: flex; gap: 8px; align-items: flex-start; color: #c9d1d9; font-size: 13px; margin-bottom: 14px; }
  .check input { width: auto; margin-top: 3px; }
  .hint { color: #8b949e; font-size: 12px; margin: -6px 0 14px; }
  button.submit { width: 100%; padding: 10px; border: 0; border-radius: 8px; background: #4f8cff; color: #fff;
    font: 600 15px/1 inherit; cursor: pointer; }
  button.submit:hover { filter: brightness(1.06); }
  .skip { margin-top: 14px; padding-top: 14px; border-top: 1px solid #232c3b; }
  button.link { background: none; border: 0; color: #8b949e; font: 13px/1.4 inherit; cursor: pointer; padding: 0; text-align: left; }
  button.link:hover { color: #e6edf3; }
  .err { margin: 0 0 12px; padding: 8px 10px; border-radius: 8px; background: #2a1717; border: 1px solid #6b2a2a; color: #ff8b84; font-size: 13px; }
  .note { margin: 0 0 12px; padding: 8px 10px; border-radius: 8px; background: #16202b; border: 1px solid #243447; color: #9fb2c8; font-size: 13px; }
</style>
</head>
<body>
  <form class="card" method="post" action="/setup">
    <h1>page-studio</h1>
    <p class="sub">Первичная настройка: создайте администратора портала.</p>
    ${error}${notice}

    <h2>Администратор</h2>
    <label>Логин<input type="text" name="login" value="${escapeHtml(options.defaultLogin)}" autocomplete="username" autofocus></label>
    <label>Имя (необязательно)<input type="text" name="name" autocomplete="off"></label>
    <label>Пароль<input type="password" name="password" autocomplete="new-password"></label>
    <label>Пароль ещё раз<input type="password" name="confirm" autocomplete="new-password"></label>
    <p class="hint">Не короче 8 символов. Пароль хранится хешем, восстановить его нельзя — только сменить.</p>

    <h2>Вход</h2>
    <label class="check">
      <input type="checkbox" name="envAdmin" value="1" checked>
      <span>Оставить аварийный вход из <code>.env</code><br>
      <span class="hint">Страховка на случай потери паролей. Выключить можно позже в настройках портала.</span></span>
    </label>
    <p class="hint">Каталог LDAP подключается позже, в настройках портала.</p>

    <button class="submit" type="submit">Создать администратора и войти</button>
    ${skip}
  </form>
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
