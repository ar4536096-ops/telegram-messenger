const { JSDOM } = require('jsdom');
const fs = require('fs');

const html = fs.readFileSync('public/index.html', 'utf8')
  .replace(/<script src="https:\/\/telegram\.org[^>]*><\/script>/, '')
  .replace(/<script src="https:\/\/cdn\.socket\.io[^>]*><\/script>/, '');

const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'https://example.com/' });
const { window } = dom;
const errors = [];
window.addEventListener('error', e => errors.push('window.error: ' + e.message));
window.console.error = (...a) => errors.push('console.error: ' + a.join(' '));

// stubs
window.io = () => ({ on(){}, emit(){}, connected:true });
window.Telegram = { WebApp: { ready(){}, expand(){}, initDataUnsafe:{ user:{ id: 55501, first_name:'علی' } }, setHeaderColor(){}, setBackgroundColor(){} } };

const now = new Date().toISOString().replace('T',' ').slice(0,19);
const user = { id:1, telegram_id:'55501', name:'علی', photo:'', bio:'', referral_code:'ABC123', is_verified:0, is_golden:0, is_admin:0, chat_bg:'default', is_suspended:0 };
const chats = [
  { id:1, type:'support', title:'پشتیبانی', owner_id:'admin', description:'', photo:'', created_at:now, last_time:now, last_message:'سلام' },
  { id:2, type:'premium', title:'پریمیوم', owner_id:'admin', description:'', photo:'', created_at:now, last_time:null, last_message:null },
  { id:3, type:'channel', title:'کانال رسمی', owner_id:'admin', description:'', photo:'', created_at:now, last_time:now, last_message:'پست' },
  { id:9, type:'group', title:'گروه تست', owner_id:'55501', description:'', photo:'', created_at:now, last_time:now, last_message:'خوبی؟' }
];
const messages = [
  { id:10, __proto__:null, chat_id:9, sender_id:'55501', sender_name:'علی', text:'سلام', photo:'', type:'text', reactions:'{}', poll_options:'[]', poll_votes:'{}', created_at:now, is_edited:0 },
  { id:11, chat_id:9, sender_id:'777', sender_name:'رضا', text:'', photo:'', type:'poll', poll_question:'کدوم؟', poll_options:'["آره","نه"]', poll_votes:'{"777":0}', reactions:'{"❤️":["777"]}', created_at:now, is_edited:0 }
];

const routes = {
  '/api/health': { status:'ok' },
  '/api/user/55501': { user, gifts:[{ gift_name:'سیبیل و سیگار برگ', emoji:'🚬', is_anonymous:0 }] },
  '/api/chats/55501': chats,
  '/api/chats/detail/9': { chat: chats[3], members:[] },
  '/api/messages/9': messages,
  '/api/users/search': { users:[user], groups:[chats[3]] },
  '/api/shop/items': [{ id:1, name:'تیک آبی', price_ton:0.1, type:'blue_tick', emoji:'✅', is_available:1, description:'x' }],
  '/api/admin/stats': { totalUsers:1, blueTickOrders:0, totalGroups:1, totalChannels:1, openTickets:0, totalMessages:2, settings:{ registration_open:'1', explore_enabled:'0', ton_wallet:'UQ_test', blue_tick_price:'0.1' } },
  '/api/admin/users': [user], '/api/admin/chats': chats, '/api/admin/tickets': [], '/api/admin/orders': [], '/api/admin/shop': []
};

window.fetch = async (url, opts) => {
  const u = String(url);
  const path = u.replace(/^https?:\/\/[^/]+/, '');
  const clean = path.split('?')[0];
  let body = routes[clean];
  if (!body) {
    if (clean === '/api/auth/register') body = { user, isNew:true };
    else if (clean === '/api/messages' && opts?.method === 'POST') {
      const b = JSON.parse(opts.body || '{}');
      body = { message: { id: 99, chat_id: b.chatId, sender_id: b.senderId, sender_name: b.senderName, text: b.text||'', photo:b.photo||'', type: b.type||'text', reactions:'{}', poll_options: JSON.stringify(b.pollOptions||[]), poll_votes:'{}', created_at: now, is_edited:0 } };
    }
    else if (clean === '/api/admin/verify') body = { success:true };
    else body = { ok:true, success:true };
  }
  // allow POSTs
  const ok = true;
  return { ok, status: 200, text: async () => JSON.stringify(body), json: async () => body };
};
window.AbortController = window.AbortController || class { constructor(){this.signal={}} abort(){} };

