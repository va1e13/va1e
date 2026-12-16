// Бездна: приёмы главаря (кокблоки) в бою — по тесту на каждый (03.12.2026; config ABYSS.cb, abyssTurn в game/battle.js).
// Правила хозяина игры, которые здесь держатся: Клеймо — шанс «Ослепительно», а не урон («1 не урон а крит шанс»);
// Смущение главаря приёмы не срывает («ставишь 3 смущения и пох»); барьер не обойти ни ударом, ни способностями
// («барьер нельзя скипнуть ни просто скипом ни другими абилками»). Бой собирается здесь же, без сервера: игрок ходит первым,
// endTurn передаёт ход, номер хода главаря — st.abyss.n (с 1), сколько ходов закончил игрок — st.abyss.a.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { POOL_ALL } from '../server/cards.js';
import { ABYSS, ABILITIES, BATTLE, BOSSES, SKILLS } from '../server/config.js';
import { createBattle, applyAction, endTurn, critChance, foeMult, enemyTargets, fieldUnits, cbDue, expectedDamage, styleAdv } from '../server/game/battle.js';

const C = ABYSS.cb;
const card = (id) => ({ id, level: 60, stars: 6, alt: 0 });
// первая карта этой роли (и верса, если задан), которой ещё нет в списке used
function pick(role, used, verse) {
  const c = POOL_ALL.find((x) => x.role === role && (!verse || x.verse === verse) && !used.includes(x.id));
  assert.ok(c, `нет карты: ${role} ${verse || ''}`);
  used.push(c.id);
  return c.id;
}
const team = (roles, verse) => { const used = []; return roles.map((r) => pick(r, used, verse)); };
// бой с отрядом: у игрока на подиуме Звезда, Икона и Муза, в запасе Бунтарка и Звезда; главарь отряда — его первая карта
function fight(cb, o = {}) {
  const mine = o.mine || team(['star', 'icon', 'muse', 'rebel', 'star']);
  const foe = o.foe || team(['star', 'rebel', 'star', 'icon', 'muse'], 'naruto');
  return createBattle({
    a: { name: 'Игрок', team: mine.map(card), captain: mine[0] },
    b: { name: 'Отряд', team: foe.map(card), captain: foe[0] },
    seed: o.seed ?? 7, first: 'A', cells: 2, cellsB: 2,
    abyss: { cb, seal: null, bond: o.bond || null, moon: o.moon || null, theft: o.theft || 2, thrall: o.thrall || 1 },
  });
}
// бой со злодеем (как bossPart в game/abyss.js): со «Стражами» — четыре его верса вокруг него. Его собственный приём
// (move) здесь не наступает — every 99
function bossFight(cb, { guards = true } = {}) {
  const q = BOSSES[0];
  const mine = team(['star', 'icon', 'muse', 'rebel', 'star']);
  const g = POOL_ALL.filter((c) => c.verse === q.verse).slice(0, 4).map((c) => card(c.id));
  return createBattle({
    a: { name: 'Игрок', team: mine.map(card), captain: mine[0] },
    b: { name: q.name, team: guards ? [g[0], card(q.id), ...g.slice(1)] : [card(q.id)], captain: q.id },
    seed: 7, first: 'A', cells: 2,
    trial: { queen: guards ? 1 : 0, hp: 2, dmg: 1, move: { kind: 'regen', every: 99, name: 'тест' }, rule: null, verse: q.verse, verseBonus: 0 },
    abyss: { cb, seal: null },
  });
}
const lead = (st) => st.sides.B.units[st.abyss.lead];
const ev = (evs, k, f = () => true) => evs.filter((e) => e.t === 'cb' && e.k === k && f(e));
// игрок закончил ход — начало хода главаря (abyssTurn); отдаёт события этого перехода
function toLeader(st) {
  assert.equal(st.active, 'A');
  st.events.length = 0;
  endTurn(st);
  assert.equal(st.active, 'B');
  return st.events.splice(0);
}
function toPlayer(st) {
  assert.equal(st.active, 'B');
  st.events.length = 0;
  endTurn(st);
  assert.equal(st.active, 'A');
  return st.events.splice(0);
}
// ход игрока перед ходом главаря номер n
function before(st, n) { while (st.abyss.n < n - 1) { toLeader(st); toPlayer(st); } }
const act = (st, side, action) => { st.events.length = 0; const r = applyAction(st, side, action); return { ...r, evs: st.events.splice(0) }; };
// урон удара без случайности, крита и множителей боя — чтобы проверить силу приёма
const base = (att, def) => { const adv = styleAdv(att.style, def.style); return att.charm ** 2 / (att.charm + def.sty) * (adv > 0 ? BATTLE.styleAdv : adv < 0 ? BATTLE.styleDis : 1); };

