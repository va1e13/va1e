// Поле ролей: какие составы выигрывают чаще остальных — и у кого. Нужен, чтобы править ROLES / SKILLS не по одной паре
// «пять Икон против смешанного состава», а по всем расстановкам ролей сразу, и видеть, не завязан ли вывод на то,
// как играет штатный ИИ. Разбор 11.11.2026 — docs/balans-2026-11-11.md.
//
//   npm run balance:field -- field  [--bed=mix|even|leg|pure] [--n=300] [--seed=1]   все 320 расстановок (3 на подиуме + 2 в запасе)
//   npm run balance:field -- pilots [--bed=mix|even|leg|pure] [--n=400] [--seed=1]   шесть составов × три «пилота»
//   npm run balance:field -- matrix [--n=2000]                                  роль против роли, пять на пять, без стилей
//   npm run balance:field -- uneven [--n=3000] [--seed=1]                       роли и разная Красота тянок в команде
//   npm run balance:field -- first  [--bed=mix|even|leg] [--n=4000] [--seed=1]  что даёт первый ход сам по себе
//   npm run balance:field -- price  [--n=3000] [--seed=1]                       верно ли рейтинг подбора считает союз, ауру и стиль
//   у всех: --set=ROLES.muse.charm=1,ROLES.icon.style=1.3 — числа config.js меняются в памяти, файл не трогается
//
// Стенды (--bed). Соперник всегда — случайная команда того же стенда с тем же рейтингом подбора (matchRating),
// её ведёт штатный ИИ:
//   mix  — настоящие карты любых редкостей на одном уровне: Красота тянок в команде разная (σ ≈ 16% от средней) —
//          так собраны боты и команды первых недель (sim-week: у игроков 9–22%);
//   even — те же карты, но уровень у каждой свой, чтобы Красота всех пяти была одинаковой: ровная команда, в которой
//          слабые карты докачаны (поздняя игра), со стилями всего состава карт;
//   leg  — только Legendary: тоже ровная команда, но стили — как у 39 Legendary (Элегантных мало, Дерзких много).
//          Так же меряет «пять Икон» npm run balance:skills;
//   pure — «чистые» тянки: одна Красота, стиль случайный и не связан с ролью, без аур, союза верса и темы дня.
// Стенды расходятся, и это не шум: чем ровнее команды, тем сильнее Иконы (режим uneven) — править роли по одному
// стенду нельзя.
//
// Пилоты (кто ведёт проверяемую команду): «автоход» — штатный ИИ без навыков (бесплатная кнопка в бою);
// штатный ИИ (автобой, боты, команда защиты); «сильный игрок» — перед каждым ходом берёт до 8 разных планов,
// каждый доигрывает до конца боя 4 раза (дальше обе стороны ведёт штатный ИИ) и выбирает лучший по исходам.
// Он сильнее штатного ИИ (случайной командой выигрывает ~70% вместо 50%) и не привязан к его оценкам навыков.
// Человек играет где-то между автоходом и сильным игроком: состав, который силён только у одного пилота, — не дыра.
//
// Первый ход (first). В игре первой ходит команда с большей Грацией подиума — обычно та, у которой подиум сильнее,
// поэтому «первый ход побеждает N%» из npm run sim говорит не о ходе, а о том, чья команда. Здесь очерёдность двух
// случайных команд одного рейтинга разыгрывается жребием: 50% — ход ничего не решает. До 11.11.2026 было 36%.

import * as CFG from '../server/config.js';
import { BATTLE, ROLES, SKILLS, THEMES, RARITY } from '../server/config.js';
import { POOL_ALL, CARD, beauty, stats } from '../server/cards.js';
import { createBattle, rand, applyAction, fieldUnits, enemyTargets, other, skillCost, hpShare } from '../server/game/battle.js';
import { aiTurn, evaluate } from '../server/game/ai.js';
import { matchRating } from '../server/game/user.js';

const MODE = process.argv[2];
const opt = Object.fromEntries(process.argv.slice(3).filter((a) => a.startsWith('--')).map((a) => {
  const i = a.indexOf('=');
  return i < 0 ? [a.slice(2), true] : [a.slice(2, i), a.slice(i + 1)];
}));
const BED = opt.bed || 'mix', SEED = Number(opt.seed || 1);
if (!['field', 'pilots', 'matrix', 'uneven', 'first', 'price'].includes(MODE) || !['mix', 'even', 'leg', 'pure'].includes(BED)) {
  console.log('npm run balance:field -- field|pilots|matrix|uneven|first|price [--bed=mix|even|leg|pure] [--n=…] [--seed=…] [--set=ROLES.muse.charm=1,…]');
  process.exit(1);
}

