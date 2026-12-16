// Бездна, разбор тестера 05.12.2026 (хозяин игры выбрал «1 2 3 4 5 6 7а 9 повтор на 4 этаже у каждой свой забег»):
// стражи и злодей при них только бьют; забег по этажу (ABYSS.run) — команда закреплена, Харизма и павшие переходят из зала в
// зал, проигранный зал — снова с Харизмой при входе (11.12.2026; пали все в первом — сначала), у половин IV этажа свои забеги; щит игрока держится, лечение ×1,5; Дар
// Бездны; «Узы» своего верса на II этаже; Хамелеон убран. Бой собирается здесь же, без сервера, как в test/abyss-cb.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser, setMeta, getMeta } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { POOL_ALL, abyssWeekKey as weekKey, abyssWeekStart as weekStart } from '../server/cards.js'; // неделя Бездны — с пятницы
import { ABYSS, BOSSES, SKILLS } from '../server/config.js';
import { createBattle, applyAction, endTurn, guardPhase, plainOnly } from '../server/game/battle.js';
import { aiTurn } from '../server/game/ai.js';
import { loadBattle, storeBattle } from '../server/game/arena.js';
import { makeWeek, abyssWeek, forgetWeeks, finishAbyss, runKey, safeOf, firstOffer } from '../server/game/abyss.js';

const card = (id) => ({ id, level: 60, stars: 6, alt: 0 });
function pick(role, used, verse) {
  const c = POOL_ALL.find((x) => x.role === role && (!verse || x.verse === verse) && !used.includes(x.id));
  assert.ok(c, `нет карты: ${role} ${verse || ''}`);
  used.push(c.id);
  return c.id;
}
const team = (roles, verse) => { const used = []; return roles.map((r) => pick(r, used, verse)); };
// злодей-Икона со стражами (Айзен, Музан, Зереф — Иконы; тестер: «пока провокация, стражей не выбить»)
function guardFight({ guards = true, every = 2, guardHp } = {}) {
  const q = BOSSES.find((b) => b.role === 'icon');
  assert.ok(q, 'есть злодей-Икона');
  const mine = team(['star', 'icon', 'muse', 'rebel', 'star']);
  const g = POOL_ALL.filter((c) => c.verse === q.verse).slice(0, 4).map((c) => card(c.id));
  return createBattle({
    a: { name: 'Игрок', team: mine.map(card), captain: mine[0] },
    b: { name: q.name, team: guards ? [g[0], card(q.id), ...g.slice(1)] : [card(q.id)], captain: q.id },
    seed: 7, first: 'A', cells: 2, cellsB: 2,
    trial: { queen: guards ? 1 : 0, hp: 2, dmg: 1, move: { kind: 'mirage', every, name: 'тест' }, rule: null, verse: q.verse, verseBonus: 0 },
    abyss: { cb: ['guards'], seal: null, ...(guardHp ? { guardHp } : {}) },
  });
}
function squadFight(extra = {}) {
  const mine = team(['star', 'icon', 'muse', 'rebel', 'star']);
  const foe = team(['star', 'rebel', 'star', 'icon', 'muse'], 'naruto');
  return createBattle({
    a: { name: 'Игрок', team: mine.map(card), captain: mine[0] },
    b: { name: 'Отряд', team: foe.map(card), captain: foe[0] },
    seed: 11, first: 'A', cells: 2, cellsB: 2,
    abyss: { cb: [], seal: null, ...extra },
  });
}
const pass = (st) => { st.events.length = 0; endTurn(st); return st.events.splice(0); };

// ---------- стражи ----------
test('Харизма стражей — × guards.hp этажа; у злодея своя, как была', () => {
  const st0 = guardFight(), st = guardFight({ guardHp: 1.5 });
  const B0 = st0.sides.B.units, B = st.sides.B.units;
  for (const [i, u] of B.entries()) {
    if (!u.sentry) { assert.equal(u.maxHp, B0[i].maxHp, 'злодей — без множителя стражей'); continue; }
    assert.equal(u.maxHp, Math.round(B0[i].maxHp * 1.5), `${u.id}: Харизма ×1,5`);
    assert.equal(u.hp, u.maxHp, 'в начале боя — полная');
  }
  for (const f of [2, 3]) assert.ok(ABYSS.floors[f].guards.hp > 1, `этаж ${f + 1}: стражам добавлена Харизма`);
});
test('стражи и злодей при них: только удар — ни навыка роли, ни способностей, ни своего приёма; вторая фаза — всё', () => {
  const st = guardFight({ every: 1 });
  const B = st.sides.B, q = B.units[st.trial.queen];
  assert.ok(guardPhase(st), 'первая фаза — стражи стоят');
  for (const u of B.units) assert.ok(plainOnly(st, 'B', u), `${u.id}: только удар`);
  // ход злодея: ИИ не берёт навыков, приём (каждый ход — every 1) не наступает и отсчёт не идёт
  pass(st);
  aiTurn(st, 'B');
  const ev = st.events.splice(0);
  assert.ok(!ev.some((e) => e.t === 'skill' || e.t === 'ability'), 'ни навыка, ни способности');
  assert.ok(!ev.some((e) => e.t === 'queen' && !e.skipped), 'приёма нет');
  assert.equal(st.trial.qTurns, 0, 'отсчёт приёма не идёт');
  // сервер тоже не даёт: навык злодея и стража — отказ
  assert.equal(st.active, 'A');
  pass(st);
  q.acted = false; q.cd = 0;
  st.energy.B = 5;
  assert.equal(applyAction(st, 'B', { type: 'skill', u: q.i }).ok, false);
  const g = B.units.find((u) => u.sentry && B.field.includes(u.i));
  g.cd = 0;
  assert.equal(applyAction(st, 'B', { type: 'skill', u: g.i, target: st.sides.A.field[0] }).ok, false);
  // стражи выбиты — вторая фаза: злодею навык можно, приём наступает
  for (const u of B.units) if (u.sentry) { u.alive = false; u.hp = 0; B.field = B.field.map((i) => (i === u.i ? null : i)); B.reserve = B.reserve.filter((i) => i !== u.i); }
  assert.ok(!guardPhase(st));
  assert.equal(plainOnly(st, 'B', q), false);
  assert.ok(applyAction(st, 'B', { type: 'skill', u: q.i }).ok, 'навык злодея во второй фазе');
  pass(st); // ход игрока
  st.events.length = 0;
  pass(st); // ход злодея: приём
  assert.equal(st.trial.qTurns, 1);
});