test('расписание приёмов: at — первый ход главаря, every — шаг; Заряд и постоянные приёмы без расписания', () => {
  const due = (k) => [1, 2, 3, 4, 5, 6].filter((n) => cbDue(k, n));
  assert.deepEqual(due('brand'), [1, 3, 5]);
  assert.deepEqual(due('barrier'), [1, 3, 5]);
  assert.deepEqual(due('theft'), [3, 6]);
  assert.deepEqual(due('pest'), [2, 4, 6]);
  assert.deepEqual(due('doom'), [2, 4, 6]);
  assert.deepEqual(due('thrall'), [2, 6]);
  assert.deepEqual(due('mirror'), [1, 3, 5], 'доспех — раз в 2 хода главаря (06.12.2026, пункт 1а; было каждый ход)');
  for (const k of ['charge', 'guards', 'bond', 'thirst']) assert.deepEqual(due(k), [], k);
});

test('Клеймо: всем на подиуме, «Ослепительно» на 90% реже (урон тот же); Смущение главаря не срывает; снимает лечение, а не уход в запас', () => {
  const st = fight(['brand']);
  lead(st).emb = true; // «ставишь 3 смущения и пох»
  let evs = toLeader(st);
  const pod = fieldUnits(st, 'A');
  assert.equal(ev(evs, 'brand').length, 1);
  assert.deepEqual(ev(evs, 'brand')[0].targets.sort(), pod.map((u) => u.i).sort());
  for (const u of pod) {
    assert.equal(u.brand, 1);
    assert.ok(Math.abs(critChance(u) - critChance({ ...u, brand: 0 }) * (1 - C.brand.cut)) < 1e-12, 'шанс крита ×0,1');
    assert.ok(Math.abs(base(u, lead(st)) - base({ ...u, brand: 0 }, lead(st))) < 1e-9, 'урон без крита не меняется');
    // 06.12.2026, второй разбор тестера, пункт 2а: по клеймёной соперницы бьют «Ослепительно» чаще — +brand.foe к шансу
    assert.equal(C.brand.foe, 0.25);
    for (const f of fieldUnits(st, 'B')) assert.ok(Math.abs(critChance(f, 0, u) - critChance(f, 0, { ...u, brand: 0 }) - C.brand.foe) < 1e-12, `${f.name} по клеймёной: шанс +25 п. п.`);
    assert.ok(expectedDamage(lead(st), u) > expectedDamage(lead(st), { ...u, brand: 0 }), 'ожидаемый урон по клеймёной выше (ИИ это знает)');
  }
  for (const i of st.sides.A.reserve) assert.ok(!st.sides.A.units[i].brand, 'запас не клеймится');
  toPlayer(st);
  const muse = pod.find((u) => u.role === 'muse'), star = pod.find((u) => u.role === 'star'), icon = pod.find((u) => u.role === 'icon');
  st.energy.A = 10;
  let r = act(st, 'A', { type: 'skill', u: muse.i, target: star.i });
  assert.ok(r.ok, r.error);
  assert.ok(!star.brand, 'лечение Музы сняло клеймо');
  assert.ok(r.evs.some((e) => e.t === 'cb' && e.k === 'brand' && e.off && e.u === star.i));
  assert.equal(muse.brand, 1, 'с остальных — нет');
  r = act(st, 'A', { type: 'swap', u: icon.i, reserve: st.sides.A.reserve[0] });
  assert.ok(r.ok, r.error);
  assert.equal(icon.brand, 1, 'уход в запас клеймо не снимает');
  evs = toLeader(st);
  assert.equal(ev(evs, 'brand').length, 0, 'второй ход главаря — без клейма');
  toPlayer(st);
  evs = toLeader(st);
  assert.equal(ev(evs, 'brand').length, 1, 'третий — снова');
  assert.ok(fieldUnits(st, 'A').every((u) => u.brand === 1));
});

