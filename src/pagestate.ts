import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const PAGE_STATES = ['idle', 'queued', 'running', 'done', 'failed'] as const;
export type PageStateName = (typeof PAGE_STATES)[number];

export type PageState = {
  state: PageStateName;
  text?: string;
  ts?: string;
};

/** Последняя попытка доставки события на цель — чтобы видеть «жив ли бэкенд». */
export type Delivery = {
  ts: string;
  ok: boolean;
  note?: string;
};

/** Запись на диске: состояние бэкенда плюс служебная доставка. */
type Record_ = PageState & { delivery?: Delivery };

/**
 * Состояние страницы целиком — одно на всех, без привязки к посетителю.
 * Нужно, чтобы список страниц показывал «работает / лежит» ещё до открытия.
 */
export class PageStateStore {
  private readonly file: string;
  private data: Record<string, Record_> = {};

  constructor(dataDir: string) {
    mkdirSync(dataDir, { recursive: true });
    this.file = join(dataDir, 'page-state.json');
    if (existsSync(this.file)) {
      try {
        const parsed = JSON.parse(readFileSync(this.file, 'utf8')) as Record<string, Record_>;
        if (parsed && typeof parsed === 'object') this.data = parsed;
      } catch {
        this.data = {};
      }
    }
  }

  private save(): void {
    try {
      writeFileSync(this.file, JSON.stringify(this.data, null, 2), 'utf8');
    } catch (err) {
      console.error('состояние страниц не сохранилось:', (err as Error).message);
    }
  }

  get(slug: string): PageState {
    const record = this.data[slug];
    if (!record) return { state: 'idle' };
    return { state: record.state, text: record.text, ts: record.ts };
  }

  set(slug: string, state: PageStateName, text?: string): PageState {
    const record: Record_ = { ...(this.data[slug] ?? {}), state, ts: new Date().toISOString() };
    if (text) record.text = text.slice(0, 200);
    else delete record.text;
    this.data[slug] = record;
    this.save();
    return this.get(slug);
  }

  /** Запомнить, дошло ли событие до цели: по этому видно, отвечает ли бэкенд. */
  touch(slug: string, ok: boolean, note?: string): void {
    const record = this.data[slug] ?? { state: 'idle' as PageStateName };
    record.delivery = { ts: new Date().toISOString(), ok };
    if (note) record.delivery.note = note.slice(0, 200);
    this.data[slug] = record;
    this.save();
  }

  delivery(slug: string): Delivery | null {
    return this.data[slug]?.delivery ?? null;
  }

  remove(slug: string): void {
    if (!this.data[slug]) return;
    delete this.data[slug];
    this.save();
  }

  /** Всё состояние — для экспорта и снимков. */
  all(): Record<string, Record_> {
    return JSON.parse(JSON.stringify(this.data)) as Record<string, Record_>;
  }

  /** Замена целиком при импорте. */
  replaceAll(data: Record<string, Record_>): void {
    this.data = {};
    for (const [slug, record] of Object.entries(data ?? {})) {
      if (record && typeof record === 'object') this.data[slug] = record;
    }
    this.save();
  }
}
