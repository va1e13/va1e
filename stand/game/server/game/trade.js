// Обмен осколками: 1 к 1, одной редкости, «свободными» осколками. Между друзьями (TRADE.friendDays дней дружбы) и,
// с части «б» гильдий (15.11.2026, docs/gildii.md §8), между участниками одной гильдии (оба в ней GUILD.trade.days
// дней) — уровень аккаунта, остров и лимиты у обоих путей общие.
// Главная защита от твинков: отдать что-то, не получив равное взамен, нельзя.

import { TRADE, GUILD, RARITY, dayKey, weekKey, plural } from '../config.js';
import { CARD, POOL_ALL } from '../cards.js';
import { loadUser, saveUser } from '../db.js';
import { addShards, fail, freeShards, islandEver } from './user.js';
import { areFriends, friendSince } from './social.js';

const DAY = 86400e3;
const ago = (now) => now - TRADE.expireHours * 3600e3;

function expire(db, now) {
  db.prepare("UPDATE trades SET status = 'expired', updated_at = ? WHERE status = 'pending' AND created_at <= ?").run(now, ago(now));
}

// Гильдия, в которой состоят оба: { gid, level, readyAt } — readyAt: с какого времени им можно меняться в ней. Нет — null.
export function sharedGuild(db, aId, bId) {
  const rows = db.prepare('SELECT user_id, guild_id, joined_at FROM guild_members WHERE user_id IN (?, ?)').all(aId, bId);
  if (rows.length !== 2 || rows[0].guild_id !== rows[1].guild_id) return null;
  const g = db.prepare('SELECT level FROM guilds WHERE id = ?').get(rows[0].guild_id);
  return { gid: rows[0].guild_id, level: g?.level || 1, readyAt: Math.max(rows[0].joined_at, rows[1].joined_at) + GUILD.trade.days * DAY };
}

// Как этим двоим можно меняться: { via: 'guild', gid, level } или { via: 'friends' }. Нельзя — отказ с причиной.
// Оба пути открыты — берётся гильдия: с её уровня GUILD.trade.perkLevel комиссия меньше.
export function checkPair(db, a, b, now, { guild = true } = {}) {
  const g = guild ? sharedGuild(db, a.id, b.id) : null; // guild: false — обмен в гильдии этому игроку пока закрыт
  const friends = areFriends(db, a.id, b.id);
  const fReady = friends ? friendSince(db, a.id, b.id) + TRADE.friendDays * DAY : 0;
  let via = null;
  if (g && now >= g.readyAt) via = { via: 'guild', gid: g.gid, level: g.level };
  else if (friends && now >= fReady) via = { via: 'friends' };
  if (!via) {
    if (!g && !friends) fail(guild ? 'Меняться можно с друзьями и с участниками своей гильдии' : 'Меняться можно только с друзьями');
    const dg = g ? Math.ceil((g.readyAt - now) / DAY) : Infinity, df = friends ? Math.ceil((fReady - now) / DAY) : Infinity;
    if (dg <= df) {
      // меньше суток — часами (25.11.2026: писало «через 1 дн.», когда оставалось два часа)
      const ms = g.readyAt - now;
      fail(ms < DAY ? `Обмен в гильдии откроется через ${hoursLeft(ms)} ч.: оба должны пробыть в ней ${GUILD.trade.days} дн.`
        : `Обмен в гильдии откроется через ${dg} дн.: оба должны пробыть в ней ${GUILD.trade.days} дн.`);
    }
    fail(`Обмен откроется через ${df} дн. дружбы`);
  }
  for (const p of [a, b]) checkSelf(p, p === a ? 'Тебе' : via.via === 'guild' ? 'Участнику' : 'Другу');
  return via;
}

// Может ли игрок меняться сам по себе: уровень аккаунта и остров (у друзей и в гильдии одинаково). who — «Тебе», «Участнику»,
// «Другу». Доска обмена гильдии (19.11.2026) проверяет это и до того, как повесить объявление
export function checkSelf(p, who) {
  if (p.level < TRADE.minLevel) fail(`${who} нужен ${TRADE.minLevel}-й уровень аккаунта`);
  if (islandEver(p) < TRADE.minIsland) fail(`${who} нужно дойти до 2-го острова`); // дошёл хоть раз — сброс сезона обмен не закрывает
}

// Сколько обменов уже было — для шапки доски обмена (19.11.2026): сегодня [было, можно], Legendary сегодня, Mythic на неделе
export function limitsView(p, now) {
  const day = dayKey(now), week = weekKey(now), log = p.tradeLog || [];
  const today = log.filter((x) => x.day === day);
  return { day: [today.length, TRADE.perDay], legendary: [today.filter((x) => x.r === 'legendary').length, TRADE.legendaryPerDay],
    mythic: [log.filter((x) => x.r === 'mythic' && x.week === week).length, TRADE.mythicPerWeek] };
}