test('Клеймо снимает и лечение способностью («Регенерация»)', () => {
  const st = fight(['brand']);
  toLeader(st); toPlayer(st);
  const [star, , muse] = fieldUnits(st, 'A');
  muse.ab = ['regen', 'encore']; muse.acd = [0, 0];
  st.energy.A = 10;
  star.hp = Math.round(star.maxHp / 2);
  const r = act(st, 'A', { type: 'ability', u: muse.i, k: 0, target: star.i });
  assert.ok(r.ok, r.error);
  assert.ok(!star.brand);
});

test('Барьер: 20% Харизмы главаря и +1 Вдохновение, пока стоит; удар, пробивной удар и яд — сначала в барьер; «Долой с подиума», «Обмен жизнью» и «Добивание» его не обходят', () => {
  const st = fight(['barrier']);
  const L = lead(st);
  let evs = toLeader(st);
  const add = Math.round(L.maxHp * C.barrier.pct);
  assert.equal(L.barrier, add);
  assert.equal(ev(evs, 'barrier', (e) => e.barrier === add).length, 1);
  assert.equal(ev(evs, 'barrier', (e) => e.add === C.barrier.energy).length, 1, '+1 Вдохновение главарю');
  toPlayer(st);
  L.barrier = 1e6;
  const hp = L.hp;
  const [a1, a2, a3] = fieldUnits(st, 'A');
  st.energy.A = 10;
  let r = act(st, 'A', { type: 'attack', u: a1.i, target: L.i });
  assert.ok(r.ok, r.error);
  const h = r.evs.find((e) => e.t === 'attack');
  assert.equal(h.bar, h.dmg, 'весь удар — в барьер');
  assert.equal(L.hp, hp);
  a2.ab = ['pierce', 'kick']; a2.acd = [0, 0];
  r = act(st, 'A', { type: 'ability', u: a2.i, k: 0, target: L.i });
  assert.ok(r.ok, r.error);
  assert.equal(L.hp, hp, 'пробивной удар (мимо щита и провокации) — тоже в барьер');
  assert.ok(L.barrier < 1e6 - h.dmg);
  a3.ab = ['kick', 'lifeswap']; a3.acd = [0, 0];
  assert.equal(act(st, 'A', { type: 'ability', u: a3.i, k: 0, target: L.i }).error, 'Главаря с подиума не убрать');
  assert.equal(act(st, 'A', { type: 'ability', u: a3.i, k: 1, target: L.i }).error, 'Сквозь барьер не действует');
  a3.ab = ['execute', 'lifeswap'];
  L.hp = Math.round(L.maxHp * 0.3);
  const low = L.hp;
  r = act(st, 'A', { type: 'ability', u: a3.i, k: 0, target: L.i });
  assert.ok(r.ok, r.error);
  assert.ok(L.alive && L.hp === low, '«Добивание» сквозь барьер — обычный удар в барьер');
  // яд главаря бьёт в начале его хода — тоже в барьер
  L.poison = 2; L.poisonDmg = 300;
  const bar = L.barrier;
  evs = toLeader(st);
  assert.equal(L.hp, low);
  assert.equal(L.barrier, bar - 300);
  assert.equal(ev(evs, 'barrier', (e) => e.barrier !== undefined).length, 0, 'второй ход главаря — без нового барьера');
  assert.equal(ev(evs, 'barrier', (e) => e.add === C.barrier.energy).length, 1, 'барьер стоит — Вдохновение идёт');
});

