/* ══════════════════════════════════════════════════════════
   پیام‌رسان — Mini App frontend
   ساختار: Net (شبکه مقاوم) → Store → UI → Events
   ══════════════════════════════════════════════════════════ */
'use strict';

/* ───────── helpers ───────── */
const $ = (id) => document.getElementById(id);
const qs = (sel, root = document) => root.querySelector(sel);
const qsa = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const faNum = (n) => String(n ?? 0).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]);

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function fmtTime(d) {
  const date = new Date(String(d).replace(' ', 'T') + (String(d).includes('Z') ? '' : 'Z'));
  if (isNaN(date)) return '';
  const now = new Date();
  const diff = (now - date) / 1000;
  if (diff < 60) return 'الان';
  if (diff < 3600) return `${faNum(Math.floor(diff / 60))} دقیقه`;
  if (diff < 86400) return `${faNum(Math.floor(diff / 3600))} ساعت`;
  if (diff < 172800) return 'دیروز';
  return date.toLocaleDateString('fa-IR', { month: 'short', day: 'numeric' });
}

function fmtClock(d) {
  const date = new Date(String(d).replace(' ', 'T') + (String(d).includes('Z') ? '' : 'Z'));
  if (isNaN(date)) return '';
  return date.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
}

function dayKey(d) {
  const date = new Date(String(d).replace(' ', 'T') + (String(d).includes('Z') ? '' : 'Z'));
  return date.toDateString();
}

function dayLabel(d) {
  const date = new Date(String(d).replace(' ', 'T') + (String(d).includes('Z') ? '' : 'Z'));
  const today = new Date();
  const y = new Date(Date.now() - 86400000);
  if (date.toDateString() === today.toDateString()) return 'امروز';
  if (date.toDateString() === y.toDateString()) return 'دیروز';
  return date.toLocaleDateString('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' });
}

/* گرادیان ثابت بر اساس نام (بدون تصویر خارجی) */
const PALETTE = [
  ['#5b8def', '#3b66d6'], ['#8e7bef', '#6a52d8'], ['#f5866b', '#e05c3e'],
  ['#3fb98a', '#2a9c70'], ['#e8739e', '#d24b7c'], ['#5ac0e0', '#2f9fc4'],
  ['#f0b355', '#dd9427'], ['#7f8ea3', '#5b6a80']
];
function hashStr(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
function gradientFor(name) { const p = PALETTE[hashStr(name) % PALETTE.length]; return `linear-gradient(135deg,${p[0]},${p[1]})`; }
function initials(name) {
  const t = String(name || '?').trim();
  if (!t) return '?';
  const parts = t.split(/\s+/);
  return parts.length > 1 ? (parts[0][0] + parts[1][0]) : t.slice(0, 2);
}

class AppError extends Error {
  constructor(message, code, status) { super(message); this.code = code; this.status = status; }
}

/* ══════════════════════════════════════════
   NET — اتصال مقاوم به بک‌اند
   ══════════════════════════════════════════ */
const Net = (() => {
  let base = '';
  let resolving = null;
  const LS_KEY = 'pm_backend';
  const PROBE_TIMEOUT = 6000;

  function candidates() {
    const list = [];
    if (Array.isArray(window.BACKEND_URLS)) list.push(...window.BACKEND_URLS);
    if (window.BACKEND_URL) list.push(window.BACKEND_URL);
    if (!list.length) list.push('');            // same-origin
    return [...new Set(list.map(u => String(u || '').trim().replace(/\/+$/, '')))];
  }

  async function probe(url) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), PROBE_TIMEOUT);
    try {
      const r = await fetch(`${url}/api/health`, { signal: ctrl.signal, cache: 'no-store' });
      if (!r.ok) return false;
      const j = await r.json().catch(() => null);
      return !!(j && j.status === 'ok');
    } catch { return false; } finally { clearTimeout(t); }
  }

  async function resolve(force = false) {
    if (base && !force) return base;

    if (!force) {
      const cached = localStorage.getItem(LS_KEY);
      if (cached !== null) {
        if (await probe(cached)) { base = cached; return base; }
      }
    }
    if (resolving) return resolving;

    resolving = (async () => {
      const list = candidates();
      // اول سرورهای موجود در config، به ترتیب
      for (const url of list) {
        if (await probe(url)) {
          base = url;
          localStorage.setItem(LS_KEY, url);
          return base;
        }
      }
      // مرحله ۲: خواندن آدرس تازه از backend.json (بدون کش)
      try {
        const r = await fetch(`backend.json?ts=${Date.now()}`, { cache: 'no-store' });
        if (r.ok) {
          const j = await r.json();
          const fresh = Array.isArray(j?.urls) ? j.urls : [];
          for (const url of fresh) {
            const clean = String(url || '').trim().replace(/\/+$/, '');
            if (await probe(clean)) {
              base = clean;
              localStorage.setItem(LS_KEY, clean);
              return base;
            }
          }
        }
      } catch { /* ignored */ }

      // مرحله ۳: همان دامنه
      if (await probe('')) { base = ''; localStorage.setItem(LS_KEY, ''); return base; }

      throw new AppError('اتصال به سرور برقرار نشد. اینترنت خود را بررسی کنید.', 'NO_BACKEND');
    })().finally(() => { resolving = null; });

    return resolving;
  }

  async function raw(path, { method = 'GET', body, timeout = 20000 } = {}) {
    const url = `${base}${path}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeout);
    try {
      const res = await fetch(url, {
        method,
        headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: ctrl.signal,
        cache: 'no-store'
      });
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = null; }
      if (!res.ok) {
        const msg = data?.error || (res.status >= 500 ? 'خطای سرور. لطفاً بعداً تلاش کنید.' : 'خطا در درخواست');
        throw new AppError(msg, data?.code || 'HTTP_' + res.status, res.status);
      }
      return data;
    } catch (e) {
      if (e instanceof AppError) throw e;
      if (e.name === 'AbortError') throw new AppError('پاسخی از سرور نیامد (کندی اینترنت). دوباره تلاش کنید.', 'TIMEOUT');
      throw new AppError('اتصال اینترنت برقرار نیست', 'NETWORK');
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * درخواست با تلاش مجدد هوشمند: فقط برای خطاهای شبکه‌ای/۵xx
   */
  async function request(path, opts = {}, retries = 2) {
    await resolve();
    let lastErr;
    for (let i = 0; i <= retries; i++) {
      try {
        return await raw(path, opts);
      } catch (e) {
        lastErr = e;
        const retryable = ['NETWORK', 'TIMEOUT'].includes(e.code) || (e.status >= 500);
        if (!retryable || i === retries) break;
        if (i === 0) setConnState('reconnecting');
        await sleep(400 + i * 700);
        // شاید آدرس سرور عوض شده باشد
        try { await resolve(true); } catch { /* ادامه */ }
      }
    }
    if (['NETWORK', 'TIMEOUT', 'NO_BACKEND'].includes(lastErr?.code)) setConnState('offline');
    throw lastErr || new AppError('خطای نامشخص', 'UNKNOWN');
  }

  return {
    request,
    resolve: () => resolve(),
    get base() { return base; },
    reset() { base = ''; localStorage.removeItem(LS_KEY); }
  };
})();

const api = (path, opts) => Net.request(path, opts);

/* ══════════════════════════════════════════
   STATE
   ══════════════════════════════════════════ */
const State = {
  user: null,
  chats: [],
  chat: null,
  messages: [],
  isAdmin: false,
  page: 'account',
  backendOnline: true,
  socket: null,
  uploading: false,
  sending: false
};

/* ══════════════════════════════════════════
   UI primitives
   ══════════════════════════════════════════ */
function toast(msg, type = 'info', ms = 2600) {
  const wrap = $('toasts');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  const icon = type === 'success' ? '✓' : type === 'error' ? '!' : 'i';
  el.innerHTML = `<span style="width:18px;height:18px;border-radius:50%;background:rgba(255,255,255,.22);display:grid;place-items:center;font-size:11px;font-weight:800;flex-shrink:0">${icon}</span><span>${esc(msg)}</span>`;
  wrap.appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 240); }, ms);
}

function setConnState(state) {
  const banner = $('offlineBanner');
  const text = $('offlineText');
  if (state === 'online') {
    banner.classList.add('hidden');
    State.backendOnline = true;
    return;
  }
  State.backendOnline = false;
  banner.classList.remove('hidden');
  if (state === 'reconnecting') text.textContent = 'در حال اتصال مجدد…';
  else text.textContent = navigator.onLine ? 'اتصال به سرور قطع شد' : 'اینترنت شما قطع است';
}

/* sheet */
let sheetCloseCb = null;
function openSheet(html, onMount) {
  const overlay = $('sheetOverlay');
  $('sheetContent').innerHTML = html;
  overlay.classList.add('open');
  qsa('[data-close-sheet]', $('sheetContent')).forEach(b => b.addEventListener('click', closeSheet));
  if (onMount) onMount($('sheetContent'));
}
function closeSheet() {
  $('sheetOverlay').classList.remove('open');
  if (sheetCloseCb) { sheetCloseCb(); sheetCloseCb = null; }
  setTimeout(() => { if (!$('sheetOverlay').classList.contains('open')) $('sheetContent').innerHTML = ''; }, 200);
}

/* button loading */
function busy(btn, on = true, label) {
  if (!btn) return;
  if (on) {
    if (!btn.dataset.orig) btn.dataset.orig = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner small"></span>${label ? `<span>${esc(label)}</span>` : ''}`;
  } else {
    btn.disabled = false;
    if (btn.dataset.orig) { btn.innerHTML = btn.dataset.orig; delete btn.dataset.orig; }
  }
}

/* prompt-like sheet */
function promptSheet({ title, sub, value = '', placeholder = '', multiline = false, confirmText = 'ذخیره', type = 'text' }) {
  return new Promise((resolve) => {
    openSheet(`
      <h3>${esc(title)}</h3>
      ${sub ? `<p class="sheet-sub">${esc(sub)}</p>` : ''}
      <div class="field">
        ${multiline
          ? `<textarea id="sheetInput" placeholder="${esc(placeholder)}">${esc(value)}</textarea>`
          : `<div class="input-wrap"><input id="sheetInput" type="${type}" value="${esc(value)}" placeholder="${esc(placeholder)}"></div>`}
      </div>
      <div class="sheet-actions">
        <button class="btn btn-soft" data-close-sheet>لغو</button>
        <button class="btn btn-primary" id="sheetOk">${esc(confirmText)}</button>
      </div>
    `, () => {
      const input = $('sheetInput');
      setTimeout(() => input.focus(), 120);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !multiline) $('sheetOk').click(); });
      $('sheetOk').addEventListener('click', () => {
        const v = input.value.trim();
        closeSheet();
        resolve(v);
      });
    });
    sheetCloseCb = () => resolve(null);
  });
}

