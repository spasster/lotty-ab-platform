#!/usr/bin/env bash
set -uo pipefail
source "$(dirname "$0")/../env.sh"

echo "=== 01. Users & Teams (B3-5: роли и аппрувер-группы) ==="
echo ""

# ── Шаг 1: Логин админа ────────────────────────────────────────────────
echo "--- 1. Логин администратора ---"
ADMIN_RESPONSE=$(curl -s -X POST "$BASE_URL/api/auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"email\": \"$ADMIN_EMAIL\", \"password\": \"$ADMIN_PASSWORD\"}")
echo "$ADMIN_RESPONSE" | python3 -m json.tool

ADMIN_TOKEN=$(echo "$ADMIN_RESPONSE" | python3 -c "import sys,json; print(json.load(sys.stdin)['accessToken'])")
export ADMIN_TOKEN
ADMIN_TG_TOKEN=$(echo "$ADMIN_RESPONSE" | python3 -c "import sys,json; print(json.load(sys.stdin).get('telegramToken',''))")
export ADMIN_TG_TOKEN
ADMIN_ID=$(echo "$ADMIN_RESPONSE" | python3 -c "import sys,json; print(json.load(sys.stdin)['user']['id'])")
export ADMIN_ID
echo "ADMIN_TOKEN=$ADMIN_TOKEN"
echo "ADMIN_TG_TOKEN=$ADMIN_TG_TOKEN"
echo "ADMIN_ID=$ADMIN_ID"
echo ""

# ── Шаг 2: Создание experimenter ───────────────────────────────────────
echo "--- 2. Создание пользователя: experimenter ---"
EXP_RESPONSE=$(curl -s -X POST "$BASE_URL/api/users" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d '{
    "email": "experimenter@demo.com",
    "password": "demo123456",
    "name": "Demo Experimenter",
    "role": "experimenter"
  }')
echo "$EXP_RESPONSE" | python3 -m json.tool

