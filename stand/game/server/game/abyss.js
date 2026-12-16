// Бездна (03.12.2026, config ABYSS, README «Бездна») — вместо Испытаний. Хозяин игры: «есть идея сделать как в геншине бездну,
// вместо испытаний… будет обновляться не каждый день и будет с кокблоками… можно норм награду выдавать» → «да делай и
// оформление сделай в стиле испытаний тогда».
// Неделя (abyssWeekKey в cards.js — неделя баннеров: смена в пятницу 00:00 МСК, вместе со сменой баннера; до 05.12.2026 — с
// понедельника) одна на всех: этажи, залы, соперницы, кокблоки и печати выводятся из номера
// недели (makeWeek) и запоминаются в meta abyss_week:<неделя> — выкладка посреди недели состав залов не меняет; сила соперниц
// (ориентир, уровни, множители злодея) и печати — всегда по нынешним числам ABYSS (refitWeek).
// Бой — тот же движок (battle.js: abyss — кокблоки, печать, Луна, Узы; у злодея ещё trial — как в Испытаниях), хранится в
// battles с meta.abyss; ходы — прежним battle/act, итог считает finishAbyss (зовёт finishBattle в arena.js). Трофеи не трогаются.
// Звёзды зала — маска: 1 — победа, 2 — не дольше fast своих ходов, 4 — упало не больше safe твоих тянок. Звезда — задание:
// выполнено в любой попытке — твоя до конца недели. В зале с двумя половинами (IV этаж) звезда — когда она есть в обеих,
// команды половин без общих тянок: победа командой с тянками другой половины сбрасывает ту половину (звёзды зала остаются).
// Забег по этажу (05.12.2026, ABYSS.run): первый бой этажа (его первого зала) закрепляет команду до конца этажа, Харизма и павшие
// переходят из зала в зал (u.abyss.runs, ключ — этаж, у IV этажа — этаж и половина: у каждой половины свой забег). Проигрыш с
// выжившими — тот же зал снова с ними; пали все — забег сначала (звёзды остаются); «Начать этаж заново» — сброс забега.

import crypto from 'node:crypto';
import { ABYSS, BOSSES, ISLANDS, ROLES, XP, SEASON, TITLES } from '../config.js';
import { CARD, POOL_ALL, VERSE, activeBanners, abyssWeekKey as weekKey, abyssWeekStart as weekStart, ABYSS_WEEK } from '../cards.js';
import { getMeta, loadUser, setMeta } from '../db.js';
import { createBattle, publicState } from './battle.js';
import { aiTurn } from './ai.js';
import { addTitle, addXp, bumpTask, cellsOf, clearsOf, fail, grant, islandEver, teamPower, unitOf } from './user.js';
import { ensureSlots } from './progress.js';
import { addPassPoints } from './season.js';
import { loadBattle, storeBattle, view, finishBattle } from './arena.js';
import { fitsRule } from './trials.js';
import { brief } from './social.js';

const RARS = ['common', 'rare', 'epic', 'legendary', 'mythic'];
const WEEK_MS = ABYSS_WEEK;
export const ROMAN = ['I', 'II', 'III', 'IV'];
export const ROOMS = ABYSS.floors.length * 3;
const TEAM_N = 5; // тянок в команде игрока
// Сколько тянок стиля печать «only» требует в команде: min (с 05.12.2026 — 2 из 5), у печати без него — все пять
const sealMin = (s) => Math.min(TEAM_N, s?.min ?? TEAM_N);
// то же по стилям — клиенту в ростер (сборка «Пересобрать под печать Бездны» в app.js)
export const SEAL_MIN = Object.fromEntries([ABYSS.seals.only].flat().map((s) => [s.style, sealMin(s)]));
// Печать годится этажу, где «Узы» этих версов: «only» — если у каждого из них тянок этого стиля хватает на её число (команда
// целиком из верса «Уз» под печать собирается)
export const sealFits = (s, verses) => s.kind !== 'only'
  || verses.every((v) => POOL_ALL.filter((c) => c.verse === v && c.style === s.style).length >= sealMin(s));
// Команда под печать этажа: «only» — тянок стиля не меньше sealMin, «Без Mythic» — ни одной Mythic; другие печати команду не
// ограничивают
export function sealOk(seal, ids) {
  if (seal?.kind === 'only') return ids.filter((id) => fitsRule(seal, id)).length >= sealMin(seal);
  if (seal?.kind === 'noMythic') return ids.every((id) => fitsRule(seal, id));
  return true;
}
export const MAX_STARS = ROOMS * 3;
export const bits = (m) => (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1);

// ---------- неделя ----------
// генератор недели: mulberry32 от хэша ключа — одна и та же неделя у всех и после перезапуска
function rngOf(key) {
  let a = crypto.createHash('sha256').update(String(key)).digest().readUInt32LE(0);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pickOf = (rnd, list) => list[Math.floor(rnd() * list.length)];

// Пятёрка верса под список редкостей (от самой редкой): на каждую — карта этой редкости (свободной нет — ближайшей, сначала
// ниже), роли по возможности разные. Первая — капитан.
export function squadCards(rnd, verse, rars) {
  const pool = POOL_ALL.filter((c) => c.verse === verse);
  const taken = new Set(), roles = {}, out = [];
  for (const r of rars) {
    const k = RARS.indexOf(r);
    const order = RARS.map((_, i) => i).sort((x, y) => Math.abs(x - k) - Math.abs(y - k) || x - y);
    for (const ri of order) {
      const cand = pool.filter((c) => c.rarity === RARS[ri] && !taken.has(c.id));
      if (!cand.length) continue;
      const least = Math.min(...cand.map((c) => roles[c.role] || 0));
      const c = pickOf(rnd, cand.filter((x) => (roles[x.role] || 0) === least));
      taken.add(c.id);
      roles[c.role] = (roles[c.role] || 0) + 1;
      out.push(c);
      break;
    }
  }
  return out;
}

// Уровень под силу команды на экране (teamPower): у всех карт один, звёзды — по уровню (10 уровней на звезду, как потолок
// уровня у звёзд); из двух соседних — ближе к цели
export function fitTeam(cards, power) {
  const team = (L) => cards.map((c) => ({ id: c.id, level: L, stars: Math.max(1, Math.ceil(L / 10)), alt: 0 }));
  let lo = 1, hi = 100;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (teamPower(team(mid)) < power) lo = mid + 1; else hi = mid;
  }
  const near = lo > 1 && Math.abs(teamPower(team(lo - 1)) - power) < Math.abs(teamPower(team(lo)) - power);
  return team(near ? lo - 1 : lo);
}

// Кокблоки зала: n штук разных; «Узы верса» — только в залах ABYSS.bondRooms; Клеймо — только в паре; пары из ABYSS.apart —
// не вместе; у злодея — без тех, что спорят с его приёмом (bossNo); в зале хотя бы один «замок» (ABYSS.lock): нет его к
// последнему месту — последнее выбирается из замков. used — сколько раз кокблок уже стоит на неделе: реже стоявшие выпадают чаще.
function pickCb(rnd, kind, n, used, move, bond) {
  const C = ABYSS.cb, out = bond ? ['bond'] : [];
  const no = new Set(['bond', ...((move && ABYSS.bossNo[move]) || [])]);
  while (out.length < n) {
    let pool = Object.keys(C).filter((k) => !out.includes(k) && !no.has(k) && (kind === 'boss' ? C[k].boss : C[k].squad)
      && !(k === 'brand' && n < 2) && !ABYSS.apart.some((p) => p.includes(k) && p.some((x) => x !== k && out.includes(x))));
    if (out.length === n - 1 && !out.some((k) => ABYSS.lock.includes(k))) {
      const locks = pool.filter((k) => ABYSS.lock.includes(k));
      if (locks.length) pool = locks;
    }
    if (!pool.length) break;
    const w = pool.map((k) => 1 / (1 + (used[k] || 0)));
    let x = rnd() * w.reduce((s, v) => s + v, 0), k = pool[pool.length - 1];
    for (let i = 0; i < pool.length; i++) { x -= w[i]; if (x < 0) { k = pool[i]; break; } }
    out.push(k);
  }
  for (const k of out) used[k] = (used[k] || 0) + 1;
  return out;
}

