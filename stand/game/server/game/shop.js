// Магазин: витрина дня (6 слотов, 1 бесплатный), недельный мифический осколок баннера.

import crypto from 'node:crypto';
import { RARITY, SHOP, GACHA, dayKey, weekKey } from '../config.js';
import { POOL_ALL, dailyMythic, nextShopDay } from '../cards.js';
import { addShards, fail } from './user.js';

function seeded(seedStr) {
  let h = crypto.createHash('sha256').update(seedStr).digest().readUInt32LE(0);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), h | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeSlots(u, day, refresh) {
  const r = seeded(`${u.id}:${day}:${refresh}`);
  const weights = Object.entries(SHOP.weights);
  const total = weights.reduce((a, [, w]) => a + w, 0);
  const slots = [];
  const used = new Set();
  for (let k = 0; k < SHOP.slots; k++) {
    let rarity;
    if (k === 0) rarity = r() < 0.7 ? 'common' : 'rare';
    else {
      let x = r() * total;
      rarity = weights.find(([, w]) => (x -= w) < 0)?.[0] || 'common';
    }
    const list = POOL_ALL.filter((c) => c.rarity === rarity && !used.has(c.id));
    const card = list[Math.floor(r() * list.length)];
    used.add(card.id);
    const count = rarity === 'common' ? 3 : 1;
    slots.push({ i: k, id: card.id, rarity, count, price: k === 0 ? 0 : RARITY[rarity].buy * count, bought: false });
  }
  return slots;
}

function ensureShop(u, now) {
  const day = dayKey(now);
  // mythic — Mythic дня уже куплена сегодня (сбрасывается вместе с лавкой в полночь по Москве)
  if (!u.shop || u.shop.day !== day) u.shop = { day, refresh: 0, slots: makeSlots(u, day, 0), mythic: false };
  const week = weekKey(now);
  if (u.weekly.week !== week) u.weekly = { week, mythic: false, essence: false };
}

export function shopView(u, now = Date.now()) {
  ensureShop(u, now);
  const mythic = dailyMythic(now);
  return {
    slots: u.shop.slots,
    refreshCost: SHOP.refreshCost,
    refreshesLeft: SHOP.refreshesPerDay - u.shop.refresh,
    // Mythic дня: меняется каждый день (nextAt), купить — одну в день (bought, per: 'day'; до 09.11.2026 — в неделю)
    weekly: { id: mythic.id, price: SHOP.weeklyMythic, bought: !!u.shop.mythic, daily: true, per: 'day', nextAt: nextShopDay(now) },
    essence: { n: SHOP.weeklyEssence.n, price: SHOP.weeklyEssence.price, bought: !!u.weekly.essence },
    sell: Object.fromEntries(Object.entries(RARITY).map(([k, v]) => [k, v.sell])),
    tickets: { one: GACHA.cost1, ten: GACHA.cost10 },
  };
}

export function buySlot(u, i, now = Date.now()) {
  ensureShop(u, now);
  const s = u.shop.slots[i];
  if (!s) fail('Нет такого слота');
  if (s.bought) fail('Уже куплено');
  if (u.iskry < s.price) fail('Не хватает искр');
  u.iskry -= s.price;
  s.bought = true;
  const unlocked = addShards(u, s.id, s.count);
  return { id: s.id, count: s.count, unlocked };
}

export function refreshShop(u, now = Date.now()) {
  ensureShop(u, now);
  if (u.shop.refresh >= SHOP.refreshesPerDay) fail('Обновлений на сегодня больше нет');
  if (u.iskry < SHOP.refreshCost) fail('Не хватает искр');
  u.iskry -= SHOP.refreshCost;
  u.shop.refresh += 1;
  u.shop.slots = makeSlots(u, u.shop.day, u.shop.refresh);
  return { ok: true };
}

// Подарок дня в Лавке (первое место — даром) ещё не забран: точка на вкладке «Магазин» (17.11.2026, второй разбор магазина,
// п. 2). Витрины на сегодня ещё нет — значит, и подарок ждёт.
export function shopGift(u, now = Date.now()) {
  if (!u.shop || u.shop.day !== dayKey(now)) return true;
  const s = u.shop.slots?.[0];
  return !!s && s.price === 0 && !s.bought;
}

// id — какую Mythic игрок видел в лавке: после полуночи там уже другая, и покупка не пройдёт молча за чужую
// (старый клиент id не шлёт — берётся Mythic дня).
export function buyWeekly(u, now = Date.now(), id = null) {
  ensureShop(u, now);
  if (u.shop.mythic) fail('Сегодня уже куплено — завтра в лавке новая');
  const mythic = dailyMythic(now);
  if (id && id !== mythic.id) fail('В лавке уже другая Mythic — посмотри новую');
  if (u.iskry < SHOP.weeklyMythic) fail('Не хватает искр');
  u.iskry -= SHOP.weeklyMythic;
  u.shop.mythic = true;
  const unlocked = addShards(u, mythic.id, 1);
  return { id: mythic.id, count: 1, unlocked };
}

// Эссенция Преображения: раз в неделю 10 штук за 1 500 искр.
export function buyEssence(u, now = Date.now()) {
  ensureShop(u, now);
  if (u.weekly.essence) fail('На этой неделе уже куплено');
  const { n, price } = SHOP.weeklyEssence;
  if (u.iskry < price) fail('Не хватает искр');
  u.iskry -= price;
  u.weekly.essence = true;
  u.essence = (u.essence || 0) + n;
  return { essence: n, price };
}

// Билеты за искры: та же цена, что у крутки искрами (1 — cost1, 10 — cost10 со скидкой), но крутку можно отложить.
// verse — билеты баннера верса, std — стандартного пака.
export function buyTickets(u, kind, n) {
  if (kind !== 'verse' && kind !== 'std') fail('Нет таких билетов');
  n = Number(n);
  if (n !== 1 && n !== 10) fail('Билеты продаются по 1 и по 10');
  const price = n === 10 ? GACHA.cost10 : GACHA.cost1;
  if (u.iskry < price) fail('Не хватает искр');
  u.iskry -= price;
  u.tickets[kind] = (u.tickets[kind] || 0) + n;
  return { kind, n, price, tickets: u.tickets[kind] };
}
