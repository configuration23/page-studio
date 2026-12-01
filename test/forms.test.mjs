import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadForms } from '../dist/forms.js';

test('страница с устаревшим значением выбора загружается и чинится', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ps-forms-'));
  writeFileSync(
    join(dir, 'pick.yaml'),
    [
      'slug: pick',
      'title: Выбор',
      'canvas: { width: 960 }',
      'elements:',
      '  - id: kind',
      '    kind: combo',
      '    x: 0',
      '    y: 0',
      '    w: 300',
      '    h: 40',
      '    props:',
      '      options: [Первый, Второй]',
      '      value: loras',
    ].join('\n'),
    'utf8',
  );

  const forms = loadForms(dir);
  const form = forms.get('pick');
  assert.ok(form, 'страница должна загрузиться');
  assert.equal(form.elements[0].props.value, 'Первый', 'значение заменено допустимым');
});
