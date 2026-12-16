// Сдача (16.11.2026, хозяин игры: «чтоб сразу можно было сдаться», потом «если сдался без наград если проиграл с наградой»):
// с первого хода (BATTLE.surrenderFromTurn, было 3) и в живом бою — в ход соперника: сдача не ход (applyAction в battle.js
// проверяет её раньше очереди, duelAction в duel.js принимает её и не в свой ход). Сданный бой — поражение без наград
// (arena.js finishBattle, trials.js finishTrial): ни искр, ни опыта, ни очков пропуска, ни заданий, защитнику без +5.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { BATTLE, BOSSES, TRIALS, TROPHIES, bossIndex } from '../server/config.js';
import { POOL_ALL } from '../server/cards.js';
import { loadBattle, storeBattle } from '../server/game/arena.js';
import { trText } from '../server/i18n.js';
import { ABYSS } from '../server/config.js';
ABYSS.on = false; // Испытания с 03.12.2026 закрыты Бездной (api.js trials/start) — проверки Испытаний идут с выключенной Бездной

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = (uid, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body).catch((e) => ({ ok: false, error: e.message }));
  const veteran = async (uid) => { await call(uid, 'me'); const u = loadUser(db, uid); u.tutorial.done = true; u.tutorial.rewarded = true; u.stats.battles = 5; saveUser(db, u); };
  const active = () => db.prepare("SELECT count(*) AS c FROM battles WHERE status = 'active'").get().c;
  // всё, что даёт бой, кроме кубков: искры, опыт, уровень, очки пропуска, задания дня
  const gains = (uid) => { const u = loadUser(db, uid); return { iskry: u.iskry, xp: u.xp, level: u.level, pass: u.season?.points, tasks: { ...u.daily?.tasks } }; };
  // соперником в бою становится живой игрок (его командой ходит ИИ) — защитник
  const defender = (uid, defId) => { const b = loadBattle(db, uid); Object.assign(b.meta.opp, { kind: 'player', id: defId }); storeBattle(db, b, Date.now()); };
  return { db, call, veteran, active, gains, defender };
}

test('арена: сдаться можно в первый же свой ход — поражение без наград, защитнику без +5', async () => {
  const { db, call, veteran, active, gains, defender } = setup();
  await veteran(1);
  await veteran(9);
  const st = await call(1, 'battle/start');
  assert.ok(st.ok, st.error);
  assert.ok(st.data.state.turn <= 2, 'первый свой ход (2-й — если первой ходила соперница)');
  defender(1, 9);
  const before = gains(1), def = loadUser(db, 9).trophies;
  const r = await call(1, 'battle/act', { battleId: st.data.id, action: { type: 'surrender' } });
  assert.ok(r.ok, r.error);
  const res = r.data.result;
  assert.equal(res?.win, false);
  assert.equal(res.reason, 'surrender');
  assert.equal(res.noReward, true);
  assert.deepEqual([res.iskry, res.xp, res.pass], [0, 0, 0]);
  assert.deepEqual(gains(1), before, 'ни искр, ни опыта, ни очков пропуска, ни заданий');
  assert.equal(active(), 0, 'боя больше нет');
  assert.equal(loadUser(db, 1).stats.losses, 1, 'поражение засчитано');
  assert.equal(loadUser(db, 9).trophies, def, 'защитнику за сдачу +5 не дают');
});

test('арена: проиграл, не сдаваясь, — награды как раньше, защитнику +5', async () => {
  const { db, call, veteran, gains, defender } = setup();
  await veteran(2);
  await veteran(8);
  const st = await call(2, 'battle/start');
  assert.ok(st.ok, st.error);
  defender(2, 8);
  // свои — на последней капле, соперницы — неубиваемые: бой проигран (с подиума или решением жюри)
  const b = loadBattle(db, 2);
  for (const u of b.state.sides.A.units) u.hp = 1;
  for (const u of b.state.sides.B.units) u.maxHp = u.hp = 1e9;
  storeBattle(db, b, Date.now());
  const before = gains(2), def = loadUser(db, 8).trophies;
  let r = null;
  for (let k = 0; k < 40 && !r?.data?.result; k++) {
    r = await call(2, 'battle/act', { battleId: st.data.id, action: { type: 'auto', plain: true } });
    assert.ok(r.ok, r.error);
  }
  const res = r.data.result;
  assert.equal(res?.win, false);
  assert.notEqual(res.reason, 'surrender');
  assert.equal(res.noReward, undefined);
  assert.ok(res.iskry > 0 && res.xp > 0 && res.pass > 0, 'искры, опыт и очки пропуска за поражение');
  const after = gains(2);
  assert.equal(after.iskry, before.iskry + res.iskry);
  assert.equal(after.pass, before.pass + res.pass);
  assert.equal(after.tasks.battles, before.tasks.battles + 1, 'бой засчитан в задание');
  assert.equal(loadUser(db, 8).trophies, def + TROPHIES.defenseWin, 'защитник отбил атаку');
});