// Поправка силы соперниц на кокблоки зала (pw у кокблока — число или по этажам I–IV, по умолчанию 1): тяжёлый приём —
// соперницы слабее, чтобы ориентир (power) у всех залов значил одно — команда с ответом на приёмы побеждает около половины
// боёв. Ориентир на экране — без поправки
export const cbPower = (cb, f) => cb.reduce((k, x) => {
  const v = ABYSS.cb[x]?.pw ?? 1;
  return k * (Array.isArray(v) ? v[f] ?? 1 : v);
}, 1);
// Поправка на саму соперницу (ABYSS.oppK[этаж][верс отряда или id злодея], по умолчанию 1): отряды версов и злодеи без
// приёмов сильны по-разному — во столько раз их сила выше или ниже, чтобы на ориентире команда наугад побеждала около
// половины боёв (подбирается tools/sim-abyss.js opp). У второй половины этажа со своими числами — своя строка
// (floors[f].half2.oppK; соперницы в ней нет — как у этажа)
export const oppK = (f, who, h = 0) => (h > 0 ? ABYSS.floors[f]?.half2?.oppK?.[who] : undefined) ?? ABYSS.oppK?.[f]?.[who] ?? 1;
// Забег (05.12.2026): во второй и третий зал этажа команда приходит с потерями — соперницы там слабее в runK[r] этажа раз
// (ориентир на экране прежний: та же сила, с которой команда побеждает в половине боёв, только уже в забеге)
export const runK = (f, r) => ABYSS.floors[f]?.runK?.[r] ?? 1;
// Сила «Уз верса» на этаже: насколько слабее бьют тянки не из верса
export const bondCut = (fl) => fl?.bond ?? ABYSS.cb.bond.cut;
// Числа этажа для половины h зала (10.12.2026, хозяин игры выбрал «4а» — вторая половина IV этажа слабее первой): у второй
// половины свои ориентир, редкости отряда, злодей и поправки на соперницу — ABYSS.floors[f].half2 поверх чисел этажа; чего в
// half2 нет (приёмы и их числа, печать, звёзды, стражи, скидка забега, награды) — как у этажа
export const floorOf = (f, h = 0) => { const fl = ABYSS.floors[f]; return h > 0 && fl?.half2 ? { ...fl, ...fl.half2 } : fl; };

// Отряд зала: пятёрка верса под редкости зала (состав), сила — squadFit
export function squadPart(rnd, f, r, verse, cb, bond = null, h = 0) {
  const fl = floorOf(f, h);
  const { team, power } = squadFit(squadCards(rnd, verse, fl.rar[Math.min(r, fl.rar.length - 1)]), f, r, verse, cb, h);
  return { kind: 'squad', name: `Отряд «${VERSE[verse].name}»`, verse, team, captain: team[0].id, power, cb, ...(bond ? { bond } : {}) };
}
// Сила отряда по нынешним числам этажа: ориентир (power — его видно на экране) и уровень всех пяти — под ориентир × поправку
// кокблоков и верса. cards — тянки отряда по порядку (первая — капитан): новые или из сохранённой недели (refitWeek)
function squadFit(cards, f, r, verse, cb, h = 0) {
  const power = Math.round(floorOf(f, h).power[r] * ABYSS.squadK);
  return { team: fitTeam(cards, power * cbPower(cb, f) * oppK(f, verse, h) * runK(f, r)), power };
}

// Злодей зала (состав: он сам и со «Стражами» — четыре стража его верса), сила — bossFit. bond — «Узы» злодея: верс самого злодея
export function bossPart(rnd, q, f, r, cb, bond = null, h = 0) {
  const fl = floorOf(f, h);
  const guards = cb.includes('guards') && fl.guards ? squadCards(rnd, q.verse, fl.guards.rar) : null;
  const { team, trial, power } = bossFit(q, guards, f, r, cb, h);
  return { kind: 'boss', boss: q.id, name: q.name, verse: q.verse, team, captain: q.id, trial, power, cb, ...(bond ? { bond } : {}) };
}
// Сила злодея по нынешним числам этажа: уровень, звёзды и множители этажа (как ступени Испытаний: его личные hp и поправка
// ступени steps — та же таблица, этажи I–IV = ступени II–V); стражи — вокруг него (он в центре подиума). Поправка кокблоков
// и самого злодея K — как у отряда множитель силы: на его Харизму и Шарм (нужная команде сила растёт примерно как корень из
// их произведения) и на силу стражей. guards — тянки стражей или null: новые или из сохранённой недели (refitWeek)
function bossFit(q, guards, f, r, cb, h = 0) {
  const fl = floorOf(f, h), power = fl.power[r], K = cbPower(cb, f) * oppK(f, q.id, h) * runK(f, r);
  const G = guards && fl.guards;
  const me = { id: q.id, level: fl.boss.level, stars: fl.boss.stars, alt: 0 };
  let team = [me], queen = 0;
  if (G) {
    const g = fitTeam(guards, G.power * power * K);
    team = [g[0], me, ...g.slice(1)];
    queen = 1;
  }
  const trial = { queen, hp: fl.boss.hp * (q.hp ?? 1) * (q.steps?.[f + 1] ?? 1) * (G ? G.bossHp : 1) * K,
    dmg: fl.boss.dmg * (q.dmg ?? 1) * (ROLES.star.charm / ROLES[q.role].charm) * K, move: q.move, rule: null, verse: q.verse, verseBonus: 0 };
  return { team, trial, power };
}

// Сила соперниц сохранённой недели — по нынешним числам ABYSS (05.12.2026: ориентиры III и IV этажей снижены посреди недели —
// хозяин игры: «давай сделаем 3 этаж силу соперников 2600-3000 а на 4 3400-3800»). Состав недели — версы, тянки, злодеи,
// стражи, приёмы, печати — до смены недели прежний, а ориентир, уровни отряда и стражей и множители злодея считаются заново
// при загрузке: правка чисел действует сразу, а не со следующей недели. Соперница, которой в игре уже нет (тянка или злодей
// убраны), — как была сохранена
function refitWeek(w) {
  // печати — по нынешним числам и текстам (05.12.2026: «Только …» стала «Не меньше 2 …»); «only» — та же по стилю. Печати,
  // которой на этом этаже больше нет (06.12.2026: «Твои навыки дороже на 1» убрана с IV), — другая из нынешних печатей этажа,
  // одна и та же у всех (генератор от ключа недели и этажа)
  w.seals = (w.seals || []).map((s, f) => {
    const fl = ABYSS.floors[f];
    if (s && fl && !fl.seals.includes(s.key)) {
      const bondVs = fl.bondSelf ? [] : [...new Set(w.rooms.filter((R) => R.f === f).flatMap((R) => R.parts).map((p) => p.cb.includes('bond') && p.bond).filter(Boolean))];
      return pickSeal(rngOf(`abyss:${w.wk}:seal:${f}`), fl, bondVs, w.seals.filter((_, i) => i !== f));
    }
    const cur = s && [ABYSS.seals[s.key]].flat().find((x) => x && (x.kind !== 'only' || x.style === s.style));
    return cur ? { key: s.key, ...cur } : s;
  });
  for (const R of w.rooms) {
    const fl = ABYSS.floors[R.f];
    if (!fl) continue;
    R.parts = R.parts.map((p0, h) => {
      // приёмы, которых в игре больше нет (Хамелеон — 05.12.2026), — прочь; на этаже с bondSelf — «Узы» своего верса у каждой
      // соперницы с того же дня (неделя, сохранённая раньше, их не знала)
      let p = p0.cb.every((k) => ABYSS.cb[k]) ? p0 : { ...p0, cb: p0.cb.filter((k) => ABYSS.cb[k]) };
      if (fl.bondSelf && ABYSS.cb.bond && !p.cb.includes('bond')) p = { ...p, cb: ['bond', ...p.cb], bond: p.verse };
      if (p.kind === 'boss') {
        const q = BOSSES.find((x) => x.id === p.boss), guards = p.team.filter((t) => t.id !== p.boss);
        if (!q || guards.some((t) => !CARD[t.id]) || (guards.length && !floorOf(R.f, h).guards)) return p;
        return { ...p, ...bossFit(q, guards.length ? guards : null, R.f, R.r, p.cb, h) };
      }
      if (p.team.some((t) => !CARD[t.id])) return p;
      return { ...p, ...squadFit(p.team, R.f, R.r, p.verse, p.cb, h) };
    });
  }
  return w;
}

