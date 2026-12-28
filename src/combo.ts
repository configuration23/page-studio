import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const COMBO_MAX_OPTIONS = 100;
export const COMBO_MAX_LENGTH = 80;

/**
 * Списки вариантов, которые бэкенд присылает на страницу. Один список на всех —
 * это не состояние посетителя, а данные страницы, поэтому хранится отдельно от
 * сессий. Пока бэкенд ничего не присылал, работают варианты из настроек элемента.
 */
export class ComboOptionsStore {
  private readonly file: string;
  private readonly blockedFile: string;
  private data: Record<string, string[]> = {};
  /** Старые списки бэкенда после правки вариантов в админке: их больше не принимаем. */
  private blocked: Record<string, string[]> = {};

  constructor(dataDir: string) {
    mkdirSync(dataDir, { recursive: true });
    this.file = join(dataDir, 'combo-options.json');
    this.blockedFile = join(dataDir, 'combo-stale.json');
    if (existsSync(this.file)) {
      try {
        const parsed = JSON.parse(readFileSync(this.file, 'utf8')) as Record<string, string[]>;
        if (parsed && typeof parsed === 'object') this.data = parsed;
      } catch {
        this.data = {};
      }
    }
    if (existsSync(this.blockedFile)) {
      try {
        const parsed = JSON.parse(readFileSync(this.blockedFile, 'utf8')) as Record<string, string[]>;
        if (parsed && typeof parsed === 'object') this.blocked = parsed;
      } catch {
        this.blocked = {};
      }
    }
  }

  private save(): void {
    try {
      writeFileSync(this.file, JSON.stringify(this.data, null, 2), 'utf8');
    } catch (err) {
      console.error('варианты выбора не сохранились:', (err as Error).message);
    }
  }

  private saveBlocked(): void {
    try {
      writeFileSync(this.blockedFile, JSON.stringify(this.blocked, null, 2), 'utf8');
    } catch (err) {
      console.error('старые варианты выбора не сохранились:', (err as Error).message);
    }
  }

  private key(slug: string, id: string): string {
    return `${slug}.${id}`;
  }

  /** null — бэкенд ещё не присылал список, работают варианты из формы. */
  get(slug: string, id: string): string[] | null {
    const value = this.data[this.key(slug, id)];
    return Array.isArray(value) ? value : null;
  }

  set(slug: string, id: string, options: string[]): void {
    this.data[this.key(slug, id)] = options;
    this.save();
  }

  /** Список, который бэкенд присылал до правки вариантов в форме; null — не заблокирован. */
  getBlocked(slug: string, id: string): string[] | null {
    const value = this.blocked[this.key(slug, id)];
    return Array.isArray(value) ? value : null;
  }

  block(slug: string, id: string, options: string[]): void {
    this.blocked[this.key(slug, id)] = options.slice();
    this.saveBlocked();
  }

  clearBlocked(slug: string, id: string): void {
    const key = this.key(slug, id);
    if (!(key in this.blocked)) return;
    delete this.blocked[key];
    this.saveBlocked();
  }

  removeElement(slug: string, id: string): void {
    if (this.key(slug, id) in this.data) {
      delete this.data[this.key(slug, id)];
      this.save();
    }
    this.clearBlocked(slug, id);
  }

  removeForm(slug: string): void {
    let changed = false;
    for (const key of Object.keys(this.data)) {
      if (key.startsWith(`${slug}.`)) {
        delete this.data[key];
        changed = true;
      }
    }
    if (changed) this.save();
    let blockedChanged = false;
    for (const key of Object.keys(this.blocked)) {
      if (key.startsWith(`${slug}.`)) {
        delete this.blocked[key];
        blockedChanged = true;
      }
    }
    if (blockedChanged) this.saveBlocked();
  }

  /** Все списки — для экспорта и снимков. */
  all(): Record<string, string[]> {
    return JSON.parse(JSON.stringify(this.data)) as Record<string, string[]>;
  }

  /** Замена целиком при импорте. */
  replaceAll(data: Record<string, string[]>): void {
    this.data = {};
    for (const [key, value] of Object.entries(data ?? {})) {
      if (Array.isArray(value)) this.data[key] = value.map(String);
    }
    this.save();
  }
}

/** Порядок вариантов тоже важен: это видимый список. */
export function sameOptions(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

/** Проверка присланного списка: строки, без пустых и повторов, с лимитами. */
export function validateOptions(raw: unknown): { options: string[] } | { error: string } {
  if (!Array.isArray(raw)) return { error: 'options: ожидал массив строк' };
  if (raw.length > COMBO_MAX_OPTIONS) {
    return { error: `options: не больше ${COMBO_MAX_OPTIONS} вариантов` };
  }

  const options: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') return { error: 'options: только строки' };
    const value = item.trim();
    if (!value) return { error: 'options: пустой вариант не годится' };
    if (value.length > COMBO_MAX_LENGTH) {
      return { error: `options: вариант длиннее ${COMBO_MAX_LENGTH} символов` };
    }
    if (seen.has(value)) return { error: `options: вариант «${value}» повторяется` };
    seen.add(value);
    options.push(value);
  }
  return { options };
}
