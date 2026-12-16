// Баланс Испытаний: ИИ против босса на каждой ступени.
// node tools/simulate-trials.js [боёв на клетку] [множители Харизмы через запятую, напр. 3,3.5,4,4.5,5] [множители Шарма] [--verse] [--seed=N]
// Босс — одна карта (с 09.11.2026 — злодеи, config BOSSES). Для каждого босса и ступени — команды игрока с силой-ориентиром
// ступени (×1) и на 20% слабее (×0,8), подходящие под правило дня: ровные и «одна сильная» поровну. Цель (08.11.2026,
// «сделай сложнее»): ~50% побед ИИ на ×1 и ~10–20% на ×0,8 — живой игрок играет не хуже ИИ, его бой «почти победил»
// с силой вдвое ниже ориентира. --verse — команды только из верса босса (бонус TRIALS.verseBonus и союз верса):
// насколько легче идёт тот, кто собрал команду под босса. --seed=N — другие команды и кубики (без него — прежний прогон,
// числа из README повторяются): клетка на 400 боях гуляет на ±5 п.п., поэтому правки hp проверять на нескольких зёрнах.

import { createBattle, rand } from '../server/game/battle.js';
import { aiTurn } from '../server/game/ai.js';
import { POOL_ALL } from '../server/cards.js';
import { TRIALS, BOSSES } from '../server/config.js';
import { teamPower } from '../server/game/user.js';
import { queenTeam, stepPower, fitsRule, trialParams, trialSetup } from '../server/game/trials.js';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const VERSE_TEAM = process.argv.includes('--verse');
const ONLY = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const N = Number(args[0] || 200);
const HP = args[1] ? args[1].split(',').map(Number) : TRIALS.steps.map((s) => s.hp);
const DMG = args[2] ? args[2].split(',').map(Number) : TRIALS.steps.map((s) => s.dmg ?? 1);
const SEED = Number((process.argv.find((a) => a.startsWith('--seed=')) || '').slice(7)) || 0;
const seedState = { rng: (4242 + SEED * 1000003) | 0 };
const pick = (arr) => arr[Math.floor(rand(seedState) * arr.length)];

// типичный состав игрока на ступени: от стартового до почти Mythic-команды
const MIX = [
  ['epic', 'rare', 'common', 'common', 'common'],
  ['epic', 'rare', 'rare', 'common', 'common'],
  ['legendary', 'epic', 'epic', 'rare', 'rare'],
  ['mythic', 'legendary', 'legendary', 'epic', 'epic'],
  ['mythic', 'legendary', 'legendary', 'legendary', 'epic'],
];
const DOWN = { mythic: 'legendary', legendary: 'epic', epic: 'rare', rare: 'common', common: 'common' };
const UP = { common: 'rare', rare: 'epic', epic: 'legendary', legendary: 'mythic', mythic: 'mythic' };

// carry — «одна сильная»: самая редкая на уровне L, остальные втрое ниже (так качают живые игроки)
function playerTeam(q, n, target, carry = false) {
  const used = new Set();
  const ids = MIX[n - 1].map((r0) => {
    let r = q.rule.kind === 'noMythic' && r0 === 'mythic' ? 'legendary' : r0;
    for (let k = 0; k < 10; k++) {
      const list = POOL_ALL.filter((c) => c.rarity === r && !used.has(c.id) && fitsRule(q.rule, c.id) && (!VERSE_TEAM || c.verse === q.verse));
      if (list.length) { const c = pick(list); used.add(c.id); return c.id; }
      r = k < 4 ? DOWN[r] : UP[r]; // в версе по одной-две карты редкости: не нашлось ниже — ищем выше
    }
    throw new Error('нет карт под правило');
  });
  const make = (L) => ids.map((id, i) => {
    const level = Math.max(1, Math.min(100, Math.round(carry && i ? L / 3 : L)));
    return { id, level, stars: Math.max(1, Math.ceil(level / 10)) };
  });
  let lo = 1, hi = 100;
  for (let k = 0; k < 30; k++) { const mid = (lo + hi) / 2; if (teamPower(make(mid)) < target) lo = mid; else hi = mid; }
  return make(hi);
}

function cell(q, n, ratio) {
  let wins = 0, turns = 0;
  const reasons = {};
  const target = stepPower(q.id, n) * ratio;
  const boss = queenTeam(q.id, n);
  for (let k = 0; k < N; k++) {
    let mine;
    try { mine = playerTeam(q, n, target, k % 2 === 1); } catch { return null; } // ровные и «одна сильная» поровну
    const setup = trialSetup(q, n);
    if (args[1]) setup.hp = HP[n - 1] * (q.hp ?? 1);
    if (args[2]) setup.dmg = DMG[n - 1] * trialParams(q, n).dmg / TRIALS.steps[n - 1].dmg;
    const st = createBattle({
      a: { name: 'A', team: mine, captain: mine[0].id }, // первая в составе — самая редкая: её аура
      b: { name: 'Q', team: boss, captain: q.id },
      seed: (k * 7919 + n * 31 + SEED * 104729) | 0, theme: null, trial: setup,
    });
    let guard = 0;
    while (st.status === 'active' && guard++ < 100) aiTurn(st, st.active);
    if (st.winner === 'A') wins++;
    reasons[st.reason] = (reasons[st.reason] || 0) + 1;
    turns += st.turn;
  }
  return { win: wins / N, turns: turns / N, reasons };
}

const pct = (x) => (x === null ? '  —' : `${String(Math.round(x * 100)).padStart(3)}%`);
console.log(`Испытания: ${N} боёв на клетку, Харизма босса ×${HP.join(' / ')}, Шарм ×${DMG.join(' / ')}${VERSE_TEAM ? ', команды из его верса' : ''}${SEED ? ', зерно ' + SEED : ''}`);
const list = BOSSES.filter((q) => !ONLY.length || ONLY.includes(q.id));
const avg = TRIALS.steps.map(() => ({ a: 0, b: 0, n: 0 }));
for (const q of list) {
  const row = [];
  let sa = 0, sb = 0, sn = 0;
  for (let n = 1; n <= TRIALS.steps.length; n++) {
    const a = cell(q, n, 1), b = cell(q, n, 0.8);
    if (a && b) {
      avg[n - 1].a += a.win; avg[n - 1].b += b.win; avg[n - 1].n += 1;
      sa += a.win; sb += b.win; sn += 1;
    }
    row.push(`${['I', 'II', 'III', 'IV', 'V'][n - 1]}:${pct(a?.win ?? null)}/${pct(b?.win ?? null)}`);
  }
  console.log(`${q.name.padEnd(11)} ${q.move.name.padEnd(14)} ${row.join('  ')}   итого ${pct(sn ? sa / sn : null)}/${pct(sn ? sb / sn : null)}`);
}
console.log(`${'в среднем'.padEnd(26)} ${avg.map((x, i) => `${['I', 'II', 'III', 'IV', 'V'][i]}:${pct(x.n ? x.a / x.n : null)}/${pct(x.n ? x.b / x.n : null)}`).join('  ')}`);
console.log('(побед на силе-ориентире / на 20% слабее)');