// Печать этажа fl: из его fl.seals, где можно — не та, что уже стоит на другом этаже (taken); «Только …» — лишь стиль, в котором
// у каждого верса «Уз» этажа (bondVs) тянок хватает на её число (sealFits)
function pickSeal(rnd, fl, bondVs, taken) {
  const opts = (k) => [ABYSS.seals[k]].flat().filter((s) => s && sealFits(s, bondVs));
  const can = fl.seals.filter((k) => opts(k).length);
  const free = can.filter((k) => !taken.some((s) => s?.key === k));
  const key = pickOf(rnd, free.length ? free : can);
  const S = opts(key);
  return { key, ...(S.length > 1 ? pickOf(rnd, S) : S[0]) };
}

// Неделя: Луна — верс баннера, который начался вместе с неделей (неделя Бездны — неделя баннеров, cards.js abyssWeekKey: оба
// баннера идут её всю, новый — Луна); второй баннер — other (уйдёт в конце этой недели). До 05.12.2026 неделя шла с
// понедельника, и Луной был баннер, который шёл её всю, — один из двух.
// Этажи с одним версом (ABYSS.floorVerse, 06.12.2026, второй разбор тестера, пункт 4б): все отряды этажа (у IV — половины) —
// одного верса, в 3-м зале — его злодей (на IV — в обеих половинах). moon и other — верс баннера; third — третий верс недели:
// не из баннеров, со злодеем, выбирается из номера недели. opt.avoid — id злодеев, которых не ставить (пересборка III–IV
// сохранённой недели: они уже стоят на I–II)
// версия состава недели: 2 — с 06.12.2026 (floorVerse), 3 — с 10.12.2026 (у второй половины IV этажа свои редкости отряда,
// floors[].half2); сохранённая неделя ниже пересобирается (upgradeWeek)
export const WEEK_V = 3;
export function makeWeek(wk, start, opt = {}) {
  const rnd = rngOf(`abyss:${wk}`);
  const ban = activeBanners(start + 3600e3); // сначала новый
  const moon = ban[0]?.verse || null;
  const other = ban.find((b) => b.verse !== moon)?.verse || null;
  const verses = Object.keys(VERSE).filter((v) => POOL_ALL.some((c) => c.verse === v));
  const avoid = new Set(opt.avoid || []);
  const FV = ABYSS.floorVerse || [];
  const villainOf = (v, taken) => BOSSES.find((q) => q.verse === v && !avoid.has(q.id) && !taken.has(q)) || null;
  // третий верс — не из баннеров и со злодеем; верс половины, которого нет (второго баннера не нашлось), — такой же
  const named = { moon, other, third: null };
  const spare = verses.filter((v) => v !== moon && v !== other && villainOf(v, new Set()));
  if (FV.some((x) => (x || []).includes('third')) && spare.length) named.third = pickOf(rnd, spare);
  const halfVerse = {};
  FV.forEach((x, f) => {
    if (!x?.length || !ABYSS.floors[f]) return;
    for (let h = 0; h < (ABYSS.floors[f].halves || 1); h++) {
      let v = named[x[Math.min(h, x.length - 1)]] || null;
      if (!v) {
        const left = spare.filter((y) => !Object.values(halfVerse).includes(y) && y !== named.third);
        v = left.length ? pickOf(rnd, left) : null;
      }
      if (v) halfVerse[`${f}.${h}`] = v;
    }
  });
  const used = {}, seals = [], rooms = [];
  const bondOf = (n, h) => {
    const want = (ABYSS.bondRooms || []).find(([bn, bh]) => bn === n && bh === h)?.[2];
    return want === 'moon' ? moon : want === 'other' ? other : null;
  };
  // злодеи, отложенные под свой зал (ключ — «зал.половина»): этажей с одним версом — злодей этого верса; последний зал
  // недели — злодей Луны (если этажу не задан верс); зал злодея из bondRooms — верса его «Уз» (иначе его могли взять на I–II,
  // и «Уз» у злодея не было бы)
  const keep = new Map(), taken = new Set();
  const hold = (key, q) => { if (q && !keep.has(key)) { keep.set(key, q); taken.add(q); } };
  for (const [fh, v] of Object.entries(halfVerse)) {
    const [f, h] = fh.split('.').map(Number);
    hold(`${f * 3 + 3}.${h}`, villainOf(v, taken));
  }
  const last = ABYSS.floors.length - 1, lastH = (ABYSS.floors[last].halves || 1) - 1;
  if (moon && !FV[last]?.length) hold(`${ROOMS}.${lastH}`, villainOf(moon, taken));
  for (const [bn, bh] of ABYSS.bondRooms || []) {
    const f = Math.ceil(bn / 3) - 1, fl = ABYSS.floors[f];
    if (!fl?.cb || (bn - 1) % 3 !== 2 || bh !== (fl.halves || 1) - 1 || keep.has(`${bn}.${bh}`) || FV[f]?.length) continue;
    const v = bondOf(bn, bh);
    if (v) hold(`${bn}.${bh}`, villainOf(v, taken));
  }
  const bossesLeft = BOSSES.filter((q) => !taken.has(q) && !avoid.has(q.id));
  ABYSS.floors.forEach((fl, f) => {
    const self = !!fl.bondSelf; // «Узы» у каждой соперницы этажа — её собственного верса (II этаж, 05.12.2026)
    // версы «Уз» этого этажа (отряд такого верса — только в своём зале)
    const onFloor = new Set(fl.cb ? (ABYSS.bondRooms || []).filter(([bn]) => Math.ceil(bn / 3) === f + 1).map(([bn, bh]) => bondOf(bn, bh)).filter(Boolean) : []);
    // печать этажа — разные по этажам, где можно; «Только …» — лишь стиль, в котором у каждого верса «Уз» этажа тянок хватает
    // на её число: иначе ответа на «Узы» под печатью нет (Милых у opm две, у kny четыре; 04.12.2026)
    seals.push(pickSeal(rnd, fl, [...onFloor], seals));
    for (let r = 0; r < 3; r++) {
      const n = f * 3 + r + 1, halves = fl.halves || 1, parts = [];
      for (let h = 0; h < halves; h++) {
        const hv = halfVerse[`${f}.${h}`] || null;
        if (r === 2 && (h === halves - 1 || hv)) {
          // злодей: разные по этажам; отложенный под этот зал (keep) или любой из оставшихся. «Узы» у злодея — только его верса
          const want = fl.cb ? bondOf(n, h) : null;
          let q = keep.get(`${n}.${h}`) || null;
          if (!q) { q = pickOf(rnd, bossesLeft); bossesLeft.splice(bossesLeft.indexOf(q), 1); }
          const qb = self ? q.verse : want && q.verse === want ? want : null;
          parts.push(bossPart(rnd, q, f, r, pickCb(rnd, 'boss', fl.cb, used, q.move?.kind, !!qb), qb, h));
          continue;
        }
        const bond = fl.cb ? bondOf(n, h) : null;
        let verse = bond || hv;
        if (!verse) {
          const left = verses.filter((v) => !onFloor.has(v));
          verse = pickOf(rnd, left.length ? left : verses);
        }
        onFloor.add(verse);
        const sb = self ? verse : bond;
        parts.push(squadPart(rnd, f, r, verse, pickCb(rnd, 'squad', fl.cb, used, null, !!sb), sb, h));
      }
      rooms.push({ n, f, r, parts });
    }
  });
  return { v: WEEK_V, wk, start, end: start + WEEK_MS, moon, other, third: named.third, seals, rooms };
}

