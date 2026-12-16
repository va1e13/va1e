// Вещи для карт и рейтинг подбора (гильдии, часть «в», docs/gildii.md §7): верно ли рейтинг считает вещи.
// Обе команды — одного рейтинга подбора (user.js matchRating) и одних редкостей (Mythic, две Legendary, две Epic —
// состав верхних островов: у всех карт есть слоты), у одной вещи надеты, у другой нет; ведёт обе штатный ИИ.
// 50% — вес вещей (config.js ITEMS.rating) подобран верно. Больше — вещи недооценены: их хозяину достаются слишком
// слабые соперники. Меньше — переоценены.
//
//   npm run sim:items                       все строки с числами из config.js
//   npm run sim:items -- fit                подбор веса: по каждому виду — доля побед при весе 0 и при нынешнем,
//                                           и вес, при котором вышло бы 50% (по прямой через эти две точки)
//   npm run sim:items -- trials             Испытания: насколько легче идёт команда с полным набором вещей
//   у всех: --n=6000 (боёв на строку) --seed=1 --set=ITEMS.rating.charm=0.5,ITEMS.pct.2=0.12 (числа config.js
//   меняются в памяти, файл не трогается)
//
// Уровень у карт подгоняется под общий рейтинг, а он идёт ступеньками (+5% Красоты на каждой звезде), поэтому цель —
// своя в каждом бою (2 400…4 000, одна на обе команды), и уровень добирается по одной карте: ошибка подгонки — доли
// процента и в среднем ноль (в отчёте — «рейтинг с вещами / без»).

import * as CFG from '../server/config.js';
import { ITEMS, THEMES, RARITY, TRIALS, BOSSES } from '../server/config.js';
import { POOL_ALL, CARD, ITEM_KINDS } from '../server/cards.js';
import { createBattle, rand } from '../server/game/battle.js';
import { aiTurn } from '../server/game/ai.js';
import { matchRating, teamPower } from '../server/game/user.js';
import { queenTeam, stepPower, fitsRule, trialSetup } from '../server/game/trials.js';

const MODE = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'all';
const opt = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => {
  const i = a.indexOf('=');
  return i < 0 ? [a.slice(2), true] : [a.slice(2, i), a.slice(i + 1)];
}));
if (!['all', 'fit', 'trials'].includes(MODE)) {
  console.log('npm run sim:items [-- fit|trials] [--n=…] [--seed=…] [--set=ITEMS.rating.charm=0.5,…]');
  process.exit(1);
}
const SEED = Number(opt.seed || 1);
const SET = String(opt.set || '');
for (const pair of SET.split(',').filter(Boolean)) {
  const [path, raw] = pair.split('=');
  const keys = path.split('.');
  let o = CFG[keys[0]];
  for (const k of keys.slice(1, -1)) o = o?.[k];
  const last = keys[keys.length - 1];
  if (!o || typeof o !== 'object' || !(last in o)) throw new Error(`--set: в config.js нет ${path}`);
  o[last] = Number(raw);
}

const QN = ITEMS.pct.length;
const pct1 = (x) => `${(x * 100).toFixed(1)}%`;
const ci = (n) => 1.96 * Math.sqrt(0.25 / n) * 100; // 95%, п.п.
const mkRng = (seed) => { const S = { rng: seed | 0 }; return () => rand(S); };
const battleSeed = (k) => (SEED * 100003 + k * 7919 + 5) | 0;
const KIND_NAME = Object.fromEntries(ITEM_KINDS.map((k) => [k, ITEMS.kinds[k].name.toLowerCase()]));
const STAT_NAME = { charm: 'Шарм', style: 'Стиль', charisma: 'Харизма', grace: 'Грация', crit: 'шанс «Ослепительно»' };

function play(st) {
  let g = 0;
  while (st.status === 'active' && g++ < 300) aiTurn(st, st.active);
  return st;
}

