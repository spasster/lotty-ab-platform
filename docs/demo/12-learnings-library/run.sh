#!/usr/bin/env bash
set -uo pipefail
source "$(dirname "$0")/../env.sh"

echo "=== 12. Learnings Library ==="
echo ""

# ── Проверка токена ─────────────────────────────────────────────────
if [ -z "${ADMIN_TOKEN:-}" ]; then
  echo "Ошибка: ADMIN_TOKEN не задан."
  echo "Выполните: source docs/demo/01-users-and-teams/run.sh"
  echo "Затем:     source docs/demo/env.sh"
  exit 1
fi
if [ -z "${TEAM_ID:-}" ]; then
  echo "Предупреждение: TEAM_ID не задан (скрипт 01 не выполнен?). Создание эксперимента может использовать teamId: null."
fi
echo ""

# ── Шаг 1: Создание флага для демо ───────────────────────────────────
echo "--- 1. Создание флага learning_demo ---"
FLAG_RESP=$(curl -s -X POST "$BASE_URL/api/flags" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d '{
    "key": "learning_demo",
    "type": "string",
    "defaultValue": "control",
    "description": "Флаг для демо Learnings Library"
  }')
if echo "$FLAG_RESP" | python3 -c "import sys,json; d=json.load(sys.stdin); sys.exit(0 if d.get('key')=='learning_demo' or d.get('id') else 1)" 2>/dev/null; then
  echo "Флаг learning_demo создан или уже существует."
else
  echo "$FLAG_RESP" | python3 -m json.tool
fi
echo ""

