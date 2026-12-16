// Перековка: лишние осколки превращаются в нужные.
//   convert — 2 осколка любых тянок одной редкости → 1 осколок выбранной тянки той же редкости (в Основательницу —
//             только у владелицы: 2 осколка любых Mythic → 1 её осколок)
//   upgrade — 5 осколков одной редкости → 1 случайный осколок редкостью выше из выбранного верса
// Осколки берутся сами: сначала у тянок на 5 звёздах (им они уже не нужны), потом у кого их больше всего.

import { FORGE, NEXT_RARITY, RARITY, dayKey, weekKey, plural } from '../config.js';
import { CARD, POOL_ALL, VERSE, VERSE_IDS } from '../cards.js';
import { GameError, addShards, fail, islandEver, pickRandom, takeShards } from './user.js';
import { spareShards } from './progress.js';

// «Не трогать» (17.11.2026, второй разбор «Перековки»): осколки отмеченных тянок перековка не берёт совсем — ни нужные
// на звёзды, ни лишние (игрок отметил — значит, её не трогаем). Список — u.forgeKeep, правит forgeKeep.
const keepSet = (u) => new Set((u.forgeKeep || []).filter((x) => typeof x === 'string' && CARD[x]));

function sources(u, rarity, exclude, need) {
  const keep = keepSet(u);
  const list = POOL_ALL.filter((c) => c.rarity === rarity && c.id !== exclude && !keep.has(c.id) && (u.cards[c.id]?.s || 0) > 0)
    .map((c) => ({ id: c.id, e: u.cards[c.id] }))
    // сначала лишние (сверх нужного на все звёзды, включая красно-чёрные), потом у кого осколков больше всего
    .sort((a, b) => spareShards(b.e, rarity) - spareShards(a.e, rarity) || b.e.s - a.e.s);
  const plan = [];
  let left = need;
  for (const { id, e } of list) {
    if (!left) break;
    const n = Math.min(e.s, left);
    plan.push({ id, n });
    left -= n;
  }
  return left ? null : plan;
}

// rarity — какие осколки тратим, into — во что перековываем
function checkLimit(u, rarity, now, into) {
  const intoMythic = into === 'mythic';
  const day = dayKey(now), week = weekKey(now);
  const log = (u.forgeLog || []).filter((x) => x.day === day || x.week === week);
  const today = log.filter((x) => x.day === day && x.r === rarity).length;
  if (today >= FORGE.perDay[rarity]) fail(`Перековка ${RARITY[rarity].label} — не больше ${FORGE.perDay[rarity]} ${plural(FORGE.perDay[rarity], 'раза', 'раз', 'раз')} в день`);
  if ((rarity === 'mythic' || intoMythic) && mythicThisWeek(log, week) >= FORGE.mythicPerWeek) {
    fail(`С Mythic перековка — не больше ${FORGE.mythicPerWeek} ${plural(FORGE.mythicPerWeek, 'раза', 'раз', 'раз')} в неделю`);
  }
  const big = into === 'legendary' || into === 'mythic';
  if (big && islandEver(u) < FORGE.bigIsland) fail('Перековка Legendary и Mythic откроется на 3-м острове');
}

// перековки с Mythic (тратили осколки Mythic или ковали в Mythic) за эту неделю
const mythicThisWeek = (log, week) => log.filter((x) => x.week === week && (x.r === 'mythic' || x.into === 'mythic')).length;

// В журнале — сегодняшние перековки (дневные лимиты) и перековки с Mythic за эту неделю (недельный лимит). Раньше
// хранились 40 последних: за пару дней перековок попроще недельная запись о Mythic выпадала, и лимит обходился.
function logForge(u, rarity, into, now) {
  const day = dayKey(now), week = weekKey(now);
  const keep = (u.forgeLog || []).filter((x) => x.day === day || (x.week === week && (x.r === 'mythic' || x.into === 'mythic')));
  u.forgeLog = [...keep, { day, week, r: rarity, into }];
}

export function forgeConvert(u, targetId, now, dry = false) {
  const c = typeof targetId === 'string' ? CARD[targetId] : null;
  // Особая карта (Основательница за 25 друзей) — только у той, у кого она уже открыта: других осколков у неё нет,
  // а открыть её перековкой нельзя (16.11.2026, хозяин игры выбрал «перековкой 2 → 1»). В источники она не идёт:
  // sources берёт только POOL_ALL.
  if (!c || (c.special && !u.cards[targetId]?.u)) fail('Нет такой карты');
  const fee = FORGE.fee[c.rarity];
  const plan = sources(u, c.rarity, targetId, FORGE.convertIn);
  if (dry) return { plan, fee, need: FORGE.convertIn };
  if (!plan) fail(`Нужно ${FORGE.convertIn} ${plural(FORGE.convertIn, 'осколок', 'осколка', 'осколков')} других тянок ${RARITY[c.rarity].label}`);
  checkLimit(u, c.rarity, now, c.rarity);
  if (u.iskry < fee) fail(`Перековка стоит ${fee} ${plural(fee, 'искру', 'искры', 'искр')}`);
  for (const { id, n } of plan) takeShards(u.cards[id], n);
  u.iskry -= fee;
  const unlocked = addShards(u, targetId, 1);
  logForge(u, c.rarity, c.rarity, now);
  return { target: targetId, used: plan, fee, unlocked };
}

