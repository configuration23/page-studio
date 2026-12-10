import { z } from 'zod';

/** Виды элементов. Имя элемента = имя метода, см. docs/ARCHITECTURE.md §2. */
export const KINDS = [
  'label',
  'edit',
  'memo',
  'combo',
  'check',
  'button',
  'image',
  'gallery',
  'list',
  'status',
  'onload',
  'link',
  'hint',
  'table',
  'chart',
  'spoiler',
] as const;

export type Kind = (typeof KINDS)[number];

/** Какие виды отдают и принимают значение. */
export const VALUE_KINDS: ReadonlySet<Kind> = new Set<Kind>([
  'edit',
  'memo',
  'combo',
  'check',
  'image',
  'gallery',
  'list',
  'status',
  'table',
  'chart',
]);

export const EVENTS_OF: Partial<Record<Kind, readonly string[]>> = {
  edit: ['on_change'],
  memo: ['on_change'],
  combo: ['on_change'],
  check: ['on_change'],
  button: ['on_click'],
  /** Невидимый триггер: событие уходит, как только страницу открыли. */
  onload: ['on_open'],
};

export const propsSchema = z.object({
  text: z.string().max(20000).optional(),
  /** Текст участвует в обмене: у элемента появляются методы get/post. */
  send: z.boolean().optional(),
  /** Формат отображения: обычный текст или минимальный маркдаун. */
  format: z.enum(['text', 'markdown']).optional(),
  /** Выравнивание текста внутри блока. */
  align: z.enum(['left', 'center', 'right']).optional(),
  /** Оформление: фон, рамка и её цвет. */
  bg: z.string().regex(/^#[0-9a-f]{3,8}$/i).optional(),
  border: z.boolean().optional(),
  borderColor: z.string().regex(/^#[0-9a-f]{3,8}$/i).optional(),
  /** Углы: как в дизайне (auto), прямые или скруглённые 10 px. */
  corners: z.enum(['auto', 'square', 'round']).optional(),
  /** Старое поле: true = скруглённые. Оставлено для совместимости. */
  rounded: z.boolean().optional(),
  size: z.enum(['s', 'm', 'l', 'xl']).optional(),
  placeholder: z.string().max(200).optional(),
  value: z.string().max(2000).optional(),
  options: z.array(z.string().min(1).max(80)).min(1).max(50).optional(),
  primary: z.boolean().optional(),
  max: z.number().int().positive().max(10000).optional(),
  hint: z.string().max(300).optional(),
  limit: z.number().int().positive().max(100).optional(),
  empty: z.string().max(200).optional(),
  /** Картинка: вписывать целиком (по умолчанию) или заполнять с обрезкой. */
  preview: z.boolean().optional(),
  /** Картинка: увеличивать по клику в слое поверх страницы. */
  zoom: z.boolean().optional(),
  /** Спойлер: раскрыт по умолчанию. */
  open: z.boolean().optional(),
  /** Картинка: открывать отдельным окном без интерфейса. */
  newWindow: z.boolean().optional(),
  /** Ссылка: куда ведёт. Только http(s) или путь от корня. */
  href: z.string().max(500).optional(),
  /** Ссылка: открывать в новой вкладке. */
  newTab: z.boolean().optional(),
  /** Подсказка: где показывать. */
  place: z.enum(['top', 'right', 'bottom', 'left']).optional(),
  /** Подсказка: по наведению или по клику. */
  trigger: z.enum(['hover', 'click']).optional(),
});

export type ElementProps = z.infer<typeof propsSchema>;

export const elementSchema = z.object({
  id: z
    .string()
    .regex(/^[a-z][a-z0-9_]{0,30}$/, 'id: латиница, цифры и _, начинается с буквы'),
  kind: z.enum(KINDS),
  x: z.number().int().min(0).max(4000),
  y: z.number().int().min(0).max(8000),
  w: z.number().int().min(40).max(4000),
  h: z.number().int().min(20).max(2000),
  label: z.string().max(120).optional(),
  hidden: z.boolean().default(false),
  /** Неактивен: видно, но не реагирует (серый). */
  disabled: z.boolean().default(false),
  /** Имя цели, куда уходят события элемента. Адрес цели — отдельно, в targets.yaml. */
  target: z.string().regex(/^[a-z][a-z0-9_-]{0,30}$/, 'цель: латиница, цифры, _ и -').optional(),
  props: propsSchema.default({}),
});

export type Element = z.infer<typeof elementSchema>;

export const formSchema = z
  .object({
    slug: z.string().regex(/^[a-z0-9][a-z0-9-]{0,40}$/, 'slug: латиница, цифры, дефис'),
    title: z.string().min(1).max(120),
    lead: z.string().max(600).optional(),
    /** Скрыта из списка страниц, но открывается по прямой ссылке. */
    hidden: z.boolean().default(false),
    /** Кто видит страницу: имена групп. Пусто — для всех. */
    access: z.array(z.string().min(1).max(40)).max(20).default([]),
    /** Если задана — страница-ссылка: плашка ведёт сюда, /p/<slug> перенаправляет. */
    link: z.string().max(500).optional(),
    /** Логотип страницы для списка: имя файла из data/logos. */
    logo: z.string().max(80).optional(),
    /** Родительская страница: задаёт дерево и иерархический адрес. */
    parent: z.string().regex(/^[a-z0-9][a-z0-9-]{0,40}$/).optional(),
    canvas: z
      .object({
        width: z.number().int().min(320).max(1920).default(960),
        /** Если задана — страница такой высоты; иначе по содержимому. */
        height: z.number().int().min(200).max(8000).optional(),
      })
      .default({ width: 960 }),
    elements: z.array(elementSchema).max(40),
    /** Старые имена элементов: `{ "prompt": "text" }` — метод жив, пока алиас жив. */
    aliases: z.record(z.string(), z.string()).default({}),
  })
  .superRefine((form, ctx) => {
    if (form.link && !/^(https?:\/\/|\/)/.test(form.link)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['link'],
        message: 'ссылка: http(s):// или / от корня',
      });
    }
    const seen = new Set<string>();
    for (const [i, el] of form.elements.entries()) {
      if (el.kind === 'link' && el.props.href && !/^(https?:\/\/|\/)/.test(el.props.href)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['elements', i, 'props', 'href'],
          message: 'адрес ссылки: http(s):// или / от корня',
        });
      }
      if (seen.has(el.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['elements', i, 'id'],
          message: `id «${el.id}» уже занят: имя элемента — это имя метода`,
        });
      }
      seen.add(el.id);
      if (el.x + el.w > form.canvas.width) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['elements', i],
          message: `«${el.id}» выходит за канвас: ${el.x}+${el.w} > ${form.canvas.width}`,
        });
      }
      if (el.kind === 'combo' && !el.props.options) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['elements', i, 'props', 'options'],
          message: 'combo без options нечего показывать',
        });
      }
      if (
        el.kind === 'combo' &&
        el.props.value !== undefined &&
        el.props.options &&
        !el.props.options.includes(el.props.value)
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['elements', i, 'props', 'value'],
          message: `«${el.id}»: значение «${el.props.value}» не из вариантов — выберите из списка`,
        });
      }
    }

    for (const [from, to] of Object.entries(form.aliases)) {
      const idLike = /^[a-z][a-z0-9_]{0,30}$/;
      if (!idLike.test(from) || !idLike.test(to)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['aliases', from],
          message: 'алиас и его цель — как id: латиница, цифры, _',
        });
        continue;
      }
      if (seen.has(from)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['aliases', from],
          message: `алиас «${from}» совпадает с именем элемента`,
        });
      }
      if (!seen.has(to)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['aliases', from],
          message: `алиас «${from}» указывает на несуществующий «${to}»`,
        });
      }
    }
  });

