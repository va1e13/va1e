// Способности карт (вторая и третья ячейки, config.js ABILITIES) — расчёты баланса (17.11.2026, docs/sposobnosti.md).
//   npm run sim:abil -- <режим> …
//
//   node tools/sim-abilities.js value [--ids=poison,regen] [--n=3000] [--seed=1] [--b=500]
//       польза каждой способности: «чистые» тянки одной Красоты (как стенд pure в balance-field.js), у стороны A на
//       подиуме — тянка нужной роли со способностью, у остальных способностей нет; те же бои без неё; разница — польза
//   node tools/sim-abilities.js use [--n=2000] [--open=2]
//       настоящие карты, у всех открыто --open ячеек: сколько раз за бой ИИ применяет каждую способность (на бой, где
//       она есть у стороны) и проверки состояния после каждого хода
//   node tools/sim-abilities.js tiers [--n=3000] [--open=1|2]
//       все способности одной редкости у обеих сторон против боя без способностей: длина боя, жюри, первый ход
//   у всех: --set=ABILITIES.poison.power=0.8,ABILITIES.regen.cost=2 — числа config.js в памяти

import * as CFG from '../server/config.js';
import { BATTLE, ROLES, ABILITIES, ABILITY_OF, RARITIES, RARITY, THEMES } from '../server/config.js';
import { POOL_ALL, CARD } from '../server/cards.js';
import { createBattle, rand } from '../server/game/battle.js';
import { aiTurn, setAbilityK } from '../server/game/ai.js';
import { matchRating } from '../server/game/user.js';

const MODE = process.argv[2];
const opt = Object.fromEntries(process.argv.slice(3).filter((a) => a.startsWith('--')).map((a) => {
  const i = a.indexOf('=');
  return i < 0 ? [a.slice(2), true] : [a.slice(2, i), a.slice(i + 1)];
}));
const SEED = Number(opt.seed || 1);
for (const pair of String(opt.set || process.env.SET || '').split(',').filter(Boolean)) {
  const [path, raw] = pair.split('='), keys = path.split('.');
  let o = CFG[keys[0]];
  for (const k of keys.slice(1, -1)) o = o?.[k];
  const last = keys[keys.length - 1];
  if (!o || typeof o !== 'object') throw new Error(`--set: в config.js нет ${path}`);
  o[last] = raw === 'true' ? true : raw === 'false' ? false : Number.isNaN(Number(raw)) ? raw : Number(raw);
}

const ROLE_IDS = ['star', 'icon', 'muse', 'rebel'], STYLE_IDS = ['elegant', 'bold', 'cute'];
const mkRng = (seed) => { const S = { rng: seed | 0 }; return () => rand(S); };
const battleSeed = (k) => (SEED * 100003 + k * 7919 + 5) | 0;
const ci = (n) => (1.96 * Math.sqrt(0.25 / n) * 100).toFixed(1);
const WHO = {}; // способность → { role, rarity, slot }
for (const role of ROLE_IDS) for (const rarity of RARITIES) ABILITY_OF[role][rarity].forEach((id, slot) => { WHO[id] = { role, rarity, slot }; });

// после каждого действия: Харизма в пределах, упавшие не на подиуме, Вдохновение не меньше нуля
function check(st, where) {
  for (const s of ['A', 'B']) {
    const S = st.sides[s];
    if (st.energy[s] < 0) throw new Error(`${where}: Вдохновение ${st.energy[s]}`);
    for (const u of S.units) {
      if (!(u.hp >= 0 && u.hp <= u.maxHp) || u.shield < 0 || Number.isNaN(u.hp)) throw new Error(`${where}: Харизма ${u.hp}/${u.maxHp}, щит ${u.shield}`);
      if (!u.alive && (S.field.includes(u.i) || S.reserve.includes(u.i))) throw new Error(`${where}: упавшая в строю`);
      if (u.alive && S.field.includes(u.i) === S.reserve.includes(u.i)) throw new Error(`${where}: тянка не на подиуме и не в запасе (или дважды)`);
    }
  }
}
function play(st, { off = {}, checks = false } = {}) {
  let g = 0;
  while (st.status === 'active' && g++ < 300) {
    const s = st.active;
    aiTurn(st, s, { skills: !off[s] });
    if (checks) check(st, `ход ${st.turn}`);
  }
  if (st.status !== 'done') throw new Error('бой не закончился');
  return st;
}