EXPERIMENTER_ID=$(echo "$EXP_RESPONSE" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('id', d.get('_id','')))")
if [ -z "$EXPERIMENTER_ID" ]; then
  echo "Пользователь experimenter уже есть (409). Получаем ID из списка."
  USERS_JSON=$(curl -s -X GET "$BASE_URL/api/users" -H "Authorization: Bearer $ADMIN_TOKEN")
  EXPERIMENTER_ID=$(echo "$USERS_JSON" | python3 -c "
import sys,json
users=json.load(sys.stdin)
u=next((x for x in users if x.get('email')=='experimenter@demo.com'), None)
print(u.get('id', u.get('_id','')) if u else '')")
fi
export EXPERIMENTER_ID
echo "EXPERIMENTER_ID=$EXPERIMENTER_ID"
echo ""

# ── Шаг 3: Создание approver ───────────────────────────────────────────
echo "--- 3. Создание пользователя: approver ---"
APR_RESPONSE=$(curl -s -X POST "$BASE_URL/api/users" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d '{
    "email": "approver@demo.com",
    "password": "demo123456",
    "name": "Demo Approver",
    "role": "approver"
  }')
echo "$APR_RESPONSE" | python3 -m json.tool

APPROVER_ID=$(echo "$APR_RESPONSE" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('id', d.get('_id','')))")
if [ -z "$APPROVER_ID" ]; then
  echo "Пользователь approver уже есть (409). Получаем ID из списка."
  [ -z "${USERS_JSON:-}" ] && USERS_JSON=$(curl -s -X GET "$BASE_URL/api/users" -H "Authorization: Bearer $ADMIN_TOKEN")
  APPROVER_ID=$(echo "$USERS_JSON" | python3 -c "
import sys,json
users=json.load(sys.stdin)
u=next((x for x in users if x.get('email')=='approver@demo.com'), None)
print(u.get('id', u.get('_id','')) if u else '')")
fi
export APPROVER_ID
echo "APPROVER_ID=$APPROVER_ID"
echo ""

# ── Шаг 4: Создание viewer ─────────────────────────────────────────────
echo "--- 4. Создание пользователя: viewer ---"
VIEWER_RESPONSE=$(curl -s -X POST "$BASE_URL/api/users" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d '{
    "email": "viewer@demo.com",
    "password": "demo123456",
    "name": "Demo Viewer",
    "role": "viewer"
  }')
echo "$VIEWER_RESPONSE" | python3 -m json.tool

VIEWER_ID=$(echo "$VIEWER_RESPONSE" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('id', d.get('_id','')))")
if [ -z "$VIEWER_ID" ]; then
  USERS_JSON=$(curl -s -X GET "$BASE_URL/api/users" -H "Authorization: Bearer $ADMIN_TOKEN")
  VIEWER_ID=$(echo "$USERS_JSON" | python3 -c "import sys,json; users=json.load(sys.stdin); u=next((x for x in users if x.get('email')=='viewer@demo.com'), None); print(u.get('id', u.get('_id','')) if u else '')")
fi
export VIEWER_ID
echo "VIEWER_ID=$VIEWER_ID"
echo ""

# ── Шаг 5: Создание команды с approver-группой ─────────────────────────
echo "--- 5. Создание команды ---"
TEAM_RESPONSE=$(curl -s -X POST "$BASE_URL/api/teams" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d "{
    \"name\": \"Product Team Alpha\",
    \"description\": \"Основная команда A/B экспериментов\",
    \"approverIds\": [\"$APPROVER_ID\"],
    \"minApprovals\": 1,
    \"memberIds\": [\"$EXPERIMENTER_ID\"]
  }")
echo "$TEAM_RESPONSE" | python3 -m json.tool

TEAM_ID=$(echo "$TEAM_RESPONSE" | python3 -c "
import sys,json
d=json.load(sys.stdin)
if 'statusCode' in d:
  sys.stderr.write('Ошибка API: '+d.get('message','')+'\n')
  sys.exit(1)
print(d.get('id', d.get('_id','')))")
export TEAM_ID
echo "TEAM_ID=$TEAM_ID"
echo ""

# ── Шаг 6: Назначение experimenter в команду ───────────────────────────
echo "--- 6. Назначение experimenter в команду ---"
curl -s -X PATCH "$BASE_URL/api/users/$EXPERIMENTER_ID/team" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d "{\"teamId\": \"$TEAM_ID\"}" | python3 -m json.tool
echo ""

# ── Шаг 7: Проверка — список пользователей ─────────────────────────────
echo "--- 7. Проверка: список пользователей ---"
curl -s -X GET "$BASE_URL/api/users" \
  -H "Authorization: Bearer $ADMIN_TOKEN" | python3 -m json.tool
echo ""

# ── Шаг 8: Логин experimenter (понадобится в следующих сценариях) ──────
echo "--- 8. Логин experimenter ---"
EXP_LOGIN=$(curl -s -X POST "$BASE_URL/api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"email": "experimenter@demo.com", "password": "demo123456"}')
EXPERIMENTER_TOKEN=$(echo "$EXP_LOGIN" | python3 -c "import sys,json; print(json.load(sys.stdin)['accessToken'])")
export EXPERIMENTER_TOKEN
echo "EXPERIMENTER_TOKEN=$EXPERIMENTER_TOKEN"
echo ""

# ── Шаг 9: Логин approver (понадобится в следующих сценариях) ──────────
echo "--- 9. Логин approver ---"
APR_LOGIN=$(curl -s -X POST "$BASE_URL/api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"email": "approver@demo.com", "password": "demo123456"}')
APPROVER_TOKEN=$(echo "$APR_LOGIN" | python3 -c "import sys,json; print(json.load(sys.stdin)['accessToken'])")
export APPROVER_TOKEN
echo "APPROVER_TOKEN=$APPROVER_TOKEN"
echo ""

# ── Шаг 10: Логин viewer (понадобится в негативных сценариях) ─────────
echo "--- 10. Логин viewer ---"
VIEWER_LOGIN=$(curl -s -X POST "$BASE_URL/api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"email": "viewer@demo.com", "password": "demo123456"}')
VIEWER_TOKEN=$(echo "$VIEWER_LOGIN" | python3 -c "import sys,json; print(json.load(sys.stdin)['accessToken'])")
export VIEWER_TOKEN
echo "VIEWER_TOKEN=$VIEWER_TOKEN"
echo ""

echo "=== 01. DONE ==="
echo ""
echo "Созданы:"
echo "  - Admin (из .env): $ADMIN_ID"
echo "  - Experimenter: $EXPERIMENTER_ID"
echo "  - Approver:     $APPROVER_ID"
echo "  - Viewer:       $VIEWER_ID"
echo "  - Team:         $TEAM_ID (minApprovals=1, approver=$APPROVER_ID)"
echo ""
echo "Токены:"
echo "  - ADMIN_TOKEN, EXPERIMENTER_TOKEN, APPROVER_TOKEN, VIEWER_TOKEN"
