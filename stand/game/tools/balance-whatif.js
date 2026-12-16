// «Что если»: те же бои движком (ИИ против ИИ), но с изменёнными числами ролей, навыков и ауры — прямо в памяти,
// config.js не трогается. Нужен, чтобы предлагать правки баланса с цифрами, а не на глаз.
// node tools/balance-whatif.js [боёв на сценарий=1000]

import { ROLES, SKILLS, AURAS, THEMES, RARITY } from '../server/config.js';
import { POOL_ALL, CARD } from '../server/cards.js';
import { createBattle, rand } from '../server/game/battle.js';
import { aiTurn } from '../server/game/ai.js';
import { teamPower } from '../server/game/user.js';

const N = Number(process.argv[2] || 1000);
const S = { rng: 424242 };
const R = () => rand(S);
const pick = (a) => a[Math.floor(R() * a.length)];
const starsFor = (L) => Math.max(1, Math.min(10, Math.ceil(L / 10)));
const unitsAt = (ids, L) => ids.map((id) => ({ id, level: L, stars: starsFor(L) }));
function fit(ids, target) {
  let L = 1;
  while (L < 100 && teamPower(unitsAt(ids, L + 1)) <= target) L++;
  const t = unitsAt(ids, L);
  for (let i = 0; i < t.length && teamPower(t) < target; i++) {
    const t2 = t.map((x, j) => (j === i ? { ...x, level: x.level + 1, stars: starsFor(x.level + 1) } : x));
    if (Math.abs(teamPower(t2) - target) < Math.abs(teamPower(t) - target)) t[i] = t2[i]; else break;
  }
  return t;
}
const mixIds = (filter, n = 5) => {
  for (let k = 0; k < 200; k++) {
    const list = POOL_ALL.filter(filter); const ids = [];
    while (ids.length < n) { const c = pick(list); if (!ids.includes(c.id)) ids.push(c.id); }
    const v = {}; for (const id of ids) v[CARD[id].verse] = (v[CARD[id].verse] || 0) + 1;
    if (Math.max(...Object.values(v)) <= 2) return ids;
  }
  throw new Error('нет состава');
};
const bestCaptain = (ids) => [...ids].sort((a, b) => RARITY[CARD[b].rarity].base - RARITY[CARD[a].rarity].base)[0];
function duel(makeA, makeB, n = N) {
  let winA = 0, jury = 0, turns = 0;
  for (let k = 0; k < n; k++) {
    const A = makeA(), B = makeB();
    const swap = k % 2 === 1;
    const st = createBattle({ a: swap ? B : A, b: swap ? A : B, seed: (k * 104729 + 7) | 0, theme: THEMES[k % 3] });
    let g = 0;
    while (st.status === 'active' && g++ < 200) aiTurn(st, st.active);
    if (st.winner === (swap ? 'B' : 'A')) winA++;
    if (st.reason === 'jury') jury++;
    turns += st.turn;
  }
  return { win: winA / n, jury: jury / n, turns: turns / n };
}
const P = 2500;
const roleTeam = (spec, rarity = 'legendary') => () => {
  const ids = []; const used = new Set();
  for (const rl of spec) { const c = pick(POOL_ALL.filter((x) => x.rarity === rarity && x.role === rl && !used.has(x.id))); used.add(c.id); ids.push(c.id); }
  return { name: 'x', team: fit(ids, P), captain: ids[0] };
};
const BAL = ['star', 'star', 'icon', 'muse', 'rebel'];
const SCEN = {
  '5 Звёзд': ['star', 'star', 'star', 'star', 'star'],
  '3 Звезды + 2 Бунтарки': ['star', 'star', 'star', 'rebel', 'rebel'],
  '5 Икон': ['icon', 'icon', 'icon', 'icon', 'icon'],
  '5 Муз': ['muse', 'muse', 'muse', 'muse', 'muse'],
  '5 Бунтарок': ['rebel', 'rebel', 'rebel', 'rebel', 'rebel'],
  'Звезда, 2 Иконы, 2 Музы': ['star', 'icon', 'icon', 'muse', 'muse'],
};
const randomEqual = () => { const ids = mixIds(() => true); return { name: 'x', team: fit(ids, P), captain: bestCaptain(ids) }; };
// Капитан Mythic против капитана Rare, та же сборка (1 Mythic, 2 Legendary, Epic, Rare); comp — Mythic-команда слабее на comp
const auraTeam = (capR, k = 1) => () => {
  const ids = [...mixIds((c) => c.rarity === 'mythic', 1), ...mixIds((c) => c.rarity === 'legendary', 2), ...mixIds((c) => c.rarity === 'epic', 1), ...mixIds((c) => c.rarity === 'rare', 1)];
  return { name: 'x', team: fit(ids, P * k), captain: ids.find((id) => CARD[id].rarity === capR) };
};
const mythTeam = (r, k = 1) => () => { const ids = mixIds((c) => c.rarity === r); return { name: 'x', team: fit(ids, P * k), captain: bestCaptain(ids) }; };

