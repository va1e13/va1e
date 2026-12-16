// Сколько побед дают ошибки соперника на арене (config.js BOT_SLIP, ai.js mistake; 01.12.2026, docs/oshibki-bota.md).
//   npm run sim:slip -- [боёв на число=300] [сила игрока=4000]
// Обе команды — боты лесенки (arena.js ladderBot): у игрока сила P, у соперника P × (0,9 … 1,1). За обоих ходит ИИ; игрок — без ошибок,
// с 20% (допущение: средний человек) и с 35% (новичок). Строка — доля ошибок соперника, столбцы — насколько он сильнее.
import { createBattle } from '../server/game/battle.js';
import { aiTurn } from '../server/game/ai.js';
import { ladderBot } from '../server/game/arena.js';
import { THEMES, BOT_SLIP, ISLANDS, LADDER, abilityCells } from '../server/config.js';

const N = Number(process.argv[2] || 300), P = Number(process.argv[3] || 4000);
let isl = 0;
LADDER.steps.forEach(([, p], i) => { if (P >= p && i < ISLANDS.length) isl = i; });
const cells = abilityCells(isl);

function play(k, slipA, slipB, n) {
  const a = ladderBot(isl, P, cells, [P * 0.97, P * 1.03]), b = ladderBot(isl, P * k, cells, [P * k * 0.97, P * k * 1.03]);
  const st = createBattle({ a: { name: 'a', team: a.team, captain: a.captain }, b: { name: 'b', team: b.team, captain: b.captain },
    seed: n * 7919 + 11, theme: THEMES[n % THEMES.length], first: n % 2 ? 'A' : 'B', cells });
  for (let g = 0; st.status === 'active' && g < 200; g++) { aiTurn(st, st.active, { slip: st.active === 'A' ? slipA : slipB }); st.events.length = 0; }
  return st.winner === 'A';
}

console.log(`Сила ${P} (${ISLANDS[isl].name}, ячеек способностей ${cells}), по ${N} боёв на число. Доля ошибок на этом острове сейчас: ${Math.round(BOT_SLIP[isl] * 100)}%`);
for (const [name, slipA] of [['игрок без ошибок', 0], ['игрок ошибается в 20%', 0.2], ['игрок ошибается в 35%', 0.35]]) {
  console.log(`\n${name}:`);
  for (const slipB of [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.35, 0.5]) {
    const row = [0.9, 1, 1.05, 1.1].map((k) => {
      let w = 0;
      for (let n = 0; n < N; n++) if (play(k, slipA, slipB, n)) w++;
      return `${k < 1 ? '' : '+'}${Math.round((k - 1) * 100)}%: ${String(Math.round((w / N) * 100)).padStart(3)}%`;
    });
    console.log(`  соперник ошибается в ${String(Math.round(slipB * 100)).padStart(2)}% — побед при его силе ${row.join(' · ')}`);
  }
}
