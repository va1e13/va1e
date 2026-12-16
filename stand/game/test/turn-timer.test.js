// Таймер хода на сервере для арены и Испытаний (arena.js catchUpSolo, BATTLE.serverGraceSeconds): предел без действий
// вышел — сервер сам доигрывает пропущенные ходы автоходом, запрос игрока не применяется; брошенный бой при возвращении
// догоняется и может закончиться; в пределах — всё как раньше; тренировочный бой обучения — без предела.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { BATTLE } from '../server/config.js';
import { loadBattle, storeBattle } from '../server/game/arena.js';
import { enemyTargets } from '../server/game/battle.js';
import { POOL_ALL } from '../server/cards.js';
import { fitsRule, queenOf } from '../server/game/trials.js';
import { ABYSS } from '../server/config.js';
ABYSS.on = false; // Испытания с 03.12.2026 закрыты Бездной (api.js trials/start) — проверки Испытаний идут с выключенной Бездной

const LIMIT = (BATTLE.turnSeconds + BATTLE.serverGraceSeconds) * 1000;
function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = (uid, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body).catch((e) => ({ ok: false, error: e.message }));
  const veteran = async (uid) => { await call(uid, 'me'); const u = loadUser(db, uid); u.tutorial.done = true; u.tutorial.rewarded = true; u.stats.battles = 5; saveUser(db, u); };
  const age = (uid, ms) => { const b = loadBattle(db, uid); b.meta.turnStartedAt = Date.now() - ms; storeBattle(db, b, Date.now()); };
  return { db, call, veteran, age };
}
// свой ход: если первой ходила соперница — сервер уже сыграл её ход при старте
const myTurn = (r) => r.data.state.active === 'A';

test('предел хода вышел — сервер сходил сам, запрос игрока не применён; в пределах — как раньше', async () => {
  const { db, call, veteran, age } = setup();
  await veteran(1);
  const st = await call(1, 'battle/start');
  assert.ok(st.ok && myTurn(st), st.error);
  // кого можно бить — по правилу сервера (enemyTargets): соперник, сходивший первым, мог поставить Провокацию (навык
  // Иконы) — тогда только её; удар по первой на подиуме в таком бою — «Сюда бить нельзя» (≈5% прогонов, 06.12.2026)
  const enemy = enemyTargets(st.data.state, 'A')[0].i;
  // кто из своих может ударить: соперник, сходивший первым, мог Смутить кого-то (с 11.11.2026 в первый ход у него
  // 2 Вдохновения — хватает на «Неловкую паузу» и удар)
  const A0 = st.data.state.sides.A;
  const free = A0.field.filter((i) => i !== null && A0.units[i].alive && !A0.units[i].emb);
  // в пределах (минута) — удар проходит
  age(1, 60e3);
  let r = await call(1, 'battle/act', { battleId: st.data.id, action: { type: 'attack', u: free[0], target: enemy } });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.timeout, undefined);
  assert.equal(r.data.events.find((e) => e.t === 'attack')?.s, 'A');
  // предел вышел — сервер ходит за игрока, удар не применяется
  if (loadBattle(db, 1)?.state.active !== 'A') return; // бой мог кончиться — дальше не проверить
  age(1, LIMIT + 5e3);
  const before = loadBattle(db, 1).state.turn;
  r = await call(1, 'battle/act', { battleId: st.data.id, action: { type: 'attack', u: free[1] ?? free[0], target: enemy } });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.timeout, 1, 'один пропущенный ход');
  const b = loadBattle(db, 1);
  if (b) {
    assert.ok(b.state.turn >= before + 1, 'ход прошёл');
    assert.ok(Date.now() - b.meta.turnStartedAt < LIMIT, 'отсчёт следующего хода — с момента, когда этот должен был кончиться');
  }
});

test('брошенный бой: при возвращении догоняется и заканчивается — с итогом', async () => {
  const { db, call, veteran, age } = setup();
  await veteran(2);
  const st = await call(2, 'battle/start');
  assert.ok(st.ok, st.error);
  age(2, 60 * 60e3); // час не заходил
  const r = await call(2, 'battle/current');
  assert.ok(r.ok, r.error);
  assert.ok(r.data.timeout >= 1);
  assert.ok(r.data.result, 'бой закончился — итог в ответе');
  assert.equal(loadBattle(db, 2), null, 'боя больше нет');
  assert.equal(loadUser(db, 2).stats.battles, 6, 'засчитан как обычный бой');
  assert.ok(loadBattle(db, 2) === null && (await call(2, 'battle/start')).ok, 'можно начать новый');
});

test('тренировочный бой обучения — без предела', async () => {
  const { db, call, age } = setup();
  await call(3, 'me');
  const st = await call(3, 'battle/start');
  assert.ok(st.ok && st.data.opp.tutorial, 'бой с Наставницей');
  age(3, 30 * 60e3);
  const r = await call(3, 'battle/current');
  assert.equal(r.data.timeout, undefined);
  assert.equal(loadBattle(db, 3).state.status, 'active');
});

test('Испытание тоже держит предел', async () => {
  const { db, call, veteran, age } = setup();
  await veteran(4);
  const u = loadUser(db, 4);
  u.stats.island = 1;
  // команда под правило сегодняшнего босса
  const ids = POOL_ALL.filter((c) => fitsRule(queenOf().rule, c.id)).slice(0, 5).map((c) => c.id);
  for (const id of ids) u.cards[id] = { s: 0, u: 1, st: 3, lv: 20 };
  u.team = { ids, captain: ids[0] };
  saveUser(db, u);
  const st = await call(4, 'trials/start', { step: 1 });
  assert.ok(st.ok, st.error);
  age(4, LIMIT + 5e3);
  const r = await call(4, 'battle/current');
  assert.ok(r.data.timeout >= 1);
});
