// Разовый шаг 02.12.2026: прибавка кубков названному игроку (хозяин игры: «выдай пользователю unlucky 23 кубка»; reset.js addCupsNamed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openDb, loadUser, saveUser, getMeta } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { ISLANDS } from '../server/config.js';
import { loadBattle, storeBattle } from '../server/game/arena.js';
import { addCupsNamed, CUPS_ADD_20261202 } from '../server/game/reset.js';

const FLAG = 'cups_add_unlucky_20261202';
// игроки: [id, ник в игре, ник в Telegram, кубки]
async function world(players) {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = async (uid, name, body = {}) => {
    try { return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body); } catch (e) { return { ok: false, error: e.message }; }
  };
  for (const [id, nick, username, cups = 0] of players) {
    await call(id, 'me');
    const u = loadUser(db, id);
    u.nick = nick; u.tg = { ...(u.tg || {}), username };
    u.trophies = cups; u.stats.best = cups; u.stats.battles = 30;
    u.tutorial = { step: 0, done: true, gift: true, rewarded: true };
    saveUser(db, u);
  }
  return { db, call };
}
const cups = (db, ...ids) => ids.map((id) => loadUser(db, id).trophies);
async function win(db, call, id) { // соперница почти без Харизмы — победа
  const s = await call(id, 'battle/start');
  assert.ok(s.ok, s.error);
  const b = loadBattle(db, id);
  for (const x of b.state.sides.B.units) x.hp = 1;
  storeBattle(db, b, Date.now());
  for (let k = 0; k < 60; k++) { const r = await call(id, 'battle/act', { battleId: s.data.id, action: { type: 'auto', plain: true } }); if (r.data.result) return r.data.result; }
  assert.fail('бой не кончился');
}

test('кубки прибавлены: только кубки и лучший результат, один раз; порог острова засчитывает следующий бой', async () => {
  const { db, call } = await world([[1, 'unlucky', 'someone', 277], [2, 'Lucky', 'lucky', 500], [3, 'Вася', '', 100]]);
  const r = addCupsNamed(db);
  assert.deepEqual(r.map((x) => [x.set, x.id, x.nick, x.was, x.now, x.add, x.n]), [[true, 1, 'unlucky', 277, 300, 23, 1]]);
  const u = loadUser(db, 1);
  assert.equal(u.trophies, 300);
  assert.equal(u.stats.best, 300, 'лучшие кубки подросли вместе с кубками');
  assert.equal(u.stats.island, 0, 'остров сезона не тронут — прибытие засчитает бой');
  assert.deepEqual(cups(db, 2, 3), [500, 100], 'остальные не тронуты');
  const flag = JSON.parse(getMeta(db, FLAG));
  assert.deepEqual([flag.set, flag.add, flag.n, flag.who[0].id, flag.who[0].trophies, flag.who[0].best], [true, 23, 1, 1, 277, 277], 'кому и сколько было — в метке');
  assert.deepEqual(addCupsNamed(db), [], 'второй запуск ничего не делает');
  assert.deepEqual(cups(db, 1), [300]);
  const m = (await call(1, 'me')).me;
  assert.equal(m.trophies, 300);
  assert.equal(m.island.index, 1, 'на экране — уже следующий остров');
  const won = await win(db, call, 1);
  assert.ok(won.win && won.trophies > 300, `победа — обычная прибавка (${won.trophies})`);
  assert.equal(won.newIsland?.index, 1, 'первая же победа засчитала прибытие на остров');
  assert.deepEqual(won.newIsland.reward, ISLANDS[1].firstReward || null, 'с обычной наградой за прибытие');
  assert.equal(loadUser(db, 1).stats.island, 1);
});

