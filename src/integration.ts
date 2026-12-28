import { EVENTS_OF, hasValue, methodsOf, type Element, type Form } from './model.js';

const PORTAL = '<портал>';
const TOKEN = '<токен>';
const SID = '<сид>';

export type Snippet = { id: string; title: string; body: string };

export type Integration = {
  page: { slug: string; title: string };
  targets: Array<{ element: string; event: string; target: string; url: string }>;
  payload: string;
  snippets: Snippet[];
  http: string;
  python: string;
  node: string;
};

function sampleValue(el: Element): unknown {
  switch (el.kind) {
    case 'check':
      return true;
    case 'list':
      return ['строка'];
    case 'status':
      return { state: 'running', text: 'работаю' };
    case 'combo':
      return el.props.options?.[0] ?? 'Вариант 1';
    case 'image':
      return { url: 'http://backend.example/result.png', note: 'подпись' };
    case 'gallery':
      return [{ url: 'http://backend.example/1.png', note: 'кадр' }];
    default:
      return 'значение';
  }
}

function curl(head: string, url: string, body?: string, contentType = 'application/json'): string {
  const lines = [`curl -X ${head} "${url}"`, `  -H "Authorization: Bearer ${TOKEN}"`];
  if (body !== undefined) {
    lines.push(`  -H "Content-Type: ${contentType}"`, `  -d '${body}'`);
  }
  return lines.join(' \\\n');
}

