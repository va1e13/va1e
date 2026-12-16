// Админка в игре (09.11.2026): админ находит игрока и выдаёт ему ресурс — окно «Админка» в профиле (app.js openAdmin).
// Админы те же, что у админки в боте: владелец OWNER_ID из .env и список meta 'admins' («👑 Админы» в /admin).
// Права проверяются на каждый запрос (api.js, needAdmin). Каждая выдача пишется в журнал meta 'admin_grants'
// (последние 200) — его видят все админы. Предел за раз — чтобы опечатка лишним нулём не ушла игроку.

import fs from 'node:fs';
import path from 'node:path';
import { RARITY, ISLANDS, TITLES, STAR_LEVEL_CAP, TRANSFORM, plural } from '../config.js';
import { CARD, isItemKind, isItemQ } from '../cards.js';
import { getMeta, setMeta, loadUser } from '../db.js';
import { LOOKS, SEASON_LOOKS } from '../../public/cosmetics.js';
import { shownPhoto } from '../avatars.js';
import { fail, islandIndex, addShards, grantFullCard, addClaim, addTitle, addXp, recalcPower, subActive, hasAutoBattle, altArt } from './user.js';
import { ensureSeason, seasonId } from './season.js';
import { unlockedLooks } from './progress.js';
import { purchasesOf } from './payments.js';
import { memberOf, addGuildXp, hasGuildWait, clearGuildWait } from './guild.js';
import { BETA_KEYS, readBeta, writeBeta } from './beta.js';
import { addItem, itemName, itemsView } from './items.js';
import { addTokens, tokensOf, closeWeek } from './guild-loot.js';
import { forceWar, endWarNow, warTick } from './guild-war.js';
import { removeGuildArt } from './guild-art.js';
import { adCode } from './analytics.js';

// Что можно выдать — в этом порядке кнопки в окне. max — предел за раз; minus — можно и снять (не ниже нуля);
// card / rarity / frame / title / item — что ещё нужно выбрать (item — вид и качество вещи). Без max — выдаётся одна штука.
export const ADMIN_KINDS = [
  { id: 'iskry', label: 'Искры', max: 1000000, minus: true },
  { id: 'verse', label: 'Крутки баннера', max: 1000, minus: true },
  { id: 'std', label: 'Крутки стандартного', max: 1000, minus: true },
  { id: 'essence', label: 'Эссенция', max: 100000, minus: true },
  { id: 'shards', label: 'Осколки тянки', max: 1000, card: true },
  { id: 'card', label: 'Тянка целиком', max: 10, card: true },
  { id: 'pick', label: 'Тянка на выбор', max: 10, rarity: true },
  // вещи для карт (game/items.js): до части «г» гильдий это единственный источник; минус снимает только свободные
  { id: 'item', label: 'Вещь для тянки', max: 99, minus: true, item: true },
  { id: 'xp', label: 'Опыт', max: 1000000 },
  { id: 'pass', label: 'Очки пропуска', max: 100000 },
  { id: 'guildxp', label: 'Опыт гильдии игрока', max: 100000 },
  { id: 'guildwait', label: 'Снять паузу гильдии', verb: 'Снять паузу' }, // verb — подпись кнопки вместо «Выдать»
  // своя шапка гильдии (картинка или гифка, game/guild-art.js): неприличную — убрать, гильдия снова с нарисованной
  { id: 'guildart', label: 'Шапка гильдии игрока: убрать', verb: 'Убрать шапку' },
  // гильдии, часть «г»: жетоны и кнопки для проверок — не ждать понедельника и расписания битв (docs/gildii.md §4, §9)
  { id: 'gtok', label: 'Жетоны гильдии', max: 100000, minus: true },
  // очки активности от имени игрока: опыт гильдии, его вклад и очки сундука недели (сундук открывает тот, кто принёс
  // за неделю GUILD.chest.minPoints, — «Опыт гильдии игрока» вклада не даёт, и проверить сундук им нельзя)
  { id: 'gpts', label: 'Очки гильдии от игрока (в сундук недели)', max: 5000 },
  { id: 'gweek', label: 'Сундук гильдии: закрыть неделю', verb: 'Закрыть неделю' },
  { id: 'gwar', label: 'Битва гильдии: начать сейчас', verb: 'Начать битву' },
  { id: 'gwarend', label: 'Битва гильдии: закончить сейчас', verb: 'Закончить битву' },
  { id: 'premium', label: 'Премиум-пропуск' },
  { id: 'sub', label: 'Подписка «Блеск»', max: 365, unit: 'дней' },
  { id: 'auto', label: 'Автобой' },
  { id: 'frame', label: 'Рамка', frame: true },
  { id: 'title', label: 'Титул', title: true },
];
const KIND = Object.fromEntries(ADMIN_KINDS.map((k) => [k.id, k]));
// Рамки: три за друзей и сезон (FRAMES в app.js) и рамки-образы (public/cosmetics.js) — те, что игроки открывают сами
// и рамки сезонов за 20-й уровень премиума (SEASON_LOOKS: «Сезонная», со 2-го сезона — look-season-N)
const FRAME_NAMES = { friend: 'Дружеская', anim: 'Неоновая', guild: 'Гильдейская', ...Object.fromEntries(SEASON_LOOKS.map((s) => [s.frame, s.frameName])), ...Object.fromEntries(LOOKS.map((l) => [l.id, l.name])) };