// ---- правки чисел в памяти: --set=ROLES.muse.charm=0.9,BATTLE.heat.step=0 (путь через точку от объекта config.js)
const SET = String(opt.set || process.env.SET || '');
for (const pair of SET.split(',').filter(Boolean)) {
  const [path, raw] = pair.split('=');
  const keys = path.split('.');
  let o = CFG[keys[0]];
  for (const k of keys.slice(1, -1)) o = o?.[k];
  const last = keys[keys.length - 1];
  if (!o || typeof o !== 'object' || !(last in o)) throw new Error(`--set: в config.js нет ${path}`);
  o[last] = Number.isNaN(Number(raw)) ? raw : Number(raw);
}

const ROLE_IDS = ['star', 'icon', 'muse', 'rebel'];
const STYLE_IDS = ['elegant', 'bold', 'cute'];
const L = { star: 'З', icon: 'И', muse: 'М', rebel: 'Б' };
const code = (roles) => roles.slice(0, 3).map((r) => L[r]).join('') + '|' + roles.slice(3).map((r) => L[r]).join('');
const pct = (x) => `${Math.round(x * 100)}%`;
const pct1 = (x) => `${(x * 100).toFixed(1)}%`;
const ci = (p, n) => 1.96 * Math.sqrt(p * (1 - p) / n) * 100; // 95%, п.п.
const mkRng = (seed) => { const S = { rng: seed | 0 }; return () => rand(S); };
const battleSeed = (k) => (SEED * 100003 + k * 7919 + 5) | 0;
const RATING = 2500; // рейтинг подбора обеих команд; у ровной команды это Красота 500 у каждой

// ---- бой. ai: { A: fn } — кто ведёт сторону (по умолчанию штатный ИИ); off: { A: true } — сторона без навыков
function play(st, { ai = {}, off = {} } = {}) {
  let g = 0;
  while (st.status === 'active' && g++ < 300) {
    const s = st.active;
    if (ai[s]) ai[s](st, s); else aiTurn(st, s, { skills: !off[s] });
  }
  return st;
}

// ---- настоящие карты: уровень общий, подгоняется под рейтинг подбора (как игра сравнивает команды)
const starsFor = (Lv) => Math.max(1, Math.min(10, Math.ceil(Lv / 10)));
const unitsAt = (ids, Lv) => ids.map((id) => ({ id, level: Lv, stars: starsFor(Lv) }));
const captainOf = (ids) => [...ids].sort((a, b) => RARITY[CARD[b].rarity].base - RARITY[CARD[a].rarity].base)[0];
function fitRating(ids, cap, target = RATING) {
  let Lv = 1;
  while (Lv < 100 && matchRating(unitsAt(ids, Lv + 1), cap) <= target) Lv++;
  const lo = matchRating(unitsAt(ids, Lv), cap), hi = matchRating(unitsAt(ids, Math.min(100, Lv + 1)), cap);
  return unitsAt(ids, Math.abs(hi - target) < Math.abs(lo - target) ? Math.min(100, Lv + 1) : Lv);
}
// ровная команда: каждой карте — уровень, на котором её Красота ближе всего к общей; общая подгоняется под рейтинг
const BEAUTY_BY_LEVEL = {};
function levelFor(id, target) {
  const tab = (BEAUTY_BY_LEVEL[id] ||= Array.from({ length: 100 }, (_, i) => beauty(CARD[id], i + 1, starsFor(i + 1))));
  let best = 0;
  for (let i = 1; i < 100; i++) if (Math.abs(tab[i] - target) < Math.abs(tab[best] - target)) best = i;
  return best + 1;
}
function fitEven(ids, cap) {
  const teamAt = (b) => ids.map((id) => { const Lv = levelFor(id, b); return { id, level: Lv, stars: starsFor(Lv) }; });
  let lo = 100, hi = 1600;
  for (let k = 0; k < 30; k++) { const mid = (lo + hi) / 2; if (matchRating(teamAt(mid), cap) < RATING) lo = mid; else hi = mid; }
  return teamAt(hi);
}
function realBed() {
  const R = mkRng(SEED * 1000 + 77);
  const pick = (a) => a[Math.floor(R() * a.length)];
  const POOL = BED === 'leg' ? POOL_ALL.filter((c) => c.rarity === 'legendary') : POOL_ALL;
  const BY_ROLE = Object.fromEntries(ROLE_IDS.map((r) => [r, POOL.filter((c) => c.role === r)]));
  // roles: пять ролей по местам (null — любая карта); не больше двух тянок одного верса — союз верса меряется отдельно
  function team(roles) {
    for (let t = 0; t < 400; t++) {
      const ids = [];
      for (const r of roles) {
        const list = (r ? BY_ROLE[r] : POOL).filter((c) => !ids.includes(c.id));
        if (!list.length) break;
        ids.push(pick(list).id);
      }
      if (ids.length < 5) continue;
      const v = {};
      for (const id of ids) v[CARD[id].verse] = (v[CARD[id].verse] || 0) + 1;
      if (Math.max(...Object.values(v)) > 2) continue;
      const cap = captainOf(ids);
      return { name: 'x', team: BED === 'even' ? fitEven(ids, cap) : fitRating(ids, cap), captain: cap };
    }
    throw new Error('не собрать состав ' + roles.join());
  }
  const make = (roles, k) => {
    const A = team(roles), B = team([null, null, null, null, null]);
    const sw = k % 2 === 1;
    return { st: createBattle({ a: sw ? B : A, b: sw ? A : B, seed: battleSeed(k), theme: THEMES[k % THEMES.length] }), me: sw ? 'B' : 'A' };
  };
  make.team = team;
  return make;
}

