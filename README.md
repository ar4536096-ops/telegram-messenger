# 💬 Telegram Messenger Mini App

پیام‌رسان حرفه‌ای تلگرام مینی‌اپ با چت پی‌وی، گروه، چنل، فروشگاه، استوری و پنل مدیریت مخفی.

## ✨ امکانات

- 📱 مینی‌اپ تلگرام با طراحی Apple-like
- 👤 ثبت‌نام با آیدی تلگرام + عکس پروفایل (اختیاری)
- 💬 چت پی‌وی، گروه و چنل واقعی با Socket.io
- ✅ پشتیبانی با تیک آبی + چت پریمیوم
- 👥 ساخت گروه با لینک و جستجو
- 📢 چنل رسمی (نیاز به ۵ دعوت)
- 📊 نظرسنجی ناشناس/قابل نمایش
- ❤️ ری‌اکشن قلب به پیام‌ها
- ✏️ ویرایش، حذف، فوروارد پیام
- 🖼️ ارسال عکس با کیفیت کم (بهینه‌سازی)
- ⏱️ پیام تایم‌دار (حذف خودکار)
- 🎁 فروشگاه گیفت (سیبیل و سیگار برگ 0.20 TON)
- 👑 نام طلایی متحرک (0.60 TON)
- ✅ تیک آبی (0.10 TON)
- 📸 استوری چنل (نیاز به ۲ دعوت، ۱۰ ثانیه، ۲۴ ساعت)
- 🎨 تغییر پس‌زمینه چت
- 🔐 پنل مدیریت مخفی با کد `Topjjj`
- 🚨 گزارش، رفع مسدودی، تیکت پشتیبانی
- ⚠️ مدیریت کاربران (تعلیق، تیک آبی، بستن گروه)

## 🚀 نصب و اجرا

```bash
# نصب وابستگی‌ها
npm install

# تنظیم .env
cp .env.example .env
# BOT_TOKEN و بقیه را پر کنید

# اجرا
npm start
# یا
npm run dev
```

سرور روی `http://localhost:3000` اجرا می‌شود.

## 🤖 ساخت بات تلگرام

1. به [@BotFather](https://t.me/BotFather) بروید
2. `/newbot` بزنید و نام بات را انتخاب کنید
3. توکن را در `.env` بگذارید: `BOT_TOKEN=...`
4. برای مینی‌اپ: `/mybots` → بات → Bot Settings → Menu Button → Configure → آدرس مینی‌اپ را بگذارید
5. اجرا: `npm run bot`

## 📱 اتصال مینی‌اپ به بات

بعد از دیپلوی (مثلاً روی Render/Railway/VPS)، آدرس را در BotFather تنظیم کنید:
- Menu Button URL: `https://your-domain.com`
- یا دستور `/setmenubutton`

## 🔐 پنل مدیریت

در چت پشتیبانی، دقیقاً بنویسید: `Topjjj`
پنل مخفی فقط برای کسانی که این کد را می‌نویسند باز می‌شود.

## 💰 پرداخت TON

- ولت TON در پنل مدیریت قابل تنظیم است
- تیک آبی: 0.10 TON
- نام طلایی: 0.60 TON
- گیفت: 0.20 TON (قابل ویرایش در پنل)

## 🗂️ ساختار پروژه

```
telegram-messenger/
├── server.js          # بک‌اند Express + Socket.io
├── db.js              # دیتابیس SQLite
├── bot.js             # بات تلگرام
├── public/
│   ├── index.html     # مینی‌اپ
│   ├── app.js         # منطق فرانت‌اند
│   └── style.css      # استایل Apple-like
├── .env.example
└── package.json
```

## 🌐 دیپلوی

### Render (رایگان)
1. کد را روی GitHub پوش کنید
2. در [render.com](https://render.com) → New Web Service → ریپو را انتخاب کنید
3. Build: `npm install` | Start: `npm start`
4. Environment Variables: `BOT_TOKEN`, `PORT=10000`

### Railway
```bash
railway init
railway up
```

### VPS
```bash
git clone <repo>
cd telegram-messenger
npm install
pm2 start server.js --name messenger
pm2 start bot.js --name bot
```

## 📄 لایسنس
MIT
