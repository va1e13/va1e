// ИИ соперника: перебирает все варианты хода для тянок на подиуме (до ~700 планов, со способностями — до нескольких
// тысяч), оценивает их по ожидаемому урону и пользе навыков, делает первое действие лучшего плана
// и пересчитывает заново — так он учитывает реальные броски кубика.

import { SKILLS, BATTLE, DUO, ABILITIES, ABYSS } from '../config.js';
import { applyAction, fieldUnits, enemyTargets, expectedDamage, other, skillCost, energyOf, posePower, critChance, cbDue, plainOnly } from './battle.js';
import { abilityCost, buffCount, secondTarget } from './abilities.js';

const byHurt = (a, b) => a.hp / a.maxHp - b.hp / b.maxHp;
const top = (list, n, f) => [...list].sort((a, b) => f(b) - f(a)).slice(0, n);
const VIEW = { fieldUnits, other }; // то, что нужно secondTarget от движка
// Во сколько раз ИИ ценит способность против своей прикидки ниже (1 — как посчитано). Подобрано расчётом
// tools/sim-abilities.js fit: при каком числе польза способности под ИИ наибольшая. SIM_ABK='{"poison":1.5}' — проба.
const AB_K0 = { regen: 1.5, lullaby: 1.5, encore: 1.5, lifeswap: 1.5, double: 1.5, execute: 1.5, meteor: 1.5, starfall: 1.5, steal: 1.5, kick: 1.5, frame: 1.5, reflect: 0.6, dome: 0.6, riot: 3.2 };
const AB_K = { ...AB_K0, ...JSON.parse(process.env.SIM_ABK || '{}') };
const K = (id) => AB_K[id] ?? 1;
// для расчётов: заменить множители на лету (пустой объект — вернуть подобранные)
export function setAbilityK(o) { for (const k of Object.keys(AB_K)) delete AB_K[k]; Object.assign(AB_K, AB_K0, o); }

// skills: false — без навыков (автоход игрока): только «Позировать» и замена
function optionsFor(st, side, u, skills = true) {
  const S = st.sides[side];
  const opts = [null];
  const canAct = u.alive && !u.acted && !u.away && !u.thrall && S.field.includes(u.i); // зачарованная (Бездна) не слушается
  if (!canAct) return opts;
  if (plainOnly(st, side, u)) skills = false; // Бездна: стражи и злодей при них — только удар
  if (!u.emb && !u.sleep) {
    const targets = enemyTargets(st, side, u);
    for (const t of targets) opts.push({ type: 'attack', u: u.i, target: t.i, cost: BATTLE.costs.attack });
    const cost = skillCost(st, side, u.role); // в Испытании правило может поднять цену навыков игрока
    if (skills && u.cd === 0) {
      if (u.role === 'star' || u.role === 'rebel') {
        for (const t of targets) opts.push({ type: 'skill', u: u.i, target: t.i, cost });
      } else if (u.role === 'icon') {
        opts.push({ type: 'skill', u: u.i, cost });
      } else if (u.role === 'muse') {
        const hurt = fieldUnits(st, side).filter((a) => a.hp < a.maxHp * 0.8 || a.emb || a.poison || a.sleep);
        if (SKILLS.muse.team) { if (hurt.length) opts.push({ type: 'skill', u: u.i, target: u.i, cost }); } // лечит всех — цель не нужна
        else for (const a of hurt) opts.push({ type: 'skill', u: u.i, target: a.i, cost });
      }
    }
    if (skills && u.ab?.length) abilityOptions(st, side, u, targets, opts);
  } else if (skills && u.emb && !u.sleep && u.ab?.some((id) => ABILITIES[id]?.evenEmb)) {
    abilityOptions(st, side, u, [], opts, true); // в Смущении — только то, что работает и в нём («Очищение»)
  }
  // в запас: раненая, в Смущении, спит или яд её добьёт (уход снимает состояния); королева с подиума не уходит
  const lead = st.abyss && side === 'B' && st.abyss.lead === u.i; // главарь Бездны держит подиум: в запасе его приёмы молчат
  if (!u.queen && !lead && (u.hp / u.maxHp < 0.35 || u.emb || u.sleep || (u.poison > 0 && u.poisonDmg * u.poison >= u.hp))) {
    for (const r of S.reserve) {
      const ru = S.units[r];
      if (st.duo && ru.o !== u.o) continue; // в бою 2 на 2 запас у каждого свой
      if (ru.alive && ru.hp / ru.maxHp > 0.6) opts.push({ type: 'swap', u: u.i, reserve: r, cost: BATTLE.costs.swap });
    }
  }
  return opts;
}

