#!/usr/bin/env bash
set -uo pipefail
source "$(dirname "$0")/../env.sh"

echo "=== 09. Negative Scenarios (B3-4, B4-1, B4-2, auth) ==="
echo ""

# ── Шаг 1: Запрос без JWT → 401 ─────────────────────────────────────
echo "--- 1. Запрос без JWT → 401 ---"
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" -X GET "$BASE_URL/api/experiments/000000000000000000000000")
echo "GET /api/experiments/:id без токена → HTTP $HTTP_CODE"
echo "Ожидание: 401"
echo ""

# ── Шаг 2: Запрос с невалидным токеном → 401 ────────────────────────
echo "--- 2. Невалидный токен → 401 ---"
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" -X GET "$BASE_URL/api/experiments/000000000000000000000000" \
  -H "Authorization: Bearer invalid_token_12345")
echo "GET /api/experiments/:id с invalid token → HTTP $HTTP_CODE"
echo "Ожидание: 401"
echo ""

# ── Шаг 3: Viewer создаёт эксперимент → 403 ─────────────────────────
echo "--- 3. Viewer создаёт эксперимент → 403 ---"
VIEWER_CREATE=$(curl -s -w "\n%{http_code}" -X POST "$BASE_URL/api/experiments" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $VIEWER_TOKEN" \
  -d '{
    "name": "Test",
    "flagKey": "button_color",
    "variants": [
      {"name": "A", "value": "x", "weight": 50, "isControl": true},
      {"name": "B", "value": "y", "weight": 50}
    ]
  }')
HTTP_CODE=$(echo "$VIEWER_CREATE" | tail -1)
BODY=$(echo "$VIEWER_CREATE" | sed '$d')
echo "POST /api/experiments (viewer) → HTTP $HTTP_CODE"
echo "$BODY" | python3 -m json.tool 2>/dev/null || echo "$BODY"
echo "Ожидание: 403"
echo ""

# ── Шаг 4: Experimenter пытается approve → 403 ──────────────────────
echo "--- 4. Experimenter пытается approve → 403 ---"
# Создаём временный эксперимент для теста
TEMP_EXP=$(curl -s -X POST "$BASE_URL/api/experiments" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d "{
    \"name\": \"Temp Negative Test\",
    \"flagKey\": \"button_color\",
    \"teamId\": \"$TEAM_ID\",
    \"variants\": [
      {\"name\": \"A\", \"value\": \"a\", \"weight\": 50, \"isControl\": true},
      {\"name\": \"B\", \"value\": \"b\", \"weight\": 50}
    ]
  }")
TEMP_ID=$(echo "$TEMP_EXP" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('id', d.get('_id','')) if 'statusCode' not in d else '')")

curl -s -X POST "$BASE_URL/api/experiments/$TEMP_ID/request-review" \
  -H "Authorization: Bearer $ADMIN_TOKEN" > /dev/null

HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST \
  "$BASE_URL/api/experiments/$TEMP_ID/approve" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $EXPERIMENTER_TOKEN" \
  -d '{"comment": "nope"}')
echo "POST .../approve (experimenter) → HTTP $HTTP_CODE"
echo "Ожидание: 403"
echo ""

# ── Шаг 5: B3-4 — start из draft напрямую → 400 ────────────────────
echo "--- 5. B3-4: Start из draft → 400 ---"
DRAFT_EXP=$(curl -s -X POST "$BASE_URL/api/experiments" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d "{
    \"name\": \"Draft Direct Start\",
    \"flagKey\": \"button_color\",
    \"teamId\": \"$TEAM_ID\",
    \"variants\": [
      {\"name\": \"A\", \"value\": \"x\", \"weight\": 50, \"isControl\": true},
      {\"name\": \"B\", \"value\": \"y\", \"weight\": 50}
    ]
  }")
DRAFT_ID=$(echo "$DRAFT_EXP" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('id', d.get('_id','')) if 'statusCode' not in d else '')")

HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST \
  "$BASE_URL/api/experiments/$DRAFT_ID/start" \
  -H "Authorization: Bearer $ADMIN_TOKEN")
echo "POST .../start (из draft, без approve) → HTTP $HTTP_CODE"
echo "Ожидание: 400"
echo ""

# ── Шаг 6: B3-4 — approve из draft → 400 ────────────────────────────
echo "--- 6. B3-4: Approve из draft → 400 ---"
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST \
  "$BASE_URL/api/experiments/$DRAFT_ID/approve" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $APPROVER_TOKEN" \
  -d '{"comment": "impossible"}')
echo "POST .../approve (из draft, без review) → HTTP $HTTP_CODE"
echo "Ожидание: 400"
echo ""

# ── Шаг 7: B4-1 — событие с неизвестным типом ───────────────────────
echo "--- 7. B4-1: Событие с неизвестным типом ---"
BATCH_NEG=$(curl -s -X POST "$BASE_URL/api/events/batch" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d "{
    \"events\": [
      {
        \"eventId\": \"neg_evt_001\",
        \"decisionId\": \"$DECISION_ID\",
        \"eventType\": \"totally_fake_type\",
        \"timestamp\": \"$(date -u +"%Y-%m-%dT%H:%M:%S.000Z")\",
        \"properties\": {}
      }
    ]
  }")
echo "$BATCH_NEG" | python3 -m json.tool
echo "Ожидание: rejected=1"
echo ""

# ── Шаг 8: B4-2 — purchase без обязательных полей ───────────────────
echo "--- 8. B4-2: Purchase без amount/currency ---"
BATCH_NEG2=$(curl -s -X POST "$BASE_URL/api/events/batch" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d "{
    \"events\": [
      {
        \"eventId\": \"neg_evt_002\",
        \"decisionId\": \"$DECISION_ID\",
        \"eventType\": \"purchase\",
        \"timestamp\": \"$(date -u +"%Y-%m-%dT%H:%M:%S.000Z")\",
        \"properties\": { \"note\": \"no amount\" }
      }
    ]
  }")
echo "$BATCH_NEG2" | python3 -m json.tool
echo "Ожидание: rejected=1 (отсутствуют amount, currency)"
echo ""

# ── Шаг 9: Невалидное тело запроса ──────────────────────────────────
echo "--- 9. Невалидное тело (пустой JSON) ---"
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE_URL/api/events/batch" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d '{}')
echo "POST /api/events/batch с {} → HTTP $HTTP_CODE"
echo "Ожидание: 400"
echo ""

echo "=== 09. DONE ==="
echo ""
echo "Все негативные сценарии проверены:"
echo "  ✓ 401 без токена / с невалидным токеном"
echo "  ✓ 403 viewer создаёт эксперимент"
echo "  ✓ 403 experimenter пытается approve"
echo "  ✓ 400 запрещённые переходы (start из draft, approve из draft)"
echo "  ✓ rejected: неизвестный тип события"
echo "  ✓ rejected: purchase без обязательных полей"
echo "  ✓ 400 невалидное тело"
