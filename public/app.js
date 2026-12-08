// Telegram Messenger Mini App - Frontend
// Backend URL: empty = same origin. Set window.BACKEND_URL in config.js to use a remote server (e.g. GitHub Pages + Render).
const BACKEND = (window.BACKEND_URL || '').trim().replace(/\/+$/, '');
const API = BACKEND;
let socket = null;
let currentUser = null;
let currentChat = null;
let chats = [];
let isAdmin = false;

// Telegram WebApp
const tg = window.Telegram?.WebApp;
if (tg) {
  tg.ready();
  tg.expand();
  tg.setHeaderColor('#FFFFFF');
  tg.setBackgroundColor('#F2F2F7');
}

// Helpers
function $(id) { return document.getElementById(id); }
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  $(id).classList.add('active');
}
function showPage(page) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  $(`page-${page}`).classList.add('active');
  document.querySelectorAll('.nav-item').forEach(n => n.classList.toggle('active', n.dataset.page === page));
}
function toast(msg, duration = 2500) {
  const t = $('toast');
  t.textContent = msg;
  t.style.display = 'block';
  setTimeout(() => t.style.display = 'none', duration);
}
function showError() {
  $('errorToast').style.display = 'flex';
  setTimeout(() => $('errorToast').style.display = 'none', 4000);
}
function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
}
function formatTime(dateStr) {
  const d = new Date(dateStr);
  const now = new Date();
  const diff = now - d;
  if (diff < 60000) return 'الان';
  if (diff < 3600000) return `${Math.floor(diff/60000)} دقیقه پیش`;
  if (diff < 86400000) return `${Math.floor(diff/3600000)} ساعت پیش`;
  return d.toLocaleDateString('fa-IR');
}
function compressImage(file, maxSize = 800, quality = 0.7) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let w = img.width, h = img.height;
        if (w > maxSize || h > maxSize) {
          const ratio = Math.min(maxSize/w, maxSize/h);
          w = Math.floor(w * ratio);
          h = Math.floor(h * ratio);
        }
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

