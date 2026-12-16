// Запуск: npm start (или «Запустить.bat»). Настройки — в файле .env рядом с package.json.

import http from 'node:http';
import { servedArt } from './game/guild-art.js';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { openDb, getMeta, setMeta, loadUser, tx } from './db.js';
import { makeApi } from './api.js';
import { GameError } from './game/user.js';
import { reqLang, trResponse, tr, botLang, AUTO_EN } from './i18n.js';
import { botApi, botUpload, sameSecret, hookTokenOf } from './telegram.js';
import { handlePaymentUpdate, botCommand, BOT_COMMANDS } from './game/payments.js';
import { clientIp } from './game/money.js';
import { welcomeHtml, welcomeImage, welcomeVideo, welcomeButton, BOT_PROFILE_EN, gameUrl } from './welcome.js';
import { makeNotifier } from './notify.js';
import { makeAvatars, shownPhoto } from './avatars.js';
import { applyRosterChanges, retireVerses } from './migrate.js';
import { applyCardExtras, applyCardOverrides, bumpRosterVer, makeAdmin } from './admin.js';
import { pruneBattles, backfillMatchRating } from './game/arena.js';
import { lbBackfill, lbPrune } from './game/social.js';
import { stripCss, stripJs } from './strip.js';
import { initAlerts, alert, serverError, escHtml } from './alerts.js';
import { channelProbe } from './game/channel.js';
import { backfillAnalytics, digestText, adCode, adStart } from './game/analytics.js';
import { backfillTrialBestWins, likesOnce } from './game/social.js';
import { promoBackfill } from './game/promo.js';
import { leakFix } from './game/referral.js';
import { resetNamed, liftGuildWaitNamed, setCupsNamed, addCupsNamed } from './game/reset.js';
import { syncGuildLevels, chatPurgeAll } from './game/guild.js';
import { OPENING, holdNew, openNew, onOpened } from './game/opening.js';
import { seasonId, rollAllSeasons } from './game/season.js';
import { execFileSync } from 'node:child_process';

const ROOT = path.join(import.meta.dirname, '..');
const PUBLIC = path.join(ROOT, 'public');

function loadEnv() {
  const env = { ...process.env };
  const file = path.join(ROOT, '.env');
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (m && !(m[1] in process.env)) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
  if (!env.BOT_TOKEN && env.DEV === undefined) env.DEV = '1'; // без бота — режим разработки
  return env;
}