test('Барьер: разбитый — главарь в Смущении на свой ход; неразбитый растёт новым сверху', () => {
  const st = fight(['barrier']);
  const L = lead(st);
  toLeader(st); toPlayer(st);
  L.barrier = 1;
  st.energy.A = 10;
  const r = act(st, 'A', { type: 'attack', u: fieldUnits(st, 'A')[0].i, target: L.i });
  assert.ok(r.ok, r.error);
  assert.ok(!L.barrier && L.emb);
  assert.ok(r.evs.some((e) => e.t === 'cb' && e.k === 'barrier' && e.pop && e.u === L.i));
  const evs = toLeader(st);
  assert.ok(L.emb, 'Смущение — на его ход');
  assert.equal(ev(evs, 'barrier').length, 0, 'барьера нет — и Вдохновения за него нет');
  const s2 = fight(['barrier']);
  const L2 = lead(s2);
  toLeader(s2);
  const add = L2.barrier;
  toPlayer(s2); toLeader(s2); toPlayer(s2);
  assert.equal(L2.barrier, add);
  toLeader(s2);
  assert.equal(L2.barrier, add * 2, 'новый барьер лёг на неразбитый');
});

test('Похищение навыков: на 3-м ходу главаря — 2 готовых с подиума, сначала дорогие; на перезарядке и «раз за бой» — нет', () => {
  const st = fight(['theft']);
  for (const u of st.sides.A.units) u.ab = [];
  before(st, 3);
  const pod = fieldUnits(st, 'A');
  const e = ev(toLeader(st), 'theft')[0];
  assert.equal(e.took.length, 2);
  const took = e.took.map((x) => x.u), cost = (u) => SKILLS[u.role].cost;
  const rest = pod.filter((u) => !took.includes(u.i));
  assert.ok(Math.min(...took.map((i) => cost(st.sides.A.units[i]))) >= Math.max(...rest.map(cost)), 'сначала самые дорогие');
  for (const x of e.took) { const u = st.sides.A.units[x.u]; assert.equal(x.k, -1); assert.equal(u.cd, SKILLS[u.role].cd, 'будто применили'); }
  for (const u of rest) assert.equal(u.cd, 0);
  // Звезда на перезарядке, у Музы — только «Обмен жизнью» (раз за бой), у Иконы — «Пробивной удар»
  const s2 = fight(['theft']);
  for (const u of s2.sides.A.units) u.ab = [];
  before(s2, 3);
  const [star, icon, muse] = fieldUnits(s2, 'A');
  star.cd = 1;
  muse.ab = ['lifeswap']; muse.acd = [0, 0];
  icon.ab = ['pierce']; icon.acd = [0, 0];
  const e2 = ev(toLeader(s2), 'theft')[0];
  assert.deepEqual(e2.took.map((x) => `${x.u}:${x.k}`).sort(), [`${muse.i}:-1`, `${icon.i}:0`].sort());
  assert.equal(star.cd, 1);
  assert.equal(icon.cd, 0);
  assert.equal(icon.acd[0], ABILITIES.pierce.cd);
  assert.equal(muse.acd[0], 0);
});

test('Заряд: ход копит, на следующий — удар ×1,6 по всем на подиуме', () => {
  const st = fight(['charge']);
  const L = lead(st);
  let evs = toLeader(st);
  assert.deepEqual(ev(evs, 'charge').map((e) => e.lvl), [1]);
  assert.equal(evs.filter((e) => e.t === 'abhit').length, 0);
  toPlayer(st);
  const pod = fieldUnits(st, 'A'), hp = pod.map((u) => u.hp);
  evs = toLeader(st);
  assert.equal(ev(evs, 'charge', (e) => e.strike).length, 1);
  const hits = evs.filter((e) => e.t === 'abhit' && e.s === 'B' && e.a === L.i);
  assert.deepEqual(hits.map((e) => e.ti).sort(), pod.map((u) => u.i).sort());
  const [lo, hi] = BATTLE.spread;
  for (const x of hits) {
    const t = st.sides.A.units[x.ti], b = base(L, t) * C.charge.power;
    assert.ok(x.dmg >= Math.floor(b * lo) && x.dmg <= Math.ceil(b * BATTLE.critMult * hi), `удар ×${C.charge.power}`);
  }
  pod.forEach((u, k) => assert.ok(u.hp < hp[k]));
  assert.equal(st.abyss.charge, 0, 'снова копит с нуля');
});

