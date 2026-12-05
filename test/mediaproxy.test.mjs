import test from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedMediaUrl, parseMediaHosts } from '../dist/mediaproxy.js';
import { formSchema } from '../dist/model.js';
import { renderPage } from '../dist/render.js';

test('белый список хостов', () => {
  const hosts = ['192.168.1.95:5678', 'cdn.local'];
  assert.equal(isAllowedMediaUrl('http://192.168.1.95:5678/view/1.png', hosts), true);
  assert.equal(isAllowedMediaUrl('https://cdn.local/a.jpg', hosts), true);
  assert.equal(isAllowedMediaUrl('http://evil.local/a.png', hosts), false);
  assert.equal(isAllowedMediaUrl('javascript:alert(1)', hosts), false);
  assert.equal(isAllowedMediaUrl('ftp://cdn.local/a.png', hosts), false);
  assert.equal(isAllowedMediaUrl('http://cdn.local/a.png', []), false);
});

test('разбор настройки хостов', () => {
  assert.deepEqual(parseMediaHosts(' a:1, B:2 ,, '), ['a:1', 'b:2']);
  assert.deepEqual(parseMediaHosts(['a:1', ' B:2 ']), ['a:1', 'b:2']);
  assert.deepEqual(parseMediaHosts(undefined), []);
});

test('картинка с бэкенда рисуется через прокси', () => {
  const form = formSchema.parse({
    slug: 'p',
    title: 'P',
    canvas: { width: 800 },
    elements: [{ id: 'pic', kind: 'image', x: 0, y: 0, w: 400, h: 300, props: {} }],
  });
  const html = renderPage(form, { pic: { url: 'http://cdn.local/a.png' } }, {}, {});
  assert.ok(html.includes('/media/proxy?url=http%3A%2F%2Fcdn.local%2Fa.png'));
  assert.ok(html.includes('img-missing'));
});