function confirmSheet(title, sub, confirmText = 'تأیید', danger = false) {
  return new Promise((resolve) => {
    openSheet(`
      <h3>${esc(title)}</h3>
      ${sub ? `<p class="sheet-sub">${esc(sub)}</p>` : ''}
      <div class="sheet-actions">
        <button class="btn btn-soft" data-close-sheet>انصراف</button>
        <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="sheetOk">${esc(confirmText)}</button>
      </div>
    `, () => {
      $('sheetOk').addEventListener('click', () => { closeSheet(); resolve(true); });
    });
    sheetCloseCb = () => resolve(false);
  });
}

/* image compress */
function compressImage(file, maxSize = 900, quality = 0.72) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) return reject(new Error('فایل تصویر نیست'));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('خواندن فایل ناموفق بود'));
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => reject(new Error('تصویر معتبر نیست'));
      img.onload = () => {
        let { width: w, height: h } = img;
        const ratio = Math.min(1, maxSize / Math.max(w, h));
        w = Math.round(w * ratio); h = Math.round(h * ratio);
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

/* ══════════════════════════════════════════
   Telegram
   ══════════════════════════════════════════ */
const tg = window.Telegram?.WebApp;
function tgInit() {
  if (!tg) return;
  try {
    tg.ready();
    tg.expand();
    if (tg.setHeaderColor) tg.setHeaderColor('#ffffff');
    if (tg.setBackgroundColor) tg.setBackgroundColor('#f2f3f7');
    if (tg.disableVerticalSwipes) tg.disableVerticalSwipes();
    if (tg.enableClosingConfirmation) tg.enableClosingConfirmation();
  } catch { /* ignored */ }
}
function tgUser() {
  const u = tg?.initDataUnsafe?.user;
  if (!u) return null;
  const name = [u.first_name, u.last_name].filter(Boolean).join(' ').trim();
  return { id: String(u.id), name: name || u.username || '' };
}

/* ══════════════════════════════════════════
   SCREENS
   ══════════════════════════════════════════ */
function showScreen(id) {
  qsa('.screen').forEach(s => s.classList.toggle('active', s.id === id));
  document.body.classList.toggle('no-scroll', id !== 'mainApp');
}

function showPage(page) {
  State.page = page;
  qsa('.page').forEach(p => p.classList.toggle('active', p.id === `page-${page}`));
  qsa('.tab').forEach(t => t.classList.toggle('active', t.dataset.page === page));
  const titles = { account: 'حساب من', messages: 'پیام‌ها', settings: 'تنظیمات', explore: 'اکسپلور' };
  $('headerTitle').textContent = titles[page] || 'پیام‌رسان';
  $('searchBtn').style.visibility = page === 'messages' ? 'visible' : 'hidden';
  if (page === 'account') renderAccount();
}

/* ══════════════════════════════════════════
   AVATARS
   ══════════════════════════════════════════ */
function avatarHTML({ photo, name, size = 52, radius = '50%' }) {
  if (photo) return `<div class="chat-ava" style="width:${size}px;height:${size}px;border-radius:${radius}"><img src="${esc(photo)}" alt=""></div>`;
  return `<div class="chat-ava initials" style="width:${size}px;height:${size}px;border-radius:${radius};background:${gradientFor(name)}">${esc(initials(name))}</div>`;
}
function setImgOrFallback(imgEl, photo, name) {
  if (!imgEl) return;
  if (photo) { imgEl.src = photo; imgEl.style.display = 'block'; }
  else {
    // SVG data-uri با حروف اول
    const p = PALETTE[hashStr(name) % PALETTE.length];
    const txt = esc(initials(name));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p[0]}"/><stop offset="1" stop-color="${p[1]}"/></linearGradient></defs><rect width="160" height="160" fill="url(#g)"/><text x="50%" y="50%" dy=".35em" text-anchor="middle" font-family="system-ui,sans-serif" font-size="64" font-weight="700" fill="#fff">${txt}</text></svg>`;
    imgEl.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    imgEl.style.display = 'block';
  }
}

/* ══════════════════════════════════════════
   ONBOARDING
   ══════════════════════════════════════════ */
let pendingPhoto = '';

function initOnboarding() {
  const u = tgUser();
  const urlRef = new URLSearchParams(location.search).get('ref');
  if (u) {
    $('telegramIdInput').value = u.id;
    $('telegramIdInput').readOnly = true;
    $('tgHint').textContent = 'آیدی شما از تلگرام دریافت شد ✓';
    if (u.name && !$('nameInput').value) $('nameInput').value = u.name;
  }
  if (urlRef) $('referralInput').value = urlRef;

  $('avatarPicker').addEventListener('click', () => $('photoInput').click());
  $('photoInput').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const dataUrl = await compressImage(f, 640, 0.8);
      pendingPhoto = dataUrl;
      $('avatarPreview').src = dataUrl;
      $('avatarPreview').classList.remove('hidden');
      $('avatarPlaceholder').classList.add('hidden');
    } catch (err) { toast(err.message, 'error'); }
  });
  $('skipPhotoBtn').addEventListener('click', () => {
    pendingPhoto = '';
    $('photoInput').value = '';
    $('avatarPreview').classList.add('hidden');
    $('avatarPlaceholder').classList.remove('hidden');
    toast('بدون عکس ادامه می‌دهیم', 'info', 1600);
  });

  $('registerBtn').addEventListener('click', register);
  $('nameInput').addEventListener('keydown', e => { if (e.key === 'Enter') register(); });
  $('telegramIdInput').addEventListener('keydown', e => { if (e.key === 'Enter') $('nameInput').focus(); });
}

async function register() {
  const btn = $('registerBtn');
  if (btn.disabled) return;

  const telegramId = $('telegramIdInput').value.trim().replace(/^@/, '');
  const name = $('nameInput').value.trim();
  const referralCode = $('referralInput').value.trim();
  const errBox = $('regError');

  const fail = (msg) => {
    errBox.textContent = msg;
    errBox.classList.remove('hidden');
    toast(msg, 'error');
  };

  errBox.classList.add('hidden');
  if (!telegramId) return fail('آیدی تلگرام را وارد کنید');
  if (!/^[0-9a-zA-Z_]{3,32}$/.test(telegramId)) return fail('آیدی معتبر نیست (حداقل ۳ کاراکتر)');
  if (!name) return fail('نام نمایشی را وارد کنید');
  if (name.length < 2) return fail('نام حداقل ۲ حرف باشد');

  busy(btn, true, 'در حال ساخت حساب…');
  try {
    const data = await api('/api/auth/register', {
      method: 'POST',
      body: { telegramId, name, photo: pendingPhoto || '', referralCode }
    });
    if (!data?.user) throw new AppError('پاسخ سرور نامعتبر بود', 'BAD_RESPONSE');

    State.user = data.user;
    localStorage.setItem('pm_uid', telegramId);
    if (data.isNew) toast('🎉 حساب ساخته شد!', 'success');
    else toast('خوش برگشتی 👋', 'success');
    startApp();
  } catch (e) {
    fail(e.message || 'ساخت حساب ناموفق بود');
    if (['NETWORK', 'TIMEOUT', 'NO_BACKEND'].includes(e.code)) setConnState('offline');
  } finally {
    busy(btn, false);
  }
}

/* ══════════════════════════════════════════
   BOOT
   ══════════════════════════════════════════ */
async function boot() {
  tgInit();

  window.addEventListener('online', () => { setConnState('online'); toast('اینترنت وصل شد', 'success', 1600); });
  window.addEventListener('offline', () => setConnState('offline'));
  $('retryBtn').addEventListener('click', async () => {
    setConnState('reconnecting');
    try {
      Net.reset();
      await Net.resolve(true);
      setConnState('online');
      if (State.user) await refreshUser(); else if ($('onboarding').classList.contains('active')) await tryRestore();
      toast('اتصال برقرار شد ✓', 'success');
    } catch {
      setConnState('offline');
      toast('هنوز وصل نشده، دوباره تلاش کن', 'error');
    }
  });

  // splash → تصمیم
  const savedUid = localStorage.getItem('pm_uid');
  const tgu = tgUser();
  try {
    await Net.resolve();
    // ۱) حساب ذخیره‌شده در همین دستگاه
    if (savedUid) {
      const ok = await tryRestore(savedUid);
      if (ok) { startApp(); return; }
    }
    // ۲) ورود خودکار با هویت تلگرام (اگر قبلاً ثبت‌نام کرده باشد)
    if (tgu?.id) {
      const ok = await tryRestore(tgu.id);
      if (ok) { localStorage.setItem('pm_uid', tgu.id); startApp(); return; }
    }
    showScreen('onboarding');
    initOnboarding();
  } catch (e) {
    setConnState('offline');
    // اجازه بده کاربر صفحه ثبت‌نام را ببیند ولی ارور واضح بگیرد
    showScreen('onboarding');
    initOnboarding();
    toast(e.message || 'اتصال به سرور برقرار نشد', 'error', 4200);
  }
}

async function tryRestore(uid) {
  const id = uid || localStorage.getItem('pm_uid');
  if (!id) return false;
  try {
    const data = await api(`/api/user/${encodeURIComponent(id)}`);
    if (!data?.user) return false;
    State.user = data.user;
    State.isAdmin = !!data.user.is_admin;
    return true;
  } catch (e) {
    if (e.status === 404) { localStorage.removeItem('pm_uid'); return false; }
    return false;
  }
}

async function refreshUser() {
  if (!State.user) return;
  try {
    const data = await api(`/api/user/${encodeURIComponent(State.user.telegram_id)}`);
    if (data?.user) {
      State.user = data.user;
      State.isAdmin = !!data.user.is_admin;
      renderAccount();
      applyChatBg(data.user.chat_bg);
    }
  } catch { /* silent */ }
}

/* ══════════════════════════════════════════
   APP START
   ══════════════════════════════════════════ */
function startApp() {
  showScreen('mainApp');
  applyChatBg(State.user?.chat_bg);
  renderAccount();
  showPage('account');
  connectSocket();
  loadChats();
  setConnState('online');
}

function applyChatBg(bg) {
  document.body.className = document.body.className.replace(/bg-\w+/g, '').trim();
  document.body.classList.add(`bg-${bg || 'default'}`);
  qsa('.bg-swatch').forEach(b => b.classList.toggle('active', b.dataset.bg === (bg || 'default')));
}

/* ══════════════════════════════════════════
   ACCOUNT PAGE
   ══════════════════════════════════════════ */
let giftsCache = [];

