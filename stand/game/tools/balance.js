// Разбор баланса по настоящим числам и формулам сервера: экономика искр по типам игроков, цены целей,
// крутки (гаранты, сколько круток на нужную тянку), осколки, эссенция, сила карт и бои движком игры (ИИ против ИИ).
// node tools/balance.js [боёв на сценарий=800] [файл.json — сохранить цифры для отчёта]
// Ничего не меняет: только считает. Допущения о том, как играют типы игроков, — в ARCH ниже.

import fs from 'node:fs';
import {
  RARITY, RARITIES, STAR_LEVEL_CAP, TRANSFORM, transformEssence, redStarEssence, DISTILL, levelCost,
  ROLES, SKILLS, AURAS, BATTLE, THEMES, GACHA, ISLANDS, REWARDS, SHOP, STARS_PACKS, DAILY_BOX, FRIENDS,
  FORGE, SEASON, passReward, TRIALS, SUB, BRAG, TUTORIAL, REFERRAL, XP, levelReward,
} from '../server/config.js';
import { POOL_ALL, CARD, VERSE_IDS, beauty, stats } from '../server/cards.js';
import { rollRarity, bumpPity } from '../server/game/gacha.js';
import { createBattle, rand } from '../server/game/battle.js';
import { aiTurn } from '../server/game/ai.js';
import { teamPower } from '../server/game/user.js';

const N = Number(process.argv[2] || 800);
const OUT = process.argv[3] || null;
const J = {}; // всё посчитанное — в JSON для отчёта
const fmt = (n) => (Math.abs(n) >= 1000 ? Math.round(n).toLocaleString('ru-RU') : Number.isInteger(n) ? String(n) : n.toFixed(1));
const pct = (x) => `${Math.round(x * 100)}%`;
const line = (s = '') => console.log(s);
const head = (s) => { line(); line(`== ${s} ==`); };
const sum = (a) => a.reduce((x, y) => x + y, 0);

// ---------------------------------------------------------------- 1. Цены прогресса по редкостям
head('Цены прогресса по редкостям');
const levelSum = (r, from, to) => { let s = 0; for (let L = from; L < to; L++) s += levelCost(L, r); return s; };
const prog = {};
for (const r of RARITIES) {
  const R = RARITY[r];
  const goldStars = sum(R.stars), redStars = sum(R.stars); // красно-чёрные 2–5 — столько же осколков, сколько золотые 2–5
  prog[r] = {
    unlock: R.unlock, to5: R.unlock + goldStars, to10: R.unlock + goldStars + redStars,
    lv20: levelSum(r, 1, 20), lv50: levelSum(r, 1, 50), lv50to100: levelSum(r, 50, 100),
    transformIskry: TRANSFORM.iskry[r], essence: transformEssence(r) + sum([2, 3, 4, 5].map((k) => redStarEssence(r, k))),
    essTransform: transformEssence(r), sell: R.sell, buy: R.buy,
  };
  const p = prog[r];
  line(`${R.label.padEnd(10)} осколков: открыть ${p.unlock}, до 5★ ${p.to5}, до 10★ ${p.to10} · искр: до 20 ур. ${fmt(p.lv20)}, до 50 ур. ${fmt(p.lv50)}, ` +
    `50→100 ${fmt(p.lv50to100)} + Преображение ${fmt(p.transformIskry)} · эссенции: Преображение ${p.essTransform}, весь путь ${p.essence} · ` +
    `осколок: продать ${R.sell}, купить ${R.buy}`);
}
J.prog = prog;

// ---------------------------------------------------------------- 2. Приход по типам игроков (в среднем в день)
// Ожидание сундука дня
const boxW = sum(DAILY_BOX.map((x) => x.w));
const BOX = { iskry: sum(DAILY_BOX.map((x) => (x.iskry || 0) * x.w)) / boxW, std: sum(DAILY_BOX.map((x) => (x.ticketsStd || 0) * x.w)) / boxW,
  verse: sum(DAILY_BOX.map((x) => (x.ticketsVerse || 0) * x.w)) / boxW };
