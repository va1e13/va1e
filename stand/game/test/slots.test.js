// Слоты команд: пять составов, основной — команда для арены (u.team); слот полный (5 разных открытых) или пустой.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { POOL_ALL } from '../server/cards.js';
import { TEAM_SLOTS } from '../server/config.js';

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
const openAll = (u, ids) => { for (const id of ids) u.cards[id] = { s: 0, u: 1, st: 3, lv: 30 }; };

test('слоты: у нового игрока основная команда в слоте 1, остальные пустые', async () => {
  const { call } = setup();
  const me = (await call(1, 'me')).me;
  assert.equal(me.slots.length, TEAM_SLOTS);
  assert.equal(me.mainSlot, 0);
  assert.deepEqual(me.slots[0].ids, me.team.ids);
  assert.equal(me.slots[0].power, me.power);
  assert.ok(me.slots.slice(1).every((x) => x === null));
});

test('слоты: сохранить, очистить, сделать основным; основная команда = слот', async () => {
  const { call, edit, db } = setup();
  await call(2, 'me');
  const cute = POOL_ALL.filter((c) => c.style === 'cute').slice(0, 5).map((c) => c.id);
  edit(2, (u) => openAll(u, cute));
  const before = (await call(2, 'me')).me;
  // сохранить в слот 2: основная не меняется
  let r = await call(2, 'team/slot', { slot: 1, ids: cute, captain: cute[2] });
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.me.slots[1].ids, cute);
  assert.equal(r.me.slots[1].captain, cute[2]);
  assert.ok(r.me.slots[1].power > 0);
  assert.deepEqual(r.me.team.ids, before.team.ids);
  assert.equal(r.me.power, before.power);
  // неполный и с повтором — нельзя
  assert.equal((await call(2, 'team/slot', { slot: 1, ids: cute.slice(0, 4) })).ok, false);
  assert.equal((await call(2, 'team/slot', { slot: 1, ids: [cute[0], ...cute.slice(0, 4)] })).ok, false);
  assert.equal((await call(2, 'team/slot', { slot: 9, ids: cute })).ok, false);
  // сделать основным: команда арены и сила — из слота
  r = await call(2, 'team/main', { slot: 1 });
  assert.ok(r.ok, r.error);
  assert.equal(r.me.mainSlot, 1);
  assert.deepEqual(r.me.team.ids, cute);
  assert.equal(r.me.team.captain, cute[2]);
  assert.equal(r.me.power, r.me.slots[1].power);
  // прежняя основная осталась в слоте 1
  assert.deepEqual(r.me.slots[0].ids, before.team.ids);
  // правка основной команды прежним запросом team — попадает в её слот
  const swapped = [cute[1], cute[0], ...cute.slice(2)];
  r = await call(2, 'team', { ids: swapped, captain: cute[1] });
  assert.ok(r.ok);
  assert.deepEqual(r.me.slots[1].ids, swapped);
  // основную не очистить, другую — можно; пустой не сделать основным
  assert.equal((await call(2, 'team/slot', { slot: 1, ids: null })).ok, false);
  r = await call(2, 'team/slot', { slot: 0, ids: [] });
  assert.ok(r.ok);
  assert.equal(r.me.slots[0], null);
  assert.equal((await call(2, 'team/main', { slot: 0 })).ok, false);
  assert.equal(loadUser(db, 2).slots.length, TEAM_SLOTS);
});