const env = loadEnv();
// Второй замок вебхука бота (02.12.2026): секрет, который Telegram шлёт заголовком с каждым сообщением (telegram.js
// hookTokenOf). Пусто — замка нет, вебхук защищён только секретом в адресе, как было
const HOOK_TOKEN = hookTokenOf(env);
if (env.WEBHOOK_TOKEN && !HOOK_TOKEN) console.error('WEBHOOK_TOKEN в .env не годится (только латиница, цифры, «_» и «-», до 256 знаков) — второй секрет вебхука не включён');
const PORT = Number(env.PORT || 8787);
const DB_FILE = env.DB_PATH || path.join(ROOT, 'data', 'game.db');
const db = openDb(DB_FILE);
// своя шапка гильдии (game/guild-art.js): файлы — рядом с базой (у стендов со своей базой — свои), в git не попадают
const ART_DIR = env.GUILD_ART_DIR || path.join(path.dirname(DB_FILE), 'guild-art');
{ // карты убранных версов у игроков → такие же карты других версов (повторно ничего не делает)
  applyCardExtras(db); // карты, созданные в админке бота
  applyCardOverrides(db); // редкости, поменянные в админке бота, — поверх data/roster.js
  const r = retireVerses(db);
  if (r.users) console.log(`Убранные версы: перенесено карт ${r.cards} у игроков: ${r.users}`);
  const c = applyRosterChanges(db); // новый состав карт: сила команд, цены лавки, обмены
  if (c) { bumpRosterVer(db); console.log(`Новый состав карт: пересчитаны игроки ${c.users}, отменено обменов ${c.trades}`); }
}
if (!getMeta(db, 'launch_at')) setMeta(db, 'launch_at', env.LAUNCH_AT ? Date.parse(env.LAUNCH_AT) : Date.now());
// рейтинг подбора соперника у игроков из старой базы (config.js, MATCH_RATING) — один раз
{ const n = backfillMatchRating(db); if (n) console.log(`Рейтинг подбора посчитан у игроков: ${n}`); }
// уровни гильдий по нынешним порогам опыта (game/guild.js syncGuildLevels): пороги меняются правкой config.js, а
// уровень в базе сам пересчитался бы только с новым опытом гильдии
{ const n = tx(db, () => syncGuildLevels(db)); if (n) console.log(`Уровни гильдий пересчитаны по порогам опыта: ${n}`); }
// чат гильдий хранит сообщения сутки (config.js GUILD.chat.keepHours): у гильдий, где ленту давно не открывали, старые
// ещё лежат — при запуске они удаляются все разом (дальше — когда гильдия читает или пишет, game/guild.js chatPurge)
{ const n = chatPurgeAll(db); if (n) console.log(`Чат гильдий: удалено старых сообщений: ${n}`); }
// аналитика (game/analytics.js): игроки из старой базы — один раз, по тому, что о них известно
{ const n = backfillAnalytics(db); if (n) console.log(`Аналитика: досчитаны игроки из старой базы: ${n}`); }
// подарок новичкам (game/promo.js, config.js PROMO_GIFT): тем, кто зарегистрировался в дни акции до её выкладки
{ const n = promoBackfill(db); if (n) console.log(`Подарок новичкам выдан тем, кто пришёл в дни акции раньше выкладки: ${n}`); }
// законченные бои старше двух недель — из базы (game/arena.js pruneBattles): при запуске и раз в 6 часов
backfillTrialBestWins(db);
{ const n = pruneBattles(db); if (n) console.log(`Удалено старых боёв: ${n}`); }
// «Лидеры» (game/social.js): при первом запуске после выкладки — сегодняшние победы над боссом и победы недели из боёв;
// старые дни и недели — прочь (и раз в 6 часов, вместе с боями)
{ const n = lbBackfill(db); if (n) console.log(`Лидеры: перенесено побед из боёв: ${n}`); lbPrune(db); }
setInterval(() => { try { pruneBattles(db); lbPrune(db); } catch (e) { console.error('чистка боёв:', e.message); } }, 6 * 3600e3).unref();
// Открытие пути наград и новых островов по времени (game/opening.js): закрывает только боевой сервер (с ботом, не DEV);
// OPEN_GATE=1 — проверить у себя, OPEN_AT=<дата ISO> — другое время, OPEN_GATE=0 — не закрывать вовсе
if (env.OPEN_GATE === '1' || (env.BOT_TOKEN && env.DEV !== '1' && env.OPEN_GATE !== '0')) {
  const at = Date.parse(env.OPEN_AT || '') || OPENING.at;
  if (holdNew(Date.now(), at)) {
    console.log(`Путь наград и новые острова откроются ${new Date(at).toISOString()}`);
    onOpened(() => {
      console.log('Путь наград и новые острова открыты');
      alert('opening', '🛤 <b>Путь наград и новые острова открыты</b> у всех игроков.', { every: 0 });
    });
    setTimeout(() => openNew(), at - Date.now() + 50).unref();
  }
}
const notifier = makeNotifier({ db, env, appUrl });
// Сезон кончился — сброс сразу у всех игроков (game/season.js rollAllSeasons): в 00:00 МСК 1-го числа и при запуске. Проверка раз в
// секунду — число в памяти; новое, что открывается в этот же миг, — до сброса (openNew). Не вышло — снова через минуту.
const roll = { busy: false, season: 0, at: 0 };
const seasonTick = () => {
  const cur = seasonId();
  if (roll.busy || roll.season === cur || Date.now() < roll.at) return;
  roll.busy = true;
  openNew();
  const t0 = Date.now();
  rollAllSeasons(db).then((r) => {
    roll.season = cur;
    if (!r?.rolled && !r?.failed) return;
    console.log(`Сброс сезона у всех: игроков ${r.rolled}, не вышло ${r.failed}, ${Date.now() - t0} мс${r.error ? ` (${r.error})` : ''}`);
    alert('season-roll', `♻️ <b>Новый сезон: кубки сброшены у всех игроков — ${r.rolled}.</b>${r.failed ? ` Не вышло: ${r.failed} — сбросятся при заходе.` : ''}`, { every: 0 });
  }).catch((e) => { roll.at = Date.now() + 60e3; console.error('сброс сезона у всех не прошёл:', e.message); }).finally(() => { roll.busy = false; });
};
// оповещения владельцу в Telegram (alerts.js): сбои у игроков, ошибки сервера, оплата, запуск
initAlerts({ db, env, bot: (method, body) => botApi(env.BOT_TOKEN, method, body) });
seasonTick();
setInterval(seasonTick, 1000).unref();
// разовая чистка 12.11.2026 (game/referral.js leakFix): у аккаунта, чья числовая ссылка стояла в рекламном посте, сняты
// друзья и приглашённые и сменена ссылка; аккаунту OWNER_ID возвращено то, что первая чистка сняла у него по ошибке
try {
  const r = tx(db, () => leakFix(db, Number(env.OWNER_ID) || 0));
  if (r?.found) {
    const back = r.undone ? `; аккаунту OWNER_ID возвращено друзей ${r.undone.friends}` : '';
    const how = (r.by === 'username' ? 'по нику в Telegram' : 'по потоку приглашённых') + (r.flow ? '' : '; поток приглашённых шёл не к нему');
    console.log(`Чистка по ссылке из поста (аккаунт найден ${how}): снято друзей ${r.friends}, отвязано приглашённых ${r.referred}, ссылка сменена${back}`);
    const backHtml = r.undone ? `Аккаунту владельца сервера возвращены друзья (${r.undone.friends}) и прежняя ссылка: первая чистка задела его по ошибке.` : '';
    alert('ref-leak-fix', `🧹 <b>Чистка по ссылке из поста: друзья сняты — ${r.friends}, приглашённые отвязаны — ${r.referred}.</b> У этого аккаунта новая реф-ссылка (в игре, «Позвать друга»); по прежней новичок получает подарок, но другом не становится.` + (backHtml ? ` ${backHtml}` : ''), { every: 0 });
  } else if (r && env.BOT_TOKEN) console.log('Чистка по ссылке из поста: аккаунт с потоком приглашённых не найден, ничего не сделано');
} catch (e) { console.error('чистка друзей по ссылке из поста не прошла:', e.message); } // сбой чистки не должен мешать запуску: транзакция откатилась, метки нет
// разовый шаг 12.11.2026 (game/reset.js): полный сброс аккаунтов, которые назвал хозяин игры, — «сбрось фулл мой акк
// va1le», «и @zaldrizass sas в игре тоже». Только на боевом сервере (с ботом): копии базы у разработчиков не трогаем;
// DATA_STEPS=1 включает шаг для проверки. Прежнее состояние каждого — в meta reset_<ник Telegram>_20261112_backup
if (env.BOT_TOKEN || env.DATA_STEPS === '1') {
  try {
    for (const r of tx(db, () => resetNamed(db, undefined, Date.now(), { promo: true }))) {
      if (r.found && !r.mismatch) {
        console.log(`Полный сброс аккаунта @${r.username}: сделан, прежнее состояние сохранено`);
        alert(`account-reset-${r.username}`, `♻️ <b>Аккаунт @${escHtml(r.username)} сброшен полностью</b> по слову хозяина игры: игра начнётся с обучения, как у нового игрока. Прежнее состояние сохранено в базе, сброс можно отменить.`, { every: 0 });
      } else if (r.mismatch) console.log(`Полный сброс аккаунта @${r.username}: ник в игре не совпал с названным, аккаунт не тронут`);
      else console.log(`Полный сброс аккаунта @${r.username}: игрок не найден`);
    }
  } catch (e) { console.error('полный сброс аккаунтов не прошёл:', e.message); } // сбой не должен мешать запуску
}
// разовый шаг 14.11.2026 (game/reset.js liftGuildWaitNamed): закрытый тест гильдий, хозяин игры — «сбрось лимиты игроку
// vale, чтобы он мог вступить в гильдию»: снимается пауза после выхода из гильдии. Только на боевом сервере (или с
// DATA_STEPS=1). Итог уходит владельцу; дальше паузу снимают из админки в игре («Снять паузу гильдии»).
if (env.BOT_TOKEN || env.DATA_STEPS === '1') {
  try {
    for (const r of tx(db, () => liftGuildWaitNamed(db))) {
      const who = r.found ? `${r.nick} (id ${r.id})` : `@${r.username}`;
      console.log(r.lifted ? `Пауза гильдии снята: ${who}` : r.found ? `Пауза гильдии: у игрока ${who} её не было` : `Пауза гильдии: игрок ${who} не найден`);
      alert(`guild-wait-lift-${r.username}`, r.lifted ? `🛡 <b>Пауза гильдии снята: ${escHtml(who)}.</b> Он снова может вступать в гильдии.`
        : r.found ? `🛡 Пауза гильдии: у игрока ${escHtml(who)} её не было — вступать в гильдии он может.`
          : `🛡 Пауза гильдии: игрок ${escHtml(who)} не найден. Снять паузу можно в игре: Профиль → «Админка» → найти игрока → «Снять паузу гильдии».`);
    }
  } catch (e) { console.error('снятие паузы гильдии не прошло:', e.message); } // сбой не должен мешать запуску
}
// разовый шаг 01.12.2026 (game/reset.js setCupsNamed): кубки игрока по слову хозяина игры. Только на боевом сервере (с ботом, не DEV:
// тестовый бот не трогаем) или с DATA_STEPS=1. Итог уходит владельцу
if ((env.BOT_TOKEN && env.DEV !== '1') || env.DATA_STEPS === '1') {
  try {
    for (const r of tx(db, () => setCupsNamed(db))) {
      console.log(`Кубки игрока ${r.id}: ${r.set ? `${r.was} → ${r.cups}` : r.found ? `уже ${r.was}, не тронуты` : 'игрок не найден'}`);
      alert(`cups-set-${r.id}`, r.set ? `🏆 <b>Кубки игрока ${escHtml(r.nick)}: ${r.was} → ${r.cups}.</b>`
        : r.found ? `🏆 Кубки игрока ${escHtml(r.nick)}: уже ${r.was}, не тронуты.` : `🏆 Кубки: игрок с id ${r.id} не найден.`, { every: 0 });
    }
  } catch (e) { console.error('кубки игрока не поставлены:', e.message); } // сбой не должен мешать запуску
}
// разовый шаг 02.12.2026 (game/reset.js addCupsNamed): прибавка кубков игроку по слову хозяина игры — «выдай пользователю unlucky
// 23 кубка». Только на боевом сервере (с ботом, не DEV: тестовый бот не трогаем) или с DATA_STEPS=1. Итог уходит владельцу
if ((env.BOT_TOKEN && env.DEV !== '1') || env.DATA_STEPS === '1') {
  try {
    for (const r of tx(db, () => addCupsNamed(db))) {
      const name = (p) => `${p.nick}${p.username ? ` (@${p.username})` : ''}`;
      const list = r.who.map((p) => `${name(p)} — id ${p.id}, кубков ${p.trophies}`).join('; ') + (r.n > r.who.length ? ` и ещё ${r.n - r.who.length}` : '');
      console.log(r.set ? `Кубки выданы: ${r.nick} (id ${r.id}) ${r.was} → ${r.now}` : r.n ? `Кубки не выданы: «${r.key}» подходит нескольким игрокам (${r.n})` : `Кубки не выданы: игрок «${r.key}» не найден`);
      alert(`cups-add-${r.key}`, r.set ? `🏆 <b>Кубки выданы: ${escHtml(name(r.who[0]))}, id ${r.id} — было ${r.was}, стало ${r.now} (+${r.add}).</b>`
        : r.n ? `🏆 <b>Кубки не выданы:</b> имя «${escHtml(String(r.key))}» подходит нескольким игрокам — ${escHtml(list)}. Никто не тронут: нужен id нужного игрока.`
          : `🏆 <b>Кубки не выданы:</b> игрок «${escHtml(String(r.key))}» не найден. Нужен его id или точный ник — они видны в игре: Профиль → «Админка» → поиск.`, { every: 0 });
    }
  } catch (e) { console.error('кубки игроку не выданы:', e.message); } // сбой не должен мешать запуску
}
// разовая чистка 01.12.2026 (game/social.js likesOnce): повторные лайки — от каждого игрока на профиль остаётся один. Итог уходит владельцу
try {
  const r = tx(db, () => likesOnce(db));
  if (r?.profiles) {
    console.log(`Повторные лайки убраны: ${r.cut} у ${r.profiles} профилей (строк ${r.rows})`);
    alert('likes-once', `💗 <b>Повторные лайки убраны: ${r.cut} (профилей — ${r.profiles}).</b> Теперь у профиля столько лайков, сколько разных игроков его лайкнули. Прежние числа сохранены в базе, их можно вернуть.`, { every: 0 });
  }
} catch (e) { console.error('чистка повторных лайков не прошла:', e.message); } // сбой не должен мешать запуску: транзакция откатилась, метки нет
// сводка за вчера — владельцу в 10:00 по Москве (раз в сутки, день — в meta digest_day)
setInterval(() => {
  try {
    const now = Date.now();
    const day = new Date(now + 3 * 3600e3).toISOString().slice(0, 10);
    if (!getMeta(db, 'digest_day')) { setMeta(db, 'digest_day', day); return; } // первая — завтра: вчерашних заходов ещё не записывали
    if (new Date(now + 3 * 3600e3).getUTCHours() < 10 || getMeta(db, 'digest_day') === day) return;
    setMeta(db, 'digest_day', day);
    alert('digest', digestText(db, now), { every: 0 });
  } catch (e) { console.error('сводка:', e.message); }
}, 10 * 60e3).unref();
process.on('unhandledRejection', (e) => { console.error('необработанный отказ:', e); serverError(e, 'необработанный отказ промиса'); });
process.on('uncaughtException', (e) => {
  console.error('необработанная ошибка:', e);
  serverError(e, 'сервер падает, systemd поднимет его заново');
  setTimeout(() => process.exit(1), 1500).unref(); // успеть отправить оповещение
});
// Скачать файл, который отдал Bot API getFile (админка и авы игроков)
const tgDownload = async (filePath) => {
  const r = await fetch(`https://api.telegram.org/file/bot${env.BOT_TOKEN}/${filePath}`);
  if (!r.ok) throw new Error(`Telegram не отдал файл (${r.status})`);
  return Buffer.from(await r.arrayBuffer());
};
// Авы игроков из Telegram: data/avatars/<id>.jpg, только с токеном бота (server/avatars.js)
const avatars = env.BOT_TOKEN ? makeAvatars({ db, dir: env.AVATAR_DIR || path.join(ROOT, 'data', 'avatars'),
  bot: (method, body) => botApi(env.BOT_TOKEN, method, body), download: tgDownload }) : null;
