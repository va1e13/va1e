// Способности карт — вторая и третья ячейки (17.11.2026; server/game/abilities.js, config.js ABILITY / ABILITIES,
// docs/sposobnosti.md): набор цел, каждая способность делает своё, ячейки включаются по уровню карты и по острову,
// вес ячеек в рейтинге подбора, чужие данные в запросе, бои, начатые до способностей.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser, tx } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { ABILITY, ABILITIES, ABILITY_OF, abilityCells, BATTLE, RARITIES, ISLANDS, TRIALS, DUO, SKILLS } from '../server/config.js';
import { CARD, POOL_ALL, BOSS } from '../server/cards.js';
import { createBattle, applyAction, enemyTargets } from '../server/game/battle.js';
import { aiTurn } from '../server/game/ai.js';
import { openCells, abilitiesFor, abilityWeight } from '../server/game/abilities.js';
import { unlockCard, teamUnits, matchRating, recalcPower, trophiesMoved, cellsOf } from '../server/game/user.js';
import { botTeamFor } from '../server/game/arena.js';
import { fitsRule } from '../server/game/trials.js';
import { ABYSS } from '../server/config.js';
ABYSS.on = false; // Испытания с 03.12.2026 закрыты Бездной (api.js trials/start) — проверки Испытаний идут с выключенной Бездной

const ROLE_IDS = ['star', 'icon', 'muse', 'rebel'];
const TARGETS = ['enemy', 'enemyAny', 'enemyAll', 'ally', 'allyOther', 'fallen', 'self', 'none'];
const pool = (role, rarity) => POOL_ALL.filter((c) => c.role === role && c.rarity === rarity);

// команда по списку [роль, редкость]: разные карты, все одного уровня, 5 звёзд
function squadOf(list, level = 50) {
  const used = new Set();
  return list.map(([role, rarity]) => {
    const c = pool(role, rarity).find((x) => !used.has(x.id));
    assert.ok(c, `в составе нет карты: ${role} ${rarity}`);
    used.add(c.id);
    return { id: c.id, level, stars: 5 };
  });
}
const REST = [['star', 'rare'], ['muse', 'rare'], ['icon', 'rare'], ['rebel', 'rare']];
const FOES = [['star', 'rare'], ['icon', 'rare'], ['muse', 'rare'], ['rebel', 'rare'], ['star', 'common']];
// бой: первая карта стороны A — та, чью способность проверяем; первым ходит A, Вдохновения с запасом
function fight(first, o = {}) {
  const st = createBattle({
    a: { name: 'A', team: squadOf([first, ...(o.rest || REST)], o.level), captain: null },
    b: { name: 'B', team: squadOf(o.foes || FOES, o.levelB ?? o.level), captain: null },
    seed: o.seed ?? 11, theme: null, first: 'A', cells: o.cells ?? 2,
  });
  st.energy.A = o.energy ?? 5;
  st.events.length = 0;
  return st;
}
function use(st, side, i, id, target) {
  const u = st.sides[side].units[i], k = u.ab.indexOf(id);
  assert.ok(k >= 0, `у карты нет способности ${id}: ${u.ab}`);
  const r = applyAction(st, side, { type: 'ability', u: i, k, target });
  assert.ok(r.ok, `${id}: ${r.error}`);
  return st.events.splice(0);
}
const act = (st, side, action) => { const r = applyAction(st, side, action); assert.ok(r.ok, r.error); return st.events.splice(0); };
const end = (st) => act(st, st.active, { type: 'end' });
const hits = (evs, t = 'abhit') => evs.filter((e) => e.t === t);
// после любого действия: Харизма и щит в пределах, упавшие не в строю, Вдохновение не меньше нуля
function sane(st, where) {
  for (const s of ['A', 'B']) {
    const S = st.sides[s];
    assert.ok(st.energy[s] >= 0, `${where}: Вдохновение ${st.energy[s]}`);
    for (const u of S.units) {
      assert.ok(u.hp >= 0 && u.hp <= u.maxHp && u.shield >= 0 && Number.isFinite(u.hp), `${where}: Харизма ${u.hp}/${u.maxHp}, щит ${u.shield}`);
      const on = S.field.includes(u.i), res = S.reserve.includes(u.i);
      if (!u.alive) assert.ok(!on && !res, `${where}: упавшая в строю`);
      else assert.ok(on !== res, `${where}: тянка не на подиуме и не в запасе (или дважды)`);
    }
  }
}
function playOut(st, where) {
  for (let g = 0; st.status === 'active' && g < 120; g++) { aiTurn(st, st.active); sane(st, `${where}, ход ${st.turn}`); }
  assert.equal(st.status, 'done', `${where}: бой не закончился`);
}

// ---------- набор

// Навык роли (первая ячейка) подписан в бою так же, как способности: название и что он делает — одной строкой
test('навыки ролей: у каждого короткая подпись для боя, не длиннее самой длинной у способностей', () => {
  const longest = Math.max(...Object.values(ABILITIES).map((A) => A.name.length + A.hint.length));
  for (const role of ROLE_IDS) {
    const sk = SKILLS[role];
    for (const k of ['name', 'hint', 'text']) assert.ok(typeof sk[k] === 'string' && sk[k].length > 2, `${role}: ${k}`);
    assert.ok(sk.name.length + sk.hint.length <= longest, `${role}: название и подпись помещаются в строку (${sk.name.length + sk.hint.length} из ${longest})`);
    assert.ok(!/[А-ЯЁ]{3,}/.test(sk.hint), `${role}: без капслока`);
  }
});

test('набор способностей: у каждой роли и редкости по две, все 40 разные, у каждой есть цена, цель, перезарядка и тексты', () => {
  const seen = new Set();
  for (const role of ROLE_IDS) for (const rarity of RARITIES) {
    const pair = ABILITY_OF[role]?.[rarity];
    assert.ok(Array.isArray(pair) && pair.length === 2, `${role} ${rarity}`);
    assert.ok(pool(role, rarity).length > 0, `в составе есть ${role} ${rarity}`);
    for (const id of pair) {
      assert.ok(!seen.has(id), `способность ${id} — у одной пары`);
      seen.add(id);
      const A = ABILITIES[id];
      assert.ok(A, id);
      assert.ok(Number.isInteger(A.cost) && A.cost >= 0 && A.cost <= BATTLE.maxEnergy, `${id}: цена`);
      assert.ok(TARGETS.includes(A.target), `${id}: цель`);
      assert.ok(A.once ? !A.cd : Number.isInteger(A.cd) && A.cd >= 1, `${id}: перезарядка или «раз за бой»`);
      for (const k of ['name', 'hint', 'text']) assert.ok(typeof A[k] === 'string' && A[k].length > 2, `${id}: ${k}`);
      assert.ok(A.name.length <= 18 && A.hint.length <= 36, `${id}: название и подпись помещаются в ячейку`);
      assert.ok(!/[А-ЯЁ]{3,}/.test(A.name + A.hint + A.text), `${id}: без капслока`);
    }
  }
  assert.equal(seen.size, 40);
  assert.deepEqual(Object.keys(ABILITIES).sort(), [...seen].sort(), 'лишних способностей в config.js нет');
  for (const r of RARITIES) assert.ok(ABILITY.rating[r]?.length === 2 && ABILITY.rating[r].every((x) => x > 0 && x < 0.2), `вес в подборе: ${r}`);
});