test('стражи: Ярость — тоже вторая фаза; кончилась, а стражи стоят — снова только удар', () => {
  const st = guardFight({ every: 99 });
  const q = st.sides.B.units[st.trial.queen];
  // игрок не выбивает стражей ABYSS.cb.guards.turns своих ходов — Ярость
  for (let k = 0; k < ABYSS.cb.guards.turns; k++) { pass(st); pass(st); }
  assert.equal(st.active, 'A');
  pass(st);
  assert.ok(st.abyss.rage > 0, 'Ярость');
  assert.equal(guardPhase(st), false);
  assert.equal(plainOnly(st, 'B', q), false, 'в Ярости у злодея всё');
  assert.ok(st.sides.B.units.filter((u) => u.sentry).every((u) => plainOnly(st, 'B', u)), 'стражи — только удар и в Ярости');
  while (st.abyss.rage > 0) { pass(st); pass(st); }
  assert.ok(guardPhase(st), 'Ярость кончилась, стражи стоят — снова первая фаза');
});

test('ИИ злодея-Иконы со стражами: за весь бой провокации нет, пока стоят стражи', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const st = guardFight({ every: 3 });
    st.rng = seed * 7919;
    for (let i = 0; i < 400 && st.status === 'active'; i++) {
      const phase = guardPhase(st);
      st.events.length = 0;
      aiTurn(st, st.active);
      if (phase) for (const e of st.events) {
        if (e.s === 'B' && (e.t === 'skill' || e.t === 'ability' || e.t === 'taunt')) assert.fail(`первая фаза: ${e.t} у стороны B`);
      }
    }
    assert.equal(st.status, 'done');
  }
});

// ---------- щит и лечение игрока в Бездне ----------
test('щит тянки игрока в Бездне держится, пока не пробьют, и не выше 60% её Харизмы; в обычном бою — до своего хода', () => {
  const st = squadFight();
  const icon = st.sides.A.units.find((u) => u.role === 'icon');
  st.energy.A = 5;
  assert.ok(applyAction(st, 'A', { type: 'skill', u: icon.i }).ok);
  const sh = icon.shield;
  assert.ok(sh > 0);
  pass(st); // ход соперницы
  icon.shield = sh; // что бы ни случилось в её ход — проверяем только начало своего
  pass(st); // снова ход игрока
  assert.equal(icon.shield, sh, 'в начале своего хода щит не пропал');
  // навык ещё раз — щит ложится сверху, но не выше потолка
  icon.cd = 0; icon.acted = false; st.energy.A = 5;
  assert.ok(applyAction(st, 'A', { type: 'skill', u: icon.i }).ok);
  assert.equal(icon.shield, Math.min(Math.round(icon.maxHp * ABYSS.run.shieldCap), sh * 2));
  // обычный бой — как раньше
  const mine = team(['star', 'icon', 'muse', 'rebel', 'star']), foe = team(['star', 'rebel', 'star', 'icon', 'muse'], 'naruto');
  const plain = createBattle({ a: { name: 'A', team: mine.map(card), captain: mine[0] }, b: { name: 'B', team: foe.map(card), captain: foe[0] }, seed: 3, first: 'A' });
  const pi = plain.sides.A.units.find((u) => u.role === 'icon');
  plain.energy.A = 5;
  assert.ok(applyAction(plain, 'A', { type: 'skill', u: pi.i }).ok);
  pass(plain); pass(plain);
  assert.equal(pi.shield, 0, 'в обычном бою щит снимается в начале своего хода');
});

test('лечение тянок игрока в Бездне ×1,5 (навык Музы); у соперниц — как обычно', () => {
  const st = squadFight();
  const A = st.sides.A, muse = A.units.find((u) => u.role === 'muse'), hurt = A.units[A.field[0]];
  hurt.hp = 1;
  st.energy.A = 5;
  assert.ok(applyAction(st, 'A', { type: 'skill', u: muse.i, target: hurt.i }).ok);
  assert.equal(hurt.hp, Math.min(hurt.maxHp, 1 + Math.round(hurt.maxHp * SKILLS.muse.heal * ABYSS.run.heal)));
});

