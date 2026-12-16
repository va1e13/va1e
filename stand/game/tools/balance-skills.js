// Варианты навыков ролей и жюри — по переключателям движка (battle.js: SKILLS.muse.team / inspire / aura, SKILLS.rebel.breakGuard /
// drain, BATTLE.jury, BATTLE.heat; по умолчанию выключены): польза навыков (у одной стороны навык отключён), роли друг против
// друга (5 Legendary одной роли), жюри, длина боя, первый ход. Числа меняются в памяти, config.js не трогается.
// npm run balance:skills -- now | muse | rebel | jury   (для jury: REBEL='{"cost":1,"power":0.6}' — выбранная Бунтарка)
import { ROLES, SKILLS, BATTLE, THEMES } from '../server/config.js';
import { POOL_ALL } from '../server/cards.js';
import { createBattle, rand } from '../server/game/battle.js';
import { aiTurn } from '../server/game/ai.js';
import { teamPower } from '../server/game/user.js';
const STEP = process.argv[2] || 'muse';
const N = 800, NR = 500, P = 2500;
const starsFor = (L) => Math.max(1, Math.min(10, Math.ceil(L / 10)));
const at = (ids, L) => ids.map((id) => ({ id, level: L, stars: starsFor(L) }));
const fit = (ids, T = P) => { let L = 1; while (L < 100 && teamPower(at(ids, L + 1)) <= T) L++; return at(ids, L); };
const ROLE = (id) => POOL_ALL.find((c) => c.id === id).role;
function battle(A, B, k, off) {
  const sw = k % 2, st = createBattle({ a: sw ? B : A, b: sw ? A : B, seed: k * 31 + 7, theme: THEMES[k % 3] });
  const aSide = sw ? 'B' : 'A';
  if (off) for (const u of st.sides[aSide].units) if (u.role === off) u.cd = 999;
  let g = 0; while (st.status === 'active' && g++ < 300) aiTurn(st, st.active);
  return { a: st.winner === aSide, jury: st.reason === 'jury', turns: st.turn, first: st.winner === st.first };
}
const rnd = (S, need, T) => { const pick = (a) => a[Math.floor(rand(S) * a.length)]; for (;;) { const ids = []; while (ids.length < 5) { const c = pick(POOL_ALL); if (!ids.includes(c.id)) ids.push(c.id); } if (!need || ids.some((id) => ROLE(id) === need)) return { name: 'x', team: fit(ids, T), captain: ids[0] }; } };
const mono = (S, role) => { const pick = (a) => a[Math.floor(rand(S) * a.length)]; const ids = []; while (ids.length < 5) { const c = pick(POOL_ALL.filter((x) => x.rarity === 'legendary' && x.role === role)); if (!ids.includes(c.id)) ids.push(c.id); } return { name: 'x', team: fit(ids), captain: ids[0] }; };
const mixed = (S) => { const pick = (a) => a[Math.floor(rand(S) * a.length)]; const spec = ['star', 'icon', 'muse', 'rebel', pick(['star', 'icon', 'muse', 'rebel'])]; const ids = []; for (const r of spec) { let c; do c = pick(POOL_ALL.filter((x) => x.rarity === 'legendary' && x.role === r)); while (ids.includes(c.id)); ids.push(c.id); } return { name: 'x', team: fit(ids), captain: ids[0] }; };
function value(r) { const S1 = { rng: 77 }, S2 = { rng: 77 }; let off = 0, on = 0; for (let k = 0; k < N; k++) { off += battle(rnd(S1, r), rnd(S1, r), k, r).a; on += battle(rnd(S2, r), rnd(S2, r), k).a; } return Math.round((on - off) / N * 100); }
function general() {
  const S = { rng: 5 }; let j = 0, t = 0, f = 0; for (let k = 0; k < N; k++) { const r = battle(rnd(S), rnd(S), k); j += r.jury; t += r.turns; f += r.first; }
  const S2 = { rng: 6 }; let w = 0; for (let k = 0; k < N; k++) w += battle(rnd(S2, null, 2000 * 0.9), rnd(S2, null, 2000), k).a;
  const S3 = { rng: 9 }; let js = 0; const pick = (a) => a[Math.floor(rand(S3) * a.length)];
  const st = () => { const ids = []; for (const r of ['epic', 'rare', 'common', 'common', 'common']) { let c; do c = pick(POOL_ALL.filter((x) => x.rarity === r)); while (ids.includes(c.id)); ids.push(c.id); } return { name: 'x', team: at(ids, 10), captain: ids[0] }; };
  for (let k = 0; k < N; k++) js += battle(st(), st(), k).jury;
  return `жюри ${Math.round(j / N * 100)}% (стартовые составы ${Math.round(js / N * 100)}%) · ходов ${(t / N).toFixed(1)} · первый ход ${Math.round(f / N * 100)}% · слабее на 10% — ${Math.round(w / N * 100)}%`;
}
function rr() {
  const roles = ['star', 'icon', 'muse', 'rebel'], L = { star: 'З', icon: 'И', muse: 'М', rebel: 'Б' }; const out = [];
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) { const S = { rng: 3 + i * 4 + j }; let w = 0, ju = 0; for (let k = 0; k < NR; k++) { const r = battle(mono(S, roles[i]), mono(S, roles[j]), k); w += r.a; ju += r.jury; } out.push(`${L[roles[i]]}–${L[roles[j]]} ${Math.round(w / NR * 100)}%`); }
  for (const r of roles) { const S = { rng: 40 }; let w = 0; for (let k = 0; k < NR; k++) w += battle(mono(S, r), mixed(S), k).a; out.push(`${L[r]}–смеш ${Math.round(w / NR * 100)}%`); }
  return out.join(' · ');
}
// база — числа из config.js (роли «Н», щит Иконы 40%)
const KEEP = JSON.parse(JSON.stringify({ muse: SKILLS.muse, rebel: SKILLS.rebel, jury: BATTLE.jury || 'hp', heat: BATTLE.heat || null }));
// сброс к числам config.js (варианты — отличия от них; «как раньше» — явно, например inspire: 0)
const back = (o, keep) => { for (const k of Object.keys(o)) if (!(k in keep)) delete o[k]; Object.assign(o, keep); };
const reset = () => { back(SKILLS.muse, KEEP.muse); back(SKILLS.rebel, KEEP.rebel); BATTLE.jury = KEEP.jury; if (KEEP.heat) BATTLE.heat = { ...KEEP.heat }; else delete BATTLE.heat; };
const MUSE = { 'Муза: одну на 60% (как сейчас)': {}, 'Муза: одну на 60% и +1 Вдохновение команде': { inspire: 1 }, 'Муза: поддержка — в начале хода союзницы +8%': { aura: 0.08 }, 'Муза: поддержка +6% и навык как сейчас': { aura: 0.06 }, 'Муза: всех по 30% и +1 Вдохновение': { team: true, heal: 0.3, inspire: 1 } };
const REBEL = { 'Бунтарка как сейчас (50% урона + Смущение, 2)': {}, 'Бунтарка за 1 Вдохновение, 60% урона': { cost: 1, power: 0.6 }, 'Бунтарка ломает позу (снимает щит и провокацию)': { breakGuard: true },
  'Бунтарка забирает 1 Вдохновение': { drain: 1 }, 'Бунтарка за 1, 60% + ломает позу': { cost: 1, power: 0.6, breakGuard: true } };