// API
async function api(path, options = {}) {
  try {
    const res = await fetch(API + path, {
      headers: { 'Content-Type': 'application/json', ...options.headers },
      ...options
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'خطا در ارتباط');
    return data;
  } catch (e) {
    if (e.message.includes('Failed to fetch') || e.message.includes('NetworkError')) {
      showError();
    }
    throw e;
  }
}

// Init
async function init() {
  // Check online status
  window.addEventListener('online', () => toast('✅ اینترنت وصل شد'));
  window.addEventListener('offline', showError);

  // Try to get user from Telegram
  let telegramId = '';
  let name = '';
  if (tg?.initDataUnsafe?.user) {
    telegramId = String(tg.initDataUnsafe.user.id);
    name = tg.initDataUnsafe.user.first_name || '';
    if (tg.initDataUnsafe.user.last_name) name += ' ' + tg.initDataUnsafe.user.last_name;
  }

  // Check if already registered (localStorage)
  const savedId = localStorage.getItem('telegramId');
  if (savedId) {
    try {
      const data = await api(`/api/user/${savedId}`);
      if (data.user) {
        currentUser = data.user;
        isAdmin = currentUser.is_admin === 1;
        enterApp();
        return;
      }
    } catch(e) {}
  }

  // Show onboarding
  showScreen('onboarding');
  if (telegramId) $('telegramIdInput').value = telegramId;
  if (name) $('nameInput').value = name;
  // Check referral from URL
  const urlParams = new URLSearchParams(window.location.search);
  const ref = urlParams.get('ref');
  if (ref) $('referralInput').value = ref;
}

// Enter App
async function enterApp() {
  showScreen('mainApp');
  updateProfileUI();
  initSocket();
  await loadChats();
  showPage('account');
}

function updateProfileUI() {
  if (!currentUser) return;
  const avatar = currentUser.photo || `https://ui-avatars.com/api/?name=${encodeURIComponent(currentUser.name)}&background=667eea&color=fff`;
  $('headerAvatar').src = avatar;
  $('profileAvatar').src = avatar;
  const nameEl = $('profileName');
  nameEl.textContent = currentUser.name;
  if (currentUser.is_golden) nameEl.className = 'golden-name';
  if (currentUser.is_verified) nameEl.innerHTML += ' <span class="verified-badge">✅</span>';
  $('headerName').textContent = currentUser.name;
  $('profileId').textContent = `@${currentUser.telegram_id}`;
  $('profileBio').textContent = currentUser.bio || 'بیوگرافی خود را بنویسید...';
  $('myReferralCode').textContent = currentUser.referral_code;
  $('statReferrals').textContent = '0'; // Will update from API
  // Load gifts
  loadGifts();
  // Apply chat bg
  document.body.className = `chat-bg-${currentUser.chat_bg || 'default'}`;
}

async function loadGifts() {
  try {
    const data = await api(`/api/user/${currentUser.telegram_id}`);
    const gifts = data.gifts || [];
    $('statGifts').textContent = gifts.length;
    const container = $('profileGifts');
    container.innerHTML = gifts.map(g => `<span class="gift-badge">${g.emoji} ${escapeHtml(g.gift_name)} ${g.is_anonymous ? '(ناشناس)' : ''}</span>`).join('');
    // Referral count
    const refCount = await api(`/api/users/search?q=${currentUser.referral_code}`).catch(() => null);
    // Count via chats? Simplified
  } catch(e) {}
}

// Socket
function initSocket() {
  socket = io(BACKEND || undefined, { transports: ['websocket','polling'] });
  socket.on('connect', () => console.log('Connected'));
  socket.on('disconnect', showError);
  socket.on('new_message', (msg) => {
    if (currentChat && msg.chat_id === currentChat.id) {
      appendMessage(msg);
      scrollToBottom();
    }
    loadChats();
  });
  socket.on('message_edited', (msg) => {
    const el = $(`msg-${msg.id}`);
    if (el) el.querySelector('.msg-text').textContent = msg.text;
  });
  socket.on('message_deleted', ({ messageId }) => {
    const el = $(`msg-${messageId}`);
    if (el) el.remove();
  });
  socket.on('message_reacted', (msg) => {
    renderReactions(msg);
  });
  socket.on('poll_voted', (msg) => {
    if (currentChat && msg.chat_id === currentChat.id) {
      const el = $(`msg-${msg.id}`);
      if (el) el.replaceWith(createMessageElement(msg));
    }
  });
  socket.on('new_ticket', (ticket) => {
    if (isAdmin) toast('🎫 تیکت جدید پشتیبانی');
  });
  socket.on('channel_activated', ({ chatId, ownerId }) => {
    if (currentUser && String(ownerId) === String(currentUser.telegram_id)) {
      toast('🎉 چنل شما فعال شد!');
    }
  });
}

// Chats
async function loadChats() {
  try {
    chats = await api(`/api/chats/${currentUser.telegram_id}`);
    $('statChats').textContent = chats.length;
    renderChatList();
  } catch(e) {
    console.error(e);
  }
}

function renderChatList() {
  const container = $('chatList');
  if (!chats.length) {
    container.innerHTML = '<div style="text-align:center;padding:40px;color:var(--text-secondary)">هنوز چتی ندارید<br>گروه یا چنل بسازید ✨</div>';
    return;
  }
  container.innerHTML = chats.map(chat => {
    const isSupport = chat.type === 'support';
    const isPremium = chat.type === 'premium';
    const avatar = chat.photo || (isSupport ? 'https://ui-avatars.com/api/?name=پشتیبانی&background=007AFF&color=fff' : 
                  isPremium ? 'https://ui-avatars.com/api/?name=پریمیوم&background=FFD700&color=000' :
                  `https://ui-avatars.com/api/?name=${encodeURIComponent(chat.title)}&background=667eea&color=fff`);
    const badge = (isSupport || chat.title.includes('رسمی')) ? ' <span class="verified-badge">✅</span>' : '';
    const typeLabel = chat.type === 'group' ? '👥' : chat.type === 'channel' ? '📢' : '';
    return `
      <div class="chat-item" data-chat-id="${chat.id}">
        <img src="${avatar}" alt="">
        <div class="chat-item-info">
          <div class="chat-item-title">${typeLabel} ${escapeHtml(chat.title)}${badge}</div>
          <div class="chat-item-preview">${escapeHtml(chat.last_message || chat.description || 'شروع گفتگو')}</div>
        </div>
        <div class="chat-item-time">${chat.last_time ? formatTime(chat.last_time) : ''}</div>
      </div>
    `;
  }).join('');
  container.querySelectorAll('.chat-item').forEach(el => {
    el.addEventListener('click', () => openChat(parseInt(el.dataset.chatId)));
  });
}

async function openChat(chatId) {
  try {
    const data = await api(`/api/chats/detail/${chatId}`);
    currentChat = data.chat;
    showScreen('chatView');
    $('chatTitle').innerHTML = escapeHtml(currentChat.title) + (currentChat.type === 'support' ? ' <span class="verified-badge">✅</span>' : '');
    $('chatSubtitle').textContent = currentChat.type === 'channel' ? 'چنل' : currentChat.type === 'group' ? `${data.members.length} عضو` : 'آنلاین';
    $('chatAvatar').src = currentChat.photo || `https://ui-avatars.com/api/?name=${encodeURIComponent(currentChat.title)}&background=667eea&color=fff`;
    socket.emit('join_chat', chatId);
    await loadMessages(chatId);
  } catch(e) { toast(e.message); }
}

async function loadMessages(chatId) {
  try {
    const msgs = await api(`/api/messages/${chatId}`);
    const container = $('chatMessages');
    container.innerHTML = '';
    msgs.forEach(m => appendMessage(m));
    scrollToBottom();
  } catch(e) {}
}

function appendMessage(msg) {
  const container = $('chatMessages');
  const el = createMessageElement(msg);
  container.appendChild(el);
}

function createMessageElement(msg) {
  const div = document.createElement('div');
  div.className = `message ${msg.sender_id === String(currentUser.telegram_id) ? 'sent' : 'received'}`;
  div.id = `msg-${msg.id}`;
  
  let html = '';
  if (msg.forwarded_from) html += `<div style="font-size:12px;opacity:0.7;margin-bottom:4px">↪️ ${escapeHtml(msg.forwarded_from)}</div>`;
  if (msg.photo) html += `<img class="msg-photo" src="${msg.photo}" alt="">`;
  if (msg.text) html += `<div class="msg-text">${escapeHtml(msg.text)}${msg.is_edited ? ' ✏️' : ''}</div>`;
  
  // Poll
  if (msg.type === 'poll' && msg.poll_question) {
    let options = [];
    try { options = JSON.parse(msg.poll_options || '[]'); } catch(e) {}
    let votes = {};
    try { votes = JSON.parse(msg.poll_votes || '{}'); } catch(e) {}
    const voteCount = Object.keys(votes).length;
    html += `<div class="poll-box"><strong>${escapeHtml(msg.poll_question)}</strong>`;
    options.forEach((opt, idx) => {
      const count = Object.values(votes).filter(v => v === idx).length;
      const pct = voteCount ? Math.round(count / voteCount * 100) : 0;
      const voted = votes[String(currentUser.telegram_id)] === idx;
      html += `<div class="poll-option ${voted ? 'voted' : ''}" data-msg="${msg.id}" data-opt="${idx}">${escapeHtml(opt)} ${voteCount ? `(${pct}%)` : ''}</div>`;
    });
    html += `<small>${msg.poll_anonymous ? 'ناشناس' : 'قابل نمایش'} • ${voteCount} رأی</small></div>`;
  }
  
  html += `<div class="message-time">${formatTime(msg.created_at)} ${msg.sender_id === String(currentUser.telegram_id) ? '✓✓' : ''}</div>`;
  html += `<div class="message-reactions" id="reactions-${msg.id}"></div>`;
  
  // Actions
  html += `<div class="message-actions">
    <button class="msg-action-btn" data-action="react" data-msg="${msg.id}" title="لایک ❤️">❤️</button>
    <button class="msg-action-btn" data-action="forward" data-msg="${msg.id}" title="فوروارد">↪️</button>
    ${msg.sender_id === String(currentUser.telegram_id) ? `<button class="msg-action-btn" data-action="edit" data-msg="${msg.id}" title="ویرایش">✏️</button>` : ''}
    <button class="msg-action-btn" data-action="delete" data-msg="${msg.id}" title="حذف">🗑️</button>
  </div>`;
  
  div.innerHTML = html;
  renderReactions(msg);
  
  // Bind actions
  div.querySelectorAll('.msg-action-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      handleMessageAction(btn.dataset.action, parseInt(btn.dataset.msg));
    });
  });
  div.querySelectorAll('.poll-option').forEach(opt => {
    opt.addEventListener('click', async () => {
      await api(`/api/messages/${opt.dataset.msg}/vote`, {
        method: 'POST',
        body: JSON.stringify({ userId: currentUser.telegram_id, optionIndex: parseInt(opt.dataset.opt) })
      });
    });
  });
  
  return div;
}

