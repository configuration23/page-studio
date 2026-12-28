import { createReadStream } from 'node:fs';
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { parse as parseQuery } from 'node:querystring';
import { join } from 'node:path';
import YAML from 'yaml';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import { loadConfig } from './config.js';
import { draftFile, loadForms, publishedFile } from './forms.js';
import { pushEvent } from './push.js';
import { TargetStore } from './targets.js';
import { SettingsStore } from './settings.js';
import { PageStateStore, PAGE_STATES } from './pagestate.js';
import { ComboOptionsStore, sameOptions, validateOptions } from './combo.js';
import { buildIntegration } from './integration.js';
import { pageHealth } from './health.js';
import { imageSize } from './imagelib.js';
import { ChartError, applyChartOps, chartVersion, normalizeChart } from './chartops.js';
import {
  isAllowedMediaUrl,
  parseMediaHosts,
  normalizeImageRef,
  normalizeGalleryItems,
  MediaValueError,
  type ImageRef,
} from './mediaproxy.js';
import { chainOf, descendantsOf, pathOf, wouldCycle } from './nesting.js';
import { guidePage } from './help.js';
import { StateStore, UI_CHANGE_ID } from './state.js';
import { CallLog } from './log.js';
import { renderIndex, renderNotFound, renderPage, tableData, chartData, renderElementBody } from './render.js';
import { renderAdmin, renderForbidden, renderLogin } from './admin.js';
import { renderUsersPage } from './userspage.js';
import { renderSettingsPage } from './settingspage.js';
import { checkCredentials, createSessionToken, sessionIdFromToken, verifySessionToken } from './auth.js';
import { SESSION_TTL_SECONDS } from './auth.js';
import { UserStore, normalizeLogin, isLogin, type User } from './users.js';
import { SessionStore } from './sessions.js';
import { InstallStore } from './install.js';
import { renderSetup } from './setuppage.js';
import { LoginBackoff, DEFAULT_BACKOFF } from './backoff.js';
import { SnapshotStore, type Snapshot } from './snapshot.js';
import { TokenStore } from './tokens.js';
import { EVENTS_OF, VALUE_KINDS, elementById, formSchema, methodsOf, resolveElement, type Element, type Form } from './model.js';

const config = loadConfig();
const forms = loadForms(config.formsDir);
const drafts = loadForms(config.formsDir, { drafts: true });

/** Родитель страницы: черновик важнее опубликованной версии. */
function parentOf(slug: string): string | undefined {
  return drafts.get(slug)?.parent ?? forms.get(slug)?.parent;
}

/** Канонический адрес: /p/<родитель>/…/<slug>. */
function canonicalPath(slug: string): string {
  return pathOf(slug, parentOf);
}
/** Именованные адреса, куда уходят события. */
const targets = new TargetStore(config.dataDir);

/** Настройки портала: какая страница открывается на входе. */
const settings = new SettingsStore(config.dataDir, process.env.DEFAULT_PAGE?.trim() || undefined);

/** Состояние страницы целиком — для списка страниц. */
const pageStates = new PageStateStore(config.dataDir);

/** Списки вариантов, которые бэкенд присылает на страницу (общие для всех). */
const combos = new ComboOptionsStore(config.dataDir);

/** Что показать в выборе: список бэкенда, если он был, иначе варианты из настроек. */
function comboOptionsOf(form: Form, useFormOnly = false): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const el of form.elements) {
    if (el.kind !== 'combo') continue;
    if (!useFormOnly) {
      const override = combos.get(form.slug, el.id);
      if (override) out[el.id] = override;
    }
  }
  return out;
}

/**
 * После публикации с изменёнными вариантами старый список бэкенда больше не должен
 * перекрывать новый: запоминаем его, чтобы повторный POST с ним был проигнорирован.
 */
function dropComboOverridesAfterPublish(slug: string, previous: Form | undefined, next: Form): void {
  if (!previous) return;
  const previousById = new Map(previous.elements.map((el) => [el.id, el]));
  for (const el of next.elements) {
    if (el.kind !== 'combo') continue;
    const before = previousById.get(el.id);
    const beforeOptions = before && before.kind === 'combo' ? (before.props.options ?? []) : null;
    const nextOptions = el.props.options ?? [];
    if (beforeOptions && sameOptions(beforeOptions, nextOptions)) continue;
    const override = combos.get(slug, el.id);
    combos.removeElement(slug, el.id);
    if (override && !sameOptions(override, nextOptions)) combos.block(slug, el.id, override);
    state.broadcast(slug, { id: '__options', value: { elementId: el.id, options: nextOptions }, version: 0 });
    state.fixCombo(next, el.id, nextOptions);
  }
}

function indexHeading(): { title?: string; lead?: string } {
  const { indexTitle, indexLead } = settings.get();
  return { title: indexTitle, lead: indexLead };
}

/** Что на странице скрыто и что неактивно — прямо из настроек элементов. */
function effectiveUi(form: Form): { hidden: string[]; disabled: string[] } {
  return {
    hidden: form.elements.filter((el) => el.hidden).map((el) => el.id),
    disabled: form.elements.filter((el) => el.disabled).map((el) => el.id),
  };
}

/** Статус для списка: считается из формы, состояния бэкенда и последней доставки. */
function healthOf(form: Form) {
  const minutes = settings.get().staleMinutes ?? 30;
  return pageHealth({
    form,
    hasTarget: (name) => targets.get(name) !== null,
    stored: pageStates.get(form.slug),
    delivery: pageStates.delivery(form.slug),
    staleMs: Math.max(1, minutes) * 60_000,
  });
}

function indexItems(user: User | null): Array<{
  slug: string;
  title: string;
  lead?: string;
  elements: number;
  state: { state: string; text?: string; ts?: string };
  health: { state: string; text: string; ts?: string };
  accessNote: string;
  hidden: boolean;
  link?: string;
  logo?: string;
  parent?: string;
  href: string;
}> {
  return [...forms.values()]
    .filter((form) => canView(user, form))
    .map((form) => ({
      slug: form.slug,
      title: form.title,
      lead: form.lead,
      elements: form.elements.length,
      state: pageStates.get(form.slug),
      health: healthOf(form),
      accessNote: accessNote(form),
      hidden: form.hidden,
      link: form.link,
      logo: form.logo,
      parent: form.parent,
      href: canonicalPath(form.slug),
    }));
}
const state = new StateStore(config.dataDir);
const log = new CallLog(200, join(config.logsDir, 'calls.jsonl'));

// состояние спрашивает у хранилища актуальные варианты, чтобы не затирать выбор
state.setComboResolver((slug, id) => combos.get(slug, id));

const SID_RE = /^[a-f0-9]{8,32}$/;
const STATUS_STATES = ['idle', 'queued', 'running', 'done', 'failed'];
/** Защита от двойного нажатия: событие одного элемента чаще раза в 1,2 с не шлём. */
const DEBOUNCE_MS = 1200;
const lastEventAt = new Map<string, number>();

class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
    readonly issues?: string[],
    readonly details?: unknown,
  ) {
    super(message);
  }
}

const app = Fastify({ logger: false, bodyLimit: 2 * 1024 * 1024 });

// Время ответа по каждому запросу: без него «страница думает» нечем проверить.
// Формат строки стабильный, чтобы по логам можно было считать статистику.
app.addHook('onResponse', (request, reply, done) => {
  const ms = Math.round(reply.elapsedTime);
  const path = request.url.split('?')[0];
  const mark = ms >= 500 ? ' SLOW' : '';
  console.log(`http${mark} ${request.method} ${path} ${reply.statusCode} ${ms}ms ${request.ip}`);
  done();
});

app.addContentTypeParser(/^image\//, { parseAs: 'buffer' }, (_req, body, done) => {
  done(null, body);
});
app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer' }, (_req, body, done) => {
  done(null, body);
});
app.addContentTypeParser(
  'application/x-www-form-urlencoded',
  { parseAs: 'string' },
  (_req, body, done) => {
    try {
      done(null, parseQuery(String(body)));
    } catch (err) {
      done(err as Error, undefined);
    }
  },
);

