#!/bin/bash
# نگه‌دارنده سرور و تونل — اگر پروسه‌ای کرش کند، خودکار بالا می‌آید
cd "$(dirname "$0")/.." || exit 1
ROOT="$PWD"

echo "🛡️ Supervisor started at $(date)"

# سرور
(
  while true; do
    echo "[$(date '+%H:%M:%S')] ▶️ starting server..."
    node server.js >> "$ROOT/logs/server.log" 2>&1
    echo "[$(date '+%H:%M:%S')] ⚠️ server exited, restarting in 3s"
    sleep 3
  done
) &
SERVER_PID=$!

# تونل
(
  while true; do
    echo "[$(date '+%H:%M:%S')] ▶️ starting tunnel..."
    /tmp/cloudflared tunnel --url http://localhost:3000 --no-autoupdate >> "$ROOT/logs/tunnel.log" 2>&1
    echo "[$(date '+%H:%M:%S')] ⚠️ tunnel exited, restarting in 3s"
    sleep 3
  done
) &
TUNNEL_PID=$!

# بات
if [ -n "$BOT_TOKEN" ] && grep -q "BOT_TOKEN=9" .env 2>/dev/null; then
  (
    while true; do
      echo "[$(date '+%H:%M:%S')] ▶️ starting bot..."
      node bot.js >> "$ROOT/logs/bot.log" 2>&1
      echo "[$(date '+%H:%M:%S')] ⚠️ bot exited, restarting in 5s"
      sleep 5
    done
  ) &
  BOT_PID=$!
fi

trap 'kill $SERVER_PID $TUNNEL_PID $BOT_PID 2>/dev/null; exit 0' INT TERM
wait
