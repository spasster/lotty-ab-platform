#!/usr/bin/env bash
# Good scenario: N decide calls, then for each decisionId send impression + optional click, no errors.
# Result: healthy metrics in report, error_rate = 0, no guardrail trigger.
# Usage: ./scripts/send-events-good.sh
# Env: BASE_URL, LOGIN_EMAIL, LOGIN_PASSWORD, FLAG_KEY, N (default 20)

set -e
BASE_URL="${BASE_URL:-http://localhost:3000}"
EMAIL="${LOGIN_EMAIL:-admin@example.com}"
PASSWORD="${LOGIN_PASSWORD:-admin}"
FLAG_KEY="${FLAG_KEY:-checkout_btn}"
N="${N:-20}"
TS=$(date +%s)

echo "=== 1. Login ==="
LOGIN_RESP=$(curl -s -X POST "$BASE_URL/api/auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\"}")
TOKEN=$(echo "$LOGIN_RESP" | jq -r '.accessToken')
if [ "$TOKEN" = "null" ] || [ -z "$TOKEN" ]; then
  echo "Login failed: $LOGIN_RESP"
  exit 1
fi
echo "Logged in. Sending $N decide + events (good scenario)."

for i in $(seq 1 "$N"); do
  SUBJECT_ID="good_user_${TS}_${i}"
  echo "=== Decide $i/$N subjectId=$SUBJECT_ID ==="
  DECIDE_RESP=$(curl -s -X POST "$BASE_URL/api/decide" \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d "{\"subjectId\":\"$SUBJECT_ID\",\"attributes\":{\"platform\":\"web\"},\"flagKeys\":[\"$FLAG_KEY\"]}")
  DECISION_ID=$(echo "$DECIDE_RESP" | jq -r '.decisions[0].decisionId // empty')
  if [ -z "$DECISION_ID" ]; then
    echo "Decide failed for $SUBJECT_ID: $DECIDE_RESP"
    continue
  fi

  ISO_TS=$(date -u +"%Y-%m-%dT%H:%M:%S.000Z")
  EVT_IMP="evt_good_${TS}_${i}_imp"
  EVT_CLK="evt_good_${TS}_${i}_clk"
  BODY=$(cat <<EOF
{
  "events": [
    {
      "eventId": "${EVT_IMP}",
      "decisionId": "${DECISION_ID}",
      "eventType": "impression",
      "timestamp": "${ISO_TS}"
    },
    {
      "eventId": "${EVT_CLK}",
      "decisionId": "${DECISION_ID}",
      "eventType": "click",
      "timestamp": "${ISO_TS}",
      "properties": { "element_id": "checkout_btn" }
    }
  ]
}
EOF
)
  RESULT=$(curl -s -X POST "$BASE_URL/api/events/batch" \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d "$BODY")
  echo "  decisionId=$DECISION_ID batch: $RESULT"
done

echo "Done. Check report for experiment (from/to = today). error_rate should be 0, no guardrail."
