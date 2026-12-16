// Открытие пути наград и островов 9–13 по времени (30.11.2026, хозяин игры: «залей в основного все что мы добавили, ток открой путь
// наград и новые острова после 00 по мск»; server/game/opening.js). До 01.12.2026 00:00 МСК на боевом сервере островов восемь и пути
// нет, в этот миг всё открывается само. Время в тесте сдвигает Date.now.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { POOL_ALL } from '../server/cards.js';
import { ISLANDS, LADDER } from '../server/config.js';
import { loadBattle, storeBattle, ladderBot } from '../server/game/arena.js';
import { seasonId, seasonStartsAt } from '../server/game/season.js';
import { islandByPower, islandIndex } from '../server/game/user.js';
import { ROAD_TILES } from '../server/game/road.js';
import { OPENING, holdNew, isOpen, onOpened, openNew } from '../server/game/opening.js';

const realNow = Date.now;
const AT = Date.parse('2026-12-01T00:00:00+03:00');
const NAMES = ISLANDS.map((x) => x.name);
const setNow = (t) => { Date.now = () => t; };

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = async (uid, name, body = {}) => {
    const req = { headers: { 'x-dev-user': String(uid) } };
    try { return await api.handle(name, req, body); } catch (e) { return { ok: false, error: e.message }; }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  return { db, api, call, edit };
}
function ready(u) {
  const ids = POOL_ALL.slice(0, 5).map((c) => c.id);
  for (const id of ids) u.cards[id] = { s: 0, u: 1, st: 10, lv: 100 };
  u.team = { ids, captain: ids[0] };
  u.tutorial = { step: 0, done: true, gift: true, rewarded: true };
}
async function fight(db, call, uid) {
  const s = await call(uid, 'battle/start');
  assert.ok(s.ok, s.error);
  const b = loadBattle(db, uid);
  for (const x of b.state.sides.B.units) x.hp = 1;
  storeBattle(db, b, Date.now());
  for (let k = 0; k < 60; k++) {
    const r = await call(uid, 'battle/act', { battleId: s.data.id, action: { type: 'auto', plain: true } });
    assert.ok(r.ok, r.error);
    if (r.data.result) return r.data.result;
  }
  assert.fail('бой не кончился');
}

test('открытие — ровно в начале сезона 01.12.2026 00:00 МСК', () => {
  assert.equal(OPENING.at, AT);
  assert.equal(seasonStartsAt(seasonId(AT)), AT, 'новый сезон начинается в тот же миг');
  assert.equal(seasonId(AT - 1), seasonId(AT) - 1);
});

test('без закрытия (тесты, стенды, тестовый бот) открыто всё', async () => {
  const { api, call } = setup();
  assert.ok(isOpen());
  assert.equal(api.roster().islands.length, 13);
  assert.ok(api.roster().road.length > 50);
  const me = (await call(1, 'me')).me;
  assert.ok(me.road);
  assert.ok(!/-0$/.test(me.rosterVer));
});

test('до 00:00 — восемь островов и пути нет; в 00:00 открывается само, ростер перечитывается, сезон считает новые острова', async () => {
  const { db, api, call, edit } = setup();
  try {
    setNow(AT - 3600e3);
    assert.equal(holdNew(Date.now()), true);
    assert.equal(holdNew(Date.now()), false, 'второй раз закрывать нечего');
    assert.ok(!isOpen());
    assert.deepEqual(ISLANDS.map((x) => x.name), NAMES.slice(0, 8));
    let opened = 0;
    onOpened(() => { opened++; });

    // ростер и профиль — как на прежнем сервере: восемь островов, пути нет
    const before = (await call(1, 'roster')).data;
    assert.equal(before.islands.length, 8);
    assert.equal(before.road, undefined);
    assert.ok(!JSON.stringify(before).includes('"road"'));
    let me = (await call(1, 'me')).me;
    assert.equal(me.road, undefined);
    assert.equal(me.rosterVer, before.ver, 'клиент ростер зря не перечитывает');
    assert.ok(!me.titleGoals.some((g) => g.k === 'throne'), 'титула за последний остров ещё нет');
    assert.ok(me.titleGoals.some((g) => g.k === 'olympus'));
    assert.equal((await call(1, 'road/claim', { at: 50 })).error, 'Такой награды на пути нет');
    assert.equal((await call(1, 'road/claim', { all: true })).error, 'Такой награды на пути нет');

    // кубков больше порога Инферно — игрок всё ещё на Олимпе; бой идёт, наград пути и нового острова нет
    edit(1, (u) => { ready(u); u.trophies = 6000; u.stats.best = 6000; u.stats.island = 7; u.stats.islandGot = 7; });
    me = (await call(1, 'me')).me;
    assert.equal(me.island.index, 7);
    assert.equal(me.island.next, null);
    assert.ok(!me.profile.frames.includes('look-island-inferno'), 'рамки нового острова ещё нет');
    const r1 = await fight(db, call, 1);
    assert.equal(r1.newIsland, null);
    assert.equal(r1.road, undefined);
    assert.equal(loadUser(db, 1).stats.island, 7);
    // порог вступления в гильдию — только по открытым островам
    const g = await call(1, 'guild/create', { name: 'Проверка', emblem: 'x', entry: 'open', min: 5200 });
    assert.equal(g.ok, false);

    // за миг до полуночи закрыто, в полночь — открыто
    setNow(AT - 1);
    assert.equal(openNew(Date.now()), false);
    assert.equal((await call(1, 'roster')).data.islands.length, 8);
    setNow(AT);
    const after = (await call(1, 'roster')).data;
    assert.equal(opened, 1);
    assert.ok(isOpen());
    assert.deepEqual(ISLANDS.map((x) => x.name), NAMES, 'острова на месте, порядок прежний');
    assert.equal(after.islands.length, 13);
    assert.deepEqual(after.road.map((x) => x.at), ROAD_TILES.map((t) => t.at));
    assert.notEqual(after.ver, before.ver, 'метка ростера сменилась — открытая игра его перечитает');
    assert.equal(openNew(Date.now()), false, 'второй раз открывать нечего');
    assert.equal(holdNew(Date.now()), false, 'после полуночи перезапуск ничего не закрывает');

    // первый запрос игрока после 00:00 — новый сезон, сброс считает уже 13 островов
    me = (await call(1, 'me')).me;
    assert.equal(me.rosterVer, after.ver);
    const u = loadUser(db, 1);
    assert.equal(u.season.id, seasonId(AT));
    const k = islandByPower(u.seasonReport.start.power);
    assert.equal(u.trophies, Math.min(u.seasonReport.trophiesBefore, ISLANDS[k].from));
    assert.ok(me.road.ready > 0, 'открытые плитки пути ждут');
    assert.ok(me.titleGoals.some((x) => x.k === 'throne'));
    assert.ok(!me.profile.frames.includes('look-island-inferno'), 'лучшие кубки 6 000, но на Инферно он ещё не приходил — рамки нет');
    const c = await call(1, 'road/claim', { at: 50 });
    assert.ok(c.ok, c.error);
  } finally {
    Date.now = realNow;
    if (!isOpen()) openNew(AT);
    onOpened(null);
  }
  assert.deepEqual(ISLANDS.map((x) => x.name), NAMES);
});