// Варианты: что меняем. Значения восстанавливаются после каждого прогона.
const VARIANTS = {
  'сейчас': {},
  'А: Звезда — навык 250→200%': { 'SKILLS.star.power': 2.0 },
  'Б: Звезда — Шарм ×1,3→×1,15': { 'ROLES.star.charm': 1.15 },
  'В: Муза — лечение 35→60%': { 'SKILLS.muse.heal': 0.6 },
  'Г: А + В': { 'SKILLS.star.power': 2.0, 'SKILLS.muse.heal': 0.6 },
  'Д: Б + В': { 'ROLES.star.charm': 1.15, 'SKILLS.muse.heal': 0.6 },
  'Е: Б + В + Муза Шарм ×0,9→×1,0': { 'ROLES.star.charm': 1.15, 'SKILLS.muse.heal': 0.6, 'ROLES.muse.charm': 1.0 },
  'Ж: Б + Муза лечение 50%, Шарм ×1,0, Икона Харизма ×1,3→×1,2': { 'ROLES.star.charm': 1.15, 'SKILLS.muse.heal': 0.5, 'ROLES.muse.charm': 1.0, 'ROLES.icon.charisma': 1.2 },
};
const ROOT = { SKILLS, ROLES, AURAS };
function apply(v) {
  const saved = [];
  for (const [path, val] of Object.entries(v)) {
    const [root, ...rest] = path.split('.'); let o = ROOT[root];
    for (const k of rest.slice(0, -1)) o = o[k];
    const key = rest[rest.length - 1]; saved.push([o, key, o[key]]); o[key] = val;
  }
  return () => { for (const [o, k, val] of saved) o[k] = val; };
}
const pc = (x) => `${Math.round(x * 100)}%`.padStart(4);
console.log(`Роли (Legendary, сила ${P}), каждый состав против ровного (2 Звезды, Икона, Муза, Бунтарка), по ${N} боёв; % — победы состава, в скобках жюри`);
console.log('вариант'.padEnd(64) + Object.keys(SCEN).map((s) => s.padEnd(24)).join('') + 'случайные равные');
const out = {};
for (const [name, v] of Object.entries(VARIANTS)) {
  const undo = apply(v);
  const row = {};
  for (const [s, spec] of Object.entries(SCEN)) row[s] = duel(roleTeam(spec), roleTeam(BAL));
  row.random = duel(randomEqual, randomEqual);
  undo();
  out[name] = row;
  console.log(name.padEnd(64) + Object.keys(SCEN).map((s) => `${pc(row[s].win)} (${pc(row[s].jury)})`.padEnd(24)).join('') + `жюри ${pc(row.random.jury)}, ходов ${row.random.turns.toFixed(1)}`);
}

console.log();
console.log('Аура Mythic и сила для подбора: та же сборка (Mythic, 2 Legendary, Epic, Rare), капитан Mythic против капитана Rare');
const AURA_V = {
  'сейчас: +10% ко всему всей команде': {},
  '+10% Шарма всей команде': { 'AURAS.mythic.stat': 'charm' },
  '+6% ко всему всей команде': { 'AURAS.mythic.pct': 0.06 },
};
for (const [name, v] of Object.entries(AURA_V)) {
  const undo = apply(v);
  const a = duel(auraTeam('mythic'), auraTeam('rare'));
  const b = duel(auraTeam('mythic', 1 / 1.1), auraTeam('rare'));
  const c = duel(mythTeam('mythic'), mythTeam('legendary'));
  const d = duel(mythTeam('mythic', 1 / 1.1), mythTeam('legendary'));
  undo();
  console.log(`${name.padEnd(40)} равная сила: ${pc(a.win)} · если аура входит в силу (+10%): ${pc(b.win)} · 5 Mythic против 5 Legendary: ${pc(c.win)}, с аурой в силе: ${pc(d.win)}`);
}

// ---------------------------------------------------------------- Сила для подбора
// Сейчас сила = сумма Красоты (с союзом). Бой же решает скорее «квадрат»: у сильной карты больше и урона, и Харизмы.
// Проверяем силу P_p = 5^(1−1/p) · (Σ Красота^p)^(1/p) (p = 1 — как сейчас; у ровной команды P_p = сумма при любом p)
// и аура капитана в силе (Mythic ×1,10, Legendary ×1,05, Epic ×1,03): становится ли бой равным при равной силе.
import { beauty as beautyOf } from '../server/cards.js';
import { BATTLE as B } from '../server/config.js';
const unionK = (ids) => { const v = {}; for (const id of ids) v[CARD[id].verse] = (v[CARD[id].verse] || 0) + 1; const m = Math.max(...Object.values(v)); return 1 + (m >= 5 ? B.union5 : m >= 3 ? B.union3 : 0); };
const AURA_K = { mythic: 1.10, legendary: 1.05, epic: 1.03 };
const powerP = (p, aura) => (units, cap) => {
  const bs = units.map((t) => beautyOf(CARD[t.id], t.level, t.stars));
  const base = Math.pow(5, 1 - 1 / p) * Math.pow(bs.reduce((s, b) => s + Math.pow(b, p), 0), 1 / p);
  return base * unionK(units.map((t) => t.id)) * (aura ? AURA_K[CARD[cap].rarity] || 1 : 1);
};
const fitBy = (metric, build, cap, target) => { let L = 1; while (L < 100 && metric(build(L + 1), cap) <= target) L++; return build(L); };
const evenB = (ids) => (L) => unitsAt(ids, L);
const carryB = (ids) => (L) => [{ id: ids[0], level: Math.min(100, L), stars: starsFor(Math.min(100, L)) },
  ...ids.slice(1).map((id) => { const l = Math.max(1, Math.round(L / 3)); return { id, level: l, stars: starsFor(l) }; })];