const LOGIN = { iskry: sum(REWARDS.login.map((x) => x.iskry || 0)) / 7, std: sum(REWARDS.login.map((x) => x.ticketsStd || 0)) / 7, epic: 1 / 7, legendary: 1 / 7 };
// Пропуск: что даёт бесплатная и премиум-дорожка за сезон
function passTrack(premium, tiers) {
  const t = { iskry: 0, std: 0, verse: 0, essence: 0, legendary: 0, mythic: 0 };
  for (let k = 1; k <= tiers; k++) {
    const r = passReward(k, premium);
    t.iskry += r.iskry || 0; t.std += r.ticketsStd || 0; t.verse += r.ticketsVerse || 0; t.essence += r.essence || 0;
    if (r.pick) t[r.pick.rarity] += r.pick.full ? RARITY[r.pick.rarity].unlock : r.pick.count || 1; // карта целиком = осколки на открытие
  }
  return t;
}
const PASS_FREE = passTrack(false, SEASON.pass.tiers), PASS_PREM = passTrack(true, SEASON.pass.tiers);
J.pass = { free: PASS_FREE, prem: PASS_PREM };

// Типы игроков: сколько заходов и боёв, доля побед, сколько друзей дарят, ступень Испытаний, остров.
const ARCH = {
  casual: { label: 'Залётный', visits: 1, battles: 5, winRate: 0.5, tasks: 3, brag: 0, gifts: 0, trialStep: 0, island: 1, sub: false, prem: false },
  regular: { label: 'Обычный', visits: 2, battles: 14, winRate: 0.5, tasks: 4, brag: 1, gifts: 3, trialStep: 2, island: 3, sub: false, prem: false },
  active: { label: 'Активный', visits: 3, battles: 30, winRate: 0.5, tasks: 4, brag: 1, gifts: 10, trialStep: 4, island: 5, sub: false, prem: false },
  payer: { label: 'Платящий', visits: 3, battles: 30, winRate: 0.55, tasks: 4, brag: 1, gifts: 10, trialStep: 5, island: 6, sub: true, prem: true },
};
// Искры за уровни аккаунта в среднем за день: игрок с 1-го уровня days дней копит xpPerDay опыта (на уровень — perLevel × уровень),
// за каждый взятый уровень — levelReward. С 26.11.2026 в награде есть постоянная часть (iskryBase), и искр за очко опыта на первых
// уровнях больше, чем на дальних, — поэтому считаем по самим уровням, а не долей опыта, как до этого (было 0,4 искры за очко).
function levelIskryPerDay(xpPerDay, days) {
  let level = 1, xp = 0, iskry = 0;
  for (let d = 0; d < days; d++) {
    xp += xpPerDay;
    while (xp >= XP.perLevel * level) { xp -= XP.perLevel * level; level += 1; iskry += levelReward(level)?.iskry || 0; }
  }
  return iskry / days;
}
function income(a) {
  const isl = ISLANDS[a.island];
  const winsCap = REWARDS.winsPerDay + (a.sub ? SUB.extraWins : 0);
  const wins = Math.min(winsCap, a.battles * a.winRate), losses = Math.min(REWARDS.lossesPerDay, a.battles * (1 - a.winRate));
  const chests = Math.min(REWARDS.chestsPerDay, Math.floor(wins / REWARDS.chestEvery));
  const step = a.trialStep ? TRIALS.steps[a.trialStep - 1] : null;
  const boxes = a.sub ? SUB.boxes : 1;
  const passPts = SEASON.pass.points.login + a.tasks * SEASON.pass.points.task + a.battles * SEASON.pass.points.battle + a.battles * a.winRate * SEASON.pass.points.win;
  const tiers = Math.min(SEASON.pass.tiers, Math.floor((passPts * SEASON.days) / SEASON.pass.perTier));
  const free = passTrack(false, tiers), prem = a.prem ? passTrack(true, tiers) : { iskry: 0, std: 0, verse: 0, essence: 0, legendary: 0, mythic: 0 };
  const season = SEASON.rewards[a.island];
  const it = {
    'бои (победы)': wins * Math.round(REWARDS.win * (1 + isl.bonus)), 'бои (поражения)': losses * REWARDS.loss,
    'сундуки за победы': chests * REWARDS.chest.iskry, 'задания': a.tasks * REWARDS.tasks[0].reward + (a.tasks === REWARDS.tasks.length ? REWARDS.tasksAllBonus : 0),
    'вход (неделя)': LOGIN.iskry, 'сундук дня': BOX.iskry * boxes, 'похвастаться': a.brag * BRAG.iskry, 'подарки друзей': Math.min(FRIENDS.giftsPerDay, a.gifts) * FRIENDS.giftIskry,
    'Испытания': step ? TRIALS.energy * step.iskry : 0, 'пропуск': (free.iskry + prem.iskry) / SEASON.days, 'награда сезона': (season.iskry || 0) / SEASON.days,
    '«Блеск»': a.sub ? SUB.dailyIskry : 0,
    // награда за уровень (levelReward в config.js) — в среднем за день первого сезона с 1-го уровня; крутки на 5-х и сундуки
    // на 10-х уровнях — редкие, сюда не входят
    'уровни': levelIskryPerDay(a.battles * XP.battle + a.battles * a.winRate * XP.win, SEASON.days),
  };
  const iskry = sum(Object.values(it));
  const pulls = { std: Math.min(3, a.visits) + LOGIN.std + BOX.std * boxes + (a.sub ? SUB.dailyStd : 0) + (free.std + prem.std) / SEASON.days,
    verse: BOX.verse * boxes + (free.verse + prem.verse) / SEASON.days + (season.ticketsVerse || 0) / SEASON.days };
  // осколки в день: сундуки (2 осколка стандартного пака без гаранта), бесплатный слот лавки, Испытания, выборы наград
  const shards = { chestPulls: chests * REWARDS.chest.shards, shopFree: 1,
    trial: step ? TRIALS.energy : 0, trialRarity: step ? step.shard : null,
    picks: { epic: LOGIN.epic + ((season.pick?.rarity === 'epic' ? season.pick.count : 0) / SEASON.days),
      legendary: LOGIN.legendary + (free.legendary + prem.legendary) / SEASON.days + ((season.pick?.rarity === 'legendary' ? season.pick.count : 0) / SEASON.days),
      mythic: (free.mythic + prem.mythic) / SEASON.days + ((season.pick?.rarity === 'mythic' ? season.pick.count : 0) / SEASON.days) } };
  const essenceWeek = (step ? TRIALS.energy * step.essence * 7 : 0) + ((free.essence + prem.essence) / SEASON.days) * 7;
  return { it, iskry, pulls, shards, essenceWeek, passPts, tiers, wins, chests };
}
head('Приход в день по типам игроков (средний день сезона, без разовых наград)');
J.income = {};
for (const [k, a] of Object.entries(ARCH)) {
  const r = income(a);
  J.income[k] = { label: a.label, ...r, assume: a };
  line(`${a.label}: ${fmt(r.iskry)} искр/день · круток: стандарт ${r.pulls.std.toFixed(2)}, баннер ${r.pulls.verse.toFixed(2)} · ` +
    `эссенции в неделю ${fmt(r.essenceWeek)} (без лавки и распыления) · очков пропуска ${fmt(r.passPts)}/день → уровней за сезон ${r.tiers}`);
  line('   ' + Object.entries(r.it).filter(([, v]) => v).map(([n, v]) => `${n} ${fmt(v)}`).join(' · '));
}
// разовые награды за первые недели
const ONCE = { tutorial: TUTORIAL.gift.iskry + TUTORIAL.reward.iskry, tutorialVerse: TUTORIAL.reward.ticketsVerse, starterStd: REWARDS.starterTicketsStd,
  islands: ISLANDS.map((x) => x.firstReward || null), newbie: REWARDS.newbie };