function renderReactions(msg) {
  const container = $(`reactions-${msg.id}`);
  if (!container) return;
  let reactions = {};
  try { reactions = JSON.parse(msg.reactions || '{}'); } catch(e) {}
  container.innerHTML = Object.entries(reactions).map(([emoji, users]) => 
    users.length ? `<span class="reaction">${emoji} ${users.length}</span>` : ''
  ).join('');
}

function scrollToBottom() {
  const c = $('chatMessages');
  c.scrollTop = c.scrollHeight;
}

async function handleMessageAction(action, msgId) {
  if (action === 'react') {
    await api(`/api/messages/${msgId}/react`, {
      method: 'POST',
      body: JSON.stringify({ userId: currentUser.telegram_id, emoji: '❤️' })
    });
  } else if (action === 'delete') {
    if (confirm('پیام حذف شود؟')) {
      await api(`/api/messages/${msgId}`, {
        method: 'DELETE',
        body: JSON.stringify({ senderId: currentUser.telegram_id })
      });
    }
  } else if (action === 'edit') {
    const msgEl = $(`msg-${msgId}`);
    const textEl = msgEl.querySelector('.msg-text');
    const newText = prompt('ویرایش پیام:', textEl.textContent.replace(' ✏️', ''));
    if (newText) {
      await api(`/api/messages/${msgId}`, {
        method: 'PUT',
        body: JSON.stringify({ text: newText, senderId: currentUser.telegram_id })
      });
    }
  } else if (action === 'forward') {
    showForwardModal(msgId);
  }
}

function showForwardModal(msgId) {
  const modal = $('modalContent');
  modal.innerHTML = `
    <h3>فوروارد پیام</h3>
    <p style="color:var(--text-secondary);margin-bottom:12px">انتخاب کنید به کجا فوروارد شود:</p>
    ${chats.map(c => `<button class="menu-item" data-forward="${c.id}">${escapeHtml(c.title)}</button>`).join('')}
    <div class="modal-actions"><button class="btn btn-ghost" onclick="closeModal()">لغو</button></div>
  `;
  $('modalOverlay').style.display = 'flex';
  modal.querySelectorAll('[data-forward]').forEach(btn => {
    btn.addEventListener('click', async () => {
      await api(`/api/messages/${msgId}/forward`, {
        method: 'POST',
        body: JSON.stringify({ targetChatId: parseInt(btn.dataset.forward), senderId: currentUser.telegram_id })
      });
      closeModal();
      toast('✅ فوروارد شد');
    });
  });
}

// Modal helpers
function closeModal() { $('modalOverlay').style.display = 'none'; }
window.closeModal = closeModal;
$('modalOverlay').addEventListener('click', (e) => {
  if (e.target === $('modalOverlay')) closeModal();
});

function showModal(html) {
  $('modalContent').innerHTML = html;
  $('modalOverlay').style.display = 'flex';
}

// ============ EVENTS ============

// Onboarding
let uploadedPhoto = '';
$('avatarUpload').addEventListener('click', () => $('photoInput').click());
$('photoInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  uploadedPhoto = await compressImage(file);
  $('avatarPreview').src = uploadedPhoto;
  $('avatarPreview').style.display = 'block';
  $('avatarPlaceholder').style.display = 'none';
});
$('skipPhotoBtn').addEventListener('click', () => {
  uploadedPhoto = '';
  $('avatarPreview').style.display = 'none';
  $('avatarPlaceholder').style.display = 'flex';
  toast('عکس رد شد');
});

$('registerBtn').addEventListener('click', async () => {
  const telegramId = $('telegramIdInput').value.trim();
  const name = $('nameInput').value.trim();
  const referralCode = $('referralInput').value.trim();
  if (!telegramId || !name) return toast('آیدی و نام الزامی است');
  try {
    const data = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ telegramId, name, photo: uploadedPhoto, referralCode })
    });
    currentUser = data.user;
    localStorage.setItem('telegramId', telegramId);
    toast('🎉 حساب ساخته شد!');
    enterApp();
  } catch(e) { toast(e.message); }
});

