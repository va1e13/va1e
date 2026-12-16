// Магазин гильдии, вторая пачка (19.11.2026, хозяин игры: «4 8 9 10 12»): шкатулка с вещью за жетоны (guild/shop/box),
// продажа свободных вещей за жетоны (guild/shop/sell), топ вклада недели под сундуком (guild/loot → chest.top).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser, tx } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { GUILD, ITEMS, weekStart } from '../server/config.js';
import { addGuildXp } from '../server/game/guild.js';
import { recalcPower } from '../server/game/user.js';
import { addItem, itemsView } from '../server/game/items.js';
import { tokensOf } from '../server/game/guild-loot.js';

const OWNER = 9001, DAY = 86400e3, HOUR = 3600e3, SHOP = GUILD.shop;
const real = Date.now;
let shift = 0;
Date.now = () => real() + shift;
const setNow = (t) => { shift = t - real(); };
const MON = weekStart(real()) + 14 * DAY;

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: String(OWNER) } });
  const call = async (uid, name, body = {}) => {
    try {
      return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const edit = (id, fn) => tx(db, () => { const u = loadUser(db, id); fn(u); saveUser(db, u); });
  const mk = async (id) => {
    await call(id, 'me');
    edit(id, (u) => { u.level = 10; u.iskry = 50000; u.tutorial.done = true; u.stats.battles = 10; recalcPower(u); });
  };
  const guild = async (ids, name) => {
    for (const id of ids) await mk(id);
    const r = await call(ids[0], 'guild/create', { name, emblem: 'star:pink' });
    assert.ok(r.ok, r.error);
    for (const id of ids.slice(1)) assert.ok((await call(id, 'guild/join', { id: r.data.created })).ok);
    return r.data.created;
  };
  return { db, call, edit, guild };
}

test('шкатулка с вещью: только с уровня магазина, цена, шансы +4% / +7%, не больше perWeek в неделю, новая неделя — снова', async () => {
  const { db, call, edit, guild } = setup();
  setNow(MON + HOUR);
  const g = await guild([1, 2], 'Шкатулки');
  edit(1, (u) => { u.gtok = 5000; });
  assert.match((await call(1, 'guild/shop/box')).error, /откроется на 2-м уровне/, 'гильдия 1-го уровня — магазина нет');
  tx(db, () => { addGuildXp(db, g, null, GUILD.levels[1]); });
  let v = (await call(1, 'guild/loot')).data.shop.box;
  assert.deepEqual(v, { price: SHOP.box.price, q: SHOP.box.q, perWeek: SHOP.box.perWeek, left: SHOP.box.perWeek });
  const qs = [];
  for (let k = 0; k < SHOP.box.perWeek; k++) {
    const before = itemsView(loadUser(db, 1)).n;
    const r = await call(1, 'guild/shop/box');
    assert.ok(r.ok, r.error);
    const b = r.data.box;
    assert.ok(Object.hasOwn(ITEMS.kinds, b.kind), 'вид вещи');
    assert.ok(b.q === 1 || b.q === 2, 'качество — +4% или +7%, +10% — только сшиванием');
    assert.equal(b.left, SHOP.box.perWeek - k - 1);
    assert.equal(itemsView(loadUser(db, 1)).n, before + 1, 'вещь в сумке');
    qs.push(b.q);
  }
  assert.equal(tokensOf(loadUser(db, 1)), 5000 - SHOP.box.perWeek * SHOP.box.price);
  assert.match((await call(1, 'guild/shop/box')).error, /кончились/);
  assert.equal((await call(1, 'guild/loot')).data.shop.box.left, 0);
  // покупка шкатулки витрину не трогает: места не помечены купленными
  assert.ok((await call(1, 'guild/loot')).data.shop.places.every((p) => !p.bought));
  // без жетонов — отказ
  edit(2, (u) => { u.gtok = SHOP.box.price - 1; });
  assert.match((await call(2, 'guild/shop/box')).error, /Не хватает жетонов/);
  // новая неделя — шкатулки снова есть
  setNow(MON + 7 * DAY + HOUR);
  assert.equal((await call(1, 'guild/loot')).data.shop.box.left, SHOP.box.perWeek);
  assert.ok((await call(1, 'guild/shop/box')).ok);
  shift = 0;
});

test('продажа вещей за жетоны: только свободные, цена по качеству, ошибки', async () => {
  const { db, call, edit } = setup();
  setNow(MON + HOUR);
  await call(5, 'me');
  edit(5, (u) => { u.level = 10; u.tutorial.done = true; addItem(u, 'ear', 1, 4); addItem(u, 'cape', 2, 1); addItem(u, 'neck', 3, 1); });
  // надеть одни серьги на Epic+ тянку, если она есть у игрока
  const u0 = loadUser(db, 5);
  const epic = Object.keys(u0.cards).find((id) => u0.cards[id].unlocked && ['epic', 'legendary', 'mythic'].includes((u0.cards[id].rarity) || ''));
  let worn = 0;
  if (epic) { const w = await call(5, 'item/wear', { card: epic, kind: 'ear', q: 1 }); if (w.ok) worn = 1; }
  // продать больше свободных — отказ
  assert.match((await call(5, 'guild/shop/sell', { kind: 'ear', q: 1, n: 5 - worn })).error, /Свободных таких вещей — /);
  let r = await call(5, 'guild/shop/sell', { kind: 'ear', q: 1, n: 2 });
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.data.sold, { kind: 'ear', q: 1, n: 2, tokens: 2 * SHOP.sell[0] });
  assert.equal(r.me.gtok, 2 * SHOP.sell[0]);
  assert.equal(itemsView(loadUser(db, 5)).have.ear[0], 2);
  r = await call(5, 'guild/shop/sell', { kind: 'neck', q: 3, n: 1 });
  assert.equal(r.data.sold.tokens, SHOP.sell[2]);
  r = await call(5, 'guild/shop/sell', { kind: 'cape', q: 2, n: 1 });
  assert.equal(tokensOf(loadUser(db, 5)), 2 * SHOP.sell[0] + SHOP.sell[2] + SHOP.sell[1]);
  assert.match((await call(5, 'guild/shop/sell', { kind: 'cape', q: 2, n: 1 })).error, /Свободных таких вещей нет/);
  for (const bad of [{ kind: 'hat', q: 1, n: 1 }, { kind: 'ear', q: 4, n: 1 }, { kind: 'ear', q: 1, n: 0 }, { kind: 'ear', q: 1, n: 1.5 }, { kind: 'toString', q: 1, n: 1 }]) {
    assert.equal((await call(5, 'guild/shop/sell', bad)).ok, false, JSON.stringify(bad));
  }
  // цены продажи ниже витрины и шкатулки: купить и продать — всегда в убыток
  assert.ok(SHOP.sell[0] < SHOP.price[0] && SHOP.sell[1] < SHOP.price[1]);
  assert.ok(SHOP.box.q[0] * SHOP.sell[0] + SHOP.box.q[1] * SHOP.sell[1] < SHOP.box.price);
  shift = 0;
});

