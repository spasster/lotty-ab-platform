#!/usr/bin/env bash
set -uo pipefail
source "$(dirname "$0")/../env.sh"

echo "=== 02. Feature Flags (B2-1, B2-2) ==="
echo ""

# ── Шаг 1: Создание флага button_color ────────────────────────────────
echo "--- 1. Создание флага button_color (string, default=green) ---"
FLAG_RESPONSE=$(curl -s -X POST "$BASE_URL/api/flags" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d '{
    "key": "button_color",
    "type": "string",
    "defaultValue": "green",
    "description": "Цвет главной кнопки CTA",
    "recommendedMetrics": [
      { "metricKey": "ctr", "isPrimary": true, "isGuardrail": false },
      { "metricKey": "error_rate", "isPrimary": false, "isGuardrail": true, "threshold": 5 }
    ]
  }')
echo "$FLAG_RESPONSE" | python3 -m json.tool
FLAG_KEY="button_color"
export FLAG_KEY
echo "FLAG_KEY=$FLAG_KEY"
echo ""

# ── Шаг 2: Создание флага checkout_mode (для user-protection позже) ───
echo "--- 2. Создание флага checkout_mode (string, default=classic) ---"
FLAG2_RESPONSE=$(curl -s -X POST "$BASE_URL/api/flags" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d '{
    "key": "checkout_mode",
    "type": "string",
    "defaultValue": "classic",
    "description": "Режим оформления заказа"
  }')
echo "$FLAG2_RESPONSE" | python3 -m json.tool
FLAG_KEY_2="checkout_mode"
export FLAG_KEY_2
echo "FLAG_KEY_2=$FLAG_KEY_2"
echo ""

# ── Шаг 3: Создание флага guardrail_test (для guardrails позже) ───────
echo "--- 3. Создание флага guardrail_test (string, default=off) ---"
curl -s -X POST "$BASE_URL/api/flags" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d '{
    "key": "guardrail_test",
    "type": "string",
    "defaultValue": "off",
    "description": "Флаг для демо guardrails"
  }' | python3 -m json.tool
echo ""

# ── Шаг 4: Получение списка флагов ───────────────────────────────────
echo "--- 4. Все флаги ---"
curl -s -X GET "$BASE_URL/api/flags" \
  -H "Authorization: Bearer $ADMIN_TOKEN" | python3 -m json.tool
echo ""

# ── Шаг 5: B2-1 — decide без активного эксперимента → default ────────
echo "--- 5. B2-1: Decide без эксперимента → должен вернуть default ---"
DECIDE_RESPONSE=$(curl -s -X POST "$BASE_URL/api/decide" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d "{
    \"subjectId\": \"user_test_001\",
    \"flagKeys\": [\"$FLAG_KEY\"]
  }")
echo "$DECIDE_RESPONSE" | python3 -m json.tool
echo ""
echo "Ожидание: value=green, source=default"
echo ""

echo "=== 02. DONE ==="
echo ""
echo "Созданы флаги: $FLAG_KEY, $FLAG_KEY_2, guardrail_test"