function renderAccount() {
  const u = State.user;
  if (!u) return;

  setImgOrFallback($('profileAvatar'), u.photo, u.name);
  setImgOrFallback($('headerAvatar'), u.photo, u.name);

  const nameEl = $('profileName');
  nameEl.textContent = u.name;
  nameEl.className = u.is_golden ? 'golden-name' : '';
  $('profileTick').classList.toggle('hidden', !u.is_verified);
  $('profileId').textContent = `@${u.telegram_id}`;
  $('profileBio').textContent = u.bio?.trim() || 'بیوگرافی خود را بنویسید…';
  $('myReferralCode').textContent = u.referral_code || '—';
  $('statChats').textContent = faNum(State.chats.length);
  $('statGifts').textContent = faNum(giftsCache.length);

  const giftWrap = $('profileGifts');
  giftWrap.innerHTML = giftsCache.length
    ? giftsCache.map(g => `<span class="gift-chip">${esc(g.emoji || '🎁')} ${esc(g.gift_name || 'گیفت')}${g.is_anonymous ? ' • ناشناس' : ''}</span>`).join('')
    : '<span class="muted small">هنوز گیفتی نداری</span>';

  loadReferralCount();
  loadGifts();
}

let referralLoaded = false;
async function loadReferralCount() {
  if (!State.user || referralLoaded) return;
  try {
    const data = await api(`/api/users/search?q=${encodeURIComponent(State.user.referral_code)}`);
    const n = data?.referralCount ?? data?.users?.filter(u => u.referred_by === State.user.referral_code).length ?? 0;
    $('statReferrals').textContent = faNum(n);
    referralLoaded = true;
  } catch { /* silent */ }
}

async function loadGifts() {
  if (!State.user) return;
  try {
    const data = await api(`/api/user/${encodeURIComponent(State.user.telegram_id)}`);
    giftsCache = data?.gifts || [];
    $('statGifts').textContent = faNum(giftsCache.length);
    const wrap = $('profileGifts');
    wrap.innerHTML = giftsCache.length
      ? giftsCache.map(g => `<span class="gift-chip">${esc(g.emoji || '🎁')} ${esc(g.gift_name || 'گیفت')}${g.is_anonymous ? ' • ناشناس' : ''}</span>`).join('')
      : '<span class="muted small">هنوز گیفتی نداری</span>';
  } catch { /* silent */ }
}

/* ══════════════════════════════════════════
   CHATS
   ══════════════════════════════════════════ */
function renderSkeleton() {
  $('chatList').innerHTML = Array.from({ length: 5 }).map(() => `
    <div class="skeleton-row">
      <div class="sk circle"></div>
      <div style="flex:1;display:flex;flex-direction:column;gap:7px">
        <div class="sk line" style="width:45%"></div>
        <div class="sk line" style="width:70%;opacity:.7"></div>
      </div>
    </div>`).join('');
}

async function loadChats(silent = false) {
  if (!State.user) return;
  if (!silent && !State.chats.length) renderSkeleton();
  try {
    const chats = await api(`/api/chats/${encodeURIComponent(State.user.telegram_id)}`);
    State.chats = Array.isArray(chats) ? chats : [];
    $('statChats').textContent = faNum(State.chats.length);
    renderChatList();
  } catch (e) {
    if (!State.chats.length) {
      $('chatList').innerHTML = `
        <div class="empty-state" style="padding-top:40px">
          <div class="empty-icon"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.7"><use href="#i-offline"/></svg></div>
          <h2>بارگذاری نشد</h2>
          <p>${esc(e.message || 'اتصال برقرار نیست')}</p>
          <button class="btn btn-soft btn-sm" id="retryChats" style="margin-top:10px">تلاش دوباره</button>
        </div>`;
      $('retryChats')?.addEventListener('click', () => loadChats());
    }
  }
}

const CHAT_ICON = { support: '🛟', premium: '💎', channel: '📢', group: '👥' };

function chatTypeLabel(chat) {
  if (chat.type === 'support') return 'پشتیبانی';
  if (chat.type === 'premium') return 'پریمیوم';
  if (chat.type === 'channel') return 'چنل';
  if (chat.type === 'group') return 'گروه';
  return 'چت';
}

function renderChatList() {
  const list = $('chatList');
  if (!State.chats.length) {
    list.innerHTML = `
      <div class="empty-state" style="padding-top:50px">
        <div class="empty-icon"><svg viewBox="0 0 24 24" width="30" height="30" fill="currentColor"><use href="#i-chat"/></svg></div>
        <h2>هنوز گفتگویی نداری</h2>
        <p>اولین گروه یا چنلت رو بساز و دوستات رو دعوت کن</p>
        <button class="btn btn-primary btn-sm" style="margin-top:12px" data-act="create-group">ساخت گروه</button>
      </div>`;
    bindActs(list);
    return;
  }

  // ترتیب: پشتیبانی و پریمیوم و کانال رسمی بالا، بعد بقیه بر اساس آخرین پیام
  const order = { support: 0, premium: 1, official: 2 };
  const sorted = [...State.chats].sort((a, b) => {
    const oa = a.type === 'channel' && String(a.owner_id) === 'admin' ? 2 : (order[a.type] ?? 9);
    const ob = b.type === 'channel' && String(b.owner_id) === 'admin' ? 2 : (order[b.type] ?? 9);
    if (oa !== ob) return oa - ob;
    return new Date(b.last_time || b.created_at || 0) - new Date(a.last_time || a.created_at || 0);
  });

  list.innerHTML = sorted.map(chat => {
    const isOfficial = (chat.type === 'channel' && String(chat.owner_id) === 'admin');
    const verified = chat.type === 'support' || chat.type === 'premium' || isOfficial;
    const preview = chat.last_message || chat.description || 'شروع گفتگو…';
    return `
      <div class="chat-item" data-chat-id="${chat.id}">
        ${avatarHTML({ photo: chat.photo, name: chat.title, size: 52 })}
        <div class="chat-item-body">
          <div class="chat-item-top">
            <span class="chat-item-title">${esc(chat.title)}${verified ? '<span class="vf"><svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><use href="#i-verified"/></svg></span>' : ''}</span>
          </div>
          <div class="chat-item-preview">${esc(preview)}</div>
        </div>
        <div class="chat-item-side">
          <span class="chat-item-time">${chat.last_time ? fmtTime(chat.last_time) : ''}</span>
          <span class="chat-type-dot">${CHAT_ICON[chat.type] || '💬'} ${chatTypeLabel(chat)}</span>
        </div>
      </div>`;
  }).join('');

  qsa('.chat-item', list).forEach(el => {
    el.addEventListener('click', () => openChat(Number(el.dataset.chatId)));
  });
}

/* ══════════════════════════════════════════
   CHAT VIEW
   ══════════════════════════════════════════ */
async function openChat(chatId) {
  const chat = State.chats.find(c => c.id === chatId);
  State.chat = chat || { id: chatId, title: 'چت', type: 'group' };
  State.messages = [];
  renderChatHeader();
  $('chatMessages').innerHTML = skeletonMessages();
  showScreen('chatView');
  $('messageInput').value = '';
  autoGrow($('messageInput'));
  updateSendState();

  try {
    const detail = await api(`/api/chats/detail/${chatId}`);
    if (detail?.chat) State.chat = detail.chat;
    renderChatHeader();
    State.socket?.emit('join_chat', chatId);
    await loadMessages(chatId);
  } catch (e) {
    $('chatMessages').innerHTML = `<div class="empty-state"><h2>بارگذاری نشد</h2><p>${esc(e.message)}</p><button class="btn btn-soft btn-sm" id="retryMsgs" style="margin-top:10px">تلاش دوباره</button></div>`;
    $('retryMsgs')?.addEventListener('click', () => openChat(chatId));
  }
}

function skeletonMessages() {
  return Array.from({ length: 4 }).map((_, i) => `
    <div class="message ${i % 2 ? 'sent' : 'received'}">
      <div class="msg-bubble" style="width:${120 + (i % 3) * 40}px">
        <div class="sk line" style="width:100%;margin:4px 0"></div>
        <div class="sk line" style="width:60%;margin:4px 0"></div>
      </div>
    </div>`).join('');
}

function renderChatHeader() {
  const c = State.chat || {};
  $('chatTitle').innerHTML = esc(c.title || 'چت') + (
    (c.type === 'support' || c.type === 'premium' || (c.type === 'channel' && String(c.owner_id) === 'admin'))
      ? '<span class="vf"><svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><use href="#i-verified"/></svg></span>' : ''
  );
  const sub = c.type === 'channel' ? 'چنل' : c.type === 'group' ? 'گروه' : c.type === 'support' ? 'پشتیبانی رسمی' : c.type === 'premium' ? 'خرید اشتراک' : 'چت';
  $('chatSubtitle').textContent = sub;
  setImgOrFallback($('chatAvatar'), c.photo, c.title || 'چت');
}

async function loadMessages(chatId) {
  const msgs = await api(`/api/messages/${chatId}`);
  State.messages = Array.isArray(msgs) ? msgs : [];
  renderMessages();
  scrollToBottom(false);
}

function renderMessages() {
  const box = $('chatMessages');
  if (!State.messages.length) {
    box.innerHTML = `<div class="empty-state" style="flex:1"><div class="empty-icon"><svg viewBox="0 0 24 24" width="30" height="30" fill="currentColor"><use href="#i-chat"/></svg></div><h2>هنوز پیامی نیست</h2><p>اولین پیام رو بفرست 👇</p></div>`;
    return;
  }
  let html = '';
  let lastDay = '';
  for (const m of State.messages) {
    const dk = dayKey(m.created_at);
    if (dk !== lastDay) {
      html += `<div class="date-sep"><span>${esc(dayLabel(m.created_at))}</span></div>`;
      lastDay = dk;
    }
    html += messageHTML(m);
  }
  box.innerHTML = html;
  bindMessageActions(box);
}

function messageHTML(m) {
  const mine = String(m.sender_id) === String(State.user?.telegram_id);
  const reactions = safeJSON(m.reactions, {});
  const reactionHTML = Object.entries(reactions)
    .filter(([, users]) => Array.isArray(users) && users.length)
    .map(([emoji, users]) => `<span class="reaction-chip">${esc(emoji)} ${faNum(users.length)}</span>`).join('');

  let body = '';
  if (m.forwarded_from) body += `<div class="msg-fwd">↪️ ${esc(m.forwarded_from)}</div>`;
  if (!mine && (State.chat?.type === 'group' || State.chat?.type === 'channel')) {
    body += `<div class="msg-sender">${esc(m.sender_name || 'کاربر')}</div>`;
  }
  if (m.photo) body += `<img class="msg-photo" src="${esc(m.photo)}" alt="" loading="lazy">`;
  if (m.text) body += `<div class="msg-text">${esc(m.text)}${m.is_edited ? ' <span style="opacity:.55;font-size:11px">(ویرایش)</span>' : ''}</div>`;
  if (m.type === 'poll') body += pollHTML(m);

  const time = `<div class="msg-time">${fmtClock(m.created_at)}${mine ? '<span class="msg-ticks">✓✓</span>' : ''}</div>`;
  const pending = m.__pending ? ' msg-pending' : '';

  return `
    <div class="message ${mine ? 'sent' : 'received'}${pending}" data-msg-id="${m.id}" id="msg-${m.id}">
      <div class="msg-bubble">
        ${body}
        ${reactionHTML ? `<div class="msg-reactions">${reactionHTML}</div>` : ''}
        ${time}
      </div>
    </div>`;
}

