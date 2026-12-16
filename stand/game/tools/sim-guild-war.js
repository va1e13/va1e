// Битва гильдий: что решает число участников (гильдии, часть «г», docs/gildii.md §9).
// Две гильдии одной силы (у всех участников один рейтинг подбора, команды — как у ботов этого рейтинга), но разного
// размера. Каждый делает GUILD.war.attacks атак по случайному сопернику, по которому ещё можно бить; бой — ИИ против
// ИИ, очки — как в игре. Считается, как часто побеждает большая гильдия, по четырём правилам счёта:
//   best — в зачёт идут лучшие K атак гильдии (K — по две на участника меньшей): так было в записке хозяину и в игре
//          до 15.11.2026;
//   top  — в зачёт идут атаки N сильнейших участников (N — размер меньшей гильдии); остальные бьют вне зачёта;
//   avg  — как было в игре 15–16.11.2026: сумма очков; атак больше K — среднее очко за сделанную атаку × K;
//   cap  — как в игре с 16.11.2026: очки на участника состава — сумма × K / (все атаки состава), несделанная атака —
//          ноль у обеих сторон (guild-war.js, sideScore).
// 50% — число участников ничего не решает.
//   npm run sim:gwar [-- --n=300] [--seed=1] [--rating=2000] [--spread=0.12] [--pick=random|weak] [--flat] [--pertarget=3] [--part=0.75] [--trim=4 [--score=avg]]
// spread — разброс рейтинга участников внутри гильдии (σ / среднее): у настоящих гильдий участники разной силы.
// pick — кого бьют: random — случайного соперника (так считалось до 15.11.2026), weak — слабейшего из тех, по кому
// ещё можно бить. Очки за атаку от силы цели не зависят, а сила соперников в окне битвы видна — живые игроки бьют
// слабейшего (так делают игроки в tools/guild-month.js). С общим пределом (--flat) и weak меньшая гильдия побеждала чаще: ей было из кого
// выбирать, а большой приходилось бить всех подряд.
// Предел атак по одному сопернику — как в игре с 16.11.2026: 3 × (атакующих / защищающихся) с округлением вверх.
// У обеих сторон одинаковый выбор — мест для атак в полтора раза больше, чем самих атак, как при равных размерах:
// большая гильдия может бить каждого участника маленькой много раз, маленькая — каждого участника большой реже.
// flat — как было до 16.11.2026: три атаки по сопернику у всех (для сравнения).

import { GUILD } from '../server/config.js';
import { createBattle, rand } from '../server/game/battle.js';
import { aiTurn } from '../server/game/ai.js';
import { botTeamFor } from '../server/game/arena.js';
import { matchRating } from '../server/game/user.js';

const opt = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const i = a.indexOf('='); return i < 0 ? [a.slice(2), true] : [a.slice(2, i), a.slice(i + 1)]; }));
const N = Number(opt.n || 300), SEED = Number(opt.seed || 1), RATING = Number(opt.rating || 2000), SPREAD = Number(opt.spread ?? 0.12);
const PICK = opt.pick === 'weak' ? 'weak' : 'random';
const SCALE = !opt.flat; // предел атак по сопернику — по размерам гильдий, как в игре с 16.11.2026; --flat — общий, как было
const TRIM = Number(opt.trim || 0);
const PART = Number(opt.part ?? 1); // доля атак, которые игроки делают на самом деле (1 — бьют все)
const W = GUILD.war;
const PT = Number(opt.pertarget || W.perTarget); // предел атак по одному сопернику (проба: --pertarget=2)
const S = { rng: (SEED * 7919 + 13) | 0 };
const R = () => rand(S);
const pct1 = (x) => `${(x * 100).toFixed(0)}%`;
const gauss = () => { let s = 0; for (let k = 0; k < 6; k++) s += R(); return (s - 3) / Math.sqrt(0.5); };