const LOG_KEY = 'admin_grants';
const LOG_MAX = 200;
const readJson = (s, fallback) => { try { return s ? JSON.parse(s) : fallback; } catch { return fallback; } };
const num = (n) => Number(n).toLocaleString('ru-RU');

export function isAdminId(db, env, id) {
  const owner = Number(env.OWNER_ID) || null;
  if (owner !== null && id === owner) return true;
  return readJson(getMeta(db, 'admins'), []).some((a) => a.id === id);
}

export const adminLog = (db, limit = 30) => readJson(getMeta(db, LOG_KEY), []).slice(0, limit);
export function logGrant(db, entry) {
  const list = readJson(getMeta(db, LOG_KEY), []);
  list.unshift(entry);
  setMeta(db, LOG_KEY, JSON.stringify(list.slice(0, LOG_MAX)));
}

// Игрок глазами админа: кто это и что у него уже есть (с db — и покупки за Stars, для возврата звёзд)
export function adminPlayer(p, now = Date.now(), db = null) {
  return {
    id: p.id, nick: p.nick, username: p.tg?.username || '', first: p.tg?.first || '',
    level: p.level, trophies: p.trophies, island: ISLANDS[islandIndex(p.trophies)].name,
    iskry: p.iskry, tickets: { verse: p.tickets.verse, std: p.tickets.std }, essence: p.essence || 0,
    cards: Object.values(p.cards).filter((e) => e.u).length, items: itemsView(p).n, gtok: tokensOf(p),
    premium: !!(p.season?.premium && p.season.id === seasonId(now)), sub: subActive(p, now) ? p.sub.until : null, auto: hasAutoBattle(p),
    frames: [...new Set([...(p.profile.frames || []), ...unlockedLooks(p)])], titles: p.profile.titles || [],
    avatar: p.profile.avatar, avatarAlt: altArt(p.cards[p.profile.avatar]) ? 1 : 0, photo: shownPhoto(p),
    lastSeen: p.lastSeen,
    ...(db ? { purchases: purchasesOf(db, p.id) } : {}),
  };
}

// Поиск: id целиком, @ник в Telegram, ник в игре (часть, без учёта регистра). Сначала точные совпадения.
export function adminFind(db, q, now = Date.now()) {
  const s = String(q ?? '').trim().slice(0, 64);
  if (!s) fail('Впиши ник, @ник или id');
  const low = s.replace(/^@/, '').toLowerCase();
  const rank = (r) => {
    const nick = String(r.nick || '').toLowerCase(), un = String(r.un || '').toLowerCase();
    if (/^\d+$/.test(s) && Number(r.id) === Number(s)) return 0;
    if (un && un === low) return 1;
    if (nick === low) return 2;
    if (!s.startsWith('@') && nick.includes(low)) return 3;
    if (un && un.includes(low)) return 4;
    return -1;
  };
  const rows = db.prepare("SELECT id, nick, json_extract(data, '$.tg.username') AS un FROM users").all();
  const found = rows.map((r) => [rank(r), Number(r.id)]).filter(([k]) => k >= 0).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, 20);
  return { list: found.map(([, id]) => loadUser(db, id)).filter(Boolean).map((p) => adminPlayer(p, now, db)) };
}

