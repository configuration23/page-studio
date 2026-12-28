#!/usr/bin/env node
/**
 * Сквозная проверка контракта: временная страница, методы, событие, доставка
 * картинки, галерея. Требует запущенных портала и демо-драйвера.
 *
 * Страница создаётся на время проверки и удаляется в конце, поэтому чужие
 * страницы не трогаются, а демо-страница для проверки не нужна.
 *
 *   node scripts/smoke.mjs
 */
import { randomBytes } from 'node:crypto';

const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const TOKEN = process.env.PORTAL_TOKEN ?? 'dev-token-local';
const ADMIN_USER = process.env.ADMIN_USER ?? 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? 'admin-dev';
const WAIT_MS = Number(process.env.SMOKE_WAIT_MS ?? 25000);
const PAGE = `smoke-${randomBytes(3).toString('hex')}`;

const adminAuth = `Basic ${Buffer.from(`${ADMIN_USER}:${ADMIN_PASSWORD}`).toString('base64')}`;

let failed = 0;
const results = [];

function check(name, ok, extra = '') {
  results.push({ name, ok, extra });
  if (!ok) failed += 1;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}${extra ? ` — ${extra}` : ''}`);
}

const auth = { authorization: `Bearer ${TOKEN}` };
const json = { 'content-type': 'application/json', ...auth };

async function api(path, init) {
  const res = await fetch(`${BASE}${path}`, init);
  const type = res.headers.get('content-type') ?? '';
  const body = type.includes('json') ? await res.json() : await res.text();
  return { res, body };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const TEST_FORM = {
  slug: PAGE,
  title: 'Проверка контракта',
  canvas: { width: 960, height: 1100 },
  elements: [
    { id: 'prompt', kind: 'memo', x: 40, y: 40, w: 520, h: 120, label: 'Промпт', props: { placeholder: 'что нарисовать' } },
    { id: 'push', kind: 'button', x: 600, y: 40, w: 200, h: 48, label: 'Нарисовать', target: 'demo', props: { primary: true } },
    { id: 'status', kind: 'status', x: 600, y: 110, w: 260, h: 40 },
    { id: 'image', kind: 'image', x: 40, y: 190, w: 520, h: 360, label: 'Результат', props: { zoom: true, newWindow: true } },
    { id: 'gallery', kind: 'gallery', x: 600, y: 190, w: 300, h: 360, label: 'История' },
    { id: 'open', kind: 'onload', x: 40, y: 560, w: 220, h: 32, target: 'demo' },
    { id: 'doc', kind: 'label', x: 40, y: 604, w: 880, h: 140, props: { text: 'Начальный **текст**', send: true, format: 'markdown', align: 'center' } },
    { id: 'ghost', kind: 'label', x: 40, y: 750, w: 400, h: 40, hidden: true, props: { text: 'скрыто' } },
    { id: 'off', kind: 'button', x: 600, y: 560, w: 200, h: 40, disabled: true, label: 'Неактивна' },
    { id: 'kind', kind: 'combo', x: 600, y: 620, w: 300, h: 40, props: { options: ['Первый', 'Второй'], value: 'Первый' } },
    { id: 'grid', kind: 'table', x: 40, y: 660, w: 560, h: 130, props: { empty: 'Нет строк' } },
    { id: 'roadmap', kind: 'chart', x: 40, y: 800, w: 880, h: 240, label: 'План проекта', props: { empty: 'Нет плана' } },
    { id: 'more', kind: 'spoiler', x: 40, y: 1040, w: 480, h: 60, label: 'Подробности', props: { text: 'Скрытый текст' } },
    {
      id: 'docs',
      kind: 'link',
      x: 40,
      y: 620,
      w: 220,
      h: 40,
      label: 'Документация',
      props: { href: 'https://example.com/docs', newTab: true },
    },
    {
      id: 'tip',
      kind: 'hint',
      x: 280,
      y: 620,
      w: 40,
      h: 40,
      props: { text: 'Подсказка к полю', place: 'right', trigger: 'click' },
    },
  ],
};

async function main() {
  const health = await api('/health');
  check('health отвечает', health.res.ok && health.body.ok === true, JSON.stringify(health.body));

  // --- вход в админку --------------------------------------------------------
  const adminClosed = await fetch(`${BASE}/admin`, { redirect: 'manual' });
  check(
    'админка без входа уводит на форму',
    adminClosed.status === 303 && String(adminClosed.headers.get('location') || '').startsWith('/login'),
    `код ${adminClosed.status}`,
  );

  const loginPage = await fetch(`${BASE}/admin/login`);
  const loginHtml = await loginPage.text();
  check('форма входа отдаётся', loginPage.ok && loginHtml.includes('name="password"'));

  const login = await fetch(`${BASE}/admin/login`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: `user=${encodeURIComponent(ADMIN_USER)}&password=${encodeURIComponent(ADMIN_PASSWORD)}&next=%2Fadmin`,
  });
  const session = String(login.headers.get('set-cookie') || '').split(';')[0];
  check('вход по форме выдаёт сессию', login.status === 303 && session.startsWith('ps_admin='), `код ${login.status}`);

  const adminOpen = await fetch(`${BASE}/admin`, { headers: { cookie: session } });
  check('админка открывается с сессией', adminOpen.ok, `код ${adminOpen.status}`);

  const adminBasic = await fetch(`${BASE}/admin`, {
    headers: { authorization: adminAuth },
    redirect: 'manual',
  });
  check('страницы админки не пускают по учётным данным Basic', adminBasic.status === 303, `код ${adminBasic.status}`);

  // --- токены ----------------------------------------------------------------
  const tokenCreated = await fetch(`${BASE}/api/v1/admin/tokens`, {
    method: 'POST',
    headers: { cookie: session, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'smoke' }),
  });
  const tokenBody = await tokenCreated.json().catch(() => ({}));
  const apiToken = typeof tokenBody.token === 'string' ? tokenBody.token : '';
  check('токен создаётся', tokenCreated.status === 201 && apiToken.startsWith('ps_'));

  const apiWithToken = await fetch(`${BASE}/api/v1/admin/forms`, {
    headers: { authorization: `Bearer ${apiToken}` },
  });
  check('API принимает токен', apiWithToken.ok, `код ${apiWithToken.status}`);

  const pageWithToken = await fetch(`${BASE}/admin`, {
    headers: { authorization: `Bearer ${apiToken}` },
    redirect: 'manual',
  });
  check('страницы админки не пускают по токену', pageWithToken.status === 303);

  const revoked = await fetch(`${BASE}/api/v1/admin/tokens/${tokenBody.record?.id}`, {
    method: 'DELETE',
    headers: { cookie: session },
  });
  check('токен отзывается', revoked.ok, `код ${revoked.status}`);

  const afterRevoke = await fetch(`${BASE}/api/v1/admin/forms`, {
    headers: { authorization: `Bearer ${apiToken}` },
  });
  check('отозванный токен не работает', afterRevoke.status === 401, `код ${afterRevoke.status}`);

  // --- временная страница ----------------------------------------------------
  const created = await fetch(`${BASE}/api/v1/admin/forms`, {
    method: 'POST',
    headers: { cookie: session, 'content-type': 'application/json' },
    body: JSON.stringify({ slug: PAGE, title: TEST_FORM.title }),
  });
  check('временная страница создаётся', created.status === 200, `код ${created.status}`);

  const saved = await fetch(`${BASE}/api/v1/admin/forms/${PAGE}`, {
    method: 'PUT',
    headers: { cookie: session, 'content-type': 'application/json' },
    body: JSON.stringify({ form: TEST_FORM }),
  });
  check('черновик временной страницы сохраняется', saved.ok, `код ${saved.status}`);

  const published = await fetch(`${BASE}/api/v1/admin/forms/${PAGE}/publish`, {
    method: 'POST',
    headers: { cookie: session },
  });
  check('временная страница публикуется', published.ok, `код ${published.status}`);

  try {
    // --- публичная часть -----------------------------------------------------
    const page = await api(`/p/${PAGE}`);
    const pageHtml = String(page.body);
    check('страница отдаётся', page.res.ok && pageHtml.includes(`data-page="${PAGE}"`));
    check(
      'на странице есть возврат к списку',
      pageHtml.includes('href="/pages"') && pageHtml.includes('К списку страниц'),
    );
    check(
      'текст умеет обновляться без перезагрузки',
      pageHtml.includes('PSMarkup') && pageHtml.includes('data-format='),
    );
    check(
      'ссылка и подсказка на странице',
      pageHtml.includes('https://example.com/docs') &&
        pageHtml.includes('class="hint-wrap hint-right"') &&
        pageHtml.includes('Подсказка к полю'),
    );
    check(
      'спойлер на странице',
      pageHtml.includes('class="spoiler"') && pageHtml.includes('Скрытый текст'),
    );

    // оформление текста: маркдаун и выравнивание (до того, как бэкенд перезапишет текст)
    check('маркдаун превращается в разметку', pageHtml.includes('<strong>текст</strong>'));
    check('выравнивание попадает в разметку', pageHtml.includes('text-align:center'));

    const index = await api('/pages');
    check('список страниц доступен', index.res.ok && String(index.body).includes(`/p/${PAGE}`));

    const manifest = await api(`/api/v1/forms/${PAGE}/manifest`);
    const methods = (manifest.body.methods ?? []).map((m) => m.name);
    check('манифест: метод события', methods.includes(`${PAGE}.on_click_push`));
    check('манифест: метод записи картинки', methods.includes(`${PAGE}.post_image`));
    const pushElement = (manifest.body.elements ?? []).find((el) => el.id === 'push');
    check('манифест: у кнопки есть цель события', Boolean(pushElement?.target), String(pushElement?.target));
    check('манифест: адреса целей не отдаются', !JSON.stringify(manifest.body).includes('http'));

    const draftClosed = await fetch(`${BASE}/p/${PAGE}?draft=1`, { redirect: 'manual' });
    check('предпросмотр черновика закрыт', draftClosed.status === 303);

    // --- триггер открытия и состояние страницы --------------------------------
    check('манифест: метод открытия страницы', methods.includes(`${PAGE}.on_open_open`));
    check('на странице есть невидимый триггер', pageHtml.includes('data-onload="1"'));

    const noTokenState = await api(`/api/v1/forms/${PAGE}/state`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ value: { state: 'done' } }),
    });
    check('состояние страницы без токена не пишется', noTokenState.res.status === 401, `код ${noTokenState.res.status}`);

    const setState = await api(`/api/v1/forms/${PAGE}/state`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ value: { state: 'done', text: 'работает' } }),
    });
    check('состояние страницы записывается', setState.res.ok && setState.body.value?.state === 'done');

    const readState = await api(`/api/v1/forms/${PAGE}/state`);
    check('состояние страницы читается', readState.body.value?.state === 'done');

    const pagesApi = await api('/api/v1/pages');
    const listed = (pagesApi.body.pages ?? []).find((item) => item.slug === PAGE);
    check('список страниц показывает состояние', listed?.state?.state === 'done', JSON.stringify(listed?.state));
    check(
      'список считает статус, а не берёт запись бэкенда',
      listed?.health?.state === 'ok',
      JSON.stringify(listed?.health),
    );

    // --- значения и событие --------------------------------------------------
    const sid = randomBytes(6).toString('hex');

    const denied = await api(`/api/v1/forms/${PAGE}/values/status?sid=${sid}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ value: { state: 'running' } }),
    });
    check('без токена запись запрещена', denied.res.status === 401, `код ${denied.res.status}`);

    const prompt = 'кот-астронавт, акварель, мягкий свет';
    const setPrompt = await api(`/api/v1/forms/${PAGE}/values/prompt?sid=${sid}`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ value: prompt }),
    });
    check('промпт записан', setPrompt.res.ok && setPrompt.body.value === prompt);

    // combo: принимается только строка из вариантов
    const badCombo = await api(`/api/v1/forms/${PAGE}/values/kind?sid=${sid}`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ value: 'чужое' }),
    });
    check('combo: чужое значение отклоняется', badCombo.res.status === 400, `код ${badCombo.res.status}`);

    const goodCombo = await api(`/api/v1/forms/${PAGE}/values/kind?sid=${sid}`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ value: 'Второй' }),
    });
    check('combo: вариант из списка записывается', goodCombo.res.ok && goodCombo.body.value === 'Второй');

    // список вариантов из бэкенда
    check(
      'манифест: у выбора есть методы вариантов',
      methods.includes(`${PAGE}.options_kind`) && methods.includes(`${PAGE}.post_options_kind`),
    );

    const setOptions = await api(`/api/v1/forms/${PAGE}/values/kind/options?sid=${sid}`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ options: ['Проект 1', 'Проект 2'] }),
    });
    check(
      'бэкенд заменяет список вариантов',
      setOptions.res.ok && setOptions.body.options?.length === 2 && setOptions.body.value === 'Проект 1',
      JSON.stringify(setOptions.body),
    );

    const readOptions = await api(`/api/v1/forms/${PAGE}/values/kind/options`);
    check(
      'список вариантов читается',
      readOptions.body.options?.[0] === 'Проект 1' && readOptions.body.source === 'backend',
    );

    const pageWithOptions = await api(`/p/${PAGE}?sid=${sid}`);
    const optionsHtml = String(pageWithOptions.body);
    check(
      'на странице варианты из бэкенда',
      optionsHtml.includes('Проект 1') &&
        optionsHtml.includes('Проект 2') &&
        !optionsHtml.includes('Первый'),
    );

    const optionsWithValue = await api(`/api/v1/forms/${PAGE}/values/kind/options?sid=${sid}`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ options: ['Проект 1', 'Проект 2'], value: 'Проект 2' }),
    });
    const readValue = await api(`/api/v1/forms/${PAGE}/values/kind?sid=${sid}`);
    check(
      'выбор из присланного списка сохраняется',
      optionsWithValue.body.value === 'Проект 2' && readValue.body.value === 'Проект 2',
    );

    const badOptions = await api(`/api/v1/forms/${PAGE}/values/kind/options?sid=${sid}`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ options: ['Повтор', 'Повтор'] }),
    });
    check('список с повтором отклоняется', badOptions.res.status === 400, `код ${badOptions.res.status}`);

    // админ поменял варианты в форме — старый список бэкенда больше не должен перекрывать новый
    const kindAdminRes = await fetch(`${BASE}/api/v1/admin/forms/${PAGE}`, { headers: { cookie: session } });
    const kindForm = (await kindAdminRes.json()).form;
    const kindElement = kindForm?.elements?.find((el) => el.id === 'kind');
    if (kindElement) {
      kindElement.props.options = ['Новый 1', 'Новый 2'];
      kindElement.props.value = 'Новый 1';
    }
    await fetch(`${BASE}/api/v1/admin/forms/${PAGE}`, {
      method: 'PUT',
      headers: { cookie: session, 'content-type': 'application/json' },
      body: JSON.stringify({ form: kindForm }),
    });
    await fetch(`${BASE}/api/v1/admin/forms/${PAGE}/publish`, {
      method: 'POST',
      headers: { cookie: session },
    });
    const newOptions = await api(`/api/v1/forms/${PAGE}/values/kind/options`);
    check(
      'правка вариантов в форме сбрасывает список бэкенда',
      newOptions.body.options?.[0] === 'Новый 1' && newOptions.body.source === 'form',
      JSON.stringify(newOptions.body),
    );
    const staleOptions = await api(`/api/v1/forms/${PAGE}/values/kind/options?sid=${sid}`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ options: ['Проект 1', 'Проект 2'] }),
    });
    check(
      'старый список бэкенда не возвращает прежние варианты',
      staleOptions.body.ignored === true && staleOptions.body.options?.[0] === 'Новый 1',
      JSON.stringify(staleOptions.body),
    );
    const kindAfterEdit = await api(`/api/v1/forms/${PAGE}/values/kind?sid=${sid}`);
    check(
      'значение выбирается из новых вариантов',
      kindAfterEdit.body.value === 'Новый 1',
      String(kindAfterEdit.body.value),
    );

    check(
      'манифест: у текста есть методы обмена',
      methods.includes(`${PAGE}.doc`) && methods.includes(`${PAGE}.post_doc`),
    );

    // --- мастер подключения ----------------------------------------------------
    const integrationRes = await fetch(`${BASE}/api/v1/admin/forms/${PAGE}/integration`, {
      headers: { cookie: session },
    });
    const integration = await integrationRes.json();
    check(
      'методы: сниппеты и заготовки на месте',
      integrationRes.ok &&
        Array.isArray(integration.snippets) &&
        integration.snippets.length > 0 &&
        String(integration.python).includes('FastAPI') &&
        String(integration.node).includes('express'),
    );
    check(
      'методы: адреса с шаблоном, токен не утекает',
      String(integration.snippets?.[0]?.body ?? '').includes('<сид>') &&
        JSON.stringify(integration).includes('<токен>') &&
        !JSON.stringify(integration).includes(TOKEN),
    );
    check(
      'методы: в запросах есть статус этой страницы',
      integration.snippets.some((item) => item.body.includes(`values/status`)),
    );

    // --- эхо и проверка цели ---------------------------------------------------
    const echoPost = await api('/api/v1/echo', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ page: PAGE, test: 'echo' }),
    });
    check('эхо принимает событие', echoPost.res.ok);

    const echoRead = await fetch(`${BASE}/api/v1/admin/echo/${PAGE}`, { headers: { cookie: session } });
    const echoBody = await echoRead.json().catch(() => ({}));
    check('эхо видно в админке', (echoBody.entries ?? []).length > 0);

    await fetch(`${BASE}/api/v1/admin/targets/smoke-probe`, {
      method: 'PUT',
      headers: { cookie: session, 'content-type': 'application/json' },
      body: JSON.stringify({ url: `${BASE}/api/v1/echo` }),
    });
    const probeRes = await fetch(`${BASE}/api/v1/admin/targets/smoke-probe/test`, {
      method: 'POST',
      headers: { cookie: session },
    });
    const probe = await probeRes.json().catch(() => ({}));
    check('проверка цели доходит и отвечает', probe.ok === true && probe.status === 200, JSON.stringify(probe));
    await fetch(`${BASE}/api/v1/admin/targets/smoke-probe`, {
      method: 'DELETE',
      headers: { cookie: session },
    });

    // --- журнал и мок ----------------------------------------------------------
    const adminLog = await fetch(`${BASE}/api/v1/admin/log?limit=5`, { headers: { cookie: session } });
    const logBody = await adminLog.json().catch(() => ({}));
    check('журнал доступен админу', adminLog.ok && Array.isArray(logBody.entries));

    const logErrors = await fetch(`${BASE}/api/v1/admin/log?errors=1&limit=5`, {
      headers: { cookie: session },
    });
    check('журнал фильтрует по ошибкам', logErrors.ok);

    const mockRes = await fetch(`${BASE}/api/v1/admin/mock`, { headers: { cookie: session } });
    const mockBody = await mockRes.json().catch(() => ({}));
    check(
      'мок отвечает о себе',
      mockRes.ok && typeof mockBody.alive === 'boolean' && typeof mockBody.url === 'string',
      JSON.stringify(mockBody),
    );

    // --- скрытие и активность --------------------------------------------------
    check('скрытый элемент помечен', /class="el[^"]*is-hidden[^"]*" data-id="ghost"/.test(pageHtml));
    check('неактивный элемент помечен', /class="el[^"]*is-disabled[^"]*" data-id="off"/.test(pageHtml));

    const uiAnon = await api(`/api/v1/forms/${PAGE}/ui/prompt`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ hidden: true }),
    });
    check('скрытие без токена запрещено', uiAnon.res.status === 401, `код ${uiAnon.res.status}`);

    const hidePrompt = await api(`/api/v1/forms/${PAGE}/ui/prompt`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ hidden: true }),
    });
    check(
      'элемент скрывается из бэкенда',
      hidePrompt.res.ok && hidePrompt.body.value?.hidden?.includes('prompt'),
      JSON.stringify(hidePrompt.body.value),
    );

    const showGhost = await api(`/api/v1/forms/${PAGE}/ui/ghost`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ hidden: false }),
    });
    check(
      'бэкенд показывает статически скрытый элемент',
      showGhost.res.ok && !showGhost.body.value?.hidden?.includes('ghost'),
      JSON.stringify(showGhost.body.value),
    );

    // админка и API правят одно и то же свойство: админ видит изменение
    const adminView = await fetch(`${BASE}/api/v1/admin/forms/${PAGE}`, { headers: { cookie: session } });
    const adminForm = await adminView.json();
    const ghostElement = adminForm.form?.elements?.find((el) => el.id === 'ghost');
    check('админка видит то же значение', ghostElement?.hidden === false, `hidden=${ghostElement?.hidden}`);

    const uiRead = await api(`/api/v1/forms/${PAGE}/ui`);
    check('видимость читается', uiRead.body.value?.hidden?.includes('prompt'));

    const pageWithUi = await api(`/p/${PAGE}?sid=${sid}`);
    const uiHtml = String(pageWithUi.body);
    check('скрытый бэкендом элемент не показывается', /is-hidden[^"]*" data-id="prompt"|data-id="prompt"[^>]*is-hidden/.test(uiHtml));
    check('показанный бэкендом элемент виден', !/is-hidden[^"]*" data-id="ghost"|data-id="ghost"[^>]*is-hidden/.test(uiHtml));

    // возвращаем как было, чтобы проверка не зависела от порядка
    await api(`/api/v1/forms/${PAGE}/ui/prompt`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ hidden: false }),
    });
    await api(`/api/v1/forms/${PAGE}/ui/ghost`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ hidden: true }),
    });

    const longText = 'строка текста с переносами.\n'.repeat(120);
    const setDoc = await api(`/api/v1/forms/${PAGE}/values/doc?sid=${sid}`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ value: longText }),
    });
    check(
      'длинный текст записывается целиком',
      setDoc.res.ok && setDoc.body.value?.length === longText.length,
      `код ${setDoc.res.status}, ${setDoc.body.value?.length ?? 0} символов`,
    );

    const pageWithDoc = await api(`/p/${PAGE}?sid=${sid}`);
    check('текст с бэкенда виден на странице', String(pageWithDoc.body).includes('строка текста с переносами.'));

    // вид списка страниц: меняем, проверяем и возвращаем как было
    const settingsBefore = await (await fetch(`${BASE}/api/v1/admin/settings`, { headers: { cookie: session } })).json();
    const targetsForMedia = await (await fetch(`${BASE}/api/v1/admin/targets`, { headers: { cookie: session } })).json();
    const demoTarget = (targetsForMedia.targets || []).find((item) => item.name === 'demo');
    let demoHost = '';
    try {
      demoHost = new URL(demoTarget.url).host;
    } catch {
      /* цели нет или адрес битый — ниже проверки картинки честно упадут */
    }
    const mediaHostsBefore = Array.isArray(settingsBefore.mediaHosts) ? settingsBefore.mediaHosts : [];
    const viewChanged = await fetch(`${BASE}/api/v1/admin/settings`, {
      method: 'PUT',
      headers: { cookie: session, 'content-type': 'application/json' },
      body: JSON.stringify({ listView: 'rows', indexTitle: 'Смоук-список' }),
    });
    const rowsPage = await api('/pages');
    check('вид списка применяется', viewChanged.ok && String(rowsPage.body).includes('view-rows'));
    check('заголовок списка меняется', String(rowsPage.body).includes('Смоук-список'));
    check('настройка устаревания есть', typeof settingsBefore.staleMinutes === 'number');
    await fetch(`${BASE}/api/v1/admin/settings`, {
      method: 'PUT',
      headers: { cookie: session, 'content-type': 'application/json' },
      body: JSON.stringify({ staleMinutes: 45 }),
    });
    const staleAfter = await (await fetch(`${BASE}/api/v1/admin/settings`, { headers: { cookie: session } })).json();
    check('устаревание меняется', staleAfter.staleMinutes === 45, String(staleAfter.staleMinutes));

    await fetch(`${BASE}/api/v1/admin/settings`, {
      method: 'PUT',
      headers: { cookie: session, 'content-type': 'application/json' },
      body: JSON.stringify({
        listView: settingsBefore.listView || 'cards',
        indexTitle: settingsBefore.indexTitle || '',
        indexLead: settingsBefore.indexLead || '',
        staleMinutes: settingsBefore.staleMinutes ?? 30,
        mediaHosts: [...new Set([...mediaHostsBefore, ...(demoHost ? [demoHost] : [])])],
      }),
    });

    const event = await api(`/api/v1/forms/${PAGE}/events/push?sid=${sid}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    check('событие принято', event.res.status === 202 && event.body.pushed === true, JSON.stringify(event.body));

    const started = Date.now();
    let status = null;
    while (Date.now() - started < WAIT_MS) {
      const statusRes = await api(`/api/v1/forms/${PAGE}/values/status?sid=${sid}`, { headers: auth });
      status = statusRes.body.value;
      if (status?.state === 'done' || status?.state === 'failed') break;
      await sleep(500);
    }
    check('статус дошёл до done', status?.state === 'done', `state=${status?.state} text=${status?.text}`);

    const imageRes = await api(`/api/v1/forms/${PAGE}/values/image?sid=${sid}`, { headers: auth });
    const image = imageRes.body.value;
    check('картинка записана', Boolean(image?.url), JSON.stringify(image));

    if (image?.url) {
      const proxied = await fetch(`${BASE}/media/proxy?url=${encodeURIComponent(image.url)}`);
      const type = proxied.headers.get('content-type') ?? '';
      const bytes = (await proxied.arrayBuffer()).byteLength;
      check('картинка отдаётся через прокси', proxied.ok && type.startsWith('image/') && bytes > 1000, `${type}, ${bytes} байт`);
      check('картинка хранится на бэкенде', new URL(image.url).host === demoHost, new URL(image.url).host);
      const legacy = await fetch(`${BASE}/media/abcdef`);
      check('старое хранилище картинок отключено', legacy.status === 410, `код ${legacy.status}`);
    }

    const gallery = await api(`/api/v1/forms/${PAGE}/values/gallery?sid=${sid}`, { headers: auth });
    check(
      'галерея видит картинку',
      Array.isArray(gallery.body.value) && gallery.body.value.length > 0 && Boolean(gallery.body.value[0]?.url),
    );

    if (image?.url) {
      const gallerySet = await api(`/api/v1/forms/${PAGE}/values/gallery?sid=${sid}`, {
        method: 'POST',
        headers: json,
        body: JSON.stringify({ value: [{ url: image.url, note: 'смоук' }] }),
      });
      check(
        'галерея пишется явно',
        gallerySet.res.ok && gallerySet.body.value?.[0]?.url === image.url && gallerySet.body.value?.[0]?.note === 'смоук',
      );
    }

    const badImage = await api(`/api/v1/forms/${PAGE}/values/image?sid=${sid}`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({ value: { url: 'http://evil.invalid/a.png' } }),
    });
    check('чужой хост картинки отклоняется', badImage.res.status === 400, `код ${badImage.res.status}`);

    const pageWithImage = await api(`/p/${PAGE}?sid=${sid}`);
    const htmlWithImage = String(pageWithImage.body);
    check('картинка открывается в слое', htmlWithImage.includes('data-zoom="1"'));
    check('картинка открывается в новом окне', htmlWithImage.includes('data-href="/media/proxy?url='));

    await fetch(`${BASE}/api/v1/admin/settings`, {
      method: 'PUT',
      headers: { cookie: session, 'content-type': 'application/json' },
      body: JSON.stringify({ mediaHosts: mediaHostsBefore }),
    });

    const log = await api('/api/v1/log', { headers: auth });
    check('журнал пишет вызовы', Array.isArray(log.body.entries) && log.body.entries.length > 0);
    // --- мастер первичной настройки --------------------------------------------
    const setupPage = await fetch(`${BASE}/setup`, { redirect: 'manual' });
    const setupHtml = await setupPage.text();
    check(
      'мастер настройки доступен или уже пройден',
      (setupPage.status === 200 && setupHtml.includes('Первичная настройка')) || setupPage.status === 303,
      `код ${setupPage.status}`,
    );
    if (setupPage.status === 200) {
      const skipped = await fetch(`${BASE}/setup/skip`, { method: 'POST', redirect: 'manual' });
      check('мастер можно пропустить', skipped.status === 303, `код ${skipped.status}`);
    }
    const setupAfter = await fetch(`${BASE}/setup`, { redirect: 'manual' });
    check('после настройки мастер закрыт', setupAfter.status === 303, `код ${setupAfter.status}`);

    // --- экспорт, снимки и импорт ---------------------------------------------
    const exportRes = await fetch(`${BASE}/api/v1/admin/export`, { headers: { cookie: session } });
    const exported = await exportRes.json().catch(() => ({}));
    check(
      'экспорт отдаёт страницы и настройки',
      exportRes.ok && exported.app === 'page-studio' && (exported.pages ?? []).some((page) => page.slug === PAGE),
      `код ${exportRes.status}`,
    );

    const snapshotCreated = await fetch(`${BASE}/api/v1/admin/snapshots`, {
      method: 'POST',
      headers: { cookie: session, 'content-type': 'application/json' },
      body: JSON.stringify({ note: 'смоук' }),
    });
    const snapshotBody = await snapshotCreated.json().catch(() => ({}));
    check('снимок создаётся', snapshotCreated.status === 201 && Boolean(snapshotBody.name));

    const snapshotsList = await fetch(`${BASE}/api/v1/admin/snapshots`, { headers: { cookie: session } });
    const snapshotsBody = await snapshotsList.json().catch(() => ({}));
    check('снимки видны в списке', (snapshotsBody.snapshots ?? []).length > 0);

    const dryRun = await fetch(`${BASE}/api/v1/admin/import?dry=1`, {
      method: 'POST',
      headers: { cookie: session, 'content-type': 'application/json' },
      body: JSON.stringify(exported),
    });
    const dryBody = await dryRun.json().catch(() => ({}));
    check(
      'проверка импорта проходит без ошибок',
      dryRun.ok && dryBody.applied === false && (dryBody.report?.errors ?? []).length === 0,
      JSON.stringify(dryBody.report?.errors ?? []),
    );

    // --- таблица ---------------------------------------------------------------
    const gridValue = await api(`/api/v1/forms/${PAGE}/values/grid?sid=${sid}`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({
        value: {
          columns: [
            { key: 'id', title: '№', align: 'right' },
            { key: 'name', title: 'Имя' },
          ],
          rows: [
            { id: 1, name: 'Первый' },
            { id: 2, name: 'Второй' },
          ],
          total: 2,
        },
      }),
    });
    check('таблица записывается', gridValue.res.ok, String(gridValue.res.status));

    const pageTable = String((await api(`/p/${PAGE}?sid=${sid}`)).body);
    check(
      'таблица на странице',
      pageTable.includes('Первый') && pageTable.includes('data-key="id"') && pageTable.includes('всего: 2'),
    );

    // --- диаграмма -------------------------------------------------------------
    const chartValue = await api(`/api/v1/forms/${PAGE}/values/roadmap?sid=${sid}`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({
        value: {
          sections: [{ id: 's1', title: 'Разработка' }],
          tasks: [
            {
              id: 't1',
              section: 's1',
              title: 'Спринт 1',
              start: '2026-01-10',
              end: '2026-03-01',
              progress: 50,
              status: 'active',
            },
          ],
          milestones: [{ id: 'm1', date: '2026-05-01', title: 'Релиз' }],
        },
      }),
    });
    check('диаграмма записывается', chartValue.res.ok, String(chartValue.res.status));

    const pageChart = String((await api(`/p/${PAGE}?sid=${sid}`)).body);
    check(
      'диаграмма на странице',
      pageChart.includes('<svg class="chart"') &&
        pageChart.includes('Разработка') &&
        pageChart.includes('Спринт 1') &&
        pageChart.includes('Релиз') &&
        pageChart.includes('План проекта'),
    );

    const elementHtml = await api(`/api/v1/forms/${PAGE}/elements/roadmap/html?sid=${sid}`);
    check(
      'элемент обновляется точечно',
      elementHtml.res.ok && String(elementHtml.body.html || '').includes('<svg class="chart"'),
    );

    const chartGet = await api(`/api/v1/forms/${PAGE}/values/roadmap/chart?sid=${sid}`);
    check(
      'диаграмма: версия, секции и задачи',
      chartGet.res.ok &&
        Boolean(chartGet.body.version) &&
        chartGet.body.value.sections.length === 1 &&
        chartGet.body.value.tasks.length === 1,
    );

    const chartDry = await api(`/api/v1/forms/${PAGE}/values/roadmap/chart/ops?sid=${sid}&dry=1`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({
        ops: [
          { op: 'task.add', section: 'Тесты', title: 'Регресс', start: '2026-06-01', durationDays: 5 },
        ],
      }),
    });
    check(
      'диаграмма: примерка не пишет',
      chartDry.res.ok &&
        chartDry.body.dry === true &&
        chartDry.body.value.tasks.length === 2 &&
        chartDry.body.value.sections.length === 2,
    );

    const chartOps = await api(`/api/v1/forms/${PAGE}/values/roadmap/chart/ops?sid=${sid}`, {
      method: 'POST',
      headers: json,
      body: JSON.stringify({
        ops: [
          { op: 'task.add', section: 'Тесты', title: 'Регресс', start: '2026-06-01', durationDays: 5 },
        ],
      }),
    });
    check(
      'диаграмма: правка по частям',
      chartOps.res.ok &&
        chartOps.body.value.tasks.some((item) => item.title === 'Регресс') &&
        chartOps.body.value.sections.some((item) => item.title === 'Тесты'),
    );

    const chartSections = await api(`/api/v1/forms/${PAGE}/values/roadmap/chart/sections?sid=${sid}`);
    check(
      'диаграмма: список секций',
      chartSections.res.ok &&
        chartSections.body.sections.length === 2 &&
        Boolean(chartSections.body.sections[0].id),
    );

    const chartTasks = await api(`/api/v1/forms/${PAGE}/values/roadmap/chart/tasks?sid=${sid}`);
    check(
      'диаграмма: список задач',
      chartTasks.res.ok && chartTasks.body.tasks.length === 2 && Boolean(chartTasks.body.tasks[0].id),
    );

    await Promise.all(
      [1, 2, 3].map((n) =>
        api(`/api/v1/forms/${PAGE}/values/roadmap/chart/ops?sid=${sid}`, {
          method: 'POST',
          headers: json,
          body: JSON.stringify({
            ops: [{ op: 'milestone.add', date: `2026-07-0${n}`, title: `Параллель ${n}` }],
          }),
        }),
      ),
    );
    const allValues = await api(`/api/v1/forms/${PAGE}/values?sid=${sid}`);
    check(
      'вся страница читается разом',
      allValues.res.ok && allValues.body.values && Object.keys(allValues.body.values).length > 3 && Boolean(allValues.body.ui),
    );
    check(
      'счётчики элементов по видам',
      allValues.body.counts &&
        allValues.body.counts.chart === 1 &&
        allValues.body.values.total_chart === 1,
      `chart: ${allValues.body.counts?.chart}`,
    );
    check(
      'подписи элементов в API',
      allValues.body.labels &&
        allValues.body.labels.prompt === 'Промпт' &&
        allValues.body.labels.roadmap === 'План проекта',
    );

    const chartParallel = await api(`/api/v1/forms/${PAGE}/values/roadmap/chart?sid=${sid}`);
    check(
      'диаграмма: параллельные правки не теряются',
      chartParallel.res.ok && chartParallel.body.value.milestones.length === 4,
      `вех: ${chartParallel.body?.value?.milestones?.length}`,
    );

    // --- пользователи, вход и доступ -------------------------------------------
    const memberName = `smoke-${randomBytes(3).toString('hex')}`;
    const outsiderName = `smoke-${randomBytes(3).toString('hex')}`;
    const createdUser = await fetch(`${BASE}/api/v1/admin/users`, {
      method: 'POST',
      headers: { cookie: session, 'content-type': 'application/json' },
      body: JSON.stringify({ login: memberName, password: 'smoke-pass-1', role: 'user', groups: ['смоук'] }),
    });
    check('админ создаёт пользователя', createdUser.status === 201, `код ${createdUser.status}`);
    await fetch(`${BASE}/api/v1/admin/users`, {
      method: 'POST',
      headers: { cookie: session, 'content-type': 'application/json' },
      body: JSON.stringify({ login: outsiderName, password: 'smoke-pass-2', role: 'user' }),
    });

    const usersList = await (await fetch(`${BASE}/api/v1/admin/users`, { headers: { cookie: session } })).json();
    check(
      'пользователь в списке без хеша пароля',
      (usersList.users ?? []).some((user) => user.login === memberName && !('passwordHash' in user)),
    );

    async function loginAs(login, password) {
      const res = await fetch(`${BASE}/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: `user=${encodeURIComponent(login)}&password=${encodeURIComponent(password)}&next=%2Fadmin`,
        redirect: 'manual',
      });
      return { status: res.status, cookie: String(res.headers.get('set-cookie') || '').split(';')[0] };
    }

    const member = await loginAs(memberName, 'smoke-pass-1');
    check('локальный пользователь входит', member.status === 303 && member.cookie.includes('ps_admin='), `код ${member.status}`);
    const outsider = await loginAs(outsiderName, 'smoke-pass-2');
    check('второй пользователь входит', outsider.status === 303);

    const restrictedForm = JSON.parse(JSON.stringify(TEST_FORM));
    restrictedForm.access = ['смоук'];
    await fetch(`${BASE}/api/v1/admin/forms/${PAGE}`, {
      method: 'PUT',
      headers: { cookie: session, 'content-type': 'application/json' },
      body: JSON.stringify({ form: restrictedForm }),
    });
    await fetch(`${BASE}/api/v1/admin/forms/${PAGE}/publish`, { method: 'POST', headers: { cookie: session } });

    const anonRestricted = await fetch(`${BASE}/p/${PAGE}`, { redirect: 'manual' });
    check('ограниченная страница закрыта без входа', anonRestricted.status === 403, `код ${anonRestricted.status}`);
    const memberPage = await fetch(`${BASE}/p/${PAGE}`, { headers: { cookie: member.cookie }, redirect: 'manual' });
    check('участник группы видит страницу', memberPage.status === 200, `код ${memberPage.status}`);
    const outsiderPage = await fetch(`${BASE}/p/${PAGE}`, { headers: { cookie: outsider.cookie }, redirect: 'manual' });
    check('без группы страница закрыта', outsiderPage.status === 403, `код ${outsiderPage.status}`);
    const outsiderAdmin = await fetch(`${BASE}/admin`, { headers: { cookie: outsider.cookie }, redirect: 'manual' });
    check('обычный пользователь не попадает в конструктор', outsiderAdmin.status === 403, `код ${outsiderAdmin.status}`);

    restrictedForm.hidden = true;
    await fetch(`${BASE}/api/v1/admin/forms/${PAGE}`, {
      method: 'PUT',
      headers: { cookie: session, 'content-type': 'application/json' },
      body: JSON.stringify({ form: restrictedForm }),
    });
    await fetch(`${BASE}/api/v1/admin/forms/${PAGE}/publish`, { method: 'POST', headers: { cookie: session } });
    const hiddenAnon = await fetch(`${BASE}/p/${PAGE}`, { redirect: 'manual' });
    check('скрытая страница не подтверждается чужим', hiddenAnon.status === 404, `код ${hiddenAnon.status}`);
    const hiddenAdmin = await fetch(`${BASE}/p/${PAGE}`, { headers: { cookie: session }, redirect: 'manual' });
    check('админ видит скрытую страницу', hiddenAdmin.status === 200, `код ${hiddenAdmin.status}`);

    await fetch(`${BASE}/api/v1/admin/users/${memberName}`, { method: 'DELETE', headers: { cookie: session } });
    await fetch(`${BASE}/api/v1/admin/users/${outsiderName}`, { method: 'DELETE', headers: { cookie: session } });

    // задержка входа: после серии неудач — 429
    const badLogin = `bad-${randomBytes(3).toString('hex')}`;
    let lastStatus = 0;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const res = await fetch(`${BASE}/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: `user=${badLogin}&password=wrong`,
        redirect: 'manual',
      });
      lastStatus = res.status;
    }
    check('после серии неудач вход ждёт', lastStatus === 429, `код ${lastStatus}`);

    // --- страница-ссылка -------------------------------------------------------
    const linked = JSON.parse(JSON.stringify(TEST_FORM));
    linked.link = 'https://example.com/linked';
    await fetch(`${BASE}/api/v1/admin/forms/${PAGE}`, {
      method: 'PUT',
      headers: { cookie: session, 'content-type': 'application/json' },
      body: JSON.stringify({ form: linked }),
    });
    await fetch(`${BASE}/api/v1/admin/forms/${PAGE}/publish`, { method: 'POST', headers: { cookie: session } });
    const redirected = await fetch(`${BASE}/p/${PAGE}`, { redirect: 'manual' });
    check(
      'страница-ссылка перенаправляет',
      redirected.status === 302 && String(redirected.headers.get('location') || '').includes('example.com/linked'),
      `код ${redirected.status}`,
    );

  } finally {
    // за собой убираем всегда, даже если проверка упала
    const removed = await fetch(`${BASE}/api/v1/admin/forms/${PAGE}?confirm=${PAGE}`, {
      method: 'DELETE',
      headers: { cookie: session },
    });
    check('временная страница удаляется', removed.ok, `код ${removed.status}`);
  }

  // --- выход -----------------------------------------------------------------
  const logout = await fetch(`${BASE}/admin/logout`, {
    headers: { cookie: session },
    redirect: 'manual',
  });
  check(
    'выход очищает сессию',
    logout.status === 303 && String(logout.headers.get('set-cookie') || '').includes('ps_admin=;'),
    `код ${logout.status}`,
  );

  const afterLogout = await fetch(`${BASE}/admin`, { headers: { cookie: session }, redirect: 'manual' });
  check('после выхода сессия не работает', afterLogout.status === 303, `код ${afterLogout.status}`);

  const adminApiClosed = await fetch(`${BASE}/api/v1/admin/forms`);
  check(
    'API админки без входа закрыт без диалога браузера',
    adminApiClosed.status === 401 && !adminApiClosed.headers.get('www-authenticate'),
  );

  console.log(`\n${failed === 0 ? 'всё зелёное' : `провалов: ${failed}`} · ${results.length} проверок`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('проверка упала:', err);
  process.exit(1);
});
