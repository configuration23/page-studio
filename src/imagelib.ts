/** Размер картинки по заголовку файла: без внешних библиотек и без доверия расширению. */
export function imageSize(
  buffer: Buffer,
): { type: 'png' | 'jpeg'; width: number; height: number } | null {
  if (buffer.length > 24 && buffer[0] === 0x89 && buffer.toString('ascii', 1, 4) === 'PNG') {
    return {
      type: 'png',
      width: buffer.readUInt32BE(16),
      height: buffer.readUInt32BE(20),
    };
  }

  if (buffer.length > 4 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    let index = 2;
    while (index + 9 < buffer.length) {
      if (buffer[index] !== 0xff) {
        index += 1;
        continue;
      }
      const marker = buffer[index + 1] ?? 0;
      // SOF0–SOF3, SOF5–SOF7, SOF9–SOF11, SOF13–SOF15: кадры с размерами
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return {
          type: 'jpeg',
          height: buffer.readUInt16BE(index + 5),
          width: buffer.readUInt16BE(index + 7),
        };
      }
      const length = buffer.readUInt16BE(index + 2);
      if (length < 2) break;
      index += 2 + length;
    }
  }

  return null;
}
