#!/bin/bash
# ════════════════════════════════════════════════════════
#  Supervisor — سرور، تونل عمومی، بات و ترمیم خودکار
#  • سرور/بات/تونل اگر بخوابند خودکار بالا می‌آیند
#  • اگر آدرس تونل عوض شود، docs/config.js خودکار آپدیت و پوش می‌شود
#  • اگر سلامت پاسخ ندهد، تونل ری‌استارت می‌شود
# ════════════════════════════════════════════════════════
cd "$(dirname "$0")/.." || exit 1
ROOT="$PWD"
mkdir -p "$ROOT/logs"

[ -f .env ] && { set -a; . ./.env; set +a; }

TUNNEL_LOG="$ROOT/logs/tunnel.log"
SERVER_LOG="$ROOT/logs/server.log"
BOT_LOG="$ROOT/logs/bot.log"
CONFIG_JS="$ROOT/docs/config.js"
CLOUDFLARED="${CLOUDFLARED_BIN:-/tmp/cloudflared}"

log(){ echo "[$(date '+%H:%M:%S')] $*"; }

current_url(){
  grep -o "https://[a-z0-9-]*\.trycloudflare\.com" "$TUNNEL_LOG" 2>/dev/null | tail -1
}

write_config(){
  local url="$1"
  python3 - "$url" "$CONFIG_JS" << 'PY'
import sys, re
url, path = sys.argv[1], sys.argv[2]
try:
    s = open(path).read()
except FileNotFoundError:
    sys.exit(0)
block = f"""// ⚙️ آدرس سرور (بک‌اند) پیام‌رسان
// ▸ اگر فرانت و بک روی یک دامنه‌اند (مثلاً هر دو روی Render)، آرایه را خالی بگذارید: []
// ▸ فرانت روی GitHub Pages است، پس آدرس بک‌اند اینجاست (بدون اسلش آخر)
// ▸ اولین آدرسی که پاسخ دهد استفاده می‌شود (فallback خودکار)

window.BACKEND_URLS = [
  '{url}'
];

// بعد از دیپلوی روی Render، آدرس خودت را اول لیست اضافه کن:
// window.BACKEND_URLS.unshift('https://telegram-messenger.onrender.com');
"""
open(path, 'w').write(block)
print('config updated ->', url)
PY
}

update_and_push(){
  local url="$1"
  [ -z "$url" ] && return
  local old
  old=$(grep -o "https://[a-z0-9-]*\.trycloudflare\.com" "$CONFIG_JS" 2>/dev/null | head -1)
  [ "$url" = "$old" ] && return

  log "🔗 آدرس جدید تونل: $url"
  write_config "$url"
  printf '{"urls":["%s"],"updated":"%s"}\n' "$url" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$ROOT/docs/backend.json"

  if [ -n "$GIT_PUSH_TOKEN" ]; then
    git add docs/config.js docs/backend.json 2>/dev/null
    git -c user.email=bot@local -c user.name=supervisor commit -q -m "🔗 auto: backend url -> $url" 2>/dev/null
    git push "https://$GIT_PUSH_TOKEN@github.com/${GITHUB_REPO:-ar4536096-ops/telegram-messenger}.git" HEAD:main -q 2>/dev/null \
      && log "☁️ config روی GitHub پوش شد" \
      || log "⚠️ پوش نشد (توکن/شبکه)"
  fi
}

# ── سرور ──
start_server(){
  log "▶️ سرور…"
  node server.js >> "$SERVER_LOG" 2>&1 &
  echo $! > logs/server.pid
}

server_alive(){ curl -s -m 4 -o /dev/null http://localhost:3000/api/health; }

# ── تونل ──
start_tunnel(){
  log "▶️ تونل…"
  ( "$CLOUDFLARED" tunnel --url http://localhost:3000 --no-autoupdate --protocol http2 --retries 20 >> "$TUNNEL_LOG" 2>&1 ) &
  echo $! > logs/tunnel.pid
  # منتظر آدرس جدید بمان
  local before
  before=$(current_url)
  for _ in $(seq 1 40); do
    sleep 2
    local now_url
    now_url=$(current_url)
    if [ -n "$now_url" ] && [ "$now_url" != "$before" ]; then
      update_and_push "$now_url"
      return 0
    fi
  done
  log "⚠️ آدرس تونل پیدا نشد"
}

stop_tunnel(){
  [ -f logs/tunnel.pid ] && kill "$(cat logs/tunnel.pid)" 2>/dev/null
  pkill -f "cloudflared tunnel --url" 2>/dev/null
  sleep 1
}

tunnel_healthy(){
  local url
  url=$(current_url)
  [ -z "$url" ] && return 1
  curl -s -m 10 -o /dev/null "$url/api/health"
}

# ── بات ──
start_bot(){
  if [ "$BOT_EXTERNAL" = "0" ]; then return; fi
  if grep -q "^BOT_TOKEN=." .env 2>/dev/null; then
    log "▶️ بات…"
    node bot.js >> "$BOT_LOG" 2>&1 &
    echo $! > logs/bot.pid
  fi
}
bot_alive(){ [ -f logs/bot.pid ] && kill -0 "$(cat logs/bot.pid)" 2>/dev/null; }
# اگر سرور خودش بات را اجرا می‌کند (RUN_BOT داخلی)، بات جدا لازم نیست
BOT_EXTERNAL=$([ "$RUN_BOT" = "server" ] && echo 0 || echo 1)

# ── شروع ──
log "🛡️ Supervisor started"
start_server
sleep 2
start_tunnel
start_bot

FAILS=0
while true; do
  sleep 25

  # سرور
  if ! server_alive; then
    log "⚠️ سرور پاسخ نداد — ری‌استارت"
    pkill -f "node server.js" 2>/dev/null; sleep 1
    start_server; sleep 3
  fi

  # بات
  if ! bot_alive; then
    log "⚠️ بات خاموش — ری‌استارت"
    start_bot
  fi

  # تونل: بررسی سلامت عمومی
  if tunnel_healthy; then
    FAILS=0
    # اگر آدرسی در config قدیمی بود، همگام کن
    update_and_push "$(current_url)"
  else
    FAILS=$((FAILS+1))
    log "⚠️ تونل ناسالم ($FAILS/3)"
    if [ "$FAILS" -ge 3 ]; then
      FAILS=0
      log "♻️ ری‌استارت تونل"
      stop_tunnel
      start_tunnel
    fi
  fi
done