// ---------- забег: Харизма с прошлых залов и дары в бою ----------
test('Харизма с прошлых залов: павшая не на подиуме и не в запасе, места прежние; «без потерь» её не считает; дары в бою', () => {
  const st = squadFight({ carry: [0.5, 0, 1, 0.25, 0], gifts: ['charm', 'crit', 'shield', 'energy'] });
  const A = st.sides.A;
  assert.equal(A.units[0].hp, Math.round(A.units[0].maxHp * 0.5));
  assert.equal(A.units[1].alive, false);
  assert.equal(A.units[1].gone, true, 'пала до этого боя');
  assert.equal(A.units[4].alive, false);
  assert.deepEqual(A.field, [0, 3, 2], 'пустое место занимает тянка из запаса');
  assert.deepEqual(A.reserve, []);
  // дары
  const ref = squadFight({ carry: [0.5, 0, 1, 0.25, 0] });
  const u0 = A.units[0], r0 = ref.sides.A.units[0];
  assert.equal(u0.charm, Math.round(r0.charm * (1 + ABYSS.run.gifts.charm.charm)), 'Шарм +10%');
  assert.equal(u0.crit || 0, (r0.crit || 0) + ABYSS.run.gifts.crit.crit, '«Ослепительно» +10%');
  assert.equal(u0.shield, Math.round(u0.maxHp * ABYSS.run.gifts.shield.shield), 'щит в начале боя');
  assert.equal(st.energy.A, ref.energy.A + ABYSS.run.gifts.energy.energy, '+1 Вдохновение в первый ход');
  // все павшие: на подиуме место пустое
  const two = squadFight({ carry: [0, 0, 1, 0, 0] });
  assert.deepEqual(two.sides.A.field, [null, null, 2]);
});

// ---------- забег через API ----------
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
const ready = (u) => { u.stats.island = ABYSS.island; u.tutorial = { step: 0, done: true, gift: true, rewarded: true }; };
function cardsFor(u, n = 10) {
  const ids = POOL_ALL.slice(0, n).map((c) => c.id);
  for (const id of ids) u.cards[id] = { s: 0, u: 1, st: 10, lv: 100 };
  if (!u.profile.titles.includes('absolute')) u.profile.titles.push('absolute');
  u.team = { ids: ids.slice(0, 5), captain: ids[0] };
  return ids;
}
// конец боя забега, собранный вручную: hp — доля Харизмы каждой тянки команды (0 — пала), gone — пала до боя
function fakeEnd(meta, { win = true, hp = [1, 1, 1, 1, 1], gone = [], turns = 3, reason } = {}) {
  const units = hp.map((f, i) => ({ i, alive: f > 0, hp: Math.round(1000 * f), maxHp: 1000, ...(gone.includes(i) ? { gone: true } : {}) }));
  return { state: { winner: win ? 'A' : 'B', reason: reason || (win ? 'ko' : 'time'), active: 'A', abyss: { a: turns - 1 }, sides: { A: { units }, B: { units: [] } } },
    meta: { skills: 0, abyss: { parts: 1, kind: 'squad', h: 0, ...meta } } };
}

test('забег: первый бой этажа закрепляет команду; дальше — только его зал; Харизма и павшие — в следующий зал, «Передышка» +20%', async () => {
  forgetWeeks();
  const { db, call, edit } = setup();
  await call(1, 'me');
  let ids;
  edit(1, (u) => { ready(u); ids = cardsFor(u); });
  assert.equal((await call(1, 'abyss/start', { room: 2 })).ok, false, 'забег начинается с первого зала');
  const s1 = await call(1, 'abyss/start', { room: 1 });
  assert.ok(s1.ok, s1.error);
  let v = (await call(1, 'abyss')).data;
  assert.deepEqual(v.floors[0].runs[0].ids, ids.slice(0, 5), 'команда закреплена');
  assert.equal(v.floors[0].runs[0].room, 1);
  assert.equal(v.floors[0].safe, safeOf(ABYSS.floors[0]));
  // бой — вручную до конца: победа, у первой половина Харизмы, вторая пала, четвёртая на 90%
  const b = loadBattle(db, 1);
  const u = loadUser(db, 1);
  const res = finishAbyss(u, fakeEnd({ ...b.meta.abyss }, { hp: [0.5, 0, 1, 0.9, 1] }));
  saveUser(db, u);
  b.state.status = 'done';
  db.prepare('DELETE FROM battles WHERE id = ?').run(b.id);
  assert.equal(res.abyss.run.next, true);
  assert.equal(res.abyss.run.room, 2);
  const rest = ABYSS.run.rest;
  assert.deepEqual(res.abyss.run.hp, [0.5 + rest, 0, 1, 1, 1], 'выжившие +20%, не выше полной; павшая — 0');
  const offer = res.abyss.run.offer;
  assert.equal(offer.length, ABYSS.run.offer);
  assert.equal(new Set(offer.map((g) => g.id)).size, offer.length, 'дары разные');
  // пока дар не выбран — в бой нельзя
  const no = await call(1, 'abyss/start', { room: 2 });
  assert.equal(no.ok, false);
  assert.match(no.error, /Дар/);
  assert.equal((await call(1, 'abyss/gift', { f: 0, gift: 'нет такого' })).ok, false);
  const want = offer.find((g) => g.id === 'revive') || offer[0];
  v = (await call(1, 'abyss/gift', { f: 0, gift: want.id })).data;
  assert.equal(v.floors[0].runs[0].offer, null);
  assert.equal((await call(1, 'abyss/gift', { f: 0, gift: want.id })).ok, false, 'второй раз — нет');
  // зал 2: другой командой не начать — команда забега; Харизма с прошлого зала
  edit(1, (x) => { x.team = { ids: ids.slice(5, 10), captain: ids[5] }; });
  const s2 = await call(1, 'abyss/start', { room: 2 });
  assert.ok(s2.ok, s2.error);
  const st = loadBattle(db, 1).state;
  assert.deepEqual(st.sides.A.units.map((x) => x.id), ids.slice(0, 5), 'та же команда');
  const hpNow = v.floors[0].runs[0].hp;
  st.sides.A.units.forEach((x, i) => {
    if (hpNow[i] > 0) assert.equal(x.hp, Math.max(1, Math.round(x.maxHp * hpNow[i])), `тянка ${i}: Харизма с прошлого зала`);
    else assert.equal(x.alive, false, `тянка ${i}: пала`);
  });
  if (want.id === 'revive') assert.ok(st.sides.A.units[1].alive, '«Возвращение» подняло павшую');
});