// Варианты способностей: цели — только осмысленные (не больше двух-трёх на способность), иначе перебор планов разрастается
// evenEmb — тянка в Смущении: только способности с такой пометкой
function abilityOptions(st, side, u, targets, opts, evenEmb = false) {
  const S = st.sides[side], E = st.sides[other(side)];
  const mine = fieldUnits(st, side), foes = fieldUnits(st, other(side)).filter((x) => !x.away && !x.thrall);
  const free = (x) => !x.acted && !x.emb && !x.sleep && !x.away;
  const have = energyOf(st, side, u.o);
  u.ab.forEach((id, k) => {
    const A = ABILITIES[id];
    if (!A || u.acd[k] > 0 || (A.once && u.once?.[id]) || (evenEmb && !A.evenEmb)) return;
    const base = { type: 'ability', u: u.i, k, id, cost: abilityCost(st, side, id) };
    const add = (t) => opts.push(t ? { ...base, target: t.i } : base);
    const each = (list) => { for (const t of list) add(t); };
    switch (id) {
      // ---- Муза
      case 'regen': each(top(mine.filter((x) => !x.regen && (x.hp < x.maxHp * 0.85 || x.poison || x.sleep)), 2, (x) => -x.hp / x.maxHp)); break;
      case 'cleanse': if (mine.some((x) => x.hp < x.maxHp * 0.85 || x.poison || x.sleep || x.emb || x.mark || x.blind)) add(); break;
      case 'lullaby': if (foes.length >= 2 || foes[0]?.queen) each(top(targets.filter((x) => !x.sleep && !x.emb), 2, (x) => x.charm)); break;
      case 'encore': each(top(mine.filter((x) => x !== u && (x.last || free(x))), 2, (x) => x.charm)); break;
      case 'poison': each(top(targets.filter((x) => !x.poison), 2, (x) => x.hp)); break;
      case 'plague': if (foes.some((x) => !x.poison)) add(); break;
      case 'heal2': if (mine.some((x) => x.hp < x.maxHp * 0.75 || x.poison || x.sleep)) add(); break;
      case 'lifeswap': if (mine.some((x) => x.hp < x.maxHp * 0.5)) each(top(targets.filter((x) => !x.queen), 2, (x) => x.hp / x.maxHp)); break;
      case 'revive': each(top(S.units.filter((x) => !x.alive && !x.queen), 1, (x) => x.charm)); break;
      // ---- удары с довеском: цель — как у обычного удара
      case 'vampire': case 'double': case 'allin': case 'blind': case 'fan': case 'execute': case 'bash': case 'cover': case 'revenge': case 'disarm': each(targets); break;
      case 'pierce': case 'meteor': each(foes); break;
      case 'sniper': each(E.units.filter((x) => x.alive && !x.away && !x.thrall && (foes.includes(x) || x.hp < x.maxHp * 0.7))); break;
      // ---- Икона
      // провокация со своим довеском: вторая на подиуме ничего не даёт — соперницы и так бьют одну
      case 'thorns': case 'ovation': case 'reflect': if (foes.length && !mine.some((x) => x.taunt || x.tauntKeep)) add(); break;
      case 'guard': if (!u.guard && foes.length) add(); break;
      case 'judgment': if (foes.some((x) => x.dealtLast > 0)) add(); break;
      case 'wall': case 'dome': if (foes.length) add(); break;
      // ---- Бунтарка
      case 'steal': if (have >= 1) add(); break;
      case 'stash': if (have < (st.duo ? DUO.maxEnergy : BATTLE.maxEnergy)) add(); break;
      case 'mark': each(targets.filter((x) => !x.mark)); break;
      case 'frame': if (foes.length >= 2) each(targets); break;
      case 'kick': each(top(targets.filter((x) => !x.queen && E.reserve.some((i) => E.units[i].alive && (!st.duo || E.units[i].o === x.o))), 2, (x) => x.charm + (x.taunt ? 1e6 : 0))); break;
      case 'scandal': each(top(targets.filter((x) => !x.emb && !x.sleep), 2, (x) => x.charm)); break;
      case 'kidnap': if (foes.length >= 2) each(top(targets.filter((x) => !x.queen), 2, (x) => x.charm)); break;
      case 'discord': if (foes.length >= 2) each(targets); break;
      case 'riot': if (foes.filter((x) => !x.emb && !x.sleep).length >= 2) add(); break;
      default: add(); // starhour, starfall
    }
  });
}

// Чего стоит навык Иконы «Все взгляды на меня» (11.11.2026, docs/balans-2026-11-11.md). Раньше ИИ ценил его постоянным
// числом (0,3 или 0,12 + щит) и почти не брал: за те же 2 Вдохновения два удара выходили дороже, а польза навыка Иконы
// под ИИ упала до +1,4 п.п. к шансу победы. Теперь — как ход соперника, который она отведёт: каждая соперница, что
// сможет ударить (жива после этого плана, не в Смущении), бьёт ту из наших на подиуме, по кому выгоднее (её оценкой:
// урон в долях Харизмы и добивание), а с провокацией — всех по Иконе, и первым урон принимает щит. Ценность — сколько
// потерь это снимает (может быть и меньше нуля: Икону добьют — тогда не берёт). Одна на подиуме (босс Испытания или
// последняя тянка) — провокации не от кого защищать, остаётся прежняя оценка.
// GUARD_K: прогноз завышает пользу (соперник не всегда бьёт, как в нём, а два удара сейчас вернее отведённых потом):
// польза навыка Иконы под ИИ при 0,2 / 0,35 / 0,5 / 0,6 / 0,8 / 1 / 1,4 — −0,7 / +0,6 / +2,6 / +3,3 / +3,7 / +2,2 / −2,6 п.п.
// (6 000 боёв на точку; прежняя постоянная оценка — +1,4)
// Бездна: ценность снятого Клейма (шанс «Ослепительно» на ход-два), яда на главаре с «Жаждой» (за его ход), выбитой
// стражницы, пока идёт отсчёт до Ярости (последней — ещё LAST), разбитого барьера и навыка, потраченного до кражи
const BRAND_V = 0.1, THIRST_V = 0.08, SENTRY_V = 0.35, SENTRY_LAST = 1.5, POP_V = 0.45, THEFT_V = 0.12;
const GUARD_K = Number(process.env.SIM_GUARD ?? 0.7);
// «Отлив» (Тарталья): какую долю удара босса по помеченной получат остальные на подиуме стороны side (0 — приёма нет)
const ripK = (st, side) => (side === 'A' && st.trial?.move?.kind === 'riptide' ? st.trial.move.splash || 0 : 0);
const RIP_SWAP = 0.6; // помеченная ушла в запас: волна в следующий ход босса скорее всего не случится — с поправкой на «может и не бить её»
// Бездна: какие приёмы главаря придут в его следующий ход — Заряд (по всем на подиуме) и Казнь (по самой раненой,
// провокация забирает) — их урон прогноз защиты добавляет к ударам соперниц
function abyssThreat(st, side) {
  const Y = st.abyss;
  if (!Y || Y.naive || side !== 'A' || Y.lead === null) return null;
  const L = st.sides.B.units[Y.lead];
  if (!L || !L.alive || !st.sides.B.field.includes(L.i)) return null;
  return {
    L,
    charge: Y.cb.includes('charge') && Y.charge === ABYSS.cb.charge.every - 1 ? ABYSS.cb.charge.power : 0,
    doom: Y.cb.includes('doom') && cbDue('doom', Y.n + 1) ? ABYSS.cb.doom.power : 0,
  };
}
const mostHurt = (list) => list.reduce((x, y) => (y.hp / y.maxHp < x.hp / x.maxHp ? y : x), list[0]);
function guardValue(st, side, g, enemyHp, stunned) {
  const mine = fieldUnits(st, side);
  if (mine.length < 2) return (g.hp / g.maxHp > 0.5 ? 0.3 : 0.12) + SKILLS.icon.shield * 0.4;
  const foes = fieldUnits(st, other(side)).filter((e) => (enemyHp.get(e.i) ?? 1) > 0 && !stunned.has(e.i) && !e.emb && !e.sleep && !e.away && !e.thrall)
    .sort((x, y) => y.charm - x.charm);
  if (!foes.length) return 0;
  const avg = mine.reduce((a, u) => a + u.charm, 0) / mine.length;
  const w = (t) => 0.6 + 0.4 * (t.charm / avg) + (t.role === 'muse' ? 0.15 : 0);
  const den = (t) => t.baseHp || t.maxHp; // босс считает свою Харизму как обычная тянка, без множителя ступени
  const lossOf = (t, took, left) => w(t) * (Math.min(left, took) / den(t)) + (took >= left ? w(t) * 0.8 : 0);
  const hits = (e) => (e.queen ? 2 : 1); // босс действует несколько раз за ход
  const pose = posePower(st); // соперницы в прогнозе бьют обычными ударами
  // без навыка: соперницы по очереди бьют, по кому выгоднее
  const left = new Map(mine.map((u) => [u.i, u.hp]));
  // «Отлив»: удар босса по помеченной t заденет остальных на подиуме
  const rk = ripK(st, side);
  const wave = (e, t, d) => (rk && e.queen && t.riptide ? mine.reduce((a, x) => a + (x !== t && left.get(x.i) > 0 ? lossOf(x, d * rk, left.get(x.i)) : 0), 0) : 0);
  let without = 0;
  for (const e of foes) {
    let best = null, bv = -1;
    for (const t of mine) {
      const l = left.get(t.i);
      if (l <= 0) continue;
      const v = lossOf(t, expectedDamage(e, t, pose) * hits(e), l) + wave(e, t, expectedDamage(e, t, pose) * hits(e));
      if (v > bv) { bv = v; best = t; }
    }
    if (!best) break;
    without += bv;
    left.set(best.i, left.get(best.i) - expectedDamage(e, best, pose) * hits(e));
  }
  // Бездна: Казнь в следующий ход главаря — без провокации по самой раненой, с ней — по Иконе
  const T = abyssThreat(st, side);
  let doomOnG = 0;
  if (T && T.doom) {
    const x = mostHurt(mine.filter((t) => !t.thrall && left.get(t.i) > 0));
    if (x) without += lossOf(x, expectedDamage(T.L, x, T.doom), left.get(x.i));
    doomOnG = expectedDamage(T.L, g, T.doom);
  }
  // с навыком: все — по Иконе, сначала щит
  const shield = (g.baseHp || g.maxHp) * SKILLS.icon.shield * (BATTLE.heat && !st.trial && st.turn >= BATTLE.heat.from ? BATTLE.heat.shield ?? 1 : 1);
  const total = foes.reduce((a, e) => a + expectedDamage(e, g, pose) * hits(e), 0) + doomOnG;
  // помеченная Отливом Икона соберёт удары босса на себя — и волну по остальным тоже
  const waveOnG = g.riptide && rk ? foes.reduce((a, e) => a + (e.queen ? wave(e, g, expectedDamage(e, g, pose) * hits(e)) : 0), 0) : 0;
  const withSkill = (total > shield ? lossOf(g, total - shield, g.hp) : 0) + waveOnG;
  return GUARD_K * (without - withSkill);
}

