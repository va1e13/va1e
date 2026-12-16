// Статистика профиля двумя рядами (17.11.2026, «а что все таки на счет статистики что лучше всего подойдет» → «давай»):
// me.trials.best — высшая пройденная ступень Испытаний; карточка игрока — те же плитки: trialBest, trialWins, legendary и
// mythic как [открыто, всего].
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { CARDS } from '../server/cards.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = (uid, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body).catch((e) => ({ ok: false, error: e.message }));
  const veteran = async (uid) => { await call(uid, 'me'); const u = loadUser(db, uid); u.tutorial.done = true; u.tutorial.rewarded = true; u.stats.battles = 5; saveUser(db, u); };
  return { db, call, veteran };
}

test('me.trials.best: ни одной ступени — 0, потом высшая с первой победой или открытой следующей', async () => {
  const { db, call, veteran } = setup();
  await veteran(1);
  let r = await call(1, 'me');
  assert.ok(r.ok, r.error);
  assert.equal(r.me.trials.best, 0);
  let u = loadUser(db, 1);
  u.trials = { ...(u.trials || {}), open: 3, first: [1, 2] };
  saveUser(db, u);
  r = await call(1, 'me');
  assert.equal(r.me.trials.best, 2, 'первые победы на I и II');
  u = loadUser(db, 1);
  u.trials.first = [];
  u.trials.open = 4;
  saveUser(db, u);
  r = await call(1, 'me');
  assert.equal(r.me.trials.best, 3, 'старая запись без first: открыта IV — значит, пройдена III');
});

test('карточка игрока: высшая ступень, победы над боссами, Legendary и Mythic из всех', async () => {
  const { db, call, veteran } = setup();
  await veteran(1);
  await veteran(2);
  const u = loadUser(db, 1);
  u.trials = { ...(u.trials || {}), open: 5, first: [1, 2, 3, 4, 5] };
  u.stats.trialWins = 7;
  const leg = CARDS.filter((c) => !c.special && c.rarity === 'legendary');
  const myth = CARDS.filter((c) => !c.special && c.rarity === 'mythic');
  for (const c of leg.slice(0, 2)) u.cards[c.id] = { s: 0, u: 1, st: 1, lv: 1 };
  saveUser(db, u);
  const r = await call(2, 'player', { id: 1 });
  assert.ok(r.ok, r.error);
  const p = r.data;
  assert.equal(p.trialBest, 5);
  assert.equal(p.trialWins, 7);
  const haveLeg = leg.filter((c) => loadUser(db, 1).cards[c.id]?.u).length;
  assert.deepEqual(p.legendary, [haveLeg, leg.length]);
  assert.ok(haveLeg >= 2, 'открытые Legendary посчитаны');
  assert.equal(p.mythic[1], myth.length, 'всего Mythic — без особых карт');
  assert.ok(p.mythic[0] >= 0 && p.mythic[0] <= myth.length);
  assert.equal(p.createdAt, loadUser(db, 1).createdAt, 'дата прихода — для «в игре N дней»');
  assert.ok(p.createdAt > 0);
});