test('ячейки: вторая — с 25-го уровня и с Сакуры, третья — с 50-го и с Небесного; у боссов способностей нет', () => {
  assert.deepEqual(ABILITY.levels, [25, 50]);
  assert.equal(ISLANDS.map((_, i) => abilityCells(i)).join(''), '0001112222222'); // тринадцать островов (26.11.2026 — острова 10–13)
  assert.equal(ISLANDS[ABILITY.islands[0]].name, 'Сакура');
  assert.equal(ISLANDS[ABILITY.islands[1]].name, 'Небесный остров');
  const c = pool('muse', 'epic')[0];
  assert.deepEqual([1, 24, 25, 49, 50, 100].map((lv) => openCells(c, lv, 2)), [0, 0, 1, 1, 2, 2]);
  assert.deepEqual([24, 25, 50].map((lv) => openCells(c, lv, 1)), [0, 1, 1], 'остров включает только вторую ячейку');
  assert.deepEqual([25, 50, 100].map((lv) => openCells(c, lv, 0)), [0, 0, 0], 'остров ячейки не включает');
  assert.deepEqual(abilitiesFor(c, 50, 2), ['poison', 'plague']);
  assert.deepEqual(abilitiesFor(c, 50, 1), ['poison']);
  assert.deepEqual(abilitiesFor(c, 30, 2), ['poison']);
  assert.deepEqual(abilitiesFor(c, 10, 2), []);
  const boss = Object.values(BOSS)[0];
  assert.equal(openCells(boss, 100, 2), 0);
  assert.equal(openCells(null, 100, 2), 0);
  // вес в рейтинге подбора
  assert.equal(abilityWeight(c, 0), 1);
  assert.equal(abilityWeight(c, undefined), 1);
  assert.equal(abilityWeight(c, 1), 1 + ABILITY.rating.epic[0]);
  assert.equal(abilityWeight(c, 2), 1 + ABILITY.rating.epic[0] + ABILITY.rating.epic[1]);
});

test('бой: сколько ячеек работает — задаёт бой (cells), у карты — ещё и её уровень; в Испытании у босса их нет', () => {
  for (const cells of [0, 1, 2]) {
    const st = fight(['muse', 'epic'], { cells });
    assert.equal(st.cells, cells);
    for (const s of ['A', 'B']) for (const u of st.sides[s].units) {
      assert.deepEqual(u.ab, ABILITY_OF[u.role][u.rarity].slice(0, cells), `${cells}: ${u.role} ${u.rarity}`);
      assert.deepEqual(u.acd, [0, 0]);
    }
  }
  const low = fight(['muse', 'epic'], { level: 30 });
  for (const u of low.sides.A.units) assert.equal(u.ab.length, 1, 'карта 30-го уровня — только вторая ячейка');
  const none = fight(['muse', 'epic'], { level: 24 });
  for (const u of none.sides.A.units) assert.equal(u.ab.length, 0);
  // Испытание: у игрока — по числу ячеек боя, у босса — ничего
  const q = Object.values(BOSS)[0];
  const tr = createBattle({ a: { name: 'A', team: squadOf([['star', 'epic'], ...REST]), captain: null },
    b: { name: 'Q', team: [{ id: q.id, level: 60, stars: 5 }], captain: q.id }, seed: 3, theme: null, cells: 2,
    trial: { queen: 0, hp: 5, dmg: 1, move: { kind: 'heal', every: 3, pct: 0.1, low: 0.1, name: 'x' }, rule: { kind: 'none', text: '' } } });
  assert.equal(tr.sides.A.units[0].ab.length, 2);
  assert.deepEqual(tr.sides.B.units[0].ab, []);
});

// ---------- каждая способность: применяется, списывает цену, уходит на перезарядку, бой после неё доигрывается

for (const role of ROLE_IDS) for (const rarity of RARITIES) ABILITY_OF[role][rarity].forEach((id, k) => {
  const Ab = ABILITIES[id];
  test(`«${Ab.name}» (${role}, ${rarity}, ячейка ${k + 2}): применяется, цена, перезарядка, бой доигрывается`, () => {
    const st = fight([role, rarity]);
    const A = st.sides.A, B = st.sides.B, u = A.units[0];
    assert.deepEqual(u.ab, ABILITY_OF[role][rarity]);
    // что нужно способности, чтобы сработать
    if (id === 'encore') act(st, 'A', { type: 'attack', u: 1, target: enemyTargets(st, 'A')[0].i });
    if (id === 'lifeswap') A.units[1].hp = Math.round(A.units[1].maxHp * 0.2);
    if (id === 'revive') { Object.assign(A.units[3], { alive: false, hp: 0 }); A.reserve = A.reserve.filter((i) => i !== 3); }
    st.energy.A = 4;
    const target = { enemy: () => enemyTargets(st, 'A')[0].i, enemyAny: () => B.field[1], enemyAll: () => B.reserve[0],
      ally: () => 1, allyOther: () => 1, fallen: () => 3 }[Ab.target]?.();
    const evs = use(st, 'A', 0, id, target);
    const ev = evs.find((e) => e.t === 'ability');
    assert.ok(ev && ev.s === 'A' && ev.a === 0 && ev.id === id && ev.k === k && ev.name === Ab.name, 'событие способности');
    assert.equal(st.energy.A, 4 - Ab.cost + (id === 'steal' || id === 'stash' ? Ab.n : 0), 'Вдохновение');
    assert.equal(u.acd[k], Ab.cd || 0, 'перезарядка');
    if (Ab.once) assert.equal(u.once[id], true);
    sane(st, id);
    // второй раз подряд — нельзя
    u.acted = false;
    st.energy.A = 5;
    const again = applyAction(st, 'A', { type: 'ability', u: 0, k, target });
    assert.equal(again.ok, false);
    assert.match(again.error, Ab.once ? /раз за бой/ : /перезаряжается/);
    st.events.length = 0;
    u.acted = true;
    end(st);
    playOut(st, id);
  });
});

// ---------- что именно делает каждая

test('Муза: «Регенерация» лечит сразу и два своих хода, «Очищение» снимает яд, сон, Смущение, ослепление и мишень', () => {
  let st = fight(['muse', 'common']);
  const a = st.sides.A.units[1];
  a.hp = Math.round(a.maxHp * 0.2);
  const was = a.hp;
  let evs = use(st, 'A', 0, 'regen', 1);
  assert.equal(a.hp, was + Math.round(a.maxHp * ABILITIES.regen.now));
  assert.equal(a.regen, ABILITIES.regen.turns);
  end(st);
  evs = end(st); // ход соперника прошёл — в начале своего хода тянка лечится
  const tick = evs.find((e) => e.t === 'heal' && e.regen);
  assert.ok(tick && tick.ti === 1 && tick.amt === Math.round(a.maxHp * ABILITIES.regen.pct));
  assert.equal(a.regen, 1);
  end(st);
  end(st);
  assert.ok(!('regen' in a), 'после второго тика регенерация кончилась');

  st = fight(['muse', 'common']);
  const [, x, y] = st.sides.A.units;
  Object.assign(x, { poison: 2, poisonDmg: 9, emb: true, blind: true, hp: Math.round(x.maxHp * 0.5) });
  Object.assign(y, { sleep: 1, mark: 2 });
  evs = use(st, 'A', 0, 'cleanse');
  for (const k of ['poison', 'poisonDmg', 'blind']) assert.ok(!(k in x), k);
  assert.equal(x.emb, false);
  assert.ok(!('sleep' in y) && !('mark' in y));
  assert.ok(evs.some((e) => e.t === 'wake' && e.u === y.i));
  assert.equal(x.hp, Math.round(x.maxHp * 0.5) + Math.round(x.maxHp * ABILITIES.cleanse.heal));
});

test('Муза: «Колыбельная» усыпляет на два хода, урон будит; «На бис» — союзница повторяет удар', () => {
  let st = fight(['muse', 'rare']);
  const t = st.sides.B.units[0];
  let evs = use(st, 'A', 0, 'lullaby', 0);
  assert.equal(t.sleep, 2);
  assert.ok(evs.some((e) => e.t === 'sleep' && e.d === 'B' && e.ti === 0));
  end(st);
  assert.match(applyAction(st, 'B', { type: 'attack', u: 0, target: 0 }).error, /спит/);
  end(st);
  assert.equal(t.sleep, 1, 'проспала один свой ход');
  evs = act(st, 'A', { type: 'attack', u: 1, target: 0 });
  assert.ok(evs.some((e) => e.t === 'wake' && e.s === 'B' && e.u === 0), 'удар разбудил');
  assert.ok(!('sleep' in t));

  st = fight(['muse', 'rare']);
  act(st, 'A', { type: 'attack', u: 1, target: 0 });
  assert.match(applyAction(st, 'A', { type: 'ability', u: 0, k: 1, target: 2 }).error, /ещё не ходила/, 'та, что не ходила, повторить не может');
  evs = use(st, 'A', 0, 'encore', 1);
  const rep = hits(evs, 'attack');
  assert.ok(rep.length === 1 && rep[0].a === 1 && rep[0].ti === 0, 'повторила тот же удар по той же цели');
  assert.match(applyAction(st, 'A', { type: 'ability', u: 0, k: 1, target: 0 }).error, /уже ходила/);
});

