// Баланс Бездны (game/abyss.js, config ABYSS): ИИ против залов. README «Бездна».
//   node tools/sim-abyss.js cb [--n=120] [--floor=3,4] [--only=barrier,thrall] [--kind=boss] [--seed=N] [--set=ABYSS.cb.barrier.pct=0.4] [--jobs=N]
//     Каждый кокблок отдельно (отряд или, с --kind=boss, злодей этажа с одним этим приёмом; Стражи — всегда злодей). Две команды:
//       «с ответом» — в составе карты, которые на приём отвечают (COUNTER ниже), и ИИ играет под приёмы;
//       «без ответа» — этих карт нет, и ИИ приёмы не учитывает (st.abyss.naive — «тупая сила»).
//     Сила команды — ×0,8…×2 от ориентира зала. Итог — сколько силы нужно команде без ответа, чтобы побеждать так же часто,
//     как команда с ответом на ×1 (цель хозяина игры — ×1,4–1,5 на зал из двух приёмов: «если человек игнорирует кокблок то
//     ему придется больше тупой силы отряда вложить чем чел который будет играть нужными картами»), и «цена» приёма каждой
//     команде — сколько силы ей нужно, чтобы с приёмом побеждать, как без него на ×1.
//   node tools/sim-abyss.js rooms [--n=100] [--weeks=4] [--from=0] [--floor=3,4] [--seed=N] [--jobs=N]
//     Залы нескольких недель как есть (--from — с какой недели от нынешней). Команда с ответом на оба приёма зала на ×0,8 / ×1 /
//     ×1,2 (и сколько у неё трёх звёзд) и команда без ответа (роли наугад, ИИ приёмы не учитывает) на ×1…×1,8. Главная мерка —
//     «половина побед»: во сколько раз больше силы нужно команде без ответа, чтобы побеждать в половине боёв, чем команде с
//     ответом (по частям, по приёмам, по залу целиком — по труднейшей половине — и по этажу). «Как с ответом на ×1» — сколько
//     силы нужно команде без ответа, чтобы побеждать так же часто, как команда с ответом на ×1: в залах Луны, где та выигрывает
//     70–95%, это число раздуто. Ответ, который под печать «Только …» целиком не собрать, — сколько получится (верс «Уз»
//     всегда), такие части помечены. Ориентир зала (power) — сила, с которой команда с ответом выигрывает около половины боёв.
//   node tools/sim-abyss.js opp [--n=120] [--floor=1,2,3,4] [--only=tartaglia,genshin] [--jobs=N]
//     Отряд каждого верса и каждый злодей на каждом этаже без приёмов и печати (поправка ABYSS.oppK выключена), команда
//     наугад: сколько силы к ориентиру нужно, чтобы побеждать в половине боёв, и строка для ABYSS.oppK (обратное число).
//     --only — только эти версы и злодеи (новый злодей: --only=<его id>). --half=2 — вторая половина этажа со своими числами
//     (IV: ABYSS.floors[3].half2 — ориентиры, редкости, злодей); --oppk=on — поправки не выключать: сверка подгонки (к своему
//     ориентиру соперницы обеих половин должны быть одинаково трудны).
//   node tools/sim-abyss.js run [--n=60] [--weeks=4] [--from=0] [--floor=1,2,3,4] [--seed=N] [--jobs=N] [--player=careful] [--first=0]
//     Забег по этажу (05.12.2026): одна команда проходит залы этажа подряд с переносом Харизмы, «Передышкой» и дарами, как в
//     игре; сила — ×0,8…×1,4 к ориентиру среднего зала этажа. Доля побед в каждом зале свежей командой и в забеге с первой
//     попытки, Харизма и павшие на входе, сколько этажей пройдено, без перезапуска и за сколько боёв; «половина побед» по залам.
//     --player=careful — в забеге за игрока ходит «аккуратный игрок» (carefulTurn ниже: раненую — в запас, сначала лечение, потом
//     добивание, долечиться перед следующим залом), иначе — ИИ боя как есть; --first=0 — без Дара перед 1-м залом (ABYSS.run.first);
//     --muses=N — Муз в команде не меньше N (аккуратному — 1); его числа — --bench, --heal-at, --safe-k, --stall, --edge (у carefulTurn).
//     --half=1|2 — только эта половина IV этажа (в итогах половины со своими числами — строками «IV·1» и «IV·2»); --bond=no —
//     команда без тянок верса «Уз» (у игрока их нет: «Узы» режут ей удар, «Луна недели» не помогает).
// --set=путь=число — числа config в памяти (несколько через запятую), как в sim-abilities.js. --jobs — сколько процессов
// считают разом (по умолчанию — ядер без одного).
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createBattle, rand, applyAction, expectedDamage, posePower, fieldUnits } from '../server/game/battle.js';
import { aiTurn, bestPlan } from '../server/game/ai.js';
import { POOL_ALL } from '../server/cards.js';
import * as CFG from '../server/config.js';
import { ABYSS, BOSSES, BATTLE, SKILLS, weekKey, weekStart } from '../server/config.js';
import { teamPower } from '../server/game/user.js';
import { makeWeek, squadPart, bossPart, bondCut, safeOf, floorOf } from '../server/game/abyss.js';
import { fitsRule } from '../server/game/trials.js';

const opt = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const MODE = process.argv[2] || 'cb';
const WORKER = process.argv.includes('--worker');
const SEED = Number(opt('seed', 0));
const FLOORS = opt('floor', '3,4').split(',').map((x) => Number(x) - 1);
const ONLY = opt('only', '').split(',').filter(Boolean);
const KIND = opt('kind', ''); // cb: squad (по умолчанию) или boss — на ком меряем приём (Стражи — всегда злодей)
const HALF = Math.max(0, Number(opt('half', 1)) - 1); // opp, run: --half=2 — вторая половина этажа (IV: свои числа, floors[].half2)
const JOBS = Math.max(1, Number(opt('jobs', Math.max(1, os.cpus().length - 1))));
for (const s of opt('set', '').split(',').filter(Boolean)) {
  const [path, v] = s.split('=');
  const keys = path.split('.');
  let o = CFG;
  for (const k of keys.slice(0, -1)) o = o[k];
  o[keys.at(-1)] = Number(v);
}
const seedState = { rng: (7331 + SEED * 1000003) | 0 };
const R = () => rand(seedState);
const pick = (arr) => arr[Math.floor(R() * arr.length)];
const VERSES = [...new Set(POOL_ALL.map((c) => c.verse))];
const RARS = ['common', 'rare', 'epic', 'legendary', 'mythic'];
const ROMAN = (f) => ['I', 'II', 'III', 'IV'][f];