const channelGate = !!env.BOT_TOKEN && env.CHANNEL_GATE !== '0'; // обязательная подписка на канал — только с ботом
// Закрытый тест (game/beta.js): на боевом сервере (с ботом) новое видят только админы и тестеры, пока его не откроют
// всем в админке. BETA_GATE=0 в .env — выключить (новое видят все); BETA_GATE=1 — включить и без бота (проверка у себя).
const betaGate = env.BOT_TOKEN ? env.BETA_GATE !== '0' : env.BETA_GATE === '1';
const api = makeApi({ db, env, notify: notifier, avatars, promo: true, channelGate, betaGate, artDir: ART_DIR });

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg',
  '.json': 'application/json', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'cache-control': 'no-store', ...headers });
  res.end(body);
}
// Ответ API сжимается, если он больше 4 КБ и клиент (или Cloudflare) умеет brotli/gzip: профиль игрока — 10–30 КБ,
// состав карт — 35–60 КБ; по туннелю до Cloudflare идёт в 4–6 раз меньше. Ходы боя (~3 КБ, их больше всего) — без сжатия:
// на прогоне 100 игроков сжатие всего подряд снижало пропускную способность сервера на 10–20%.
const BR_FAST = { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } };
function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  const ae = String(res.req?.headers['accept-encoding'] || '');
  const enc = body.length < 4096 ? null : /\bbr\b/.test(ae) ? 'br' : /\bgzip\b/.test(ae) ? 'gzip' : null;
  if (!enc) return send(res, status, body, { 'content-type': 'application/json; charset=utf-8' });
  const buf = enc === 'br' ? zlib.brotliCompressSync(body, BR_FAST) : zlib.gzipSync(body, { level: 5 });
  return send(res, status, buf, { 'content-type': 'application/json; charset=utf-8', 'content-encoding': enc, vary: 'accept-encoding' });
}

