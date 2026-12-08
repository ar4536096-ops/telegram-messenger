/**
 * 🗄️ لایه سازگاری SQLite
 *
 * اگر Node نسخه ۲۲.۵ یا بالاتر باشد از ماژول داخلی `node:sqlite` استفاده می‌کند
 * (بدون نیاز به کامپایل، بدون هیچ پکیج بومی → روی Termux/اندروید عالی کار می‌کند)
 * در غیر این صورت به `better-sqlite3` برمی‌گردد.
 *
 * API دقیقاً مثل better-sqlite3 است:
 *   db.pragma('journal_mode = WAL')
 *   db.exec(sql)
 *   db.prepare(sql).run(...) / .get(...) / .all(...)
 *   db.backup(path)  db.close()
 */

let Impl = null;
let Engine = 'none';

try {
  // Node >= 22.5
  const { DatabaseSync } = require('node:sqlite');
  if (DatabaseSync) { Impl = { kind: 'node', DatabaseSync }; Engine = 'node:sqlite'; }
} catch { /* نسخه قدیمی‌تر */ }

if (!Impl) {
  try {
    const Better = require('better-sqlite3');
    Impl = { kind: 'better', Better };
    Engine = 'better-sqlite3';
  } catch { /* نصب نشده */ }
}

if (!Impl) {
  throw new Error(
    'هیچ درایور SQLite پیدا نشد. Node را به نسخه ۲۲.۵+ ارتقا بده یا better-sqlite3 را نصب کن.'
  );
}

function sanitize(params) {
  return params.map((v) => {
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (v === undefined) return null;
    return v;
  });
}

class Statement {
  constructor(stmt, kind) {
    this.stmt = stmt;
    this.kind = kind;
  }
  run(...params) {
    const r = this.stmt.run(...sanitize(params));
    if (r && typeof r === 'object' && 'changes' in r) {
      return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid ?? 0) };
    }
    return r;
  }
  get(...params) {
    return this.stmt.get(...sanitize(params));
  }
  all(...params) {
    return this.stmt.all(...sanitize(params));
  }
}

class Database {
  constructor(filename, opts = {}) {
    this.filename = filename;
    this.kind = Impl.kind;
    if (this.kind === 'better') {
      this.db = new Impl.Better(filename, opts);
    } else {
      this.db = new Impl.DatabaseSync(filename);
    }
    this._cache = new Map();
  }

  /** db.pragma('journal_mode = WAL') — برای گرفتن مقدار هم کار می‌کند */
  pragma(str) {
    if (this.kind === 'better') return this.db.pragma(str);
    const sql = `PRAGMA ${str}`;
    // اگر کوئری برگشتی باشد، نتیجه را بده
    try {
      const stmt = this.db.prepare(sql);
      const rows = stmt.all();
      if (Array.isArray(rows) && rows.length) {
        const first = rows[0];
        const vals = Object.values(first || {});
        return vals.length === 1 ? vals[0] : rows;
      }
      return undefined;
    } catch {
      this.db.exec(sql);
      return undefined;
    }
  }

  exec(sql) {
    return this.db.exec(sql);
  }

  prepare(sql) {
    if (this._cache.has(sql)) return this._cache.get(sql);
    const stmt = new Statement(this.db.prepare(sql), this.kind);
    this._cache.set(sql, stmt);
    return stmt;
  }

  /** اسنپ‌شات امن — در node:sqlite با VACUUM INTO */
  async backup(dest) {
    if (this.kind === 'better') return this.db.backup(dest);
    const fs = require('fs');
    try { fs.unlinkSync(dest); } catch { /* نبود، مهم نیست */ }
    const safe = String(dest).replace(/'/g, "''");
    this.db.exec(`VACUUM INTO '${safe}'`);
    return { ok: true };
  }

  close() {
    try { return this.db.close(); } catch { return undefined; }
  }
}

Database.engine = Engine;

module.exports = Database;
module.exports.engine = Engine;
