#!/data/data/com.termux/files/usr/bin/bash
# ════════════════════════════════════════════════════════════
#  اجرای سرور روی گوشی (بعد از نصب اولیه یا بعد از ری‌استارت)
#  اجرا:  bash termux-run.sh
# ════════════════════════════════════════════════════════════
set -u
APP_DIR="$HOME/telegram-messenger"

c(){ echo -e "\n\033[1;36m▶ $*\033[0m"; }
ok(){ echo -e "\033[1;32m✅ $*\033[0m"; }
warn(){ echo -e "\033[1;33m⚠️  $*\033[0m"; }

cd "$APP_DIR" 2>/dev/null || { echo "❌ پوشه پروژه نیست — اول termux-setup.sh را اجرا کن"; exit 1; }

# ── ۱. هوشیار نگه داشتن گوشی ──
termux-wake-lock 2>/dev/null || true

# ── ۱.۵ بروزرسانی کد ──
# ⚠️ مهم: بعد از git pull خودمان را دوباره اجرا می‌کنیم،
# وگرنه bash نسخه قدیمی فایل را ادامه می‌دهد (فایل وسط اجرا عوض می‌شود)
if [ "${1:-}" != "--no-pull" ]; then
  c "۰/۴ بروزرسانی کد پروژه"
  BEFORE=$(git rev-parse --short HEAD 2>/dev/null || echo none)
  if [ -d .git ]; then
    git pull --quiet >/dev/null 2>&1 || true
    AFTER=$(git rev-parse --short HEAD 2>/dev/null || echo none)
    ok "کد: $AFTER"
    if [ "$BEFORE" != "$AFTER" ] && [ -f "$0" ]; then
      echo "↻ اجرای مجدد با کد جدید…"
      exec bash "$0" --no-pull
    fi
    # اگر با «bash -c "$(curl ...)"» اجرا شده باشیم، $0 فایل نیست
    # و نیازی به اجرای مجدد نداریم (کد از قبل تازه است)
  else
    warn "این پوشه ریپوی گیت نیست"
  fi
fi

# پاک‌سازی فایل/پوشه خراب قبلی
[ -d "$HOME/cloudflared" ] && rm -rf "$HOME/cloudflared"

# ── ۲. بررسی نصب پکیج‌ها ──
c "۱/۴ بررسی نصب پکیج‌ها"
NEED_INSTALL=0
[ -d node_modules ] || NEED_INSTALL=1
for m in express socket.io dotenv telegraf cors; do
  [ -d "node_modules/$m" ] || NEED_INSTALL=1
done

if [ "$NEED_INSTALL" = "1" ]; then
  warn "نصب پکیج‌ها (۲ تا ۴ دقیقه) — صبر کن…"
  npm install --omit=optional --no-audit --no-fund --loglevel=error 2>&1 | tail -6
fi

if node -e "require('dotenv');require('express');require('socket.io')" 2>/dev/null; then
  ok "پکیج‌ها آماده‌اند"
else
  echo "❌ نصب پکیج‌ها ناقص است. این را بزن و خروجی را بفرست:"
  echo "   cd ~/telegram-messenger && npm install --omit=optional --no-audit --no-fund"
  exit 1
fi

if node -e "require('./lib/sqlite')" 2>/dev/null; then
  ok "دیتابیس آماده است ($(node -e "console.log(require('./lib/sqlite').engine)"))"
else
  echo "❌ مشکل دیتابیس — این را بزن و نتیجه را بفرست:"
  node -e "require('./lib/sqlite')" 2>&1 | tail -12
  exit 1
fi

# ── ۳. روشن کردن سرور ──
c "۲/۴ روشن کردن سرور"
pkill -f "node start.js" 2>/dev/null || true
sleep 1
nohup node start.js > "$HOME/messenger.log" 2>&1 &
echo $! > "$HOME/messenger.pid"

for i in $(seq 1 15); do
  sleep 2
  if curl -s -m 3 http://localhost:3000/api/health | grep -q '"ok"'; then
    ok "سرور بالا آمد $(curl -s -m 3 http://localhost:3000/api/health)"
    break
  fi
  if [ "$i" = "15" ]; then
    echo "❌ سرور بالا نیامد — ۲۰ خط آخر لاگ:"
    tail -20 "$HOME/messenger.log"
    exit 1
  fi
