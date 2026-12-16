// Сброс трофеев между сезонами — на начало острова по силе колоды (26.11.2026). Хозяин игры: «после сезона я хочу чтобы
// пользователей сбросило на начало того острова который соответствует макс силы колоды в целом этого игрока». Сила
// колоды — самая сильная команда из всех открытых карт (user.js bestPower), остров — последний, чей порог лесенки
// (config.js LADDER.steps) ей по плечу (islandByPower), правило сброса — season.js seasonStart / ensureSeason. Вверх
// сброс не поднимает; открытое островами (Испытания, обмен, перековка) и полученные награды остаются.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { CARD, POOL_ALL } from '../server/cards.js';
import { ISLANDS, LADDER, BATTLE, RARITY, TRIALS, TRADE, FORGE, REFERRAL, abilityCells } from '../server/config.js';
import { ladderBot } from '../server/game/arena.js';
import { seasonId, seasonStart, seasonStartView } from '../server/game/season.js';
import { bestPower, islandByPower, islandEver, islandIndex, matchRating, recalcPower, teamPower, teamUnits, unitOf, cellsOf } from '../server/game/user.js';
import { checkSelf } from '../server/game/trade.js';
import { checkActivation } from '../server/game/referral.js';
import { brief } from '../server/game/social.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = async (uid, name, body = {}) => {
    const req = { headers: { 'x-dev-user': String(uid) } };
    try { return await api.handle(name, req, body); } catch (e) { return { ok: false, error: e.message }; }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  return { db, call, edit };
}
const STEPS = LADDER.steps;
// вся коллекция игрока — пять карт с силой на экране посреди вилки острова k: по силе ему место на острове k
const deckOf = (k) => (u) => {
  const lo = STEPS[k][1], hi = STEPS[k + 1][1];
  const bt = ladderBot(k, (lo + hi) / 2, 0, [lo, hi]);
  u.cards = Object.fromEntries(bt.team.map((t) => [t.id, { s: 0, u: 1, st: t.stars, lv: t.level }]));
  u.team = { ids: bt.team.map((t) => t.id), captain: bt.captain };
  u.slots = null;
  u.tutorial = { step: 0, done: true, gift: true, rewarded: true };
};
// стоит на t кубках, доходил до них; прошлый сезон кончился — следующий запрос игрока сбрасывает кубки
const at = (t) => (u) => { u.trophies = t; u.stats.best = Math.max(u.stats.best || 0, t); u.stats.island = islandIndex(t); };
const seasonOver = (u) => { u.season = { id: seasonId(Date.now()) - 1, bestIsland: u.stats.island, points: 0, premium: false, free: [], prem: [] }; };
const ICE = 4, OASIS = 5, SAKURA = 3; // Ледяной дворец (1 800 кубков, сила от 1 650), Пустынный оазис, Сакура

test('остров по силе: порог лесенки — уже этот остров, на единицу меньше — ещё предыдущий', () => {
  STEPS.slice(0, ISLANDS.length).forEach(([trophies, power], k) => {
    assert.equal(ISLANDS[k].from, trophies, `${ISLANDS[k].name}: порог кубков в лесенке и у острова один`);
    assert.equal(islandByPower(power), k, `${ISLANDS[k].name}: сила ${power} — уже он`);
    assert.equal(islandByPower(power - 1), Math.max(0, k - 1), `${ISLANDS[k].name}: сила ${power - 1} — ещё предыдущий`);
  });
  assert.equal(islandByPower(0), 0);
  assert.equal(islandByPower(600), 0, 'стартовая колода — Остров новичков');
  assert.equal(islandByPower(1e9), ISLANDS.length - 1);
});

test('остров по силе: островов меньше, чем ступеней лесенки, — выше последнего острова не уходим', () => {
  const cut = ISLANDS.splice(9); // как на основном боте: девять островов, лесенка — на тринадцать
  try {
    assert.equal(ISLANDS.length, 9);
    assert.equal(islandByPower(1e9), 8);
    assert.equal(islandByPower(STEPS[10][1]), 8, 'сила Драконьего пика — пока Инферно');
    assert.equal(islandByPower(STEPS[8][1] - 1), 7);
    const u = { trophies: 9000, cards: {}, stats: {} };
    deckOf(11)(u);
    assert.deepEqual(seasonStart(u), { power: bestPower(u), island: 8, from: ISLANDS[8].from });
    assert.equal(seasonStartView(u).next, null, 'дальше островов нет — «до следующего» не показываем');
  } finally { ISLANDS.push(...cut); }
  assert.equal(ISLANDS.length, STEPS.length);
});