// Что отвечает на кокблок составом (для нас; в игре подсказок нет). yes — сколько тянок каких ролей нужно; no — каких ролей
// в команде без ответа нет; verse — тянки верса «Уз»; styles — три стиля против одного; even — сила ровно, без «одной сильной».
// Похищение навыков составом не отвечается — только игрой (потратить навыки до кражи): у него разница — только в игре ИИ
const COUNTER = {
  brand: { yes: { muse: 2 }, no: ['muse'] }, // лечение снимает Клеймо
  theft: { yes: {}, no: [] },
  guards: { yes: { star: 2 }, no: ['star'] }, // удары по нескольким и сильные удары Звёзд
  barrier: { yes: { star: 2 }, no: ['star'] }, // сильные удары
  charge: { yes: { icon: 1 }, no: ['icon'] }, // щиты на подиум («Заслон», «Прикрытие»), слабых — в запас
  pest: { yes: { muse: 1 }, no: ['muse'] }, // лечение и «Очищение»
  doom: { yes: { icon: 1 }, no: ['icon'] }, // провокация
  mirror: { yes: { rebel: 1, muse: 1 }, no: ['rebel', 'muse'] }, // «Разоружение», яд
  bond: { verse: true }, // тянки верса
  thrall: { yes: { icon: 1, muse: 1 }, no: ['icon', 'muse'] }, // провокация, лечение; «сила ровно» (even) — не ответ: без своей сильной команда слабее сама по себе (03.12.2026)
  thirst: { yes: { icon: 1, muse: 1 }, no: ['icon', 'muse'] }, // щиты, яд на главаре
};

// Команда игрока: редкости этажа, роли — по условию; уровень под силу target (carry — «одна сильная»: первая на уровне L,
// остальные втрое ниже, так качают живые игроки)
function playerTeam(rars, target, { need = {}, ban = [], verse = null, noVerse = null, style = null, styles = false, carry = false, seal = null } = {}) {
  const used = new Set();
  // нужные роли — на подиум рядом с главной (места 1, 2, потом запас 3, 4): главная (место 0, у «одной сильной» — на уровне L)
  // остаётся любой ролью, как у живых игроков, которые добавляют к своей сильнейшей Икону или Музу. До 03.12.2026 нужная роль
  // вставала на место 0 — главной становилась Икона или Муза, и команда «с ответом» выходила слабее на ровном месте
  const want = Object.entries(need).flatMap(([r, n]) => Array(n).fill(r));
  const roleAt = [];
  [1, 2, 3, 4, 0].forEach((slot, j) => { if (want[j]) roleAt[slot] = want[j]; });
  // печать «Не меньше N …» (05.12.2026 — 2 из 5): стиль печати — у последних N мест (запас), как у живых игроков, которые
  // добирают под неё слабых; у печати без min — у всех пяти
  const sealN = seal?.kind === 'only' ? Math.min(5, seal.min ?? 5) : 5;
  const ids = rars.map((r0, i) => {
    const r = seal?.kind === 'noMythic' && r0 === 'mythic' ? 'legendary' : r0;
    const role = roleAt[i] || null;
    const order = RARS.map((_, j) => j).sort((x, y) => Math.abs(x - RARS.indexOf(r)) - Math.abs(y - RARS.indexOf(r)) || y - x);
    for (const ri of order) {
      const list = POOL_ALL.filter((c) => c.rarity === RARS[ri] && !used.has(c.id) && (!role || c.role === role) && !ban.includes(c.role)
        && (!verse || c.verse === verse) && (!noVerse || c.verse !== noVerse) && (!style || c.style === style)
        && (!seal || i < 5 - sealN || fitsRule(seal, c.id)) && !(seal?.kind === 'noMythic' && c.rarity === 'mythic'));
      if (!list.length) continue;
      const c = pick(list);
      used.add(c.id);
      return c.id;
    }
    return null;
  });
  if (ids.includes(null)) return null;
  if (styles && new Set(ids.map((id) => POOL_ALL.find((c) => c.id === id).style)).size < 3) return null;
  const make = (L) => ids.map((id, i) => {
    const level = Math.max(1, Math.min(100, Math.round(carry && i ? L / 3 : L)));
    return { id, level, stars: Math.max(1, Math.ceil(level / 10)), alt: 0 };
  });
  let lo = 1, hi = 300;
  for (let k = 0; k < 30; k++) { const mid = (lo + hi) / 2; if (teamPower(make(mid)) < target) lo = mid; else hi = mid; }
  const t = make(hi);
  return teamPower(t) >= target * 0.97 ? t : null; // не дотянуть (уровень 100) — нет такой команды
}
const teamOf = (rars, target, o) => { for (let t = 0; t < 20; t++) { const m = playerTeam(rars, target, o); if (m) return m; } return null; };

// Соперница: отряд верса (ориентир первого зала этажа) или злодей этажа (третий зал) — те же функции, что у недели
function opponent(f, kind, cb, verse = null) {
  if (kind === 'boss') {
    const list = BOSSES.filter((q) => !(ABYSS.bossNo[q.move.kind] || []).some((x) => cb.includes(x)));
    const q = pick(list);
    return bossPart(R, q, f, 2, cb, cb.includes('bond') ? q.verse : null);
  }
  const v = verse || pick(VERSES);
  return squadPart(R, f, 0, v, cb, cb.includes('bond') ? v : null);
}

// ---------- аккуратный игрок забега (06.12.2026) ----------
// Хозяин игры на разборе: «с помощью хилеров и даров бездны можно отлично отхилить команду подготовив ее под 2 зал, я так
// делал». ИИ боя этого не делает: он бьёт, пока может, и добивает последнюю соперницу первым же ударом, а лечение в его плане
// идёт после ударов (bestPlan: «так добивания идут раньше»). Аккуратный игрок ходит, как ИИ, и ещё:
//   1) тянку ниже BENCH Харизмы на подиуме уводит в запас, если в запасе есть заметно целее (+BENCH_GAP);
//   1б) кто-то на подиуме ниже HEAL_AT — сначала лечение (ИИ ценит удар выше и лечит поздно);
//   2) удар, которым бой кончится, — последним: сначала лечение, что есть у Муз (навык, «Восстановление», «Прилив сил»);
//   3) в зале, после которого забег идёт дальше, последнюю соперницу не добивает, пока команда на подиуме ранена (ниже WHOLE),
//      соперницы за свой ход не могут выбить никого (их удары с запасом SAFE_K), а лечение будет в этот или следующий ход, —
//      не дольше STALL своих ходов и не у края боя по времени. Звезду «быстро» он так может отдать — живой так и играет.
// В игре этого нет: это модель живого игрока для расчёта.
// Числа можно менять из командной строки: --bench, --heal-at (0 — без раннего лечения), --safe-k, --stall, --edge (сколько ходов
// до конца боя по времени он ещё ждёт с добиванием).
const BENCH = Number(opt('bench', 0.3)), BENCH_GAP = 0.3, HEAL_AT = Number(opt('heal-at', 0.5)), WHOLE = 0.85, SAFE_K = Number(opt('safe-k', 1.8)),
  STALL = Number(opt('stall', 4)), EDGE = Number(opt('edge', 4));
