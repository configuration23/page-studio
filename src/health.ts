import type { Form } from './model.js';
import type { Delivery, PageState } from './pagestate.js';

export type HealthState = 'off' | 'idle' | 'running' | 'ok' | 'fail' | 'stale';
export type Health = { state: HealthState; text: string; ts?: string };

/** Через сколько «на связи» перестаёт быть правдой: событий давно не было. */
export const STALE_MS = 30 * 60 * 1000;

/**
 * Статус страницы для списка считается, а не берётся из последней записи бэкенда:
 * иначе «на связи» висит вечно — и когда проверять нечем, и когда бэкенд упал.
 */
export function pageHealth(input: {
  form: Form;
  hasTarget: (name: string) => boolean;
  stored: PageState;
  delivery: Delivery | null;
  now?: number;
  staleMs?: number;
}): Health {
  const { form, hasTarget, stored, delivery } = input;
  const now = input.now ?? Date.now();
  const staleMs = input.staleMs ?? STALE_MS;

  // проверять нечем: нет активного триггера открытия
  const trigger = form.elements.find(
    (el) => el.kind === 'onload' && !el.hidden && !el.disabled,
  );
  if (!trigger) return { state: 'off', text: 'не проверяется' };

  // триггер есть, но цель не выбрана или её удалили
  if (!trigger.target || !hasTarget(trigger.target)) {
    return { state: 'off', text: 'цель не задана' };
  }

  // последняя доставка не удалась — бэкенд не ответил
  if (delivery && !delivery.ok) {
    return {
      state: 'fail',
      text: delivery.note ? `нет ответа: ${delivery.note}` : 'нет ответа',
      ts: delivery.ts,
    };
  }

  // ответ был, но давно: состояние не подтверждено
  const stamp = delivery?.ts ?? stored.ts;
  if (stamp) {
    const age = now - Date.parse(stamp);
    if (Number.isFinite(age) && age > staleMs) {
      return { state: 'stale', text: 'давно не проверялось', ts: stamp };
    }
  }

  if (stored.state === 'failed') {
    return { state: 'fail', text: stored.text || 'ошибка', ts: stored.ts };
  }
  if (stored.state === 'running' || stored.state === 'queued') {
    return {
      state: 'running',
      text: stored.text || (stored.state === 'queued' ? 'в очереди' : 'в работе'),
      ts: stored.ts,
    };
  }
  if (stored.state === 'done') {
    return { state: 'ok', text: stored.text || 'на связи', ts: stored.ts };
  }
  if (!delivery) return { state: 'idle', text: 'нет данных' };

  // доставка была успешной, но бэкенд состояние не писал
  return { state: 'ok', text: 'на связи', ts: delivery.ts };
}
