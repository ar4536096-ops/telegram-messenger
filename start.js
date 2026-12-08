/**
 * 🚀 نقطه شروع اپ
 * قبل از بالا آمدن سرور، اگر دیتابیس موجود نیست آن را از بکاپ گیت‌هاب برمی‌گرداند
 * (برای سرویس‌های رایگانی که دیسک دائمی ندارند: Render / Koyeb / Railway)
 */
require('dotenv').config();
const backup = require('./lib/backup');

(async () => {
  try {
    const r = await backup.restoreIfMissing();
    if (r.restored) console.log('📦 دیتابیس از نسخه پشتیبان بازیابی شد');
  } catch (e) {
    console.error('⚠️ بازیابی دیتابیس ناموفق:', e.message);
  }

  // سرور (که خودش بات را هم اجرا می‌کند اگر RUN_BOT=false نباشد)
  require('./server.js');

  // شروع بکاپ خودکار بعد از آماده شدن سرور
  setTimeout(() => {
    try {
      const db = require('./db');
      backup.startAutoBackup(db);
    } catch (e) {
      console.error('⚠️ بکاپ خودکار فعال نشد:', e.message);
    }
  }, 3000);
})();