// ---- «чистые» тянки: характеристики — прямо от Красоты и роли (те же формулы, что stats() в cards.js; ниже сверка)
function unitStats(role, b) {
  const k = ROLES[role];
  return { charm: Math.round(b * k.charm), sty: Math.round(b * 0.5 * k.style), grace: Math.round(40 + b * 0.1 * k.grace), maxHp: Math.round(b * BATTLE.hpPerBeauty * k.charisma) };
}
{ // сверка с cards.js: поменяются формулы stats() — «чистый» стенд должен упасть, а не тихо считать по-старому
  const c = POOL_ALL[0], b = beauty(c, 30, 3), s = stats(c, 30, 3), u = unitStats(c.role, b);
  if (Math.abs(u.charm - s.charm) > 1 || Math.abs(u.sty - s.style) > 1 || Math.abs(u.maxHp - s.charisma) > 2 || Math.abs(u.grace - s.grace) > 1) {
    throw new Error('unitStats в balance-field.js разошёлся со stats() в cards.js');
  }
}
const DUMMY = POOL_ALL.slice(0, 5).map((c) => ({ id: c.id, level: 1, stars: 1 }));
// A, B: [{ role, style, b }] × 5 — первые три на подиуме. Первой ходит команда с большей Грацией подиума, как в игре
function synth(A, B, seed) {
  const g = (T) => T.slice(0, 3).reduce((s, u) => s + unitStats(u.role, u.b).grace, 0);
  const ga = g(A), gb = g(B);
  const st = createBattle({ a: { name: 'A', team: DUMMY, captain: null }, b: { name: 'B', team: DUMMY, captain: null }, seed, theme: null,
    first: ga > gb ? 'A' : gb > ga ? 'B' : undefined });
  for (const [side, T] of [['A', A], ['B', B]]) {
    st.sides[side].units.forEach((u, i) => {
      const s = T[i];
      Object.assign(u, { role: s.role, style: s.style, rarity: 'legendary', verse: 'x' + side, beauty: s.b, captain: false, ...unitStats(s.role, s.b) });
      u.hp = u.maxHp;
    });
  }
  return st;
}
// spread — разброс Красоты в команде (σ / среднее) при том же рейтинге подбора: [моя, поле]
function pureBed(spread = [0, 0]) {
  const R = mkRng(SEED * 7919 + 3);
  const pick = (a) => a[Math.floor(R() * a.length)];
  const team = (roles, s) => {
    let b = roles.map(() => 500 * (s ? 1 + s * (R() * 2 - 1) * Math.sqrt(3) : 1));
    const k = RATING / (Math.sqrt(5) * Math.sqrt(b.reduce((a, x) => a + x * x, 0)));
    b = b.map((x) => x * k);
    return roles.map((r, i) => ({ role: r || pick(ROLE_IDS), style: pick(STYLE_IDS), b: b[i] }));
  };
  return (roles, k) => {
    const A = team(roles, spread[0]), B = team([null, null, null, null, null], spread[1]);
    const sw = k % 2 === 1;
    return { st: synth(sw ? B : A, sw ? A : B, battleSeed(k)), me: sw ? 'B' : 'A' };
  };
}

