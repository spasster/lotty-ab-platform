# C4: архитектурные диаграммы

Пакет из трёх диаграмм (C4 Context, Container, Component) фиксирует границы системы, разбиение на основные сервисы/контейнеры и внутреннюю структуру бэкенда по критичному потоку: выдача варианта (decide) → приём событий (event) → отчёт и guardrail.

---

## C4 Level 1 — Context

Внешние акторы и системы, с которыми взаимодействует A/B Platform. Границы платформы — один блок.

```mermaid
flowchart LR
  Product["Product / Client app"]
  Experimenter["Experimenter"]
  Admin["Admin"]
  ABPlatform["A/B Platform"]
  Telegram["Telegram"]
  Email["Email / SMTP"]

  Product -->|"decide, events"| ABPlatform
  Experimenter -->|"experiments, reports"| ABPlatform
  Admin -->|"users, teams"| ABPlatform
  ABPlatform -->|"notifications"| Telegram
  ABPlatform -->|"notifications"| Email
```

---

## C4 Level 2 — Container

Основные контейнеры (сервисы) и их взаимодействия.

```mermaid
flowchart TB
  Backend["Backend (NestJS)"]
  MongoDB["MongoDB"]
  Redis["Redis"]
  ClickHouse["ClickHouse"]
  Prometheus["Prometheus"]
  Grafana["Grafana"]

  Backend <-->|"config, experiments, decisions, users"| MongoDB
  Backend <-->|"Bull queues (e.g. notifications), cache"| Redis
  Backend <-->|"events"| ClickHouse
  Prometheus -->|"scrape /metrics"| Backend
  Grafana -->|"dashboards"| Prometheus
```

---

## C4 Level 3 — Component (критичный путь decide → event → report/guardrail)

Компоненты внутри Backend по потоку: выдача варианта, приём событий, построение отчёта, проверка guardrail. Без детализации до классов.

```mermaid
flowchart TB
  subgraph backend [Backend]
    DecisionsService["DecisionsService"]
    EventsService["EventsService"]
    ReportsService["ReportsService"]
    GuardrailsService["GuardrailsService"]
    ExperimentsService["ExperimentsService"]
  end

  MongoDB["MongoDB"]
  ClickHouse["ClickHouse"]
  Redis["Redis"]
  Client["Product / Client"]

  Client -->|"POST /decide"| DecisionsService
  Client -->|"POST /events/batch"| EventsService

  DecisionsService -->|"read flags, experiments; write decision (enrollment)"| MongoDB
  DecisionsService -->|"decide cache get/set"| Redis
  EventsService -->|"write events"| ClickHouse

  ReportsService -->|"event type config (exposure)"| EventsService
  ReportsService -->|"read events"| ClickHouse
  ReportsService -->|"read experiment config"| MongoDB

  GuardrailsService -->|"get metric values"| ReportsService
  GuardrailsService -->|"pause experiment"| ExperimentsService
  GuardrailsService -->|"write guardrail event"| MongoDB
  ExperimentsService -->|"read/write experiment"| MongoDB

  subgraph notifications [Notifications]
    NotificationsService["NotificationsService"]
    NotificationsProcessor["NotificationsProcessor"]
  end

  ExperimentsService -->|"enqueue payload"| NotificationsService
  GuardrailsService -->|"enqueue payload"| NotificationsService
  NotificationsService -->|"job"| Redis
  Redis -->|"consume"| NotificationsProcessor
  NotificationsProcessor -->|"deliver"| NotificationsService
```

- **Решения и защита субъекта:** DecisionsService читает/пишет решения (в т.ч. enrollment для лимита участия) в MongoDB. При включённом кеше (DECIDE_CACHE_TTL_SECONDS > 0) ответы decide кешируются в Redis по ключу (subjectId, flagKey, attributes); при попадании в кеш возвращается сохранённый ответ без обращения к MongoDB, при промахе — расчёт и запись решения в MongoDB, затем запись в кеш.
- **Уведомления:** API и cron вызывают `NotificationsService.send()`, который ставит задачу в очередь Bull (Redis). Воркер (NotificationsProcessor) забирает задачу и вызывает доставку в Telegram и по SMTP.
