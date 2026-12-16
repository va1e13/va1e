// Вещи для карт (гильдии, часть «в», docs/gildii.md §7; числа — config.js ITEMS).
//
// У игрока u.items = { вид: [сколько качества 1, 2, 3] } — все его вещи, вместе с надетыми. Что надето — в записи
// карты: u.cards[id].it = { вид: качество }. Свободные = все − надетые, и считается это по картам (cards.js wornItems),
// поэтому вещь не может пропасть вместе с картой: карту убрали (переезд верса, сброс) или у неё стало меньше слотов —
// вещь снова свободна. Вещь привязана к игроку: запросов продать или отдать нет.
//
// Снять и переставить — бесплатно. «Вне боя» выходит само: бой считает характеристики один раз, при создании
// (battle.js buildUnits), — вещь, надетая посреди боя, начнёт работать со следующего.

import { ITEMS } from '../config.js';
import { CARD, ITEM_KINDS, isItemKind, isItemQ, itemSlots, wornItems } from '../cards.js';
import { fail, recalcPower } from './user.js';

const QN = ITEMS.pct.length;
const row = (fn) => Array.from({ length: QN }, (_, i) => fn(i));
const count = (n) => (Number.isInteger(n) && n > 0 ? n : 0); // мусор в записи — как ноль

// сколько у игрока вещей вида kind качества q — всего, вместе с надетыми
const haveOf = (u, kind, q) => count(u.items?.[kind]?.[q - 1]);

// сколько вещей каждого вида и качества надето на его карты
function wornCounts(u) {
  const out = Object.fromEntries(ITEM_KINDS.map((k) => [k, row(() => 0)]));
  for (const id of Object.keys(u.cards || {})) {
    const e = u.cards[id];
    if (!e?.it) continue;
    const it = wornItems(CARD[id], e);
    if (it) for (const k of Object.keys(it)) out[k][it[k] - 1] += 1;
  }
  return out;
}
const freeOf = (u, kind, q, worn = wornCounts(u)) => Math.max(0, haveOf(u, kind, q) - worn[kind][q - 1]);

// счётчики для записи: приводятся к виду { вид: [n, n, n] }
function bag(u) {
  const src = u.items && typeof u.items === 'object' && !Array.isArray(u.items) ? u.items : {};
  u.items = Object.fromEntries(ITEM_KINDS.map((k) => [k, row((i) => count(src[k]?.[i]))]));
  return u.items;
}

// id карты из запроса — только строка (см. owned в progress.js)
function ownedCard(u, id) {
  if (typeof id !== 'string' || !CARD[id]) fail('Нет такой карты');
  const e = u.cards[id];
  if (!e || !e.u) fail('Эта карта ещё не открыта');
  return e;
}
// записать надетое: по порядку видов, пустое — без поля
function setWorn(e, it) {
  const out = {};
  for (const k of ITEM_KINDS) if (it[k]) out[k] = it[k];
  if (Object.keys(out).length) e.it = out; else delete e.it;
}
const checkItem = (kind, q) => { if (!isItemKind(kind) || !isItemQ(q)) fail('Нет такой вещи'); };

// Надеть вещь на карту. body: { card, kind, q, off } — off: вид вещи, которую новая заменит (когда слоты заняты).
// Вещь того же вида на карте заменяется сама: виды на одной карте не повторяются.
export function wearItem(u, body) {
  const e = ownedCard(u, body.card), card = CARD[body.card];
  const { kind, q } = body;
  checkItem(kind, q);
  const slots = itemSlots(card);
  if (!slots) fail('Вещи носят только Epic, Legendary и Mythic');
  const it = { ...(wornItems(card, e) || {}) };
  if (it[kind] === q) fail('Эта вещь уже надета');
  if (freeOf(u, kind, q) < 1) fail('Свободной такой вещи нет');
  if (!it[kind]) {
    if (body.off !== undefined && body.off !== null) {
      if (!isItemKind(body.off) || !it[body.off]) fail('Этой вещи на карте нет');
      delete it[body.off];
    }
    if (Object.keys(it).length >= slots) fail('Свободных слотов нет — сначала сними вещь');
  }
  it[kind] = q;
  setWorn(e, it);
  recalcPower(u);
  return { card: body.card, kind, q };
}

