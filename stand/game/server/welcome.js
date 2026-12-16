// Приветствие бота на /start (09.11.2026): фото public/visuals/tg-welcome.jpg (собирает promo/telegram/make.py: арт
// с проводницей и подпись шрифтами игры) и текст с оформлением — в отличие от описания бота («Что умеет этот бот?»,
// там Telegram показывает только простой текст), подпись к фото понимает HTML: жирный, курсив, цитату.
// Без цифр: версы добавляются, текст не должен устаревать. Подпись к фото — до 1024 символов.

// Заменил tg-welcome.jpg — подними v: Telegram и Cloudflare держат картинку по адресу.
export const WELCOME_IMAGE = '/visuals/tg-welcome.jpg?v=4'; // 20.11.2026 — в руках и в веере новые обложки карт
export const WELCOME_IMAGE_EN = '/visuals/tg-welcome-en.jpg?v=2'; // английская версия (promo/telegram/make.py en)
export const welcomeImage = (lang = 'ru') => (lang === 'en' ? WELCOME_IMAGE_EN : WELCOME_IMAGE);
// С 10.11.2026 приветствие — ролик-петля из той же картинки (проводница машет и моргает, логотип и подпись стоят):
// 1280×720, ~4 с, без звука — Telegram показывает такой MP4 как анимацию, она играет сама. Собирается из ролика
// генератора поверх tg-welcome*.jpg (tools/prompts/motion.md); заменил картинку — ролик пересобрать и поднять v.
// Не принял Telegram ролик — уходит прежняя картинка (index.js).
export const WELCOME_VIDEO = '/visuals/tg-welcome.mp4?v=2'; // 20.11.2026 — пересобран по картинке с новыми обложками (Seedance 2.5)
export const WELCOME_VIDEO_EN = '/visuals/tg-welcome-en.mp4?v=2';
export const welcomeVideo = (lang = 'ru') => (lang === 'en' ? WELCOME_VIDEO_EN : WELCOME_VIDEO);

// Профиль бота по-английски — тем, у кого Telegram на английском (language_code: 'en'): имя, описание («Что умеет этот
// бот?») и короткое описание. Ставит index.js при запуске и только с AUTO_EN (server/i18n.js): пока игра английская лишь
// по выбору в настройках, английское описание звало бы в русскую игру. Русский профиль — в @BotFather или в админке
// бота («🤖 Профиль бота»). Без канала @uwucard: он на русском. Пределы Telegram: имя 64, коротко 120, описание 512.
export const BOT_PROFILE_EN = {
  name: 'UWU — anime card game',
  short_description: 'Collect waifus from your favorite anime, raise their Beauty and win on the podium. New anime regularly.',
  description: [
    'UWU — a card game right inside Telegram: collect waifus from your favorite anime and lead your five to the podium.',
    '',
    '🃏 One Piece, Naruto, Bleach, Jujutsu Kaisen and more — new anime are added regularly',
    '✨ Five rarities up to Mythic, Legendary and Mythic get their own reveal scenes',
    '💪 Beauty upgrades, stars and Transformation',
    '⚔️ Five-waifu team battles, Trials with a villain boss of the day and duels with friends',
    '',
    'Tap “Play” — the tutorial takes a couple of minutes, and you get 10 pulls to start.',
  ].join('\n'),
};
import { tr } from './i18n.js';

export const WELCOME_HTML = [
  '<b>Привет! Это UWU — карточная игра прямо в Telegram</b> 💜',
  '',
  '<i>Собирай тянок из любимых аниме, качай их Красоту и выводи свою пятёрку на подиум.</i>',
  '',
  '<blockquote>🃏 Ван-Пис, Наруто, Блич, Магическая битва и другие — новые аниме добавляются регулярно',
  '✨ Пять редкостей до <b>Mythic</b>, у Legendary и Mythic — свои сцены появления',
  '💪 Прокачка Красоты, звёзды и Преображение',
  '⚔️ Бои командой из пяти, Испытания и дуэли с друзьями</blockquote>',
  '',
  '🎁 На старте — <b>10 круток</b>. Жми «Играть» 👇',
].join('\n');
// английским игрокам — по строкам: каждая строка — свой ключ в server/i18n-en.js
export const welcomeHtml = (lang = 'ru') => (lang === 'en' ? WELCOME_HTML.split('\n').map((l) => tr(l, lang)).join('\n') : WELCOME_HTML);

// Адрес игры для кнопки «Играть» в приветствии и в напоминаниях бота (index.js appUrl). saved — data/app-url.txt
// (его писал запуск с компьютера, tools/tg-run.js); иначе APP_URL из .env; иначе постоянный адрес туннеля TUNNEL_HOST.
// 09.11.2026: на своём сервере не было ни файла, ни APP_URL — бот молчал на /start, напоминания шли без кнопки.
export function gameUrl(env, saved = '') {
  const s = String(saved || '').trim();
  if (s) return s;
  if (env.APP_URL) return env.APP_URL;
  return env.TUNNEL_HOST ? `https://${env.TUNNEL_HOST}` : null;
}

// Кнопка «Играть» под приветствием на /start (index.js). В личке — мини-приложение (web_app). В группе такую кнопку
// Telegram не принимает: 28.11.2026 кто-то написал /start в группе с ботом, все три приветствия (ролик, картинка, текст)
// получили BUTTON_TYPE_INVALID, и владельцу ушло «Ошибка сервера · вебхук бота». В группе кнопка — ссылка: сразу в игру,
// если у бота заведено мини-приложение (APP_SHORT_NAME, как у реф-ссылок в api.js), иначе в личку с ботом — там /start
// даст обычную кнопку. Без адреса игры (личка) или без имени бота (группа) кнопки нет — null.
export function welcomeButton(chatType, url, env = {}, lang = 'ru') {
  const text = tr('Играть', lang);
  if (!chatType || chatType === 'private') return url ? { text, web_app: { url } } : null;
  if (!env.BOT_USERNAME) return null;
  return { text, url: env.APP_SHORT_NAME ? `https://t.me/${env.BOT_USERNAME}/${env.APP_SHORT_NAME}` : `https://t.me/${env.BOT_USERNAME}` };
}
