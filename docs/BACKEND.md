# Подключение бэкенда

Портал не привязан к конкретному инструменту. Бэкенд — это любой процесс, который
умеет две вещи:

1. принять `POST` с событием от портала;
2. сходить в HTTP API портала, чтобы прочитать значение, записать статус или
   положить картинку.

Подойдёт n8n, FastAPI, Go-сервис, PHP-скрипт, Make, cron с curl — что угодно.
В примерах ниже — n8n, потому что он удобен для домашних сценариев, но контракт
от него не зависит.

## Как устроен обмен

```
браузер → портал: событие (нажатие, изменение поля)
портал  → бэкенд: POST на вебхук, в теле снимок формы
бэкенд  → портал: POST статуса, POST картинки
портал  → браузер: SSE, страница обновляется сама
```

Портал не вызывает бэкенд нигде, кроме одного места — события. Всё остальное
бэкенд делает сам.

## Что нужно со стороны портала

1. `PORTAL_TOKEN` из `.env` — токен на запись. Он же виден в админке: «Токены» →
   «Токен записи для бэкенда» (показать/скопировать). Не путать с токенами
   админского API — те нужны только скриптам, которые правят страницы.
2. Адрес портала, например `http://192.168.1.10:3000`.
3. **Цель** с адресом вебхука: в админке «Цели событий» создать, например `n8n` →
   `http://192.168.1.10:5678/webhook/gen-push`.
4. У кнопки в инспекторе выбрать «куда уходит» → `n8n`.

Адреса целей лежат в `data/targets.yaml` и в git не попадают: страницу можно
отдать файлом, не выдав вебхуки.

```yaml
# data/targets.yaml
n8n: http://192.168.1.10:5678/webhook/gen-push
```

## Что приходит в событии

```json
{
  "page": "generation",
  "element": "push",
  "event": "on_click",
  "sid": "a1b2c3d4e5f6",
  "ts": "2026-11-22T09:00:00.000Z",
  "values": { "prompt": "кот-астронавт", "status": { "state": "idle" } }
}
```

`values` — снимок всей формы на момент события, чтобы бэкенду не делать лишних
запросов. `sid` нужно вернуть обратно: он адресует сессию.

Дополнительно в событии есть `counts` (сколько элементов каждого вида), `labels`
(подписи элементов) и `values.total_<вид>` — удобно для сводок и дашбордов.

## Три вызова, которые делает бэкенд

Все — с заголовком `Authorization: Bearer <PORTAL_TOKEN>`.

```bash
PORTAL=http://192.168.1.10:3000
SID=a1b2c3d4e5f6

# 1. статус
curl -X POST "$PORTAL/api/v1/forms/generation/values/status?sid=$SID" \
  -H "authorization: Bearer $PORTAL_TOKEN" \
  -H "content-type: application/json" \
  -d '{"value":{"state":"running","text":"работаю"}}'

# 2. картинка — адресом, файл остаётся на бэкенде
curl -X POST "$PORTAL/api/v1/forms/generation/values/image?sid=$SID" \
  -H "authorization: Bearer $PORTAL_TOKEN" \
  -H "content-type: application/json" \
  -d '{"value":{"url":"http://192.168.1.95:5678/view/result.png","note":"prompt"}}'

# 3. готово
curl -X POST "$PORTAL/api/v1/forms/generation/values/status?sid=$SID" \
  -H "authorization: Bearer $PORTAL_TOKEN" \
  -H "content-type: application/json" \
  -d '{"value":{"state":"done","text":"готово"}}'
```

Хост из `url` должен быть в списке «Хосты картинок с бэкенда» в `/admin/settings`
(формат `host:port`). Портал проверит это при записи и вернёт `400` для чужого хоста.
Файл по этому адресу отдаёт сам бэкенд; браузер получает его через прокси портала.

Галерея — массив `{url, note?}`. Запись картинки сама добавляет её в начало всех
галерей страницы; отдельный явный список нужен, если порядок или подписи задаёт бэкенд:

