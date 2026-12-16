// Приглашённый друг засчитывается, как только выполнил условия (остров «Пляжный» и 3 разных дня игры), — а не только
// в конце своего боя на арене (16.11.2026, жалоба игрока основного бота: друг «кубки 300/300 · дни 3/3», а не засчитан).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { REFERRAL, ISLANDS } from '../server/config.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = async (uid, name, body = {}, start) => {
    const req = { headers: { 'x-dev-user': String(uid), ...(start ? { 'x-dev-start': start } : {}) } };
    try {
      return await api.handle(name, req, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  return { db, call, edit };
}
const BEACH = ISLANDS[REFERRAL.activation.island].from;
const stateOf = async (call, inviter) => (await call(inviter, 'ref')).data.friends[0].state;

test('рефералка: друг дошёл до Пляжного, а третий день просто зашёл в игру без боя — засчитан', async () => {
  const { db, call, edit } = setup();
  await call(20, 'me');
  await call(21, 'me', {}, 'ref_20');
  // Пляжный — в бою позавчера; вчера — второй день; сегодня зашёл (третий день) и не дрался
  edit(21, (f) => { f.trophies = BEACH + 20; f.stats.island = REFERRAL.activation.island; f.playDays = ['2026-01-01', '2026-01-02']; f.daily.day = '2026-01-02'; });
  await call(21, 'me');
  const f = loadUser(db, 21);
  assert.equal(f.playDays.length, REFERRAL.activation.days, 'третий день засчитан');
  assert.ok(f.ref.activatedAt, 'условия выполнены — друг засчитан сразу, без боя');
  assert.equal(await stateOf(call, 20), 'pending', 'у пригласившего: «награда через …»');
});

test('рефералка: 300 кубков набраны отбитыми атаками (без своего боя) — засчитан', async () => {
  const { db, call, edit } = setup();
  await call(30, 'me');
  await call(31, 'me', {}, 'ref_30');
  // защитник получает кубки за отбитые атаки в чужом бою — остров у него в записи прежний
  edit(31, (f) => { f.trophies = BEACH + 2; f.stats.island = 0; f.playDays = ['2026-01-01', '2026-01-02', '2026-01-03']; });
  await call(31, 'me');
  assert.ok(loadUser(db, 31).ref.activatedAt, 'на экране «кубки 300/300» — и засчитан по кубкам');
});

test('рефералка: друг выполнил условия и больше не заходит — засчитывается, когда заходит пригласивший; награда — через сутки', async () => {
  const { db, call, edit } = setup();
  await call(40, 'me');
  await call(41, 'me', {}, 'ref_40');
  edit(41, (f) => { f.trophies = BEACH; f.stats.island = REFERRAL.activation.island; f.playDays = ['2026-01-01', '2026-01-02', '2026-01-03']; });
  const inv = await call(40, 'me');
  assert.deepEqual(inv.data.granted, [], 'награды ещё нет: она приходит через сутки после того, как друг засчитан');
  const f = loadUser(db, 41);
  assert.ok(f.ref.activatedAt, 'друг засчитан, когда в игру зашёл пригласивший');
  assert.ok(f.ref.rewardAt - f.ref.activatedAt === REFERRAL.delayHours * 3600e3);
  assert.equal(await stateOf(call, 40), 'pending');
  // прошли сутки
  edit(41, (x) => { x.ref.rewardAt = Date.now() - 1000; });
  const later = await call(40, 'me');
  assert.equal(later.data.granted.filter((g) => g.friend).length, 1, 'награда за друга пришла');
  assert.equal(later.me.ref?.actives ?? loadUser(db, 40).ref.actives, 1);
  assert.equal(await stateOf(call, 40), 'done');
});

test('рефералка: без Пляжного или без трёх дней друг не засчитывается — ни при своём входе, ни при входе пригласившего', async () => {
  const { db, call, edit } = setup();
  await call(50, 'me');
  await call(51, 'me', {}, 'ref_50');
  await call(52, 'me', {}, 'ref_50');
  edit(51, (f) => { f.trophies = BEACH - 1; f.stats.island = 0; f.playDays = ['2026-01-01', '2026-01-02', '2026-01-03']; });
  edit(52, (f) => { f.trophies = BEACH + 50; f.stats.island = REFERRAL.activation.island; f.playDays = ['2026-01-01']; f.daily.day = '2026-01-01'; });
  await call(51, 'me');
  await call(52, 'me'); // второй день
  await call(50, 'me');
  assert.ok(!loadUser(db, 51).ref.activatedAt, '299 кубков — не засчитан');
  assert.ok(!loadUser(db, 52).ref.activatedAt, 'два дня — не засчитан');
});