const RAR = ['mythic', 'legendary', 'legendary', 'epic', 'epic'];
const starsFor = (L) => Math.max(1, Math.min(10, Math.ceil(L / 10)));
// its: [вещи первой карты, второй, …] или null; уровень — общий, потом по одной карте +1, пока рейтинг ближе к цели
function fit(ids, cap, target, its) {
  const mk = (Ls) => ids.map((id, i) => ({ id, level: Ls[i], stars: starsFor(Ls[i]), ...(its?.[i] ? { it: its[i] } : {}) }));
  let L = 1;
  while (L < 100 && matchRating(mk(ids.map(() => L + 1)), cap) <= target) L++;
  const Ls = ids.map(() => L);
  let best = mk(Ls), err = Math.abs(matchRating(best, cap) - target);
  for (let i = ids.length - 1; i >= 0 && L < 100; i--) { // с самой слабой карты — шаги мельче
    Ls[i] = L + 1;
    const t = mk(Ls), e = Math.abs(matchRating(t, cap) - target);
    if (e < err) { best = t; err = e; }
  }
  return best;
}

// Что надето: по редкости карты — список видов (не больше слотов), все качества q
const dress = (plan, q) => (rarity) => {
  const kinds = (plan[rarity] || []).slice(0, ITEMS.slots[rarity] || 0);
  return kinds.length ? Object.fromEntries(ITEM_KINDS.filter((k) => kinds.includes(k)).map((k) => [k, q])) : null;
};
const allWear = (kinds) => ({ mythic: kinds, legendary: kinds, epic: kinds });

// Серия боёв: команда с вещами (wear: редкость → вещи) против такой же по редкостям и рейтингу без вещей
function duel(wear, n, tag) {
  const R = mkRng(SEED * 1000 + 91 + tag * 7);
  const pick = (a) => a[Math.floor(R() * a.length)];
  const team = () => {
    for (;;) {
      const ids = [];
      for (const r of RAR) { const list = POOL_ALL.filter((c) => c.rarity === r && !ids.includes(c.id)); ids.push(pick(list).id); }
      const v = {};
      for (const id of ids) v[CARD[id].verse] = (v[CARD[id].verse] || 0) + 1;
      if (Math.max(...Object.values(v)) <= 2) return ids; // союз верса меряется отдельно (balance:field -- price)
    }
  };
  let win = 0, jury = 0, ratio = 0;
  for (let k = 0; k < n; k++) {
    const T = 2400 + 1600 * R();
    const ia = team(), ib = team();
    const A = { name: 'a', team: fit(ia, ia[0], T, wear ? ia.map((id) => wear(CARD[id].rarity)) : null), captain: ia[0] };
    const B = { name: 'b', team: fit(ib, ib[0], T, null), captain: ib[0] };
    ratio += matchRating(A.team, A.captain) / matchRating(B.team, B.captain);
    const sw = k % 2 === 1;
    const st = play(createBattle({ a: sw ? B : A, b: sw ? A : B, seed: battleSeed(k + tag * 100000), theme: THEMES[k % THEMES.length] }));
    if (st.winner === (sw ? 'B' : 'A')) win++;
    if (st.reason === 'jury') jury++;
  }
  return { win: win / n, jury: jury / n, ratio: ratio / n };
}

const weights = () => ITEM_KINDS.map((k) => `${KIND_NAME[k]} (${STAT_NAME[ITEMS.kinds[k].stat]}) ${ITEMS.rating[ITEMS.kinds[k].stat]}`).join(' · ');
const best2 = () => [...ITEM_KINDS].sort((a, b) => ITEMS.rating[ITEMS.kinds[b].stat] - ITEMS.rating[ITEMS.kinds[a].stat]);