// Ростер (~85 КБ JSON) — один на всех: api.js отдаёт тот же объект, пока он не пересобран (раз в минуту или после правки
// в админке). Готовый текст и его сжатые копии держим при этом объекте — перевод, JSON и сжатие не повторяются на каждое
// открытие игры (24.11.2026, нагрузочная проверка).
const rosterWire = new WeakMap(); // объект ростера → { ru|en: { raw, gz, br } }
function sendRoster(res, r, lang) {
  let byLang = rosterWire.get(r.data);
  if (!byLang) { byLang = {}; rosterWire.set(r.data, byLang); }
  let w = byLang[lang];
  if (!w) {
    const raw = Buffer.from(JSON.stringify(trResponse('roster', r, lang)));
    w = byLang[lang] = { raw, gz: zlib.gzipSync(raw, { level: 6 }), br: zlib.brotliCompressSync(raw, BR_FAST) };
  }
  const ae = String(res.req?.headers['accept-encoding'] || '');
  const enc = /\bbr\b/.test(ae) ? 'br' : /\bgzip\b/.test(ae) ? 'gzip' : null;
  if (!enc) return send(res, 200, w.raw, { 'content-type': 'application/json; charset=utf-8' });
  return send(res, 200, enc === 'br' ? w.br : w.gz, { 'content-type': 'application/json; charset=utf-8', 'content-encoding': enc, vary: 'accept-encoding' });
}

