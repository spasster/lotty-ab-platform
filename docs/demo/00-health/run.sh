#!/usr/bin/env bash
set -uo pipefail
source "$(dirname "$0")/../env.sh"

echo "=== 00. Health & Readiness (B1, B9-1, B9-2) ==="
echo ""

# ── B9-2: Liveness ──────────────────────────────────────────────────────
echo "--- GET /health (liveness) ---"
curl -s "$BASE_URL/health" | python3 -m json.tool
# Ожидание: {"status": "ok", "timestamp": "..."}
echo ""

# ── B9-1: Readiness ─────────────────────────────────────────────────────
echo "--- GET /ready (readiness) ---"
curl -s "$BASE_URL/ready" | python3 -m json.tool
# Ожидание: {"status": "ready", "checks": {"database": true, "uptime": ...}}
echo ""

# ── B1: Swagger доступен ────────────────────────────────────────────────
echo "--- Swagger UI доступен ---"
STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$BASE_URL/api/docs")
echo "Swagger /api/docs HTTP status: $STATUS"
# Ожидание: 200
echo ""

# ── Prometheus metrics endpoint ─────────────────────────────────────────
echo "--- GET /metrics (Prometheus) ---"
curl -s "$BASE_URL/metrics" | head -5
# Ожидание: # HELP / # TYPE строки с метриками
echo ""
echo "..."
echo ""

echo "=== 00. DONE ==="