const HEAL_AB = new Set(['heal2', 'regen']);
export const WHY = { n: 0, whole: 0, limit: 0, time: 0, noheal: 0, unsafe: 0, stall: 0 }; // SIM_WHY=1 — почему не ждал (отладка)
const hurtOf = (st) => fieldUnits(st, 'A').filter((x) => x.hp < x.maxHp * 0.95).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
const woundedBelow = (st, k) => fieldUnits(st, 'A').some((x) => x.hp < x.maxHp * k);
function healActs(st) {
  const hurt = hurtOf(st);
  if (!hurt.length) return [];
  const out = [];
  for (const m of fieldUnits(st, 'A')) {
    if (m.acted || m.emb || m.sleep || m.away || m.thrall) continue;
    if (m.role === 'muse' && m.cd === 0) out.push({ type: 'skill', u: m.i, target: SKILLS.muse.team ? m.i : hurt[0].i });
    (m.ab || []).forEach((id, k) => { if (HEAL_AB.has(id) && !(m.acd?.[k] > 0)) out.push({ type: 'ability', u: m.i, k, ...(id === 'regen' ? { target: hurt[0].i } : {}) }); });
  }
  return out;
}
const healSoon = (st) => fieldUnits(st, 'A').some((m) => !m.emb && !m.sleep && ((m.role === 'muse' && m.cd <= 2) || (m.ab || []).some((id, k) => HEAL_AB.has(id) && !(m.acd?.[k] > 2))));
function safeToWait(st) {
  const foes = fieldUnits(st, 'B').filter((e) => !e.emb && !e.sleep && !e.away && !e.thrall);
  return fieldUnits(st, 'A').every((t) => foes.reduce((s, e) => s + expectedDamage(e, t, posePower(st)) * SAFE_K * (e.queen ? 2 : 1), 0) < t.hp + (t.shield || 0));
}
const endsFight = (st, a) => { const c = structuredClone(st); const r = applyAction(c, 'A', a); return r.ok && c.status === 'done' && c.winner === 'A'; };
// cc — счётчики боя: carry (Харизма пойдёт в следующий зал), stalled, healed, benched
function carefulTurn(st, cc) {
  const turn = st.turn;
  const mine = () => st.status === 'active' && st.active === 'A' && st.turn === turn;
  const S = st.sides.A;
  for (const u of fieldUnits(st, 'A')) {
    if (!mine() || u.acted || u.away || u.thrall || u.queen || u.hp / u.maxHp >= BENCH || st.energy.A < BATTLE.costs.swap) continue;
    const r = S.reserve.map((i) => S.units[i]).filter((x) => x.alive && x.hp / x.maxHp >= u.hp / u.maxHp + BENCH_GAP).sort((a, b) => b.hp / b.maxHp - a.hp / a.maxHp)[0];
    if (r && applyAction(st, 'A', { type: 'swap', u: u.i, reserve: r.i }).ok) cc.benched++;
  }
  if (mine() && woundedBelow(st, HEAL_AT)) for (const h of healActs(st)) if (applyAction(st, 'A', h).ok) cc.early++;
  for (let guard = 0; guard < 16 && mine(); guard++) {
    const plan = bestPlan(st, 'A');
    if (!plan.length) break;
    if (cc.carry && endsFight(st, plan[0])) {
      let healed = 0;
      if (woundedBelow(st, 0.95)) for (const h of healActs(st)) if (applyAction(st, 'A', h).ok) healed++;
      if (healed) { cc.healed += healed; continue; }
      if (process.env.SIM_WHY) { const W_ = woundedBelow(st, WHOLE), L_ = cc.stalled < STALL, T_ = st.turn <= BATTLE.maxTurns - EDGE, H_ = healSoon(st), S_ = safeToWait(st); WHY.n++; if (!W_) WHY.whole++; else if (!L_) WHY.limit++; else if (!T_) WHY.time++; else if (!H_) WHY.noheal++; else if (!S_) WHY.unsafe++; else WHY.stall++; }
      if (woundedBelow(st, WHOLE) && cc.stalled < STALL && st.turn <= BATTLE.maxTurns - EDGE && healSoon(st) && safeToWait(st)) {
        cc.stalled++;
        break; // ход кончается без добивания
      }
    }
    if (!applyAction(st, 'A', plan[0]).ok) break;
  }
  if (mine()) applyAction(st, 'A', { type: 'end' });
}

// Бой ИИ против ИИ; naive — игрок не учитывает приёмы главаря; run — забег: { carry — доля Харизмы каждой по порядку команды
// (0 — пала раньше), gifts — взятые дары, careful — за игрока ходит аккуратный игрок, last — последний зал этажа }.
// end — доля Харизмы каждой в конце боя (0 — пала); cc — что делал аккуратный игрок
function fight(f, part, mine, seal, k, moon, naive, run = null, h = 0) {
  const fl = floorOf(f, h);
  const st = createBattle({
    a: { name: 'A', team: mine, captain: mine[0].id }, b: { name: 'B', team: part.team, captain: part.captain },
    seed: (k * 7919 + f * 31 + SEED * 104729) | 0, theme: null, ...(part.trial ? { trial: part.trial } : {}), cells: 2, cellsB: fl.cells,
    abyss: { cb: part.cb, seal, bond: part.bond || null, cut: bondCut(fl), moon, theft: fl.theft, thrall: fl.thrall, guardHp: fl.guards?.hp,
      ...(run ? { carry: run.carry, gifts: run.gifts } : {}) },
  });
  if (naive) st.abyss.naive = true;
  let guard = 0;
  const cc = run?.careful ? { carry: !run.last, stalled: 0, healed: 0, benched: 0, early: 0 } : null;
  while (st.status === 'active' && guard++ < 200) {
    if (cc && st.active === 'A') carefulTurn(st, cc);
    else aiTurn(st, st.active);
  }
  const win = st.winner === 'A', safe = safeOf(fl);
  const fallen = st.sides.A.units.filter((x) => !x.alive && !x.gone).length; // павшие в этом бою — как звезда в игре
  const turns = (st.abyss?.a || 0) + (st.active === 'A' ? 1 : 0);
  return { win, three: win && fallen <= safe && turns <= fl.fast, fast: win && turns <= fl.fast, safe: win && fallen <= safe, fallen, cc,
    end: st.sides.A.units.map((x) => (x.alive ? Math.min(1, x.hp / x.maxHp) : 0)) };
}
const cell = () => ({ n: 0, win: 0, three: 0, fast: 0, safe: 0 });
const addTo = (c, r) => { c.n++; if (r.win) c.win++; if (r.three) c.three++; if (r.fast) c.fast++; if (r.safe) c.safe++; };
const p = (c) => (c && c.n ? c.win / c.n : null);

