// Способности карт — вторая и третья ячейки (17.11.2026; config.js ABILITIES / ABILITY_OF, docs/sposobnosti.md).
// Здесь — что делает каждая способность. Состояния карт (яд, сон, шипы…) живут в бойце и отрабатывают в battle.js:
// начало и конец хода, удар (hit / damage), лечение (heal). Движок передаёт сюда свои функции объектом B — так модуль
// не тянет battle.js и нет кругового импорта.
//
// Состояния бойца (все снимаются уходом в запас и падением — clearStatus):
//   regen   — регенерация: сколько своих ходов ещё лечится          poison / poisonDmg — яд: ходов и урон тика
//   sleep   — сон: сколько своих ходов ещё спит (урон будит)         away   — похищена: сколько своих ходов её нет
//   blind   — следующий удар уйдёт мимо                              mark   — мишень: по ней бьют сильнее (ходов)
//   thorns  — шипы: бьющая получает часть урона обратно              ovation / ovationLeft — овации: удар даёт Вдохновение
//   reflect — сколько ударов ещё вернётся бьющим                     guard  — «Страж»: отвечает ударом на удары по своим
//   starhour — в этот ход ходит, пока есть Вдохновение               shieldHold — щит «Купола» держится ещё ход
//   dome    — щит «Купола» ещё стоит: клиент рисует на карте его грани (снимается, когда щит пробит или вышел срок);
//             значение — id карты, которая его поставила (по нему клиент выбирает рисунок следа)
//   riptide — метка «Отлива» босса Тартальи: его удары по ней задевают остальных на подиуме (battle.js ripSplash)
// Клиент рисует их метками на карте (public/app.js unitParts) — новое состояние добавляй и туда.

import { ABILITY, ABILITIES, ABILITY_OF } from '../config.js';

const STATUS = ['regen', 'poison', 'poisonDmg', 'sleep', 'away', 'blind', 'mark', 'thorns', 'ovation', 'ovationLeft', 'reflect', 'guard',
  'starhour', 'again', 'shieldHold', 'dome', 'thrall', 'riptide'];
// усиления — то, что срывает «Разоружение» (щит и провокацию снимает оно само)
const BUFFS = ['regen', 'thorns', 'ovation', 'reflect', 'guard', 'starhour'];

export function clearStatus(u) {
  for (const k of STATUS) if (k in u) delete u[k];
}
export function stripBuffs(u) {
  let n = 0;
  for (const k of BUFFS) if (u[k]) { delete u[k]; n++; }
  delete u.ovationLeft;
  delete u.shieldHold;
  delete u.dome;
  return n;
}
export const buffCount = (u) => BUFFS.reduce((n, k) => n + (u[k] ? 1 : 0), 0);

// Сколько ячеек открыто у карты: по её уровню, но не больше, чем работает в бою (cells — по острову, config.js
// abilityCells). SIM_ABIL — расчёты: столько у всех, не глядя на уровень и остров. У боссов Испытаний способностей нет.
export function openCells(card, level, cells = 2) {
  if (!card || card.boss || !ABILITY_OF[card.role]?.[card.rarity]) return 0;
  return ABILITY.force !== null ? ABILITY.force : Math.min(cells, ABILITY.levels.filter((l) => level >= l).length);
}
// Какие способности открыты у карты: [на 25-м, на 50-м] — только открытые
export function abilitiesFor(card, level, cells = 2) {
  const n = openCells(card, level, cells);
  return n ? ABILITY_OF[card.role][card.rarity].slice(0, n).filter((id) => !ABILITY.only || ABILITY.only.includes(id)) : [];
}
// Вес открытых ячеек карты в рейтинге подбора: на сколько умножается её Красота (ABILITY.rating), n — сколько открыто
export function abilityWeight(card, n) {
  const w = ABILITY.rating[card?.rarity];
  if (!w || !(n >= 1)) return 1;
  return 1 + w[0] + (n >= 2 ? w[1] : 0);
}