// Снять вещь с карты. body: { card, kind }
export function takeOffItem(u, body) {
  const e = ownedCard(u, body.card), card = CARD[body.card];
  const it = { ...(wornItems(card, e) || {}) };
  if (!isItemKind(body.kind) || !it[body.kind]) fail('Этой вещи на карте нет');
  const q = it[body.kind];
  delete it[body.kind];
  setWorn(e, it);
  recalcPower(u);
  return { card: body.card, kind: body.kind, q };
}

// Сшить: ITEMS.sew одинаковых свободных вещей → одна качеством выше. body: { kind, q }
export function sewItems(u, body) {
  const { kind, q } = body;
  checkItem(kind, q);
  if (q >= QN) fail('Это уже лучшее качество');
  if (freeOf(u, kind, q) < ITEMS.sew) fail(`Сшить можно ${ITEMS.sew} одинаковые свободные вещи`);
  const b = bag(u);
  b[kind][q - 1] -= ITEMS.sew;
  b[kind][q] += 1;
  return { kind, q: q + 1 };
}

// Выдать вещи (награды гильдии — часть «г»; пока — админка). n < 0 — снять: только свободные, не ниже нуля.
// Возвращает, сколько на самом деле прибавилось или снялось.
export function addItem(u, kind, q, n = 1) {
  checkItem(kind, q);
  n = Math.trunc(Number(n));
  if (!Number.isFinite(n) || !n) return 0;
  if (n < 0) n = -Math.min(-n, freeOf(u, kind, q));
  if (n) bag(u)[kind][q - 1] += n;
  return n;
}

// Вещь наугад (набор акции «Дары Тейвата», 04.12.2026: «1 случайную золотую вещь для тянки» — config.js STARS_PACKS item):
// вид — любой из ITEMS.kinds поровну, качество — q. rnd — для тестов
export const randomItem = (q, rnd = Math.random) => ({ kind: ITEM_KINDS[Math.min(ITEM_KINDS.length - 1, Math.floor(rnd() * ITEM_KINDS.length))], q });

// Снять одну вещь, выданную покупкой (возврат набора акции, payments.js revokeDeal): сначала свободную; свободной нет — та же
// вещь снимается с карты, которая её носит (сила пересчитывается), и убирается. false — такой вещи у игрока уже нет.
export function revokeItem(u, kind, q) {
  if (!isItemKind(kind) || !isItemQ(q) || haveOf(u, kind, q) < 1) return false;
  if (freeOf(u, kind, q) < 1) {
    const id = Object.keys(u.cards || {}).find((cid) => CARD[cid] && wornItems(CARD[cid], u.cards[cid])?.[kind] === q);
    if (!id) return false;
    const it = { ...wornItems(CARD[id], u.cards[id]) };
    delete it[kind];
    setWorn(u.cards[id], it);
    recalcPower(u);
  }
  bag(u)[kind][q - 1] -= 1;
  return true;
}

// «Серьги +7%» — для журнала админки и сообщений
export const itemName = (kind, q) => `${ITEMS.kinds[kind].name} +${Math.round(ITEMS.pct[q - 1] * 100)}%`;

// Для ответа me: have — сколько вещей всего, free — сколько из них не надето; n — всех вместе. У игрока ничего не меняет.
export function itemsView(u) {
  const worn = wornCounts(u);
  const have = {}, free = {};
  let n = 0;
  for (const k of ITEM_KINDS) {
    have[k] = row((i) => haveOf(u, k, i + 1));
    free[k] = row((i) => Math.max(0, have[k][i] - worn[k][i]));
    n += have[k].reduce((a, x) => a + x, 0);
  }
  return { have, free, n };
}
