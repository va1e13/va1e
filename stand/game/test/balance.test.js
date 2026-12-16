// Правки баланса 08.11.2026 (docs/balans.html): рейтинг подбора соперника, боты не слабее игрока, пропуск по сезонам.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { POOL_ALL, CARD } from '../server/cards.js';
import { MATCH_RATING, passPerTier, GACHA } from '../server/config.js';
import { matchRating, teamPower } from '../server/game/user.js';
import { backfillMatchRating, botTeam } from '../server/game/arena.js';

const pick = (rarity, n, skip = new Set()) => {
  const out = [];
  for (const c of POOL_ALL) {
    if (c.rarity !== rarity || skip.has(c.verse) || out.some((x) => CARD[x].verse === c.verse)) continue;
    out.push(c.id);
    if (out.length === n) break;
  }
  return out;
};

test('рейтинг подбора: у ровной команды без ауры — та же сила; аура капитана и «одна сильная» поднимают его', () => {
  const ids = pick('rare', 5);
  const even = ids.map((id) => ({ id, level: 20, stars: 2 }));
  assert.equal(matchRating(even, ids[0]), teamPower(even), 'Rare-капитан без ауры, разные версы');
  // та же команда с капитаном Mythic: ×1,07
  const mixIds = [...pick('mythic', 1), ...pick('rare', 4)];
  const t = mixIds.map((id) => ({ id, level: 20, stars: 2 }));
  const k = matchRating(t, mixIds[0]) / matchRating(t, mixIds[1]);
  assert.ok(Math.abs(k - MATCH_RATING.aura.mythic) < 0.01, `аура Mythic ×${k.toFixed(3)}`);
  // «одна сильная» при той же силе — выше рейтинг
  const carry = [{ id: ids[0], level: 60, stars: 6 }, ...ids.slice(1).map((id) => ({ id, level: 1, stars: 1 }))];
  const flat = ids.map((id) => ({ id, level: 1, stars: 1 }));
  for (let L = 1; teamPower(flat) < teamPower(carry) && L < 100; L++) for (const x of flat) { x.level = L; x.stars = Math.max(1, Math.ceil(L / 10)); }
  assert.ok(matchRating(carry, ids[1]) > matchRating(flat, ids[1]) * 1.15, 'одна высокая карта весит больше пяти средних той же силы');
});

test('рейтинг подбора у старой базы досчитывается при запуске; бот подгоняется под рейтинг', async () => {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = async (uid, name, body = {}) => { try { return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body); } catch (e) { return { ok: false, error: e.message }; } };
  await call(501, 'me');
  const u = loadUser(db, 501);
  assert.ok(u.mpow > 0, 'новый игрок сразу с рейтингом');
  // как в старой базе: столбец есть, но 0
  db.prepare('UPDATE users SET mpow = 0 WHERE id = ?').run(501);
  assert.equal(backfillMatchRating(db), 1);
  assert.equal(loadUser(db, 501).mpow, u.mpow);
  assert.equal(backfillMatchRating(db), 0, 'второй раз нечего считать');
  // бот подгоняется под рейтинг (с аурой своего капитана)
  const team = POOL_ALL.filter((c) => c.rarity === 'legendary').slice(0, 5).map((c) => ({ id: c.id, level: 40, stars: 4 }));
  const target = Math.round(matchRating(team, team[0].id) * 1.03);
  const bt = botTeam(team, target);
  const r = matchRating(bt.team, bt.captain);
  assert.ok(Math.abs(r - target) / target < 0.05, `рейтинг бота ${r}, цель ${target}`);
  // после трёх боёв в пустой базе — бот (его сила — по кубкам, test/match.test.js)
  const v = loadUser(db, 501); v.stats.battles = 5; v.tutorial.done = true; saveUser(db, v);
  const b = await call(501, 'battle/start');
  assert.ok(b.ok, b.error);
  assert.equal(b.data.opp.kind, 'bot', 'в пустой базе соперник — бот');
});

test('пропуск: 300 очков на уровень в 1-м сезоне, 400 — со 2-го; крутка — 200, десятка — 1 800', () => {
  assert.equal(passPerTier(1), 300);
  assert.equal(passPerTier(2), 400);
  assert.equal(passPerTier(5), 400);
  assert.equal(GACHA.cost1, 200);
  assert.equal(GACHA.cost10, 1800);
});