// Сохранённая неделя прежнего состава (v меньше WEEK_V). 06.12.2026 (пункт 4б: «применить сразу»): III и IV — заново по
// нынешним правилам (floorVerse), без злодеев, которые уже стоят на I–II; I–II, печати и всё остальное — прежние (печать,
// которой на этаже больше нет, заменит refitWeek). Звёзды и забеги — в профилях игроков по номеру зала, их это не трогает
function upgradeWeek(w) {
  const v = w.v || 1;
  if (v >= WEEK_V) return null;
  if (v < 2) {
    const FV = ABYSS.floorVerse || [];
    const fresh = (R) => !!FV[R.f]?.length;
    const avoid = w.rooms.filter((R) => !fresh(R)).flatMap((R) => R.parts).filter((p) => p.kind === 'boss').map((p) => p.boss);
    const nw = makeWeek(w.wk, w.start, { avoid }); // вторую половину makeWeek уже собирает по её числам
    const rooms = [...w.rooms.filter((R) => !fresh(R)), ...nw.rooms.filter(fresh)].sort((a, b) => a.n - b.n);
    return { ...w, v: WEEK_V, third: nw.third, rooms };
  }
  // 2 → 3 (10.12.2026, «4а»): отряды второй половины — заново под её редкости (floors[].half2.rar); верс, приёмы, «Узы»,
  // злодеи и всё остальное — прежние. Тянки — из номера недели и зала: у всех игроков одни и те же
  const rooms = w.rooms.map((R) => {
    const rar = ABYSS.floors[R.f]?.half2?.rar;
    if (!rar) return R;
    return { ...R, parts: R.parts.map((p, h) => {
      if (!h || p.kind !== 'squad' || !VERSE[p.verse]) return p;
      const cards = squadCards(rngOf(`abyss:${w.wk}:half2:${R.n}`), p.verse, rar[Math.min(R.r, rar.length - 1)]);
      const { team, power } = squadFit(cards, R.f, R.r, p.verse, p.cb, h);
      return { ...p, team, captain: team[0].id, power };
    }) };
  });
  return { ...w, v: WEEK_V, rooms };
}

// Неделя для боя и листа: из памяти, из meta (выкладка посреди недели состав не меняет, сила — заново, refitWeek) или новая.
// Прошлые недели — прочь.
const WEEKS = new Map();
export const forgetWeeks = () => WEEKS.clear();
export function abyssWeek(db, now = Date.now()) {
  const wk = weekKey(now);
  let w = WEEKS.get(wk);
  if (w) return w;
  const key = `abyss_week:${wk}`;
  const saved = db ? getMeta(db, key) : null;
  if (saved) {
    let old = JSON.parse(saved);
    const up = upgradeWeek(old);
    if (up) { old = up; setMeta(db, key, JSON.stringify(up)); }
    w = refitWeek(old);
  } else {
    w = makeWeek(wk, weekStart(now));
    if (db) {
      setMeta(db, key, JSON.stringify(w));
      db.prepare("DELETE FROM meta WHERE k LIKE 'abyss_week:%' AND k NOT IN (?, ?)").run(key, `abyss_week:${weekKey(now - WEEK_MS)}`);
    }
  }
  if (WEEKS.size > 3) WEEKS.clear();
  WEEKS.set(wk, w);
  return w;
}

// ---------- игрок ----------
// с острова ABYSS.island и после обучения (как Испытания; остров — лучший за всё время, user.js islandEver)
const unlocked = (u) => islandEver(u) >= ABYSS.island && (!u.tutorial || u.tutorial.done || u.tutorial.rewarded);

function ensure(u, now) {
  const wk = weekKey(now);
  if (!u.abyss || u.abyss.wk !== wk) u.abyss = { wk, stars: {}, halves: {}, chests: [], slotFor: {}, runs: {}, paid: [] };
  if (!u.abyss.runs) u.abyss.runs = {};
  return u.abyss;
}
// Залы (на IV этаже — половины), за которые опыт и очки пропуска этой недели уже выданы (finishAbyss): ключ — номер зала,
// у половины — «зал.половина». Неделя, начатая до 13.12.2026, — по взятым победам: выигранный зал свою награду уже получил
const paidKey = (M) => ((M.parts || 1) > 1 ? `${M.n}.${M.h || 0}` : `${M.n}`);
function paidOf(a) {
  if (!a.paid) {
    a.paid = Object.entries(a.stars || {}).filter(([, m]) => m & 1).map(([n]) => `${n}`);
    for (const [n, hs] of Object.entries(a.halves || {})) (hs || []).forEach((x, h) => { if (x && x.m & 1) a.paid.push(`${n}.${h}`); });
  }
  return a.paid;
}
const totalOf = (a) => Object.values(a?.stars || {}).reduce((s, m) => s + bits(m), 0);
const floorStars = (a, f) => [1, 2, 3].reduce((s, r) => s + bits(a?.stars?.[f * 3 + r] || 0), 0);
const roomOpen = (a, n) => n === 1 || bits(a?.stars?.[n - 1] || 0) > 0;
const sameTeam = (x, y) => !!x && !!y && x.length === y.length && x.every((id) => y.includes(id));
// звезда «без потерь»: сколько тянок может пасть в этом бою (у этажа своё число или общее)
export const safeOf = (fl) => fl?.safe ?? ABYSS.safe;