test('Муза: «Отравление» — урон в начале хода соперницы три хода, уход в запас и лечение снимают; «Эпидемия» — всем на подиуме', () => {
  let st = fight(['muse', 'epic']);
  const t = st.sides.B.units[0];
  use(st, 'A', 0, 'poison', 0);
  assert.equal(t.poison, ABILITIES.poison.turns);
  assert.ok(t.poisonDmg >= 1);
  const hp = t.hp, dmg = t.poisonDmg;
  let evs = end(st);
  const tick = evs.find((e) => e.t === 'poison');
  assert.ok(tick && tick.d === 'B' && tick.ti === 0 && tick.dmg === dmg && tick.a === null);
  assert.equal(t.hp, hp - dmg);
  assert.equal(t.poison, 2);
  act(st, 'B', { type: 'swap', u: 0, reserve: st.sides.B.reserve[0] });
  assert.ok(!('poison' in t) && !('poisonDmg' in t), 'ушла в запас — яда нет');

  st = fight(['muse', 'epic']);
  use(st, 'A', 0, 'plague');
  for (const i of st.sides.B.field) assert.equal(st.sides.B.units[i].poison, ABILITIES.plague.turns);
  for (const i of st.sides.B.reserve) assert.ok(!st.sides.B.units[i].poison, 'запас не отравлен');
  end(st);
  st.sides.B.units[0].hp -= 1;
  act(st, 'B', { type: 'skill', u: 2, target: 0 }); // своя Муза лечит — яд снят
  assert.ok(!('poison' in st.sides.B.units[0]));
  assert.ok(st.sides.B.units[1].poison > 0);
});

test('Муза: «Двойное исцеление» — двум самым раненым, «Вампиризм» — урон уходит раненой союзнице', () => {
  let st = fight(['muse', 'legendary']);
  const [m, x, y] = st.sides.A.units;
  m.hp = Math.round(m.maxHp * 0.9); x.hp = Math.round(x.maxHp * 0.1); y.hp = Math.round(y.maxHp * 0.3);
  const was = [m.hp, x.hp, y.hp];
  use(st, 'A', 0, 'heal2');
  assert.equal(m.hp, was[0], 'третья по ранам не лечится');
  assert.equal(x.hp, was[1] + Math.round(x.maxHp * ABILITIES.heal2.heal));
  assert.equal(y.hp, was[2] + Math.round(y.maxHp * ABILITIES.heal2.heal));

  st = fight(['muse', 'legendary']);
  const a = st.sides.A.units[1], t = st.sides.B.units[0];
  a.hp = Math.round(a.maxHp * 0.1);
  const hp0 = t.hp, a0 = a.hp;
  const evs = use(st, 'A', 0, 'vampire', 0);
  const got = hp0 - t.hp;
  assert.ok(got > 0 && hits(evs).length === 1);
  assert.equal(a.hp, Math.min(a.maxHp, a0 + got), 'столько же получила самая раненая');
});

test('Муза: «Обмен жизнью» меняет запас Харизмы — раз за бой, «Воскрешение» возвращает упавшую с половиной', () => {
  let st = fight(['muse', 'mythic']);
  const a = st.sides.A.units[1], t = st.sides.B.units[0];
  assert.match(applyAction(st, 'A', { type: 'ability', u: 0, k: 0, target: 0 }).error, /целее/, 'свои целы — меняться нечем');
  a.hp = Math.round(a.maxHp * 0.1);
  const share = a.hp / a.maxHp;
  const evs = use(st, 'A', 0, 'lifeswap', 0);
  assert.equal(a.hp, a.maxHp);
  assert.equal(t.hp, Math.max(1, Math.round(share * t.maxHp)));
  assert.ok(evs.some((e) => e.t === 'lifeswap' && e.u === 1 && e.hp === a.hp && e.ti === 0 && e.thp === t.hp));

  // подиум полон — возвращается в запас
  st = fight(['muse', 'mythic']);
  const A = st.sides.A, f = A.units[3];
  assert.match(applyAction(st, 'A', { type: 'ability', u: 0, k: 1, target: 3 }).error, /только упавшую/);
  Object.assign(f, { alive: false, hp: 0, poison: 2 });
  A.reserve = A.reserve.filter((i) => i !== 3);
  let ev = use(st, 'A', 0, 'revive', 3).find((e) => e.t === 'revive');
  assert.ok(f.alive && f.hp === Math.round(f.maxHp * ABILITIES.revive.hp) && f.acted && !('poison' in f));
  assert.ok(A.reserve.includes(3) && ev.slot === -1 && ev.u === 3 && ev.hp === f.hp);
  sane(st, 'revive');
  // на подиуме пусто — встаёт на своё место
  st = fight(['muse', 'mythic']);
  const S = st.sides.A, g = S.units[2];
  Object.assign(g, { alive: false, hp: 0 });
  S.field[2] = null;
  ev = use(st, 'A', 0, 'revive', 2).find((e) => e.t === 'revive');
  assert.ok(g.alive && S.field[2] === 2 && ev.slot === 2);
  assert.match(applyAction(st, 'A', { type: 'attack', u: 2, target: 0 }).error, /уже ходила/, 'в этот ход не действует');
  sane(st, 'revive');
});

test('Звезда: «Двойной удар» — два удара, «Ва-банк» — платит своей Харизмой, «Пробивной» — мимо провокации и щита', () => {
  let st = fight(['star', 'common']);
  let evs = use(st, 'A', 0, 'double', 0);
  assert.equal(hits(evs).length, 2);
  // первая цель упала от первого удара — второй уходит другой
  st = fight(['star', 'common']);
  st.sides.B.units[0].hp = 1;
  evs = use(st, 'A', 0, 'double', 0);
  assert.deepEqual(hits(evs).map((e) => e.ti === 0), [true, false]);

  st = fight(['star', 'common']);
  const u = st.sides.A.units[0];
  evs = use(st, 'A', 0, 'allin', 0);
  const pay = Math.round(u.maxHp * ABILITIES.allin.self);
  assert.equal(u.hp, u.maxHp - pay);
  assert.ok(evs.some((e) => e.t === 'selfhit' && e.u === 0 && e.dmg === pay && e.hp === u.hp));
  // на последней Харизме не падает
  st = fight(['star', 'common']);
  st.sides.A.units[0].hp = 5;
  use(st, 'A', 0, 'allin', 0);
  assert.equal(st.sides.A.units[0].hp, 1);

  st = fight(['star', 'rare']);
  const B = st.sides.B;
  B.units[1].taunt = true; // Икона провоцирует
  B.units[0].shield = 300;
  assert.match(applyAction(st, 'A', { type: 'attack', u: 1, target: 0 }).error, /нельзя/, 'обычный удар — только по провоцирующей');
  evs = use(st, 'A', 0, 'pierce', 0);
  const h = hits(evs)[0];
  assert.ok(h.ti === 0 && h.abs === 0 && h.dmg > 0, 'щит не держит');
  assert.equal(B.units[0].shield, 300);
  st = fight(['star', 'rare']);
  assert.match(applyAction(st, 'A', { type: 'ability', u: 0, k: 0, target: st.sides.B.reserve[0] }).error, /нельзя/, 'запас «Пробивным» не достать');
});