// второй разбор тестера 06.12.2026, пункт 7 (хозяин игры выбрал): Дар Бездны и перед 1-м залом — только постоянные
test('Дар перед 1-м залом: три постоянных на выбор, свои на неделю и этаж; с «В бой» — в забеге и в бою; чужой — отказ; сбросом не перебрать', async () => {
  forgetWeeks();
  const { db, call, edit } = setup();
  await call(1, 'me');
  edit(1, (u) => { ready(u); cardsFor(u); });
  let v = (await call(1, 'abyss')).data;
  const first = v.floors[0].first[0];
  assert.equal(first.length, ABYSS.run.offer, 'на выбор — три');
  assert.equal(new Set(first.map((g) => g.id)).size, first.length, 'разные');
  for (const g of first) {
    assert.ok(ABYSS.run.first.includes(g.id), `${g.id}: из списка перед 1-м залом`);
    assert.ok(!ABYSS.run.gifts[g.id].now, `${g.id}: постоянный`);
    assert.ok(g.name && g.text, `${g.id}: название и что даёт`);
  }
  assert.equal(v.floors[3].first.length, 2, 'у половин IV этажа — свой выбор');
  assert.ok([2, 3, 4, 5, 6, 7, 8, 9].some((id) => firstOffer(id, v.wk, '0').join() !== firstOffer(1, v.wk, '0').join()), 'у других игроков — свой');
  // не из предложенных — отказ, забег не начат
  const other = ABYSS.run.first.find((id) => !first.some((g) => g.id === id));
  if (other) assert.equal((await call(1, 'abyss/start', { room: 1, gift: other })).ok, false, 'не предложенный — нет');
  const heal = await call(1, 'abyss/start', { room: 1, gift: 'heal' });
  assert.equal(heal.ok, false, '«Тёмный родник» перед 1-м залом не дают');
  assert.match(heal.error, /дара/);
  assert.equal((await call(1, 'abyss')).data.floors[0].runs[0], null, 'забег не начат');
  // выбранный — в забеге и в бою первого зала
  const want = first[1].id;
  const s1 = await call(1, 'abyss/start', { room: 1, gift: want });
  assert.ok(s1.ok, s1.error);
  v = (await call(1, 'abyss')).data;
  assert.deepEqual(v.floors[0].runs[0].gifts.map((g) => g.id), [want], 'дар — в забеге');
  assert.equal(v.floors[0].first[0], null, 'забег идёт — выбора перед 1-м залом нет');
  assert.ok(v.floors[1].first[0], 'на другом этаже — есть');
  const b = loadBattle(db, 1);
  assert.deepEqual(b.meta.abyss.gifts.map((g) => g.id), [want], 'и в бою первого зала');
  // победа: после зала тот же дар второй раз не предлагают
  const u = loadUser(db, 1);
  const res = finishAbyss(u, fakeEnd({ ...b.meta.abyss }));
  saveUser(db, u);
  db.prepare('DELETE FROM battles WHERE id = ?').run(b.id);
  assert.ok(res.abyss.run.next);
  assert.ok(!res.abyss.run.offer.some((g) => g.id === want), 'взятый перед 1-м залом после зала не предлагают');
  // «Начать этаж заново» — те же три
  v = (await call(1, 'abyss/reset', { f: 0 })).data;
  assert.deepEqual(v.floors[0].first[0].map((g) => g.id), first.map((g) => g.id), 'после сброса — тот же выбор');
  // клиент без дара (до 06.12.2026) — забег без него
  const s2 = await call(1, 'abyss/start', { room: 1 });
  assert.ok(s2.ok, s2.error);
  assert.deepEqual((await call(1, 'abyss')).data.floors[0].runs[0].gifts, [], 'без gift — без дара');
});