// команды берутся из заранее собранного набора (сборка бота под рейтинг — дорогая): по 40 на шаг рейтинга в 2%
const POOL = new Map();
function teamAt(rating) {
  const key = Math.round(Math.log(rating / RATING) / Math.log(1.02));
  if (!POOL.has(key)) POOL.set(key, Array.from({ length: 40 }, () => { const bt = botTeamFor(5, RATING * 1.02 ** key); return { ...bt, rating: matchRating(bt.team, bt.captain) }; }));
  const list = POOL.get(key);
  return list[Math.floor(R() * list.length)];
}
const guild = (n) => Array.from({ length: n }, () => teamAt(Math.max(RATING * 0.6, RATING * (1 + SPREAD * gauss()))));
function fight(a, b, seed) {
  const st = createBattle({ a: { name: 'a', team: a.team, captain: a.captain }, b: { name: 'b', team: b.team, captain: b.captain }, seed, theme: null });
  for (let g = 0; st.status === 'active' && g < 300; g++) aiTurn(st, st.active);
  const kos = st.sides.B.units.filter((x) => !x.alive).length;
  return Math.min(8, kos * W.koPoint + (st.winner === 'A' ? W.winPoints : 0));
}
// Атаки стороны: каждый бьёт по случайному сопернику, у которого ещё есть место (perTarget); counted — кто в зачёте
// (правило top: только их атаки занимают места у соперников). Порядок атак случайный.
function attacks(mine, theirs, counted, seed) {
  const hits = theirs.map(() => 0), out = [];
  const limit = SCALE ? Math.max(1, Math.ceil((PT * (counted ? counted.size : mine.length)) / theirs.length)) : PT;
  const order = [];
  mine.forEach((m, i) => { for (let k = 0; k < W.attacks; k++) order.push(i); });
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  for (const i of order) {
    if (PART < 1 && R() >= PART) continue; // не пришёл
    const inScore = !counted || counted.has(i);
    const free = theirs.map((_, j) => j).filter((j) => !inScore || hits[j] < limit);
    if (!free.length) { out.none = (out.none || 0) + 1; continue; }
    const j = PICK === 'weak' ? free.reduce((b, x) => (theirs[x].rating < theirs[b].rating ? x : b), free[0]) : free[Math.floor(R() * free.length)];
    if (inScore) hits[j]++;
    out.push({ i, pts: fight(mine[i], theirs[j], (seed * 31 + out.length * 7 + i) | 0) });
  }
  return out;
}
const topSet = (g, n) => new Set(g.map((m, i) => [m.rating, i]).sort((x, y) => y[0] - x[0]).slice(0, n).map((x) => x[1]));
const sumTop = (list, k) => list.map((a) => a.pts).sort((x, y) => y - x).slice(0, k).reduce((a, x) => a + x, 0);