// ---- «чистые» тянки: одна Красота, стиль случайный, без аур и союзов (те же формулы, что stats() в cards.js)
function unitStats(role, b) {
  const k = ROLES[role];
  return { charm: Math.round(b * k.charm), sty: Math.round(b * 0.5 * k.style), grace: Math.round(40 + b * 0.1 * k.grace), maxHp: Math.round(b * BATTLE.hpPerBeauty * k.charisma) };
}
const DUMMY = POOL_ALL.slice(0, 5).map((c) => ({ id: c.id, level: 1, stars: 1 }));
function synth(A, B, seed) {
  const g = (T) => T.slice(0, 3).reduce((s, u) => s + unitStats(u.role, u.b).grace, 0);
  const ga = g(A), gb = g(B);
  const st = createBattle({ a: { name: 'A', team: DUMMY, captain: null }, b: { name: 'B', team: DUMMY, captain: null }, seed, theme: null,
    first: ga > gb ? 'A' : gb > ga ? 'B' : undefined });
  for (const [side, T] of [['A', A], ['B', B]]) {
    st.sides[side].units.forEach((u, i) => {
      const s = T[i];
      Object.assign(u, { role: s.role, style: s.style, rarity: s.rarity || 'legendary', verse: 'x' + side, beauty: s.b, captain: false, ...unitStats(s.role, s.b), ab: s.ab || [], acd: [0, 0] });
      u.hp = u.maxHp;
    });
  }
  return st;
}
const usesOf = (st, side, id) => st.events.reduce((n, e) => n + (e.t === 'ability' && e.s === side && (!id || e.id === id) ? 1 : 0), 0);

// ---- польза одной способности
function value(id, N, B0, only) {
  const { role } = WHO[id];
  const run = (on) => {
    const R = mkRng(SEED * 7919 + 3);
    const pick = (a) => a[Math.floor(R() * a.length)];
    let win = 0, uses = 0, turns = 0, jury = 0;
    for (let k = 0; k < N; k++) {
      const slot = Math.floor(R() * 3);
      const mk = (carrier) => Array.from({ length: 5 }, (_, i) => ({ role: carrier && i === slot ? role : pick(ROLE_IDS), style: pick(STYLE_IDS), b: B0, ab: carrier && i === slot && on ? [id] : [] }));
      const A = mk(true), B = mk(false), sw = k % 2 === 1, me = sw ? 'B' : 'A';
      const st = play(synth(sw ? B : A, sw ? A : B, battleSeed(k)));
      if (st.winner === me) win++;
      uses += usesOf(st, me, id);
      turns += st.turn;
      if (st.reason === 'jury') jury++;
    }
    return { win: win / N, uses: uses / N, turns: turns / N, jury: jury / N };
  };
  if (only !== undefined) return run(only);
  const on = run(true), off = run(false);
  return { id, on, off, d: (on.win - off.win) * 100 };
}

