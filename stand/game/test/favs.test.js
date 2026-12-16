import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { makeApi } from '../server/api.js';

// Избранные карты (16.11.2026, разбор коллекции): card/fav, в профиле — me.favs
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
  return { call };
}

test('избранные: добавить и убрать, список — в профиле, повтор не двоит', async () => {
  const { call } = setup();
  const me = await call(41, 'me');
  assert.deepEqual(me.me.favs, []);
  const a = await call(41, 'card/fav', { id: 'onepiece-1', on: true });
  assert.ok(a.ok, a.error);
  assert.deepEqual(a.me.favs, ['onepiece-1']);
  await call(41, 'card/fav', { id: 'naruto-2', on: true });
  const b = await call(41, 'card/fav', { id: 'onepiece-1', on: true });
  assert.deepEqual(b.me.favs, ['onepiece-1', 'naruto-2']);
  const c = await call(41, 'card/fav', { id: 'onepiece-1', on: false });
  assert.deepEqual(c.me.favs, ['naruto-2']);
  const other = await call(42, 'me');
  assert.deepEqual(other.me.favs, []); // у другого игрока — свои
});

test('избранные: id не строкой, чужой ключ и неизвестная карта — отказ, список не меняется', async () => {
  const { call } = setup();
  await call(43, 'card/fav', { id: 'onepiece-1', on: true });
  for (const id of [['onepiece-1'], '__proto__', 'constructor', 'nope-1', 5, null]) {
    const r = await call(43, 'card/fav', { id, on: true });
    assert.equal(r.ok, false, `id ${JSON.stringify(id)} прошёл`);
  }
  const me = await call(43, 'me');
  assert.deepEqual(me.me.favs, ['onepiece-1']);
});