test('топ вклада недели: трое с наибольшими очками, без нулевых; новая неделя — пусто', async () => {
  const { db, call, guild } = setup();
  setNow(MON + HOUR);
  const g = await guild([11, 12, 13, 14], 'Вкладчики');
  tx(db, () => { addGuildXp(db, g, 12, 40); addGuildXp(db, g, 13, 25); addGuildXp(db, g, 11, 5); });
  let top = (await call(14, 'guild/loot')).data.chest.top;
  assert.deepEqual(top.map((x) => [x.id, x.pts]), [[12, 40], [13, 25], [11, 5]]);
  assert.ok(top.every((x) => typeof x.nick === 'string' && 'avatar' in x && 'photo' in x));
  tx(db, () => { addGuildXp(db, g, 14, 60); });
  top = (await call(11, 'guild/loot')).data.chest.top;
  assert.deepEqual(top.map((x) => x.id), [14, 12, 13], 'не больше трёх');
  setNow(MON + 7 * DAY + HOUR);
  assert.deepEqual((await call(11, 'guild/loot')).data.chest.top, [], 'с понедельника — заново');
  shift = 0;
});

test('подарок соклановцу: письмо от дарителя с вещью, место витрины — купленным, строка в чате, ошибки', async () => {
  const { db, call, edit, guild } = setup();
  setNow(MON + HOUR);
  const g = await guild([21, 22], 'Дарители');
  await call(23, 'me');
  tx(db, () => { addGuildXp(db, g, null, GUILD.levels[1]); });
  edit(21, (u) => { u.gtok = 1000; });
  const p0 = (await call(21, 'guild/loot')).data.shop.places[0];
  assert.match((await call(21, 'guild/shop/gift', { i: 0, to: 21 })).error, /Себе/);
  assert.match((await call(21, 'guild/shop/gift', { i: 0, to: 23 })).error, /не в твоей гильдии/);
  assert.match((await call(21, 'guild/shop/gift', { i: 9, to: 22 })).error, /Нет такого места/);
  const r = await call(21, 'guild/shop/gift', { i: 0, to: 22 });
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.data.gift, { i: 0, kind: p0.kind, q: p0.q, price: p0.price, to: { id: 22, nick: loadUser(db, 22).nick } });
  assert.equal(tokensOf(loadUser(db, 21)), 1000 - p0.price);
  // место у дарителя — куплено: второй раз ни себе, ни в подарок
  assert.equal((await call(21, 'guild/loot')).data.shop.places[0].bought, true);
  assert.match((await call(21, 'guild/shop/buy', { i: 0 })).error, /уже куплена/);
  assert.match((await call(21, 'guild/shop/gift', { i: 0, to: 22 })).error, /уже куплена/);
  // письмо у получателя: от имени дарителя, внутри — вещь; забрал — вещь в сумке
  const list = (await call(22, 'mail')).data.list;
  const letter = list.find((m) => m.reward?.gift);
  assert.ok(letter, 'письмо-подарок');
  assert.equal(letter.raw.from, loadUser(db, 21).nick);
  assert.deepEqual(letter.reward.item, { kind: p0.kind, q: p0.q });
  const before = itemsView(loadUser(db, 22)).have[p0.kind][p0.q - 1];
  const c = await call(22, 'mail/claim', { id: letter.id });
  assert.ok(c.ok, c.error);
  assert.deepEqual(c.data.got.items, [{ kind: p0.kind, q: p0.q }]);
  assert.equal(itemsView(loadUser(db, 22)).have[p0.kind][p0.q - 1], before + 1);
  assert.match((await call(22, 'mail/claim', { id: letter.id })).error, /уже получена/);
  // строка в чате гильдии
  const chat = (await call(22, 'guild/chat')).data;
  const ev = (chat.list || chat.msgs || []).find((m) => m.ev?.t === 'gift');
  assert.ok(ev, 'строка «подарок» в ленте');
  assert.deepEqual([ev.ev.who, ev.ev.to, ev.ev.kind, ev.ev.q], [loadUser(db, 21).nick, loadUser(db, 22).nick, p0.kind, p0.q]);
  shift = 0;
});
