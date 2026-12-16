// Движок пошагового боя. Чистая логика без базы и сети: всё состояние в одном объекте,
// случайность — свой генератор внутри состояния (бой можно воспроизвести по зерну).

import { BATTLE, SKILLS, STYLES, AURAS, DUO, ABILITIES, ABYSS, NEWYEAR } from '../config.js';
import { unitCard, stats, itemBonus } from '../cards.js';
import { abilitiesFor, abilityCost, clearStatus, useAbility } from './abilities.js';

export const SIDES = ['A', 'B'];
export const other = (s) => (s === 'A' ? 'B' : 'A');

export function rand(st) {
  let t = (st.rng = (st.rng + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// team: [{ id, level, stars, alt }] в порядке слотов: первые 3 — подиум, 2 — запас. stars 6–10 — красно-чёрные
// (Преображение), alt — на карте второй арт (клиент показывает его и у соперницы), it — надетые вещи { вид: качество }
// (есть не у всех; в бойце остаются — клиент показывает их метками). Босс Испытания — тоже «карта»
// (unitCard: тянка или босс из BOSS).
export function buildUnits(team, captainId, theme, cells = 2) {
  const cards = team.map((t) => unitCard(t.id));
  const verseCount = {};
  for (const c of cards) verseCount[c.verse] = (verseCount[c.verse] || 0) + 1;
  const cap = unitCard(captainId);
  const aura = cap && AURAS[cap.rarity];
  // способность капитана новогодней Основательницы (14.12.2026, config.js NEWYEAR.captain): флаг ny у её записи в команде
  // ставит user.js unitOf, пока идёт ивент. Вся команда — +pct ко всем характеристикам сверх ауры и frost — доля входящего урона
  // меньше (foeMult ниже)
  const frost = team.find((t) => t.id === captainId)?.ny ? NEWYEAR.captain : null;
  return team.map((t, i) => {
    const c = unitCard(t.id);
    const s = stats(c, t.level, t.stars);
    const m = { charm: 1, style: 1, charisma: 1, grace: 1 };
    const vc = verseCount[c.verse];
    const union = vc >= 5 ? BATTLE.union5 : vc >= 3 ? BATTLE.union3 : 0;
    for (const k in m) m[k] += union;
    if (aura && (aura.scope === 'team' || c.style === cap.style)) {
      if (aura.stat === 'all') for (const k in m) m[k] += aura.pct;
      else m[aura.stat] += aura.pct;
    }
    if (frost) for (const k in m) m[k] += frost.pct;
    if (theme && c.style === theme.style) m.charm += BATTLE.themeBonus;
    // вещи карты (t.it — user.js unitOf, docs/gildii.md §7): прибавка к своей характеристике, складывается с остальными;
    // туфли — прибавка к шансу «Ослепительно» (u.crit, см. critChance)
    const gear = t.it ? itemBonus(t.it) : null;
    if (gear) for (const k in m) m[k] += gear[k] || 0;
    const maxHp = Math.round(s.charisma * m.charisma);
    return {
      i, id: c.id, name: c.name, rarity: c.rarity, style: c.style, role: c.role, verse: c.verse,
      level: t.level, stars: t.stars, alt: t.alt ? 1 : 0, ...(t.skin ? { skin: t.skin } : {}), ...(t.it ? { it: t.it } : {}), ...(gear?.crit ? { crit: gear.crit } : {}), beauty: s.beauty, captain: c.id === captainId,
      charm: Math.round(s.charm * m.charm), sty: Math.round(s.style * m.style),
      grace: Math.round(s.grace * m.grace), maxHp, hp: maxHp,
      shield: 0, cd: 0, emb: false, taunt: false, acted: false, alive: true,
      // способности второй и третьей ячеек (abilities.js) и их перезарядка; состояния появляются в бойце по ходу боя
      ab: abilitiesFor(c, t.level, cells), acd: [0, 0],
      ...(frost ? { frost: frost.cut } : {}),
    };
  });
}

// first: 'A' | 'B' — кто ходит первым (для обучения); иначе — по Грации.
// trial — Испытание (game/trials.js): { queen: номер босса в команде B, hp: множитель его Харизмы,
// dmg: множитель его Шарма, move: фирменный приём по расписанию, rule: правило боя, verse и verseBonus — тянки
// его верса бьют его сильнее }. Босс («queen» — так звались первые боссы) — одна карта без свиты, в центре подиума:
// действует, пока хватает его Вдохновения (несколько раз за ход), навык роли — со своей перезарядкой. Победа — когда
// у него кончилась Харизма, жюри нет: не успела за 16 ходов — поражение.
// rule — правило дружеского боя в гильдии (game/guild-duel.js), действует на обе стороны: { kind: 'energy' } — +1
// Вдохновение каждый ход, { kind: 'crit', bonus } — «Ослепительно» чаще (остальные правила ограничивают только состав).
// duo — бой 2 на 2 (config.js DUO, docs/gildii.md §6): у стороны два игрока, a и b — { name, players: [{ name, team,
// captain }, …] }; у каждого DUO.cards карт: первые DUO.field — на подиуме, остальные — в запасе. Карта помнит, чья
// она (u.o — место игрока, 0 или 1). Вдохновение у каждого своё — st.duo.en[сторона][место]; st.energy[сторона] —
// их сумма. Напарники ходят в общий ход стороны: ход кончается, когда оба нажали «Готово» (st.duo.ready). out —
// игрок вышел из боя: за него ходит ИИ (game/duel.js).
function duoSide(x, theme, cells) {
  const units = [], field = [], reserve = [];
  x.players.forEach((pl, o) => {
    buildUnits(pl.team, pl.captain, theme, cells).forEach((u, k) => {
      u.i = units.length;
      u.o = o;
      units.push(u);
      (k < DUO.field ? field : reserve).push(u.i);
    });
  });
  return { name: x.name, names: x.players.map((pl) => pl.name), units, field, reserve };
}
// Вдохновение, которым платит карта игрока с места o: в бою 2 на 2 — его собственное
export const energyOf = (st, side, o = 0) => (st.duo ? st.duo.en[side][o] : st.energy[side]);
function setEnergy(st, side, o, v) {
  if (st.duo) { st.duo.en[side][o] = v; st.energy[side] = st.duo.en[side][0] + st.duo.en[side][1]; } else st.energy[side] = v;
}
const maxEnergyOf = (st) => (st.duo ? DUO.maxEnergy : BATTLE.maxEnergy);

// cells — сколько ячеек способностей работает в этом бою (0, 1 или 2 сверх навыка роли): по острову нападающего
// (config.js abilityCells); не задано — все, что открыты по уровню карты (расчёты и дружеские бои на максимальном уровне).
// cellsB — ячейки стороны B, если не такие, как у A (отряд Бездны — по этажу).
// abyss — бой «Бездны» (game/abyss.js): { cb: [кокблоки], seal: печать этажа (как rule Испытания), bond: верс «Уз верса»,
// cut: их сила на этаже (bondCut; без неё — ABYSS.cb.bond.cut),
// moon: верс Луны недели } — см. ABYSS в config.js и abyssTurn ниже. 16 ходов вышли — поражение, как в Испытании.
export function createBattle({ a, b, seed, theme, first, trial, rule, duo, cells = 2, cellsB, abyss }) {
  const st = {
    rng: seed | 0, turn: 0, active: null, energy: { A: 0, B: 0 }, theme: theme || null,
    sides: duo ? { A: duoSide(a, theme, cells), B: duoSide(b, theme, cells) } : {
      A: { name: a.name, units: buildUnits(a.team, a.captain, theme, cells), field: [0, 1, 2], reserve: [3, 4] },
      B: { name: b.name, units: buildUnits(b.team, b.captain, theme, trial ? 0 : cellsB ?? cells), field: [0, 1, 2], reserve: [3, 4] },
    },
    status: 'active', winner: null, reason: null, events: [], first: null,
  };
  if (rule) st.rule = rule;
  st.cells = cells; // клиент показывает, какие ячейки работают в этом бою
  if (duo) st.duo = { en: { A: [0, 0], B: [0, 0] }, ready: { A: [false, false], B: [false, false] }, out: { A: [false, false], B: [false, false] } };
  if (trial) {
    const B = st.sides.B;
    if (B.units.length === 1) { B.field = [null, 0, null]; B.reserve = []; } // одна карта — в центре подиума
    else B.reserve = B.reserve.filter((i) => i < B.units.length); // злодей Бездны со стражами — меньше пяти карт
    const q = B.units[trial.queen];
    q.queen = true;
    q.baseHp = q.maxHp; // щит её навыка Иконы — от обычной Харизмы, а не от умноженной
    q.maxHp = Math.round(q.maxHp * trial.hp);
    q.hp = q.maxHp;
    q.charm = Math.round(q.charm * (trial.dmg ?? 1));
    st.trial = { queen: trial.queen, move: trial.move, rule: trial.rule, qTurns: 0, hpMult: trial.hp,
      verse: trial.verse || null, verseBonus: trial.verseBonus || 0, uses: 0, byStyle: {} };
  }
  if (abyss) abyssSetup(st, abyss);
  const g = (s) => st.sides[s].field.reduce((sum, i) => sum + (i === null ? 0 : st.sides[s].units[i].grace), 0);
  const ga = g('A'), gb = g('B');
  st.first = first === 'A' || first === 'B' ? first : ga > gb ? 'A' : gb > ga ? 'B' : rand(st) < 0.5 ? 'A' : 'B';
  startTurn(st, st.first);
  return st;
}

export const aliveUnits = (st, s) => st.sides[s].units.filter((u) => u.alive);
export const fieldUnits = (st, s) => st.sides[s].field.filter((i) => i !== null).map((i) => st.sides[s].units[i]).filter((u) => u.alive);

function startTurn(st, side) {
  st.turn += 1;
  st.active = side;
  const S = st.sides[side];
  for (const idx of S.reserve) {
    const u = S.units[idx];
    if (u.alive && u.hp < u.maxHp) {
      const amt = Math.min(u.maxHp - u.hp, Math.round(u.maxHp * BATTLE.reserveHeal));
      u.hp += amt;
      st.events.push({ t: 'rest', s: side, u: idx, amt, hp: u.hp });
    }
  }
  // Бездна: щит тянки игрока держится, пока его не пробьют (ABYSS.run.shieldCap — потолок; 05.12.2026)
  const keep = !!st.abyss && side === 'A';
  for (const u of S.units) {
    u.acted = false;
    if (u.shieldHold > 0) u.shieldHold -= 1; // «Купол» может держаться дольше хода
    else if (!(keep && u.shield > 0)) { u.shield = 0; if (u.dome) delete u.dome; }
    u.taunt = false;
    if (u.cd > 0) u.cd -= 1;
    // способности: перезарядка и то, что держится до своего следующего хода
    if (u.acd) { if (u.acd[0] > 0) u.acd[0] -= 1; if (u.acd[1] > 0) u.acd[1] -= 1; }
    if (u.last) u.last = null;
    if (u.reflect) delete u.reflect;
    if (u.mirror) delete u.mirror; // доля возврата у Зеркального доспеха Бездны — живёт вместе с reflect
    if (u.guard) delete u.guard;
    if (u.thorns > 0 && --u.thorns === 0) delete u.thorns;
    if (u.ovation > 0 && --u.ovation === 0) { delete u.ovation; delete u.ovationLeft; }
  }
  // «Кража»: у кого было пусто — недополучает в этот ход
  const debt = st.debt?.[side] || 0;
  if (debt) st.debt[side] = 0;
  const base = (st.turn === 1 ? BATTLE.firstTurnEnergy
    : st.turn === 2 ? BATTLE.energyPerTurn + BATTLE.secondFirstBonus
    : BATTLE.energyPerTurn) - (st.duo ? 0 : debt);
  // второе дыхание — команде, у которой мало кто остался; королеве Испытания (она одна) — нет
  const sw = !(st.trial && side === 'B') && aliveUnits(st, side).length <= BATTLE.secondWindAlive ? 1 : 0;
  // правило «+1 Вдохновение каждый ход»: в Испытании, в Бездне и в дружеском бою гильдии с таким правилом; Дар Бездны «Порыв» —
  // +1 в первый ход игрока (st.abyss.spark)
  const spark = side === 'A' && st.abyss?.spark ? st.abyss.spark : 0;
  if (spark) delete st.abyss.spark;
  const plus = (sealOf(st)?.kind === 'energy' || st.rule?.kind === 'energy' ? 1 : 0) + spark;
  if (st.duo) {
    // 2 на 2: каждому игроку — своё Вдохновение; у кого не осталось тянок — тот «готов» сразу
    const gain = st.turn === 1 ? DUO.firstTurnEnergy : DUO.energyPerTurn + (st.turn === 2 ? DUO.secondFirstBonus : 0);
    for (const o of [0, 1]) {
      const has = S.units.some((u) => u.o === o && u.alive);
      setEnergy(st, side, o, has ? Math.max(0, Math.min(DUO.maxEnergy + sw, st.duo.en[side][o] + gain + sw + plus - (o === 0 ? debt : 0))) : 0);
      st.duo.ready[side][o] = !has;
    }
    st.events.push({ t: 'turn', s: side, n: st.turn, energy: st.energy[side], en: [...st.duo.en[side]], secondWind: !!sw });
  } else {
    st.energy[side] = Math.max(0, Math.min(BATTLE.maxEnergy + sw, st.energy[side] + base + sw + plus));
    st.events.push({ t: 'turn', s: side, n: st.turn, energy: st.energy[side], secondWind: !!sw });
  }
  turnEffects(st, side);
  if (st.status !== 'active') return;
  // Поддержка Музы (SKILLS.muse.aura): пока она на подиуме, в начале хода своей стороны союзницы на подиуме
  // восстанавливают aura от своей Харизмы
  if (SKILLS.muse.aura) {
    const field = S.field.filter((i) => i !== null).map((i) => S.units[i]).filter((x) => x.alive);
    const muses = field.filter((x) => x.role === 'muse').length;
    if (muses) for (const x of field) {
      const amt = Math.min(x.maxHp - x.hp, Math.round(x.maxHp * SKILLS.muse.aura * muses * healK(st, side)));
      if (amt > 0) { x.hp += amt; st.events.push({ t: 'rest', s: side, u: x.i, amt, hp: x.hp, muse: true }); }
    }
  }
  if (st.abyss && side === 'B') abyssTurn(st); // до приёма злодея: его Смущение ещё не снято
  if (st.trial && side === 'B') queenMove(st);
}

// Правило боя против игрока: у Испытания — правило дня, в Бездне — печать этажа (у злодея Бездны она же в st.trial)
export const sealOf = (st) => st.trial?.rule || st.abyss?.seal || null;

// Бездна, «Стражи» (05.12.2026, разбор тестера: «Айзен — Икона, пока действует провокация, стражей не выбить»): первая фаза —
// пока стоит хоть один страж и нет Ярости — злодей только бьёт: без навыка роли, способностей и своего приёма. Стражей выбили
// или началась Ярость — вторая фаза, у злодея всё. Стражи только бьют всегда
export const guardPhase = (st) => {
  const Y = st.abyss;
  return !!(Y && Y.boss && Y.cb.includes('guards') && !(Y.rage > 0) && st.sides.B.units.some((u) => u.sentry && u.alive));
};
export const plainOnly = (st, side, u) => side === 'B' && !!st.abyss && !!u && (!!u.sentry || (!!u.queen && guardPhase(st)));
// Бездна: лечение тянок игрока сильнее (ABYSS.run.heal) и щит — не больше доли её Харизмы (ABYSS.run.shieldCap)
const healK = (st, side) => (st.abyss && side === 'A' ? ABYSS.run?.heal ?? 1 : 1);
const shieldCap = (st, x) => (st.abyss && st.sides.A.units[x.i] === x && ABYSS.run?.shieldCap ? Math.round(x.maxHp * ABYSS.run.shieldCap) : Infinity);

// Приём королевы — в начале её хода, раз в move.every её ходов.
// Смущение у королевы — не пропуск всего хода (она одна, и Бунтарки держали бы её без действий): она теряет одно
// действие (−1 Вдохновение), а если в этот ход её приём — он сорван.
const STYLE_CYCLE = { bold: 'elegant', elegant: 'cute', cute: 'bold' };
function queenMove(st) {
  const T = st.trial, q = st.sides.B.units[T.queen];
  if (!q.alive) return;
  // Бездна, «Стражи»: пока стоят стражи и нет Ярости, приёма нет и отсчёт до него не идёт — он начинается во второй фазе
  const calm = guardPhase(st);
  if (!calm) T.qTurns += 1;
  const due = !calm && T.qTurns % T.move.every === 0;
  const ev = { t: 'queen', kind: T.move.kind, s: 'B', a: q.i, name: T.move.name };
  if (q.emb) {
    q.emb = false;
    const was = st.energy.B;
    st.energy.B = Math.max(0, was - 1);
    st.events.push({ ...ev, skipped: true, due, took: was - st.energy.B, energy: st.energy.B });
    return;
  }
  if (!due) return;
  const A = st.sides.A;
  switch (T.move.kind) {
    case 'heal': { // лечит себя
      const amt = Math.min(q.maxHp - q.hp, Math.round(q.maxHp * T.move.pct));
      q.hp += amt;
      st.events.push({ ...ev, amt, hp: q.hp });
      break;
    }
    case 'surge': { // +Вдохновение в этот ход — бьёт чаще
      const was = st.energy.B;
      st.energy.B = Math.min(BATTLE.maxEnergy + T.move.n, was + T.move.n);
      st.events.push({ ...ev, add: st.energy.B - was, energy: st.energy.B });
      break;
    }
    case 'crows': { // Смущение случайной тянке игрока на подиуме: пропустит своё следующее действие
      const list = fieldUnits(st, 'A').filter((u) => !u.emb);
      if (!list.length) { st.events.push({ ...ev, skipped: true }); break; }
      const t = list[Math.floor(rand(st) * list.length)];
      t.emb = true;
      st.events.push({ ...ev, d: 'A', ti: t.i });
      break;
    }
    case 'drain': { // забирает 1 Вдохновение игрока
      const was = st.energy.A;
      st.energy.A = Math.max(0, was - 1);
      st.events.push({ ...ev, took: was - st.energy.A, energy: st.energy.A });
      break;
    }
    case 'armor': // меняет стиль по кругу: Дерзкая → Элегантная → Милая
      q.style = STYLE_CYCLE[q.style] || 'bold';
      st.events.push({ ...ev, style: q.style });
      break;
    case 'aoe': case 'cleave': { // бьёт весь подиум игрока или двоих на нём
      let targets = fieldUnits(st, 'A');
      if (T.move.kind === 'cleave') {
        while (targets.length > 2) targets.splice(Math.floor(rand(st) * targets.length), 1);
      }
      st.events.push({ ...ev, d: 'A', targets: targets.map((u) => u.i) });
      for (const t of targets) if (t.alive && st.status === 'active') hit(st, 'B', q, t, T.move.pct, 0, 'qhit');
      break;
    }
    // ---- боссы-злодеи (09.11.2026): у каждого свой приём
    case 'cage': { // Дофламинго, «Птичья клетка»: весь подиум, каждый следующий раз на grow сильнее
      const targets = fieldUnits(st, 'A');
      const pct = T.move.pct + T.move.grow * T.uses;
      T.uses += 1;
      st.events.push({ ...ev, d: 'A', targets: targets.map((u) => u.i), lvl: T.uses });
      for (const t of targets) if (t.alive && st.status === 'active') hit(st, 'B', q, t, pct, 0, 'qhit');
      break;
    }
    case 'tsukuyomi': { // Итачи, «Цукуёми»: Смущение тянке с самым большим Шармом на подиуме
      const list = fieldUnits(st, 'A').filter((u) => !u.emb);
      if (!list.length) { st.events.push({ ...ev, skipped: true }); break; }
      const t = list.reduce((x, y) => (y.charm > x.charm ? y : x));
      t.emb = true;
      st.events.push({ ...ev, d: 'A', ti: t.i });
      break;
    }
    case 'mirage': // Айзен, «Кёка Суйгецу»: следующий удар по нему уходит в морок (hit)
      q.mirage = true;
      st.events.push({ ...ev });
      break;
    case 'shrine': { // Сукуна, «Гробница зла»: весь подиум — доля Харизмы каждой, без стиля и крита; щит держит
      const targets = fieldUnits(st, 'A');
      st.events.push({ ...ev, d: 'A', targets: targets.map((u) => u.i) });
      for (const t of targets) if (t.alive && st.status === 'active') pctHit(st, q, t, T.move.pct);
      break;
    }
    case 'regen': { // Музан, «Регенерация»: лечит себя; раненый сильнее половины — вдвое больше. Цел — приёма нет
      const amt = Math.min(q.maxHp - q.hp, Math.round(q.maxHp * (q.hp < q.maxHp / 2 ? T.move.low : T.move.pct)));
      if (amt <= 0) break;
      q.hp += amt;
      st.events.push({ ...ev, amt, hp: q.hp, low: q.hp - amt < q.maxHp / 2 });
      break;
    }
    case 'rumbling': { // Эрен, «Гул земли»: подиум и запас; по запасу — на reserve силы и не до конца (Харизма ≥ 1)
      const field = fieldUnits(st, 'A');
      const bench = A.reserve.map((i) => A.units[i]).filter((u) => u.alive);
      st.events.push({ ...ev, d: 'A', targets: field.map((u) => u.i), bench: bench.map((u) => u.i) });
      for (const t of field) if (t.alive && st.status === 'active') hit(st, 'B', q, t, T.move.pct, 0, 'qhit');
      for (const t of bench) if (t.alive && st.status === 'active') hit(st, 'B', q, t, T.move.pct * T.move.reserve, 0, 'qhit', 1);
      break;
    }
    case 'gun': { // Аки, «Пистолет»: shots выстрелов по тянкам на подиуме; провокация собирает их на себя
      const qe = { ...ev, d: 'A', shots: [] };
      st.events.push(qe);
      for (let k = 0; k < T.move.shots && st.status === 'active'; k++) {
        const list = enemyTargets(st, 'B');
        if (!list.length) break;
        const t = list[Math.floor(rand(st) * list.length)];
        qe.shots.push(t.i);
        hit(st, 'B', q, t, T.move.pct, 0, 'qhit');
      }
      break;
    }
    case 'adapt': { // Гароу, «Адаптация»: стиль, которым его били с прошлого раза, бьёт на cut слабее (rollDamage)
      const by = T.byStyle || {};
      let style = Object.keys(by).sort((x, y) => by[y] - by[x])[0];
      if (!style) { // ещё не били — привыкает к стилю, которого больше всего на твоём подиуме
        const cnt = {};
        for (const u of fieldUnits(st, 'A')) cnt[u.style] = (cnt[u.style] || 0) + 1;
        style = Object.keys(cnt).sort((x, y) => cnt[y] - cnt[x])[0];
      }
      if (!style) { st.events.push({ ...ev, skipped: true }); break; }
      q.resist = style;
      T.byStyle = {};
      st.events.push({ ...ev, style });
      break;
    }
    case 'death': { // Зереф, «Чёрная магия»: добивает тянку меньше exec Харизмы, иначе бьёт самую слабую
      const field = fieldUnits(st, 'A').sort((x, y) => x.hp - y.hp);
      if (!field.length) { st.events.push({ ...ev, skipped: true }); break; }
      const low = field.find((u) => u.hp <= u.maxHp * T.move.exec);
      const t = low || field[0];
      st.events.push({ ...ev, d: 'A', ti: t.i, exec: !!low });
      if (low) { // смерть щитом не держится
        const dmg = t.hp;
        t.hp = 0;
        t.shield = 0;
        st.events.push({ t: 'qhit', s: 'B', a: q.i, d: 'A', ti: t.i, dmg, abs: 0, crit: false, adv: 0, hp: 0, exec: true });
        knockOut(st, 'A', t);
      } else hit(st, 'B', q, t, T.move.pct, 0, 'qhit');
      break;
    }
    case 'riptide': { // Тарталья, «Отлив»: метит ту, что сильнее всех била его с прошлой метки (никто — с самым большим Шармом)
      const by = T.byUnit || {};
      T.byUnit = {};
      const list = fieldUnits(st, 'A').filter((u) => !u.away && !u.thrall);
      if (!list.length) { st.events.push({ ...ev, skipped: true }); break; }
      const sc = (u) => by[u.i] || 0;
      const t = list.reduce((x, y) => (sc(y) > sc(x) || (sc(y) === sc(x) && y.charm > x.charm) ? y : x));
      for (const u of A.units) delete u.riptide; // метка одна: новая снимает прежнюю
      t.riptide = 1;
      st.events.push({ ...ev, d: 'A', ti: t.i, by: sc(t) });
      break;
    }
  }
}
// «Отлив» (Тарталья): удар босса по помеченной задевает остальных на подиуме (to — кто стоял там в миг удара) на splash
// силы удара; вторичный удар (fx): без стиля, крита и ответов, щит держит. rip в событии — по кому был удар
function ripSplash(st, q, def, dmg, to) {
  const k = st.trial.move.splash || 0;
  for (const x of to) {
    if (st.status !== 'active') return;
    if (x.alive && !x.away && !x.thrall && st.sides.A.field.includes(x.i)) damage(st, 'B', q, x, Math.max(1, Math.round(dmg * k)), 'qhit', 0, { fx: true, rip: def.i });
  }
}

// ---- Бездна (game/abyss.js, ABYSS в config.js): кокблоки — приёмы главаря зала (в отряде — капитан, у злодея — он сам).
// В начале каждого хода стороны B (abyssTurn): по расписанию (at, every — ходы главаря, с первого хода его стороны) Клеймо,
// Похищение навыков, Барьер, Чары, Чума, Казнь, Зеркальный доспех (с 06.12.2026 — тоже по расписанию, было каждый ход);
// Заряд копит every − 1 ход и бьёт на следующий; Стражи — отсчёт ходов игрока (st.abyss.a — сколько его ходов закончилось) и Ярость злодея. Смущение главаря
// приёмы не срывает (хозяин игры, 03.12.2026: «ставишь 3 смущения и пох»). Главарь упал или ушёл в запас — его приёмов
// больше нет (доспех отряда и «Узы верса» — у всех соперниц, они остаются). Постоянные: «Узы верса» (u.bond, u.bondCut) и
// Луна недели (u.moon у тянок игрока) — в foeMult; Клеймо (u.brand) — в critChance, снимает его лечение (cleanse);
// барьер (u.barrier) — отдельный щит главаря, первым в damage: в него идёт любой урон, и пробивной, и яд, обойти нельзя
// («барьер нельзя скипнуть ни просто скипом ни другими абилками»); разбит — главарь в Смущении на свой ход (popBarrier).
// Чары (u.thrall у тянки игрока — сколько ходов главаря ещё): не ходит у игрока, не уходит в запас, соперницы её не бьют
// (enemyTargets, present в abilities.js); в ход главаря бьёт самую раненую из своих (thrallStrike). Жажда (u.thirst) —
// в damage: бьющая сторона B лечится долей снятой Харизмы, под ядом — нет.
function abyssSetup(st, abyss) {
  const C = ABYSS.cb, cb = (abyss.cb || []).filter((k) => C[k]);
  const B = st.sides.B;
  const boss = B.units.find((u) => u.queen) || null;
  const lead = boss || B.units.find((u) => u.captain) || B.units[0];
  st.abyss = { cb, seal: abyss.seal || null, n: 0, a: 0, lead: lead ? lead.i : null, boss: !!boss, bond: abyss.bond || null,
    moon: abyss.moon || null, theft: abyss.theft || 2, thrallK: abyss.thrall || 1 };
  if (cb.includes('charge')) st.abyss.charge = 0;
  if (cb.includes('guards') && boss) {
    st.abyss.gFrom = 0;
    st.abyss.rage = 0;
    // стражи только бьют (plainOnly) — зато Харизмы у них больше: × guards.hp этажа (05.12.2026, разбор тестера, пункт 1)
    const k = abyss.guardHp > 0 ? abyss.guardHp : 1;
    for (const u of B.units) {
      if (u === boss) continue;
      u.sentry = 1;
      if (k !== 1) { u.maxHp = Math.round(u.maxHp * k); u.hp = u.maxHp; }
    }
  }
  if (cb.includes('bond') && abyss.bond) for (const u of B.units) { u.bond = abyss.bond; u.bondCut = abyss.cut ?? C.bond.cut; }
  if (cb.includes('thirst')) for (const u of B.units) if (!boss || u === boss) u.thirst = C.thirst.pct; // у злодея — он сам
  if (abyss.moon) for (const u of st.sides.A.units) if (u.verse === abyss.moon) u.moon = ABYSS.moon;
  if (abyss.carry) carryIn(st, abyss.carry);
  if (abyss.gifts) giftsIn(st, abyss.gifts);
}
// Забег по этажу (game/abyss.js): Харизма тянок игрока с прошлых залов — доля от полной по порядку команды, 0 — пала там.
// Павшая не встаёт на подиум и не в запасе (как выбитая в бою; gone — пала до этого боя: звезда «без потерь» её не считает);
// места на подиуме — прежние, пустые занимают тянки из запаса по порядку, не хватает — место пустое
function carryIn(st, carry) {
  const A = st.sides.A;
  for (const u of A.units) {
    const f = carry[u.i] ?? 1;
    if (f > 0) u.hp = Math.max(1, Math.min(u.maxHp, Math.round(u.maxHp * f)));
    else Object.assign(u, { alive: false, hp: 0, gone: true });
  }
  const up = (i) => i !== null && i !== undefined && A.units[i]?.alive;
  const bench = A.reserve.filter(up);
  A.field = A.field.map((i) => (up(i) ? i : bench.length ? bench.shift() : null));
  A.reserve = bench;
}
// Дары Бездны, взятые в забеге (ABYSS.run.gifts): Шарм, «Ослепительно», щит в начале боя, +Вдохновение в первый ход
function giftsIn(st, gifts) {
  const G = ABYSS.run?.gifts || {};
  for (const id of gifts) {
    const g = G[id];
    if (!g) continue;
    for (const u of st.sides.A.units) {
      if (!u.alive) continue;
      if (g.charm) u.charm = Math.round(u.charm * (1 + g.charm));
      if (g.crit) u.crit = (u.crit || 0) + g.crit;
      if (g.shield) u.shield = Math.min(shieldCap(st, u), (u.shield || 0) + Math.round(u.maxHp * g.shield));
    }
    if (g.energy) st.abyss.spark = (st.abyss.spark || 0) + g.energy;
  }
}
// Приём k на ходу главаря номер n (с 1)? Заряд считает сам (st.abyss.charge), Стражи — по ходам игрока
export const cbDue = (k, n) => {
  const c = ABYSS.cb[k];
  return !!(c && c.at && c.every) && n >= c.at && (n - c.at) % c.every === 0;
};
function abyssTurn(st) {
  const Y = st.abyss, B = st.sides.B, C = ABYSS.cb;
  Y.n += 1;
  const has = (k) => Y.cb.includes(k);
  const lead = Y.lead === null ? null : B.units[Y.lead];
  const on = !!lead && lead.alive && B.field.includes(lead.i); // главарь на подиуме
  const ev = (k, o = {}) => st.events.push({ t: 'cb', k, s: 'B', ...(lead ? { a: lead.i } : {}), ...o });
  const gain = (n) => {
    const was = st.energy.B;
    st.energy.B = Math.min(BATTLE.maxEnergy + n, was + n);
    return st.energy.B - was;
  };
  // Стражи: не выбиты за guards.turns ходов игрока — Ярость злодея на guards.rage его ходов (+Вдохновение каждый)
  if (has('guards') && Y.boss && on) {
    if (Y.rage > 0 && --Y.rage === 0) { rageEnd(st, lead); Y.gFrom = Y.a; }
    const left = B.units.filter((u) => u.sentry && u.alive).length;
    if (!Y.rage && left && Y.a - Y.gFrom >= C.guards.turns) { Y.rage = C.guards.rage; rageStart(st, lead); }
    if (Y.rage > 0) ev('rage', { add: gain(C.guards.energy), left: Y.rage, energy: st.energy.B });
  }
  // Зеркальный доспех: по расписанию — до следующего хода главаря (06.12.2026, второй разбор тестера, пункт 1а: «раз в 2 хода»,
  // было каждый ход); у злодея — первые mirror.boss ударов за ход, в отряде — первый удар по каждой; удар возвращается долей
  // mirror.back (u.mirror; было — целиком), остальное проходит по цели (hit). «Отражение» самой соперницы (способность, весь
  // удар) доспех не подменяет
  if (has('mirror') && cbDue('mirror', Y.n)) {
    const n = Y.boss ? C.mirror.boss : C.mirror.squad, to = [];
    for (const u of Y.boss ? (on ? [lead] : []) : fieldUnits(st, 'B')) {
      if (u.reflect > 0 && !u.mirror) continue;
      u.reflect = n;
      u.mirror = C.mirror.back ?? 1;
      to.push(u.i);
    }
    if (to.length) ev('mirror', { targets: to, n, back: C.mirror.back ?? 1 });
  }
  // Чары: срок идёт ходами главаря; главаря нет на подиуме — зачарованная возвращается сразу
  if (has('thrall')) for (const u of st.sides.A.units) {
    if (!(u.thrall > 0)) continue;
    if (!on || !u.alive || --u.thrall <= 0) freeThrall(st, u);
    else thrallStrike(st, u);
  }
  if (!on || st.status !== 'active') return; // дальше — приёмы главаря
  const podium = () => fieldUnits(st, 'A').filter((u) => !u.thrall); // зачарованную приёмы главаря не трогают
  // Барьер: по расписанию — новый, во всю силу; пока стоит — главарю +Вдохновение
  if (has('barrier')) {
    if (cbDue('barrier', Y.n)) {
      // stack — неразбитый барьер не сгорает: новый ложится сверху
      const add = Math.max(1, Math.round((lead.baseHp || lead.maxHp) * C.barrier.pct * heatShield(st)));
      lead.barrier = (C.barrier.stack && lead.barrier > 0 ? lead.barrier : 0) + add;
      ev('barrier', { barrier: lead.barrier });
    }
    if (lead.barrier > 0) ev('barrier', { add: gain(C.barrier.energy), energy: st.energy.B });
  }
  if (has('thrall') && cbDue('thrall', Y.n)) {
    const pool = podium().filter((u) => !u.away);
    if (pool.length >= 2) { // последнюю на подиуме не зачаровать
      const t = pool.reduce((x, y) => (y.charm > x.charm ? y : x)); // самая сильная — по Шарму
      t.thrall = Y.thrallK;
      t.taunt = false;
      t.tauntKeep = false;
      ev('thrall', { d: 'A', ti: t.i, turns: Y.thrallK });
      thrallStrike(st, t);
      if (st.status !== 'active') return;
    }
  }
  if (has('brand') && cbDue('brand', Y.n)) {
    const targets = podium();
    for (const t of targets) t.brand = 1;
    ev('brand', { d: 'A', targets: targets.map((u) => u.i) });
  }
  if (has('theft') && cbDue('theft', Y.n)) theft(st, lead);
  if (has('pest') && cbDue('pest', Y.n)) {
    const targets = podium();
    for (const t of targets) {
      const dmg = Math.max(1, Math.round(t.maxHp * C.pest.pct));
      // stack — неснятый яд крепнет: новая Чума прибавляется к нему
      if (C.pest.stack && t.poison > 0) { t.poison = Math.max(t.poison, C.pest.turns); t.poisonDmg = (t.poisonDmg || 0) + dmg; }
      else if (!(t.poison > 0) || (t.poisonDmg || 0) <= dmg) { t.poison = C.pest.turns; t.poisonDmg = dmg; }
    }
    ev('pest', { d: 'A', targets: targets.map((u) => u.i) });
  }
  // удары — последними: по ним бой может кончиться
  if (has('charge')) {
    Y.charge += 1;
    if (Y.charge < C.charge.every) ev('charge', { lvl: Y.charge });
    else {
      Y.charge = 0;
      const targets = podium();
      ev('charge', { d: 'A', targets: targets.map((u) => u.i), strike: true });
      for (const t of targets) if (t.alive && st.status === 'active') hit(st, 'B', lead, t, C.charge.power, 0, 'abhit');
    }
  }
  if (has('doom') && cbDue('doom', Y.n) && st.status === 'active' && lead.alive) {
    const list = enemyTargets(st, 'B'); // провокация забирает удар на себя
    if (list.length) {
      const t = list.reduce((x, y) => (y.hp / y.maxHp < x.hp / x.maxHp ? y : x));
      ev('doom', { d: 'A', ti: t.i });
      hit(st, 'B', lead, t, C.doom.power, 0, 'abhit');
    }
  }
}
// Похищение навыков: готовые навык роли и способности тянок игрока на подиуме — сначала самые дорогие, при равной цене —
// по кости боя; уходят на перезарядку, будто их применили. Способности «раз за бой» не крадутся
function theft(st, lead) {
  const pool = [];
  for (const u of fieldUnits(st, 'A').filter((x) => !x.thrall)) {
    if (!(u.cd > 0)) pool.push({ u, k: -1, cost: skillCost(st, 'A', u.role) });
    (u.ab || []).forEach((id, k) => {
      const A = ABILITIES[id];
      if (A && !A.once && !(u.acd[k] > 0)) pool.push({ u, k, cost: abilityCost(st, 'A', id) });
    });
  }
  for (const x of pool) x.r = rand(st);
  pool.sort((x, y) => y.cost - x.cost || x.r - y.r);
  const took = pool.slice(0, st.abyss.theft);
  for (const x of took) {
    if (x.k < 0) x.u.cd = SKILLS[x.u.role].cd;
    else x.u.acd[x.k] = ABILITIES[x.u.ab[x.k]].cd || 0;
  }
  st.events.push({ t: 'cb', k: 'theft', s: 'B', a: lead.i, d: 'A', took: took.map((x) => ({ u: x.u.i, k: x.k })) });
}
function rageStart(st, q) {
  const G = ABYSS.cb.guards;
  q.rageCharm = q.charm;
  q.charm = Math.round(q.charm * G.charm);
  const add = Math.round(q.maxHp * G.hp);
  q.rageHp = add;
  q.maxHp += add;
  q.hp += add;
  st.events.push({ t: 'cb', k: 'rage', s: 'B', a: q.i, on: true, hp: q.hp, maxHp: q.maxHp });
}
function rageEnd(st, q) {
  if (q.rageCharm) q.charm = q.rageCharm;
  q.maxHp -= q.rageHp || 0;
  q.hp = Math.min(q.hp, q.maxHp);
  delete q.rageCharm;
  delete q.rageHp;
  st.events.push({ t: 'cb', k: 'rage', s: 'B', a: q.i, on: false, hp: q.hp, maxHp: q.maxHp });
}
// Чары: зачарованная бьёт обычным ударом самую раненую из своих на подиуме (провокация забирает удар; себя — нет)
function thrallStrike(st, u) {
  if (st.status !== 'active' || !u.alive) return;
  const list = enemyTargets(st, 'B');
  if (!list.length) return;
  const t = list.reduce((x, y) => (y.hp / y.maxHp < x.hp / x.maxHp ? y : x));
  st.events.push({ t: 'cb', k: 'thrall', s: 'B', d: 'A', u: u.i, ti: t.i, strike: true });
  hit(st, 'B', u, t, posePower(st), 0, 'abhit', 0, { fx: true, ff: true });
}
// Жажда отряда: лечится самая раненая (долей Харизмы) из соперниц на подиуме, кроме тех, на ком яд
function thirstTarget(st) {
  let best = null;
  for (const u of fieldUnits(st, 'B')) if (u.alive && !(u.poison > 0) && u.hp < u.maxHp && (!best || u.hp / u.maxHp < best.hp / best.maxHp)) best = u;
  return best;
}
function freeThrall(st, u) {
  delete u.thrall;
  st.events.push({ t: 'cb', k: 'thrall', s: 'A', u: u.i, off: true });
}
// Барьер разбит (только уроном): главарь в Смущении на свой ход
function popBarrier(st, side, u) {
  delete u.barrier;
  if (u.alive) u.emb = true;
  st.events.push({ t: 'cb', k: 'barrier', s: side, u: u.i, pop: true });
}
// Множитель урона Бездны (и в расчёте ИИ): Луна недели — тянки её верса бьют сильнее; «Узы верса» — тянки не из верса
// отряда (злодея) бьют его слабее
export function foeMult(att, def) {
  let k = 1;
  if (att.moon) k *= 1 + att.moon;
  if (def.frost) k *= 1 - def.frost; // способность капитана новогодней Основательницы — входящий урон меньше
  if (def.bond && att.verse !== def.bond) k *= 1 - (def.bondCut || 0);
  return k;
}

// Удар долей Харизмы цели («Гробница зла»): без стиля и крита, щит держит
function pctHit(st, att, def, pct) {
  const dmg = Math.max(1, Math.round(def.maxHp * pct));
  const abs = Math.min(def.shield, dmg);
  def.shield -= abs;
  const was = def.hp;
  def.hp = Math.max(0, def.hp - (dmg - abs));
  st.dealt = st.dealt || { A: 0, B: 0 };
  st.dealt.B += was - def.hp;
  st.events.push({ t: 'qhit', s: 'B', a: att.i, d: 'A', ti: def.i, dmg, abs, crit: false, adv: 0, hp: def.hp });
  if (def.hp <= 0) knockOut(st, 'A', def);
}

// Цена навыка: правило Испытания «Твои навыки дороже на 1 Вдохновение» действует только на игрока (сторона A).
export function skillCost(st, side, role) {
  return SKILLS[role].cost + (sealOf(st)?.kind === 'skillCost' && side === 'A' ? 1 : 0);
}

export function styleAdv(attStyle, defStyle) {
  if (STYLES[attStyle].beats === defStyle) return 1;
  if (STYLES[defStyle].beats === attStyle) return -1;
  return 0;
}

// att.crit — прибавка от туфель (вещи карт): идёт сверх потолка critMax — «+10%» на вещи всегда значит +10 п. п.
// Клеймо Бездны (u.brand): шанс клеймёной на cut ниже, пока её не вылечат; по клеймёной (def) — на brand.foe выше, тоже сверх
// потолка (06.12.2026, второй разбор тестера, пункт 2а: «+25%» — это +25 п. п., как «крит +15%» у печати)
export function critChance(att, bonus = 0, def = null) {
  const c = Math.min(BATTLE.critMax, BATTLE.critBase + att.grace * BATTLE.critPerGrace + bonus) + (att.crit || 0)
    + (def?.brand ? ABYSS.cb.brand.foe || 0 : 0);
  return att.brand ? c * (1 - ABYSS.cb.brand.cut) : c;
}

// Ожидаемый урон без случайности — для ИИ и подсказок в интерфейсе.
// Сила обычного удара (BATTLE.pose; в бою 2 на 2 — DUO.pose, если задана): множитель урона «Позировать»
export const posePower = (st) => (st?.duo ? DUO.pose ?? BATTLE.pose : BATTLE.pose) ?? 1;

export function expectedDamage(att, def, power = 1, critBonus = 0) {
  const adv = styleAdv(att.style, def.style);
  let d = (att.charm * att.charm) / (att.charm + def.sty);
  d *= adv > 0 ? BATTLE.styleAdv : adv < 0 ? BATTLE.styleDis : 1;
  d *= power * (1 + critChance(att, critBonus, def) * (BATTLE.critMult - 1)) * foeMult(att, def);
  return d;
}

// Накал (BATTLE.heat: { from, step }): с хода from урон растёт на step за ход — меньше боёв доходит до жюри.
// В Испытаниях не действует (там жюри нет). Нет BATTLE.heat — урон как всегда.
export const heatMult = (st) => {
  const h = BATTLE.heat;
  return !h || st.trial ? 1 : 1 + h.step * Math.max(0, st.turn - h.from + 1);
};
// Пока идёт накал, щит Иконы и лечение Музы слабее (heat.shield / heat.heal) — затяжка до жюри не спасает.
const heatOn = (st) => !!BATTLE.heat && !st.trial && st.turn >= BATTLE.heat.from;
const heatShield = (st) => (heatOn(st) ? BATTLE.heat.shield ?? 1 : 1);
const heatHeal = (st) => (heatOn(st) ? BATTLE.heat.heal ?? 1 : 1);

// Урон по боссу Испытания: тянки его верса бьют сильнее (TRIALS.verseBonus), стиль, к которому привык Гароу
// («Адаптация»), — слабее на move.cut
export function bossMult(st, att, def) {
  if (!def.queen || !st.trial) return 1;
  const T = st.trial;
  return (T.verse && att.verse === T.verse ? 1 + (T.verseBonus || 0) : 1) * (def.resist && att.style === def.resist ? 1 - (T.move.cut || 0) : 1);
}

function rollDamage(st, att, def, power, critBonus) {
  const adv = styleAdv(att.style, def.style);
  let d = (att.charm * att.charm) / (att.charm + def.sty);
  d *= adv > 0 ? BATTLE.styleAdv : adv < 0 ? BATTLE.styleDis : 1;
  d *= power * heatMult(st) * bossMult(st, att, def) * foeMult(att, def);
  const seal = sealOf(st);
  const crit = rand(st) < critChance(att, critBonus + (seal?.kind === 'crit' ? seal.bonus : 0)
    + (st.rule?.kind === 'crit' ? st.rule.bonus || 0 : 0), def);
  if (crit) d *= BATTLE.critMult;
  const [lo, hi] = BATTLE.spread;
  d *= lo + (hi - lo) * rand(st);
  return { dmg: Math.max(1, Math.round(d)), crit, adv };
}
// Урон без случайности, «Ослепительно» и накала — для яда и «Возмездия»
function baseDamage(st, att, def, power) {
  const adv = styleAdv(att.style, def.style);
  const d = (att.charm * att.charm) / (att.charm + def.sty) * (adv > 0 ? BATTLE.styleAdv : adv < 0 ? BATTLE.styleDis : 1);
  return d * power * bossMult(st, att, def) * foeMult(att, def);
}

// keep — ниже какой Харизмы удар не опускает («Гул земли» по запасу: 1 — не до конца)
// o (способности): pierce — щит не держит; fx — вторичный удар (возврат, «Раздор»): состояния бьющей не работают и
// не тратятся, ответа на удар нет; ff — бьёт тянка той же стороны, что и цель («Подстава», «Раздор»): в событии
// номер a — из команды цели, клиент рисует удар от соседки; free — повтор по «На бис»: удар без платы (пометка клиенту)
function hit(st, side, att, def, power, critBonus, kind, keep = 0, o = {}) {
  const ds = other(side);
  if (def.mirage) { // Айзен, «Кёка Суйгецу»: удар ушёл в морок — урона нет, иллюзия разбита
    def.mirage = false;
    st.events.push({ t: 'mirage', s: side, a: att.i, d: ds, ti: def.i, via: kind, ...(o.free ? { free: true } : {}) });
    return;
  }
  const own = !o.fx && att.alive; // удар самой тянки
  if (own && att.blind) { // «Ослепление»: удар уходит мимо
    delete att.blind;
    st.events.push({ t: 'miss', s: side, a: att.i, d: ds, ti: def.i, via: kind, ...(o.free ? { free: true } : {}) });
    return;
  }
  const amp = def.mark > 0 ? ABILITIES.mark.mult : 1; // «Мишень»: по ней бьют сильнее
  const r = rollDamage(st, att, def, power * amp, critBonus);
  // «Отражение»: первый удар по Иконе возвращается той, кто ударил. Зеркальный доспех Бездны (def.mirror — доля, которая
  // возвращается; 06.12.2026, пункт 1а — половина): остальное проходит по цели — событием удара с mirror: true, клиент рисует
  // по нему только урон (плату и выпад показал reflect, возврат — abhit следом); бьющая пала от возврата — половина всё равно
  // доходит
  if (def.reflect && own && att !== def) {
    if (!(def.reflect > 1)) delete def.reflect; else def.reflect -= 1;
    const part = def.mirror > 0 && def.mirror < 1, back = part ? Math.max(1, Math.round(r.dmg * def.mirror)) : r.dmg;
    // via — чем били (attack, hit, abhit): клиент возвращает бьющей тот же удар; free — повтор по «На бис»; part — вернулась доля
    st.events.push({ t: 'reflect', s: ds, u: def.i, d: side, ti: att.i, dmg: back, via: kind, ...(o.free ? { free: true } : {}), ...(part ? { part: true } : {}) });
    damage(st, ds, def, att, back, 'abhit', 0, { fx: true });
    if (part && r.dmg > back && def.alive && st.status === 'active') damage(st, side, att, def, r.dmg - back, kind, keep, { ...o, crit: r.crit, adv: r.adv, mirror: true });
    return;
  }
  damage(st, side, att, def, r.dmg, kind, keep, { ...o, crit: r.crit, adv: r.adv });
}

// Урон по цели: щит, Харизма, учёт и то, что срабатывает от удара. att — кто бьёт (null — яд)
function damage(st, side, att, def, dmg, kind, keep = 0, o = {}) {
  const ds = other(side);
  // барьер главаря Бездны принимает любой урон первым — и пробивной, и яд
  const bar = def.barrier > 0 ? Math.min(def.barrier, dmg) : 0;
  if (bar) def.barrier -= bar;
  const sh = o.pierce ? 0 : Math.min(def.shield, dmg - bar);
  def.shield -= sh;
  if (sh > 0 && def.shield <= 0 && def.dome) delete def.dome; // щит «Купола» пробит
  const abs = bar + sh;
  const was = def.hp;
  def.hp = Math.max(Math.min(keep, def.hp), def.hp - (dmg - abs));
  st.dealt = st.dealt || { A: 0, B: 0 }; // сколько Харизмы сняла сторона за бой (жюри по урону, BATTLE.jury)
  st.dealt[side] += was - def.hp;
  if (def.queen && st.trial && att) { const by = (st.trial.byStyle ||= {}); by[att.style] = (by[att.style] || 0) + (was - def.hp); } // «Адаптация»
  const lost = was - def.hp + abs;
  // «Отлив» (Тарталья): кто сильнее всех бил его с прошлой метки — только тянки игрока («Раздор» стража не в счёт)
  if (def.queen && side === 'A' && att && lost > 0 && st.trial?.move.kind === 'riptide' && st.sides.A.units[att.i] === att) {
    const by = (st.trial.byUnit ||= {});
    by[att.i] = (by[att.i] || 0) + lost;
  }
  if (att) att.dealtNow = (att.dealtNow || 0) + lost; // сколько нанесла за ход — «Суд»
  def.took = (def.took || 0) + lost; // сколько приняла — «Возмездие»
  // bar — сколько из abs принял барьер главаря Бездны (клиент держит барьер отдельно от щита)
  st.events.push({ t: kind, s: side, a: att ? att.i : null, d: ds, ti: def.i, dmg, abs, ...(bar ? { bar } : {}), crit: !!o.crit, adv: o.adv || 0, hp: def.hp, ...(o.ff ? { ff: true } : {}), ...(o.free ? { free: true } : {}), ...(o.rip !== undefined ? { rip: o.rip } : {}), ...(o.mirror ? { mirror: true } : {}) });
  // «Отлив»: удар босса (обычный или навык) по помеченной — волна по остальным на подиуме, кто там стоит сейчас
  const ripTo = def.riptide && att && att.queen && side === 'B' && !o.fx && (kind === 'attack' || kind === 'hit') && st.trial?.move.kind === 'riptide'
    ? fieldUnits(st, 'A').filter((x) => x !== def) : null;
  // «Жажда» Бездны: тянка главаря лечится долей снятой Харизмы; под ядом — нет
  if (att && att.thirst > 0 && att.alive && side === 'B' && st.sides.B.units[att.i] === att && was > def.hp) {
    const who = ABYSS.cb.thirst.spill && !st.abyss?.boss ? thirstTarget(st) : att.poison > 0 ? null : att;
    const got = who ? Math.min(who.maxHp - who.hp, Math.round((was - def.hp) * att.thirst)) : 0;
    if (got > 0) { who.hp += got; st.events.push({ t: 'heal', s: 'B', a: att.i, ti: who.i, amt: got, hp: who.hp, thirst: true }); }
  }
  if (def.sleep > 0 && lost > 0) { delete def.sleep; st.events.push({ t: 'wake', s: ds, u: def.i }); } // урон будит
  if (bar && def.barrier <= 0) popBarrier(st, ds, def);
  if (def.hp <= 0) knockOut(st, ds, def);
  if (ripTo?.length && st.status === 'active') ripSplash(st, att, def, dmg, ripTo);
  if (o.fx || !att || !att.alive || att === def || st.status !== 'active') return;
  // ответ на удар: шипы и овации той, кого ударили; «Страж» — за любую свою
  if (def.alive && def.thorns > 0 && lost > 0) damage(st, ds, def, att, Math.max(1, Math.round(lost * ABILITIES.thorns.back)), 'thorns', 0, { fx: true });
  if (def.alive && def.ovation > 0 && def.ovationLeft > 0) {
    def.ovationLeft -= 1;
    setEnergy(st, ds, def.o || 0, Math.min(maxEnergyOf(st), energyOf(st, ds, def.o) + 1));
    st.events.push({ t: 'inspire', s: ds, a: def.i, n: 1, energy: st.energy[ds], ...(st.duo ? { en: [...st.duo.en[ds]] } : {}) });
  }
  for (const g of st.sides[ds].units) {
    if (st.status !== 'active' || !att.alive) break;
    if (g.guard && g.alive && !g.emb && !g.sleep && !g.away && st.sides[ds].field.includes(g.i)) hit(st, ds, g, att, posePower(st), 0, 'abhit', 0, { fx: true });
  }
}
// Урон заданной величины (яд, «Возмездие», «Суд»): без стиля и «Ослепительно»; щит держит, если не pierce
function flat(st, side, att, def, dmg, kind, o = {}) {
  damage(st, side, att, def, Math.max(1, Math.round(dmg)), kind, 0, o);
}
// «Добивание»: соперница падает сразу, щит не спасает
function kill(st, side, att, def) {
  const dmg = def.hp;
  st.dealt = st.dealt || { A: 0, B: 0 };
  st.dealt[side] += dmg;
  att.dealtNow = (att.dealtNow || 0) + dmg;
  def.hp = 0;
  st.events.push({ t: 'abhit', s: side, a: att.i, d: other(side), ti: def.i, dmg, abs: 0, crit: false, adv: 0, hp: 0, exec: true });
  knockOut(st, other(side), def);
}

// Лечение способностью: снимает яд и будит (tick — регенерация по ходу: не снимает).
// raw — величина как есть («Вампиризм»), иначе с накалом и правилом Испытания «Лечение Муз ×2»
function heal(st, side, x, amt, by, raw = false, tick = false) {
  if (!x.alive) return 0;
  const k = (raw ? 1 : (by && by.role === 'muse' && sealOf(st)?.kind === 'heal2' ? 2 : 1) * heatHeal(st)) * healK(st, side);
  const got = Math.min(x.maxHp - x.hp, Math.round(amt * k));
  x.hp += got;
  if (!tick) cleanse(st, side, x);
  st.events.push({ t: 'heal', s: side, a: by ? by.i : null, ti: x.i, amt: got, hp: x.hp, ...(tick ? { regen: true } : {}) });
  return got;
}
// Чума Бездны: лечение снимает яд со всех тянок игрока (не только с той, кого лечили)
function pestCure(st) {
  const off = [];
  for (const u of st.sides.A.units) if (u.alive && u.poison > 0) { delete u.poison; delete u.poisonDmg; off.push(u.i); }
  if (off.length) st.events.push({ t: 'cb', k: 'pest', s: 'A', off });
}
function cleanse(st, side, x) {
  if (x.poison) { delete x.poison; delete x.poisonDmg; }
  if (side === 'A' && ABYSS.cb.pest.all && st.abyss?.cb.includes('pest')) pestCure(st);
  if (x.brand) { delete x.brand; st.events.push({ t: 'cb', k: 'brand', s: side, u: x.i, off: true }); } // Клеймо Бездны снимает лечение
  if (x.sleep) { delete x.sleep; st.events.push({ t: 'wake', s: side, u: x.i }); }
}
function addShield(st, x, amt) {
  if (!x.alive) return 0;
  const v = Math.max(0, Math.min(Math.round(amt * heatShield(st)), shieldCap(st, x) - x.shield)); // в Бездне — до потолка
  x.shield += v;
  return v;
}

// Начало хода стороны: падают её метеоры, её тянки лечатся регенерацией и получают урон от яда
function turnEffects(st, side) {
  const S = st.sides[side], ds = other(side), E = st.sides[ds];
  if (st.meteors?.length) {
    const mine = st.meteors.filter((m) => m.s === side);
    st.meteors = st.meteors.filter((m) => m.s !== side);
    for (const m of mine) {
      const i = E.field[m.slot];
      const t = i === null || i === undefined ? null : E.units[i];
      st.events.push({ t: 'meteor', s: side, d: ds, slot: m.slot, ti: t && t.alive ? t.i : null });
      if (t && t.alive && st.status === 'active') hit(st, side, m.from, t, m.power, 0, 'abhit');
    }
  }
  for (const u of S.units) {
    if (st.status !== 'active') return;
    if (!u.alive) continue;
    if (u.regen > 0) {
      heal(st, side, u, u.maxHp * ABILITIES.regen.pct, null, true, true);
      if (--u.regen === 0) delete u.regen;
    }
    if (u.poison > 0) {
      const left = u.poison - 1;
      flat(st, ds, null, u, u.poisonDmg * heatMult(st), 'poison', { pierce: true, fx: true });
      if (u.alive) { if (left > 0) u.poison = left; else { delete u.poison; delete u.poisonDmg; } }
    }
  }
}
// Конец хода стороны: счётчики состояний её тянок и «Мишени», которые она поставила
function endEffects(st, side) {
  for (const u of st.sides[side].units) {
    if (u.sleep > 0 && --u.sleep === 0) delete u.sleep;
    if (u.away > 0 && --u.away === 0) delete u.away;
    if (u.blind) delete u.blind;
    if (u.starhour) delete u.starhour;
    u.dealtLast = u.dealtNow || 0;
    u.dealtNow = 0;
    u.took = 0;
  }
  for (const e of st.sides[other(side)].units) if (e.mark > 0 && --e.mark === 0) delete e.mark;
}

function knockOut(st, side, u) {
  const S = st.sides[side];
  u.alive = false;
  u.hp = 0;
  u.shield = 0;
  u.taunt = false;
  clearStatus(u);
  const slot = S.field.indexOf(u.i);
  st.events.push({ t: 'ko', s: side, u: u.i });
  if (st.abyss && side === 'B' && u.i === st.abyss.lead) for (const x of st.sides.A.units) if (x.thrall) freeThrall(st, x); // главарь упал — чары спали
  if (u.queen) { finish(st, other(side), 'queen'); return; } // Испытание: королева повержена
  if (slot >= 0) {
    S.field[slot] = null;
    const next = S.reserve.find((i) => S.units[i].alive && (!st.duo || S.units[i].o === u.o));
    if (next !== undefined) {
      S.reserve = S.reserve.filter((i) => i !== next);
      S.field[slot] = next;
      S.units[next].acted = true; // вышла посреди хода — действует со следующего своего хода
      st.events.push({ t: 'enter', s: side, u: next, slot });
    }
  } else S.reserve = S.reserve.filter((i) => i !== u.i); // выбита в запасе («Снайпер»)
  if (aliveUnits(st, side).length === 0) finish(st, other(side), 'ko');
}

function finish(st, winner, reason) {
  if (st.status !== 'active') return;
  st.status = 'done';
  st.winner = winner;
  st.reason = reason;
  st.events.push({ t: 'end', winner, reason });
}
// Поражение стороны side без хода (живой бой: три пропуска хода подряд — game/duel.js)
export function forfeit(st, side, reason = 'afk') { finish(st, other(side), reason); }

// Кого можно бить: соперницы на подиуме; если кто-то из них провоцирует — только её.
export function enemyTargets(st, side) {
  const all = fieldUnits(st, other(side));
  const list = all.some((u) => u.away || u.thrall) ? all.filter((u) => !u.away && !u.thrall) : all; // похищенной и зачарованной (Бездна) на подиуме нет
  const taunters = list.filter((u) => u.taunt);
  return taunters.length ? taunters : list;
}

// evenEmb — действие, которое работает и в Смущении (способность с пометкой evenEmb: «Очищение»)
export function canAct(st, side, u, evenEmb = false) {
  return st.status === 'active' && st.active === side && u && u.alive && !u.acted && (!u.emb || evenEmb) && !u.sleep && !u.away && !u.thrall &&
    st.sides[side].field.includes(u.i);
}

// почему тянка сейчас не ходит — текст отказа
const whyNot = (u) => (u && u.thrall ? 'Её зачаровал главарь' : u && u.emb ? 'Она в Смущении и пропускает ход' : u && u.sleep ? 'Она спит' : u && u.away ? 'Её похитили' : 'Эта тянка уже ходила');

export function skillReady(st, side, u) {
  return canAct(st, side, u) && u.cd === 0 && energyOf(st, side, u.o) >= skillCost(st, side, u.role);
}
// Королева Испытания — одна карта: действует ещё, пока хватает Вдохновения (перезарядка навыка своя).
// Так же ходит Звезда в свой «Звёздный час».
function afterAct(u) {
  if ((u.queen || u.starhour) && u.alive) u.acted = false;
}

// Что делает навык роли — без цены и перезарядки (так же его повторяет «На бис»). t — цель: соперница у Звезды и
// Бунтарки, союзница у Музы
// free — повтор по «На бис»: в событии навыка пометка, клиент не списывает Вдохновение и не ставит перезарядку
function skillEffect(st, side, seat, u, t, free = false) {
  const sk = SKILLS[u.role], S = st.sides[side], duo = !!st.duo, mark = free ? { free: true } : {};
  if (u.role === 'star' || u.role === 'rebel') {
    st.events.push({ t: 'skill', s: side, a: u.i, role: u.role, name: sk.name, ...mark });
    // Бунтарка ломает позу: щит и провокация цели снимаются до удара (SKILLS.rebel.breakGuard)
    if (u.role === 'rebel' && sk.breakGuard && (t.shield || t.taunt || t.tauntKeep)) {
      t.shield = 0; t.taunt = false; t.tauntKeep = false;
      st.events.push({ t: 'guardbreak', s: side, a: u.i, d: other(side), ti: t.i });
    }
    hit(st, side, u, t, sk.power, sk.critBonus || 0, 'hit');
    if (u.role === 'rebel' && t.alive) {
      t.emb = true;
      st.events.push({ t: 'stun', s: side, a: u.i, d: other(side), ti: t.i });
    }
    // соперница теряется — минус Вдохновение у её стороны (SKILLS.rebel.drain)
    if (u.role === 'rebel' && sk.drain) {
      const ds = other(side), took = Math.min(energyOf(st, ds, t.o), sk.drain); // в бою 2 на 2 — у хозяйки цели
      setEnergy(st, ds, t.o || 0, energyOf(st, ds, t.o) - took);
      if (took) st.events.push({ t: 'drain', s: side, d: ds, n: took, energy: st.energy[ds] });
    }
  } else if (u.role === 'icon') {
    u.taunt = true;
    const sh = Math.round((u.baseHp || u.maxHp) * sk.shield * heatShield(st));
    // в Бездне щит игрока держится, пока его не пробьют: новый ложится сверху, но не выше потолка
    u.shield = Number.isFinite(shieldCap(st, u)) ? Math.max(u.shield, Math.min(shieldCap(st, u), u.shield + sh)) : sh;
    st.events.push({ t: 'skill', s: side, a: u.i, role: u.role, name: sk.name, ...mark });
    st.events.push({ t: 'taunt', s: side, a: u.i, shield: u.shield });
    // Провокация должна держаться весь ход соперника: снимаем её в начале своего следующего хода.
    u.tauntKeep = true;
  } else if (u.role === 'muse') {
    // SKILLS.muse.team — лечит всех на подиуме (цель не нужна), иначе — одну союзницу
    const field = S.field.filter((i) => i !== null).map((i) => S.units[i]).filter((x) => x.alive);
    const k = (sealOf(st)?.kind === 'heal2' ? 2 : 1) * healK(st, side); // правило Испытания и печать Бездны «Лечение Муз ×2»; Бездна — ×1,5 игроку
    st.events.push({ t: 'skill', s: side, a: u.i, role: u.role, name: sk.name, ...mark });
    for (const x of sk.team ? field : [t]) {
      const amt = Math.min(x.maxHp - x.hp, Math.round(x.maxHp * sk.heal * k * heatHeal(st)));
      x.hp += amt;
      const cleared = x.emb;
      x.emb = false;
      cleanse(st, side, x); // лечение снимает яд и будит
      st.events.push({ t: 'heal', s: side, a: u.i, ti: x.i, amt, hp: x.hp, cleared });
    }
    // Комплимент вдохновляет: +N Вдохновения команде (SKILLS.muse.inspire)
    if (sk.inspire) { // в бою 2 на 2 — тому, чья Муза
      setEnergy(st, side, seat, Math.min(maxEnergyOf(st), energyOf(st, side, seat) + sk.inspire));
      st.events.push({ t: 'inspire', s: side, a: u.i, n: sk.inspire, energy: st.energy[side], ...(duo ? { en: [...st.duo.en[side]] } : {}) });
    }
  }
}
// «На бис»: союзница x сразу повторяет удар или навык, сделанный в этот ход, — без платы и перезарядки
function repeat(st, side, seat, x) {
  const L = x.last, S = st.sides[side], E = st.sides[other(side)];
  if (!L || !x.alive) return;
  if (L.type === 'attack' || x.role === 'star' || x.role === 'rebel') {
    const list = enemyTargets(st, side, x);
    const t = list.includes(E.units[L.target]) ? E.units[L.target] : list[0];
    if (!t) return;
    if (L.type === 'attack') hit(st, side, x, t, posePower(st), 0, 'attack', 0, { free: true });
    else skillEffect(st, side, seat, x, t, true);
  } else if (x.role === 'muse') {
    const t = S.units[L.target];
    skillEffect(st, side, seat, x, t && t.alive && S.field.includes(t.i) ? t : x, true);
  } else skillEffect(st, side, seat, x, null, true);
}

// action: { type: 'attack'|'skill'|'swap'|'end'|'surrender', u, target, reserve }
// seat — место игрока в бою 2 на 2 (0 или 1): он ходит только своими картами и платит своим Вдохновением; «end» —
// его «Готово» (ход стороны кончается, когда готовы оба), «surrender» — он выходит из боя (вышли оба — поражение).
export function applyAction(st, side, action, seat = 0) {
  if (st.status !== 'active') return err('Бой уже закончен');
  // сдача — не ход: можно и в ход соперника (живой бой, game/duel.js). В бою 2 на 2 сдаётся один игрок — он выходит
  // из боя (за него ходит ИИ), вышли оба — поражение; там выйти можно только в свой ход: за вышедшего ИИ доигрывает
  // ход стороны (autoSeats в duel.js), а в ход соперников его некому подхватить
  if (action.type === 'surrender') {
    if (st.turn < BATTLE.surrenderFromTurn) return err(`Сдаться можно с ${BATTLE.surrenderFromTurn}-го хода`);
    if (st.duo) {
      if (st.active !== side) return err('Сейчас ход соперника');
      if (seat !== 0 && seat !== 1) return err('Неизвестное действие');
      st.duo.out[side][seat] = true;
      st.events.push({ t: 'left', s: side, o: seat });
      if (st.duo.out[side].every(Boolean)) finish(st, other(side), 'surrender');
      return ok();
    }
    finish(st, other(side), 'surrender');
    return ok();
  }
  if (st.active !== side) return err('Сейчас ход соперника');
  const S = st.sides[side];
  const E = st.sides[other(side)];
  const u = S.units[action.u];
  const duo = !!st.duo;
  if (duo) {
    if (seat !== 0 && seat !== 1) return err('Неизвестное действие');
    if (st.duo.ready[side][seat]) return err('Ты уже завершил ход — ждём напарника');
    if (action.type === 'end') {
      st.duo.ready[side][seat] = true;
      st.events.push({ t: 'ready', s: side, o: seat });
      if (st.duo.ready[side].every(Boolean)) endTurn(st);
      return ok();
    }
    if (['attack', 'skill', 'ability', 'swap'].includes(action.type) && u && u.o !== seat) return err('Это тянка напарника');
  }
  const energy = () => energyOf(st, side, seat);
  const spend = (n) => setEnergy(st, side, seat, energy() - n);
  if ((action.type === 'skill' || action.type === 'ability') && plainOnly(st, side, u)) return err('Сейчас она только бьёт'); // стражи и злодей при них

  switch (action.type) {
    case 'attack': {
      if (!canAct(st, side, u)) return err(whyNot(u));
      if (energy() < BATTLE.costs.attack) return err('Не хватает Вдохновения');
      const t = E.units[action.target];
      if (!t || !enemyTargets(st, side, u).includes(t)) return err('Сюда бить нельзя');
      spend(BATTLE.costs.attack);
      u.acted = true;
      u.last = { type: 'attack', target: t.i }; // для «На бис»
      hit(st, side, u, t, posePower(st), 0, 'attack');
      afterAct(u);
      return ok();
    }
    case 'skill': {
      const sk = SKILLS[u?.role];
      if (!canAct(st, side, u)) return err(whyNot(u));
      if (u.cd > 0) return err('Навык перезаряжается');
      const cost = skillCost(st, side, u.role);
      if (energy() < cost) return err('Не хватает Вдохновения');
      let t = null;
      if (u.role === 'star' || u.role === 'rebel') {
        t = E.units[action.target];
        if (!t || !enemyTargets(st, side, u).includes(t)) return err('Сюда бить нельзя');
      } else if (u.role === 'muse') {
        t = S.units[action.target];
        if (!sk.team && (!t || !t.alive || !S.field.includes(t.i))) return err('Лечить можно только тех, кто на подиуме');
      }
      spend(cost);
      u.acted = true;
      u.cd = sk.cd; // в начале каждого своего хода −1: cd 2 = через ход
      u.last = { type: 'skill', target: t ? t.i : null }; // для «На бис»
      skillEffect(st, side, seat, u, t);
      afterAct(u);
      return ok();
    }
    // способность второй (k: 0) или третьей (k: 1) ячейки — abilities.js
    case 'ability': {
      const k = action.k === 1 ? 1 : 0;
      if (!canAct(st, side, u, !!ABILITIES[u?.ab?.[k]]?.evenEmb)) return err(whyNot(u));
      const r = useAbility(API, st, side, seat, u, k, action);
      // «Звёздный час» и «Добивание», которое выбило цель, — Звезда ходит ещё
      if (r.ok && u.alive && (u.starhour || u.again)) u.acted = false;
      if (u.again) delete u.again;
      return r;
    }
    case 'swap': {
      if (u && u.thrall) return err(whyNot(u));
      if (!(st.status === 'active' && u && u.alive && !u.acted && !u.away && S.field.includes(u.i))) return err('Её сейчас не заменить');
      if (u.queen) return err('Королева не уходит с подиума');
      if (energy() < BATTLE.costs.swap) return err('Не хватает Вдохновения');
      const r = S.units[action.reserve];
      if (!r || !r.alive || !S.reserve.includes(r.i) || (duo && r.o !== u.o)) return err('В запасе её нет');
      spend(BATTLE.costs.swap);
      const slot = S.field.indexOf(u.i);
      S.field[slot] = r.i;
      S.reserve = S.reserve.map((i) => (i === r.i ? u.i : i));
      r.acted = true;
      u.emb = false;
      u.taunt = false;
      clearStatus(u); // уход в запас снимает все состояния: яд, сон, порчу — и свои усиления
      st.events.push({ t: 'swap', s: side, out: u.i, in: r.i, slot });
      return ok();
    }
    case 'end':
      endTurn(st);
      return ok();
    default:
      return err('Неизвестное действие');
  }
}

export function endTurn(st) {
  if (st.status !== 'active') return;
  const side = st.active;
  for (const u of st.sides[side].units) u.emb = false;
  // провокация своей Иконы живёт весь ход соперника
  for (const u of st.sides[side].units) if (u.tauntKeep) { u.taunt = true; u.tauntKeep = false; }
  endEffects(st, side);
  if (st.abyss && side === 'A') st.abyss.a += 1; // Бездна: ходы игрока — отсчёт Стражей
  st.events.push({ t: 'endturn', s: side });
  if (st.turn >= BATTLE.maxTurns) return st.trial || st.abyss ? finish(st, 'B', 'time') : judge(st); // в Испытании и Бездне жюри нет
  startTurn(st, other(side));
}

export function hpShare(st, s) {
  const units = st.sides[s].units;
  const max = units.reduce((a, u) => a + u.maxHp, 0);
  const cur = units.reduce((a, u) => a + (u.alive ? u.hp : 0), 0);
  return cur / max;
}

// Жюри (BATTLE.jury): 'hp' — у кого больше доля оставшейся Харизмы; 'damage' — кто больше снял Харизмы соперниц
// (затяжка щитами и лечением не спасает); 'ko' — у кого больше тянок на ногах, при равенстве — по Харизме.
function judge(st) {
  const a = hpShare(st, 'A'), b = hpShare(st, 'B');
  const mode = BATTLE.jury || 'hp';
  let winner = a > b ? 'A' : 'B';
  const ev = { t: 'jury', a: Math.round(a * 100), b: Math.round(b * 100) };
  if (mode === 'damage') {
    const d = st.dealt || { A: 0, B: 0 };
    if (d.A !== d.B) winner = d.A > d.B ? 'A' : 'B';
    Object.assign(ev, { mode, da: d.A, db: d.B });
  } else if (mode === 'ko') {
    const na = aliveUnits(st, 'A').length, nb = aliveUnits(st, 'B').length;
    if (na !== nb) winner = na > nb ? 'A' : 'B';
    Object.assign(ev, { mode, na, nb });
  }
  st.events.push(ev);
  finish(st, winner, 'jury');
}

const ok = () => ({ ok: true });
const err = (error) => ({ ok: false, error });
// функции движка для способностей (abilities.js)
const API = { hit, flat, kill, heal, cleanse, addShield, baseDamage, repeat, fieldUnits, enemyTargets, other, energyOf, setEnergy, maxEnergyOf, heatMult, ok, err };

// То, что видит клиент: без зерна генератора.
export function publicState(st) {
  const { rng, events, ...rest } = st;
  return rest;
}
