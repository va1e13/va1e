// Месяц жизни гильдий: несколько гильдий из симулированных игроков играют через настоящий API сервера
// (база в памяти, время подменено — способ tools/sim-week.js, типы игроков оттуда же).
//   node tools/guild-month.js [дней=28] [зерно=1] [--world=full|all12|smoke] [--warm=14] [--out=файл]
//     [--part=0.7]        доля игроков, которые атакуют в битве (вместо привычки своего типа)
//     [--target=mix|weak|equal|random]   кого бьют: по привычке типа, слабейшего, равного, случайного
//     [--weakskip]        в гильдии, где людей больше, слабейшие «лишние» не атакуют (просьба главы)
//     [--set=GUILD.war.botRate=0.6,GUILD.chest.tiers.0=70]   числа config.js в памяти, файл не трогается
//     [--rng=old]         прежний генератор случайных чисел (с ним шли прогоны 15–16.11.2026; он зацикливается)
// Сначала разогрев (--warm дней без гильдий: игроки качаются, как в sim-week), потом месяц с понедельника:
// гильдии создаются, игроки бьются на арене и в Испытаниях, атакуют в битвах гильдий (вторник и пятница), открывают
// сундук недели, покупают в лавке, надевают и сшивают вещи, зовут на дружеские бои, меняются осколками.
// Каждый игровой день — проверки (валюты, вещи, пределы битвы по размерам гильдий, счёт «очки на участника», награды
// один раз, уровень гильдии; с 16.11.2026 — состав битвы: у настоящей гильдии не меньше minMembers человек, каждый
// заходил за activeDays дней до начала; с --trim — исключённый перед битвой не вернулся раньше срока); нарушение
// роняет прогон. Итог — JSON (--out, по умолчанию tools/guild-month-report-<зерно>.json; в git не коммитить) и короткая
// сводка в консоль. Таблицы для отчёта собирает tools/guild-month-report.js из нескольких таких файлов.
// Случайность сервера от зерна не зависит: одно зерно даёт числа с разбросом — выводы делать по нескольким зёрнам.

import fs from 'node:fs';
import path from 'node:path';

const ARGS = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const FLAGS = new Set(process.argv.slice(2).filter((a) => a.startsWith('--') && !a.includes('=')).map((a) => a.slice(2)));
const OPT = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--') && a.includes('=')).map((a) => {
  const i = a.indexOf('=');
  return [a.slice(2, i), a.slice(i + 1)];
}));
const DAYS = Number(ARGS[0] || 28);
const SEED = Number(ARGS[1] || 1);
let seed = SEED;
const WARM = Number(OPT.warm ?? 14);
const WORLD_NAME = OPT.world || 'full';
const PART = OPT.part === undefined ? null : Number(OPT.part);
const TARGET = OPT.target || 'mix';
const WEAKSKIP = FLAGS.has('weakskip');
// Генератор — mulberry32. Прежний (как в sim-week.js: seed * 1103515245 + 12345 в числах с плавающей точкой) терял
// младшие разряды произведения, и у любого зерна через 10–17 тысяч вызовов последовательность сваливалась в один и
// тот же цикл из 10 466 значений: зёрна различались только началом прогона, а редкие события (уход из игры, 0,14% в
// день) случались на четверть чаще задуманного. На выводы отчёта это не повлияло (сверка — docs/gildii-mesyac.md,
// раздел 10), но зерно должно быть зерном. --rng=old — прежний генератор, чтобы повторить прогоны 15–16.11.2026.
const rnd = OPT.rng === 'old'
  ? () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }
  : () => { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];

// Время подменяется до импорта сервера: всё в игре берёт Date.now(). День 1 месяца — понедельник 00:00 МСК.
const HOUR = 3600e3, DAY = 86400e3;
const DAY0 = Date.UTC(2026, 10, 9, -3);
let fakeNow = DAY0 - WARM * DAY;
Date.now = () => fakeNow;

// Числа config.js меняются до загрузки остального сервера: модули, которые считают что-то из них при загрузке,
// получат уже новые значения.
const CFG = await import('../server/config.js');
const { RARITIES, GACHA, GUILD, ITEMS, weekKey } = CFG;
for (const pair of String(OPT.set || '').split(',').filter(Boolean)) {
  const [where, raw] = pair.split('=');
  const keys = where.split('.');
  let o = CFG[keys[0]];
  for (const k of keys.slice(1, -1)) o = o?.[k];
  const last = keys[keys.length - 1];
  if (!o || typeof o !== 'object' || !(last in o)) throw new Error(`--set: в config.js нет ${where}`);
  o[last] = Number.isNaN(Number(raw)) ? raw : Number(raw);
}
const W = GUILD.war, CH = GUILD.chest;

const { openDb, loadUser, saveUser } = await import('../server/db.js');
const { makeApi } = await import('../server/api.js');
const { GameError } = await import('../server/game/user.js');
const { CARD } = await import('../server/cards.js');

const db = openDb(':memory:');
const api = makeApi({ db, env: { DEV: '1' } });
const THROWN = [], REFUSED = {};
let today = 1 - WARM;

// quiet — отказ ожидаем (правило Испытания, нет места в лавке): не считать его неожиданным
async function call(p, name, body = {}, quiet = false) {
  const req = { headers: { 'x-dev-user': String(p.id) } };
  let r;
  // отказ игроку (GameError) — обычный ответ; всё остальное — ошибка сервера, на ней день проверки падает
  try { r = await api.handle(name, req, body); } catch (e) { if (!(e instanceof GameError)) THROWN.push(`${name}: ${e.stack || e.message}`); r = { ok: false, error: e.message }; }
  if (r.me) { p.me = r.me; p.registered = true; }
  if (!r.ok && !quiet) { const k = `${name}: ${String(r.error).replace(/\d+/g, 'N')}`; REFUSED[k] = (REFUSED[k] || 0) + 1; }
  return r;
}
const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };

// ---------- игроки ----------
// Привычки — из sim-week.js (сессии по часам, боёв за сессию, доля искр в прокачку) плюс гильдейские: war — с какой
// вероятностью игрок атакует в битве, drop — бросает начатую атаку, trials — попыток Испытаний в день, churnWeek —
// бросает игру за неделю (у тех, кто дошёл до гильдии, уход ниже, чем у новичков в sim-week).
// eager — с какой вероятностью игрок тратит атаку в тот же заход, когда увидел битву (иначе откладывает до следующего
// захода; в последние сутки окна бьёт сразу). Это допущение: от него зависит, когда битва «решается», но не её итог.
const TYPES = {
  casual:   { label: 'залётный', sessions: [19], battles: 4, trials: 1, tasks: 0.5, upgradeShare: 0.3, churnWeek: 0.12, war: 0.55, eager: 0.5, drop: 0.08, shop: 1 },
  regular:  { label: 'обычный', sessions: [9, 20], battles: 5, trials: 2, tasks: 1, upgradeShare: 0.5, churnWeek: 0.05, war: 0.78, eager: 0.6, drop: 0.04, shop: 2 },
  hardcore: { label: 'задрот', sessions: [8, 14, 22], battles: 8, trials: 4, tasks: 1, upgradeShare: 0.5, churnWeek: 0.02, war: 0.94, eager: 0.85, drop: 0.01, shop: 4 },
  payer:    { label: 'донатер', sessions: [10, 21], battles: 5, trials: 4, tasks: 1, upgradeShare: 0.5, churnWeek: 0.01, war: 0.92, eager: 0.75, drop: 0.02, shop: 4,
              buys: { 1: ['starter', 'p500'], 3: ['p1000'], 14: ['p500'], 24: ['p500'], 34: ['p500'] } },
  // «пустышка» — второй аккаунт ради наград гильдии: качается до 3-го уровня и дальше только заходит и бьёт раз в битве
  alt:      { label: 'пустышка', sessions: [20], battles: 0, warmBattles: 5, trials: 0, tasks: 0, upgradeShare: 0, churnWeek: 0, war: 1, eager: 1, drop: 0, shop: 4, alt: true },
};
const WHALE = { 1: ['starter', 'p2500'], 4: ['p2500'], 14: ['p2500'], 24: ['p2500'], 34: ['p2500'] };

