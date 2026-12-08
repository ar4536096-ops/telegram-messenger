# پیام‌رسان — ایمیج آماده برای هر پلتفرم ابری (Koyeb / Render / Fly / VPS)
FROM node:22-slim

WORKDIR /app

# فقط ابزارهای سبک — نیازی به کامپایل نیست (از node:sqlite داخلی استفاده می‌شود)
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl \
 && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json* ./
RUN npm install --omit=dev --omit=optional --no-audit --no-fund

COPY . .

ENV NODE_ENV=production \
    PORT=8000

EXPOSE 8000

# start.js اول دیتابیس را از بکاپ برمی‌گرداند، بعد سرور را بالا می‌آورد
CMD ["npm", "start"]
