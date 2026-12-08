# 📤 پوش روی GitHub

## روش ۱: با Git CLI (پیشنهاد)

```bash
cd telegram-messenger

# مقداردهی اولیه
git init
git add .
git commit -m "🚀 Initial commit: Telegram Messenger Mini App"

# ساخت ریپو در گیت‌هاب (با GitHub CLI)
gh repo create telegram-messenger --public --source=. --push

# یا دستی:
# 1. در github.com/new ریپو بساز
# 2. این دستورات:
git remote add origin https://github.com/YOUR-USERNAME/telegram-messenger.git
git branch -M main
git push -u origin main
```

## روش ۲: با توکن (وقتی توکن دادی)

```bash
export GITHUB_TOKEN=ghp_xxx
git remote add origin https://$GITHUB_TOKEN@github.com/YOUR-USERNAME/telegram-messenger.git
git push -u origin main
```

## روش ۳: آپلود دستی
1. فایل‌ها را ZIP کن
2. در github.com/new → Upload files

## ✅ بعد از پوش
- Render/Railway را به ریپو وصل کن
- Auto-deploy فعال می‌شود