// Гильдии подобраны под вопросы (tools/prompts/guild-month-test.md): отрыв сильных, типичная, маленькая сильная,
// большая слабая, «один тащит», угасающая, две равные (контроль), новая со второй недели, двое, «ферма» с пустышками.
const WORLDS = {
  full: {
    guilds: [
      { key: 'top', name: 'Вершина', mix: { payer: 5, hardcore: 7 }, whale: 1 },
      { key: 'mid', name: 'Середина', mix: { regular: 8, casual: 2 } },
      { key: 'small', name: 'Кулак', mix: { payer: 2, hardcore: 2 } },
      { key: 'crowd', name: 'Толпа', mix: { casual: 6, regular: 6 } },
      { key: 'carry', name: 'Один тащит', mix: { payer: 1, casual: 3, regular: 3 }, whale: 1 },
      { key: 'fade', name: 'Закат', mix: { regular: 5, casual: 4 }, fade: true },
      { key: 'twinA', name: 'Близнецы А', mix: { regular: 4, hardcore: 3, payer: 1 } },
      { key: 'twinB', name: 'Близнецы Б', mix: { regular: 4, hardcore: 3, payer: 1 } },
      { key: 'late', name: 'Новая', mix: { hardcore: 1, regular: 3, casual: 2 }, createDay: 10 },
      { key: 'duo', name: 'Двое', mix: { regular: 2 } },
      { key: 'farm', name: 'Ферма', mix: { payer: 1, alt: 2 } },
    ],
    free: { casual: 10, regular: 12, hardcore: 6, payer: 2 },
    scripts: true,
  },
  smoke: {
    guilds: [
      { key: 'twinA', name: 'Близнецы А', mix: { regular: 3, hardcore: 2, payer: 1 } },
      { key: 'twinB', name: 'Близнецы Б', mix: { regular: 3, hardcore: 2, payer: 1 } },
    ],
    free: { casual: 3, regular: 4, hardcore: 2 },
    scripts: false,
  },
};
// all12 — те же гильдии, но в каждой 12 человек (состав растянут в тех же долях): что меняют одинаковые размеры
WORLDS.all12 = { ...WORLDS.full, guilds: WORLDS.full.guilds.filter((g) => !['duo', 'farm'].includes(g.key)).map((g) => {
  const total = Object.values(g.mix).reduce((a, b) => a + b, 0), mix = {};
  let left = 12;
  Object.entries(g.mix).forEach(([t, n], i, all) => { const k = i === all.length - 1 ? left : Math.max(1, Math.round((n / total) * 12)); mix[t] = k; left -= k; });
  return { ...g, mix };
}) };
const WORLD = WORLDS[WORLD_NAME] || (() => { throw new Error(`нет мира ${WORLD_NAME}`); })();

const players = [], P = {};
let nextId = 100;
const mk = (type, extra = {}) => {
  const p = { id: nextId++, type, t: TYPES[type], active: true, age: 0, gkey: null, battles: { win: 0, loss: 0 },
    flow: { tokWar: 0, tokWin: 0, tokLoss: 0, tokChest: 0, tokShop: 0, itWar: 0, itWin: 0, itLoss: 0, itChest: 0, itShop: 0, sewn: 0, won: 0, lost: 0, draw: 0,
      chests: [], firstItem: null, first7: null, first10: null, news: [], acts: [] },
    warPlan: {}, claimed: new Set(), chestWeeks: new Set(), shopGot: {}, daily: [], ...extra };
  players.push(p);
  P[p.id] = p;
  return p;
};
const GUILDS = WORLD.guilds.map((g) => ({ ...g, id: null, members: [], createDay: g.createDay || 1, createdOn: null, leader: null }));
for (const g of GUILDS) {
  let whales = g.whale || 0;
  for (const [type, n] of Object.entries(g.mix)) for (let k = 0; k < n; k++) {
    const p = mk(type, { gkey: g.key });
    if (type === 'payer' && whales-- > 0) p.t = { ...p.t, buys: WHALE, whale: true };
    g.members.push(p);
  }
  const rank = ['payer', 'hardcore', 'regular', 'casual', 'alt'];
  g.leader = [...g.members].sort((a, b) => rank.indexOf(a.type) - rank.indexOf(b.type))[0];
}
for (const [type, n] of Object.entries(WORLD.free)) for (let k = 0; k < n; k++) mk(type);
const byKey = Object.fromEntries(GUILDS.map((g) => [g.key, g]));
const EVENTS = []; // что случилось по сценарию: { day, what }
const note = (what) => EVENTS.push({ day: today, what });

// ---------- мозг игрока (как в sim-week.js) ----------
const unlocked = (me) => Object.entries(me.cards).filter(([, e]) => e.unlocked);
const countBy = (me) => { const out = Object.fromEntries(RARITIES.map((r) => [r, 0])); for (const [id] of unlocked(me)) out[CARD[id].rarity]++; return out; };
async function rebuildTeam(p) {
  const list = unlocked(p.me).map(([id, e]) => ({ id, b: e.stats.beauty, r: RARITIES.indexOf(CARD[id].rarity) })).sort((a, b) => b.b - a.b).slice(0, 5);
  if (list.length < 5) return;
  const ids = list.map((x) => x.id);
  const captain = [...list].sort((a, b) => b.r - a.r || b.b - a.b)[0].id;
  if (ids.join() !== p.me.team.ids.join() || captain !== p.me.team.captain) await call(p, 'team', { ids, captain });
}
async function resolveClaims(p) {
  for (let guard = 0; guard < 20 && p.me.claims.length; guard++) {
    const c = p.me.claims[0];
    const opts = c.options.map((id) => ({ id, e: p.me.cards[id] })).sort((a, b) => (a.e?.unlocked ? 1 : 0) - (b.e?.unlocked ? 1 : 0) || (b.e?.shards || 0) - (a.e?.shards || 0));
    const r = await call(p, 'claim/resolve', { claimId: c.id, cardId: opts[0].id });
    if (!r.ok) break;
  }
}
async function upgrade(p, budget) {
  for (const id of p.me.team.ids) for (let g = 0; g < 5; g++) {
    const e = p.me.cards[id];
    if (!e?.starNeed || e.shards < e.starNeed) break;
    if (!(await call(p, 'card/star', { id }, true)).ok) break;
  }
  let spent = 0;
  for (let g = 0; g < 400; g++) {
    const team = p.me.team.ids.map((id) => ({ id, e: p.me.cards[id] })).filter((x) => x.e.nextCost).sort((a, b) => a.e.stats.beauty - b.e.stats.beauty);
    const t = team.find((x) => x.e.nextCost <= Math.min(p.me.iskry - (p.reserve || 0), budget - spent));
    if (!t) break;
    const before = p.me.iskry;
    if (!(await call(p, 'card/level', { id: t.id, n: 1 }, true)).ok) break;
    spent += before - p.me.iskry;
  }
}
async function pulls(p) {
  for (let g = 0; g < 50; g++) {
    const me = p.me;
    let kind = null, n = 0;
    if (me.tickets.verse >= 10) { kind = 'verse'; n = 10; } else if (me.tickets.verse >= 1) { kind = 'verse'; n = 1; }
    else if (me.tickets.std >= 10) { kind = 'std'; n = 10; } else if (me.tickets.std >= 1) { kind = 'std'; n = 1; }
    else if (me.iskry - (p.reserve || 0) >= GACHA.cost10) { kind = 'verse'; n = 10; }
    if (!kind) break;
    if (!(await call(p, 'pull', { kind, count: n }, true)).ok) break;
  }
}
async function spend(p) {
  if (p.t.alt) return;
  await rebuildTeam(p);
  await upgrade(p, Math.max(0, p.me.iskry - (p.reserve || 0)) * p.t.upgradeShare);
  await pulls(p);
  await rebuildTeam(p);
  await upgrade(p, Infinity);
  await rebuildTeam(p);
}

