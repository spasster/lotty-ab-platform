#!/usr/bin/env bash
set -uo pipefail
source "$(dirname "$0")/../env.sh"

echo "=== 06. Reports (B6-1..B6-5) ==="
echo ""

FROM=$(date -u -v-1H +"%Y-%m-%dT%H:%M:%S.000Z" 2>/dev/null || date -u -d "-1 hour" +"%Y-%m-%dT%H:%M:%S.000Z")
TO=$(date -u -v+1H +"%Y-%m-%dT%H:%M:%S.000Z" 2>/dev/null || date -u -d "+1 hour" +"%Y-%m-%dT%H:%M:%S.000Z")

# ── Шаг 1: B6-1, B6-2, B6-3 — отчёт по периоду и вариантам ─────────
echo "--- 1. B6-1/B6-2/B6-3: Отчёт с фильтром по периоду ---"
echo "Период: from=$FROM  to=$TO"
echo ""
REPORT=$(curl -s -X GET "$BASE_URL/api/experiments/$EXPERIMENT_ID/report?from=$FROM&to=$TO" \
  -H "Authorization: Bearer $ADMIN_TOKEN")
echo "$REPORT" | python3 -m json.tool
echo ""
echo "Ожидание:"
echo "  - B6-1: Отчёт перестраивается по периоду from/to"
echo "  - B6-2: Разбивка по вариантам (control, treatment)"
echo "  - B6-3: Метрики из конфигурации (impressions, clicks, ctr, error_rate)"
echo "  - Part 8: В теле есть dataQuality (totalEvents, attributedEvents, attributionRate, trafficBalance)"
echo ""
echo "dataQuality из отчёта:"
echo "$REPORT" | python3 -c "
import sys, json
d = json.load(sys.stdin)
dq = d.get('dataQuality', {})
if dq:
    print(f'  totalEvents={dq.get(\"totalEvents\")}, attributedEvents={dq.get(\"attributedEvents\")}, attributionRate={dq.get(\"attributionRate\")}')
    for tb in dq.get('trafficBalance', [])[:3]:
        print(f'  variant {tb.get(\"variantName\")}: expected={tb.get(\"expectedPercent\")}%, actual={tb.get(\"actualPercent\")}%, deviation={tb.get(\"deviation\")}%')
else:
    print('  (нет dataQuality)')
"
echo ""

# ── Шаг 2: Отчёт за узкий период (должен быть пуст или с 0) ─────────
echo "--- 2. B6-1: Отчёт за пустой период (вчера) ---"
YESTERDAY_FROM=$(date -u -v-25H +"%Y-%m-%dT%H:%M:%S.000Z" 2>/dev/null || date -u -d "-25 hours" +"%Y-%m-%dT%H:%M:%S.000Z")
YESTERDAY_TO=$(date -u -v-24H +"%Y-%m-%dT%H:%M:%S.000Z" 2>/dev/null || date -u -d "-24 hours" +"%Y-%m-%dT%H:%M:%S.000Z")
echo "Период: from=$YESTERDAY_FROM  to=$YESTERDAY_TO"
REPORT_EMPTY=$(curl -s -X GET "$BASE_URL/api/experiments/$EXPERIMENT_ID/report?from=$YESTERDAY_FROM&to=$YESTERDAY_TO" \
  -H "Authorization: Bearer $ADMIN_TOKEN")
echo "$REPORT_EMPTY" | python3 -m json.tool
echo "Ожидание: метрики=0 (нет событий за этот период)"
echo ""

# ── Шаг 2b: Part 8 — отчёт с сегментацией (segmentBy) ─────────────────
echo "--- 2b. Part 8: Отчёт с segmentBy=country (разрезы по свойствам события) ---"
REPORT_SEG=$(curl -s -X GET "$BASE_URL/api/experiments/$EXPERIMENT_ID/report?from=$FROM&to=$TO&segmentBy=country" \
  -H "Authorization: Bearer $ADMIN_TOKEN")
echo "$REPORT_SEG" | python3 -m json.tool
echo ""
echo "Сегменты (ключи):"
echo "$REPORT_SEG" | python3 -c "
import sys, json
d = json.load(sys.stdin)
seg = d.get('segments', {})
print('  ' + ', '.join(seg.keys()) if seg else '  (нет segments или пусто)')
"
echo "Ожидание: в segments есть ключи по значениям country (RU, KZ и т.д.), если в 05 отправляли события с properties.country."
echo "Постоянная ссылка на отчёт: GET .../report?from=...&to=... (и &segmentBy=... при необходимости)."
echo ""

# ── Шаг 2c: Part 8 — экспорт отчёта в CSV ─────────────────────────────
echo "--- 2c. Part 8: Экспорт отчёта в CSV ---"
CSV_FILE=$(mktemp)
HTTP_CODE=$(curl -s -w "%{http_code}" -o "$CSV_FILE" -X GET "$BASE_URL/api/experiments/$EXPERIMENT_ID/report/export?from=$FROM&to=$TO" \
  -H "Authorization: Bearer $ADMIN_TOKEN")
echo "HTTP $HTTP_CODE, сохранено в $CSV_FILE"
echo "Первые 8 строк:"
head -8 "$CSV_FILE"
echo ""
echo "Ожидание: HTTP 200, Content-Type: text/csv. В начале CSV: Experiment, Hypothesis, Period; затем таблица variant_id, variant_name, is_control, метрики."
rm -f "$CSV_FILE"
echo ""

# ── Шаг 3: B6-4, B6-5 — завершение эксперимента с решением ──────────
echo "--- 3. B6-4/B6-5: Complete с решением и обоснованием ---"
COMPLETE_RESPONSE=$(curl -s -X POST "$BASE_URL/api/experiments/$EXPERIMENT_ID/complete" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d "{
    \"decision\": \"rollout_winner\",
    \"winnerVariantId\": \"$TREATMENT_VARIANT_ID\",
    \"comment\": \"Вариант red показал рост CTR на 12% без деградации guardrails. Рекомендуется раскатка.\"
  }")
echo "$COMPLETE_RESPONSE" | python3 -m json.tool
echo ""
echo "Ожидание: status=completed, completionDecision=rollout_winner"
echo ""

# ── Шаг 4: Проверка сохранённого решения ─────────────────────────────
echo "--- 4. Проверка: GET эксперимента с решением ---"
EXP_FINAL=$(curl -s -X GET "$BASE_URL/api/experiments/$EXPERIMENT_ID" \
  -H "Authorization: Bearer $ADMIN_TOKEN")
echo "$EXP_FINAL" | python3 -m json.tool
echo ""
echo "Проверяем поля:"
echo "$EXP_FINAL" | python3 -c "
import sys,json
e = json.load(sys.stdin)
print(f'  completionDecision: {e.get(\"completionDecision\", \"N/A\")}')
print(f'  completionComment:  {e.get(\"completionComment\", \"N/A\")}')
print(f'  winnerVariantId:    {e.get(\"winnerVariantId\", \"N/A\")}')
print(f'  status:             {e.get(\"status\", \"N/A\")}')
"
echo ""

echo "=== 06. DONE ==="