function pollHTML(m) {
  const options = safeJSON(m.poll_options, []);
  const votes = safeJSON(m.poll_votes, {});
  const values = Object.values(votes);
  const total = values.length;
  const myVote = votes[String(State.user?.telegram_id)];
  const rows = options.map((opt, idx) => {
    const count = values.filter(v => Number(v) === idx).length;
    const pct = total ? Math.round((count / total) * 100) : 0;
    return `<div class="poll-opt ${Number(myVote) === idx ? 'voted' : ''}" data-vote="${m.id}:${idx}">
        <span class="bar" style="width:${pct}%"></span>
        <span class="txt"><span>${esc(opt)}</span><span>${total ? faNum(pct) + '٪' : ''}</span></span>
      </div>`;
  }).join('');
  return `<div class="poll-box">
      <div class="poll-q">📊 ${esc(m.poll_question || 'نظرسنجی')}</div>
      ${rows}
      <div class="poll-meta">${m.poll_anonymous ? 'ناشناس' : 'قابل نمایش'} • ${faNum(total)} رأی</div>
    </div>`;
}

function safeJSON(str, fallback) {
  if (str && typeof str === 'object') return str;
  try { const v = JSON.parse(str ?? ''); return v ?? fallback; } catch { return fallback; }
}

function bindMessageActions(root) {
  qsa('.message', root).forEach(el => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-vote]')) return;
      openMessageSheet(Number(el.dataset.msgId));
    });
  });
  qsa('[data-vote]', root).forEach(el => {
    el.addEventListener('click', async (e) => {
      e.stopPropagation();
      const [msgId, idx] = el.dataset.vote.split(':').map(Number);
      try {
        await api(`/api/messages/${msgId}/vote`, { method: 'POST', body: { userId: State.user.telegram_id, optionIndex: idx } });
      } catch (err) { toast(err.message, 'error'); }
    });
  });
}

