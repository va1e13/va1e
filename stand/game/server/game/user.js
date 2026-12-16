// Игрок: создание, выдача наград, осколки, сутки, опыт, титулы.

import crypto from 'node:crypto';
import { RARITY, REWARDS, XP, ISLANDS, LADDER, TITLES, TITLE_GOALS, TITLE_REWARDS, ABYSS, SEASON, REFERRAL, GUILD, passPerTier, BATTLE, SUB, MATCH_RATING, NEWYEAR, nyActive, abilityCells, dayKey, levelReward } from '../config.js';
import { CARD, POOL_ALL, beauty, activeBanners, wornItems, itemWeight } from '../cards.js';
import { openCells, abilityWeight } from './abilities.js';

export class GameError extends Error {}
export const fail = (msg) => { throw new GameError(msg); };

export function randInt(n) { return crypto.randomInt(n); }
export function pickRandom(arr) { return arr[randInt(arr.length)]; }

export function newUser({ id, tg, now, founders }) {
  const u = {
    id, nick: null, createdAt: now, lastSeen: now, trophies: 0, power: 0, referrerId: null,
    tg: { first: tg.first_name || '', username: tg.username || '', premium: !!tg.is_premium, lang: tg.language_code || '' },
    iskry: 0,
    tickets: { verse: 0, std: 0 },
    cards: {},
    team: { ids: [], captain: null },
    stats: { wins: 0, losses: 0, battles: 0, streak: 0, bestStreak: 0, best: 0, floor: 0, island: 0, islandGot: 0, skills: 0, defWins: 0 },
    xp: 0, level: 1,
    pity: { verse: { e: 0, l: 0, m: 0 }, std: { e: 0, l: 0, m: 0 } },
    daily: null,
    freePullAt: 0,
    login: { idx: 0, lastDay: null },
    newbie: { days: 0, claimed: [] },
    playDays: [],
    claims: [],
    nextClaimId: 1,
    profile: { avatar: null, showcase: [], title: 'snack', titles: ['snack'], frame: null, frames: [], nickChanges: 0, nickChangedAt: 0, nickColor: false },
    ref: { by: null, activatedAt: null, rewardAt: null, rewarded: false, actives: 0, tiers: [], dayN: { day: null, n: 0 } },
    shop: null,
    weekly: { week: null, mythic: false },
    purchases: { first: [], starter: false, totalStars: 0 },
    lastOpp: null,
    tutorial: { step: 0, done: false, gift: false, rewarded: false },
  };
  if (founders) addTitle(u, 'founder');
  // Старт: 3 Common, 1 Rare, 1 Epic из разных версов + 10 круток стандартного пака.
  const taken = new Set();
  const take = (rarity) => {
    const list = POOL_ALL.filter((c) => c.rarity === rarity && !taken.has(c.id) && !taken.has(c.verse));
    const c = pickRandom(list);
    taken.add(c.id);
    taken.add(c.verse);
    unlockCard(u, c.id);
    return c.id;
  };
  const ids = [take('epic'), take('rare'), take('common'), take('common'), take('common')];
  u.team = { ids, captain: ids[0] };
  u.tickets.std += REWARDS.starterTicketsStd;
  u.profile.avatar = ids[0];
  u.profile.showcase = ids.slice(0, 3);
  u.nick = null;
  recalcPower(u);
  return u;
}