J.once = ONCE;
line(`Разово: обучение ${ONCE.tutorial} искр + ${ONCE.tutorialVerse} круток баннера, старт ${ONCE.starterStd} круток стандарта; ` +
  `острова: ${ISLANDS.map((x, i) => (x.firstReward ? `${i}: ${JSON.stringify(x.firstReward)}` : '')).filter(Boolean).join(', ')}`);

// Платежи: искр за звезду Telegram
head('Наборы за Stars');
J.packs = STARS_PACKS.map((p) => ({ ...p, perStar: p.iskry ? p.iskry / p.stars : 0 }));
for (const p of J.packs) if (p.iskry) line(`${p.id.padEnd(8)} ${p.stars} Stars → ${fmt(p.iskry)} искр (${p.perStar.toFixed(1)} за звезду${p.once ? ', разово' : ', первая покупка ×2'})`);
const subValue = SUB.days * (SUB.dailyIskry + SUB.dailyStd * GACHA.cost1 + BOX.iskry + BOX.std * GACHA.cost1 + BOX.verse * GACHA.cost1 + SUB.extraWins * REWARDS.win);
line(`«Блеск» 300 Stars на 30 дней ≈ ${fmt(subValue)} искр в пересчёте (${(subValue / 300).toFixed(1)} за звезду), если брать всё каждый день`);
const premValue = PASS_PREM.iskry + (PASS_PREM.verse) * GACHA.cost1 + PASS_PREM.legendary * RARITY.legendary.buy + PASS_PREM.mythic * RARITY.mythic.buy;
line(`Премиум-пропуск ${STARS_PACKS.find((p) => p.pass)?.stars} Stars (за искры не продаётся): ${fmt(PASS_PREM.iskry)} искр, ${PASS_PREM.verse} круток баннера, ` +
  `${PASS_PREM.legendary} оск. Legendary, ${PASS_PREM.mythic} оск. Mythic, ${PASS_PREM.essence} эссенции ≈ ${fmt(premValue)} искр по ценам лавки`);
