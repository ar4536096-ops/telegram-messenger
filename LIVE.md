# 🟢 پیام‌رسان — وضعیت زنده

## 🔗 لینک‌ها

| چی | آدرس |
|---|---|
| **بات تلگرام (از اینجا وارد شو)** | https://t.me/MessengerMiniibot |
| **مینی‌اپ (دائمی روی GitHub Pages)** | https://ar4536096-ops.github.io/telegram-messenger/ |
| **کد روی گیت‌هاب** | https://github.com/ar4536096-ops/telegram-messenger |
| **بک‌اند (سرور)** | https://christina-although-affiliated-directors.trycloudflare.com |

---

## 📱 چطور استفاده کنم؟

1. برو https://t.me/MessengerMiniibot
2. `/start` بزن
3. دکمه **«📱 باز کردن پیام‌رسان»** پایین چت رو بزن
4. ثبت‌نام کن (آیدی + نام، عکس اختیاری)
5. برو چت **پشتیبانی** و بنویس `Topjjj` → پنل مدیریت مخفی باز می‌شه 🔐

---

## ⚠️ نکته مهم درباره «دائمی بودن»

الان دو لایه داریم:

| لایه | دائمی؟ | توضیح |
|---|---|---|
| فرانت‌اند (GitHub Pages) | ✅ کاملاً دائمی | رایگان، همیشه بالاست |
| بک‌اند (سرور این محیط) | ⏳ موقتی | تا وقتی این محیط فعاله کار می‌کنه |

**برای اینکه بک‌اند هم ۱۰۰٪ دائمی بشه (و دیتابیس پاک نشه)، باید روی سرور خودت دیپلوی بشه.** من همه‌چیزش رو آماده کردم، فقط با اکانت خودت باید وصل شه (اپن سورس و رایگان):

### 🚀 دیپلوی روی Render — ۳ دقیقه

1. برو [render.com](https://render.com) → **Get Started** → با **GitHub** لاگین کن
2. Approve access برای ریپوی `telegram-messenger`
3. **New +** → **Web Service** → ریپو `telegram-messenger` → **Connect**
4. تنظیمات (خودکار از `render.yaml` خونده می‌شه، ولی چک کن):
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance:** Free
5. **Environment Variables** → این‌ها رو اضافه کن:
   ```
   BOT_TOKEN = 9203814941:AAGDE5oNa9eZaz84prauQWgZdwInxmhQhjg
   NODE_ENV  = production
   ADMIN_CODE = Topjjj
   ```
6. **Create Web Service** → صبر کن تا `Live` بشه (۲-۳ دقیقه)
7. آدرست می‌شه مثل: `https://telegram-messenger-xxxx.onrender.com`
8. **فقط یه خط عوض کن:** فایل `docs/config.js` رو تو گیت‌هاب باز کن (آیکن ✏️) و آدرس رو بذار:
   ```js
   window.BACKEND_URL = 'https://telegram-messenger-xxxx.onrender.com';
   ```
   Commit کن → تمام! مینی‌اپ دائمی به سرور خودت وصله ✅
9. برای بات هم تو Render یه **Background Worker** با `node bot.js` بساز (یا همون بات فعلی کار می‌کنه)

> 💡 Render رایگان بعد ۱۵ دقیقه بی‌کاری می‌خوابه (اولین باز شدن ۳۰ ثانیه طول می‌کشه).
> برای همیشه بیدار: پلن $7 یا VPS. راهنمای کامل VPS تو `DEPLOY.md`.

---

## 🔐 پنل مدیریت
در چت **پشتیبانی** بنویس: `Topjjj`

از پنل می‌تونی: آمار ببینی، ثبت‌نام رو ببندی، کاربر تعلیق/آزاد کنی، تیک آبی بدی/بگیری، گروه ببندی/اخطار بدی/حذف کنی، ولت TON بذاری، تو کانال رسمی پست بذاری، به تیکت‌ها جواب بدی، قیمت‌های فروشگاه رو عوض کنی.

## 💰 ولت TON
الان ولت نمونه‌ست. برو پنل مدیریت → «ولت TON» → ویرایش → ولت خودت رو بذار.

## 🖼️ قیمت‌های پیش‌فرض
- تیک آبی: **0.10 TON**
- نام طلایی: **0.60 TON**
- گیفت «سیبیل و سیگار برگ»: **0.20 TON**
(همه از پنل قابل تغییرند)

## 🔒 امنیت
- `.env` هیچ‌وقت روی گیت نرفت ✅
- توکن گیت‌هابی که دادی رو بعد از اتمام کار **revoke** کن:
  GitHub → Settings → Developer settings → Personal access tokens → Delete
  (کد روی گیت هست، دیگه نیازی به توکن پوش نداری)