// Карта игрока: s — осколков всего, b — из них «привязанных» (награды обучения, Пути новичка,
// рефералки: их нельзя отдать в обмене), u — открыта, st — звёзды, lv — уровень.
// Подписка «Блеск»
export const subActive = (u, now = Date.now()) => !!(u.sub && u.sub.until > now);
// Бонус подписки за день: SUB.dailyIskry искр и SUB.dailyStd круток (с 25.11.2026 — 500 и 2; было 250 и 1). Выдаётся при первом заходе за сутки (и сразу при покупке и
// когда «Блеск» забрали подарком в почте). До 20.11.2026 жила в payments.js — переехала сюда, чтобы почта (mail.js) могла
// её звать без кругового импорта; payments.js отдаёт её дальше под прежним именем.
export function subDaily(u, now = Date.now()) {
  if (!subActive(u, now)) return null;
  const day = dayKey(now);
  if (u.sub.lastDay === day) return null;
  u.sub.lastDay = day;
  u.iskry += SUB.dailyIskry;
  u.tickets.std += SUB.dailyStd;
  return { iskry: SUB.dailyIskry, ticketsStd: SUB.dailyStd };
}
// Автобой (ИИ ходит за игрока с навыками до конца боя) — из стартового набора, навсегда; купившие раньше получают его
// сами. purchases.autoBattle — выдать без набора (dev/grant для тестов и симуляций). Без него — только автоход.
export const hasAutoBattle = (u) => !!(u.purchases?.starter || u.purchases?.autoBattle);
export const winsCap = (u, now = Date.now()) => REWARDS.winsPerDay + (subActive(u, now) ? SUB.extraWins : 0);
// Сундуков подиума в день: с «Блеском» на SUB.extraChests больше — его 20 наградных побед дают ровно 4 сундука (18.11.2026)
export const chestsCap = (u, now = Date.now()) => REWARDS.chestsPerDay + (subActive(u, now) ? SUB.extraChests || 0 : 0);

// st 6–10 — красно-чёрные звёзды Преображения, art — какой арт на преображённой карте (1 или 2, по умолчанию 2).
export function cardEntry(u, id) {
  if (!u.cards[id]) u.cards[id] = { s: 0, u: 0, st: 0, lv: 0 };
  return u.cards[id];
}
export const transformed = (e) => !!e && e.st > 5;
// На карте второй арт: преображена и игрок не вернул прежний.
export const altArt = (e) => transformed(e) && e.art !== 1;

// Сколько осколков можно отдать в обмене.
export const freeShards = (e) => (e ? e.s - Math.min(e.s, e.b || 0) : 0);

// Списать осколки: сначала привязанные (их всё равно нельзя обменять).
export function takeShards(e, n) {
  const fromBound = Math.min(e.b || 0, n);
  if (fromBound) e.b -= fromBound;
  e.s -= n;
}

export function unlockCard(u, id) {
  const e = cardEntry(u, id);
  if (!e.u) { e.u = 1; e.st = 1; e.lv = 1; checkVerseDone(u, CARD[id]); }
  return e;
}

// Собрал все карты верса — титул «Знаток „Верс“» (имя — titleName в progress.js).
function checkVerseDone(u, card) {
  if (!card || card.special) return;
  if (POOL_ALL.every((c) => c.verse !== card.verse || u.cards[c.id]?.u)) addTitle(u, `verse_${card.verse}`);
}

// Добавляет осколки и сам открывает карту, если набралось. Возвращает, открылась ли.
export function addShards(u, id, n, bound = false) {
  const e = cardEntry(u, id);
  e.s += n;
  if (bound) e.b = (e.b || 0) + n;
  const need = RARITY[CARD[id].rarity].unlock;
  if (!e.u && e.s >= need) {
    takeShards(e, need);
    unlockCard(u, id);
    return true;
  }
  return false;
}

export function grantFullCard(u, id, bound = false) {
  const e = cardEntry(u, id);
  if (e.u) {
    const n = RARITY[CARD[id].rarity].unlock;
    e.s += n;
    if (bound) e.b = (e.b || 0) + n;
  } else unlockCard(u, id);
}

export function addTitle(u, key) {
  if (!u.profile.titles.includes(key)) u.profile.titles.push(key);
}

export function addClaim(u, pick, source) {
  // «из баннера» — тянки любого из баннеров, что идут при получении (verses); у старых наград — один verse
  const claim = { id: u.nextClaimId++, rarity: pick.rarity, count: pick.count || 1, full: !!pick.full,
    verse: pick.banner ? null : pick.verse || null, ...(pick.banner ? { verses: activeBanners().map((b) => b.verse) } : {}), source };
  u.claims.push(claim);
  return claim;
}

