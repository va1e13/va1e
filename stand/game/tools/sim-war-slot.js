// Атака слотом команды в битве гильдий (19.11.2026, вторая пачка разбора вкладки «Битва», п. 2): сколько очков за атаку
// даёт выбор состава под тему дня или против стиля соперника по сравнению с основной командой тех же редкостей и уровней.
// Игрок и бот-соперник — команды botTeamFor (редкости острова, рейтинг под цель; соперник — 95–105%, как гильдия ботов),
// за игрока ходит ИИ с навыками. Варианты: main — команда как есть; theme — те же редкости и уровни, но тянки стиля темы
// дня; counter — тянки стиля, который бьёт самый частый стиль в команде соперника (его видно в разведке перед атакой).
// Это верхняя граница: у игрока не всегда найдутся пять тянок нужного стиля нужных редкостей.
// 19.11.2026, 1 500 боёв на вариант: остров 3 (рейтинг 2 600) — main 5,44 очка и 50,1% побед, theme 6,26 и 64,5%,
// counter 6,68 и 72,7%; остров 5 (4 200) — 5,40 / 49,7%, 6,19 / 63,5%, 6,74 / 73,7%.
// node tools/sim-war-slot.js [боёв на вариант=1500] [остров=3] [рейтинг=2600]
import { createBattle } from '../server/game/battle.js';
import { aiTurn } from '../server/game/ai.js';
import { botTeamFor } from '../server/game/arena.js';
import { THEMES, STYLES, abilityCells } from '../server/config.js';
import { CARD, POOL_ALL } from '../server/cards.js';

const N = Number(process.argv[2] || 1500), ISL = Number(process.argv[3] || 3), RATING = Number(process.argv[4] || 2600);
const rnd = (n) => Math.floor(Math.random() * n);
const ORDER = ['common', 'rare', 'epic', 'legendary', 'mythic'];
const beater = (st) => Object.keys(STYLES).find((s) => STYLES[s].beats === st);
// те же редкости, уровни и звёзды — другие тянки нужного стиля (нет такой — тянка остаётся)
const restyle = (team, st) => team.map((u) => {
  const c = CARD[u.id];
  const pool = POOL_ALL.filter((x) => x.rarity === c.rarity && x.style === st && !team.some((t) => t.id === x.id));
  return pool.length ? { ...u, id: pool[rnd(pool.length)].id } : u;
});
const capOf = (team) => [...team].sort((x, y) => ORDER.indexOf(CARD[y.id].rarity) - ORDER.indexOf(CARD[x.id].rarity))[0].id;
function fight(team, foe, foeCap, theme) {
  const st = createBattle({ a: { name: 'A', team, captain: capOf(team) }, b: { name: 'B', team: foe, captain: foeCap }, seed: rnd(2 ** 31), theme, cells: abilityCells(ISL) });
  for (let g = 0; st.status === 'active' && g < 400; g++) aiTurn(st, st.active);
  const kos = st.sides.B.units.filter((x) => !x.alive).length, win = st.winner === 'A';
  return { pts: kos + (win ? 3 : 0), win };
}
const sum = { main: [0, 0], theme: [0, 0], counter: [0, 0] };
for (let k = 0; k < N; k++) {
  const theme = THEMES[rnd(THEMES.length)];
  const me = botTeamFor(ISL, RATING);
  const foe = botTeamFor(ISL, RATING * (0.95 + Math.random() * 0.1));
  const cnt = {};
  for (const u of foe.team) cnt[CARD[u.id].style] = (cnt[CARD[u.id].style] || 0) + 1;
  const top = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
  const variants = { main: me.team, theme: restyle(me.team, theme.style), counter: restyle(me.team, beater(top) || top) };
  for (const [v, team] of Object.entries(variants)) {
    const r = fight(team, foe.team, foe.captain, theme);
    sum[v][0] += r.pts;
    sum[v][1] += r.win ? 1 : 0;
  }
}
for (const [v, [p, w]] of Object.entries(sum)) console.log(v.padEnd(8), 'очков за атаку', (p / N).toFixed(2), '| побед', `${((w / N) * 100).toFixed(1)}%`);
console.log('боёв на вариант', N, '| остров', ISL, '| рейтинг', RATING);