// ---------- бои ----------
const wornOf = (me) => (me ? me.team.ids.reduce((n, id) => n + Object.keys(me.cards[id]?.it || {}).length, 0) : 0);
const ARENA = [], TRIALS = [], ATTACKS = [], DUELS = [], ABYSS_LOG = [];
async function playOut(p, b) {
  for (let g = 0; g < 60 && b && !b.result; g++) {
    const r = await call(p, 'battle/act', { battleId: b.id, action: { type: 'auto' } });
    if (!r.ok) return null;
    b = r.data;
  }
  return b?.result ? b : null;
}
// недоигранный бой (брошенная атака в битве гильдий): сервер уже доиграл пропущенные ходы или доигрываем сами
async function finishPending(p) {
  const r = await call(p, 'battle/current', {}, true);
  if (r.ok && r.data && !r.data.result) await playOut(p, r.data);
}
async function battle(p) {
  let r = await call(p, 'battle/start', {}, true);
  if (!r.ok) return;
  const b = await playOut(p, r.data);
  fakeNow += 20e3;
  if (!b || b.opp?.kind === 'gwar' || b.result.gwar) return;
  b.result.win ? p.battles.win++ : p.battles.loss++;
  if (today >= 1 && b.opp.rating && b.opp.myRating) {
    const opp = b.opp.kind === 'player' ? P[b.opp.id] : null;
    ARENA.push({ d: today, id: p.id, t: p.type, w: b.result.win ? 1 : 0, k: Math.round((b.opp.rating / b.opp.myRating) * 1000) / 1000,
      bot: b.opp.kind === 'bot' ? 1 : 0, mi: wornOf(p.me), oi: opp ? wornOf(opp.me) : -1, turns: b.state.turn });
  }
}
// Испытания: ступень — самая высокая открытая, до ориентира силы которой игроку не хватает не больше ~10% (поражение
// энергию не тратит — пробовать ступень повыше выгодно); после поражения — ступенью ниже.
// Правило «только такой-то стиль» и «без Mythic» — команда собирается из подходящих карт, не набралось пяти — пропуск.
const TRY = 1.12;
async function trials(p) {
  if (p.me.abyss?.on) return abyssTries(p); // Испытания закрыты Бездной (03.12.2026) — те же попытки идут в её залы
  if (!p.me.trials?.open || !p.t.trials) return;
  const v = (await call(p, 'trials', {}, true)).data;
  if (!v) return;
  const rule = v.queen.rule || {};
  const fits = (id) => (rule.kind === 'only' ? CARD[id].style === rule.style : rule.kind === 'noMythic' ? CARD[id].rarity !== 'mythic' : true);
  let ids = p.me.team.ids, captain = p.me.team.captain;
  if (!ids.every(fits)) {
    const list = unlocked(p.me).filter(([id]) => fits(id)).map(([id, e]) => ({ id, b: e.stats.beauty })).sort((a, b) => b.b - a.b).slice(0, 5);
    if (list.length < 5) { p.trialSkip = (p.trialSkip || 0) + 1; return; }
    ids = list.map((x) => x.id); captain = ids[0];
  }
  const power = ids.reduce((s, id) => s + p.me.cards[id].stats.beauty, 0);
  const open = v.steps.filter((s) => s.open);
  let step = (open.filter((s) => s.power <= power * TRY).pop() || open[0]).n;
  for (let k = 0; k < p.t.trials; k++) {
    const r = await call(p, 'trials/start', { step, ids, captain }, true);
    if (!r.ok) break;
    const b = await playOut(p, r.data);
    fakeNow += 20e3;
    if (!b) break;
    const ref = v.steps[step - 1].power;
    if (today >= 1) TRIALS.push({ d: today, id: p.id, t: p.type, step, w: b.result.win ? 1 : 0, r: Math.round((power / ref) * 100) / 100, it: wornOf(p.me) });
    if (!b.result.win) step = Math.max(1, step - 1);
    else if (v.steps[step]?.power <= power * TRY) step = Math.min(v.steps.length, step + 1);
  }
}

// Бездна (game/abyss.js): столько же попыток в день, сколько было в Испытаниях. Забег по этажу (05.12.2026): идёт забег — бой
// в его зале (Дар Бездны — первый из предложенных); нет — с первого зала первого открытого этажа, где звёзд меньше девяти (на IV
// этаже — первая половина, пока в её залах звёзд меньше трёх, потом вторая). Команда забега — пять сильнейших под печать этажа.
// Победа даёт гильдии те же очки, что победа в Испытании (trialWin, не больше trialPerDay в день). Бои — в «abyss» вывода
// (зал 1–12, победа, сила к ориентиру); отчёт guild-month-report.js их пока не разбирает — разделы Испытаний при Бездне пусты.
const starsOf = (m) => (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1);
async function abyssTries(p) {
  if (!p.me.abyss?.open || !p.t.trials) return;
  for (let k = 0; k < p.t.trials; k++) {
    let v = (await call(p, 'abyss', {}, true)).data;
    if (!v) return;
    let F = null, h = 0, run = null;
    for (const fl of v.floors) { const i = fl.runs.findIndex(Boolean); if (i >= 0) { F = fl; h = i; run = fl.runs[i]; break; } }
    if (run?.offer) {
      const g = await call(p, 'abyss/gift', { f: F.f, ...(F.runs.length > 1 ? { h } : {}), gift: run.offer[0].id }, true);
      if (!g.ok) break;
      v = g.data;
      F = v.floors[F.f];
      run = F.runs[h];
    }
    let body, power, R;
    if (run) {
      R = F.rooms.find((r) => r.n === run.room);
      body = { room: R.n, ...(R.parts.length > 1 ? { half: h } : {}) };
      power = run.ids.reduce((sum, id) => sum + (p.me.cards[id]?.stats?.beauty || 0), 0);
    } else {
      F = v.floors.find((fl) => fl.rooms[0].open && fl.rooms.some((r) => starsOf(r.stars) < 3));
      if (!F) return;
      R = F.rooms[0];
      h = R.parts.length > 1 && F.rooms.every((r) => starsOf(r.halves?.[0]?.m || 0) >= 3) ? 1 : 0;
      const seal = F.seal || {};
      const fits = (id) => (seal.kind === 'only' ? CARD[id].style === seal.style : seal.kind === 'noMythic' ? CARD[id].rarity !== 'mythic' : true);
      // сколько тянок должны подходить под печать: «Не меньше 2 …» — две (05.12.2026), «Без Mythic» — все пять; остальные — сильнейшие
      const min = seal.kind === 'only' ? Math.min(5, seal.min ?? 5) : seal.kind === 'noMythic' ? 5 : 0;
      const all = unlocked(p.me).map(([id, e]) => ({ id, b: e.stats.beauty })).sort((a, b) => b.b - a.b);
      const need = all.filter((x) => fits(x.id)).slice(0, min);
      const list = need.length < min ? [] : [...need, ...all.filter((x) => !need.includes(x)).slice(0, 5 - min)].sort((a, b) => b.b - a.b);
      if (list.length < 5) { p.trialSkip = (p.trialSkip || 0) + 1; return; }
      const ids = list.map((x) => x.id);
      body = { room: R.n, ...(R.parts.length > 1 ? { half: h } : {}), ids, captain: ids[0] };
      power = list.reduce((sum, x) => sum + x.b, 0);
    }
    const r = await call(p, 'abyss/start', body, true);
    if (!r.ok) break;
    const b = await playOut(p, r.data);
    fakeNow += 20e3;
    if (!b) break;
    const ref = R.parts[h].power || power;
    if (today >= 1) ABYSS_LOG.push({ d: today, id: p.id, t: p.type, room: R.n, half: h, w: b.result.win ? 1 : 0, r: Math.round((power / ref) * 100) / 100, it: wornOf(p.me) });
  }
}

// ---------- вещи ----------
const KIND_ORDER = ['ear', 'neck', 'cape', 'shoes']; // по пользе в бою: Шарм, Харизма, Стиль, шанс «Ослепительно»
const gained = (p, n = 1) => { if (p.flow.firstItem === null) p.flow.firstItem = today; p.flow.news.push(today); return n; };
// день, когда у игрока было дело в гильдии: атака, награда, сундук, лавка, вещь, дружеский бой, обмен
const act = (p) => { if (p.flow.acts[p.flow.acts.length - 1] !== today) p.flow.acts.push(today); };
async function dressUp(p, depth = 0) {
  if (!p.me.items?.n) return;
  const inTeam = new Set(p.me.team.ids);
  for (const [id, e] of Object.entries(p.me.cards)) if (e.it && !inTeam.has(id)) for (const k of Object.keys(e.it)) await call(p, 'item/off', { card: id, kind: k });
  for (let guard = 0; guard < 40; guard++) {
    const free = p.me.items.free;
    const team = p.me.team.ids.map((id) => ({ id, e: p.me.cards[id], slots: ITEMS.slots[CARD[id].rarity] || 0 })).filter((x) => x.slots).sort((a, b) => b.e.stats.beauty - a.e.stats.beauty);
    let todo = null;
    for (const c of team) {
      const it = c.e.it || {};
      for (const k of KIND_ORDER) {
        const best = [3, 2, 1].find((q) => (free[k]?.[q - 1] || 0) > 0);
        if (best && ((it[k] && best > it[k]) || (!it[k] && Object.keys(it).length < c.slots))) { todo = { card: c.id, kind: k, q: best }; break; }
      }
      if (todo) break;
    }
    if (!todo || !(await call(p, 'item/wear', todo)).ok) break;
    act(p);
  }
  let sewn = false;
  for (const k of KIND_ORDER) for (const q of [1, 2]) for (let g = 0; g < 9 && (p.me.items.free[k]?.[q - 1] || 0) >= 3; g++) {
    if (!(await call(p, 'item/sew', { kind: k, q })).ok) break;
    p.flow.sewn++; sewn = true; act(p);
  }
  if (sewn && depth < 2) await dressUp(p, depth + 1);
}

