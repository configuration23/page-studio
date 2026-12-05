import { randomBytes } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export type Snapshot = {
  app: 'page-studio';
  version: 1;
  createdAt: string;
  note?: string;
  pages: Array<{ slug: string; published: unknown; draft?: unknown }>;
  settings: unknown;
  targets: Record<string, string>;
  users: unknown[];
  combos: Record<string, string[]>;
  pageState: Record<string, unknown>;
};

/** Снимки состояния: файл в data/backups, только данные, без картинок. */
export class SnapshotStore {
  private readonly dir: string;

  constructor(dataDir: string) {
    this.dir = join(dataDir, 'backups');
    mkdirSync(this.dir, { recursive: true });
  }

  create(data: Omit<Snapshot, 'createdAt'>, note?: string): string {
    const createdAt = new Date().toISOString();
    const suffix = randomBytes(2).toString('hex');
    const name = `snapshot-${createdAt.replace(/[:.]/g, '-')}-${suffix}.json`;
    const body: Snapshot = { ...data, createdAt, note };
    writeFileSync(join(this.dir, name), JSON.stringify(body, null, 2), 'utf8');
    this.prune();
    return name;
  }

  list(): Array<{ name: string; size: number; createdAt: string }> {
    return readdirSync(this.dir)
      .filter((file) => file.endsWith('.json'))
      .map((file) => {
        const path = join(this.dir, file);
        const size = statSync(path).size;
        let createdAt = '';
        try {
          createdAt = String((JSON.parse(readFileSync(path, 'utf8')) as { createdAt?: string }).createdAt ?? '');
        } catch {
          createdAt = '';
        }
        return { name: file, size, createdAt };
      })
      .sort((a, b) => b.name.localeCompare(a.name));
  }

  read(name: string): Snapshot | null {
    if (!/^[a-z0-9._-]+\.json$/i.test(name)) return null;
    try {
      return JSON.parse(readFileSync(join(this.dir, name), 'utf8')) as Snapshot;
    } catch {
      return null;
    }
  }

  /** Держим последние 10: снимок — страховка, а не архив на годы. */
  private prune(keep = 10): void {
    for (const extra of this.list().slice(keep)) {
      try {
        rmSync(join(this.dir, extra.name));
      } catch {
        // не смогли удалить — не повод падать
      }
    }
  }
}