// ---------- код и стили: версия, адреса с ?v=, сжатие ----------
// Код и стили отдаются по адресам с ?v=<версия> навсегда из кэша (браузер и Cloudflare их больше не перепроверяют):
// повторный вход раньше перепроверял ~16 файлов через туннель (+0,35 с к каждому запуску, замер 08.11.2026).
// Версия — хэш содержимого всех .js/.css, одна на все: модули импортируют друг друга, и общая версия не даст смешать
// старый модуль с новым. index.html и модули переписываются на лету — адреса кода и стилей получают ?v=; index.html
// сам не кэшируется (no-cache) и всегда ссылается на текущую версию. После git pull версия меняется сама.
// Без ?v= (или со старой версией) — как раньше, no-cache. Сжатие: gzip сразу, brotli (в ~4,5 раза меньше) — в фоне.
const ASSET_RE = /\.(?:js|css)$/;
// импорты модулей и поток живого фона (new Worker('/bg-draw.js', …) в fx.js)
const IMPORT_RE = /(\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\bWorker\s*\(\s*)(['"])(\/[\w./-]+\.js)\2/g;
const HTML_ASSET_RE = /((?:href|src)=")(\/[\w./-]+\.(?:js|css))"/g;
const assetFiles = () => [...fs.readdirSync(PUBLIC).filter((f) => ASSET_RE.test(f)).map((f) => path.join(PUBLIC, f)),
  path.join(PUBLIC, 'fonts', 'fonts.css')].filter((f) => fs.existsSync(f)).sort();
let assetVer = { at: 0, sig: '', v: '' };
function assetVersion() {
  const now = Date.now();
  if (now - assetVer.at < 2000) return assetVer.v; // stat двух десятков файлов — не чаще раза в 2 с
  const files = assetFiles();
  const sig = files.map((f) => { const st = fs.statSync(f); return `${f}:${st.size}:${st.mtimeMs}`; }).join('|');
  if (sig !== assetVer.sig) {
    const h = crypto.createHash('sha1');
    for (const f of files) h.update(fs.readFileSync(f));
    assetVer = { at: now, sig, v: h.digest('hex').slice(0, 10) };
  } else assetVer.at = now;
  return assetVer.v;
}
// комментарии игрокам не отдаются (server/strip.js): первый вход на ~70 КБ легче, в репозитории они остаются
function rewriteText(ext, text, v) {
  if (ext === '.js') return stripJs(text).replace(IMPORT_RE, (m, a, q, p) => `${a}${q}${p}?v=${v}${q}`);
  if (ext === '.css') return stripCss(text);
  if (ext === '.html') return text.replace(HTML_ASSET_RE, (m, a, p) => (fs.existsSync(path.join(PUBLIC, p)) ? `${a}${p}?v=${v}"` : m));
  return text;
}
const BR_MAX = { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } };
const textCache = new Map(); // файл → { key, raw, gz, br, etag }
function textAsset(file, ext, v) {
  const st = fs.statSync(file);
  const key = `${st.size}:${st.mtimeMs}:${v}`;
  let c = textCache.get(file);
  if (c && c.key === key) return c;
  const raw = Buffer.from(rewriteText(ext, fs.readFileSync(file, 'utf8'), v));
  c = { key, raw, gz: zlib.gzipSync(raw, { level: 9 }), br: null, etag: crypto.createHash('sha1').update(raw).digest('hex').slice(0, 16) };
  textCache.set(file, c);
  const mine = c;
  zlib.brotliCompress(raw, BR_MAX, (err, out) => { if (!err) mine.br = out; });
  return c;
}
// заранее, при запуске: gzip сразу, brotli — в фоне (первые посетители после перезапуска получат уже сжатое)
function warmTextAssets() {
  const v = assetVersion();
  for (const f of [...assetFiles(), path.join(PUBLIC, 'index.html')]) {
    try { textAsset(f, path.extname(f), v); } catch (e) { console.error('сжатие', f, e.message); }
  }
}
function serveText(req, res, file, ext) {
  const v = assetVersion();
  const c = textAsset(file, ext, v);
  const q = /[?&]v=([0-9a-f]+)/.exec(req.url)?.[1];
  const cache = ext !== '.html' && q === v ? 'public, max-age=31536000, immutable' : 'no-cache';
  const ae = String(req.headers['accept-encoding'] || '');
  const enc = c.br && /\bbr\b/.test(ae) ? 'br' : /\bgzip\b/.test(ae) ? 'gzip' : null;
  const etag = `"${c.etag}${enc ? `-${enc}` : ''}"`;
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, { etag, 'cache-control': cache, vary: 'accept-encoding' });
    return res.end();
  }
  const body = enc === 'br' ? c.br : enc === 'gzip' ? c.gz : c.raw;
  res.writeHead(200, { 'content-type': MIME[ext], 'content-length': body.length, etag, 'cache-control': cache, vary: 'accept-encoding',
    ...(enc ? { 'content-encoding': enc } : {}) });
  res.end(body);
}

// Тело запроса — JSON-объект до 1 МБ. Больше — отказ 413 (остаток дочитывается впустую, совсем большое — обрыв):
// раньше связь рвалась без ответа, а владельцу уходила «ошибка сервера». Не объект (null, массив, число, не JSON) —
// как пустое тело: null ронял первый же body.x в запросе.
// limit — предел тела: у загрузки своей шапки гильдии (guild/art, картинка base64 до 4 МБ) — 6 МБ, у остальных — 1 МБ
function readBody(req, limit = 1e6) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size <= limit) chunks.push(c);
      else {
        chunks.length = 0;
        if (size > limit + 7e6) { reject(Object.assign(new Error('too big'), { status: 413 })); req.destroy(); }
      }
    });
    req.on('end', () => {
      if (size > limit) return reject(Object.assign(new Error('too big'), { status: 413 }));
      if (!chunks.length) return resolve({});
      let v = null;
      try { v = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch {}
      resolve(v && typeof v === 'object' && !Array.isArray(v) ? v : {});
    });
    req.on('error', reject);
  });
}

// Картинки «Поделиться картой» лежат вне public: data/share/<id игрока>.jpg.
// Ава игрока из Telegram (data/avatars/<id>.jpg). Игрок выбрал карту вместо фото или фото нет — 404, клиент покажет карту.
function serveAvatar(res, id, versioned) {
  const u = loadUser(db, Number(id));
  const file = path.join(env.AVATAR_DIR || path.join(ROOT, 'data', 'avatars'), `${id}.jpg`);
  if (!u || !shownPhoto(u) || !fs.existsSync(file)) return send(res, 404, 'not found');
  res.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': fs.statSync(file).size,
    'cache-control': versioned ? 'public, max-age=31536000, immutable' : 'public, max-age=3600' });
  fs.createReadStream(file).pipe(res);
}

function serveShare(res, id) {
  const file = path.join(env.SHARE_DIR || path.join(ROOT, 'data', 'share'), `${id}.jpg`);
  if (!fs.existsSync(file)) return send(res, 404, 'not found');
  res.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': fs.statSync(file).size, 'cache-control': 'public, max-age=600' });
  fs.createReadStream(file).pipe(res);
}