```bash
curl -X POST "$PORTAL/api/v1/forms/generation/values/gallery?sid=$SID" \
  -H "authorization: Bearer $PORTAL_TOKEN" -H "content-type: application/json" \
  -d '{"value":[{"url":"http://192.168.1.95:5678/view/1.png","note":"первый кадр"}]}'
```

### Состояние страницы (необязательно)

Чтобы список страниц показывал «работает / лежит» ещё до открытия, бэкенд может
помечать страницу целиком — это не привязано к посетителю:

```bash
curl -X POST "$PORTAL/api/v1/forms/generation/state" \
  -H "authorization: Bearer $PORTAL_TOKEN" \
  -H "content-type: application/json" \
  -d '{"value":{"state":"done","text":"бэкенд на связи"}}'
```

`state` — `idle`, `queued`, `running`, `done`, `failed`. Читается без токена:
`GET /api/v1/forms/<slug>/state`.

### Заполнить список «Выбора» (необязательно)

Варианты можно прислать при загрузке страницы — например, по событию `on_open`. Список
**общий для всех посетителей**; варианты в настройках элемента остаются запасными, пока
бэкенд не прислал свои.

```bash
curl -X POST "$PORTAL/api/v1/forms/clipart/values/kind/options?sid=$SID" \
  -H "authorization: Bearer $PORTAL_TOKEN" \
  -H "content-type: application/json" \
  -d '{"options": ["Проект 1", "Проект 2"]}'
```

Если `value` не передан, страница выбирает первый вариант, а у остальных открытых сессий
выбор чинится автоматически. Передать выбор сразу:

```bash
-d '{"options": ["Проект 1", "Проект 2"], "value": "Проект 2"}'
```

Ограничения: до 100 вариантов, каждый до 80 символов, без пустых и повторов. Прочитать
текущий список: `GET /api/v1/forms/<slug>/values/<id>/options` (без `sid`).

### Скрыть или отключить элемент (необязательно)

Элемент можно скрыть или сделать неактивным по ходу работы — например, показывать
дополнительные поля только после согласия. Это то же свойство, что галочка в админке:
изменение общее, его видят все посетители, а админка показывает новое значение.

```bash
curl -X POST "$PORTAL/api/v1/forms/clipart/ui/extra" \
  -H "authorization: Bearer $PORTAL_TOKEN" \
  -H "content-type: application/json" \
  -d '{"hidden": true}'
```

`hidden` — убрать со страницы, `disabled` — показать серым и не реагирующим.
`false` возвращает как было — в том числе показывает элемент, скрытый в настройках.
Прочитать текущее: `GET /api/v1/forms/<slug>/ui` (без `sid`).

**Подпись к картинке кодируйте.** `note` идёт в адресе, а сырые не-ASCII байты в
строке запроса Node отклоняет ещё до приложения: снаружи это `400 Bad Request`, и в
журнале портала запроса не будет — легко искать не там. В n8n:

```
.../values/image?sid={{ $('Webhook').item.json.body.sid }}&note={{ encodeURIComponent($json.body.values.memo || '') }}
```

Чтение значений — `GET .../values/<id>?sid=...`; список методов страницы —
`GET /api/v1/forms/<slug>/manifest`.

### Диаграмма: правка по частям

Диаграмма хранится как обычное значение, но для правок есть операции: не нужно
перечитывать весь JSON и присылать его обратно.

```bash
# прочитать значение и версию
curl "$PORTAL/api/v1/forms/roadmap/values/plan/chart?sid=$SID"

# добавить задачу в новую секцию, сначала примерка
curl -X POST "$PORTAL/api/v1/forms/roadmap/values/plan/chart/ops?sid=$SID&dry=1" \
  -H "authorization: Bearer $PORTAL_TOKEN" \
  -H "content-type: application/json" \
  -d '{"ops": [{"op": "task.add", "section": "Спринт 2", "title": "Интерфейс",
       "start": "2026-01-19", "durationDays": 10, "status": "active"}]}'

# применить без dry и защититься от чужой правки
curl -X POST "$PORTAL/api/v1/forms/roadmap/values/plan/chart/ops?sid=$SID" \
  -H "authorization: Bearer $PORTAL_TOKEN" \
  -H "content-type: application/json" \
  -d '{"ifVersion": "sha256:…", "ops": [ … ]}'
```