// Сколько силы нужно кривой curve (ratio → клетка), чтобы побеждать с долей goal: линейно между соседними точками
function needOf(curve, ratios, goal) {
  for (let i = 0; i < ratios.length; i++) {
    const a = p(curve[ratios[i]]);
    if (a === null || a < goal) continue;
    const prev = i ? p(curve[ratios[i - 1]]) : null;
    return prev !== null && a > prev ? ratios[i - 1] + (ratios[i] - ratios[i - 1]) * (goal - prev) / (a - prev) : ratios[i];
  }
  return null;
}
const fmtNeed = (x, ratios) => (x === null ? `>${ratios.at(-1)}` : `×${x.toFixed(2)}`);
// Сила, на которой кривая побеждает в половине боёв: линейно между соседними точками; за краями — край со знаком
// (≤ — побеждает в половине уже на первой точке; > — не добирает и на последней: считается за последнюю + 0,2)
function p50Of(curve, ratios) {
  const pts = ratios.map((x) => [x, p(curve[x])]).filter(([, q]) => q !== null);
  if (!pts.length) return { x: ratios.at(-1) + 0.2, m: '>', at: ratios.at(-1) };
  if (pts[0][1] >= 0.5) return { x: pts[0][0], m: '≤' };
  for (let i = 1; i < pts.length; i++) {
    if (pts[i][1] < 0.5) continue;
    const [x0, a] = pts[i - 1], [x1, b] = pts[i];
    return { x: x0 + ((x1 - x0) * (0.5 - a)) / (b - a), m: '' };
  }
  return { x: pts.at(-1)[0] + 0.2, m: '>', at: pts.at(-1)[0] };
}
const fmtP50 = (v) => `${v.m}×${(v.m === '>' ? v.at : v.x).toFixed(2)}`;

// Параллельно: каждая задача — отдельный процесс с теми же ключами и --worker --task=…, ответ — строка JSON
async function runJobs(tasks) {
  if (JOBS <= 1 || tasks.length <= 1) return tasks.map((t) => WORK[MODE](t));
  const self = fileURLToPath(import.meta.url);
  const pass = process.argv.slice(3).filter((a) => !a.startsWith('--jobs=') && !a.startsWith('--task='));
  const out = new Array(tasks.length);
  let next = 0, done = 0;
  await new Promise((resolve, reject) => {
    const launch = () => {
      if (next >= tasks.length) return;
      const i = next++;
      const ch = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', self, MODE, ...pass, '--worker', `--task=${JSON.stringify(tasks[i])}`], { stdio: ['ignore', 'pipe', 'inherit'] });
      let buf = '';
      ch.stdout.on('data', (d) => { buf += d; });
      ch.on('close', (code) => {
        if (code) return reject(new Error(`задача ${JSON.stringify(tasks[i])}: код ${code}`));
        out[i] = JSON.parse(buf.trim().split('\n').at(-1));
        process.stderr.write(`\r${++done}/${tasks.length}`);
        if (done === tasks.length) { process.stderr.write('\n'); resolve(); } else launch();
      });
    };
    for (let k = 0; k < Math.min(JOBS, tasks.length); k++) launch();
  });
  return out;
}

// ---------- режим cb: каждый кокблок отдельно ----------
const RATIOS = [0.8, 1, 1.2, 1.4, 1.6, 1.8, 2];
function cbTask({ f, k }) {
  const N = Number(opt('n', 120));
  const fl = ABYSS.floors[f], C = COUNTER[k];
  const kind = k === 'guards' ? 'boss' : KIND || 'squad';
  const cb = k === 'none' ? [] : [k];
  // состав: side yes / no; withCb — с приёмом или без (база той же команды)
  const run = (side, ratio, withCb) => {
    const c = cell();
    for (let i = 0; i < N; i++) {
      const part = opponent(f, kind, withCb ? cb : [], null);
      let o = {};
      if (C) {
        if (C.verse) o = side === 'yes' ? { verse: part.verse } : { noVerse: part.verse };
        else if (C.styles) o = side === 'yes' ? { styles: true } : { style: pick(['bold', 'elegant', 'cute']) };
        else o = side === 'yes' ? { need: C.yes } : { ban: C.no };
        if (C.even) o.carry = side === 'no';
      }
      if (o.carry === undefined) o.carry = i % 2 === 1;
      const mine = teamOf(fl.rar[i % 2], part.power * ratio, o);
      if (!mine) continue;
      addTo(c, fight(f, part, mine, null, i, null, side === 'no'));
    }
    return c;
  };
  const yes = {}, no = {};
  for (const r of RATIOS) { yes[r] = run('yes', r, true); if (k !== 'none') no[r] = run('no', r, true); }
  const base = k === 'none' ? null : { yes: run('yes', 1, false), no: run('no', 1, false) };
  return { f, k, yes, no, base };
}
async function cbMode() {
  const keys = Object.keys(ABYSS.cb).filter((k) => !ONLY.length || ONLY.includes(k));
  const tasks = FLOORS.flatMap((f) => [...(ONLY.length ? [] : ['none']), ...keys].map((k) => ({ f, k })));
  const rows = await runJobs(tasks);
  const pct = (c) => (c && c.n ? `${Math.round((c.win / c.n) * 100)}`.padStart(3) : '  —');
  for (const r of rows) {
    if (r.k === 'none') { console.log(`${ROMAN(r.f)} ${'none'.padEnd(8)} команда наугад: ${RATIOS.map((x) => pct(r.yes[x])).join(' ')}`); continue; }
    const need = needOf(r.no, RATIOS, p(r.yes[1]));
    const costYes = needOf(r.yes, RATIOS, p(r.base.yes)), costNo = needOf(r.no, RATIOS, p(r.base.no));
    console.log(`${ROMAN(r.f)} ${r.k.padEnd(8)} с ответом: ${RATIOS.map((x) => pct(r.yes[x])).join(' ')} | без: ${RATIOS.map((x) => pct(r.no[x])).join(' ')}`
      + ` | без приёма на ×1: ${pct(r.base.yes)} / ${pct(r.base.no)} | цена приёма: с ответом ${fmtNeed(costYes, RATIOS)}, без ${fmtNeed(costNo, RATIOS)}`
      + ` | без ответа нужно ${fmtNeed(need, RATIOS)}`);
  }
  console.log(`\nстолбцы — сила команды к ориентиру: ${RATIOS.join(' ')}; % побед ИИ; ${opt('n', 120)} боёв на клетку; соперница — ${KIND === 'boss' ? 'злодей' : 'отряд (Стражи — злодей)'}`);
}