function scrollToBottom(smooth = true) {
  const box = $('chatMessages');
  if (!box) return;
  try {
    if (typeof box.scrollTo === 'function') box.scrollTo({ top: box.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
    else box.scrollTop = box.scrollHeight;
  } catch { box.scrollTop = box.scrollHeight; }
}

function appendMessage(msg) {
  if (!msg || State.messages.some(m => m.id === msg.id && !m.__pending)) return;
  // حذف نسخه موقت (optimistic)
  State.messages = State.messages.filter(m => !(m.__pending && m.text === msg.text && String(m.sender_id) === String(msg.sender_id)));
  State.messages.push(msg);
  renderMessages();
  scrollToBottom();
}

/* message action sheet */
function openMessageSheet(msgId) {
  const m = State.messages.find(x => x.id === msgId);
  if (!m || m.__pending) return;
  const mine = String(m.sender_id) === String(State.user?.telegram_id);
  const canDelete = mine || String(State.chat?.owner_id) === String(State.user?.telegram_id) || State.isAdmin;

  openSheet(`
    <h3>${mine ? 'پیام شما' : 'پیام'}</h3>
    <p class="sheet-sub" style="max-height:60px;overflow:hidden">${esc((m.text || '').slice(0, 90) || 'پیام رسانه‌ای')}</p>
    <button class="menu-item" data-msg-act="react"><svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><use href="#i-heart"/></svg> واکنش ❤️</button>
    <button class="menu-item" data-msg-act="forward"><svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><use href="#i-forward"/></svg> فوروارد</button>
    ${mine && m.text ? `<button class="menu-item" data-msg-act="edit"><svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><use href="#i-pencil"/></svg> ویرایش</button>` : ''}
    ${m.text ? `<button class="menu-item" data-msg-act="copy"><svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><use href="#i-copy"/></svg> کپی متن</button>` : ''}
    ${canDelete ? `<button class="menu-item danger" data-msg-act="delete"><svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><use href="#i-trash"/></svg> حذف پیام</button>` : ''}
    <div class="sheet-actions"><button class="btn btn-soft" data-close-sheet>بستن</button></div>
  `, (root) => {
    qsa('[data-msg-act]', root).forEach(btn => btn.addEventListener('click', async () => {
      const act = btn.dataset.msgAct;
      try {
        if (act === 'react') {
          await api(`/api/messages/${msgId}/react`, { method: 'POST', body: { userId: State.user.telegram_id, emoji: '❤️' } });
          closeSheet();
        } else if (act === 'copy') {
          await navigator.clipboard.writeText(m.text || '');
          closeSheet(); toast('کپی شد', 'success', 1500);
        } else if (act === 'edit') {
          closeSheet();
          const v = await promptSheet({ title: 'ویرایش پیام', value: m.text || '', multiline: true });
          if (v) {
            await api(`/api/messages/${msgId}`, { method: 'PUT', body: { text: v, senderId: State.user.telegram_id } });
            toast('ویرایش شد', 'success', 1500);
          }
        } else if (act === 'delete') {
          closeSheet();
          const ok = await confirmSheet('حذف پیام؟', 'این عمل قابل بازگشت نیست', 'حذف', true);
          if (ok) {
            await api(`/api/messages/${msgId}`, { method: 'DELETE', body: { senderId: State.user.telegram_id } });
            State.messages = State.messages.filter(x => x.id !== msgId);
            renderMessages();
            toast('حذف شد', 'success', 1500);
          }
        } else if (act === 'forward') {
          closeSheet();
          openForwardSheet(msgId);
        }
      } catch (e) { toast(e.message, 'error'); }
    }));
  });
}

function openForwardSheet(msgId) {
  const targets = State.chats.filter(c => c.type !== 'support' && c.type !== 'premium');
  openSheet(`
    <h3>فوروارد به…</h3>
    <p class="sheet-sub">یک مقصد انتخاب کن</p>
    ${targets.length ? targets.map(c => `
      <button class="menu-item" data-fwd="${c.id}">
        ${avatarHTML({ photo: c.photo, name: c.title, size: 34 })}
        <span style="flex:1;margin-inline-start:10px">${esc(c.title)}</span>
        <span class="menu-hint">${chatTypeLabel(c)}</span>
      </button>`).join('') : '<p class="muted small">مقصدی وجود ندارد</p>'}
    <div class="sheet-actions"><button class="btn btn-soft" data-close-sheet>لغو</button></div>
  `, (root) => {
    qsa('[data-fwd]', root).forEach(btn => btn.addEventListener('click', async () => {
      try {
        await api(`/api/messages/${msgId}/forward`, { method: 'POST', body: { targetChatId: Number(btn.dataset.fwd), senderId: State.user.telegram_id } });
        closeSheet(); toast('فوروارد شد ✓', 'success');
      } catch (e) { toast(e.message, 'error'); }
    }));
  });
}

/* ══════════════════════════════════════════
   COMPOSER
   ══════════════════════════════════════════ */
function autoGrow(el) {
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 120) + 'px';
}
function updateSendState() {
  $('sendBtn').disabled = !$('messageInput').value.trim() || State.sending;
}

async function sendMessage() {
  const input = $('messageInput');
  const text = input.value.trim();
  if (!text || !State.chat || State.sending) return;

  // کد مخفی پنل مدیریت
  if (text === 'Topjjj' && State.chat.type === 'support') {
    input.value = ''; autoGrow(input); updateSendState();
    return openAdminGate(text);
  }

  State.sending = true;
  updateSendState();
  input.value = '';
  autoGrow(input);

  const tempId = 'tmp-' + Date.now();
  const optimistic = {
    id: tempId, __pending: true,
    chat_id: State.chat.id,
    sender_id: String(State.user.telegram_id),
    sender_name: State.user.name,
    text, type: 'text',
    created_at: new Date().toISOString(),
    reactions: '{}'
  };
  State.messages.push(optimistic);
  renderMessages();
  scrollToBottom();

  try {
    // پیام در چت پشتیبانی → تیکت هم ثبت می‌شود
    if (State.chat.type === 'support' && !State.isAdmin) {
      api('/api/support/ticket', { method: 'POST', body: { userId: State.user.telegram_id, type: 'contact', message: text } })
        .catch(() => {});
    }
    const data = await api('/api/messages', {
      method: 'POST',
      body: { chatId: State.chat.id, senderId: State.user.telegram_id, senderName: State.user.name, text, type: 'text' }
    });
    State.messages = State.messages.filter(m => m.id !== tempId);
    if (data?.message) State.messages.push(data.message);
    renderMessages();
    scrollToBottom();
  } catch (e) {
    const el = $(`msg-${tempId}`);
    if (el) el.classList.add('msg-failed');
    State.messages = State.messages.filter(m => m.id !== tempId);
    renderMessages();
    input.value = text;
    autoGrow(input);
    toast(e.message || 'ارسال نشد', 'error');
  } finally {
    State.sending = false;
    updateSendState();
  }
}

/* به‌روزرسانی لیست چت‌ها با throttle (جلوگیری از لگ) */
let chatsTimer = null;
function scheduleChatsRefresh() {
  clearTimeout(chatsTimer);
  chatsTimer = setTimeout(() => loadChats(true), 1200);
}

/* ══════════════════════════════════════════
   SOCKET
   ══════════════════════════════════════════ */
function connectSocket() {
  if (State.socket || !window.io) return;
  const url = Net.base || undefined;
  State.socket = io(url, { transports: ['websocket', 'polling'], reconnection: true, reconnectionDelay: 800, reconnectionDelayMax: 5000 });

  State.socket.on('connect', () => {
    setConnState('online');
    if (State.chat) State.socket.emit('join_chat', State.chat.id);
  });
  State.socket.on('disconnect', () => setConnState('reconnecting'));
  State.socket.on('connect_error', () => setConnState('reconnecting'));

  State.socket.on('new_message', (msg) => {
    if (!msg) return;
    if (State.chat && msg.chat_id === State.chat.id) appendMessage(msg);
    scheduleChatsRefresh();
  });
  State.socket.on('message_edited', (msg) => {
    const i = State.messages.findIndex(m => m.id === msg.id);
    if (i > -1) { State.messages[i] = msg; renderMessages(); }
  });
  State.socket.on('message_deleted', ({ messageId }) => {
    State.messages = State.messages.filter(m => m.id !== Number(messageId));
    renderMessages();
  });
  State.socket.on('message_reacted', (msg) => {
    const i = State.messages.findIndex(m => m.id === msg.id);
    if (i > -1) { State.messages[i] = msg; renderMessages(); }
  });
  State.socket.on('poll_voted', (msg) => {
    const i = State.messages.findIndex(m => m.id === msg.id);
    if (i > -1) { State.messages[i] = msg; renderMessages(); }
  });
  State.socket.on('channel_activated', ({ ownerId }) => {
    if (String(ownerId) === String(State.user?.telegram_id)) toast('🎉 چنل شما فعال شد!', 'success', 4000);
  });
  State.socket.on('ticket_replied', (t) => {
    if (String(t?.user_id) === String(State.user?.telegram_id)) toast('📩 پاسخ پشتیبانی رسید', 'info', 4000);
  });
}

/* ══════════════════════════════════════════
   ACTIONS (delegated)
   ══════════════════════════════════════════ */
function bindActs(root = document) {
  qsa('[data-act]', root).forEach(btn => {
    if (btn.dataset.bound) return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', () => handleAct(btn.dataset.act));
  });
}

async function handleAct(act) {
  switch (act) {
    case 'edit-name': {
      const v = await promptSheet({ title: 'تغییر نام', value: State.user?.name || '', placeholder: 'نام جدید', confirmText: 'ذخیره' });
      if (v && v.length >= 2) {
        try {
          const d = await api(`/api/user/${encodeURIComponent(State.user.telegram_id)}/profile`, { method: 'PUT', body: { name: v } });
          State.user = d.user; renderAccount(); toast('نام تغییر کرد', 'success');
        } catch (e) { toast(e.message, 'error'); }
      }
      break;
    }
    case 'edit-bio': {
      const v = await promptSheet({ title: 'بیوگرافی', value: State.user?.bio || '', multiline: true, placeholder: 'درباره خودت بنویس…', confirmText: 'ذخیره' });
      if (v !== null) {
        try {
          const d = await api(`/api/user/${encodeURIComponent(State.user.telegram_id)}/profile`, { method: 'PUT', body: { bio: v } });
          State.user = d.user; renderAccount(); toast('بیوگرافی ذخیره شد', 'success');
        } catch (e) { toast(e.message, 'error'); }
      }
      break;
    }
    case 'change-photo': {
      const input = document.createElement('input');
      input.type = 'file'; input.accept = 'image/*';
      input.onchange = async () => {
        const f = input.files?.[0];
        if (!f) return;
        toast('در حال آپلود…', 'info', 1200);
        try {
          const photo = await compressImage(f, 640, 0.82);
          const d = await api(`/api/user/${encodeURIComponent(State.user.telegram_id)}/profile`, { method: 'PUT', body: { photo } });
          State.user = d.user; renderAccount(); toast('عکس تغییر کرد', 'success');
        } catch (e) { toast(e.message, 'error'); }
      };
      input.click();
      break;
    }
    case 'photo-menu': {
      openSheet(`
        <h3>عکس پروفایل</h3>
        <button class="menu-item" data-photo="set"><svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><use href="#i-image"/></svg> انتخاب عکس جدید</button>
        <button class="menu-item danger" data-photo="del"><svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><use href="#i-trash"/></svg> حذف عکس</button>
        <div class="sheet-actions"><button class="btn btn-soft" data-close-sheet>بستن</button></div>
      `, (root) => {
        qsa('[data-photo]', root).forEach(b => b.addEventListener('click', () => {
          const kind = b.dataset.photo; closeSheet();
          handleAct(kind === 'set' ? 'change-photo' : 'delete-photo');
        }));
      });
      break;
    }
    case 'delete-photo': {
      try {
        const d = await api(`/api/user/${encodeURIComponent(State.user.telegram_id)}/profile`, { method: 'PUT', body: { photo: '' } });
        State.user = d.user; renderAccount(); toast('عکس حذف شد', 'success');
      } catch (e) { toast(e.message, 'error'); }
      break;
    }
    case 'shop': openShop(); break;
    case 'buy-tick': openShop('blue_tick'); break;
    case 'buy-golden': openShop('golden_name'); break;
    case 'create-group': openCreateChat('group'); break;
    case 'create-channel': openCreateChat('channel'); break;
    case 'open-support': {
      const support = State.chats.find(c => c.type === 'support');
      if (support) { showPage('messages'); openChat(support.id); }
      else toast('چت پشتیبانی یافت نشد', 'error');
      break;
    }
    case 'about':
      openSheet(`
        <h3>درباره پیام‌رسان</h3>
        <p class="sheet-sub">نسخه ۱.۰.۰ — مینی‌اپ تلگرام</p>
        <p class="small muted">پیام‌رسان با پشتیبانی از چت خصوصی، گروه، چنل، استوری، فروشگاه و پنل مدیریت.</p>
        <div class="sheet-actions"><button class="btn btn-soft" data-close-sheet>بستن</button></div>
      `);
      break;
    case 'logout': {
      const ok = await confirmSheet('خروج از حساب؟', 'برای ورود مجدد باید دوباره ثبت‌نام کنی', 'خروج', true);
      if (ok) { localStorage.removeItem('pm_uid'); location.reload(); }
      break;
    }
    case 'delete-account': {
      const ok = await confirmSheet('حذف حساب؟', 'همه اطلاعات شما پاک می‌شود. این عمل قابل بازگشت نیست!', 'حذف کامل', true);
      if (ok) {
        try {
          await api(`/api/user/${encodeURIComponent(State.user.telegram_id)}`, { method: 'DELETE' });
          localStorage.removeItem('pm_uid');
          toast('حساب حذف شد', 'success', 1500);
          setTimeout(() => location.reload(), 900);
        } catch (e) { toast(e.message, 'error'); }
      }
      break;
    }
    default: break;
  }
}

/* ══════════════════════════════════════════
   CREATE GROUP / CHANNEL
   ══════════════════════════════════════════ */
function openCreateChat(type) {
  const isChannel = type === 'channel';
  openSheet(`
    <h3>${isChannel ? '📢 ساخت چنل' : '👥 ساخت گروه'}</h3>
    <p class="sheet-sub">${isChannel ? 'برای ساخت چنل به ۵ دعوت نیاز داری' : 'گروه بساز و دوستانت را اضافه کن'}</p>
    ${isChannel ? `<div class="inline-error" style="background:#fff8e6;border-color:#f5e3b3;color:#8a6a00;margin-bottom:12px">کد دعوت شما: <b style="direction:ltr;display:inline-block">${esc(State.user?.referral_code || '')}</b></div>` : ''}
    <div class="field"><label>نام</label><div class="input-wrap"><input id="ncTitle" placeholder="${isChannel ? 'نام چنل' : 'نام گروه'}" maxlength="48"></div></div>
    <div class="field"><label>توضیحات <span class="muted">(اختیاری)</span></label><div class="input-wrap"><input id="ncDesc" placeholder="توضیح کوتاه" maxlength="120"></div></div>
    <div class="field"><label>لینک <span class="muted">(اختیاری)</span></label><div class="input-wrap"><input id="ncLink" placeholder="my_group" dir="ltr" style="text-align:right"></div></div>
    <label class="row-item" style="border:0;padding:8px 0">
      <input type="checkbox" id="ncPublic" checked style="width:20px;height:20px;accent-color:var(--blue)">
      <span style="flex:1;font-size:14px">عمومی (قابل جستجو)</span>
    </label>
    <div class="sheet-actions">
      <button class="btn btn-soft" data-close-sheet>لغو</button>
      <button class="btn btn-primary" id="ncCreate">ساخت</button>
    </div>
  `, (root) => {
    const btn = $('#ncCreate');
    setTimeout(() => $('#ncTitle').focus(), 150);
    btn.addEventListener('click', async () => {
      const title = $('#ncTitle').value.trim();
      const description = $('#ncDesc').value.trim();
      const link = $('#ncLink').value.trim();
      const isPublic = $('#ncPublic').checked;
      if (!title) return toast('نام را وارد کنید', 'error');

      busy(btn, true, 'در حال ساخت…');
      try {
        const d = await api('/api/chats', { method: 'POST', body: { type, title, description, link, ownerId: State.user.telegram_id, isPublic } });
        closeSheet();
        toast(isChannel ? 'چنل ساخته شد ✓' : 'گروه ساخته شد ✓', 'success');
        await loadChats(true);
        if (d?.chat) openChat(d.chat.id);
      } catch (e) {
        toast(e.message, 'error', 4200);
        busy(btn, false);
      }
    });
  });
}

/* ══════════════════════════════════════════
   CHAT MENU
   ══════════════════════════════════════════ */
function openChatMenu() {
  const c = State.chat;
  if (!c) return;
  const isOwner = String(c.owner_id) === String(State.user?.telegram_id);
  openSheet(`
    <h3>${esc(c.title)}</h3>
    <p class="sheet-sub">${esc(c.description || chatTypeLabel(c))}</p>
    ${c.link ? `<div class="code-row"><code>${esc(c.link)}</code><button class="mini-btn" id="cmCopyLink">کپی لینک</button></div>` : ''}
    <button class="menu-item" data-cm="profile"><svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><use href="#i-user"/></svg> مشاهده پروفایل</button>
    <button class="menu-item" data-cm="report"><svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><use href="#i-shield"/></svg> گزارش</button>
    <button class="menu-item" data-cm="unblock"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8"><use href="#i-lock"/></svg> درخواست رفع مسدودی</button>
    ${isOwner ? `
      <button class="menu-item" data-cm="edit"><svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><use href="#i-pencil"/></svg> ویرایش نام/توضیحات</button>
      <button class="menu-item" data-cm="privacy"><svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><use href="#i-link"/></svg> عمومی/خصوصی و لینک</button>
      <button class="menu-item" data-cm="timed"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8"><use href="#i-timer"/></svg> پیام تایم‌دار<span class="menu-hint">${c.is_timed ? faNum(c.timed_seconds) + ' ثانیه' : 'خاموش'}</span></button>
      ${c.type === 'channel' ? `<button class="menu-item" data-cm="story"><svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8"><use href="#i-story"/></svg> استوری چنل<span class="menu-hint">${c.story_enabled ? 'فعال' : '۲ دعوت لازم'}</span></button>` : ''}
      <button class="menu-item" data-cm="transfer"><svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><use href="#i-users"/></svg> انتقال مالکیت</button>
      <button class="menu-item danger" data-cm="delete"><svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor"><use href="#i-trash"/></svg> حذف ${chatTypeLabel(c)}</button>
    ` : ''}
    <div class="sheet-actions"><button class="btn btn-soft" data-close-sheet>بستن</button></div>
  `, (root) => {
    $('#cmCopyLink')?.addEventListener('click', () => { navigator.clipboard.writeText(c.link); toast('لینک کپی شد', 'success', 1500); });
    qsa('[data-cm]', root).forEach(btn => btn.addEventListener('click', () => handleChatMenu(btn.dataset.cm)));
  });
}

async function handleChatMenu(kind) {
  const c = State.chat;
  try {
    if (kind === 'profile') {
      closeSheet();
      openSheet(`
        <h3>${esc(c.title)}</h3>
        <p class="sheet-sub">${chatTypeLabel(c)} • شناسه ${faNum(c.id)}</p>
        <p class="small">${esc(c.description || 'بدون توضیحات')}</p>
        ${c.link ? `<p class="small muted">لینک: <b style="direction:ltr;display:inline-block">${esc(c.link)}</b></p>` : ''}
        <div class="sheet-actions"><button class="btn btn-soft" data-close-sheet>بستن</button></div>`);
    } else if (kind === 'report') {
      closeSheet();
      const reason = await promptSheet({ title: 'گزارش', sub: 'دلیل گزارش را بنویس', multiline: true, placeholder: 'مثلاً محتوای نامناسب', confirmText: 'ارسال گزارش' });
      if (reason) {
        await api('/api/reports', { method: 'POST', body: { reporterId: State.user.telegram_id, targetType: c.type, targetId: c.id, reason } });
        toast('گزارش ثبت شد ✓', 'success');
      }
    } else if (kind === 'unblock') {
      closeSheet();
      await api('/api/support/ticket', { method: 'POST', body: { userId: State.user.telegram_id, type: 'unblock', message: `درخواست رفع مسدودی برای: ${c.title}` } });
      toast('درخواست ارسال شد ✓', 'success');
    } else if (kind === 'edit') {
      closeSheet();
      const title = await promptSheet({ title: 'ویرایش نام', value: c.title, confirmText: 'ذخیره' });
      if (!title) return;
      const desc = await promptSheet({ title: 'توضیحات', value: c.description || '', multiline: true, confirmText: 'ذخیره' });
      await api(`/api/chats/${c.id}`, { method: 'PUT', body: { title, description: desc ?? c.description } });
      Object.assign(State.chat, { title, description: desc ?? c.description });
      renderChatHeader(); loadChats(true); toast('ویرایش شد ✓', 'success');
    } else if (kind === 'privacy') {
      closeSheet();
      const link = await promptSheet({ title: 'لینک جدید', sub: 'برای خصوصی کردن، لینک را حذف کن', value: c.link || '', placeholder: 'my_link', confirmText: 'ذخیره' });
      if (link === null) return;
      await api(`/api/chats/${c.id}`, { method: 'PUT', body: { link, isPublic: !!link } });
      Object.assign(State.chat, { link, is_public: link ? 1 : 0 });
      loadChats(true); toast('ذخیره شد ✓', 'success');
    } else if (kind === 'timed') {
      closeSheet();
      const v = await promptSheet({ title: 'پیام تایم‌دار', sub: 'پیام‌ها بعد از چند ثانیه حذف شوند؟ (۰ = خاموش)', value: String(c.timed_seconds || 0), type: 'number', confirmText: 'ذخیره' });
      if (v === null) return;
      const sec = Math.max(0, parseInt(v || '0', 10) || 0);
      await api(`/api/chats/${c.id}`, { method: 'PUT', body: { isTimed: sec > 0, timedSeconds: sec } });
      Object.assign(State.chat, { is_timed: sec > 0 ? 1 : 0, timed_seconds: sec });
      toast(sec > 0 ? `پیام‌ها بعد از ${faNum(sec)} ثانیه حذف می‌شوند` : 'تایم‌دار خاموش شد', 'success');
    } else if (kind === 'story') {
      closeSheet();
      if (c.story_enabled) { openStoryComposer(); return; }
      await api('/api/stories/request', { method: 'POST', body: { channelId: c.id, ownerId: State.user.telegram_id } });
      Object.assign(State.chat, { story_enabled: 1 });
      toast('🎉 استوری فعال شد!', 'success');
    } else if (kind === 'transfer') {
      closeSheet();
      const id = await promptSheet({ title: 'انتقال مالکیت', sub: 'آیدی تلگرام کاربر جدید را وارد کن', placeholder: '123456789', confirmText: 'انتقال' });
      if (!id) return;
      const ok = await confirmSheet('مطمئنی؟', `مالکیت به ${id} منتقل می‌شود و شما دسترسی مدیریت را از دست می‌دهید.`, 'انتقال', true);
      if (!ok) return;
      await api(`/api/chats/${c.id}/transfer`, { method: 'POST', body: { ownerId: State.user.telegram_id, newOwnerId: id } });
      toast('مالکیت منتقل شد', 'success'); loadChats(true);
    } else if (kind === 'delete') {
      closeSheet();
      const ok = await confirmSheet(`حذف ${chatTypeLabel(c)}؟`, 'همه پیام‌ها پاک می‌شود. قابل بازگشت نیست.', 'حذف', true);
      if (!ok) return;
      await api(`/api/chats/${c.id}`, { method: 'DELETE', body: { ownerId: State.user.telegram_id } });
      State.chat = null;
      showScreen('mainApp'); loadChats();
      toast('حذف شد', 'success');
    }
  } catch (e) { toast(e.message, 'error', 4000); }
}

function openStoryComposer() {
  openSheet(`
    <h3>📸 استوری چنل</h3>
    <p class="sheet-sub">عکس یا ویدیو (حداکثر ۱۰ ثانیه) — بعد از ۲۴ ساعت پاک می‌شود</p>
    <input type="file" id="storyFile" accept="image/*,video/*" style="display:none">
    <button class="btn btn-primary full" id="storyPick">انتخاب فایل</button>
    <div id="storyPreview" style="margin-top:12px"></div>
    <div class="sheet-actions"><button class="btn btn-soft" data-close-sheet>لغو</button></div>
  `, () => {
    $('#storyPick').addEventListener('click', () => $('#storyFile').click());
    $('#storyFile').addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const isVideo = f.type.startsWith('video');
        let media;
        if (isVideo) {
          if (f.size > 6 * 1024 * 1024) return toast('ویدیو حداکثر ۶ مگابایت', 'error');
          media = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
        } else {
          media = await compressImage(f, 900, 0.72);
        }
        $('#storyPreview').innerHTML = isVideo
          ? `<video src="${media}" controls playsinline style="width:100%;border-radius:14px"></video>`
          : `<img src="${media}" style="width:100%;border-radius:14px">`;
        const btn = document.createElement('button');
        btn.className = 'btn btn-primary full';
        btn.style.marginTop = '10px';
        btn.textContent = 'انتشار استوری';
        btn.onclick = async () => {
          busy(btn, true, 'در حال انتشار…');
          try {
            await api('/api/stories', { method: 'POST', body: { channelId: State.chat.id, ownerId: State.user.telegram_id, media, mediaType: isVideo ? 'video' : 'image' } });
            closeSheet(); toast('استوری منتشر شد ✓', 'success');
          } catch (err) { toast(err.message, 'error'); busy(btn, false); }
        };
        $('#storyPreview').appendChild(btn);
      } catch (err) { toast(err.message, 'error'); }
    });
  });
}

