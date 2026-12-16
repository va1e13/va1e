// Гильдии, часть «г» (15.11.2026, docs/gildii.md §4; числа — GUILD.chest и GUILD.shop): жетоны гильдии, недельный
// сундук и лавка. Битва гильдий — guild-war.js.
//
// Жетоны — валюта игрока (u.gtok): остаются у него и после выхода из гильдии, тратятся только в лавке гильдии.
// Сундук недели: гильдия копит очки активности с понедельника 00:00 МСК (счёт ведёт addGuildXp в guild.js); в
// понедельник неделя закрывается, и сундук достигнутой ступени может открыть каждый, кто сам принёс не меньше
// GUILD.chest.minPoints очков, — всю следующую неделю, по кнопке. Фоновых таймеров нет: «прошлая неделя» читается из
// тех же счётчиков (weekLast). Лавка: вещи за жетоны, набор на неделю — свой у каждой гильдии.

import { GUILD, ITEMS, weekKey, prevWeekKey, weekStart } from '../config.js';
import { ITEM_KINDS } from '../cards.js';
import { fail, randInt, altArt } from './user.js';
import { addItem, itemsView } from './items.js';
import { isItemKind, isItemQ } from '../cards.js';
import { loadUser } from '../db.js';
import { shownPhoto } from '../avatars.js';
import { myGuild, memberOf, weekNow, weekLast, chatChestNote, chatEvent, setData } from './guild.js';
import { sendGiftMail } from './mail.js';

const C = GUILD.chest, SHOP = GUILD.shop, WEEK = 7 * 86400e3;

export const tokensOf = (u) => (Number.isInteger(u.gtok) && u.gtok > 0 ? u.gtok : 0);
// n < 0 — снять, не ниже нуля; возвращает, сколько на самом деле прибавилось или снялось
export function addTokens(u, n) {
  const was = tokensOf(u);
  u.gtok = Math.max(0, was + Math.trunc(Number(n) || 0));
  return u.gtok - was;
}

// Вещь в награду (сундук, битва): вид — любой, качество — по шансам odds = [доля +4%, +7%, +10%]
export function dropItem(u, odds) {
  let r = randInt(1e6) / 1e6, q = 1;
  for (let i = 0; i < odds.length; i++) { q = i + 1; if (r < odds[i]) break; r -= odds[i]; }
  q = Math.min(q, ITEMS.pct.length);
  const kind = ITEM_KINDS[randInt(ITEM_KINDS.length)];
  addItem(u, kind, q, 1);
  return { kind, q };
}

// ---------- сундук недели ----------
const tierOf = (pts) => { let t = 0; C.tiers.forEach((need, i) => { if (pts >= need) t = i + 1; }); return t; };
const richK = (level) => C.rich.reduce((k, r) => (level >= r.level ? r.k : k), 1);
const chestTokens = (tier, level) => (tier ? Math.round(C.tokens[tier - 1] * richK(level)) : 0);

// m — строка участника, g — строка гильдии. last — сундук прошлой недели, если он положен этому игроку (иначе null)
export function chestView(m, g, now = Date.now()) {
  const wk = weekKey(now), pk = prevWeekKey(now);
  const lastPts = weekLast(g, wk, pk, 'wpts', 'pwpts'), lastMine = weekLast(m, wk, pk, 'wxp', 'pwxp');
  const lt = tierOf(lastPts);
  return {
    pts: weekNow(g, wk, 'wpts'), mine: weekNow(m, wk, 'wxp'), tier: tierOf(weekNow(g, wk, 'wpts')),
    tiers: C.tiers, tokens: C.tiers.map((_, i) => chestTokens(i + 1, g.level)), itemFrom: C.itemFrom, need: C.minPoints,
    endsAt: weekStart(now) + WEEK,
    last: lt && lastMine >= C.minPoints
      ? { tier: lt, pts: lastPts, mine: lastMine, tokens: chestTokens(lt, g.level), item: lt >= C.itemFrom, claimed: m.chest_week === pk } : null,
  };
}

export function claimChest(db, u, now = Date.now()) {
  const { m, g } = myGuild(db, u);
  const v = chestView(m, g, now).last;
  if (!v) fail('Сундука за прошлую неделю нет');
  if (v.claimed) fail('Этот сундук уже открыт');
  db.prepare('UPDATE guild_members SET chest_week = ? WHERE user_id = ?').run(prevWeekKey(now), u.id);
  addTokens(u, v.tokens);
  const item = v.item ? dropItem(u, C.itemQ[Math.min(v.tier - C.itemFrom, C.itemQ.length - 1)]) : null;
  chatChestNote(db, g.id, u.id, prevWeekKey(now), now); // первому открывшему — строка в ленте: остальным напоминание
  return { chest: { tier: v.tier, tokens: v.tokens, item } };
}

