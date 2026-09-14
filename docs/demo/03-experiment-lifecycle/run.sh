#!/usr/bin/env bash
set -uo pipefail
source "$(dirname "$0")/../env.sh"

echo "=== 03. Experiment Lifecycle (B3-1..B3-5) ==="
echo ""

# ── Шаг 1: Создание эксперимента ─────────────────────────────────────
echo "--- 1. Создание эксперимента на флаге $FLAG_KEY ---"
EXP_RESPONSE=$(curl -s -X POST "$BASE_URL/api/experiments" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $EXPERIMENTER_TOKEN" \
  -d "{
    \"name\": \"Button Color A/B Test\",
    \"description\": \"Тест: green vs red кнопка CTA\",
    \"hypothesis\": \"Красная кнопка CTA увеличивает конверсию в форме оформления заказа по сравнению с зелёной.\",
    \"flagKey\": \"$FLAG_KEY\",
    \"teamId\": \"$TEAM_ID\",
    \"trafficAllocation\": 100,
    \"targetingExpression\": \"country == \\\"RU\\\"\",
    \"metricPresetId\": \"standard_engagement\",
    \"variants\": [
      { \"name\": \"control\", \"value\": \"green\", \"weight\": 50, \"isControl\": true },
      { \"name\": \"treatment\", \"value\": \"red\", \"weight\": 50 }
    ]
  }")
echo "$EXP_RESPONSE" | python3 -m json.tool

EXPERIMENT_ID=$(echo "$EXP_RESPONSE" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('id', d.get('_id','')) if 'statusCode' not in d else '')")
export EXPERIMENT_ID
echo "EXPERIMENT_ID=$EXPERIMENT_ID"
echo ""

# Получаем ID вариантов
echo "--- Варианты эксперимента ---"
VARIANTS_RESPONSE=$(curl -s -X GET "$BASE_URL/api/experiments/$EXPERIMENT_ID/variants" \
  -H "Authorization: Bearer $EXPERIMENTER_TOKEN")
echo "$VARIANTS_RESPONSE" | python3 -m json.tool

CONTROL_VARIANT_ID=$(echo "$VARIANTS_RESPONSE" | python3 -c "
import sys,json
vs=json.load(sys.stdin)
def vid(v): return v.get('id', v.get('_id',''))
print(next(vid(v) for v in vs if v.get('isControl')))")
TREATMENT_VARIANT_ID=$(echo "$VARIANTS_RESPONSE" | python3 -c "
import sys,json
vs=json.load(sys.stdin)
def vid(v): return v.get('id', v.get('_id',''))
print(next(vid(v) for v in vs if not v.get('isControl')))")
export CONTROL_VARIANT_ID TREATMENT_VARIANT_ID
echo "CONTROL_VARIANT_ID=$CONTROL_VARIANT_ID"
echo "TREATMENT_VARIANT_ID=$TREATMENT_VARIANT_ID"
echo ""

# ── Шаг 2: B3-1 — draft → review ────────────────────────────────────
echo "--- 2. B3-1: request-review (draft → review) ---"
curl -s -X POST "$BASE_URL/api/experiments/$EXPERIMENT_ID/request-review" \
  -H "Authorization: Bearer $EXPERIMENTER_TOKEN" | python3 -m json.tool
echo "Ожидание: status=review"
echo ""

# ── Шаг 3: B3-3 — попытка start до approve (должна провалиться) ─────
echo "--- 3. B3-3: Попытка start без approve → должен быть 400 ---"
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST \
  "$BASE_URL/api/experiments/$EXPERIMENT_ID/start" \
  -H "Authorization: Bearer $ADMIN_TOKEN")
echo "HTTP: $HTTP_CODE (ожидание: 400)"
echo ""

# ── Шаг 4: B3-5 — experimenter пытается approve → 403 ───────────────
echo "--- 4. B3-5: Experimenter approve → должен быть 403 ---"
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST \
  "$BASE_URL/api/experiments/$EXPERIMENT_ID/approve" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $EXPERIMENTER_TOKEN" \
  -d '{"comment": "LGTM"}')
echo "HTTP: $HTTP_CODE (ожидание: 403)"
echo ""

# ── Шаг 5: B3-2 — approver approve → approved ───────────────────────
echo "--- 5. B3-2: Approver approve (review → approved) ---"
curl -s -X POST "$BASE_URL/api/experiments/$EXPERIMENT_ID/approve" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $APPROVER_TOKEN" \
  -d '{"comment": "Метрики корректны, таргетинг ок"}' | python3 -m json.tool
echo "Ожидание: status=approved"
echo ""

# ── Шаг 6: start → running ──────────────────────────────────────────
echo "--- 6. Start (approved → running) ---"
curl -s -X POST "$BASE_URL/api/experiments/$EXPERIMENT_ID/start" \
  -H "Authorization: Bearer $APPROVER_TOKEN" | python3 -m json.tool
echo "Ожидание: status=running, startedAt не пуст"
echo ""

# ── Шаг 7: B3-4 — недопустимый переход: complete на running ──────────
echo "--- 7. B3-4: Попытка complete на running без решения → 400 ---"
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST \
  "$BASE_URL/api/experiments/$EXPERIMENT_ID/complete" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d '{}')
echo "HTTP: $HTTP_CODE (ожидание: 400)"
echo ""

# ── Шаг 8: pause → paused ───────────────────────────────────────────
echo "--- 8. Pause (running → paused) ---"
curl -s -X POST "$BASE_URL/api/experiments/$EXPERIMENT_ID/pause" \
  -H "Authorization: Bearer $ADMIN_TOKEN" | python3 -m json.tool
echo "Ожидание: status=paused"
echo ""

# ── Шаг 9: resume → running ─────────────────────────────────────────
echo "--- 9. Resume (paused → running) ---"
curl -s -X POST "$BASE_URL/api/experiments/$EXPERIMENT_ID/resume" \
  -H "Authorization: Bearer $ADMIN_TOKEN" | python3 -m json.tool
echo "Ожидание: status=running"
echo ""

# ── Шаг 10: Проверка ревью ───────────────────────────────────────────
echo "--- 10. История ревью ---"
curl -s -X GET "$BASE_URL/api/experiments/$EXPERIMENT_ID/reviews" \
  -H "Authorization: Bearer $ADMIN_TOKEN" | python3 -m json.tool
echo ""

# ── Шаг 11: Changelog ────────────────────────────────────────────────
echo "--- 11. Changelog ---"
curl -s -X GET "$BASE_URL/api/experiments/$EXPERIMENT_ID/changelog" \
  -H "Authorization: Bearer $ADMIN_TOKEN" | python3 -m json.tool
echo ""

echo "=== 03. DONE ==="
echo ""
echo "Эксперимент $EXPERIMENT_ID сейчас running"
echo "Контрольный вариант: $CONTROL_VARIANT_ID (green)"
echo "Тестовый вариант:    $TREATMENT_VARIANT_ID (red)"