// 11.12.2026, хозяин игры: «сделай так что когда прошел там два этажа и третий не пошел то можно рестартить с третьего». До этого
// проигрыш с выжившими оставлял им Харизму конца боя, а если пали все — забег начинался с первого зала
test('забег: проигрыш — тот же зал с Харизмой и павшими как при входе в него; пали все не в первом зале — тоже; «Начать этаж заново» — с первого', async () => {
  forgetWeeks();
  const { db, call, edit } = setup();
  await call(1, 'me');
  let ids;
  edit(1, (u) => { ready(u); ids = cardsFor(u); });
  const now = Date.now(), wk = weekKey(now), key = runKey(0);
  const hpOf = (arr) => Object.fromEntries(ids.slice(0, 5).map((id, i) => [id, arr[i]]));
  const entry = [0.6, 1, 0, 1, 1];
  edit(1, (u) => {
    u.abyss = { wk, stars: { 1: 7, 2: 1 }, halves: {}, chests: [], slotFor: {},
      runs: { [key]: { ids: ids.slice(0, 5), captain: ids[0], hp: hpOf(entry), hpIn: hpOf(entry), inRoom: 3, room: 3, gifts: ['charm'], offer: null, tries: 0 } } };
  });
  const meta = { wk, n: 3, f: 0, ids: ids.slice(0, 5), run: key };
  // время вышло в третьем зале: первая вылечилась до 0,9, вторая ранена до 0,3, пятая пала — зал снова, как при входе
  let u = loadUser(db, 1);
  let res = finishAbyss(u, fakeEnd(meta, { win: false, hp: [0.9, 0.3, 0, 1, 0], gone: [2] }), now);
  saveUser(db, u);
  assert.equal(res.abyss.run.again, true);
  assert.equal(res.abyss.run.wiped, undefined);
  assert.equal(res.abyss.run.room, 3);
  assert.deepEqual(res.abyss.run.hp, entry, 'Харизма и павшие — как при входе в зал');
  assert.deepEqual(res.abyss.run.gifts.map((g) => g.id), ['charm'], 'дары остаются');
  assert.equal(res.abyss.run.tries, 1);
  // сдалась — тоже зал снова
  u = loadUser(db, 1);
  res = finishAbyss(u, fakeEnd(meta, { win: false, reason: 'surrender', hp: [0.6, 0.3, 0, 1, 0], gone: [2, 4] }), now);
  saveUser(db, u);
  assert.equal(res.abyss.run.again, true);
  assert.deepEqual(res.abyss.run.hp, entry);
  // пали все в третьем зале — забег не сбрасывается: третий зал снова, Харизма — как при входе
  u = loadUser(db, 1);
  res = finishAbyss(u, fakeEnd(meta, { win: false, hp: [0, 0, 0, 0, 0], gone: [2] }), now);
  saveUser(db, u);
  assert.equal(res.abyss.run.reset, undefined, 'забег не сначала');
  assert.equal(res.abyss.run.again, true);
  assert.equal(res.abyss.run.wiped, true);
  assert.equal(res.abyss.run.room, 3);
  assert.deepEqual(res.abyss.run.hp, entry);
  assert.equal(res.abyss.run.tries, 3);
  u = loadUser(db, 1);
  assert.deepEqual(u.abyss.runs[key].hp, hpOf(entry), 'в профиле — тоже как при входе');
  assert.equal(u.abyss.stars[1], 7, 'звёзды остаются');
  assert.equal((await call(1, 'abyss/start', { room: 1 })).ok, false, 'первый зал забег уже прошёл');
  const s3 = await call(1, 'abyss/start', { room: 3 });
  assert.ok(s3.ok, s3.error);
  db.prepare('DELETE FROM battles').run();
  // «Начать этаж заново» — забег с первого зала
  const r = await call(1, 'abyss/reset', { f: 0 });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.floors[0].runs[0], null);
  assert.equal((await call(1, 'abyss/start', { room: 3 })).ok, false, 'после сброса — снова с первого зала');
});

test('забег: пали все в первом зале — забег сначала, можно взять другую команду', async () => {
  forgetWeeks();
  const { db, call, edit } = setup();
  await call(1, 'me');
  let ids;
  edit(1, (u) => { ready(u); ids = cardsFor(u); });
  const now = Date.now(), wk = weekKey(now), key = runKey(0);
  edit(1, (u) => {
    u.abyss = { wk, stars: { 1: 7 }, halves: {}, chests: [], slotFor: {},
      runs: { [key]: { ids: ids.slice(0, 5), captain: ids[0], hp: Object.fromEntries(ids.slice(0, 5).map((id) => [id, 1])), room: 1, gifts: [], offer: null, tries: 0 } } };
  });
  const u = loadUser(db, 1);
  const res = finishAbyss(u, fakeEnd({ wk, n: 1, f: 0, ids: ids.slice(0, 5), run: key }, { win: false, hp: [0, 0, 0, 0, 0] }), now);
  saveUser(db, u);
  assert.equal(res.abyss.run.reset, true);
  assert.equal(res.abyss.run.room, 1);
  assert.equal(loadUser(db, 1).abyss.runs[key], undefined);
  assert.equal(loadUser(db, 1).abyss.stars[1], 7, 'звёзды остаются');
  // другая команда — можно
  edit(1, (x) => { x.team = { ids: ids.slice(5, 10), captain: ids[5] }; });
  const s = await call(1, 'abyss/start', { room: 1 });
  assert.ok(s.ok, s.error);
  assert.deepEqual((await call(1, 'abyss')).data.floors[0].runs[0].ids, ids.slice(5, 10));
});