export type Form = z.infer<typeof formSchema>;

export type MethodKind = 'get' | 'post' | 'event';

export type Method = {
  name: string;
  kind: MethodKind;
  elementId: string;
  elementKind: Kind;
  event?: string;
};

/** Участвует ли элемент в обмене значениями (get/post и снимок формы). */
export function hasValue(el: Element): boolean {
  if (VALUE_KINDS.has(el.kind)) return true;
  // «Текст» становится значением, только если это включили в настройках
  return el.kind === 'label' && el.props.send === true;
}

/** Методы выводятся из раскладки: отдельно их никто не заводит. */
export function methodsOf(form: Form): Method[] {
  const out: Method[] = [];
  for (const el of form.elements) {
    const base = `${form.slug}.${el.id}`;
    if (hasValue(el)) {
      out.push({ name: base, kind: 'get', elementId: el.id, elementKind: el.kind });
      out.push({ name: `${form.slug}.post_${el.id}`, kind: 'post', elementId: el.id, elementKind: el.kind });
    }
    for (const event of EVENTS_OF[el.kind] ?? []) {
      out.push({
        name: `${form.slug}.${event}_${el.id}`,
        kind: 'event',
        elementId: el.id,
        elementKind: el.kind,
        event,
      });
    }
    // у выбора есть ещё список вариантов: его можно прочитать и заменить из бэкенда
    if (el.kind === 'combo') {
      out.push({ name: `${form.slug}.options_${el.id}`, kind: 'get', elementId: el.id, elementKind: el.kind });
      out.push({ name: `${form.slug}.post_options_${el.id}`, kind: 'post', elementId: el.id, elementKind: el.kind });
    }
  }
  return out;
}

export function elementById(form: Form, id: string): Element | undefined {
  return form.elements.find((el) => el.id === id);
}

/** Ищем по текущему имени, затем по старым: переименование не должно рвать обвязку. */
export function resolveElement(form: Form, id: string): Element | undefined {
  const direct = elementById(form, id);
  if (direct) return direct;
  const target = form.aliases[id];
  return target ? elementById(form, target) : undefined;
}

export function aliasesOf(form: Form, id: string): string[] {
  return Object.entries(form.aliases)
    .filter(([, target]) => target === id)
    .map(([from]) => from);
}