// ---------- забег по этажу (ABYSS.run) ----------
// u.abyss.runs[ключ] = { ids, captain — команда забега; hp — доля Харизмы каждой (0 — пала); room — зал, который сейчас;
// gifts — взятые дары; offer — дары на выбор после выигранного зала (пока не выбран — в бой нельзя); tries — повторы зала;
// hpIn — Харизма при входе в зал inRoom (запоминается в его первом бою, уже после «Передышки» и даров): к ней зал откатывается
// после поражения (runAfter) }
export const runKey = (f, h = 0) => ((ABYSS.floors[f]?.halves || 1) > 1 ? `${f}.${h}` : `${f}`);
const firstRoom = (f) => f * 3 + 1;
const lastRoom = (f) => f * 3 + 3;
const roundHp = (x) => (x > 0 ? Math.max(1e-4, Math.round(x * 1e4) / 1e4) : 0);
const giftInfo = (id) => {
  const g = ABYSS.run?.gifts?.[id];
  return g ? { id, name: g.name, text: g.text, now: !!g.now } : null;
};
function runView(run) {
  if (!run) return null;
  return { room: run.room, ids: [...run.ids], captain: run.captain, hp: run.ids.map((id) => run.hp[id] ?? 1),
    gifts: run.gifts.map(giftInfo).filter(Boolean), offer: run.offer ? run.offer.map(giftInfo).filter(Boolean) : null, tries: run.tries || 0 };
}
// Дары на выбор: разные; постоянный — раз за забег; «Возвращение» — если есть павшие, лечение — если есть раненые
function makeOffer(run) {
  const G = ABYSS.run?.gifts;
  if (!G) return null;
  const hp = run.ids.map((id) => run.hp[id] ?? 1);
  const pool = Object.keys(G).filter((id) => {
    const g = G[id];
    if (!g.now && run.gifts.includes(id)) return false;
    if (g.revive) return hp.some((x) => !(x > 0));
    if (g.heal) return hp.some((x) => x > 0 && x < 1);
    return true;
  });
  for (let i = pool.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const out = pool.slice(0, ABYSS.run.offer || 3);
  return out.length ? out : null;
}
// Дар перед 1-м залом забега (ABYSS.run.first; 06.12.2026, второй разбор тестера, пункт 7): из постоянных даров — свои offer у
// каждого игрока на неделю и этаж (половину IV этажа), по зерну, без записи в профиль. Лист показывает их, пока забега нет,
// «В бой» первого зала несёт выбранный (body.gift); после «Начать этаж заново» выбор тот же — сбросом дар не перебрать
export function firstOffer(uid, wk, key) {
  const G = ABYSS.run?.gifts;
  const pool = (ABYSS.run?.first || []).filter((id) => G?.[id] && !G[id].now);
  if (!pool.length) return null;
  const rnd = rngOf(`abyss:${wk}:${uid}:first:${key}`);
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, ABYSS.run.offer || 3);
}
// этаж и половина из запроса (f, h) — забег листа «Начать этаж заново» и выбора дара
function runOf(a, body) {
  const f = Math.floor(Number(body.f));
  const fl = ABYSS.floors[f];
  if (!fl) fail('Нет такого этажа');
  const h = (fl.halves || 1) > 1 ? Math.floor(Number(body.h)) : 0;
  if (!(h >= 0 && h < (fl.halves || 1))) fail('Выбери половину этажа');
  const key = runKey(f, h);
  return { f, h, key, run: a.runs[key] || null };
}
// Команда забега — та, что закреплена; карты — как сейчас у игрока (уровень мог вырасти)
function runTeam(u, run) {
  for (const id of run.ids) if (!CARD[id] || !u.cards[id]?.u) fail('Тянки из забега у тебя больше нет: начни этаж заново');
  return { ids: [...run.ids], units: run.ids.map((id) => unitOf(u, id)), captain: run.ids.includes(run.captain) ? run.captain : run.ids[0] };
}
// После боя забега: выиграла — следующий зал («Передышка» и дары), последний зал — забег окончен. Проиграла — этот же
// зал снова: Харизма и павшие — как при входе в него (hpIn; 11.12.2026, хозяин игры: «сделай так что когда прошел там два этажа и третий не пошел то можно рестартить с третьего»;
// до этого проигрыш с выжившими оставлял им Харизму конца боя, а если пали все, забег начинался с первого зала). Пали все
// в первом зале забега — забег сначала: можно взять другую команду. Этаж с первого зала — «Начать этаж заново» (resetRun)
function runAfter(a, M, st, win) {
  const run = a.runs[M.run];
  if (!run || run.room !== M.n || !sameTeam(run.ids, M.ids)) return null; // забег уже сброшен или другой
  const end = {};
  for (const x of st.sides.A.units) end[M.ids[x.i]] = x.alive ? roundHp(Math.min(1, x.hp / x.maxHp)) : 0;
  if (!win) {
    const wiped = !run.ids.some((id) => end[id] > 0);
    if (wiped && M.n === firstRoom(M.f)) { delete a.runs[M.run]; return { reset: true, room: firstRoom(M.f) }; }
    // вход в зал не запомнен (забег шёл до 11.12.2026) — Харизма, с которой начался этот бой
    const back = run.inRoom === M.n && run.hpIn ? run.hpIn : run.hp;
    run.hp = Object.fromEntries(run.ids.map((id) => [id, back[id] ?? 1]));
    run.tries = (run.tries || 0) + 1;
    return { again: true, ...(wiped ? { wiped: true } : {}), ...runView(run) };
  }
  if (M.n >= lastRoom(M.f)) { delete a.runs[M.run]; return { done: true }; }
  const rest = ABYSS.run?.rest || 0;
  for (const id of run.ids) run.hp[id] = end[id] > 0 ? roundHp(Math.min(1, end[id] + rest)) : 0;
  run.room = M.n + 1;
  run.tries = 0;
  run.offer = makeOffer(run);
  return { next: true, rest, ...runView(run) };
}

// Кокблок для листа и боя: что делает (у отряда — свой текст, у Чар на IV этаже — на 2 хода, {0} — число или верс)
export function cbInfo(k, part, fl) {
  const c = ABYSS.cb[k];
  let text = part.kind === 'squad' && c.textSquad ? c.textSquad : k === 'thrall' && (fl.thrall || 1) > 1 ? c.text2 : c.text;
  let short = c.short;
  if (k === 'theft') text = text.replace('{0}', String(fl.theft || 2));
  if (k === 'bond') {
    if (part.kind === 'boss' && part.cb.includes('guards') && c.textGuards) text = c.textGuards;
    const pct = String(Math.round(bondCut(fl) * 100));
    text = text.replace('{0}', VERSE[part.bond || part.verse]?.name || '').replace('{1}', pct);
    short = short.replace('{0}', pct);
  }
  // расписание — клиенту для отсчёта «через N ходов» в бою (at, every — ходы главаря; turns, rage — у Стражей, ходы игрока);
  // cut — у «Уз» насколько слабее бьют чужие версы на этом этаже (метка на портретах команды)
  const when = Object.fromEntries(['at', 'every', 'turns', 'rage', 'cut'].filter((x) => c[x] !== undefined).map((x) => [x, c[x]]));
  if (k === 'bond') when.cut = bondCut(fl);
  return { k, name: c.name, short, text, ...when };
}

function partView(part, fl) {
  const base = { kind: part.kind, name: part.name, verse: part.verse, verseName: VERSE[part.verse]?.name || part.verse,
    power: part.power, cb: part.cb.map((k) => cbInfo(k, part, fl)), bond: part.bond || null };
  if (part.kind === 'boss') {
    const q = BOSSES.find((b) => b.id === part.boss);
    return { ...base, boss: { id: q.id, name: q.name, rarity: q.rarity, role: q.role, style: q.style, level: fl.boss.level,
      stars: fl.boss.stars, move: q.move, tip: q.tip }, guards: part.team.filter((t) => t.id !== part.boss).map(({ id, level, stars }) => ({ id, level, stars })) };
  }
  return { ...base, cards: part.team.map(({ id, level, stars }) => ({ id, level, stars })), captain: part.captain };
}

// Коротко для ответа me (плитка на арене): ничего не меняет у игрока
export function abyssBrief(u, now = Date.now()) {
  const a = u.abyss?.wk === weekKey(now) ? u.abyss : null;
  // ближайший бой: зал идущего забега (самого раннего), иначе первый зал этажа, где звёзд не хватает (забег — с него)
  let next = null;
  const runs = Object.values(a?.runs || {});
  if (runs.length) {
    const n = Math.min(...runs.map((r) => r.room));
    next = { n, f: Math.floor((n - 1) / 3), stars: bits(a.stars[n] || 0) };
  } else for (let n = 1; n <= ROOMS; n++) {
    const m = a?.stars?.[n] || 0;
    if (bits(m) >= 3) continue;
    const f = Math.floor((n - 1) / 3), k = firstRoom(f);
    if (roomOpen(a, k)) next = { n: k, f, stars: bits(a?.stars?.[k] || 0) };
    break;
  }
  return { on: !!ABYSS.on, open: unlocked(u), island: ABYSS.island, stars: totalOf(a), max: MAX_STARS, endsAt: weekStart(now) + WEEK_MS, next };
}