// Способности, которые работают в ход соперника («Шипы», «Отражение», «Страж», «Прикрытие», «Оковы»…): чего они
// стоят, решает тот же прогноз, что и у навыка Иконы, — кого и на сколько ударят, если ничего не делать.
function defense(st, side, list, enemyHp, stunned, slept) {
  const mine = fieldUnits(st, side);
  const foes = fieldUnits(st, other(side)).filter((e) => (enemyHp.get(e.i) ?? 1) > 0 && !stunned.has(e.i) && !slept.has(e.i) && !e.emb && !e.sleep && !e.away && !e.thrall && !e.blind)
    .sort((x, y) => y.charm - x.charm);
  const avg = mine.reduce((a, u) => a + u.charm, 0) / Math.max(1, mine.length);
  const w = (t) => 0.6 + 0.4 * (t.charm / avg) + (t.role === 'muse' ? 0.15 : 0);
  const den = (t) => t.baseHp || t.maxHp;
  const lossOf = (t, took, left) => (took <= 0 ? 0 : w(t) * (Math.min(left, took) / den(t)) + (took >= left ? w(t) * 0.8 : 0));
  const hits = (e) => (e.queen ? 2 : 1);
  const pose = posePower(st);
  const dmgTo = (e, t) => expectedDamage(e, t, pose) * hits(e);
  const life = (t) => t.hp + t.shield;
  const left = new Map(mine.map((u) => [u.i, life(u)]));
  const took = new Map(mine.map((u) => [u.i, 0]));
  const by = new Map(mine.map((u) => [u.i, []]));
  const taunters = mine.filter((t) => t.taunt || t.tauntKeep);
  for (const e of foes) {
    const can = taunters.length ? taunters : mine;
    let best = null, bv = -1;
    for (const t of can) {
      const l = left.get(t.i);
      if (l <= 0) continue;
      const v = lossOf(t, dmgTo(e, t), l);
      if (v > bv) { bv = v; best = t; }
    }
    if (!best) continue;
    took.set(best.i, took.get(best.i) + dmgTo(e, best));
    by.get(best.i).push(e);
    left.set(best.i, left.get(best.i) - dmgTo(e, best));
  }
  const T = abyssThreat(st, side); // Бездна: Заряд и Казнь главаря
  if (T) {
    const pod = mine.filter((t) => !t.thrall);
    if (T.charge) for (const t of pod) took.set(t.i, took.get(t.i) + expectedDamage(T.L, t, T.charge));
    if (T.doom && pod.length) { const t = taunters[0] || mostHurt(pod); took.set(t.i, took.get(t.i) + expectedDamage(T.L, t, T.doom)); }
  }
  let without = 0; // потери без способности
  for (const t of mine) without += lossOf(t, took.get(t.i), life(t));
  let sum = 0;
  for (const d of list) {
    const g = d.u;
    const onG = foes.reduce((s, e) => s + dmgTo(e, g), 0); // если все ударят по Иконе
    let v = 0;
    switch (d.id) {
      // провокация без щита: все удары — в неё
      case 'thorns': case 'ovation': { // провокация со своим щитом: все удары — в неё
        const A = ABILITIES[d.id], shd = (g.baseHp || g.maxHp) * A.shield;
        v = mine.length > 1 ? GUARD_K * (without - lossOf(g, Math.max(0, onG - shd), life(g))) : 0.1;
        v += d.id === 'thorns' ? foes.reduce((s, e) => s + Math.min(1, A.back * dmgTo(e, g) / e.maxHp), 0) * 0.7 : 0.2 * Math.min(A.max, foes.length);
        break;
      }
      case 'reflect': { // первые удары возвращаются; соперник пошлёт вперёд самых слабых
        if (!foes.length) break;
        const order = [...foes].sort((x, y) => x.charm - y.charm), n = ABILITIES[d.id].n;
        const back = order.slice(0, n).reduce((s, e) => s + Math.min(1, dmgTo(e, g) / e.maxHp), 0) * 0.7;
        const rest = order.slice(n).reduce((s, e) => s + dmgTo(e, g), 0);
        v = (mine.length > 1 ? GUARD_K * (without - lossOf(g, rest, life(g))) : 0.1) + back;
        break;
      }
      case 'guard': // отвечает ударом каждой, кто ударит
        v = foes.reduce((s, e) => s + Math.min(1, expectedDamage(g, e, pose) / e.maxHp) * hits(e), 0) * 0.75;
        break;
      case 'cover': { // щит d.amt самой раненой: сколько потерь он снимет
        const t = d.t, got = took.get(t.i);
        v = got > 0 ? GUARD_K * (lossOf(t, got, life(t)) - lossOf(t, Math.max(0, got - d.amt), life(t))) : 0.03;
        break;
      }
      case 'wall': case 'dome':
        for (const t of mine) {
          const got = took.get(t.i), shd = (t.baseHp || t.maxHp) * ABILITIES[d.id].shield;
          v += GUARD_K * (lossOf(t, got, life(t)) - lossOf(t, Math.max(0, got - shd), life(t)));
        }
        if (ABILITIES[d.id].turns > 1) v *= 1 + 0.7 * (ABILITIES[d.id].turns - 1); // держится не один ход
        break;
      default: break;
    }
    sum += v * K(d.id);
  }
  return sum;
}

