// Неделя игры 50 игроков через настоящий API сервера (база в памяти, время подменено).
// node tools/sim-week.js [дней=7] [зерно=1] [upgrade|save] [--testers]
// Печатает отчёт и пишет подробности в tools/sim-week-report-<политика>[-testers].json (другой файл — --out=путь).
// --set=LADDER.spread=0.05,LADDER.newbie=0.85 — числа config.js меняются в памяти, файл не трогается
// (как в balance-field.js): так пробуют правку подбора на тех же зёрнах до того, как менять config.js.
// В отчёте — таблица «Соперники по островам» (12.11.2026): насколько бот и живой соперник сильны относительно игрока
// (рейтинг подбора соперника / рейтинг игрока) и как часто игрок их побеждает; остров — по кубкам перед боем.
// --testers (10.11.2026, «5 тестировщиков — до каких кубков дойдут за неделю»): вместо 50 игроков пятеро, по одному
// на стиль игры — залётный, обычный, задрот, «без сна» (60 боёв в день) и кит; никто не бросает игру; в конце —
// кубки каждого по дням и пик за неделю. Соперники — боты и сами тестировщики, когда их кубки рядом.

import fs from 'node:fs';
import path from 'node:path';

const ARGS = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const TESTERS = process.argv.includes('--testers');
const OPT = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--') && a.includes('=')).map((a) => {
  const i = a.indexOf('=');
  return [a.slice(2, i), a.slice(i + 1)];
}));
const DAYS = Number(ARGS[0] || 7);
let seed = Number(ARGS[1] || 1);
// save — игроки копят на крутки (на прокачку только своя доля), upgrade — всё лишнее в прокачку
const POLICY = ARGS[2] || 'upgrade';
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

// Подменяем время до импорта сервера: всё в игре берёт Date.now().
const DAY0 = Date.UTC(2026, 10, 9, -3); // 00:00 МСК, понедельник 09.11.2026
let fakeNow = DAY0;
Date.now = () => fakeNow;

const { openDb } = await import('../server/db.js');
const { makeApi } = await import('../server/api.js');
const { CARD } = await import('../server/cards.js');
const CFG = await import('../server/config.js');
const { RARITIES, GACHA, ISLANDS } = CFG;

// правки чисел в памяти: --set=LADDER.spread=0.05 (путь через точку от объекта config.js, у массива — номер)
for (const pair of String(OPT.set || '').split(',').filter(Boolean)) {
  const [where, raw] = pair.split('=');
  const keys = where.split('.');
  let o = CFG[keys[0]];
  for (const k of keys.slice(1, -1)) o = o?.[k];
  const last = keys[keys.length - 1];
  if (!o || typeof o !== 'object' || !(last in o)) throw new Error(`--set: в config.js нет ${where}`);
  o[last] = Number.isNaN(Number(raw)) ? raw : Number(raw);
}

const db = openDb(':memory:');
const api = makeApi({ db, env: { DEV: '1' } });

async function call(p, name, body = {}) {
  const req = { headers: { 'x-dev-user': String(p.id), ...(p.ref && !p.registered ? { 'x-dev-start': `ref_${p.ref}` } : {}) } };
  let r;
  try { r = await api.handle(name, req, body); } catch (e) { r = { ok: false, error: e.message }; }
  if (r.me) {
    const d = r.me.iskry - (p.me ? p.me.iskry : 0);
    if (p.me && d) {
      const cat = CATEGORY(name, r);
      if (d > 0) p.income[cat] = (p.income[cat] || 0) + d; else p.spend[cat] = (p.spend[cat] || 0) - d;
    }
    p.me = r.me;
    p.registered = true;
  }
  return r;
}
const CATEGORY = (name) => ({
  'login/claim': 'вход', 'task/claim': 'задания', 'battle/act': 'бои', 'battle/start': 'бои', 'stars/dev-buy': 'покупки',
  'tutorial/gift': 'обучение', 'tutorial/done': 'обучение', me: 'друзья', pull: 'крутки', 'card/level': 'прокачка',
  'shop/buy': 'магазин', 'card/sell': 'продажа', 'claim/resolve': 'награды',
}[name] || name);