J.subValue = subValue; J.premValue = premValue;

// ---------------------------------------------------------------- 3. Крутки: гаранты, сколько круток на нужную тянку
head('Крутки (Монте-Карло по настоящим rollRarity/bumpPity)');
const effRate = () => {
  const p = { e: 0, l: 0, m: 0 }, cnt = Object.fromEntries(RARITIES.map((r) => [r, 0]));
  const M = 2e6;
  for (let k = 0; k < M; k++) { const r = rollRarity(p); bumpPity(p, r); cnt[r]++; }
  return Object.fromEntries(RARITIES.map((r) => [r, cnt[r] / M]));
};
const EFF = effRate();
J.gachaRates = EFF;
line('Доля редкостей с гарантами: ' + RARITIES.map((r) => `${RARITY[r].label} ${(EFF[r] * 100).toFixed(2)}% (база ${(RARITY[r].rate * 100).toFixed(1)}%)`).join(' · '));
line(`Круток на осколок: Epic+ раз в ${(1 / (EFF.epic + EFF.legendary + EFF.mythic)).toFixed(1)}, Legendary раз в ${(1 / EFF.legendary).toFixed(1)}, Mythic раз в ${(1 / EFF.mythic).toFixed(1)}`);
// Сколько круток баннера, чтобы открыть / довести до 5★ конкретную тянку (в версе nSame тянок её редкости)
function pullsFor(rarity, need, pool, M = 4000) {
  const res = [];
  for (let k = 0; k < M; k++) {
    const p = { e: 0, l: 0, m: 0 }; let got = 0, n = 0;
    while (got < need) {
      const r = rollRarity(p); bumpPity(p, r); n++;
      if (r === rarity && Math.floor(Math.random() * pool) === 0) got += RARITY[r].drop;
    }
    res.push(n);
  }
  res.sort((a, b) => a - b);
  return { mean: sum(res) / M, med: res[Math.floor(M / 2)], p90: res[Math.floor(M * 0.9)] };
}
J.pullsTarget = {};
for (const [r, pool] of [['mythic', 2], ['mythic', 3], ['legendary', 4], ['legendary', 5], ['epic', 3], ['rare', 3], ['common', 2]]) {
  const open = pullsFor(r, RARITY[r].unlock, pool), full = pullsFor(r, prog[r].to5, pool, 1500);
  J.pullsTarget[`${r}${pool}`] = { open, full };
  line(`Баннер, нужная ${RARITY[r].label} (их в версе ${pool}): открыть — ${fmt(open.mean)} круток (медиана ${open.med}, 9 из 10 — до ${open.p90}) ≈ ${fmt(open.mean * GACHA.cost10 / 10)} искр; ` +
    `до 5★ — ${fmt(full.mean)} круток ≈ ${fmt(full.mean * GACHA.cost10 / 10)} искр`);
}
// Весь верс баннером и вся коллекция стандартом
function pullsAll(pool, M = 300) {
  const res = [];
  for (let k = 0; k < M; k++) {
    const p = { e: 0, l: 0, m: 0 }, have = {}; let n = 0, open = 0;
    const by = {}; for (const c of pool) (by[c.rarity] ||= []).push(c);
    while (open < pool.length && n < 200000) {
      const r = rollRarity(p); bumpPity(p, r); n++;
      const list = by[r]; if (!list) continue;
      const c = list[Math.floor(Math.random() * list.length)];
      const was = have[c.id] || 0; have[c.id] = was + RARITY[r].drop;
      if (was < RARITY[r].unlock && have[c.id] >= RARITY[r].unlock) open++;
    }
    res.push(n);
  }
  res.sort((a, b) => a - b);
  return { mean: sum(res) / M, med: res[Math.floor(M / 2)] };
}
const verseAll = pullsAll(POOL_ALL.filter((c) => c.verse === 'onepiece'));
const collAll = pullsAll(POOL_ALL, 60);
J.pullsAll = { verse: verseAll, collection: collAll };
// крутка в десятке за искры (09.11.2026: было число 90 — цена до подорожания 08.11, суммы выходили вдвое меньше)
const PULL = GACHA.cost10 / 10;
line(`Открыть весь верс (Ван-Пис, 15 тянок) баннером: ~${fmt(verseAll.mean)} круток ≈ ${fmt(verseAll.mean * PULL)} искр; всю коллекцию (135) стандартом: ~${fmt(collAll.mean)} круток ≈ ${fmt(collAll.mean * PULL)} искр`);
// Цена осколка: крутками и в лавке
J.shardPrice = {};
for (const r of RARITIES) {
  const viaPulls = (1 / EFF[r]) / RARITY[r].drop * PULL; // искр за осколок нужной редкости (любой тянки) крутками
  J.shardPrice[r] = { viaPulls, shop: RARITY[r].buy, sell: RARITY[r].sell, forge: FORGE.fee[r] };
  line(`${RARITY[r].label.padEnd(10)} осколок любой тянки крутками ≈ ${fmt(viaPulls)} искр · в лавке ${fmt(RARITY[r].buy)} (нужной тянки) · продать ${RARITY[r].sell} · перековка 2→1 ${FORGE.fee[r]}`);
}