test('сброс сезона в первый миг: сильная колода на 6 000 кубков начинает с Инферно, а не с Олимпа', async () => {
  const { db, call, edit } = setup();
  try {
    setNow(AT - 60e3);
    assert.equal(holdNew(Date.now()), true);
    await call(1, 'me');
    const [lo, hi] = [LADDER.steps[8][1], LADDER.steps[9][1]];
    const bt = ladderBot(8, (lo + hi) / 2, 0, [lo, hi]);
    edit(1, (u) => {
      u.cards = Object.fromEntries(bt.team.map((t) => [t.id, { s: 0, u: 1, st: t.stars, lv: t.level }]));
      u.team = { ids: bt.team.map((t) => t.id), captain: bt.captain }; u.slots = null;
      u.trophies = 6000; u.stats.best = 6000; u.stats.island = 7;
      u.tutorial = { step: 0, done: true, gift: true, rewarded: true };
    });
    await call(1, 'me');
    setNow(AT); // этот же запрос и открывает острова, и сбрасывает сезон
    await call(1, 'me');
    const u = loadUser(db, 1);
    assert.equal(u.trophies, 5200);
    assert.equal(islandIndex(u.trophies), 8);
    assert.equal(u.seasonReport.start.island, 8);

    // остров открылся под ним: награда за прибытие на Инферно не «съедена» сбросом — её выдаёт первая победа
    const iskry0 = u.iskry, ess0 = u.essence || 0;
    assert.equal((await call(1, 'me')).me.islandGot, 7, 'Инферно ещё не получена');
    const r = await fight(db, call, 1);
    assert.equal(r.win, true);
    assert.equal(r.newIsland.index, 8);
    assert.deepEqual(r.newIsland.reward, ISLANDS[8].firstReward);
    const v = loadUser(db, 1);
    assert.ok(v.iskry - iskry0 >= ISLANDS[8].firstReward.iskry);
    assert.equal((v.essence || 0) - ess0, ISLANDS[8].firstReward.essence);
    const came = (await call(1, 'me')).me;
    assert.equal(came.islandGot, 8);
    assert.ok(came.profile.frames.includes('look-island-inferno'), 'пришёл — рамка Инферно открыта');
    assert.equal((await fight(db, call, 1)).newIsland, null, 'второй раз не выдаётся');
  } finally {
    Date.now = realNow;
    if (!isOpen()) openNew(AT);
  }
});

test('закрывает только боевой сервер: в index.js — с ботом и не DEV', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../server/index.js', import.meta.url), 'utf8');
  assert.ok(src.includes("if (env.OPEN_GATE === '1' || (env.BOT_TOKEN && env.DEV !== '1' && env.OPEN_GATE !== '0')) {"));
  assert.ok(src.includes('setTimeout(() => openNew(), at - Date.now() + 50).unref();'));
  const api = fs.readFileSync(new URL('../server/api.js', import.meta.url), 'utf8');
  assert.ok(api.indexOf('openNew(Date.now());') < api.indexOf("if (name === 'roster') return"), 'открытие — до всего остального в запросе');
});