function cookie(req: FastifyRequest, name: string): string | null {
  const raw = req.headers.cookie;
  if (!raw) return null;
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

function sidFrom(req: FastifyRequest): string | null {
  const query = (req.query ?? {}) as Record<string, unknown>;
  const fromQuery = typeof query.sid === 'string' ? query.sid : null;
  if (fromQuery && SID_RE.test(fromQuery)) return fromQuery;
  const fromCookie = cookie(req, 'ps_sid');
  return fromCookie && SID_RE.test(fromCookie) ? fromCookie : null;
}

function newSid(): string {
  return randomBytes(8).toString('hex');
}

function setSidCookie(reply: FastifyReply, sid: string): void {
  reply.header('set-cookie', `ps_sid=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`);
}

function ensureSid(req: FastifyRequest, reply: FastifyReply): string {
  const existing = sidFrom(req);
  if (existing) return existing;
  const sid = newSid();
  setSidCookie(reply, sid);
  return sid;
}

const ADMIN_COOKIE = 'ps_admin';

function setAdminCookie(reply: FastifyReply, token: string): void {
  reply.header(
    'set-cookie',
    `${ADMIN_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`,
  );
}

function clearAdminCookie(reply: FastifyReply): void {
  reply.header('set-cookie', `${ADMIN_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

function sameToken(given: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(config.token);
  return a.length === b.length && timingSafeEqual(a, b);
}

function authorized(req: FastifyRequest): boolean {
  const header = req.headers.authorization;
  if (!header || !header.toLowerCase().startsWith('bearer ')) return false;
  return sameToken(header.slice(7).trim());
}

/** Секрет подписи сессии: постоянный, если задан, иначе производный от пароля. */
const adminSecret =
  (process.env.ADMIN_SESSION_SECRET ?? '').trim() ||
  createHash('sha256').update(`page-studio:${config.adminPassword}`).digest('hex');

/** Растёт при выходе: все выданные сессии перестают работать. */
const sessions = new SessionStore(config.dataDir);
/** Пользователи портала: локальные; позже добавятся из каталога. */
const users = new UserStore(config.dataDir);
/** Отметка «первичная настройка пройдена». */
const install = new InstallStore(config.dataDir);
/** Задержка входа: настройки читаются на каждой попытке. */
const backoff = new LoginBackoff(() => settings.get().backoff ?? DEFAULT_BACKOFF);

/** Токены для API: создаются и отзываются в админке. */
const tokens = new TokenStore(config.dataDir);

function bearerToken(req: FastifyRequest): string | null {
  const header = req.headers.authorization;
  if (!header || !header.toLowerCase().startsWith('bearer ')) return null;
  return header.slice(7).trim();
}

/** Логин аварийного входа из .env; он же — «суперпользователь» на случай блокировки. */
const ENV_LOGIN = normalizeLogin(config.adminUser) || 'admin';

function envAdminEnabled(): boolean {
  return Boolean(config.adminPassword) && settings.get().envAdmin !== false;
}

/** Есть ли кем войти: аварийный вход из .env или хотя бы один локальный админ. */
function adminsAvailable(): boolean {
  return envAdminEnabled() || users.countAdmins() > 0;
}

/** Текущий пользователь из куки: локальный, из каталога или аварийный. */
function currentUser(req: FastifyRequest): User | null {
  const token = cookie(req, ADMIN_COOKIE);
  const sessionId = sessionIdFromToken(token);
  if (!sessionId) return null;
  if (!verifySessionToken(adminSecret, token, (sid) => sessions.get(sid) !== null)) return null;
  const session = sessions.get(sessionId);
  if (!session) return null;

  if (session.login === ENV_LOGIN) {
    if (!envAdminEnabled()) return null;
    return { login: ENV_LOGIN, name: 'аварийный вход', source: 'env', role: 'admin', groups: [] };
  }
  const user = users.get(session.login);
  if (!user || user.disabled) return null;
  return user;
}

function isAdminUser(user: User | null): boolean {
  return Boolean(user && user.role === 'admin');
}

/**
 * Админ для API: сессия пользователя-админа или API-токен.
 * HTTP Basic не используется: браузер кеширует его и не даёт выйти из админки.
 */
function isAdmin(req: FastifyRequest): boolean {
  if (isAdminUser(currentUser(req))) return true;
  const token = bearerToken(req);
  return token ? tokens.verify(token) !== null : false;
}

/**
 * Страницы админки: только сессия. Токен — для API, а не для браузера,
 * иначе браузер с закешированным заголовком не показал бы форму входа.
 */
function requireAdminPage(req: FastifyRequest, reply: FastifyReply): boolean {
  const user = currentUser(req);
  if (isAdminUser(user)) return true;
  if (user) {
    reply.code(403).type('text/html; charset=utf-8').send(renderForbidden());
    return false;
  }
  // возвращаемся ровно туда, куда шли, вместе с параметрами (?page=…)
  const next = encodeURIComponent(req.url || '/admin');
  reply.redirect(`/login?next=${next}`, 303);
  return false;
}

/** API админки: 401 без заголовка WWW-Authenticate, чтобы браузер не звал диалог. */
function requireAdminApi(req: FastifyRequest, reply: FastifyReply): void {
  if (!adminsAvailable()) {
    throw new HttpError(503, 'вход выключен: нет ни одного администратора');
  }
  if (!isAdmin(req)) throw new HttpError(401, 'нужен вход в админку');
}

function getForm(slug: string): Form {
  const form = forms.get(slug);
  if (!form) throw new HttpError(404, `формы «${slug}» нет`);
  return form;
}

function getElement(form: Form, id: string): Element {
  const el = resolveElement(form, id);
  if (!el) throw new HttpError(404, `в форме «${form.slug}» нет элемента «${id}»`);
  return el;
}

function requireSid(req: FastifyRequest): string {
  const sid = sidFrom(req);
  if (!sid) throw new HttpError(400, 'нужен ?sid= (8–32 символа 0-9a-f) или cookie ps_sid');
  return sid;
}

/** Приведение входящего значения к типу элемента: мусор не должен попадать в состояние. */
function normalizeValue(el: Element, raw: unknown): unknown {
  switch (el.kind) {
    case 'image': {
      try {
        return normalizeImageRef(raw, settings.get().mediaHosts ?? []);
      } catch (error) {
        if (error instanceof MediaValueError) throw new HttpError(400, `«${el.id}»: ${error.message}`);
        throw error;
      }
    }
    case 'gallery': {
      try {
        return normalizeGalleryItems(raw, settings.get().mediaHosts ?? []);
      } catch (error) {
        if (error instanceof MediaValueError) throw new HttpError(400, `«${el.id}»: ${error.message}`);
        throw error;
      }
    }
    case 'check': {
      if (typeof raw !== 'boolean') throw new HttpError(400, `«${el.id}»: ожидал true/false`);
      return raw;
    }
    case 'status': {
      const value = raw as { state?: unknown; text?: unknown } | null;
      if (!value || typeof value !== 'object') {
        throw new HttpError(400, `«${el.id}»: ожидал {"state":"running","text":"..."}`);
      }
      const status = String(value.state ?? '');
      if (!STATUS_STATES.includes(status)) {
        throw new HttpError(400, `«${el.id}»: state из ${STATUS_STATES.join(', ')}`);
      }
      return { state: status, text: typeof value.text === 'string' ? value.text.slice(0, 300) : '' };
    }
    case 'chart': {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new HttpError(400, `«${el.id}»: ожидал {"sections":[…],"tasks":[…],"milestones":[…]}`);
      }
      const value = normalizeChart(raw);
      if (value.tasks.length === 0 && value.milestones.length === 0 && value.sections.length === 0) {
        throw new HttpError(400, `«${el.id}»: нужна хотя бы одна задача или веха`);
      }
      return value;
    }
    case 'list': {
      if (!Array.isArray(raw)) throw new HttpError(400, `«${el.id}»: ожидал массив строк`);
      if (raw.length > 100) throw new HttpError(400, `«${el.id}»: не больше 100 строк`);
      return raw.map((item) => {
        if (typeof item !== 'string') throw new HttpError(400, `«${el.id}»: только строки`);
        return item.slice(0, 300);
      });
    }
    case 'table': {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new HttpError(400, `«${el.id}»: ожидал {"columns":[...],"rows":[...]}`);
      }
      const source = raw as { columns?: unknown; rows?: unknown };
      if (!Array.isArray(source.columns)) throw new HttpError(400, `«${el.id}»: columns — массив`);
      if (!Array.isArray(source.rows)) throw new HttpError(400, `«${el.id}»: rows — массив`);
      const data = tableData(raw);
      if (data.columns.length === 0) throw new HttpError(400, `«${el.id}»: нужна хотя бы одна колонка с key`);
      return data.total === undefined
        ? { columns: data.columns, rows: data.rows }
        : { columns: data.columns, rows: data.rows, total: data.total };
    }
    case 'combo': {
      const options = el.props.options ?? [];
      if (typeof raw !== 'string' || !options.includes(raw)) {
        throw new HttpError(
          400,
          `«${el.id}»: можно записать только вариант из списка — ${options.join(', ')}`,
        );
      }
      return raw;
    }
    case 'edit':
    case 'memo': {
      if (typeof raw !== 'string') throw new HttpError(400, `«${el.id}»: ожидал строку`);
      const max = el.props.max ?? 2000;
      if (raw.length > max) throw new HttpError(400, `«${el.id}»: не длиннее ${max} символов`);
      return raw;
    }
    case 'label': {
      if (!el.props.send) throw new HttpError(400, `«${el.id}»: у текста не включён обмен`);
      if (typeof raw !== 'string') throw new HttpError(400, `«${el.id}»: ожидал строку`);
      if (raw.length > 20000) throw new HttpError(400, `«${el.id}»: не длиннее 20000 символов`);
      return raw;
    }
    default:
      throw new HttpError(400, `«${el.id}» (${el.kind}) не принимает значение`);
  }
}

function galleriesOf(form: Form, values: Record<string, unknown>): Record<string, ImageRef[]> {
  const out: Record<string, ImageRef[]> = {};
  for (const el of form.elements) {
    if (el.kind === 'gallery') {
      out[el.id] = Array.isArray(values[el.id]) ? (values[el.id] as ImageRef[]) : [];
    }
  }
  return out;
}

/**
 * Тема — один параметр портала. Подставляем её в готовую HTML-страницу, чтобы не
 * протаскивать через все шаблоны. «Как в браузере» разрешается на клиенте и следит
 * за сменой системной темы.
 */
app.addHook('onSend', async (_req, reply, payload) => {
  if (typeof payload !== 'string') return payload;
  const type = String(reply.getHeader('content-type') ?? '');
  if (!type.includes('text/html')) return payload;
  if (!payload.includes('<html lang="ru">')) return payload;

  const theme = settings.get().theme ?? 'dark';
  let html = payload.replace('<html lang="ru">', `<html lang="ru" data-theme="${theme}">`);
  if (theme === 'auto') {
    html = html.replace(
      '</body>',
      `<script>(function(){var m=window.matchMedia('(prefers-color-scheme: light)');function a(){document.documentElement.dataset.theme=m.matches?'light':'dark';}a();if(m.addEventListener)m.addEventListener('change',a);})();</script></body>`,
    );
  }
  return html;
});

app.setErrorHandler((rawError: unknown, _req, reply) => {
  const error = rawError as Error & { statusCode?: number };
  if (error instanceof HttpError) {
    const body: Record<string, unknown> = { error: error.message };
    if (error.issues) body.issues = error.issues;
    if (error.details) body.details = error.details;
    reply.code(error.statusCode).send(body);
    return;
  }
  // ошибки Fastify (пустое тело, неверный JSON, слишком большой файл) — это 4xx
  const fastifyStatus = (error as { statusCode?: number }).statusCode;
  if (typeof fastifyStatus === 'number' && fastifyStatus >= 400 && fastifyStatus < 500) {
    reply.code(fastifyStatus).send({ error: error.message });
    return;
  }
  console.error(error);
  reply.code(500).send({ error: error.message });
});

app.get('/', async (req, reply) => {
  const user = currentUser(req);
  const { defaultPage } = settings.get();
  const form = defaultPage ? forms.get(defaultPage) : null;
  if (form && canView(user, form)) return reply.redirect(`/p/${defaultPage}`, 302);
  return reply
    .type('text/html; charset=utf-8')
    .send(renderIndex(indexItems(user), settings.get().listView ?? 'cards', indexHeading()));
});

/** Список страниц — отдельный адрес, чтобы он не пропадал при странице по умолчанию. */
app.get('/pages', async (req, reply) => {
  const user = currentUser(req);
  return reply
    .type('text/html; charset=utf-8')
    .send(renderIndex(indexItems(user), settings.get().listView ?? 'cards', indexHeading()));
});

/** Список для обновления статусов на клиенте. */
app.get('/api/v1/pages', async (req) => {
  const user = currentUser(req);
  return {
    pages: [...forms.values()]
      .filter((form) => canView(user, form))
      .map((form) => ({
        slug: form.slug,
        title: form.title,
        state: pageStates.get(form.slug),
        health: healthOf(form),
      })),
  };
});

app.get('/api/v1/forms/:slug/state', async (req) => {
  const form = getForm((req.params as { slug: string }).slug);
  return { value: pageStates.get(form.slug) };
});

app.post('/api/v1/forms/:slug/state', async (req, reply) => {
  if (!authorized(req)) throw new HttpError(401, 'нужен токен портала');
  const form = getForm((req.params as { slug: string }).slug);
  const body = (req.body ?? {}) as { value?: { state?: unknown; text?: unknown } };
  const state = String(body.value?.state ?? '');
  if (!(PAGE_STATES as readonly string[]).includes(state)) {
    throw new HttpError(400, `state: одно из ${PAGE_STATES.join(', ')}`);
  }
  const text = body.value?.text ? String(body.value.text) : undefined;
  const value = pageStates.set(form.slug, state as (typeof PAGE_STATES)[number], text);
  log.add({ kind: 'value', page: form.slug, name: `${form.slug}.state`, ok: true, note: state });
  return reply.send({ value });
});

app.get('/api/v1/forms/:slug/ui', async (req) => {
  const form = getForm((req.params as { slug: string }).slug);
  return { value: effectiveUi(form) };
});

/**
 * Скрыть/показать элемент из бэкенда. Меняется то же свойство, что и галочка в
 * админке: страница одна на всех, поэтому изменение видят все посетители.
 */
app.post('/api/v1/forms/:slug/ui/:id', async (req, reply) => {
  if (!authorized(req)) throw new HttpError(401, 'нужен токен портала');
  const form = getForm((req.params as { slug: string }).slug);
  const el = getElement(form, (req.params as { slug: string; id: string }).id);
  const body = (req.body ?? {}) as { hidden?: unknown; disabled?: unknown };

  const patch: { hidden?: boolean; disabled?: boolean } = {};
  if ('hidden' in body) patch.hidden = Boolean(body.hidden);
  if ('disabled' in body) patch.disabled = Boolean(body.disabled);
  if (patch.hidden === undefined && patch.disabled === undefined) {
    throw new HttpError(400, 'нужен hidden или disabled: true/false');
  }

  if (patch.hidden !== undefined) el.hidden = patch.hidden;
  if (patch.disabled !== undefined) el.disabled = patch.disabled;

  writeFileSync(join(config.formsDir, `${form.slug}.yaml`), YAML.stringify(compactForm(form)), 'utf8');
  const value = effectiveUi(form);
  state.broadcast(form.slug, { id: UI_CHANGE_ID, value, version: 0 });

  log.add({
    kind: 'value',
    page: form.slug,
    name: `${form.slug}.ui_${el.id}`,
    ok: true,
    note: `скрыто ${value.hidden.length}, неактивно ${value.disabled.length}`,
  });
  return reply.send({ value, element: { id: el.id, hidden: el.hidden, disabled: el.disabled } });
});

app.get('/health', async () => ({
  ok: true,
  forms: [...forms.keys()],
  provider: 'external',
}));

/** Кто видит страницу: админ — всегда, скрытую — только он, остальным — по группам. */
function canView(user: User | null, form: Form): boolean {
  if (isAdminUser(user)) return true;
  if (form.hidden) return false;
  const access = form.access ?? [];
  if (access.length === 0) return true;
  if (!user) return false;
  return access.some((group) => user.groups.includes(group));
}

/** Плашка на странице и в списке: для кого она. */
function accessNote(form: Form): string {
  const access = form.access ?? [];
  if (access.length === 0) return 'Для всех';
  return `Группы: ${access.join(', ')}`;
}

app.get('/p/*', async (req, reply) => {
  const raw = String((req.params as Record<string, unknown>)['*'] ?? '');
  const parts = raw.split('/').filter(Boolean);
  const slug = parts[parts.length - 1] ?? '';
  if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(slug)) {
    return reply.code(404).type('text/html; charset=utf-8').send(renderNotFound());
  }

  const query = (req.query ?? {}) as Record<string, unknown>;
  // ?draft=1 — предпросмотр черновика: только для админа, страница ещё не опубликована.
  if (query.draft === '1' && !requireAdminPage(req, reply)) return reply;
  const isDraft = query.draft === '1';
  const form = isDraft ? (drafts.get(slug) ?? getForm(slug)) : getForm(slug);

  // Адрес собирается из цепочки родителей: /p/<родитель>/…/<slug>.
  const canonical = canonicalPath(slug);
  if (`/p/${parts.join('/')}` !== canonical) {
    return reply.redirect(canonical + (isDraft ? '?draft=1' : ''), 302);
  }

  const user = currentUser(req);

  if (!isDraft && !canView(user, form)) {
    // скрытую страницу не подтверждаем даже фактом существования
    if (form.hidden) return reply.code(404).type('text/html; charset=utf-8').send(renderNotFound());
    return reply.code(403).type('text/html; charset=utf-8').send(renderForbidden());
  }

  if (!isDraft && form.link) return reply.redirect(form.link, 302);

  const sid = ensureSid(req, reply);
  const values = state.values(form, sid);
  const footer =
    query.debug === '1' ? `${form.elements.length} элементов · сессия ${sid}` : '';
  const nav = [
    ...(isDraft
      ? [{ href: `/admin?page=${encodeURIComponent(form.slug)}`, label: '← В админку' }]
      : []),
    { href: '/pages', label: 'К списку страниц' },
  ];

  // Хлебные крошки: цепочка предков с их адресами.
  const parents: Array<{ href: string; label: string }> = [];
  let prefix = '';
  for (const ancestor of chainOf(slug, parentOf)) {
    prefix += `/${ancestor}`;
    parents.push({ href: `/p${prefix}`, label: forms.get(ancestor)?.title ?? ancestor });
  }
  return reply
    .type('text/html; charset=utf-8')
    .send(
      renderPage(form, values, galleriesOf(form, values), {
        footer,
        nav,
        parents,
        badge: isDraft ? 'черновик' : '',
        ui: effectiveUi(form),
        comboOptions: comboOptionsOf(form, isDraft),
      }),
    );
});

/** Картинки с бэкенда: только из белого списка хостов, без редиректов. */
app.get('/media/proxy', async (req, reply) => {
  const raw = String((req.query as Record<string, unknown>).url ?? '');
  const hosts = settings.get().mediaHosts ?? [];
  if (!isAllowedMediaUrl(raw, hosts)) {
    return reply.code(403).send({ error: 'адрес не разрешён: добавьте хост в настройках портала' });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(raw, { signal: controller.signal, redirect: 'error' });
    if (!res.ok) return reply.code(502).send({ error: `бэкенд ответил ${res.status}` });
    const type = String(res.headers.get('content-type') ?? '');
    if (!/^image\/(png|jpeg|webp|gif|svg\+xml)/i.test(type)) {
      return reply.code(415).send({ error: 'не картинка: нужен png, jpeg, webp, gif или svg' });
    }
    const data = Buffer.from(await res.arrayBuffer());
    if (data.length > 10 * 1024 * 1024) return reply.code(413).send({ error: 'картинка больше 10 МБ' });
    reply.header('cache-control', 'public, max-age=60');
    reply.header('x-content-type-options', 'nosniff');
    if (/^image\/svg\+xml/i.test(type)) {
      // svg может содержать скрипты: в песочнице без доступа к origin портала
      reply.header('content-security-policy', "sandbox; default-src 'none'; style-src 'unsafe-inline'");
    }
    return reply.type(type.split(';')[0]!).send(data);
  } catch {
    return reply.code(504).send({ error: 'бэкенд не ответил' });
  } finally {
    clearTimeout(timer);
  }
});

// Старые ссылки на хранилище портала больше не работают: картинки живут на бэкенде.
app.get('/media/:id', async (_req, reply) =>
  reply.code(410).send({
    error: 'портал больше не хранит картинки: изображение отдаёт бэкенд через /media/proxy?url=…',
  }),
);

/** Логотипы страниц для списка: отдельно от галереи, с жёсткими лимитами. */
const LOGO_DIR = join(config.dataDir, 'logos');
const LOGO_MAX_BYTES = 200 * 1024;
const LOGO_MAX_SIDE = 600;

function removeLogosOf(slug: string, keep?: string): void {
  try {
    for (const file of readdirSync(LOGO_DIR)) {
      if (file.startsWith(`${slug}-`) && file !== keep) unlinkSync(join(LOGO_DIR, file));
    }
  } catch {
    /* каталога ещё нет — и хорошо */
  }
}

app.post('/api/v1/admin/forms/:slug/logo', { bodyLimit: 512 * 1024 }, async (req, reply) => {
  requireAdminApi(req, reply);
  const form = drafts.get((req.params as { slug: string }).slug) ?? getForm((req.params as { slug: string }).slug);

  const contentType = String(req.headers['content-type'] ?? '').split(';')[0]!.trim();
  if (contentType !== 'image/png' && contentType !== 'image/jpeg') {
    throw new HttpError(415, 'логотип: нужен image/png или image/jpeg');
  }
  const body = req.body;
  if (!Buffer.isBuffer(body) || body.length === 0) throw new HttpError(400, 'пустой файл');
  if (body.length > LOGO_MAX_BYTES) {
    throw new HttpError(413, `логотип больше ${Math.round(LOGO_MAX_BYTES / 1024)} КБ`);
  }

  const size = imageSize(body);
  if (!size) throw new HttpError(400, 'файл не похож на PNG или JPEG');
  if (size.width > LOGO_MAX_SIDE || size.height > LOGO_MAX_SIDE) {
    throw new HttpError(400, `логотип больше ${LOGO_MAX_SIDE}×${LOGO_MAX_SIDE} пикселей`);
  }

  mkdirSync(LOGO_DIR, { recursive: true });
  const hash = createHash('sha1').update(body).digest('hex').slice(0, 8);
  const ext = contentType === 'image/png' ? 'png' : 'jpg';
  const name = `${form.slug}-${hash}.${ext}`;
  writeFileSync(join(LOGO_DIR, name), body);
  removeLogosOf(form.slug, name);
  log.add({ kind: 'value', page: form.slug, name: `${form.slug}.logo`, ok: true, note: `${name} ${size.width}×${size.height}` });
  return reply.code(201).send({ logo: name, width: size.width, height: size.height });
});

app.get('/logo/:file', async (req, reply) => {
  const file = (req.params as { file: string }).file;
  if (!/^[a-z0-9][a-z0-9-]{0,40}-[a-f0-9]{8}\.(png|jpg)$/.test(file)) {
    return reply.code(404).send({ error: 'логотипа нет' });
  }
  const path = join(LOGO_DIR, file);
  if (!existsSync(path)) return reply.code(404).send({ error: 'логотипа нет' });
  reply.header('cache-control', 'public, max-age=31536000, immutable');
  reply.header('x-content-type-options', 'nosniff');
  return reply.type(file.endsWith('.png') ? 'image/png' : 'image/jpeg').send(createReadStream(path));
});

app.get('/api/v1/forms/:slug/manifest', async (req) => {
  const form = getForm((req.params as { slug: string }).slug);
  const methods = methodsOf(form);
  return {
    page: form.slug,
    title: form.title,
    canvas: form.canvas,
    elements: form.elements.map((el) => ({
      id: el.id,
      kind: el.kind,
      label: el.label ?? null,
      rect: { x: el.x, y: el.y, w: el.w, h: el.h },
      events: EVENTS_OF[el.kind] ?? [],
      // имя цели, а не адрес: манифест открыт, адреса вебхуков — нет
      target: el.target ?? null,
      methods: methods.filter((m) => m.elementId === el.id).map((m) => ({ name: m.name, kind: m.kind })),
    })),
    methods,
    aliases: form.aliases,
    targets: targets.list().map((t) => t.name),
  };
});

/** Список вариантов «Выбора»: что реально видит страница. */
app.get('/api/v1/forms/:slug/values/:id/options', async (req) => {
  const params = req.params as { slug: string; id: string };
  const form = getForm(params.slug);
  const el = getElement(form, params.id);
  if (el.kind !== 'combo') throw new HttpError(400, `«${el.id}» (${el.kind}) не выбор`);

  const override = combos.get(form.slug, el.id);
  return {
    options: override ?? el.props.options ?? [],
    source: override ? 'backend' : 'form',
  };
});

/**
 * Бэкенд заменяет список вариантов — общий для всех посетителей. Если выбранное
 * значение не прислали, страница выбирает первый вариант.
 */
app.post('/api/v1/forms/:slug/values/:id/options', async (req, reply) => {
  if (!authorized(req)) throw new HttpError(401, 'нужен токен портала');
  const params = req.params as { slug: string; id: string };
  const form = getForm(params.slug);
  const el = getElement(form, params.id);
  if (el.kind !== 'combo') throw new HttpError(400, `«${el.id}» (${el.kind}) не выбор`);

  const sid = requireSid(req);
  const body = (req.body ?? {}) as { options?: unknown; value?: unknown };
  const checked = validateOptions(body.options);
  if ('error' in checked) throw new HttpError(400, checked.error);

  const options = checked.options;
  const formOptions = el.props.options ?? [];
  const blocked = combos.getBlocked(form.slug, el.id);
  if (blocked && sameOptions(blocked, options)) {
    // Бэкенд повторяет список, который админ уже поменял в форме: не откатываем его.
    state.fixCombo(form, el.id, formOptions);
    log.add({
      kind: 'value',
      page: form.slug,
      name: `${form.slug}.post_options_${el.id}`,
      sid,
      ok: true,
      note: 'устаревший список проигнорирован',
    });
    return reply.send({
      options: formOptions,
      value: state.get(form, sid, el.id),
      source: 'form',
      ignored: true,
    });
  }
  if (blocked) combos.clearBlocked(form.slug, el.id);
  combos.set(form.slug, el.id, options);

  const wanted = typeof body.value === 'string' ? body.value.trim() : '';
  const selected = wanted && options.includes(wanted) ? wanted : (options[0] ?? '');
  state.set(form, sid, el.id, selected);

  // список общий: сначала сообщаем его всем, затем чиним выбор у остальных сессий
  state.broadcast(form.slug, {
    id: '__options',
    value: { elementId: el.id, options },
    version: 0,
  });
  state.fixCombo(form, el.id, options);

  log.add({
    kind: 'value',
    page: form.slug,
    name: `${form.slug}.post_options_${el.id}`,
    sid,
    ok: true,
    note: `${options.length} вариантов`,
  });

  return reply.send({ options, value: selected, source: 'backend' });
});

app.get('/api/v1/forms/:slug/values/:id', async (req) => {
  const params = req.params as { slug: string; id: string };
  const form = getForm(params.slug);
  const el = getElement(form, params.id);
  if (!VALUE_KINDS.has(el.kind)) {
    throw new HttpError(400, `«${el.id}» (${el.kind}) значения не хранит`);
  }
  const sid = requireSid(req);
  return { value: state.get(form, sid, el.id), label: el.label ?? '' };
});

/** Вся страница разом: значения, галереи и видимость для одной сессии. */
app.get('/api/v1/forms/:slug/values', async (req) => {
  const form = getForm((req.params as { slug: string }).slug);
  const sid = requireSid(req);
  const snapshot = valuesWithTotals(form, sid);
  return {
    page: form.slug,
    sid,
    values: snapshot.values,
    counts: snapshot.counts,
    labels: labelsOf(form),
    galleries: galleriesOf(form, snapshot.values),
    ui: effectiveUi(form),
  };
});

app.post('/api/v1/forms/:slug/values/:id', async (req, reply) => {
  if (!authorized(req)) throw new HttpError(401, 'нужен Authorization: Bearer <PORTAL_TOKEN>');
  const params = req.params as { slug: string; id: string };
  const form = getForm(params.slug);
  const el = getElement(form, params.id);
  const sid = requireSid(req);

  const body = (req.body ?? {}) as { value?: unknown };
  const value = normalizeValue(el, body.value);
  // состояние сверяется с формой при каждом обращении, но если элемент всё же
  // не появился — лучше понятная ошибка, чем падение в 500
  if (!(el.id in state.values(form, sid))) {
    throw new HttpError(409, `«${el.id}» ещё не в состоянии этой сессии: обновите страницу`);
  }
  state.set(form, sid, el.id, value);
  if (el.kind === 'image' && value) {
    // Картинка попала в сессию — добавляем её в галереи этой страницы (свежие первыми).
    for (const gallery of form.elements) {
      if (gallery.kind !== 'gallery') continue;
      const current = state.get(form, sid, gallery.id);
      const list = Array.isArray(current) ? (current as ImageRef[]) : [];
      const item = value as ImageRef;
      const next = [{ url: item.url, ...(item.note ? { note: item.note } : {}) }, ...list].slice(
        0,
        gallery.props.limit ?? 24,
      );
      state.set(form, sid, gallery.id, next);
    }
  }
  log.add({ kind: 'value', page: form.slug, name: `${form.slug}.post_${el.id}`, sid, ok: true });
  return { value };
});

/** --- диаграмма: правка по частям ------------------------------------------ */

const chartQueues = new Map<string, Promise<unknown>>();

/** Очередь по странице+сессии+элементу: две правки не перезаписывают друг друга. */
function chartLock<T>(key: string, task: () => T): Promise<T> {
  const previous = chartQueues.get(key) ?? Promise.resolve();
  const next = previous.then(task, task);
  chartQueues.set(key, next.catch(() => undefined) as Promise<unknown>);
  return next;
}

function chartTarget(req: FastifyRequest): { form: Form; id: string; sid: string } {
  const params = req.params as { slug: string; id: string };
  const form = getForm(params.slug);
  const el = getElement(form, params.id);
  if (el.kind !== 'chart') throw new HttpError(400, `«${el.id}» — не диаграмма`);
  return { form, id: el.id, sid: requireSid(req) };
}

function requireWrite(req: FastifyRequest): void {
  if (!authorized(req)) throw new HttpError(401, 'нужен Authorization: Bearer <PORTAL_TOKEN>');
}

function chartError(error: unknown): never {
  if (error instanceof ChartError) {
    throw new HttpError(error.status, error.message, undefined, error.details);
  }
  throw error;
}

async function runChart(
  req: FastifyRequest,
  ops: unknown,
  options: { dry?: boolean; ifVersion?: string } = {},
): Promise<{ value: unknown; version: string; changes: unknown[]; dry: boolean }> {
  const { form, id, sid } = chartTarget(req);
  const key = `${form.slug}:${sid}:${id}`;
  return chartLock(key, () => {
    const current = state.get(form, sid, id);
    const version = chartVersion(current);
    if (options.ifVersion && options.ifVersion !== version) {
      throw new HttpError(409, 'диаграмму уже изменили: перечитайте и повторите', undefined, { version });
    }
    let result: ReturnType<typeof applyChartOps> | null = null;
    try {
      result = applyChartOps(current, ops);
    } catch (error) {
      chartError(error);
    }
    if (!result) throw new HttpError(500, 'не удалось применить операции');
    if (!options.dry) {
      state.set(form, sid, id, result.value);
      log.add({ kind: 'value', page: form.slug, name: `${form.slug}.post_${id}`, sid, ok: true });
    }
    return {
      value: result.value,
      version: chartVersion(result.value),
      changes: result.changes,
      dry: Boolean(options.dry),
    };
  });
}

app.get('/api/v1/forms/:slug/values/:id/chart', async (req) => {
  const { form, id, sid } = chartTarget(req);
  const value = normalizeChart(state.get(form, sid, id));
  return { value, version: chartVersion(value) };
});

app.put('/api/v1/forms/:slug/values/:id/chart', async (req) => {
  requireWrite(req);
  const body = (req.body ?? {}) as { value?: unknown; ifVersion?: string };
  return runChart(req, [{ op: 'replace', value: body.value }], { ifVersion: body.ifVersion });
});

app.delete('/api/v1/forms/:slug/values/:id/chart', async (req) => {
  requireWrite(req);
  return runChart(req, [{ op: 'clear' }]);
});

app.post('/api/v1/forms/:slug/values/:id/chart/ops', async (req) => {
  requireWrite(req);
  const body = (req.body ?? {}) as { ops?: unknown; ifVersion?: string };
  const dry = String((req.query as Record<string, unknown>).dry ?? '') === '1';
  return runChart(req, body.ops, { dry, ifVersion: body.ifVersion });
});

app.get('/api/v1/forms/:slug/values/:id/chart/sections', async (req) => {
  const { form, id, sid } = chartTarget(req);
  const chart = normalizeChart(state.get(form, sid, id));
  return { sections: chart.sections, version: chartVersion(chart) };
});

app.get('/api/v1/forms/:slug/values/:id/chart/sections/:section', async (req) => {
  const { form, id, sid } = chartTarget(req);
  const ref = (req.params as { section: string }).section;
  const byTitle = String((req.query as Record<string, unknown>).byTitle ?? '') === '1';
  const chart = normalizeChart(state.get(form, sid, id));
  const found = chart.sections.filter((item) =>
    byTitle ? item.title.trim().toLowerCase() === ref.trim().toLowerCase() : item.id === ref,
  );
  if (found.length === 0) throw new HttpError(404, `секции «${ref}» нет`);
  if (found.length > 1) {
    throw new HttpError(409, `секции «${ref}»: несколько совпадений`, undefined, {
      candidates: found.map((item) => ({ id: item.id, title: item.title })),
    });
  }
  const section = found[0]!;
  return {
    section,
    tasks: chart.tasks.filter((task) => task.section === section.id),
    version: chartVersion(chart),
  };
});

app.post('/api/v1/forms/:slug/values/:id/chart/sections', async (req) => {
  requireWrite(req);
  const body = (req.body ?? {}) as { title?: unknown };
  return runChart(req, [{ op: 'section.add', title: body.title }]);
});

app.patch('/api/v1/forms/:slug/values/:id/chart/sections/:section', async (req) => {
  requireWrite(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  return runChart(req, [
    { op: 'section.update', section: (req.params as { section: string }).section, set: body },
  ]);
});

app.delete('/api/v1/forms/:slug/values/:id/chart/sections/:section', async (req) => {
  requireWrite(req);
  const force = String((req.query as Record<string, unknown>).force ?? '') === '1';
  return runChart(req, [
    { op: 'section.delete', section: (req.params as { section: string }).section, force },
  ]);
});

app.get('/api/v1/forms/:slug/values/:id/chart/tasks', async (req) => {
  const { form, id, sid } = chartTarget(req);
  const chart = normalizeChart(state.get(form, sid, id));
  const section = String((req.query as Record<string, unknown>).section ?? '').trim();
  const tasks = section
    ? chart.tasks.filter((task) => task.section === section)
    : chart.tasks;
  return { tasks, version: chartVersion(chart) };
});

app.post('/api/v1/forms/:slug/values/:id/chart/tasks', async (req) => {
  requireWrite(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  return runChart(req, [{ op: 'task.add', ...body }]);
});

app.patch('/api/v1/forms/:slug/values/:id/chart/tasks/:task', async (req) => {
  requireWrite(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  return runChart(req, [
    { op: 'task.update', task: (req.params as { task: string }).task, set: body },
  ]);
});

app.delete('/api/v1/forms/:slug/values/:id/chart/tasks/:task', async (req) => {
  requireWrite(req);
  return runChart(req, [{ op: 'task.delete', task: (req.params as { task: string }).task }]);
});

app.get('/api/v1/forms/:slug/values/:id/chart/milestones', async (req) => {
  const { form, id, sid } = chartTarget(req);
  const chart = normalizeChart(state.get(form, sid, id));
  return { milestones: chart.milestones, version: chartVersion(chart) };
});

app.post('/api/v1/forms/:slug/values/:id/chart/milestones', async (req) => {
  requireWrite(req);
  const body = (req.body ?? {}) as { date?: unknown; title?: unknown };
  return runChart(req, [{ op: 'milestone.add', date: body.date, title: body.title }]);
});

app.patch('/api/v1/forms/:slug/values/:id/chart/milestones/:milestone', async (req) => {
  requireWrite(req);
  const body = (req.body ?? {}) as Record<string, unknown>;
  return runChart(req, [
    { op: 'milestone.update', milestone: (req.params as { milestone: string }).milestone, set: body },
  ]);
});

app.delete('/api/v1/forms/:slug/values/:id/chart/milestones/:milestone', async (req) => {
  requireWrite(req);
  return runChart(req, [
    { op: 'milestone.delete', milestone: (req.params as { milestone: string }).milestone },
  ]);
});

app.patch('/api/v1/forms/:slug/values/:id/chart/range', async (req) => {
  requireWrite(req);
  const body = (req.body ?? {}) as { from?: unknown; to?: unknown };
  return runChart(req, [{ op: 'range.set', from: body.from, to: body.to }]);
});

/** Точечное обновление разметки элемента: нужно схемам и диаграммам по SSE. */
app.get('/api/v1/forms/:slug/elements/:id/html', async (req) => {
  const params = req.params as { slug: string; id: string };
  const form = getForm(params.slug);
  const el = getElement(form, params.id);
  const sid = sidFrom(req);
  if (!sid) throw new HttpError(400, 'нужен sid (cookie ps_sid или ?sid=)');
  const values = state.values(form, sid);
  return {
    html: renderElementBody(
      el,
      values[el.id],
      galleriesOf(form, values)[el.id] ?? [],
      comboOptionsOf(form)[el.id],
    ),
  };
});

/** Подписи элементов по id: подпись — часть настроек, но бэкенду она нужна рядом со значениями. */
function labelsOf(form: Form): Record<string, string> {
  const labels: Record<string, string> = {};
  for (const el of form.elements) if (el.label) labels[el.id] = el.label;
  return labels;
}

/** Сколько элементов каждого вида на странице: нужно бэкенду, чтобы понять «всего N». */
function kindCounts(form: Form): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const el of form.elements) counts[el.kind] = (counts[el.kind] ?? 0) + 1;
  return counts;
}

/** Снимок значений сессии плюс total_<вид> для каждого вида и отдельный counts. */
function valuesWithTotals(
  form: Form,
  sid: string,
): { values: Record<string, unknown>; counts: Record<string, number> } {
  const counts = kindCounts(form);
  const values: Record<string, unknown> = { ...state.values(form, sid) };
  for (const [kind, count] of Object.entries(counts)) values[`total_${kind}`] = count;
  return { values, counts };
}

app.post('/api/v1/forms/:slug/events/:id', async (req, reply) => {
  const params = req.params as { slug: string; id: string };
  const form = getForm(params.slug);
  const el = getElement(form, params.id);
  const events = EVENTS_OF[el.kind];
  if (!events || events.length === 0) {
    throw new HttpError(400, `у «${el.id}» (${el.kind}) нет событий`);
  }
  const sid = requireSid(req);
  const body = (req.body ?? {}) as { value?: unknown; values?: Record<string, unknown> };

  // Снимок формы из браузера: кнопка нажата раньше, чем change дошёл до сервера.
  if (body.values && typeof body.values === 'object') {
    for (const [id, raw] of Object.entries(body.values)) {
      const target = elementById(form, id);
      if (!target || !VALUE_KINDS.has(target.kind)) continue;
      if (target.kind === 'image' || target.kind === 'gallery') continue;
      try {
        state.set(form, sid, id, normalizeValue(target, raw));
      } catch {
        // одно негодное поле не должно отменять нажатие
      }
    }
  }

  if (body.value !== undefined && VALUE_KINDS.has(el.kind)) {
    state.set(form, sid, el.id, normalizeValue(el, body.value));
  }

  const event = events[0]!;
  const url = el.target ? targets.get(el.target) : null;
  const snapshot = valuesWithTotals(form, sid);
  const payload = {
    page: form.slug,
    element: el.id,
    event,
    sid,
    ts: new Date().toISOString(),
    values: snapshot.values,
    counts: snapshot.counts,
    labels: labelsOf(form),
  };

  const debounceKey = `${form.slug}:${sid}:${el.id}:${event}`;
  const now = Date.now();
  const last = lastEventAt.get(debounceKey) ?? 0;
  if (now - last < DEBOUNCE_MS) {
    log.add({
      kind: 'event',
      page: form.slug,
      name: `${form.slug}.${event}_${el.id}`,
      sid,
      ok: false,
      note: 'повтор раньше 1,2 с — пропущен',
    });
    return reply.code(202).send({ ok: true, event, pushed: false, debounced: true });
  }
  lastEventAt.set(debounceKey, now);

  if (url) {
    void pushEvent(url, payload, log, { page: form.slug, name: `${form.slug}.${event}_${el.id}`, sid }).then(
      (result) => {
        // по последней доставке список понимает, отвечает ли бэкенд
        pageStates.touch(form.slug, result.ok, result.note);
      },
    );
  }
  log.add({
    kind: 'event',
    page: form.slug,
    name: `${form.slug}.${event}_${el.id}`,
    sid,
    ok: true,
    note: url ? 'отправлено в бэкенд' : 'цель не задана',
  });

  return reply.code(202).send({ ok: true, event, pushed: Boolean(url) });
});

app.get('/api/v1/forms/:slug/stream', (req, reply) => {
  let form: Form;
  try {
    form = getForm((req.params as { slug: string }).slug);
  } catch {
    reply.code(404).send({ error: 'нет формы' });
    return;
  }

  const existing = sidFrom(req);
  const sid = existing ?? newSid();

  reply.hijack();
  const headers: Record<string, string> = {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  };
  if (!existing) headers['set-cookie'] = `ps_sid=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`;
  reply.raw.writeHead(200, headers);
  reply.raw.write(': connected\n\n');

  const unsubscribe = state.subscribe(form.slug, sid, (change) => {
    reply.raw.write(`data: ${JSON.stringify(change)}\n\n`);
  });
  const ping = setInterval(() => reply.raw.write(': ping\n\n'), 15_000);

  req.raw.on('close', () => {
    clearInterval(ping);
    unsubscribe();
  });
});

/** Убирает из формы значения по умолчанию, чтобы YAML оставался читаемым. */
function compactForm(form: Form) {
  return {
    slug: form.slug,
    title: form.title,
    ...(form.lead ? { lead: form.lead } : {}),
    ...(form.hidden ? { hidden: true } : {}),
    ...(form.access && form.access.length > 0 ? { access: [...form.access] } : {}),
    ...(form.link ? { link: form.link } : {}),
    ...(form.logo ? { logo: form.logo } : {}),
    ...(form.parent ? { parent: form.parent } : {}),
    canvas: {
      width: form.canvas.width,
      ...(form.canvas.height ? { height: form.canvas.height } : {}),
    },
    elements: form.elements.map((el) => {
      const out: Record<string, unknown> = {
        id: el.id,
        kind: el.kind,
        x: el.x,
        y: el.y,
        w: el.w,
        h: el.h,
      };
      if (el.label) out.label = el.label;
      if (el.hidden) out.hidden = true;
      if (el.target) out.target = el.target;
      const props = Object.fromEntries(
        Object.entries(el.props).filter(([, value]) => value !== undefined),
      );
      if (Object.keys(props).length > 0) out.props = props;
      return out;
    }),
    ...(Object.keys(form.aliases).length > 0
      ? { aliases: { ...form.aliases } }
      : {}),
  };
}

function safeNext(value: unknown, fallback = '/admin'): string {
  const raw = String(value ?? '');
  return raw.startsWith('/') && !raw.startsWith('//') ? raw : fallback;
}

/** Вход общий для /login и старого /admin/login. */
async function handleLogin(req: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  if (!adminsAvailable()) {
    return reply.code(503).type('text/html; charset=utf-8').send(renderLogin({ disabled: true }));
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const login = normalizeLogin(body.user);
  const password = String(body.password ?? '');
  const next = safeNext(body.next);
  const ip = req.ip || 'unknown';
  const key = `${login}|${ip}`;

  const wait = backoff.waitMs(key);
  if (wait > 0) {
    const seconds = Math.ceil(wait / 1000);
    log.add({ kind: 'error', page: 'admin', name: 'admin.login', ok: false, note: `задержка входа: ${login}` });
    return reply
      .code(429)
      .header('retry-after', String(seconds))
      .type('text/html; charset=utf-8')
      .send(renderLogin({ next, error: `Слишком много попыток. Подождите ${seconds} с.` }));
  }

  const local = users.checkPassword(login, password);
  const viaEnv =
    !local && envAdminEnabled() && checkCredentials(login, password, ENV_LOGIN, config.adminPassword);

  if (!local && !viaEnv) {
    backoff.fail(key);
    await new Promise((resolve) => setTimeout(resolve, 400));
    log.add({
      kind: 'error',
      page: 'admin',
      name: 'admin.login',
      ok: false,
      note: `неудачный вход: ${login.slice(0, 40) || '(пусто)'}`,
    });
    return reply
      .code(401)
      .type('text/html; charset=utf-8')
      .send(renderLogin({ next, error: 'Неверный логин или пароль' }));
  }

  backoff.reset(key);

  const sessionLogin = local ? local.login : ENV_LOGIN;
  const sessionId = sessions.create(sessionLogin, SESSION_TTL_SECONDS * 1000);
  setAdminCookie(reply, createSessionToken(adminSecret, sessionId, SESSION_TTL_SECONDS));
  if (local) users.touch(local.login);
  log.add({
    kind: 'value',
    page: 'admin',
    name: 'admin.login',
    ok: true,
    note: local ? local.login : 'аварийный вход',
  });

  const target = !local && !next.startsWith('/admin') ? '/admin' : local && local.role === 'user' ? '/pages' : next;
  return reply.redirect(target, 303);
}

app.get('/setup', async (req, reply) => {
  if (install.done()) return reply.redirect('/admin', 303);
  return reply.type('text/html; charset=utf-8').send(
    renderSetup({
      defaultLogin: ENV_LOGIN,
      envAvailable: Boolean(config.adminPassword),
    }),
  );
});

app.post('/setup', async (req, reply) => {
  if (install.done()) return reply.redirect('/admin', 303);
  const body = (req.body ?? {}) as Record<string, unknown>;
  const login = normalizeLogin(body.login);
  const name = String(body.name ?? '').trim();
  const password = String(body.password ?? '');
  const confirm = String(body.confirm ?? '');
  const envAdmin = body.envAdmin === '1';

  const fail = (message: string) =>
    reply
      .code(400)
      .type('text/html; charset=utf-8')
      .send(
        renderSetup({
          defaultLogin: login || ENV_LOGIN,
          envAvailable: Boolean(config.adminPassword),
          error: message,
        }),
      );

  if (!isLogin(login)) return fail('логин: 2–32 символа, латиница, цифры, точка, дефис, подчёркивание');
  if (password.length < 8) return fail('пароль короче 8 символов');
  if (password !== confirm) return fail('пароли не совпали');
  if (users.has(login)) return fail(`логин «${login}» уже занят`);

  try {
    users.create({ login, name: name || undefined, password, role: 'admin', groups: [] });
  } catch (err) {
    return fail((err as Error).message);
  }

  settings.setEnvAdmin(envAdmin);
  install.mark('local', login);

  const sessionId = sessions.create(login, SESSION_TTL_SECONDS * 1000);
  setAdminCookie(reply, createSessionToken(adminSecret, sessionId, SESSION_TTL_SECONDS));
  users.touch(login);
  log.add({ kind: 'value', page: 'admin', name: 'setup.admin', ok: true, note: login });
  return reply.redirect('/admin', 303);
});

app.post('/setup/skip', async (req, reply) => {
  if (install.done()) return reply.redirect('/login', 303);
  if (!config.adminPassword) {
    return reply
      .code(400)
      .type('text/html; charset=utf-8')
      .send(
        renderSetup({
          defaultLogin: ENV_LOGIN,
          envAvailable: false,
          error: 'Аварийного входа нет: задайте ADMIN_PASSWORD или создайте администратора.',
        }),
      );
  }
  settings.setEnvAdmin(true);
  install.mark('env');
  log.add({ kind: 'value', page: 'admin', name: 'setup.skip', ok: true, note: 'аварийный вход' });
  return reply.redirect('/login?notice=setup', 303);
});

app.get('/login', async (req, reply) => {
  const user = currentUser(req);
  if (user) return reply.redirect(isAdminUser(user) ? '/admin' : '/pages', 303);
  if (!adminsAvailable()) {
    return reply.code(503).type('text/html; charset=utf-8').send(renderLogin({ disabled: true }));
  }
  const query = (req.query ?? {}) as { next?: string; notice?: string };
  return reply
    .type('text/html; charset=utf-8')
    .send(
      renderLogin({
        next: safeNext(query.next),
        notice: query.notice === 'out' ? 'Вы вышли.' : undefined,
        setup: !install.done(),
      }),
    );
});

app.get('/admin/login', async (req, reply) => {
  const query = (req.query ?? {}) as { next?: string };
  const next = query.next ? `?next=${encodeURIComponent(safeNext(query.next))}` : '';
  return reply.redirect(`/login${next}`, 303);
});

app.post('/login', handleLogin);
app.post('/admin/login', handleLogin);

app.get('/logout', async (req, reply) => {
  const sessionId = sessionIdFromToken(cookie(req, ADMIN_COOKIE));
  if (sessionId) sessions.destroy(sessionId);
  clearAdminCookie(reply);
  return reply.redirect('/login?notice=out', 303);
});

app.get('/admin/logout', async (req, reply) => {
  const sessionId = sessionIdFromToken(cookie(req, ADMIN_COOKIE));
  if (sessionId) sessions.destroy(sessionId);
  clearAdminCookie(reply);
  return reply.redirect('/login?notice=out', 303);
});
app.get('/admin', async (req, reply) => {
  if (!requireAdminPage(req, reply)) return reply;
  return reply.type('text/html; charset=utf-8').send(renderAdmin());
});

app.get('/admin.css', async (req, reply) => {
  requireAdminApi(req, reply);
  return reply
    .type('text/css; charset=utf-8')
    .header('cache-control', 'no-cache')
    .send(readFileSync(join(process.cwd(), 'assets', 'admin.css'), 'utf8'));
});

app.get('/admin.js', async (req, reply) => {
  requireAdminApi(req, reply);
  return reply
    .type('text/javascript; charset=utf-8')
    .header('cache-control', 'no-cache')
    .send(readFileSync(join(process.cwd(), 'assets', 'admin.js'), 'utf8'));
});

/** Для админки отдаём черновик, если он есть: правки не должны ждать публикации. */
function adminForm(slug: string): Form {
  const form = drafts.get(slug) ?? forms.get(slug);
  if (!form) throw new HttpError(404, `формы «${slug}» нет`);
  return form;
}

app.get('/admin/help', async (req, reply) => {
  if (!requireAdminPage(req, reply)) return reply;
  return reply.type('text/html; charset=utf-8').send(guidePage());
});

app.get('/api/v1/admin/forms', async (req, reply) => {
  requireAdminApi(req, reply);
  return {
    forms: [...forms.values()].map((published) => {
      const draft = drafts.get(published.slug);
      const shown = draft ?? published;
      return {
        slug: published.slug,
        title: shown.title,
        elements: shown.elements.length,
        parent: shown.parent,
        hasDraft: Boolean(draft),
      };
    }),
  };
});

/** Мастер подключения: всё, что нужно бэкенду для этой страницы. */
/** Эхо-приёмник: сюда можно направить цель и увидеть точный payload события. */
type EchoEntry = { ts: string; payload: unknown };
const echoes = new Map<string, EchoEntry[]>();

app.post('/api/v1/echo', async (req, reply) => {
  const body = req.body;
  const page =
    body && typeof body === 'object' && typeof (body as { page?: unknown }).page === 'string'
      ? String((body as { page: string }).page).slice(0, 60)
      : 'unknown';

  const list = echoes.get(page) ?? [];
  list.unshift({ ts: new Date().toISOString(), payload: body });
  echoes.set(page, list.slice(0, 3));
  if (echoes.size > 50) {
    const oldest = echoes.keys().next().value;
    if (oldest) echoes.delete(oldest);
  }
  return reply.send({ ok: true });
});

app.get('/api/v1/admin/echo/:page', async (req, reply) => {
  requireAdminApi(req, reply);
  const page = (req.params as { page: string }).page;
  return { entries: echoes.get(page) ?? [] };
});

/** Журнал для мастера: последние вызовы с фильтром по странице. */
app.get('/api/v1/admin/log', async (req, reply) => {
  requireAdminApi(req, reply);
  const query = (req.query ?? {}) as { page?: string; errors?: string; limit?: string };
  const limit = Math.min(200, Math.max(1, Number(query.limit) || 50));
  return {
    entries: log.list({
      page: typeof query.page === 'string' && query.page ? query.page : undefined,
      onlyErrors: query.errors === '1',
      limit,
    }),
  };
});

/** Мок-бэкенд: куда его подключать и жив ли он. */
app.get('/api/v1/admin/mock', async (req, reply) => {
  requireAdminApi(req, reply);
  let alive = false;
  try {
    const res = await fetch(config.mockUrl, { method: 'GET', signal: AbortSignal.timeout(1500) });
    alive = res.status < 500;
  } catch {
    alive = false;
  }
  return { url: config.mockUrl, alive };
});

app.post('/api/v1/admin/targets/:name/test', async (req, reply) => {
  requireAdminApi(req, reply);
  const name = (req.params as { name: string }).name;
  const url = targets.get(name);
  if (!url) throw new HttpError(404, 'такой цели нет');

  const started = Date.now();
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ test: true, source: 'page-studio', ts: new Date().toISOString() }),
      signal: AbortSignal.timeout(5000),
    });
    const text = (await res.text()).slice(0, 300);
    log.add({
      kind: 'push',
      page: 'admin',
      name: 'target.test',
      ok: res.ok,
      note: `${name}: HTTP ${res.status}`,
      ms: Date.now() - started,
    });
    return { ok: res.ok, status: res.status, ms: Date.now() - started, body: text };
  } catch (err) {
    const message = (err as Error).message;
    log.add({
      kind: 'push',
      page: 'admin',
      name: 'target.test',
      ok: false,
      note: `${name}: ${message}`,
      ms: Date.now() - started,
    });
    return { ok: false, ms: Date.now() - started, error: message };
  }
});

app.get('/api/v1/admin/forms/:slug/integration', async (req, reply) => {
  requireAdminApi(req, reply);
  const slug = (req.params as { slug: string }).slug;
  const form = drafts.get(slug) ?? getForm(slug);
  return buildIntegration(form, (name) => targets.get(name));
});

app.get('/api/v1/admin/forms/:slug', async (req, reply) => {
  requireAdminApi(req, reply);
  const slug = (req.params as { slug: string }).slug;
  return { form: adminForm(slug), hasDraft: drafts.has(slug), path: canonicalPath(slug) };
});

app.post('/api/v1/admin/forms', async (req, reply) => {
  requireAdminApi(req, reply);
  const body = (req.body ?? {}) as { slug?: unknown; title?: unknown };
  const slug = String(body.slug ?? '')
    .trim()
    .toLowerCase();
  const title = String(body.title ?? '').trim();

  if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(slug)) {
    throw new HttpError(400, 'slug: латиница, цифры и дефис, до 40 символов');
  }
  if (!title) throw new HttpError(400, 'нужен заголовок');
  if (forms.has(slug)) throw new HttpError(409, `страница «${slug}» уже есть`);

  const form = formSchema.parse({
    slug,
    title,
    canvas: { width: 960 },
    elements: [
      {
        id: 'heading',
        kind: 'label',
        x: 40,
        y: 32,
        w: 600,
        h: 48,
        props: { text: title, size: 'l' },
      },
    ],
  });

  writeFileSync(join(config.formsDir, `${slug}.yaml`), YAML.stringify(compactForm(form)), 'utf8');
  forms.set(slug, form);
  log.add({ kind: 'value', page: slug, name: 'admin.create', ok: true });
  return { form };
});

app.put('/api/v1/admin/forms/:slug', async (req, reply) => {
  requireAdminApi(req, reply);
  const slug = (req.params as { slug: string }).slug;
  if (!forms.has(slug)) throw new HttpError(404, `формы «${slug}» нет`);

  const body = (req.body ?? {}) as { form?: unknown };
  const parsed = formSchema.safeParse(body.form);
  if (!parsed.success) {
    const issues = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || '(корень)'}: ${issue.message}`,
    );
    throw new HttpError(400, 'схема не прошла', issues);
  }

  const form = parsed.data;
  if (form.slug !== slug) {
    throw new HttpError(400, `slug нельзя менять: было «${slug}», стало «${form.slug}»`);
  }

  if (form.parent) {
    const parentExists = drafts.has(form.parent) || forms.has(form.parent);
    if (!parentExists) throw new HttpError(400, `родителя «${form.parent}» нет`);
    if (wouldCycle(slug, form.parent, parentOf)) {
      throw new HttpError(400, 'так получится цикл: страница окажется родителем самой себе');
    }
  }

  writeFileSync(
    draftFile(config.formsDir, slug),
    YAML.stringify(compactForm(form)),
    'utf8',
  );
  drafts.set(slug, form);
  log.add({ kind: 'value', page: slug, name: 'admin.save', ok: true });
  return { ok: true, draft: true, methods: methodsOf(form).map((method) => method.name) };
});