// ---------------------------------------------------------------- 4. Сила карт
head('Красота по редкостям (уровень / звёзды) и во сколько раз сильнее Common');
const MILES = [[1, 1], [10, 1], [20, 2], [30, 3], [40, 4], [50, 5], [70, 7], [100, 10]];
J.beauty = {};
for (const r of RARITIES) {
  const c = POOL_ALL.find((x) => x.rarity === r);
  J.beauty[r] = MILES.map(([L, s]) => Math.round(beauty(c, L, s)));
}
for (const r of RARITIES) line(`${RARITY[r].label.padEnd(10)} ` + MILES.map(([L, s], i) => `${L}/${s}★ ${J.beauty[r][i]} (×${(J.beauty[r][i] / J.beauty.common[i]).toFixed(2)})`).join(' · '));
head('Роли: множители и навыки');
for (const [k, R] of Object.entries(ROLES)) {
  const s = stats({ rarity: 'legendary', role: k }, 30, 3);
  line(`${R.label.padEnd(9)} Шарм ×${R.charm}, Стиль ×${R.style}, Харизма ×${R.charisma}, Грация ×${R.grace} · Legendary 30/3★: Шарм ${s.charm}, Стиль ${s.style}, Харизма ${s.charisma}, Грация ${s.grace} · навык: ${SKILLS[k].text} (цена ${SKILLS[k].cost}, перезарядка ${SKILLS[k].cd})`);
}
line('Ауры капитана: ' + Object.entries(AURAS).map(([r, a]) => `${RARITY[r].label} — ${a.text}`).join(' · '));