// В каком порядке идут действия плана: подготовка → удары → способности-удары → навыки и контроль → лечение и защита
// → «На бис» → замена. Без способностей — как раньше: удары, навыки, замена.
const AB_ORDER = { mark: -2, starhour: -2, steal: -2, stash: -2, kick: -1.5, disarm: -1,
  lullaby: 1.1, scandal: 1.1, riot: 1.1, kidnap: 1.1,
  regen: 1.3, cleanse: -0.5, heal2: 1.3, lifeswap: 1.3, revive: 1.3, thorns: 1.3, ovation: 1.3, reflect: 1.3, guard: 1.3, wall: 1.3, dome: 1.3,
  encore: 1.6 };
const orderOf = (a) => (a.type === 'attack' ? 0 : a.type === 'skill' ? 1 : a.type === 'swap' ? 2 : AB_ORDER[a.id] ?? 0.5);
const SLEEP_V = 0.5; // сон соперницы; Смущение — 0,35

// energy — сколько Вдохновения у того, кто ходит (в бою 2 на 2 — у одного игрока стороны)
export function evaluate(st, side, plan, energy = st.energy[side]) {
  const S = st.sides[side];
  const E = st.sides[other(side)];
  const enemies = fieldUnits(st, other(side)).filter((u) => !u.thrall); // зачарованную (Бездна) соперница не бьёт
  const avgCharm = enemies.reduce((a, u) => a + u.charm, 0) / Math.max(1, enemies.length);
  const hp = new Map(enemies.map((u) => [u.i, u.hp + u.shield + (u.barrier || 0)])); // барьер главаря Бездны — тоже запас
  // Бездна: ответы игрока на приёмы главаря. naive — только у симуляции (tools/sim-abyss.js): игрок, который приёмы не
  // учитывает («тупая сила»); игра его не ставит
  const AY = st.abyss && side === 'A' && !st.abyss.naive ? st.abyss : null;
  const brandV = AY ? BRAND_V : 0; // снятое лечением Клеймо ценит только тот, кто играет под приёмы
  // кто приёмы не учитывает, бьёт и в «Зеркальный доспех» как обычно: первые удары по соперницам вернутся (только симуляция)
  const blindMirror = st.abyss && side === 'A' && st.abyss.naive && st.abyss.cb.includes('mirror');
  // Чума (pest.all): первое лечение плана снимает яд со всех своих — ценит тот, кто играет под приёмы
  let pestAll = AY && ABYSS.cb.pest.all && AY.cb.includes('pest')
    ? S.units.reduce((v, x) => v + (x.alive && x.poison > 0 ? Math.min(1, (x.poisonDmg * x.poison) / x.maxHp) * 0.6 : 0), 0) : 0;
  const cureAll = () => { const v = pestAll; pestAll = 0; return v; };
  let sentries = AY && AY.cb.includes('guards') ? st.sides.B.units.filter((x) => x.sentry && x.alive).length : 0;
  const barLeft = new Map();
  const weight = (t) => 0.6 + 0.4 * (t.charm / avgCharm) + (t.role === 'muse' ? 0.15 : 0);
  // Испытание за игрока (авто): победа — Харизма королевы, урон по ней ценится как по обычной тянке, а не долей
  // её большой Харизмы, и её нокаут — это победа. Королева за свою сторону ведёт себя как обычно.
  const boss = st.trial && side === 'A';
  const share = (t, dealt) => dealt / (boss && t.queen ? t.maxHp / Math.max(1, st.trial.hpMult || 1) : t.maxHp);
  let value = 0;
  let spent = 0;
  let guard = null;
  const stunned = new Set();

  // ---- способности: что уже учтено по ходу плана
  const hasAb = plan.some((a) => a && a.type === 'ability');
  const X = { reflect: new Map(), woke: new Set(), strip: new Set(), slept: new Set() };
  const marked = new Set(); // «Мишень» этого плана действует на его же удары
  if (hasAb) for (const a of plan) if (a && a.type === 'ability' && a.id === 'mark') marked.add(a.target);
  const sh = new Map(); // щиты соперниц, оставшиеся по ходу плана
  const shOf = (t) => (sh.has(t.i) ? sh.get(t.i) : t.shield);
  const hpNow = (t) => (hp.has(t.i) ? hp.get(t.i) : t.hp + t.shield + (t.barrier || 0)); // соперница в запасе («Снайпер») в таблицу попадает здесь
  const warden = enemies.find((e) => e.guard && !e.emb && !e.sleep && !e.away) || null; // «Страж» соперника ответит на каждый удар
  let last = 0; // сколько Харизмы (без щита) снял последний удар — «Вампиризм»

  // Урон d приходит по t: Харизма, выбивание, чем ответит цель. u — кто бьёт (null — урон не от удара)
  const land = (u, t, d, o) => {
    const before = hpNow(t);
    if (before <= 0) return; // добивать уже упавшую бессмысленно
    const pool = o.pierce ? before - Math.min(shOf(t), before) : before; // пробивной удар: щит не в счёт
    const dealt = Math.min(pool, d);
    const down = pool - dealt <= 0;
    hp.set(t.i, down ? 0 : before - dealt);
    if (o.pierce) last = dealt;
    else { const s0 = shOf(t), a = Math.min(s0, dealt); if (s0 > 0) sh.set(t.i, s0 - a); last = dealt - a; }
    value += weight(t) * share(t, dealt) * (boss && t.queen ? 1.5 : 1);
    if (down) value += boss && t.queen ? 50 : weight(t) * 0.8;
    if (AY) {
      if (down && t.sentry && sentries > 0) value += --sentries === 0 ? SENTRY_LAST : SENTRY_V; // последняя — Ярости не будет
      if (t.barrier > 0) { // разбитый барьер: главарь в Смущении и без +1 Вдохновения
        const b0 = barLeft.has(t.i) ? barLeft.get(t.i) : t.barrier;
        if (b0 > 0) { barLeft.set(t.i, Math.max(0, b0 - dealt)); if (dealt >= b0) value += POP_V * weight(t); }
      }
    }
    else if ((t.sleep > 0 || X.slept.has(t.i)) && dealt > 0 && !X.woke.has(t.i)) { X.woke.add(t.i); value -= SLEEP_V * weight(t) * 0.8; } // разбудим
    if (u && !o.fx) {
      if (!X.strip.has(t.i)) {
        if (t.thorns > 0) value -= ABILITIES.thorns.back * dealt / u.maxHp; // шипы вернут половину
        if (t.ovation > 0 && t.ovationLeft > 0) value -= 0.18; // овации: сопернику +1 Вдохновение
      }
      if (warden && !X.strip.has(warden.i) && hpNow(warden) > 0) value -= Math.min(1, expectedDamage(warden, u, posePower(st)) / u.maxHp) * 0.8; // «Страж» ответит
    }
  };
  // Удар u по t0 силой power; o.flat — урон задан числом («Возмездие», «Суд», «Раздор», «Подстава»)
  const strike = (u, t0, power, critBonus = 0, o = {}) => {
    last = 0;
    let t = t0, d = o.flat;
    if (d === undefined) {
      if (u.blind) return; // ослеплена: удар уйдёт мимо
      const amp = t.mark > 0 || marked.has(t.i) ? ABILITIES.mark.mult : 1;
      d = expectedDamage(u, t, power * amp, critBonus);
      if (t.reflect && !blindMirror && !X.strip.has(t.i) && (X.reflect.get(t.i) || 0) < t.reflect) { // «Отражение»: первые удары вернутся — теряем свою Харизму
        X.reflect.set(t.i, (X.reflect.get(t.i) || 0) + 1);
        // Зеркальный доспех Бездны (t.mirror): возвращается доля, остальное доходит до цели (06.12.2026, пункт 1а)
        const F = t.mirror > 0 && t.mirror < 1 ? t.mirror : 1, back = d * F;
        value -= Math.min(back, u.hp) / u.maxHp + (back >= u.hp ? 0.8 : 0);
        if (F >= 1) return;
        d -= back;
      }
    }
    land(u, t, d, o);
    // «Отлив» (Тарталья): его удар по помеченной задевает остальных на подиуме
    if (u?.queen && t.riptide && o.flat === undefined && side === 'B' && st.trial?.move?.kind === 'riptide') {
      const k = st.trial.move.splash || 0, l0 = last;
      for (const e of enemies) if (e !== t && !e.away) land(null, e, d * k, { fx: true });
      last = l0;
    }
  };
  // чего стоит ещё один обычный удар u — по лучшей цели из оставшихся
  const poseV = (u) => {
    let best = 0;
    for (const t of enemyTargets(st, side, u)) {
      const left = hpNow(t);
      if (left <= 0) continue;
      const d = expectedDamage(u, t, posePower(st));
      const v = weight(t) * share(t, Math.min(left, d)) + (d >= left ? weight(t) * 0.8 : 0);
      if (v > best) best = v;
    }
    return best;
  };
  // удар или навык-удар из плана (и его повтор «На бис»)
  const doHit = (u, a) => {
    const t = E.units[a.target];
    const sk = SKILLS[u.role];
    const power = a.type === 'skill' ? sk.power : posePower(st);
    if (hpNow(t) <= 0) return; // добивать уже упавшую бессмысленно
    strike(u, t, power, a.type === 'skill' ? sk.critBonus || 0 : 0);
    if (a.type === 'skill' && u.role === 'rebel') {
      stunned.add(t.i);
      if (SKILLS.rebel.breakGuard) value += (t.shield / t.maxHp) * weight(t) + (t.taunt ? 0.3 : 0); // сломанная поза
      if (SKILLS.rebel.drain) value += 0.25 * Math.min(SKILLS.rebel.drain, st.energy[other(side)]); // минус Вдохновение сопернице
    }
  };
  const healV = (x, amt) => {
    const healed = Math.min(x.maxHp - x.hp, amt);
    return (healed / x.maxHp) * (x.hp / x.maxHp < 0.4 ? 1.2 : 0.5) + (x.poison ? 0.2 : 0) + (x.sleep ? 0.3 : 0) + (x.brand ? brandV : 0) + cureAll();
  };
  // «Отлив»: помеченная уходит в запас — два удара босса по ней в его ход не заденут остальных на подиуме
  const ripSwapV = (u) => {
    const k = ripK(st, side), q = k ? E.units.find((x) => x.queen && x.alive) : null;
    if (!q) return 0;
    const d = expectedDamage(q, u, posePower(st)) * 2 * k;
    return fieldUnits(st, side).reduce((a, x) => a + (x !== u ? Math.min(1, d / x.maxHp) * RIP_SWAP : 0), 0);
  };
  // яд на t: сколько снимет за свои ходы (с поправкой: лечение и запас снимают, цель могут выбить раньше)
  const venomV = (u, t, A) => {
    const per = expectedDamage(u, t, A.power) / (1 + critChance(u) * (BATTLE.critMult - 1));
    const left = Math.max(0, hpNow(t) - shOf(t)), tot = Math.min(left, per * A.turns);
    const cure = enemies.some((e) => e.role === 'muse') ? 0.7 : 1; // Муза соперника снимет
    const thirst = AY && t.thirst > 0 && !t.poison ? THIRST_V * A.turns : 0; // Бездна: под ядом «Жажда» не лечит
    return (weight(t) * share(t, tot) * 0.8 + (left > 0 && per * A.turns >= left ? weight(t) * 0.3 : 0) + thirst) * cure;
  };

  const acts = hasAb ? plan.filter(Boolean).sort((x, y) => orderOf(x) - orderOf(y)) : plan;
  const planned = new Map(); // кто что делает в этом плане — для «На бис» и «Благословения»
  if (hasAb) for (const a of plan) if (a && (a.type === 'attack' || a.type === 'skill')) planned.set(a.u, a);
  const guards = []; // способности на ход соперника — их оценка в конце, по прогнозу
  let hour = null, again = null;
  let taunting = fieldUnits(st, side).some((x) => x.taunt || x.tauntKeep) ? 1 : 0; // сколько провокаций у стороны с этим планом
  let shields = 0; // сколько щитов команде («Заслон», «Купол», «Прикрытие») в этом плане

  for (const a of acts) {
    if (!a) continue;
    spent += a.cost;
    const u = S.units[a.u];
    if (a.type === 'attack' || (a.type === 'skill' && (u.role === 'star' || u.role === 'rebel'))) {
      doHit(u, a);
    } else if (a.type === 'skill' && u.role === 'icon') {
      guard = u; // её ценность — в конце: нужно знать, кого этот план выбьет и кого Смутит
    } else if (a.type === 'skill' && u.role === 'muse') {
      for (const t of SKILLS.muse.team ? fieldUnits(st, side) : [S.units[a.target]]) {
        const healed = Math.min(t.maxHp - t.hp, t.maxHp * SKILLS.muse.heal);
        value += (healed / t.maxHp) * (t.hp / t.maxHp < 0.4 ? 1.2 : 0.5) + (t.emb ? 0.3 : 0) + (t.poison ? 0.2 : 0) + (t.sleep ? 0.3 : 0) + (t.brand ? brandV : 0) + cureAll();
      }
      if (SKILLS.muse.inspire) value += 0.15 * SKILLS.muse.inspire; // вернувшееся Вдохновение — как оставленное про запас
    } else if (a.type === 'swap') {
      const r = S.units[a.reserve];
      value += (r.hp / r.maxHp - u.hp / u.maxHp) * 0.5 + (u.hp / u.maxHp < 0.25 ? 0.3 : 0) + (u.emb ? 0.2 : 0)
        + (u.sleep ? 0.25 : 0) + (u.poison ? Math.min(1, u.poisonDmg * u.poison / u.maxHp) * 0.6 : 0) + (u.riptide ? ripSwapV(u) : 0);
    } else if (a.type === 'ability') {
      const A = ABILITIES[a.id];
      const t = a.target === undefined ? null : A.target.startsWith('enemy') ? E.units[a.target] : S.units[a.target];
      const v0 = value; // всё, что способность прибавит к оценке, умножится на её K
      switch (a.id) {
        // ---- Муза
        case 'regen': value += healV(t, t.maxHp * A.now) + Math.min(A.pct * A.turns, Math.max(0, 1 - t.hp / t.maxHp - A.now) + 0.2) * 0.4; break;
        case 'cleanse': {
          // Смущение держится только этот ход: снять его стоит столько, сколько тянок после этого успеют сходить —
          // не больше, чем останется Вдохновения (сама Муза своё действие тратит на «Очищение»)
          let freed = 0;
          for (const x of fieldUnits(st, side)) {
            const healed = Math.min(x.maxHp - x.hp, x.maxHp * A.heal);
            value += (healed / x.maxHp) * (x.hp / x.maxHp < 0.4 ? 1.2 : 0.5) + (x.poison ? 0.2 : 0) + (x.sleep ? 0.3 : 0) + (x.mark ? 0.15 : 0) + (x.blind ? 0.2 : 0) + (x.brand ? brandV : 0) + cureAll();
            if (x !== u && x.emb && !x.acted && !x.away && !planned.has(x.i)) freed++;
          }
          value += Math.min(freed, Math.max(0, energy - plan.reduce((n, p) => n + (p ? p.cost : 0), 0))) * 0.33;
          break;
        }
        case 'lullaby': X.slept.add(t.i); value += (t.queen ? 0.35 : SLEEP_V * (enemies.length >= 2 ? 1 : 0.3)) * weight(t); break;
        case 'encore': {
          const x = S.units[a.target], p = planned.get(a.target) || (x.last ? { type: x.last.type, target: x.last.target } : null);
          if (!p) break;
          if (p.type === 'attack' || x.role === 'star' || x.role === 'rebel') doHit(x, p);
          else if (x.role === 'muse') value += 0.25;
          break;
        }
        case 'poison': value += venomV(u, t, A); break;
        case 'plague': for (const x of enemies) if (!x.poison && !x.away && hpNow(x) > 0) value += venomV(u, x, A); break;
        case 'heal2':
          for (const x of fieldUnits(st, side).filter((y) => y.hp < y.maxHp).sort(byHurt).slice(0, A.n)) value += healV(x, x.maxHp * A.heal);
          break;
        case 'vampire': {
          if (hpNow(t) <= 0) break;
          strike(u, t, A.power);
          const x = fieldUnits(st, side).filter((y) => y.hp < y.maxHp).sort(byHurt)[0];
          if (x && last > 0) value += healV(x, last);
          break;
        }
        case 'lifeswap': { // самая раненая своя и соперница меняются запасом Харизмы
          const x = secondTarget(VIEW, st, side, 'lifeswap', t);
          if (!x || hpNow(t) <= 0) break;
          const sa = x.hp / x.maxHp, se = Math.max(0, hpNow(t) - shOf(t)) / t.maxHp;
          if (se <= sa) break;
          value += (se - sa) * (1 + weight(t)) * 0.9;
          hp.set(t.i, sa * t.maxHp + shOf(t));
          break;
        }
        case 'revive': {
          const all = S.units.filter((x) => x.alive);
          value += 0.55 + 0.45 * t.charm / (all.reduce((s, x) => s + x.charm, 0) / Math.max(1, all.length));
          break;
        }
        // ---- Звезда
        case 'double':
          for (let n = 0; n < A.hits; n++) {
            const x = hpNow(t) > 0 ? t : enemyTargets(st, side, u).find((y) => hpNow(y) > 0);
            if (!x) break;
            strike(u, x, A.power);
          }
          break;
        case 'allin': // вдвое сильнее, но четверть своей Харизмы — долой
          if (hpNow(t) <= 0) break;
          strike(u, t, A.power);
          value -= A.self * 0.7 + (u.hp / u.maxHp < 0.4 ? 0.35 : 0);
          break;
        case 'pierce': if (hpNow(t) > 0) strike(u, t, A.power, 0, { pierce: true }); break;
        case 'blind':
          if (hpNow(t) <= 0) break;
          strike(u, t, A.power);
          if (hpNow(t) > 0 && !t.emb && !t.sleep && !stunned.has(t.i)) value += (t.role === 'star' ? 0.32 : t.role === 'rebel' ? 0.25 : 0.15) * weight(t);
          break;
        case 'fan': {
          const x = secondTarget(VIEW, st, side, 'fan', t);
          if (hpNow(t) > 0) strike(u, t, A.power);
          if (x && hpNow(x) > 0) strike(u, x, A.side);
          break;
        }
        case 'execute': {
          if (hpNow(t) <= 0) break;
          const pool = hpNow(t) - Math.min(shOf(t), hpNow(t));
          if (!t.queen && pool <= t.maxHp * A.below) {
            value += weight(t) * share(t, pool);
            value += weight(t) * 0.8;
            hp.set(t.i, 0);
          } else strike(u, t, A.power);
          if (hpNow(t) <= 0) again = u;
          break;
        }
        case 'sniper': if (hpNow(t) > 0) strike(u, t, A.power); break;
        case 'meteor': { // упадёт через ход: соперник может увести цель
          const d = expectedDamage(u, t, A.power), left = hpNow(t);
          value += 0.5 * (weight(t) * share(t, Math.min(left, d)) + (d >= left ? weight(t) * 0.8 : 0));
          break;
        }
        case 'starhour': hour = u; break;
        case 'starfall': for (const x of enemies) if (!x.away && hpNow(x) > 0) strike(u, x, A.power); break;
        // ---- Икона
        case 'bash': if (hpNow(t) > 0) { strike(u, t, A.power); value += 0.05; } break;
        case 'cover': { // удар, и щит самой раненой союзнице на столько же
          if (hpNow(t) <= 0) break;
          const before = hpNow(t);
          strike(u, t, A.power);
          const x = fieldUnits(st, side).filter((y) => y !== u).sort(byHurt)[0] || u;
          shields += 1;
          guards.push({ id: 'cover', u, t: x, amt: (before - hpNow(t)) * A.shield });
          break;
        }
        case 'thorns': case 'ovation': case 'reflect': taunting += 1; guards.push({ id: a.id, u }); break;
        case 'guard': guards.push({ id: a.id, u }); break;
        case 'wall': case 'dome': shields += 1; guards.push({ id: a.id, u }); break;
        case 'revenge': {
          if (hpNow(t) <= 0) break;
          const base = expectedDamage(u, t, A.min) / (1 + critChance(u) * (BATTLE.critMult - 1));
          strike(u, t, 0, 0, { flat: Math.max(base, Math.min(u.took || 0, base * A.cap)) });
          break;
        }
        case 'judgment': for (const x of enemies) if (!x.away && hpNow(x) > 0 && x.dealtLast > 0) strike(null, x, 0, 0, { flat: x.dealtLast, fx: true }); break;
        // ---- Бунтарка
        case 'steal': value += 0.27; spent -= A.n; break; // Вдохновение вернулось
        case 'stash': value += 0.05; spent -= A.n; break;
        case 'mark': value += 0.08; break; // остальное — усиленные удары этого же плана
        case 'frame': {
          const x = secondTarget(VIEW, st, side, 'frame', t);
          if (x && hpNow(t) > 0) strike(null, t, 0, 0, { flat: expectedDamage(x, t, A.power), fx: true });
          break;
        }
        case 'kick':
          value += 0.3 * weight(t) + (t.taunt ? 0.3 : 0) + 0.1 * buffCount(t) + weight(t) * (shOf(t) / t.maxHp) * 0.3;
          hp.set(t.i, 0); // на подиуме её больше нет: бить некого
          break;
        case 'disarm': {
          const s0 = shOf(t);
          X.strip.add(t.i);
          if (s0 > 0) { hp.set(t.i, hpNow(t) - s0); sh.set(t.i, 0); }
          value += weight(t) * (s0 / t.maxHp) * 0.5 + (t.taunt ? 0.25 : 0) + 0.12 * buffCount(t);
          if (hpNow(t) > 0) strike(u, t, A.power);
          break;
        }
        case 'scandal':
          for (const x of [t, secondTarget(VIEW, st, side, 'scandal', t)]) if (x && hpNow(x) > 0 && !x.emb) stunned.add(x.i);
          break;
        case 'kidnap': // два хода её нет: не ходит, но и не ударить
          if (hpNow(t) <= 0) break;
          value += 0.55 * weight(t);
          X.slept.add(t.i);
          hp.set(t.i, 0);
          break;
        case 'discord': {
          const x = secondTarget(VIEW, st, side, 'discord', t);
          if (!x) break;
          if (hpNow(x) > 0) strike(null, x, 0, 0, { flat: expectedDamage(t, x, 1), fx: true });
          if (hpNow(t) > 0) strike(null, t, 0, 0, { flat: expectedDamage(x, t, 1), fx: true });
          break;
        }
        case 'riot':
          for (const x of enemies) if (!x.away && hpNow(x) > 0 && !x.emb && !x.sleep) stunned.add(x.i);
          value += 0.15; // соперник пропускает ход целиком
          break;
        default: break;
      }
      if (K(a.id) !== 1) value = v0 + (value - v0) * K(a.id);
    }
  }
  for (const i of stunned) if (hp.get(i) > 0) value += 0.35 * weight(E.units[i]);
  // Бездна: в следующий ход главарь крадёт готовые навыки — потраченный сейчас не пропадёт
  if (AY && AY.cb.includes('theft') && cbDue('theft', AY.n + 1)) value += THEFT_V * plan.filter((a) => a && (a.type === 'skill' || a.type === 'ability')).length;
  if (guard) value += guardValue(st, side, guard, hp, stunned);
  if (guards.length) value += defense(st, side, guards, hp, stunned, X.slept);
  // две провокации в один ход (способность и навык Иконы или две способности) — вторая впустую
  if (guards.length && taunting + (guard ? 1 : 0) > 1) value -= 0.6 * (taunting + (guard ? 1 : 0) - 1);
  // и несколько защит разом: каждая считалась по одному и тому же прогнозу — оставляем одну
  const prot = shields + taunting + (guard ? 1 : 0);
  if (shields && prot > 1) value -= 0.4 * (prot - 1);
  // «Добивание» выбило цель — Звезда ходит ещё раз; «Звёздный час» — её удары по очереди на всё, что осталось
  if (again && energy - spent >= 1) { value += poseV(again) * 0.8 * K('execute'); spent += 1; }
  if (hour) {
    const v0 = value;
    while (energy - spent >= 1) {
      let best = null, bv = 0;
      for (const t of enemyTargets(st, side, hour)) {
        const l = hpNow(t);
        if (l <= 0) continue;
        const d = expectedDamage(hour, t, posePower(st));
        const v = weight(t) * share(t, Math.min(l, d)) + (d >= l ? weight(t) * 0.8 : 0);
        if (v > bv) { bv = v; best = t; }
      }
      if (!best) break;
      strike(hour, best, posePower(st));
      spent += 1;
    }
    value = v0 + (value - v0) * 0.9 * K('starhour');
  }
  const left = energy - spent;
  if (!(st.trial && side === 'B')) {
    value += Math.min(left, st.duo ? DUO.maxEnergy - DUO.energyPerTurn : BATTLE.maxEnergy - BATTLE.energyPerTurn) * 0.15;
  }
  return value;
}

