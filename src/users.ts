import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export type Role = 'admin' | 'user';
export type UserSource = 'local' | 'ldap' | 'env';

export type User = {
  login: string;
  name?: string;
  source: UserSource;
  role: Role;
  groups: string[];
  disabled?: boolean;
  created?: string;
  lastLogin?: string;
  /** Только у локальных: scrypt-хеш. У ldap пароль живёт в каталоге. */
  passwordHash?: string;
};

export const LOGIN_RE = /^[a-z0-9][a-z0-9._-]{1,31}$/;
export const MIN_PASSWORD = 8;
const SCRYPT = { N: 16384, r: 8, p: 1 };

export function normalizeLogin(value: unknown): string {
  return String(value ?? '').trim().toLowerCase();
}

export function isLogin(value: string): boolean {
  return LOGIN_RE.test(value);
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64, SCRYPT).toString('hex');
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string | undefined): boolean {
  if (!stored) return false;
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, n, r, p, salt, hash] = parts as [string, string, string, string, string, string];
  const expected = Buffer.from(hash, 'hex');
  try {
    const actual = scryptSync(password, salt, expected.length, {
      N: Number(n),
      r: Number(r),
      p: Number(p),
    });
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

/** Пользователи портала: локальные и (позже) из каталога. Пароли — только хеши. */
export class UserStore {
  private readonly file: string;
  private users: User[] = [];

  constructor(dataDir: string) {
    mkdirSync(dataDir, { recursive: true });
    this.file = join(dataDir, 'users.json');
    if (existsSync(this.file)) {
      try {
        const parsed = JSON.parse(readFileSync(this.file, 'utf8')) as { users?: User[] };
        if (Array.isArray(parsed?.users)) this.users = parsed.users;
      } catch {
        this.users = [];
      }
    }
  }

  private save(): void {
    try {
      writeFileSync(this.file, JSON.stringify({ users: this.users }, null, 2), 'utf8');
    } catch (err) {
      console.error('пользователи не сохранились:', (err as Error).message);
    }
  }

  list(): User[] {
    return this.users.map((user) => ({ ...user, groups: [...user.groups] }));
  }

  /** Без хешей — для выдачи наружу. */
  publicList(): Array<Omit<User, 'passwordHash'>> {
    return this.list().map(({ passwordHash, ...rest }) => rest);
  }

  get(loginRaw: string): User | null {
    const login = normalizeLogin(loginRaw);
    const user = this.users.find((item) => item.login === login);
    return user ? { ...user, groups: [...user.groups] } : null;
  }

  has(loginRaw: string): boolean {
    return this.users.some((item) => item.login === normalizeLogin(loginRaw));
  }

  create(input: {
    login: string;
    name?: string;
    password?: string;
    role?: Role;
    groups?: string[];
    source?: UserSource;
  }): User {
    const login = normalizeLogin(input.login);
    if (!isLogin(login)) throw new Error('логин: 2–32 символа, буквы, цифры, точка, дефис, подчёркивание');
    if (this.has(login)) throw new Error(`пользователь «${login}» уже есть`);

    const user: User = {
      login,
      source: input.source ?? 'local',
      role: input.role === 'admin' ? 'admin' : 'user',
      groups: cleanGroups(input.groups),
      created: new Date().toISOString(),
    };
    if (input.name) user.name = input.name.slice(0, 80);
    if (input.password) {
      if (input.password.length < MIN_PASSWORD) {
        throw new Error(`пароль короче ${MIN_PASSWORD} символов`);
      }
      user.passwordHash = hashPassword(input.password);
    }
    this.users.push(user);
    this.save();
    return { ...user, groups: [...user.groups] };
  }

  update(
    loginRaw: string,
    patch: {
      name?: string;
      role?: Role;
      groups?: string[];
      disabled?: boolean;
      password?: string;
    },
  ): User {
    const login = normalizeLogin(loginRaw);
    const user = this.users.find((item) => item.login === login);
    if (!user) throw new Error(`пользователя «${login}» нет`);

    if (patch.name !== undefined) user.name = patch.name.trim().slice(0, 80) || undefined;
    if (patch.role !== undefined) user.role = patch.role === 'admin' ? 'admin' : 'user';
    if (patch.groups !== undefined) user.groups = cleanGroups(patch.groups);
    if (patch.disabled !== undefined) user.disabled = Boolean(patch.disabled);
    if (patch.password) {
      if (patch.password.length < MIN_PASSWORD) {
        throw new Error(`пароль короче ${MIN_PASSWORD} символов`);
      }
      user.passwordHash = hashPassword(patch.password);
    }
    this.save();
    return { ...user, groups: [...user.groups] };
  }

  remove(loginRaw: string): void {
    const login = normalizeLogin(loginRaw);
    this.users = this.users.filter((item) => item.login !== login);
    this.save();
  }

  touch(loginRaw: string): void {
    const user = this.users.find((item) => item.login === normalizeLogin(loginRaw));
    if (!user) return;
    user.lastLogin = new Date().toISOString();
    this.save();
  }

  /** Локальный вход: только локальные пользователи с паролем. */
  checkPassword(loginRaw: string, password: string): User | null {
    const user = this.users.find((item) => item.login === normalizeLogin(loginRaw));
    if (!user || user.disabled || user.source !== 'local') return null;
    if (!verifyPassword(password, user.passwordHash)) return null;
    return { ...user, groups: [...user.groups] };
  }

  countAdmins(): number {
    return this.users.filter((user) => user.role === 'admin' && !user.disabled).length;
  }

  /** Группы, которые уже где-то упомянуты: для подсказок в интерфейсе. */
  groups(): string[] {
    const names = new Set<string>();
    for (const user of this.users) for (const group of user.groups) names.add(group);
    return [...names].sort((a, b) => a.localeCompare(b, 'ru'));
  }
}

function cleanGroups(groups: string[] | undefined): string[] {
  if (!Array.isArray(groups)) return [];
  const seen = new Set<string>();
  for (const raw of groups) {
    const name = String(raw ?? '').trim().slice(0, 40);
    if (name) seen.add(name);
    if (seen.size >= 20) break;
  }
  return [...seen];
}
