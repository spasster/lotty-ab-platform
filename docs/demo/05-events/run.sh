#!/usr/bin/env bash
set -uo pipefail
source "$(dirname "$0")/../env.sh"

NOW=$(date -u +"%Y-%m-%dT%H:%M:%S.000Z" | tr -d '\n')
FIVE_SEC_LATER=$(date -u -v+5S +"%Y-%m-%dT%H:%M:%S.000Z" 2>/dev/null || date -u -d "+5 seconds" +"%Y-%m-%dT%H:%M:%S.000Z")
FIVE_SEC_LATER=$(printf '%s' "$FIVE_SEC_LATER" | tr -d '\n')

# Уникальный суффикс — без него повторный запуск скрипта даст duplicates вместо accepted
RUN_TS=$(date +%s | tr -d '\n')

echo "=== 05. Events & Attribution (B4-1..B4-5) ==="
echo ""
echo "DECISION_ID=$DECISION_ID"
echo "DECISION_ID_NO_EXPOSURE=$DECISION_ID_NO_EXPOSURE"
echo "NOW=$NOW"
echo ""

# ── Шаг 1: B4-4 — impression с корректным decisionId ────────────────
echo "--- 1. B4-4: Отправка impression (валидный decisionId) ---"
BATCH_1=$(curl -s -X POST "$BASE_URL/api/events/batch" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d "{
    \"events\": [
      {
        \"eventId\": \"evt_imp_${RUN_TS}_001\",
        \"decisionId\": \"$DECISION_ID\",
        \"eventType\": \"impression\",
        \"timestamp\": \"$NOW\",
        \"properties\": {}
      }
    ]
  }")
echo "$BATCH_1"
echo "Ожидание: accepted=1, rejected=0, duplicates=0"
echo ""

# ── Шаг 2: click после impression (requires exposure — ок) ──────────
echo "--- 2. Click после impression (атрибуция ок) ---"
BATCH_2=$(curl -s -X POST "$BASE_URL/api/events/batch" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d "{
    \"events\": [
      {
        \"eventId\": \"evt_click_${RUN_TS}_001\",
        \"decisionId\": \"$DECISION_ID\",
        \"eventType\": \"click\",
        \"timestamp\": \"$FIVE_SEC_LATER\",
        \"properties\": {}
      }
    ]
  }")
echo "$BATCH_2"
echo "Ожидание: accepted=1"
echo ""

# ── Шаг 3: B4-1 — событие с неизвестным типом → rejected ────────────
echo "--- 3. B4-1: Событие с неизвестным типом → rejected ---"
BATCH_3=$(curl -s -X POST "$BASE_URL/api/events/batch" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d "{
    \"events\": [
      {
        \"eventId\": \"evt_bad_type\",
        \"decisionId\": \"$DECISION_ID\",
        \"eventType\": \"nonexistent_type\",
        \"timestamp\": \"$NOW\",
        \"properties\": {}
      }
    ]
  }")
echo "$BATCH_3"
echo "Ожидание: rejected=1 (неизвестный тип события)"
echo ""

# ── Шаг 4: B4-2 — purchase без обязательных полей → rejected ────────
echo "--- 4. B4-2: Purchase без amount/currency → rejected ---"
BATCH_4=$(curl -s -X POST "$BASE_URL/api/events/batch" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d "{
    \"events\": [
      {
        \"eventId\": \"evt_purchase_bad\",
        \"decisionId\": \"$DECISION_ID\",
        \"eventType\": \"purchase\",
        \"timestamp\": \"$NOW\",
        \"properties\": {}
      }
    ]
  }")
echo "$BATCH_4"
echo "Ожидание: rejected=1 (отсутствуют amount, currency)"
echo ""

# ── Шаг 5: B4-3 — дубликат eventId → duplicates ─────────────────────
echo "--- 5. B4-3: Повторная отправка evt_imp_001 → дубликат ---"
BATCH_5=$(curl -s -X POST "$BASE_URL/api/events/batch" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d "{
    \"events\": [
      {
        \"eventId\": \"evt_imp_${RUN_TS}_001\",
        \"decisionId\": \"$DECISION_ID\",
        \"eventType\": \"impression\",
        \"timestamp\": \"$NOW\",
        \"properties\": {}
      }
    ]
  }")
