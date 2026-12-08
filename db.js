const Database = require('better-sqlite3');
const path = require('path');

const db = new Database(process.env.DB_PATH || './data.db');

// Enable WAL for performance
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  username TEXT,
  bio TEXT DEFAULT '',
  photo TEXT DEFAULT '',
  referral_code TEXT UNIQUE NOT NULL,
  referred_by TEXT DEFAULT '',
  is_premium INTEGER DEFAULT 0,
  is_verified INTEGER DEFAULT 0,
  is_golden INTEGER DEFAULT 0,
  is_suspended INTEGER DEFAULT 0,
  is_admin INTEGER DEFAULT 0,
  chat_bg TEXT DEFAULT 'default',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS chats (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL, -- pv, group, channel, support, premium
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  photo TEXT DEFAULT '',
  owner_id TEXT NOT NULL,
  link TEXT UNIQUE,
  is_public INTEGER DEFAULT 1,
  is_closed INTEGER DEFAULT 0,
  is_timed INTEGER DEFAULT 0,
  timed_seconds INTEGER DEFAULT 0,
  referral_count INTEGER DEFAULT 0,
  story_enabled INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS chat_members (
  chat_id INTEGER NOT NULL,
  user_telegram_id TEXT NOT NULL,
  role TEXT DEFAULT 'member',
  joined_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (chat_id, user_telegram_id),
  FOREIGN KEY (chat_id) REFERENCES chats(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  chat_id INTEGER NOT NULL,
  sender_id TEXT NOT NULL,
  sender_name TEXT DEFAULT '',
  text TEXT DEFAULT '',
  photo TEXT DEFAULT '',
  type TEXT DEFAULT 'text', -- text, photo, poll, gift, story
  poll_question TEXT DEFAULT '',
  poll_options TEXT DEFAULT '[]',
  poll_votes TEXT DEFAULT '{}',
  poll_anonymous INTEGER DEFAULT 1,
  reactions TEXT DEFAULT '{}',
  is_edited INTEGER DEFAULT 0,
  is_deleted INTEGER DEFAULT 0,
  forwarded_from TEXT DEFAULT '',
  expires_at DATETIME DEFAULT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (chat_id) REFERENCES chats(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS support_tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL, -- unblock, report, contact, premium
  message TEXT NOT NULL,
  status TEXT DEFAULT 'open', -- open, replied, closed
  admin_reply TEXT DEFAULT '',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS shop_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  price_ton REAL NOT NULL,
  type TEXT NOT NULL, -- blue_tick, golden_name, gift
  emoji TEXT DEFAULT '🎁',
  is_available INTEGER DEFAULT 1,
  description TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  item_id INTEGER NOT NULL,
  item_name TEXT NOT NULL,
  price_ton REAL NOT NULL,
  tx_hash TEXT DEFAULT '',
  status TEXT DEFAULT 'pending', -- pending, approved, rejected
  target_id TEXT DEFAULT '',
  is_anonymous INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS gifts_owned (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id TEXT NOT NULL,
  gift_name TEXT NOT NULL,
  emoji TEXT DEFAULT '🎁',
  from_user TEXT DEFAULT '',
  is_anonymous INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS stories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel_id INTEGER NOT NULL,
  owner_id TEXT NOT NULL,
  media_url TEXT NOT NULL,
  media_type TEXT DEFAULT 'photo', -- photo, video
  views INTEGER DEFAULT 0,
  expires_at DATETIME NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (channel_id) REFERENCES chats(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reporter_id TEXT NOT NULL,
  target_type TEXT NOT NULL, -- user, group, channel, message
  target_id TEXT NOT NULL,
  reason TEXT DEFAULT '',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
`);

// Seed default settings
const defaultSettings = {
  registration_open: '1',
  ton_wallet: 'UQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  official_channel_id: '',
  explore_enabled: '0',
  blue_tick_price: '0.10',
  golden_name_price: '0.60',
  gift_price: '0.20'
};

const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
for (const [k, v] of Object.entries(defaultSettings)) {
  insertSetting.run(k, v);
}

// Seed shop items
const shopSeed = [
  { name: 'تیک آبی', price_ton: 0.10, type: 'blue_tick', emoji: '✅', description: 'تیک آبی رسمی برای پروفایل شما' },
  { name: 'نام طلایی', price_ton: 0.60, type: 'golden_name', emoji: '👑', description: 'نام شما طلایی و متحرک می‌شود' },
  { name: 'سیبیل و سیگار برگ', price_ton: 0.20, type: 'gift', emoji: '🚬', description: 'گیفت خاص و خفن با انیمیشن' },
  { name: 'قلب طلایی', price_ton: 0.15, type: 'gift', emoji: '💛', description: 'گیفت قلب طلایی' },
  { name: 'الماس', price_ton: 0.50, type: 'gift', emoji: '💎', description: 'گیفت الماس لوکس' }
];

const insertShop = db.prepare('INSERT OR IGNORE INTO shop_items (name, price_ton, type, emoji, description) VALUES (?, ?, ?, ?, ?)');
shopSeed.forEach(item => {
  // Check if exists
  const exists = db.prepare('SELECT id FROM shop_items WHERE name = ?').get(item.name);
  if (!exists) insertShop.run(item.name, item.price_ton, item.type, item.emoji, item.description);
});

// Create official support and premium chats if not exists
function ensureSystemChats() {
  const supportExists = db.prepare("SELECT id FROM chats WHERE type='support'").get();
  if (!supportExists) {
    const info = db.prepare("INSERT INTO chats (type, title, description, owner_id, is_public) VALUES (?, ?, ?, ?, ?)").run(
      'support', 'پشتیبانی', 'پشتیبانی رسمی با تیک آبی', 'admin', 1
    );
    console.log('Support chat created:', info.lastInsertRowid);
  }
  const premiumExists = db.prepare("SELECT id FROM chats WHERE type='premium'").get();
  if (!premiumExists) {
    const info = db.prepare("INSERT INTO chats (type, title, description, owner_id, is_public) VALUES (?, ?, ?, ?, ?)").run(
      'premium', 'پریمیوم', 'خرید تیک آبی و امکانات ویژه', 'admin', 1
    );
    console.log('Premium chat created:', info.lastInsertRowid);
  }
  const channelExists = db.prepare("SELECT id FROM chats WHERE type='channel' AND title='کانال رسمی'").get();
  if (!channelExists) {
    const info = db.prepare("INSERT INTO chats (type, title, description, owner_id, is_public) VALUES (?, ?, ?, ?, ?)").run(
      'channel', 'کانال رسمی', 'کانال رسمی پیام‌رسان', 'admin', 1
    );
    console.log('Official channel created:', info.lastInsertRowid);
    db.prepare('UPDATE settings SET value = ? WHERE key = ?').run(String(info.lastInsertRowid), 'official_channel_id');
  }
}
ensureSystemChats();

module.exports = db;