// Универсальная выдача награды: { iskry, essence, ticketsVerse, ticketsStd, pick, card, title, frame, nickColor }
export function grant(u, r, source, mult = 1) {
  const out = {};
  if (r.iskry) { u.iskry += r.iskry * mult; out.iskry = r.iskry * mult; }
  if (r.essence) { u.essence = (u.essence || 0) + r.essence * mult; out.essence = r.essence * mult; }
  if (r.ticketsVerse) { u.tickets.verse += r.ticketsVerse * mult; out.ticketsVerse = r.ticketsVerse * mult; }
  if (r.ticketsStd) { u.tickets.std += r.ticketsStd * mult; out.ticketsStd = r.ticketsStd * mult; }
  // pick.n — столько наград «на выбор» разом (две Mythic за остров, 26.11.2026): каждая выбирается отдельно
  if (r.pick) { out.picks = []; const n = Math.max(1, Math.floor(Number(r.pick.n) || 1)) * mult; for (let k = 0; k < n; k++) out.picks.push(addClaim(u, r.pick, source)); }
  if (r.card) { grantFullCard(u, r.card); out.card = r.card; }
  if (r.title) { addTitle(u, Object.keys(TITLES).find((k) => TITLES[k] === r.title) || r.title); out.title = r.title; }
  if (r.frame && !u.profile.frames.includes(r.frame)) { u.profile.frames.push(r.frame); out.frame = r.frame; }
  if (r.nickColor) { u.profile.nickColor = true; out.nickColor = true; }
  return out;
}

// Сутки по Москве: обнуляем дневные счётчики, двигаем Путь новичка.
export function ensureDay(u, now = Date.now()) {
  const day = dayKey(now);
  if (u.daily && u.daily.day === day) return false;
  u.daily = {
    day, winsRewarded: 0, lossesRewarded: 0, chests: 0, chestProgress: u.daily?.chestProgress || 0,
    tasks: { battles: 0, skills: 0, upgrade: 0, pull: 0 }, tasksClaimed: [], allClaimed: false,
    shopRefreshes: 0,
  };
  u.newbie.days += 1;
  if (!u.playDays.includes(day)) u.playDays = [...u.playDays.slice(-9), day];
  return true;
}

export function bumpTask(u, id, n = 1) {
  if (u.daily && id in u.daily.tasks) u.daily.tasks[id] += n;
}

// Опыт и новые уровни; за каждый новый уровень — награда levelReward (config.js, 17.11.2026). Возвращает выданное по уровням.
export function addXp(u, n) {
  u.xp += n;
  const got = [];
  while (u.xp >= XP.perLevel * u.level) {
    u.xp -= XP.perLevel * u.level;
    u.level += 1;
    const r = levelReward(u.level);
    if (r) got.push({ level: u.level, ...grant(u, r, 'level') });
  }
  return got;
}

// Высшая пройденная ступень Испытаний (0 — ни одной; статистика профиля и карточки игрока, 17.11.2026): ступени с первой
// победой и открытая следующая — open растёт только победой на открытой ступени, у старых записей first мог быть короче
export function trialBest(u) {
  const t = u.trials;
  if (!t) return 0;
  return Math.max(0, ...(t.first || []), (t.open || 1) - 1);
}

// На I ступени все прежние победы были на ней. Для старших ступеней само прохождение подтверждает одну победу.
export function trialBestWins(u, best = trialBest(u)) {
  if (!best) return 0;
  return u.trials.bestWins ?? (best === 1 ? Math.max(1, u.stats.trialWins || 0) : 1);
}