// ---------- гильдия: вступить, битва, сундук, лавка ----------
async function ensureGuild(p) {
  const g = p.gkey && byKey[p.gkey];
  if (!g || p.me.guild || today < g.createDay) return;
  if (g.leader === p && !g.id) {
    if (p.me.level < GUILD.createLevel) { edit(p.id, (u) => { u.level = GUILD.createLevel; }); note(`главе «${g.name}» (${p.t.label}) уровень ${GUILD.createLevel} выдан: своего не хватило (${p.me.level})`); await call(p, 'me'); }
    if (p.me.iskry < GUILD.createCost) return; // копит: reserve держит искры с разогрева
    const r = await call(p, 'guild/create', { name: g.name, emblem: 'star:pink', about: '', entry: 'open' });
    if (r.ok) { g.id = r.data.view?.guild?.id ?? r.data.created; g.createdOn = today; p.reserve = 0; await call(p, 'me'); }
  } else if (g.id) {
    const r = await call(p, 'guild/join', { id: g.id }, true);
    if (r.ok) {
      // исключённый перед битвой (--trim) не должен вернуться в ту же гильдию раньше срока: она начала битву без него
      // (битва в тот день могла и не начаться — в составе не набралось minMembers человек: тогда возврат законный)
      const t = TRIMMED[p.id];
      if (t && t.gid === g.id && fakeNow < t.at + (GUILD.rejoinSameDays || 0) * DAY) {
        if (db.prepare('SELECT 1 FROM guild_wars WHERE (a_id = ? OR b_id = ?) AND starts_at > ? AND starts_at <= ?').get(g.id, g.id, t.at, fakeNow)) throw new Error(`день ${today}: исключённый перед битвой игрок ${p.id} вернулся в гильдию раньше срока`);
        BACK.free++;
      }
      await call(p, 'me');
    } else if (/начала битву без тебя/.test(String(r.error))) BACK.refused++;
  }
}
// кого бить: слабейший из доступных, ближайший по силе (не сильнее +10%), случайный
function pickTarget(p, w) {
  const can = w.them.members.filter((m) => m.can);
  if (!can.length) return null;
  const mode = TARGET === 'mix' ? (p.type === 'casual' ? 'random' : 'weak') : TARGET;
  if (mode === 'random') return pick(can);
  const sorted = [...can].sort((a, b) => a.power - b.power);
  if (mode === 'weak') return sorted[0];
  const mine = p.me.power;
  return sorted.filter((m) => m.power <= mine * 1.1).pop() || sorted[0];
}
async function warAttacks(p) {
  let v = (await call(p, 'guild/war')).data;
  let w = v?.war;
  if (!w || !w.active || !w.me.in) return;
  if (p.warPlan[w.id] === undefined) {
    let n = p.t.alt ? 1 : rnd() < (PART ?? p.t.war) ? (rnd() < 0.85 ? W.attacks : 1) : 0;
    // «слабые не бьют»: у гильдии людей больше, чем у соперника, — лишние по силе снизу пропускают битву
    if (WEAKSKIP && w.us.members.length > w.them.members.length) {
      const order = [...w.us.members].sort((a, b) => a.power - b.power).map((m) => m.id);
      if (order.indexOf(p.id) < w.us.members.length - w.them.members.length) n = 0;
    }
    p.warPlan[w.id] = n;
  }
  const lastDay = w.endsAt - fakeNow < 26 * HOUR; // последние сутки окна: откладывать больше некуда
  for (let made = w.me.attacks.length; made < p.warPlan[w.id] && w.me.left > 0; made++) {
    if (!lastDay && rnd() > p.t.eager) break; // отложил до следующего захода
    const t = pickTarget(p, w);
    // хотел атаковать, а целей не осталось: по каждому сопернику уже сделан весь предел атак этой битвы
    if (!t) { ATTACKS.push({ war: w.id, by: p.id, t: p.type, none: p.warPlan[w.id] - made }); p.warPlan[w.id] = made; break; }
    const r = await call(p, 'guild/war/attack', { to: t.id });
    if (!r.ok) break;
    act(p);
    fakeNow += 30e3;
    // бросил бой и вышел из игры: в этот заход больше не играет, бой доиграет сервер автоходом без навыков
    if (rnd() < p.t.drop) { ATTACKS.push({ war: w.id, by: p.id, to: t.id, t: p.type, drop: 1 }); p.me.guild.war = null; p.dropped = true; break; }
    const b = await playOut(p, r.data);
    if (b?.result?.gwar) ATTACKS.push({ war: w.id, by: p.id, to: t.id, t: p.type, pts: b.result.gwar.pts, kos: b.result.gwar.kos, win: b.result.win ? 1 : 0, turns: b.state.turn,
      kr: t.power ? Math.round((p.me.power / t.power) * 100) / 100 : null });
    v = (await call(p, 'guild/war')).data; w = v.war;
  }
}
async function warClaim(p) {
  const r = await call(p, 'guild/war/claim', {}, true);
  if (!r.ok) return;
  for (const x of r.data.rewards) {
    if (p.claimed.has(x.war)) throw new Error(`награда за битву ${x.war} выдана дважды игроку ${p.id}`);
    p.claimed.add(x.war);
    const lost = x.result === 'loss';
    p.flow[lost ? 'lost' : x.result === 'draw' ? 'draw' : 'won']++;
    p.flow.tokWar += x.tokens; p.flow[lost ? 'tokLoss' : 'tokWin'] += x.tokens;
    if (x.item) { p.flow.itWar += gained(p); p.flow[lost ? 'itLoss' : 'itWin']++; } else p.flow.news.push(today);
    act(p);
  }
}
async function loot(p) {
  const g = p.me.guild;
  if (g.chest) {
    const v = (await call(p, 'guild/loot')).data;
    const last = v?.chest?.last;
    if (last && !last.claimed) {
      if (last.mine < CH.minPoints) throw new Error(`сундук предложен игроку ${p.id} с ${last.mine} очками`);
      const r = await call(p, 'guild/chest/claim');
      if (r.ok) {
        const wk = weekKey(fakeNow);
        if (p.chestWeeks.has(wk)) throw new Error(`сундук открыт дважды за неделю: игрок ${p.id}`);
        p.chestWeeks.add(wk);
        p.flow.tokChest += r.data.chest.tokens; p.flow.chests.push({ d: today, tier: r.data.chest.tier, tokens: r.data.chest.tokens, item: r.data.chest.item ? 1 : 0 });
        if (r.data.chest.item) p.flow.itChest += gained(p); else p.flow.news.push(today);
        act(p);
      }
    }
  }
  // лавка: что нужнее (каких вещей меньше) — первым; залётный берёт одну вещь в неделю, остальные — по привычке типа
  if (g.level >= GUILD.shop.places[0] && p.me.gtok >= Math.min(...GUILD.shop.price)) {
    const wk = weekKey(fakeNow);
    const got = (p.shopGot[wk] ||= []);
    if (got.length >= p.t.shop) return;
    const v = (await call(p, 'guild/loot')).data;
    const have = (k) => (p.me.items.have[k] || []).reduce((a, b) => a + b, 0);
    for (const pl of v.shop.places.filter((x) => x.open && !x.bought).sort((a, b) => have(a.kind) - have(b.kind))) {
      if (got.length >= p.t.shop || p.me.gtok < pl.price) continue;
      const r = await call(p, 'guild/shop/buy', { i: pl.i });
      if (!r.ok) continue;
      if (got.includes(pl.i)) throw new Error(`лавка: место ${pl.i} куплено дважды за неделю игроком ${p.id}`);
      got.push(pl.i);
      p.flow.tokShop += r.data.bought.price; p.flow.itShop += gained(p);
      act(p);
    }
  }
}
async function guildSession(p) {
  await ensureGuild(p);
  const g = p.me.guild;
  if (!g) return;
  await call(p, 'guild'); // страница гильдии: переход главенства, украшения уровней
  if (g.war?.on && g.war.left > 0) await warAttacks(p);
  if (p.me.guild?.war && !p.me.guild.war.on && p.me.guild.war.claim) await warClaim(p);
  if (p.me.guild) await loot(p);
  await dressUp(p);
}

