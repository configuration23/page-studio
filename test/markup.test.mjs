import test from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown } from '../dist/render.js';
import '../assets/markup.js';

const markup = globalThis.PSMarkup;

const cases = [
  '',
  'привет',
  '# Заголовок',
  '## Второй',
  '**жирный** и *курсив*',
  '- один\n- два',
  '```\nкод <b>\n```',
  '```bash\ncurl -X POST "http://x" \\\n  -d \'{"a":1}\'\n```',
  '%%серый комментарий%% и обычный текст',
  '::: spoiler Подробности\nскрытый **текст**\n:::',
  '::: spoiler\nбез заголовка\n:::',
  '[ссылка](https://example.com) и `код`',
  '<script>alert(1)</script>',
  'a & b "кавычки" \'апостроф\'',
  'смесь *курсив* и **жирный**',
  'строка\n\nс пустой строкой',
];

for (const source of cases) {
  test(`маркдаун клиента совпадает с сервером: ${JSON.stringify(source).slice(0, 40)}`, () => {
    assert.equal(markup.render(source), renderMarkdown(source));
  });
}