export function forgeUpgrade(u, rarity, verse, now, dry = false) {
  const into = typeof rarity === 'string' && Object.hasOwn(NEXT_RARITY, rarity) ? NEXT_RARITY[rarity] : null;
  if (!into) fail('Mythic выше некуда — их можно только перековать в Mythic той же редкости');
  if (!VERSE_IDS.includes(verse)) fail('Выбери верс');
  const fee = FORGE.fee[rarity];
  const plan = sources(u, rarity, null, FORGE.upgradeIn);
  if (dry) return { plan, fee, need: FORGE.upgradeIn, into };
  if (!plan) fail(`Нужно ${FORGE.upgradeIn} ${plural(FORGE.upgradeIn, 'осколок', 'осколка', 'осколков')} ${RARITY[rarity].label}`);
  checkLimit(u, rarity, now, into);
  if (u.iskry < fee) fail(`Перековка стоит ${fee} ${plural(fee, 'искру', 'искры', 'искр')}`);
  for (const { id, n } of plan) takeShards(u.cards[id], n);
  u.iskry -= fee;
  // ещё не открытые выпадают чаще — вес FORGE.newWeight против 1 у открытых (17.11.2026, второй разбор «Перековки»:
  // раньше тянки верса были равны, и 5 → 1 часто давала уже открытую)
  const pool = POOL_ALL.filter((x) => x.verse === verse && x.rarity === into);
  const card = pickRandom(pool.flatMap((x) => Array(u.cards[x.id]?.u ? 1 : FORGE.newWeight).fill(x)));
  const unlocked = addShards(u, card.id, 1);
  logForge(u, rarity, into, now);
  return { got: card.id, rarity: into, verse: VERSE[verse].name, used: plan, fee, unlocked };
}

// ×N одним запросом (17.11.2026, второй разбор «Перековки»: клиент слал N запросов подряд, и пока они шли, на экране
// ничего не происходило). Перековки идут по одной в той же транзакции; встали посередине (лимит дня или недели, искры,
// осколки) — сделанное остаётся, в ответе причина (stop). Первая не прошла — отказ, как у одной перековки. Число из
// запроса — чужое: не число или меньше 1 — одна, больше FORGE.maxTimes — maxTimes.
const timesOf = (n) => { const k = Math.floor(Number(n)); return k >= 1 ? Math.min(k, FORGE.maxTimes) : 1; };
function repeat(n, one) {
  const asked = timesOf(n), out = [];
  let stop = null;
  for (let k = 0; k < asked; k++) {
    try { out.push(one()); } catch (e) {
      if (!out.length || !(e instanceof GameError)) throw e;
      stop = e.message;
      break;
    }
  }
  return { out, stop, asked, fee: out.reduce((a, r) => a + r.fee, 0), used: out.flatMap((r) => r.used) };
}

export function forgeConvertMany(u, targetId, n, now) {
  const { out, stop, asked, fee, used } = repeat(n, () => forgeConvert(u, targetId, now));
  return { target: targetId, done: out.length, asked, stop, fee, used, unlocked: out.some((r) => r.unlocked) };
}

export function forgeUpgradeMany(u, rarity, verse, n, now) {
  const { out, stop, asked, fee, used } = repeat(n, () => forgeUpgrade(u, rarity, verse, now));
  return { rarity: out[0].rarity, verse: out[0].verse, done: out.length, asked, stop, fee, used,
    got: out.map((r) => r.got), opened: out.filter((r) => r.unlocked).map((r) => r.got) };
}

// «Не трогать»: отметить тянку или снять отметку. Ответ — вкладка перековки целиком
export function forgeKeep(u, id, on, now) {
  if (typeof id !== 'string' || !CARD[id]) fail('Нет такой карты');
  const keep = keepSet(u);
  if (on === true) {
    if (!keep.has(id) && keep.size >= FORGE.keepMax) fail(`«Не трогать» — не больше ${FORGE.keepMax} тянок`);
    keep.add(id);
  } else keep.delete(id);
  u.forgeKeep = [...keep];
  return forgeView(u, now);
}

export function forgeView(u, now) {
  const day = dayKey(now);
  const today = (r) => (u.forgeLog || []).filter((x) => x.day === day && x.r === r).length;
  const mythicLeft = Math.max(0, FORGE.mythicPerWeek - mythicThisWeek(u.forgeLog || [], weekKey(now)));
  return {
    rules: { convertIn: FORGE.convertIn, upgradeIn: FORGE.upgradeIn, fee: FORGE.fee, perDay: FORGE.perDay, bigIsland: FORGE.bigIsland, mythicPerWeek: FORGE.mythicPerWeek,
      newWeight: FORGE.newWeight, keepMax: FORGE.keepMax, maxTimes: FORGE.maxTimes },
    mythicLeft,
    keep: [...keepSet(u)],
    rarities: Object.keys(RARITY).map((r) => {
      const left = Math.max(0, FORGE.perDay[r] - today(r));
      return {
        rarity: r,
        spare: POOL_ALL.filter((c) => c.rarity === r).reduce((a, c) => a + (u.cards[c.id]?.s || 0), 0),
        left: r === 'mythic' ? Math.min(left, mythicLeft) : left,
        // ковка в Mythic (5 Legendary → 1) упирается ещё и в недельный лимит
        upLeft: NEXT_RARITY[r] === 'mythic' ? Math.min(left, mythicLeft) : left,
        into: NEXT_RARITY[r] || null,
      };
    }),
    island: islandEver(u), // лучший остров за всё время: сброс сезона перековку Legendary и Mythic не закрывает
  };
}