// Серия боёв состава против поля. pilot: 'ai' | 'auto' (без навыков) | функция хода
function fieldTest(make, roles, n, pilot = 'ai') {
  let win = 0, jury = 0, turns = 0;
  for (let k = 0; k < n; k++) {
    const { st, me } = make(roles, k);
    play(st, { off: pilot === 'auto' ? { [me]: true } : {}, ai: typeof pilot === 'function' ? { [me]: pilot } : {} });
    if (st.winner === me) win++;
    if (st.reason === 'jury') jury++;
    turns += st.turn;
  }
  return { win: win / n, jury: jury / n, turns: turns / n };
}

// ---- «сильный игрок». Планы хода перебираются шире, чем у штатного ИИ (лечить можно любую раненую, менять — любую),
// из планов одного «вида» (кто бьёт, кто применяет навык, кто меняется и по кому первый удар) остаётся лучший по
// оценке штатного ИИ, потом K видов сравниваются по исходам R доигрываний.
function planOptions(st, side, u) {
  const S = st.sides[side];
  const opts = [null];
  if (!(u.alive && !u.acted && S.field.includes(u.i))) return opts;
  if (!u.emb) {
    const targets = enemyTargets(st, side);
    for (const t of targets) opts.push({ type: 'attack', u: u.i, target: t.i, cost: BATTLE.costs.attack });
    const cost = skillCost(st, side, u.role);
    if (u.cd === 0) {
      if (u.role === 'star' || u.role === 'rebel') for (const t of targets) opts.push({ type: 'skill', u: u.i, target: t.i, cost });
      else if (u.role === 'icon') opts.push({ type: 'skill', u: u.i, cost });
      else if (u.role === 'muse') for (const a of fieldUnits(st, side).filter((a) => a.hp < a.maxHp || a.emb)) opts.push({ type: 'skill', u: u.i, target: a.i, cost });
    }
  }
  for (const r of S.reserve) if (S.units[r].alive) opts.push({ type: 'swap', u: u.i, reserve: r, cost: BATTLE.costs.swap });
  return opts;
}
const planKind = (st, side, plan) => plan.map((a) => (!a ? '-' : a.type === 'attack' ? 'a' : a.type === 'swap' ? 'w' : 's' + (st.sides[side].units[a.u].role === 'muse' ? a.target : ''))).join('')
  + '>' + (plan.find((a) => a && (a.type === 'attack' || a.target !== undefined) && a.type !== 'swap')?.target ?? '');
function candidates(st, side, K) {
  const S = st.sides[side];
  const actors = S.field.filter((i) => i !== null).map((i) => S.units[i]).filter((u) => u.alive && !u.acted);
  const opts = actors.map((u) => planOptions(st, side, u));
  const best = new Map();
  const cur = [];
  const rec = (k, energy) => {
    if (k === actors.length) {
      const v = evaluate(st, side, cur), s = planKind(st, side, cur);
      const b = best.get(s);
      if (!b || v > b.value) best.set(s, { value: v, plan: cur.filter(Boolean) });
      return;
    }
    for (const o of opts[k]) { if (o && o.cost > energy) continue; cur.push(o); rec(k + 1, energy - (o ? o.cost : 0)); cur.pop(); }
  };
  rec(0, st.energy[side]);
  return [...best.values()].sort((x, y) => y.value - x.value).slice(0, K);
}
const ORDER = { attack: 0, skill: 1, swap: 2 };
function applyPlan(st, side, plan) {
  for (const a of [...plan].sort((x, y) => ORDER[x.type] - ORDER[y.type])) {
    if (st.status !== 'active' || st.active !== side) return;
    applyAction(st, side, a); // не прошло (цель уже упала) — пропускаем
  }
  if (st.status === 'active' && st.active === side) applyAction(st, side, { type: 'end' });
}
function strongPilot({ K = 8, R = 4 } = {}) {
  return (st, side) => {
    const cands = candidates(st, side, K);
    if (cands.length <= 1) { applyPlan(st, side, cands[0]?.plan || []); return; }
    let bestP = cands[0], bestScore = -1;
    for (const c of cands) {
      let score = 0;
      for (let r = 0; r < R; r++) {
        const sim = structuredClone(st);
        sim.events = [];
        sim.rng = (st.rng ^ ((r + 1) * 0x9e3779b1)) | 0; // у каждой пробы свои кубики
        applyPlan(sim, side, c.plan);
        let g = 0;
        while (sim.status === 'active' && g++ < 200) aiTurn(sim, sim.active);
        // победа — 1; небольшая добавка за запас Харизмы, чтобы различать равные планы
        score += (sim.winner === side ? 1 : 0) + 0.05 * (hpShare(sim, side) - hpShare(sim, other(side)));
      }
      if (score > bestScore + 1e-9) { bestScore = score; bestP = c; }
    }
    applyPlan(st, side, bestP.plan);
  };
}