function serveStatic(req, res, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return send(res, 400, 'bad request'); } // битый %-код: был ответ 500
  let file = path.normalize(path.join(PUBLIC, rel));
  // только сама папка public и то, что внутри: «начинается с …/public» пропускало папку-соседку вроде public-old
  if (file !== PUBLIC && !file.startsWith(PUBLIC + path.sep)) return send(res, 403, 'forbidden');
  if (pathname === '/' || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    if (path.extname(pathname)) return send(res, 404, 'not found');
    file = path.join(PUBLIC, 'index.html');
  }
  const ext = path.extname(file).toLowerCase();
  if (ext === '.js' || ext === '.css' || ext === '.html') return serveText(req, res, file, ext);
  const stat = fs.statSync(file);
  // Кэш: код, стили и страница — всегда перепроверяются (обновления доходят сразу); арт карт с ?v= (время файла,
  // см. artInfo) — навсегда; шрифты — месяц; остальные картинки — сразу из кэша, а проверка в фоне
  // (stale-while-revalidate): замена картинки дойдёт со следующего захода. Через туннель каждый лишний запрос — ~0,4 с.
  const cache = cacheFor(ext, req.url);
  // видео отдаём кусками (Range) — так его умеют проигрывать мобильные браузеры
  // «N-M» и «N-» — с N-го байта, «-K» — последние K байт; конец за краем файла — до конца. Начало за краем или после
  // конца — 416. Раньше такие заголовки (bytes=10-5, bytes=999999999-) роняли чтение файла уже после заголовков ответа:
  // ответ повисал навсегда, в журнале — необработанный отказ. Непонятный Range — отдаём файл целиком, как без него.
  const range = ext === '.mp4' && req.headers.range ? /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range).trim()) : null;
  // Метка файла (ETag) по размеру и времени: не изменился — 304 без тела, изменился — сразу новый. У ролика метка
  // «сильная» (его байты отдаются как есть) и стоит и на кусках (206) вместе с last-modified: без метки браузер куски
  // не кэширует вовсе, и ролик острова (0,5 МБ), перелёты (4–7 МБ) и заставки боссов качались заново при каждом входе и
  // показе (замер 20.11.2026: повторный вход — 494 КБ роликов по сети). Условия проверяются раньше Range, как в HTTP.
  const tag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
  const video = ext === '.mp4';
  const etag = video ? tag : `W/${tag}`;
  const modified = new Date(Math.floor(stat.mtimeMs / 1000) * 1000).toUTCString();
  const media = video ? { 'accept-ranges': 'bytes', 'last-modified': modified } : {};
  const same = (h) => typeof h === 'string' && h.replace(/^W\//, '') === tag;
  if (same(req.headers['if-none-match'])) {
    res.writeHead(304, { etag, 'cache-control': cache, ...media });
    return res.end();
  }
  // If-Range: «кусок — только если файл тот же»; файл сменился — отдаём его целиком
  const ifRange = req.headers['if-range'];
  if (range && (range[1] || range[2]) && (!ifRange || same(ifRange) || ifRange === modified)) {
    const last = stat.size - 1;
    const start = range[1] ? Number(range[1]) : Math.max(0, stat.size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), last) : last;
    if (!Number.isSafeInteger(start) || !(start <= end)) {
      res.writeHead(416, { 'content-range': `bytes */${stat.size}`, 'cache-control': 'no-store' });
      return res.end();
    }
    res.writeHead(206, { 'content-type': MIME[ext], 'content-range': `bytes ${start}-${end}/${stat.size}`,
      'content-length': end - start + 1, 'cache-control': cache, etag, ...media });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream', 'content-length': stat.size, etag,
    'cache-control': cache, ...media });
  fs.createReadStream(file).pipe(res);
}

function cacheFor(ext, url) {
  if (ext === '.woff2') return 'public, max-age=2592000';
  if (['.webp', '.avif', '.png', '.jpg', '.jpeg', '.svg', '.mp4', '.mp3'].includes(ext)) {
    return /[?&]v=\d/.test(url) ? 'public, max-age=31536000, immutable' : 'public, max-age=600, stale-while-revalidate=604800';
  }
  return 'no-cache';
}

// Текущий адрес игры: запускатель пишет его в data/app-url.txt (адрес туннеля может меняться).
function appUrl() {
  let saved = '';
  try { saved = fs.readFileSync(path.join(ROOT, 'data', 'app-url.txt'), 'utf8'); } catch {}
  return gameUrl(env, saved); // файл → APP_URL → https://TUNNEL_HOST (server/welcome.js)
}

// Админка в боте: /admin в личке (владелец — OWNER_ID в .env), см. server/admin.js
const admin = makeAdmin({
  db, env,
  bot: (method, body) => botApi(env.BOT_TOKEN, method, body),
  upload: (method, fields, files) => botUpload(env.BOT_TOKEN, method, fields, files), // аватар бота
  download: tgDownload,
  artDir: path.join(PUBLIC, 'cards'),
  backupDir: path.join(ROOT, 'data', 'art-backup'),
  onRosterChange: () => applyRosterChanges(db),
});

