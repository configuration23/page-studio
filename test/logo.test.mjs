import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { imageSize } from '../dist/imagelib.js';
import { renderIndex } from '../dist/render.js';

function png(width, height) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    return Buffer.concat([len, Buffer.from(type, 'ascii'), data, Buffer.alloc(4)]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.alloc(3 * width * height + height))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

test('размер PNG читается по заголовку', () => {
  const size = imageSize(png(64, 48));
  assert.deepEqual(size, { type: 'png', width: 64, height: 48 });
});

test('мусор и не-картинки не считаются картинкой', () => {
  assert.equal(imageSize(Buffer.from('не картинка')), null);
  assert.equal(imageSize(Buffer.alloc(0)), null);
  assert.equal(imageSize(Buffer.from([0xff, 0xd8, 0x00, 0x00])), null);
});

test('логотип выводится в списке', () => {
  const html = renderIndex(
    [
      {
        slug: 'contact',
        title: 'Проверка формы',
        elements: 3,
        logo: 'contact-7f01ef28.png',
      },
    ],
    'cards',
    {},
  );
  assert.ok(html.includes('class="page-logo"'));
  assert.ok(html.includes('/logo/contact-7f01ef28.png'));
});