console.log(`Битва гильдий одной силы, разного размера · ${N} битв на строку · рейтинг участников ${RATING} ± ${Math.round(SPREAD * 100)}% · зерно ${SEED} · бьют ${PICK === 'weak' ? 'слабейшего из доступных' : 'случайного'}${PART < 1 ? ` · делают ${Math.round(PART * 100)}% атак` : ''}${SCALE ? '' : ' · предел по одному сопернику — общий, как до 16.11.2026 (--flat)'}`);
const scoreOf = (l, K) => { const t = l.reduce((x, a) => x + a.pts, 0); return l.length > K ? Math.round((t * K) / l.length) : t; };
// проба «очки на участника»: сумма очков × K / (все атаки состава) — несделанная атака считается нулём у обеих
// сторон, а не только у меньшей (в игре сейчас у большей гильдии считается среднее по сделанным атакам)
const scoreCap = (l, K, n) => Math.round((l.reduce((x, a) => x + a.pts, 0) * K) / (W.attacks * n));
// --trim=N: гильдии одного размера и одной силы, но первая перед битвой исключила N слабейших (в состав битвы они не
// попали). Счёт — как в игре. Сколько она так выигрывает — столько главе «стоит» слабый участник.
if (TRIM) {
  console.log(`  первая гильдия перед битвой исключила ${TRIM} слабейших · счёт ${opt.score === 'avg' ? '— среднее за сделанную атаку × K (15–16.11.2026)' : 'как в игре — очки на участника'}`);
  for (const n of [12, 10, 8]) {
    let win = 0, diff = 0;
    for (let w = 0; w < N; w++) {
      const A = guild(n).sort((x, y) => y.rating - x.rating).slice(0, n - TRIM), B = guild(n), K = W.attacks * Math.min(A.length, B.length);
      const la = attacks(A, B, null, w * 2 + 1), lb = attacks(B, A, null, w * 2 + 2);
      const va = opt.score === 'avg' ? scoreOf(la, K) : scoreCap(la, K, A.length), vb = opt.score === 'avg' ? scoreOf(lb, K) : scoreCap(lb, K, B.length);
      win += va > vb ? 1 : va === vb ? 0.5 : 0; diff += va - vb;
    }
    console.log(`  ${n - TRIM} (из ${n}) против ${n}   первая побеждает ${pct1(win / N).padStart(4)} · разница ${(diff / N >= 0 ? '+' : '') + (diff / N).toFixed(1)}`);
  }
  process.exit(0);
}
console.log('  размеры        до 15.11: лучшие K атак              проба: N сильнейших в зачёте          15–16.11: сверх K — среднее × K        сейчас: очки на участника             у большой атак без цели');
for (const [big, small] of [[12, 12], [12, 10], [12, 8], [12, 6], [12, 3], [8, 5], [6, 3]]) {
  const res = { best: [0, 0, 0], top: [0, 0, 0], avg: [0, 0, 0], cap: [0, 0, 0] }; // [побед большей, ничьих, сумма разницы очков]
  let none = 0;
  for (let w = 0; w < N; w++) {
    const A = guild(big), B = guild(small), K = W.attacks * Math.min(big, small);
    // best: все атакуют, в зачёт — лучшие K
    const a1 = attacks(A, B, null, w * 2 + 1), b1 = attacks(B, A, null, w * 2 + 2);
    const sa = sumTop(a1, K), sb = sumTop(b1, K);
    none += a1.none || 0;
    res.best[0] += sa > sb; res.best[1] += sa === sb; res.best[2] += sa - sb;
    // avg: те же атаки, счёт как в игре — сумма; атак больше K — среднее за атаку × K
    const va = scoreOf(a1, K), vb = scoreOf(b1, K);
    res.avg[0] += va > vb; res.avg[1] += va === vb; res.avg[2] += va - vb;
    const ca = scoreCap(a1, K, big), cb = scoreCap(b1, K, small);
    res.cap[0] += ca > cb; res.cap[1] += ca === cb; res.cap[2] += ca - cb;
    // top: в зачёте — N сильнейших большей гильдии (у меньшей — все)
    const cnt = topSet(A, small);
    const a2 = attacks(A, B, cnt, w * 2 + 3).filter((x) => cnt.has(x.i)), b2 = attacks(B, A, null, w * 2 + 4);
    const ta = a2.reduce((s, x) => s + x.pts, 0), tb = b2.reduce((s, x) => s + x.pts, 0);
    res.top[0] += ta > tb; res.top[1] += ta === tb; res.top[2] += ta - tb;
  }
  const line = (r) => `большая побеждает ${pct1((r[0] + r[1] / 2) / N).padStart(4)} · разница ${(r[2] / N >= 0 ? '+' : '') + (r[2] / N).toFixed(1)}`.padEnd(38);
  console.log(`  ${String(big).padStart(2)} против ${String(small).padEnd(2)}   ${line(res.best)}  ${line(res.top)}  ${line(res.avg)}  ${line(res.cap)}  ${pct1(none / (N * big * W.attacks))}`);
}