// Закрыть неделю сейчас (тест из админки): очки текущей недели гильдии и участников становятся «прошлой неделей» —
// сундук можно открыть, не дожидаясь понедельника. Прежняя отметка «сундук открыт» снимается.
export function closeWeek(db, gid, now = Date.now()) {
  const wk = weekKey(now), pk = prevWeekKey(now);
  const g = db.prepare('SELECT * FROM guilds WHERE id = ?').get(gid);
  if (!g) return 0;
  const pts = weekNow(g, wk, 'wpts');
  if (pts > 0) setData(db, gid, (d) => { if (!d.best || pts > d.best.pts) d.best = { pts, week: wk }; }); // летопись: лучшая неделя
  db.prepare('UPDATE guilds SET pweek = ?, pwpts = ?, week = ?, wpts = 0 WHERE id = ?').run(pk, pts, wk, gid);
  db.prepare(`UPDATE guild_members SET pwxp = CASE WHEN week = ? THEN wxp ELSE 0 END, pweek = ?, wxp = 0, week = ?, chest_week = ''
    WHERE guild_id = ?`).run(wk, pk, wk, gid);
  return pts;
}

// ---------- лавка ----------
// Порядок видов вещей по местам лавки на эту неделю — свой у каждой гильдии; считается из номера гильдии и недели,
// в базе не хранится
function shopKinds(gid, wk) {
  const kinds = ITEM_KINDS.slice();
  let s = (Math.imul(gid | 0, 2654435761) ^ Math.imul(Number(wk.slice(1)) | 0, 40503)) >>> 0;
  for (let i = kinds.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
  }
  return kinds;
}
export function shopView(u, g, now = Date.now()) {
  const wk = weekKey(now), kinds = shopKinds(g.id, wk);
  const got = u.gshop?.week === wk && Array.isArray(u.gshop.got) ? u.gshop.got : [];
  const boxes = u.gshop?.week === wk ? Number(u.gshop.box) || 0 : 0;
  return {
    open: g.level >= SHOP.places[0], level: SHOP.places[0], endsAt: weekStart(now) + WEEK,
    places: SHOP.places.map((lv, i) => ({ i, kind: kinds[i % kinds.length], q: SHOP.q[i], price: SHOP.price[SHOP.q[i] - 1], level: lv, open: g.level >= lv, bought: got.includes(i) })),
    // шкатулка с вещью (19.11.2026): цена, шансы качества, сколько осталось на этой неделе
    box: { price: SHOP.box.price, q: SHOP.box.q, perWeek: SHOP.box.perWeek, left: Math.max(0, SHOP.box.perWeek - boxes) },
  };
}

// Купить вещь с места лавки. body: { i } — номер места с нуля
export function buyShop(db, u, body, now = Date.now()) {
  const { g } = myGuild(db, u);
  const i = body.i;
  if (!Number.isInteger(i) || !(i >= 0) || !(i < SHOP.places.length)) fail('Нет такого места в магазине');
  const p = shopView(u, g, now).places[i];
  if (!p.open) fail(`Это место магазина откроется на ${p.level}-м уровне гильдии`);
  if (p.bought) fail('На этой неделе эта вещь уже куплена');
  if (tokensOf(u) < p.price) fail('Не хватает жетонов гильдии');
  addTokens(u, -p.price);
  const wk = weekKey(now);
  if (u.gshop?.week !== wk || !Array.isArray(u.gshop.got)) u.gshop = { week: wk, got: [] };
  u.gshop.got.push(i);
  addItem(u, p.kind, p.q, 1);
  return { bought: { i, kind: p.kind, q: p.q, price: p.price } };
}