app.post('/api/v1/admin/forms/:slug/publish', async (req, reply) => {
  requireAdminApi(req, reply);
  const slug = (req.params as { slug: string }).slug;
  const draft = drafts.get(slug);
  const source = draft ?? forms.get(slug);
  if (!source) throw new HttpError(404, `формы «${slug}» нет`);
  const previous = forms.get(slug);

  writeFileSync(
    publishedFile(config.formsDir, slug),
    YAML.stringify(compactForm(source)),
    'utf8',
  );
  forms.set(slug, source);
  dropComboOverridesAfterPublish(slug, previous, source);
  if (draft) {
    drafts.delete(slug);
    try {
      unlinkSync(draftFile(config.formsDir, slug));
    } catch {
      // черновик уже убран — не беда
    }
  }
  log.add({ kind: 'value', page: slug, name: 'admin.publish', ok: true });
  return { ok: true, methods: methodsOf(source).map((method) => method.name) };
});

app.delete('/api/v1/admin/forms/:slug', async (req, reply) => {
  requireAdminApi(req, reply);
  const slug = (req.params as { slug: string }).slug;
  const query = (req.query ?? {}) as Record<string, unknown>;

  if (query.confirm !== slug) {
    throw new HttpError(400, `для удаления нужен ?confirm=${slug}`);
  }
  if (!forms.has(slug) && !drafts.has(slug)) {
    throw new HttpError(404, `формы «${slug}» нет`);
  }
  if (forms.size <= 1 && forms.has(slug)) {
    throw new HttpError(409, 'последнюю страницу удалять нельзя: порталу нужна хотя бы одна');
  }

  // Страницу с детьми не удаляем: сначала их надо перенести, иначе они останутся без родителя.
  const children = descendantsOf(slug, parentOf, [...new Set([...forms.keys(), ...drafts.keys()])]);
  if (children.length > 0) {
    throw new HttpError(409, `сначала перенесите дочерние страницы: ${children.join(', ')}`);
  }

  for (const file of [publishedFile(config.formsDir, slug), draftFile(config.formsDir, slug)]) {
    try {
      unlinkSync(file);
    } catch {
      // файла могло не быть: страница жила только черновиком
    }
  }
  forms.delete(slug);
  drafts.delete(slug);
  state.removeForm(slug);
  pageStates.remove(slug);
  combos.removeForm(slug);
  removeLogosOf(slug);
  log.add({ kind: 'value', page: slug, name: 'admin.delete', ok: true });
  return { ok: true, removed: slug };
});