// ---------------------------------------------------------------- 5. Бои движком (ИИ против ИИ)
head(`Бои движком: ИИ против ИИ, по ${N} боёв на сценарий, стороны и темы дня чередуются`);
const S = { rng: 20261108 };
const R = () => rand(S);
const pick = (a) => a[Math.floor(R() * a.length)];
const starsFor = (L) => Math.max(1, Math.min(10, Math.ceil(L / 10)));
const unitsAt = (ids, L) => ids.map((id) => ({ id, level: L, stars: starsFor(L) }));
// Подогнать уровни под силу target (сумма Красоты с союзом, как в подборе соперника): общий уровень, потом по одной карте +1
function fit(ids, target, maxL = 100) {
  let L = 1;
  while (L < maxL && teamPower(unitsAt(ids, L + 1)) <= target) L++;
  const t = unitsAt(ids, L);
  for (let i = 0; i < t.length && teamPower(t) < target; i++) {
    const t2 = t.map((x, j) => (j === i ? { ...x, level: x.level + 1, stars: starsFor(x.level + 1) } : x));
    if (Math.abs(teamPower(t2) - target) < Math.abs(teamPower(t) - target)) t[i] = t2[i]; else break;
  }
  return t;
}
const randIds = (filter, n = 5, excl = new Set()) => {
  const list = POOL_ALL.filter((c) => filter(c) && !excl.has(c.id)); const out = [];
  while (out.length < n) { const c = pick(list); if (!out.includes(c.id)) out.push(c.id); }
  return out;
};
// не больше двух тянок одного верса — без союза (если сценарий не про союз)
const mixIds = (filter, n = 5) => {
  for (let k = 0; k < 200; k++) {
    const ids = randIds(filter, n); const v = {};
    for (const id of ids) v[CARD[id].verse] = (v[CARD[id].verse] || 0) + 1;
    if (Math.max(...Object.values(v)) <= 2) return ids;
  }
  return randIds(filter, n);
};
const bestCaptain = (ids) => [...ids].sort((a, b) => RARITY[CARD[b].rarity].base - RARITY[CARD[a].rarity].base)[0];
function duel(makeA, makeB, n = N) {
  let winA = 0, jury = 0, turns = 0, firstWin = 0, aFirst = 0;
  for (let k = 0; k < n; k++) {
    const A = makeA(k), B = makeB(k);
    const swap = k % 2 === 1;
    const st = createBattle({ a: swap ? B : A, b: swap ? A : B, seed: (k * 7919 + 13) | 0, theme: THEMES[k % 3] });
    let g = 0;
    while (st.status === 'active' && g++ < 200) aiTurn(st, st.active);
    const aSide = swap ? 'B' : 'A';
    if (st.winner === aSide) winA++;
    if (st.first === aSide) aFirst++;
    if (st.winner === st.first) firstWin++;
    if (st.reason === 'jury') jury++;
    turns += st.turn;
  }
  return { winA: winA / n, jury: jury / n, turns: turns / n, firstWin: firstWin / n, aFirst: aFirst / n };
}
const team = (ids, cap, units) => ({ name: 'x', team: units, captain: cap || bestCaptain(ids) });
J.sims = {};
const show = (key, label, r, what = 'первая команда побеждает') => {
  J.sims[key] = { label, ...r };
  line(`${label.padEnd(58)} ${what} ${pct(r.winA)} · жюри ${pct(r.jury)} · ходов ${r.turns.toFixed(1)} · первый ход побеждает ${pct(r.firstWin)}`);
};

