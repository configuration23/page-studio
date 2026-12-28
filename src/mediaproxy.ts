/**
 * Прокси картинок с бэкенда. Разрешены только адреса из белого списка хостов:
 * иначе портал превратится в открытый прокси (SSRF).
 */

export function isAllowedMediaUrl(raw: string, hosts: string[]): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  const host = url.host.toLowerCase();
  return hosts.some((item) => item.trim().toLowerCase() === host);
}

/** «host:port» из настройки: пустые и мусорные значения отбрасываем. */
export function parseMediaHosts(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim().toLowerCase()).filter(Boolean);
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
  }
  return [];
}

/** Значение картинки или элемент галереи: адрес на бэкенде и необязательная подпись. */
export type ImageRef = { url: string; note?: string };

/** Ошибка значения картинки: сообщение показываем бэкенду как 400. */
export class MediaValueError extends Error {}

function mediaUrl(raw: unknown, hosts: string[], what: string): string {
  const url = typeof raw === 'string' ? raw.trim() : '';
  if (!url) throw new MediaValueError(`${what}: нужен адрес картинки`);
  if (url.length > 2000) throw new MediaValueError(`${what}: адрес длиннее 2000 символов`);
  if (!isAllowedMediaUrl(url, hosts)) {
    throw new MediaValueError(
      `${what}: адрес не разрешён — добавьте хост в настройках «Хосты картинок с бэкенда»`,
    );
  }
  return url;
}

function mediaNote(raw: unknown): string | undefined {
  return typeof raw === 'string' && raw.trim() ? raw.trim().slice(0, 300) : undefined;
}

/** Одна картинка: `{ url, note? }` или строка-адрес; `null` очищает значение. */
export function normalizeImageRef(raw: unknown, hosts: string[]): ImageRef | null {
  if (raw === null) return null;
  if (typeof raw === 'string') return { url: mediaUrl(raw, hosts, 'картинка') };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new MediaValueError('картинка: ожидал { url, note? }');
  }
  const source = raw as { url?: unknown; note?: unknown };
  const value: ImageRef = { url: mediaUrl(source.url, hosts, 'картинка') };
  const note = mediaNote(source.note);
  if (note) value.note = note;
  return value;
}

/** Галерея: массив `{ url, note? }` или строк-адресов; порядок сохраняем как прислали. */
export function normalizeGalleryItems(raw: unknown, hosts: string[]): ImageRef[] {
  if (raw === null) return [];
  if (!Array.isArray(raw)) throw new MediaValueError('галерея: ожидал массив картинок');
  if (raw.length > 100) throw new MediaValueError('галерея: не больше 100 картинок');
  return raw.map((item, index) => {
    const what = `галерея, картинка ${index + 1}`;
    if (typeof item === 'string') return { url: mediaUrl(item, hosts, what) };
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new MediaValueError(`${what}: ожидал { url, note? }`);
    }
    const source = item as { url?: unknown; note?: unknown };
    const value: ImageRef = { url: mediaUrl(source.url, hosts, what) };
    const note = mediaNote(source.note);
    if (note) value.note = note;
    return value;
  });
}
