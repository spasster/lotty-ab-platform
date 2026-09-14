# A/B Platform

Внутренняя платформа для A/B тестирования: управление feature flags, запуск экспериментов, выдача вариантов пользователям, сбор событий и построение отчётов. Продукт запрашивает «что показать» и шлёт «что произошло» — платформа считает метрики, строит отчёты и при деградации может автоматически останавливать эксперименты.

---

## Используемые технологии

| Технология | Назначение |
|------------|------------|
| **Docker / Docker Compose** | Развёртывание: все сервисы (backend, MongoDB, Redis, ClickHouse, Prometheus, Grafana, Mongo Express) поднимаются одной командой из `docker-compose.yml` в корне репозитория. |
| **MongoDB** | Основная БД: пользователи, команды, флаги, эксперименты, варианты, метрики экспериментов, решения (decisions), настройки системы, каталоги событий и метрик, learnings. Документно-ориентированная модель, индексы по ключевым полям для горячих путей. |
| **ClickHouse** | Хранение событий (показы, клики, конверсии, ошибки): потоковая запись, колоночное хранение, партиционирование по месяцу. Используется для отчётов, guardrails и аналитики по большим объёмам. |
| **Redis** | Две роли: (1) **очереди Bull** — фоновые задачи (уведомления в Telegram/Email); (2) **кеш ответов decide** — при включённом кеше (DECIDE_CACHE_TTL_SECONDS > 0) ответы по (subjectId, flagKey, attributes) кешируются на заданное время, снижая нагрузку на MongoDB. |
| **Prometheus** | Сбор метрик с бэкенда (эндпоинт `/metrics`): счётчики решений, событий, срабатываний защиты пользователя, длительность decide. Конфиг скрейпа — в `ab-service/infra/prometheus/`. |
| **Grafana** | Дашборды по метрикам Prometheus: активные эксперименты, решения, события, качество данных, здоровье системы. Дашборды - из `ab-service/infra/grafana/`. Логин/пароль по умолчанию: `admin` / `admin`. |
| **Telegram / Email** | Уведомления: алерты guardrails, смены статусов экспериментов (создание, ревью, одобрение, пауза, завершение). Отправка **асинхронно через очередь Bull/Redis**; API и cron не ждут доставки. Оба канала могут работать одновременно. |

**Бэкенд:** NestJS (модули: auth, users, teams, flags, experiments, decisions, events, reports, guardrails, health, metrics, notifications, learnings, system и др.). Аутентификация — JWT. Логи — структурированные JSON (Pino). Документация API — **Swagger UI** (генерируется из декораторов).

---

## Файлы в этой папке