test('Звезда: «Ослепление» — следующий удар мимо, «Взмах веера» — две цели, «Добивание» — раненая падает, Звезда ходит ещё', () => {
  let st = fight(['star', 'rare']);
  const t = st.sides.B.units[0];
  use(st, 'A', 0, 'blind', 0);
  assert.equal(t.blind, true);
  end(st);
  const hp = st.sides.A.units[0].hp;
  let evs = act(st, 'B', { type: 'attack', u: 0, target: 0 });
  assert.ok(evs.some((e) => e.t === 'miss' && e.s === 'B' && e.a === 0 && e.ti === 0) && !hits(evs, 'attack').length);
  assert.equal(st.sides.A.units[0].hp, hp);
  assert.ok(!('blind' in t), 'ослепление потрачено');
  // не била — ослепление всё равно проходит с концом её хода
  st = fight(['star', 'rare']);
  use(st, 'A', 0, 'blind', 0);
  end(st);
  end(st);
  assert.ok(!('blind' in st.sides.B.units[0]));

  st = fight(['star', 'epic']);
  st.sides.B.units[2].hp -= 50; // самая раненая из остальных
  evs = use(st, 'A', 0, 'fan', 0);
  assert.deepEqual(hits(evs).map((e) => e.ti), [0, 2]);

  st = fight(['star', 'epic']);
  const u = st.sides.A.units[0], x = st.sides.B.units[0];
  x.hp = Math.floor(x.maxHp * ABILITIES.execute.below);
  x.shield = 999; // щит не спасает
  evs = use(st, 'A', 0, 'execute', 0);
  assert.ok(!x.alive && evs.some((e) => e.t === 'abhit' && e.exec && e.ti === 0) && evs.some((e) => e.t === 'ko' && e.s === 'B' && e.u === 0));
  assert.equal(u.acted, false, 'выбила — ходит ещё');
  act(st, 'A', { type: 'attack', u: 0, target: enemyTargets(st, 'A')[0].i });
  assert.equal(u.acted, true);
  // у целой соперницы — обычный удар, второго хода нет
  st = fight(['star', 'epic']);
  evs = use(st, 'A', 0, 'execute', 0);
  assert.ok(st.sides.B.units[0].alive && hits(evs).length === 1 && !hits(evs)[0].exec);
  assert.equal(st.sides.A.units[0].acted, true);
});

test('Звезда: «Снайпер» достаёт запас, «Метеор» падает в начале следующего своего хода на то же место', () => {
  let st = fight(['star', 'legendary']);
  const B = st.sides.B, r = B.units[B.reserve[0]];
  r.hp = 1;
  let evs = use(st, 'A', 0, 'sniper', r.i);
  assert.ok(!r.alive && !B.reserve.includes(r.i) && evs.some((e) => e.t === 'ko' && e.u === r.i));
  sane(st, 'sniper');

  st = fight(['star', 'legendary']);
  const slot = 1, who = st.sides.B.field[slot];
  evs = use(st, 'A', 0, 'meteor', who);
  assert.equal(hits(evs).length, 0, 'сразу урона нет');
  assert.deepEqual(st.meteors.map((m) => [m.s, m.slot]), [['A', slot]]);
  end(st);
  evs = end(st); // ход соперника прошёл — метеор падает в начале хода Звезды
  const fall = evs.find((e) => e.t === 'meteor');
  assert.ok(fall && fall.s === 'A' && fall.d === 'B' && fall.slot === slot && fall.ti === who);
  assert.ok(hits(evs).some((e) => e.ti === who && e.dmg > 0));
  assert.equal(st.meteors.length, 0);
  // место опустело — метеор уходит в пустоту
  st = fight(['star', 'legendary'], { foes: [['star', 'rare'], ['icon', 'rare'], ['muse', 'rare']].concat([['rebel', 'rare'], ['star', 'common']]) });
  use(st, 'A', 0, 'meteor', st.sides.B.field[1]);
  end(st);
  st.sides.B.field[1] = null;
  st.sides.B.units[1].alive = false; st.sides.B.units[1].hp = 0;
  evs = end(st);
  assert.ok(evs.some((e) => e.t === 'meteor' && e.ti === null) && !hits(evs).length);
});

test('Звезда: «Звёздный час» — ходит, пока хватает Вдохновения; «Звездопад» — всем на подиуме', () => {
  let st = fight(['star', 'mythic']);
  const u = st.sides.A.units[0];
  use(st, 'A', 0, 'starhour');
  assert.ok(u.starhour && u.acted === false);
  for (let n = 0; n < 4; n++) act(st, 'A', { type: 'attack', u: 0, target: enemyTargets(st, 'A')[0].i });
  assert.equal(st.energy.A, 0);
  assert.match(applyAction(st, 'A', { type: 'attack', u: 0, target: 0 }).error, /Не хватает Вдохновения/);
  end(st);
  assert.ok(!('starhour' in u), 'час — только на этот ход');

  st = fight(['star', 'mythic']);
  const onField = [...st.sides.B.field].sort();
  const evs = use(st, 'A', 0, 'starfall');
  assert.deepEqual(hits(evs).map((e) => e.ti).sort(), onField, 'по удару каждой, кто стоял на подиуме');
});

test('Икона: «Удар щитом» и «Прикрытие» дают щит от нанесённого, «Заслон» и «Купол» — всем на подиуме, «Купол» держится два хода', () => {
  let st = fight(['icon', 'common']);
  let u = st.sides.A.units[0];
  let evs = use(st, 'A', 0, 'bash', 0);
  let h = hits(evs)[0];
  assert.equal(u.shield, Math.round(h.dmg * ABILITIES.bash.shield));
  assert.ok(evs.some((e) => e.t === 'shield' && e.s === 'A' && e.u === 0 && e.shield === u.shield));

  st = fight(['icon', 'rare']);
  const hurt = st.sides.A.units[2];
  hurt.hp -= 100;
  evs = use(st, 'A', 0, 'cover', 0);
  h = hits(evs)[0];
  assert.equal(hurt.shield, Math.round(h.dmg * ABILITIES.cover.shield), 'щит — самой раненой союзнице');
  assert.equal(st.sides.A.units[0].shield, 0);

  st = fight(['icon', 'epic']);
  use(st, 'A', 0, 'wall');
  for (const i of st.sides.A.field) assert.equal(st.sides.A.units[i].shield, Math.round(st.sides.A.units[i].maxHp * ABILITIES.wall.shield));
  for (const i of st.sides.A.reserve) assert.equal(st.sides.A.units[i].shield, 0);
  end(st); end(st);
  for (const i of st.sides.A.field) assert.equal(st.sides.A.units[i].shield, 0, 'обычный щит — до своего следующего хода');

  st = fight(['icon', 'mythic']);
  use(st, 'A', 0, 'dome');
  const full = () => st.sides.A.field.every((i) => st.sides.A.units[i].shield === st.sides.A.units[i].maxHp);
  const domed = () => st.sides.A.field.every((i) => st.sides.A.units[i].dome === st.sides.A.units[0].id); // чей купол — id карты Иконы
  assert.ok(full() && domed(), 'щит во всю Харизму и отметка купола на каждой');
  end(st); end(st);
  assert.ok(full() && domed(), 'первый ход соперника прошёл — щит и отметка на месте');
  end(st); end(st);
  assert.ok(st.sides.A.field.every((i) => st.sides.A.units[i].shield === 0 && !('dome' in st.sides.A.units[i])), 'после второго — сняты');

  // щит купола пробит — отметки больше нет (клиент убирает грани с карты)
  st = fight(['icon', 'mythic']);
  use(st, 'A', 0, 'dome');
  const x = st.sides.A.units[st.sides.A.field[1]];
  x.shield = 1;
  end(st);
  act(st, 'B', { type: 'attack', u: 0, target: x.i });
  assert.ok(x.shield === 0 && !('dome' in x), 'пробитый купол не отмечен');
  assert.ok(st.sides.A.units[st.sides.A.field[0]].dome, 'у остальных он стоит');
});

test('Икона: «Шипы» возвращают половину урона, «Овации» дают Вдохновение (до двух), обе — провокация со щитом', () => {
  let st = fight(['icon', 'common']);
  let u = st.sides.A.units[0];
  use(st, 'A', 0, 'thorns');
  assert.ok(u.thorns === 1 && u.tauntKeep && u.shield === Math.round(u.maxHp * ABILITIES.thorns.shield));
  end(st);
  assert.equal(u.taunt, true);
  assert.deepEqual(enemyTargets(st, 'B').map((x) => x.i), [0], 'бить можно только Икону');
  const b = st.sides.B.units[0], hp = b.hp;
  let evs = act(st, 'B', { type: 'attack', u: 0, target: 0 });
  const h = hits(evs, 'attack')[0], back = hits(evs, 'thorns')[0];
  assert.ok(back && back.s === 'A' && back.a === 0 && back.d === 'B' && back.ti === 0);
  assert.equal(back.dmg, Math.max(1, Math.round(h.dmg * ABILITIES.thorns.back)));
  assert.equal(b.hp, hp - back.dmg);
  end(st);
  assert.ok(!('thorns' in u), 'шипы — на один ход соперника');

  st = fight(['icon', 'rare']);
  u = st.sides.A.units[0];
  use(st, 'A', 0, 'ovation');
  assert.ok(u.ovation === 1 && u.ovationLeft === ABILITIES.ovation.max && u.tauntKeep);
  st.energy.A = 1;
  end(st);
  evs = [];
  for (const i of [0, 1, 2]) evs.push(...act(st, 'B', { type: 'attack', u: i, target: 0 }));
  assert.equal(evs.filter((e) => e.t === 'inspire' && e.s === 'A' && e.a === 0).length, 2);
  assert.equal(st.energy.A, 3, 'два удара — два Вдохновения, третий уже ничего не даёт');
});