// Выдать ресурс игроку u (меняет u, сохраняет вызывающий). Возвращает { text } — строку для журнала и уведомления.
export function adminGrant(db, u, body, now = Date.now()) {
  const k = KIND[body?.kind] || fail('Нет такого ресурса');
  let n = 1;
  if (k.max) {
    n = Math.trunc(Number(body.n));
    if (!Number.isFinite(n) || n === 0) fail(k.minus ? 'Сколько выдать? Минус — снять' : 'Сколько выдать?');
    if (n < 0 && !k.minus) fail('Это можно только выдать');
    if (Math.abs(n) > k.max) fail(`За раз — не больше ${num(k.max)}`);
  }
  const id = k.card ? String(body.card || '') : null;
  if (k.card && !CARD[id]) fail('Выбери тянку');
  // с минусом — не ниже нуля; в журнал идёт, сколько на самом деле прибавилось или снялось
  const add = (o, key) => { const was = o[key] || 0; o[key] = Math.max(0, was + n); return o[key] - was; };
  const signed = (d) => (d < 0 ? `−${num(-d)}` : `+${num(d)}`);
  const times = n > 1 ? ` ×${n}` : '';
  let text;
  switch (k.id) {
    case 'iskry': { const d = add(u, 'iskry'); text = `${signed(d)} ${plural(d, 'искра', 'искры', 'искр')}`; break; }
    case 'verse': { const d = add(u.tickets, 'verse'); text = `${signed(d)} ${plural(d, 'крутка', 'крутки', 'круток')} баннера`; break; }
    case 'std': { const d = add(u.tickets, 'std'); text = `${signed(d)} ${plural(d, 'крутка', 'крутки', 'круток')} стандартного`; break; }
    case 'essence': { const d = add(u, 'essence'); text = `${signed(d)} эссенции`; break; }
    case 'shards': {
      const opened = addShards(u, id, n);
      text = `+${num(n)} ${plural(n, 'осколок', 'осколка', 'осколков')}: ${CARD[id].name}${opened ? ' (открылась)' : ''}`;
      break;
    }
    case 'card': { for (let i = 0; i < n; i++) grantFullCard(u, id); text = `${CARD[id].name} целиком${times}`; break; }
    case 'pick': {
      const r = RARITY[body.rarity] ? body.rarity : fail('Выбери редкость');
      for (let i = 0; i < n; i++) addClaim(u, { rarity: r, full: true }, 'admin');
      text = `${RARITY[r].label} на выбор${times}`;
      break;
    }
    case 'item': { // вещь для карты: вид и качество — body.item и body.q; снять можно только свободные
      const kind = body.item, q = body.q;
      if (!isItemKind(kind) || !isItemQ(q)) fail('Выбери вещь');
      const d = addItem(u, kind, q, n);
      if (!d) fail('Свободных таких вещей у игрока нет');
      text = `${d < 0 ? 'Снята вещь' : 'Вещь'}: ${itemName(kind, q)}${Math.abs(d) > 1 ? ` ×${Math.abs(d)}` : ''}`;
      break;
    }
    case 'xp': { addXp(u, n); text = `+${num(n)} опыта`; break; }
    case 'guildxp': { // опыт гильдии, в которой состоит игрок, — без вклада участника (game/guild.js)
      const m = memberOf(db, u.id) || fail('Игрок не в гильдии');
      addGuildXp(db, m.guild_id, null, n, now);
      text = `+${num(n)} опыта гильдии`;
      break;
    }
    case 'guildwait': { // пауза после выхода из гильдии или исключения (GUILD.rejoinHours) и запрет на возврат в
      // гильдию, которая начала битву без него (GUILD.rejoinSameDays): игрок снова может вступать куда угодно
      if (!hasGuildWait(u, now)) fail('Паузы нет: игрок и так может вступать в гильдии');
      clearGuildWait(u);
      text = 'Снята пауза после выхода из гильдии';
      break;
    }
    case 'guildart': {
      const m = memberOf(db, u.id) || fail('Игрок не в гильдии');
      if (!removeGuildArt(db, m.guild_id)) fail('У гильдии нет своей шапки');
      text = 'Своя шапка гильдии убрана';
      break;
    }
    case 'gtok': { const d = addTokens(u, n); text = `${signed(d)} ${plural(d, 'жетон', 'жетона', 'жетонов')} гильдии`; break; }
    case 'gpts': { // как очки активности самого игрока: опыт гильдии, вклад участника, очки этой недели
      const m = memberOf(db, u.id) || fail('Игрок не в гильдии');
      addGuildXp(db, m.guild_id, u.id, n, now);
      text = `+${num(n)} ${plural(n, 'очко', 'очка', 'очков')} гильдии от игрока`;
      break;
    }
    case 'gweek': { // очки этой недели становятся «прошлой неделей»: сундук можно открыть сразу
      const m = memberOf(db, u.id) || fail('Игрок не в гильдии');
      text = `Неделя сундука закрыта: у гильдии ${num(closeWeek(db, m.guild_id, now))} очков`;
      break;
    }
    case 'gwar': { // битва гильдии игрока против гильдии ботов — вне расписания и при любом числе участников
      const m = memberOf(db, u.id) || fail('Игрок не в гильдии');
      forceWar(db, m.guild_id, now, undefined, u.id);
      text = 'Битва гильдии начата (против ботов)';
      break;
    }
    case 'gwarend': { // идущая битва заканчивается сейчас, итог подводится сразу
      const m = memberOf(db, u.id) || fail('Игрок не в гильдии');
      endWarNow(db, m.guild_id, now);
      warTick(db, now, u, { open: false });
      text = 'Битва гильдии закончена, итог подведён';
      break;
    }
    case 'pass': {
      ensureSeason(db, u, now);
      add(u.season, 'points');
      text = `+${num(n)} ${plural(n, 'очко', 'очка', 'очков')} пропуска`;
      break;
    }
    case 'premium': {
      ensureSeason(db, u, now);
      if (u.season.premium) fail('Премиум-пропуск уже есть');
      u.season.premium = true;
      text = 'Премиум-пропуск сезона';
      break;
    }
    case 'sub': {
      u.sub = { ...(u.sub || {}), until: Math.max(now, u.sub?.until || 0) + n * 86400e3 };
      text = `Подписка «Блеск» +${n} ${plural(n, 'день', 'дня', 'дней')}`;
      break;
    }
    case 'auto': {
      if (hasAutoBattle(u)) fail('Автобой уже есть');
      u.purchases.autoBattle = true;
      text = 'Автобой';
      break;
    }
    case 'frame': {
      const f = String(body.frame || '');
      if (!FRAME_NAMES[f]) fail('Выбери рамку');
      if ((u.profile.frames || []).includes(f) || unlockedLooks(u).includes(f)) fail('Эта рамка уже есть');
      u.profile.frames.push(f);
      text = `Рамка «${FRAME_NAMES[f]}»`;
      break;
    }
    case 'title': {
      const t = String(body.title || '');
      if (!TITLES[t]) fail('Выбери титул');
      if (u.profile.titles.includes(t)) fail('Этот титул уже есть');
      addTitle(u, t);
      text = `Титул «${TITLES[t]}»`;
      break;
    }
  }
  if (k.card) recalcPower(u);
  return { text };
}

