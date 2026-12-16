// Бой 2 на 2 (config.js DUO, docs/gildii.md §6): ИИ против ИИ на картах 50-го уровня с 5 звёздами, как в дружеском
// бою гильдии. У каждого из четверых — три случайные карты (две на подиуме, одна в запасе), кто ходит первым —
// жребий. Считает: как часто побеждает сторона, которая ходит первой (цель — около 50%), сколько боёв решает жюри,
// сколько длится бой — по вариантам Вдохновения первого хода.
//   node tools/sim-duo.js [боёв на вариант] [--seed=N]        npm run sim:duo
import { DUO, GUILD } from '../server/config.js';
import { POOL_ALL, CARD } from '../server/cards.js';
import { createBattle } from '../server/game/battle.js';
import { aiTurn } from '../server/game/ai.js';

const N = Number(process.argv.find((a) => /^\d+$/.test(a))) || 3000;
const SEED = Number((process.argv.find((a) => a.startsWith('--seed=')) || '').slice(7)) || 1;
let rs = SEED >>> 0;
const rnd = () => { rs = (rs + 0x6d2b79f5) | 0; let t = Math.imul(rs ^ (rs >>> 15), rs | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const L = GUILD.duel.level, ST = GUILD.duel.stars;

function player(k) {
  const pool = POOL_ALL.slice(), ids = [];
  while (ids.length < DUO.cards) ids.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0].id);
  // капитан — первая карта, если у неё есть аура (как у игрока: капитан его команды может оказаться среди трёх карт)
  const cap = rnd() < 0.5 ? ids[0] : null;
  return { name: `p${k}`, team: ids.map((id) => ({ id, level: L, stars: ST })), captain: cap && CARD[cap] ? cap : null };
}

function run(firstTurnEnergy, secondFirstBonus) {
  const was = { ...DUO };
  Object.assign(DUO, { firstTurnEnergy, secondFirstBonus });
  let firstWins = 0, jury = 0, turns = 0, ko = 0;
  for (let i = 0; i < N; i++) {
    const first = rnd() < 0.5 ? 'A' : 'B';
    const st = createBattle({
      a: { name: 'A', players: [player(0), player(1)] }, b: { name: 'B', players: [player(2), player(3)] },
      seed: Math.floor(rnd() * 2 ** 31), theme: null, duo: true, first,
    });
    for (let guard = 0; guard < 100 && st.status === 'active'; guard++) aiTurn(st, st.active);
    if (st.status !== 'done') throw new Error('бой не закончился');
    if (st.winner === first) firstWins += 1;
    if (st.reason === 'jury') jury += 1; else ko += 1;
    turns += st.turn;
  }
  Object.assign(DUO, was);
  const pct = (x) => `${(100 * x / N).toFixed(1)}%`;
  return { firstTurnEnergy, secondFirstBonus, first: pct(firstWins), jury: pct(jury), turns: (turns / N).toFixed(1) };
}

console.log(`Бой 2 на 2, ИИ против ИИ, ${N} боёв на вариант, зерно ${SEED}. За ход — ${DUO.energyPerTurn} Вдохновения, копится до ${DUO.maxEnergy}.`);
console.log('первый ход: каждому игроку первой стороны / прибавка второй → первая сторона побеждает · жюри · ходов');
for (const [f, s] of [[2, 0], [1, 0], [2, 1], [1, 1], [0, 0]]) {
  const r = run(f, s);
  console.log(`  ${r.firstTurnEnergy} / +${r.secondFirstBonus}  →  ${r.first.padStart(6)} · ${r.jury.padStart(6)} · ${r.turns}${f === DUO.firstTurnEnergy && s === DUO.secondFirstBonus ? '   ← сейчас в config.js' : ''}`);
}
