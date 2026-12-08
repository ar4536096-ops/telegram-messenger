# پیام‌رسان — ایمیج آماده برای هر پلتفرم ابری (Koyeb / Hugging Face / Fly / VPS)
FROM node:20-slim AS base

# ابزارهای لازم برای بهتر-sqlite3 (در صورت نبود prebuild)
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 make g++ ca-certificates curl \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# نصب وابستگی‌ها (کش بهتر)
COPY package.json package-lock.json* ./
RUN npm install --omit=dev --no-audit --no-fund

# کد برنامه
COPY . .

ENV NODE_ENV=production \
    PORT=8000

EXPOSE 8000

# start.js اول دیتابیس را از بکاپ برمی‌گرداند، بعد سرور را بالا می‌آورد
CMD ["npm", "start"]