// ---------- игроки ----------
const TYPES = TESTERS ? {
  casual:   { label: 'Залётный', n: 1, sessions: [19], battles: 4, tasks: 0.5, upgradeShare: 0.3, churnDay: 99, churn: 0 },
  regular:  { label: 'Обычный', n: 1, sessions: [9, 20], battles: 5, tasks: 1, upgradeShare: 0.5, churnDay: 99, churn: 0 },
  hardcore: { label: 'Задрот', n: 1, sessions: [8, 14, 22], battles: 8, tasks: 1, upgradeShare: 0.5, churnDay: 99, churn: 0 },
  grinder:  { label: 'Без сна', n: 1, sessions: [8, 11, 14, 17, 20, 23], battles: 10, tasks: 1, upgradeShare: 0.5, churnDay: 99, churn: 0 },
  payer:    { label: 'Кит', n: 1, sessions: [8, 14, 22], battles: 8, tasks: 1, upgradeShare: 0.5, churnDay: 99, churn: 0,
              buys: { 1: ['starter', 'p2500'], 4: ['p2500'] }, whale: true },
} : {
  casual:   { label: 'Залётные', n: 10, sessions: [19], battles: 4, tasks: 0.5, upgradeShare: 0.3, churnDay: 2, churn: 0.35 },
  regular:  { label: 'Обычные', n: 20, sessions: [9, 20], battles: 5, tasks: 1, upgradeShare: 0.5, churnDay: 5, churn: 0.1 },
  hardcore: { label: 'Задроты', n: 12, sessions: [8, 14, 22], battles: 8, tasks: 1, upgradeShare: 0.5, churnDay: 99, churn: 0 },
  payer:    { label: 'Донатеры', n: 5, sessions: [10, 21], battles: 5, tasks: 1, upgradeShare: 0.5, churnDay: 99, churn: 0,
              buys: { 1: ['starter', 'p500'], 3: ['p1000'] } },
  inviter:  { label: 'Зазывалы', n: 3, sessions: [8, 21], battles: 5, tasks: 1, upgradeShare: 0.5, churnDay: 99, churn: 0 },
};
const players = [];
let nextId = 100;
for (const [type, t] of Object.entries(TYPES)) {
  for (let k = 0; k < t.n; k++) players.push({ id: nextId++, type, t, income: {}, spend: {}, stars: 0, active: true,
    firstLeg: null, firstMyth: null, battles: { win: 0, loss: 0, bot: 0, player: 0, jury: 0, turns: 0 }, daily: [] });
}
// один кит среди донатеров (в --testers кит задан сразу)
if (!TESTERS) players.filter((p) => p.type === 'payer')[0].t = { ...TYPES.payer, buys: { 1: ['starter', 'p2500'], 4: ['p2500'] }, whale: true };
// зазывалы зовут по 3 друга: 5 залётных и 4 обычных
const inviters = players.filter((p) => p.type === 'inviter');
const invitees = TESTERS ? [] : [...players.filter((p) => p.type === 'casual').slice(0, 5), ...players.filter((p) => p.type === 'regular').slice(0, 4)];
invitees.forEach((p, i) => { p.ref = inviters[i % 3].id; });

// ---------- мозг игрока ----------
const unlocked = (me) => Object.entries(me.cards).filter(([, e]) => e.unlocked);
const countBy = (me) => {
  const out = Object.fromEntries(RARITIES.map((r) => [r, 0]));
  for (const [id] of unlocked(me)) out[CARD[id].rarity]++;
  return out;
};

async function rebuildTeam(p) {
  const list = unlocked(p.me).map(([id, e]) => ({ id, b: e.stats.beauty, r: RARITIES.indexOf(CARD[id].rarity) }))
    .sort((a, b) => b.b - a.b).slice(0, 5);
  if (list.length < 5) return;
  const ids = list.map((x) => x.id);
  const captain = [...list].sort((a, b) => b.r - a.r || b.b - a.b)[0].id;
  if (ids.join() !== p.me.team.ids.join() || captain !== p.me.team.captain) await call(p, 'team', { ids, captain });
}

async function resolveClaims(p) {
  for (let guard = 0; guard < 20 && p.me.claims.length; guard++) {
    const c = p.me.claims[0];
    // выгоднее всего: ещё не открытая тянка (или ближе всех к открытию)
    const opts = c.options.map((id) => ({ id, e: p.me.cards[id] })).sort((a, b) => (a.e?.unlocked ? 1 : 0) - (b.e?.unlocked ? 1 : 0) || (b.e?.shards || 0) - (a.e?.shards || 0));
    await call(p, 'claim/resolve', { claimId: c.id, cardId: opts[0].id });
  }
}