export function islandIndex(trophies) {
  let k = 0;
  ISLANDS.forEach((isl, i) => { if (trophies >= isl.from) k = i; });
  return k;
}
// До какого острова игрок уже получил награды «за первое прибытие» (ISLANDS[k].firstReward) — за всё время, а не за
// сезон (25.11.2026, хозяин игры: «чтоб награды не выдавались по второму разу которые есть за острова»). stats.island —
// лучший остров сезона, сброс сезона его опускает; stats.islandGot сброс не трогает: его записывает ensureSeason
// (season.js) перед сбросом и finishBattle (arena.js) на каждом новом острове. У игроков, пришедших до правки, поля
// нет — тогда это stats.island: до первого сброса сезона (30.11.2026) лучший остров сезона и есть лучший за всё время.
// stats.islandDue (30.11.2026, season.js) — кубки уже стоят выше острова, до которого награды выданы: столько и получено,
// остальное выдаст ближайшая победа на арене (finishBattle)
export const islandGot = (u) => u?.stats?.islandDue ?? Math.max(u?.stats?.islandGot || 0, u?.stats?.island || 0);
// Лучший остров за всё время — для того, что остров открывает насовсем: Испытания, обмен, перековка Legendary и Mythic,
// зачёт приглашённого друга. До 26.11.2026 они смотрели на stats.island — лучший остров сезона: прежний сброс (кубки
// выше 2 000 — наполовину) ниже Ледяного не опускал, и открытое не закрывалось. Сброс «на остров по силе колоды»
// (season.js) может опустить и на Остров новичков — открытое при этом остаётся открытым.
export const islandEver = (u) => Math.max(islandGot(u), islandIndex(Math.max(u?.trophies || 0, u?.stats?.best || 0)));
// Остров «по силе»: последний, чей порог лесенки (config.js LADDER.steps — самый слабый соперник острова) этой силе
// по плечу. Сила — число на экране (teamPower). Ступеней в лесенке тринадцать; островов может быть меньше — выше
// последнего острова не уходим.
export function islandByPower(power) {
  let k = 0;
  LADDER.steps.forEach(([, p], i) => { if (i < ISLANDS.length && power >= p) k = i; });
  return k;
}

// Сколько ячеек способностей работает в боях игрока: по его острову (config.js ABILITY.islands)
export const cellsOf = (u) => abilityCells(islandIndex(u?.trophies || 0));

// Карта игрока для боя и для расчётов силы: уровень, звёзды, какой арт и надетые вещи (it — cards.js wornItems;
// у карты без вещей поля нет). Все бои настоящей командой берут карты отсюда — так вещи попадают и в бой
// (battle.js buildUnits), и в рейтинг подбора.
// ab — сколько ячеек способностей у карты открыто и работает (17.11.2026, abilities.js openCells): по её уровню, но
// не больше, чем включает остров (cells; не задано — остров самого игрока). Нужно рейтингу подбора (matchRating);
// сам бой считает ячейки заново — по уровню карты и числу ячеек боя (battle.js buildUnits).
// способность капитана новогодней Основательницы работает, пока идёт ивент (config.js NEWYEAR.captain, battle.js buildUnits)
export const nyCaptainOn = (now = Date.now()) => nyActive(now);
export function unitOf(u, id, cells = cellsOf(u)) {
  const e = u.cards[id];
  const it = wornItems(CARD[id], e);
  const ab = openCells(CARD[id], e.lv, cells);
  // skin — надетый наряд (game/skins.js): только для показа, на силу не влияет
  return { id, level: e.lv, stars: e.st, alt: altArt(e) ? 1 : 0, ...(it ? { it } : {}), ...(ab ? { ab } : {}),
    ...(e.skin ? { skin: e.skin } : {}), ...(id === NEWYEAR.captain.card && nyCaptainOn() ? { ny: 1 } : {}) };
}
export function teamUnits(u, cells) {
  return u.team.ids.map((id) => unitOf(u, id, cells));
}

