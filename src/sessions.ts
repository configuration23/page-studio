import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

export type Session = { login: string; expires: number };

/**
 * Серверные сессии: кука несёт только идентификатор, поэтому сессию можно
 * отозвать, а перезапуск портала не выкидывает всех из админки.
 */
export class SessionStore {
  private readonly file: string;
  private data: Record<string, Session> = {};

  constructor(dataDir: string) {
    mkdirSync(dataDir, { recursive: true });
    this.file = join(dataDir, 'sessions.json');
    if (existsSync(this.file)) {
      try {
        const parsed = JSON.parse(readFileSync(this.file, 'utf8')) as Record<string, Session>;
        if (parsed && typeof parsed === 'object') this.data = parsed;
      } catch {
        this.data = {};
      }
    }
    this.prune();
  }

  private save(): void {
    try {
      writeFileSync(this.file, JSON.stringify(this.data, null, 2), 'utf8');
    } catch (err) {
      console.error('сессии не сохранились:', (err as Error).message);
    }
  }

  private prune(): void {
    const now = Date.now();
    let changed = false;
    for (const [id, session] of Object.entries(this.data)) {
      if (!session || session.expires <= now) {
        delete this.data[id];
        changed = true;
      }
    }
    if (changed) this.save();
  }

  create(login: string, ttlMs: number): string {
    this.prune();
    const id = randomBytes(8).toString('hex');
    this.data[id] = { login, expires: Date.now() + ttlMs };
    this.save();
    return id;
  }

  get(id: string): Session | null {
    const session = this.data[id];
    if (!session) return null;
    if (session.expires <= Date.now()) {
      delete this.data[id];
      this.save();
      return null;
    }
    return session;
  }

  destroy(id: string): void {
    if (!this.data[id]) return;
    delete this.data[id];
    this.save();
  }

  /** Сменить пароль или выключить пользователя — сессии сразу закрываются. */
  destroyUser(login: string): void {
    let changed = false;
    for (const [id, session] of Object.entries(this.data)) {
      if (session.login === login) {
        delete this.data[id];
        changed = true;
      }
    }
    if (changed) this.save();
  }

  count(): number {
    return Object.keys(this.data).length;
  }
}
