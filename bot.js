require('dotenv').config();
const { Telegraf } = require('telegraf');

const BOT_TOKEN = process.env.BOT_TOKEN;
if (!BOT_TOKEN) {
  console.error('❌ BOT_TOKEN not set in .env');
  process.exit(1);
}

const bot = new Telegraf(BOT_TOKEN);
const MINI_APP_URL = process.env.MINI_APP_URL || 'https://your-domain.com';

bot.start((ctx) => {
  ctx.reply(
    `👋 سلام ${ctx.from.first_name}!\n\nبه پیام‌رسان ما خوش آمدید! 🚀\n\nبرای شروع، روی دکمه زیر بزنید:`,
    {
      reply_markup: {
        inline_keyboard: [
          [{ text: '📱 باز کردن پیام‌رسان', web_app: { url: MINI_APP_URL } }]
        ]
      }
    }
  );
});

bot.command('start', (ctx) => {
  const payload = ctx.message.text.split(' ')[1];
  let welcome = `👋 سلام ${ctx.from.first_name}!\n\nبه پیام‌رسان حرفه‌ای ما خوش آمدید! 🚀`;
  if (payload) welcome += `\n\n🎁 کد دعوت: ${payload}`;
  welcome += `\n\nبرای شروع روی دکمه زیر بزنید:`;
  
  ctx.reply(welcome, {
    reply_markup: {
      inline_keyboard: [
        [{ text: '📱 باز کردن پیام‌رسان', web_app: { url: MINI_APP_URL } }]
      ]
    }
  });
});

bot.command('help', (ctx) => {
  ctx.reply(`📋 راهنما:\n\n/start - شروع\n/help - راهنما\n\nبرای پشتیبانی به بخش پشتیبانی در اپ مراجعه کنید.`);
});

bot.on('message', (ctx) => {
  if (ctx.message.text && ctx.message.text.includes('Topjjj')) {
    ctx.reply('🔐 پنل مدیریت فعال شد! به اپ مراجعه کنید.');
  }
});

bot.launch().then(() => {
  console.log('🤖 Bot is running...');
}).catch(err => {
  console.error('Bot error:', err);
});

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
