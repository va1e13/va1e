// Награда за новый уровень (17.11.2026, разбор окна «Уровень», п. 9; повышена 26.11.2026 — хозяин игры: «давай награды за уровни
// аккаунта повысим», из трёх вариантов выбрал «Твой вариант»): искры 100 + 30 × уровень за каждый, 2 крутки баннера на каждом 5-м,
// сундук (5 круток баннера и Epic на выбор) на каждом 10-м. 05.12.2026 — ещё раз (хозяин игры: «давай повысим награды за уровни
// 20 лега на выбор 30 мифик на выбор и искр с крутками побольше на уровнях выше», «и за каждый новый уровень награды подымем
// начиная с первого», «давай х2»): каждый уровень — 200 + 60 × уровень искр, ступени (каждый 5-й) растут с уровнем: искры —
// 200 × уровень, крутки на 5-х — 2, 4, 6…, в сундуке 10-х — 5, 10, 15…, тянка в сундуке: 10-й — Epic, 20-й — Legendary, с 30-го —
// Mythic. Выдаёт addXp, клиенту числа — в ростере (levelRewards), считает их levelReward в app.js — так же, как сервер.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openDb } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { addXp } from '../server/game/user.js';
import { XP, LEVEL_REWARDS, levelReward } from '../server/config.js';

const fresh = () => ({ xp: 0, level: 1, iskry: 0, essence: 0, tickets: { verse: 0, std: 0 }, claims: [], nextClaimId: 1, profile: { titles: [], frames: [] } });
const xpTo = (L) => { let s = 0; for (let k = 1; k < L; k++) s += XP.perLevel * k; return s; }; // опыта с 1-го до L-го
const EPIC = { rarity: 'epic', full: true };
const LEG = { rarity: 'legendary', full: true };
const MYTH = { rarity: 'mythic', full: true };

// Таблица 05.12.2026. До неё (26.11.2026): каждый уровень, и ступени тоже, — 100 + 30 × уровень искр (2-й — 160, 5-й — 250,
// 10-й — 400, 30-й — 1 000), крутки — 2 на всех 5-х и 5 во всех сундуках, в сундуках — Epic на выбор.
const TABLE = [
  [2, { iskry: 320 }],
  [3, { iskry: 380 }],
  [4, { iskry: 440 }],
  [5, { iskry: 1000, ticketsVerse: 2 }],
  [6, { iskry: 560 }],
  [9, { iskry: 740 }],
  [10, { iskry: 2000, ticketsVerse: 5, pick: EPIC }],
  [11, { iskry: 860 }],
  [15, { iskry: 3000, ticketsVerse: 4 }],
  [19, { iskry: 1340 }],
  [20, { iskry: 4000, ticketsVerse: 10, pick: LEG }],
  [25, { iskry: 5000, ticketsVerse: 6 }],
  [29, { iskry: 1940 }],
  [30, { iskry: 6000, ticketsVerse: 15, pick: MYTH }],
  [31, { iskry: 2060 }],
  [35, { iskry: 7000, ticketsVerse: 8 }],
  [40, { iskry: 8000, ticketsVerse: 20, pick: MYTH }],
  [50, { iskry: 10000, ticketsVerse: 25, pick: MYTH }],
];

test('таблица наград за уровни (05.12.2026): 200 + 60 × уровень искр, на ступенях — 200 × уровень, крутки и тянка сундука растут; на 1-м — ничего', () => {
  assert.deepEqual(LEVEL_REWARDS, { iskryBase: 200, iskryPerLevel: 60, ticketEvery: 5, tickets: 2, chestEvery: 10, chest: { ticketsVerse: 5, pick: EPIC },
    step: { iskry: 200, tickets: 2, chest: 5, pick: { 20: 'legendary', 30: 'mythic' } } });
  assert.equal(levelReward(1), null);
  assert.equal(levelReward(0), null);
  for (const [L, want] of TABLE) assert.deepEqual(levelReward(L), want, `${L}-й уровень`);
  // уровни 2…30 вместе: 23 обычных — 23 × 200 + 60 × (2 + … + 30 без ступеней), 6 ступеней — 200 × (5 + 10 + … + 30); крутки —
  // 2 + 4 + 6 на 5-х и 5 + 10 + 15 в сундуках (было 21); тянки — Epic, Legendary, Mythic (было три Epic)
  let iskry = 0, tickets = 0;
  const picks = [];
  for (let L = 2; L <= 30; L++) { const r = levelReward(L); iskry += r.iskry; tickets += r.ticketsVerse || 0; if (r.pick) picks.push(r.pick.rarity); }
  assert.equal(iskry, 47140, 'было 16 820');
  assert.equal(tickets, 42);
  assert.deepEqual(picks, ['epic', 'legendary', 'mythic']);
  // выдача не трогает настройки: тянка сундука — новый объект, а не общий chest.pick
  levelReward(30).pick.rarity = 'common';
  assert.deepEqual(LEVEL_REWARDS.chest.pick, EPIC);
  assert.deepEqual(levelReward(30).pick, MYTH);
});