test('Чума: на 2-м ходу главаря — яд всем на подиуме (3 хода по 7% Харизмы); лечение и уход в запас снимают', () => {
  const st = fight(['pest']);
  toLeader(st); toPlayer(st);
  const evs = toLeader(st);
  const pod = fieldUnits(st, 'A');
  assert.deepEqual(ev(evs, 'pest')[0].targets.sort(), pod.map((u) => u.i).sort());
  for (const u of pod) { assert.equal(u.poison, C.pest.turns); assert.equal(u.poisonDmg, Math.max(1, Math.round(u.maxHp * C.pest.pct))); }
  const hp = pod.map((u) => u.hp);
  toPlayer(st);
  pod.forEach((u, k) => { assert.equal(u.hp, hp[k] - u.poisonDmg, 'яд бьёт в начале хода игрока'); assert.equal(u.poison, C.pest.turns - 1); });
  const [star, icon, muse] = pod;
  st.energy.A = 10;
  let r = act(st, 'A', { type: 'skill', u: muse.i, target: star.i });
  assert.ok(r.ok, r.error);
  assert.ok(!star.poison, 'лечение сняло яд');
  if (!C.pest.all) assert.ok(muse.poison > 0, 'с остальных — нет');
  r = act(st, 'A', { type: 'swap', u: icon.i, reserve: st.sides.A.reserve[0] });
  assert.ok(r.ok, r.error);
  assert.ok(!icon.poison, 'уход в запас снял яд');
});

test('Казнь: на 2-м ходу главаря — удар ×3,5 по самой раненой на подиуме; провокация забирает удар', () => {
  for (const taunt of [false, true]) {
    const st = fight(['doom']);
    const L = lead(st);
    toLeader(st); toPlayer(st);
    const [, a2, a3] = fieldUnits(st, 'A');
    a2.hp = Math.round(a2.maxHp * 0.5);
    if (taunt) a3.taunt = true;
    const evs = toLeader(st);
    const want = taunt ? a3 : a2;
    assert.equal(ev(evs, 'doom')[0].ti, want.i);
    const h = evs.find((e) => e.t === 'abhit' && e.a === L.i);
    assert.equal(h.ti, want.i);
    const [lo, hi] = BATTLE.spread, b = base(L, want) * C.doom.power;
    assert.ok(h.dmg >= Math.floor(b * lo) && h.dmg <= Math.ceil(b * BATTLE.critMult * hi), `удар ×${C.doom.power}`);
  }
});