async function upgrade(p, budget) {
  // звёзды бесплатно (осколками), уровни — искрами, начиная с самой слабой карты команды
  for (const id of p.me.team.ids) {
    for (let g = 0; g < 5; g++) {
      const e = p.me.cards[id];
      if (!e?.starNeed || e.shards < e.starNeed) break;
      await call(p, 'card/star', { id });
    }
  }
  let spent = 0;
  for (let g = 0; g < 400; g++) {
    const team = p.me.team.ids.map((id) => ({ id, e: p.me.cards[id] })).filter((x) => x.e.nextCost)
      .sort((a, b) => a.e.stats.beauty - b.e.stats.beauty);
    const t = team.find((x) => x.e.nextCost <= Math.min(p.me.iskry, budget - spent));
    if (!t) break;
    const before = p.me.iskry;
    const r = await call(p, 'card/level', { id: t.id, n: 1 });
    if (!r.ok) break;
    spent += before - p.me.iskry;
  }
}

async function pulls(p) {
  for (let g = 0; g < 50; g++) {
    const me = p.me;
    let kind = null, n = 0;
    if (me.tickets.verse >= 10) { kind = 'verse'; n = 10; }
    else if (me.tickets.verse >= 1) { kind = 'verse'; n = 1; }
    else if (me.tickets.std >= 10) { kind = 'std'; n = 10; }
    else if (me.tickets.std >= 1) { kind = 'std'; n = 1; }
    else if (me.iskry >= GACHA.cost10) { kind = 'verse'; n = 10; }
    if (!kind) break;
    const r = await call(p, 'pull', { kind, count: n });
    if (!r.ok) break;
  }
}

// Траты: билеты на крутки — сразу; искры — сначала доля на прокачку команды, потом крутки, остаток — снова в прокачку.
async function spend(p) {
  await rebuildTeam(p);
  await upgrade(p, p.me.iskry * p.t.upgradeShare);
  await pulls(p);
  await rebuildTeam(p);
  if (POLICY !== 'save') await upgrade(p, Infinity);
  await rebuildTeam(p);
}

// Соперники по островам: каждый бой — остров по кубкам перед боем, бот или живой, рейтинг соперника к рейтингу игрока,
// итог. Первые три боя новичка (бот 80–88% его силы) — отдельно: это не подбор по кубкам.
const ISL = ['новички', 'пляж', 'неон', 'сакура', 'лёд', 'оазис', 'небесный', 'Олимп', 'Инферно', 'Атлантида', 'Драконий', 'Зазеркалье', 'Трон'];
const islandOf = (trophies) => ISLANDS.reduce((k, isl, i) => (trophies >= isl.from ? i : k), 0);
const oppLog = [];
let today = 0;

async function battle(p) {
  const tr = p.me.trophies, isl = islandOf(tr), nth = p.battles.win + p.battles.loss;
  let r = await call(p, 'battle/start');
  if (!r.ok) return;
  let b = r.data;
  for (let g = 0; g < 40 && !b.result; g++) {
    r = await call(p, 'battle/act', { battleId: b.id, action: { type: 'auto' } });
    if (!r.ok) return;
    b = r.data;
  }
  if (!b.result) return;
  const s = p.battles;
  b.result.win ? s.win++ : s.loss++;
  b.opp.kind === 'bot' ? s.bot++ : s.player++;
  if (b.result.reason === 'jury') s.jury++;
  s.turns += b.state.turn;
  if (b.opp.rating && b.opp.myRating) {
    oppLog.push({ day: today, id: p.id, type: p.type, whale: !!p.t.whale, isl, tr, first3: nth < 3, bot: b.opp.kind === 'bot',
      k: Math.round((b.opp.rating / b.opp.myRating) * 1000) / 1000, me: b.opp.myRating, win: !!b.result.win });
  }
  if (p.me) p.peak = Math.max(p.peak || 0, p.me.trophies); // пик кубков за неделю
  fakeNow += 3 * 60e3; // бой ~3 минуты
}

