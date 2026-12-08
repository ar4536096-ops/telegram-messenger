#!/data/data/com.termux/files/usr/bin/bash
# تونل دائمی با reconnect خودکار (localhost.run)
set -u
APP_PORT="${1:-3000}"
LOG="$HOME/lt.log"
c(){ echo -e "\n\033[1;36m▶ $*\033[0m"; }
ok(){ echo -e "\033[1;32m✅ $*\033[0m"; }

c "چک سرور روی پورت $APP_PORT"
if ! curl -s -m 5 "http://localhost:$APP_PORT/api/health" | grep -q '"ok"'; then
  echo "❌ سرور روی پورت $APP_PORT بالا نیست. اول:"
  echo "   cd ~/telegram-messenger && nohup node start.js >> ~/messenger.log 2>&1 &"
  exit 1
fi
ok "سرور سالم است"

pkill -f "nokey@localhost.run" 2>/dev/null || true
pkill -f "ssh -o StrictHostKeyChecking" 2>/dev/null || true
sleep 1
: > "$LOG"

c "اتصال تونل با reconnect خودکار…"
nohup bash -c 'while true; do
  ssh -o StrictHostKeyChecking=no -o ServerAliveInterval=20 -o ServerAliveCountMax=3 \
      -o ExitOnForwardFailure=yes -R 80:localhost:'"$APP_PORT"' nokey@localhost.run
  echo "[reconnect] $(date +%H:%M:%S) — اتصال قطع شد، ۳ ثانیه بعد دوباره…"
  sleep 3
done' >> "$LOG" 2>&1 &
echo $! > "$HOME/tunnel.pid"

for i in $(seq 1 20); do
  sleep 2
  U=$(grep -oE 'https://[a-z0-9.-]+(lhr\.life|localhost\.run)' "$LOG" 2>/dev/null | head -1 || true)
  [ -n "$U" ] && break
  printf "."
done
echo ""

if [ -n "${U:-}" ]; then
  sleep 4
  echo "$U" > "$HOME/MESSENGER_URL.txt"
  if curl -s -m 12 "$U/api/health" | grep -q '"ok"'; then
    echo "════════════════════════════════════════════════════"
    ok "آدرس عمومی آماده و تست‌شده 🎉"
    echo "   📨 $U"
    echo "════════════════════════════════════════════════════"
  else
    echo "════════════════════════════════════════════════════"
    echo "⏳ آدرس ساخته شد (چند ثانیه بعد فعال می‌شود):"
    echo "   📨 $U"
    echo "════════════════════════════════════════════════════"
  fi
else
  echo "❌ آدرس ساخته نشد — ۱۵ خط آخر:"
  tail -15 "$LOG"
fi

echo ""
echo "لاگ: tail -f ~/lt.log  |  توقف: pkill -f localhost.run"