/* ══════════════════════════════════════════
   SHOP
   ══════════════════════════════════════════ */
async function openShop(filterType) {
  openSheet(`<h3>🛍️ فروشگاه</h3><p class="sheet-sub">در حال بارگذاری…</p><div style="display:grid;place-items:center;padding:30px"><span class="spinner"></span></div>`);
  try {
    const items = await api('/api/shop/items');
    const wallet = (await api('/api/admin/stats').catch(() => null))?.settings?.ton_wallet
      || window.TON_WALLET || '';
    const list = filterType ? items.filter(i => i.type === filterType) : items;

    openSheet(`
      <h3>🛍️ فروشگاه</h3>
      <p class="sheet-sub">پرداخت با TON</p>
      ${wallet ? `<div class="card" style="margin:0 0 14px;background:var(--surface-2);box-shadow:none">
        <div class="small muted">ولت TON برای واریز</div>
        <div class="code-row" style="margin:6px 0 0"><code style="font-size:12px">${esc(wallet)}</code>
        <button class="mini-btn" id="copyWallet">کپی</button></div>
      </div>` : ''}
      ${list.length ? list.map(i => `
        <div class="row-item">
          <div class="emo">${esc(i.emoji || '🎁')}</div>
          <div class="info"><b>${esc(i.name)}</b><small>${esc(i.description || '')}</small></div>
          <div style="display:flex;flex-direction:column;align-items:flex-end;gap:6px">
            <span class="price-tag">${esc(faNum(i.price_ton))} TON</span>
            <button class="mini-btn primary" data-buy="${i.id}">خرید</button>
          </div>
        </div>`).join('') : '<p class="muted small">آیتمی موجود نیست</p>'}
      <div class="sheet-actions"><button class="btn btn-soft" data-close-sheet>بستن</button></div>
    `, (root) => {
      $('#copyWallet')?.addEventListener('click', () => { navigator.clipboard.writeText(wallet); toast('کپی شد', 'success', 1500); });
      qsa('[data-buy]', root).forEach(b => b.addEventListener('click', () => {
        const item = items.find(i => i.id === Number(b.dataset.buy));
        openBuyItem(item);
      }));
    });
  } catch (e) {
    openSheet(`<h3>فروشگاه</h3><p class="inline-error">${esc(e.message)}</p><div class="sheet-actions"><button class="btn btn-soft" data-close-sheet>بستن</button></div>`);
  }
}

function openBuyItem(item) {
  openSheet(`
    <h3>${esc(item.emoji || '🎁')} ${esc(item.name)}</h3>
    <p class="sheet-sub">${esc(faNum(item.price_ton))} TON</p>
    <div class="field"><label>آیدی گیرنده <span class="muted">(خالی = برای خودم)</span></label>
      <div class="input-wrap"><input id="buyTarget" placeholder="آیدی تلگرام" dir="ltr" style="text-align:right"></div></div>
    <div class="field"><label>TX Hash تراکنش</label>
      <div class="input-wrap"><input id="buyTx" placeholder="هش تراکنش TON" dir="ltr" style="text-align:right"></div></div>
    <label class="row-item" style="border:0;padding:8px 0">
      <input type="checkbox" id="buyAnon" style="width:20px;height:20px;accent-color:var(--blue)">
      <span style="flex:1;font-size:14px">خرید ناشناس</span>
    </label>
    <div class="sheet-actions">
      <button class="btn btn-soft" data-close-sheet>لغو</button>
      <button class="btn btn-primary" id="buyConfirm">تأیید خرید</button>
    </div>
  `, (root) => {
    const btn = $('#buyConfirm');
    btn.addEventListener('click', async () => {
      const targetId = $('#buyTarget').value.trim() || State.user.telegram_id;
      const txHash = $('#buyTx').value.trim();
      const isAnonymous = $('#buyAnon').checked;
      busy(btn, true, 'در حال ثبت…');
      try {
        await api('/api/shop/buy', { method: 'POST', body: { userId: State.user.telegram_id, itemId: item.id, targetId, isAnonymous, txHash } });
        closeSheet();
        toast('خرید ثبت شد ✓ منتظر تأیید ادمین', 'success', 3600);
        await refreshUser();
        await loadGifts();
      } catch (e) { toast(e.message, 'error'); busy(btn, false); }
    });
  });
}

/* ══════════════════════════════════════════
   ADMIN PANEL (Topjjj)
   ══════════════════════════════════════════ */