// Лист (разбор 04.12.2026, пункты 10 и 12): прошлая неделя игрока — звёзды и место той недели («Лидеры» → «Бездна» хранят
// нынешнюю и прошлую неделю, lbPrune в social.js) — и друзья, у которых на этой неделе есть звёзды (до FRIENDS_MAX, сначала
// у кого больше; кто набрал раньше — выше, как в «Лидерах»)
const FRIENDS_MAX = 12;
function prevWeek(db, uid, now) {
  const wk = weekKey(now - WEEK_MS);
  const mine = db.prepare('SELECT stars, at FROM lb_abyss WHERE week = ? AND user_id = ?').get(wk, uid);
  if (!mine) return null;
  const place = db.prepare('SELECT COUNT(*) AS n FROM lb_abyss WHERE week = ? AND (stars > ? OR (stars = ? AND at < ?))')
    .get(wk, mine.stars, mine.stars, mine.at).n + 1;
  return { stars: mine.stars, place };
}
function friendsIn(db, uid, wk) {
  return db.prepare(`SELECT l.user_id AS id, l.stars FROM friends f JOIN lb_abyss l ON l.week = ? AND l.user_id = f.b
    WHERE f.a = ? ORDER BY l.stars DESC, l.at LIMIT ?`).all(wk, uid, FRIENDS_MAX).map((r) => {
    const p = loadUser(db, r.id);
    if (!p) return null;
    const { id, nick, avatar, photo, avatarAlt } = brief(p);
    return { id, nick, avatar, photo, avatarAlt, stars: r.stars };
  }).filter(Boolean);
}

// Напоминания бота о Бездне (разбор 04.12.2026, пункт 11; server/notify.js dueReminder — плановые, днём по Москве, одно в сутки,
// выключаются в настройках). В первый день недели Бездны (пятница; до 05.12.2026 неделя шла с понедельника) — «обновилась» тем,
// кто брал звёзды на прошлой неделе и на этой ещё не заходил; в последний (четверг) с ABYSS.remind.endHour — «до смены N ч, не
// взято N звёзд» тем, кто заходил на этой неделе и взял не все. Каждое — раз в неделю (u.notify.abNew, abEnd — неделя).
// 'wait' — последний день до вечера, а вечером напоминание будет: сундук дня днём не занимает его место
const mskDate = (now) => new Date(now + 3 * 3600e3);
const mskDay = (t) => Math.floor((t + 3 * 3600e3) / 86400e3);
export function abyssReminder(u, now = Date.now()) {
  if (!ABYSS.on || !unlocked(u)) return null;
  const n = u.notify || {}, a = u.abyss, wk = weekKey(now);
  const day = mskDay(now) - mskDay(weekStart(now)); // день недели Бездны: 0 — первый (пятница), 6 — последний (четверг)
  if (day === 0) return n.abNew !== wk && a?.wk === weekKey(now - WEEK_MS) && totalOf(a) > 0 ? { kind: 'abyssNew' } : null;
  if (day !== 6 || n.abEnd === wk || a?.wk !== wk) return null;
  const left = MAX_STARS - totalOf(a);
  if (left <= 0) return null;
  if (mskDate(now).getUTCHours() < ABYSS.remind.endHour) return 'wait';
  return { kind: 'abyssEnd', hours: Math.max(1, Math.ceil((weekStart(now) + WEEK_MS - now) / 3600e3)), left };
}

export function abyssView(db, u, now = Date.now()) {
  const W = abyssWeek(db, now), a = ensure(u, now);
  return {
    on: !!ABYSS.on, open: unlocked(u), island: ABYSS.island, wk: W.wk, endsAt: W.end,
    moon: W.moon ? { verse: W.moon, name: VERSE[W.moon]?.name || W.moon, bonus: ABYSS.moon } : null,
    stars: totalOf(a), max: MAX_STARS, best: u.stats?.abyssBest || 0, safe: ABYSS.safe,
    // правила забега — окну «Как устроена Бездна»: «Передышка», лечение, потолок щита; gifts — все Дары Бездны (id, название,
    // что даёт; null — даров нет): по ним просмотр итога ?scene=abyss-result&k=run показывает выбор дара
    run: { rest: ABYSS.run?.rest || 0, heal: ABYSS.run?.heal || 1, shieldCap: ABYSS.run?.shieldCap || 0,
      gifts: ABYSS.run?.gifts ? Object.keys(ABYSS.run.gifts).map(giftInfo) : null },
    prev: prevWeek(db, u.id, now), friends: friendsIn(db, u.id, W.wk),
    floors: ABYSS.floors.map((fl, f) => ({
      f, name: ROMAN[f], seal: W.seals[f], fast: fl.fast, safe: safeOf(fl), cb: fl.cb, stars: floorStars(a, f), perStar: fl.perStar,
      chest: { need: 9, reward: fl.chest, got: a.chests.includes(f) },
      // забег этажа (у IV — по половинам): закреплённая команда, Харизма, зал, дары
      runs: Array.from({ length: fl.halves || 1 }, (_, h) => runView(a.runs[runKey(f, h)])),
      // дар перед 1-м залом — у половины без забега (firstOffer); забег идёт или даров нет — null
      first: Array.from({ length: fl.halves || 1 }, (_, h) => (a.runs[runKey(f, h)] ? null : firstOffer(u.id, W.wk, runKey(f, h))?.map(giftInfo) || null)),
      rooms: W.rooms.filter((r) => r.f === f).map((r) => ({
        // открыт: звезда в прошлом зале или забег этажа уже дошёл сюда (у половин IV этажа забеги свои)
        n: r.n, open: roomOpen(a, r.n) || r.parts.some((_, h) => (a.runs[runKey(f, h)]?.room || 0) >= r.n), stars: a.stars[r.n] || 0,
        halves: r.parts.length > 1 ? [0, 1].map((h) => a.halves[r.n]?.[h] || null) : null,
        slot: r.parts.map((_, h) => a.slotFor?.[`${r.n}.${h}`] ?? null),
        parts: r.parts.map((p, h) => partView(p, floorOf(f, h))),
      })),
    })),
  };
}

// Команда игрока на зал: из слота (body.slot), из запроса (body.ids) или основная. Печати «Только …» и «Без Mythic» —
// ограничивают команду. Слот запоминается под зал и половину до конца недели.
function abyssTeam(u, seal, body, key) {
  let ids, captain;
  const slot = body.slot === undefined || body.slot === null ? null : Math.floor(Number(body.slot));
  if (slot !== null) {
    const s = ensureSlots(u)[slot];
    if (!s) fail('Этот слот команды пуст');
    ({ ids, captain } = s);
  } else if (Array.isArray(body.ids)) ({ ids, captain } = body);
  else ({ ids, captain } = u.team);
  if (!Array.isArray(ids) || ids.length !== 5 || new Set(ids).size !== 5 || ids.some((id) => typeof id !== 'string')) fail('В команде должно быть 5 разных тянок');
  for (const id of ids) if (!CARD[id] || !u.cards[id]?.u) fail('Эта тянка ещё не открыта');
  if (!sealOk(seal, ids)) fail(`Печать «${seal.text}»: возьми команду под неё`);
  if (!ids.includes(captain)) captain = ids[0];
  if (slot !== null) u.abyss.slotFor = { ...(u.abyss.slotFor || {}), [key]: slot };
  return { ids: [...ids], units: ids.map((id) => unitOf(u, id)), captain };
}