// Команда годится для боя: пять разных открытых карт, id — строки. Раньше хватало «пяти разных значений», и состав
// [id, [id], [[id]], …] проходил как пять карт: ключом объекта все пять читаются одинаково — одна карта пять раз
// (11.11.2026, docs/audit-2026-11-11.md). Проверяется и при сохранении команды (progress.js), и перед каждым боем.
export function teamReady(u) {
  const ids = u?.team?.ids;
  return Array.isArray(ids) && ids.length === 5 && new Set(ids).size === 5
    && ids.every((id) => typeof id === 'string' && !!CARD[id] && !!u.cards?.[id]?.u);
}

export function teamPower(team) {
  const verseCount = {};
  for (const t of team) verseCount[CARD[t.id].verse] = (verseCount[CARD[t.id].verse] || 0) + 1;
  const best = Math.max(0, ...Object.values(verseCount));
  const union = best >= 5 ? BATTLE.union5 : best >= 3 ? BATTLE.union3 : 0;
  // вещи (docs/gildii.md §7): Красота карты считается с их весом — тем же, что в рейтинге подбора (cards.js itemWeight)
  const sum = team.reduce((a, t) => a + beauty(CARD[t.id], t.level, t.stars) * itemWeight(t.it), 0);
  return Math.round(sum * (1 + union));
}

// Рейтинг подбора (config.js, MATCH_RATING): как сила, но «одна сильная» карта, союз верса и аура капитана весят столько,
// сколько они дают в бою. У ровной команды без ауры — та же сумма Красоты. Союз — по картам (11.11.2026): прибавку
// получают только тянки этого верса, как и в бою (battle.js buildUnits); раньше весь рейтинг умножался на союз, и команда
// с тремя тянками одного верса при равном рейтинге выигрывала 37% боёв (npm run balance:field -- price).
// Вещи (15.11.2026, docs/gildii.md §7) — тоже по картам: Красота карты умножается на вес её вещей (ITEMS.rating,
// подобран `npm run sim:items`: при равном рейтинге команда с вещами выигрывает у команды без вещей около 50%).
// Способности (17.11.2026) — так же: Красота карты умножается на вес её открытых ячеек (t.ab — сколько их;
// ABILITY.rating, abilities.js abilityWeight; подобран `node tools/sim-abilities.js price`).
export function matchRating(team, captainId) {
  const verseCount = {};
  for (const t of team) verseCount[CARD[t.id].verse] = (verseCount[CARD[t.id].verse] || 0) + 1;
  const { p, aura, union: uk = 1 } = MATCH_RATING;
  const sp = team.reduce((a, t) => {
    const c = CARD[t.id], n = verseCount[c.verse];
    const union = (n >= 5 ? BATTLE.union5 : n >= 3 ? BATTLE.union3 : 0) * uk;
    return a + Math.pow(beauty(c, t.level, t.stars) * (1 + union) * itemWeight(t.it) * abilityWeight(c, t.ab), p);
  }, 0);
  const base = Math.pow(team.length, 1 - 1 / p) * Math.pow(sp, 1 / p);
  const cap = CARD[captainId];
  // капитан — новогодняя Основательница с её способностью (флаг ny у записи, unitOf): подбор учитывает её, как ауру
  const ny = team.find((t) => t.id === captainId)?.ny ? NEWYEAR.captain.rating : 1;
  return Math.round(base * ((cap && aura[cap.rarity]) || 1) * ny);
}

// Сила самой сильной команды, какую игрок может собрать из всех открытых карт, — то же число, что на экране у команды
// (teamPower: Красота с вещами и союз верса). Считается как «Собрать сильнейшую» в игре (app.js bestTeam): пять
// сильнейших по Красоте — или, если так выходит больше, команда с союзом верса: три сильнейшие тянки верса и две
// сильнейшие из остальных, либо все пять из одного верса. Перебор точный: у лучшей команды союз либо нет, либо на три,
// либо на пять, и для каждого случая здесь стоит команда с наибольшей суммой Красоты. Вещи — как надеты сейчас.
// Нужна сбросу сезона (season.js seasonStart): какая команда стоит основной, на неё не влияет.
export function bestPower(u) {
  const own = Object.keys(u?.cards || {}).filter((id) => CARD[id] && u.cards[id]?.u).map((id) => {
    const t = unitOf(u, id, 0);
    return { t, v: CARD[id].verse, b: beauty(CARD[id], t.level, t.stars) * itemWeight(t.it) };
  }).sort((a, b) => b.b - a.b);
  if (!own.length) return 0;
  const teams = [own.slice(0, 5)];
  for (const v of new Set(own.map((x) => x.v))) {
    const mine = own.filter((x) => x.v === v);
    for (const k of [3, 5]) {
      if (mine.length < k) continue;
      const pick = mine.slice(0, k);
      teams.push([...pick, ...own.filter((x) => !pick.includes(x)).slice(0, 5 - k)]);
    }
  }
  return Math.max(...teams.map((team) => teamPower(team.map((x) => x.t))));
}