async function openAdminGate(code) {
  try {
    await api('/api/admin/verify', { method: 'POST', body: { code, userId: State.user.telegram_id } });
    State.isAdmin = true;
    toast('🔐 پنل مدیریت فعال شد', 'success');
    openAdminPanel();
  } catch (e) {
    toast(e.message || 'کد نادرست است', 'error');
  }
}

async function openAdminPanel() {
  openSheet(`<h3>🔐 پنل مدیریت</h3><div style="display:grid;place-items:center;padding:34px"><span class="spinner"></span></div>`);
  try {
    const [stats, users, chats, tickets, orders, shop] = await Promise.all([
      api('/api/admin/stats'),
      api('/api/admin/users'),
      api('/api/admin/chats'),
      api('/api/admin/tickets'),
      api('/api/admin/orders'),
      api('/api/admin/shop')
    ]);

    const s = stats.settings || {};
    openSheet(`
      <h3>🔐 پنل مدیریت</h3>
      <p class="sheet-sub">دسترسی مخفی — فقط شما</p>

      <div class="admin-stats">
        <div class="admin-stat"><b>${faNum(stats.totalUsers)}</b><span>ثبت‌نام</span></div>
        <div class="admin-stat"><b>${faNum(stats.blueTickOrders)}</b><span>تیک آبی</span></div>
        <div class="admin-stat"><b>${faNum(stats.totalGroups)}</b><span>گروه</span></div>
        <div class="admin-stat"><b>${faNum(stats.totalChannels)}</b><span>چنل</span></div>
        <div class="admin-stat"><b>${faNum(stats.openTickets)}</b><span>تیکت باز</span></div>
        <div class="admin-stat"><b>${faNum(stats.totalMessages)}</b><span>پیام</span></div>
      </div>

      <div class="admin-h">⚙️ تنظیمات</div>
      <div class="row-item"><div class="info"><b>ثبت‌نام</b><small>${s.registration_open === '1' ? 'باز است' : 'بسته است'}</small></div>
        <button class="mini-btn ${s.registration_open === '1' ? 'danger' : 'primary'}" data-ad="toggle-reg">${s.registration_open === '1' ? 'بستن' : 'باز کردن'}</button></div>
      <div class="row-item"><div class="info"><b>ولت TON</b><small style="direction:ltr;text-align:left">${esc(s.ton_wallet || 'تنظیم نشده')}</small></div>
        <button class="mini-btn" data-ad="wallet">ویرایش</button></div>
      <div class="row-item"><div class="info"><b>اکسپلور</b><small>${s.explore_enabled === '1' ? 'فعال' : 'غیرفعال'}</small></div>
        <button class="mini-btn ${s.explore_enabled === '1' ? 'warn' : 'primary'}" data-ad="toggle-explore">${s.explore_enabled === '1' ? 'غیرفعال' : 'فعال'}</button></div>

      <div class="admin-h">📢 کانال رسمی</div>
      <div class="field"><textarea id="adPost" placeholder="متن پست…"></textarea></div>
      <button class="btn btn-primary btn-sm full" data-ad="post-channel">ارسال به کانال رسمی</button>

      <div class="admin-h">🎫 تیکت‌ها (${faNum(tickets.filter(t => t.status === 'open').length)} باز)</div>
      ${tickets.length ? tickets.slice(0, 8).map(t => `
        <div class="row-item"><div class="info"><b>${esc(ticketType(t.type))} • ${esc(t.user_id)}</b><small>${esc(t.message)}</small>
          ${t.admin_reply ? `<small style="color:var(--green)">پاسخ: ${esc(t.admin_reply)}</small>` : ''}</div>
          <button class="mini-btn primary" data-ticket="${t.id}">پاسخ</button></div>`).join('') : '<p class="muted small">تیکتی نیست</p>'}

      <div class="admin-h">👥 کاربران</div>
      ${users.slice(0, 12).map(u => `
        <div class="row-item"><div class="info"><b>${esc(u.name)}${u.is_verified ? ' ✅' : ''}${u.is_suspended ? ' 🚫' : ''}</b>
          <small style="direction:ltr;text-align:left">@${esc(u.telegram_id)} • ${esc(u.referral_code)}</small>
          <div class="chip-row">
            <button class="mini-btn ${u.is_suspended ? 'primary' : 'danger'}" data-us="${u.telegram_id}:${u.is_suspended ? 'unsuspend' : 'suspend'}">${u.is_suspended ? 'رفع تعلیق' : 'تعلیق'}</button>
            <button class="mini-btn" data-ut="${u.telegram_id}:${u.is_verified ? 'remove' : 'give'}">${u.is_verified ? 'حذف تیک' : 'تیک آبی'}</button>
          </div></div></div>`).join('')}

      <div class="admin-h">💬 گروه‌ها و چنل‌ها</div>
      ${chats.slice(0, 12).map(c => `
        <div class="row-item"><div class="info"><b>${esc(c.title)}</b><small>${chatTypeLabel(c)} • مالک: ${esc(c.owner_id)} • دعوت: ${faNum(c.referral_count)}</small>
          <div class="chip-row">
            <button class="mini-btn ${c.is_closed ? 'primary' : 'warn'}" data-ac="${c.id}:${c.is_closed ? 'open' : 'close'}">${c.is_closed ? 'باز کردن' : 'بستن'}</button>
            <button class="mini-btn" data-aw="${c.id}">اخطار</button>
            <button class="mini-btn danger" data-adel="${c.id}">حذف</button>
          </div></div></div>`).join('')}

      <div class="admin-h">🛍️ فروشگاه</div>
      ${shop.map(i => `
        <div class="row-item"><div class="emo">${esc(i.emoji || '🎁')}</div>
          <div class="info"><b>${esc(i.name)}</b><small>${esc(faNum(i.price_ton))} TON • ${i.is_available ? 'موجود' : 'ناموجود'}</small>
            <div class="chip-row">
              <button class="mini-btn" data-price="${i.id}:${i.price_ton}">قیمت</button>
              <button class="mini-btn ${i.is_available ? 'warn' : 'primary'}" data-avail="${i.id}:${i.is_available ? 0 : 1}">${i.is_available ? 'ناموجود کن' : 'موجود کن'}</button>
            </div></div></div>`).join('')}

      <div class="admin-h">🧾 سفارش‌ها</div>
      ${orders.length ? orders.slice(0, 10).map(o => `
        <div class="row-item"><div class="info"><b>${esc(o.item_name || 'سفارش')}</b>
          <small>${esc(o.user_id)} → ${esc(o.target_id)} • ${orderStatus(o.status)}</small></div>
          ${o.status === 'pending' ? `<button class="mini-btn primary" data-approve="${o.id}">تأیید</button>` : ''}</div>`).join('') : '<p class="muted small">سفارشی نیست</p>'}

      <div class="sheet-actions"><button class="btn btn-soft" data-close-sheet>بستن</button></div>
    `, (root) => bindAdmin(root, { stats, users, chats, shop }));
  } catch (e) {
    openSheet(`<h3>پنل مدیریت</h3><p class="inline-error">${esc(e.message)}</p><div class="sheet-actions"><button class="btn btn-soft" data-close-sheet>بستن</button></div>`);
  }
}

function ticketType(t) {
  return ({ unblock: 'رفع مسدودی', report: 'گزارش', contact: 'ارتباط' })[t] || t;
}
function orderStatus(s) {
  return ({ pending: 'در انتظار', approved: 'تأیید شد', rejected: 'رد شد' })[s] || s;
}

function bindAdmin(root, ctx) {
  const refresh = () => openAdminPanel();
  const setSetting = async (key, value) => api('/api/admin/settings', { method: 'POST', body: { key, value } });

  qsa('[data-ad]', root).forEach(btn => btn.addEventListener('click', async () => {
    const act = btn.dataset.ad;
    try {
      if (act === 'toggle-reg') { await setSetting('registration_open', ctx.stats.settings.registration_open === '1' ? '0' : '1'); refresh(); }
      else if (act === 'toggle-explore') { await setSetting('explore_enabled', ctx.stats.settings.explore_enabled === '1' ? '0' : '1'); refresh(); }
      else if (act === 'wallet') {
        const v = await promptSheet({ title: 'ولت TON', value: ctx.stats.settings.ton_wallet || '', placeholder: 'UQ…', confirmText: 'ذخیره' });
        if (v !== null) { await setSetting('ton_wallet', v); refresh(); }
      } else if (act === 'post-channel') {
        const text = $('#adPost').value.trim();
        if (!text) return toast('متن خالی است', 'error');
        busy(btn, true, 'ارسال…');
        await api('/api/admin/channel/post', { method: 'POST', body: { text } });
        toast('پست شد ✓', 'success'); refresh();
      }
    } catch (e) { toast(e.message, 'error'); busy(btn, false); }
  }));

  qsa('[data-us]', root).forEach(b => b.addEventListener('click', async () => {
    const [id, kind] = b.dataset.us.split(':');
    try { await api(`/api/admin/user/${kind}`, { method: 'POST', body: { telegramId: id } }); refresh(); } catch (e) { toast(e.message, 'error'); }
  }));
  qsa('[data-ut]', root).forEach(b => b.addEventListener('click', async () => {
    const [id, kind] = b.dataset.ut.split(':');
    try { await api(`/api/admin/user/${kind === 'give' ? 'give-tick' : 'remove-tick'}`, { method: 'POST', body: { telegramId: id } }); refresh(); } catch (e) { toast(e.message, 'error'); }
  }));
  qsa('[data-ac]', root).forEach(b => b.addEventListener('click', async () => {
    const [id, kind] = b.dataset.ac.split(':');
    try { await api(`/api/admin/chat/${kind}`, { method: 'POST', body: { chatId: Number(id) } }); refresh(); } catch (e) { toast(e.message, 'error'); }
  }));
  qsa('[data-aw]', root).forEach(b => b.addEventListener('click', async () => {
    const msg = await promptSheet({ title: 'اخطار به گروه', multiline: true, placeholder: 'متن اخطار', confirmText: 'ارسال' });
    if (!msg) return;
    try { await api('/api/admin/chat/warn', { method: 'POST', body: { chatId: Number(b.dataset.aw), message: msg } }); toast('اخطار ارسال شد', 'success'); } catch (e) { toast(e.message, 'error'); }
  }));
  qsa('[data-adel]', root).forEach(b => b.addEventListener('click', async () => {
    const ok = await confirmSheet('حذف گروه/چنل؟', 'غیرقابل بازگشت', 'حذف', true);
    if (!ok) return;
    try { await api('/api/admin/chat/delete', { method: 'POST', body: { chatId: Number(b.dataset.adel) } }); refresh(); } catch (e) { toast(e.message, 'error'); }
  }));
  qsa('[data-ticket]', root).forEach(b => b.addEventListener('click', async () => {
    const reply = await promptSheet({ title: 'پاسخ به تیکت', multiline: true, placeholder: 'پاسخ شما…', confirmText: 'ارسال' });
    if (!reply) return;
    try { await api('/api/admin/ticket/reply', { method: 'POST', body: { ticketId: Number(b.dataset.ticket), reply } }); toast('پاسخ ارسال شد', 'success'); refresh(); } catch (e) { toast(e.message, 'error'); }
  }));
  qsa('[data-price]', root).forEach(b => b.addEventListener('click', async () => {
    const [id, cur] = b.dataset.price.split(':');
    const v = await promptSheet({ title: 'قیمت جدید (TON)', value: cur, type: 'number', confirmText: 'ذخیره' });
    if (v === null) return;
    try { await api(`/api/admin/shop/${id}`, { method: 'PUT', body: { priceTon: parseFloat(v) } }); refresh(); } catch (e) { toast(e.message, 'error'); }
  }));
  qsa('[data-avail]', root).forEach(b => b.addEventListener('click', async () => {
    const [id, val] = b.dataset.avail.split(':');
    try { await api(`/api/admin/shop/${id}`, { method: 'PUT', body: { isAvailable: val === '1' } }); refresh(); } catch (e) { toast(e.message, 'error'); }
  }));
  qsa('[data-approve]', root).forEach(b => b.addEventListener('click', async () => {
    try { await api('/api/admin/order/approve', { method: 'POST', body: { orderId: Number(b.dataset.approve) } }); toast('تأیید شد', 'success'); refresh(); } catch (e) { toast(e.message, 'error'); }
  }));
}