// ---- режимы
const BED_NAME = { mix: 'настоящие карты, один уровень (Красота разная)', even: 'настоящие карты, Красота ровная', leg: 'настоящие карты, только Legendary', pure: '«чистые» тянки' };
const head = (what, n) => console.log(`${what} · стенд: ${BED_NAME[BED]} · ${n} боёв на состав (±${ci(0.5, n).toFixed(1)} п.п.) · зерно ${SEED}${SET ? ' · правка ' + SET : ''}`);
const make = () => (BED === 'pure' ? pureBed() : realBed());

if (MODE === 'field') {
  const N = Number(opt.n || 300);
  head('Поле ролей: каждая расстановка против случайной команды того же рейтинга', N);
  const test = make();
  const res = [];
  for (const a of ROLE_IDS) for (const b of ROLE_IDS) for (const c of ROLE_IDS) {
    if (ROLE_IDS.indexOf(a) > ROLE_IDS.indexOf(b) || ROLE_IDS.indexOf(b) > ROLE_IDS.indexOf(c)) continue; // подиум — без порядка
    for (const d of ROLE_IDS) for (const e of ROLE_IDS) { const roles = [a, b, c, d, e]; res.push({ roles, code: code(roles), ...fieldTest(test, roles, N) }); }
  }
  res.sort((x, y) => y.win - x.win);
  const wins = res.map((r) => r.win), mean = wins.reduce((s, x) => s + x, 0) / wins.length;
  const sd = Math.sqrt(wins.reduce((s, x) => s + (x - mean) ** 2, 0) / wins.length);
  const avg = (f) => res.reduce((s, x) => s + f(x), 0) / res.length;
  console.log(`  разброс: от ${pct1(wins[wins.length - 1])} (${res[res.length - 1].code}) до ${pct1(wins[0])} (${res[0].code}) · σ ${(sd * 100).toFixed(1)} п.п. · выше 60%: ${wins.filter((x) => x > 0.6).length} из ${res.length}, ниже 40%: ${wins.filter((x) => x < 0.4).length} · жюри ${pct(avg((x) => x.jury))} · ходов ${avg((x) => x.turns).toFixed(1)}`);
  console.log('  одна роль: ' + ROLE_IDS.map((r) => `${ROLES[r].label} ${pct(res.find((x) => x.roles.every((y) => y === r)).win)}`).join(' · '));
  console.log('  лучшие: ' + res.slice(0, 6).map((r) => `${r.code} ${pct(r.win)}`).join(' · ') + '   худшие: ' + res.slice(-6).map((r) => `${r.code} ${pct(r.win)}`).join(' · '));
  // средняя доля побед всех расстановок, где этой роли ровно k тянок: ровная строка — роль не «тащит» и не «обуза»
  for (const r of ROLE_IDS) {
    const by = {};
    for (const x of res) (by[x.roles.filter((y) => y === r).length] ||= []).push(x.win);
    console.log(`  ${ROLES[r].label.padEnd(9)} в команде ` + Object.entries(by).map(([c, v]) => `${c}: ${pct(v.reduce((s, y) => s + y, 0) / v.length)}`).join(' · '));
  }
}