test('забег: Харизма при входе в зал запоминается в его первом бою (после «Передышки») и при повторах не меняется', async () => {
  forgetWeeks();
  const { db, call, edit } = setup();
  await call(1, 'me');
  let ids;
  edit(1, (u) => { ready(u); ids = cardsFor(u); });
  const now = Date.now(), wk = weekKey(now), key = runKey(0);
  // забег начат до правки: входа в зал нет — запомнит первый же бой
  const was = [0.5, 0.8, 0, 1, 0.3];
  edit(1, (u) => {
    u.abyss = { wk, stars: { 1: 7 }, halves: {}, chests: [], slotFor: {},
      runs: { [key]: { ids: ids.slice(0, 5), captain: ids[0], hp: Object.fromEntries(ids.slice(0, 5).map((id, i) => [id, was[i]])), room: 2, gifts: [], offer: null, tries: 0 } } };
  });
  const s1 = await call(1, 'abyss/start', { room: 2 });
  assert.ok(s1.ok, s1.error);
  let run = loadUser(db, 1).abyss.runs[key];
  assert.equal(run.inRoom, 2);
  assert.deepEqual(ids.slice(0, 5).map((id) => run.hpIn[id]), was);
  db.prepare('DELETE FROM battles').run();
  const meta = { wk, n: 2, f: 0, ids: ids.slice(0, 5), run: key };
  let u = loadUser(db, 1);
  let res = finishAbyss(u, fakeEnd(meta, { win: false, hp: [0.1, 0, 0, 0.2, 0] }), now);
  saveUser(db, u);
  assert.deepEqual(res.abyss.run.hp, was, 'после поражения — как при входе');
  // повтор: вход не перезаписывается
  const s2 = await call(1, 'abyss/start', { room: 2 });
  assert.ok(s2.ok, s2.error);
  db.prepare('DELETE FROM battles').run();
  run = loadUser(db, 1).abyss.runs[key];
  assert.deepEqual(ids.slice(0, 5).map((id) => run.hpIn[id]), was);
  // зал взят — следующий: вход запомнит его первый бой, уже с «Передышкой»
  u = loadUser(db, 1);
  res = finishAbyss(u, fakeEnd(meta, { win: true, hp: [0.4, 0.5, 0, 1, 0] }), now);
  saveUser(db, u);
  assert.equal(res.abyss.run.next, true);
  const rest = ABYSS.run.rest;
  const after = [0.4 + rest, 0.5 + rest, 0, 1, 0].map((x) => (x > 0 ? Math.round(Math.min(1, x) * 1e4) / 1e4 : 0));
  assert.deepEqual(res.abyss.run.hp, after);
  edit(1, (x) => { x.abyss.runs[key].offer = null; }); // дар не выбираем — в бой без него
  const s3 = await call(1, 'abyss/start', { room: 3 });
  assert.ok(s3.ok, s3.error);
  run = loadUser(db, 1).abyss.runs[key];
  assert.equal(run.inRoom, 3);
  assert.deepEqual(ids.slice(0, 5).map((id) => run.hpIn[id]), after);
});

// 05.12.2026 (прогон «месяц гильдий»): последняя выжившая с Харизмой 1 падала в первый же ход соперниц — бой кончался при
// начале, итога не было, и забег стоял в том же зале с той же Харизмой («Бой не найден» на каждый ход)
test('забег: команда пала уже в первый ход соперниц — итог сразу; во втором зале — этот зал снова', async () => {
  forgetWeeks();
  const { db, call, edit } = setup();
  await call(1, 'me');
  let ids;
  edit(1, (u) => {
    ready(u);
    ids = cardsFor(u);
    for (const id of ids) u.cards[id] = { s: 0, u: 1, st: 1, lv: 1 }; // слабые: соперницы ходят первыми (Грация подиума)
  });
  const now = Date.now(), wk = weekKey(now), key = runKey(0);
  edit(1, (u) => {
    u.abyss = { wk, stars: { 1: 1 }, halves: {}, chests: [], slotFor: {},
      runs: { [key]: { ids: ids.slice(0, 5), captain: ids[0], hp: Object.fromEntries(ids.slice(0, 5).map((id, i) => [id, i ? 0 : 1e-4])), room: 2, gifts: [], offer: null, tries: 1 } } };
  });
  const s = await call(1, 'abyss/start', { room: 2 });
  assert.ok(s.ok, s.error);
  assert.equal(s.data.before.active, 'B', 'первыми ходят соперницы');
  assert.ok(s.data.result, 'итог — в ответе на начало боя');
  assert.equal(s.data.result.win, false);
  assert.equal(s.data.result.abyss.run.again, true, 'пали все во втором зале — этот зал снова');
  assert.equal(s.data.result.abyss.run.wiped, true);
  assert.equal(loadBattle(db, 1), null, 'идущего боя нет');
  assert.equal(loadUser(db, 1).abyss.runs[key].room, 2, 'забег в том же зале');
  // с такой Харизмой не выйдет — «Начать этаж заново», новый забег с первого зала
  assert.ok((await call(1, 'abyss/reset', { f: 0 })).ok);
  assert.ok((await call(1, 'abyss/start', { room: 1 })).ok, 'новый забег — с первого зала');
});

test('забег: последний зал этажа — забег окончен; «без потерь» — по павшим в этом бою', async () => {
  const { db, call, edit } = setup();
  await call(1, 'me');
  let ids;
  edit(1, (u) => { ready(u); ids = cardsFor(u); });
  const now = Date.now(), wk = weekKey(now), key = runKey(0);
  edit(1, (u) => {
    u.abyss = { wk, stars: { 1: 7, 2: 7 }, halves: {}, chests: [], slotFor: {},
      runs: { [key]: { ids: ids.slice(0, 5), captain: ids[0], hp: Object.fromEntries(ids.slice(0, 5).map((id, i) => [id, i < 4 ? 1 : 0])), room: 3, gifts: [], offer: null } } };
  });
  const u = loadUser(db, 1);
  // в этом бою пала одна, ещё одна — в прошлом зале: «без потерь» на I этаже (до 3 павших) — есть
  const res = finishAbyss(u, fakeEnd({ wk, n: 3, f: 0, ids: ids.slice(0, 5), run: key }, { hp: [1, 0, 1, 1, 0], gone: [4] }), now);
  assert.equal(res.abyss.fallen, 1, 'павшая в прошлом зале не в счёт');
  assert.ok(res.abyss.mask & 4);
  assert.equal(res.abyss.run.done, true);
  assert.equal(u.abyss.runs[key], undefined);
});

