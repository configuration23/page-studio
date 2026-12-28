import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isAllowedMediaUrl,
  parseMediaHosts,
  normalizeImageRef,
  normalizeGalleryItems,
  MediaValueError,
} from '../dist/mediaproxy.js';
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

test('картинка: только адрес из белого списка и подпись', () => {
  const hosts = ['cdn.local'];
  assert.deepEqual(normalizeImageRef({ url: 'https://cdn.local/a.png', note: ' кот ' }, hosts), {
    url: 'https://cdn.local/a.png',
    note: 'кот',
  });
  assert.deepEqual(normalizeImageRef('http://cdn.local/b.jpg', hosts), { url: 'http://cdn.local/b.jpg' });
  assert.equal(normalizeImageRef(null, hosts), null);
  assert.throws(() => normalizeImageRef({ url: 'http://evil.local/a.png' }, hosts), MediaValueError);
  assert.throws(() => normalizeImageRef({ url: 'javascript:alert(1)' }, hosts), MediaValueError);
  assert.throws(() => normalizeImageRef({}, hosts), MediaValueError);
});

test('галерея: массив ссылок и подписей, порядок сохраняется', () => {
  const hosts = ['cdn.local'];
  assert.deepEqual(
    normalizeGalleryItems([{ url: 'http://cdn.local/1.png', note: 'первая' }, 'http://cdn.local/2.png'], hosts),
    [
      { url: 'http://cdn.local/1.png', note: 'первая' },
      { url: 'http://cdn.local/2.png' },
    ],
  );
  assert.deepEqual(normalizeGalleryItems(null, hosts), []);
  assert.throws(() => normalizeGalleryItems([{ url: 'http://evil.local/x.png' }], hosts), MediaValueError);
  assert.throws(() => normalizeGalleryItems({}, hosts), MediaValueError);
});

test('галерея с картинками с бэкенда рисует прокси', () => {
  const form = formSchema.parse({
    slug: 'p',
    title: 'P',
    canvas: { width: 800 },
    elements: [{ id: 'gal', kind: 'gallery', x: 0, y: 0, w: 300, h: 200, props: {} }],
  });
  const html = renderPage(form, {}, { gal: [{ url: 'http://cdn.local/a.png', note: 'кадр' }] }, {});
  assert.ok(html.includes('/media/proxy?url=http%3A%2F%2Fcdn.local%2Fa.png'));
  assert.ok(html.includes('title="кадр"'));
});

test('кнопка увеличения есть ещё до прихода картинки', () => {
  const form = formSchema.parse({
    slug: 'p',
    title: 'P',
    canvas: { width: 800 },
    elements: [
      { id: 'pic', kind: 'image', x: 0, y: 0, w: 400, h: 300, props: { zoom: true, newWindow: true } },
    ],
  });
  const empty = renderPage(form, {}, {}, {});
  assert.ok(empty.includes('class="img-open" data-zoom="1"'));
  assert.ok(empty.includes('data-new-window="1"'));
  assert.ok(empty.includes('картинки пока нет'));

  const html = renderPage(form, { pic: { url: 'http://cdn.local/a.png' } }, {}, {});
  assert.ok(html.includes('data-zoom="1"'));
  assert.ok(html.includes('data-href="/media/proxy?url=http%3A%2F%2Fcdn.local%2Fa.png"'));
  assert.ok(html.includes('<button type="button" class="img-open"'));
  assert.ok(!html.includes('<div class="ph">картинки пока нет</div>'));
});

test('ссылка «в новом окне» есть до прихода картинки', () => {
  const form = formSchema.parse({
    slug: 'p',
    title: 'P',
    canvas: { width: 800 },
    elements: [{ id: 'pic', kind: 'image', x: 0, y: 0, w: 400, h: 300, props: { newWindow: true } }],
  });
  const empty = renderPage(form, {}, {}, {});
  assert.ok(empty.includes('<a class="img-open" target="_blank"'));
  assert.ok(empty.includes('картинки пока нет'));
});

test('старое значение imageId не рисуется', () => {
  const form = formSchema.parse({
    slug: 'p',
    title: 'P',
    canvas: { width: 800 },
    elements: [{ id: 'pic', kind: 'image', x: 0, y: 0, w: 400, h: 300, props: {} }],
  });
  const html = renderPage(form, { pic: { imageId: 'abc123' } }, {}, {});
  assert.ok(!html.includes('/media/abc123'));
  assert.ok(html.includes('картинки пока нет'));
});
