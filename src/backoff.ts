export type BackoffConfig = { after: number; baseMs: number; factor: number; maxMs: number };

export const DEFAULT_BACKOFF: BackoffConfig = { after: 5, baseMs: 1000, factor: 2, maxMs: 300_000 };

/** Задержка входа: каждая неудача после порога ждёт дольше, но не дольше предела. */
export class LoginBackoff {
  private readonly fails = new Map<string, { count: number; until: number }>();

  constructor(private readonly config: () => BackoffConfig = () => DEFAULT_BACKOFF) {}

  /** Сколько миллисекунд осталось ждать; 0 — можно пробовать. */
  waitMs(key: string): number {
    const entry = this.fails.get(key);
    if (!entry) return 0;
    const left = entry.until - Date.now();
    return left > 0 ? left : 0;
  }

  fail(key: string): number {
    const cfg = this.config();
    const entry = this.fails.get(key) ?? { count: 0, until: 0 };
    entry.count += 1;
    let delay = 0;
    if (entry.count >= cfg.after) {
      delay = Math.min(cfg.maxMs, cfg.baseMs * Math.pow(cfg.factor, entry.count - cfg.after));
      entry.until = Date.now() + delay;
    }
    this.fails.set(key, entry);
    if (this.fails.size > 2000) {
      const now = Date.now();
      for (const [id, item] of this.fails) {
        if (item.until < now && item.count < cfg.after) this.fails.delete(id);
      }
    }
    return delay;
  }

  reset(key: string): void {
    this.fails.delete(key);
  }

  /** Для настроек: сбросить ожидание вручную (например, себе). */
  clear(): void {
    this.fails.clear();
  }
}
