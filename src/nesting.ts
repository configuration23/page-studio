/**
 * Иерархия страниц. Родитель хранится ссылкой на slug, а адрес собирается из цепочки.
 * Slug и методы страницы не меняются — меняется только адрес.
 */

export type ParentOf = (slug: string) => string | undefined;

/** Цепочка предков от корня к странице, без самой страницы. */
export function chainOf(slug: string, parentOf: ParentOf): string[] {
  const chain: string[] = [];
  const seen = new Set<string>([slug]);
  let current = parentOf(slug);
  while (current && !seen.has(current)) {
    chain.unshift(current);
    seen.add(current);
    current = parentOf(current);
  }
  return chain;
}

/** Канонический адрес страницы: /p/<родитель>/…/<slug>. */
export function pathOf(slug: string, parentOf: ParentOf): string {
  const parts = [...chainOf(slug, parentOf), slug];
  return '/p/' + parts.map(encodeURIComponent).join('/');
}

/** Поставит ли parent страницу в цикл (или на саму себя). */
export function wouldCycle(slug: string, parent: string | undefined, parentOf: ParentOf): boolean {
  if (!parent) return false;
  if (parent === slug) return true;
  const seen = new Set<string>([slug]);
  let current: string | undefined = parent;
  while (current) {
    if (seen.has(current)) return true;
    seen.add(current);
    current = parentOf(current);
  }
  return false;
}

/** Все потомки страницы — чтобы не дать удалить страницу с детьми и не выбрать родителя-потомка. */
export function descendantsOf(slug: string, parentOf: ParentOf, all: string[]): string[] {
  const result: string[] = [];
  const queue = [slug];
  const seen = new Set(queue);
  while (queue.length) {
    const current = queue.shift()!;
    for (const candidate of all) {
      if (seen.has(candidate)) continue;
      if (parentOf(candidate) === current) {
        seen.add(candidate);
        result.push(candidate);
        queue.push(candidate);
      }
    }
  }
  return result;
}