// ---------- уровень своей тянки (06.12.2026) ----------
// Тестер Андрей через Кента: «Можно ли в тест-боте сделать выбор уровня карты? Например, нажимаешь на карточку, вводишь
// число, и карта становится нужного уровня». Хозяин игры выбрал «9б — только админам»: в любом боте, каждая правка — в
// журнал админки, тестеру — админка через /admin. Админ ставит уровень своей открытой тянке в её карточке (app.js
// admLevelHtml, запрос admin/level). Звёзды — сколько нужно для этого уровня (потолки STAR_LEVEL_CAP): 1–10 — одна, 41–50 —
// пять, с 51-го — Преображение (красно-чёрные: 51–60 — первая … 91–100 — пятая; переход через него даёт второй арт и титул,
// как transform в progress.js), ниже 51-го — снова без него. Искры, осколки и эссенция не тратятся и не возвращаются.
// Титулы за звёзды — как у всех: checkTitles после запроса (10 звёзд — «Абсолют» и его награда, один раз на аккаунт).
export const LEVEL_TOP = STAR_LEVEL_CAP[STAR_LEVEL_CAP.length - 1];
export const starsFor = (lv) => STAR_LEVEL_CAP.findIndex((cap) => cap >= lv) + 1;
export function adminSetLevel(u, body) {
  const id = body?.card;
  if (typeof id !== 'string' || !CARD[id]) fail('Нет такой карты');
  const e = u.cards[id];
  if (!e?.u) fail('Эта карта ещё не открыта');
  const lv = Number(body.level);
  if (!Number.isInteger(lv) || lv < 1 || lv > LEVEL_TOP) fail(`Уровень — целое число от 1 до ${LEVEL_TOP}`);
  const st = starsFor(lv);
  if (e.lv === lv && e.st === st) fail('Она уже такая');
  const was = { lv: e.lv, st: e.st };
  e.lv = lv;
  e.st = st;
  if (st > 5 && was.st <= 5) { e.art = 2; addTitle(u, TRANSFORM.title); }
  recalcPower(u);
  const stars = (s) => (s > 5 ? `Преображение ${s - 5}★` : `${s}★`);
  return { text: `${CARD[id].name}: уровень ${was.lv} → ${lv}, ${stars(was.st)} → ${stars(st)}` };
}