export function recalcPower(u) {
  const full = teamReady(u);
  u.power = full ? teamPower(teamUnits(u)) : 0;
  u.mpow = full ? matchRating(teamUnits(u), u.team.captain) : 0;
  return u.power;
}
// Кубки игрока изменились (before — сколько было): рейтинг подбора зависит от острова — на Сакуре и Небесном
// включаются ячейки способностей. Перешёл такой порог в любую сторону — пересчитать. Звать везде, где меняются кубки.
export function trophiesMoved(u, before) {
  if (abilityCells(islandIndex(before || 0)) !== cellsOf(u)) recalcPower(u);
}

// Титулы за достижения: [ключ, есть, нужно] — порядок как в окне титулов (бои, коллекция, друзья, время). «Гроза злодеев»,
// «Покорившая Бездну» и «Сияющая» выдают Бездна (game/abyss.js; «Гроза злодеев» до 03.12.2026 — V ступень Испытаний) и
// Преображение — здесь они только для окна; лайки и отбитые атаки копятся у другого игрока и
// проверяются на его следующем запросе; дни в игре и подарки — счётчики u.stats.days / giftsSent (api.js, social.js)
function achievements(u) {
  const s = u.stats, G = TITLE_GOALS;
  const mine = Object.entries(u.cards).filter(([id, e]) => e.u && !CARD[id]?.special);
  const maxSt = mine.reduce((m, [, e]) => Math.max(m, e.st || 0), 0);
  const sv = u.season;
  const tier = sv ? Math.min(SEASON.pass.tiers, Math.floor((sv.points || 0) / passPerTier(sv.id))) : 0;
  return [
    ['unstoppable', s.bestStreak || 0, G.unstoppable], ['invincible', s.bestStreak || 0, G.invincible], ['veteran', s.battles || 0, G.veteran],
    ['fortress', s.defWins || 0, G.fortress], ['duelist', s.duelWins || 0, G.duelist], ['queen', s.abyssQueen ? 1 : 0, 1],
    ['abyss', s.abyssBest || 0, ABYSS.floors.length * 9], ...abyssNext(u),
    ['olympus', (s.island || 0) + 1, G.olympus], ['throne', (s.island || 0) + 1, G.throne],
    ['connoisseur', Object.values(u.cards).filter((e) => e.u).length, G.connoisseur], ['collector', mine.length, G.collector],
    ['fullset', mine.length, POOL_ALL.length], ['mythic', mine.filter(([id]) => CARD[id].rarity === 'mythic').length, G.mythic],
    ['shining', maxSt >= 6 ? 1 : 0, 1], ['absolute', maxSt, G.absolute],
    ['beloved', u.likes || 0, G.beloved], ['generous', s.giftsSent || 0, G.generous], ['oldtimer', s.days || 0, G.oldtimer],
    ['tireless', tier, SEASON.pass.tiers],
  ];
}