/** Все группы, которые где-то упомянуты: у людей и у страниц. */
function allGroups(): string[] {
  const names = new Set<string>(users.groups());
  for (const form of [...forms.values(), ...drafts.values()]) {
    for (const group of form.access ?? []) names.add(group);
  }
  return [...names].sort((a, b) => a.localeCompare(b, 'ru'));
}

/** Следим, чтобы последний админ не остался без прав: иначе войти будет некому. */
function ensureAdminRemains(nextRole: string, nextDisabled: boolean): void {
  if (users.countAdmins() <= 1 && (nextRole !== 'admin' || nextDisabled)) {
    throw new HttpError(400, 'это последний администратор: сначала назначьте другого');
  }
}

app.get('/admin/users', async (req, reply) => {
  if (!requireAdminPage(req, reply)) return reply;
  return reply.type('text/html; charset=utf-8').send(renderUsersPage());
});

app.get('/admin/settings', async (req, reply) => {
  if (!requireAdminPage(req, reply)) return reply;
  return reply.type('text/html; charset=utf-8').send(
    renderSettingsPage({
      pages: [...forms.values()].map((form) => ({ slug: form.slug, title: form.title })),
      users: users.list().length,
      groups: allGroups().length,
    }),
  );
});

app.get('/api/v1/admin/users', async (req, reply) => {
  requireAdminApi(req, reply);
  return { users: users.publicList(), groups: allGroups() };
});

