# Демо-сценарии A/B Testing Platform

Пошаговая демонстрация основных сценариев платформы.

Каждый сценарий — `.sh`-скрипт с curl-командами, который можно запустить руками или целиком.

## Предусловия

1. Система запущена по runbook (`docker compose up -d --build` из корня репозитория)
2. `curl http://localhost:3000/health` возвращает `{"status":"ok"}`
3. В `.env` заданы `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `JWT_SECRET`
4. **(для уведомлений)** В `.env` задан `TELEGRAM_BOT_TOKEN` (получить у @BotFather)
5. **(для уведомлений)** В `env.sh` задан `TELEGRAM_CHAT_ID` (узнать: отправить /start боту @userinfobot)

## Переменные

Все скрипты используют общие переменные из `env.sh`. Перед запуском:

```bash
source docs/demo/env.sh
```

Остальные переменные (`BASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `NOTIFICATION_EMAIL`, `TELEGRAM_CHAT_ID`, `TEAM_NOTIFICATION_CHANNEL_ID`) задаются вручную в `docs/demo/env.sh`; см. комментарии в файле и блок «Что указать, чтобы уведомления куда-то приходили» ниже.

### Переменные, которые выставляют скрипты (`env.sh`)

Эти переменные скрипты заполняют по ходу (перезаписывают в окружении после `source env.sh`).

| Переменная | Назначение |
|------------|------------|
| `ADMIN_TOKEN`, `ADMIN_TG_TOKEN`, `EXPERIMENTER_TOKEN`, `APPROVER_TOKEN`, `VIEWER_TOKEN` | JWT для авторизованных запросов |
| `TEAM_ID`, `EXPERIMENTER_ID`, `APPROVER_ID`, `VIEWER_ID`, `ADMIN_ID` | ID созданных пользователей и команды |
| `FLAG_KEY`, `FLAG_KEY_2` | Ключи флагов |
| `EXPERIMENT_ID`, `EXPERIMENT_ID_2`, `EXPERIMENT_ID_3`, `CONTROL_VARIANT_ID`, `TREATMENT_VARIANT_ID` | ID экспериментов и вариантов |
| `DECISION_ID`, `DECISION_ID_NO_EXPOSURE` | ID решений для событий и отчётов |

### Что указать, чтобы уведомления куда-то приходили

Каждый пользователь может получать уведомления **в Telegram и/или на почту одновременно** — оба канала независимы. Команда уведомляется только в Telegram-чат.