// Цена способности: правило Испытания «Твои навыки дороже на 1 Вдохновение» действует и на способности игрока.
export function abilityCost(st, side, id) {
  return ABILITIES[id].cost + ((st.trial?.rule || st.abyss?.seal)?.kind === 'skillCost' && side === 'A' ? 1 : 0);
}

const byHurt = (a, b) => a.hp / a.maxHp - b.hp / b.maxHp;
// соперницы на подиуме, которых можно достать (похищенной на подиуме нет)
const present = (B, st, side) => B.fieldUnits(st, side).filter((x) => !x.away && !x.thrall); // зачарованная (Бездна) — у главаря
// цель по номеру из запроса: только целое в пределах списка (action.target приходит от клиента — чужое)
const at = (units, i) => (Number.isInteger(i) && i >= 0 && i < units.length ? units[i] : null);

// Кого способность берёт сама: «Взмах веера» — самую раненую из остальных соперниц; «Скандал» — самую сильную из
// остальных, кто ещё не в Смущении; «Раздор» и «Подстава» — самую сильную из остальных; «Обмен жизнью» — самую
// раненую свою. ИИ считает то же самое.
export function secondTarget(B, st, side, id, t) {
  if (id === 'lifeswap') return [...B.fieldUnits(st, side)].sort(byHurt)[0] || null;
  const rest = present(B, st, B.other(side)).filter((x) => x !== t);
  if (id === 'fan') return [...rest].sort(byHurt)[0] || null;
  if (id === 'scandal') return rest.filter((x) => !x.emb).sort((a, b) => b.charm - a.charm)[0] || null;
  if (id === 'discord' || id === 'frame') return [...rest].sort((a, b) => b.charm - a.charm)[0] || null;
  return null;
}

// Можно ли применить (цену и перезарядку проверяет useAbility): текст отказа или null.
export function abilityBlock(B, st, side, u, id, t) {
  const ds = B.other(side), E = st.sides[ds];
  if (id === 'encore' && !t.last) return 'Она ещё не ходила в этот ход';
  if (id === 'kick') {
    if (t.queen) return 'Босса с подиума не убрать';
    if (st.abyss && ds === 'B' && st.abyss.lead === t.i) return 'Главаря с подиума не убрать'; // Бездна: приёмы не обойти
    if (!E.reserve.some((i) => E.units[i].alive && (!st.duo || E.units[i].o === t.o))) return 'У соперника нет запасной';
  }
  if ((id === 'discord' || id === 'frame') && !secondTarget(B, st, side, id, t)) return 'Нужны две соперницы на подиуме';
  if (id === 'kidnap') {
    if (t.queen) return 'Босса не похитить';
    if (present(B, st, ds).length < 2) return 'Последнюю на подиуме не похитить';
  }
  if (id === 'lifeswap') {
    if (t.queen) return 'На босса не действует';
    if (t.barrier > 0) return 'Сквозь барьер не действует';
    const a = secondTarget(B, st, side, id, t);
    if (!a || a.hp / a.maxHp >= t.hp / t.maxHp) return 'Меняться нечем: твои тянки целее';
  }
  return null;
}