// ---------- сессия ----------
async function session(p, first, firstOfDay) {
  await call(p, 'me');
  if (first) {
    await call(p, 'dev/grant', { autoBattle: true });
    if (rnd() < 0.85) { await call(p, 'tutorial/gift'); await call(p, 'tutorial/done'); } else await call(p, 'tutorial/skip');
  }
  await finishPending(p);
  if (p.me.login.canClaim) await call(p, 'login/claim');
  for (const n of p.me.newbie) if (n.ready && !n.claimed) await call(p, 'newbie/claim', { day: n.day }, true);
  if (firstOfDay && p.t.buys?.[p.age]) for (const pack of p.t.buys[p.age]) await call(p, 'stars/dev-buy', { pack }, true);
  if (fakeNow >= p.me.freePullReadyAt) await call(p, 'free-pull', {}, true);
  const shop = await call(p, 'shop', {}, true);
  if (shop.ok && shop.data.slots[0] && !shop.data.slots[0].bought) await call(p, 'shop/buy', { i: 0 }, true);
  await resolveClaims(p);
  await spend(p);
  if (today >= 1) await guildSession(p);
  if (p.dropped) { p.dropped = false; return; }
  const n = today < 1 && p.t.warmBattles ? (p.me.level < GUILD.joinLevel ? p.t.warmBattles : 0) : p.t.battles;
  for (let k = 0; k < n; k++) await battle(p);
  if (firstOfDay) await trials(p);
  await resolveClaims(p);
  for (const t of p.me.tasks.list) if (t.progress >= t.goal && !t.claimed && rnd() < p.t.tasks + 0.001) await call(p, 'task/claim', { id: t.id }, true);
  if (p.me.tasks.allReady) await call(p, 'task/claim', { id: 'all' }, true);
  await resolveClaims(p);
  await spend(p);
  if (today >= 1 && p.me.guild) await dressUp(p);
}

// ---------- вечер: дружеские бои и обмен (часть «б») ----------
// режимы — какие есть в игре (с 16.11.2026: «Зеркало», «Выбор карт», «2 на 2»; карты у сторон равные)
const MODES = GUILD.duel.modes;
async function duel(g, mode, ps) {
  const rule = undefined; // режима «Правило» с 16.11.2026 нет; поле осталось в записи боя для прежних отчётов
  const [a, b, c, d] = ps;
  fakeNow += 2e3;
  let r = await call(a, 'guild/duel/post', { mode, rule }, true);
  if (!r.ok) return DUELS.push({ d: today, g: g.key, mode, rule, fail: r.error });
  const id = r.data.duels.find((x) => x.mine)?.id;
  let bt = null;
  if (mode === 'duo') {
    for (const [p, side] of [[b, 'a'], [c, 'b'], [d, 'b']]) { r = await call(p, 'guild/duel/join', { id, side }, true); if (!r.ok) break; bt = r.data.battle || null; }
  } else {
    r = await call(b, 'guild/duel/join', { id }, true);
    bt = r.ok ? r.data.battle || null : null;
    // «Выбор карт»: общее поле, берут по очереди — каждый в свой ход берёт наугад из того, что ему можно взять, пока
    // не начнётся бой; вид боя берём у принявшего
    if (r.ok && r.data.draft) {
      let started = false;
      for (let k = 0; k < 60 && !started; k++) {
        const p = k % 2 ? a : b;
        const w = await call(p, 'guild/duel/wait', {}, true);
        if (!w.ok || w.data.state === 'none') { r = { ok: false, error: w.error || 'выбор карт отменён' }; break; }
        if (w.data.state === 'battle') { started = true; break; }
        const v = w.data.draft;
        if (v.turn !== 'me') continue;
        const have = (rar) => v.picks.filter((x) => x.by === 'me' && CARD[x.id].rarity === rar).length;
        const free = v.pool.filter((id) => !v.picks.some((x) => x.id === id) && have(CARD[id].rarity) < v.take[CARD[id].rarity]);
        const x = await call(p, 'guild/duel/pick', { id: pick(free), n: v.picks.length }, true);
        if (!x.ok || x.data.gone) { r = x.ok ? { ok: false, error: 'выбор карт отменён' } : x; break; }
        started = !!x.data.battle;
      }
      if (started) bt = (await call(b, 'guild/duel/wait', {}, true)).data?.battle || null;
    }
  }
  if (!bt) { await call(a, 'guild/duel/leave', {}, true); return DUELS.push({ d: today, g: g.key, mode, rule, fail: r.error || 'не собрался' }); }
  // чей ход первый: у принявшего (он видит себя стороной A) active 'A' — первым ходит он
  const first = bt.state.active === 'A' ? 'joiner' : 'poster';
  let res = null;
  for (let round = 0; round < 200 && !res; round++) for (const p of ps.slice(0, mode === 'duo' ? 4 : 2)) {
    r = await call(p, 'battle/act', { battleId: bt.id, action: { type: 'auto' } }, true);
    if (r.ok && r.data.result) { res = { p, result: r.data.result, turn: r.data.state.turn }; break; }
  }
  fakeNow += 30e3;
  if (!res) return DUELS.push({ d: today, g: g.key, mode, rule, fail: 'не доигран' });
  const posterSide = mode === 'duo' ? [a, b] : [a];
  const posterWon = posterSide.includes(res.p) ? !!res.result.win : !res.result.win;
  for (const p of ps.slice(0, mode === 'duo' ? 4 : 2)) act(p);
  DUELS.push({ d: today, g: g.key, mode, rule, first, posterWon: posterWon ? 1 : 0, firstWon: (first === 'poster') === posterWon ? 1 : 0, turns: res.turn, reason: res.result.reason });
}
const TRADE = { posted: 0, taken: 0, fee: 0, blocks: {} };
async function trade(p) {
  const v = (await call(p, 'guild/ads', {}, true)).data;
  if (!v) return;
  const open = v.ads.filter((a) => !a.mine && !a.gone);
  for (const a of open.filter((x) => x.block)) { const k = a.block.replace(/\d+/g, 'N'); TRADE.blocks[k] = (TRADE.blocks[k] || 0) + 1; }
  const can = open.find((a) => !a.block);
  if (can) { const before = p.me.iskry; if ((await call(p, 'guild/ad/take', { id: can.id }, true)).ok) { TRADE.taken++; TRADE.fee += before - p.me.iskry; act(p); } return; }
  if (!v.left) return;
  for (const rarity of ['epic', 'rare', 'common']) {
    const mine = (await call(p, 'guild/ad/options', { rarity }, true)).data?.mine || [];
    const give = mine.map((x) => x.id ?? x).find((id) => p.me.cards[id]?.unlocked);
    if (!give) continue;
    // хочет ту же редкость: тянку, до открытия которой ближе всего
    const want = Object.keys(CARD).filter((id) => CARD[id].rarity === rarity && !CARD[id].special && id !== give && !p.me.cards[id]?.unlocked)
      .sort((x, y) => (p.me.cards[y]?.shards || 0) - (p.me.cards[x]?.shards || 0))[0];
    if (want && (await call(p, 'guild/ad/post', { give, want }, true)).ok) { TRADE.posted++; act(p); return; }
  }
}
async function evening() {
  for (const g of GUILDS) {
    if (!g.id) continue;
    const on = g.members.filter((p) => p.active && p.me?.guild?.id === g.id && !p.t.alt);
    if (on.length >= 2 && rnd() < 0.6) {
      const mode = MODES[(today + g.members.length) % MODES.length];
      const ps = [...on].sort(() => rnd() - 0.5);
      if (mode !== 'duo' || ps.length >= 4) await duel(g, mode, ps);
    }
    for (const p of on) if (rnd() < (p.type === 'casual' ? 0.05 : 0.15)) await trade(p);
  }
}