- **Вебхук Telegram (привязка /start):** чтобы Telegram слал обновления на ваш сервер, задайте в `.env` бэкенда `TELEGRAM_WEBHOOK_URL`. **Локально:** поднимите туннель (`ngrok http 3000`), укажите `https://xxxx.ngrok.io/telegram/webhook`. **В проде:** `https://your-domain.com/telegram/webhook`. Если не задано — привязку проверяют через симуляцию в демо 11 (шаг 2), без настоящего вебхука.
- **Telegram ЛС:** в `.env` бэкенда — `TELEGRAM_BOT_TOKEN`; в `env.sh` — `TELEGRAM_CHAT_ID` (ваш chat_id, узнать у @userinfobot). В демо 11 шаг 2 симулирует `/start <token>` и привязывает chat_id к пользователю admin. Другие пользователи: логинятся в платформу → получают `telegramToken` → пишут боту `/start <telegramToken>` → их chat_id сохраняется в БД.
- **Email ЛС (Gmail):** включить 2FA в Google-аккаунте; создать пароль приложения (Безопасность → Пароли приложений, https://myaccount.google.com/apppasswords). В `.env` бэкенда: `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_SECURE=false`, `SMTP_USER=твой@gmail.com`, `SMTP_PASSWORD=пароль_приложения_без_пробелов`, `MAIL_FROM=твой@gmail.com`. В демо 11 почта для уведомлений задаётся в `env.sh`: переменная **`NOTIFICATION_EMAIL`** — на этот адрес админу придут все уведомления (если пусто, используется `ADMIN_EMAIL`). Скрипт 11 сам включит админу email-уведомления на этот адрес (шаг 1b).
- **Telegram-чат команды (одно сообщение на событие):** в `env.sh` задать `TEAM_NOTIFICATION_CHANNEL_ID` (chat_id Telegram-группы или канала; бот должен быть добавлен в группу). Перед демо 11 выполнить сценарий 01 (чтобы был `TEAM_ID`). Демо 11 шаг 2b сделает `PATCH /api/teams/:id` и включит отправку в чат.

## Порядок прохождения

| # | Сценарий | Команда запуска (из корня, после `source docs/demo/env.sh`) | Критерии | Что делает |
|---|----------|-----------------|----------|------------|
| 00 | [Health & Readiness](00-health/) | `source docs/demo/00-health/run.sh` | B1-1..B1-4, B9-1, B9-2 | Проверяет, что сервис жив, БД и ClickHouse доступны, Swagger и Prometheus-метрики отвечают. |
| 01 | [Users & Teams](01-users-and-teams/) | `source docs/demo/01-users-and-teams/run.sh` | B3-5 | Создаёт роли (experimenter, approver, viewer), команду с апруверами и выдаёт токены для дальнейших демо. |
| 02 | [Feature Flags](02-feature-flags/) | `source docs/demo/02-feature-flags/run.sh` | B2-1, B2-2 | Создаёт флаги (button_color, checkout_mode, guardrail_test), проверяет decide без эксперимента → default. |
| 03 | [Experiment Lifecycle](03-experiment-lifecycle/) | `source docs/demo/03-experiment-lifecycle/run.sh` | B3-1..B3-4 | Проходит цикл эксперимента: draft → review → approve (только approver) → start → pause → resume, плюс changelog. |
| 04 | [Decisions](04-decisions/) | `source docs/demo/04-decisions/run.sh` | B2-1..B2-5 | Выдаёт варианты по эксперименту, проверяет детерминизм, таргетинг (вне зоны → default) и распределение по весам. |
| 05 | [Events & Attribution](05-events/) | `source docs/demo/05-events/run.sh` | B4-1..B4-5 | Отправляет impression/click/purchase, проверяет валидацию типов, дедуп по eventId и атрибуцию (click без impression отфильтровывается). |
| 06 | [Reports](06-reports/) | `source docs/demo/06-reports/run.sh` | B6-1..B6-5, Part 8 | Строит отчёт по периоду и вариантам, dataQuality, сегментацию (segmentBy), экспорт CSV и complete с победителем. |
| 07 | [Guardrails](07-guardrails/) | `source docs/demo/07-guardrails/run.sh` | B5-1..B5-5 | Запускает эксперимент с порогом error_rate > 5%; после cron эксперимент уходит в paused, в changelog — причина. |
| 08 | [User Protection](08-user-protection/) | `source docs/demo/08-user-protection/run.sh` | B5-6 | Включает maxConcurrentExperiments=1: субъект уже в эксперименте получает default по второму флагу; новый субъект — в эксперимент. |
| 09 | [Negative Scenarios](09-negative/) | `source docs/demo/09-negative/run.sh` | B3-4, B4-1, B4-2 | Проверяет 401 без/с неверным токеном, 403 (viewer/create, experimenter/approve), 400 (start из draft), rejected-события. |
| 10 | [Observability](10-observability/) | `source docs/demo/10-observability/run.sh` | B9-3..B9-7, B10-1, B10-2 | Показывает метрики Prometheus, формат логов, индексы MongoDB/ClickHouse, успешный lint и format. |
| 11 | [Notifications](11-notifications/) | `source docs/demo/11-notifications/run.sh` | FX | Привязка Telegram по токену, триггеры (created, review_requested, approved), доставка в ЛС и в чат команды. |
| 12 | [Learnings Library](12-learnings-library/) | `source docs/demo/12-learnings-library/run.sh` | FX | Создаёт флаг learning_demo и три эксперимента (hypothesis, tags, notes, reportUrl при создании); complete только decision/comment/winnerVariantId; learning строится из эксперимента; проверка в UI (поиск по подстроке, детали по клику, «Похожие»). |

## Ожидаемые результаты

### 00. Health & Readiness

**Что делает:** проверка, что сервис жив, БД и ClickHouse доступны, Swagger и метрики отвечают.

**Команда (из корня репозитория, после `source docs/demo/env.sh`):**
```bash
source docs/demo/00-health/run.sh
```

- **GET /health** — HTTP 200, тело: `{"status":"ok","timestamp":"<ISO>"}`. Процесс жив (B9-2).
- **GET /ready** — HTTP 200, тело: `{"status":"ready","checks":{"database":true,"clickhouse":true,"uptime":<number>},"timestamp":"<ISO>"}`. БД доступна, сервис готов (B9-1).
- **GET /api/docs** — HTTP 200. Swagger UI открывается.
- **GET /metrics** — HTTP 200, тело начинается с `# HELP` / `# TYPE` (Prometheus-формат).

### 01. Users & Teams

**Что делает:** создание пользователей и ролей, команды с апруверами, получение токенов для демо.

**Команда (из корня репозитория, после `source docs/demo/env.sh`):**
```bash
source docs/demo/01-users-and-teams/run.sh
```

- **POST /api/auth/login** (admin) — HTTP 201, тело содержит `accessToken` (JWT), `telegramToken`, `user` с полями `email`, `role`, `id`.
- **POST /api/users** (admin) — HTTP 201, тело: созданный пользователь с `id`, `email`, `name`, `role`, без `password`/`passwordHash`.
- **POST /api/teams** — HTTP 201, тело: команда с `id`, `name`, `approverIds`, `minApprovals`, `memberIds`.
- **PATCH /api/users/:id/team** — HTTP 200, у пользователя появляется `teamId`.
- **GET /api/users** (admin) — HTTP 200, массив пользователей (минимум admin + experimenter + approver + viewer).
- Логин experimenter, approver, viewer — HTTP 201, в ответе `accessToken`.

### 02. Feature Flags

**Что делает:** создание флагов, проверка decide без эксперимента (возврат default).

**Команда (из корня репозитория, после `source docs/demo/env.sh`):**
```bash
source docs/demo/02-feature-flags/run.sh
```

- **POST /api/flags** — HTTP 201, флаг с `key`, `type`, `defaultValue`, `status: "active"`.
- **POST /api/decide** для флага без активного эксперимента — HTTP 200/201, `value` = default, `source: "default"`, есть `decisionId` (B2-1).

### 03. Experiment Lifecycle

**Что делает:** полный цикл эксперимента — draft → review → approve → start → pause → resume, проверка прав и changelog.

**Команда (из корня репозитория, после `source docs/demo/env.sh`):**
```bash
source docs/demo/03-experiment-lifecycle/run.sh
```

- **POST /api/experiments** — HTTP 201, эксперимент в статусе `draft`.
- **POST .../request-review** — HTTP 200, статус `review` (B3-1).
- **POST .../approve** (approver) — HTTP 200, статус `approved` (B3-2).
- **POST .../start** до approve — HTTP 400, блокировка (B3-3).
- **POST .../approve** (experimenter) — HTTP 403 (B3-5).
- **POST .../start** — HTTP 200, статус `running`, есть `startedAt`.
- **POST .../pause** — HTTP 200, статус `paused`.
- **POST .../resume** — HTTP 200, статус `running`.
- Запрещённые переходы — HTTP 400, статус не меняется (B3-4).

### 04. Decisions

**Что делает:** выдача вариантов по эксперименту, детерминизм, таргетинг и распределение по весам 50/50.

**Команда (из корня репозитория, после `source docs/demo/env.sh`):**
```bash
source docs/demo/04-decisions/run.sh
```

- Для субъекта в эксперименте — `value` = вариант (green/red), `source: "experiment"`, `experimentId`, `variantId` (B2-3).
- Повторный запрос того же субъекта — тот же `value` и `decisionId` (B2-4, stickiness).
- Субъект вне таргетинга — `value` = default, `source: "default"` (B2-2).
- Распределение по весам — при 100 субъектах доля вариантов близка к 50/50 (B2-5).

### 05. Events & Attribution

**Что делает:** батч событий (impression, click, purchase), валидация типов и полей, дедуп, атрибуция click→impression.

**Команда (из корня репозитория, после `source docs/demo/env.sh`):**
```bash
source docs/demo/05-events/run.sh
```

- **POST /api/events/batch** с валидными событиями — HTTP 201, счётчики `accepted`, `rejected`, `duplicates`; событие содержит `decisionId` (B4-4).
- Событие с неизвестным типом — в `rejected` (B4-1).
- Событие без обязательных полей — в `rejected` (B4-2).
- Повторная отправка того же `eventId` — учёт в `duplicates` (B4-3).
- Конверсия (click) без impression — событие сохраняется, но при расчёте отчёта отфильтровывается read-time атрибуцией (B4-5).

### 06. Reports

**Что делает:** отчёт по периоду и вариантам, dataQuality, сегментация (segmentBy), экспорт CSV, complete с победителем.

**Команда (из корня репозитория, после `source docs/demo/env.sh`):**
```bash
source docs/demo/06-reports/run.sh
```

- **GET /api/experiments/:id/report?from=...&to=...** — HTTP 200, отчёт по вариантам, метрики в разрезе вариантов, окно from–to (B6-1, B6-2, B6-3).
- В ответе есть **dataQuality** (Part 8): totalEvents, attributedEvents, unattributedEvents, attributionRate, trafficBalance по вариантам (ожидаемый/фактический %, отклонение).
- **GET .../report?from=...&to=...&segmentBy=country** — в ответе **segments**: разбивка по значениям свойства (напр. RU, KZ), если в 05 отправляли события с properties.country.
- **GET .../report/export?from=...&to=...** — HTTP 200, Content-Type: text/csv; в начале — Experiment, Hypothesis, Period; затем таблица по вариантам.
- Отчёт за пустой период — метрики = 0 (B6-1, подтверждение фильтра).
- **POST .../complete** с `decision`, `comment`, `winnerVariantId` — HTTP 200 (B6-4, B6-5).
- **GET /api/experiments/:id** — `completionDecision`, `completionComment`, `winnerVariantId` сохранены.

### 07. Guardrails

**Что делает:** эксперимент с порогом error_rate; после превышения порога cron переводит в paused, в changelog — причина.

**Команда (из корня репозитория, после `source docs/demo/env.sh`):**
```bash
source docs/demo/07-guardrails/run.sh
```

- Эксперимент с метрикой `error_rate`, `isGuardrail: true`, `threshold: 5`, `action: "pause"` (B5-1, B5-2).
- Отправка событий с error_rate >> 5%. После cron-цикла (~1 мин) эксперимент переходит в `paused` (B5-3, B5-4).
- **GET .../changelog** — запись `paused` с причиной `Guardrail triggered: error_rate = ... > 5` (B5-5).

### 08. User Protection

**Что делает:** ограничение участия (maxConcurrentExperiments=1) — субъект в эксперименте по одному флагу получает default по другому.

**Команда (из корня репозитория, после `source docs/demo/env.sh`):**
```bash
source docs/demo/08-user-protection/run.sh
```

- `maxConcurrentExperiments: 1` — субъект, уже участвующий в эксперименте, получает `default` для второго (B5-6).
- Новый субъект без истории — попадает в эксперимент нормально.
- Настройки возвращаются к дефолту после теста.

### 09. Negative

**Что делает:** проверка 401/403/400 и rejected-событий — без токена, неверная роль, запрещённые переходы, невалидные события.

**Команда (из корня репозитория, после `source docs/demo/env.sh`):**
```bash
source docs/demo/09-negative/run.sh
```

- Запрос без JWT / с неверным токеном — HTTP 401.
- Viewer создаёт эксперимент — HTTP 403.
- Experimenter пытается approve — HTTP 403.
- Start из draft / approve из draft — HTTP 400 (B3-4).
- Невалидный тип события — rejected (B4-1).
- Purchase без amount/currency — rejected (B4-2).

### 10. Observability

**Что делает:** метрики Prometheus, формат логов, индексы БД, успешный lint и format.

**Команда (из корня репозитория, после `source docs/demo/env.sh`):**
```bash
source docs/demo/10-observability/run.sh
```

- `/metrics` — Prometheus-метрики: счётчики запросов, ошибок, продуктовые метрики (B9-3).
- Логи — JSON-строки с полями `level`, `time`, `context`, `msg` (B9-4).
- Индексы: MongoDB compound indexes + ClickHouse bloom_filter/partitioning (B9-6, B9-7).
- `npm run lint`, `npm run format` — выполняются без ошибок (B10-1, B10-2).

### 11. Notifications

**Что делает:** привязка Telegram по токену, триггеры уведомлений (created, review_requested, approved), доставка в ЛС и чат команды.

**Команда (из корня репозитория, после `source docs/demo/env.sh`):**
```bash
source docs/demo/11-notifications/run.sh
```

Уведомления — не отдельный микросервис: тот же бэкенд при событии (создание эксперимента, review, approve, guardrail и т.д.) вызывает NotificationsService, который рассылает через TelegramService и EmailService. Отдельного процесса «бота» нет. Входящие сообщения от пользователей в Telegram принимаются по вебхуку: endpoint `POST /telegram/webhook`; Telegram сам POST'ит на него, когда пользователь пишет боту `/start <token>`. Поллинга нет.

**Каналы доставки:**

- **Telegram ЛС** — если у пользователя привязан chat_id (`telegram.enabled = true && telegram.chatId` задан).
- **Email ЛС** — если включены email-уведомления (`email.enabled = true`); адрес берётся из `email.address`, иначе из основного email учётной записи.
- Оба канала работают **одновременно**, не как выбор: если настроены оба — придёт и в Telegram, и на почту.
- **Telegram-чат команды** — одно сообщение на событие в Telegram-группу/канал команды (если задан `notificationChannelId`).

**Ожидаемые результаты демо 11:**

- При логине в ответе есть `telegramToken` для привязки Telegram.
- `POST /telegram/webhook` с телом `{ "message": { "from": { "id": CHAT_ID }, "text": "/start <token>" } }` — привязка chat_id к пользователю.
- При создании эксперимента (шаг 4) — триггер `experiment.created`: уведомления админам и владельцу в Telegram (если привязан) и/или на почту (если включена); при заданном канале команды — одно сообщение в Telegram-чат.
- При request-review (шаг 5) — триггер `experiment.review_requested`: получают admin, owner, approvers команды + чат команды.
- При approve (шаг 6) — триггер `experiment.approved`: admin, owner + чат команды.
- Поддерживаемые триггеры: 15 типов (lifecycle, guardrails, data quality, reminders).

### 12. Learnings Library

**Что делает:** создаёт флаг `learning_demo` и три эксперимента с разными исходами (rollout_winner, rollback, no_effect). Гипотеза и теги задаются **при создании** эксперимента (POST /api/experiments); при complete передаются только decision, comment, notes и при необходимости reportUrl — hypothesis и tags подставляются в learning из эксперимента. После выполнения три записи в Learnings Library; проверка в HTML-интерфейсе.

**Зависимости:** сценарии 01 (Users & Teams) и 02 (Feature Flags). Запуск из корня после `source docs/demo/env.sh`.

**Команда:**
```bash
source docs/demo/12-learnings-library/run.sh
```

**Ожидаемые результаты:**

- Флаг `learning_demo` создан. Три эксперимента созданы с полями hypothesis и tags, доведены до running и завершены (complete без hypothesis/tags в теле).
- В learning у каждого эксперимента гипотеза, теги и заметки совпадают с заданными при создании. Проверка в UI: открыть `http://localhost:3000/api/learnings/ui`, вставить JWT, нажать «Поиск» — в таблице три learning; клик по строке показывает детали (гипотеза, заметки, ссылки). Поиск по подстроке, кнопка «Похожие эксперименты».

## Сквозной happy-path (B1-5)

Сценарии 00–06 выполненные последовательно образуют сквозной путь:

```
запуск → создание юзеров → создание флага → создание эксперимента →
ревью и approve → запуск → получение варианта → отправка события → отчёт
```