// Navigation
document.querySelectorAll('.nav-item').forEach(btn => {
  btn.addEventListener('click', () => showPage(btn.dataset.page));
});

// Search
$('searchBtn').addEventListener('click', () => {
  $('searchBar').style.display = 'block';
  $('searchInput').focus();
});
$('closeSearch').addEventListener('click', () => {
  $('searchBar').style.display = 'none';
  $('searchResults').innerHTML = '';
});
$('searchInput').addEventListener('input', async (e) => {
  const q = e.target.value.trim();
  if (!q) { $('searchResults').innerHTML = ''; return; }
  try {
    const data = await api(`/api/users/search?q=${encodeURIComponent(q)}`);
    let html = '';
    if (data.users?.length) {
      html += '<div style="font-weight:700;margin:8px 0">کاربران</div>';
      html += data.users.map(u => `<div class="search-item" data-user="${u.telegram_id}"><img src="${u.photo || `https://ui-avatars.com/api/?name=${encodeURIComponent(u.name)}`}"><div><strong>${escapeHtml(u.name)}</strong> ${u.is_verified ? '✅' : ''}<br><small>@${u.telegram_id}</small></div></div>`).join('');
    }
    if (data.groups?.length) {
      html += '<div style="font-weight:700;margin:8px 0">گروه‌ها و چنل‌ها</div>';
      html += data.groups.map(g => `<div class="search-item" data-chat="${g.id}"><div style="width:40px;height:40px;border-radius:50%;background:var(--border);display:flex;align-items:center;justify-content:center">${g.type === 'channel' ? '📢' : '👥'}</div><div><strong>${escapeHtml(g.title)}</strong><br><small>@${escapeHtml(g.link)}</small></div></div>`).join('');
    }
    $('searchResults').innerHTML = html || '<div style="padding:12px;color:var(--text-secondary)">یافت نشد</div>';
    $('searchResults').querySelectorAll('[data-user]').forEach(el => {
      el.addEventListener('click', () => toast('به زودی: چت پی‌وی'));
    });
    $('searchResults').querySelectorAll('[data-chat]').forEach(el => {
      el.addEventListener('click', async () => {
        await api(`/api/chats/${el.dataset.chat}/join`, { method: 'POST', body: JSON.stringify({ userId: currentUser.telegram_id }) });
        openChat(parseInt(el.dataset.chat));
      });
    });
  } catch(e) {}
});

// Create Group/Channel
$('createGroupBtn').addEventListener('click', () => showCreateModal('group'));
$('createChannelBtn').addEventListener('click', () => showCreateModal('channel'));
$('newChatBtn').addEventListener('click', () => showCreateModal('group'));

function showCreateModal(type) {
  const isChannel = type === 'channel';
  showModal(`
    <h3>${isChannel ? '📢 ساخت چنل' : '👥 ساخت گروه'}</h3>
    ${isChannel ? '<p style="color:var(--warning);background:#FFF8E1;padding:10px;border-radius:8px;margin-bottom:12px;font-size:14px">⚠️ برای ساخت چنل نیاز به ۵ دعوت دارید. کد دعوت شما: <strong>' + currentUser.referral_code + '</strong></p>' : ''}
    <div class="input-group"><label>نام</label><input id="newTitle" placeholder="${isChannel ? 'نام چنل' : 'نام گروه'}"></div>
    <div class="input-group"><label>توضیحات</label><input id="newDesc" placeholder="توضیحات (اختیاری)"></div>
    <div class="input-group"><label>لینک (اختیاری)</label><input id="newLink" placeholder="my_link"></div>
    <div class="modal-actions">
      <button class="btn btn-ghost" onclick="closeModal()">لغو</button>
      <button class="btn btn-primary" id="confirmCreate">ساخت</button>
    </div>
  `);
  $('confirmCreate').addEventListener('click', async () => {
    const title = $('newTitle').value.trim();
    const description = $('newDesc').value.trim();
    const link = $('newLink').value.trim();
    if (!title) return toast('نام الزامی است');
    try {
      const data = await api('/api/chats', {
        method: 'POST',
        body: JSON.stringify({ type, title, description, link, ownerId: currentUser.telegram_id, isPublic: true })
      });
      closeModal();
      toast('✅ ساخته شد!');
      await loadChats();
      openChat(data.chat.id);
    } catch(e) { toast(e.message); }
  });
}

// Chat View
$('backBtn').addEventListener('click', () => {
  showScreen('mainApp');
  currentChat = null;
  loadChats();
});
$('chatMenuBtn').addEventListener('click', () => showChatMenu());
$('attachBtn').addEventListener('click', () => $('chatPhotoInput').click());
$('chatPhotoInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file || !currentChat) return;
  const photo = await compressImage(file, 600, 0.5); // Low quality as requested
  await api('/api/messages', {
    method: 'POST',
    body: JSON.stringify({ chatId: currentChat.id, senderId: currentUser.telegram_id, senderName: currentUser.name, photo, type: 'photo' })
  });
});
$('pollBtn').addEventListener('click', () => showPollModal());
$('sendBtn').addEventListener('click', sendMessage);
$('messageInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
});

