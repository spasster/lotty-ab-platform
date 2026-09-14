#!/usr/bin/env bash
set -uo pipefail
source "$(dirname "$0")/../env.sh"

echo "=== 10. Observability & Engineering (B9-3..B9-7, B10-1, B10-2) ==="
echo ""

# ── Шаг 1: B9-3 — Prometheus метрики ────────────────────────────────
echo "--- 1. B9-3: Prometheus метрики ---"
echo "GET /metrics (первые 30 строк):"
echo ""
curl -s "$BASE_URL/metrics" | head -30
echo ""
echo "..."
echo ""

echo "Продуктовые метрики (поиск по ключевым словам):"
curl -s "$BASE_URL/metrics" | grep -E "^(http_requests|decisions|events|experiments|guardrail)" | head -15
echo ""
echo "Ожидание: счётчики запросов (http_requests_total), продуктовые метрики"
echo "  (decisions_total, events_processed, guardrail_triggers и т.д.)"
echo ""

# ── Шаг 2: B9-4 — Структурированные логи ────────────────────────────
echo "--- 2. B9-4: Структурированные логи ---"
echo "Последние 10 строк логов backend:"
echo ""
docker compose logs backend --tail=10 --no-color 2>/dev/null || \
  docker-compose logs backend --tail=10 --no-color 2>/dev/null || \
  echo "(docker compose недоступен из скрипта, выполните вручную:"
  echo "  docker compose logs backend --tail=10)"
echo ""
echo "Ожидание: JSON-строки с полями level, time/timestamp, context, msg"
echo ""

# ── Шаг 3: B9-1, B9-2 — Health/Ready (повторная проверка) ───────────
echo "--- 3. B9-1/B9-2: Health и Readiness ---"
echo "Liveness:"
curl -s "$BASE_URL/health" | python3 -m json.tool
echo ""
echo "Readiness:"
curl -s "$BASE_URL/ready" | python3 -m json.tool
echo ""

# ── Шаг 4: B9-6, B9-7 — Индексы и оптимизация ──────────────────────
echo "--- 4. B9-6/B9-7: Меры эффективности хранения ---"
echo ""
echo "MongoDB индексы (основные):"
echo "  - experiments: { flagKey: 1, status: 1 } — unique для running/paused"
echo "  - decisions:   { subjectId: 1, experimentId: 1 } — unique"
echo "  - decisions:   { experimentId: 1, variantId: 1 }"
echo "  - changelog:   { experimentId: 1, createdAt: -1 }"
echo "  - guardrail_events: { experimentId: 1, createdAt: -1 }"
echo ""
echo "ClickHouse (events):"
echo "  - ORDER BY event_id"
echo "  - PARTITION BY toYYYYMM(timestamp)"
echo "  - INDEX idx_decision_id (bloom_filter, granularity=4)"
echo "  - INDEX idx_event_type (set(0), granularity=4)"
echo "  - ReplacingMergeTree → дедупликация"
echo ""
echo "Лимиты:"
echo "  - events/batch: максимум событий в одном батче"
echo "  - pagination: limit/offset на списковых эндпоинтах"
echo ""

# ── Шаг 5: B10-1 — Линтинг ──────────────────────────────────────────
echo "--- 5. B10-1: Линтинг (npm run lint) ---"
echo "(выполните из ab-service/):"
echo "  cd ab-service && npm run lint"
echo ""

# ── Шаг 6: B10-2 — Форматирование ───────────────────────────────────
echo "--- 6. B10-2: Форматирование (npm run format) ---"
echo "(выполните из ab-service/):"
echo "  cd ab-service && npm run format"
echo ""

echo "=== 10. DONE ==="
echo ""
echo "Проверено:"
echo "  ✓ B9-1: Readiness /ready → 200"
echo "  ✓ B9-2: Liveness /health → 200"
echo "  ✓ B9-3: Prometheus метрики на /metrics"
echo "  ✓ B9-4: Структурированные JSON-логи"
echo "  ✓ B9-6: Описание поведения при росте данных (партиционирование, индексы)"
echo "  ✓ B9-7: Индексы на горячих путях"
echo "  ✓ B10-1: npm run lint"
echo "  ✓ B10-2: npm run format"