test('кого ищет: ник в игре целиком, нет такого — ник в Telegram целиком, нет и его — единственный, у кого имя входит в ник; регистр не важен', async () => {
  const one = async (players) => { const { db } = await world(players); return addCupsNamed(db)[0]; };
  assert.deepEqual(await one([[1, 'Вася', '', 50], [2, 'UnLucky', '', 50]]).then((r) => [r.set, r.id, r.now]), [true, 2, 73], 'ник в игре, регистр не важен');
  assert.deepEqual(await one([[1, 'Вася', 'Unlucky', 50], [2, 'Петя', 'petya', 50]]).then((r) => [r.set, r.id, r.who[0].username]), [true, 1, 'Unlucky'], 'ник в Telegram');
  assert.deepEqual(await one([[1, 'unlucky2', '', 50], [2, 'unlucky', '', 50], [3, 'xXunluckyXx', '', 50]]).then((r) => [r.set, r.id, r.n]), [true, 2, 1], 'есть ник целиком — берётся он, а не похожие');
  assert.deepEqual(await one([[1, 'Вася', 'unlucky', 50], [2, 'unlucky', 'other', 60]]).then((r) => [r.set, r.id, r.n]), [true, 2, 1], 'ник в игре важнее ника в Telegram у другого игрока');
  assert.deepEqual(await one([[1, 'Вася', 'unlucky', 50], [2, 'unlucky7', '', 60]]).then((r) => [r.set, r.id, r.n]), [true, 1, 1], 'ник в Telegram целиком важнее похожего ника в игре');
  assert.deepEqual(await one([[1, 'xX_Unlucky_Xx', '', 50], [2, 'Вася', '', 50]]).then((r) => [r.set, r.id]), [true, 1], 'целиком нет — единственный, у кого имя входит в ник');
});

test('подходят несколько или никого нет — никто не тронут, метка стоит, в ответе — кто подошёл', async () => {
  let { db } = await world([[1, 'unlucky1', '', 50], [2, 'the unlucky', 'u2', 60], [3, 'Вася', '', 70]]);
  let [r] = addCupsNamed(db);
  assert.deepEqual([r.set, r.n, r.id, r.was, r.now], [false, 2, null, null, null]);
  assert.deepEqual(r.who.map((p) => [p.id, p.nick, p.username, p.trophies]), [[1, 'unlucky1', '', 50], [2, 'the unlucky', 'u2', 60]]);
  assert.deepEqual(cups(db, 1, 2, 3), [50, 60, 70]);
  assert.equal(JSON.parse(getMeta(db, FLAG)).set, false);
  assert.deepEqual(addCupsNamed(db), [], 'второй раз не ищет');
  // один и тот же ник в Telegram записан у двоих (в базе это бывает: ник переходил от аккаунта к аккаунту)
  ({ db } = await world([[1, 'Петя', 'unlucky', 50], [2, 'Вася', 'Unlucky', 60]]));
  [r] = addCupsNamed(db);
  assert.deepEqual([r.set, r.n], [false, 2]);
  assert.deepEqual(cups(db, 1, 2), [50, 60]);
  ({ db } = await world([[1, 'Вася', '', 50]]));
  [r] = addCupsNamed(db);
  assert.deepEqual([r.set, r.n, r.who], [false, 0, []]);
  assert.deepEqual(cups(db, 1), [50]);
  assert.deepEqual(addCupsNamed(db), []);
});

test('по id — для игрока, которого по имени не найти; пустое имя никому не подходит', async () => {
  const { db } = await world([[1, 'Вася', '', 50], [2, 'Петя', '', 60]]);
  assert.deepEqual(addCupsNamed(db, [{ id: 1, add: 23 }]).map((x) => [x.set, x.id, x.was, x.now]), [[true, 1, 50, 73]]);
  assert.deepEqual(addCupsNamed(db, [{ id: 777, add: 23 }]).map((x) => [x.set, x.n]), [[false, 0]]);
  assert.ok(getMeta(db, 'cups_add_1_20261202') && getMeta(db, 'cups_add_777_20261202'));
  assert.deepEqual(addCupsNamed(db, [{ name: ' ', add: 23 }]).map((x) => [x.set, x.n]), [[false, 0]]);
  assert.deepEqual(cups(db, 1, 2), [73, 60]);
});

test('index.js: шаг — только на боевом сервере, тестовый бот (DEV) не трогается; в списке — unlucky, +23', () => {
  const src = fs.readFileSync(new URL('../server/index.js', import.meta.url), 'utf8');
  const i = src.indexOf('tx(db, () => addCupsNamed(db))');
  assert.ok(i > 0);
  assert.ok(src.slice(0, i).lastIndexOf("if ((env.BOT_TOKEN && env.DEV !== '1') || env.DATA_STEPS === '1') {") > i - 400);
  assert.deepEqual(CUPS_ADD_20261202, [{ name: 'unlucky', add: 23 }]);
});