if (MODE === 'pilots') {
  const N = Number(opt.n || 400), NA = Number(opt.na || 2000);
  head('Три пилота: кто ведёт состав (соперник — случайная команда под штатным ИИ)', N);
  console.log(`  автоход и штатный ИИ — по ${NA} боёв (±${ci(0.5, NA).toFixed(1)} п.п.), сильный игрок — по ${N}`);
  const S = 'star', I = 'icon', M = 'muse', B = 'rebel', X = null;
  const test = make(), strong = strongPilot();
  for (const c of [[X, X, X, X, X], [S, S, S, S, S], [I, I, I, I, I], [M, M, M, M, M], [B, B, B, B, B], [S, I, I, S, S], [S, S, I, M, B]]) {
    const off = fieldTest(test, c, NA, 'auto'), ai = fieldTest(test, c, NA), sm = fieldTest(test, c, N, strong);
    console.log(`  ${(c[0] ? code(c) : 'случайная').padEnd(9)} автоход ${pct1(off.win).padStart(6)} · штатный ИИ ${pct1(ai.win).padStart(6)} (жюри ${pct1(ai.jury)}) · сильный игрок ${pct1(sm.win).padStart(6)} (жюри ${pct1(sm.jury)})`);
  }
}

if (MODE === 'matrix') {
  const N = Number(opt.n || 2000);
  console.log(`Роль против роли: пять на пять, одна Красота и один стиль у всех, без аур · ${N} боёв на пару (±${ci(0.5, N).toFixed(1)} п.п.) · доля побед роли в строке${SET ? ' · правка ' + SET : ''}`);
  const mono = (r) => [r, r, r, r, r].map((role) => ({ role, style: 'elegant', b: 500 }));
  console.log('        ' + ROLE_IDS.map((r) => `5${L[r]}`.padStart(6)).join('') + '   в среднем');
  for (const a of ROLE_IDS) {
    const row = ROLE_IDS.map((b) => {
      if (a === b) return null;
      let win = 0;
      for (let k = 0; k < N; k++) { const sw = k % 2 === 1, A = mono(a), B = mono(b); const st = play(synth(sw ? B : A, sw ? A : B, battleSeed(k))); if (st.winner === (sw ? 'B' : 'A')) win++; }
      return win / N;
    });
    console.log(`  5${L[a]}    ` + row.map((x) => (x === null ? '    —' : pct(x).padStart(5)) + ' ').join('') + '  ' + pct(row.filter((x) => x !== null).reduce((s, x) => s + x, 0) / 3));
  }
}

if (MODE === 'uneven') {
  const N = Number(opt.n || 3000);
  console.log(`Роли и неровная команда: «чистые» тянки, рейтинг подбора равный, Красота тянок в команде разная · ${N} боёв (±${ci(0.5, N).toFixed(1)} п.п.) · зерно ${SEED}${SET ? ' · правка ' + SET : ''}`);
  const CASES = [[0, 0], [0.08, 0.08], [0.16, 0.16], [0.24, 0.24]];
  console.log('  разброс Красоты в обеих командах (σ / среднее): ' + CASES.map(([a]) => String(a).padStart(8)).join(''));
  const S = 'star', I = 'icon', M = 'muse', B = 'rebel', X = null;
  for (const c of [[X, X, X, X, X], [S, S, S, S, S], [I, I, I, I, I], [M, M, M, M, M], [B, B, B, B, B]]) {
    console.log(`  ${(c[0] ? code(c) : 'случайная').padEnd(47)} ` + CASES.map((sp) => pct1(fieldTest(pureBed(sp), c, N).win).padStart(8)).join(''));
  }
}

if (MODE === 'first') {
  const N = Number(opt.n || 4000);
  if (BED === 'pure') throw new Error('first: стенды mix, even или leg');
  head('Первый ход: две случайные команды одного рейтинга', N);
  const team = realBed().team, any = [null, null, null, null, null];
  let flip = 0, natural = 0;
  for (let k = 0; k < N; k++) {
    const A = team(any), B = team(any), theme = THEMES[k % THEMES.length];
    const first = k % 2 ? 'A' : 'B';
    if (play(createBattle({ a: A, b: B, seed: battleSeed(k), theme, first })).winner === first) flip++;
    const st = play(createBattle({ a: A, b: B, seed: battleSeed(k), theme })); // те же команды, очерёдность — как в игре
    if (st.winner === st.first) natural++;
  }
  console.log(`  очерёдность по жребию: первая побеждает ${pct1(flip / N)} (50% — ход ничего не решает)`);
  console.log(`  очерёдность по Грации подиума, как в игре: первая побеждает ${pct1(natural / N)}`);
}