// 06.12.2026, второй разбор тестера, пункт 1а (вариант тестера): половина удара назад, половина проходит; раз в 2 хода главаря
test('Зеркальный доспех: раз в 2 хода главаря, до его следующего хода; первый удар по каждой сопернице (у злодея — первые два) возвращает половину, вторая проходит', () => {
  assert.equal(C.mirror.back, 0.5);
  const st = fight(['mirror']);
  let evs = toLeader(st); // ход главаря 1 — доспех надет
  assert.deepEqual(ev(evs, 'mirror')[0].targets.sort(), fieldUnits(st, 'B').map((u) => u.i).sort());
  for (const u of fieldUnits(st, 'B')) { assert.equal(u.reflect, C.mirror.squad); assert.equal(u.mirror, C.mirror.back); }
  toPlayer(st);
  const [a1, a2] = fieldUnits(st, 'A');
  const t = fieldUnits(st, 'B')[1];
  st.energy.A = 10;
  const hpT = t.hp, hpA = a1.hp;
  let r = act(st, 'A', { type: 'attack', u: a1.i, target: t.i });
  assert.ok(r.ok, r.error);
  const back = r.evs.find((e) => e.t === 'reflect' && e.u === t.i && e.ti === a1.i);
  const pass = r.evs.find((e) => e.t === 'attack' && e.mirror && e.ti === t.i);
  assert.ok(back?.part, 'вернулась доля удара');
  assert.ok(pass, 'остальное прошло событием удара с mirror');
  assert.ok(Math.abs(back.dmg - pass.dmg) <= 1, `пополам: ${back.dmg} и ${pass.dmg}`);
  assert.equal(t.hp, hpT - (pass.dmg - pass.abs), 'по ней — вторая половина');
  assert.ok(a1.hp < hpA, 'бьющей — первая');
  assert.ok(r.evs.findIndex((e) => e.t === 'reflect') < r.evs.findIndex((e) => e.t === 'abhit') && r.evs.findIndex((e) => e.t === 'abhit') < r.evs.indexOf(pass), 'порядок: возврат, удар назад, прошедшая половина');
  const hp2 = t.hp;
  r = act(st, 'A', { type: 'attack', u: a2.i, target: t.i });
  assert.ok(r.ok, r.error);
  assert.ok(!r.evs.some((e) => e.t === 'reflect') && t.hp < hp2, 'второй удар за ход — целиком по ней');
  evs = toLeader(st); // ход главаря 2 — доспеха нет
  assert.equal(ev(evs, 'mirror').length, 0);
  for (const u of fieldUnits(st, 'B')) assert.ok(!u.reflect && !u.mirror, 'доспех снят');
  toPlayer(st);
  st.energy.A = 10;
  const a3 = fieldUnits(st, 'A').find((u) => u.alive);
  r = act(st, 'A', { type: 'attack', u: a3.i, target: fieldUnits(st, 'B')[0].i });
  assert.ok(r.ok && !r.evs.some((e) => e.t === 'reflect'), 'без доспеха удар не возвращается');
  evs = toLeader(st); // ход главаря 3 — снова
  assert.equal(ev(evs, 'mirror').length, 1);
  // бьющая пала от возврата — половина всё равно доходит
  toPlayer(st);
  st.energy.A = 10;
  const t2 = fieldUnits(st, 'B').find((u) => u.alive), a4 = fieldUnits(st, 'A').find((u) => u.alive);
  a4.hp = 1; a4.shield = 0;
  const hpT2 = t2.hp;
  r = act(st, 'A', { type: 'attack', u: a4.i, target: t2.i });
  assert.ok(r.ok, r.error);
  assert.ok(!a4.alive, 'пала от возврата');
  assert.ok(t2.hp < hpT2 && r.evs.some((e) => e.mirror), 'вторая половина дошла');
  // злодей: первые два удара за ход
  const sb = bossFight(['mirror'], { guards: false });
  const Q = lead(sb);
  toLeader(sb);
  assert.equal(Q.reflect, C.mirror.boss);
  toPlayer(sb);
  sb.energy.A = 10;
  const hpQ = Q.hp, [b1, b2, b3] = fieldUnits(sb, 'A');
  for (const b of [b1, b2]) {
    const x = act(sb, 'A', { type: 'attack', u: b.i, target: Q.i });
    assert.ok(x.ok, x.error);
    assert.ok(x.evs.some((e) => e.t === 'reflect' && e.part) && x.evs.some((e) => e.mirror), 'половина назад, половина по злодею');
  }
  assert.ok(Q.hp < hpQ, 'злодей получил вторые половины');
  const x3 = act(sb, 'A', { type: 'attack', u: b3.i, target: Q.i });
  assert.ok(x3.ok && !x3.evs.some((e) => e.t === 'reflect'), 'третий — целиком по злодею');
});

test('Узы верса: тянки не из верса отряда бьют соперниц на 35% слабее, его верса — как обычно; Луна недели — +20% тянкам её верса', () => {
  const V = 'naruto', M = 'jjk';
  const used = [];
  const mine = [pick('star', used, V), pick('star', used, M), pick('icon', used, M), pick('muse', used, 'bleach'), pick('rebel', used, 'bleach')];
  const st = fight(['bond'], { mine, foe: team(['star', 'rebel', 'star', 'icon', 'muse'], V), bond: V, moon: M });
  for (const u of st.sides.B.units) { assert.equal(u.bond, V); assert.equal(u.bondCut, C.bond.cut); }
  const [aV, aM] = st.sides.A.units, b = st.sides.B.units[1];
  assert.ok(!aV.moon);
  assert.equal(aM.moon, ABYSS.moon);
  assert.equal(foeMult(aV, b), 1);
  assert.ok(Math.abs(foeMult(aM, b) - (1 + ABYSS.moon) * (1 - C.bond.cut)) < 1e-12);
  assert.ok(Math.abs(expectedDamage(aM, b) / expectedDamage(aM, { ...b, bond: null }) - (1 - C.bond.cut)) < 1e-9);
  assert.ok(Math.abs(foeMult({ verse: M, moon: ABYSS.moon }, { bond: M, bondCut: C.bond.cut }) - (1 + ABYSS.moon)) < 1e-12, 'Луна и Узы одного верса: только +20%');
  // Узы — у всех соперниц: главарь упал, они остаются
  const L = lead(st);
  L.hp = 1; st.energy.A = 10;
  assert.ok(act(st, 'A', { type: 'attack', u: aV.i, target: L.i }).ok);
  assert.ok(!L.alive);
  assert.equal(foeMult(aM, b), (1 + ABYSS.moon) * (1 - C.bond.cut));
});

