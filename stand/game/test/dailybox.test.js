import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { DAILY_BOX } from '../server/config.js';

test('сундук дня: один раз в сутки, награда приходит, на следующий день снова', async () => {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = async (name, body = {}) => {
    try { return await api.handle(name, { headers: { 'x-dev-user': '11' } }, body); } catch (e) { return { ok: false, error: e.message }; }
  };
  const me0 = (await call('me')).me;
  assert.equal(me0.daily.boxReady, true);
  const r = await call('daily/box');
  assert.ok(r.ok, r.error);
  const box = DAILY_BOX[r.data.idx];
  assert.ok(box, 'индекс награды из таблицы');
  const me1 = r.me;
  if (box.iskry) assert.equal(me1.iskry, me0.iskry + box.iskry);
  if (box.ticketsStd) assert.equal(me1.tickets.std, me0.tickets.std + box.ticketsStd);
  if (box.ticketsVerse) assert.equal(me1.tickets.verse, me0.tickets.verse + box.ticketsVerse);
  assert.equal(me1.daily.boxReady, false);
  assert.equal((await call('daily/box')).ok, false, 'второй раз за день нельзя');
  // новый день — сундук снова готов
  const u = loadUser(db, 11);
  u.daily.day = '2000-01-01';
  saveUser(db, u);
  assert.equal((await call('me')).me.daily.boxReady, true);
  assert.ok((await call('daily/box')).ok);
});

test('рамка игрока видна в таблице лидеров', async () => {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = (uid, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
  await call(21, 'me');
  await call(21, 'dev/grant', { frames: true });
  assert.ok((await call(21, 'profile', { frame: 'anim' })).ok);
  const lb = (await call(21, 'leaderboard')).data;
  assert.equal(lb.top.find((p) => p.id === 21)?.frame, 'anim');
});

test('с подпиской «Блеск» сундуков дня два, второй помечен как бонусный', async () => {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = async (name, body = {}) => {
    try { return await api.handle(name, { headers: { 'x-dev-user': '12' } }, body); } catch (e) { return { ok: false, error: e.message }; }
  };
  await call('me');
  const u = loadUser(db, 12);
  u.sub = { until: Date.now() + 86400e3 };
  saveUser(db, u);
  const me0 = (await call('me')).me;
  assert.equal(me0.daily.boxLeft, 2);
  assert.equal(me0.daily.boxBonus, false);
  const r1 = await call('daily/box');
  assert.ok(r1.ok, r1.error);
  assert.equal(r1.data.left, 1);
  assert.equal(r1.me.daily.boxReady, true);
  assert.equal(r1.me.daily.boxBonus, true, 'второй — подарок «Блеска»');
  assert.ok((await call('daily/box')).ok);
  const r3 = await call('daily/box');
  assert.equal(r3.ok, false, 'третьего нет');
});

test('сундук дня в среднем — ~95 искр и ~0,24 крутки (10.11.2026: вдвое больше, чем после подорожания круток 08.11)', () => {
  const total = DAILY_BOX.reduce((s, r) => s + r.w, 0);
  const isk = DAILY_BOX.reduce((s, r) => s + (r.w / total) * (r.iskry || 0), 0);
  const pulls = DAILY_BOX.reduce((s, r) => s + (r.w / total) * ((r.ticketsStd || 0) + (r.ticketsVerse || 0)), 0);
  assert.ok(isk >= 85 && isk <= 105, `в среднем ${isk.toFixed(0)} искр`);
  assert.ok(pulls >= 0.2 && pulls <= 0.3, `в среднем ${pulls.toFixed(2)} крутки`);
});