// ---------- режим rooms: залы как есть ----------
const R_YES = [0.8, 1, 1.2], R_NO = [1, 1.2, 1.4, 1.6, 1.8];
function roomTask({ w, n }) {
  const N = Number(opt('n', 100));
  const t = Date.now() + w * 7 * 86400e3;
  const W = makeWeek(weekKey(t), weekStart(t));
  const Rm = W.rooms[n - 1], fl = ABYSS.floors[Rm.f], seal = W.seals[Rm.f];
  return { wk: W.wk, n, f: Rm.f, r: Rm.r, seal: seal.key, parts: Rm.parts.map((part, h) => {
    const flh = floorOf(Rm.f, h); // у второй половины IV этажа свои редкости (floors[].half2)
    // ответ на оба приёма: роли из COUNTER, верс «Уз», сила ровно — что требуют приёмы (три стиля — styles — просил
    // «Хамелеон», убранный 05.12.2026; правило в COUNTER осталось для нового приёма)
    const ans = { need: {} };
    for (const c of part.cb) {
      const C = COUNTER[c];
      if (C?.yes) for (const [r, m] of Object.entries(C.yes)) ans.need[r] = Math.max(ans.need[r] || 0, m);
      if (C?.verse) ans.verse = part.bond || part.verse;
      if (C?.styles) ans.styles = true;
      if (C?.even) ans.carry = false;
    }
    // ответ, который под печать целиком не собрать («Только …» против двух Звёзд «Барьера» в версе «Уз»), — сколько
    // получится: без трёх стилей, потом и без ролей (верс «Уз» остаётся); такие бои — в partial
    const tries = [ans, { ...ans, styles: false }, { ...ans, styles: false, need: {} }];
    let partial = 0;
    const run = (ratio, answer) => {
      const c = cell();
      for (let i = 0; i < N; i++) {
        let mine = null;
        for (const a of answer ? tries : [{}]) {
          mine = teamOf(flh.rar[i % 2], part.power * ratio, { carry: i % 2 === 1, ...a, seal });
          if (mine) { if (answer && a !== ans) partial++; break; }
        }
        if (!mine) continue;
        addTo(c, fight(Rm.f, part, mine, seal, i + w * 1000 + n * 97, W.moon, !answer && part.cb.length > 0, null, h));
      }
      return c;
    };
    const yes = Object.fromEntries(R_YES.map((x) => [x, run(x, true)]));
    const no = part.cb.length ? Object.fromEntries(R_NO.map((x) => [x, run(x, false)])) : null;
    return { kind: part.kind, who: part.boss || part.verse, cb: part.cb, yes, no, partial: partial / (N * R_YES.length) };
  }) };
}
async function roomsMode() {
  const weeks = Number(opt('weeks', 4)), from = Number(opt('from', 0));
  const tasks = [];
  for (let w = from; w < from + weeks; w++) for (let n = 1; n <= ABYSS.floors.length * 3; n++) if (FLOORS.includes(Math.floor((n - 1) / 3))) tasks.push({ w, n });
  const rooms = await runJobs(tasks);
  const pc = (c) => (c && c.n ? `${Math.round((c.win / c.n) * 100)}%` : '—');
  // «половина побед»: во сколько раз больше силы нужно команде без ответа, чтобы побеждать в половине боёв, чем команде с ответом
  const halfOf = (pt) => { const y = p50Of(pt.yes, R_YES), n = p50Of(pt.no, R_NO); return { y, n, k: n.x / y.x }; };
  const lockOf = (cb) => (cb.includes('mirror') ? 'с доспехом' : cb.includes('bond') ? 'с «Узами»' : 'без «Уз» и доспеха');
  const ROLE = { squad: 'отряд', boss: 'злодей' };
  const sum = {}, whole = {}, byLock = {};
  let partN = 0;
  for (const Rm of rooms) {
    const halves = Rm.parts.map((pt) => (pt.no ? halfOf(pt) : null));
    // зал целиком: звёзды зала — только за обе половины (finishAbyss), значит, по труднейшей
    (whole[`${Rm.f}:${Rm.r}`] ||= []).push({ k: Math.max(...halves.map((H) => (H ? H.k : 1))), mirror: Rm.parts.some((pt) => pt.cb.includes('mirror')) });
    Rm.parts.forEach((pt, h) => {
      const need = pt.no ? needOf(pt.no, R_NO, p(pt.yes[1])) : null;
      const H = halves[h], y1 = pt.yes[1];
      console.log(`${Rm.wk} зал ${String(Rm.n).padStart(2)}${Rm.parts.length > 1 ? '.' + (h + 1) : '  '} ${pt.kind.padEnd(5)} ${pt.who.padEnd(10)} [${pt.cb.join(',')}] печать ${Rm.seal}: `
        + `с ответом ×0,8 ${pc(pt.yes[0.8])} · ×1 ${pc(y1)} (3★ ${y1.n ? Math.round((y1.three / y1.n) * 100) : 0}%, быстро ${y1.n ? Math.round((y1.fast / y1.n) * 100) : 0}%, без потерь ${y1.n ? Math.round((y1.safe / y1.n) * 100) : 0}%) · ×1,2 ${pc(pt.yes[1.2])}`
        + (pt.no ? ` | без ответа ${R_NO.map((x) => `×${x} ${pc(pt.no[x])}`).join(' ')} → как с ответом на ×1 ${fmtNeed(need, R_NO)}`
          + ` · половина побед ${fmtP50(H.y)} → ${fmtP50(H.n)}, в ${H.k.toFixed(2)} раза` : '')
        + (pt.partial ? ` · ответ под печать неполный в ${Math.round(pt.partial * 100)}% боёв` : ''));
      const key = `${Rm.f}:${Rm.r}:${pt.kind}`;
      const s = (sum[key] ||= { y08: [], y1: [], y12: [], three: [], three12: [], safe: [], safe12: [], fast: [], need: [], half: [] });
      const y12 = pt.yes[1.2], sh = (c, k) => (c.n ? c[k] / c.n : 0);
      s.y08.push(p(pt.yes[0.8])); s.y1.push(p(y1)); s.y12.push(p(y12)); s.three.push(sh(y1, 'three')); s.three12.push(sh(y12, 'three'));
      s.safe.push(sh(y1, 'safe')); s.safe12.push(sh(y12, 'safe')); s.fast.push(sh(y1, 'fast'));
      if (pt.partial) partN++;
      if (!H) return;
      s.need.push(need ?? R_NO.at(-1) + 0.2); s.half.push(H.k);
      const g = lockOf(pt.cb);
      for (const x of [g, `${g} · ${ROMAN(Rm.f)} · ${ROLE[pt.kind]}`]) (byLock[x] ||= []).push(H.k);
    });
  }
  const avg = (a) => (a.length ? a.reduce((x, y) => x + (y ?? 0), 0) / a.length : null);
  const x2 = (a) => `×${avg(a).toFixed(2)}`;
  console.log('\nсреднее по этажам и залам (r — номер зала на этаже): у команды с ответом — доля побед; «половина побед» — во сколько раз'
    + ' больше силы нужно команде без ответа, чтобы побеждать в половине боёв, чем команде с ответом:');
  for (const [key, s] of Object.entries(sum).sort()) {
    const [f, r, kind] = key.split(':');
    const P = (a) => Math.round(avg(a) * 100);
    console.log(`${ROMAN(Number(f))} зал ${Number(r) + 1} ${kind.padEnd(5)} с ответом ×0,8 ${P(s.y08)}% · ×1 ${P(s.y1)}% (3★ ${P(s.three)}%, быстро ${P(s.fast)}%, без потерь ${P(s.safe)}%) · ×1,2 ${P(s.y12)}% (3★ ${P(s.three12)}%, без потерь ${P(s.safe12)}%)`
      + (s.half.length ? ` | половина побед ${x2(s.half)} (как с ответом на ×1 — ${x2(s.need)})` : ''));
  }
  console.log('\nпо приёмам — половина побед (часть с этим приёмом; доспех — отдельно, он перебивает всё):');
  for (const [g, a] of Object.entries(byLock).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))) {
    console.log(`${g}: ${x2(a)} (частей ${a.length}; от ×${Math.min(...a).toFixed(2)} до ×${Math.max(...a).toFixed(2)})`);
  }
  if (partN) console.log(`ответ под печать собран не целиком (без трёх стилей или без ролей; верс «Уз» — всегда) — в ${partN} частях`);
  console.log('\nзал целиком (две половины — по труднейшей) и этаж (по труднейшему залу недели) — половина побед, среднее по неделям:');
  const floorMax = {};
  for (const [key, a] of Object.entries(whole).sort()) {
    const [f, r] = key.split(':').map(Number);
    const nm = a.filter((x) => !x.mirror).map((x) => x.k);
    console.log(`${ROMAN(f)} зал ${r + 1}: ${x2(a.map((x) => x.k))}, без доспеха ${nm.length ? x2(nm) : '—'} (залов без доспеха ${nm.length} из ${a.length}; `
      + `по неделям: ${a.map((x) => x.k.toFixed(2) + (x.mirror ? 'д' : '')).join(' ')})`);
    a.forEach((x, w) => { const fm = (floorMax[f] ||= []); fm[w] = Math.max(fm[w] || 0, x.k); });
  }
  for (const [f, a] of Object.entries(floorMax)) console.log(`${ROMAN(Number(f))} этаж: труднейший зал — ${x2(a)} (по неделям: ${a.map((x) => x.toFixed(2)).join(' ')})`);
  console.log('\n≤ — побеждает в половине боёв уже на первой точке, > — не добирает и на последней (считается за последнюю + 0,2); д — в зале доспех');
}