test('Чары: на 2-м ходу главаря самая сильная по Шарму бьёт своих; не ходит, в запас не уходит, соперницы её не бьют; срок — ходы главаря', () => {
  const st = fight(['thrall']);
  toLeader(st); toPlayer(st);
  const pod = fieldUnits(st, 'A');
  const t = pod.reduce((x, y) => (y.charm > x.charm ? y : x));
  let evs = toLeader(st);
  assert.equal(t.thrall, 1);
  assert.equal(ev(evs, 'thrall', (e) => !e.strike)[0].ti, t.i);
  const s = ev(evs, 'thrall', (e) => e.strike)[0];
  assert.equal(s.u, t.i);
  assert.notEqual(s.ti, t.i, 'себя не бьёт');
  assert.ok(evs.some((e) => e.t === 'abhit' && e.a === t.i && e.d === 'A' && e.ti === s.ti && e.ff));
  assert.ok(!enemyTargets(st, 'B').includes(t), 'соперницы её не бьют');
  toPlayer(st);
  st.energy.A = 10;
  assert.equal(applyAction(st, 'A', { type: 'attack', u: t.i, target: fieldUnits(st, 'B')[0].i }).error, 'Её зачаровал главарь');
  assert.equal(applyAction(st, 'A', { type: 'swap', u: t.i, reserve: st.sides.A.reserve[0] }).error, 'Её зачаровал главарь');
  evs = toLeader(st);
  assert.ok(!t.thrall, 'ход главаря прошёл — вернулась');
  assert.equal(ev(evs, 'thrall', (e) => e.off && e.u === t.i).length, 1);
  assert.equal(ev(evs, 'thrall', (e) => e.strike).length, 0);
});

test('Чары на 2 хода главаря (этаж с thrall: 2): бьёт своих оба его хода; главарь упал — чары спадают сразу', () => {
  const st = fight(['thrall'], { thrall: 2 });
  before(st, 2);
  toLeader(st);
  const t = st.sides.A.units.find((u) => u.thrall > 0);
  assert.equal(t.thrall, 2);
  toPlayer(st);
  let evs = toLeader(st);
  assert.equal(t.thrall, 1);
  assert.equal(ev(evs, 'thrall', (e) => e.strike && e.u === t.i).length, 1, 'второй его ход — снова бьёт своих');
  toPlayer(st);
  evs = toLeader(st);
  assert.ok(!t.thrall);
  const s2 = fight(['thrall']);
  before(s2, 2);
  toLeader(s2); toPlayer(s2);
  const t2 = s2.sides.A.units.find((u) => u.thrall > 0);
  const L = lead(s2);
  L.hp = 1; s2.energy.A = 10;
  const r = act(s2, 'A', { type: 'attack', u: fieldUnits(s2, 'A').find((u) => !u.thrall).i, target: L.i });
  assert.ok(r.ok, r.error);
  assert.ok(!L.alive && !t2.thrall, 'главарь упал — чары спали');
  assert.ok(r.evs.some((e) => e.t === 'cb' && e.k === 'thrall' && e.off && e.u === t2.i));
});