/** Всё, что нужно бэкенду для этой страницы: адреса, примеры, заготовки. */
export function buildIntegration(form: Form, resolveTarget: (name: string) => string | null): Integration {
  const slug = form.slug;
  const status = form.elements.find((el) => el.kind === 'status');
  const image = form.elements.find((el) => el.kind === 'image');
  const combo = form.elements.find((el) => el.kind === 'combo');
  const firstEvent = form.elements.find((el) => (EVENTS_OF[el.kind] ?? []).length > 0);
  const valueElements = form.elements.filter((el) => hasValue(el) && el.kind !== 'image');

  const events = form.elements.flatMap((el) =>
    (EVENTS_OF[el.kind] ?? []).map((event) => ({
      element: el.id,
      event,
      target: el.target ?? '',
      url: el.target ? (resolveTarget(el.target) ?? '') : '',
    })),
  );

  const values: Record<string, unknown> = {};
  for (const el of form.elements) {
    if (hasValue(el) || el.kind === 'label') values[el.id] = sampleValue(el);
  }

  const eventElement = firstEvent ?? form.elements[0];
  const eventName = eventElement ? (EVENTS_OF[eventElement.kind] ?? [])[0] ?? 'on_click' : 'on_click';
  const payloadObject = {
    page: slug,
    element: eventElement?.id ?? '<id>',
    event: eventName,
    sid: SID,
    ts: '2026-01-01T00:00:00.000Z',
    values,
  };
  const payload = JSON.stringify(payloadObject, null, 2);

  const snippets: Snippet[] = [
    { id: 'event', title: 'Событие: что придёт в вебхук', body: payload },
  ];

  if (status) {
    snippets.push({
      id: 'status-running',
      title: 'Статус «в работе»',
      body: curl(
        'POST',
        `${PORTAL}/api/v1/forms/${slug}/values/${status.id}?sid=${SID}`,
        JSON.stringify({ value: { state: 'running', text: 'в работе' } }),
      ),
    });
    snippets.push({
      id: 'status-done',
      title: 'Статус «готово»',
      body: curl(
        'POST',
        `${PORTAL}/api/v1/forms/${slug}/values/${status.id}?sid=${SID}`,
        JSON.stringify({ value: { state: 'done', text: 'готово' } }),
      ),
    });
  }

  if (image) {
    snippets.push({
      id: 'image',
      title: 'Картинка',
      body: [
        `curl -X POST "${PORTAL}/api/v1/forms/${slug}/values/${image.id}?sid=${SID}" \\`,
        `  -H "Authorization: Bearer ${TOKEN}" \\`,
        '  -H "Content-Type: application/json" \\',
        '  -d \'{"value": {"url": "http://backend.example/result.png", "note": "подпись"}}\'',
      ].join('\n'),
    });
  }

  for (const el of valueElements) {
    if (el.kind === 'status') continue;
    const sample = sampleValue(el);
    const body =
      typeof sample === 'string'
        ? `{"value": ${JSON.stringify(sample)}}`
        : `{"value": ${JSON.stringify(sample)}}`;
    snippets.push({
      id: `value-${el.id}`,
      title: `Значение «${el.id}»`,
      body: curl('POST', `${PORTAL}/api/v1/forms/${slug}/values/${el.id}?sid=${SID}`, body),
    });
  }

  if (combo) {
    snippets.push({
      id: 'options',
      title: 'Варианты выбора из бэкенда',
      body: curl(
        'POST',
        `${PORTAL}/api/v1/forms/${slug}/values/${combo.id}/options?sid=${SID}`,
        JSON.stringify({ options: ['Первый', 'Второй'] }),
      ),
    });
  }

  const uiElement = form.elements.find((el) => el.kind !== 'onload');
  if (uiElement) {
    snippets.push({
      id: 'ui',
      title: `Скрыть элемент «${uiElement.id}»`,
      body: curl(
        'POST',
        `${PORTAL}/api/v1/forms/${slug}/ui/${uiElement.id}`,
        JSON.stringify({ hidden: true }),
      ),
    });
  }

  const httpFile = [
    `// ${form.title} — запросы к порталу`,
    `@portal = ${PORTAL}`,
    `@token = ${TOKEN}`,
    `@sid = ${SID}`,
    '',
    ...snippets
      .filter((snp) => snp.id !== 'event')
      .map((snp) => `### ${snp.title}\n${snp.body.replace(/\\\n/g, '\n')}\n`),
  ].join('\n');

  const statusId = status?.id ?? 'status';
  const imageId = image?.id ?? 'image';

  const python = `from fastapi import FastAPI, Request
import httpx, os

PORTAL = os.environ.get("PORTAL", "${PORTAL}")
TOKEN = os.environ.get("PORTAL_TOKEN", "${TOKEN}")
PAGE = "${slug}"

app = FastAPI()
client = httpx.AsyncClient(
    base_url=PORTAL,
    headers={"Authorization": f"Bearer {TOKEN}"},
    timeout=20,
)

async def set_status(sid: str, state: str, text: str = "") -> None:
    await client.post(
        f"/api/v1/forms/{PAGE}/values/${statusId}",
        params={"sid": sid},
        json={"value": {"state": state, "text": text}},
    )

${image ? `async def post_image(sid: str, url: str) -> None:
    await client.post(
        f"/api/v1/forms/{PAGE}/values/${imageId}",
        params={"sid": sid},
        json={"value": {"url": url, "note": "результат"}},
    )
` : ''}
@app.post("/webhook")
async def on_event(request: Request):
    payload = await request.json()
    sid = payload["sid"]
    await set_status(sid, "running", "в работе")
    # ... здесь ваша работа: сгенерировать картинку и положить её на бэкенд
${image ? `    await post_image(sid, "http://backend.example/result.png")` : '    # картинка: post_image(sid, "url")'}
    await set_status(sid, "done", "готово")
    return {"ok": True}
`;

  const node = `import express from 'express';

const PORTAL = process.env.PORTAL ?? '${PORTAL}';
const TOKEN = process.env.PORTAL_TOKEN ?? '${TOKEN}';
const PAGE = '${slug}';

const app = express();
app.use(express.json({ limit: '10mb' }));

async function setStatus(sid, state, text = '') {
  await fetch(\`\${PORTAL}/api/v1/forms/\${PAGE}/values/${statusId}?sid=\${encodeURIComponent(sid)}\`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: \`Bearer \${TOKEN}\` },
    body: JSON.stringify({ value: { state, text } }),
  });
}

${image ? `async function postImage(sid, url) {
  await fetch(\`\${PORTAL}/api/v1/forms/\${PAGE}/values/${imageId}?sid=\${encodeURIComponent(sid)}\`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: \`Bearer \${TOKEN}\` },
    body: JSON.stringify({ value: { url, note: 'результат' } }),
  });
}

` : ''}app.post('/webhook', async (req, res) => {
  res.json({ ok: true });
  const sid = req.body.sid;
  await setStatus(sid, 'running', 'в работе');
  // ... здесь ваша работа
${image ? "  // await postImage(sid, 'http://backend.example/result.png');" : ''}
  await setStatus(sid, 'done', 'готово');
});

app.listen(7100, () => console.log('webhook: http://127.0.0.1:7100/webhook'));
`;

  return {
    page: { slug, title: form.title },
    targets: events.filter((item) => item.target),
    payload,
    snippets,
    http: httpFile,
    python,
    node,
  };
}

/** Методы страницы — для справки в мастере. */
export function integrationMethods(form: Form): string[] {
  return methodsOf(form).map((method) => method.name);
}