test('сила колоды: самая сильная пятёрка из всех карт — точно, перебором всех пятёрок', () => {
  let seed = 20261126;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const five = (list) => { // все пятёрки из списка
    const out = [];
    const go = (from, cur) => { if (cur.length === 5) { out.push(cur); return; } for (let i = from; i < list.length; i++) go(i + 1, [...cur, list[i]]); };
    go(0, []);
    return out;
  };
  const verses = [...new Set(POOL_ALL.map((c) => c.verse))];
  for (let round = 0; round < 60; round++) {
    // половина раундов — с перекосом в один верс (союз на три и на пять), половина — карты откуда попало
    const home = verses[Math.floor(rnd() * verses.length)];
    const pool = round % 2 ? POOL_ALL.filter((c) => c.verse === home || rnd() < 0.08) : POOL_ALL;
    const ids = [...new Set(Array.from({ length: 40 }, () => pool[Math.floor(rnd() * pool.length)].id))].slice(0, 9);
    const u = { trophies: 0, stats: {}, cards: Object.fromEntries(ids.map((id) => [id, { s: 0, u: 1, st: 1 + Math.floor(rnd() * 10), lv: 1 + Math.floor(rnd() * 100) }])) };
    u.cards[ids[0]].u = 0; // не открытая — не в счёт
    const open = ids.slice(1);
    const brute = Math.max(...five(open).map((t) => teamPower(t.map((id) => unitOf(u, id, 0)))));
    assert.equal(bestPower(u), brute, `раунд ${round}: ${open.join(', ')}`);
  }
});

test('сила колоды: союз верса считается, основная команда и закрытые карты — нет', () => {
  const byVerse = {};
  for (const c of POOL_ALL.filter((x) => x.rarity === 'rare')) (byVerse[c.verse] ||= []).push(c.id);
  const [home, ...rest] = Object.keys(byVerse).filter((v) => byVerse[v].length >= 3);
  const a = byVerse[home].slice(0, 3), b = rest.slice(0, 3).map((v) => byVerse[v][0]);
  const u = { trophies: 0, stats: {}, cards: {} };
  for (const id of a) u.cards[id] = { s: 0, u: 1, st: 3, lv: 30 };
  for (const id of b) u.cards[id] = { s: 0, u: 1, st: 3, lv: 31 }; // чуть сильнее, из трёх других версов
  const units = (ids) => ids.map((id) => unitOf(u, id, 0));
  const top5 = teamPower(units([...b, a[0], a[1]])), union = teamPower(units([...a, b[0], b[1]]));
  assert.ok(union > top5, `три тянки одного верса (+${BATTLE.union3 * 100}%) сильнее пяти лучших по Красоте: ${union} и ${top5}`);
  assert.equal(bestPower(u), union);

  // основной командой стоят слабые — сила колоды прежняя; сильная, но не открытая карта её не поднимает
  const weak = POOL_ALL.filter((c) => c.rarity === 'common' && !u.cards[c.id]).slice(0, 5).map((c) => c.id);
  for (const id of weak) u.cards[id] = { s: 0, u: 1, st: 1, lv: 1 };
  u.team = { ids: weak, captain: weak[0] };
  assert.ok(teamPower(teamUnits(u, 0)) < union / 2);
  assert.equal(bestPower(u), union, 'снять сильных из команды перед концом сезона ничего не даёт');
  const myth = POOL_ALL.find((c) => c.rarity === 'mythic');
  u.cards[myth.id] = { s: 3, u: 0, st: 0, lv: 0 };
  assert.equal(bestPower(u), union, 'осколки не открытой Mythic — не карта');
  assert.equal(bestPower({ cards: {} }), 0);
  assert.equal(bestPower({}), 0);
});

test('сброс сезона: выше своего острова по силе — на его начало; на нём же — тоже на начало', async () => {
  const { call, edit } = setup();
  for (const [id, trophies] of [[1, 2600], [2, 2300], [3, 4300]]) {
    await call(id, 'me');
    edit(id, (u) => { deckOf(ICE)(u); at(trophies)(u); seasonOver(u); });
    const m = (await call(id, 'me')).me;
    assert.equal(m.trophies, ISLANDS[ICE].from, `${trophies} кубков, колода по силе Ледяного — на его порог`);
    assert.equal(m.island.index, ICE);
    assert.equal(m.stats.island, ICE, 'пол сезона — порог этого острова');
    assert.equal(m.stats.best, trophies, 'лучшие кубки за всё время сброс не трогает');
    const rep = m.seasonReport;
    assert.equal(rep.trophiesBefore, trophies);
    assert.equal(rep.trophiesAfter, ISLANDS[ICE].from);
    assert.equal(rep.start.island, ICE);
    assert.ok(rep.start.power >= STEPS[ICE][1] && rep.start.power < STEPS[ICE + 1][1], `сила колоды ${rep.start.power} — в вилке Ледяного`);
    assert.equal((await call(id, 'me')).me.trophies, ISLANDS[ICE].from, 'второй запрос в том же сезоне ничего не сбрасывает');
  }
});

