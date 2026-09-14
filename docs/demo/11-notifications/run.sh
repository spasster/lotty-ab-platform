#!/usr/bin/env bash
set -uo pipefail
source "$(dirname "$0")/../env.sh"

echo "=== 11. Notifications — Telegram + Email ==="
echo ""

# ── Предусловия ──────────────────────────────────────────────────────
echo "Предусловия:"
echo "  1. Telegram ЛС: в .env задан TELEGRAM_BOT_TOKEN (от @BotFather); в env.sh — TELEGRAM_CHAT_ID"
echo "  2. Email ЛС (опционально): в .env заданы SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, MAIL_FROM"
echo "  3. Telegram-канал команды (опционально): в env.sh задан TEAM_NOTIFICATION_CHANNEL_ID (chat_id группы/канала, бот добавлен)"
echo "  4. Оба канала независимы: если у пользователя настроены и Telegram, и email — придёт в оба"
echo ""

if [ -z "$TELEGRAM_CHAT_ID" ]; then
  echo "⚠  TELEGRAM_CHAT_ID не задан в env.sh!"
  echo "   Узнать: отправьте /start боту @userinfobot"
  echo "   Затем: export TELEGRAM_CHAT_ID=<ваш_id>"
  echo ""
  echo "   Продолжаем без привязки Telegram (демо webhook-привязки)."
  echo ""
fi

# ── Шаг 1: Логин → получаем telegramToken и ADMIN_TOKEN ─────────────
echo "--- 1. Логин администратора → получаем telegramToken ---"
LOGIN_RESP=$(curl -s -X POST "$BASE_URL/api/auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"email\": \"$ADMIN_EMAIL\", \"password\": \"$ADMIN_PASSWORD\"}")

ADMIN_TOKEN=$(echo "$LOGIN_RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('accessToken',''))")
export ADMIN_TOKEN
TG_TOKEN=$(echo "$LOGIN_RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('telegramToken',''))")
echo "telegramToken=$TG_TOKEN"
echo ""
echo "В продакшене пользователь отправляет боту: /start $TG_TOKEN"
echo "Мы симулируем это через webhook."
echo ""

# ── Шаг 1b: Включаем админу email-уведомления ─────────────────────────
NOTIF_EMAIL="${NOTIFICATION_EMAIL:-$ADMIN_EMAIL}"
if [ -n "$NOTIF_EMAIL" ]; then
  echo "--- 1b. Включаем email-уведомления для админа (адрес: $NOTIF_EMAIL) ---"
  curl -s -X PATCH "$BASE_URL/api/users/me/notification-settings" \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer $ADMIN_TOKEN" \
    -d "{\"email\": {\"enabled\": true, \"address\": \"$NOTIF_EMAIL\"}}" | python3 -m json.tool || true
  echo ""
  echo "Админ будет получать уведомления на $NOTIF_EMAIL (если в .env настроен SMTP)."
  echo ""
else
  echo "--- 1b. Пропуск (NOTIFICATION_EMAIL и ADMIN_EMAIL не заданы) ---"
  echo ""
fi

# ── Шаг 2: Привязка Telegram через webhook ──────────────────────────
if [ -n "$TELEGRAM_CHAT_ID" ] && [ -n "$TG_TOKEN" ]; then
  echo "--- 2. Привязка: POST /telegram/webhook (симуляция /start) ---"
  LINK_RESP=$(curl -s -X POST "$BASE_URL/telegram/webhook" \
    -H "Content-Type: application/json" \
    -d "{
      \"message\": {
        \"from\": { \"id\": $TELEGRAM_CHAT_ID },
        \"text\": \"/start $TG_TOKEN\"
      }
    }")
  echo "$LINK_RESP" | python3 -m json.tool
  echo ""
  echo "Ожидание: {\"ok\": true}"
  echo "Telegram аккаунт привязан к пользователю admin."
  echo ""
