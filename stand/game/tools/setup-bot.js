// Подключает бота к игре: вебхук (оплата Stars и /start) и кнопка «Играть» в меню бота.
// Нужны BOT_TOKEN, APP_URL (публичный https-адрес игры) и WEBHOOK_SECRET в .env.
// WEBHOOK_TOKEN в .env (02.12.2026) — второй секрет: Telegram будет слать его заголовком с каждым сообщением боту, а
// сервер без него сообщение не примет. Порядок на сервере: вписать строку → запустить этот файл → перезапустить игру
// (пока игра не перезапущена, она секрет не сверяет — так бот ни на миг не перестаёт слышать игроков).
// Запуск: node tools/setup-bot.js

import fs from 'node:fs';
import path from 'node:path';
import { hookTokenOf } from '../server/telegram.js';

const root = path.join(import.meta.dirname, '..');
const env = { ...process.env };
const file = path.join(root, '.env');
if (fs.existsSync(file)) {
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}
const { BOT_TOKEN, WEBHOOK_SECRET } = env;
// адрес игры — как у сервера (server/welcome.js gameUrl): APP_URL, а без него — https://TUNNEL_HOST (свой домен на туннеле)
const APP_URL = env.APP_URL || (env.TUNNEL_HOST ? `https://${String(env.TUNNEL_HOST).split('://').pop().split('/')[0]}` : '');
if (!BOT_TOKEN || !APP_URL || !WEBHOOK_SECRET) {
  console.error('В .env нужны BOT_TOKEN, APP_URL (или TUNNEL_HOST) и WEBHOOK_SECRET (см. .env.example)');
  process.exit(1);
}
const HOOK_TOKEN = hookTokenOf(env);
if (env.WEBHOOK_TOKEN && !HOOK_TOKEN) {
  console.error('WEBHOOK_TOKEN в .env не годится: Telegram принимает только латинские буквы, цифры, «_» и «-» (до 256 знаков)');
  process.exit(1);
}
if (!APP_URL.startsWith('https://')) {
  console.error('APP_URL должен начинаться с https:// — Telegram открывает мини-приложения только по https');
  process.exit(1);
}

async function call(method, body) {
  const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }).then((x) => x.json());
  console.log(`${method}: ${r.ok ? 'ок' : r.description}`);
  return r;
}

const me = await call('getMe', {});
if (me.ok) console.log(`Бот: @${me.result.username} — впиши его в .env как BOT_USERNAME`);
await call('setWebhook', {
  url: `${APP_URL.replace(/\/$/, '')}/tg/${WEBHOOK_SECRET}`,
  allowed_updates: ['message', 'callback_query', 'pre_checkout_query'],
  ...(HOOK_TOKEN ? { secret_token: HOOK_TOKEN } : {}),
});
console.log(HOOK_TOKEN ? 'Второй секрет вебхука: включён (WEBHOOK_TOKEN из .env)' : 'Второй секрет вебхука: не задан — впиши WEBHOOK_TOKEN в .env (см. .env.example)');
await call('setChatMenuButton', { menu_button: { type: 'web_app', text: 'Играть', web_app: { url: APP_URL } } });

// Оформление бота (promo/telegram/texts.md). Аватарку (bot-avatar.png) и картинку над описанием (bot-description.png)
// через API не поставить — только в @BotFather: /mybots → бот → Edit Bot.
await call('setMyName', { name: 'UWU — карточная игра' });
await call('setMyShortDescription', { short_description: 'Собирай тянок из любимых аниме, качай их Красоту и побеждай на подиуме. Новые аниме — регулярно. Новости — @uwucard' });
await call('setMyDescription', { description: [
  'UWU — карточная игра прямо в Telegram: собирай тянок из любимых аниме и выводи свою пятёрку на подиум.',
  '',
  '🃏 Ван-Пис, Наруто, Блич, Магическая битва и другие — новые аниме добавляются регулярно',
  '✨ Пять редкостей до Mythic, у Legendary и Mythic — свои сцены появления',
  '💪 Прокачка Красоты, звёзды и Преображение',
  '⚔️ Бои командой из пяти, Испытания с королевой дня и дуэли с друзьями',
  '📢 Новости и розыгрыши — @uwucard',
  '',
  'Нажми «Играть» — обучение займёт пару минут, на старте 10 круток.',
].join('\n') });