test('Икона: «Отражение» возвращает два удара, «Страж» отвечает на удары по своим', () => {
  let st = fight(['icon', 'legendary']);
  let u = st.sides.A.units[0];
  use(st, 'A', 0, 'reflect');
  assert.ok(u.reflect === ABILITIES.reflect.n && u.tauntKeep);
  end(st);
  const hp = u.hp, B = st.sides.B;
  const was = B.units.map((x) => x.hp);
  let evs = [];
  for (const i of [0, 1]) evs.push(...act(st, 'B', { type: 'attack', u: i, target: 0 }));
  assert.equal(u.hp, hp, 'два удара Икону не задели');
  assert.equal(hits(evs, 'reflect').length, 2);
  assert.ok(hits(evs, 'reflect').every((e) => e.via === 'attack'), 'событие говорит, чем били: клиент вернёт тот же удар');
  assert.ok(!hits(evs, 'attack').length, 'сам удар до Иконы не дошёл');
  for (const i of [0, 1]) assert.ok(B.units[i].hp < was[i], `ударившая ${i} получила свой удар`);
  assert.ok(hits(evs).every((e) => e.s === 'A' && e.a === 0 && e.d === 'B'));
  assert.ok(!('reflect' in u));
  evs = act(st, 'B', { type: 'attack', u: 2, target: 0 });
  assert.ok(hits(evs, 'attack').length === 1 && u.hp < hp, 'третий удар — как обычно');

  st = fight(['icon', 'legendary']);
  u = st.sides.A.units[0];
  use(st, 'A', 0, 'guard');
  assert.equal(u.guard, true);
  end(st);
  const b = st.sides.B.units[0], bhp = b.hp;
  evs = act(st, 'B', { type: 'attack', u: 0, target: 1 }); // бьют союзницу — Страж отвечает
  const back = hits(evs)[0];
  assert.ok(back && back.s === 'A' && back.a === 0 && back.d === 'B' && back.ti === 0 && b.hp === bhp - back.dmg + back.abs);
  end(st);
  assert.ok(!('guard' in u), 'до своего следующего хода');
});

test('Икона: «Возмездие» возвращает принятый урон (не меньше удара и не больше трёх), «Суд» — каждой её урон за прошлый ход', () => {
  const dmgWith = (took) => {
    const st = fight(['icon', 'epic']);
    st.sides.A.units[0].took = took;
    return hits(use(st, 'A', 0, 'revenge', 0))[0].dmg;
  };
  const base = dmgWith(0), top = dmgWith(1e9);
  assert.ok(base >= 1 && Math.abs(top - base * ABILITIES.revenge.cap) <= 2, `ничего не приняла — ${base}, приняла много — ${top}`);
  const mid = Math.round(base * 1.7);
  assert.equal(dmgWith(mid), mid, 'в этих пределах — ровно принятое');
  // принятое копится за ход соперника и сбрасывается после своего хода
  let st = fight(['icon', 'epic']);
  end(st);
  const evs0 = act(st, 'B', { type: 'attack', u: 0, target: 0 });
  assert.equal(st.sides.A.units[0].took, hits(evs0, 'attack')[0].dmg);
  end(st); end(st);
  assert.equal(st.sides.A.units[0].took, 0);

  st = fight(['icon', 'mythic']);
  end(st);
  const B = st.sides.B;
  const h = hits(act(st, 'B', { type: 'attack', u: 0, target: 1 }), 'attack')[0];
  end(st);
  assert.equal(B.units[0].dealtLast, h.dmg);
  const hp = B.units.map((x) => x.hp);
  const evs = use(st, 'A', 0, 'judgment');
  assert.deepEqual(hits(evs).map((e) => [e.ti, e.dmg]), [[0, h.dmg]], 'кто не бил — не получает');
  assert.equal(B.units[0].hp, hp[0] - h.dmg);
  assert.equal(B.units[1].hp, hp[1]);
});

test('Бунтарка: «Кража» — минус сопернику и плюс себе (пусто — недополучит), «Заначка» — бесплатное Вдохновение', () => {
  let st = fight(['rebel', 'common'], { energy: 3 });
  st.energy.B = 2;
  let evs = use(st, 'A', 0, 'steal');
  assert.equal(st.energy.B, 1);
  assert.equal(st.energy.A, 3);
  assert.ok(evs.some((e) => e.t === 'drain' && e.d === 'B' && e.n === 1 && e.energy === 1) && evs.some((e) => e.t === 'inspire' && e.s === 'A' && e.energy === 3));
  // у соперника пусто — он недополучит в свой ход
  st = fight(['rebel', 'common'], { energy: 3 });
  assert.equal(st.energy.B, 0);
  use(st, 'A', 0, 'steal');
  assert.equal(st.debt.B, 1);
  end(st);
  assert.equal(st.energy.B, BATTLE.energyPerTurn + BATTLE.secondFirstBonus - 1);
  assert.equal(st.debt.B, 0);

  st = fight(['rebel', 'rare'], { energy: 2 });
  use(st, 'A', 0, 'stash');
  assert.equal(st.energy.A, 3);
  // выше потолка не копится
  st = fight(['rebel', 'rare'], { energy: BATTLE.maxEnergy });
  use(st, 'A', 0, 'stash');
  assert.equal(st.energy.A, BATTLE.maxEnergy);
});

test('Бунтарка: «Подстава» и «Раздор» — соперницы бьют своих, «Мишень» — по ней бьют сильнее два хода', () => {
  let st = fight(['rebel', 'common']);
  const B = st.sides.B;
  const strong = [1, 2].sort((x, y) => B.units[y].charm - B.units[x].charm)[0];
  let evs = use(st, 'A', 0, 'frame', 0);
  let h = hits(evs);
  assert.ok(h.length === 1 && h[0].ff && h[0].a === strong && h[0].ti === 0 && h[0].d === 'B', 'бьёт самая сильная соседка');

  st = fight(['rebel', 'mythic']);
  evs = use(st, 'A', 0, 'discord', 0);
  h = hits(evs);
  assert.ok(h.length === 2 && h.every((e) => e.ff) && h[0].a === 0 && h[1].ti === 0 && h[0].ti === h[1].a, 'ударили друг друга');
  // одна на подиуме — некому
  st = fight(['rebel', 'mythic']);
  for (const i of [1, 2]) { st.sides.B.units[i].alive = false; st.sides.B.units[i].hp = 0; st.sides.B.field[i] = null; }
  assert.match(applyAction(st, 'A', { type: 'ability', u: 0, k: 0, target: 0 }).error, /две соперницы/);

  // тот же удар по отмеченной — в mult раз сильнее (бросок кубика один и тот же: «Мишень» кубик не трогает)
  const blow = (mark) => {
    const s = fight(['rebel', 'rare'], { seed: 5 });
    if (mark) use(s, 'A', 0, 'mark', 0);
    return hits(act(s, 'A', { type: 'attack', u: 1, target: 0 }), 'attack')[0].dmg;
  };
  assert.ok(Math.abs(blow(true) - blow(false) * ABILITIES.mark.mult) <= 2);
  st = fight(['rebel', 'rare']);
  use(st, 'A', 0, 'mark', 0);
  const t = st.sides.B.units[0];
  assert.equal(t.mark, 2);
  end(st);
  assert.equal(t.mark, 1);
  end(st); end(st);
  assert.ok(!('mark' in t), 'два своих хода — и мишень снята');
});

