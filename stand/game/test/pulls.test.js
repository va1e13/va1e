import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { logPulls, pullHistory, KEEP } from '../server/game/pulls.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = async (uid, name, body = {}) => {
    const req = { headers: { 'x-dev-user': String(uid) } };
    try {
      return await api.handle(name, req, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  return { db, call };
}

test('история круток: хранится последние 100, новые сверху, десятка — в порядке выпадения', () => {
  const db = openDb(':memory:');
  const ten = (b) => Array.from({ length: 10 }, (_, k) => ({ id: `c${b}-${k}`, rarity: 'common', shards: 2, unlocked: k === 0 }));
  for (let b = 0; b < 12; b++) logPulls(db, 7, 'std', null, ten(b), 1000 + b);
  const h = pullHistory(db, 7);
  assert.equal(h.length, KEEP);
  assert.equal(h[0].id, 'c11-0'); // последняя десятка — первой, с её первой крутки
  assert.equal(h[9].id, 'c11-9');
  assert.equal(h[10].id, 'c10-0');
  assert.equal(h.at(-1).id, 'c2-9'); // две самые старые десятки ушли
  assert.equal(h[0].unlocked, true);
  assert.equal(db.prepare('SELECT count(*) AS n FROM pulls WHERE user_id = 7').get().n, KEEP);
  assert.deepEqual(pullHistory(db, 8), []); // у другого игрока — своя история
});

test('крутка и бесплатная крутка пишутся в историю, запрос истории — без профиля', async () => {
  const { db, call } = setup();
  await call(31, 'me');
  const p = await call(31, 'pull', { kind: 'std', count: 10 });
  assert.ok(p.ok, p.error);
  const u = loadUser(db, 31);
  u.freePullAt = 0;
  saveUser(db, u);
  const f = await call(31, 'free-pull');
  assert.ok(f.ok, f.error);
  const h = await call(31, 'gacha/history');
  assert.ok(h.ok, h.error);
  assert.equal(h.me, undefined);
  assert.equal(h.data.items.length, 11);
  assert.equal(h.data.items[0].id, f.data.results[0].id); // бесплатная — последней, значит первой
  assert.deepEqual(h.data.items.slice(1).map((x) => x.id), p.data.results.map((x) => x.id));
  assert.ok(h.data.items.every((x) => x.kind === 'std' && x.rarity && x.at > 0));
});