// seat — место игрока в бою 2 на 2: план только для его карт и на его Вдохновение
export function bestPlan(st, side, { skills = true, seat = null } = {}) {
  const S = st.sides[side];
  const actors = S.field.filter((i) => i !== null).map((i) => S.units[i]).filter((u) => u.alive && !u.acted && (seat === null || u.o === seat));
  const opts = actors.map((u) => optionsFor(st, side, u, skills));
  const have = seat === null ? st.energy[side] : energyOf(st, side, seat);
  let best = { value: evaluate(st, side, [], have), plan: [] };
  const cur = [];
  const rec = (k, energy) => {
    if (k === actors.length) {
      const v = evaluate(st, side, cur, have);
      if (v > best.value + 1e-9) best = { value: v, plan: [...cur] };
      return;
    }
    for (const o of opts[k]) {
      if (o && o.cost > energy) continue;
      cur.push(o);
      rec(k + 1, energy - (o ? o.cost : 0));
      cur.pop();
    }
  };
  rec(0, have);
  // Сначала удары и контроль, потом лечение и щиты — так добивания идут раньше.
  return best.plan.filter(Boolean).sort((x, y) => orderOf(x) - orderOf(y));
}

// Ошибка соперника (config.js BOT_SLIP): та же тянка делает не лучшее — бьёт не ту цель, бьёт вместо навыка, применяет навык или
// способность не вовремя. Выбор — только из действий, которые бот и сам рассматривает (optionsFor): лечить здоровую, тратить
// «Бунт» на одну или уводить здоровую в запас он не станет. Других действий нет (или не хватает Вдохновения) — null: ходит как
// задумал. Доли видов: не та цель — чаще всего, как у людей.
const SLIP_KINDS = { target: 5, simple: 3, other: 2 };
function mistake(st, side, best, { skills, seat }, rnd) {
  const u = st.sides[side].units[best.u], have = seat === null ? st.energy[side] : energyOf(st, side, u.o);
  const sameMove = (o) => o.type === best.type && o.k === best.k, same = (o) => sameMove(o) && o.target === best.target && o.reserve === best.reserve;
  const opts = optionsFor(st, side, u, skills).filter((o) => o && o.cost <= have && !same(o));
  const groups = {
    target: opts.filter((o) => sameMove(o) && o.type !== 'swap'),
    simple: best.type === 'attack' ? [] : opts.filter((o) => o.type === 'attack'),
    other: opts.filter((o) => !sameMove(o) && o.type !== 'attack' && o.type !== 'swap'),
  };
  const kinds = Object.keys(groups).filter((k) => groups[k].length);
  let x = rnd() * kinds.reduce((a, k) => a + SLIP_KINDS[k], 0);
  for (const k of kinds) { x -= SLIP_KINDS[k]; if (x < 0) return groups[k][Math.floor(rnd() * groups[k].length)]; }
  return null;
}

