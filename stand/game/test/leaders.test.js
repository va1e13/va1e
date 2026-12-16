import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = async (uid, name, body = {}) => {
    try { return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body); } catch (e) { return { ok: false, error: e.message }; }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  return { call, edit };
}

// 1: 100 (остров 1), 2 и 3: по 350 (остров 2, при равенстве выше тот, кто пришёл раньше), 4: 900, 5: 20
async function fivePlayers() {
  const t = setup();
  const trophies = { 1: 100, 2: 350, 3: 350, 4: 900, 5: 20 };
  for (const id of Object.keys(trophies)) { await t.call(id, 'me'); t.edit(Number(id), (u) => { u.trophies = trophies[id]; }); }
  return t;
}

test('лидеры по трофеям: место с учётом равенства и сколько нужно до следующего', async () => {
  const { call } = await fivePlayers();
  const r = (await call(3, 'leaderboard', { kind: 'trophies' })).data;
  assert.deepEqual(r.top.map((p) => p.id), [4, 2, 3, 1, 5]);
  assert.equal(r.me.place, 3);
  assert.equal(r.me.gap, 1, 'при равных трофеях обойти — значит набрать на один больше');
  assert.equal(r.me.total, 5);
  assert.equal(typeof r.top[0].island, 'number');
  const top = (await call(4, 'leaderboard', { kind: 'trophies' })).data.me;
  assert.equal(top.place, 1);
  assert.equal(top.gap, 0);
});

test('«Мой остров»: только игроки своего острова и место среди них', async () => {
  const { call } = await fivePlayers();
  const r = (await call(3, 'leaderboard', { kind: 'island' })).data;
  assert.deepEqual(r.top.map((p) => p.id), [2, 3]);
  assert.equal(r.island.name, 'Пляжный');
  assert.equal(r.me.place, 2);
  assert.equal(r.me.total, 2);
  const low = (await call(5, 'leaderboard', { kind: 'island' })).data;
  assert.deepEqual(low.top.map((p) => p.id), [1, 5]);
  assert.equal(low.me.gap, 81);
});

test('Испытания: лучшая пройденная ступень, затем победы на ней; без побед места нет', async () => {
  const { call, edit } = await fivePlayers();
  edit(1, u => { u.trials = { open: 2, first: [1] }; u.stats.trialWins = 12; });
  edit(2, u => { u.trials = { open: 3, first: [], bestWins: 3 }; u.stats.trialWins = 9; });
  edit(3, u => { u.trials = { open: 3, first: [1, 2], bestWins: 4 }; });
  const { top, me } = (await call(2, 'leaderboard', { kind: 'trials' })).data;
  assert.deepEqual(top.map(p => [p.id, p.value, p.stepWins]), [[3, 2, 4], [2, 2, 3], [1, 1, 12]]);
  assert.deepEqual([me.place, me.total, me.stepWins], [2, 3, 3]);
  assert.equal((await call(4, 'leaderboard', { kind: 'trials' })).data.me.place, 0);
});

test('сводка для арены: место, разрыв, топ-3 и место на острове', async () => {
  const { call } = await fivePlayers();
  const r = (await call(5, 'rank')).data;
  assert.equal(r.place, 5);
  assert.equal(r.total, 5);
  assert.equal(r.gap, 81);
  assert.deepEqual(r.top3.map((p) => p.id), [4, 2, 3]);
  assert.deepEqual(r.island, { place: 2, total: 2 });
});