// ---- настоящие карты: уровень общий, подгоняется под рейтинг подбора
const starsFor = (Lv) => Math.max(1, Math.min(10, Math.ceil(Lv / 10)));
// ab — сколько ячеек считать открытыми у каждой карты в рейтинге подбора (вес — ABILITY.rating); 0 — рейтинг без способностей
const unitsAt = (ids, Lv, ab = 0) => ids.map((id) => ({ id, level: Lv, stars: starsFor(Lv), ...(ab ? { ab } : {}) }));
const captainOf = (ids) => [...ids].sort((a, b) => RARITY[CARD[b].rarity].base - RARITY[CARD[a].rarity].base)[0];
// near — ближайший к цели уровень, а не «не выше цели» (для сверки веса ячеек: там важно не занижать одну из сторон)
function fitRating(ids, cap, target, ab = 0, near = false) {
  let Lv = 1;
  while (Lv < 100 && matchRating(unitsAt(ids, Lv + 1, ab), cap) <= target) Lv++;
  if (near && Lv < 100 && Math.abs(matchRating(unitsAt(ids, Lv + 1, ab), cap) - target) < Math.abs(matchRating(unitsAt(ids, Lv, ab), cap) - target)) Lv++;
  return unitsAt(ids, Lv, ab);
}
function realTeams(R, filter = () => true, ab = 0) {
  const pick = (a) => a[Math.floor(R() * a.length)];
  const pool = POOL_ALL.filter(filter);
  return (target = 2500, near = false) => {
    for (;;) {
      const ids = [];
      while (ids.length < 5) { const c = pick(pool); if (!ids.includes(c.id)) ids.push(c.id); }
      const v = {};
      for (const x of ids) v[CARD[x].verse] = (v[CARD[x].verse] || 0) + 1;
      if (Math.max(...Object.values(v)) > 2) continue;
      const cap = captainOf(ids);
      return { name: 'x', team: fitRating(ids, cap, target, ab, near), captain: cap };
    }
  };
}
// открыть у всех карт боя n ячеек (0, 1 или 2), не глядя на уровень
function open(st, n, only) {
  for (const s of ['A', 'B']) for (const u of st.sides[s].units) {
    const pair = ABILITY_OF[u.role]?.[u.rarity] || [];
    u.ab = u.queen ? [] : pair.slice(0, typeof n === 'object' ? n[s] : n).map((id) => (!only || only.includes(id) ? id : null));
    u.acd = [0, 0];
  }
  return st;
}

if (MODE === 'value') {
  const N = Number(opt.n || 3000), B0 = Number(opt.b || 500);
  const ids = opt.ids ? String(opt.ids).split(',') : Object.keys(ABILITIES);
  console.log(`Польза способности: «чистые» тянки, Красота ${B0}, ${N} боёв (±${ci(N)} п.п. на точку) · зерно ${SEED}${opt.set ? ' · правка ' + opt.set : ''}`);
  console.log('способность         роль редкость  яч.  цена  с ней   без    польза   раз за бой  ходов');
  for (const id of ids) {
    const r = value(id, N, B0), w = WHO[id], A = ABILITIES[id];
    console.log(`${A.name.padEnd(19)} ${ROLES[w.role].label.slice(0, 4).padEnd(4)} ${w.rarity.padEnd(9)} ${[25, 50][w.slot]}   ${String(A.cost).padStart(2)}${A.once ? '!' : ' '}  ${(r.on.win * 100).toFixed(1).padStart(5)}  ${(r.off.win * 100).toFixed(1).padStart(5)}  ${(r.d >= 0 ? '+' : '') + r.d.toFixed(1).padStart(4)} п.п.   ${r.on.uses.toFixed(2).padStart(5)}     ${r.on.turns.toFixed(1)}`);
  }
}

if (MODE === 'use') {
  const N = Number(opt.n || 2000), OPEN = Number(opt.open ?? 2);
  const team = realTeams(mkRng(SEED * 1000 + 77));
  const used = {}, had = {};
  let turns = 0, jury = 0, first = 0, all = 0, skills = 0, attacks = 0;
  for (let k = 0; k < N; k++) {
    const st = open(createBattle({ a: team(), b: team(), seed: battleSeed(k), theme: THEMES[k % THEMES.length] }), OPEN);
    const own = { A: new Set(), B: new Set() };
    for (const s of ['A', 'B']) for (const u of st.sides[s].units) for (const id of u.ab) if (id) own[s].add(id);
    play(st, { checks: true });
    for (const s of ['A', 'B']) for (const id of own[s]) had[id] = (had[id] || 0) + 1;
    for (const e of st.events) {
      if (e.t === 'ability') { used[e.id] = (used[e.id] || 0) + 1; all++; }
      if (e.t === 'skill') skills++;
      if (e.t === 'attack') attacks++;
    }
    turns += st.turn;
    if (st.reason === 'jury') jury++;
    if (st.winner === st.first) first++;
  }
  console.log(`Как ИИ пользуется способностями: настоящие карты, открыто ячеек: ${OPEN}, ${N} боёв · ходов ${(turns / N).toFixed(1)} · жюри ${(jury / N * 100).toFixed(1)}% · первый ход ${(first / N * 100).toFixed(1)}%`);
  console.log(`  на бой: способностей ${(all / N).toFixed(1)}, навыков ${(skills / N).toFixed(1)}, ударов ${(attacks / N).toFixed(1)}`);
  for (const role of ROLE_IDS) {
    console.log(`  ${ROLES[role].label}: ` + RARITIES.flatMap((r) => ABILITY_OF[role][r].slice(0, OPEN)).map((id) => `${ABILITIES[id].name} ${(used[id] || 0) / Math.max(1, had[id] || 0) >= 0 ? ((used[id] || 0) / Math.max(1, had[id] || 0)).toFixed(2) : '—'}`).join(' · '));
  }
}