echo "$BATCH_5"
echo "Ожидание: duplicates=1, accepted=0"
echo ""

# ── Шаг 6: B4-5 — click БЕЗ impression (другой decisionId) ─────────
echo "--- 6. B4-5: Click без impression (другой decisionId) ---"
echo "Отправляем click по DECISION_ID_NO_EXPOSURE=$DECISION_ID_NO_EXPOSURE"
echo "(для этого decisionId не было impression)"
BATCH_6=$(curl -s -X POST "$BASE_URL/api/events/batch" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d "{
    \"events\": [
      {
        \"eventId\": \"evt_click_no_exp_${RUN_TS}\",
        \"decisionId\": \"$DECISION_ID_NO_EXPOSURE\",
        \"eventType\": \"click\",
        \"timestamp\": \"$NOW\",
        \"properties\": {}
      }
    ]
  }")
echo "$BATCH_6"
echo "Событие принято в хранилище, но при расчёте отчёта"
echo "click без impression будет отфильтрован (read-time атрибуция, B4-5)"
echo ""

# ── Шаг 7: Валидный purchase (с обязательными полями) ────────────────
echo "--- 7. Валидный purchase (для метрик отчёта) ---"
BATCH_7=$(curl -s -X POST "$BASE_URL/api/events/batch" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d "{
    \"events\": [
      {
        \"eventId\": \"evt_purchase_${RUN_TS}_001\",
        \"decisionId\": \"$DECISION_ID\",
        \"eventType\": \"purchase\",
        \"timestamp\": \"$FIVE_SEC_LATER\",
        \"properties\": { \"amount\": 99.90, \"currency\": \"RUB\" }
      }
    ]
  }")
echo "$BATCH_7"
echo "Ожидание: accepted=1"
echo ""

# ── Шаг 8: События с properties для сегментации (Part 8) ─────────────
echo "--- 8. Part 8: События с properties (country, platform) для сегментации ---"
BATCH_8=$(curl -s -X POST "$BASE_URL/api/events/batch" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d "{
    \"events\": [
      {
        \"eventId\": \"evt_imp_ru_${RUN_TS}\",
        \"decisionId\": \"$DECISION_ID\",
        \"eventType\": \"impression\",
        \"timestamp\": \"$NOW\",
        \"properties\": { \"country\": \"RU\", \"platform\": \"ios\" }
      },
      {
        \"eventId\": \"evt_click_ru_${RUN_TS}\",
        \"decisionId\": \"$DECISION_ID\",
        \"eventType\": \"click\",
        \"timestamp\": \"$FIVE_SEC_LATER\",
        \"properties\": { \"country\": \"RU\", \"platform\": \"ios\" }
      },
      {
        \"eventId\": \"evt_imp_kz_${RUN_TS}\",
        \"decisionId\": \"$DECISION_ID\",
        \"eventType\": \"impression\",
        \"timestamp\": \"$NOW\",
        \"properties\": { \"country\": \"KZ\", \"platform\": \"android\" }
      },
      {
        \"eventId\": \"evt_click_kz_${RUN_TS}\",
        \"decisionId\": \"$DECISION_ID\",
        \"eventType\": \"click\",
        \"timestamp\": \"$FIVE_SEC_LATER\",
        \"properties\": { \"country\": \"KZ\", \"platform\": \"android\" }
      }
    ]
  }")
echo "$BATCH_8"
echo "Ожидание: accepted=4. В отчёте (06) с segmentBy=country появятся сегменты RU, KZ."
echo ""

echo "=== 05. DONE ==="
echo ""
echo "Отправлены события:"
echo "  ✓ impression (evt_imp_001) — для DECISION_ID"
echo "  ✓ click (evt_click_001) — после impression"
echo "  ✓ purchase (evt_purchase_001) — с amount/currency"
echo "  ✓ impression+click с country=RU, platform=ios (Part 8)"
echo "  ✓ impression+click с country=KZ, platform=android (Part 8)"
echo "  ✗ nonexistent_type — отклонён (B4-1)"
echo "  ✗ purchase без полей — отклонён (B4-2)"
echo "  ✗ дубликат evt_imp_001 — дедуп (B4-3)"
echo "  ⚠ click без impression — принят, но не атрибутирован (B4-5)"
