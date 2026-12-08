require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');
const db = require('./db');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// Helpers
function getSetting(key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : '';
}
function setSetting(key, value) {
  db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(key, String(value));
}
function genReferralCode() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}
function getUserByTelegramId(tid) {
  return db.prepare('SELECT * FROM users WHERE telegram_id = ?').get(String(tid));
}
function isAdmin(user) {
  return user && (user.is_admin === 1 || user.telegram_id === 'admin');
}

// ============ AUTH & USER ============
app.post('/api/auth/register', (req, res) => {
  const { telegramId, name, photo, referralCode, username } = req.body;
  if (!telegramId || !name) return res.status(400).json({ error: 'آیدی و نام الزامی است' });

  if (getSetting('registration_open') !== '1') {
    return res.status(403).json({ error: 'ثبت‌نام در حال حاضر بسته است' });
  }

  const existing = getUserByTelegramId(telegramId);
  if (existing) {
    if (existing.is_suspended) return res.status(403).json({ error: 'حساب شما تعلیق شده است. با پشتیبانی در تماس باشید.' });
    return res.json({ user: existing, isNew: false });
  }

  const refCode = genReferralCode();
  const referredBy = referralCode || '';

  // Count referrals for channel/story activation
  if (referredBy) {
    const referrer = db.prepare('SELECT * FROM users WHERE referral_code = ?').get(referredBy);
    if (referrer) {
      // Update referral count for user's chats? We'll track via users table
      // Check if referrer has pending channel request
      const pendingChats = db.prepare("SELECT * FROM chats WHERE owner_id = ? AND type IN ('channel','group')").all(referrer.telegram_id);
      pendingChats.forEach(chat => {
        db.prepare('UPDATE chats SET referral_count = referral_count + 1 WHERE id = ?').run(chat.id);
        const updated = db.prepare('SELECT * FROM chats WHERE id = ?').get(chat.id);
        if (updated.referral_count >= 5 && updated.type === 'channel') {
          // Auto-notify via socket
          io.emit('channel_activated', { chatId: chat.id, ownerId: referrer.telegram_id });
        }
      });
    }
  }

  const info = db.prepare(`
    INSERT INTO users (telegram_id, name, username, photo, referral_code, referred_by)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(String(telegramId), name, username || '', photo || '', refCode, referredBy);

  const user = getUserByTelegramId(telegramId);
  
  // Auto-join official channel
  const officialId = getSetting('official_channel_id');
  if (officialId) {
    try {
      db.prepare('INSERT OR IGNORE INTO chat_members (chat_id, user_telegram_id) VALUES (?, ?)').run(officialId, String(telegramId));
    } catch(e) {}
  }

  // Auto-join support & premium
  const support = db.prepare("SELECT id FROM chats WHERE type='support'").get();
  const premium = db.prepare("SELECT id FROM chats WHERE type='premium'").get();
  if (support) db.prepare('INSERT OR IGNORE INTO chat_members (chat_id, user_telegram_id) VALUES (?, ?)').run(support.id, String(telegramId));
  if (premium) db.prepare('INSERT OR IGNORE INTO chat_members (chat_id, user_telegram_id) VALUES (?, ?)').run(premium.id, String(telegramId));

  res.json({ user, isNew: true });
});

app.get('/api/user/:telegramId', (req, res) => {
  const user = getUserByTelegramId(req.params.telegramId);
  if (!user) return res.status(404).json({ error: 'کاربر یافت نشد' });
  const gifts = db.prepare('SELECT * FROM gifts_owned WHERE owner_id = ? ORDER BY created_at DESC').all(user.telegram_id);
  res.json({ user, gifts });
});

app.put('/api/user/:telegramId/profile', (req, res) => {
  const { name, bio, photo, chatBg } = req.body;
  const user = getUserByTelegramId(req.params.telegramId);
  if (!user) return res.status(404).json({ error: 'یافت نشد' });

  if (name !== undefined) db.prepare('UPDATE users SET name = ? WHERE telegram_id = ?').run(name, user.telegram_id);
  if (bio !== undefined) db.prepare('UPDATE users SET bio = ? WHERE telegram_id = ?').run(bio, user.telegram_id);
  if (photo !== undefined) db.prepare('UPDATE users SET photo = ? WHERE telegram_id = ?').run(photo, user.telegram_id);
  if (chatBg !== undefined) db.prepare('UPDATE users SET chat_bg = ? WHERE telegram_id = ?').run(chatBg, user.telegram_id);

  const updated = getUserByTelegramId(req.params.telegramId);
  res.json({ user: updated });
});

app.delete('/api/user/:telegramId', (req, res) => {
  const user = getUserByTelegramId(req.params.telegramId);
  if (!user) return res.status(404).json({ error: 'یافت نشد' });
  db.prepare('DELETE FROM users WHERE telegram_id = ?').run(user.telegram_id);
  db.prepare('DELETE FROM chat_members WHERE user_telegram_id = ?').run(user.telegram_id);
  res.json({ success: true });
});

app.get('/api/users/search', (req, res) => {
  const q = (req.query.q || '').trim();
  if (!q) return res.json([]);
  const users = db.prepare(`
    SELECT telegram_id, name, username, bio, photo, is_verified, is_premium, is_golden
    FROM users WHERE name LIKE ? OR username LIKE ? OR telegram_id LIKE ? LIMIT 20
  `).all(`%${q}%`, `%${q}%`, `%${q}%`);
  const groups = db.prepare(`
    SELECT id, title, description, photo, type, link, owner_id FROM chats
    WHERE (title LIKE ? OR link LIKE ?) AND type IN ('group','channel') LIMIT 20
  `).all(`%${q}%`, `%${q}%`);
  res.json({ users, groups });
});

// ============ CHATS ============
app.post('/api/chats', (req, res) => {
  const { type, title, description, ownerId, link, isPublic, photo } = req.body;
  if (!type || !title || !ownerId) return res.status(400).json({ error: 'اطلاعات ناقص' });

  const user = getUserByTelegramId(ownerId);
  if (!user) return res.status(404).json({ error: 'کاربر یافت نشد' });
  if (user.is_suspended) return res.status(403).json({ error: 'حساب تعلیق شده' });

  // Channel needs 5 referrals - check
  if (type === 'channel') {
    const referralCount = db.prepare('SELECT COUNT(*) as c FROM users WHERE referred_by = ?').get(user.referral_code).c;
    if (referralCount < 5) {
      return res.status(403).json({ 
        error: `برای ساخت چنل نیاز به ۵ دعوت دارید. شما ${referralCount} نفر دعوت کرده‌اید. کد دعوت شما: ${user.referral_code}`,
        referralCount,
        needed: 5
      });
    }
  }

  const chatLink = link ? link.replace('@', '').replace(/\s+/g, '_') : `chat_${Date.now()}`;
  
  try {
    const info = db.prepare(`
      INSERT INTO chats (type, title, description, photo, owner_id, link, is_public)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(type, title, description || '', photo || '', String(ownerId), chatLink, isPublic ? 1 : 0);

    const chatId = info.lastInsertRowid;
    db.prepare('INSERT INTO chat_members (chat_id, user_telegram_id, role) VALUES (?, ?, ?)').run(chatId, String(ownerId), 'owner');

    const chat = db.prepare('SELECT * FROM chats WHERE id = ?').get(chatId);
    res.json({ chat });
  } catch (e) {
    if (e.message.includes('UNIQUE')) return res.status(400).json({ error: 'این لینک قبلاً استفاده شده' });
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/chats/:userId', (req, res) => {
  const userId = req.params.userId;
  const chats = db.prepare(`
    SELECT c.*, cm.role as my_role,
      (SELECT text FROM messages WHERE chat_id = c.id ORDER BY created_at DESC LIMIT 1) as last_message,
      (SELECT created_at FROM messages WHERE chat_id = c.id ORDER BY created_at DESC LIMIT 1) as last_time,
      (SELECT COUNT(*) FROM chat_members WHERE chat_id = c.id) as member_count
    FROM chats c
    JOIN chat_members cm ON cm.chat_id = c.id AND cm.user_telegram_id = ?
    ORDER BY last_time DESC
  `).all(userId);

  // Add PV chats for support/premium if missing
  const hasSupport = chats.some(c => c.type === 'support');
  const hasPremium = chats.some(c => c.type === 'premium');
  if (!hasSupport) {
    const s = db.prepare("SELECT * FROM chats WHERE type='support'").get();
    if (s) chats.unshift({ ...s, member_count: 1, last_message: 'پشتیبانی رسمی', last_time: new Date().toISOString() });
  }
  if (!hasPremium) {
    const p = db.prepare("SELECT * FROM chats WHERE type='premium'").get();
    if (p) chats.splice(1, 0, { ...p, member_count: 1, last_message: 'خرید تیک آبی', last_time: new Date().toISOString() });
  }

  res.json(chats);
});

app.get('/api/chats/detail/:chatId', (req, res) => {
  const chat = db.prepare('SELECT * FROM chats WHERE id = ?').get(req.params.chatId);
  if (!chat) return res.status(404).json({ error: 'چت یافت نشد' });
  const members = db.prepare(`
    SELECT u.telegram_id, u.name, u.photo, u.is_verified, u.is_premium, u.is_golden, cm.role
    FROM chat_members cm JOIN users u ON u.telegram_id = cm.user_telegram_id
    WHERE cm.chat_id = ?
  `).all(req.params.chatId);
  res.json({ chat, members });
});

app.put('/api/chats/:chatId', (req, res) => {
  const { title, description, photo, isPublic, isClosed, isTimed, timedSeconds } = req.body;
  const chat = db.prepare('SELECT * FROM chats WHERE id = ?').get(req.params.chatId);
  if (!chat) return res.status(404).json({ error: 'یافت نشد' });

  if (title !== undefined) db.prepare('UPDATE chats SET title = ? WHERE id = ?').run(title, req.params.chatId);
  if (description !== undefined) db.prepare('UPDATE chats SET description = ? WHERE id = ?').run(description, req.params.chatId);
  if (photo !== undefined) db.prepare('UPDATE chats SET photo = ? WHERE id = ?').run(photo, req.params.chatId);
  if (isPublic !== undefined) db.prepare('UPDATE chats SET is_public = ? WHERE id = ?').run(isPublic ? 1 : 0, req.params.chatId);
  if (isClosed !== undefined) db.prepare('UPDATE chats SET is_closed = ? WHERE id = ?').run(isClosed ? 1 : 0, req.params.chatId);
  if (isTimed !== undefined) db.prepare('UPDATE chats SET is_timed = ? WHERE id = ?').run(isTimed ? 1 : 0, req.params.chatId);
  if (timedSeconds !== undefined) db.prepare('UPDATE chats SET timed_seconds = ? WHERE id = ?').run(timedSeconds, req.params.chatId);

  const updated = db.prepare('SELECT * FROM chats WHERE id = ?').get(req.params.chatId);
  res.json({ chat: updated });
});

app.delete('/api/chats/:chatId', (req, res) => {
  const { ownerId } = req.body;
  const chat = db.prepare('SELECT * FROM chats WHERE id = ?').get(req.params.chatId);
  if (!chat) return res.status(404).json({ error: 'یافت نشد' });
  if (chat.owner_id !== String(ownerId)) return res.status(403).json({ error: 'فقط مالک می‌تواند حذف کند' });
  db.prepare('DELETE FROM chats WHERE id = ?').run(req.params.chatId);
  res.json({ success: true });
});

app.post('/api/chats/:chatId/transfer', (req, res) => {
  const { newOwnerId } = req.body;
  const chat = db.prepare('SELECT * FROM chats WHERE id = ?').get(req.params.chatId);
  if (!chat) return res.status(404).json({ error: 'یافت نشد' });
  db.prepare('UPDATE chats SET owner_id = ? WHERE id = ?').run(String(newOwnerId), req.params.chatId);
  db.prepare('UPDATE chat_members SET role = ? WHERE chat_id = ? AND user_telegram_id = ?').run('owner', req.params.chatId, String(newOwnerId));
  res.json({ success: true });
});

app.post('/api/chats/:chatId/join', (req, res) => {
  const { userId } = req.body;
  const chat = db.prepare('SELECT * FROM chats WHERE id = ?').get(req.params.chatId);
  if (!chat) return res.status(404).json({ error: 'یافت نشد' });
  if (chat.is_closed) return res.status(403).json({ error: 'این گروه/چنل بسته است' });
  db.prepare('INSERT OR IGNORE INTO chat_members (chat_id, user_telegram_id) VALUES (?, ?)').run(req.params.chatId, String(userId));
  res.json({ success: true });
});

// ============ MESSAGES ============
app.get('/api/messages/:chatId', (req, res) => {
  const messages = db.prepare(`
    SELECT * FROM messages WHERE chat_id = ? AND is_deleted = 0 ORDER BY created_at ASC LIMIT 200
  `).all(req.params.chatId);
  
  // Auto-delete timed messages
  const now = new Date();
  messages.forEach(m => {
    if (m.expires_at && new Date(m.expires_at) < now) {
      db.prepare('UPDATE messages SET is_deleted = 1 WHERE id = ?').run(m.id);
    }
  });
  const filtered = messages.filter(m => !m.expires_at || new Date(m.expires_at) > now);
  res.json(filtered);
});

app.post('/api/messages', (req, res) => {
  const { chatId, senderId, senderName, text, photo, type, pollQuestion, pollOptions, pollAnonymous, forwardedFrom } = req.body;
  if (!chatId || !senderId) return res.status(400).json({ error: 'اطلاعات ناقص' });

  const chat = db.prepare('SELECT * FROM chats WHERE id = ?').get(chatId);
  if (!chat) return res.status(404).json({ error: 'چت یافت نشد' });
  if (chat.is_closed && chat.type === 'channel') return res.status(403).json({ error: 'چنل بسته است' });

  const user = getUserByTelegramId(senderId);
  if (user && user.is_suspended) return res.status(403).json({ error: 'حساب تعلیق شده' });

  let expiresAt = null;
  if (chat.is_timed && chat.timed_seconds > 0) {
    expiresAt = new Date(Date.now() + chat.timed_seconds * 1000).toISOString();
  }

  const info = db.prepare(`
    INSERT INTO messages (chat_id, sender_id, sender_name, text, photo, type, poll_question, poll_options, poll_anonymous, forwarded_from, expires_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(chatId, String(senderId), senderName || user?.name || '', text || '', photo || '', type || 'text', pollQuestion || '', JSON.stringify(pollOptions || []), pollAnonymous ? 1 : 0, forwardedFrom || '', expiresAt);

  const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(info.lastInsertRowid);
  io.to(`chat_${chatId}`).emit('new_message', msg);
  res.json({ message: msg });
});

app.put('/api/messages/:messageId', (req, res) => {
  const { text, senderId } = req.body;
  const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(req.params.messageId);
  if (!msg) return res.status(404).json({ error: 'پیام یافت نشد' });
  if (msg.sender_id !== String(senderId)) return res.status(403).json({ error: 'فقط فرستنده می‌تواند ویرایش کند' });
  db.prepare('UPDATE messages SET text = ?, is_edited = 1 WHERE id = ?').run(text, req.params.messageId);
  const updated = db.prepare('SELECT * FROM messages WHERE id = ?').get(req.params.messageId);
  io.emit('message_edited', updated);
  res.json({ message: updated });
});

app.delete('/api/messages/:messageId', (req, res) => {
  const { senderId } = req.body;
  const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(req.params.messageId);
  if (!msg) return res.status(404).json({ error: 'یافت نشد' });
  // Allow sender or chat owner or admin to delete
  const chat = db.prepare('SELECT * FROM chats WHERE id = ?').get(msg.chat_id);
  const user = getUserByTelegramId(senderId);
  if (msg.sender_id !== String(senderId) && chat?.owner_id !== String(senderId) && !isAdmin(user)) {
    return res.status(403).json({ error: 'دسترسی ندارید' });
  }
  db.prepare('UPDATE messages SET is_deleted = 1 WHERE id = ?').run(req.params.messageId);
  io.emit('message_deleted', { messageId: req.params.messageId, chatId: msg.chat_id });
  res.json({ success: true });
});

app.post('/api/messages/:messageId/react', (req, res) => {
  const { userId, emoji } = req.body;
  const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(req.params.messageId);
  if (!msg) return res.status(404).json({ error: 'یافت نشد' });
  let reactions = {};
  try { reactions = JSON.parse(msg.reactions || '{}'); } catch(e) {}
  if (!reactions[emoji]) reactions[emoji] = [];
  if (reactions[emoji].includes(String(userId))) {
    reactions[emoji] = reactions[emoji].filter(id => id !== String(userId));
  } else {
    reactions[emoji].push(String(userId));
  }
  db.prepare('UPDATE messages SET reactions = ? WHERE id = ?').run(JSON.stringify(reactions), req.params.messageId);
  const updated = db.prepare('SELECT * FROM messages WHERE id = ?').get(req.params.messageId);
  io.emit('message_reacted', updated);
  res.json({ message: updated });
});

app.post('/api/messages/:messageId/forward', (req, res) => {
  const { targetChatId, senderId } = req.body;
  const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(req.params.messageId);
  if (!msg) return res.status(404).json({ error: 'یافت نشد' });
  const user = getUserByTelegramId(senderId);
  const info = db.prepare(`
    INSERT INTO messages (chat_id, sender_id, sender_name, text, photo, type, forwarded_from)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(targetChatId, String(senderId), user?.name || '', msg.text, msg.photo, msg.type, `فوروارد از ${msg.sender_name}`);
  const newMsg = db.prepare('SELECT * FROM messages WHERE id = ?').get(info.lastInsertRowid);
  io.to(`chat_${targetChatId}`).emit('new_message', newMsg);
  res.json({ message: newMsg });
});

app.post('/api/messages/:messageId/vote', (req, res) => {
  const { userId, optionIndex } = req.body;
  const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(req.params.messageId);
  if (!msg) return res.status(404).json({ error: 'یافت نشد' });
  let votes = {};
  try { votes = JSON.parse(msg.poll_votes || '{}'); } catch(e) {}
  votes[String(userId)] = optionIndex;
  db.prepare('UPDATE messages SET poll_votes = ? WHERE id = ?').run(JSON.stringify(votes), req.params.messageId);
  const updated = db.prepare('SELECT * FROM messages WHERE id = ?').get(req.params.messageId);
  io.emit('poll_voted', updated);
  res.json({ message: updated });
});

// ============ SUPPORT ============
app.post('/api/support/ticket', (req, res) => {
  const { userId, type, message } = req.body;
  if (!userId || !message) return res.status(400).json({ error: 'پیام خالی است' });
  const info = db.prepare('INSERT INTO support_tickets (user_id, type, message) VALUES (?, ?, ?)').run(String(userId), type || 'contact', message);
  const ticket = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(info.lastInsertRowid);
  io.emit('new_ticket', ticket);
  res.json({ ticket });
});

app.get('/api/support/tickets/:userId', (req, res) => {
  const tickets = db.prepare('SELECT * FROM support_tickets WHERE user_id = ? ORDER BY created_at DESC').all(req.params.userId);
  res.json(tickets);
});

// ============ SHOP ============
app.get('/api/shop/items', (req, res) => {
  const items = db.prepare('SELECT * FROM shop_items WHERE is_available = 1').all();
  res.json(items);
});

app.post('/api/shop/buy', (req, res) => {
  const { userId, itemId, targetId, isAnonymous, txHash } = req.body;
  const item = db.prepare('SELECT * FROM shop_items WHERE id = ?').get(itemId);
  if (!item) return res.status(404).json({ error: 'آیتم یافت نشد' });
  const user = getUserByTelegramId(userId);
  if (!user) return res.status(404).json({ error: 'کاربر یافت نشد' });

  const target = targetId ? getUserByTelegramId(targetId) : user;

  const info = db.prepare(`
    INSERT INTO orders (user_id, item_id, item_name, price_ton, tx_hash, target_id, is_anonymous, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')
  `).run(String(userId), itemId, item.name, item.price_ton, txHash || '', targetId || String(userId), isAnonymous ? 1 : 0);

  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(info.lastInsertRowid);

  // Auto-approve for demo (in production verify TON tx)
  // For now, approve immediately if txHash provided or demo mode
  if (txHash || process.env.NODE_ENV !== 'production') {
    db.prepare("UPDATE orders SET status = 'approved' WHERE id = ?").run(order.id);
    
    if (item.type === 'blue_tick') {
      db.prepare('UPDATE users SET is_verified = 1, is_premium = 1 WHERE telegram_id = ?').run(target.telegram_id);
    } else if (item.type === 'golden_name') {
      db.prepare('UPDATE users SET is_golden = 1 WHERE telegram_id = ?').run(target.telegram_id);
    } else if (item.type === 'gift') {
      db.prepare('INSERT INTO gifts_owned (owner_id, gift_name, emoji, from_user, is_anonymous) VALUES (?, ?, ?, ?, ?)').run(
        target.telegram_id, item.name, item.emoji, isAnonymous ? 'ناشناس' : user.name, isAnonymous ? 1 : 0
      );
    }
    order.status = 'approved';
  }

  res.json({ order, wallet: getSetting('ton_wallet') });
});

// ============ STORIES ============
app.post('/api/stories', (req, res) => {
  const { channelId, ownerId, mediaUrl, mediaType } = req.body;
  const chat = db.prepare('SELECT * FROM chats WHERE id = ?').get(channelId);
  if (!chat) return res.status(404).json({ error: 'چنل یافت نشد' });
  if (!chat.story_enabled) return res.status(403).json({ error: 'استوری برای این چنل فعال نیست. نیاز به ۲ دعوت دارید.' });

  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const info = db.prepare('INSERT INTO stories (channel_id, owner_id, media_url, media_type, expires_at) VALUES (?, ?, ?, ?, ?)').run(channelId, String(ownerId), mediaUrl, mediaType || 'photo', expiresAt);
  const story = db.prepare('SELECT * FROM stories WHERE id = ?').get(info.lastInsertRowid);
  io.emit('new_story', story);
  res.json({ story });
});

app.get('/api/stories/channel/:channelId', (req, res) => {
  const stories = db.prepare('SELECT * FROM stories WHERE channel_id = ? AND expires_at > datetime("now") ORDER BY created_at DESC').all(req.params.channelId);
  res.json(stories);
});

app.post('/api/stories/:storyId/view', (req, res) => {
  db.prepare('UPDATE stories SET views = views + 1 WHERE id = ?').run(req.params.storyId);
  res.json({ success: true });
});

app.post('/api/stories/request', (req, res) => {
  const { channelId, ownerId } = req.body;
  const user = getUserByTelegramId(ownerId);
  const referralCount = db.prepare('SELECT COUNT(*) as c FROM users WHERE referred_by = ?').get(user.referral_code).c;
  if (referralCount >= 2) {
    db.prepare('UPDATE chats SET story_enabled = 1 WHERE id = ?').run(channelId);
    res.json({ success: true, message: 'استوری فعال شد!' });
  } else {
    res.status(403).json({ error: `برای فعال‌سازی استوری نیاز به ۲ دعوت دارید. شما ${referralCount} نفر دارید.` });
  }
});

// ============ ADMIN ============
app.post('/api/admin/verify', (req, res) => {
  const { code, userId } = req.body;
  const adminCode = process.env.ADMIN_CODE || 'Topjjj';
  if (code === adminCode) {
    const user = getUserByTelegramId(userId);
    if (user) db.prepare('UPDATE users SET is_admin = 1 WHERE telegram_id = ?').run(user.telegram_id);
    res.json({ success: true });
  } else {
    res.status(403).json({ error: 'کد اشتباه است' });
  }
});

app.get('/api/admin/stats', (req, res) => {
  const totalUsers = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  const totalGroups = db.prepare("SELECT COUNT(*) as c FROM chats WHERE type='group'").get().c;
  const totalChannels = db.prepare("SELECT COUNT(*) as c FROM chats WHERE type='channel'").get().c;
  const blueTickOrders = db.prepare("SELECT COUNT(*) as c FROM orders WHERE item_name LIKE '%تیک%' OR item_name LIKE '%blue%'").get().c;
  const totalOrders = db.prepare('SELECT COUNT(*) as c FROM orders').get().c;
  const openTickets = db.prepare("SELECT COUNT(*) as c FROM support_tickets WHERE status='open'").get().c;
  const totalMessages = db.prepare('SELECT COUNT(*) as c FROM messages').get().c;
  const settings = {};
  db.prepare('SELECT * FROM settings').all().forEach(s => settings[s.key] = s.value);
  res.json({ totalUsers, totalGroups, totalChannels, blueTickOrders, totalOrders, openTickets, totalMessages, settings });
});

app.get('/api/admin/users', (req, res) => {
  const users = db.prepare('SELECT * FROM users ORDER BY created_at DESC LIMIT 100').all();
  res.json(users);
});

app.get('/api/admin/chats', (req, res) => {
  const chats = db.prepare('SELECT * FROM chats ORDER BY created_at DESC LIMIT 100').all();
  res.json(chats);
});

app.get('/api/admin/tickets', (req, res) => {
  const tickets = db.prepare('SELECT * FROM support_tickets ORDER BY created_at DESC LIMIT 100').all();
  res.json(tickets);
});

app.get('/api/admin/orders', (req, res) => {
  const orders = db.prepare('SELECT * FROM orders ORDER BY created_at DESC LIMIT 100').all();
  res.json(orders);
});

app.get('/api/admin/shop', (req, res) => {
  const items = db.prepare('SELECT * FROM shop_items').all();
  res.json(items);
});

app.put('/api/admin/shop/:itemId', (req, res) => {
  const { priceTon, isAvailable, name } = req.body;
  if (priceTon !== undefined) db.prepare('UPDATE shop_items SET price_ton = ? WHERE id = ?').run(priceTon, req.params.itemId);
  if (isAvailable !== undefined) db.prepare('UPDATE shop_items SET is_available = ? WHERE id = ?').run(isAvailable ? 1 : 0, req.params.itemId);
  if (name !== undefined) db.prepare('UPDATE shop_items SET name = ? WHERE id = ?').run(name, req.params.itemId);
  const item = db.prepare('SELECT * FROM shop_items WHERE id = ?').get(req.params.itemId);
  res.json({ item });
});

app.post('/api/admin/user/suspend', (req, res) => {
  const { telegramId } = req.body;
  db.prepare('UPDATE users SET is_suspended = 1 WHERE telegram_id = ?').run(String(telegramId));
  res.json({ success: true });
});

app.post('/api/admin/user/unsuspend', (req, res) => {
  const { telegramId } = req.body;
  db.prepare('UPDATE users SET is_suspended = 0 WHERE telegram_id = ?').run(String(telegramId));
  res.json({ success: true });
});

app.post('/api/admin/user/give-tick', (req, res) => {
  const { telegramId } = req.body;
  db.prepare('UPDATE users SET is_verified = 1, is_premium = 1 WHERE telegram_id = ?').run(String(telegramId));
  res.json({ success: true });
});

app.post('/api/admin/user/remove-tick', (req, res) => {
  const { telegramId } = req.body;
  db.prepare('UPDATE users SET is_verified = 0, is_premium = 0 WHERE telegram_id = ?').run(String(telegramId));
  res.json({ success: true });
});

app.post('/api/admin/chat/close', (req, res) => {
  const { chatId } = req.body;
  db.prepare('UPDATE chats SET is_closed = 1 WHERE id = ?').run(chatId);
  res.json({ success: true });
});

app.post('/api/admin/chat/open', (req, res) => {
  const { chatId } = req.body;
  db.prepare('UPDATE chats SET is_closed = 0 WHERE id = ?').run(chatId);
  res.json({ success: true });
});

app.post('/api/admin/chat/warn', (req, res) => {
  const { chatId, message } = req.body;
  // Send warning as system message
  db.prepare("INSERT INTO messages (chat_id, sender_id, sender_name, text, type) VALUES (?, 'admin', 'مدیریت', ?, 'text')").run(chatId, `⚠️ اخطار: ${message || 'لطفاً قوانین را رعایت کنید'}`);
  res.json({ success: true });
});

app.post('/api/admin/chat/delete', (req, res) => {
  const { chatId } = req.body;
  db.prepare('DELETE FROM chats WHERE id = ?').run(chatId);
  res.json({ success: true });
});

app.post('/api/admin/ticket/reply', (req, res) => {
  const { ticketId, reply } = req.body;
  db.prepare("UPDATE support_tickets SET admin_reply = ?, status = 'replied' WHERE id = ?").run(reply, ticketId);
  const ticket = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(ticketId);
  // Send reply as message in support chat
  const support = db.prepare("SELECT id FROM chats WHERE type='support'").get();
  if (support) {
    db.prepare("INSERT INTO messages (chat_id, sender_id, sender_name, text) VALUES (?, 'admin', 'پشتیبانی', ?)").run(support.id, reply);
    io.to(`chat_${support.id}`).emit('new_message', { chat_id: support.id, sender_name: 'پشتیبانی', text: reply });
  }
  res.json({ ticket });
});

app.post('/api/admin/settings', (req, res) => {
  const { key, value } = req.body;
  setSetting(key, value);
  res.json({ success: true });
});

app.post('/api/admin/channel/post', (req, res) => {
  const { text, photo } = req.body;
  const channelId = getSetting('official_channel_id');
  if (!channelId) return res.status(400).json({ error: 'چنل رسمی تنظیم نشده' });
  const info = db.prepare("INSERT INTO messages (chat_id, sender_id, sender_name, text, photo, type) VALUES (?, 'admin', 'کانال رسمی', ?, ?, 'text')").run(channelId, text, photo || '');
  const msg = db.prepare('SELECT * FROM messages WHERE id = ?').get(info.lastInsertRowid);
  io.to(`chat_${channelId}`).emit('new_message', msg);
  res.json({ message: msg });
});

app.post('/api/admin/order/approve', (req, res) => {
  const { orderId } = req.body;
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  if (!order) return res.status(404).json({ error: 'یافت نشد' });
  db.prepare("UPDATE orders SET status = 'approved' WHERE id = ?").run(orderId);
  const item = db.prepare('SELECT * FROM shop_items WHERE id = ?').get(order.item_id);
  const target = getUserByTelegramId(order.target_id);
  if (item && target) {
    if (item.type === 'blue_tick') db.prepare('UPDATE users SET is_verified = 1, is_premium = 1 WHERE telegram_id = ?').run(target.telegram_id);
    if (item.type === 'golden_name') db.prepare('UPDATE users SET is_golden = 1 WHERE telegram_id = ?').run(target.telegram_id);
    if (item.type === 'gift') db.prepare('INSERT INTO gifts_owned (owner_id, gift_name, emoji, from_user, is_anonymous) VALUES (?, ?, ?, ?, ?)').run(target.telegram_id, item.name, item.emoji, order.is_anonymous ? 'ناشناس' : order.user_id, order.is_anonymous);
  }
  res.json({ success: true });
});

// ============ REPORTS ============
app.post('/api/reports', (req, res) => {
  const { reporterId, targetType, targetId, reason } = req.body;
  db.prepare('INSERT INTO reports (reporter_id, target_type, target_id, reason) VALUES (?, ?, ?, ?)').run(String(reporterId), targetType, String(targetId), reason || '');
  // Auto-notify admin if many reports
  const count = db.prepare('SELECT COUNT(*) as c FROM reports WHERE target_type = ? AND target_id = ?').get(targetType, String(targetId)).c;
  if (count >= 3) {
    io.emit('many_reports', { targetType, targetId, count });
  }
  res.json({ success: true });
});

// ============ SOCKET ============
io.on('connection', (socket) => {
  console.log('User connected:', socket.id);
  socket.on('join_chat', (chatId) => {
    socket.join(`chat_${chatId}`);
  });
  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);
  });
});

// Health
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString(), users: db.prepare('SELECT COUNT(*) as c FROM users').get().c });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Server running on http://0.0.0.0:${PORT}`);
  console.log(`📱 Mini App: http://localhost:${PORT}`);
  console.log(`🤖 Bot Token: ${process.env.BOT_TOKEN ? 'Set' : 'Not set'}`);
});

// اجرای بات داخل همان سرویس (برای Render/Railway که فقط یک سرویس رایگان دارند)
// با RUN_BOT=false می‌توان خاموشش کرد
if (process.env.BOT_TOKEN && process.env.RUN_BOT !== 'false') {
  try {
    require('./bot.js');
    console.log('🤖 Bot started inside server process');
  } catch (e) {
    console.error('⚠️ Bot failed to start:', e.message);
  }
}
