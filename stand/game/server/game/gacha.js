// Крутки: баннер верса и стандартный пак, гаранты, бесплатная крутка раз в 8 часов.

import crypto from 'node:crypto';
import { RARITY, RARITIES, GACHA } from '../config.js';
import { POOL_ALL, activeBanners, currentBanner } from '../cards.js';
import { addShards, bumpTask, fail, pickRandom } from './user.js';

const rnd = () => crypto.randomInt(1e9) / 1e9;

function rollFrom(minIdx) {
  // Шансы среди редкостей не ниже minIdx, пропорционально базовым.
  const list = RARITIES.slice(minIdx);
  const total = list.reduce((a, r) => a + RARITY[r].rate, 0);
  let x = rnd() * total;
  for (const r of list) { x -= RARITY[r].rate; if (x < 0) return r; }
  return list[list.length - 1];
}

export function rollRarity(p) {
  if (p.m + 1 >= GACHA.pityMythic) return 'mythic';
  if (p.l + 1 >= GACHA.pityLegendary) return rollFrom(3);
  if (p.e + 1 >= GACHA.pityEpic) return rollFrom(2);
  return rollFrom(0);
}

export function bumpPity(p, r) {
  const i = RARITIES.indexOf(r);
  p.m = i >= 4 ? 0 : p.m + 1;
  p.l = i >= 3 ? 0 : p.l + 1;
  p.e = i >= 2 ? 0 : p.e + 1;
}

export function poolFor(kind, verse) {
  if (kind === 'verse') {
    const v = verse || currentBanner().verse;
    return POOL_ALL.filter((c) => c.verse === v);
  }
  return POOL_ALL;
}

// opts.chest: осколки из сундука — не двигают гарант и не идут в задание «открой пак». opts.verse — верс баннера.
export function doPulls(u, kind, n, opts = {}) {
  const pool = poolFor(kind, opts.verse);
  const pity = opts.chest ? { e: 0, l: 0, m: 0 } : u.pity[kind];
  const out = [];
  for (let k = 0; k < n; k++) {
    const r = rollRarity(pity);
    bumpPity(pity, r);
    const c = pickRandom(pool.filter((x) => x.rarity === r));
    const wasNew = !u.cards[c.id] || (!u.cards[c.id].u && !u.cards[c.id].s);
    const shards = RARITY[r].drop;
    const unlocked = addShards(u, c.id, shards);
    out.push({ id: c.id, rarity: r, shards, unlocked, isNew: wasNew });
  }
  if (!opts.chest) bumpTask(u, 'pull', n);
  return out;
}

// pay: 'auto' — сначала крутки-билеты этого пака, потом искры.
// Оплата крутки: pay = 'tickets' — крутками (не хватает — каждая недостающая по cost1 искр),
// 'iskry' — искрами (десятка со скидкой), 'auto' — как раньше: крутки, если хватает, иначе искры.
// banner — верс одного из идущих баннеров (activeBanners); без него — тот, что уйдёт раньше (старый клиент).
// Гарант и билеты баннера общие для обоих баннеров.
export function pull(u, kind, count, pay = 'auto', banner = null, now = Date.now()) {
  if (!['verse', 'std'].includes(kind)) fail('Нет такого пака');
  if (![1, 10].includes(count)) fail('Крутить можно по 1 или по 10');
  let verse = null;
  if (kind === 'verse') {
    verse = banner ? activeBanners(now).find((b) => b.verse === banner)?.verse : currentBanner(now).verse;
    if (!verse) fail('Этот баннер уже закончился — выбери другой');
  }
  if (!['auto', 'tickets', 'iskry'].includes(pay)) pay = 'auto';
  const have = u.tickets[kind] || 0;
  if (pay === 'auto') pay = have >= count ? 'tickets' : 'iskry';
  let paid;
  if (pay === 'tickets') {
    if (have <= 0) fail('Круток нет — открой за искры');
    const use = Math.min(have, count);
    const extra = (count - use) * (count === 10 ? GACHA.topUp10 : GACHA.cost1); // в десятке — со скидкой десятки
    if (u.iskry < extra) fail(`Не хватает искр на недостающие крутки: нужно ${extra}`);
    u.tickets[kind] -= use;
    u.iskry -= extra;
    paid = extra ? { tickets: use, iskry: extra } : { tickets: use };
  } else {
    const cost = count === 10 ? GACHA.cost10 : GACHA.cost1;
    if (u.iskry < cost) fail('Не хватает искр');
    u.iskry -= cost;
    paid = { iskry: cost };
  }
  return { paid, verse, results: doPulls(u, kind, count, { verse }) };
}

export function freePullReadyAt(u) {
  return (u.freePullAt || 0) + GACHA.freePullHours * 3600e3;
}

export function freePull(u, now = Date.now()) {
  if (now < freePullReadyAt(u)) fail('Бесплатная крутка ещё не готова');
  u.freePullAt = now;
  return { paid: { free: true }, results: doPulls(u, 'std', 1) };
}