// u применяет способность из ячейки k (0 — открытая на 25-м уровне, 1 — на 50-м). action.target — номер цели.
export function useAbility(B, st, side, seat, u, k, action) {
  const id = u.ab?.[k], A = ABILITIES[id];
  if (!A) return B.err('У неё нет такой способности');
  const S = st.sides[side], ds = B.other(side), E = st.sides[ds];
  if (u.acd[k] > 0) return B.err('Способность перезаряжается');
  if (A.once && u.once?.[id]) return B.err('Эта способность — раз за бой');
  const cost = abilityCost(st, side, id);
  if (B.energyOf(st, side, seat) < cost) return B.err('Не хватает Вдохновения');
  const foes = present(B, st, ds), mine = B.fieldUnits(st, side);
  let t = null;
  switch (A.target) {
    case 'enemy': t = at(E.units, action.target); if (!t || !B.enemyTargets(st, side).includes(t)) return B.err('Сюда нельзя'); break;
    case 'enemyAny': t = at(E.units, action.target); if (!t || !foes.includes(t)) return B.err('Сюда нельзя'); break;
    case 'enemyAll': t = at(E.units, action.target); if (!t || !t.alive || t.away || t.thrall) return B.err('Сюда нельзя'); break;
    case 'ally': t = at(S.units, action.target); if (!t || !mine.includes(t)) return B.err('Только своя тянка на подиуме'); break;
    case 'allyOther': t = at(S.units, action.target); if (!t || t === u || !mine.includes(t)) return B.err('Только другая своя тянка на подиуме'); break;
    case 'fallen': t = at(S.units, action.target); if (!t || t.alive || t.queen) return B.err('Вернуть можно только упавшую'); break;
    default: break;
  }
  const block = abilityBlock(B, st, side, u, id, t);
  if (block) return B.err(block);

  B.setEnergy(st, side, seat, B.energyOf(st, side, seat) - cost);
  u.acted = true;
  u.acd[k] = A.cd || 0;
  if (A.once) (u.once ||= {})[id] = true;
  st.events.push({ t: 'ability', s: side, a: u.i, id, k, name: A.name, ...(t ? { d: A.target.startsWith('enemy') ? ds : side, ti: t.i } : {}) });
  const hitT = (x, power, o) => B.hit(st, side, u, x, power, 0, 'abhit', 0, o);
  // провокация со своим щитом — держится весь ход соперника, как у навыка Иконы; событие то же (taunt)
  const provoke = (shield = 0) => {
    u.taunt = true;
    u.tauntKeep = true;
    if (shield) B.addShield(st, u, (u.baseHp || u.maxHp) * shield);
    st.events.push({ t: 'taunt', s: side, a: u.i, shield: u.shield });
  };
  const shieldTo = (x, amt) => { if (B.addShield(st, x, amt)) st.events.push({ t: 'shield', s: side, u: x.i, shield: x.shield }); };
  const venom = (x, power) => { x.poison = A.turns; x.poisonDmg = Math.max(1, Math.round(B.baseDamage(st, u, x, power))); };
  const gain = (n) => {
    B.setEnergy(st, side, seat, Math.min(B.maxEnergyOf(st), B.energyOf(st, side, seat) + n));
    st.events.push({ t: 'inspire', s: side, a: u.i, n, energy: st.energy[side], ...(st.duo ? { en: [...st.duo.en[side]] } : {}) });
  };
  const stun = (x) => {
    x.emb = true;
    st.events.push({ t: 'stun', s: side, a: u.i, d: ds, ti: x.i });
  };

  switch (id) {
    // ---- Муза
    case 'regen': B.heal(st, side, t, t.maxHp * A.now, u); t.regen = A.turns; break;
    case 'cleanse':
      for (const x of mine) {
        if (x.mark) delete x.mark;
        if (x.blind) delete x.blind;
        x.emb = false;
        B.heal(st, side, x, x.maxHp * A.heal, u); // лечение само снимает яд и будит
      }
      break;
    case 'lullaby':
      if (t.queen) t.emb = true; // босс не засыпает: теряет действие, как от Смущения
      else t.sleep = A.turns;
      st.events.push({ t: 'sleep', s: side, d: ds, ti: t.i });
      break;
    case 'encore': B.repeat(st, side, seat, t); break;
    case 'poison': venom(t, A.power); break;
    case 'plague': for (const x of foes) venom(x, A.power); break;
    case 'heal2':
      for (const x of mine.filter((y) => y.hp < y.maxHp).sort(byHurt).slice(0, A.n)) B.heal(st, side, x, x.maxHp * A.heal, u);
      break;
    case 'vampire': {
      const was = t.hp;
      hitT(t, A.power);
      const got = was - t.hp;
      const x = B.fieldUnits(st, side).filter((y) => y.hp < y.maxHp).sort(byHurt)[0];
      if (got > 0 && x) B.heal(st, side, x, got, u, true);
      break;
    }
    case 'lifeswap': {
      const a = secondTarget(B, st, side, id, t);
      const sa = a.hp / a.maxHp, se = t.hp / t.maxHp;
      a.hp = Math.max(1, Math.round(se * a.maxHp));
      t.hp = Math.max(1, Math.round(sa * t.maxHp));
      B.cleanse(st, side, a);
      st.events.push({ t: 'lifeswap', s: side, u: a.i, hp: a.hp, d: ds, ti: t.i, thp: t.hp });
      break;
    }
    case 'revive': {
      clearStatus(t);
      delete t.gone; // пала в прошлом зале забега Бездны: снова падёт — уже в этом бою
      Object.assign(t, { alive: true, hp: Math.max(1, Math.round(t.maxHp * A.hp)), shield: 0, emb: false, taunt: false, acted: true });
      const n = S.field.length, per = st.duo ? n / 2 : n, lo = st.duo ? (t.o || 0) * per : 0;
      let slot = -1;
      for (let i = lo; i < lo + per; i++) if (S.field[i] === null) { slot = i; break; }
      S.reserve = S.reserve.filter((i) => i !== t.i);
      if (slot >= 0) S.field[slot] = t.i; else S.reserve.push(t.i);
      st.events.push({ t: 'revive', s: side, u: t.i, hp: t.hp, slot });
      break;
    }
    // ---- Звезда
    case 'double':
      for (let n = 0; n < A.hits && st.status === 'active' && u.alive; n++) {
        const x = t.alive ? t : B.enemyTargets(st, side)[0];
        if (!x) break;
        hitT(x, A.power);
      }
      break;
    case 'allin': {
      hitT(t, A.power);
      const pay = u.alive ? Math.min(u.hp - 1, Math.round(u.maxHp * A.self)) : 0;
      if (pay > 0) { u.hp -= pay; st.events.push({ t: 'selfhit', s: side, u: u.i, dmg: pay, hp: u.hp }); }
      break;
    }
    case 'pierce': hitT(t, A.power, { pierce: true }); break;
    case 'blind':
      hitT(t, A.power);
      if (t.alive) t.blind = true;
      break;
    case 'fan': {
      const x = secondTarget(B, st, side, id, t);
      hitT(t, A.power);
      if (x && x.alive && st.status === 'active' && u.alive) hitT(x, A.side);
      break;
    }
    case 'execute':
      if (!t.queen && !(t.barrier > 0) && t.hp <= t.maxHp * A.below) B.kill(st, side, u, t); // сквозь барьер Бездны — обычный удар
      else hitT(t, A.power);
      if (!t.alive && u.alive) u.again = true;
      break;
    case 'sniper': hitT(t, A.power); break;
    case 'meteor':
      (st.meteors ||= []).push({ s: side, slot: E.field.indexOf(t.i), power: A.power,
        from: { i: u.i, charm: u.charm, sty: u.sty, grace: u.grace, style: u.style, verse: u.verse, crit: u.crit, maxHp: u.maxHp, alive: false } });
      break;
    case 'starhour': u.starhour = true; break;
    case 'starfall':
      for (const x of foes) if (st.status === 'active' && x.alive) hitT(x, A.power);
      break;
    // ---- Икона
    case 'bash': {
      const before = u.dealtNow || 0;
      hitT(t, A.power);
      const got = (u.dealtNow || 0) - before;
      if (got > 0 && u.alive) shieldTo(u, got * A.shield);
      break;
    }
    case 'thorns': u.thorns = A.turns; provoke(A.shield); break;
    case 'ovation': u.ovation = A.turns; u.ovationLeft = A.max; provoke(A.shield); break;
    case 'cover': { // удар, и щит от нанесённого — самой раненой союзнице (никого — себе)
      const before = u.dealtNow || 0;
      hitT(t, A.power);
      const got = (u.dealtNow || 0) - before;
      const x = B.fieldUnits(st, side).filter((y) => y !== u).sort(byHurt)[0] || u;
      if (got > 0 && x.alive) shieldTo(x, got * A.shield);
      break;
    }
    case 'wall':
      for (const x of mine) shieldTo(x, (x.baseHp || x.maxHp) * A.shield);
      break;
    case 'revenge': {
      const base = B.baseDamage(st, u, t, A.min);
      B.flat(st, side, u, t, Math.max(1, Math.round(Math.max(base, Math.min(u.took || 0, base * A.cap)))), 'abhit');
      u.took = 0;
      break;
    }
    case 'reflect': u.reflect = A.n; delete u.mirror; provoke(); break; // своё «Отражение» — весь удар, не доля Зеркального доспеха Бездны
    case 'guard': u.guard = true; break;
    case 'judgment':
      for (const x of foes) if (st.status === 'active' && x.alive && x.dealtLast > 0) B.flat(st, side, u, x, x.dealtLast, 'abhit', { fx: true });
      break;
    case 'dome': // щит держится turns ходов соперника (обычный щит снимается в начале своего хода)
      // в отметке — id карты, которая поставила купол: у каноничных приёмов Mythic клиент рисует на картах свой след
      for (const x of mine) { shieldTo(x, (x.baseHp || x.maxHp) * A.shield); x.dome = u.id || true; if (A.turns > 1) x.shieldHold = A.turns - 1; }
      break;
    // ---- Бунтарка
    case 'steal': {
      const o = st.duo && st.duo.en[ds][1] > st.duo.en[ds][0] ? 1 : 0;
      const have = B.energyOf(st, ds, o);
      if (have > 0) {
        B.setEnergy(st, ds, o, have - A.n);
        st.events.push({ t: 'drain', s: side, d: ds, n: A.n, energy: st.energy[ds], ...(st.duo ? { en: [...st.duo.en[ds]] } : {}) });
      } else (st.debt ||= { A: 0, B: 0 })[ds] += A.n; // пусто — недополучит в свой следующий ход
      gain(A.n);
      break;
    }
    case 'stash': gain(A.n); break;
    case 'mark': t.mark = A.turns; break;
    case 'frame': B.hit(st, side, secondTarget(B, st, side, id, t), t, A.power, 0, 'abhit', 0, { fx: true, ff: true }); break;
    case 'kick': {
      const slot = E.field.indexOf(t.i);
      const r = E.reserve.find((i) => E.units[i].alive && (!st.duo || E.units[i].o === t.o));
      E.field[slot] = r;
      E.reserve = E.reserve.map((i) => (i === r ? t.i : i));
      clearStatus(t);
      Object.assign(t, { emb: false, taunt: false, tauntKeep: false, shield: 0 });
      st.events.push({ t: 'swap', s: ds, out: t.i, in: r, slot, kick: true });
      break;
    }
    case 'disarm':
      t.shield = 0; t.taunt = false; t.tauntKeep = false;
      stripBuffs(t);
      st.events.push({ t: 'guardbreak', s: side, a: u.i, d: ds, ti: t.i });
      hitT(t, A.power);
      break;
    case 'scandal':
      for (const x of [t, secondTarget(B, st, side, id, t)]) if (x && x.alive) stun(x);
      break;
    case 'kidnap':
      t.away = A.turns;
      t.taunt = false; t.tauntKeep = false;
      st.events.push({ t: 'away', s: side, d: ds, ti: t.i });
      break;
    case 'discord': {
      const x = secondTarget(B, st, side, id, t);
      B.hit(st, side, t, x, 1, 0, 'abhit', 0, { fx: true, ff: true });
      if (st.status === 'active') B.hit(st, side, x, t, 1, 0, 'abhit', 0, { fx: true, ff: true });
      break;
    }
    case 'riot': for (const x of foes) stun(x); break;
    default: break;
  }
  return B.ok();
}