/* ══════════════════════════════════════════
   SEARCH
   ══════════════════════════════════════════ */
let searchTimer = null;
function initSearch() {
  $('searchBtn').addEventListener('click', () => {
    $('searchPanel').classList.remove('hidden');
    setTimeout(() => $('searchInput').focus(), 80);
  });
  $('closeSearch').addEventListener('click', () => {
    $('searchPanel').classList.add('hidden');
    $('searchInput').value = '';
    $('searchResults').innerHTML = '';
  });
  $('searchInput').addEventListener('input', (e) => {
    const q = e.target.value.trim();
    clearTimeout(searchTimer);
    if (!q) { $('searchResults').innerHTML = ''; return; }
    searchTimer = setTimeout(() => runSearch(q), 320);
  });
}

async function runSearch(q) {
  const box = $('searchResults');
  box.innerHTML = `<div style="display:grid;place-items:center;padding:26px"><span class="spinner"></span></div>`;
  try {
    const data = await api(`/api/users/search?q=${encodeURIComponent(q)}`);
    let html = '';
    if (data?.users?.length) {
      html += `<div class="search-group-label">کاربران</div>`;
      html += data.users.map(u => `
        <div class="search-item" data-user="${esc(u.telegram_id)}">
          <div class="ava" style="background:${gradientFor(u.name)}">${u.photo ? `<img src="${esc(u.photo)}" alt="">` : esc(initials(u.name))}</div>
          <div><strong>${esc(u.name)}${u.is_verified ? ' ✅' : ''}</strong><small>@${esc(u.telegram_id)}</small></div>
        </div>`).join('');
    }
    if (data?.groups?.length) {
      html += `<div class="search-group-label">گروه‌ها و چنل‌ها</div>`;
      html += data.groups.map(g => `
        <div class="search-item" data-chat="${g.id}">
          <div class="ava" style="background:${gradientFor(g.title)}">${g.photo ? `<img src="${esc(g.photo)}" alt="">` : esc(initials(g.title))}</div>
          <div><strong>${esc(g.title)}</strong><small>${g.link ? '@' + esc(g.link) : chatTypeLabel(g)}</small></div>
        </div>`).join('');
    }
    box.innerHTML = html || `<div class="empty-state" style="padding-top:40px"><h2>نتیجه‌ای نیست</h2><p>نام یا لینک دیگری را امتحان کن</p></div>`;

    qsa('[data-user]', box).forEach(el => el.addEventListener('click', () => {
      const u = data.users.find(x => String(x.telegram_id) === el.dataset.user);
      if (u) openUserProfile(u);
    }));
    qsa('[data-chat]', box).forEach(el => el.addEventListener('click', async () => {
      const id = Number(el.dataset.chat);
      try {
        await api(`/api/chats/${id}/join`, { method: 'POST', body: { userId: State.user.telegram_id } });
        $('closeSearch').click();
        await loadChats(true);
        openChat(id);
      } catch (e) { toast(e.message, 'error'); }
    }));
  } catch (e) {
    box.innerHTML = `<p class="inline-error" style="margin:14px">${esc(e.message)}</p>`;
  }
}

function openUserProfile(u) {
  openSheet(`
    <h3>${esc(u.name)} ${u.is_verified ? '✅' : ''}</h3>
    <p class="sheet-sub" style="direction:ltr;text-align:right">@${esc(u.telegram_id)}</p>
    <p class="small">${esc(u.bio || 'بدون بیوگرافی')}</p>
    <div class="sheet-actions">
      <button class="btn btn-soft" id="upGift">🎁 هدیه</button>
      <button class="btn btn-primary" id="upBuy">✅ خرید برای این کاربر</button>
    </div>
  `, () => {
    $('#upGift').addEventListener('click', () => { closeSheet(); openShop('gift'); });
    $('#upBuy').addEventListener('click', () => { closeSheet(); openShop('blue_tick'); });
  });
}

/* ══════════════════════════════════════════
   EVENTS
   ══════════════════════════════════════════ */
function initEvents() {
  qsa('.tab').forEach(t => t.addEventListener('click', () => showPage(t.dataset.page)));
  $('headerUser').addEventListener('click', () => showPage('account'));
  $('newGroupBtn').addEventListener('click', () => openCreateChat('group'));

  // chat view
  $('backBtn').addEventListener('click', () => {
    State.chat = null;
    State.messages = [];
    showScreen('mainApp');
    loadChats(true);
  });
  $('chatMenuBtn').addEventListener('click', openChatMenu);
  $('sheetOverlay').addEventListener('click', (e) => { if (e.target === $('sheetOverlay')) closeSheet(); });

  // composer
  const input = $('messageInput');
  input.addEventListener('input', () => { autoGrow(input); updateSendState(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  });
  $('sendBtn').addEventListener('click', sendMessage);

  $('attachBtn').addEventListener('click', () => $('chatPhotoInput').click());
  $('chatPhotoInput').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f || !State.chat) return;
    if (State.uploading) return toast('یک عکس در حال ارسال است', 'info', 1500);
    State.uploading = true;
    toast('در حال ارسال عکس…', 'info', 1400);
    try {
      const photo = await compressImage(f, 900, 0.6);
      const data = await api('/api/messages', {
        method: 'POST',
        body: { chatId: State.chat.id, senderId: State.user.telegram_id, senderName: State.user.name, photo, type: 'photo' }
      });
      if (data?.message) appendMessage(data.message);
    } catch (err) { toast(err.message, 'error'); }
    finally { State.uploading = false; }
  });

  $('pollBtn').addEventListener('click', openPollComposer);

  // referral
  $('copyReferral').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(State.user.referral_code);
      toast('کد دعوت کپی شد ✓', 'success', 1600);
    } catch { toast('کپی نشد', 'error'); }
  });
  $('shareReferral').addEventListener('click', async () => {
    const link = `https://t.me/MessengerMiniibot?start=${State.user.referral_code}`;
    if (navigator.share) {
      try { await navigator.share({ title: 'پیام‌رسان', text: 'بیا تو پیام‌رسان! 🚀', url: link }); return; } catch { }
    }
    try { await navigator.clipboard.writeText(link); toast('لینک دعوت کپی شد ✓', 'success'); } catch { toast(link, 'info', 4000); }
  });

  // backgrounds
  qsa('.bg-swatch').forEach(b => b.addEventListener('click', async () => {
    const bg = b.dataset.bg;
    applyChatBg(bg);
    qsa('.bg-swatch').forEach(x => x.classList.toggle('active', x === b));
    State.user.chat_bg = bg;
    try {
      await api(`/api/user/${encodeURIComponent(State.user.telegram_id)}/profile`, { method: 'PUT', body: { chatBg: bg } });
      toast('پس‌زمینه تغییر کرد', 'success', 1500);
    } catch (e) { toast(e.message, 'error'); }
  }));

  bindActs(document);

  // keyboard: در تلگرام وقتی کیبورد باز می‌شود، composer بالا بیاید
  if (window.visualViewport) {
    const vv = window.visualViewport;
    const fix = () => {
      const offset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      $('composer').style.transform = offset > 60 ? `translateY(-${offset}px)` : '';
      if (offset > 60 && $('chatView').classList.contains('active')) scrollToBottom(false);
    };
    vv.addEventListener('resize', fix);
    vv.addEventListener('scroll', fix);
  }
}

function openPollComposer() {
  openSheet(`
    <h3>📊 نظرسنجی</h3>
    <p class="sheet-sub">سوال و گزینه‌ها را وارد کن</p>
    <div class="field"><label>سوال</label><div class="input-wrap"><input id="plQ" placeholder="سوال نظرسنجی"></div></div>
    <div class="field"><label>گزینه ۱</label><div class="input-wrap"><input id="pl1" placeholder="گزینه اول"></div></div>
    <div class="field"><label>گزینه ۲</label><div class="input-wrap"><input id="pl2" placeholder="گزینه دوم"></div></div>
    <div class="field"><label>گزینه ۳ <span class="muted">(اختیاری)</span></label><div class="input-wrap"><input id="pl3" placeholder="گزینه سوم"></div></div>
    <label class="row-item" style="border:0;padding:8px 0">
      <input type="checkbox" id="plAnon" checked style="width:20px;height:20px;accent-color:var(--blue)">
      <span style="flex:1;font-size:14px">ناشناس</span>
    </label>
    <div class="sheet-actions">
      <button class="btn btn-soft" data-close-sheet>لغو</button>
      <button class="btn btn-primary" id="plCreate">ساخت نظرسنجی</button>
    </div>
  `, (root) => {
    const btn = $('#plCreate');
    btn.addEventListener('click', async () => {
      const q = $('#plQ').value.trim();
      const opts = [$('#pl1').value.trim(), $('#pl2').value.trim(), $('#pl3').value.trim()].filter(Boolean);
      if (!q) return toast('سوال را وارد کن', 'error');
      if (opts.length < 2) return toast('حداقل ۲ گزینه لازم است', 'error');
      busy(btn, true, 'ارسال…');
      try {
        const d = await api('/api/messages', {
          method: 'POST',
          body: {
            chatId: State.chat.id, senderId: State.user.telegram_id, senderName: State.user.name,
            type: 'poll', pollQuestion: q, pollOptions: opts, pollAnonymous: $('#plAnon').checked
          }
        });
        closeSheet();
        if (d?.message) appendMessage(d.message);
      } catch (e) { toast(e.message, 'error'); busy(btn, false); }
    });
  });
}

/* ─────────── go ─────────── */
document.addEventListener('DOMContentLoaded', () => {
  initEvents();
  initSearch();
  boot();
});