test('сброс сезона: вверх не поднимает — кто ниже своего острова по силе или ровно на его пороге, остаётся при своих', async () => {
  const { call, edit } = setup();
  for (const [id, trophies] of [[1, 1500], [2, ISLANDS[ICE].from], [3, 40]]) {
    await call(id, 'me');
    edit(id, (u) => { deckOf(ICE)(u); at(trophies)(u); seasonOver(u); });
    const m = (await call(id, 'me')).me;
    assert.equal(m.trophies, trophies, `${trophies} кубков при колоде Ледяного — без изменений`);
    assert.equal(m.seasonReport.trophiesAfter, trophies);
    assert.equal(m.seasonReport.start.island, ICE, 'остров по силе в отчёте — тот же Ледяной');
    assert.equal(m.road.best, trophies, 'путь наград сброс не открывает');
    assert.equal(m.islandGot, islandIndex(trophies), 'и наград за острова, до которых игрок не доходил, не выдаёт');
  }
});

test('сброс сезона: стартовая колода — Остров новичков, откуда бы ни сбрасывало', async () => {
  const { db, call, edit } = setup();
  for (const [id, trophies] of [[1, 250], [2, 1000]]) {
    await call(id, 'me');
    edit(id, (u) => { at(trophies)(u); seasonOver(u); });
    assert.equal(seasonStart(loadUser(db, id)).island, 0);
    const m = (await call(id, 'me')).me;
    assert.equal(m.trophies, 0);
    assert.equal(m.seasonReport.start.island, 0);
  }
});

test('сброс сезона: считается вся коллекция, а не основная команда', async () => {
  const { db, call, edit } = setup();
  await call(1, 'me');
  edit(1, (u) => {
    const start = { ...u.cards }, team = { ...u.team }; // стартовые пять — они и стоят командой
    deckOf(OASIS)(u);
    Object.assign(u.cards, start);
    u.team = team;
    at(4300)(u); seasonOver(u);
  });
  const u0 = loadUser(db, 1);
  assert.ok(u0.team.ids.every((id) => CARD[id] && u0.cards[id].lv <= 1), 'командой стоят стартовые карты');
  const m = (await call(1, 'me')).me;
  assert.ok(m.power < STEPS[1][1], `сила основной команды ${m.power} — Остров новичков`);
  assert.equal(m.trophies, ISLANDS[OASIS].from, 'а сброс — по лучшей пятёрке коллекции: Оазис');
});

test('сброс сезона: открытое островами остаётся открытым — Испытания, обмен, перековка, зачёт друга', async () => {
  const { db, call, edit } = setup();
  await call(1, 'me');
  // дошёл до Сакуры со стартовой колодой (так поднимал прежний подбор), сезон кончился — сброс на Остров новичков
  edit(1, (u) => { u.tutorial = { step: 0, done: true, gift: true, rewarded: true }; u.level = TRADE.minLevel; at(1300)(u); });
  assert.equal((await call(1, 'me')).me.trials.open, true);
  edit(1, seasonOver);
  const m = (await call(1, 'me')).me;
  assert.equal(m.trophies, 0);
  assert.equal(m.stats.island, 0, 'лучший остров сезона — заново');
  assert.equal(m.islandGot, SAKURA, 'а лучший за всё время — Сакура');
  const u = loadUser(db, 1);
  assert.equal(islandEver(u), SAKURA);
  assert.ok(SAKURA >= TRIALS.island && SAKURA >= TRADE.minIsland && SAKURA >= FORGE.bigIsland && SAKURA >= REFERRAL.activation.island);
  assert.equal(m.trials.open, true, 'Испытания не закрылись');
  assert.equal((await call(1, 'trials')).data.open, true);
  assert.equal((await call(1, 'forge')).data.island, SAKURA, 'перековка Legendary и Mythic — по лучшему острову');
  assert.doesNotThrow(() => checkSelf(u, 'Тебе'), 'обмен не закрылся');
  // приглашённый друг: до острова дошёл в прошлом сезоне, третий день игры — уже после сброса
  const fr = { ...u, referrerId: 77, ref: {}, playDays: ['a', 'b', 'c'].slice(0, REFERRAL.activation.days) };
  assert.equal(checkActivation(db, fr, Date.now()), true, 'друг засчитан, хотя кубки сброшены');
  // в списке друзей и заявок у него рядом с нынешним островом — лучший: по нему клиент показывает «Обмен»
  assert.equal(brief(u).island, 0);
  assert.equal(brief(u).islandEver, SAKURA);

  // кто до острова не доходил ни разу — тому по-прежнему закрыто
  await call(2, 'me');
  edit(2, (x) => { x.tutorial = { step: 0, done: true, gift: true, rewarded: true }; x.level = TRADE.minLevel; });
  const fresh = loadUser(db, 2);
  assert.equal(islandEver(fresh), 0);
  assert.equal((await call(2, 'me')).me.trials.open, false);
  assert.throws(() => checkSelf(fresh, 'Тебе'), /нужно дойти до 2-го острова/);
});