// Вебхук бота: админка, /start, подтверждение и зачисление оплаты в Stars.
async function handleUpdate(update) {
  const token = env.BOT_TOKEN;
  if (await admin.handle(update)) return;
  const bot = (method, body) => botApi(token, method, body);
  // оплата Stars: проверка перед списанием, зачисление, возврат (game/payments.js)
  if (await handlePaymentUpdate(db, update, bot, Date.now(), { notify: notifier })) return; // notify — получателю подарка
  const msg = update.message;
  if (!msg) return;
  if (await botCommand(db, env, msg, bot, appUrl())) return; // /paysupport, /support, /terms — фото с подписью
  if (typeof msg.text === 'string' && msg.text.startsWith('/start')) {
    const payload = msg.text.split(' ')[1] || '';
    if (/^ref_[A-Za-z0-9]{1,24}$/.test(payload) && msg.from) setMeta(db, `pendref:${msg.from.id}`, payload); // чей код — разбирает api.js при создании игрока
    if (/^g_\d{1,12}$/.test(payload) && msg.from) setMeta(db, `pendguild:${msg.from.id}`, payload.slice(2)); // приглашение в гильдию: игра откроет её карточку (api.js, запрос me)
    if (adCode(payload) && msg.from) adStart(db, msg.from.id, adCode(payload), Date.now()); // рекламная ссылка: переход и метка новому игроку (game/analytics.js)
    const url = appUrl();
    if (url) {
      const lang = botLang(msg.from && loadUser(db, msg.from.id), msg.from?.language_code);
      const WELCOME_HTML = welcomeHtml(lang);
      // В личке «Играть» — мини-приложение, в группе — кнопка-ссылка: web_app там Telegram не принимает (welcomeButton
      // в server/welcome.js, 28.11.2026). В группе приветствие — ответом на его /start и в той же теме форума.
      const group = !!msg.chat?.type && msg.chat.type !== 'private';
      const button = welcomeButton(msg.chat?.type, url, env, lang);
      const reply_markup = button ? { inline_keyboard: [[button]] } : undefined;
      const to = { chat_id: msg.chat.id };
      if (group) {
        to.reply_parameters = { message_id: msg.message_id, allow_sending_without_reply: true };
        if (msg.is_topic_message && msg.message_thread_id) to.message_thread_id = msg.message_thread_id;
      }
      // Приветствие роликом и оформленным текстом (server/welcome.js; Telegram берёт файл по ссылке с самой игры);
      // не принял ролик — та же картинка, не вышло и с ней — тот же текст без картинки.
      // С 24.11.2026 ролик по ссылке — только первый раз: дальше по file_id из ответа Telegram (meta welcome_fid:<адрес>;
      // в адресе ?v= — новый ролик получит свой). Иначе Telegram скачивал бы 1,2 МБ на каждое /start — при наплыве после
      // рекламы это тысячи загрузок и лишняя задержка ответа.
      const vid = new URL(welcomeVideo(lang), url).href, fidKey = `welcome_fid:${vid}`;
      const fid = getMeta(db, fidKey);
      try {
        const sent = await botApi(token, 'sendAnimation', { ...to, animation: fid || vid, caption: WELCOME_HTML, parse_mode: 'HTML', reply_markup });
        const got = sent?.animation?.file_id || sent?.document?.file_id;
        if (!fid && got) setMeta(db, fidKey, got);
      } catch (e0) {
        console.error('приветствие роликом:', e0.message);
        if (fid && /file|identifier/i.test(e0.message)) setMeta(db, fidKey, ''); // file_id устарел — следующее приветствие снова по ссылке
        try {
          await botApi(token, 'sendPhoto', { ...to, photo: new URL(welcomeImage(lang), url).href, caption: WELCOME_HTML, parse_mode: 'HTML', reply_markup });
        } catch (e) {
          console.error('приветствие с картинкой:', e.message);
          try {
            await botApi(token, 'sendMessage', { ...to, text: WELCOME_HTML, parse_mode: 'HTML', reply_markup });
          } catch (e2) {
            if (!group) throw e2; // в личке не ушло ни одно приветствие — сбой: оповещение владельцу (вебхук)
            console.error('приветствие в группе:', e2.message); // в группе боту могут не давать писать — это не ошибка сервера
          }
        }
      }
    }
  }
}

const server = http.createServer(async (req, res) => {
  let url;
  try {
    url = new URL(req.url, 'http://local');
  } catch {
    return send(res, 400, 'bad request'); // путь вида «//…» раньше ронял весь сервер
  }
  try {
    if (url.pathname.startsWith('/api/')) {
      const name = url.pathname.slice(5);
      const body = req.method === 'POST' ? await readBody(req, name === 'guild/art' ? 6e6 : 1e6) : Object.fromEntries(url.searchParams);
      const r = await api.handle(name, req, body);
      if (name === 'roster' && r.ok) return sendRoster(res, r, reqLang(req, url));
      return sendJson(res, r.status || 200, trResponse(name, r, reqLang(req, url))); // английским игрокам — перевод (i18n.js)
    }
    // Вебхуки оплаты деньгами (20.11.2026, game/money.js): ЮKassa — проверка адреса отправителя и сам платёж из её API,
    // lava.top — ключ в заголовке X-Api-Key. Ответ — после разбора: не 2xx — провайдер пришлёт уведомление ещё раз
    const payHook = /^\/pay\/(yookassa|lava)$/.exec(url.pathname);
    if (payHook && req.method === 'POST') {
      const body = await readBody(req, 64e3);
      const r = await api.payHook(payHook[1], { body, ip: clientIp(req), headers: req.headers });
      return sendJson(res, r.status || 200, { ok: (r.status || 200) < 300 });
    }
    if (env.WEBHOOK_SECRET && url.pathname === `/tg/${env.WEBHOOK_SECRET}` && req.method === 'POST') {
      // Второй замок (02.12.2026): адрес верный, а секрета Telegram в заголовке нет или он не тот — не принимаем. Иначе
      // тот, кто узнал адрес, прислал бы подложную «оплату» или команду от имени админа. Тело запроса не читаем
      if (HOOK_TOKEN && !sameSecret(req.headers['x-telegram-bot-api-secret-token'], HOOK_TOKEN)) {
        console.error('вебхук: сообщение без второго секрета — отклонено');
        alert('webhook-token', '🛑 <b>Сообщение боту без второго секрета — не принято</b>\nЛибо кто-то узнал адрес бота и шлёт подделку (она не прошла), '
          + 'либо бот подключён без секрета — тогда он не слышит игроков: не работают оплата, /start и команды. Во втором случае подключи бота заново: '
          + '<code>node tools/setup-bot.js</code> (бот, запущенный ярлыком с компьютера, подключается сам при запуске).', { every: 30 * 60e3 });
        return send(res, 403, 'forbidden');
      }
      const update = await readBody(req);
      sendJson(res, 200, { ok: true });
      handleUpdate(update).catch((e) => { console.error('webhook:', e.message); serverError(e, 'вебхук бота'); });
      return;
    }
    // своя шапка гильдии: только пока она у гильдии (servedArt сверяет тип); с ?v= — навсегда в кэше браузера
    const gart = /^\/guild-art\/(\d{1,12})\.(png|jpg|gif|webp)$/.exec(url.pathname);
    if (gart) {
      const a = servedArt(db, Number(gart[1]), gart[2]);
      if (!a?.file || !fs.existsSync(a.file)) return send(res, 404, 'not found');
      res.writeHead(200, { 'content-type': a.type, 'content-length': fs.statSync(a.file).size,
        'cache-control': url.searchParams.has('v') ? 'public, max-age=31536000, immutable' : 'public, max-age=600' });
      return fs.createReadStream(a.file).pipe(res);
    }
    const shared = /^\/share\/(\d+)\.jpg$/.exec(url.pathname);
    if (shared) return serveShare(res, shared[1]);
    const ava = /^\/avatar\/(\d{1,15})\.jpg$/.exec(url.pathname);
    if (ava) return serveAvatar(res, ava[1], url.searchParams.has('v'));
    return serveStatic(req, res, url.pathname);
  } catch (e) {
    const lang = url.pathname.startsWith('/api/admin/') ? 'ru' : reqLang(req, url);
    if (e instanceof GameError) return sendJson(res, 200, { ok: false, error: tr(e.message, lang) });
    if (e?.status === 413) return sendJson(res, 413, { ok: false, error: tr('Слишком большой запрос', lang) });
    // Клиент оборвал связь, не дослав запрос (закрыл игру, пропала сеть посреди фонового опроса): чтение тела отдаёт
    // «aborted» (ECONNRESET, node:_http_server abortIncoming). Отвечать некому, и это не ошибка сервера — владельцу не пишем
    // (28.11.2026 он получил «🛑 Ошибка сервера · /api/duel/inbox — aborted» и спросил, что случилось). Обрывы исходящих
    // запросов сервера (Telegram, оплата) зовутся иначе («socket hang up», «read ECONNRESET») — о них пишем по-прежнему.
    if (e?.code === 'ECONNRESET' && e?.message === 'aborted') { if (!res.destroyed) res.destroy(); return; }
    console.error(e);
    serverError(e, url.pathname.startsWith('/tg/') ? '/tg/…' : url.pathname); // адрес вебхука — секрет: в оповещение не идёт
    if (res.headersSent) return res.destroy(); // ответ уже начат — второй раз заголовки не послать
    return sendJson(res, 500, { ok: false, error: tr('Ошибка сервера', lang) });
  }
});