if (MODE === 'tiers') {
  const N = Number(opt.n || 3000);
  console.log(`Бой со способностями и без: настоящие карты одной редкости, обе команды одного рейтинга · ${N} боёв (±${ci(N)} п.п.) · зерно ${SEED}${opt.set ? ' · правка ' + opt.set : ''}`);
  for (const rar of [null, ...RARITIES]) {
    const row = [];
    for (const n of [0, 1, 2]) {
      const team = realTeams(mkRng(SEED * 1000 + 77), rar ? (c) => c.rarity === rar : undefined);
      let turns = 0, jury = 0, first = 0, ab = 0;
      for (let k = 0; k < N; k++) {
        const A = team(), B = team();
        const st = play(open(createBattle({ a: A, b: B, seed: battleSeed(k), theme: THEMES[k % THEMES.length], first: k % 2 ? 'A' : 'B' }), n));
        turns += st.turn; if (st.reason === 'jury') jury++; if (st.winner === st.first) first++; ab += usesOf(st, 'A') + usesOf(st, 'B');
      }
      row.push(`ячеек ${n}: ходов ${(turns / N).toFixed(1)}, жюри ${(jury / N * 100).toFixed(0)}%, первый ход ${(first / N * 100).toFixed(1)}%, способностей ${(ab / N).toFixed(1)}`);
    }
    console.log(`  ${(rar || 'все карты').padEnd(10)} ${row.join(' · ')}`);
  }
}

// Подбор множителя оценки ИИ (ai.js AB_K): при каком польза способности под ИИ наибольшая
if (MODE === 'fit') {
  const N = Number(opt.n || 2500), B0 = Number(opt.b || 500);
  const ids = opt.ids ? String(opt.ids).split(',') : Object.keys(ABILITIES);
  const KS = opt.ks ? String(opt.ks).split(',').map(Number) : [0.3, 0.6, 1, 1.5, 2.2, 3.2];
  console.log(`Подбор оценки ИИ: польза (п.п.) и раз за бой при множителе ${KS.join(' / ')} · ${N} боёв (±${ci(N)} п.п. на точку) · зерно ${SEED}${opt.set ? ' · правка ' + opt.set : ''}`);
  for (const id of ids) {
    const off = value(id, N, B0, false);
    const row = KS.map((k) => { setAbilityK({ [id]: k }); const on = value(id, N, B0, true); return { k, d: (on.win - off.win) * 100, uses: on.uses }; });
    setAbilityK({});
    const best = row.reduce((a, b) => (b.d > a.d ? b : a));
    console.log(`${ABILITIES[id].name.padEnd(19)} ${id.padEnd(9)} ` + row.map((r) => `${(r.d >= 0 ? '+' : '') + r.d.toFixed(1)}(${r.uses.toFixed(2)})`.padStart(12)).join('') + `   лучший K ${best.k}`);
  }
}

