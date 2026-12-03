import test from 'node:test';
import assert from 'node:assert/strict';
import { formSchema } from '../dist/model.js';
import { pageHealth } from '../dist/health.js';

const base = { slug: 'p', title: 'P', canvas: { width: 960 } };

function form(elements) {
  return formSchema.parse({ ...base, elements });
}

const onload = {
  id: 'open',
  kind: 'onload',
  x: 0,
  y: 0,
  w: 200,
  h: 40,
  target: 'demo',
};

test('нет триггера открытия — проверять нечем', () => {
  const health = pageHealth({
    form: form([{ id: 'text', kind: 'label', x: 0, y: 0, w: 200, h: 40, props: { text: 'x' } }]),
    hasTarget: () => true,
    stored: { state: 'done' },
    delivery: null,
  });
  assert.equal(health.state, 'off');
  assert.match(health.text, /не проверяется/);
});

test('триггер отключён — тоже нечем проверять', () => {
  const health = pageHealth({
    form: form([{ ...onload, disabled: true }]),
    hasTarget: () => true,
    stored: { state: 'done' },
    delivery: null,
  });
  assert.equal(health.state, 'off');
});

test('триггер без цели или с удалённой целью', () => {
  const noTarget = form([{ ...onload, target: undefined }]);
  assert.equal(pageHealth({ form: noTarget, hasTarget: () => true, stored: { state: 'done' }, delivery: null }).state, 'off');

  const deadTarget = form([onload]);
  assert.equal(
    pageHealth({ form: deadTarget, hasTarget: () => false, stored: { state: 'done' }, delivery: null }).state,
    'off',
  );
});

test('доставка не удалась — бэкенд не отвечает', () => {
  const health = pageHealth({
    form: form([onload]),
    hasTarget: () => true,
    stored: { state: 'done', ts: new Date().toISOString() },
    delivery: { ts: new Date().toISOString(), ok: false, note: 'HTTP 502' },
  });
  assert.equal(health.state, 'fail');
  assert.match(health.text, /502/);
});

test('свежая доставка и done у бэкенда — на связи', () => {
  const health = pageHealth({
    form: form([onload]),
    hasTarget: () => true,
    stored: { state: 'done', ts: new Date().toISOString() },
    delivery: { ts: new Date().toISOString(), ok: true },
  });
  assert.equal(health.state, 'ok');
  assert.equal(health.text, 'на связи');
});

test('давняя доставка — состояние не подтверждено', () => {
  const old = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
  const health = pageHealth({
    form: form([onload]),
    hasTarget: () => true,
    stored: { state: 'done', ts: old },
    delivery: { ts: old, ok: true },
  });
  assert.equal(health.state, 'stale');
});

test('ошибка бэкенда важнее старых отметок', () => {
  const fresh = new Date().toISOString();
  const health = pageHealth({
    form: form([onload]),
    hasTarget: () => true,
    stored: { state: 'failed', text: 'кончились кредиты', ts: fresh },
    delivery: { ts: fresh, ok: true },
  });
  assert.equal(health.state, 'fail');
  assert.equal(health.text, 'кончились кредиты');
});
