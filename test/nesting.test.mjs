import test from 'node:test';
import assert from 'node:assert/strict';
import { formSchema } from '../dist/model.js';
import { renderIndex, renderPage } from '../dist/render.js';
import { chainOf, descendantsOf, pathOf, wouldCycle } from '../dist/nesting.js';

const parents = {
  guide: 'docs',
  deep: 'guide',
  docs: undefined,
  other: undefined,
};
const parentOf = (slug) => parents[slug];

test('цепочка предков и адрес', () => {
  assert.deepEqual(chainOf('deep', parentOf), ['docs', 'guide']);
  assert.equal(pathOf('deep', parentOf), '/p/docs/guide/deep');
  assert.equal(pathOf('docs', parentOf), '/p/docs');
});

test('цикл ловится', () => {
  assert.equal(wouldCycle('docs', 'docs', parentOf), true);
  assert.equal(wouldCycle('docs', 'deep', parentOf), true);
  assert.equal(wouldCycle('deep', 'docs', parentOf), false);
  assert.equal(wouldCycle('deep', undefined, parentOf), false);
});

test('потомки страницы', () => {
  assert.deepEqual(descendantsOf('docs', parentOf, ['docs', 'guide', 'deep', 'other']).sort(), ['deep', 'guide']);
  assert.deepEqual(descendantsOf('other', parentOf, ['docs', 'guide', 'deep', 'other']), []);
});

test('дерево в списке', () => {
  const html = renderIndex(
    [
      { slug: 'docs', title: 'Документы', elements: 1, parent: undefined, href: '/p/docs' },
      { slug: 'guide', title: 'Гайд', elements: 2, parent: 'docs', href: '/p/docs/guide' },
    ],
    'tree',
    {},
  );
  assert.ok(html.includes('<details open>'));
  assert.ok(html.includes('href="/p/docs/guide"'));
  assert.ok(html.includes('<span class="slug">guide</span>'));
});

test('хлебные крошки на странице', () => {
  const form = formSchema.parse({ slug: 'deep', title: 'Глубоко', canvas: { width: 800 }, elements: [] });
  const html = renderPage(form, {}, {}, {
    parents: [
      { href: '/p/docs', label: 'Документы' },
      { href: '/p/docs/guide', label: 'Гайд' },
    ],
  });
  assert.ok(html.includes('class="crumbs"'));
  assert.ok(html.includes('href="/p/docs"'));
  assert.ok(html.includes('href="/p/docs/guide"'));
  assert.ok(html.includes('aria-current="page"'));
});