server.listen(PORT, () => {
  console.log(`Игра запущена: http://localhost:${PORT}${env.DEV === '1' ? '  (режим разработки, вход без Telegram)' : ''}`);
  notifier.start(); // напоминания от бота (работают, только если есть BOT_TOKEN)
  // меню команд бота: Telegram требует от бота с оплатой /terms и поддержку (/paysupport, /support)
  if (env.BOT_TOKEN) botApi(env.BOT_TOKEN, 'setMyCommands', { commands: BOT_COMMANDS }).catch((e) => console.error('команды бота:', e.message));
  // английский профиль бота (меню команд, имя, описания) — только вместе с AUTO_EN (server/i18n.js) и только когда он
  // поменялся (meta bot_profile_en): имя Telegram разрешает менять нечасто
  const profileEn = JSON.stringify({ ...BOT_PROFILE_EN, commands: BOT_COMMANDS.map((c) => ({ ...c, description: tr(c.description, 'en') })) });
  if (env.BOT_TOKEN && AUTO_EN && getMeta(db, 'bot_profile_en') !== profileEn) {
    const p = JSON.parse(profileEn), en = { language_code: 'en' };
    Promise.all([
      botApi(env.BOT_TOKEN, 'setMyCommands', { commands: p.commands, ...en }),
      botApi(env.BOT_TOKEN, 'setMyName', { name: p.name, ...en }),
      botApi(env.BOT_TOKEN, 'setMyDescription', { description: p.description, ...en }),
      botApi(env.BOT_TOKEN, 'setMyShortDescription', { short_description: p.short_description, ...en }),
    ]).then(() => setMeta(db, 'bot_profile_en', profileEn)).catch((e) => console.error('английский профиль бота:', e.message));
  }
  warmTextAssets(); // код и стили — сразу сжатые (brotli дозревает в фоне)
  // запуск: после выкладки — какой коммит поднялся; частые запуски подряд — сервер падает и поднимается заново
  // 12.11.2026: и что нового с прошлого запуска — заголовки коммитов без слияний (по ним видно, что исправлено), не больше 8
  const git = (...args) => execFileSync('git', ['-C', ROOT, ...args], { encoding: 'utf8', timeout: 3000 }).trim();
  let commit = '', news = [];
  const prev = Number(getMeta(db, 'started_at')) || 0;
  try {
    commit = git('log', '-1', '--format=%h %s');
    const head = git('rev-parse', 'HEAD'), was = getMeta(db, 'started_commit');
    // с какого места: коммит прошлого запуска; его ещё не записывали (первый запуск с этой строкой) — по времени запуска
    const range = was && was !== head ? [`${was}..${head}`] : !was && prev ? [`--since=@${Math.floor(prev / 1000)}`, head] : null;
    if (range) news = git('log', '--no-merges', '--format=%s', '-n', '9', ...range).split('\n').filter(Boolean);
    setMeta(db, 'started_commit', head);
  } catch {}
  setMeta(db, 'started_at', String(Date.now()));
  const crash = prev && Date.now() - prev < 10 * 60e3;
  alert('start', `${crash ? '⚠️ <b>Сервер снова перезапущен</b> — прошлый запуск был меньше 10 минут назад' : '✅ <b>Сервер запущен</b>'}`
    + `${commit ? `\n${escHtml(commit.slice(0, 120))}` : ''}`
    + `${news.length ? `\n\n<b>Что нового:</b>\n${news.slice(0, 8).map((s) => `• ${escHtml(s.slice(0, 160))}`).join('\n')}${news.length > 8 ? '\n• и ещё' : ''}` : ''}`, { every: 0 });
  // второй секрет вебхука вписан, но Telegram такой не примет — замок не включён (telegram.js hookTokenOf)
  if (env.WEBHOOK_TOKEN && !HOOK_TOKEN) alert('webhook-token-bad', '⚠️ <b>Второй секрет вебхука не включён</b>: в строке WEBHOOK_TOKEN файла .env годятся только латинские буквы, цифры, «_» и «-» (до 256 знаков). '
    + 'Исправь строку, перезапусти сервер и подключи бота заново: <code>node tools/setup-bot.js</code>', { every: 0 });
  // подписка на канал: видит ли бот подписчиков (он должен быть администратором канала) — итог владельцу при каждом запуске
  if (channelGate) channelProbe((method, body) => botApi(env.BOT_TOKEN, method, body)).then((r) => {
    console.log(r.ok ? `подписка на канал @${r.channel}: бот видит подписчиков` : `подписка на канал @${r.channel} не проверяется: ${r.error}`);
    alert('channel-probe', r.ok ? `✅ Подписка на канал @${r.channel} проверяется: бот — администратор канала.`
      : `⚠️ <b>Подписка на канал @${r.channel} не проверяется</b> — игроков пускаю без неё. Сделай бота администратором канала. <code>${escHtml(r.error)}</code>`, { every: 0 });
  });
});
