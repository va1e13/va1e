// Метки подарков от друзей и дневной предел (30.11.2026, хозяин игры прислал снимок с основного: точки на «Друзья»
// и «Профиль» и «1» на конверте горели, а нажатие отвечало «За сутки можно забрать не больше 10 подарков»).
// Метка считает только подарки, которые сегодня ещё можно забрать.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { FRIENDS } from '../server/config.js';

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

test('подарки: метка — только то, что сегодня ещё можно забрать', async () => {
  const { call, edit } = setup();
  const ME = 300, extra = 2, n = FRIENDS.giftsPerDay + extra;
  await call(ME, 'me');
  for (let k = 1; k <= n; k++) {
    const id = ME + k;
    await call(id, 'me');
    assert.ok((await call(id, 'friends/add', { query: String(ME) })).ok);
    assert.ok((await call(ME, 'friends/accept', { id })).ok);
    assert.ok((await call(id, 'friends/gift', { id: ME })).ok);
  }
  // до забора: ждёт 12, а метка — сколько можно забрать за сутки (10)
  assert.equal((await call(ME, 'me')).me.badges.gifts, FRIENDS.giftsPerDay);

  const g = await call(ME, 'friends/claim-gifts');
  assert.ok(g.ok, g.error);
  assert.equal(g.data.count, FRIENDS.giftsPerDay);

  // предел взят: метки нет, хотя 2 подарка ещё ждут; список это показывает
  assert.equal((await call(ME, 'me')).me.badges.gifts, 0);
  const F = (await call(ME, 'friends')).data;
  assert.equal(F.gifts, extra);
  assert.equal(F.giftsLeft, 0);
  assert.equal((await call(ME, 'friends/claim-gifts')).ok, false, 'сверх предела забрать нельзя');

  // новый день (дневные счётчики сброшены): оставшиеся снова в метке и забираются
  edit(ME, (u) => { u.daily.day = 'прошлый'; });
  assert.equal((await call(ME, 'me')).me.badges.gifts, extra);
  const g2 = await call(ME, 'friends/claim-gifts');
  assert.ok(g2.ok, g2.error);
  assert.equal(g2.data.count, extra);
  assert.equal((await call(ME, 'me')).me.badges.gifts, 0);
});
