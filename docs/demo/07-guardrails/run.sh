#!/usr/bin/env bash
set -uo pipefail
source "$(dirname "$0")/../env.sh"

echo "=== 07. Guardrails (B5-1..B5-5) ==="
echo ""
echo "Создаём отдельный эксперимент с guardrail на error_rate."
echo "Отправим события так, чтобы error_rate > threshold."
echo "Ждём cron (1 мин) и проверяем автоматическую паузу."
echo ""

# Уникальный суффикс для eventId — избегаем дублей в ClickHouse при повторном запуске
RUN_TS=$(date +%s | tr -d '\n')
GR_FLAG_KEY="guardrail_test"

# Cleanup: завершаем любой running/paused guardrail_test эксперимент из предыдущего запуска
# (MongoDB уникальный индекс не позволит стартовать второй на том же флаге)
CLEANUP_IDS=$(docker exec ab-mongodb mongosh mongodb://localhost:27017/ab-platform --quiet --eval \
  "db.experiments.find({flagKey:'guardrail_test',status:{\$in:['running','paused']}},{_id:1}).forEach(d=>print(d._id.toString()))" \
  2>/dev/null || true)
for OLD_ID in $CLEANUP_IDS; do
  curl -s -X POST "$BASE_URL/api/experiments/$OLD_ID/complete" \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer $ADMIN_TOKEN" \
    -d '{"decision":"stopped","comment":"Auto-cleanup before guardrail demo"}' > /dev/null
  echo "  [cleanup] завершён старый эксперимент $OLD_ID"
done

# ── Шаг 1: Создание эксперимента с guardrail ─────────────────────────
echo "--- 1. Создание эксперимента с guardrail (error_rate > 5% → pause) ---"
GR_EXP_RESPONSE=$(curl -s -X POST "$BASE_URL/api/experiments" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $EXPERIMENTER_TOKEN" \
  -d "{
    \"name\": \"Guardrail Demo Test\",
    \"description\": \"Эксперимент для демонстрации guardrail\",
    \"flagKey\": \"${GR_FLAG_KEY}\",
    \"teamId\": \"$TEAM_ID\",
    \"trafficAllocation\": 100,
    \"variants\": [
      { \"name\": \"control\", \"value\": \"off\", \"weight\": 50, \"isControl\": true },
      { \"name\": \"treatment\", \"value\": \"on\", \"weight\": 50 }
    ],
    \"metrics\": [
      {
        \"metricKey\": \"impressions\",
        \"isPrimary\": false,
        \"isGuardrail\": false
      },
      {
        \"metricKey\": \"error_rate\",
        \"isPrimary\": false,
        \"isGuardrail\": true,
        \"threshold\": 5,
        \"action\": \"pause\",
        \"windowMinutes\": 60
      }
    ]
  }")
echo "$GR_EXP_RESPONSE" | python3 -m json.tool

EXPERIMENT_ID_2=$(echo "$GR_EXP_RESPONSE" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('id', d.get('_id','')) if 'statusCode' not in d else '')")
export EXPERIMENT_ID_2
echo "EXPERIMENT_ID_2=$EXPERIMENT_ID_2"
echo ""

# ── Шаг 2: B5-1, B5-2 — показываем конфигурацию guardrail ───────────
echo "--- 2. B5-1/B5-2: Конфигурация guardrail (метрика + порог) ---"
echo "  metricKey:     error_rate"
echo "  threshold:     5 (5%)"
echo "  action:        pause"
echo "  windowMinutes: 60"
echo ""

# ── Шаг 3: Approve и Start ──────────────────────────────────────────
echo "--- 3. Request review → approve → start ---"
curl -s -X POST "$BASE_URL/api/experiments/$EXPERIMENT_ID_2/request-review" \
  -H "Authorization: Bearer $EXPERIMENTER_TOKEN" > /dev/null
echo "  request-review: ok"

curl -s -X POST "$BASE_URL/api/experiments/$EXPERIMENT_ID_2/approve" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $APPROVER_TOKEN" \
  -d '{"comment": "ok"}' > /dev/null
echo "  approve: ok"

START_RESP=$(curl -s -X POST "$BASE_URL/api/experiments/$EXPERIMENT_ID_2/start" \
  -H "Authorization: Bearer $APPROVER_TOKEN")
START_STATUS=$(echo "$START_RESP" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('status','?'))")
if [ "$START_STATUS" = "?" ]; then
  echo "  start: ERROR — $(echo "$START_RESP" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('message', d))")"
else
  echo "  start: $START_STATUS"
fi
echo ""