test('предел сдачи — из config: поднять его снова — до нужного хода отказ, и по-английски тоже', async () => {
  const { call, veteran, active } = setup();
  await veteran(3);
  const was = BATTLE.surrenderFromTurn;
  BATTLE.surrenderFromTurn = 3;
  try {
    const st = await call(3, 'battle/start');
    assert.ok(st.ok, st.error);
    const r = await call(3, 'battle/act', { battleId: st.data.id, action: { type: 'surrender' } });
    assert.equal(r.ok, false);
    assert.equal(r.error, 'Сдаться можно с 3-го хода');
    assert.equal(trText(r.error), 'You can give up from turn 3');
    assert.equal(active(), 1, 'бой идёт');
  } finally {
    BATTLE.surrenderFromTurn = was;
  }
});

test('Испытание: сдался — попытка потрачена, без опыта, очков пропуска и заданий', async () => {
  const { db, call, gains } = setup();
  await call(4, 'me');
  // команда под правило босса дня (как в test/trials.test.js), Испытания открыты
  const Q = BOSSES[bossIndex(Date.now())];
  const fits = (c) => (Q.rule.kind === 'only' ? c.style === Q.rule.style : Q.rule.kind === 'noMythic' ? c.rarity !== 'mythic' : true);
  const u = loadUser(db, 4);
  const ids = POOL_ALL.filter(fits).slice(0, 5).map((c) => c.id);
  for (const id of ids) u.cards[id] = { s: 0, u: 1, st: 10, lv: 100 };
  u.team = { ids, captain: ids[0] };
  u.stats.island = 1;
  u.tutorial = { step: 0, done: true, gift: true, rewarded: true };
  saveUser(db, u);
  const st = await call(4, 'trials/start', { step: 1 });
  assert.ok(st.ok, st.error);
  const before = gains(4);
  const r = await call(4, 'battle/act', { battleId: st.data.id, action: { type: 'surrender' } });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.result?.win, false);
  assert.equal(r.data.result.noReward, true);
  assert.deepEqual(gains(4), before);
  assert.equal((await call(4, 'me')).me.trials.lossesLeft, TRIALS.losses - 1, 'поражение засчитано — попытка потрачена');
});

test('живой бой: сдаться можно и в ход соперника — итог у обоих', async () => {
  const { db, call, active } = setup();
  await call(11, 'me');
  const n12 = (await call(12, 'me')).me.nick;
  await call(11, 'friends/add', { query: n12 });
  assert.ok((await call(12, 'friends/accept', { id: 11 })).ok);
  assert.ok((await call(11, 'duel/invite', { id: 12 })).ok);
  const acc = await call(12, 'duel/accept', { from: 11 });
  assert.ok(acc.ok, acc.error);
  // каждый видит себя стороной A: не его ход — у принявшего (12) ходит B
  const idle = acc.data.state.active === 'B' ? 12 : 11, other = idle === 12 ? 11 : 12;
  const r = await call(idle, 'battle/act', { battleId: acc.data.id, action: { type: 'surrender' }, since: 0 });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.result?.win, false, 'сдавшийся проиграл');
  assert.equal(r.data.result?.reason, 'surrender');
  const p = await call(other, 'pvp/poll', { battleId: acc.data.id, since: 0 });
  assert.equal(p.data.result?.win, true, 'соперник видит победу');
  assert.equal(active(), 0);
  assert.equal(loadUser(db, 11).stats.duels, 1);
  assert.equal(loadUser(db, 12).stats.duels, 1);
});