app.post('/api/v1/admin/users', async (req, reply) => {
  requireAdminApi(req, reply);
  const body = (req.body ?? {}) as Record<string, unknown>;
  try {
    const user = users.create({
      login: String(body.login ?? ''),
      name: typeof body.name === 'string' ? body.name : undefined,
      password: typeof body.password === 'string' ? body.password : undefined,
      role: body.role === 'admin' ? 'admin' : 'user',
      groups: Array.isArray(body.groups) ? body.groups.map(String) : [],
    });
    log.add({ kind: 'value', page: 'admin', name: 'user.create', ok: true, note: user.login });
    return reply.code(201).send({ user: users.publicList().find((item) => item.login === user.login) });
  } catch (err) {
    throw new HttpError(400, (err as Error).message);
  }
});

app.put('/api/v1/admin/users/:login', async (req, reply) => {
  requireAdminApi(req, reply);
  const login = normalizeLogin((req.params as { login: string }).login);
  const existing = users.get(login);
  if (!existing) throw new HttpError(404, 'такого пользователя нет');

  const body = (req.body ?? {}) as Record<string, unknown>;
  const nextRole = body.role === undefined ? existing.role : body.role === 'admin' ? 'admin' : 'user';
  const nextDisabled = body.disabled === undefined ? Boolean(existing.disabled) : Boolean(body.disabled);
  if (existing.role === 'admin' && !existing.disabled) ensureAdminRemains(nextRole, nextDisabled);

  try {
    const patch: Parameters<typeof users.update>[1] = { role: nextRole, disabled: nextDisabled };
    if (body.name !== undefined) patch.name = String(body.name);
    if (Array.isArray(body.groups)) patch.groups = body.groups.map(String);
    if (typeof body.password === 'string' && body.password) patch.password = body.password;
    const user = users.update(login, patch);
    if (patch.password || nextDisabled) sessions.destroyUser(login);
    log.add({ kind: 'value', page: 'admin', name: 'user.update', ok: true, note: login });
    return { user: users.publicList().find((item) => item.login === user.login) };
  } catch (err) {
    throw new HttpError(400, (err as Error).message);
  }
});