// ---------- «обрезка состава» (--trim=ключи гильдий): глава за час до начала битвы исключает слабейшую треть ----------
// Исключённые возвращаются через сутки (пауза после исключения) — уже после начала битвы, в состав этой битвы не
// попадают: по ним не бьют, их атаки не тянут среднее вниз, а очки в сундук они приносят в остальные дни.
// С 16.11.2026 гильдия, начавшая битву без игрока, закрыта для него на GUILD.rejoinSameDays дней от ухода: «карусель»
// больше не выходит — исключённые остаются без гильдии (TRIMMED — кого, откуда и когда исключили; BACK.refused —
// сколько раз им отказали в возврате). Как было — --set=GUILD.rejoinSameDays=0.
const TRIM = new Set(String(OPT.trim || '').split(',').filter(Boolean));
// (BACK.free — сколько раз исключённый вернулся, потому что битва у гильдии в тот день так и не началась)
const TRIMMED = {}, BACK = { refused: 0, free: 0 };
let trimmed = 0;
async function trim(day, dayStart) {
  if (!TRIM.size || ![2, 5].includes(((day - 1) % 7) + 1)) return; // день 1 — понедельник: битвы начинаются на 2-й и 5-й день недели
  fakeNow = Math.max(fakeNow, dayStart + 11 * HOUR);
  for (const key of TRIM) {
    const g = byKey[key];
    if (!g?.id) continue;
    const lead = P[db.prepare('SELECT leader_id FROM guilds WHERE id = ?').get(g.id)?.leader_id];
    if (!lead) continue;
    const rows = db.prepare('SELECT m.user_id AS id FROM guild_members m JOIN users u ON u.id = m.user_id WHERE m.guild_id = ? ORDER BY u.mpow, u.id').all(g.id).filter((r) => r.id !== lead.id);
    for (const r of rows.slice(0, Math.floor((rows.length + 1) / 3))) if ((await call(lead, 'guild/kick', { user: r.id }, true)).ok) { trimmed++; TRIMMED[r.id] = { gid: g.id, at: fakeNow }; }
  }
}

// ---------- сценарий: то, что надо проверить нарочно (tools/prompts/guild-month-test.md, раздел «З») ----------
const SCRIPT = {};
const freeOne = (type, n = 0) => players.filter((p) => !p.gkey && p.type === type && p.active)[n];
async function scripted(day, when) {
  if (!WORLD.scripts) return;
  const mid = byKey.mid, crowd = byKey.crowd, fade = byKey.fade;
  // день 3, среда: новичок вступает посреди битвы — атаковать в ней не должен
  if (day === 3 && when === 'noon' && mid.id) {
    const p = (SCRIPT.joiner = freeOne('regular'));
    fakeNow = Math.max(fakeNow, DAY0 + 2 * DAY + 13 * HOUR);
    await call(p, 'me');
    const r = await call(p, 'guild/join', { id: mid.id }, true);
    const w = (await call(p, 'guild/war', {}, true)).data?.war;
    const t = w?.them.members[0];
    const a = t ? await call(p, 'guild/war/attack', { to: t.id }, true) : { ok: false, error: 'битвы нет' };
    if (a.ok) throw new Error('вступивший после начала битвы смог атаковать');
    p.gkey = 'mid'; mid.members.push(p);
    note(`новичок вступил в «${mid.name}» посреди битвы (${r.ok ? 'принят' : r.error}); атака: отказ — «${a.error}»`);
  }
  // день 3, вечер: участник выходит посреди битвы после своей атаки — атака остаётся в счёте, по нему можно бить
  if (day === 3 && when === 'night' && mid.id) {
    const lead = db.prepare('SELECT leader_id FROM guilds WHERE id = ?').get(mid.id)?.leader_id;
    const p = (SCRIPT.leaver = mid.members.find((x) => x.id !== lead && x.active && x.me?.guild?.id === mid.id && ATTACKS.some((a) => a.by === x.id && a.pts !== undefined)));
    if (p) {
      const war = ATTACKS.find((a) => a.by === p.id && a.pts !== undefined).war;
      const r = await call(p, 'guild/leave', {}, true);
      const d = JSON.parse(db.prepare('SELECT data FROM guild_wars WHERE id = ?').get(war).data);
      const kept = d.attacks.filter((a) => a.by === p.id).length, still = d.A.members.concat(d.B.members).some((m) => m.id === p.id);
      if (r.ok) { p.gkey = null; mid.members.splice(mid.members.indexOf(p), 1); }
      note(`участник (${p.t.label}) вышел из «${mid.name}» посреди битвы (${r.ok ? 'вышел' : r.error}): его атак в счёте осталось ${kept}, в составе битвы он ${still ? 'остался — по нему можно бить' : 'больше не числится'}`);
    }
  }
  // день 7, воскресенье: перебежчик за сундуком — уходит из «Толпы» с очками недели и идёт в «Середину»
  if (day === 7 && when === 'night' && crowd.id && mid.id) {
    const row = db.prepare('SELECT user_id, wxp FROM guild_members WHERE guild_id = ? AND wxp >= ? ORDER BY wxp DESC').all(crowd.id, CH.minPoints)
      .find((x) => P[x.user_id]?.active && crowd.leader.id !== x.user_id);
    if (row) {
      const p = (SCRIPT.hopper = P[row.user_id]);
      await call(p, 'guild/leave');
      p.gkey = null; crowd.members.splice(crowd.members.indexOf(p), 1);
      SCRIPT.hopWxp = row.wxp;
      note(`перебежчик ушёл из «${crowd.name}» в воскресенье с ${row.wxp} очками недели`);
    }
  }
  if (day === 9 && when === 'noon' && SCRIPT.hopper && mid.id) {
    const p = SCRIPT.hopper;
    fakeNow = Math.max(fakeNow, DAY0 + 8 * DAY + 13 * HOUR);
    await call(p, 'me');
    const j = await call(p, 'guild/join', { id: mid.id }, true);
    const v = (await call(p, 'guild/loot', {}, true)).data;
    if (j.ok) { p.gkey = 'mid'; mid.members.push(p); }
    if (v?.chest?.last && !v.chest.last.claimed) throw new Error('перебежчик получил сундук в новой гильдии за неделю, когда в ней не был');
    note(`перебежчик в «${mid.name}» (${j.ok ? 'принят' : j.error}): сундука за прошлую неделю нет ни в старой гильдии, ни в новой (нёс ${SCRIPT.hopWxp} очков)`);
  }
  // день 6: глава угасающей гильдии перестаёт заходить — через 7 дней главенство должно перейти само
  if (day === 6 && when === 'noon' && fade?.id) { fade.leader.active = false; SCRIPT.fadeLeader = fade.leader.id; note(`глава «${fade.name}» перестал заходить`); }
  if (day >= 13 && when === 'night' && fade?.id && SCRIPT.fadeLeader && !SCRIPT.fadePassed) {
    const now = db.prepare('SELECT leader_id FROM guilds WHERE id = ?').get(fade.id)?.leader_id;
    if (now && now !== SCRIPT.fadeLeader) { SCRIPT.fadePassed = day; note(`главенство в «${fade.name}» перешло к ${P[now]?.t.label || now} (день ${day})`); }
  }
  // дни 15–17: гильдия на одну битву — создаётся в понедельник, вступает в битву во вторник, в среду распущена
  if (day === 15 && when === 'noon') {
    const lead = freeOne('hardcore'), a = freeOne('regular', 1), b = freeOne('regular', 2);
    if (lead && a && b) {
      SCRIPT.once = { lead, ps: [a, b] };
      fakeNow = Math.max(fakeNow, DAY0 + 14 * DAY + 13 * HOUR);
      await call(lead, 'me');
      if (lead.me.level < GUILD.createLevel) edit(lead.id, (u) => { u.level = GUILD.createLevel; });
      if (lead.me.iskry < GUILD.createCost) edit(lead.id, (u) => { u.iskry = GUILD.createCost; });
      const r = await call(lead, 'guild/create', { name: 'Разовая', emblem: 'moon:blue', about: '', entry: 'open' });
      SCRIPT.once.id = r.ok ? r.data.view?.guild?.id ?? r.data.created : null;
      for (const p of [a, b]) { await call(p, 'me'); if (SCRIPT.once.id) await call(p, 'guild/join', { id: SCRIPT.once.id }, true); }
      note(`создана гильдия на одну битву «Разовая»: ${r.ok ? 'трое' : r.error}`);
    }
  }
  if (day === 17 && when === 'noon' && SCRIPT.once?.id) {
    const { lead, id } = SCRIPT.once;
    fakeNow = Math.max(fakeNow, DAY0 + 16 * DAY + 13 * HOUR);
    await call(lead, 'me');
    const before = db.prepare("SELECT id, a_id, b_id FROM guild_wars WHERE (a_id = ? OR b_id = ?) AND status = 'active'").get(id, id);
    const r = await call(lead, 'guild/disband', {}, true);
    SCRIPT.once.war = before?.id || null;
    note(`«Разовая» распущена посреди битвы (${r.ok ? 'распущена' : r.error}); битва ${before ? `№${before.id}, соперник — ${before.a_id === id ? (before.b_id ? 'гильдия' : 'боты') : 'гильдия'}` : 'не началась'}`);
  }
  if (day === 19 && when === 'night' && SCRIPT.once?.war) {
    const row = db.prepare('SELECT status, data FROM guild_wars WHERE id = ?').get(SCRIPT.once.war);
    note(`битва распущенной гильдии: ${row ? `${row.status}, итог ${JSON.stringify(JSON.parse(row.data).result)}` : 'запись удалена вместе с гильдией'}`);
  }
}

