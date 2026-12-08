# 🚀 دائمی کردن سرور — قدم به قدم (۵ دقیقه)

> هدف: سرور از محیط موقت من خارج شود و روی سرور خودت ۲۴ ساعته کار کند.
> همه فایل‌های لازم آماده است (`render.yaml`) — فقط باید با اکانت خودت وصلش کنی.

---

## مرحله ۱ — ورود به Render با گیت‌هاب

1. برو به 👉 **https://render.com**
2. دکمه **Get Started** → **GitHub** را انتخاب کن
3. روی **Authorize Render** بزن (دسترسی به ریپوها)
4. اگر پرسید کدام ریپو: **Only select repositories** → `telegram-messenger` → **Install**

---

## مرحله ۲ — ساخت سرویس

1. در داشبورد Render: **New +** (بالا راست) → **Web Service**
2. لیست ریپوها می‌آید → **telegram-messenger** → **Connect**
3. صفحه تنظیمات باز می‌شود. این‌ها را چک کن:

| فیلد | مقدار |
|---|---|
| **Name** | `telegram-messenger` |
| **Region** | `Frankfurt (EU Central)` |
| **Branch** | `main` |
| **Runtime / Language** | `Node` |
| **Build Command** | `npm install` |
| **Start Command** | `npm start` |
| **Instance Type** | `Free` |

> چون فایل `render.yaml` در ریپو هست، Render اکثر این‌ها را خودش پر می‌کند ✅

---

## مرحله ۳ — Environment Variables (مهم‌ترین بخش)

روی **Advanced** یا بخش **Environment Variables** بزن و این‌ها را اضافه کن:

| Key | Value |
|---|---|
| `BOT_TOKEN` | `9203814941:AAGDE5oNa9eZaz84prauQWgZdwInxmhQhjg` |
| `ADMIN_CODE` | `Topjjj` |
| `RUN_BOT` | `true` |
| `NODE_ENV` | `production` |

> `JWT_SECRET` و `PORT` خودکار ساخته می‌شوند (از render.yaml).

---

## مرحله ۴ — Deploy

1. **Create Web Service** را بزن
2. لاگ‌ها را ببین؛ باید این را ببینی:
   ```
   🚀 Server running on http://0.0.0.0:10000
   🤖 Bot started inside server process
   ```
3. بالای صفحه یک آدرس می‌گیری مثل:
   ```
   https://telegram-messenger-xxxx.onrender.com
   ```
4. تست کن: آدرس + `/api/health` را در مرورگر باز کن → باید ببینی `{"status":"ok", ...}`

---

## مرحله ۵ — به من بگو

همین آدرس Render را برایم بفرست. من این کارها را انجام می‌دهم:

1. آدرس Render را در `docs/config.js` و `docs/backend.json` **اول لیست** می‌گذارم (اولویت اول)
2. آدرس تونل موقت را حذف می‌کنم
3. بات موقت اینجا را خاموش می‌کنم تا با بات Render تداخل نکند (خطای 409)
4. پوش می‌کنم روی گیت‌هاب و تست می‌کنم مینی‌اپ به سرور جدید وصل شود

بعد از این، مینی‌اپ **۱۰۰٪ دائمی** روی سرور خودت اجرا می‌شود.

---

## ⚠️ نکته مهم درباره دیتابیس

Render رایگان **دیسک دائمی ندارد** — یعنی با هر دیپلوی جدید، `data.db` از صفر ساخته می‌شود (کاربر‌ها/پیام‌ها پاک می‌شوند).

سه انتخاب داری:

| گزینه | هزینه | دائمی بودن دیتابیس |
|---|---|---|
| **Render Free** | رایگان | ❌ با هر deploy ریست می‌شود |
| **Render Starter + Disk** | ۷ دلار/ماه | ✅ کامل دائمی |
| **Railway + Volume** | ~۵ دلار/ماه | ✅ کامل دائمی |

### اگر خواستی دیتابیس هم دائمی شود (Render Starter):
1. سرویس را از Free به **Starter** تغییر بده (Settings → Instance Type)
2. **Disks** → **Add Disk**:
   - Name: `data`
   - Mount Path: `/var/data`
   - Size: `1 GB`
3. Environment Variables → اضافه کن:
   - `DB_PATH` = `/var/data/data.db`
4. **Manual Deploy** → Deploy latest commit

از این به بعد هیچ داده‌ای پاک نمی‌شود ✅

> راه ارزان‌تر: Railway — سرویس + Volume ۱ گیگابایتی می‌شود حدود ۵ دلار در ماه، دیسک دائمی هم دارد.

---

## 🧩 بعد از دیپلوی — چک‌لیست

- [ ] `https://YOUR-APP.onrender.com/api/health` جواب `ok` می‌دهد
- [ ] آدرس را به من دادی (تا config را آپدیت کنم)
- [ ] در تلگرام: `/start` → دکمه مینی‌اپ → ثبت‌نام/ورود کار می‌کند
- [ ] پنل ادمین با `Topjjj` باز می‌شود
- [ ] ولت TON را در پنل ادمین ست کردی
- [ ] توکن گیت‌هاب را revoke کردی (GitHub → Settings → Developer settings)

---

## 💤 نکته درباره Render Free

سرویس رایگان بعد از **۱۵ دقیقه بی‌کاری می‌خوابد** و اولین باز شدن ۳۰-۵۰ ثانیه طول می‌کشد.
فرانت‌اند من این حالت را مدیریت می‌کند (تلاش مجدد خودکار) ولی برای اینکه هیچ‌وقت نخوابد:
- پلن Starter (۷ دلار) بگیر، یا
- یک سرویس رایگان مثل **UptimeRobot** بساز که هر ۵ دقیقه `/api/health` را صدا بزند

### با UptimeRobot (رایگان، برای بیدار نگه داشتن):
1. https://uptimerobot.com → Sign up
2. **Add New Monitor** → Type: `HTTP(s)`
3. URL: `https://YOUR-APP.onrender.com/api/health`
4. Interval: `5 minutes` → **Create Monitor**
