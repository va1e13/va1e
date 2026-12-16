// Награда за победу на арене (26.11.2026, хозяин игры спросил, сколько дают за победы, сначала ответил «давай х2.5», потом «давай
// лучше 2х за бой и 1.5х сундук подиума»): искры за победу — 40 × бонус острова (было 20) за первые 15 побед в день; сундук подиума
// за каждые 5 наградных побед — 75 искр и 3 крутки стандартного пака (было 50 и 2); поражения и лимит побед — как были.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { POOL_ALL } from '../server/cards.js';
import { ISLANDS, REWARDS } from '../server/config.js';
import { loadBattle, storeBattle } from '../server/game/arena.js';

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

// сильная команда, обучение пройдено, награды всех островов уже получены — в итоге боя только награда за победу
function ready(u) {
  const ids = POOL_ALL.slice(0, 5).map((c) => c.id);
  for (const id of ids) u.cards[id] = { s: 0, u: 1, st: 10, lv: 100 };
  u.team = { ids, captain: ids[0] };
  u.tutorial = { step: 0, done: true, gift: true, rewarded: true };
  u.stats.islandGot = ISLANDS.length - 1;
}

// победа на арене: у соперницы по 1 Харизмы, дальше автоход до итога
async function win(db, call, uid) {
  const s = await call(uid, 'battle/start');
  assert.ok(s.ok, s.error);
  const b = loadBattle(db, uid);
  for (const x of b.state.sides.B.units) x.hp = 1;
  storeBattle(db, b, Date.now());
  for (let k = 0; k < 40; k++) {
    const r = await call(uid, 'battle/act', { battleId: s.data.id, action: { type: 'auto', plain: true } });
    assert.ok(r.ok, r.error);
    if (r.data.result) { assert.equal(r.data.result.win, true, r.data.result.reason); return r.data.result; }
  }
  assert.fail('бой не кончился');
}

test('награда за победу (26.11.2026): 40 × бонус острова — от 40 на первых трёх островах до 64 на Инферно и 80 на Звёздном троне; сундук — 75 искр и 3 крутки', () => {
  assert.equal(REWARDS.win, 40);
  assert.deepEqual(ISLANDS.map((isl) => Math.round(REWARDS.win * (1 + isl.bonus))), [40, 40, 40, 44, 48, 52, 56, 60, 64, 68, 72, 76, 80]);
  assert.deepEqual(REWARDS.chest, { iskry: 75, shards: 3 });
  // остальное за бои не менялось
  assert.equal(REWARDS.chestEvery, 5);
  assert.equal(REWARDS.chestsPerDay, 3);
  assert.equal(REWARDS.winsPerDay, 15);
  assert.equal(REWARDS.loss, 5);
});

test('победа на арене: 40 искр на острове новичков, 64 на Инферно', async () => {
  const { db, call, edit } = setup();
  await call(1, 'me');
  edit(1, (u) => { ready(u); u.trophies = 100; u.stats.best = 100; u.stats.island = 0; });
  const iskry0 = loadUser(db, 1).iskry;
  const r1 = await win(db, call, 1);
  assert.equal(r1.newIsland, null);
  assert.equal(r1.iskry, 40);
  assert.equal(r1.chest, null);
  assert.equal(loadUser(db, 1).iskry - iskry0, 40, 'начислено столько же, сколько в итоге боя');

  // острова 10–13 (ветка test Кента, 26.11.2026) идут после Инферно — ищем его по имени
  const INFERNO = ISLANDS.findIndex((isl) => isl.name === 'Инферно');
  assert.ok(INFERNO > 0);
  edit(1, (u) => { u.trophies = ISLANDS[INFERNO].from + 100; u.stats.best = u.trophies; u.stats.island = INFERNO; });
  const r2 = await win(db, call, 1);
  assert.equal(r2.newIsland, null);
  assert.equal(r2.iskry, 64);
});

test('пятая наградная победа открывает сундук подиума: 75 искр и 3 крутки стандартного пака', async () => {
  const { db, call, edit } = setup();
  await call(2, 'me');
  edit(2, (u) => { ready(u); u.trophies = 100; u.stats.best = 100; u.stats.island = 0; Object.assign(u.daily, { winsRewarded: 4, chestProgress: 4, chests: 0 }); });
  const iskry0 = loadUser(db, 2).iskry;
  const r = await win(db, call, 2);
  assert.equal(r.iskry, 40);
  assert.equal(r.chest.iskry, 75);
  assert.equal(r.chest.shards.length, 3, 'три крутки стандартного пака');
  assert.equal(loadUser(db, 2).iskry - iskry0, 40 + 75, 'за победу и из сундука');
  const d = loadUser(db, 2).daily;
  assert.deepEqual([d.chests, d.chestProgress, d.winsRewarded], [1, 0, 5]);
});
