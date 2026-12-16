// «Подарить всем» (разбор вкладки «Друзья» 17.11.2026, п. 3): friends/gift-all дарит всем друзьям, кому сегодня ещё не подарено,
// по одному подарку в день каждому; второй раз — отказ; подарок доходит как обычный (friends → gifts у получателя).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { makeApi } from '../server/api.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = (uid, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body).catch((e) => ({ ok: false, error: e.message }));
  return { db, call };
}

test('friends/gift-all: всем, кому сегодня ещё не подарено; повтор — отказ', async () => {
  const { call } = setup();
  const nick = async (id) => (await call(id, 'me')).me.nick;
  const n1 = await nick(1); await nick(2); await nick(3); await nick(4);
  for (const id of [2, 3, 4]) {
    await call(id, 'friends/add', { query: n1 });
    assert.ok((await call(1, 'friends/accept', { id })).ok);
  }
  // одному уже подарено по одному
  assert.ok((await call(1, 'friends/gift', { id: 3 })).ok);
  const r = await call(1, 'friends/gift-all');
  assert.ok(r.ok, r.error);
  assert.equal(r.data.sent, 2, 'двоим, третьему уже подарено');
  const again = await call(1, 'friends/gift-all');
  assert.equal(again.ok, false);
  assert.match(again.error, /всем уже подарено/);
  for (const id of [2, 3, 4]) {
    const f = await call(id, 'friends');
    assert.equal(f.data.gifts, 1, `у ${id} — подарок`);
  }
  const mine = await call(1, 'friends');
  assert.ok(mine.data.friends.every((p) => p.giftSent), 'в списке у всех «подарено»');
});

test('friends/gift-all без друзей — отказ', async () => {
  const { call } = setup();
  await call(9, 'me');
  const r = await call(9, 'friends/gift-all');
  assert.equal(r.ok, false);
});