test('Бунтарка: «Долой с подиума» уводит в запас, «Разоружение» срывает щит и усиления, «Скандал» и «Бунт» — Смущение', () => {
  let st = fight(['rebel', 'epic']);
  let B = st.sides.B, t = B.units[0];
  Object.assign(t, { shield: 120, taunt: true, regen: 2 });
  const r = B.reserve[0];
  let evs = use(st, 'A', 0, 'kick', 0);
  assert.equal(B.field[0], r);
  assert.ok(B.reserve.includes(0) && !B.reserve.includes(r));
  assert.ok(t.shield === 0 && !t.taunt && !('regen' in t), 'в запасе — без щита и состояний');
  assert.ok(evs.some((e) => e.t === 'swap' && e.s === 'B' && e.out === 0 && e.in === r && e.slot === 0 && e.kick));
  sane(st, 'kick');
  // запасных нет — некем заменить
  st = fight(['rebel', 'epic']);
  for (const i of st.sides.B.reserve) { st.sides.B.units[i].alive = false; st.sides.B.units[i].hp = 0; }
  st.sides.B.reserve = [];
  assert.match(applyAction(st, 'A', { type: 'ability', u: 0, k: 0, target: 0 }).error, /нет запасной/);

  st = fight(['rebel', 'epic']);
  t = st.sides.B.units[1];
  Object.assign(t, { shield: 500, taunt: true, tauntKeep: true, reflect: 2, guard: true, thorns: 1, dome: true, shieldHold: 1 });
  const hp = t.hp;
  evs = use(st, 'A', 0, 'disarm', 1);
  assert.ok(t.shield === 0 && !t.taunt && !t.tauntKeep && !('reflect' in t) && !('guard' in t) && !('thorns' in t) && !('dome' in t) && !('shieldHold' in t));
  assert.ok(evs.some((e) => e.t === 'guardbreak' && e.ti === 1));
  assert.ok(hits(evs).length === 1 && hits(evs)[0].abs === 0 && t.hp < hp && !hits(evs, 'reflect').length, 'удар прошёл, не вернулся');

  st = fight(['rebel', 'legendary']);
  B = st.sides.B;
  const strong = [1, 2].sort((x, y) => B.units[y].charm - B.units[x].charm)[0];
  evs = use(st, 'A', 0, 'scandal', 0);
  assert.deepEqual(evs.filter((e) => e.t === 'stun').map((e) => e.ti), [0, strong]);
  assert.ok(B.units[0].emb && B.units[strong].emb && !B.units[3 - strong].emb);

  st = fight(['rebel', 'mythic']);
  use(st, 'A', 0, 'riot');
  assert.ok(st.sides.B.field.every((i) => st.sides.B.units[i].emb));
  assert.ok(st.sides.B.reserve.every((i) => !st.sides.B.units[i].emb));
  assert.equal(st.energy.A, 5 - ABILITIES.riot.cost);
});

test('Бунтарка: «Похищение» — соперницы нет два её хода: не ходит, не бьётся, не меняется; последнюю не похитить', () => {
  const st = fight(['rebel', 'legendary']);
  const B = st.sides.B, t = B.units[0];
  t.taunt = true;
  const evs = use(st, 'A', 0, 'kidnap', 0);
  assert.ok(t.away === 2 && !t.taunt && evs.some((e) => e.t === 'away' && e.d === 'B' && e.ti === 0));
  assert.ok(!enemyTargets(st, 'A').includes(t));
  assert.match(applyAction(st, 'A', { type: 'attack', u: 1, target: 0 }).error, /нельзя/);
  end(st);
  assert.match(applyAction(st, 'B', { type: 'attack', u: 0, target: 0 }).error, /похитили/);
  assert.match(applyAction(st, 'B', { type: 'swap', u: 0, reserve: B.reserve[0] }).error, /не заменить/);
  end(st);
  assert.equal(t.away, 1);
  end(st); end(st);
  assert.ok(!('away' in t), 'вернулась');
  assert.ok(enemyTargets(st, 'A').includes(t));

  const one = fight(['rebel', 'legendary']);
  for (const i of [1, 2]) { one.sides.B.units[i].alive = false; one.sides.B.units[i].hp = 0; one.sides.B.field[i] = null; }
  assert.match(applyAction(one, 'A', { type: 'ability', u: 0, k: 1, target: 0 }).error, /Последнюю/);
});

test('«Очищение» работает и в Смущении: после «Бунта» Муза снимает его со всех, и остальные ходят в тот же ход', () => {
  const FOES2 = [['muse', 'common'], ['star', 'rare'], ['icon', 'rare'], ['rebel', 'rare'], ['star', 'common']];
  const st = fight(['rebel', 'mythic'], { foes: FOES2 });
  use(st, 'A', 0, 'riot');
  end(st);
  const B = st.sides.B, muse = B.units[0];
  assert.ok(B.field.every((i) => B.units[i].emb), 'все трое на подиуме в Смущении');
  // обычные действия в Смущении недоступны — ни Музе, ни остальным; её вторая способность («Регенерация») — тоже
  assert.match(applyAction(st, 'B', { type: 'attack', u: 0, target: 0 }).error, /Смущении/);
  assert.match(applyAction(st, 'B', { type: 'skill', u: 0, target: 1 }).error, /Смущении/);
  assert.match(applyAction(st, 'B', { type: 'ability', u: 0, k: 0, target: 1 }).error, /Смущении/);
  assert.match(applyAction(st, 'B', { type: 'attack', u: 1, target: 0 }).error, /Смущении/);
  const energy = st.energy.B;
  const evs = use(st, 'B', 0, 'cleanse');
  assert.ok(evs.some((e) => e.t === 'ability' && e.id === 'cleanse' && e.s === 'B'));
  assert.ok(B.field.every((i) => !B.units[i].emb), 'Смущение снято со всех');
  assert.equal(st.energy.B, energy - ABILITIES.cleanse.cost);
  assert.equal(muse.acted, true, 'своё действие Муза потратила на «Очищение»');
  assert.match(applyAction(st, 'B', { type: 'attack', u: 0, target: 0 }).error, /уже ходила/);
  for (const i of [1, 2]) assert.equal(hits(act(st, 'B', { type: 'attack', u: i, target: enemyTargets(st, 'B')[0].i }), 'attack').length, 1, `тянка ${i} ходит в тот же ход`);
  sane(st, 'очищение в Смущении');

  // сон и похищение останавливают и «Очищение»
  for (const [k, re] of [['sleep', /Смущении|спит/], ['away', /Смущении|похитили/]]) {
    const s2 = fight(['muse', 'common']);
    Object.assign(s2.sides.A.units[0], { emb: true, [k]: 1 });
    assert.match(applyAction(s2, 'A', { type: 'ability', u: 0, k: 1 }).error, re, k);
  }
  // на перезарядке или без Вдохновения — как обычно
  const s3 = fight(['muse', 'common'], { energy: 0 });
  s3.sides.A.units[0].emb = true;
  assert.match(applyAction(s3, 'A', { type: 'ability', u: 0, k: 1 }).error, /Не хватает Вдохновения/);
  assert.equal(ABILITIES.cleanse.evenEmb, true);
  assert.deepEqual(Object.keys(ABILITIES).filter((id) => ABILITIES[id].evenEmb), ['cleanse'], 'в Смущении работает только «Очищение»');
});

test('ИИ: все на подиуме в Смущении — Муза применяет «Очищение», и команда бьёт в тот же ход; без него ход пропущен', () => {
  const FOES2 = [['muse', 'common'], ['star', 'rare'], ['icon', 'rare'], ['rebel', 'rare'], ['star', 'common']];
  const turnOf = () => {
    const st = fight(['rebel', 'mythic'], { foes: FOES2 });
    use(st, 'A', 0, 'riot');
    end(st);
    aiTurn(st, 'B');
    return st.events.filter((e) => e.s === 'B');
  };
  const evs = turnOf();
  assert.ok(evs.some((e) => e.t === 'ability' && e.id === 'cleanse'), 'ИИ применил «Очищение»');
  assert.ok(evs.filter((e) => e.t === 'attack' || e.t === 'hit' || e.t === 'abhit').length >= 1, 'и ударил освобождёнными');
  // правило выключено — в Смущении никто не ходит
  ABILITIES.cleanse.evenEmb = false;
  try {
    const off = turnOf();
    assert.ok(!off.some((e) => e.t === 'ability' || e.t === 'attack' || e.t === 'hit' || e.t === 'abhit'), 'без правила ход пропущен');
  } finally { ABILITIES.cleanse.evenEmb = true; }
});