async function sendMessage() {
  const text = $('messageInput').value.trim();
  if (!text || !currentChat) return;
  
  // Check for admin code Topjjj in support chat
  if (text === 'Topjjj' && currentChat.type === 'support') {
    try {
      await api('/api/admin/verify', { method: 'POST', body: JSON.stringify({ code: text, userId: currentUser.telegram_id }) });
      isAdmin = true;
      toast('🔐 پنل مدیریت فعال شد!');
      showAdminPanel();
      $('messageInput').value = '';
      return;
    } catch(e) {}
  }
  
  // Support ticket if in support chat and not admin
  if (currentChat.type === 'support' && !isAdmin) {
    await api('/api/support/ticket', {
      method: 'POST',
      body: JSON.stringify({ userId: currentUser.telegram_id, type: 'contact', message: text })
    });
  }
  
  await api('/api/messages', {
    method: 'POST',
    body: JSON.stringify({ chatId: currentChat.id, senderId: currentUser.telegram_id, senderName: currentUser.name, text, type: 'text' })
  });
  $('messageInput').value = '';
}

function showPollModal() {
  showModal(`
    <h3>📊 ساخت نظرسنجی</h3>
    <div class="input-group"><label>سوال</label><input id="pollQ" placeholder="سوال نظرسنجی"></div>
    <div class="input-group"><label>گزینه ۱</label><input id="pollO1" placeholder="گزینه اول"></div>
    <div class="input-group"><label>گزینه ۲</label><input id="pollO2" placeholder="گزینه دوم"></div>
    <div class="input-group"><label>گزینه ۳ (اختیاری)</label><input id="pollO3" placeholder="گزینه سوم"></div>
    <label style="display:flex;gap:8px;align-items:center;margin:12px 0"><input type="checkbox" id="pollAnon" checked> ناشناس</label>
    <div class="modal-actions">
      <button class="btn btn-ghost" onclick="closeModal()">لغو</button>
      <button class="btn btn-primary" id="confirmPoll">ساخت</button>
    </div>
  `);
  $('confirmPoll').addEventListener('click', async () => {
    const q = $('pollQ').value.trim();
    const opts = [$('pollO1').value.trim(), $('pollO2').value.trim(), $('pollO3').value.trim()].filter(Boolean);
    if (!q || opts.length < 2) return toast('سوال و حداقل ۲ گزینه لازم است');
    await api('/api/messages', {
      method: 'POST',
      body: JSON.stringify({ 
        chatId: currentChat.id, senderId: currentUser.telegram_id, senderName: currentUser.name,
        type: 'poll', pollQuestion: q, pollOptions: opts, pollAnonymous: $('pollAnon').checked
      })
    });
    closeModal();
  });
}

function showChatMenu() {
  if (!currentChat) return;
  const isOwner = String(currentChat.owner_id) === String(currentUser.telegram_id);
  showModal(`
    <h3>${escapeHtml(currentChat.title)}</h3>
    <p style="color:var(--text-secondary);margin-bottom:16px">${escapeHtml(currentChat.description || 'بدون توضیحات')}</p>
    <button class="menu-item" id="menuProfile">👤 مشاهده پروفایل</button>
    <button class="menu-item" id="menuReport">🚨 گزارش</button>
    <button class="menu-item" id="menuUnblock">🔓 درخواست رفع مسدودی</button>
    ${isOwner ? `
      <button class="menu-item" id="menuEdit">✏️ ویرایش</button>
      <button class="menu-item" id="menuTimed">⏱️ پیام تایم‌دار</button>
      <button class="menu-item" id="menuStory">📸 فعال‌سازی استوری</button>
      <button class="menu-item danger" id="menuDelete">🗑️ حذف گروه/چنل</button>
    ` : ''}
    <div class="modal-actions"><button class="btn btn-ghost" onclick="closeModal()">بستن</button></div>
  `);
  
  $('menuReport').addEventListener('click', async () => {
    const reason = prompt('دلیل گزارش:');
    if (reason) {
      await api('/api/reports', { method: 'POST', body: JSON.stringify({ reporterId: currentUser.telegram_id, targetType: currentChat.type, targetId: currentChat.id, reason }) });
      toast('✅ گزارش ثبت شد');
      closeModal();
    }
  });
  $('menuUnblock').addEventListener('click', async () => {
    await api('/api/support/ticket', { method: 'POST', body: JSON.stringify({ userId: currentUser.telegram_id, type: 'unblock', message: `درخواست رفع مسدودی برای چت ${currentChat.title}` }) });
    toast('✅ درخواست ارسال شد');
    closeModal();
  });
  if (isOwner) {
    $('menuEdit').addEventListener('click', () => {
      const newTitle = prompt('نام جدید:', currentChat.title);
      if (newTitle) {
        api(`/api/chats/${currentChat.id}`, { method: 'PUT', body: JSON.stringify({ title: newTitle }) }).then(() => { closeModal(); openChat(currentChat.id); });
      }
    });
    $('menuDelete').addEventListener('click', async () => {
      if (confirm('حذف شود؟')) {
        await api(`/api/chats/${currentChat.id}`, { method: 'DELETE', body: JSON.stringify({ ownerId: currentUser.telegram_id }) });
        closeModal();
        showScreen('mainApp');
        loadChats();
      }
    });
    $('menuTimed').addEventListener('click', async () => {
      const sec = prompt('پیام‌ها بعد از چند ثانیه حذف شوند؟ (0 = غیرفعال)');
      await api(`/api/chats/${currentChat.id}`, { method: 'PUT', body: JSON.stringify({ isTimed: parseInt(sec) > 0, timedSeconds: parseInt(sec) || 0 }) });
      toast('✅ تنظیم شد');
      closeModal();
    });
    $('menuStory').addEventListener('click', async () => {
      try {
        await api('/api/stories/request', { method: 'POST', body: JSON.stringify({ channelId: currentChat.id, ownerId: currentUser.telegram_id }) });
        toast('🎉 استوری فعال شد!');
      } catch(e) { toast(e.message); }
      closeModal();
    });
  }
}