if (MODE === 'all') {
  const N = Number(opt.n || 6000);
  console.log(`Вещи и рейтинг подбора: команда с вещами против команды того же рейтинга без вещей · ${N} боёв на строку (±${ci(N).toFixed(1)} п.п.) · зерно ${SEED}${SET ? ' · правка ' + SET : ''}`);
  console.log(`  вес в рейтинге: ${weights()} · прибавки: ${ITEMS.pct.map((p) => `+${Math.round(p * 100)}%`).join(', ')}`);
  const line = (name, wear, tag) => { const r = duel(wear, N, tag); console.log(`  ${name.padEnd(58)} ${pct1(r.win).padStart(6)}   жюри ${pct1(r.jury).padStart(5)}   рейтинг с вещами / без ${r.ratio.toFixed(4)}`); };
  line('без вещей у обеих (проверка стенда)', null, 0);
  ITEM_KINDS.forEach((k, i) => line(`все пять носят ${KIND_NAME[k]} +${Math.round(ITEMS.pct[QN - 1] * 100)}% (${STAT_NAME[ITEMS.kinds[k].stat]})`, dress(allWear([k]), QN), 1 + i));
  const top = best2();
  for (let q = QN; q >= 1; q--) {
    line(`полный набор +${Math.round(ITEMS.pct[q - 1] * 100)}%: Mythic — 4, Legendary — 2, Epic — 1`, dress({ mythic: ITEM_KINDS, legendary: top.slice(0, 2), epic: top.slice(0, 1) }, q), 10 + q);
  }
  line('одета только Mythic (все четыре, лучшее качество)', dress({ mythic: ITEM_KINDS }, QN), 20);
  line('самые дешёвые в рейтинге: Legendary — 2, Epic — 1, Mythic — 2', dress({ mythic: top.slice(-2), legendary: top.slice(-2), epic: top.slice(-1) }, QN), 21);
}

if (MODE === 'fit') {
  const N = Number(opt.n || 8000);
  console.log(`Подбор веса вещей в рейтинге: все пять карт носят вещь одного вида лучшего качества · ${N} боёв на точку (±${ci(N).toFixed(1)} п.п.) · зерно ${SEED}${SET ? ' · правка ' + SET : ''}`);
  ITEM_KINDS.forEach((k, i) => {
    const stat = ITEMS.kinds[k].stat, w1 = ITEMS.rating[stat];
    ITEMS.rating[stat] = 0;
    const p0 = duel(dress(allWear([k]), QN), N, 1 + i).win;
    ITEMS.rating[stat] = w1;
    const p1 = duel(dress(allWear([k]), QN), N, 1 + i).win;
    // прямая через две точки: при каком весе вышло бы 50%
    const w = Math.abs(p0 - p1) < 0.004 ? null : w1 * (p0 - 0.5) / (p0 - p1);
    console.log(`  ${KIND_NAME[k].padEnd(9)} (${STAT_NAME[stat]}): вес 0 — ${pct1(p0)}, вес ${w1} — ${pct1(p1)} → 50% при весе ${w === null ? '— (вес почти ничего не меняет)' : w.toFixed(2)}`);
  });
}

