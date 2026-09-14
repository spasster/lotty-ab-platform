#!/usr/bin/env bash
# Bad scenario: N decide calls, then for each decisionId send impressions + errors so error_rate > 5%.
# Result: guardrail triggers (cron every minute), experiment pauses, notifications sent.
# Usage: ./scripts/send-events-guardrail-trigger.sh
# Env: BASE_URL, LOGIN_EMAIL, LOGIN_PASSWORD, FLAG_KEY, N (default 15)

set -e
BASE_URL="${BASE_URL:-http://localhost:3000}"
EMAIL="${LOGIN_EMAIL:-admin@example.com}"
PASSWORD="${LOGIN_PASSWORD:-admin}"
FLAG_KEY="${FLAG_KEY:-checkout_btn}"
N="${N:-15}"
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
echo "Logged in. Sending $N decide + events (high error_rate to trigger guardrail)."

for i in $(seq 1 "$N"); do
  SUBJECT_ID="bad_user_${TS}_${i}"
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
  # 4 impressions + 2 errors per decision -> error_rate = 2/4 = 50% > 5%
  BODY=$(cat <<EOF
{
  "events": [
    { "eventId": "evt_bad_${TS}_${i}_imp1", "decisionId": "${DECISION_ID}", "eventType": "impression", "timestamp": "${ISO_TS}" },
    { "eventId": "evt_bad_${TS}_${i}_imp2", "decisionId": "${DECISION_ID}", "eventType": "impression", "timestamp": "${ISO_TS}" },
    { "eventId": "evt_bad_${TS}_${i}_imp3", "decisionId": "${DECISION_ID}", "eventType": "impression", "timestamp": "${ISO_TS}" },
    { "eventId": "evt_bad_${TS}_${i}_imp4", "decisionId": "${DECISION_ID}", "eventType": "impression", "timestamp": "${ISO_TS}" },
    { "eventId": "evt_bad_${TS}_${i}_err1", "decisionId": "${DECISION_ID}", "eventType": "error", "timestamp": "${ISO_TS}", "properties": { "error_code": "ERR_TEST" } },
    { "eventId": "evt_bad_${TS}_${i}_err2", "decisionId": "${DECISION_ID}", "eventType": "error", "timestamp": "${ISO_TS}", "properties": { "error_code": "ERR_TEST" } }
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

echo ""
echo "Done. Wait 1-2 minutes for guardrail cron to run."
echo "Then check: experiment status = paused, server logs for guardrail message, notifications (admins + experiment owner)."
