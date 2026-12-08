#!/data/data/com.termux/files/usr/bin/bash
# ════════════════════════════════════════════════════════════
#  نصب پیام‌رسان روی گوشی اندروید با Termux
#  اجرا:  bash termux-setup.sh
#  نتیجه: سرور + بات روی گوشی + آدرس عمومی HTTPS
# ════════════════════════════════════════════════════════════
set -u

APP_DIR="$HOME/telegram-messenger"
REPO="https://github.com/ar4536096-ops/telegram-messenger.git"
# توکن‌ها به‌صورت متغیر محیطی داده می‌شوند (داخل ریپو ذخیره نمی‌شوند):
#   BOT_TOKEN=xxx BACKUP_TOKEN=yyy bash -c "$(curl -fsSL .../termux-setup.sh)"
BACKUP_REPO="${BACKUP_REPO:-ar4536096-ops/messenger-db-backups}"
BOT_TOKEN="${BOT_TOKEN:-}"
BACKUP_TOKEN="${BACKUP_TOKEN:-}"

c(){ echo -e "\n\033[1;36m▶ $*\033[0m"; }
ok(){ echo -e "\033[1;32m✅ $*\033[0m"; }
warn(){ echo -e "\033[1;33m⚠️  $*\033[0m"; }

# ── ۰. بررسی Termux ──
if [ ! -d "/data/data/com.termux" ]; then
  warn "این اسکریپت باید داخل Termux اجرا شود"
  exit 1
fi

if [ -z "$BOT_TOKEN" ]; then
  echo "❌ BOT_TOKEN داده نشده."
  echo "   دستور را به این شکل اجرا کن:"
  echo "   BOT_TOKEN=توکن_بات BACKUP_TOKEN=توکن_گیت‌هاب bash termux-setup.sh"
  exit 1
fi

c "۰/۶ آماده‌سازی Termux"
yes | pkg update -y >/dev/null 2>&1 || true
yes | pkg upgrade -y >/dev/null 2>&1 || true

c "۱/۶ نصب Node.js و ابزارهای لازم (۲-۵ دقیقه)"
pkg install -y nodejs-lts git python clang make openssl curl unzip >/dev/null 2>&1 || \
  pkg install -y node git python clang make openssl curl unzip
ok "Node: $(node -v 2>/dev/null || echo 'نصب نشد')"

c "۲/۶ گرفتن کد پروژه"
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" pull --quiet && ok "بروزرسانی شد"
else
  git clone --quiet "$REPO" "$APP_DIR" && ok "کلون شد"
fi
cd "$APP_DIR" || exit 1

c "۳/۶ ساخت فایل تنظیمات (.env)"
if [ ! -f .env ]; then
  cat > .env << EOF
BOT_TOKEN=$BOT_TOKEN
PORT=3000
NODE_ENV=production
ADMIN_CODE=Topjjj
JWT_SECRET=$(head -c 24 /dev/urandom | base64 | tr -d '/+=' | head -c 32)
DB_PATH=$APP_DIR/data.db
MINI_APP_URL=https://ar4536096-ops.github.io/telegram-messenger/
RUN_BOT=true
BACKUP_REPO=$BACKUP_REPO
BACKUP_TOKEN=$BACKUP_TOKEN
BACKUP_PATH=data.db.b64
BACKUP_EVERY=300
EOF
  ok ".env ساخته شد"
else
  ok ".env از قبل بود"
fi

c "۴/۶ نصب پکیج‌ها (۳-۸ دقیقه، صبر کن)"
npm install --no-audit --no-fund 2>&1 | tail -5
if node -e "require('better-sqlite3')" 2>/dev/null; then
  ok "better-sqlite3 آماده است"
else
  warn "کامپایل دستی better-sqlite3…"
  npm rebuild better-sqlite3 --build-from-source 2>&1 | tail -3
fi

c "۵/۶ روشن کردن سرور"
termux-wake-lock 2>/dev/null || true
pkill -f "node start.js" 2>/dev/null || true
sleep 1
nohup node start.js > "$HOME/messenger.log" 2>&1 &
sleep 8

if curl -s -m 5 http://localhost:3000/api/health | grep -q ok; then
  ok "سرور روی گوشی بالا آمد 🎉"
  echo "   لاگ: tail -f ~/messenger.log"
  echo "   توقف: pkill -f 'node start.js'"
  echo "   اجرای مجدد: cd ~/telegram-messenger && nohup node start.js >> ~/messenger.log 2>&1 &"
else
  warn "سرور بالا نیامد — لاگ را ببین:"
  tail -25 "$HOME/messenger.log"
  exit 1
fi

c "۶/۶ ساختن آدرس عمومی HTTPS"
cd "$HOME" || exit 1

# اگر ngrok نصب/تنظیم شده باشد → دامنه ثابت
if command -v ngrok >/dev/null 2>&1 && ngrok config check >/dev/null 2>&1; then
  ok "ngrok پیدا شد — تونل با دامنه ثابت"
  nohup ngrok http 3000 --log=stdout > "$HOME/ngrok.log" 2>&1 &
  sleep 6
  URL=$(grep -oE 'https://[a-z0-9.-]+\.(ngrok-free\.app|ngrok\.app|ngrok-free\.dev)' "$HOME/ngrok.log" | head -1)
else
  warn "ngrok تنظیم نشده → استفاده از Cloudflare (آدرس موقتی)"
  if [ ! -x "$HOME/cloudflared" ]; then
    curl -sL -o "$HOME/cloudflared" https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm64
    chmod +x "$HOME/cloudflared"
  fi
  pkill -f "cloudflared tunnel" 2>/dev/null || true
  nohup "$HOME/cloudflared" tunnel --url http://localhost:3000 --no-autoupdate > "$HOME/tunnel.log" 2>&1 &
  sleep 12
  URL=$(grep -oE 'https://[a-z0-9-]+\.trycloudflare\.com' "$HOME/tunnel.log" | head -1)
fi

if [ -n "${URL:-}" ]; then
  echo ""
  echo "════════════════════════════════════════════════"
  ok "آدرس عمومی سرور:"
  echo "   $URL"
  echo ""
  echo "   این آدرس را برای پشتیبانی بفرست تا مینی‌اپ را"
  echo "   به گوشی تو وصل کند."
  echo "════════════════════════════════════════════════"
else
  warn "آدرس عمومی ساخته نشد — لاگ تونل را ببین:"
  tail -15 "$HOME/tunnel.log" 2>/dev/null || tail -15 "$HOME/ngrok.log" 2>/dev/null
fi

echo ""
echo "📌 نکات مهم:"
echo "   • گوشی را به شارژ وصل کن"
echo "   • تنظیمات اندروید → باتری → Termux = بدون محدودیت (Unrestricted)"
echo "   • اگر گوشی ری‌استارت شد: cd ~/telegram-messenger && nohup node start.js >> ~/messenger.log 2>&1 &"