Значение: `sections`, плоский `tasks`, `milestones`. `section` — id или название;
незнакомая секция создаётся. `progress` — 0–100, `status` —
`planned/active/done/risk/blocked`, `durationDays` заменяет `end`, `deps` хранит
зависимости. Операции: `section.*`, `task.*`, `milestone.*`, `range.set`, `shift`,
`replace`, `clear`; короткие пути — `/chart/sections`, `/chart/tasks`,
`/chart/milestones`. Несовпавший `ifVersion` даёт `409` с текущей версией.

## Пример: n8n

| # | Нода | Настройки |
|---|---|---|
| 1 | **Webhook** | POST, path `gen-push`, Response Mode — *Immediately*. Портал ждёт ответа 3 с, потом повторяет (до трёх раз) |
| 2 | **Set** | `sid` = `{{ $json.body.sid }}`, `prompt` = `{{ $json.body.values.prompt }}` |
| 3 | **HTTP Request** | POST статуса `running` |
| 4 | **HTTP Request** | вызов своего генератора |
| 5 | **Wait** | пауза и опрос готовности |
| 6 | **HTTP Request** | получить результат и сохранить файл у себя; файл должен быть доступен по URL с хоста портала |
| 7 | **HTTP Request** | POST картинки JSON: `{ "value": { "url": "http://…/result.png", "note": "…" } }` |
| 8 | **HTTP Request** | POST статуса `done` |

Ровно эти шаги делает `demo/driver.mjs` — он и есть эталон контракта, только вместо
генератора рисует заглушку.

## Тонкости, на которых обычно ломается

- **`sid` нужно вернуть тот же.** Он приходит в событии и адресует сессию. Потеряли
  `sid` — статус и картинка уйдут в никуда, страница ничего не покажет.
- **Вебхук отвечает сразу.** Портал не ждёт бэкенд: 3 секунды, три попытки, итог в
  журнале. Долгая синхронная работа вебхука — лишние ошибки в журнале.
- **Картинка — по адресу с бэкенда.** Портал не хранит файлы: он проксирует их из
  белого списка хостов (`mediaHosts`). Бэкенд должен отдавать файл по этому URL, пока
  картинка нужна на странице. Если бэкенд недоступен, элемент покажет заглушку.
- **CORS не нужен.** Браузер ходит только в портал, портал — только в бэкенд.
- **Долгая работа — это нормально.** Опрос готовности на стороне бэкенда; портал
  ничего не ждёт и не опрашивает.

## Проверка без своего бэкенда

```bash
pnpm demo
```

Демо-драйвер слушает `http://127.0.0.1:7100/webhook/gen-push`, читает манифест
страницы и делает те же три вызова: статус, картинка, статус. Если страница
работает с ним — контракт собран верно.

Сам контракт проверен и на настоящем бэкенде: воркфлоу n8n принимает событие по
цели, пишет `status` и `image`, страница обновляется по SSE (ноябрь 2026). Так что
описанные ниже вызовы — не теория, а рабочий путь.

В Docker драйвер поднимается рядом с порталом и слушает все интерфейсы:

```bash
docker run -d --name ps-demo --restart unless-stopped \
  --network docker_default \
  -e DRIVER_HOST=0.0.0.0 \
  -e PORTAL_URL=http://page-studio:3000 \
  -e PORTAL_TOKEN="$(grep '^PORTAL_TOKEN=' .env | cut -d= -f2)" \
  docker-page-studio node demo/driver.mjs
```

Привязки тогда смотрят на `http://ps-demo:7100/webhook/gen-push`.

## Если страница «ничего не делает»

1. `GET /api/v1/log` с токеном — ушло ли событие и что ответил бэкенд.
2. `tail -f logs/calls.jsonl` — то же в файле.
3. `GET /api/v1/forms/<slug>/manifest` — какие методы есть на самом деле.
4. Проверить ключ привязки: `<slug>/<event>/<id>`, например `generation/on_click/push`.
5. Порт в привязке — тот, где слушает бэкенд, а не портал.