export function startAbyss(db, u, body = {}, now = Date.now()) {
  if (!ABYSS.on) fail('Бездна закрыта');
  if (loadBattle(db, u.id)) fail('Сначала закончи текущий бой');
  if (!unlocked(u)) fail(`Бездна откроется на острове «${ISLANDS[ABYSS.island]?.name || ''}»`);
  const W = abyssWeek(db, now), a = ensure(u, now);
  const n = Math.floor(Number(body.room));
  if (!(n >= 1 && n <= ROOMS)) fail('Нет такого зала');
  const R = W.rooms[n - 1];
  const h = R.parts.length > 1 ? Math.floor(Number(body.half)) : 0;
  if (!(h >= 0 && h < R.parts.length)) fail('Выбери половину зала');
  const part = R.parts[h], fl = floorOf(R.f, h), seal = W.seals[R.f];
  // забег этажа: идёт — только его зал и его команда; нет — начинается с первого зала этажа
  const key = runKey(R.f, h);
  let run = a.runs[key] || null;
  if (run) {
    if (run.offer) fail('Сначала выбери Дар Бездны');
    if (n < run.room) fail('Этот зал забег уже прошёл: чтобы сыграть его снова, начни этаж заново');
    if (n > run.room) fail(`Забег этажа сейчас в зале ${((run.room - 1) % 3) + 1}`);
  } else {
    if (!roomOpen(a, n)) fail('Этот зал ещё закрыт: сначала возьми звезду в предыдущем');
    if (n !== firstRoom(R.f)) fail('Забег по этажу начинается с его первого зала');
  }
  // дар перед 1-м залом: только из своих (firstOffer); без gift (клиент до 06.12.2026) — забег без него
  let first = null;
  if (!run && body.gift !== undefined && body.gift !== null && body.gift !== '') {
    first = String(body.gift);
    if (!(firstOffer(u.id, W.wk, key) || []).includes(first)) fail('Такого дара нет');
  }
  const mine = run ? runTeam(u, run) : abyssTeam(u, seal, body, `${n}.${h}`);
  // IV этаж: у каждой половины свой забег — тянки из забега другой половины сюда не берутся
  if (R.parts.length > 1) {
    const oth = a.runs[runKey(R.f, 1 - h)];
    if (oth && oth.ids.some((id) => mine.ids.includes(id))) fail('Эти тянки уже в забеге другой половины этажа');
  }
  if (!run) {
    run = a.runs[key] = { ids: mine.ids, captain: mine.captain, hp: Object.fromEntries(mine.ids.map((id) => [id, 1])), room: n, gifts: first ? [first] : [], offer: null, tries: 0 };
  }
  // Харизма при входе в зал — к ней зал откатывается после поражения (runAfter); первый бой зала, уже после «Передышки» и даров
  if (run.inRoom !== run.room) { run.hpIn = { ...run.hp }; run.inRoom = run.room; }
  const carry = run.ids.map((id) => run.hp[id] ?? 1);
  const state = createBattle({
    a: { name: u.nick, team: mine.units, captain: mine.captain },
    b: { name: part.name, team: part.team, captain: part.captain },
    seed: crypto.randomInt(2 ** 31),
    theme: null,
    ...(part.trial ? { trial: part.trial } : {}),
    cells: cellsOf(u), // ячейки способностей игрока — по его острову
    cellsB: fl.cells, // у отряда — по этажу; у злодея и стражей способностей нет (trial)
    abyss: { cb: part.cb, seal, bond: part.bond || null, cut: bondCut(fl), moon: W.moon, theft: fl.theft, thrall: fl.thrall,
      guardHp: fl.guards?.hp, carry, gifts: run.gifts },
  });
  const q = part.boss ? BOSSES.find((x) => x.id === part.boss) : null;
  const b = { id: crypto.randomUUID(), state,
    meta: { userId: u.id, createdAt: now, turnStartedAt: now, skills: 0,
      // всё, что нужно листу итога и полосе приёмов в бою (клиент); run — ключ забега, last — последний зал этажа
      abyss: { wk: W.wk, n, h, f: R.f, parts: R.parts.length, kind: part.kind, ids: mine.ids, name: part.name, verse: part.verse,
        boss: q ? q.id : null, move: q ? q.move : null, tip: q ? q.tip : null, seal, cb: part.cb.map((k) => cbInfo(k, part, fl)),
        bond: part.bond || null, moon: W.moon, fast: fl.fast, safe: safeOf(fl), run: key, last: n === lastRoom(R.f),
        gifts: run.gifts.map(giftInfo).filter(Boolean) },
      opp: { kind: q ? 'queen' : 'abyss', id: null, name: part.name, trophies: 0, title: null, power: part.power, myPower: teamPower(mine.units) } } };
  const before = publicState(structuredClone(state));
  if (state.active === 'B') aiTurn(state, 'B');
  const events = state.events.splice(0);
  // забег: команда с потерями может пасть уже в первый ход соперниц — тогда итог сразу, как у любого боя (повтор зала или
  // забег сначала); без этого бой оставался законченным без итога, а забег — в том же зале с той же Харизмой
  let result = null;
  if (state.status === 'done') b.meta.result = result = finishBattle(db, u, b, now);
  storeBattle(db, b, now);
  return view(b, events, result, before);
}

// Дар Бездны после выигранного зала забега: один из предложенных (body: f, h — этаж и половина, gift — какой)
export function pickGift(db, u, body = {}, now = Date.now()) {
  const a = ensure(u, now);
  const { run } = runOf(a, body);
  if (!run?.offer) fail('Дар уже выбран');
  const id = String(body.gift || '');
  const g = ABYSS.run?.gifts?.[id];
  if (!g || !run.offer.includes(id)) fail('Такого дара нет');
  if (g.heal) for (const x of run.ids) if (run.hp[x] > 0) run.hp[x] = roundHp(Math.min(1, run.hp[x] + g.heal));
  if (g.revive) {
    const down = run.ids.filter((x) => !(run.hp[x] > 0) && u.cards[x]?.u);
    const pw = (x) => teamPower([unitOf(u, x)]);
    if (down.length) run.hp[down.reduce((p, x) => (pw(x) > pw(p) ? x : p))] = g.revive;
  }
  if (!g.now) run.gifts.push(id);
  run.offer = null;
  return abyssView(db, u, now);
}
// «Начать этаж заново»: забег этажа (половины) — прочь, следующий бой — с первого зала любой командой. Звёзды остаются
export function resetRun(db, u, body = {}, now = Date.now()) {
  if (loadBattle(db, u.id)) fail('Сначала закончи текущий бой');
  const a = ensure(u, now);
  const { key } = runOf(a, body);
  delete a.runs[key];
  return abyssView(db, u, now);
}

