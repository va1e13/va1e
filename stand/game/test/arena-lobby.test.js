// Разбор арены 16.11.2026, п. 5: у «Продолжить бой» вместо силы команды — ход и соперник идущего боя (me.battleInfo).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { BATTLE } from '../server/config.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = (uid, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body).catch((e) => ({ ok: false, error: e.message }));
  const veteran = async (uid) => { await call(uid, 'me'); const u = loadUser(db, uid); u.tutorial.done = true; u.tutorial.rewarded = true; u.stats.battles = 5; saveUser(db, u); };
  return { db, call, veteran };
}

test('арена: без боя battleInfo пуст, в бою — ход, предел ходов, соперник и вид', async () => {
  const { call, veteran } = setup();
  await veteran(1);
  let me = (await call(1, 'me')).me;
  assert.equal(me.battleActive, false);
  assert.equal(me.battleInfo, null);
  const st = await call(1, 'battle/start');
  assert.ok(st.ok, st.error);
  me = (await call(1, 'me')).me;
  assert.equal(me.battleActive, true);
  assert.equal(me.battleInfo.turn, st.data.state.turn);
  assert.equal(me.battleInfo.max, BATTLE.maxTurns);
  assert.equal(me.battleInfo.opp, st.data.opp.name);
  assert.equal(me.battleInfo.kind, st.data.opp.kind);
});

test('живой бой: соперник у каждого — другой игрок', async () => {
  const { call } = setup();
  const n11 = (await call(11, 'me')).me.nick, n12 = (await call(12, 'me')).me.nick;
  await call(11, 'friends/add', { query: n12 });
  assert.ok((await call(12, 'friends/accept', { id: 11 })).ok);
  assert.ok((await call(11, 'duel/invite', { id: 12 })).ok);
  assert.ok((await call(12, 'duel/accept', { from: 11 })).ok);
  const a = (await call(11, 'me')).me.battleInfo, b = (await call(12, 'me')).me.battleInfo;
  assert.deepEqual([a.kind, a.opp], ['duel', n12]);
  assert.deepEqual([b.kind, b.opp], ['duel', n11]);
});