async function session(p, day, first) {
  await call(p, 'me');
  if (first) {
    await call(p, 'dev/grant', { autoBattle: true }); // бои доигрывают автобоем (ИИ с навыками), как раньше
    if (rnd() < 0.85) { await call(p, 'tutorial/gift'); await call(p, 'tutorial/done'); }
    else await call(p, 'tutorial/skip');
  }
  if (p.me.login.canClaim) await call(p, 'login/claim');
  for (const n of p.me.newbie) if (n.ready && !n.claimed) await call(p, 'newbie/claim', { day: n.day });
  if (p.t.buys?.[day] && first !== 'done-buy') {
    for (const pack of p.t.buys[day]) {
      const r = await call(p, 'stars/dev-buy', { pack });
      if (r.ok) p.stars += { starter: 99, p50: 50, p250: 250, p500: 500, p1000: 1000, p2500: 2500 }[pack];
    }
    p.t = { ...p.t, buys: { ...p.t.buys, [day]: null } };
  }
  if (fakeNow >= p.me.freePullReadyAt) await call(p, 'free-pull');
  // бесплатный слот магазина
  const shop = await call(p, 'shop');
  if (shop.ok && shop.data.slots[0] && !shop.data.slots[0].bought) await call(p, 'shop/buy', { i: 0 });
  await resolveClaims(p);
  await spend(p);
  for (let k = 0; k < p.t.battles; k++) await battle(p);
  await resolveClaims(p);
  for (const t of p.me.tasks.list) if (t.progress >= t.goal && !t.claimed && rnd() < p.t.tasks + 0.001) await call(p, 'task/claim', { id: t.id });
  if (p.me.tasks.allReady) await call(p, 'task/claim', { id: 'all' });
  await resolveClaims(p);
  await spend(p);
  const c = countBy(p.me);
  if (c.legendary && p.firstLeg === null) p.firstLeg = day;
  if (c.mythic && p.firstMyth === null) p.firstMyth = day;
}

// ---------- неделя ----------
const t0 = performance.now();
for (let day = 1; day <= DAYS; day++) {
  const dayStart = DAY0 + (day - 1) * 86400e3;
  today = day;
  // все сессии дня по времени, чтобы соперники менялись в течение дня
  const slots = [];
  for (const p of players) {
    if (!p.active) continue;
    p.t.sessions.forEach((h, i) => slots.push({ p, at: dayStart + h * 3600e3 + Math.floor(rnd() * 50) * 60e3, i }));
  }
  slots.sort((a, b) => a.at - b.at);
  for (const s of slots) {
    fakeNow = Math.max(fakeNow, s.at);
    const first = !s.p.registered;
    await session(s.p, day, first);
  }
  for (const p of players) {
    if (!p.me) continue;
    p.daily.push({ day, active: p.active, iskry: p.me.iskry, power: p.me.power, trophies: p.me.trophies, island: p.me.island.index,
      level: p.me.level, cards: countBy(p.me), wins: p.battles.win, losses: p.battles.loss,
      lv: p.me.team.ids.map((id) => p.me.cards[id]?.level || 0) }); // уровни карт команды — на каком острове какие
    if (p.active && day >= p.t.churnDay && rnd() < p.t.churn) p.active = false; // бросил игру
  }
  process.stderr.write(`день ${day} готов (${((performance.now() - t0) / 1000).toFixed(0)} с)\n`);
}

// ---------- отчёт ----------
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0; };
const fmt = (n) => Math.round(n).toLocaleString('ru-RU');
const byType = (type) => players.filter((p) => p.type === type);
const out = { days: DAYS, types: {} };

console.log(`\nНеделя: ${players.length} игроков, ${DAYS} дней, считалось ${((performance.now() - t0) / 1000).toFixed(0)} с\n`);
console.log('Медиана по типам игроков в конце каждого дня: Красота команды / трофеи / открыто карт / искр на руках');
for (const type of Object.keys(TYPES)) {
  const ps = byType(type);
  const rows = [];
  for (let d = 1; d <= DAYS; d++) {
    const snap = ps.map((p) => p.daily[d - 1]).filter((x) => x && x.active !== false);
    rows.push({ d, power: med(snap.map((x) => x.power)), trophies: med(snap.map((x) => x.trophies)),
      cards: med(snap.map((x) => Object.values(x.cards).reduce((a, b) => a + b, 0))), iskry: med(snap.map((x) => x.iskry)), n: snap.length });
  }
  out.types[type] = rows;
  console.log(`\n${TYPES[type].label}:`);
  console.log('  день ' + rows.map((r) => String(r.d).padStart(7)).join(''));
  console.log('  сила ' + rows.map((r) => String(r.power).padStart(7)).join(''));
  console.log('  троф ' + rows.map((r) => String(r.trophies).padStart(7)).join(''));
  console.log('  карт ' + rows.map((r) => String(r.cards).padStart(7)).join(''));
  console.log('  искр ' + rows.map((r) => String(r.iskry).padStart(7)).join(''));
  console.log('  в игре' + rows.map((r) => String(r.n).padStart(7)).join(''));
}

