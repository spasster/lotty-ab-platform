# Runbook

## Требования

- Docker >= 24.x, Docker Compose >= 2.x
- Node.js >= 22.x (для локального запуска без Docker)

## Настройка

```bash
cp ab-service/.env.example ab-service/.env
```

Перед запуском при необходимости замени переменные в `ab-service/.env` на свои: `JWT_SECRET` (минимум 32 символа), `ADMIN_EMAIL`, `ADMIN_PASSWORD`, а также при использовании — `MONGODB_URI`, `REDIS_HOST`, `TELEGRAM_BOT_TOKEN` и др. из примера.

**Опционально:** `DECIDE_CACHE_TTL_SECONDS` — время жизни кеша ответов decide в Redis (секунды). По умолчанию 90; при `0` кеш выключен.

## Запуск

Из корня репозитория:

```bash
docker compose up -d --build
```

Проверка:

```bash
curl http://localhost:3000/health
```

## Адреса

| Сервис | URL | Логин / Пароль |
|--------|-----|----------------|
| API | http://localhost:3000 | — |
| Swagger | http://localhost:3000/api/docs | — |
| Grafana | http://localhost:3001 | admin / admin |
| Prometheus | http://localhost:9090 | — |
| Mongo Express | http://localhost:8081 | admin / admin |

## Логи

Бэкенд пишет логи в **stdout** через **Pino** (nestjs-pino). В Docker они попадают в вывод контейнера.

**Смотреть логи бэкенда в реальном времени:**
```bash
docker compose logs -f backend
```

**Последние N строк (без -f):**
```bash
docker compose logs --tail=200 backend
```

**Поиск по тексту (например, guardrail или Events batch):**
```bash
docker compose logs backend 2>&1 | grep -i guardrail
docker compose logs backend 2>&1 | grep "Events batch"
```

Формат строки: JSON с полями `level`, `time`, `msg`, `context` и др. Уровни: `info`, `warn`, `error`.

## Остановка

```bash
docker compose down
```

С удалением данных:

```bash
docker compose down -v
```

## Нагрузочные тесты (k6)

Установка k6: macOS — `brew install k6`, Linux/Windows — см. [k6.io/docs](https://k6.io/docs/get-started/installation/).

Перед запуском тестов API должен быть поднят; для полного прохождения смок/load желательно выполнить `POST /api/demo/seed` (чтобы был флаг и при необходимости эксперимент). Для наполнения графиков Grafana после seed запустите нагрузку с флагом seed: `FLAG_KEY=demo_button_color k6 run load/load.js`.

- **Смок (быстрая проверка цепочки):**
  ```bash
  k6 run load/smoke.js
  ```
- **Нагрузка (по умолчанию 10 VUs, 30 с):**
  ```bash
  k6 run load/load.js
  ```

Переменные: `BASE_URL` (по умолчанию `http://localhost:3000`), `LOGIN_EMAIL`, `LOGIN_PASSWORD`, `FLAG_KEY`; для load ещё `VUS`, `DURATION`. После seed задайте `FLAG_KEY=demo_button_color`. Подробнее — в [load/README.md](load/README.md).
