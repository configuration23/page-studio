import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Form } from './model.js';

export type Values = Record<string, unknown>;
export type StatusValue = { state: 'idle' | 'queued' | 'running' | 'done' | 'failed'; text?: string };
export type ImageValue = { url: string; note?: string } | null;
export type Change = { id: string; value: unknown; version: number };

/** Откуда взять варианты выбора: список бэкенда или null (тогда из настроек). */
export type ComboResolver = (slug: string, id: string) => string[] | null;

/** Итоговая видимость страницы: что скрыто и что неактивно (по настройкам формы). */
export type UiState = { hidden: string[]; disabled: string[] };

/** Служебный ключ в снимке состояния: в значения элементов не попадает. */
const UI_KEY = '__ui';
export const UI_CHANGE_ID = UI_KEY;

function initial(form: Form): Values {
  const values: Values = {};
  for (const el of form.elements) {
    const p = el.props;
    switch (el.kind) {
      case 'edit':
      case 'memo':
        values[el.id] = p.value ?? '';
        break;
      case 'combo': {
        // значение по умолчанию может устареть после правки вариантов:
        // тогда показываем первый вариант, а не строку, которой нет в списке
        const options = p.options ?? [];
        values[el.id] = p.value && options.includes(p.value) ? p.value : (options[0] ?? '');
        break;
      }
      case 'check':
        values[el.id] = false;
        break;
      case 'image':
        values[el.id] = null;
        break;
      case 'gallery':
        values[el.id] = [];
        break;
      case 'list':
        values[el.id] = [];
        break;
      case 'table':
      case 'chart':
        values[el.id] = null;
        break;
      case 'status':
        values[el.id] = { state: 'idle', text: '' } satisfies StatusValue;
        break;
      case 'label':
        // «Текст» с включённым обменом держит своё значение как остальные поля
        if (el.props.send) values[el.id] = el.props.text ?? '';
        break;
      default:
        break;
    }
  }
  return values;
}

/**
 * Значения полей по парам (форма, сессия). Источник истины — сервер, чтобы
 * перезагрузка страницы посреди генерации не теряла состояние.
 */
export class StateStore {
  private readonly dir: string;
  private readonly byForm = new Map<string, Map<string, Values>>();
  private readonly emitter = new EventEmitter();
  private version = 0;
  private comboResolver: ComboResolver | null = null;

  /** Списки вариантов живут отдельно от состояния; отсюда их видно через резолвер. */
  setComboResolver(resolver: ComboResolver): void {
    this.comboResolver = resolver;
  }

  constructor(
    dataDir: string,
    private readonly maxAgeDays = 30,
  ) {
    this.dir = join(dataDir, 'state');
    mkdirSync(this.dir, { recursive: true });
    this.emitter.setMaxListeners(0);
    this.cleanup();
  }

  /** Сессии копятся с каждого браузера: старые снимки убираем при старте. */
  private cleanup(): void {
    const cutoff = Date.now() - this.maxAgeDays * 24 * 60 * 60 * 1000;
    try {
      for (const file of readdirSync(this.dir)) {
        if (!file.endsWith('.json')) continue;
        const path = join(this.dir, file);
        try {
          if (statSync(path).mtimeMs < cutoff) unlinkSync(path);
        } catch {
          // файл занят или уже убран — не мешает
        }
      }
    } catch {
      // каталога нет — чистить нечего
    }
  }

  private key(slug: string, sid: string): string {
    return `${slug}:${sid}`;
  }

  private load(slug: string, sid: string): Values | null {
    const file = join(this.dir, `${slug}.${sid}.json`);
    if (!existsSync(file)) return null;
    try {
      return JSON.parse(readFileSync(file, 'utf8')) as Values;
    } catch {
      return null;
    }
  }

  /** Сырой снимок состояния: значения элементов плюс служебный ключ видимости. */
  private valuesRef(form: Form, sid: string): Values {
    let sessions = this.byForm.get(form.slug);
    if (!sessions) {
      sessions = new Map();
      this.byForm.set(form.slug, sessions);
    }
    let values = sessions.get(sid);
    const base = initial(form);

    if (!values) {
      // Первый заход: берём снимок с диска, новые элементы получают начальные значения.
      const loaded = this.load(form.slug, sid);
      if (loaded) {
        for (const key of Object.keys(base)) {
          if (key in loaded) base[key] = loaded[key];
        }
      }
      this.reconcile(form, base);
      values = base;
      sessions.set(sid, values);
      return values;
    }

    this.reconcile(form, values);
    return values;
  }