// Комиссия с каждой стороны: в гильдии с уровня GUILD.trade.perkLevel — меньше на perkCut
export const tradeFee = (rarity, via) => (via?.via === 'guild' && via.level >= GUILD.trade.perkLevel
  ? Math.round(TRADE.fee[rarity] * (1 - GUILD.trade.perkCut)) : TRADE.fee[rarity]);
// Не хватает искр на комиссию — сколько нужно и сколько есть (25.11.2026, жалоба на Mythic на доске гильдии: у игроков было
// 18 и 60 искр при комиссии 1500, а писало только «Комиссия за обмен — 1500 искр», и казалось, что обмен сломан)
export const feeFail = (fee, have) => fail(`Комиссия за обмен — ${fee} ${plural(fee, 'искра', 'искры', 'искр')}, у тебя ${have}`);
// Сколько часов осталось ждать (с округлением вверх, не меньше часа) — для сроков меньше суток
export const hoursLeft = (ms) => Math.max(1, Math.ceil(ms / 3600e3));
// «У друга» / «У участника» — в отказах про второго игрока
const whose = (via) => (via?.via === 'guild' ? 'У участника' : 'У друга');
const whom = (via) => (via?.via === 'guild' ? 'Участнику' : 'Другу');

// who — про кого отказ: «У тебя», «У друга», «У участника»
export function checkLimits(p, rarity, now, who) {
  const day = dayKey(now), week = weekKey(now);
  const log = (p.tradeLog || []).filter((x) => x.week === week || x.day === day);
  const today = log.filter((x) => x.day === day);
  if (today.length >= TRADE.perDay) fail(`${who} закончились обмены на сегодня (${TRADE.perDay} в день)`);
  if (rarity === 'legendary' && today.some((x) => x.r === 'legendary')) fail(`${who} уже был обмен Legendary сегодня`);
  if (rarity === 'mythic' && log.some((x) => x.r === 'mythic' && x.week === week)) fail(`${who} уже был обмен Mythic на этой неделе`);
}

export function logTrade(p, rarity, now) {
  p.tradeLog = [...(p.tradeLog || []).slice(-20), { day: dayKey(now), week: weekKey(now), r: rarity }];
}

export const tradableList = (p, rarity) => POOL_ALL.filter((c) => c.rarity === rarity && freeShards(p.cards[c.id]) > 0)
  .map((c) => ({ id: c.id, n: freeShards(p.cards[c.id]), unlocked: !!p.cards[c.id]?.u }));

// Сам обмен: a отдаёт осколок give и получает want, b — наоборот; у обоих комиссия fee и запись в лимиты.
// Всё проверено до вызова. b сохраняет вызвавший (или api.js, если b — игрок запроса).
export function swapShards(a, b, give, want, rarity, fee, now) {
  a.cards[give].s -= 1;
  b.cards[want].s -= 1;
  const unlockedA = addShards(a, want, 1);
  const unlockedB = addShards(b, give, 1);
  a.iskry -= fee;
  b.iskry -= fee;
  logTrade(a, rarity, now);
  logTrade(b, rarity, now);
  return { unlockedA, unlockedB };
}

export function tradeOptions(db, u, friendId, rarity, now, opts) {
  if (typeof rarity !== 'string' || !Object.hasOwn(RARITY, rarity)) fail('Нет такой редкости');
  const f = loadUser(db, friendId);
  if (!f) fail('Игрок не найден');
  let blocked = null, via = null;
  try { via = checkPair(db, u, f, now, opts); } catch (e) { blocked = e.message; }
  return { rarity, fee: tradeFee(rarity, via), feeFull: TRADE.fee[rarity], via: via?.via || null, blocked, nick: f.nick,
    mine: tradableList(u, rarity), theirs: tradableList(f, rarity) };
}

export function offerTrade(db, u, { to, give, want }, now, opts) {
  expire(db, now);
  const f = loadUser(db, Number(to));
  if (!f) fail('Игрок не найден');
  const cg = typeof give === 'string' ? CARD[give] : null, cw = typeof want === 'string' ? CARD[want] : null;
  if (!cg || !cw || cg.special || cw.special) fail('Нет такой карты');
  if (cg.rarity !== cw.rarity) fail('Меняться можно только осколками одной редкости');
  if (give === want) fail('Это одна и та же тянка');
  const via = checkPair(db, u, f, now, opts);
  checkLimits(u, cg.rarity, now, 'У тебя');
  if (freeShards(u.cards[give]) < 1) fail('Этого осколка нет (или он из награды — такие не обмениваются)');
  if (freeShards(f.cards[want]) < 1) fail(`${whose(via)} нет свободного осколка этой тянки`);
  const fee = tradeFee(cg.rarity, via);
  if (u.iskry < fee) feeFail(fee, u.iskry);
  // то же самое предложение тому же игроку, пока первое ждёт, — второй раз не отправить (19.11.2026: на стенде у игрока висели
  // три одинаковых)
  if (db.prepare("SELECT 1 FROM trades WHERE from_id = ? AND to_id = ? AND give = ? AND want = ? AND status = 'pending'").get(u.id, f.id, give, want)) fail('Такое предложение уже отправлено');
  const pending = db.prepare("SELECT COUNT(*) AS n FROM trades WHERE from_id = ? AND status = 'pending'").get(u.id).n;
  if (pending >= TRADE.maxPending) fail(`Не больше ${TRADE.maxPending} предложений одновременно`);
  const r = db.prepare("INSERT INTO trades (from_id, to_id, give, want, rarity, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)")
    .run(u.id, f.id, give, want, cg.rarity, now, now);
  return { id: Number(r.lastInsertRowid) };
}