app.delete('/api/v1/admin/users/:login', async (req, reply) => {
  requireAdminApi(req, reply);
  const login = normalizeLogin((req.params as { login: string }).login);
  const existing = users.get(login);
  if (!existing) throw new HttpError(404, 'такого пользователя нет');
  const me = currentUser(req);
  if (me && me.login === login) throw new HttpError(400, 'свой аккаунт удалить нельзя');
  if (existing.role === 'admin' && !existing.disabled) ensureAdminRemains('user', true);

  users.remove(login);
  sessions.destroyUser(login);
  log.add({ kind: 'value', page: 'admin', name: 'user.delete', ok: true, note: login });
  return { ok: true };
});

/** Настройки для экрана: секреты не отдаём, только признак «задан». */
function settingsView() {
  const data = settings.get();
  const ldap = data.ldap ?? {};
  return {
    portalToken: config.token,
    defaultPage: data.defaultPage ?? '',
    listView: data.listView ?? 'cards',
    indexTitle: data.indexTitle ?? '',
    indexLead: data.indexLead ?? '',
    staleMinutes: data.staleMinutes ?? 30,
    envAdmin: data.envAdmin !== false,
    theme: data.theme ?? 'dark',
    mediaHosts: data.mediaHosts ?? [],
    canvasPadCells: data.canvasPadCells ?? 2,
    backoff: data.backoff ?? { after: 5, baseMs: 1000, factor: 2, maxMs: 300000 },
    ldap: {
      enabled: Boolean(ldap.enabled),
      url: ldap.url ?? '',
      baseDn: ldap.baseDn ?? '',
      bindDn: ldap.bindDn ?? '',
      userFilter: ldap.userFilter ?? '(uid=%s)',
      caFile: ldap.caFile ?? '',
      adminGroup: ldap.adminGroup ?? '',
      hasPassword: Boolean(ldap.bindPassword),
    },
    users: users.publicList().length,
    groups: allGroups(),
    sessions: sessions.count(),
  };
}