test('IV этаж: у каждой половины свой забег; тянки из забега одной половины в другую не берутся', async () => {
  forgetWeeks();
  const { db, call, edit } = setup();
  await call(1, 'me');
  let ids;
  edit(1, (u) => { ready(u); ids = cardsFor(u); });
  const now = Date.now(), wk = weekKey(now);
  edit(1, (u) => { u.abyss = { wk, stars: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => [n, 7])), halves: {}, chests: [], slotFor: {}, runs: {} }; });
  const W = abyssWeek(db, now);
  const seal = W.seals[3];
  if (seal.kind === 'only' || seal.kind === 'noMythic') return; // печать ограничивает команду — проверка про другое
  const s0 = await call(1, 'abyss/start', { room: 10, half: 0, ids: ids.slice(0, 5), captain: ids[0] });
  assert.ok(s0.ok, s0.error);
  db.prepare('DELETE FROM battles').run();
  const bad = await call(1, 'abyss/start', { room: 10, half: 1, ids: [ids[0], ...ids.slice(6, 10)], captain: ids[6] });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /другой половины/);
  const s1 = await call(1, 'abyss/start', { room: 10, half: 1, ids: ids.slice(5, 10), captain: ids[5] });
  assert.ok(s1.ok, s1.error);
  const v = (await call(1, 'abyss')).data;
  assert.deepEqual(v.floors[3].runs.map((r) => r && r.ids[0]), [ids[0], ids[5]], 'два забега');
  // половина 0 выиграла 10.0 — её забег в 11.0, хотя звезды зала 10 ещё нет (нужны обе половины)
  const u = loadUser(db, 1);
  const res = finishAbyss(u, fakeEnd({ wk, n: 10, f: 3, h: 0, parts: 2, ids: ids.slice(0, 5), run: runKey(3, 0) }), now);
  saveUser(db, u);
  assert.equal(res.abyss.run.room, 11);
  const v2 = (await call(1, 'abyss')).data;
  const r11 = v2.floors[3].rooms.find((r) => r.n === 11);
  assert.equal(r11.open, true, 'зал 11 открыт забегом половины');
});

// ---------- «Узы» II этажа и Хамелеон в сохранённой неделе ----------
test('сохранённая неделя: на II этаже «Узы» своего верса появляются сразу, Хамелеон пропадает', () => {
  forgetWeeks();
  const db = openDb(':memory:');
  const now = Date.now(), wk = weekKey(now);
  const W = makeWeek(wk, weekStart(now));
  // как неделя, сохранённая до правки: на II приёмов нет, на III у первого зала — Хамелеон
  for (const R of W.rooms) for (const p of R.parts) if (R.f === 1) { p.cb = []; delete p.bond; }
  const p7 = W.rooms[6].parts[0];
  p7.cb = ['shift', ...p7.cb.slice(0, 1)];
  setMeta(db, `abyss_week:${wk}`, JSON.stringify(W));
  const w = abyssWeek(db, now);
  for (const R of w.rooms.filter((r) => r.f === 1)) for (const p of R.parts) {
    assert.deepEqual(p.cb, ['bond']);
    assert.equal(p.bond, p.verse);
  }
  assert.ok(!w.rooms[6].parts[0].cb.includes('shift'));
  assert.ok(getMeta(db, `abyss_week:${wk}`), 'неделя в базе — та же запись');
});

// ---------- опыт и очки пропуска — за первую победу в зале за неделю (13.12.2026) ----------
// Хозяин игры: «можно один раз за победу в бездне давать награду с каждого этапа на каждом этаже?» — до этого опыт и очки
// пропуска давал каждый бой Бездны без предела, и этаж I гоняли по кругу (1 757 боёв за день, уровень 30 → 56)
const gained = (u, fn) => {
  const xp0 = u.xp, lv0 = u.level, p0 = u.season.points;
  const res = fn();
  return { res, xp: u.level === lv0 ? u.xp - xp0 : null, pass: u.season.points - p0 };
};