| Файл / папка | Описание |
|--------------|----------|
| **[runbook.md](runbook.md)** | Инструкция по запуску: требования (Docker, Node), настройка `.env`, команды `docker compose up`, проверка health/ready, адреса сервисов, просмотр логов, остановка. Отдельно — нагрузочные тесты (k6) и опциональная переменная DECIDE_CACHE_TTL_SECONDS. |
| **[architecture-c4.md](architecture-c4.md)** | C4-диаграммы: **Level 1 (Context)** — внешние акторы и система A/B Platform; **Level 2 (Container)** — Backend, MongoDB, Redis, ClickHouse, Prometheus, Grafana и связи между ними; **Level 3 (Component)** — компоненты бэкенда по критичному пути decide → event → report/guardrail (DecisionsService, EventsService, ReportsService, GuardrailsService, уведомления, кеш decide в Redis). |
| **[db_architecture.pdf](db_architecture.pdf)** | Описание архитектуры данных: схемы коллекций MongoDB и таблиц ClickHouse, связи между сущностями, назначение основных полей. Используется для ориентирования в модели данных при доработках. |
| **[compliance-matrix.md](compliance-matrix.md)** | Карта фич: где в коде реализовано и как проверить.
| **demo/** | Пошаговые демо-сценарии (скрипты `run.sh`): 00 health, 01 users/teams, 02 flags, 03 lifecycle, 04 decisions, 05 events, 06 reports, 07 guardrails, 08 user protection, 09 negative, 10 observability, 11 notifications, 12 learnings library. Порядок запуска и ожидаемые результаты — в [demo/README.md](demo/README.md). |
| **В этом документе: раздел «Тесты»** | Перечень тестовых наборов, команды запуска, покрытие (line/branch), ограничения. |

## Тесты

**Перечень тестовых наборов**, **команды запуска**, **покрытие (line/branch)** и **ограничения**.

### Перечень тестовых наборов

Все тесты бэкенда в `ab-service/`. Unit- и интеграционные тесты (Jest) с моками MongoDB, ClickHouse, Redis.

| Категория | Файлы |
|-----------|--------|
| Корень | `src/app.controller.spec.ts` |
| Auth | `src/modules/auth/auth.service.spec.ts` |
| Users | `src/modules/users/users.service.spec.ts` |
| Teams | `src/modules/teams/teams.service.spec.ts` |
| Flags | `src/modules/flags/flags.service.spec.ts`, `flags.controller.spec.ts` |
| Experiments | `src/modules/experiments/experiments.service.spec.ts`, `experiments.lifecycle.spec.ts` |
| Decisions | `src/modules/decisions/decisions.service.spec.ts`, `decisions/utils/hashing.util.spec.ts`, `subject-protection.service.spec.ts` |
| Events | `src/modules/events/events.service.spec.ts` |
| ClickHouse | `src/modules/clickhouse/clickhouse.service.spec.ts` |
| Reports | `src/modules/reports/reports.service.spec.ts`, `reports.controller.spec.ts` |
| Guardrails | `src/modules/guardrails/guardrails.service.spec.ts` |
| Notifications | `src/modules/notifications/notifications.service.spec.ts`, `notifications.processor.spec.ts` |
| Learnings | `src/modules/learnings/learnings.service.spec.ts` |
| Monitoring | `src/modules/monitoring/data-quality.service.spec.ts` |
| Health | `src/modules/health/health.controller.spec.ts` |
| Targeting DSL | `src/modules/targeting-dsl/__tests__/*.spec.ts` (targeting-dsl, tokenizer, parser, evaluator) |

**E2E:** `test/critical-path.e2e-spec.ts` — login → флаг → эксперимент → decide → events/batch → report; `test/app.e2e-spec.ts` — базовая проверка приложения.

### Команды запуска

Из каталога **`ab-service/`**:

| Команда | Назначение |
|---------|-------------|
| `npm run test` | Все unit/integration тесты. |
| `npm run test:cov` | Те же тесты с отчётом покрытия (line/branch), артефакты в `coverage/`. |
| `npm run test:e2e` | E2E; требуются MongoDB и ClickHouse. |

### Покрытие тестами

Jest (Istanbul): line и branch coverage. Команда: `cd ab-service && npm run test:cov`. Критичный путь decide → event → report покрыт unit-тестами и E2E `critical-path.e2e-spec.ts`.

### Ограничения

- E2E требуют запущенные MongoDB и ClickHouse.
- Нагрузочные тесты (k6 в `load/`) не входят в Jest и не учитываются в покрытии.
- В unit-тестах модели MongoDB — plain-объекты с заглушками; полное поведение Mongoose не воспроизводится.

## После запуска

После `docker compose up -d --build` из корня репозитория:

| Сервис | Ссылка | Примечание |
|--------|--------|------------|
| **API** | http://localhost:3000 | Бэкенд (NestJS). |
| **Swagger UI** | http://localhost:3000/api/docs | Документация и проверка API. |
| **Learning Library (UI)** | http://localhost:3000/api/learnings/ui | HTML-интерфейс библиотеки learnings: таблица, поиск по подстроке, детали по клику, «Похожие эксперименты». В интерфейсе нужно вставить JWT (получить через `POST /api/auth/login`) для запросов к API. |
| **Grafana** | http://localhost:3001 | Логин: `admin`, пароль: `admin`. Дашборды по метрикам. |
| **Mongo Express** | http://localhost:8081 | Веб-интерфейс к MongoDB. Логин: `admin`, пароль: `admin`. |

## Основные эндпоинты

### Аутентификация (Auth)
- `POST /api/auth/login` — вход (получение JWT токена)

### Пользователи (Users)
- `GET /api/users/me` — текущий пользователь
- `PATCH /api/users/me/notification-settings` — свои настройки уведомлений
- `GET /api/users/me/telegram-token` — токен для привязки Telegram
- `GET /api/users`, `POST /api/users` — список и создание (Admin)
- `PATCH /api/users/:id/role`, `PATCH /api/users/:id/status`, `PATCH /api/users/:id/team`, `PATCH /api/users/:id/notification-settings` — управление (Admin)

### Команды (Teams)
- `POST /api/teams`, `GET /api/teams`, `GET /api/teams/:id`, `PATCH /api/teams/:id`
- `POST /api/teams/:id/members`, `DELETE /api/teams/:id/members/:userId` — добавление/удаление участников и апруверов (роль задаётся у пользователя)

### Эксперименты (Experiments)
- `POST /api/experiments` — создать
- `GET /api/experiments/:id`, `PATCH /api/experiments/:id` — детали и обновление (только в draft)
- `POST .../request-review`, `POST .../approve`, `POST .../reject`, `POST .../request-rework`
- `POST .../start`, `POST .../pause`, `POST .../resume`, `POST .../complete`, `POST .../archive`, `POST .../revise` (rejected → draft)
- `GET .../changelog` — история изменений эксперимента (действия, комментарии, срабатывания guardrails)
- `GET .../reviews` — история ревью (кто одобрил/отклонил/запросил доработки, комментарии)
- `GET .../variants` — список вариантов эксперимента (name, value, weight, isControl)
- `PATCH .../traffic` — изменить долю трафика (trafficAllocation 0–100%, только в draft)
- `GET .../versions` — список версий конфигурации эксперимента (снимки при старте и изменениях)
- `GET .../versions/:version` — снимок конфигурации на указанную версию
- `GET .../report?from=...&to=...&segmentBy=...`, `GET .../report/export?from=...&to=...` — отчёт и экспорт CSV
- `GET .../learning`, `PATCH .../learning`, `GET .../similar?limit=5`
- `GET /api/learnings` — список learnings (поиск и фильтры), `GET /api/learnings/ui` — HTML-страница библиотеки

### Feature Flags (Flags)
- `POST /api/flags`, `GET /api/flags`, `GET /api/flags/:key`
- `PATCH /api/flags/:key/default-value`, `PATCH .../recommended-metrics`

### Decision API
- `POST /api/decide` — получить значение флагов для субъекта (вариант или default)

### События (Events)
- `POST /api/events/batch` — отправить батч событий (пишутся в ClickHouse)

### Типы событий (Event types)
- `POST /api/event-types`, `GET /api/event-types`, `GET /api/event-types/:key`, `PATCH /api/event-types/:key`, `POST /api/event-types/:key/archive` — каталог типов событий (Admin)

### Метрики (Metrics)
- `POST /api/metrics`, `GET /api/metrics`, `GET /api/metrics/core`, `GET /api/metrics/guardrails`, `GET /api/metrics/by-category/:category`, `GET /api/metrics/presets`, `GET /api/metrics/presets/:key` — каталог метрик и пресеты

### Система (System)
- `GET /api/system/settings/user-protection`, `PATCH /api/system/settings/user-protection` — настройки защиты пользователя (лимит экспериментов, cooldown). Admin.

### Таргетинг (Targeting)
- `POST /api/targeting/validate` — проверка выражения таргетинга (тело: `{ "expression": "..." }`)

### Health
- `GET /health` — liveness
- `GET /ready` — readiness

### Демо-данные

- `POST /api/demo/seed` — заполнить БД демо-данными: 3 пользователя (*@demo.com), 1 команда, 2 feature-флага, **2 running-эксперимента** с полным набором решений и событий для Grafana (Exp 1: «Button Color Test», 400 решений, CTR 60→75 %; Exp 2: «Checkout Flow Test», 300 решений, CTR 55→70 %, ARPU $49→$70). Если данные уже есть — 409. После сида GaugeCollectorService соберёт per-experiment метрики в течение 30 сек: дашборд **Experiment Insights** в Grafana (http://localhost:3001) сразу покажет все данные без дополнительных нагрузочных тестов.
- `POST /api/demo/clear` — удалить все демо-данные (пользователи *@demo.com, флаги demo_*, эксперименты "Demo: *", решения и события с префиксом demo-).

## Аутентификация

1. Войти: `POST /api/auth/login` с `email` и `password`.
2. Подставлять токен в заголовок: `Authorization: Bearer <access_token>`.

### Мой подход

В бигтехе обычно используют корпоративный вход: **LDAP** — это отдельный сервис (каталог пользователей), куда HR/админ добавляет нового сотрудника, заводит ему учётку и выдаёт логин/пароль; По этой логике я решил сделал авторизацию «внутри» платформы: пользователей заводит **админ**, пароли хранятся в MongoDB в виде хеша (bcrypt), вход по email + пароль, выдача **JWT**; дальше все запросы идут с этим токеном. Роли (admin, approver, experimenter, viewer) задаёт тот же админ при создании/редактировании пользователя.

## Роли

- **Admin** — полный доступ, управление пользователями и командами.
- **Experimenter** — создание и ведение экспериментов, отправка на ревью.
- **Approver** — одобрение/отклонение/запрос доработок экспериментов своей команды.
- **Viewer** — только чтение.

## Логика ревью

Логику ревью и решил завязать на командах: ввёл сущность **Team** с апруверами и порогом одобрений. Эксперименты создателя из команды ревьюят апруверы этой команды (плюс админ в любой момент). Если Experimenter без команды — ревьюит только админ. Ниже пояснение:

### Когда есть команда

- **Admin** создаёт команду: указывает список **approverIds** (пользователи с ролью approver или admin) и **minApprovals** — сколько одобрений нужно для перехода в «одобрен».
- **Experimenter** назначается в команду (memberIds); у него в профиле появляется **teamId**.
- При создании эксперимента владелец берётся из текущего пользователя; у эксперимента сохраняется **teamId** этой команды (если у экспериментера есть команда).
- Отправить на ревью может владелец эксперимента. Одобрить, отклонить или отправить на доработку могут только те, кто в **approverIds** этой команды, либо **admin** (вне зависимости от списка).
- Как только число уникальных одобрений ≥ **minApprovals**, эксперимент переходит в статус **approved**. После этого его можно **запустить** (start).

### Когда команды нет

- Если Experimenter **не привязан ни к какой команде** (teamId пользователя пустой), у созданного им эксперимента **teamId = null**.
- В этом случае **одобрить, отклонить и отправить на доработку может только admin**. Пользователи с ролью approver получат 400 с сообщением «Only admin can approve/reject/request rework experiments without team».

Таким образом, без команд ревью по сути ведёт только админ; с командами ревью делегируется апруверам команды с порогом minApprovals.

## Основной функционал

Ниже — как устроены флаги, эксперименты, decide, события, отчёты и guardrails: сущности, логика и ограничения.

### 0. Доступ, роли и ревью

Роли хранятся в модели User в MongoDB (поле `role`: admin, approver, experimenter, viewer). Проверка прав делается через NestJS guards: JwtAuthGuard для аутентификации и RolesGuard для проверки роли; на контроллерах методы помечены декораторами `@Roles('admin')` и т.д. Admin управляет пользователями (создание, смена роли, статуса, привязка к команде) через API пользователей и команд.

Аппрувер-группы реализованы сущностью **Team** (MongoDB): у команды есть `approverIds` (массив ObjectId пользователей, которые могут одобрять эксперименты этой команды) и `minApprovals` — минимальное число одобрений для перехода эксперимента в статус «одобрен». Experimenter привязывается к команде через `memberIds`; у пользователя сохраняется `teamId`. При создании эксперимента в него записывается `teamId` владельца (если у того есть команда). Кто может одобрять: только пользователи из `approverIds` этой команды или admin (вне зависимости от списка).

Fallback без команды: если у Experimenter нет `teamId`, у созданного им эксперимента `teamId = null`. В этом случае одобрить, отклонить или запросить доработку может **только admin**; пользователи с ролью approver получают 400. Порог одобрений при этом «одно одобрение от админа» — достаточно одного approve от admin.

История ревью хранится в коллекции **experiment_reviews** (модель ExperimentReview): experimentId, userId, action (approved / rejected / request_rework), comment, createdAt. Получить можно через `GET /api/experiments/:id/reviews`.

### 1. Feature Flags

Флаги хранятся в MongoDB (модель Feature Flag, коллекция по умолчанию от Mongoose). Поля: `key` (уникальный), `type` (string | number | bool), `defaultValue`. API: `POST /api/flags` — создание (ключ, тип, значение по умолчанию), `GET /api/flags` и `GET /api/flags/:key` — просмотр, `PATCH /api/flags/:key/default-value` — обновление только значения по умолчанию. Ключ и тип после создания менять нельзя: это сохраняет контракт с продуктом и не ломает уже запущенные эксперименты, которые ссылаются на этот флаг.

Правила выдачи значения флага для пользователя реализованы в **DecisionsService**. Для каждого запрошенного флага: если нет **запущенного** эксперимента (status = running) на этом флаге — возвращается default (в т.ч. если эксперимент есть, но в статусе «на паузе» — paused не выдаёт значение как эксперимент); если эксперимент запущен, но не применился к пользователю (не прошёл таргетинг или не попал в долю трафика, или сработала защита пользователя) — снова default; если применился — возвращается значение выбранного варианта. Логика по шагам описана в разделе 3.

### 2. Experiments

Сущности: **Experiment** (flagKey, status, currentVersion, trafficAllocation, targetingExpression, ownerId, teamId, priority, rolledBack и др.), **ExperimentVariant** (experimentId, name, value, weight, isControl), **ExperimentMetric** (experimentId, metricKey, isPrimary, isGuardrail, threshold, windowMinutes, action). Варианты и метрики эксперимента хранятся в отдельных коллекциях по experimentId. Для метрик с **isGuardrail: true** при создании или редактировании эксперимента (в draft) задаётся **действие при срабатывании** — поле **action**: `pause` (поставить эксперимент на паузу) или `rollback` (откатить к контрольному варианту). Крон раз в минуту пересчитывает метрику за окно windowMinutes; при превышении threshold выполняется выбранное действие. Подробнее — раздел 6.

Валидации при создании и при обновлении в draft: ровно один вариант с isControl: true; сумма весов по вариантам должна равняться trafficAllocation. Если в DTO передан targetingExpression, он валидируется через **TargetingDslService.validate()**; при ошибке возвращается 400 с текстом ошибки парсера/валидатора.

Жизненный цикл: draft (редактируется) → request-review → in_review → approve (при достижении minApprovals) → approved → start → running. Из running можно pause → paused, из paused — resume → running. complete переводит в completed с указанием decision: rollout_winner (обязателен winnerVariantId), rollback или no_effect, плюс обязательный comment. При завершении (complete) создаётся или обновляется запись в **библиотеке learnings** (раздел 9). archive доступен только из completed и переводит в archived. reject из in_review переводит в rejected; из rejected можно revise → draft. request-rework из in_review возвращает в draft.

Версионирование: при создании currentVersion = 1. При start и при ряде важных изменений вызывается saveSnapshot: в коллекцию **experiment_snapshots** пишется снимок эксперимента (experimentId, version, snapshot — Mixed с полями эксперимента и вариантов). currentVersion инкрементируется при старте и при смене конфигурации в draft.

Заморозка после старта: в статусах running и paused нельзя менять параметры, влияющие на раздачу (варианты, веса, trafficAllocation, targetingExpression). В ExperimentsService.update() при статусе не draft возвращается 400 с сообщением о том, что редактировать можно только черновик.

Единственность активного эксперимента на флаг: при вызове start проверяется, есть ли уже эксперимент в статусе running или paused с тем же flagKey (getActiveExperiments(flagKey)). Если есть — 409 Conflict.

Поле **rolledBack** у эксперимента выставляется автоматически при срабатывании guardrail с действием «откат к контрольному варианту» (раздел 6): эксперимент остаётся в статусе running, но в decide всем возвращается значение **контрольного** варианта (без записи нового enrollment).

Таргетинг задаётся строкой **targetingExpression** (DSL). Парсится и вычисляется в decide через TargetingDslService.evaluate(expression, attributes). Если атрибут отсутствует у субъекта, сравнение по нему даёт false (пользователь не проходит правило). В DSL поддерживаются типы: string, number, bool, date(YYYY-MM-DD). Даты задаются в кавычках в формате "YYYY-MM-DD"; в эвалюаторе такие значения распознаются и сравниваются как тип date (корректно работают ==, !=, >, >=, <, <= и IN/NOT IN). Остальные типы: string, number, bool, массивы для IN/NOT IN.

Аудит: **experiment_changelogs** (ExperimentChangelog) — записи о действиях по эксперименту с комментарием и метаданными; **experiment_reviews** — история ревью; **guardrail_events** — история срабатываний guardrails. Доступ через GET .../changelog, GET .../reviews и отдельно по guardrail-событиям при необходимости.

### 3. Runtime Decide

Эндпоинт: `POST /api/decide`. Тело: subjectId, attributes (объект для таргетинга), flagKeys (массив ключей флагов). Ответ: для каждого флага — value, decisionId, source (default | experiment), при source=experiment — experimentId, variantId, variantName.

Порядок обработки для одного флага (в **DecisionsService**, `ab-service/src/modules/decisions/decisions.service.ts`): (1) Найти флаг по ключу; если нет — ошибка. (2) Получить эксперименты по flagKey, оставить только со статусом running. Если запущенных нет — вернуть default, decisionId генерируется. (3) Если включена защита пользователя: проверить cooldown (SubjectProtectionService.isOnCooldown) и квоту слотов (getAvailableSlots); при cooldown или 0 слотов — вернуть default. (4) Для эксперимента по флагу (на один флаг — один running): проверить таргетинг (TargetingDslService.evaluate); не прошёл — default. Проверить долю трафика — isInSegment(subjectId, experimentId, trafficAllocation); не в сегменте — default. Проверить isAlreadyEnrolled: если субъект уже записан — взять варианты, при rolledBack вернуть контрольный вариант (без новой записи), иначе assignVariant и вернуть вариант (stickiness); если не записан — эксперимент попадает в список применимых. (5) Если применимых нет — default. (6) selectTopExperiments (по приоритету, в пределах слотов), взять первый эксперимент. (7) Для выбранного: при rolledBack — вернуть контрольный вариант без записи; иначе assignVariant, создать Decision в MongoDB, recordEnrollment, вернуть value, decisionId, experimentId, variantId, variantName.

Детерминизм и stickiness: один и тот же subjectId при неизменной конфигурации всегда получает один и тот же вариант за счёт хеша от (subjectId, experimentId). Хеш считается в **`ab-service/src/modules/decisions/utils/hashing.util.ts`** (hashSubjectForExperiment, isInSegment, assignVariant). Случайности нет.

Защита пользователя: настройки в системных настройках (UserProtectionConfig): maxConcurrentExperiments, cooldownTrigger (сколько завершённых экспериментов в окне запускают cooldown), cooldownDurationDays, cooldownWindowDays. SubjectProtectionService считает активные записи в decisions по субъекту с экспериментом в running/paused; при достижении лимита слотов или при активном cooldown новый эксперимент субъекту не выдаётся (получает default). Приоритезация при конкуренции экспериментов — по полю priority эксперимента, выбор ограниченного числа через selectTopExperiments.

### 4. Events

События пишутся в **ClickHouse**, а не в MongoDB. Причина: события — потоковые, большие объёмы, типичные запросы — агрегации по decision_id, по времени, по типу события. ClickHouse даёт колоночное хранение, эффективные запросы по диапазону дат и партиционирование по месяцу (toYYYYMM(timestamp)). Таблица events в движке ReplacingMergeTree(created_at) с ORDER BY (event_id): дедупликация по event_id на уровне движка при мердже. Индексы по decision_id и event_type ускоряют выборки для отчётов и guardrails.

Каждое событие обязательно содержит **decision_id**: без него нельзя привязать событие к эксперименту и варианту. Продукт передаёт decision_id из ответа decide.

Каталог типов событий хранится в MongoDB (**EventType**): key, name, description, requiredFields (массив имён полей), requiresExposure (bool), status (active/archived). API: создание и редактирование типов (админ). При инициализации приложения выполняется сидирование базовых типов (impression, click, purchase, error и др.) с заданными requiredFields и requiresExposure (например, click и purchase — requiresExposure: true). Валидация входящего батча: тип события должен существовать в каталоге и быть active; проверяются обязательные поля (requiredFields) в properties; при нарушении событие отклоняется, в ответе rejected и errors с eventId и причиной.

Дедупликация по **eventId**: перед вставкой батча в ClickHouse по списку eventId из батча выполняется запрос findEventIds; уже существующие eventId считаются дубликатами, не вставляются повторно, в счётчике duplicates. В ответе батча: accepted, duplicates, rejected, errors[].

Атрибуция «требует экспозиции»: у типа события в каталоге флаг **requiresExposure**. В отчёте (ReportsService) при расчёте метрик сначала загружаются все события из ClickHouse по списку decision_id в заданном периоде. Затем применяется **read-time атрибуция** (applyReadTimeAttribution): загружается множество ключей типов с requiresExposure=true (getExposureRequiringTypes()). Событие учитывается в метриках только если либо тип не требует экспозиции, либо по тому же decision_id есть событие типа impression с timestamp не позже timestamp данного события. Таким образом, конверсия или клик без предшествующей (или одновременной) экспозиции по тому же решению в отчёт не попадают.

События могут приходить не по порядку (например, клик прилетел раньше экспозиции из-за ретраев). Атрибуция решает это за счёт сравнения timestamp: конверсия учитывается, если есть impression с тем же decision_id и с timestamp ≤ timestamp конверсии.

Ответ батча: accepted (принято и записано), duplicates (уже были), rejected (не прошли валидацию), errors — массив { eventId, reason } по каждому отклонённому.

### 5. Reports

Эндпоинт: `GET /api/experiments/:id/report?from=&to=` (опционально `&segmentBy=...`). Логика в **ReportsService** (`ab-service/src/modules/reports/reports.service.ts`). Параметры from и to задают период: окно **[from, to)** — начало включительно, конец не включительно; решения и события отбираются в этом диапазоне (createdAt решений, timestamp событий). При указании **segmentBy** (ключ из properties события: country, app_version, platform и т.д.) в ответе появляется объект **segments** — метрики по вариантам в разрезе по значениям этого ключа.

Источники данных: (1) Решения (Decision) по experimentId и source=experiment с createdAt в периоде [from, to). (2) События из ClickHouse по этим decisionId в том же периоде (queryEvents, timestamp в [from, to)). (3) К отобранным событиям применяется applyReadTimeAttribution (учёт requiresExposure и наличия impression по decision_id). Дальше расчёт метрик идёт по отфильтрованному списку событий. В ответ входит блок **dataQuality** (полнота атрибуции, перекос трафика по вариантам). Экспорт в CSV: **GET .../report/export** с теми же параметрами (from, to, segmentBy).

Разрез по вариантам: для каждого варианта эксперимента отбираются decisionId, у которых variantId совпадает с данным вариантом. События фильтруются по этим decisionId. Для каждого варианта по своим событиям считаются все метрики (и базовые из каталога, и привязанные к эксперименту через experiment_metrics).

Метрики задаются в каталоге **Metric** (MongoDB): key, numeratorEvent, denominatorEvent (опционально), aggregation (count, rate, sum, avg, percentile), calculationConfig (поле для sum/avg/percentile, percentile для перцентиля). В отчёте используются метрики из конфига эксперимента (experiment_metrics по metricKey) плюс базовые (getCoreMetrics). Расчёт: count — число событий типа numeratorEvent; rate — число numeratorEvent / число denominatorEvent; sum/avg — по полю в properties (например value или duration); percentile — сортировка значений по полю, выбор перцентиля (например p95). Условия атрибуции (требование экспозиции) уже учтены на этапе applyReadTimeAttribution.

Исход завершения эксперимента фиксируется в complete(): в теле запроса передаются decision (rollout_winner | rollback | no_effect), comment (обязателен), winnerVariantId (обязателен при rollout_winner). В changelog пишется запись о завершении с решением и комментарием. В отчёте «динамика метрик в выбранном диапазоне времени» в смысле временных срезов (например, по дням) не отдаётся: отчёт возвращает один агрегат по вариантам за весь период from–to.

### 6. Guardrails

Логика в **GuardrailsService** (`ab-service/src/modules/guardrails/guardrails.service.ts`). Guardrail-правила задаются в метриках эксперимента: у ExperimentMetric выставляются isGuardrail: true, а также threshold, windowMinutes и action (pause | rollback). Метрика идентифицируется по metricKey (ссылка на каталог метрик).

Проверка выполняется в **GuardrailsService** по крону каждую минуту (@Cron(CronExpression.EVERY_MINUTE)). Для каждого эксперимента в статусе running загружаются метрики с isGuardrail=true. Для каждой guardrail-метрики считается значение метрики за последние windowMinutes (окно windowStart…windowEnd) по данным этого эксперимента: решения и события из ClickHouse, затем атрибуция и расчёт по тем же правилам, что и в отчёте. Если полученное значение больше threshold, guardrail считается сработавшим.

Действия: при action=**pause** вызывается experimentsService.pause(id, reason) — эксперимент переводится в paused. При action=**rollback** вызывается experimentsService.rollbackToControl(id, reason): у эксперимента выставляется флаг rolledBack, в changelog пишется запись. В decide при rolledBack эксперимент по-прежнему считается активным, но всем возвращается значение **контрольного** варианта этого эксперимента (без записи нового enrollment). То есть эксперимент формально остаётся running, но раздача идёт только в control.

Фиксация срабатывания: в коллекцию **guardrail_events** (GuardrailEvent) пишется запись: experimentId, metricKey, threshold, actualValue, windowMinutes, action, triggeredAt, windowStart, windowEnd. Отправляется уведомление (NotificationsService) с деталями, в том числе в Telegram при настроенном боте.

## Дополнительный функционал

### Уведомления (Telegram и Email)

Быстрая доставка важных событий (алерты guardrails, смена статусов экспериментов, при необходимости — алерты по качеству данных) в Telegram и/или Email. Логика в **NotificationsService** (`ab-service/src/modules/notifications/notifications.service.ts`), доставка — **TelegramService**, **EmailService**; постановка в очередь — Bull (Redis), обработка — **NotificationsProcessor**. API и cron вызывают `NotificationsService.send()` и не ждут доставки.

**Триггеры:** срабатывание guardrail (GuardrailsService), смена статуса эксперимента (start, pause, complete и др. — ExperimentsService), алерты по качеству данных (DataQualityService при наличии).

**Настройки:** у команды — канал (notificationChannelType, notificationChannelId для Telegram); у пользователя — notification-settings (telegram/email), привязка Telegram через `GET /api/users/me/telegram-token`. Запись в коллекцию **notifications** для аудита; доставка в Telegram и/или SMTP при настроенных каналах.

**Ограничения:** доставка асинхронная (повторные попытки через Bull: attempts, backoff); шаблоны сообщений фиксированы; rate limit и дедуп на уровне очереди.

### Experiment Insights UI (визуализация репортов)

Назначение: дать команде быстро понять, что происходит с экспериментом (эффект, деградация, достаточность данных), ускорить принятие решений (rollout/rollback) и снизить риск выводов по «битым» данным.

**Реализация через Grafana** — дашборд «AB Platform - Experiment Insights» (`ab-service/infra/grafana/dashboards/experiment-insights.json`), доступен по адресу **http://localhost:3001** (логин: `admin`, пароль: `admin`).

**Как работает:** бэкенд экспортирует в Prometheus следующие per-experiment Gauge-метрики (сбор в **GaugeCollectorService**, `ab-service/src/modules/prometheus/gauge-collector.service.ts`, каждые 30 сек):
- `ab_experiment_decisions_per_variant{experimentId, variantId, variantName, flagKey}` — решений по каждому варианту
- `ab_experiment_events_per_type{experimentId, flagKey, event_type}` — событий по типу (impression, click, purchase, error…)
- `ab_experiment_attribution_rate{experimentId, flagKey}` — доля атрибутированных событий (0–1)
- `ab_experiment_traffic_skew{experimentId, variantId, flagKey}` — отклонение фактической доли трафика от ожидаемой (%)

**Панели дашборда Experiment Insights:**
- **Dropdown** — выбор эксперимента по experimentId (из label_values Prometheus)
- **Stat** — количество решений по контролю и трит. (фон: синий/зелёный)
- **Gauge** — Attribution Rate (%) с порогами (< 70 % красный, < 90 % жёлтый, ≥ 90 % зелёный)
- **Stat** — Max Traffic Skew (% отклонения трафика); жёлтый при > 3 %, красный при > 7 %
- **Bar gauge** — решений по вариантам (горизонтальные бары)
- **Bar gauge** — traffic skew по вариантам
- **Bar chart** — события по типу (impression / click / purchase / error…)
- **Time-series** — динамика количества решений по вариантам в реальном времени (Prometheus scrape, 30 сек)
- **Time-series** — Attribution Rate во времени
- **Table** — сводная таблица по всем запущенным экспериментам
- **Text panel** — инструкции по CSV-экспорту и шарингу постоянной ссылки

**Связанные дашборды Grafana:**
- **AB Platform - Data Quality** — глобальные метрики событий: доля rejected/duplicate/accepted, attribution rate, duration батча
- **AB Platform - Experiments** — активные эксперименты, решения по источнику, срабатывания guardrails
- **AB Platform - System Health** — HTTP latency, error rate, очереди уведомлений

**Report API** (дополнительно к Grafana — для детальных разрезов и архивных данных): `GET /api/experiments/:id/report?from=&to=&segmentBy=` — метрики по вариантам за любой исторический период [from, to), блок **dataQuality** (полнота атрибуции, перекос трафика по вариантам). `GET .../report/export` — CSV-экспорт с тем же набором параметров. Постоянная ссылка — URL с from/to/segmentBy или Grafana Share → Link. **ReportsService**: `ab-service/src/modules/reports/reports.service.ts`.

**Demo seed:** `POST /api/demo/seed` создаёт два running-эксперимента с богатыми данными (400 + 300 решений, ~2500 событий), равномерно распределёнными во времени. После сида GaugeCollectorService соберёт все метрики в течение 30 сек — Experiment Insights дашборд сразу покажет реальные цифры.

**Ограничения:** per-experiment time-series в Prometheus отражает только данные начиная с момента сбора метрик (не историю до сида); динамика метрик по дням/часам через API отчёта требует явного указания from/to.

### Learnings Library

Логика в **LearningsService** (`ab-service/src/modules/learnings/learnings.service.ts`). Библиотека выводов по завершённым экспериментам: структурированная запись (гипотеза, основная метрика, guardrails, результат, контекст, ссылки, заметки) и поиск/фильтрация.

**Что хранится:** коллекция **experiment_learnings** (1:1 с экспериментом): hypothesis, primaryMetricKey, guardrailsSummary (из метрик с isGuardrail), result (rollout_winner | rollback | no_effect), context (flagKey, tags, targetingSummary, platforms, countries), links (reportUrl, ticketUrl), notes, updatedAt/updatedBy. Поле experimentName денормализуется для поиска.

**Создание и заполнение:** все данные для learning задаются при создании или редактировании эксперимента (опциональные поля в POST /api/experiments и PATCH /api/experiments/:id): hypothesis, tags, targetingSummary, platforms, countries, notes, reportUrl, ticketUrl. Complete только завершает эксперимент (decision, comment, winnerVariantId) и не принимает поля learning; при вызове complete запись learning создаётся/обновляется через **LearningsService.createOrUpdateFromComplete** целиком из данных эксперимента и метрик. Редактирование learning после факта — через PATCH /api/experiments/:id/learning.

**Поиск и фильтры:** `GET /api/learnings` — поиск по подстроке (регистронезависимо) в названии эксперимента, гипотезе, заметках и тегах (query `search`); фильтры: flagKey, ownerId, result, primaryMetricKey, from/to (по updatedAt), platforms, countries.

**«Похожие эксперименты»:** `GET /api/experiments/:id/similar?limit=5` — другие learnings с тем же flagKey (высокий вес), пересечением по tags, той же primaryMetricKey и result; для каждого возвращается hadGuardrailTriggers (из guardrail_events), reportUrl. Скоринг упрощённый (флаг + теги + метрика + результат).

**Аудит:** при PATCH learning пишется запись в experiment_changelog (action: learning_updated). Политика «не закрывать без learning» опциональна: в системных настройках флаг **requireLearningBeforeComplete** (по умолчанию false); при true перед complete проверяется наличие заполненного learning (гипотеза или заметки).

**UI:** одна страница — `GET /api/learnings/ui` (без JWT на саму страницу). В интерфейсе: поле для JWT (sessionStorage), поиск по подстроке и фильтры, таблица learnings; клик по строке — блок «Детали» (гипотеза, заметки, guardrails, ссылки) и кнопка «Похожие эксперименты». Форма заполнения/редактирования learning в UI убрана; данные learning задаются при создании эксперимента. Запросы к API с страницы требуют JWT в заголовке.