// Подарок соклановцу (19.11.2026, магазин гильдии, третья пачка): вещь с места витрины за жетоны уходит участнику своей
// гильдии письмом в почту (забирает сам); с места — одна покупка в неделю: себе или в подарок (запас вещей недели прежний).
// В чат гильдии — строка события «gift»
export function giftShop(db, u, body, now = Date.now()) {
  const { g } = myGuild(db, u);
  const i = body?.i;
  if (!Number.isInteger(i) || !(i >= 0) || !(i < SHOP.places.length)) fail('Нет такого места в магазине');
  const to = Number(body?.to);
  if (!Number.isSafeInteger(to) || to <= 0) fail('Выбери, кому подарить');
  if (to === u.id) fail('Себе — обычной покупкой');
  const tm = memberOf(db, to);
  if (!tm || tm.guild_id !== g.id) fail('Этот игрок не в твоей гильдии');
  const r = loadUser(db, to) || fail('Игрок не найден');
  const p = shopView(u, g, now).places[i];
  if (!p.open) fail(`Это место магазина откроется на ${p.level}-м уровне гильдии`);
  if (p.bought) fail('На этой неделе эта вещь уже куплена');
  if (tokensOf(u) < p.price) fail('Не хватает жетонов гильдии');
  addTokens(u, -p.price);
  const wk = weekKey(now);
  if (u.gshop?.week !== wk || !Array.isArray(u.gshop.got)) u.gshop = { week: wk, got: [] };
  u.gshop.got.push(i);
  sendGiftMail(db, u, r, { kind: p.kind, q: p.q }, g.name, now);
  chatEvent(db, g.id, u.id, { t: 'gift', who: u.nick, to: r.nick, kind: p.kind, q: p.q, at: now }, now);
  return { gift: { i, kind: p.kind, q: p.q, price: p.price, to: { id: r.id, nick: r.nick } } };
}

// Шкатулка с вещью (19.11.2026): случайный вид, качество по шансам SHOP.box.q; не больше perWeek в неделю, место —
// там же, где витрина (с её уровня гильдии)
export function buyBox(db, u, now = Date.now()) {
  const { g } = myGuild(db, u);
  if (g.level < SHOP.places[0]) fail(`Магазин откроется на ${SHOP.places[0]}-м уровне гильдии`);
  const wk = weekKey(now);
  if (u.gshop?.week !== wk || !Array.isArray(u.gshop.got)) u.gshop = { week: wk, got: [] };
  const n = Number(u.gshop.box) || 0;
  if (n >= SHOP.box.perWeek) fail('Шкатулки на этой неделе кончились');
  if (tokensOf(u) < SHOP.box.price) fail('Не хватает жетонов гильдии');
  addTokens(u, -SHOP.box.price);
  u.gshop.box = n + 1;
  const item = dropItem(u, SHOP.box.q);
  return { box: { ...item, price: SHOP.box.price, left: SHOP.box.perWeek - n - 1 } };
}

// Продать свободные вещи за жетоны (19.11.2026, вкладка «Вещи»): body { kind, q, n } — только свободные (надетые не
// продаются), цена за штуку — SHOP.sell по качеству. Гильдия не нужна: жетоны остаются у игрока и вне её
export function sellItems(u, body) {
  const { kind, q } = body || {};
  if (!isItemKind(kind) || !isItemQ(q)) fail('Нет такой вещи');
  const n = Number(body.n);
  if (!Number.isInteger(n) || n < 1 || n > 9999) fail('Сколько продать?');
  const free = itemsView(u).free[kind][q - 1];
  if (n > free) fail(free ? `Свободных таких вещей — ${free}` : 'Свободных таких вещей нет: надетые не продаются');
  addItem(u, kind, q, -n);
  const tokens = n * SHOP.sell[q - 1];
  addTokens(u, tokens);
  return { sold: { kind, q, n, tokens } };
}

// Топ вклада недели (19.11.2026): трое участников, принёсших гильдии больше всего очков с понедельника — под сундуком
const face = (p) => ({ id: p.id, nick: p.nick, avatar: p.profile?.avatar || null, photo: shownPhoto(p), avatarAlt: altArt(p.cards?.[p.profile?.avatar]) ? 1 : 0, frame: p.profile?.frame || null });
function weekTop(db, gid, now) {
  return db.prepare('SELECT user_id AS id, wxp AS pts FROM guild_members WHERE guild_id = ? AND week = ? AND wxp > 0 ORDER BY wxp DESC, user_id LIMIT 3').all(gid, weekKey(now))
    .map((r) => { const p = loadUser(db, r.id); return p ? { ...face(p), pts: r.pts } : null; }).filter(Boolean);
}

// Вкладка «Лавка» страницы гильдии: жетоны, сундук недели и лавка
export function lootView(db, u, now = Date.now()) {
  const { m, g } = myGuild(db, u);
  return { tokens: tokensOf(u), level: g.level, chest: { ...chestView(m, g, now), top: weekTop(db, g.id, now) }, shop: shopView(u, g, now) };
}
// Есть ли у игрока неоткрытый сундук прошлой недели — для метки на вкладке (me)
export const chestReady = (m, g, now = Date.now()) => { const v = chestView(m, g, now).last; return !!v && !v.claimed; };