const REBEL_PICK = JSON.parse(process.env.REBEL || '{}');
const JURY = { 'жюри по Харизме (как сейчас)': {}, 'жюри по нанесённому урону': { jury: 'damage' }, 'жюри по тянкам на ногах': { jury: 'ko' },
  'накал с 11-го хода +20%/ход, жюри по Харизме': { heat: { from: 11, step: 0.2 } }, 'накал с 11-го +20%/ход + жюри по урону': { heat: { from: 11, step: 0.2 }, jury: 'damage' },
  'накал с 9-го +15%/ход + жюри по урону': { heat: { from: 9, step: 0.15 }, jury: 'damage' } };
const run = (name, setup) => { reset(); setup(); console.log(`\n${name}`); console.log('  польза навыков: ' + ['star', 'icon', 'muse', 'rebel'].map((r) => `${ROLES[r].label} ${value(r) >= 0 ? '+' : ''}${value(r)}`).join(' · ') + ' п.п.'); console.log('  ' + general()); console.log('  роли: ' + rr()); };
if (STEP === 'now') run('Как сейчас в config.js', () => {});
if (STEP === 'muse') for (const [n, v] of Object.entries(MUSE)) run(n, () => Object.assign(SKILLS.muse, v));
if (STEP === 'rebel') for (const [n, v] of Object.entries(REBEL)) run(n, () => { Object.assign(SKILLS.muse, { inspire: 1 }); Object.assign(SKILLS.rebel, v); });
if (STEP === 'jury') for (const [n, v] of Object.entries(JURY)) run(n, () => { Object.assign(SKILLS.muse, { inspire: 1 }); Object.assign(SKILLS.rebel, REBEL_PICK); if (v.jury) BATTLE.jury = v.jury; if (v.heat) BATTLE.heat = v.heat; });