// ---------- чужие данные, старые бои, ИИ

test('запрос — чужое: цель и номер ячейки не из списка — отказ, а не сбой; в бою 2 на 2 чужой тянкой не сходить', () => {
  const st = fight(['star', 'common']);
  for (const bad of ['0', [0], 0.5, -1, 99, null, undefined, {}, '__proto__', 'constructor', NaN, true, 1e99])
    assert.equal(applyAction(st, 'A', { type: 'ability', u: 0, k: 0, target: bad }).ok, false, `цель ${String(bad)}`);
  for (const bad of ['__proto__', 'constructor', 'length', -1, 99, null, undefined, {}])
    assert.equal(applyAction(st, 'A', { type: 'ability', u: bad, k: 0, target: 0 }).ok, false, `тянка ${String(bad)}`);
  // ячейка: всё, что не 1, — вторая (k: 0)
  for (const k of ['1', [1], 2, -1, null, undefined, {}]) {
    const s = fight(['star', 'common']);
    assert.ok(applyAction(s, 'A', { type: 'ability', u: 0, k, target: 0 }).ok, String(k));
    assert.equal(s.events.find((e) => e.t === 'ability').id, 'double', String(k));
  }
  assert.equal(st.status, 'active');
  sane(st, 'чужие данные');
  // не та сторона, упавшая, из запаса
  assert.match(applyAction(st, 'B', { type: 'ability', u: 0, k: 0, target: 0 }).error, /ход соперника/);
  assert.match(applyAction(st, 'A', { type: 'ability', u: 3, k: 0, target: 0 }).error, /уже ходила/, 'из запаса не ходят');
  // нет способности в ячейке
  const lv30 = fight(['star', 'common'], { level: 30 });
  assert.match(applyAction(lv30, 'A', { type: 'ability', u: 0, k: 1, target: 0 }).error, /нет такой способности/);
  assert.match(applyAction(fight(['star', 'common'], { cells: 0 }), 'A', { type: 'ability', u: 0, k: 0, target: 0 }).error, /нет такой способности/);
  assert.match(applyAction(fight(['star', 'common'], { energy: 1 }), 'A', { type: 'ability', u: 0, k: 0, target: 0 }).error, /Не хватает Вдохновения/);

  // 2 на 2: способностью ходит только хозяин тянки и платит своим Вдохновением
  const trio = (list) => ({ name: 'p', team: squadOf(list), captain: null });
  const duo = createBattle({
    a: { name: 'a', players: [trio([['star', 'common'], ['icon', 'common'], ['muse', 'common']]), trio([['rebel', 'rare'], ['star', 'rare'], ['icon', 'rare']])] },
    b: { name: 'b', players: [trio([['star', 'rare'], ['icon', 'rare'], ['muse', 'rare']]), trio([['rebel', 'common'], ['star', 'common'], ['icon', 'common']])] },
    seed: 9, theme: null, duo: true, first: 'A', cells: 2,
  });
  duo.duo.en.A = [3, 3];
  duo.events.length = 0;
  const mine = duo.sides.A.units.find((x) => x.o === 0 && duo.sides.A.field.includes(x.i) && x.role === 'star');
  const mates = duo.sides.A.units.find((x) => x.o === 1 && duo.sides.A.field.includes(x.i));
  const foe = enemyTargets(duo, 'A')[0].i;
  assert.match(applyAction(duo, 'A', { type: 'ability', u: mates.i, k: 0, target: foe }, 0).error, /напарника/);
  assert.ok(applyAction(duo, 'A', { type: 'ability', u: mine.i, k: 0, target: foe }, 0).ok);
  assert.deepEqual(duo.duo.en.A, [3 - ABILITIES.double.cost, 3], 'платит тот, чья тянка');
  assert.equal(DUO.cards, 3);
});

test('бой, начатый до способностей (в состоянии нет ячеек): ходы и ИИ работают, способность — отказ', () => {
  const st = fight(['star', 'common']);
  for (const s of ['A', 'B']) for (const u of st.sides[s].units) { delete u.ab; delete u.acd; }
  delete st.cells;
  assert.match(applyAction(st, 'A', { type: 'ability', u: 0, k: 0, target: 0 }).error, /нет такой способности/);
  act(st, 'A', { type: 'attack', u: 0, target: 0 });
  act(st, 'A', { type: 'skill', u: 1, target: 0 });
  end(st);
  playOut(st, 'старый бой');
  for (const s of ['A', 'B']) for (const u of st.sides[s].units) assert.ok(!('ab' in u) && !('acd' in u));
});

test('ИИ со способностями: случайные команды доигрывают бой без сбоев и пользуются способностями', () => {
  let seed = 12345;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const team = () => {
    const ids = new Set();
    while (ids.size < 5) ids.add(POOL_ALL[rnd(POOL_ALL.length)].id);
    return [...ids].map((id) => ({ id, level: 50, stars: 5 }));
  };
  let used = 0;
  for (let k = 0; k < 14; k++) {
    const a = team(), b = team();
    const st = createBattle({ a: { name: 'A', team: a, captain: a[0].id }, b: { name: 'B', team: b, captain: b[0].id }, seed: 100 + k, theme: null, cells: 2 });
    for (let g = 0; st.status === 'active' && g < 120; g++) {
      aiTurn(st, st.active);
      used += st.events.filter((e) => e.t === 'ability').length;
      st.events.length = 0;
      sane(st, `бой ${k}, ход ${st.turn}`);
    }
    assert.equal(st.status, 'done');
  }
  assert.ok(used > 30, `способностей применено: ${used}`);
  // без навыков (автоход) ИИ способности не трогает
  const a = team(), b = team();
  const st = createBattle({ a: { name: 'A', team: a, captain: a[0].id }, b: { name: 'B', team: b, captain: b[0].id }, seed: 7, theme: null, cells: 2 });
  for (let g = 0; st.status === 'active' && g < 120; g++) aiTurn(st, st.active, { skills: false });
  assert.ok(!st.events.some((e) => e.t === 'ability' || e.t === 'skill'));
});