/** Снимки состояния: страховка перед импортом и мастером. */
const snapshots = new SnapshotStore(config.dataDir);

/** Всё, что можно сохранить и перенести: страницы, настройки, цели, люди, списки. */
function buildSnapshot(): Omit<Snapshot, 'createdAt'> {
  const allPages = new Set<string>([...forms.keys(), ...drafts.keys()]);
  return {
    app: 'page-studio',
    version: 1,
    pages: [...allPages].map((slug) => {
      const published = forms.get(slug);
      const draft = drafts.get(slug);
      return {
        slug,
        published: published ? compactForm(published) : undefined,
        draft: draft ? compactForm(draft) : undefined,
      };
    }),
    settings: settings.get(),
    targets: Object.fromEntries(targets.list().map((target) => [target.name, target.url])),
    users: users.list(),
    combos: combos.all(),
    pageState: pageStates.all(),
  };
}

/** Проверка и при необходимости применение снимка. */
function importSnapshot(raw: unknown, apply: boolean) {
  if (!raw || typeof raw !== 'object') throw new HttpError(400, 'ожидал JSON-снимок');
  const snapshot = raw as Snapshot;
  if (snapshot.app !== 'page-studio') throw new HttpError(400, 'это не снимок page-studio');

  const errors: string[] = [];
  const pages: Array<{ slug: string; published?: Form; draft?: Form }> = [];
  for (const page of Array.isArray(snapshot.pages) ? snapshot.pages : []) {
    const slug = String((page as { slug?: unknown })?.slug ?? '');
    if (!/^[a-z][a-z0-9-]{0,40}$/.test(slug)) {
      errors.push(`страница «${slug}»: недопустимый адрес`);
      continue;
    }
    for (const kind of ['published', 'draft'] as const) {
      const data = (page as Record<string, unknown>)[kind];
      if (!data) continue;
      const parsed = formSchema.safeParse(data);
      if (!parsed.success) {
        errors.push(`${slug}.${kind}: ${parsed.error.issues[0]?.message ?? 'не прошла схему'}`);
        continue;
      }
      if (parsed.data.slug !== slug) {
        errors.push(`${slug}.${kind}: внутри другой slug «${parsed.data.slug}»`);
        continue;
      }
      const entry = pages.find((item) => item.slug === slug) ?? { slug };
      entry[kind] = parsed.data;
      if (!pages.includes(entry)) pages.push(entry);
    }
  }

  const report = {
    pages: pages.map((page) => page.slug),
    errors,
    settings: Boolean(snapshot.settings),
    targets: Object.keys(snapshot.targets ?? {}).length,
    combos: Object.keys(snapshot.combos ?? {}).length,
    users: Array.isArray(snapshot.users) ? snapshot.users.length : 0,
  };

  if (!apply) return { applied: false, report };
  if (errors.length > 0) {
    throw new HttpError(400, `снимок с ошибками: ${errors.slice(0, 3).join('; ')}`);
  }

  // сначала страховка: даже неудачный импорт не должен съесть текущее
  const backup = snapshots.create(buildSnapshot(), 'перед импортом');

  for (const page of pages) {
    if (page.published) {
      writeFileSync(
        join(config.formsDir, `${page.slug}.yaml`),
        YAML.stringify(compactForm(page.published)),
        'utf8',
      );
    }
    if (page.draft) {
      writeFileSync(draftFile(config.formsDir, page.slug), YAML.stringify(compactForm(page.draft)), 'utf8');
    }
  }

  const reloaded = loadForms(config.formsDir);
  forms.clear();
  for (const [slug, form] of reloaded) forms.set(slug, form);
  const reloadedDrafts = loadForms(config.formsDir, { drafts: true });
  drafts.clear();
  for (const [slug, form] of reloadedDrafts) drafts.set(slug, form);

  const data = snapshot.settings as Partial<NonNullable<ReturnType<typeof settings.get>>> | undefined;
  if (data) {
    if (typeof data.defaultPage === 'string') settings.setDefaultPage(data.defaultPage);
    if (data.listView) settings.setListView(data.listView);
    if (data.theme) settings.setTheme(data.theme);
    if (data.mediaHosts) settings.setMediaHosts(data.mediaHosts);
    if (typeof data.canvasPadCells === 'number') settings.setCanvasPadCells(data.canvasPadCells);
    if (typeof data.indexTitle === 'string' || typeof data.indexLead === 'string') {
      settings.setIndexText(String(data.indexTitle ?? ''), String(data.indexLead ?? ''));
    }
    if (typeof data.staleMinutes === 'number') settings.setStaleMinutes(data.staleMinutes);
    if (typeof data.envAdmin === 'boolean') settings.setEnvAdmin(data.envAdmin);
    if (data.backoff) settings.setBackoff(data.backoff);
    if (data.ldap) settings.setLdap(data.ldap);
  }

  const nextTargets = snapshot.targets ?? {};
  for (const target of targets.list()) {
    if (!(target.name in nextTargets)) targets.remove(target.name);
  }
  for (const [name, url] of Object.entries(nextTargets)) targets.set(name, String(url));

  combos.replaceAll(snapshot.combos ?? {});
  pageStates.replaceAll((snapshot.pageState ?? {}) as Parameters<typeof pageStates.replaceAll>[0]);

  log.add({
    kind: 'value',
    page: 'admin',
    name: 'admin.import',
    ok: true,
    note: `страниц ${pages.length}, снимок ${backup}`,
  });

  return { applied: true, backup, report };
}