console.log('\nК концу недели (медиана по тем, кто ещё играет):');
console.log('тип          | Leg у | Myth у | первая Leg | Common Rare Epic Leg Myth | побед | боёв с ботами | жюри | остров');
for (const type of Object.keys(TYPES)) {
  const ps = byType(type);
  const live = ps.filter((p) => p.active);
  const last = (p) => p.daily[p.daily.length - 1];
  const share = (f) => `${Math.round((ps.filter(f).length / ps.length) * 100)}%`;
  const c = (r) => med(live.map((p) => last(p).cards[r]));
  const games = ps.reduce((a, p) => a + p.battles.win + p.battles.loss, 0);
  const wins = ps.reduce((a, p) => a + p.battles.win, 0);
  const bots = ps.reduce((a, p) => a + p.battles.bot, 0);
  const jury = ps.reduce((a, p) => a + p.battles.jury, 0);
  const legDays = ps.filter((p) => p.firstLeg !== null).map((p) => p.firstLeg);
  console.log(`${TYPES[type].label.padEnd(12)} | ${share((p) => p.firstLeg !== null).padStart(5)} | ${share((p) => p.firstMyth !== null).padStart(6)} | ${(legDays.length ? 'день ' + med(legDays) : '—').padStart(10)} | ` +
    `${String(c('common')).padStart(6)} ${String(c('rare')).padStart(4)} ${String(c('epic')).padStart(4)} ${String(c('legendary')).padStart(3)} ${String(c('mythic')).padStart(4)} | ` +
    `${String(Math.round((wins / Math.max(1, games)) * 100)).padStart(4)}% | ${String(Math.round((bots / Math.max(1, games)) * 100)).padStart(12)}% | ${String(Math.round((jury / Math.max(1, games)) * 100)).padStart(3)}% | ${med(live.map((p) => last(p).island)) + 1}`);
}