# ── Функция: создать эксперимент, довести до running, завершить с learning ─
run_one_experiment() {
  local NAME="$1"
  local DECISION="$2"
  local COMMENT="$3"
  local HYPOTHESIS="$4"
  local TAGS_JSON="$5"
  local NOTES="$6"
  local REPORT_URL="${7:-}"
  local WINNER_VARIANT_ID="${8:-}"

  echo "--- Эксперимент: $NAME (decision=$DECISION) ---"
  export _E_NAME="$NAME" _E_HYPOTHESIS="$HYPOTHESIS" _E_TAGS_JSON="$TAGS_JSON" _E_NOTES="$NOTES" _E_REPORT_URL="$REPORT_URL"
  CREATE_BODY=$(python3 << 'PY'
import os, json
d = {
  "name": os.environ["_E_NAME"],
  "description": "Демо Learnings Library",
  "flagKey": "learning_demo",
  "trafficAllocation": 100,
  "targetingExpression": "country == \"RU\"",
  "metricPresetId": "standard_engagement",
  "hypothesis": os.environ["_E_HYPOTHESIS"],
  "tags": json.loads(os.environ["_E_TAGS_JSON"]),
  "notes": os.environ.get("_E_NOTES") or None,
  "variants": [
    {"name": "control", "value": "control", "weight": 50, "isControl": True},
    {"name": "treatment", "value": "treatment", "weight": 50},
  ],
}
if os.environ.get("TEAM_ID"):
  d["teamId"] = os.environ["TEAM_ID"]
if os.environ.get("_E_REPORT_URL"):
  d["reportUrl"] = os.environ["_E_REPORT_URL"]
# drop None values so API gets clean JSON
d = {k: v for k, v in d.items() if v is not None}
print(json.dumps(d, ensure_ascii=False))
PY
)
  EXP_RESP=$(curl -s -X POST "$BASE_URL/api/experiments" \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer $ADMIN_TOKEN" \
    -d "$CREATE_BODY")
  EID=$(echo "$EXP_RESP" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('id', d.get('_id','')) if 'statusCode' not in d else '')")
  if [ -z "$EID" ]; then
    echo "Не удалось создать эксперимент. Ответ: $EXP_RESP"
    return 1
  fi
  echo "  experimentId=$EID"

  VARIANTS=$(curl -s -X GET "$BASE_URL/api/experiments/$EID/variants" \
    -H "Authorization: Bearer $ADMIN_TOKEN")
  CVID=$(echo "$VARIANTS" | python3 -c "
import sys,json
vs=json.load(sys.stdin)
def vid(v): return v.get('id', v.get('_id',''))
print(next(vid(v) for v in vs if v.get('isControl')))")
  TVID=$(echo "$VARIANTS" | python3 -c "
import sys,json
vs=json.load(sys.stdin)
def vid(v): return v.get('id', v.get('_id',''))
print(next(vid(v) for v in vs if not v.get('isControl')))")

  curl -s -X POST "$BASE_URL/api/experiments/$EID/request-review" \
    -H "Authorization: Bearer $ADMIN_TOKEN" > /dev/null
  curl -s -X POST "$BASE_URL/api/experiments/$EID/approve" \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer $ADMIN_TOKEN" \
    -d '{"comment": "OK"}' > /dev/null
  curl -s -X POST "$BASE_URL/api/experiments/$EID/start" \
    -H "Authorization: Bearer $ADMIN_TOKEN" > /dev/null

  # Complete: только завершение (decision, comment, winnerVariantId). Learning строится из данных эксперимента.
  export _C_DECISION="$DECISION" _C_TVID="$TVID"
  export _C_COMMENT="$COMMENT"
  COMPLETE_BODY=$(python3 << 'PY'
import os, json
d = {
  "decision": os.environ["_C_DECISION"],
  "comment": os.environ["_C_COMMENT"],
}
if d["decision"] == "rollout_winner":
  d["winnerVariantId"] = os.environ["_C_TVID"]
print(json.dumps(d, ensure_ascii=False))
PY
)
  curl -s -X POST "$BASE_URL/api/experiments/$EID/complete" \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer $ADMIN_TOKEN" \
    -d "$COMPLETE_BODY" | python3 -m json.tool | head -20
  echo ""
}

# ── Шаг 2: Эксперимент 1 — rollout_winner (хороший исход) ─────────────
H1="Красная кнопка CTA увеличивает CTR на 12% при той же конверсии."
N1="Раскатали вариант treatment на 100%. Guardrails не срабатывали."
run_one_experiment \
  "Learnings Demo: успешный rollout" \
  "rollout_winner" \
  "Вариант treatment выиграл по CTR. Рекомендуется раскатка." \
  "$H1" \
  '["ui", "ctr", "rollout"]' \
  "$N1" \
  "https://example.com/report/learnings-demo-1"

# ── Шаг 3: Эксперимент 2 — rollback (негативный) ─────────────────────
H2="Новый чекаут снижает ошибки оплаты."
N2="Откатились: guardrail по error_rate сработал, рост ошибок в treatment."
run_one_experiment \
  "Learnings Demo: откат из-за метрик" \
  "rollback" \
  "Откат из-за деградации метрик и срабатывания guardrails." \
  "$H2" \
  '["checkout", "rollback", "guardrails"]' \
  "$N2" \
  ""

# ── Шаг 4: Эксперимент 3 — no_effect ────────────────────────────────
H3="Изменение заголовка на лендинге повысит конверсию."
N3="Статистически значимого эффекта не обнаружено. Оставили контроль."
run_one_experiment \
  "Learnings Demo: без эффекта" \
  "no_effect" \
  "Различий между вариантами нет. Оставляем контроль." \
  "$H3" \
  '["copy", "no_effect", "landing"]' \
  "$N3" \
  ""

# ── Итоговое сообщение ────────────────────────────────────────────────
echo "=== 12. DONE ==="
echo ""
echo "Созданы 3 завершённых эксперимента с learning на флаге learning_demo."
echo "Гипотеза и теги заданы при создании эксперимента и подставляются в learning при complete."
echo ""
echo "Откройте в браузере: $BASE_URL/api/learnings/ui"
echo "  1. Вставьте JWT в поле (например: echo \$ADMIN_TOKEN или скопируйте из Swagger после логина)."
echo "  2. Нажмите «Поиск» — в таблице появятся три learning."
echo "  3. Фильтр «Результат»: rollout_winner / rollback / no_effect. Фильтр «Флаг»: learning_demo."
echo "  4. Клик по строке — детали (гипотеза из создания эксперимента, заметки, guardrails, ссылки)."
echo "  5. Поиск по подстроке (напр. «эффект», «rollout»). Кнопка «Похожие эксперименты»."
echo ""