// run scripts
const cfg = fs.readFileSync('public/config.js','utf8');
const app = fs.readFileSync('public/app.js','utf8');
window.eval(cfg);
window.eval(app);

const wait = ms => new Promise(r=>setTimeout(r,ms));

(async () => {
  await wait(300);
  const doc = window.document;
  const active = doc.querySelector('.screen.active')?.id;
  console.log('1) first screen:', active);

  // simulate onboarding (no saved uid)
  if (active === 'onboarding') {
    doc.getElementById('telegramIdInput').value = '55501';
    doc.getElementById('nameInput').value = 'علی';
    doc.getElementById('registerBtn').click();
    await wait(400);
  }
  console.log('2) after register screen:', doc.querySelector('.screen.active')?.id);
  console.log('3) chat list rows:', doc.querySelectorAll('.chat-item').length);
  console.log('4) profile name:', doc.getElementById('profileName').textContent);
  console.log('5) referral code:', doc.getElementById('myReferralCode').textContent);
  console.log('6) gifts:', doc.querySelectorAll('.gift-chip').length);

  // open group chat
  const groupRow = [...doc.querySelectorAll('.chat-item')].find(el => el.textContent.includes('گروه تست'));
  groupRow?.click();
  await wait(400);
  console.log('7) screen:', doc.querySelector('.screen.active')?.id);
  console.log('DBG chatMessages:', doc.getElementById('chatMessages').innerHTML.slice(0,180));
  console.log('8) messages rendered:', doc.querySelectorAll('.message').length, '| date seps:', doc.querySelectorAll('.date-sep').length);
  console.log('9) poll options:', doc.querySelectorAll('.poll-opt').length);

  // send message
  const inp = doc.getElementById('messageInput');
  inp.value = 'پیام تست';
  inp.dispatchEvent(new window.Event('input'));
  console.log('10) send enabled:', !doc.getElementById('sendBtn').disabled);
  doc.getElementById('sendBtn').click();
  await wait(350);
  console.log('11) messages after send:', doc.querySelectorAll('.message').length);

  // message action sheet
  doc.querySelector('.message .msg-bubble')?.click();
  await wait(250);
  console.log('11b) msg sheet menu items:', doc.querySelectorAll('#sheetContent .menu-item').length);
  doc.querySelector('[data-close-sheet]')?.click();

  // admin gate via support chat
  const supportRow = [...doc.querySelectorAll('.chat-item')].find(el => el.textContent.includes('پشتیبانی'));
  doc.getElementById('backBtn').click();
  await wait(200);
  supportRow?.click();
  await wait(300);
  const mi = doc.getElementById('messageInput');
  mi.value = 'Topjjj';
  mi.dispatchEvent(new window.Event('input'));
  doc.getElementById('sendBtn').click();
  await wait(700);
  console.log('11c) admin sheet title:', doc.querySelector('#sheetContent h3')?.textContent, '| stats:', doc.querySelectorAll('.admin-stat').length);
  doc.querySelector('[data-close-sheet]')?.click();
  doc.getElementById('backBtn').click();
  await wait(150);

  // pages
  doc.querySelector('.tab[data-page="settings"]').click();
  console.log('12) settings active:', doc.getElementById('page-settings').classList.contains('active'));
  doc.querySelector('.tab[data-page="explore"]').click();
  console.log('13) explore text:', doc.querySelector('#page-explore h2')?.textContent);
  doc.querySelector('.tab[data-page="account"]').click();

  // shop sheet
  doc.querySelector('[data-act="shop"]').click();
  await wait(400);
  console.log('14) sheet open:', doc.getElementById('sheetOverlay').classList.contains('open'), '| rows:', doc.querySelectorAll('#sheetContent .row-item').length);

  console.log('\nERRORS:', errors.length ? errors : 'none');
})();