console.log('\nОткуда искры у «обычного» бесплатного игрока (в среднем в день) и куда уходят:');
const regs = byType('regular').filter((p) => p.active);
const avg = (key, cat) => Math.round(regs.reduce((a, p) => a + (p[key][cat] || 0), 0) / regs.length / DAYS);
const cats = new Set(regs.flatMap((p) => [...Object.keys(p.income), ...Object.keys(p.spend)]));
const income = [...cats].map((c) => [c, avg('income', c)]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
const spendRows = [...cats].map((c) => [c, avg('spend', c)]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
console.log('  приход: ' + income.map(([c, v]) => `${c} ${fmt(v)}`).join(' · ') + ` = ${fmt(income.reduce((a, [, v]) => a + v, 0))}`);
console.log("  расход: " + spendRows.map(([c, v]) => `${c} ${fmt(v)}`).join(' · ') + ` = ${fmt(spendRows.reduce((a, [, v]) => a + v, 0))}`);
out.regularIncome = Object.fromEntries(income);
out.regularSpend = Object.fromEntries(spendRows);

// прогресс к первой Mythic: максимум осколков одной мифической тянки
const mythProgress = (p) => Math.max(0, ...Object.entries(p.me.cards).filter(([id]) => CARD[id].rarity === 'mythic').map(([, e]) => (e.unlocked ? 6 : e.shards || 0)));
console.log('\nПуть к первой Mythic (осколков из 6 у лучшей мифической тянки, медиана):');
for (const type of Object.keys(TYPES)) console.log(`  ${TYPES[type].label.padEnd(9)} ${med(byType(type).filter((p) => p.me).map(mythProgress))} из 6`);
console.log('\nТрофеев за один бой в среднем:');
for (const type of Object.keys(TYPES)) {
  const ps = byType(type).filter((p) => p.me);
  const games = ps.reduce((a, p) => a + p.battles.win + p.battles.loss, 0);
  console.log(`  ${TYPES[type].label.padEnd(9)} ${(ps.reduce((a, p) => a + p.me.trophies, 0) / Math.max(1, games)).toFixed(1)} (боёв на игрока за неделю: ${Math.round(games / ps.length)})`);
}
console.log(`\nПолитика трат: ${POLICY === 'save' ? 'копят на крутки' : 'всё лишнее в прокачку'}`);

console.log('\nТоп-10 таблицы лидеров:');
const top = players.filter((p) => p.me).sort((a, b) => b.me.trophies - a.me.trophies).slice(0, 10);
top.forEach((p, i) => console.log(`  ${String(i + 1).padStart(2)}. ${TYPES[p.type].label.padEnd(9)} ${p.t.whale ? '(кит) ' : ''}трофеи ${p.me.trophies}, сила ${p.me.power}, ${p.stars ? `потратил ${p.stars} Stars` : 'бесплатно'}`));

// Соперники по островам: «к игроку» — рейтинг подбора соперника / рейтинг игрока (10-й процентиль, медиана, 90-й)
{
  const q = (a, x) => { const v = [...a].sort((m, n) => m - n); return v[Math.min(v.length - 1, Math.floor(v.length * x))]; };
  const pc = (a) => (a.length ? `${Math.round((a.filter((x) => x.win).length / a.length) * 100)}%` : '—');
  const k3 = (a) => (a.length ? [q(a, 0.1), q(a, 0.5), q(a, 0.9)].map((x) => x.toFixed(2)).join(' / ') : '—');
  const row = (name, list) => {
    const bots = list.filter((x) => x.bot), live = list.filter((x) => !x.bot);
    console.log(`${name.padEnd(13)} | ${String(bots.length).padStart(7)} | ${k3(bots.map((x) => x.k)).padStart(22)} | ${pc(bots).padStart(5)} | ` +
      `${String(live.length).padStart(7)} | ${(live.length ? q(live.map((x) => x.k), 0.5).toFixed(2) : '—').padStart(18)} | ${pc(live).padStart(5)}`);
  };
  console.log('\nСоперники по островам (остров — по кубкам перед боем; «к игроку» — рейтинг соперника / рейтинг игрока):');
  console.log('остров        | с ботом | бот к игроку 10/50/90% | побед | с живым | живой к игроку 50% | побед');
  row('первые 3 боя', oppLog.filter((x) => x.first3));
  ISL.forEach((name, i) => { const list = oppLog.filter((x) => !x.first3 && x.isl === i); if (list.length) row(name, list); });
}

if (TESTERS) {
  console.log('\nТестировщики: кубки в конце каждого дня, пик за неделю, остров в конце');
  console.log('тестировщик |' + Array.from({ length: DAYS }, (_, i) => String(i + 1).padStart(6)).join('') + ' |   пик | остров    |  сила | боёв | побед | с ботами');
  for (const p of players) {
    const games = p.battles.win + p.battles.loss;
    console.log(`${TYPES[p.type].label.padEnd(11)} |` + p.daily.map((d) => String(d.trophies).padStart(6)).join('') +
      ` | ${String(p.peak || 0).padStart(5)} | ${String(ISL[p.me.island.index] ?? p.me.island.index).padEnd(9)} | ${String(p.me.power).padStart(5)} | ${String(games).padStart(4)} | ` +
      `${String(Math.round((p.battles.win / Math.max(1, games)) * 100)).padStart(4)}% | ${String(Math.round((p.battles.bot / Math.max(1, games)) * 100)).padStart(7)}%`);
  }
}

const refDone = invitees.filter((p) => p.active).length;
if (!TESTERS) console.log(`\nРефералка: приглашено ${invitees.length}, к концу недели играют ${refDone}.`);
for (const p of inviters) {
  const ref = await call(p, 'ref');
  console.log(`  зазывала ${p.id}: засчитано друзей ${ref.data.actives}, ступени: ${ref.data.tiers.filter((t) => t.done).map((t) => t.n).join(', ') || 'нет'}`);
}

out.opponents = oppLog;
out.players = players.map((p) => ({ id: p.id, type: p.type, whale: !!p.t.whale, stars: p.stars, firstLeg: p.firstLeg, firstMyth: p.firstMyth, peak: p.peak || 0,
  battles: p.battles, income: p.income, spend: p.spend, daily: p.daily }));
const repName = `sim-week-report-${POLICY}${TESTERS ? '-testers' : ''}.json`;
const repPath = OPT.out ? path.resolve(OPT.out) : path.join(import.meta.dirname, repName);
fs.writeFileSync(repPath, JSON.stringify(out, null, 1));
console.log(`\nПодробности: ${OPT.out ? repPath : `tools/${repName}`}`);