export function acceptTrade(db, u, id, now, opts) {
  expire(db, now);
  const t = db.prepare('SELECT * FROM trades WHERE id = ?').get(id);
  if (!t || t.to_id !== u.id) fail('Предложение не найдено');
  if (t.status !== 'pending') fail('Предложение уже неактуально');
  const a = loadUser(db, t.from_id); // предложивший
  if (!a) fail('Игрок не найден');
  const via = checkPair(db, u, a, now, opts);
  checkLimits(u, t.rarity, now, 'У тебя');
  checkLimits(a, t.rarity, now, whose(via));
  if (freeShards(a.cards[t.give]) < 1) fail(`${whose(via)} этого осколка уже нет`);
  if (freeShards(u.cards[t.want]) < 1) fail('У тебя этого осколка уже нет (или он из награды)');
  const fee = tradeFee(t.rarity, via);
  if (u.iskry < fee) feeFail(fee, u.iskry);
  if (a.iskry < fee) fail(`${whom(via)} не хватает искр на комиссию`);
  // меняем по одному «свободному» осколку: a отдаёт give и получает want
  const r = swapShards(a, u, t.give, t.want, t.rarity, fee, now);
  saveUser(db, a);
  db.prepare("UPDATE trades SET status = 'done', updated_at = ? WHERE id = ?").run(now, id);
  return { got: t.give, gave: t.want, unlocked: r.unlockedB, theirUnlocked: r.unlockedA, fee };
}

export function declineTrade(db, u, id, now) {
  const t = db.prepare('SELECT * FROM trades WHERE id = ?').get(id);
  if (!t || (t.to_id !== u.id && t.from_id !== u.id)) fail('Предложение не найдено');
  if (t.status !== 'pending') return { ok: true };
  db.prepare('UPDATE trades SET status = ?, updated_at = ? WHERE id = ?').run(t.from_id === u.id ? 'cancelled' : 'declined', now, id);
  return { ok: true };
}

// Комиссия в строке предложения — та, что спишется при обмене: в общей гильдии с уровня GUILD.trade.perkLevel она
// меньше (тот же порядок, что в checkPair: открыты оба пути — берётся гильдия). guild: false — обмен в гильдии закрыт.
export function tradesView(db, u, now, { guild = true } = {}) {
  expire(db, now);
  const nickOf = (id) => db.prepare('SELECT nick FROM users WHERE id = ?').get(id)?.nick || '?';
  const feeOf = (t) => {
    const g = guild && t.status === 'pending' ? sharedGuild(db, t.from_id, t.to_id) : null;
    return tradeFee(t.rarity, g && now >= g.readyAt ? { via: 'guild', level: g.level } : null);
  };
  const row = (t) => ({ id: t.id, from: t.from_id, to: t.to_id, fromNick: nickOf(t.from_id), toNick: nickOf(t.to_id),
    give: t.give, want: t.want, rarity: t.rarity, fee: feeOf(t), status: t.status,
    expiresAt: t.created_at + TRADE.expireHours * 3600e3 });
  return {
    incoming: db.prepare("SELECT * FROM trades WHERE to_id = ? AND status = 'pending' ORDER BY created_at DESC").all(u.id).map(row),
    outgoing: db.prepare("SELECT * FROM trades WHERE from_id = ? AND status = 'pending' ORDER BY created_at DESC").all(u.id).map(row),
    recent: db.prepare("SELECT * FROM trades WHERE (from_id = ? OR to_id = ?) AND status != 'pending' ORDER BY updated_at DESC LIMIT 10").all(u.id, u.id).map(row),
    rules: TRADE,
  };
}

// Игрок ушёл из гильдии (вышел, исключён, гильдия распущена — game/guild.js): его предложения обмена, которые держались
// только на общей гильдии, снимаются — остаются те, что между друзьями с нужным стажем дружбы.
export function dropGuildOffers(db, uid, now) {
  const rows = db.prepare("SELECT id, from_id, to_id FROM trades WHERE status = 'pending' AND (from_id = ? OR to_id = ?)").all(uid, uid);
  for (const t of rows) {
    const other = t.from_id === uid ? t.to_id : t.from_id;
    const since = areFriends(db, uid, other) ? friendSince(db, uid, other) : null;
    if (since !== null && now - since >= TRADE.friendDays * DAY) continue;
    db.prepare("UPDATE trades SET status = 'cancelled', updated_at = ? WHERE id = ?").run(now, t.id);
  }
}