// ---------- ежедневные проверки и снимки ----------
const WARS = {};
// счёт стороны, как в игре (guild-war.js, sideScore): очки на участника состава — сумма × k / (все атаки состава)
const score = (d, s) => { const sum = d.attacks.reduce((t, a) => (a.s === s && a.pts !== null ? t + a.pts : t), 0), all = W.attacks * d[s].members.length; return all > d.k ? Math.round((sum * d.k) / all) : sum; };
// предел атак стороны по одному сопернику (guild-war.js, targetLimit): perTarget × своих / чужих, вверх
const limitOf = (d, s) => Math.max(1, Math.ceil((W.perTarget * d[s].members.length) / Math.max(1, d[s === 'A' ? 'B' : 'A'].members.length)));
const levelOf = (xp) => GUILD.levels.reduce((lv, from, i) => (xp >= from ? i + 1 : lv), 1);
function checkDay() {
  const bad = (msg) => { throw new Error(`день ${today}: ${msg}`); };
  if (THROWN.length) bad(`ошибка сервера — ${THROWN[0]} (всего ${THROWN.length})`);
  for (const p of players) {
    const me = p.me;
    if (!me) continue;
    if (me.iskry < 0 || me.gtok < 0 || me.tickets.verse < 0 || me.tickets.std < 0) bad(`валюта в минусе у игрока ${p.id}`);
    const worn = {};
    for (const e of Object.values(me.cards)) for (const [k, q] of Object.entries(e.it || {})) (worn[k] ||= [0, 0, 0])[q - 1]++;
    for (const k of Object.keys(ITEMS.kinds)) for (let q = 0; q < 3; q++) {
      const have = me.items.have[k]?.[q] || 0, free = me.items.free[k]?.[q] || 0, w = worn[k]?.[q] || 0;
      if (free < 0 || have - w !== free) bad(`вещи не сходятся у игрока ${p.id}: ${k} +${ITEMS.pct[q] * 100}% всего ${have}, надето ${w}, свободно ${free}`);
    }
  }
  if (db.prepare('SELECT user_id FROM guild_members GROUP BY user_id HAVING COUNT(*) > 1').get()) bad('игрок в двух гильдиях');
  for (const g of db.prepare('SELECT id, name, xp, level FROM guilds').all()) if (g.level !== levelOf(g.xp)) bad(`уровень гильдии «${g.name}» ${g.level} при опыте ${g.xp}`);
  for (const row of db.prepare('SELECT * FROM guild_wars').all()) {
    const d = JSON.parse(row.data);
    // состав (16.11.2026): у настоящей гильдии в битве по расписанию — не меньше minMembers человек, и каждый заходил
    // в игру за activeDays дней до того, как состав сняли
    if (!WARS[row.id]) for (const s of ['A', 'B']) {
      if (d[s].bot) continue;
      if (row.slot > 0 && d[s].members.length < W.minMembers) bad(`битва ${row.id}: в составе «${d[s].name}» ${d[s].members.length} — меньше ${W.minMembers}`);
      if (W.activeDays > 0) for (const m of d[s].members) {
        const seen = db.prepare('SELECT last_seen FROM users WHERE id = ?').get(m.id)?.last_seen || 0;
        if (seen < (d.at || row.starts_at) - W.activeDays * DAY) bad(`битва ${row.id}: в составе «${d[s].name}» игрок ${m.id}, который не заходил ${W.activeDays} дней`);
      }
    }
    WARS[row.id] = { id: row.id, slot: row.slot, a: row.a_id, b: row.b_id, starts: row.starts_at, ends: row.ends_at, status: row.status, d };
    for (const s of ['A', 'B']) {
      const by = {}, to = {};
      for (const a of d.attacks.filter((x) => x.s === s)) { by[a.by] = (by[a.by] || 0) + 1; to[a.to] = (to[a.to] || 0) + 1; }
      if (Object.values(by).some((n) => n > W.attacks)) bad(`битва ${row.id}: у участника больше ${W.attacks} атак`);
      if (Object.values(to).some((n) => n > limitOf(d, s))) bad(`битва ${row.id}: по одному сопернику больше ${limitOf(d, s)} атак`);
    }
    if (row.status === 'done' && d.result) {
      const a = score(d, 'A'), b = score(d, 'B');
      if (d.result.a !== a || d.result.b !== b) bad(`битва ${row.id}: счёт ${d.result.a} : ${d.result.b}, по правилу ${a} : ${b}`);
      if (d.result.winner !== (a > b ? 'A' : b > a ? 'B' : 'draw')) bad(`битва ${row.id}: победитель не сходится со счётом`);
      if (d.attacks.some((x) => x.pts === null)) bad(`битва ${row.id}: закончена, а атака не досчитана`);
    }
  }
  // недоигранных боёв нет — кроме брошенных атак идущих битв (их доиграет ИИ)
  const stale = db.prepare("SELECT id, meta FROM battles WHERE status = 'active' AND updated_at < ?").all(fakeNow - DAY);
  for (const b of stale) if (!JSON.parse(b.meta).gwar) bad(`бой ${b.id} висит недоигранным больше суток`);
}
const GSNAP = [];
function snapshot() {
  const wk = weekKey(fakeNow);
  const mp = Object.fromEntries(db.prepare('SELECT id, mpow FROM users').all().map((r) => [r.id, r.mpow]));
  for (const p of players) {
    if (!p.me) continue;
    const me = p.me, slots = {}, have = [0, 0, 0];
    for (const id of me.team.ids) { const r = CARD[id].rarity, n = ITEMS.slots[r] || 0; if (n) { (slots[r] ||= [0, 0])[1] += n; slots[r][0] += Object.keys(me.cards[id].it || {}).length; } }
    for (const row of Object.values(me.items.have)) row.forEach((n, i) => { have[i] += n; });
    if (have[1] + have[2] > 0 && p.flow.first7 === null) p.flow.first7 = today;
    if (have[2] > 0 && p.flow.first10 === null) p.flow.first10 = today;
    // вклад вещей в рейтинг подбора: Красота карты × (1 + Σ прибавка × вес) — доля прироста по команде
    let b2 = 0, f2 = 0;
    for (const id of me.team.ids) { const e = me.cards[id], b = e.stats.beauty; const f = 1 + Object.entries(e.it || {}).reduce((s, [k, q]) => s + ITEMS.pct[q - 1] * ITEMS.rating[ITEMS.kinds[k].stat], 0); b2 += b * b; f2 += b * b * f * f; }
    p.daily.push({ d: today, on: p.active ? 1 : 0, iskry: me.iskry, power: me.power, mpow: mp[p.id] || 0, tr: me.trophies, lv: me.level, g: me.guild?.id || 0, tok: me.gtok,
      have, slots, lift: b2 ? Math.round((Math.sqrt(f2 / b2) - 1) * 1000) / 10 : 0, wins: p.battles.win, losses: p.battles.loss, cards: countBy(me) });
  }
  const mem = db.prepare('SELECT guild_id, user_id, xp, week, wxp FROM guild_members').all();
  for (const g of db.prepare('SELECT id, name, level, xp, week, wpts, leader_id FROM guilds').all()) {
    const mine = mem.filter((m) => m.guild_id === g.id);
    GSNAP.push({ d: today, id: g.id, name: g.name, lv: g.level, xp: g.xp, wpts: g.week === wk ? g.wpts : 0, n: mine.length,
      on: mine.filter((m) => P[m.user_id]?.active).length, q: mine.filter((m) => m.week === wk && m.wxp >= CH.minPoints).length,
      mx: mine.map((m) => ({ id: m.user_id, xp: m.xp, wxp: m.week === wk ? m.wxp : 0 })) });
  }
}