// ---------- закрытый тест (game/beta.js) ----------
// Вкладка «Тест» в админке: что сейчас на закрытом тесте (открыто всем или нет) и список тестеров. Админы видят новое
// и без списка. Все действия пишутся в общий журнал админки (api.js).
const BETA_LABELS = { guild: 'Гильдии', guildb: 'Гильдии: обмен и бои', items: 'Вещи для карт', gwar: 'Гильдии: битвы, сундук и лавка' };
const BETA_MAX = 300; // тестеров в списке
const betaLabel = (k) => BETA_LABELS[k] || k;

export function betaView(db, gate, now = Date.now()) {
  const s = readBeta(db);
  return {
    gate, // закрытый тест включён на этом сервере; нет (разработка) — новое видят все
    features: BETA_KEYS.map((k) => ({ id: k, label: betaLabel(k), open: s.open[k] })),
    testers: s.testers.map((id) => loadUser(db, id)).filter(Boolean).map((p) => adminPlayer(p, now)),
  };
}

// Добавить тестера: body.id — номер игрока (выбран из списка), иначе body.q — ник в игре, @ник в Telegram или id.
// Нашёлся один — добавлен; несколько — отдаём список на выбор (found), никого не добавляя.
export function betaAdd(db, body, now = Date.now()) {
  let p = null;
  if (typeof body?.id === 'number') {
    p = (Number.isSafeInteger(body.id) && body.id > 0 && loadUser(db, body.id)) || fail('Игрок не найден');
  } else {
    const list = adminFind(db, body?.q, now).list;
    if (!list.length) fail('Никого не нашли');
    if (list.length > 1) return { found: list };
    p = loadUser(db, list[0].id);
  }
  const s = readBeta(db);
  if (s.testers.includes(p.id)) fail('Этот игрок уже тестер');
  if (s.testers.length >= BETA_MAX) fail(`Тестеров — не больше ${BETA_MAX}`);
  s.testers.push(p.id);
  writeBeta(db, s);
  return { text: 'Закрытый тест: добавлен в тестеры', to: p.id, toNick: p.nick };
}

export function betaRemove(db, id) {
  const s = readBeta(db);
  if (typeof id !== 'number' || !s.testers.includes(id)) fail('Этого игрока нет в тестерах');
  s.testers = s.testers.filter((x) => x !== id);
  writeBeta(db, s);
  return { text: 'Закрытый тест: убран из тестеров', to: id, toNick: loadUser(db, id)?.nick || String(id) };
}

// Открыть раздел всем игрокам или снова оставить только тестерам
export function betaOpen(db, key, open) {
  if (typeof key !== 'string' || !BETA_KEYS.includes(key)) fail('Нет такого раздела');
  if (typeof open !== 'boolean') fail('Открыть или закрыть?');
  const s = readBeta(db);
  if (s.open[key] === open) fail(open ? 'Уже открыто всем' : 'Уже только у тестеров');
  s.open[key] = open;
  writeBeta(db, s);
  return { text: `${betaLabel(key)}: ${open ? 'открыто всем игрокам' : 'снова только тестерам'}`, toNick: 'все игроки' };
}