test('addXp выдаёт награду за каждый новый уровень, и только один раз', () => {
  const u = fresh();
  const got = addXp(u, xpTo(2));
  assert.equal(u.level, 2);
  assert.deepEqual(got, [{ level: 2, iskry: 320 }]);
  assert.equal(u.iskry, 320);
  assert.deepEqual(addXp(u, 10), [], 'опыт без нового уровня — без награды');
  assert.equal(u.iskry, 320);
  // прыжок через несколько уровней разом — награда за каждый
  const many = addXp(u, xpTo(10) - xpTo(2) - 10);
  assert.equal(u.level, 10);
  assert.deepEqual(many.map((g) => g.level), [3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(many.find((g) => g.level === 5), { level: 5, iskry: 1000, ticketsVerse: 2 });
  assert.equal(u.iskry, 6740, 'искры за 2…10-й: 7 обычных уровней (200 + 60 × уровень) и ступени 1 000 и 2 000');
  assert.equal(u.tickets.verse, 2 + 5, 'две крутки за 5-й и пять из сундука 10-го');
  assert.equal(u.claims.length, 1, 'Epic на выбор из сундука');
  assert.equal(u.claims[0].rarity, 'epic');
  assert.equal(u.claims[0].full, true);
  assert.equal(u.claims[0].source, 'level');
});

test('сундук 20-го уровня — Legendary на выбор, 30-го и дальше — Mythic (05.12.2026)', () => {
  const u = fresh();
  const got = addXp(u, xpTo(31));
  assert.equal(u.level, 31);
  assert.deepEqual(u.claims.map((c) => c.rarity), ['epic', 'legendary', 'mythic']);
  assert.ok(u.claims.every((c) => c.full && c.count === 1 && c.source === 'level'), 'тянка целиком, награда уровня');
  assert.deepEqual(got.find((g) => g.level === 20).picks.map((c) => c.rarity), ['legendary']);
  assert.deepEqual(got.find((g) => g.level === 30).picks.map((c) => c.rarity), ['mythic']);
  assert.equal(u.tickets.verse, 42, 'крутки баннера за 2…31-й: 2 + 4 + 6 на 5-х и 5 + 10 + 15 в сундуках');
  assert.equal(u.iskry, 47140 + 2060, 'искры за 2…30-й и 2 060 за 31-й');
  // 40-й — снова Mythic, и только одна награда «на выбор» за уровень
  addXp(u, xpTo(40) - xpTo(31));
  assert.equal(u.level, 40);
  assert.deepEqual(u.claims.map((c) => c.rarity), ['epic', 'legendary', 'mythic', 'mythic']);
});

test('ростер отдаёт levelRewards — те же числа для окна «Уровень» и сцены нового уровня', async () => {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const r = await api.handle('roster', { headers: { 'x-dev-user': '5' } }, {});
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.data.levelRewards, LEVEL_REWARDS);
});

test('клиент (levelReward в app.js) считает награду уровня так же, как сервер', () => {
  const src = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const start = src.indexOf('function levelReward(L) {');
  assert.ok(start > 0, 'levelReward есть в app.js');
  const body = src.slice(start, src.indexOf('\n}\n', start) + 2);
  const make = (levelRewards) => new Function('S', `${body}\nreturn levelReward;`)({ roster: { levelRewards } });
  const client = make(JSON.parse(JSON.stringify(LEVEL_REWARDS))); // ростер приходит JSON-ом: ключи step.pick — строки
  for (let L = 0; L <= 120; L++) assert.deepEqual(client(L), levelReward(L), `${L}-й уровень`);
  // ростер сервера 26.11.2026 (без step) — клиент считает, как тот сервер выдавал: ступени как обычные уровни, Epic во всех сундуках
  const nov26 = make({ iskryBase: 100, iskryPerLevel: 30, ticketEvery: 5, tickets: 2, chestEvery: 10, chest: { ticketsVerse: 5, pick: EPIC } });
  assert.deepEqual(nov26(25), { iskry: 850, ticketsVerse: 2 });
  assert.deepEqual(nov26(30), { iskry: 1000, ticketsVerse: 5, pick: EPIC });
  // ростер сервера до 26.11.2026 (без iskryBase и tickets) — 20 × уровень и 1 крутка
  const old = make({ iskryPerLevel: 20, ticketEvery: 5, chestEvery: 10, chest: { ticketsVerse: 3, pick: EPIC } });
  assert.deepEqual(old(5), { iskry: 100, ticketsVerse: 1 });
  assert.deepEqual(old(10), { iskry: 200, ticketsVerse: 3, pick: EPIC });
  assert.equal(make(undefined)(5), null, 'без levelRewards в ростере (старый сервер) — наград нет');
});
