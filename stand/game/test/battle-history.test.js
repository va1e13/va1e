// История боёв (17.11.2026, второй разбор профиля: окно «Последние бои» по плитке «победы / бои»): battles/history — лёгкий
// запрос, последние завершённые бои игрока с итогом и соперником; чужие бои и недоигранный бой в историю не попадают.
// И me.createdAt — «в игре с …» в профиле.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = (uid, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body).catch((e) => ({ ok: false, error: e.message }));
  const veteran = async (uid) => { await call(uid, 'me'); const u = loadUser(db, uid); u.tutorial.done = true; u.tutorial.rewarded = true; u.stats.battles = 5; saveUser(db, u); };
  return { db, call, veteran };
}

test('battles/history: сданный бой — поражение «сдача» с соперником; недоигранный и чужие — нет', async () => {
  const { call, veteran } = setup();
  await veteran(1);
  await veteran(2);
  let h = await call(1, 'battles/history');
  assert.ok(h.ok, h.error);
  assert.deepEqual(h.data.items, [], 'боёв ещё не было');
  assert.equal(h.me, undefined, 'лёгкий ответ — без me');

  const st = await call(1, 'battle/start');
  assert.ok(st.ok, st.error);
  h = await call(1, 'battles/history');
  assert.equal(h.data.items.length, 0, 'идущий бой в историю не попадает');

  const r = await call(1, 'battle/act', { battleId: st.data.id, action: { type: 'surrender' } });
  assert.ok(r.ok, r.error);
  h = await call(1, 'battles/history');
  assert.equal(h.data.items.length, 1);
  const b = h.data.items[0];
  assert.equal(b.win, false);
  assert.equal(b.reason, 'surrender');
  assert.ok(['bot', 'player'].includes(b.kind), b.kind);
  assert.equal(typeof b.opp.name, 'string');
  assert.ok(b.opp.name.length > 0, 'у соперника есть имя');
  assert.ok(b.at > 0);
  assert.equal(b.delta, r.data.result.trophiesDelta, 'кубки — как в итоге боя');

  const other = await call(2, 'battles/history');
  assert.equal(other.data.items.length, 0, 'чужие бои не видны');
});

test('me.createdAt — дата прихода в игру', async () => {
  const { call } = setup();
  const t0 = Date.now();
  const r = await call(7, 'me');
  assert.ok(r.ok, r.error);
  const me = r.me; // профиль — рядом с data, как у всех нелёгких запросов
  assert.ok(me.createdAt >= t0 - 1000 && me.createdAt <= Date.now(), String(me.createdAt));
});