// ---- роли и «Автоход» со способностями: состав против случайной команды того же рейтинга; ячеек 0 / 1 / 2 у всех
//   node tools/sim-abilities.js roles [--n=2000]
if (MODE === 'roles') {
  const N = Number(opt.n || 2000);
  const S = 'star', I = 'icon', M = 'muse', B = 'rebel', X = null;
  const L = { star: 'З', icon: 'И', muse: 'М', rebel: 'Б' };
  console.log(`Роли со способностями: состав против случайной команды того же рейтинга, обе под штатным ИИ («авто» — состав ходит без навыков и способностей) · ${N} боёв (±${ci(N)} п.п.) · зерно ${SEED}${opt.set ? ' · правка ' + opt.set : ''}`);
  const COMPS = [[X, X, X, X, X], [S, S, S, S, S], [I, I, I, I, I], [M, M, M, M, M], [B, B, B, B, B], [S, I, M, B, S], [S, S, I, M, B], [I, I, S, M, B], [I, I, I, S, M]];
  for (const comp of COMPS.filter((_, i) => opt.only === undefined || String(opt.only).split(',').includes(String(i)))) {
    const row = [];
    for (const n of [0, 1, 2]) {
      const R = mkRng(SEED * 1000 + 77), pick = (a) => a[Math.floor(R() * a.length)];
      const team = (roles) => {
        for (;;) {
          const ids = [];
          for (const r of roles) { const list = POOL_ALL.filter((c) => (!r || c.role === r) && !ids.includes(c.id)); ids.push(pick(list).id); }
          const v = {};
          for (const x of ids) v[CARD[x].verse] = (v[CARD[x].verse] || 0) + 1;
          if (Math.max(...Object.values(v)) > 2) continue;
          const cap = captainOf(ids);
          return { name: 'x', team: fitRating(ids, cap, 2500), captain: cap };
        }
      };
      let win = 0, auto = 0, jury = 0, turns = 0;
      for (let k = 0; k < N; k++) {
        const A = team(comp), Bt = team([X, X, X, X, X]), sw = k % 2 === 1, me = sw ? 'B' : 'A';
        const mk = () => open(createBattle({ a: sw ? Bt : A, b: sw ? A : Bt, seed: battleSeed(k), theme: THEMES[k % THEMES.length] }), n);
        const st = play(mk());
        if (st.winner === me) win++;
        if (st.reason === 'jury') jury++;
        turns += st.turn;
        if (play(mk(), { off: { [me]: true } }).winner === me) auto++;
      }
      row.push(`ячеек ${n}: ${(win / N * 100).toFixed(1)}% (авто ${(auto / N * 100).toFixed(1)}%, жюри ${(jury / N * 100).toFixed(0)}%, ходов ${(turns / N).toFixed(1)})`);
    }
    console.log(`  ${(comp[0] || comp[1] ? comp.map((r) => L[r] || '?').join('') : 'случайная').padEnd(10)} ${row.join(' · ')}`);
  }
}

// ---- сколько способности весят в рейтинге подбора: у стороны A открыто a ячеек, у B — b, команды одного рейтинга
//   node tools/sim-abilities.js price [--n=3000] [--weighted]
//       --weighted — рейтинг считается с весом ячеек (ABILITY.rating): команда с ячейками набирает тот же рейтинг на
//       меньшем уровне карт; вес подобран верно, если выходит около 50%. Цель рейтинга в каждом бою своя (уровни и
//       звёзды идут ступенями: на одной цели команда одной редкости попадала на ступень, и выходило 22% вместо 50)
if (MODE === 'price') {
  const N = Number(opt.n || 3000), W = !!opt.weighted;
  console.log(`Цена ячеек в рейтинге: обе команды одного рейтинга подбора, у первой открыто больше ячеек · ${N} боёв (±${ci(N)} п.п.) · зерно ${SEED}${opt.set ? ' · правка ' + opt.set : ''}`);
  for (const rar of [null, ...RARITIES]) {
    const row = [];
    for (const [a, b] of [[1, 0], [2, 1], [2, 0]]) {
      const filter = rar ? (c) => c.rarity === rar : undefined;
      const team = realTeams(mkRng(SEED * 1000 + 77), filter, W ? a : 0), foe = W ? realTeams(mkRng(SEED * 1000 + 78), filter, b) : team;
      const RT = mkRng(SEED * 1000 + 79);
      let win = 0;
      for (let k = 0; k < N; k++) {
        const goal = W ? 1300 + RT() * 1300 : 2500;
        const A = team(goal, W), Bt = foe(goal, W), sw = k % 2 === 1, me = sw ? 'B' : 'A';
        const st = play(open(createBattle({ a: sw ? Bt : A, b: sw ? A : Bt, seed: battleSeed(k), theme: THEMES[k % THEMES.length], first: k % 4 < 2 ? 'A' : 'B' }), { [me]: a, [me === 'A' ? 'B' : 'A']: b }));
        if (st.winner === me) win++;
      }
      row.push(`${a} против ${b}: ${(win / N * 100).toFixed(1)}%`);
    }
    console.log(`  ${(rar || 'все карты').padEnd(10)} ${row.join(' · ')}`);
  }
}

