/**
 * 💾 بکاپ خودکار دیتابیس روی گیت‌هاب (ریپوی خصوصی)
 *
 * چرا؟ سرویس‌های رایگان (Render/Koyeb) دیسک دائمی ندارند و با هر ری‌استارت
 * فایل SQLite پاک می‌شود. این ماژول:
 *   ۱) هنگام بالا آمدن، اگر دیتابیس نبود → آخرین نسخه را از گیت‌هاب برمی‌گرداند
 *   ۲) هر چند دقیقه یک اسنپ‌شات می‌گیرد و روی گیت‌هاب می‌گذارد
 *   ۳) هنگام خاموش شدن (SIGTERM) یک بکاپ نهایی می‌گیرد
 *
 * متغیرهای محیطی:
 *   BACKUP_REPO   = owner/repo            (مثلاً user/messenger-db-backups)
 *   BACKUP_TOKEN  = ghp_xxx               (توکن با دسترسی repo)
 *   BACKUP_PATH   = data.db.b64           (نام فایل در ریپو)
 *   BACKUP_EVERY  = 300                   (ثانیه)
 *   DB_PATH       = ./data.db
 */
const fs = require('fs');
const path = require('path');
const os = require('os');

const REPO = process.env.BACKUP_REPO || '';
const TOKEN = process.env.BACKUP_TOKEN || '';
const FILE = process.env.BACKUP_PATH || 'data.db.b64';
const INTERVAL = Math.max(60, parseInt(process.env.BACKUP_EVERY || '300', 10)) * 1000;
const DB_PATH = process.env.DB_PATH || './data.db';
const API = 'https://api.github.com';
const ENABLED = Boolean(REPO && TOKEN);

const headers = () => ({
  Authorization: `Bearer ${TOKEN}`,
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'messenger-backup'
});

const log = (m) => console.log(`[backup] ${m}`);

/* ───────────── بازیابی هنگام بوت ───────────── */
async function restoreIfMissing() {
  if (!ENABLED) return { restored: false, reason: 'disabled' };
  if (fs.existsSync(DB_PATH) && fs.statSync(DB_PATH).size > 0) {
    return { restored: false, reason: 'db-exists' };
  }
  try {
    log(`جستجوی بکاپ در ${REPO}/${FILE} …`);
    const res = await fetch(`${API}/repos/${REPO}/contents/${FILE}`, { headers: headers() });
    if (res.status === 404) { log('بکاپی یافت نشد (اولین اجرا)'); return { restored: false, reason: 'no-backup' }; }
    if (!res.ok) { log(`خطای گیت‌هاب: ${res.status}`); return { restored: false, reason: 'http-' + res.status }; }

    const json = await res.json();
    const buf = Buffer.from(json.content || '', 'base64');
    if (!buf.length) return { restored: false, reason: 'empty' };

    fs.mkdirSync(path.dirname(path.resolve(DB_PATH)), { recursive: true });
    fs.writeFileSync(DB_PATH, buf);
    log(`✅ دیتابیس از بکاپ بازیابی شد (${(buf.length / 1024).toFixed(1)} KB)`);
    return { restored: true, size: buf.length };
  } catch (e) {
    log('بازیابی ناموفق: ' + e.message);
    return { restored: false, reason: e.message };
  }
}

/* ───────────── گرفتن اسنپ‌شات و آپلود ───────────── */
async function backupNow(db, { silent = false } = {}) {
  if (!ENABLED) return { ok: false, reason: 'disabled' };
  if (!fs.existsSync(DB_PATH)) return { ok: false, reason: 'no-db' };

  const tmp = path.join(os.tmpdir(), `snap-${Date.now()}.db`);
  try {
    // اسنپ‌شات امن (بدون قفل شدن دیتابیس)
    if (db && typeof db.backup === 'function') await db.backup(tmp);
    else fs.copyFileSync(DB_PATH, tmp);

    const content = fs.readFileSync(tmp).toString('base64');

    // آیا فایل قبلاً هست؟ (برای گرفتن sha)
    let sha;
    const head = await fetch(`${API}/repos/${REPO}/contents/${FILE}`, { headers: headers() });
    if (head.ok) {
      const j = await head.json().catch(() => null);
      sha = j?.sha;
    }

    const body = {
      message: `💾 backup ${new Date().toISOString()}`,
      content,
      committer: { name: 'messenger-backup', email: 'backup@local' }
    };
    if (sha) body.sha = sha;

    const put = await fetch(`${API}/repos/${REPO}/contents/${FILE}`, {
      method: 'PUT',
      headers: { ...headers(), 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });

    if (!put.ok) {
      const t = await put.text();
      log(`آپلود ناموفق ${put.status}: ${t.slice(0, 140)}`);
      return { ok: false, status: put.status };
    }
    if (!silent) log(`✅ بکاپ ذخیره شد (${(content.length * 0.75 / 1024).toFixed(1)} KB)`);
    return { ok: true };
  } catch (e) {
    log('بکاپ ناموفق: ' + e.message);
    return { ok: false, reason: e.message };
  } finally {
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
  }
}

/* ───────────── راه‌اندازی زمان‌بند ───────────── */
function startAutoBackup(getDb) {
  if (!ENABLED) { log('غیرفعال (BACKUP_REPO/BACKUP_TOKEN تنظیم نشده)'); return; }

  const run = async () => {
    const db = typeof getDb === 'function' ? getDb() : getDb;
    if (!db) return;
    await backupNow(db, { silent: true });
  };

  setInterval(run, INTERVAL).unref?.();
  setTimeout(run, 8000).unref?.();          // اولین بکاپ ۸ ثانیه بعد از بوت

  const bye = async (sig) => {
    log(`${sig} → بکاپ نهایی…`);
    await run();
    process.exit(0);
  };
  process.once('SIGTERM', () => bye('SIGTERM'));
  process.once('SIGINT', () => bye('SIGINT'));

  log(`زمان‌بند فعال — هر ${INTERVAL / 1000} ثانیه`);
}

module.exports = { restoreIfMissing, backupNow, startAutoBackup, ENABLED };
