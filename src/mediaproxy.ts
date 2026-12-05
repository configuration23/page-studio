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
