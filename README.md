# LOTTY — A/B Testing Platform

Платформа для feature flags и A/B-экспериментов: продукт спрашивает «что показать», шлёт события, а платформа считает метрики, строит отчёты и умеет сама остановить эксперимент, если деградируют критичные показатели.

## Возможности

- **Feature flags** — ключ, тип, значение по умолчанию; переключение без отдельного релиза под каждый вариант
- **Эксперименты** — варианты, доли трафика, DSL-таргетинг, детерминированная выдача варианта одному пользователю
- **Decide API** — ответ «какой вариант показать» с stickiness и записью enrollment
- **События** — батчи в ClickHouse, дедупликация, атрибуция (клик/конверсия без impression не попадают в отчёт)
- **Отчёты** — метрики по вариантам, качество данных, экспорт CSV, сегментация
- **Guardrails** — cron каждую минуту; при пороге — pause или rollback к контролю
- **Роли и ревью** — admin / experimenter / approver / viewer, команды с порогом одобрений
- **Защита пользователя** — лимит одновременных экспериментов и cooldown
- **Learnings** — библиотека выводов по завершённым экспериментам и похожие кейсы
- **Observability** — Prometheus + Grafana, Telegram/Email-уведомления через очередь Bull

## Стек

| Слой | Технологии |
|------|------------|
| Backend | NestJS, TypeScript, JWT, Swagger, Pino |
| Данные | MongoDB (конфиг и домен), ClickHouse (события) |
| Инфра | Redis + Bull, Prometheus, Grafana |
| Запуск | Docker Compose |

## Быстрый старт

Нужны Docker и Docker Compose.

```bash
cp ab-service/.env.example ab-service/.env
docker compose up -d --build
curl http://localhost:3000/health
```

| Сервис | URL |
|--------|-----|
| API | http://localhost:3000 |
| Swagger | http://localhost:3000/api/docs |
| Grafana | http://localhost:3001 (`admin` / `admin`) |
| Prometheus | http://localhost:9090 |
| Mongo Express | http://localhost:8081 (`admin` / `admin`) |
| Learnings UI | http://localhost:3000/api/learnings/ui |

Демо-данные:

```bash
# JWT берётся из POST /api/auth/login (учётка из .env: ADMIN_EMAIL / ADMIN_PASSWORD)
curl -X POST http://localhost:3000/api/demo/seed \
  -H "Authorization: Bearer <token>"
```

Остановка: `docker compose down`. С удалением данных: `docker compose down -v`.

Подробнее по окружению, логам и нагрузке (k6) — в [`docs/runbook.md`](docs/runbook.md).

## Тесты

Из `ab-service/`:

```bash
npm test          # unit / integration
npm run test:cov  # покрытие
npm run test:e2e  # e2e, нужны MongoDB и ClickHouse
```

Пошаговые сценарии API — [`docs/demo/`](docs/demo/README.md).

## Документация

- [`docs/README.md`](docs/README.md) — обзор продукта, роли, API, логика decide / events / reports / guardrails
- [`docs/architecture-c4.md`](docs/architecture-c4.md) — C4: context, container, component
- [`docs/project-overview.md`](docs/project-overview.md) — кратко о задаче и стеке
- [`docs/compliance-matrix.md`](docs/compliance-matrix.md) — карта фич: где реализовано и как проверить

## Структура репозитория

```
├── ab-service/     # NestJS API, тесты, Grafana/Prometheus
├── docs/           # архитектура, runbook, демо-сценарии
├── load/           # k6 smoke / load
└── docker-compose.yml
```