else
  echo "--- 2. Пропуск привязки (нет TELEGRAM_CHAT_ID или telegramToken) ---"
  echo ""
fi

# ── Шаг 2b: Telegram-канал уведомлений команды (опционально) ──────────
if [ -n "${TEAM_NOTIFICATION_CHANNEL_ID:-}" ] && [ -n "${TEAM_ID:-}" ]; then
  echo "--- 2b. Настраиваем Telegram-канал команды (PATCH /api/teams/:id) ---"
  if [ -z "${ADMIN_TOKEN:-}" ]; then
    ADMIN_TOKEN=$(curl -s -X POST "$BASE_URL/api/auth/login" \
      -H "Content-Type: application/json" \
      -d "{\"email\": \"$ADMIN_EMAIL\", \"password\": \"$ADMIN_PASSWORD\"}" | python3 -c "import sys,json; print(json.load(sys.stdin).get('accessToken',''))")
  fi
  curl -s -X PATCH "$BASE_URL/api/teams/$TEAM_ID" \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer $ADMIN_TOKEN" \
    -d "{\"notificationChannelId\": \"$TEAM_NOTIFICATION_CHANNEL_ID\", \"notificationChannelType\": \"telegram\"}" | python3 -m json.tool || true
  echo "Telegram-канал команды: $TEAM_NOTIFICATION_CHANNEL_ID"
  echo ""
else
  echo "--- 2b. Пропуск (TEAM_NOTIFICATION_CHANNEL_ID или TEAM_ID не заданы) ---"
  echo ""
fi

# ── Шаг 3: Также привязываем experimenter ────────────────────────────
echo "--- 3. Получаем telegramToken для experimenter ---"
EXP_LOGIN_RESP=$(curl -s -X POST "$BASE_URL/api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"email": "experimenter@demo.com", "password": "demo123456"}')
EXP_TG_TOKEN=$(echo "$EXP_LOGIN_RESP" | python3 -c "import sys,json; print(json.load(sys.stdin).get('telegramToken',''))")
echo "experimenter telegramToken=$EXP_TG_TOKEN"
echo "(в реальности experimenter отправляет /start $EXP_TG_TOKEN своему боту)"
echo ""

# ── Шаг 3.5: Флаг для демо уведомлений (не конфликтует с button_color) ─
echo "--- 3.5. Создаём флаг notification_demo (если ещё нет) ---"
curl -s -X POST "$BASE_URL/api/flags" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -d '{
    "key": "notification_demo",
    "type": "string",
    "defaultValue": "off",
    "description": "Флаг для демо уведомлений (шаг 11)"
  }' | python3 -m json.tool 2>/dev/null || true
echo ""

# ── Cleanup: завершаем любой running/paused notification_demo эксперимент ─
# Используем прямой MongoDB update (bypass API state machine) — надёжнее для cleanup
CLEANUP_COUNT=$(docker exec ab-mongodb mongosh mongodb://localhost:27017/ab-platform --quiet --eval \
  "var r=db.experiments.updateMany({flagKey:'notification_demo',status:{\$in:['running','paused']}},{\$set:{status:'completed','completedAt':new Date()}});print(r.modifiedCount);" \
  2>/dev/null || echo "0")
if [ "$CLEANUP_COUNT" -gt "0" ] 2>/dev/null; then
  echo "  [cleanup] завершено экспериментов: $CLEANUP_COUNT"
else
  echo "  [cleanup] нет активных экспериментов для очистки"
fi

# ── Шаг 4: Триггерим уведомления ────────────────────────────────────
echo "--- 4. Создаём тестовый эксперимент (триггер: experiment.created) ---"
NOTIF_EXP=$(curl -s -X POST "$BASE_URL/api/experiments" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $EXPERIMENTER_TOKEN" \
  -d "{
    \"name\": \"Notification Demo Experiment\",
    \"description\": \"Эксперимент для демо уведомлений\",
    \"flagKey\": \"notification_demo\",
    \"teamId\": \"$TEAM_ID\",
    \"trafficAllocation\": 100,
    \"variants\": [
      { \"name\": \"A\", \"value\": \"green\", \"weight\": 50, \"isControl\": true },
      { \"name\": \"B\", \"value\": \"blue\", \"weight\": 50 }
    ],
    \"metrics\": [
      { \"metricKey\": \"impressions\", \"isPrimary\": false, \"isGuardrail\": false },
      { \"metricKey\": \"error_rate\", \"isPrimary\": false, \"isGuardrail\": true, \"threshold\": 5, \"action\": \"pause\", \"windowMinutes\": 1 }
    ]
  }")
NOTIF_EXP_ID=$(echo "$NOTIF_EXP" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('id', d.get('_id','')) if 'statusCode' not in d else '')")
if [ -z "$NOTIF_EXP_ID" ]; then
  echo "Ошибка создания эксперимента. Ответ API:"
  echo "$NOTIF_EXP" | python3 -m json.tool
  echo ""
else
  echo "Создан эксперимент: $NOTIF_EXP_ID"
fi
echo "→ Триггер: experiment.created (уведомление админам)"
echo ""

if [ -n "$NOTIF_EXP_ID" ]; then
  echo "--- 5. Request review (триггер: experiment.review_requested) ---"
  curl -s -X POST "$BASE_URL/api/experiments/$NOTIF_EXP_ID/request-review" \
    -H "Authorization: Bearer $EXPERIMENTER_TOKEN" > /dev/null
  echo "→ Триггер: experiment.review_requested (уведомление approvers команды)"
  echo ""

  echo "--- 6. Approve (триггер: experiment.approved) ---"
  curl -s -X POST "$BASE_URL/api/experiments/$NOTIF_EXP_ID/approve" \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer $APPROVER_TOKEN" \
    -d '{"comment": "ok"}' > /dev/null
  echo "→ Триггер: experiment.approved (уведомление владельцу)"
  echo ""

  echo "--- 7. Start (триггер: experiment.started) ---"
  START_RESP=$(curl -s -X POST "$BASE_URL/api/experiments/$NOTIF_EXP_ID/start" \
    -H "Authorization: Bearer $APPROVER_TOKEN")
  START_STATUS=$(echo "$START_RESP" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('status','?'))" 2>/dev/null)
  if [ "$START_STATUS" = "running" ]; then
    echo "→ Триггер: experiment.started"
  else
    echo "  start: $START_STATUS — $(echo "$START_RESP" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('message', d))" 2>/dev/null)"
  fi
  echo ""

  # ── Шаг 8: Получаем decisions для флага notification_demo ─────────
  echo "--- 8. Получаем decisions (для событий и guardrail) ---"
  RUN_TS=$(date +%s | tr -d '\n')
  NOTIF_DECISIONS=()
  for i in $(seq 1 5); do
    D=$(curl -s -X POST "$BASE_URL/api/decide" \
      -H "Content-Type: application/json" \
      -H "Authorization: Bearer $ADMIN_TOKEN" \
      -d "{
        \"subjectId\": \"notif_user_${RUN_TS}_$i\",
        \"flagKeys\": [\"notification_demo\"]
      }")
    DID=$(echo "$D" | python3 -c "
import sys,json
d = json.load(sys.stdin)
decs = d.get('decisions', d.get('results', [d]))
print(decs[0]['decisionId'] if isinstance(decs, list) and decs else d.get('decisionId',''))" 2>/dev/null)
    if [ -n "$DID" ]; then
      NOTIF_DECISIONS+=("$DID")
      echo "  notif_user_${RUN_TS}_$i → decisionId=$DID"
    fi
  done
  echo ""

  # ── Шаг 9: Отправляем события (impressions + errors → error_rate > 5%) ─
  echo "--- 9. Отправляем события: impressions + errors (error_rate >> 5%) ---"
  NOW=$(date -u +"%Y-%m-%dT%H:%M:%S.000Z" | tr -d '\n')
  EVENTS_JSON="["
  EVENT_NUM=1
  for DID in "${NOTIF_DECISIONS[@]}"; do
    EVENTS_JSON="$EVENTS_JSON
    {\"eventId\":\"notif_imp_${RUN_TS}_${EVENT_NUM}\",\"decisionId\":\"$DID\",\"eventType\":\"impression\",\"timestamp\":\"$NOW\",\"properties\":{}},
    {\"eventId\":\"notif_err_${RUN_TS}_${EVENT_NUM}a\",\"decisionId\":\"$DID\",\"eventType\":\"error\",\"timestamp\":\"$NOW\",\"properties\":{\"error_code\":\"500\"}},
    {\"eventId\":\"notif_err_${RUN_TS}_${EVENT_NUM}b\",\"decisionId\":\"$DID\",\"eventType\":\"error\",\"timestamp\":\"$NOW\",\"properties\":{\"error_code\":\"502\"}},
    {\"eventId\":\"notif_err_${RUN_TS}_${EVENT_NUM}c\",\"decisionId\":\"$DID\",\"eventType\":\"error\",\"timestamp\":\"$NOW\",\"properties\":{\"error_code\":\"503\"}},"
    EVENT_NUM=$((EVENT_NUM + 1))
  done
  EVENTS_JSON="${EVENTS_JSON%,}]"
  BATCH_FILE=$(mktemp)
  echo "{\"events\": $EVENTS_JSON}" > "$BATCH_FILE"
  BATCH_RESP=$(curl -s -X POST "$BASE_URL/api/events/batch" \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer $ADMIN_TOKEN" \
    -d @"$BATCH_FILE")
  rm -f "$BATCH_FILE"
  ACCEPTED=$(echo "$BATCH_RESP" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('accepted',-1))" 2>/dev/null)
  echo "→ accepted=$ACCEPTED (impressions + errors → error_rate > 5%)"
  echo ""

  # ── Шаг 10: Ждём срабатывания guardrail cron (1 мин) ────────────────
  echo "--- 10. Ждём срабатывания guardrail cron (65 секунд) ---"
  echo "    Guardrails проверяются раз в минуту."
  for i in $(seq 1 13); do
    sleep 5
    printf "    [%02d/65 сек]\r" $((i * 5))
  done
  echo ""
  echo ""

  # ── Шаг 11: Проверяем статус (paused) и changelog ──────────────────
  echo "--- 11. Проверяем статус эксперимента ---"
  NOTIF_STATUS=$(curl -s -X GET "$BASE_URL/api/experiments/$NOTIF_EXP_ID" \
    -H "Authorization: Bearer $ADMIN_TOKEN")
  CURRENT_STATUS=$(echo "$NOTIF_STATUS" | python3 -c "import sys,json; print(json.load(sys.stdin).get('status','?'))" 2>/dev/null)
  echo "Текущий статус: $CURRENT_STATUS"
  if [ "$CURRENT_STATUS" = "paused" ]; then
    echo "✓ Guardrail сработал, эксперимент на паузе (guardrail.triggered + experiment.paused)"
  else
    echo "  Если статус не paused, подождите и проверьте: curl -s $BASE_URL/api/experiments/$NOTIF_EXP_ID | python3 -m json.tool"
  fi
  echo ""
  echo "Changelog (последняя запись):"
  curl -s -X GET "$BASE_URL/api/experiments/$NOTIF_EXP_ID/changelog" \
    -H "Authorization: Bearer $ADMIN_TOKEN" | python3 -c "
import sys,json
d=json.load(sys.stdin)
entries=d if isinstance(d,list) else d.get('entries',d.get('changelog',[]))
if entries:
  e=entries[0]
  print('  action=%s comment=%s' % (e.get('action',''), e.get('comment','')[:60]))
else:
  print('  (пусто)')
" 2>/dev/null || true
  echo ""
else
  echo "--- 5–11. Пропуск (эксперимент не создан) ---"
  echo ""
fi

echo ""
if [ -n "$TELEGRAM_CHAT_ID" ]; then
  echo "Проверьте Telegram — должны прийти уведомления о:"
  echo "  1. experiment.created"
  echo "  2. experiment.review_requested"
  echo "  3. experiment.approved"
  echo "  4. experiment.started"
  echo "  5. guardrail.triggered"
  echo "  6. experiment.paused"
fi
echo ""
echo "Если настроен email (SMTP или RESEND_API_KEY в .env + PATCH .../notification-settings с email.enabled=true),"
echo "те же уведомления придут и на почту — оба канала работают одновременно."
echo ""
if [ -z "$TELEGRAM_CHAT_ID" ]; then
  echo "TELEGRAM_CHAT_ID не задан — уведомления логируются, но в Telegram не доставляются."
  echo "Проверьте логи: docker compose logs backend | grep -i notification"
fi
echo ""

# ── Справка: все поддерживаемые триггеры ─────────────────────────────
echo "--- Справка: все поддерживаемые триггеры уведомлений ---"
echo ""
echo "Жизненный цикл эксперимента:"
echo "  • experiment.created"
echo "  • experiment.review_requested"
echo "  • experiment.approved"
echo "  • experiment.rejected"
echo "  • experiment.started"
echo "  • experiment.paused"
echo "  • experiment.resumed"
echo "  • experiment.completed"
echo "  • experiment.archived"
echo ""
echo "Guardrails:"
echo "  • guardrail.triggered (severity: critical)"
echo ""
echo "Качество данных:"
echo "  • data_quality.issue"
echo "  • traffic.imbalance"
echo "  • events.high_rejection_rate"
echo ""
echo "Напоминания:"
echo "  • experiment.paused_long"
echo "  • experiment.insufficient_data"
echo ""

echo "--- Получатели уведомлений ---"
echo ""
echo "  • Админы: получают ВСЕ уведомления"
echo "  • Владелец эксперимента: получает уведомления о своих экспериментах"
echo "  • Approvers команды: получают review_requested для экспериментов своей команды"
echo "  • Telegram-канал команды: одно сообщение на событие (если у команды задан notificationChannelId)"
echo ""
echo "  Каналы доставки для каждого получателя (оба независимо, если настроены):"
echo "  • Telegram ЛС: если привязан chat_id (telegram.enabled=true, chatId задан)"
echo "  • Email ЛС:    если включены (email.enabled=true); адрес из email.address или основной email аккаунта"
echo ""

echo "--- Настройка email-уведомлений ---"
echo ""
echo "  Вариант A — Resend (если Gmail SMTP даёт Connection timeout из Docker/домашнего IP):"
echo "    Зарегистрируйся на https://resend.com, создай API Key."
echo "    В ab-service/.env: RESEND_API_KEY=re_xxxx"
echo "    Письма пойдут через HTTPS, блокировки SMTP не мешают."
echo ""
echo "  Вариант B — SMTP (Gmail и т.д.): в ab-service/.env:"
echo "       SMTP_HOST=smtp.gmail.com"
echo "       SMTP_PORT=465"
echo "       SMTP_SECURE=true"
echo "       SMTP_USER=your@gmail.com"
echo "       SMTP_PASSWORD=App Password"
echo "       MAIL_FROM=your@gmail.com"
echo ""
echo "  2. Через API включить для пользователя:"
echo "       PATCH /api/users/me/notification-settings"
echo "       { \"email\": { \"enabled\": true, \"address\": \"user@example.com\" } }"
echo "     Если address не указан — письмо придёт на основной email учётной записи."
echo ""

echo "=== 11. DONE ==="
