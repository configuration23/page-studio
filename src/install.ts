import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export type Install = {
  installed: boolean;
  at?: string;
  mode?: 'local' | 'env';
  admin?: string;
};

/** Отметка «портал настроен»: мастер первичной настройки показывается, пока её нет. */
export class InstallStore {
  private readonly file: string;
  private data: Install = { installed: false };

  constructor(dataDir: string) {
    mkdirSync(dataDir, { recursive: true });
    this.file = join(dataDir, 'install.json');
    if (existsSync(this.file)) {
      try {
        const parsed = JSON.parse(readFileSync(this.file, 'utf8')) as Install;
        if (parsed && typeof parsed === 'object') this.data = parsed;
      } catch {
        this.data = { installed: false };
      }
    }
  }

  get(): Install {
    return { ...this.data };
  }

  done(): boolean {
    return this.data.installed === true;
  }

  mark(mode: 'local' | 'env', admin?: string): void {
    this.data = { installed: true, at: new Date().toISOString(), mode, admin };
    try {
      writeFileSync(this.file, JSON.stringify(this.data, null, 2), 'utf8');
    } catch (err) {
      console.error('отметка установки не сохранилась:', (err as Error).message);
    }
  }
}