// ---- польза способности на настоящих картах: у стороны A на подиуме — карта нужной роли и редкости со способностью,
// остальные четыре случайные, уровень общий под рейтинг подбора; соперник — случайная команда того же рейтинга;
// способность только у этой карты. Здесь видно, сколько она даёт с настоящими характеристиками своей редкости.
//   node tools/sim-abilities.js real [--ids=…] [--n=3000]
if (MODE === 'real') {
  const N = Number(opt.n || 3000);
  const ids = opt.ids ? String(opt.ids).split(',') : Object.keys(ABILITIES);
  console.log(`Польза способности на настоящих картах: ${N} боёв (±${ci(N)} п.п. на точку) · зерно ${SEED}${opt.set ? ' · правка ' + opt.set : ''}`);
  for (const id of ids) {
    const { role, rarity, slot: cell } = WHO[id];
    const carriers = POOL_ALL.filter((c) => c.role === role && c.rarity === rarity);
    const run = (on) => {
      const R = mkRng(SEED * 1000 + 91), pick = (a) => a[Math.floor(R() * a.length)];
      const any = realTeams(R);
      let win = 0, uses = 0;
      for (let k = 0; k < N; k++) {
        const slot = Math.floor(R() * 3);
        let A;
        for (;;) {
          const c = pick(carriers), rest = [];
          while (rest.length < 4) { const x = pick(POOL_ALL); if (x.id !== c.id && !rest.includes(x.id)) rest.push(x.id); }
          const list = [...rest.slice(0, slot), c.id, ...rest.slice(slot)];
          const v = {};
          for (const x of list) v[CARD[x].verse] = (v[CARD[x].verse] || 0) + 1;
          if (Math.max(...Object.values(v)) > 2) continue;
          const cap = captainOf(list);
          A = { name: 'x', team: fitRating(list, cap, 2500), captain: cap };
          break;
        }
        const B = any(), sw = k % 2 === 1, me = sw ? 'B' : 'A';
        const st = createBattle({ a: sw ? B : A, b: sw ? A : B, seed: battleSeed(k), theme: THEMES[k % THEMES.length] });
        for (const sd of ['A', 'B']) for (const u of st.sides[sd].units) { u.ab = on && sd === me && u.i === slot ? [id] : []; u.acd = [0, 0]; }
        play(st);
        if (st.winner === me) win++;
        uses += usesOf(st, me, id);
      }
      return { win: win / N, uses: uses / N };
    };
    const on = run(true), off = run(false);
    console.log(`${ABILITIES[id].name.padEnd(19)} ${ROLES[role].label.slice(0, 4).padEnd(4)} ${rarity.padEnd(9)} ${[25, 50][cell]}   с ней ${(on.win * 100).toFixed(1).padStart(5)}  без ${(off.win * 100).toFixed(1).padStart(5)}  ${((on.win - off.win) * 100 >= 0 ? '+' : '') + ((on.win - off.win) * 100).toFixed(1)} п.п.   раз за бой ${on.uses.toFixed(2)}`);
  }
}
