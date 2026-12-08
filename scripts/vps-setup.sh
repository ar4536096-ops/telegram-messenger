#!/bin/bash
# ══════════════════════════════════════════════════════════════
#  نصب کامل پیام‌رسان روی VPS تازه (Ubuntu 22.04 / 24.04)
#  اجرا:  bash vps-setup.sh
#  نتیجه: سرور + بات + HTTPS خودکار + دیتابیس دائمی + بکاپ روزانه
# ══════════════════════════════════════════════════════════════
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/ar4536096-ops/telegram-messenger.git}"
APP_DIR="/opt/telegram-messenger"
DB_DIR="/var/lib/telegram-messenger"
BACKUP_DIR="/var/backups/telegram-messenger"
BOT_TOKEN="${BOT_TOKEN:-9203814941:AAGDE5oNa9eZaz84prauQWgZdwInxmhQhjg}"
ADMIN_CODE="${ADMIN_CODE:-Topjjj}"
MINI_URL="${MINI_URL:-https://ar4536096-ops.github.io/telegram-messenger/}"

log(){ echo -e "\n\033[1;36m▶ $*\033[0m"; }

[ "$(id -u)" -eq 0 ] || { echo "با root اجرا کن"; exit 1; }

log "۱/۸ بروزرسانی سیستم"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get upgrade -y -qq
apt-get install -y -qq curl git ufw sqlite3 build-essential ca-certificates debian-keyring debian-archive-keyring apt-transport-https

log "۲/۸ نصب Node.js 20"
if ! command -v node >/dev/null || [ "$(node -v | cut -c2-3)" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash - >/dev/null
  apt-get install -y -qq nodejs
fi
node -v

log "۳/۸ نصب PM2 و Caddy (وب‌سرور با HTTPS خودکار)"
npm install -g pm2 --silent
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  apt-get update -qq && apt-get install -y -qq caddy
fi
caddy version | head -1

log "۴/۸ گرفتن کد پروژه"
mkdir -p "$DB_DIR" "$BACKUP_DIR"
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" fetch --all -q && git -C "$APP_DIR" reset --hard origin/main -q
else
  git clone "$REPO_URL" "$APP_DIR"
fi
cd "$APP_DIR"
npm install --omit=dev --silent
echo "پکیج‌ها نصب شد"

log "۵/۸ ساخت .env (دیتابیس دائمی بیرون از پوشه پروژه)"
cat > "$APP_DIR/.env" << EOF
BOT_TOKEN=$BOT_TOKEN
PORT=3000
NODE_ENV=production
ADMIN_CODE=$ADMIN_CODE
JWT_SECRET=$(head -c 32 /dev/urandom | base64 | tr -d '/+=' | head -c 40)
DB_PATH=$DB_DIR/data.db
MINI_APP_URL=$MINI_URL
RUN_BOT=true
EOF
chmod 600 "$APP_DIR/.env"
echo ".env ساخته شد → $APP_DIR/.env"

log "۶/۸ بالا آوردن سرور با PM2"
pm2 delete messenger >/dev/null 2>&1 || true
pm2 start "$APP_DIR/server.js" --name messenger --cwd "$APP_DIR" --time
pm2 save -s
pm2 startup systemd -u root --hp /root >/dev/null 2>&1 || true
sleep 3
curl -sf http://localhost:3000/api/health && echo "  ✅ سرور جواب می‌دهد" || { echo "  ❌ سرور بالا نیامد"; pm2 logs messenger --lines 30 --nostream; exit 1; }

log "۷/۸ تنظیم HTTPS خودکار"
# آدرس رایگان بدون دامنه: IP با خط تیره + sslip.io  (مثال: 1-2-3-4.sslip.io)
IP=$(curl -4 -s --max-time 10 https://api.ipify.org || curl -4 -s --max-time 10 ifconfig.me)
HOSTNAME_SSL="$(echo "$IP" | tr '.' '-').sslip.io"
echo "  آدرس سرور: https://$HOSTNAME_SSL"

cat > /etc/caddy/Caddyfile << EOF
$HOSTNAME_SSL {
    encode gzip
    reverse_proxy 127.0.0.1:3000 {
        header_up Host {host}
        header_up X-Real-IP {remote_host}
    }
    header {
        Strict-Transport-Security "max-age=31536000"
        X-Content-Type-Options "nosniff"
        X-Frame-Options "SAMEORIGIN"
    }
}
EOF
systemctl enable caddy >/dev/null 2>&1 || true
systemctl restart caddy
sleep 6
if curl -sf "https://$HOSTNAME_SSL/api/health" >/dev/null; then
  echo "  ✅ HTTPS فعال شد: https://$HOSTNAME_SSL"
else
  echo "  ⚠️ HTTPS هنوز آماده نیست (ممکن است چند دقیقه طول بکشد یا پورت ۸۰ بسته باشد)"
fi

log "۸/۸ امنیت و بکاپ"
ufw allow 22/tcp >/dev/null 2>&1 || true
ufw allow 80/tcp >/dev/null 2>&1 || true
ufw allow 443/tcp >/dev/null 2>&1 || true
ufw --force enable >/dev/null 2>&1 || true

cat > /usr/local/bin/messenger-backup << EOF
#!/bin/bash
# بکاپ روزانه دیتابیس (۷ نسخه آخر نگه داشته می‌شود)
mkdir -p $BACKUP_DIR
sqlite3 $DB_DIR/data.db ".backup '$BACKUP_DIR/data-\$(date +%F-%H%M).db'"
ls -1t $BACKUP_DIR/*.db 2>/dev/null | tail -n +8 | xargs -r rm -f
EOF
chmod +x /usr/local/bin/messenger-backup
( crontab -l 2>/dev/null | grep -v messenger-backup ; echo "0 4 * * * /usr/local/bin/messenger-backup" ) | crontab -
/usr/local/bin/messenger-backup

echo ""
echo "════════════════════════════════════════════════"
echo " ✅ نصب کامل شد"
echo " آدرس سرور:  https://$HOSTNAME_SSL"
echo " پوشه پروژه: $APP_DIR"
echo " دیتابیس:    $DB_DIR/data.db  (دائمی)"
echo " بکاپ:       $BACKUP_DIR (روزانه ۴ صبح)"
echo " وضعیت:      pm2 status"
echo " لاگ‌ها:      pm2 logs messenger"
echo "════════════════════════════════════════════════"

# ذخیره آدرس برای ارسال به فرانت
echo "https://$HOSTNAME_SSL" > /root/MESSENGER_URL.txt