// Settings Actions
document.querySelectorAll('[data-action]').forEach(btn => {
  btn.addEventListener('click', () => handleSettingsAction(btn.dataset.action));
});

async function handleSettingsAction(action) {
  if (action === 'edit-name') {
    const newName = prompt('نام جدید:', currentUser.name);
    if (newName) {
      const data = await api(`/api/user/${currentUser.telegram_id}/profile`, { method: 'PUT', body: JSON.stringify({ name: newName }) });
      currentUser = data.user;
      updateProfileUI();
      toast('✅ نام تغییر کرد');
    }
  } else if (action === 'edit-bio') {
    const newBio = prompt('بیوگرافی:', currentUser.bio || '');
    if (newBio !== null) {
      const data = await api(`/api/user/${currentUser.telegram_id}/profile`, { method: 'PUT', body: JSON.stringify({ bio: newBio }) });
      currentUser = data.user;
      updateProfileUI();
    }
  } else if (action === 'change-photo') {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/*';
    input.onchange = async () => {
      const photo = await compressImage(input.files[0]);
      const data = await api(`/api/user/${currentUser.telegram_id}/profile`, { method: 'PUT', body: JSON.stringify({ photo }) });
      currentUser = data.user;
      updateProfileUI();
    };
    input.click();
  } else if (action === 'delete-photo') {
    const data = await api(`/api/user/${currentUser.telegram_id}/profile`, { method: 'PUT', body: JSON.stringify({ photo: '' }) });
    currentUser = data.user;
    updateProfileUI();
    toast('🗑️ عکس حذف شد');
  } else if (action === 'chat-bg') {
    $('bgOptions').scrollIntoView({ behavior: 'smooth' });
  } else if (action === 'delete-account') {
    if (confirm('حساب حذف شود؟ این عمل قابل بازگشت نیست!')) {
      await api(`/api/user/${currentUser.telegram_id}`, { method: 'DELETE' });
      localStorage.removeItem('telegramId');
      location.reload();
    }
  } else if (action === 'buy-tick') {
    showShopModal('blue_tick');
  } else if (action === 'buy-golden') {
    showShopModal('golden_name');
  } else if (action === 'buy-gift' || action === 'shop') {
    showShopModal('gift');
  } else if (action === 'premium') {
    showShopModal('blue_tick');
  } else if (action === 'edit-profile') {
    showPage('settings');
  } else if (action === 'my-gifts') {
    toast('گیفت‌های شما در پروفایل نمایش داده می‌شود 🎁');
  }
}

// Background options
document.querySelectorAll('.bg-option').forEach(btn => {
  btn.addEventListener('click', async () => {
    document.querySelectorAll('.bg-option').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const bg = btn.dataset.bg;
    const data = await api(`/api/user/${currentUser.telegram_id}/profile`, { method: 'PUT', body: JSON.stringify({ chatBg: bg }) });
    currentUser = data.user;
    document.body.className = `chat-bg-${bg}`;
    toast('🎨 پس‌زمینه تغییر کرد');
  });
});

// Shop
async function showShopModal(filterType) {
  try {
    const items = await api('/api/shop/items');
    const filtered = filterType ? items.filter(i => i.type === filterType) : items;
    const wallet = (await api('/api/admin/stats').catch(() => ({ settings: { ton_wallet: '' } }))).settings?.ton_wallet || '';
    
    showModal(`
      <h3>🛍️ فروشگاه</h3>
      <p style="background:#E8F0FE;padding:10px;border-radius:8px;margin-bottom:16px;font-size:14px">💰 ولت TON: <code>${wallet}</code><br>برای خرید، TON به این ولت بزنید و TX Hash را وارد کنید</p>
      ${filtered.map(item => `
        <div class="admin-item">
          <div class="admin-item-info"><strong>${item.emoji} ${escapeHtml(item.name)}</strong><small>${escapeHtml(item.description || '')}</small></div>
          <div class="admin-item-actions">
            <span style="font-weight:700">${item.price_ton} TON</span>
            <button class="btn btn-primary btn-sm" data-buy="${item.id}">خرید</button>
          </div>
        </div>
      `).join('')}
      <div class="modal-actions"><button class="btn btn-ghost" onclick="closeModal()">بستن</button></div>
    `);
    
    document.querySelectorAll('[data-buy]').forEach(btn => {
      btn.addEventListener('click', () => showBuyModal(parseInt(btn.dataset.buy), items.find(i => i.id === parseInt(btn.dataset.buy))));
    });
  } catch(e) { toast(e.message); }
}

function showBuyModal(itemId, item) {
  showModal(`
    <h3>خرید ${item.emoji} ${escapeHtml(item.name)}</h3>
    <p>قیمت: <strong>${item.price_ton} TON</strong></p>
    <div class="input-group"><label>آیدی گیرنده (برای خودتان خالی بگذارید)</label><input id="targetId" placeholder="آیدی تلگرام گیرنده"></div>
    <div class="input-group"><label>TX Hash تراکنش TON</label><input id="txHash" placeholder="TX Hash"></div>
    <label style="display:flex;gap:8px;align-items:center;margin:12px 0"><input type="checkbox" id="buyAnon"> خرید ناشناس</label>
    <div class="modal-actions">
      <button class="btn btn-ghost" onclick="closeModal()">لغو</button>
      <button class="btn btn-primary" id="confirmBuy">تأیید خرید</button>
    </div>
  `);
  $('confirmBuy').addEventListener('click', async () => {
    const targetId = $('targetId').value.trim() || currentUser.telegram_id;
    const txHash = $('txHash').value.trim();
    const isAnonymous = $('buyAnon').checked;
    try {
      await api('/api/shop/buy', {
        method: 'POST',
        body: JSON.stringify({ userId: currentUser.telegram_id, itemId, targetId, isAnonymous, txHash })
      });
      closeModal();
      toast('🎉 خرید موفق! به زودی فعال می‌شود');
      const data = await api(`/api/user/${currentUser.telegram_id}`);
      currentUser = data.user;
      updateProfileUI();
    } catch(e) { toast(e.message); }
  });
}

// Admin Panel
function showAdminPanel() {
  showModal(`
    <div class="admin-panel">
      <h3>🔐 پنل مدیریت (مخفی)</h3>
      <div id="adminContent">در حال بارگذاری...</div>
      <div class="modal-actions"><button class="btn btn-ghost" onclick="closeModal()">بستن</button></div>
    </div>
  `);
  loadAdminData();
}

async function loadAdminData() {
  try {
    const stats = await api('/api/admin/stats');
    const users = await api('/api/admin/users');
    const chats = await api('/api/admin/chats');
    const tickets = await api('/api/admin/tickets');
    const orders = await api('/api/admin/orders');
    const shop = await api('/api/admin/shop');
    
    $('adminContent').innerHTML = `
      <div class="admin-stats">
        <div class="admin-stat"><span>${stats.totalUsers}</span><label>ثبت‌نام</label></div>
        <div class="admin-stat"><span>${stats.blueTickOrders}</span><label>سفارش تیک آبی</label></div>
        <div class="admin-stat"><span>${stats.totalGroups}</span><label>گروه</label></div>
        <div class="admin-stat"><span>${stats.totalChannels}</span><label>چنل</label></div>
        <div class="admin-stat"><span>${stats.openTickets}</span><label>تیکت باز</label></div>
        <div class="admin-stat"><span>${stats.totalMessages}</span><label>پیام</label></div>
      </div>

      <div class="admin-section">
        <h4>⚙️ تنظیمات</h4>
        <div class="admin-item"><div class="admin-item-info"><strong>ثبت‌نام</strong><small>${stats.settings.registration_open === '1' ? 'باز' : 'بسته'}</small></div><button class="btn btn-sm" id="toggleReg">${stats.settings.registration_open === '1' ? 'بستن' : 'باز کردن'}</button></div>
        <div class="admin-item"><div class="admin-item-info"><strong>ولت TON</strong><small>${stats.settings.ton_wallet}</small></div><button class="btn btn-sm" id="editWallet">ویرایش</button></div>
        <div class="admin-item"><div class="admin-item-info"><strong>اکسپلور</strong><small>${stats.settings.explore_enabled === '1' ? 'فعال' : 'غیرفعال'}</small></div><button class="btn btn-sm" id="toggleExplore">${stats.settings.explore_enabled === '1' ? 'غیرفعال' : 'فعال'}</button></div>
      </div>

      <div class="admin-section">
        <h4>📢 کانال رسمی</h4>
        <div class="input-group"><label>متن پست</label><textarea id="channelPost" rows="3" style="width:100%;padding:10px;border:1px solid var(--border);border-radius:8px"></textarea></div>
        <button class="btn btn-primary" id="postChannel">ارسال به کانال رسمی</button>
      </div>

      <div class="admin-section">
        <h4>🎫 تیکت‌های پشتیبانی</h4>
        ${tickets.slice(0, 5).map(t => `<div class="admin-item"><div class="admin-item-info"><strong>${escapeHtml(t.type)} - ${escapeHtml(t.user_id)}</strong><small>${escapeHtml(t.message)}</small></div><button class="btn btn-sm" data-reply="${t.id}">پاسخ</button></div>`).join('') || '<p style="color:var(--text-secondary)">تیکتی نیست</p>'}
      </div>

      <div class="admin-section">
        <h4>👥 کاربران</h4>
        ${users.slice(0, 10).map(u => `<div class="admin-item"><div class="admin-item-info"><strong>${escapeHtml(u.name)} ${u.is_verified ? '✅' : ''} ${u.is_suspended ? '🚫' : ''}</strong><small>@${u.telegram_id} • کد: ${u.referral_code}</small></div><div class="admin-item-actions"><button class="btn btn-sm" data-suspend="${u.telegram_id}">${u.is_suspended ? 'رفع تعلیق' : 'تعلیق'}</button><button class="btn btn-sm" data-tick="${u.telegram_id}">${u.is_verified ? 'حذف تیک' : 'تیک آبی'}</button></div></div>`).join('')}
      </div>

      <div class="admin-section">
        <h4>💬 گروه‌ها و چنل‌ها</h4>
        ${chats.slice(0, 10).map(c => `<div class="admin-item"><div class="admin-item-info"><strong>${escapeHtml(c.title)}</strong><small>${c.type} • مالک: ${c.owner_id} • دعوت: ${c.referral_count}</small></div><div class="admin-item-actions"><button class="btn btn-sm" data-close-chat="${c.id}">${c.is_closed ? 'باز' : 'بستن'}</button><button class="btn btn-sm" data-warn="${c.id}">اخطار</button><button class="btn btn-sm" data-del-chat="${c.id}">حذف</button></div></div>`).join('')}
      </div>

      <div class="admin-section">
        <h4>🛍️ فروشگاه</h4>
        ${shop.map(s => `<div class="admin-item"><div class="admin-item-info"><strong>${s.emoji} ${escapeHtml(s.name)}</strong><small>${s.price_ton} TON • ${s.is_available ? 'موجود' : 'ناموجود'}</small></div><div class="admin-item-actions"><button class="btn btn-sm" data-edit-price="${s.id}">قیمت</button><button class="btn btn-sm" data-toggle-shop="${s.id}">${s.is_available ? 'ناموجود' : 'موجود'}</button></div></div>`).join('')}
      </div>

      <div class="admin-section">
        <h4>🧾 سفارش‌ها</h4>
        ${orders.slice(0, 10).map(o => `<div class="admin-item"><div class="admin-item-info"><strong>${escapeHtml(o.item_name)}</strong><small>${o.user_id} → ${o.target_id} • ${o.status}</small></div>${o.status === 'pending' ? `<button class="btn btn-sm" data-approve="${o.id}">تأیید</button>` : ''}</div>`).join('') || '<p>سفارشی نیست</p>'}
      </div>
    `;
    
    // Bind admin actions
    $('toggleReg').addEventListener('click', async () => {
      const newVal = stats.settings.registration_open === '1' ? '0' : '1';
      await api('/api/admin/settings', { method: 'POST', body: JSON.stringify({ key: 'registration_open', value: newVal }) });
      loadAdminData();
    });
    $('editWallet').addEventListener('click', async () => {
      const w = prompt('ولت TON:', stats.settings.ton_wallet);
      if (w) { await api('/api/admin/settings', { method: 'POST', body: JSON.stringify({ key: 'ton_wallet', value: w }) }); loadAdminData(); }
    });
    $('toggleExplore').addEventListener('click', async () => {
      const newVal = stats.settings.explore_enabled === '1' ? '0' : '1';
      await api('/api/admin/settings', { method: 'POST', body: JSON.stringify({ key: 'explore_enabled', value: newVal }) });
      loadAdminData();
    });
    $('postChannel').addEventListener('click', async () => {
      const text = $('channelPost').value.trim();
      if (!text) return toast('متن خالی است');
      await api('/api/admin/channel/post', { method: 'POST', body: JSON.stringify({ text }) });
      toast('✅ پست شد');
      $('channelPost').value = '';
    });
    
    document.querySelectorAll('[data-suspend]').forEach(btn => btn.addEventListener('click', async () => {
      const tid = btn.dataset.suspend;
      const user = users.find(u => u.telegram_id === tid);
      await api(`/api/admin/user/${user.is_suspended ? 'unsuspend' : 'suspend'}`, { method: 'POST', body: JSON.stringify({ telegramId: tid }) });
      loadAdminData();
    }));
    document.querySelectorAll('[data-tick]').forEach(btn => btn.addEventListener('click', async () => {
      const tid = btn.dataset.tick;
      const user = users.find(u => u.telegram_id === tid);
      await api(`/api/admin/user/${user.is_verified ? 'remove-tick' : 'give-tick'}`, { method: 'POST', body: JSON.stringify({ telegramId: tid }) });
      loadAdminData();
    }));
    document.querySelectorAll('[data-close-chat]').forEach(btn => btn.addEventListener('click', async () => {
      const chat = chats.find(c => c.id === parseInt(btn.dataset.closeChat));
      await api(`/api/admin/chat/${chat.is_closed ? 'open' : 'close'}`, { method: 'POST', body: JSON.stringify({ chatId: chat.id }) });
      loadAdminData();
    }));
    document.querySelectorAll('[data-warn]').forEach(btn => btn.addEventListener('click', async () => {
      const msg = prompt('متن اخطار:');
      if (msg) { await api('/api/admin/chat/warn', { method: 'POST', body: JSON.stringify({ chatId: parseInt(btn.dataset.warn), message: msg }) }); toast('⚠️ اخطار ارسال شد'); }
    }));
    document.querySelectorAll('[data-del-chat]').forEach(btn => btn.addEventListener('click', async () => {
      if (confirm('حذف شود؟')) { await api('/api/admin/chat/delete', { method: 'POST', body: JSON.stringify({ chatId: parseInt(btn.dataset.delChat) }) }); loadAdminData(); }
    }));
    document.querySelectorAll('[data-reply]').forEach(btn => btn.addEventListener('click', async () => {
      const reply = prompt('پاسخ:');
      if (reply) { await api('/api/admin/ticket/reply', { method: 'POST', body: JSON.stringify({ ticketId: parseInt(btn.dataset.reply), reply }) }); toast('✅ پاسخ ارسال شد'); loadAdminData(); }
    }));
    document.querySelectorAll('[data-edit-price]').forEach(btn => btn.addEventListener('click', async () => {
      const item = shop.find(s => s.id === parseInt(btn.dataset.editPrice));
      const price = prompt('قیمت جدید (TON):', item.price_ton);
      if (price) { await api(`/api/admin/shop/${item.id}`, { method: 'PUT', body: JSON.stringify({ priceTon: parseFloat(price) }) }); loadAdminData(); }
    }));
    document.querySelectorAll('[data-toggle-shop]').forEach(btn => btn.addEventListener('click', async () => {
      const item = shop.find(s => s.id === parseInt(btn.dataset.toggleShop));
      await api(`/api/admin/shop/${item.id}`, { method: 'PUT', body: JSON.stringify({ isAvailable: !item.is_available }) });
      loadAdminData();
    }));
    document.querySelectorAll('[data-approve]').forEach(btn => btn.addEventListener('click', async () => {
      await api('/api/admin/order/approve', { method: 'POST', body: JSON.stringify({ orderId: parseInt(btn.dataset.approve) }) });
      loadAdminData();
    }));
    
  } catch(e) { $('adminContent').innerHTML = `<p style="color:var(--danger)">${e.message}</p>`; }
}

// Copy referral
$('copyReferral').addEventListener('click', () => {
  navigator.clipboard.writeText(currentUser.referral_code);
  toast('✅ کد کپی شد');
});

// Header user click -> account
$('headerUser').addEventListener('click', () => showPage('account'));

// Start
init();