// Цена в рейтинге подбора: обе команды одного рейтинга, у одной есть союз верса / аура / один стиль. 50% — рейтинг
// оценил это верно; меньше — переоценил (команду ставят против слишком сильных), больше — недооценил.
if (MODE === 'price') {
  const N = Number(opt.n || 3000);
  console.log(`Рейтинг подбора: союз верса, аура капитана, один стиль · обе команды одного рейтинга (2 200…2 800) · ${N} боёв на строку (±${ci(0.5, N).toFixed(1)} п.п.) · зерно ${SEED}${SET ? ' · правка ' + SET : ''}`);
  const R = mkRng(SEED * 1000 + 91);
  const pick = (a) => a[Math.floor(R() * a.length)];
  const some = (filter, n) => { const list = POOL_ALL.filter(filter), ids = []; while (ids.length < n) { const c = pick(list); if (!ids.includes(c.id)) ids.push(c.id); } return ids; };
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // сколько тянок самого частого верса (кроме except): 3 и больше — союз
  const topVerse = (ids, except) => { const v = {}; for (const id of ids) if (CARD[id].verse !== except) v[CARD[id].verse] = (v[CARD[id].verse] || 0) + 1; return Math.max(0, ...Object.values(v)); };
  // Уровень у всех карт команды общий, и рейтинг идёт ступеньками (+5% Красоты на каждой звезде): при одном и том же
  // составе редкостей обе команды каждый раз попадают на одни и те же ступеньки, и ошибка подгонки не усредняется —
  // так «капитан Legendary против Rare» выходил то 57%, то 28% от сдвига ауры на 2%. Поэтому цель — своя в каждом бою
  // (2 200…2 800, одна на обе команды).
  let T = RATING;
  const mk = (ids, cap) => ({ name: 'x', team: fitRating(ids, cap, T), captain: cap });
  const duel = (mkA, mkB, themeOf = (k) => THEMES[k % THEMES.length]) => {
    let win = 0;
    for (let k = 0; k < N; k++) {
      T = 2200 + 600 * R();
      const A = mkA(), B = mkB(), sw = k % 2 === 1;
      if (play(createBattle({ a: sw ? B : A, b: sw ? A : B, seed: battleSeed(k), theme: themeOf(k) })).winner === (sw ? 'B' : 'A')) win++;
    }
    return pct1(win / N);
  };
  const plain = () => { for (;;) { const ids = some(() => true, 5); if (topVerse(ids) <= 2) return mk(ids, captainOf(ids)); } };
  const VERSES = [...new Set(POOL_ALL.map((c) => c.verse))];
  const union = (k) => () => {
    for (;;) {
      const v = pick(VERSES);
      const ids = shuffle([...some((c) => c.verse === v, k), ...some((c) => c.verse !== v, 5 - k)]);
      if (topVerse(ids, v) <= 2) return mk(ids, captainOf(ids));
    }
  };
  console.log('  союз верса против команды без союза:');
  console.log(`    без союза (проверка) ${duel(plain, plain)} · 3 из верса ${duel(union(3), plain)} · 4 из верса ${duel(union(4), plain)} · 5 из верса ${duel(union(5), plain)}`);
  const capOf = (r) => () => {
    for (;;) {
      const ids = shuffle([...some((c) => c.rarity === 'mythic', 1), ...some((c) => c.rarity === 'legendary', 2), ...some((c) => c.rarity === 'epic', 1), ...some((c) => c.rarity === 'rare', 1)]);
      if (topVerse(ids) <= 2) return mk(ids, ids.find((id) => CARD[id].rarity === r));
    }
  };
  console.log('  аура капитана: состав Mythic + 2 Legendary + Epic + Rare, капитан этой редкости против капитана Rare (без ауры):');
  console.log(`    Mythic ${duel(capOf('mythic'), capOf('rare'))} · Legendary ${duel(capOf('legendary'), capOf('rare'))} · Epic ${duel(capOf('epic'), capOf('rare'))}`);
  const legs = (style) => () => { const ids = some((c) => c.rarity === 'legendary' && (!style || c.style === style), 5); return mk(ids, ids[0]); };
  console.log('  пять Legendary одного стиля (капитан Legendary — её аура на всех пяти) против случайных пяти Legendary: тема дня по кругу / в день своего стиля');
  console.log('    ' + [['elegant', 'Элегантные'], ['bold', 'Дерзкие'], ['cute', 'Милые']].map(([st, name]) =>
    `${name} ${duel(legs(st), legs(null))} / ${duel(legs(st), legs(null), () => THEMES.find((t) => t.style === st))}`).join(' · '));
}