// ---------- месяц ----------
for (const g of GUILDS) if (g.leader) g.leader.reserve = GUILD.createCost; // глава копит на создание гильдии
const t0 = performance.now();
for (let day = 1 - WARM; day <= DAYS; day++) {
  today = day;
  const dayStart = DAY0 + (day - 1) * DAY;
  const slots = [];
  for (const p of players) {
    if (!p.active) continue;
    p.age++;
    p.t.sessions.forEach((h, i) => slots.push({ p, at: dayStart + h * HOUR + Math.floor(rnd() * 50) * 60e3, i }));
  }
  slots.sort((a, b) => a.at - b.at);
  let noon = false, pre = false;
  for (const s of slots) {
    if (day >= 1 && !pre && s.at >= dayStart + 11 * HOUR) { pre = true; await trim(day, dayStart); }
    if (day >= 1 && !noon && s.at >= dayStart + 13 * HOUR) { noon = true; await scripted(day, 'noon'); }
    if (!s.p.active) continue;
    fakeNow = Math.max(fakeNow, s.at);
    await session(s.p, !s.p.registered, s.i === 0);
  }
  if (day >= 1) {
    if (!pre) await trim(day, dayStart);
    if (!noon) await scripted(day, 'noon');
    fakeNow = Math.max(fakeNow, dayStart + 22.5 * HOUR);
    await evening();
    await scripted(day, 'night');
    checkDay();
  }
  snapshot();
  for (const p of players) {
    if (!p.active || !p.me || day < 1) continue;
    const fade = p.gkey && byKey[p.gkey]?.fade;
    const weekly = Math.min(0.9, p.t.churnWeek * (fade ? 5 : 1));
    if (rnd() < 1 - (1 - weekly) ** (1 / 7)) p.active = false;
  }
  process.stderr.write(`день ${day} готов (${((performance.now() - t0) / 1000).toFixed(0)} с)\n`);
}

// ---------- итог ----------
const took = Math.round((performance.now() - t0) / 1000);
const wars = Object.values(WARS).filter((w) => w.status === 'done');
const gname = (id) => GSNAP.find((g) => g.id === id)?.name || (id ? `#${id}` : 'боты');
console.log(`\nМесяц гильдий: ${players.length} игроков, гильдий ${GUILDS.length}, дней ${DAYS} (+${WARM} разогрева), зерно ${SEED}, мир ${WORLD_NAME}${PART !== null ? `, участие ${PART}` : ''}` +
  `${TARGET !== 'mix' ? `, цель ${TARGET}` : ''}${WEAKSKIP ? ', слабые не бьют' : ''}${OPT.set ? `, --set=${OPT.set}` : ''} · считалось ${took} с`);
console.log('\nГильдии в конце месяца: уровень · опыт · людей (в игре) · битв: победы / поражения / ничьи');
for (const g of GUILDS) {
  const last = [...GSNAP].reverse().find((s) => s.id === g.id);
  if (!last) { console.log(`  ${g.name.padEnd(12)} не создана`); continue; }
  const mine = wars.filter((w) => w.a === g.id || w.b === g.id);
  const res = (w) => { const s = w.a === g.id ? 'A' : 'B'; return w.d.result.winner === 'draw' ? 'd' : w.d.result.winner === s ? 'w' : 'l'; };
  console.log(`  ${g.name.padEnd(12)} ур. ${last.lv} · ${String(last.xp).padStart(6)} · ${String(last.n).padStart(2)} (${last.on}) · ${mine.filter((w) => res(w) === 'w').length} / ${mine.filter((w) => res(w) === 'l').length} / ${mine.filter((w) => res(w) === 'd').length}` +
    ` · против ботов ${mine.filter((w) => !w.b).length}`);
}
console.log(`\nБитв: ${wars.length}, из них с ботами ${wars.filter((w) => !w.b).length}; атак ${ATTACKS.filter((a) => a.pts !== undefined).length}, брошено ${ATTACKS.filter((a) => a.drop).length}, ` +
  `не нашлось цели для ${ATTACKS.filter((a) => a.none).reduce((s, a) => s + a.none, 0)} атак`);
for (const w of wars.slice(0, 60)) console.log(`  №${w.id} (${w.slot}) ${gname(w.a)} (${w.d.A.members.length}) — ${w.b ? gname(w.b) : w.d.B.name + ', боты'} (${w.d.B.members.length}): ${w.d.result.a} : ${w.d.result.b}, K = ${w.d.k}`);
console.log(`\nДружеских боёв: ${DUELS.filter((x) => !x.fail).length} (не состоялось ${DUELS.filter((x) => x.fail).length}); обмен: объявлений ${TRADE.posted}, откликов ${TRADE.taken}`);
if (TRIM.size) console.log(`Обрезка состава (${[...TRIM].join(', ')}): исключений перед битвами — ${trimmed}, отказов исключённым в возврате — ${BACK.refused}, вернулись без битвы — ${BACK.free}`);
console.log('\nСценарий:');
for (const e of EVENTS) console.log(`  день ${e.day}: ${e.what}`);
const refused = Object.entries(REFUSED).sort((a, b) => b[1] - a[1]).slice(0, 12);
if (refused.length) console.log('\nОтказы сервера, которых сценарий не ждал (первые):\n' + refused.map(([k, n]) => `  ${n} × ${k}`).join('\n'));
console.log(`\nПроверки каждого дня пройдены: ${DAYS} дней, ошибок сервера ${THROWN.length}`);

// в отчёт — без команд ботов и их плана: только кто, с каким рейтингом и что набил
for (const w of Object.values(WARS)) {
  delete w.d.plan;
  for (const s of ['A', 'B']) w.d[s].members = w.d[s].members.map((m) => ({ id: m.id, rating: Math.round(m.rating), ...(m.team ? { bot: 1 } : {}) }));
}
// score — правило счёта битвы в этом прогоне: 'cap' — очки на участника состава (у отчётов без метки — прежнее «среднее × K»)
const out = { meta: { days: DAYS, warm: WARM, seed: SEED, day0: DAY0, score: 'cap', rng: OPT.rng === 'old' ? 'old' : 'mulberry32', world: WORLD_NAME, part: PART, target: TARGET, weakskip: WEAKSKIP, trim: [...TRIM], trimmed, backRefused: BACK.refused, backFree: BACK.free, set: OPT.set || '', took, players: players.length,
    cfg: { war: W, rejoinSameDays: GUILD.rejoinSameDays || 0, chest: CH, shop: GUILD.shop, points: GUILD.points, levels: GUILD.levels, items: { pct: ITEMS.pct, slots: ITEMS.slots } } },
  types: Object.fromEntries(Object.entries(TYPES).map(([k, t]) => [k, t.label])),
  guilds: GUILDS.map((g) => ({ key: g.key, name: g.name, id: g.id, createdOn: g.createdOn, mix: g.mix })),
  players: players.map((p) => ({ id: p.id, type: p.type, whale: !!p.t.whale, gkey: p.gkey, flow: p.flow, trialSkip: p.trialSkip || 0, daily: p.daily })),
  gsnap: GSNAP, wars: Object.values(WARS), attacks: ATTACKS, arena: ARENA, trials: TRIALS, abyss: ABYSS_LOG, duels: DUELS, trade: TRADE, events: EVENTS, refused: REFUSED };
const file = OPT.out ? path.resolve(OPT.out) : path.join(import.meta.dirname, `guild-month-report-${SEED}.json`);
fs.writeFileSync(file, JSON.stringify(out));
console.log(`Подробности: ${file}`);
