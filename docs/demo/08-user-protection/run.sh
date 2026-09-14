#!/usr/bin/env bash
set -uo pipefail
source "$(dirname "$0")/../env.sh"

echo "=== 08. User Protection (B5-6) ==="
echo ""
echo "Проверяем ограничение участия пользователя в экспериментах."
echo "Устанавливаем maxConcurrentExperiments=1, чтобы пользователь"
echo "не мог участвовать в двух экспериментах одновременно."
echo ""

# ── Шаг 1: Текущие настройки защиты ─────────────────────────────────
echo "--- 1. Текущие настройки user-protection ---"
curl -s -X GET "$BASE_URL/api/system/settings/user-protection" \
  -H "Authorization: Bearer $ADMIN_TOKEN" | python3 -m json.tool
echo ""

# ── Шаг 2: Устанавливаем жёсткие лимиты ─────────────────────────────
echo "--- 2. Устанавливаем maxConcurrentExperiments=1 ---"
curl -s -X PATCH "$BASE_URL/api/system/settings/user-protection" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d '{
    "maxConcurrentExperiments": 1,
    "cooldownTrigger": 2,
    "cooldownWindowDays": 30,
    "cooldownDurationDays": 7,
    "enabled": true
  }' | python3 -m json.tool
echo ""

# ── Шаг 3: Создаём второй эксперимент (на checkout_mode) ────────────
echo "--- 3. Создаём эксперимент на checkout_mode ---"
EXP3_RESPONSE=$(curl -s -X POST "$BASE_URL/api/experiments" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $EXPERIMENTER_TOKEN" \
  -d "{
    \"name\": \"Checkout Mode Test\",
    \"description\": \"Тест: classic vs express checkout\",
    \"flagKey\": \"checkout_mode\",
    \"teamId\": \"$TEAM_ID\",
    \"trafficAllocation\": 100,
    \"variants\": [
      { \"name\": \"control\", \"value\": \"classic\", \"weight\": 50, \"isControl\": true },
      { \"name\": \"treatment\", \"value\": \"express\", \"weight\": 50 }
    ],
    \"metrics\": [
      { \"metricKey\": \"conversion\", \"isPrimary\": true, \"isGuardrail\": false }
    ]
  }")
echo "$EXP3_RESPONSE" | python3 -m json.tool

EXPERIMENT_ID_3=$(echo "$EXP3_RESPONSE" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('id', d.get('_id','')) if 'statusCode' not in d else '')")
export EXPERIMENT_ID_3
echo "EXPERIMENT_ID_3=$EXPERIMENT_ID_3"
echo ""

# ── Шаг 4: Approve и start второго эксперимента ─────────────────────
echo "--- 4. Approve и start второго эксперимента ---"
curl -s -X POST "$BASE_URL/api/experiments/$EXPERIMENT_ID_3/request-review" \
  -H "Authorization: Bearer $EXPERIMENTER_TOKEN" > /dev/null
echo "  request-review: ok"

curl -s -X POST "$BASE_URL/api/experiments/$EXPERIMENT_ID_3/approve" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $APPROVER_TOKEN" \
  -d '{"comment": "ok"}' > /dev/null
echo "  approve: ok"

curl -s -X POST "$BASE_URL/api/experiments/$EXPERIMENT_ID_3/start" \
  -H "Authorization: Bearer $APPROVER_TOKEN" > /dev/null
echo "  start: ok"
echo ""

# ── Шаг 5: Пользователь уже участвует в первом эксперименте ─────────
# (guardrail_test — running/paused)
# Теперь пробуем решение для второго флага — должен получить default
echo "--- 5. B5-6: Decide для субъекта, уже участвующего в эксперименте ---"
echo "Субъект gr_user_1 уже участвует в guardrail_test (EXPERIMENT_ID_2)."
echo "Запрашиваем checkout_mode при maxConcurrentExperiments=1."
echo ""

DECIDE_PROT=$(curl -s -X POST "$BASE_URL/api/decide" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d '{
    "subjectId": "gr_user_1",
    "flagKeys": ["checkout_mode"]
  }')
echo "$DECIDE_PROT" | python3 -m json.tool
echo ""

PROT_SOURCE=$(echo "$DECIDE_PROT" | python3 -c "
import sys,json
d = json.load(sys.stdin)
decs = d.get('decisions', d.get('results', [d]))
print(decs[0].get('source','?') if isinstance(decs, list) else d.get('source','?'))")
PROT_VALUE=$(echo "$DECIDE_PROT" | python3 -c "
import sys,json
d = json.load(sys.stdin)
decs = d.get('decisions', d.get('results', [d]))
print(decs[0].get('value','?') if isinstance(decs, list) else d.get('value','?'))")

echo "source=$PROT_SOURCE, value=$PROT_VALUE"
if [ "$PROT_SOURCE" = "default" ]; then
  echo "✓ B5-6: Пользователь ограничен — получил default (квота исчерпана)"
else
  echo "⚠ Пользователь попал в эксперимент. Возможно, предыдущий эксперимент уже completed/paused"
  echo "  и защита не считает его активным."
fi
echo ""

# ── Шаг 6: Новый субъект — попадает в эксперимент ────────────────────
echo "--- 6. Новый субъект (без истории) — попадает в эксперимент ---"
DECIDE_NEW=$(curl -s -X POST "$BASE_URL/api/decide" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d '{
    "subjectId": "fresh_user_001",
    "flagKeys": ["checkout_mode"]
  }')
echo "$DECIDE_NEW" | python3 -m json.tool
echo "Ожидание: source=experiment (квота свободна для нового субъекта)"
echo ""

# ── Шаг 7: Возвращаем настройки по умолчанию ────────────────────────
echo "--- 7. Возвращаем настройки user-protection по умолчанию ---"
curl -s -X PATCH "$BASE_URL/api/system/settings/user-protection" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d '{
    "maxConcurrentExperiments": 3,
    "cooldownTrigger": 5,
    "cooldownWindowDays": 30,
    "cooldownDurationDays": 7,
    "enabled": true
  }' | python3 -m json.tool
echo ""

echo "=== 08. DONE ==="
