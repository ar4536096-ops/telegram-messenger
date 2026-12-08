# 🟢 وضعیت زنده پروژه

## لینک‌ها
- **GitHub:** https://github.com/ar4536096-ops/telegram-messenger
- **بات تلگرام:** [@MessengerMiniibot](https://t.me/MessengerMiniibot)
- **مینی‌اپ (موقتی - Sandbox):** https://3000-ij8ggt1zf44zacfzm8hrg.e2b.app

## ⚠️ مهم: آدرس موقتی
آدرس مینی‌اپ بالا موقتی است (Sandbox). برای دائمی شدن:

### دیپلوی دائمی روی Render (رایگان، ۲ دقیقه)
1. برو به [render.com](https://render.com) → Sign up با گیت‌هاب
2. New → Web Service → ریپوی `telegram-messenger` را انتخاب کن
3. تنظیمات:
   - Build: `npm install`
   - Start: `npm start`
4. Environment Variables:
   - `BOT_TOKEN` = توکن بات
   - `PORT` = 10000
   - `ADMIN_CODE` = Topjjj
5. Create → آدرس دائمی می‌گیری مثل `https://telegram-messenger.onrender.com`
6. در BotFather: `/mybots` → بات → Bot Settings → Menu Button → آدرس جدید را بگذار

### یا Railway
```bash
# در railway.app ریپو را وصل کن، خودش دیپلوی می‌کند
```

## 🔐 پنل مدیریت
در چت «پشتیبانی» داخل مینی‌اپ بنویس: `Topjjj`

## 💰 تنظیم ولت TON
بعد از ورود به پنل مدیریت → ولت TON را با ولت خودت عوض کن.

## 🔒 امنیت
- توکن گیت‌هاب را بعد از اتصال revoke کن (GitHub → Settings → Developer settings → Personal access tokens)
- فایل `.env` روی گیت‌هاب نیست (gitignore شده) ✅