const comp = () => [...mixIds((c) => c.rarity === 'mythic', 1), ...mixIds((c) => c.rarity === 'legendary', 2), ...mixIds((c) => c.rarity === 'epic', 2)];
console.log();
console.log(`Сила для подбора: «одна сильная» против ровной, 5 Mythic против 5 Legendary, капитан Mythic против Rare — при равной силе по формуле (${N} боёв)`);
for (const [name, p, aura] of [['сейчас: сумма Красоты', 1, false], ['p = 1,5', 1.5, false], ['p = 2', 2, false], ['p = 1,5 + аура в силе', 1.5, true], ['p = 2 + аура в силе', 2, true]]) {
  const m = powerP(p, aura);
  const T = 2500;
  const carry = duel(() => { const ids = comp(); return { name: 'x', team: fitBy(m, carryB(ids), ids[0], T), captain: ids[0] }; },
    () => { const ids = comp(); return { name: 'x', team: fitBy(m, evenB(ids), ids[0], T), captain: ids[0] }; });
  const myth = duel(() => { const ids = mixIds((c) => c.rarity === 'mythic'); return { name: 'x', team: fitBy(m, evenB(ids), ids[0], T), captain: ids[0] }; },
    () => { const ids = mixIds((c) => c.rarity === 'legendary'); return { name: 'x', team: fitBy(m, evenB(ids), ids[0], T), captain: ids[0] }; });
  const capm = duel(() => { const ids = [...mixIds((c) => c.rarity === 'mythic', 1), ...mixIds((c) => c.rarity === 'legendary', 2), ...mixIds((c) => c.rarity === 'epic', 1), ...mixIds((c) => c.rarity === 'rare', 1)]; return { name: 'x', team: fitBy(m, evenB(ids), ids[0], T), captain: ids[0] }; },
    () => { const ids = [...mixIds((c) => c.rarity === 'mythic', 1), ...mixIds((c) => c.rarity === 'legendary', 2), ...mixIds((c) => c.rarity === 'epic', 1), ...mixIds((c) => c.rarity === 'rare', 1)]; return { name: 'x', team: fitBy(m, evenB(ids), ids[4], T), captain: ids[4] }; });
  console.log(`${name.padEnd(26)} «одна сильная» ${pc(carry.win)} · 5 Mythic против 5 Legendary ${pc(myth.win)} · капитан Mythic против Rare ${pc(capm.win)}`);
}

// ---------------------------------------------------------------- Ещё варианты ролей (посильнее)
console.log();
console.log('Ещё варианты ролей (состав против ровного), % побед состава (жюри)');
const MORE = {
  'З: Звезда Шарм ×1,1, навык 220%; Муза лечение 60%, Шарм ×1,0; Икона Харизма ×1,2': { 'ROLES.star.charm': 1.1, 'SKILLS.star.power': 2.2, 'SKILLS.muse.heal': 0.6, 'ROLES.muse.charm': 1.0, 'ROLES.icon.charisma': 1.2 },
  'И: З + Звезда Харизма ×0,9→×0,8': { 'ROLES.star.charm': 1.1, 'SKILLS.star.power': 2.2, 'SKILLS.muse.heal': 0.6, 'ROLES.muse.charm': 1.0, 'ROLES.icon.charisma': 1.2, 'ROLES.star.charisma': 0.8 },
  'К: И + Муза Харизма ×1,0→×1,15, Стиль ×1,0→×1,1': { 'ROLES.star.charm': 1.1, 'SKILLS.star.power': 2.2, 'SKILLS.muse.heal': 0.6, 'ROLES.muse.charm': 1.0, 'ROLES.icon.charisma': 1.2, 'ROLES.star.charisma': 0.8, 'ROLES.muse.charisma': 1.15, 'ROLES.muse.style': 1.1 },
};
for (const [name, v] of Object.entries(MORE)) {
  const undo = apply(v);
  const row = {};
  for (const [s, spec] of Object.entries(SCEN)) row[s] = duel(roleTeam(spec), roleTeam(BAL));
  row.random = duel(randomEqual, randomEqual);
  undo();
  console.log(name.padEnd(80) + Object.keys(SCEN).map((s) => `${s} ${pc(row[s].win)} (${pc(row[s].jury)})`).join(' · ') + ` · случайные: жюри ${pc(row.random.jury)}`);
}