  /**
   * Сверка значений с формой: недостающие элементы досоздаются, удалённые убираются,
   * устаревшие варианты выбора заменяются допустимыми.
   */
  private reconcile(form: Form, values: Values): void {
    const base = initial(form);
    for (const [id, initialValue] of Object.entries(base)) {
      if (!(id in values)) values[id] = initialValue;
    }
    for (const id of Object.keys(values)) {
      if (id !== UI_KEY && !(id in base)) delete values[id];
    }
    for (const el of form.elements) {
      if (el.kind === 'image') {
        // старые значения-ссылки на хранилище портала больше не открываются — сбрасываем
        const current = values[el.id];
        if (current && typeof current === 'object' && !('url' in (current as object))) {
          values[el.id] = null;
        }
      }
      if (el.kind === 'gallery') {
        const current = values[el.id];
        values[el.id] = Array.isArray(current)
          ? current.filter(
              (item) =>
                !(item && typeof item === 'object' && 'imageId' in (item as object) && !('url' in (item as object))),
            )
          : [];
      }
      if (el.kind !== 'combo') continue;
      const options = this.comboResolver?.(form.slug, el.id) ?? el.props.options ?? [];
      const current = values[el.id];
      if (typeof current !== 'string' || !options.includes(current)) {
        values[el.id] = options[0] ?? '';
      }
    }
  }

  /** Значения элементов — без служебных ключей: это то, что видит бэкенд. */
  values(form: Form, sid: string): Values {
    const raw = this.valuesRef(form, sid);
    const out: Values = {};
    for (const [id, value] of Object.entries(raw)) {
      if (id !== UI_KEY) out[id] = value;
    }
    return out;
  }

  get(form: Form, sid: string, id: string): unknown {
    return this.values(form, sid)[id];
  }


  set(form: Form, sid: string, id: string, value: unknown): Change {
    const values = this.valuesRef(form, sid);
    if (!(id in values)) {
      throw new Error(`в форме «${form.slug}» нет значения «${id}»`);
    }
    values[id] = value;
    this.version += 1;
    const change: Change = { id, value, version: this.version };
    this.persist(form.slug, sid, values);
    this.emitter.emit(this.key(form.slug, sid), change);
    return change;
  }

  private persist(slug: string, sid: string, values: Values): void {
    try {
      writeFileSync(join(this.dir, `${slug}.${sid}.json`), JSON.stringify(values), 'utf8');
    } catch (err) {
      // состояние в памяти важнее снимка на диске
      console.error('состояние не сохранилось:', (err as Error).message);
    }
  }

  /** Отправить изменение без записи в состояние: так обновляется галерея. */
  publish(slug: string, sid: string, change: Change): void {
    this.version += 1;
    this.emitter.emit(this.key(slug, sid), { ...change, version: this.version });
  }

  /** Изменение касается всей страницы: сообщаем всем её открытым сессиям. */
  broadcast(slug: string, change: Change): void {
    this.version += 1;
    const sessions = this.byForm.get(slug);
    if (!sessions) return;
    for (const sid of sessions.keys()) {
      this.emitter.emit(this.key(slug, sid), { ...change, version: this.version });
    }
  }

  /** Бэкенд заменил список вариантов: у кого выбранного больше нет — берём первый. */
  fixCombo(form: Form, id: string, options: string[]): void {
    const sessions = this.byForm.get(form.slug);
    if (!sessions) return;
    for (const [sid, values] of sessions) {
      const current = values[id];
      if (typeof current === 'string' && options.includes(current)) continue;
      const next = options[0] ?? '';
      values[id] = next;
      this.persist(form.slug, sid, values);
      this.version += 1;
      this.emitter.emit(this.key(form.slug, sid), { id, value: next, version: this.version });
    }
  }

  /** Удаление страницы: убираем значения всех её сессий и снимки с диска. */
  removeForm(slug: string): void {
    this.byForm.delete(slug);
    try {
      for (const file of readdirSync(this.dir)) {
        if (file.startsWith(`${slug}.`) && file.endsWith('.json')) {
          try {
            unlinkSync(join(this.dir, file));
          } catch {
            // файл уже убран
          }
        }
      }
    } catch {
      // каталога нет — чистить нечего
    }
  }

  subscribe(slug: string, sid: string, listener: (change: Change) => void): () => void {
    const key = this.key(slug, sid);
    this.emitter.on(key, listener);
    return () => this.emitter.off(key, listener);
  }
}
