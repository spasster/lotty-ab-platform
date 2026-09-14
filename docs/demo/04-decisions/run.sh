#!/usr/bin/env bash
set -uo pipefail
source "$(dirname "$0")/../env.sh"

echo "=== 04. Decisions (B2-1..B2-5) ==="
echo ""

# ── Шаг 1: B2-3 — decide с активным экспериментом → variant ─────────
echo "--- 1. B2-3: Decide с экспериментом (subjectId=user_ru_001, country=RU) ---"
DECIDE_1=$(curl -s -X POST "$BASE_URL/api/decide" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d "{
    \"subjectId\": \"user_ru_001\",
    \"attributes\": { \"country\": \"RU\" },
    \"flagKeys\": [\"$FLAG_KEY\"]
  }")
echo "$DECIDE_1" | python3 -m json.tool
echo "Ожидание: source=experiment, value=green или red"
echo ""

DECISION_ID=$(echo "$DECIDE_1" | python3 -c "
import sys,json
d = json.load(sys.stdin)
decs = d.get('decisions', d.get('results', [d]))
print(decs[0]['decisionId'] if isinstance(decs, list) else d['decisionId'])")
export DECISION_ID
FIRST_VALUE=$(echo "$DECIDE_1" | python3 -c "
import sys,json
d = json.load(sys.stdin)
decs = d.get('decisions', d.get('results', [d]))
print(decs[0]['value'] if isinstance(decs, list) else d['value'])")
echo "DECISION_ID=$DECISION_ID"
echo "VALUE=$FIRST_VALUE"
echo ""

# ── Шаг 2: B2-4 — повторный запрос → тот же результат (stickiness) ──
echo "--- 2. B2-4: Повторный decide того же субъекта → детерминизм ---"
DECIDE_2=$(curl -s -X POST "$BASE_URL/api/decide" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d "{
    \"subjectId\": \"user_ru_001\",
    \"attributes\": { \"country\": \"RU\" },
    \"flagKeys\": [\"$FLAG_KEY\"]
  }")
SECOND_VALUE=$(echo "$DECIDE_2" | python3 -c "
import sys,json
d = json.load(sys.stdin)
decs = d.get('decisions', d.get('results', [d]))
print(decs[0]['value'] if isinstance(decs, list) else d['value'])")
SECOND_DECISION_ID=$(echo "$DECIDE_2" | python3 -c "
import sys,json
d = json.load(sys.stdin)
decs = d.get('decisions', d.get('results', [d]))
print(decs[0]['decisionId'] if isinstance(decs, list) else d['decisionId'])")
echo "Первый:  value=$FIRST_VALUE, decisionId=$DECISION_ID"
echo "Второй:  value=$SECOND_VALUE, decisionId=$SECOND_DECISION_ID"
if [ "$FIRST_VALUE" = "$SECOND_VALUE" ]; then
  echo "✓ Детерминизм подтверждён: значения совпадают"
else
  echo "✗ ОШИБКА: значения не совпадают!"
fi
echo ""

# ── Шаг 3: B2-2 — субъект вне таргетинга → default ──────────────────
echo "--- 3. B2-2: Decide вне таргетинга (country=US) → должен быть default ---"
DECIDE_3=$(curl -s -X POST "$BASE_URL/api/decide" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d "{
    \"subjectId\": \"user_us_001\",
    \"attributes\": { \"country\": \"US\" },
    \"flagKeys\": [\"$FLAG_KEY\"]
  }")
echo "$DECIDE_3" | python3 -m json.tool
echo "Ожидание: value=green, source=default"
echo ""

# ── Шаг 4: B2-5 — распределение по весам ────────────────────────────
echo "--- 4. B2-5: Распределение 100 субъектов по весам (50/50) ---"
GREEN_COUNT=0
RED_COUNT=0
for i in $(seq 1 100); do
  VAL=$(curl -s -X POST "$BASE_URL/api/decide" \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer $ADMIN_TOKEN" \
    -d "{
      \"subjectId\": \"weight_test_user_$i\",
      \"attributes\": { \"country\": \"RU\" },
      \"flagKeys\": [\"$FLAG_KEY\"]
    }" | python3 -c "
import sys,json
d = json.load(sys.stdin)
decs = d.get('decisions', d.get('results', [d]))
print(decs[0]['value'] if isinstance(decs, list) else d['value'])")
  if [ "$VAL" = "green" ]; then
    GREEN_COUNT=$((GREEN_COUNT + 1))
  else
    RED_COUNT=$((RED_COUNT + 1))
  fi
done
echo "green (control): $GREEN_COUNT / 100"
echo "red (treatment): $RED_COUNT / 100"
echo "Ожидание: примерно 50/50 (±15)"
echo ""

# ── Шаг 5: Получаем дополнительный decision_id (без exposure, для B4-5)
echo "--- 5. Дополнительный decide для B4-5 (будет без impression) ---"
DECIDE_NO_EXP=$(curl -s -X POST "$BASE_URL/api/decide" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d "{
    \"subjectId\": \"user_no_exposure\",
    \"attributes\": { \"country\": \"RU\" },
    \"flagKeys\": [\"$FLAG_KEY\"]
  }")
DECISION_ID_NO_EXPOSURE=$(echo "$DECIDE_NO_EXP" | python3 -c "
import sys,json
d = json.load(sys.stdin)
decs = d.get('decisions', d.get('results', [d]))
print(decs[0]['decisionId'] if isinstance(decs, list) else d['decisionId'])")
export DECISION_ID_NO_EXPOSURE
echo "DECISION_ID_NO_EXPOSURE=$DECISION_ID_NO_EXPOSURE (без impression для B4-5)"
echo ""

echo "=== 04. DONE ==="
echo ""
echo "DECISION_ID=$DECISION_ID (для events)"
echo "DECISION_ID_NO_EXPOSURE=$DECISION_ID_NO_EXPOSURE (для B4-5 — без impression)"