// Рекламный пост с кнопкой (24.11.2026, хозяин игры: «сделай не сообщение с гиперссылкой а кнопку под постом и сделай ссылку
// с проверкой переходов для конкретного бота у которого будем брать рассылку»). Ролик — public/visuals/promo/ad-gameplay.mp4
// (GIF геймплея 720×1280, исходник — E:\uwu-trial\posts\2026-11-24), текст — promo/telegram/ad-post.html (HTML Telegram,
// подпись — до 1024 знаков; поменять текст — правка файла), кнопка — t.me/<бот>?start=ad_<код>: переходы по ней считает
// analytics.js (adStart, adStats). Отправляет api.js (admin/adpost) — админу в личку, оттуда его пересылают.
export const AD_POST_FILE = path.join(import.meta.dirname, '..', '..', 'promo', 'telegram', 'ad-post.html');
export const AD_VIDEO = '/visuals/promo/ad-gameplay.mp4?v=1';
export const AD_BUTTON = '🎮 Играть бесплатно';
export function adPost(env, code, base) {
  const c = adCode(`ad_${String(code ?? '').trim().replace(/^ad_/i, '')}`);
  if (!c) fail('Код ссылки — латинские буквы, цифры и «_», до 24 знаков');
  if (!env.BOT_USERNAME) fail('В .env нет BOT_USERNAME — не из чего собрать ссылку');
  if (!base) fail('Нет адреса игры (https) — ролик боту не отдать');
  const link = `https://t.me/${env.BOT_USERNAME}?start=ad_${c}`;
  const caption = fs.readFileSync(AD_POST_FILE, 'utf8').trim();
  return { code: c, link, msg: { animation: new URL(AD_VIDEO, base).href, caption, parse_mode: 'HTML',
    reply_markup: { inline_keyboard: [[{ text: AD_BUTTON, url: link }]] } } };
}

// Игроки одной рекламной ссылки — каждый по отдельности (04.12.2026, хозяин игры: «создай специальную реф ссылку для тик ток
// акка, чтобы можно было следить за каждым игроком который по ней начал играть»). adStats считает их только числами; здесь —
// кто пришёл (ad_players: новичок, впервые открывший игру по этой ссылке), когда, когда заходил последний раз, сколько разных
// дней играл, уровень, кубки и остров, бои и победы, обучение, открытые тянки и сколько звёзд заплатил. Свежие — первыми,
// не больше AD_LIST (сколько всего — total); waiting — нажали «Старт» новыми, а игру так и не открыли.
export const AD_LIST = 300;
export function adPlayers(db, code, now = Date.now()) {
  const c = adCode(`ad_${String(code ?? '').trim().replace(/^ad_/i, '')}`);
  if (!c) fail('Код ссылки — латинские буквы, цифры и «_», до 24 знаков');
  const total = db.prepare('SELECT count(*) AS c FROM ad_players WHERE code = ?').get(c).c;
  const waiting = db.prepare(`SELECT count(*) AS c FROM ad_starts s WHERE s.code = ? AND s.was_player = 0
    AND NOT EXISTS (SELECT 1 FROM ad_players p WHERE p.user_id = s.user_id)`).get(c).c;
  const rows = db.prepare('SELECT user_id AS id, at FROM ad_players WHERE code = ? ORDER BY at DESC, user_id DESC LIMIT ?').all(c, AD_LIST);
  const days = db.prepare('SELECT count(*) AS c FROM activity WHERE user_id = ?');
  const steps = db.prepare('SELECT kind FROM milestones WHERE user_id = ?');
  const paid = db.prepare("SELECT coalesce(sum(stars), 0) AS s, count(*) AS n FROM transactions WHERE user_id = ? AND kind IN ('payment', 'renewal')");
  const players = [];
  for (const r of rows) {
    const p = loadUser(db, r.id);
    if (!p) continue;
    const ms = new Set(steps.all(r.id).map((m) => m.kind));
    const pay = paid.get(r.id);
    players.push({
      id: p.id, nick: p.nick, username: p.tg?.username || '', at: r.at, lastSeen: p.lastSeen, days: days.get(r.id).c,
      level: p.level, trophies: p.trophies, island: ISLANDS[islandIndex(p.trophies)].name,
      battles: p.stats?.battles || 0, wins: p.stats?.wins || 0, cards: Object.values(p.cards || {}).filter((e) => e.u).length,
      tutorial: ms.has('tutorial') ? 'done' : ms.has('skip') ? 'skip' : null, pulled: ms.has('pull'),
      paid: pay.s, buys: pay.n,
    });
  }
  return { code: c, total, waiting, players, now };
}
