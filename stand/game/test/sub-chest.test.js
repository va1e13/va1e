// Сундук подиума с «Блеском» (18.11.2026, хозяин игры: «4-й сундук с «Блеском»»): 20 наградных побед подписчика — ровно
// 4 сундука; без подписки — 3, как было. Повод — жалоба игрока: после третьего сундука шкала стояла на 5/5 и не открывалась.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { POOL_ALL } from '../server/cards.js';
import { REWARDS, SUB } from '../server/config.js';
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

// сильная команда, обучение пройдено; sub — «Блеск» на 30 дней
function ready(u, sub) {
  const ids = POOL_ALL.slice(0, 5).map((c) => c.id);
  for (const id of ids) u.cards[id] = { s: 0, u: 1, st: 10, lv: 100 };
  u.team = { ids, captain: ids[0] };
  u.tutorial = { step: 0, done: true, gift: true, rewarded: true };
  if (sub) u.sub = { until: Date.now() + SUB.days * 86400e3 };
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

test('«Блеск»: 20 наградных побед — 4 сундука подиума, по одному на каждые 5', async () => {
  const { db, call, edit } = setup();
  await call(1, 'me');
  edit(1, (u) => ready(u, true));
  const d0 = (await call(1, 'me')).me.daily;
  assert.equal(d0.winsPerDay, REWARDS.winsPerDay + SUB.extraWins);
  assert.equal(d0.chestsPerDay, REWARDS.chestsPerDay + SUB.extraChests);
  assert.equal(d0.chestsPerDay * REWARDS.chestEvery, d0.winsPerDay, 'наградные победы «Блеска» делятся на сундуки без остатка');
  const at = [];
  for (let k = 1; k <= d0.winsPerDay; k++) if ((await win(db, call, 1)).chest) at.push(k);
  assert.deepEqual(at, [5, 10, 15, 20]);
  const d = (await call(1, 'me')).me.daily;
  assert.equal(d.chests, 4);
  assert.equal(d.chestProgress, 0, 'шкала не стоит на 5/5');
});

test('«Блеск»: после трёх сундуков полная шкала открывает четвёртый на следующей победе (случай из жалобы)', async () => {
  const { db, call, edit } = setup();
  await call(2, 'me');
  edit(2, (u) => { ready(u, true); Object.assign(u.daily, { winsRewarded: 19, chests: 3, chestProgress: 5 }); });
  const r = await win(db, call, 2);
  assert.ok(r.chest, 'четвёртый сундук');
  assert.equal(r.chest.iskry, REWARDS.chest.iskry);
  const d = (await call(2, 'me')).me.daily;
  assert.deepEqual([d.chests, d.chestProgress, d.winsRewarded], [4, 0, 20]);
});

test('без «Блеска» сундуков подиума по-прежнему 3 в день, лишние победы копятся на завтра', async () => {
  const { db, call, edit } = setup();
  await call(3, 'me');
  edit(3, (u) => { ready(u, false); Object.assign(u.daily, { winsRewarded: 14, chests: 3, chestProgress: 4 }); });
  assert.equal((await call(3, 'me')).me.daily.chestsPerDay, REWARDS.chestsPerDay);
  const r = await win(db, call, 3);
  assert.equal(r.chest, null);
  assert.equal((await call(3, 'me')).me.daily.chestProgress, REWARDS.chestEvery);
});
