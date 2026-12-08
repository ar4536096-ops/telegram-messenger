require('dotenv').config();
const { Telegraf } = require('telegraf');

const BOT_TOKEN = process.env.BOT_TOKEN;
if (!BOT_TOKEN) {
  console.error('❌ BOT_TOKEN not set in .env');
  process.exit(1);
}

const MINI_APP_URL = process.env.MINI_APP_URL || 'https://ar4536096-ops.github.io/telegram-messenger/';

const bot = new Telegraf(BOT_TOKEN, { handlerTimeout: 30000 });

const openApp = (url = MINI_APP_URL) => ({
  inline_keyboard: [[{ text: '📱 باز کردن پیام‌رسان', web_app: { url } }]]
});

// /start با پشتیبانی از کد دعوت (deep link: /start REFCODE)
bot.start(async (ctx) => {
  const payload = (ctx.message.text.split(' ')[1] || '').trim();
  let url = MINI_APP_URL;
  if (payload) {
    url += (url.includes('?') ? '&' : '?') + 'ref=' + encodeURIComponent(payload);
  }

  let text = `👋 سلام ${ctx.from.first_name}!\n\nبه پیام‌رسان حرفه‌ای خوش آمدید 🚀\n\n`;
  text += `✨ چت خصوصی، گروه، چنل\n🎁 فروشگاه گیفت و تیک آبی\n📸 استوری چنل\n\n`;
  if (payload) text += `🎁 کد دعوت شما: ${payload}\n\n`;
  text += `برای شروع دکمه زیر را بزنید:`;

  try {
    await ctx.reply(text, { reply_markup: openApp(url) });
  } catch (e) {
    console.error('start reply failed:', e.message);
  }
});

bot.command('help', async (ctx) => {
  await ctx.reply(
    `📋 راهنما\n\n` +
    `/start — شروع و باز کردن پیام‌رسان\n` +
    `/help — همین راهنما\n\n` +
    `📱 برای ورود به اپ، دکمه «باز کردن پیام‌رسان» را بزنید یا از منوی پایین چت استفاده کنید.\n` +
    `🆘 پشتیبانی: داخل اپ → بخش پیام‌ها → «پشتیبانی»`,
    { reply_markup: openApp() }
  ).catch(() => {});
});

bot.command('app', async (ctx) => {
  await ctx.reply('📱 پیام‌رسان:', { reply_markup: openApp() }).catch(() => {});
});

// پیام‌های متنی معمولی
bot.on('message', async (ctx) => {
  try {
    const text = ctx.message.text || '';
    if (!text) return;
    if (text.startsWith('/')) return; // دستور ناشناخته
    await ctx.reply(
      'برای استفاده از پیام‌رسان دکمه زیر را بزنید 👇',
      { reply_markup: openApp() }
    );
  } catch (e) {
    console.error('message handler error:', e.message);
  }
});

// خطاهای کلی — بات را نکش
bot.catch((err, ctx) => {
  console.error('Bot error:', err?.message || err);
});

bot.launch()
  .then(() => console.log('🤖 Bot is running...'))
  .catch((err) => {
    console.error('Bot launch error:', err?.message || err);
    // اجازه بده supervisor دوباره بالا بیاورد
    setTimeout(() => process.exit(1), 1000);
  });

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
process.on('unhandledRejection', (e) => console.error('unhandledRejection:', e?.message || e));