// ---------- режим opp: соперницы без приёмов ----------
const R_OPP = [0.7, 0.85, 1, 1.15, 1.3, 1.5];
function oppTask({ f, who, kind }) {
  if (opt('oppk', '') !== 'on') { // --oppk=on — поправки остаются: сверка подгонки
    ABYSS.oppK = null;
    for (const x of ABYSS.floors) if (x.half2) x.half2 = { ...x.half2, oppK: null };
  }
  const N = Number(opt('n', 120));
  const H = ABYSS.floors[f].half2 ? HALF : 0; // --half=2 — вторая половина (у этажа без half2 — как первая)
  const fl = floorOf(f, H), q = kind === 'boss' ? BOSSES.find((x) => x.id === who) : null;
  const c = {};
  for (const ratio of R_OPP) {
    c[ratio] = cell();
    for (let i = 0; i < N; i++) {
      const part = q ? bossPart(R, q, f, 2, [], null, H) : squadPart(R, f, i % 2, who, [], null, H);
      const mine = teamOf(fl.rar[i % 2], part.power * ratio, { carry: i % 2 === 1 });
      if (!mine) continue;
      addTo(c[ratio], fight(f, part, mine, null, i, null, false, null, H));
    }
  }
  return { f, who, kind, c };
}
async function oppMode() {
  const tasks = [], only = opt('only', '').split(',').filter(Boolean), want = (x) => !only.length || only.includes(x);
  for (const f of opt('floor', '1,2,3,4').split(',').map((x) => Number(x) - 1)) {
    for (const v of VERSES) if (want(v)) tasks.push({ f, who: v, kind: 'squad' });
    for (const q of BOSSES) if (want(q.id)) tasks.push({ f, who: q.id, kind: 'boss' });
  }
  const rows = await runJobs(tasks);
  const out = {};
  for (const r of rows) {
    const x = needOf(r.c, R_OPP, 0.5);
    console.log(`${ROMAN(r.f)} ${r.kind.padEnd(5)} ${r.who.padEnd(12)} ${R_OPP.map((k) => `${Math.round((p(r.c[k]) ?? 0) * 100)}`.padStart(3)).join(' ')} → половина побед на ${fmtNeed(x, R_OPP)}`);
    (out[r.f] ||= {})[r.who] = Math.round(Math.min(1.4, Math.max(0.67, x === null ? 0.67 : 1 / x)) * 100) / 100;
  }
  console.log(`
столбцы — сила команды к ориентиру: ${R_OPP.join(' ')}; % побед ИИ; ${opt('n', 120)} боёв на клетку`);
  console.log('oppK:', JSON.stringify(out));
}