// ---------- сервер: острова, подбор, ростер

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = async (uid, name, body = {}, headers = {}) => {
    try {
      return await api.handle(name, { headers: { 'x-dev-user': String(uid), ...headers } }, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const edit = (id, fn) => tx(db, () => { const u = loadUser(db, id); fn(u); saveUser(db, u); });
  return { db, call, edit };
}
// игрок после обучения с командой по списку [роль, редкость] нужного уровня на нужных кубках
function give(u, list, level, trophies) {
  const ids = squadOf(list, level).map((t) => t.id);
  for (const id of ids) Object.assign(unlockCard(u, id), { lv: level, st: 5 });
  u.team = { ids, captain: ids[ids.length - 1] };
  u.trophies = trophies;
  u.stats.battles = 10;
  u.stats.island = ISLANDS.findLastIndex((x) => trophies >= x.from);
  u.tutorial = { ...(u.tutorial || {}), done: true, rewarded: true };
  recalcPower(u);
  return ids;
}
const ICONS = [['icon', 'epic'], ['icon', 'epic'], ['icon', 'epic'], ['star', 'common'], ['muse', 'common']];

test('арена: ячейки включаются по острову игрока — у него и у соперника; способность применяется запросом', async () => {
  const { call, edit } = setup();
  const rows = [[1, 0, 0], [2, ISLANDS[3].from - 1, 0], [3, ISLANDS[3].from, 1], [4, ISLANDS[6].from - 1, 1], [5, ISLANDS[6].from, 2]];
  for (const [uid, trophies, cells] of rows) {
    await call(uid, 'me');
    edit(uid, (u) => give(u, ICONS, 50, trophies));
    const b = (await call(uid, 'battle/start')).data;
    assert.equal(b.state.cells, cells, `кубков ${trophies}`);
    for (const x of b.state.sides.A.units) assert.equal(x.ab.length, cells, `свои, кубков ${trophies}`);
    for (const x of b.state.sides.B.units) assert.equal(x.ab.length, Math.min(cells, ABILITY.levels.filter((l) => x.level >= l).length), `соперник, кубков ${trophies}`);
    const me = b.state.sides.A;
    const i = me.field.find((j) => j !== null && me.units[j].alive && !me.units[j].emb && !me.units[j].sleep && !me.units[j].away && me.units[j].role === 'icon');
    assert.ok(i !== undefined && b.state.active === 'A');
    const r = await call(uid, 'battle/act', { battleId: b.id, action: { type: 'ability', u: i, k: 0 } });
    if (!cells) { assert.match(r.error, /нет такой способности/); continue; }
    assert.ok(r.ok, r.error);
    assert.ok(r.data.events.some((e) => e.t === 'ability' && e.id === 'wall' && e.s === 'A'));
    assert.ok(r.data.state.sides.A.units[i].shield > 0 && r.data.state.sides.A.units[i].acd[0] === ABILITIES.wall.cd);
  }
});

test('рейтинг подбора: открытые ячейки весят — только на островах, где они работают, и только у карт нужного уровня', () => {
  const { db, call, edit } = setup();
  const LEG = Array.from({ length: 5 }, () => ['star', 'legendary']);
  const [w1, w2] = ABILITY.rating.legendary;
  return (async () => {
    await call(1, 'me');
    edit(1, (u) => give(u, LEG, 50, ISLANDS[3].from - 1));
    const m0 = loadUser(db, 1).mpow, p0 = loadUser(db, 1).power;
    assert.ok(m0 > 0);
    const move = (to) => edit(1, (u) => { const was = u.trophies; u.trophies = to; trophiesMoved(u, was); });
    move(ISLANDS[3].from);
    const m1 = loadUser(db, 1).mpow;
    assert.ok(Math.abs(m1 - m0 * (1 + w1)) <= 1, `Сакура: ${m0} → ${m1}`);
    move(ISLANDS[6].from - 1);
    assert.equal(loadUser(db, 1).mpow, m1, 'до Небесного третья ячейка не считается');
    move(ISLANDS[6].from);
    const m2 = loadUser(db, 1).mpow;
    assert.ok(Math.abs(m2 - m0 * (1 + w1 + w2)) <= 1, `Небесный: ${m0} → ${m2}`);
    assert.equal(loadUser(db, 1).power, p0, 'показанная сила от способностей не зависит');
    move(ISLANDS[3].from - 1);
    assert.equal(loadUser(db, 1).mpow, m0, 'кубки упали ниже Сакуры — вес снят');
    // карты ниже 25-го уровня — веса нет и на Небесном
    edit(1, (u) => give(u, LEG, 24, ISLANDS[6].from));
    const u = loadUser(db, 1);
    assert.equal(cellsOf(u), 2);
    assert.ok(teamUnits(u).every((t) => !t.ab));
    assert.equal(u.mpow, matchRating(teamUnits(u).map(({ ab, ...t }) => t), u.team.captain));
    // соперник с другого острова в моём бою считается с моими ячейками
    edit(1, (x) => give(x, LEG, 50, ISLANDS[6].from));
    const top = loadUser(db, 1);
    assert.deepEqual(teamUnits(top, 1).map((t) => t.ab), [1, 1, 1, 1, 1]);
    assert.deepEqual(teamUnits(top, 0).map((t) => t.ab), [undefined, undefined, undefined, undefined, undefined]);
    assert.deepEqual(teamUnits(top).map((t) => t.ab), [2, 2, 2, 2, 2]);
  })();
});

test('бот под рейтинг: на островах со способностями его карты считаются с ячейками, рейтинг попадает в цель', () => {
  for (let target = 1500; target <= 3100; target += 53) {
    const bt = botTeamFor(6, target);
    const got = matchRating(bt.team, bt.captain);
    assert.ok(Math.abs(got / target - 1) < 0.03, `цель ${target}: вышло ${got}`);
    for (const t of bt.team) assert.equal(t.ab || 0, openCells(CARD[t.id], t.level, 2), `уровень ${t.level}`);
  }
  for (const t of botTeamFor(2, 1400).team) assert.ok(!t.ab, 'на Неоновом ячеек нет при любом уровне');
  for (const t of botTeamFor(4, 2600).team) assert.ok((t.ab || 0) <= 1, 'до Небесного — не больше одной');
});

test('режим разработки: dev/grant ставит кубки — остров и рейтинг подбора меняются вместе с ними', async () => {
  const { db, call, edit } = setup();
  await call(1, 'me');
  edit(1, (u) => give(u, ICONS, 50, 0));
  const m0 = loadUser(db, 1).mpow;
  assert.ok((await call(1, 'dev/grant', { trophies: ISLANDS[6].from })).ok);
  const u = loadUser(db, 1);
  assert.equal(u.trophies, ISLANDS[6].from);
  assert.equal(u.stats.island, 6);
  assert.ok(u.mpow > m0, 'ячейки заработали — рейтинг подбора вырос');
  assert.equal((await call(1, 'me')).me.island.index, 6);
  for (const bad of ['x', -5, null, {}]) { await call(1, 'dev/grant', { trophies: bad }); assert.equal(loadUser(db, 1).trophies, 0, String(bad)); }
});

test('ростер: способности — с каких уровней и островов, у какой роли и редкости какие; английскому игроку — по-английски', async () => {
  const { call } = setup();
  const r = (await call(1, 'roster')).data.abilities;
  assert.deepEqual(r.levels, [25, 50]);
  assert.deepEqual(r.islands, [3, 6]);
  assert.deepEqual(r.of.muse.epic, ['poison', 'plague']);
  assert.equal(r.list.poison.name, 'Отравление');
  assert.ok(r.list.poison.cost === 1 && r.list.poison.cd === 2 && r.list.poison.target === 'enemy' && r.list.revive.once === true);
  assert.deepEqual(r.from, ['с Сакуры', 'с Небесного']);
  const en = (await call(1, 'roster', {}, { 'x-lang': 'en' })).data.abilities;
  assert.ok(en, 'ростер отдаётся и английскому игроку');
});

test('Испытание и живой бой с другом: ячейки — по острову игрока; у друзей — по меньшему из двух островов', async () => {
  const { call, edit } = setup();
  await call(1, 'me');
  // команда — под правило босса дня: в дни «Только Элегантные» / «Только Дерзкие» иконы не годятся, и тест падал по дате
  // (22–23.11.2026); ячейки открыты у любой карты 50-го уровня
  const rule = (await call(1, 'trials')).data.queen.rule;
  edit(1, (u) => {
    give(u, ICONS, 50, ISLANDS[6].from);
    if (u.team.ids.every((id) => fitsRule(rule, id))) return;
    const ids = POOL_ALL.filter((c) => fitsRule(rule, c.id)).slice(0, 5).map((c) => c.id);
    for (const id of ids) Object.assign(unlockCard(u, id), { lv: 50, st: 5 });
    u.team = { ids, captain: ids[4] };
    recalcPower(u);
  });
  const t = await call(1, 'trials/start', { step: 1 });
  assert.ok(t.ok, t.error);
  assert.equal(t.data.state.cells, 2);
  assert.ok(t.data.state.sides.A.units.every((x) => x.ab.length === 2));
  assert.deepEqual(t.data.state.sides.B.units.map((x) => x.ab), [[]], 'у босса способностей нет');
  assert.ok(TRIALS.island <= 6);

  await call(21, 'me');
  const nick = (await call(22, 'me')).me.nick;
  await call(21, 'friends/add', { query: nick });
  assert.ok((await call(22, 'friends/accept', { id: 21 })).ok);
  edit(21, (u) => give(u, ICONS, 50, ISLANDS[6].from));
  edit(22, (u) => give(u, ICONS, 50, ISLANDS[3].from));
  assert.ok((await call(21, 'duel/invite', { id: 22 })).ok);
  const acc = await call(22, 'duel/accept', { from: 21 });
  assert.ok(acc.ok, acc.error);
  assert.equal(acc.data.state.cells, 1);
  for (const s of ['A', 'B']) assert.ok(acc.data.state.sides[s].units.every((x) => x.ab.length === 1));
});