// Испытания: сила босса не зависит от рейтинга игрока — вещи просто делают их легче. Команды собираются так же, как в
// tools/simulate-trials.js (состав ступени под правило дня, сила-ориентир ×1, ровные и «одна сильная» поровну):
// без вещей выходит те же ~50%, что в npm run sim:trials; рядом — та же команда с полным набором лучших вещей.
if (MODE === 'trials') {
  const N = Number(opt.n || 400);
  console.log(`Испытания: команда с силой-ориентиром ступени — без вещей → с полным набором лучшего качества · ${N} боёв на клетку (±${ci(N).toFixed(1)} п.п.) · зерно ${SEED}`);
  const MIX = [
    ['epic', 'rare', 'common', 'common', 'common'],
    ['epic', 'rare', 'rare', 'common', 'common'],
    ['legendary', 'epic', 'epic', 'rare', 'rare'],
    ['mythic', 'legendary', 'legendary', 'epic', 'epic'],
    ['mythic', 'legendary', 'legendary', 'legendary', 'epic'],
  ];
  const DOWN = { mythic: 'legendary', legendary: 'epic', epic: 'rare', rare: 'common', common: 'common' };
  const UP = { common: 'rare', rare: 'epic', epic: 'legendary', legendary: 'mythic', mythic: 'mythic' };
  const top = best2();
  const full = dress({ mythic: ITEM_KINDS, legendary: top.slice(0, 2), epic: top.slice(0, 1) }, QN);
  const R = mkRng(4242 + SEED * 1000003);
  const pick = (a) => a[Math.floor(R() * a.length)];
  // carry — «одна сильная»: самая редкая на уровне L, остальные втрое ниже (так качают живые игроки)
  function playerTeam(q, n, target, carry) {
    const used = new Set();
    const ids = MIX[n - 1].map((r0) => {
      let r = q.rule.kind === 'noMythic' && r0 === 'mythic' ? 'legendary' : r0;
      for (let k = 0; k < 10; k++) {
        const list = POOL_ALL.filter((c) => c.rarity === r && !used.has(c.id) && fitsRule(q.rule, c.id));
        if (list.length) { const c = pick(list); used.add(c.id); return c.id; }
        r = k < 4 ? DOWN[r] : UP[r];
      }
      throw new Error('нет карт под правило');
    });
    // уровень — под силу-ориентир ступени, считая её без вещей: вещи идут сверху, как у игрока, который их надел
    const make = (L) => ids.map((id, i) => { const level = Math.max(1, Math.min(100, Math.round(carry && i ? L / 3 : L))); return { id, level, stars: starsFor(level) }; });
    let lo = 1, hi = 100;
    for (let k = 0; k < 30; k++) { const mid = (lo + hi) / 2; if (teamPower(make(mid)) < target) lo = mid; else hi = mid; }
    return make(hi);
  }
  const sum = TRIALS.steps.map(() => ({ plain: 0, worn: 0, n: 0, slots: 0 }));
  for (const q of BOSSES) {
    const cells = [];
    TRIALS.steps.forEach((s, si) => {
      const n = si + 1;
      let plain = 0, worn = 0;
      for (let k = 0; k < N; k++) {
        const base = playerTeam(q, n, stepPower(q.id, n), k % 2 === 1);
        const run = (team) => play(createBattle({ a: { name: 'a', team, captain: team[0].id }, b: { name: q.name, team: queenTeam(q.id, n), captain: q.id },
          seed: (k * 7919 + n * 31 + SEED * 104729) | 0, theme: null, trial: trialSetup(q, n) })).winner === 'A';
        if (run(base)) plain++;
        const dressed = base.map((t) => { const it = full(CARD[t.id].rarity); return it ? { ...t, it } : t; });
        sum[si].slots += dressed.reduce((a, t) => a + (t.it ? Object.keys(t.it).length : 0), 0);
        if (run(dressed)) worn++;
      }
      sum[si].plain += plain; sum[si].worn += worn; sum[si].n += N;
      cells.push(`${pct1(plain / N).padStart(6)} → ${pct1(worn / N).padStart(6)}`);
    });
    console.log(`  ${q.name.padEnd(12)} ${cells.join('   ')}`);
  }
  console.log(`  ${'в среднем'.padEnd(12)} ${sum.map((x) => `${pct1(x.plain / x.n).padStart(6)} → ${pct1(x.worn / x.n).padStart(6)}`).join('   ')}`);
  console.log(`  ${'вещей надето'.padEnd(12)} ${sum.map((x) => (x.slots / x.n).toFixed(1).padStart(15)).join('   ')}`);
  console.log(`  столбцы — ступени I…V; слоты есть у Epic и выше: на I–II ступени в команде одна такая карта (${RARITY.epic.label})`);
}