// Итог боя Бездны (зовёт finishBattle в arena.js). Задания — как в Испытаниях; награда — за новые звёзды. Опыт и очки
// пропуска — только за первую победу в зале за неделю, на IV этаже — в каждой половине (13.12.2026, хозяин игры: «можно один
// раз за победу в бездне давать награду с каждого этапа на каждом этаже?»): до этого их давал каждый бой без предела, и этаж I
// гоняли по кругу — у одного игрока 1 757 боёв за день и уровень 30 → 56. Повторная победа и поражение их не дают
// (res.abyss.again — победа в зале, за который награда этой недели уже была).
export function finishAbyss(u, b, now = Date.now()) {
  const st = b.state, M = b.meta.abyss, win = st.winner === 'A';
  const fl = ABYSS.floors[M.f];
  const res = { win, reason: st.reason, abyss: { n: M.n, h: M.h, f: M.f, kind: M.kind, parts: M.parts || 1 }, trophies: u.trophies, trophiesDelta: 0,
    iskry: 0, essence: 0, xp: 0, pass: 0, chest: null, newIsland: null };
  u.stats.abyss = (u.stats.abyss || 0) + 1;
  u.stats.skills += b.meta.skills;
  // сдался — без заданий (как на арене и в Испытаниях)
  if (st.reason === 'surrender' && !win) {
    res.noReward = true;
  } else {
    bumpTask(u, 'battles', 1);
    bumpTask(u, 'skills', b.meta.skills);
    // опыт и очки пропуска — первая победа в зале (половине) недели боя; бой, начатый на прошлой неделе, — по записи той
    // недели, пока она не сменилась новой (сменилась — проверить нечем, без них)
    if (win) {
      const a = M.wk === weekKey(now) ? ensure(u, now) : u.abyss?.wk === M.wk ? u.abyss : null;
      const paid = a && paidOf(a), key = paidKey(M);
      if (paid && !paid.includes(key)) {
        paid.push(key);
        res.xp = XP.battle + XP.win;
        addXp(u, res.xp);
        res.pass = SEASON.pass.points.battle + SEASON.pass.points.win;
        addPassPoints(u, res.pass);
      } else if (paid) res.abyss.again = true;
    }
  }
  // забег по этажу: Харизма и павшие — в следующий зал или в повтор этого (бой прошлой недели — нет: забеги той недели закрыты)
  if (M.run && M.wk === weekKey(now)) {
    const r = runAfter(ensure(u, now), M, st, win);
    if (r) res.abyss.run = r;
  }
  if (!win) return res;
  u.stats.abyssWins = (u.stats.abyssWins || 0) + 1;
  // звёзды этого боя: победа; не дольше fast своих ходов (st.abyss.a — законченные ходы игрока, плюс тот, в котором победил);
  // в этом бою пало не больше safe тянок этажа (павшие в прошлых залах забега — gone — не в счёт)
  const turns = (st.abyss?.a || 0) + (st.active === 'A' ? 1 : 0);
  const fallen = st.sides.A.units.filter((x) => !x.alive && !x.gone).length;
  const mask = 1 | (turns <= fl.fast ? 2 : 0) | (fallen <= safeOf(fl) ? 4 : 0);
  Object.assign(res.abyss, { mask, turns, fallen });
  // «Гроза злодеев» — первая победа над злодеем последнего этажа (неделя не важна)
  const titles = [];
  if (M.kind === 'boss' && M.f === ABYSS.floors.length - 1) {
    u.stats.abyssQueen = (u.stats.abyssQueen || 0) + 1;
    if (!u.profile.titles.includes(ABYSS.bossTitle)) { addTitle(u, ABYSS.bossTitle); titles.push(TITLES[ABYSS.bossTitle]); }
  }
  // бой начат на прошлой неделе — звёзды той недели уже закрыты
  if (M.wk !== weekKey(now)) {
    res.abyss.stale = true;
  } else {
    const a = ensure(u, now);
    const was = totalOf(a), old = a.stars[M.n] || 0;
    let room = mask;
    if (M.parts > 1) {
      const hs = (a.halves[M.n] ||= [null, null]);
      const oth = hs[1 - M.h], cur = hs[M.h];
      if (oth?.ids && oth.ids.some((id) => M.ids.includes(id))) { hs[1 - M.h] = null; res.abyss.reset = 1 - M.h; }
      // та же команда — копит звёзды; другая — заменяет, если не хуже
      if (!cur || sameTeam(cur.ids, M.ids)) hs[M.h] = { m: (cur?.m || 0) | mask, ids: M.ids };
      else if (bits(mask) >= bits(cur.m)) hs[M.h] = { m: mask, ids: M.ids };
      room = hs[0] && hs[1] ? hs[0].m & hs[1].m : 0;
      res.abyss.halves = hs.map((x) => (x ? x.m : 0));
    }
    const fresh = room & ~old;
    a.stars[M.n] = old | room;
    const k = bits(fresh);
    if (k) {
      grant(u, { essence: fl.perStar.essence * k, iskry: fl.perStar.iskry * k }, `abyss-${M.n}`);
      res.essence = fl.perStar.essence * k;
      res.iskry = fl.perStar.iskry * k;
    }
    // сундук этажа — за все 9 звёзд этажа, раз в неделю (res.chest — сундук арены, сюда не кладём)
    if (floorStars(a, M.f) >= 9 && !a.chests.includes(M.f)) {
      a.chests.push(M.f);
      res.abyss.chest = { f: M.f, got: grant(u, fl.chest, `abyss-chest-${M.f + 1}`) };
    }
    const total = totalOf(a);
    Object.assign(res.abyss, { fresh, room: a.stars[M.n], was, total, max: MAX_STARS });
    if (total > (u.stats.abyssBest || 0)) u.stats.abyssBest = total;
    // неделя со всеми звёздами — в счёт ступеней «Покорившая Бездну II…» (ABYSS.tiers): один раз, в бою, после которого их стало
    // 36 (звёзды недели только прибавляются — переход бывает раз за неделю)
    if (was < MAX_STARS && total >= MAX_STARS) u.stats.abyssClears = clearsOf(u) + 1;
    if (total >= MAX_STARS && !u.profile.titles.includes(ABYSS.title)) { addTitle(u, ABYSS.title); titles.push(TITLES[ABYSS.title]); }
    for (const [k, n] of ABYSS.tiers || []) if (clearsOf(u) >= n && !u.profile.titles.includes(k)) { addTitle(u, k); titles.push(TITLES[k]); }
  }
  if (titles.length) { res.title = titles[0]; res.titles = titles; }
  return res;
}

// Статистика Бездны по живым боям (админка): победы и три звезды по залам, по виду соперницы и по силе команды к ориентиру,
// по кокблокам — чтобы подкручивать залы по настоящим боям, а не только по симуляции (npm run sim:abyss)
export function abyssStats(db, since) {
  const rows = db.prepare(`SELECT json_extract(state, '$.winner') AS winner, json_extract(meta, '$.abyss.n') AS n,
      json_extract(meta, '$.abyss.kind') AS kind, json_extract(meta, '$.abyss.cb') AS cb, json_extract(meta, '$.opp.myPower') AS my,
      json_extract(meta, '$.opp.power') AS need, json_extract(meta, '$.userId') AS uid, json_extract(meta, '$.result.abyss.mask') AS mask
    FROM battles WHERE status = 'done' AND created_at >= ? AND json_extract(meta, '$.abyss') IS NOT NULL`).all(since);
  const cell = () => ({ n: 0, win: 0, three: 0 });
  const add = (c, w, m) => { c.n += 1; if (w) c.win += 1; if (bits(m || 0) === 3) c.three += 1; };
  const out = { n: 0, win: 0, players: new Set(), rooms: {}, kinds: {}, ratio: {}, cb: {} };
  const BUCKETS = [[0, 0.8, '<0,8'], [0.8, 1, '0,8–1'], [1, 1.2, '1–1,2'], [1.2, 1.5, '1,2–1,5'], [1.5, Infinity, '1,5+']];
  for (const r of rows) {
    const w = r.winner === 'A';
    out.n += 1; if (w) out.win += 1;
    out.players.add(r.uid);
    add((out.rooms[r.n] ||= cell()), w, r.mask);
    add((out.kinds[r.kind] ||= cell()), w, r.mask);
    const k = r.need ? r.my / r.need : 0;
    const bk = BUCKETS.find(([lo, hi]) => k >= lo && k < hi);
    if (bk) add((out.ratio[bk[2]] ||= cell()), w, r.mask);
    let list = [];
    try { list = JSON.parse(r.cb || '[]'); } catch { /* старая запись */ }
    for (const c of list) add((out.cb[c.k] ||= cell()), w, r.mask);
  }
  return { ...out, players: out.players.size, buckets: BUCKETS.map((b) => b[2]) };
}