// Недель, в которые взяты все 36 звёзд Бездны (ступени «Покорившая Бездну II…», ABYSS.tiers). Счётчик завели 06.12.2026: у кого
// «Покорившая Бездну» уже была, одна такая неделя в счёте
export const clearsOf = (u) => u.stats.abyssClears ?? (u.profile.titles.includes(ABYSS.title) ? 1 : 0);
// ступень в окне титулов — только ближайшая не полученная и только после «Покорившей Бездну»: иначе там висели бы все «0 из N»
function abyssNext(u) {
  if (!u.profile.titles.includes(ABYSS.title)) return [];
  const t = (ABYSS.tiers || []).find(([k]) => !u.profile.titles.includes(k));
  return t ? [[t[0], clearsOf(u), t[1]]] : [];
}

// Титулы за игру — api.js зовёт после каждого запроса. «Ценитель красоты» и «Неудержимая» — прежние, без награды; с 18.11.2026
// (хозяин игры: «1 2 3 4 5 7 8 9 10 11 12 13 14 и за все награды сделай») ещё 13 — у каждого награда TITLE_REWARDS, один раз, и тем,
// кто выполнил условие раньше. Получившие награду — u.titleRw: по нему клиент показывает её в сцене «Новый титул» (титул, выданный
// в админке, — без награды: он уже есть, и сюда не попадёт)
export function checkTitles(u) {
  u.stats.collection = Object.entries(u.cards).filter(([id, e]) => e.u && !CARD[id]?.special).length;
  for (const [k, have, need] of achievements(u)) {
    if (have < need || u.profile.titles.includes(k)) continue;
    if (k === 'connoisseur' || k === 'unstoppable') { addTitle(u, k); continue; }
    if (!TITLE_REWARDS[k]) continue; // «Гроза злодеев», «Покорившая Бездну» с её ступенями, «Сияющая» — их выдают Бездна и Преображение
    addTitle(u, k);
    grant(u, TITLE_REWARDS[k], `title-${k}`);
    (u.titleRw ||= []).push(k);
  }
}
// Сколько нужно для каждого титула (и для рамок за друзей и гильдию — ключи frame:<рамка>) — справка клиенту: подсказка «за что» у
// титулов и рамок (public/what-for.js, 01.12.2026). Числа — те же настройки, по которым титулы выдаются.
export function titleNeeds() {
  const out = { ...TITLE_GOALS, queen: 1, abyss: ABYSS.floors.length * 9, ...Object.fromEntries(ABYSS.tiers || []), shining: 1, fullset: POOL_ALL.length, tireless: SEASON.pass.tiers,
    guildLegend: GUILD.title.level, founder: REFERRAL.foundersWeeks, [`frame:${GUILD.frame.id}`]: GUILD.frame.level,
    nyDawn: NEWYEAR.garland.lights, nyIce: NEWYEAR.raid.top }; // новогодний ивент (14.12.2026): вся гирлянда, десятка лучших рейда
  for (const t of REFERRAL.tiers) {
    const k = t.reward.title && Object.keys(TITLES).find((x) => TITLES[x] === t.reward.title);
    if (k) out[k] = t.n;
    if (t.reward.frame) out[`frame:${t.reward.frame}`] = t.n;
  }
  return out;
}
// цели для окна титулов: что ещё не получено, сколько есть и сколько нужно, награда
// («Звёздная королева» — за последний остров: пока он закрыт, game/opening.js, её в списке нет)
export const titleGoals = (u) => achievements(u).filter(([k]) => !u.profile.titles.includes(k) && (k !== 'throne' || TITLE_GOALS.throne <= ISLANDS.length))
  .map(([k, have, need]) => ({ k, name: TITLES[k], have: Math.min(have, need), need, reward: TITLE_REWARDS[k] || null }));

export function makeNick(db, tg, id) {
  const base = (tg.first_name || tg.username || 'Игрок').replace(/[^\p{L}\p{N}_ ]/gu, '').trim().slice(0, 12) || 'Игрок';
  for (let k = 0; k < 20; k++) {
    const nick = k === 0 ? base : `${base}${randInt(9000) + 1000}`;
    if (nick.length >= 3 && !db.prepare('SELECT 1 FROM users WHERE nick = ?').get(nick)) return nick;
  }
  return `Игрок${id}`;
}