test('сброс сезона: ушёл ниже Сакуры — вторая ячейка способностей в подборе больше не считается', async () => {
  const { db, call, edit } = setup();
  await call(1, 'me');
  edit(1, (u) => {
    deckOf(SAKURA - 1)(u);
    // слабейшая по редкости карта — 25-го уровня (на нём открывается вторая ячейка), остальные — пониже, пока колода
    // снова не впишется в вилку Неонового города
    const ids = [...u.team.ids].sort((x, y) => RARITY[CARD[x].rarity].base - RARITY[CARD[y].rarity].base);
    Object.assign(u.cards[ids[0]], { lv: 25, st: 3 });
    for (let k = 0; k < 400 && bestPower(u) >= STEPS[SAKURA][1]; k++) { const e = u.cards[ids[1 + (k % 4)]]; e.lv = Math.max(1, e.lv - 1); }
    at(1500)(u);
    recalcPower(u);
  });
  const before = loadUser(db, 1);
  assert.ok(bestPower(before) >= STEPS[SAKURA - 1][1] && bestPower(before) < STEPS[SAKURA][1], `колода по силе Неонового: ${bestPower(before)}`);
  assert.equal(cellsOf(before), abilityCells(SAKURA));
  assert.ok(cellsOf(before) > 0, 'на Сакуре вторая ячейка работает');
  assert.ok(teamUnits(before).some((t) => t.ab), 'и у карты 25-го уровня она открыта');
  edit(1, seasonOver);
  const m = (await call(1, 'me')).me;
  const after = loadUser(db, 1);
  assert.equal(m.trophies, ISLANDS[SAKURA - 1].from);
  assert.equal(cellsOf(after), 0);
  assert.equal(after.mpow, matchRating(teamUnits(after), after.team.captain), 'рейтинг подбора пересчитан при сбросе');
  assert.ok(after.mpow < before.mpow, `и стал меньше — ячейка больше не в счёт: ${before.mpow} → ${after.mpow}`);
});

test('окно сезона: с какого острова начнётся следующий сезон и сколько силы не хватает до следующего', async () => {
  const { db, call, edit } = setup();
  await call(1, 'me');
  edit(1, (u) => { deckOf(ICE)(u); at(2300)(u); });
  const power = bestPower(loadUser(db, 1));
  const s = (await call(1, 'season')).data;
  assert.deepEqual(s.start, { island: ICE, name: ISLANDS[ICE].name, from: ISLANDS[ICE].from, power, base: STEPS[ICE][1], keep: false,
    next: { island: OASIS, name: ISLANDS[OASIS].name, power: STEPS[OASIS][1] } });
  assert.equal(s.resetAbove, undefined, 'прежнего правила «выше 2 000 — наполовину» в ответе нет');
  assert.equal((await call(1, 'me')).me.trophies, 2300, 'окно сезона ничего не сбрасывает');

  // ниже своего острова — сброс не тронет
  edit(1, at(900));
  edit(1, (u) => { u.trophies = 900; u.stats.island = islandIndex(900); });
  assert.equal((await call(1, 'season')).data.start.keep, true);
  // колода сильнее верхней ступени — следующего острова нет
  const top = { trophies: 0, stats: {}, cards: {} };
  for (const c of POOL_ALL.filter((x) => x.rarity === 'mythic').slice(0, 5)) top.cards[c.id] = { s: 0, u: 1, st: 10, lv: 100 };
  const v = seasonStartView(top);
  assert.equal(v.island, islandByPower(bestPower(top)));
  assert.equal(v.keep, true);
  if (v.island === ISLANDS.length - 1) assert.equal(v.next, null); else assert.equal(v.next.island, v.island + 1);
});