// skills: false — ход без навыков (автоход игрока без автобоя)
// seat — в бою 2 на 2: ход за одного игрока стороны (его карты, его Вдохновение, его «Готово»); без seat — за обоих
// slip — доля ошибок (0 — без ошибок), rnd — случайность для них (кости боя не трогает: они в состоянии боя)
export function aiTurn(st, side, { skills = true, seat = null, slip = 0, rnd = Math.random } = {}) {
  if (st.duo && seat === null) {
    for (const o of [0, 1]) if (st.status === 'active' && st.active === side && !st.duo.ready[side][o]) aiTurn(st, side, { skills, seat: o, slip, rnd });
    return;
  }
  const turn = st.turn;
  const mine = () => st.status === 'active' && st.active === side && st.turn === turn && !(st.duo && st.duo.ready[side][seat]);
  for (let guard = 0; guard < 16 && mine(); guard++) { // 16 — с запасом под «Звёздный час» (было 10)
    const plan = bestPlan(st, side, { skills, seat });
    if (!plan.length) break;
    let r = null;
    if (slip > 0 && rnd() < slip) {
      const m = mistake(st, side, plan[0], { skills, seat }, rnd);
      if (m) r = applyAction(st, side, m, seat ?? 0); // отказ движка — сходит как задумал
    }
    if (!r?.ok) r = applyAction(st, side, plan[0], seat ?? 0);
    if (!r.ok) break;
  }
  if (mine()) applyAction(st, side, { type: 'end' }, seat ?? 0);
}
