// Симуляция баланса: ИИ против ИИ на случайных командах.
// node tools/simulate.js [боёв на сценарий]

import { createBattle, rand } from '../server/game/battle.js';
import { aiTurn } from '../server/game/ai.js';
import { POOL_ALL, beauty } from '../server/cards.js';
import { THEMES } from '../server/config.js';

const N = Number(process.argv[2] || 2000);
const seedState = { rng: 12345 };
const pick = (arr) => arr[Math.floor(rand(seedState) * arr.length)];

function randomTeam() {
  const ids = new Set();
  while (ids.size < 5) ids.add(pick(POOL_ALL).id);
  return [...ids];
}

// Подбирает общий уровень так, чтобы сумма Красоты команды была ≈ target.
function levelTeam(ids, target) {
  const make = (L) => ids.map((id) => {
    const level = Math.max(1, Math.min(50, Math.round(L)));
    return { id, level, stars: Math.max(1, Math.ceil(level / 10)) };
  });
  const total = (team) => team.reduce((a, t) => a + beauty(POOL_ALL.find((c) => c.id === t.id), t.level, t.stars), 0);
  let lo = 1, hi = 50;
  for (let k = 0; k < 30; k++) {
    const mid = (lo + hi) / 2;
    if (total(make(mid)) < target) lo = mid; else hi = mid;
  }
  const team = make(hi);
  return { team, power: total(team) };
}

function run(ratio, label) {
  let weakWins = 0, firstWins = 0, jury = 0, turns = 0, skills = 0, attacks = 0;
  const powRatios = [];
  for (let n = 0; n < N; n++) {
    const strongIds = randomTeam(), weakIds = randomTeam();
    const base = 1500 + rand(seedState) * 1500;
    const strong = levelTeam(strongIds, base);
    const weak = levelTeam(weakIds, base * ratio);
    powRatios.push(weak.power / strong.power);
    const weakIsA = n % 2 === 0;
    const a = weakIsA ? weak : strong, b = weakIsA ? strong : weak;
    const st = createBattle({
      a: { name: 'A', team: a.team, captain: a.team[0].id },
      b: { name: 'B', team: b.team, captain: b.team[0].id },
      seed: (n * 7919) | 0,
      theme: THEMES[n % 3],
    });
    let guard = 0;
    while (st.status === 'active' && guard++ < 100) aiTurn(st, st.active);
    for (const e of st.events) { if (e.t === 'skill') skills++; if (e.t === 'attack') attacks++; }
    const weakSide = weakIsA ? 'A' : 'B';
    if (st.winner === weakSide) weakWins++;
    if (st.winner === st.first) firstWins++;
    if (st.reason === 'jury') jury++;
    turns += st.turn;
  }
  const avgRatio = powRatios.reduce((a, b) => a + b, 0) / N;
  console.log(`${label.padEnd(22)} слабее на ${Math.round((1 - avgRatio) * 100)}%: ` +
    `слабая побеждает ${pct(weakWins)} · первый ход побеждает ${pct(firstWins)} · ` +
    `решение жюри ${pct(jury)} · ходов в среднем ${(turns / N).toFixed(1)} · навыков на бой ${(skills / N).toFixed(1)} (ударов ${(attacks / N).toFixed(1)})`);
}
const pct = (x) => `${Math.round((x / N) * 100)}%`;

run(1.0, 'Равные команды');
run(0.85, 'Подбор ±15% (край)');
run(0.92, 'Подбор, середина');
run(0.7, 'Сильно слабее');