// 5.1 Равные случайные команды разной силы — жюри и первый ход
for (const P of [900, 1500, 2500, 4000]) {
  const r = duel(() => { const ids = mixIds(() => true); return team(ids, null, fit(ids, P)); },
    () => { const ids = mixIds(() => true); return team(ids, null, fit(ids, P)); });
  show(`equal${P}`, `Равные случайные команды, сила ${P}`, r);
}
// 5.2 Разница в силе — шанс слабой (подбор ±15%)
for (const gap of [0.05, 0.1, 0.15, 0.25]) {
  const r = duel(() => { const ids = mixIds(() => true); return team(ids, null, fit(ids, 2000 * (1 - gap))); },
    () => { const ids = mixIds(() => true); return team(ids, null, fit(ids, 2000)); });
  show(`gap${gap}`, `Слабее на ${Math.round(gap * 100)}% (сила 2000)`, r, 'слабая побеждает');
}
// 5.3 Одинаковая сила, разные редкости: честна ли «сила» для подбора
const RARE_PAIRS = [['common', 'mythic'], ['rare', 'legendary'], ['epic', 'legendary'], ['legendary', 'mythic']];
for (const [lo, hi] of RARE_PAIRS) {
  const P = 2500;
  const r = duel(() => { const ids = mixIds((c) => c.rarity === hi); return team(ids, null, fit(ids, P)); },
    () => { const ids = mixIds((c) => c.rarity === lo); return team(ids, null, fit(ids, P)); });
  show(`rar_${hi}_${lo}`, `5 ${RARITY[hi].label} против 5 ${RARITY[lo].label}, сила ${P} у обеих`, r, `${RARITY[hi].label} побеждает`);
}
// 5.4 Аура капитана: та же команда, разные капитаны (Mythic / Legendary / Epic / без ауры)
{
  const P = 2500;
  const mk = (capR) => (k) => {
    const ids = [...mixIds((c) => c.rarity === 'mythic', 1), ...mixIds((c) => c.rarity === 'legendary', 2), ...mixIds((c) => c.rarity === 'epic', 1), ...mixIds((c) => c.rarity === 'rare', 1)];
    const cap = ids.find((id) => CARD[id].rarity === capR);
    return team(ids, cap, fit(ids, P));
  };
  show('aura_m_r', 'Капитан Mythic (+10% всем) против капитана Rare (без ауры)', duel(mk('mythic'), mk('rare')), 'с Mythic побеждает');
  show('aura_l_r', 'Капитан Legendary (+15% Шарма своему стилю) против Rare', duel(mk('legendary'), mk('rare')), 'с Legendary побеждает');
  show('aura_e_r', 'Капитан Epic (+10% Шарма своему стилю) против Rare', duel(mk('epic'), mk('rare')), 'с Epic побеждает');
}
// 5.5 Союз верса: 5 из одного верса (+15%, учтено в силе) против разных версов той же силы
{
  const P = 2500;
  const r = duel(() => { const v = pick(VERSE_IDS); const ids = randIds((c) => c.verse === v && c.rarity !== 'common'); return team(ids, null, fit(ids, P)); },
    () => { const ids = mixIds((c) => c.rarity !== 'common'); return team(ids, null, fit(ids, P)); });
  show('union5', 'Союз 5 из верса (+15% ко всему) против сборной, сила равна', r, 'союз побеждает');
}
// 5.6 Роли: составы из Legendary одной силы
{
  const P = 2500;
  const role = (spec) => () => {
    const ids = []; const used = new Set();
    for (const rl of spec) { const c = pick(POOL_ALL.filter((x) => x.rarity === 'legendary' && x.role === rl && !used.has(x.id))); used.add(c.id); ids.push(c.id); }
    return team(ids, ids[0], fit(ids, P));
  };
  const SP = {
    'ровный (2 Звезды, Икона, Муза, Бунтарка)': ['star', 'star', 'icon', 'muse', 'rebel'],
    '5 Звёзд': ['star', 'star', 'star', 'star', 'star'],
    '5 Икон': ['icon', 'icon', 'icon', 'icon', 'icon'],
    '5 Муз': ['muse', 'muse', 'muse', 'muse', 'muse'],
    '5 Бунтарок': ['rebel', 'rebel', 'rebel', 'rebel', 'rebel'],
    '3 Звезды + 2 Бунтарки': ['star', 'star', 'star', 'rebel', 'rebel'],
  };
  const base = SP['ровный (2 Звезды, Икона, Муза, Бунтарка)'];
  for (const [name, spec] of Object.entries(SP)) {
    if (spec === base) continue;
    show(`role_${name}`, `${name} против ровного состава (Legendary, сила ${P})`, duel(role(spec), role(base)), `«${name}» побеждает`);
  }
}
// 5.7 «Одна сильная» (как качают живые игроки) против ровной команды той же силы
{
  const P = 2500;
  const r = duel(() => {
    const ids = [...mixIds((c) => c.rarity === 'mythic', 1), ...mixIds((c) => c.rarity === 'legendary', 2), ...mixIds((c) => c.rarity === 'epic', 2)];
    const t = unitsAt(ids, 1);
    let L = 1; // первая карта — высокая, остальные — втрое ниже
    while (true) { const u = [{ id: ids[0], level: Math.min(100, L), stars: starsFor(Math.min(100, L)) }, ...ids.slice(1).map((id) => ({ id, level: Math.max(1, Math.round(L / 3)), stars: starsFor(Math.max(1, Math.round(L / 3))) }))]; if (teamPower(u) >= P || L >= 100) return team(ids, ids[0], u); L++; }
  }, () => { const ids = [...mixIds((c) => c.rarity === 'mythic', 1), ...mixIds((c) => c.rarity === 'legendary', 2), ...mixIds((c) => c.rarity === 'epic', 2)]; return team(ids, ids[0], fit(ids, P)); });
  show('carry', '«Одна сильная» (одна высоко, остальные втрое ниже) против ровной', r, '«одна сильная» побеждает');
}
// 5.8 Стартовая команда игрока (Epic, Rare, 3 Common) на 1–10 уровне против такой же — длина боя и жюри
{
  const mk = (L) => () => { const ids = [...mixIds((c) => c.rarity === 'epic', 1), ...mixIds((c) => c.rarity === 'rare', 1), ...mixIds((c) => c.rarity === 'common', 3)]; return team(ids, ids[0], unitsAt(ids, L)); };
  for (const L of [1, 10, 20]) show(`starter${L}`, `Стартовые составы (Epic, Rare, 3 Common), ${L}-й уровень, зеркально`, duel(mk(L), mk(L)));
}

if (OUT) { fs.writeFileSync(OUT, JSON.stringify(J, null, 1)); line(); line(`Цифры для отчёта: ${OUT}`); }