// ---------- режим run: забег по этажу ----------
// Одна команда проходит залы этажа подряд (на IV — свою половину), как в игре (runAfter и pickGift в game/abyss.js):
// Харизма и павшие переносятся, после выигранного зала — «Передышка» и Дар Бездны (выбор — правилом giftPick), проиграла
// — этот зал снова с Харизмой и павшими как при входе в него, пали все в первом зале — забег сначала (11.12.2026). Команда — с ответом на приёмы
// залов этажа (роли — сколько нужно хоть одному залу; «Узы» — верс большинства залов с «Узами»), сила — к ориентиру
// среднего зала этажа. Для сравнения та же команда бьётся в каждом зале «свежей» — с полной Харизмой, без даров.
const R_RUN = opt('ratios', '0.8,0.9,1,1.1,1.2,1.4').split(',').map(Number); // --ratios= — свои точки силы
const RUN_CAP = 15; // боёв на забег, дальше — «не прошла»
// Дар на выбор: поднять павшую, лечение — если ран на целую тянку и больше, иначе постоянные по пользе
const GIFT_ORDER = ['charm', 'shield', 'crit', 'energy', 'heal', 'revive'];
function giftPick(offer, hp) {
  if (offer.includes('revive') && hp.some((x) => !(x > 0))) return 'revive';
  if (offer.includes('heal') && hp.reduce((s, x) => s + (x > 0 ? 1 - x : 0), 0) >= 1) return 'heal';
  return [...offer].sort((a, b) => GIFT_ORDER.indexOf(a) - GIFT_ORDER.indexOf(b))[0];
}
function offerOf(run) {
  const G = ABYSS.run?.gifts;
  if (!G) return null;
  const pool = Object.keys(G).filter((id) => {
    const g = G[id];
    if (!g.now && run.gifts.includes(id)) return false;
    if (g.revive) return run.hp.some((x) => !(x > 0));
    if (g.heal) return run.hp.some((x) => x > 0 && x < 1);
    return true;
  });
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const out = pool.slice(0, ABYSS.run.offer || 3);
  return out.length ? out : null;
}
// MUSES — сколько Муз не меньше берёт в забег игрок (аккуратный — 1: «с помощью хилеров», ИИ — как раньше, по приёмам залов)
const CAREFUL = opt('player', 'ai') === 'careful', FIRST = opt('first', '1') !== '0', MUSES = Number(opt('muses', CAREFUL ? 1 : 0));
const NO_BOND = opt('bond', '') === 'no';
// половины этажа со своими числами (floors[].half2) в итогах — отдельными строками: «IV» — первая, «IV·2» — вторая
const sumKey = (T) => (ABYSS.floors[T.f].half2 ? `${T.f}.${T.h}` : `${T.f}`);
const romanH = (x) => `${ROMAN(Math.floor(x))}${ABYSS.floors[Math.floor(x)]?.half2 ? `·${Math.round((x % 1) * 10) + 1}` : ''}`;
// Дар перед 1-м залом (ABYSS.run.first, 06.12.2026): offer наугад из списка, выбор — тем же правилом giftPick
function firstGift(n) {
  const pool = FIRST ? [...(ABYSS.run?.first || [])] : [];
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const offer = pool.slice(0, ABYSS.run?.offer || 3);
  return offer.length ? [giftPick(offer, Array(n).fill(1))] : [];
}
function runTask({ w, f, h }) {
  const N = Number(opt('n', 60));
  const t = Date.now() + w * 7 * 86400e3;
  const W = makeWeek(weekKey(t), weekStart(t));
  const fl = floorOf(f, h), seal = W.seals[f];
  const parts = [0, 1, 2].map((r) => { const Rm = W.rooms[f * 3 + r]; return Rm.parts[Math.min(h, Rm.parts.length - 1)]; });
  const ans = { need: {} }, bondV = {};
  for (const part of parts) for (const c of part.cb) {
    const C = COUNTER[c];
    if (C?.yes) for (const [r, m] of Object.entries(C.yes)) ans.need[r] = Math.max(ans.need[r] || 0, m);
    if (C?.verse) { const v = part.bond || part.verse; bondV[v] = (bondV[v] || 0) + 1; }
  }
  const vs = Object.entries(bondV).sort((a, b) => b[1] - a[1]);
  // II этаж: «Узы» у каждого отряда своего верса — ответа одной командой нет; --bond=no — команда без тянок верса «Уз»
  // (у игрока их нет: «Узы» режут ей удар, и «Луна недели» ей не помогает)
  if (vs.length && !fl.bondSelf) { if (NO_BOND) ans.noVerse = vs[0][0]; else ans.verse = vs[0][0]; }
  if (MUSES) ans.need.muse = Math.max(ans.need.muse || 0, MUSES);
  const tries = [ans, { ...ans, need: {} }, { need: ans.need }, {}];
  const base = parts[1].power;
  const rest = ABYSS.run?.rest || 0, G = ABYSS.run?.gifts || {};
  const out = {};
  R_RUN.forEach((ratio, ri) => {
    const o = out[ratio] = { fresh: [cell(), cell(), cell()], first: [cell(), cell(), cell()], reach: [0, 0, 0], runs: 0, done: 0, clean: 0,
      fights: 0, restarts: 0, hp: [0, 0, 0], down: [0, 0, 0], endAlive: 0, partial: 0, rf: 0, stalled: 0, healed: 0, benched: 0, early: 0 };
    for (let i = 0; i < N; i++) {
      let mine = null;
      for (const a of tries) { mine = teamOf(fl.rar[i % 2], base * ratio, { carry: i % 2 === 1, ...a, seal }); if (mine) { if (a !== ans) o.partial++; break; } }
      if (!mine) continue;
      const key = ((w * 7 + f) * 2 + h) * 100000 + ri * 10000 + i * 40;
      parts.forEach((part, r) => addTo(o.fresh[r], fight(f, part, mine, seal, key + r, W.moon, false, null, h)));
      // hpIn — Харизма при входе в зал: к ней зал откатывается после поражения (как runAfter)
      const fresh = () => ({ hp: mine.map(() => 1), hpIn: mine.map(() => 1), gifts: firstGift(mine.length), room: 0, tries: 0 });
      let run = fresh(), fights = 0, pass = true, done = false;
      o.runs++;
      while (fights < RUN_CAP) {
        const r = run.room;
        if (pass && !run.tries) { o.reach[r]++; o.hp[r] += run.hp.reduce((s, x) => s + x, 0) / run.hp.length; o.down[r] += run.hp.filter((x) => !(x > 0)).length; }
        const res = fight(f, parts[r], mine, seal, key + 3 + fights, W.moon, false, { carry: run.hp, gifts: run.gifts, careful: CAREFUL, last: r === parts.length - 1 }, h);
        fights++;
        o.rf++;
        if (res.cc) { o.stalled += res.cc.stalled; o.healed += res.cc.healed; o.benched += res.cc.benched; o.early += res.cc.early; }
        if (pass && !run.tries) addTo(o.first[r], res);
        if (!res.win) {
          if (r === 0 && !res.end.some((x) => x > 0)) { o.restarts++; pass = false; run = fresh(); continue; }
          run.hp = [...run.hpIn]; run.tries++; continue;
        }
        if (r === parts.length - 1) { done = true; o.endAlive += res.end.filter((x) => x > 0).length; break; }
        run.hp = res.end.map((x) => (x > 0 ? Math.min(1, x + rest) : 0));
        run.room++;
        run.tries = 0;
        const offer = offerOf(run);
        if (offer) {
          const id = giftPick(offer, run.hp), g = G[id];
          if (g.heal) run.hp = run.hp.map((x) => (x > 0 ? Math.min(1, x + g.heal) : 0));
          if (g.revive) {
            const down = run.hp.map((x, j) => j).filter((j) => !(run.hp[j] > 0));
            const pw = (j) => teamPower([mine[j]]);
            if (down.length) run.hp[down.reduce((a, b) => (pw(b) > pw(a) ? b : a))] = g.revive;
          }
          if (!g.now) run.gifts.push(id);
        }
        run.hpIn = [...run.hp];
      }
      if (done) { o.done++; o.fights += fights; if (pass) o.clean++; }
      if (process.env.SIM_WHY) o.why = { ...WHY };
    }
  });
  return { wk: W.wk, f, h, seal: seal.key, power: parts.map((x) => x.power), who: parts.map((x) => `${x.boss || x.verse}[${x.cb.join(',')}]`),
    verse: ans.verse || null, noVerse: ans.noVerse || null, out };
}
async function runMode() {
  const weeks = Number(opt('weeks', 4)), from = Number(opt('from', 0));
  const floors = opt('floor', '1,2,3,4').split(',').map((x) => Number(x) - 1);
  const tasks = [];
  for (let w = from; w < from + weeks; w++) for (const f of floors) for (let h = 0; h < (ABYSS.floors[f].halves || 1); h++) {
    if (opt('half', '') && (ABYSS.floors[f].halves || 1) > 1 && h !== HALF) continue; // --half=1|2 — только эта половина
    tasks.push({ w, f, h });
  }
  const rows = await runJobs(tasks);
  const pc = (c) => (c && c.n ? `${Math.round((c.win / c.n) * 100)}`.padStart(3) : '  —');
  const sum = {};
  for (const T of rows) {
    console.log(`${T.wk} ${ROMAN(T.f)}${T.h ? ' половина 2' : ''} печать ${T.seal}${T.verse ? ` · «Узы»: команда ${T.verse}` : ''}${T.noVerse ? ` · «Узы»: команда без ${T.noVerse}` : ''} · ориентиры ${T.power.join(' / ')} · ${T.who.join(' → ')}`);
    for (const x of R_RUN) {
      const o = T.out[x];
      if (!o.runs) continue;
      console.log(`  ×${String(x).padEnd(3)} свежая ${o.fresh.map(pc).join(' ')} | в забеге с 1-й попытки ${o.first.map(pc).join(' ')}`
        + ` (дошли ${o.reach.map((n) => `${Math.round((n / o.runs) * 100)}%`).join(' ')}, Харизма на входе ${o.hp.map((s, r) => (o.reach[r] ? `${Math.round((s / o.reach[r]) * 100)}%` : '—')).join(' ')})`
        + ` | этаж пройден ${Math.round((o.done / o.runs) * 100)}%, без перезапуска ${Math.round((o.clean / o.runs) * 100)}%, боёв ${o.done ? (o.fights / o.done).toFixed(1) : '—'}`);
      const s = (sum[`${sumKey(T)}:${x}`] ||= { fresh: [cell(), cell(), cell()], first: [cell(), cell(), cell()], runs: 0, done: 0, clean: 0, fights: 0, reach: [0, 0, 0], hp: [0, 0, 0],
        down: [0, 0, 0], endAlive: 0, rf: 0, stalled: 0, healed: 0, benched: 0, early: 0 });
      for (let r = 0; r < 3; r++) {
        for (const k of ['n', 'win', 'three', 'fast', 'safe']) { s.fresh[r][k] += o.fresh[r][k]; s.first[r][k] += o.first[r][k]; }
        s.reach[r] += o.reach[r]; s.hp[r] += o.hp[r]; s.down[r] += o.down[r] || 0;
      }
      for (const k of ['runs', 'done', 'clean', 'fights', 'endAlive', 'rf', 'stalled', 'healed', 'benched', 'early']) s[k] += o[k] || 0;
    }
  }
  console.log(`\nпо этажам (все недели и половины): % побед в залах 1 2 3 — свежей командой и в забеге с первой попытки; сила — к ориентиру среднего зала; за игрока — ${CAREFUL ? 'аккуратный игрок' : 'ИИ боя'}${FIRST && ABYSS.run?.first ? ', дар перед 1-м залом' : ''}`);
  const curves = {};
  for (const [key, s] of Object.entries(sum).sort(([a], [b]) => { const [fa, xa] = a.split(':').map(Number), [fb, xb] = b.split(':').map(Number); return fa - fb || xa - xb; })) {
    const [f, x] = key.split(':').map(Number);
    (curves[f] ||= { fresh: [{}, {}, {}], first: [{}, {}, {}] });
    for (let r = 0; r < 3; r++) { curves[f].fresh[r][x] = s.fresh[r]; curves[f].first[r][x] = s.first[r]; }
    const tr = (c) => (c.n ? `${Math.round((c.three / c.n) * 100)}%` : '—');
    console.log(`${romanH(f)} ×${String(x).padEnd(3)} свежая ${s.fresh.map(pc).join(' ')} (3★ ${s.fresh.map(tr).join(' ')}) | в забеге ${s.first.map(pc).join(' ')} (3★ ${s.first.map(tr).join(' ')};`
      + ` Харизма на входе ${s.hp.map((v, r) => (s.reach[r] ? `${Math.round((v / s.reach[r]) * 100)}%` : '—')).join(' ')}, павших на входе ${s.down.map((v, r) => (s.reach[r] ? (v / s.reach[r]).toFixed(1) : '—')).join(' ')})`
      + ` | этаж пройден ${Math.round((s.done / s.runs) * 100)}%, без перезапуска ${Math.round((s.clean / s.runs) * 100)}%, боёв ${s.done ? (s.fights / s.done).toFixed(1) : '—'},`
      + ` живых в конце ${s.done ? (s.endAlive / s.done).toFixed(1) : '—'}${CAREFUL ? ` | на бой: лечений раньше ИИ ${(s.early / s.rf).toFixed(2)}, перед добиванием ${(s.healed / s.rf).toFixed(2)}, ходов без добивания ${(s.stalled / s.rf).toFixed(2)}, в запас ${(s.benched / s.rf).toFixed(2)}` : ''}`);
  }
  console.log('\nполовина побед в зале (сила к ориентиру среднего зала): свежая → в забеге с первой попытки, во сколько раз больше');
  for (const [f, c] of Object.entries(curves)) {
    const line = [0, 1, 2].map((r) => {
      const a = p50Of(c.fresh[r], R_RUN), b = p50Of(c.first[r], R_RUN);
      return `зал ${r + 1}: ${fmtP50(a)} → ${fmtP50(b)} (в ${(b.x / a.x).toFixed(2)})`;
    });
    console.log(`${romanH(Number(f))}: ${line.join(' · ')}`);
  }
}

const WORK = { cb: cbTask, rooms: roomTask, opp: oppTask, run: runTask };
if (WORKER) {
  console.log(JSON.stringify(WORK[MODE](JSON.parse(opt('task', '{}')))));
} else if (MODE === 'cb') await cbMode();
else if (MODE === 'rooms') await roomsMode();
else if (MODE === 'opp') await oppMode();
else if (MODE === 'run') await runMode();
else console.log('режимы: cb, rooms, opp, run');
