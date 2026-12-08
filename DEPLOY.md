# 🚀 راهنمای دیپلوی و فعال‌سازی

## ۱. ساخت بات در BotFather
1. برو به [@BotFather](https://t.me/BotFather)
2. `/newbot` → اسم بات → یوزرنیم (باید به bot ختم شود)
3. توکن را کپی کن
4. `/mybots` → باتت → Bot Settings → Menu Button → Configure menu button
5. آدرس مینی‌اپ (بعد از دیپلوی) را بگذار

## ۲. دیپلوی روی Render (پیشنهاد رایگان)

1. کد را روی GitHub پوش کن (راهنمای GITHUB_PUSH.md)
2. برو به [render.com](https://render.com) → Sign up
3. New → Web Service → ریپوی گیت‌هاب را انتخاب کن
4. تنظیمات:
   - Name: telegram-messenger
   - Runtime: Node
   - Build Command: `npm install`
   - Start Command: `npm start`
5. Environment Variables اضافه کن:
   - `BOT_TOKEN` = توکن بات
   - `PORT` = 10000
   - `ADMIN_CODE` = Topjjj
   - `TON_WALLET` = ولت TON شما
6. Create Web Service → صبر کن دیپلوی شود
7. آدرس مثل `https://telegram-messenger.onrender.com` می‌گیری

## ۳. اتصال مینی‌اپ به بات
در BotFather:
```
/mybots → بات → Bot Settings → Menu Button → Configure
URL: https://your-domain.onrender.com
```

یا با دستور:
```
/setmenubutton
```
بات را انتخاب کن و آدرس را بفرست.

## ۴. تست
- بات را استارت کن: `/start`
- دکمه «باز کردن پیام‌رسان» را بزن
- ثبت‌نام کن و تست کن

## ۵. پنل مدیریت
در چت «پشتیبانی» بنویس: `Topjjj`

## ⚠️ نکات
- Render رایگان بعد از ۱۵ دقیقه خواب می‌رود (cold start)
- برای همیشه آنلاین: VPS یا Railway ($5/ماه)
- دیتابیس SQLite روی Render موقتی است — برای دائمی از PostgreSQL استفاده کن
