#!/usr/bin/env bash
# Общие переменные для всех демо-скриптов.
# Использование: source docs/demo/env.sh

export BASE_URL="http://localhost:3000"

# Логин администратора (из .env при запуске)
export ADMIN_EMAIL="admin@admin.com"
export ADMIN_PASSWORD="admin123456"

# Почта, на которую админу приходят уведомления в демо 11 (если пусто — используется ADMIN_EMAIL)
export NOTIFICATION_EMAIL="brawljizn@gmail.com"

# ── Telegram (заполнить перед запуском 11-notifications) ──────────────
# Узнать свой chat_id: отправить /start боту @userinfobot в Telegram
export TELEGRAM_CHAT_ID="1033007602"

# ── Telegram-канал уведомлений команды (опционально) ─────────────────
# Telegram chat_id группы или канала — одно уведомление на событие.
export TEAM_NOTIFICATION_CHANNEL_ID="-5173923706"

# Токены заполняются скриптами по ходу демо (не затираем при повторном source)
export ADMIN_TOKEN="${ADMIN_TOKEN:-}"
export ADMIN_TG_TOKEN="${ADMIN_TG_TOKEN:-}"
export EXPERIMENTER_TOKEN="${EXPERIMENTER_TOKEN:-}"
export APPROVER_TOKEN="${APPROVER_TOKEN:-}"
export VIEWER_TOKEN="${VIEWER_TOKEN:-}"

# ID-шники, заполняются по мере создания сущностей
export TEAM_ID="${TEAM_ID:-}"
export EXPERIMENTER_ID="${EXPERIMENTER_ID:-}"
export APPROVER_ID="${APPROVER_ID:-}"
export VIEWER_ID="${VIEWER_ID:-}"
export ADMIN_ID="${ADMIN_ID:-}"

# Флаги
export FLAG_KEY="${FLAG_KEY:-}"
export FLAG_KEY_2="${FLAG_KEY_2:-}"

# Эксперименты
export EXPERIMENT_ID="${EXPERIMENT_ID:-}"
export EXPERIMENT_ID_2="${EXPERIMENT_ID_2:-}"
export EXPERIMENT_ID_3="${EXPERIMENT_ID_3:-}"
export CONTROL_VARIANT_ID="${CONTROL_VARIANT_ID:-}"
export TREATMENT_VARIANT_ID="${TREATMENT_VARIANT_ID:-}"

# Решения
export DECISION_ID="${DECISION_ID:-}"
export DECISION_ID_NO_EXPOSURE="${DECISION_ID_NO_EXPOSURE:-}"