// Навыки и жюри (08.11.2026, npm run balance:skills): Муза +1 Вдохновение, Бунтарка за 1, накал к концу боя.
import { createBattle, applyAction, heatMult } from '../server/game/battle.js';
import { SKILLS, BATTLE } from '../server/config.js';

const unitsOf = (ids, L = 20) => ids.map((id) => ({ id, level: L, stars: 2 }));
const roleIds = (role, n) => POOL_ALL.filter((c) => c.role === role && c.rarity === 'rare').slice(0, n).map((c) => c.id);

test('Муза: лечит союзницу и даёт команде +1 Вдохновение (не выше максимума)', () => {
  const ids = [...roleIds('muse', 1), ...roleIds('star', 4)];
  const st = createBattle({ a: { name: 'A', team: unitsOf(ids), captain: ids[0] }, b: { name: 'B', team: unitsOf(roleIds('icon', 5)), captain: roleIds('icon', 1)[0] }, seed: 1, theme: null, first: 'A' });
  st.energy.A = 3;
  st.sides.A.units[1].hp = 10;
  assert.ok(applyAction(st, 'A', { type: 'skill', u: 0, target: 1 }).ok);
  assert.equal(st.energy.A, 3 - SKILLS.muse.cost + SKILLS.muse.inspire, 'цена навыка минус возвращённое Вдохновение');
  assert.ok(st.events.some((e) => e.t === 'inspire' && e.n === 1));
  assert.ok(st.sides.A.units[1].hp > 10);
  // при полной шкале — не выше максимума
  const st2 = createBattle({ a: { name: 'A', team: unitsOf(ids), captain: ids[0] }, b: { name: 'B', team: unitsOf(roleIds('icon', 5)), captain: roleIds('icon', 1)[0] }, seed: 1, theme: null, first: 'A' });
  st2.energy.A = BATTLE.maxEnergy + 1;
  st2.sides.A.units[1].hp = 10;
  assert.ok(applyAction(st2, 'A', { type: 'skill', u: 0, target: 1 }).ok);
  assert.ok(st2.energy.A <= BATTLE.maxEnergy);
});

test('Бунтарка: «Неловкая пауза» за 1 Вдохновение, 50% урона и Смущение', () => {
  assert.equal(SKILLS.rebel.cost, 1);
  assert.equal(SKILLS.rebel.power, 0.5, '09.11.2026: 60% → 50% вместе с Шармом Бунтарки 1,1 → 1,0');
  const ids = roleIds('rebel', 5);
  const st = createBattle({ a: { name: 'A', team: unitsOf(ids), captain: ids[0] }, b: { name: 'B', team: unitsOf(roleIds('star', 5)), captain: roleIds('star', 1)[0] }, seed: 7, theme: null, first: 'A' });
  st.energy.A = 1;
  assert.ok(applyAction(st, 'A', { type: 'skill', u: 0, target: 0 }).ok, 'хватает одного Вдохновения');
  assert.equal(st.energy.A, 0);
  assert.equal(st.sides.B.units[0].emb, true, 'цель в Смущении');
});

test('накал: с хода heat.from урон растёт на heat.step за ход, в Испытаниях — нет', () => {
  const ids = roleIds('star', 5);
  const st = createBattle({ a: { name: 'A', team: unitsOf(ids), captain: ids[0] }, b: { name: 'B', team: unitsOf(ids), captain: ids[0] }, seed: 3, theme: null, first: 'A' });
  st.turn = BATTLE.heat.from - 1; assert.equal(heatMult(st), 1, 'до накала — обычный урон');
  st.turn = BATTLE.heat.from; assert.ok(Math.abs(heatMult(st) - (1 + BATTLE.heat.step)) < 1e-9);
  st.turn = 16; assert.ok(Math.abs(heatMult(st) - (1 + BATTLE.heat.step * (16 - BATTLE.heat.from + 1))) < 1e-9);
  st.trial = { rule: { kind: 'crit', bonus: 0 } }; assert.equal(heatMult(st), 1, 'в Испытании накала нет');
  assert.equal(BATTLE.jury, 'hp', 'жюри — по оставшейся Харизме');
});