done

# ── ۴. تونل عمومی ──
c "۳/۴ ساختن آدرس عمومی"

ARCH=$(uname -m)
if [ "$ARCH" = "aarch64" ] || [ "$ARCH" = "arm64" ]; then CF=cloudflared-linux-arm64; else CF=cloudflared-linux-amd64; fi

# اولویت ۱: نسخه نصب‌شده با pkg  |  اولویت ۲: فایل دانلودی در خونه
CF_BIN=""
if command -v cloudflared >/dev/null 2>&1 && cloudflared --version >/dev/null 2>&1; then
  CF_BIN="cloudflared"
  ok "cloudflared از مخزن Termux: $(cloudflared --version 2>/dev/null | head -1)"
elif [ -f "$HOME/cloudflared" ] && [ -x "$HOME/cloudflared" ] && "$HOME/cloudflared" --version >/dev/null 2>&1; then
  CF_BIN="$HOME/cloudflared"
  ok "cloudflared آماده است"
else
  CF_URL="https://github.com/cloudflare/cloudflared/releases/latest/download/$CF"
  rm -rf "$HOME/cloudflared"
  echo "دانلود cloudflared…"
  curl -L --retry 2 --connect-timeout 20 -o "$HOME/cloudflared" "$CF_URL" 2>/dev/null
  chmod +x "$HOME/cloudflared" 2>/dev/null
  if [ -f "$HOME/cloudflared" ] && "$HOME/cloudflared" --version >/dev/null 2>&1; then
    CF_BIN="$HOME/cloudflared"
    ok "cloudflared دانلود شد"
  else
    rm -rf "$HOME/cloudflared"
    warn "دانلود از گیت‌هاب بسته است — نصب از مخزن Termux…"
    pkg install -y cloudflared >/dev/null 2>&1 || true
    if command -v cloudflared >/dev/null 2>&1; then
      CF_BIN="cloudflared"
      ok "cloudflared نصب شد: $(cloudflared --version 2>/dev/null | head -1)"
    else
      echo "❌ cloudflared نصب نشد. این را دستی بزن:"
      echo "   pkg install -y cloudflared"
      echo "   سپس: bash ~/telegram-messenger/scripts/termux-run.sh"
      exit 1
    fi
  fi
fi

pkill -f "cloudflared tunnel" 2>/dev/null || true
sleep 1
: > "$HOME/tunnel.log"
nohup $CF_BIN tunnel --url http://localhost:3000 --no-autoupdate --protocol http2 > "$HOME/tunnel.log" 2>&1 &
echo $! > "$HOME/tunnel.pid"

c "۴/۴ منتظر آدرس…"
URL=""
for i in $(seq 1 30); do
  sleep 2
  URL=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$HOME/tunnel.log" | head -1 || true)
  [ -n "$URL" ] && break
  printf "."
done
echo ""

if [ -n "$URL" ]; then
  sleep 5
  if curl -s -m 10 "$URL/api/health" | grep -q '"ok"'; then
    echo ""
    echo "════════════════════════════════════════════════════"
    ok "سرور روی گوشی فعال است 🎉"
    echo ""
    echo "   📨 این آدرس را برای من بفرست:"
    echo "   $URL"
    echo "════════════════════════════════════════════════════"
    echo "$URL" > "$HOME/MESSENGER_URL.txt"
  else
    warn "آدرس ساخته شد ولی هنوز جواب نمی‌دهد (۳۰ ثانیه بعد دوباره امتحان کن)"
    echo "   $URL"
    echo "$URL" > "$HOME/MESSENGER_URL.txt"
  fi
else
  warn "آدرس ساخته نشد — لاگ تونل:"
  tail -15 "$HOME/tunnel.log"
fi

echo ""
echo "دستورهای مفید:"
echo "  لاگ سرور:   tail -f ~/messenger.log"
echo "  توقف:       pkill -f 'node start.js'; pkill -f cloudflared"
echo "  اجرای مجدد: bash ~/telegram-messenger/scripts/termux-run.sh"