test('Бездна: опыт и очки пропуска — только первая победа в зале за неделю; повтор и поражение — без них', async () => {
  forgetWeeks();
  const { db, call, edit } = setup();
  await call(1, 'me');
  let ids;
  edit(1, (u) => { ready(u); ids = cardsFor(u); u.level = 30; u.xp = 0; });
  const now = Date.now(), wk = weekKey(now);
  const u = loadUser(db, 1);
  const end = (n, opts) => finishAbyss(u, fakeEnd({ wk, n, f: Math.floor((n - 1) / 3), ids: ids.slice(0, 5) }, opts), now);

  let g = gained(u, () => end(1, { win: true }));
  assert.equal(g.res.xp, 20, 'первая победа в зале — опыт');
  assert.equal(g.res.pass, 20, 'первая победа в зале — очки пропуска');
  assert.equal(g.xp, 20); assert.equal(g.pass, 20);
  assert.ok(!g.res.abyss.again);

  g = gained(u, () => end(1, { win: true }));
  assert.equal(g.res.xp, 0, 'повторная победа — без опыта');
  assert.equal(g.res.pass, 0, 'повторная победа — без очков пропуска');
  assert.equal(g.xp, 0); assert.equal(g.pass, 0);
  assert.equal(g.res.abyss.again, true, 'клиенту — «награда этой недели уже была»');

  g = gained(u, () => end(2, { win: false }));
  assert.equal(g.res.xp, 0, 'поражение — без опыта');
  assert.equal(g.res.pass, 0, 'поражение — без очков пропуска');
  assert.equal(g.pass, 0);
  g = gained(u, () => end(2, { win: true }));
  assert.equal(g.res.xp, 20, 'проигранный зал — первая победа в нём всё равно с наградой');
  assert.equal(g.pass, 20);

  // сто кругов этажа I — награда за его три зала один раз
  const p0 = u.season.points;
  for (let i = 0; i < 100; i++) for (const n of [1, 2, 3]) end(n, { win: true });
  assert.equal(u.season.points - p0, 20, 'за сто кругов — только первая победа в 3-м зале');
  assert.deepEqual([...u.abyss.paid].sort(), ['1', '2', '3']);

  // бой, начатый на прошлой неделе, — без опыта и очков
  const old = finishAbyss(u, fakeEnd({ wk: 'a0', n: 4, f: 1, ids: ids.slice(0, 5) }, { win: true }), now);
  assert.equal(old.xp, 0); assert.equal(old.pass, 0);
  assert.ok(!u.abyss.paid.includes('4'), 'зал прошлой недели не помечен');

  // новая неделя — залы снова дают награду
  const later = weekStart(now) + 7 * 86400e3 + 3600e3, wk2 = weekKey(later);
  assert.notEqual(wk2, wk);
  const fresh = finishAbyss(u, fakeEnd({ wk: wk2, n: 1, f: 0, ids: ids.slice(0, 5) }, { win: true }), later);
  assert.equal(fresh.xp, 20, 'новая неделя — первая победа в зале снова с опытом');
  assert.equal(fresh.pass, 20);
  assert.deepEqual(u.abyss.paid, ['1']);
});

test('Бездна, IV этаж: награда за каждую половину по разу; сброс половины чужой командой её не возвращает', async () => {
  forgetWeeks();
  const { db, call, edit } = setup();
  await call(1, 'me');
  let ids;
  edit(1, (u) => { ready(u); ids = cardsFor(u, 10); u.level = 30; u.xp = 0; });
  const now = Date.now(), wk = weekKey(now);
  const u = loadUser(db, 1);
  const half = (h, team) => finishAbyss(u, fakeEnd({ wk, n: 10, f: 3, h, parts: 2, ids: team }, { win: true }), now);
  const A = ids.slice(0, 5), B = ids.slice(5, 10), AB = [...ids.slice(0, 2), ...ids.slice(7, 10)];

  assert.equal(half(0, A).pass, 20, 'половина 1 — первая победа');
  assert.equal(half(1, B).pass, 20, 'половина 2 — первая победа');
  assert.equal(half(0, A).pass, 0, 'половина 1 ещё раз — без очков');
  // команда AB делит тянок с обеими половинами: победа в половине 1 сбрасывает звёзды половины 2
  const r = half(0, AB);
  assert.equal(r.abyss.reset, 1, 'звёзды половины 2 сброшены');
  assert.equal(r.pass, 0);
  assert.equal(half(1, B).pass, 0, 'сброшенная половина взята снова — награда этой недели уже была');
  assert.deepEqual([...u.abyss.paid].sort(), ['10.0', '10.1']);
});

test('Бездна: неделя, начатая до правки, — выигранные залы награду уже получили', async () => {
  forgetWeeks();
  const { db, call, edit } = setup();
  await call(1, 'me');
  let ids;
  edit(1, (u) => { ready(u); ids = cardsFor(u, 10); u.level = 30; u.xp = 0; });
  const now = Date.now(), wk = weekKey(now);
  const u = loadUser(db, 1);
  // как у игрока до выкладки: звёзды и половины есть, списка выданных наград нет
  u.abyss = { wk, stars: { 1: 7, 2: 1, 4: 0 }, halves: { 10: [{ m: 1, ids: ids.slice(0, 5) }, null] }, chests: [], slotFor: {}, runs: {} };
  const end = (n, h, team = ids.slice(0, 5), parts = 1) => finishAbyss(u, fakeEnd({ wk, n, f: Math.floor((n - 1) / 3), h, parts, ids: team }, { win: true }), now);
  assert.equal(end(1, 0).pass, 0, 'зал 1 был взят — без очков');
  assert.equal(end(2, 0).pass, 0, 'зал 2 был взят — без очков');
  assert.equal(end(3, 0).pass, 20, 'зал 3 не был взят — первая победа');
  assert.equal(end(4, 0).pass, 20, 'звёзд у зала 4 не было — первая победа');
  assert.equal(end(10, 0, ids.slice(0, 5), 2).pass, 0, 'половина 1 зала 10 была взята');
  assert.equal(end(10, 1, ids.slice(5, 10), 2).pass, 20, 'половина 2 зала 10 — первая победа');
});