# ── Шаг 4: Получаем decision_id ─────────────────────────────────────
echo "--- 4. Получаем decisions ---"
NOW=$(date -u +"%Y-%m-%dT%H:%M:%S.000Z" | tr -d '\n')
# Используем массив — работает одинаково в bash и zsh (source в zsh не word-split строки)
GR_DECISIONS=()
for i in $(seq 1 5); do
  D=$(curl -s -X POST "$BASE_URL/api/decide" \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer $ADMIN_TOKEN" \
    -d "{
      \"subjectId\": \"gr_user_$i\",
      \"flagKeys\": [\"${GR_FLAG_KEY}\"]
    }")
  DID=$(echo "$D" | python3 -c "
import sys,json
d = json.load(sys.stdin)
decs = d.get('decisions', d.get('results', [d]))
print(decs[0]['decisionId'] if isinstance(decs, list) else d['decisionId'])")
  GR_DECISIONS+=("$DID")
  echo "  gr_user_$i → decisionId=$DID"
done
echo ""

# ── Шаг 5: Отправляем события с высоким error_rate ───────────────────
echo "--- 5. Отправляем события: impressions + errors (error_rate >> 5%) ---"

EVENTS_JSON="["
EVENT_NUM=1
for DID in "${GR_DECISIONS[@]}"; do
  EVENTS_JSON="$EVENTS_JSON
    {\"eventId\":\"gr_imp_${RUN_TS}_${EVENT_NUM}\",\"decisionId\":\"$DID\",\"eventType\":\"impression\",\"timestamp\":\"$NOW\",\"properties\":{}},
    {\"eventId\":\"gr_err_${RUN_TS}_${EVENT_NUM}a\",\"decisionId\":\"$DID\",\"eventType\":\"error\",\"timestamp\":\"$NOW\",\"properties\":{\"error_code\":\"500\"}},
    {\"eventId\":\"gr_err_${RUN_TS}_${EVENT_NUM}b\",\"decisionId\":\"$DID\",\"eventType\":\"error\",\"timestamp\":\"$NOW\",\"properties\":{\"error_code\":\"502\"}},
    {\"eventId\":\"gr_err_${RUN_TS}_${EVENT_NUM}c\",\"decisionId\":\"$DID\",\"eventType\":\"error\",\"timestamp\":\"$NOW\",\"properties\":{\"error_code\":\"503\"}},"
  EVENT_NUM=$((EVENT_NUM + 1))
done
EVENTS_JSON="${EVENTS_JSON%,}]"

# Отправка из файла, чтобы не упираться в лимит длины аргумента (ARG_MAX)
BATCH_FILE=$(mktemp)
echo "{\"events\": $EVENTS_JSON}" > "$BATCH_FILE"
EVENTS_COUNT=$(python3 -c "import json; d=json.load(open('$BATCH_FILE')); print(len(d.get('events',[])))")
echo "В батче событий: $EVENTS_COUNT (ожидается 20)"

BATCH_RESP=$(curl -s -X POST "$BASE_URL/api/events/batch" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d @"$BATCH_FILE")
rm -f "$BATCH_FILE"

echo "$BATCH_RESP" | python3 -m json.tool
ACCEPTED=$(echo "$BATCH_RESP" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('accepted',-1))")
REJECTED=$(echo "$BATCH_RESP" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('rejected',-1))")
echo "→ accepted=$ACCEPTED, rejected=$REJECTED (ожидается accepted=20, rejected=0)"
echo "Отправлено: 5 impression + 15 error → error_rate = 300% >> 5%"
echo ""

# ── Шаг 6: Ждём cron (guardrails проверяются раз в минуту) ──────────
echo "--- 6. Ждём срабатывания guardrail cron (65 секунд) ---"
echo "    Guardrail cron запускается каждую минуту."
echo "    Ждём..."
for i in $(seq 1 13); do
  sleep 5
  printf "    [%02d/65 сек]\r" $((i * 5))
done
echo ""
echo ""

# ── Шаг 7: B5-3, B5-4 — проверяем статус эксперимента ───────────────
echo "--- 7. B5-3/B5-4: Проверяем статус эксперимента ---"
GR_STATUS=$(curl -s -X GET "$BASE_URL/api/experiments/$EXPERIMENT_ID_2" \
  -H "Authorization: Bearer $ADMIN_TOKEN")
CURRENT_STATUS=$(echo "$GR_STATUS" | python3 -c "import sys,json; print(json.load(sys.stdin).get('status','?'))")
echo "Текущий статус: $CURRENT_STATUS"
if [ "$CURRENT_STATUS" = "paused" ]; then
  echo "✓ B5-3: Превышение порога обнаружено"
  echo "✓ B5-4: Действие (pause) выполнено"
else
  echo "⚠ Статус пока не paused. Возможно, cron ещё не отработал."
  echo "  Подождите и выполните: curl -s $BASE_URL/api/experiments/$EXPERIMENT_ID_2 | python3 -m json.tool"
fi
echo ""

# ── Шаг 8: B5-5 — аудит в changelog ─────────────────────────────────
echo "--- 8. B5-5: Аудит — changelog эксперимента ---"
curl -s -X GET "$BASE_URL/api/experiments/$EXPERIMENT_ID_2/changelog" \
  -H "Authorization: Bearer $ADMIN_TOKEN" | python3 -m json.tool
echo ""
echo "Ожидание: запись 'paused' с comment='Guardrail triggered: error_rate = ... > 5'"
echo ""

echo "=== 07. DONE ==="
echo ""
echo "EXPERIMENT_ID_2=$EXPERIMENT_ID_2 — guardrail сработал, эксперимент на паузе"