test('Жажда: соперница лечится на 35% снятой Харизмы, под ядом — нет; у злодея — только он сам', () => {
  const st = fight(['thirst']);
  for (const u of st.sides.B.units) assert.equal(u.thirst, C.thirst.pct);
  toLeader(st);
  st.energy.B = 10;
  const [x, y] = fieldUnits(st, 'B'), a = fieldUnits(st, 'A')[0];
  x.hp = Math.round(x.maxHp / 2);
  const hpX = x.hp, hpA = a.hp;
  let r = act(st, 'B', { type: 'attack', u: x.i, target: a.i });
  assert.ok(r.ok, r.error);
  const got = Math.min(x.maxHp - hpX, Math.round((hpA - a.hp) * C.thirst.pct));
  assert.ok(got > 0);
  assert.equal(x.hp, hpX + got);
  assert.ok(r.evs.some((e) => e.t === 'heal' && e.thirst && e.ti === x.i && e.amt === got));
  y.hp = Math.round(y.maxHp / 2); y.poison = 2; y.poisonDmg = 1;
  const hpY = y.hp;
  r = act(st, 'B', { type: 'attack', u: y.i, target: a.i });
  assert.ok(r.ok, r.error);
  assert.equal(y.hp, hpY, 'под ядом не лечится');
  assert.ok(!r.evs.some((e) => e.t === 'heal'));
  const sb = bossFight(['thirst', 'guards']);
  for (const u of sb.sides.B.units) assert.equal(u.thirst, u.queen ? C.thirst.pct : undefined, u.queen ? 'злодей' : 'страж');
});

test('Стражи: не выбиты за 3 хода игрока — Ярость злодея на 3 его хода (Шарм ×1,5, Харизма +25%, +1 Вдохновение), потом отсчёт заново; выбиты — Ярости нет', () => {
  const st = bossFight(['guards']);
  const Q = lead(st);
  assert.ok(Q.queen);
  assert.equal(st.sides.B.units.filter((u) => u.sentry).length, 4);
  const charm0 = Q.charm, max0 = Q.maxHp;
  toLeader(st); toPlayer(st); toLeader(st); toPlayer(st);
  assert.ok(!(st.abyss.rage > 0), 'игрок закончил 2 хода — ещё нет');
  let evs = toLeader(st);
  assert.equal(st.abyss.rage, C.guards.rage);
  assert.equal(Q.charm, Math.round(charm0 * C.guards.charm));
  assert.equal(Q.maxHp, max0 + Math.round(max0 * C.guards.hp));
  assert.equal(Q.hp, Q.maxHp);
  assert.equal(ev(evs, 'rage', (e) => e.on === true).length, 1);
  assert.equal(ev(evs, 'rage', (e) => e.add === C.guards.energy).length, 1);
  toPlayer(st); toLeader(st);
  toPlayer(st); toLeader(st);
  assert.equal(Q.charm, Math.round(charm0 * C.guards.charm), 'Ярость — 3 его хода');
  toPlayer(st);
  evs = toLeader(st);
  assert.equal(ev(evs, 'rage', (e) => e.on === false).length, 1);
  assert.equal(Q.charm, charm0);
  assert.equal(Q.maxHp, max0);
  assert.ok(!(st.abyss.rage > 0), 'стражи пережили Ярость — отсчёт заново, а не сразу новая');
  assert.equal(st.abyss.gFrom, st.abyss.a);
  // все четыре стража выбиты за 2 хода игрока — Ярости нет
  const s2 = bossFight(['guards']);
  const clear = () => {
    s2.energy.A = 10;
    for (const a of fieldUnits(s2, 'A')) {
      const g = fieldUnits(s2, 'B').find((u) => u.sentry);
      if (!g) break;
      g.hp = 1;
      const r = applyAction(s2, 'A', { type: 'attack', u: a.i, target: g.i });
      assert.ok(r.ok, r.error);
    }
  };
  clear(); toLeader(s2); toPlayer(s2); clear();
  assert.equal(s2.sides.B.units.filter((u) => u.sentry && u.alive).length, 0);
  toLeader(s2); toPlayer(s2);
  evs = toLeader(s2);
  assert.ok(!(s2.abyss.rage > 0));
  assert.equal(ev(evs, 'rage').length, 0);
});

test('главарь упал — его приёмов больше нет; доспех отряда остаётся', () => {
  const st = fight(['brand', 'mirror']);
  const L = lead(st);
  L.hp = 1; st.energy.A = 10;
  assert.ok(act(st, 'A', { type: 'attack', u: fieldUnits(st, 'A')[0].i, target: L.i }).ok);
  assert.ok(!L.alive);
  const evs = toLeader(st);
  assert.equal(ev(evs, 'brand').length, 0);
  assert.ok(st.sides.A.units.every((u) => !u.brand));
  assert.ok(fieldUnits(st, 'B').every((u) => u.reflect === C.mirror.squad), 'доспех отряда — у всех соперниц');
});