app.get('/api/v1/admin/export', async (req, reply) => {
  requireAdminApi(req, reply);
  const body = { ...buildSnapshot(), createdAt: new Date().toISOString() };
  return reply
    .header('content-disposition', 'attachment; filename="page-studio-export.json"')
    .type('application/json; charset=utf-8')
    .send(JSON.stringify(body, null, 2));
});

app.get('/api/v1/admin/snapshots', async (req, reply) => {
  requireAdminApi(req, reply);
  return { snapshots: snapshots.list() };
});

app.post('/api/v1/admin/snapshots', async (req, reply) => {
  requireAdminApi(req, reply);
  const body = (req.body ?? {}) as { note?: unknown };
  const note = typeof body.note === 'string' ? body.note.slice(0, 120) : 'вручную';
  const name = snapshots.create(buildSnapshot(), note);
  log.add({ kind: 'value', page: 'admin', name: 'admin.snapshot', ok: true, note: name });
  return reply.code(201).send({ name });
});

app.post(
  '/api/v1/admin/import',
  { bodyLimit: 10 * 1024 * 1024 },
  async (req, reply) => {
    requireAdminApi(req, reply);
    const dry = String((req.query as { dry?: string }).dry ?? '') === '1';
    return importSnapshot(req.body, !dry);
  },
);

app.get('/api/v1/admin/settings', async (req, reply) => {
  requireAdminApi(req, reply);
  return settingsView();
});

app.put('/api/v1/admin/settings', async (req, reply) => {
  requireAdminApi(req, reply);
  const body = (req.body ?? {}) as {
    defaultPage?: unknown;
    listView?: unknown;
    indexTitle?: unknown;
    indexLead?: unknown;
    staleMinutes?: unknown;
    envAdmin?: unknown;
    theme?: unknown;
    mediaHosts?: unknown;
    canvasPadCells?: unknown;
    backoff?: unknown;
  };

  // меняем только то, что пришло: иначе правка вида списка сбрасывала бы страницу по умолчанию
  if ('defaultPage' in body) {
    const slug = String(body.defaultPage ?? '').trim();
    if (slug && !forms.has(slug)) throw new HttpError(400, `страницы «${slug}» нет`);
    settings.setDefaultPage(slug);
  }
  if ('indexTitle' in body || 'indexLead' in body) {
    settings.setIndexText(String(body.indexTitle ?? ''), String(body.indexLead ?? ''));
  }
  if ('staleMinutes' in body) {
    const minutes = Math.trunc(Number(body.staleMinutes));
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 1440) {
      throw new HttpError(400, 'устаревание: от 1 до 1440 минут');
    }
    settings.setStaleMinutes(minutes);
  }
  if ('listView' in body) {
    const listView = String(body.listView ?? '').trim();
    if (listView !== 'cards' && listView !== 'rows' && listView !== 'compact' && listView !== 'tree') {
      throw new HttpError(400, 'вид списка: cards, rows, compact или tree');
    }
    settings.setListView(listView);
  }
  if ('canvasPadCells' in body) {
    const cells = Math.trunc(Number(body.canvasPadCells));
    if (!Number.isFinite(cells) || cells < 0 || cells > 40) {
      throw new HttpError(400, 'отступ под содержимым: от 0 до 40 клеток');
    }
    settings.setCanvasPadCells(cells);
  }
  if ('mediaHosts' in body) {
    settings.setMediaHosts(parseMediaHosts(body.mediaHosts));
  }
  if ('theme' in body) {
    const theme = String(body.theme ?? '');
    if (theme !== 'dark' && theme !== 'light' && theme !== 'auto') {
      throw new HttpError(400, 'тема: dark, light или auto');
    }
    settings.setTheme(theme);
  }
  if ('envAdmin' in body) {
    const enabled = Boolean(body.envAdmin);
    if (!enabled && users.countAdmins() === 0) {
      throw new HttpError(400, 'нельзя выключить: кроме аварийного входа нет ни одного администратора');
    }
    settings.setEnvAdmin(enabled);
  }
  if ('backoff' in body && body.backoff && typeof body.backoff === 'object') {
    const raw = body.backoff as Record<string, unknown>;
    const after = Math.trunc(Number(raw.after));
    const baseMs = Math.trunc(Number(raw.baseMs));
    const factor = Number(raw.factor);
    const maxMs = Math.trunc(Number(raw.maxMs));
    if (!(after >= 1 && after <= 20)) throw new HttpError(400, 'задержка: попыток от 1 до 20');
    if (!(baseMs >= 100 && baseMs <= 60000)) throw new HttpError(400, 'задержка: пауза от 100 мс до 60 с');
    if (!(factor >= 1 && factor <= 10)) throw new HttpError(400, 'задержка: множитель от 1 до 10');
    if (!(maxMs >= 1000 && maxMs <= 3600000)) throw new HttpError(400, 'задержка: предел от 1 с до 1 ч');
    settings.setBackoff({ after, baseMs, factor: Math.round(factor * 100) / 100, maxMs });
  }
  log.add({ kind: 'value', page: 'admin', name: 'admin.settings', ok: true, note: JSON.stringify(body) });
  return settingsView();
});

app.get('/api/v1/admin/tokens', async (req, reply) => {
  requireAdminApi(req, reply);
  return { tokens: tokens.list() };
});

app.post('/api/v1/admin/tokens', async (req, reply) => {
  requireAdminApi(req, reply);
  const body = (req.body ?? {}) as { name?: unknown };
  const name = String(body.name ?? '').trim();
  if (!name) throw new HttpError(400, 'нужно имя токена');
  const created = tokens.create(name);
  log.add({
    kind: 'value',
    page: 'admin',
    name: 'admin.token.create',
    ok: true,
    note: created.record.name,
  });
  return reply.code(201).send({ token: created.token, record: created.record });
});

app.delete('/api/v1/admin/tokens/:id', async (req, reply) => {
  requireAdminApi(req, reply);
  const id = (req.params as { id: string }).id;
  if (!tokens.revoke(id)) throw new HttpError(404, 'такого токена нет');
  log.add({ kind: 'value', page: 'admin', name: 'admin.token.revoke', ok: true, note: id });
  return { ok: true };
});

app.get('/api/v1/admin/targets', async (req, reply) => {
  requireAdminApi(req, reply);
  const usage = new Map<string, number>();
  for (const form of forms.values()) {
    for (const el of form.elements) {
      if (el.target) usage.set(el.target, (usage.get(el.target) ?? 0) + 1);
    }
  }
  return {
    targets: targets.list().map((t) => ({ ...t, usedBy: usage.get(t.name) ?? 0 })),
  };
});

app.put('/api/v1/admin/targets/:name', async (req, reply) => {
  requireAdminApi(req, reply);
  const name = (req.params as { name: string }).name;
  const body = (req.body ?? {}) as { url?: unknown };
  try {
    targets.set(name, String(body.url ?? ''));
  } catch (err) {
    throw new HttpError(400, (err as Error).message);
  }
  log.add({ kind: 'value', page: 'admin', name: 'admin.target.set', ok: true, note: name });
  return { ok: true, targets: targets.list() };
});

app.delete('/api/v1/admin/targets/:name', async (req, reply) => {
  requireAdminApi(req, reply);
  const name = (req.params as { name: string }).name;
  if (!targets.remove(name)) throw new HttpError(404, 'такой цели нет');
  log.add({ kind: 'value', page: 'admin', name: 'admin.target.remove', ok: true, note: name });
  return { ok: true };
});

app.get('/api/v1/log', async (req) => {
  if (!authorized(req)) throw new HttpError(401, 'нужен Authorization: Bearer <PORTAL_TOKEN>');
  return { entries: log.tail(100) };
});

await app.listen({ port: config.port, host: config.host });
console.log(`page-studio: http://${config.host}:${config.port} · формы: ${[...forms.keys()].join(', ')}`);
