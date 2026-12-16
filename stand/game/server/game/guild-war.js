// Гильдии, часть «г» (15.11.2026, docs/gildii.md §9; числа — GUILD.war): битва гильдий.
//
// Битва идёт GUILD.war.hours часов, окна по расписанию — вторник 12:00 и пятница 12:00 МСК. Фоновых таймеров нет:
// всё делается «лениво», когда кто-то из игроков приходит с запросом (warTick): в начале окна разом собираются пары
// (гильдии, где за activeDays дней в игру заходили не меньше minMembers человек, — по среднему рейтингу подбора этих
// участников, со штрафом недавней сопернице; без пары — гильдия ботов той же силы), по концу — подводится итог.
// Строка guild_wars — одна пара; в data — составы сторон на момент начала (только заходившие за activeDays дней),
// когда снят состав (at), все атаки, план атак ботов, итог и кто забрал награду.
//
// Атака — обычный бой арены (движок и таймер хода те же): своя настоящая команда против основной команды выбранного
// соперника, её ведёт ИИ. Бой лежит в battles с meta.gwar; итог считает finishWarAttack (его зовёт finishBattle в
// arena.js): 1 очко за каждую выбитую тянку и 3 за победу. Трофеи не меняются. Атака тратится в момент начала:
// брошенный бой при подведении итога доигрывает ИИ. Счёт стороны — очки на участника её состава (sideScore).
// Награда (жетоны, искры, вещь) — тем, кто сделал хотя бы одну атаку; её забирают кнопкой (claimWar).
//
// Вторая пачка разбора вкладки «Битва» (19.11.2026, хозяин игры: «1 2 3 5 6 7 8 9 11 12 13 14»): разведка перед атакой
// (warScout — команда соперника), атака любым слотом команды (attackTeam), в виде битвы — кто сейчас бьёт кого (live),
// защита участников (def), весь ход битвы (log), ход атаки для зрителей (warLogPush → meta.log, warWatch), бот сам
// зовёт в битву — в начале и за finalHours часов до конца (takeWarNotes, шлёт api.js), счёт битв гильдии (wr в
// guilds.data) и кто попадёт в состав следующей (roster).

import crypto from 'node:crypto';
import { GUILD, XP, SEASON, TEAM_SLOTS, weekKey, weekStart } from '../config.js';
import { loadUser, saveUser, getMeta, setMeta } from '../db.js';
import { CARD, beauty } from '../cards.js';
import { shownPhoto } from '../avatars.js';
import { createBattle, publicState } from './battle.js';
import { aiTurn } from './ai.js';
import { cellsOf, fail, teamReady, teamUnits, teamPower, matchRating, islandIndex, randInt, addXp, bumpTask, altArt, unitOf } from './user.js';
import { myGuild, guildRow, countOf, addGuildXp, logGuild, chatEvent, guildData, setData } from './guild.js';
import { storeBattle, view, themeOfDay, botTeamFor, BOT_NAMES, avaOf, catchUpSolo } from './arena.js';
import { ensureSlots } from './progress.js';
import { ownBattle } from './duel.js';
import { addPassPoints } from './season.js';
import { addTokens, dropItem } from './guild-loot.js';

const W = GUILD.war, HOUR = 3600e3, DAY = 86400e3, LEN = W.hours * HOUR;
const MAX_PTS = 5 * W.koPoint + W.winPoints;
const score = (kos, win) => Math.min(MAX_PTS, kos * W.koPoint + (win ? W.winPoints : 0));
const other = (s) => (s === 'A' ? 'B' : 'A');
// Гильдии ботов (английские пары — server/i18n-en.js)
const BOT_GUILDS = ['Лига Скуфов', 'Клуб Альтушек', 'Орден Капибары', 'Сигма-отряд', 'Бригада Лабубу', 'Чилл-гильдия', 'Тралалеро-клуб', 'Отряд Абобусов'];

// ---------- уведомления бота (вторая пачка, п. 9) ----------
// Начало битвы и «до конца finalHours ч» случаются внутри запроса любого игрока (warTick), поэтому здесь они только
// копятся: { id, kind: 'gwstart' | 'gwend', args } — тексты в notify.js (TEXTS[kind](...args)). Шлёт их api.js после
// записи в базу (по одному с паузой: начало окна приходит всем гильдиям разом), запрос упал — накопленное выбрасывается
// в начале следующего. Ботам (номера меньше нуля) не пишем.
const NOTES = [];
export const takeWarNotes = () => NOTES.splice(0);
const note = (id, kind, args) => { if (id > 0) NOTES.push({ id, kind, args }); };

// ---------- расписание ----------
// Окно, которое идёт сейчас: { slot, startsAt, endsAt } или null. slot — номер недели × 10 + номер окна в неделе.
export function warSlot(now = Date.now()) {
  const ws = weekStart(now), wi = Number(weekKey(now).slice(1));
  for (let i = 0; i < W.starts.length; i++) {
    const startsAt = ws + W.starts[i].day * DAY + W.starts[i].hour * HOUR;
    if (now >= startsAt && now < startsAt + LEN) return { slot: wi * 10 + i + 1, startsAt, endsAt: startsAt + LEN };
  }
  return null;
}
// Когда начнётся следующее окно
export function nextWarStart(now = Date.now()) {
  for (const ws of [weekStart(now), weekStart(now) + 7 * DAY]) {
    for (const s of W.starts) { const t = ws + s.day * DAY + s.hour * HOUR; if (t > now) return t; }
  }
  return null;
}

// ---------- чтение и запись ----------
const parse = (row) => { try { const d = JSON.parse(row.data); return d && d.A && d.B ? d : null; } catch { return null; } };
const saveData = (db, id, d) => db.prepare('UPDATE guild_wars SET data = ? WHERE id = ?').run(JSON.stringify(d), id);
// Последняя битва гильдии: идущая или самая свежая законченная
const lastWar = (db, gid) => db.prepare('SELECT * FROM guild_wars WHERE a_id = ? OR b_id = ? ORDER BY starts_at DESC, id DESC LIMIT 1').get(gid, gid) || null;
const sideOf = (d, gid) => (d.A.gid === gid ? 'A' : 'B');
// Счёт стороны — очки на участника состава: сумма очков её законченных атак × k / (все атаки её состава), с
// округлением. У гильдий одного размера и у меньшей из двух это просто сумма (k — и есть все её атаки); у большей
// сумма умножается на отношение размеров. Несделанная атака — ноль у обеих сторон.
// Как к этому пришли (docs/gildii-mesyac.md): «лучшие k атак» (до 15.11.2026) давали большой гильдии лишние попытки;
// «сумма, сверх k — среднее за сделанную атаку × k» (15–16.11.2026) убирало их, но пропуски большой гильдии ничего
// не стоили, а у меньшей каждый пропуск был минусом к сумме — исход решала явка: при полной большая побеждала в
// 14–25% битв, при половинной — в 75–86%. С этим счётом и пределом атак по размерам (targetLimit) — 38–56% при
// любой явке (npm run sim:gwar; 16.11.2026 хозяин игры: «Да, делай»). Слабая атака гильдии больше не вредит:
// любая атака только прибавляет очки.
function sideScore(d, s) {
  const sum = d.attacks.reduce((t, a) => (a.s === s && a.pts !== null ? t + a.pts : t), 0);
  const all = W.attacks * d[s].members.length;
  return all > d.k ? Math.round((sum * d.k) / all) : sum;
}
// Сколько раз сторона s может атаковать одного соперника. У гильдий одного размера — perTarget. У разных —
// perTarget × (людей у атакующих / людей у защищающихся), вверх до целого и не меньше одного: двенадцать против
// четырёх — по каждому из четверых девять атак, по каждому из двенадцати одна. Так мест для атак у обеих сторон в
// полтора раза больше, чем самих атак, как у равных гильдий. С общим пределом «три» меньшей гильдии хватало
// слабейших соперников, а большой приходилось бить всех подряд, и против совсем маленькой части её игроков было
// некого атаковать (и не за что получить награду).
export function targetLimit(d, s) {
  return Math.max(1, Math.ceil((W.perTarget * d[s].members.length) / Math.max(1, d[other(s)].members.length)));
}

// Состав гильдии для битвы на момент now: участники, которые заходили в игру за последние W.activeDays дней, с
// рейтингом подбора (нет его — показанная сила). Бросившие игру в состав не идут: иначе они остаются целями, делят
// счёт гильдии (он считается на участника состава), а гильдию ботов собирают и на них — угасшая гильдия проигрывала
// всё (16.11.2026, docs/gildii-mesyac.md §4.3). asker — игрок запроса: он в игре прямо сейчас, а в базе у него ещё
// время прошлого запроса. all — весь список, кто бы когда ни заходил.
const activeSince = (now) => (W.activeDays > 0 ? now - W.activeDays * DAY : 0);
function rosterOf(db, gid, now, asker = 0, all = false) {
  return db.prepare(`SELECT m.user_id AS id, p.nick, p.mpow, p.power, p.trophies FROM guild_members m JOIN users p ON p.id = m.user_id
    WHERE m.guild_id = ? AND (p.last_seen >= ? OR m.user_id = ?) ORDER BY m.joined_at, m.user_id`).all(gid, all ? 0 : activeSince(now), asker)
    .map((r) => ({ id: r.id, nick: r.nick, rating: r.mpow || r.power || 0, trophies: r.trophies }));
}
// Сколько участников гильдии заходило за эти дни (для экрана ожидания: хватает ли людей на битву)
const activeCount = (db, gid, now, asker = 0) => db.prepare(`SELECT COUNT(*) AS n FROM guild_members m JOIN users p ON p.id = m.user_id
  WHERE m.guild_id = ? AND (p.last_seen >= ? OR m.user_id = ?)`).get(gid, activeSince(now), asker).n;
const avgRating = (list) => list.reduce((a, x) => a + x.rating, 0) / Math.max(1, list.length);
const realSide = (g, members) => ({ gid: g.id, name: g.name, emblem: g.emblem, level: g.level, members });

// Гильдия ботов той же силы: на каждого участника — бот с командой под его рейтинг (обычные для его острова
// редкости, как у ботов арены). Номера ботов — отрицательные.
function botSide(members) {
  const names = BOT_NAMES.slice();
  const list = members.map((m, i) => {
    const k = W.bot[0] + (W.bot[1] - W.bot[0]) * (randInt(1001) / 1000);
    const bt = botTeamFor(islandIndex(m.trophies || 0), Math.max(300, m.rating) * k);
    return { id: -(i + 1), nick: names.splice(randInt(names.length), 1)[0] || `Бот ${i + 1}`, team: bt.team, captain: bt.captain,
      rating: matchRating(bt.team, bt.captain), power: teamPower(bt.team) };
  });
  const E = GUILD.emblem;
  return { gid: null, bot: true, name: BOT_GUILDS[randInt(BOT_GUILDS.length)], emblem: `${E.shapes[randInt(E.shapes.length)]}:${E.colors[randInt(E.colors.length)]}`,
    level: 1, members: list };
}
// Когда и по кому бьют боты: у каждого GUILD.war.attacks атак, первая — по участнику, под которого бот собран,
// остальные — по случайным; на одного участника — не больше perTarget. Время — случайное внутри окна. Каждая атака
// случается с шансом botRate: боты «приходят» не все, как и люди.
function botPlan(bots, members, from, to) {
  const hits = {}, plan = [];
  bots.forEach((b, i) => {
    for (let k = 0; k < W.attacks; k++) {
      if (randInt(1e6) / 1e6 >= W.botRate) continue;
      const free = members.filter((m) => (hits[m.id] || 0) < W.perTarget);
      if (!free.length) return;
      const own = members[i % members.length];
      const t = k === 0 && free.includes(own) ? own : free[randInt(free.length)];
      hits[t.id] = (hits[t.id] || 0) + 1;
      plan.push({ by: b.id, to: t.id, at: Math.round(from + (to - from) * (0.03 + 0.94 * (randInt(10001) / 10000))) });
    }
  });
  return plan.sort((x, y) => x.at - y.at);
}

// Новая битва. A и B — { g: строка гильдии, members }; B нет — гильдия ботов. at — когда снят состав (окно
// расписания начинается по первому запросу после своего времени — чуть позже starts_at).
function startWar(db, A, B, slot, startsAt, endsAt, now) {
  const d = { A: realSide(A.g, A.members), B: B ? realSide(B.g, B.members) : botSide(A.members), attacks: [], claimed: [], at: now };
  d.k = W.attacks * Math.min(d.A.members.length, d.B.members.length);
  if (!B) d.plan = botPlan(d.B.members, d.A.members, Math.max(startsAt, now), endsAt);
  const id = Number(db.prepare("INSERT INTO guild_wars (slot, a_id, b_id, starts_at, ends_at, status, data) VALUES (?, ?, ?, ?, ?, 'active', ?)")
    .run(slot, A.g.id, B ? B.g.id : null, startsAt, endsAt, JSON.stringify(d)).lastInsertRowid);
  logGuild(db, A.g.id, { t: 'warStart', at: now, vs: d.B.name });
  if (B) logGuild(db, B.g.id, { t: 'warStart', at: now, vs: d.A.name });
  // бот зовёт в битву всех из состава (п. 9); кого нет в игре и у кого уведомления гильдии включены — решит notify.js
  const hours = Math.max(1, Math.round((endsAt - Math.max(startsAt, now)) / HOUR));
  for (const s of ['A', 'B']) if (d[s].gid) for (const x of d[s].members) note(x.id, 'gwstart', [d[other(s)].name, W.attacks, hours]);
  return id;
}

// Насколько две гильдии не пара: разница среднего рейтинга (1 — на самом краю maxGap) плюс разница в числе
// участников (1 — три человека против двенадцати). Рейтинг решает отдельные бои; разницу в числе участников
// выравнивают счёт на участника и предел атак по размерам (sideScore, targetLimit), но пара ближе по размеру
// всё равно лучше: битвы равных по размеру гильдий плотнее (docs/gildii-mesyac.md).
const pairCost = (a, b) => Math.abs(Math.log(a.avg / b.avg)) / Math.log(W.maxGap) + Math.abs(a.members.length - b.members.length) / (GUILD.max - W.minMembers);
// Недавние соперники гильдии — по её последним n битвам, от свежей к старым: номер гильдии или null (боты)
const recentFoes = (db, gid, n) => (n > 0 ? db.prepare('SELECT a_id, b_id FROM guild_wars WHERE a_id = ? OR b_id = ? ORDER BY starts_at DESC, id DESC LIMIT ?')
  .all(gid, gid, n).map((r) => (r.a_id === gid ? r.b_id : r.a_id)) : []);
// Штраф паре, которая недавно встречалась (W.repeat: в прошлой битве любой из двух, в позапрошлой, …). Ближайшая
// по рейтингу гильдия от окна к окну одна и та же — без штрафа пары повторялись неделями (16.11.2026, §4.4).
const repeatCost = (a, b) => (W.repeat || []).reduce((t, p, i) => t + (a.foes[i] === b.g.id || b.foes[i] === a.g.id ? p : 0), 0);
// Во сколько раз расходятся средние рейтинги двух гильдий (1,07 — на 7%)
const ratingGap = (a, b) => Math.max(a.avg, b.avg) / Math.min(a.avg, b.avg);

// Начало окна расписания: все гильдии, которые сейчас не в битве и где в состав (rosterOf) идёт не меньше minMembers
// человек, — по убыванию среднего рейтинга. Каждой по очереди — пара из ещё свободных: рейтинги расходятся не больше
// чем в maxGap раз, из таких — ближайшая по рейтингу и числу участников (pairCost). Если ближайшая — недавняя
// соперница, вместо неё берётся другая (repeatCost), но только близкая по силе: её рейтинг расходится с нашим не
// больше чем в freshGap раз (или не больше, чем у самой ближайшей). Без этого порога штраф уводил гильдию к
// сопернице на самом краю maxGap: пары переставали повторяться, зато 15% битв шли с разницей рейтинга 11–15% —
// больше половины таких кончаются разгромом (docs/gildii-mesyac.md §11). Близкой замены нет — пара повторяется:
// это лучше, чем неравная битва или боты. Пары нет вовсе — гильдия ботов. asker — игрок, чей запрос начал окно.
function startSlot(db, s, now, asker = 0) {
  const busy = new Set();
  for (const r of db.prepare("SELECT a_id, b_id FROM guild_wars WHERE status = 'active' AND ends_at > ?").all(now)) { busy.add(r.a_id); if (r.b_id) busy.add(r.b_id); }
  const list = db.prepare('SELECT * FROM guilds').all().filter((g) => !busy.has(g.id))
    .map((g) => { const members = rosterOf(db, g.id, now, asker); return { g, members, avg: Math.max(1, avgRating(members)) }; })
    .filter((x) => x.members.length >= W.minMembers).sort((x, y) => y.avg - x.avg || x.g.id - y.g.id);
  const memory = (W.repeat || []).length;
  for (const x of list) x.foes = recentFoes(db, x.g.id, memory);
  const cost = (a, b) => pairCost(a, b) + repeatCost(a, b);
  const taken = new Set();
  let n = 0;
  for (const a of list) {
    if (taken.has(a.g.id)) continue;
    taken.add(a.g.id);
    const free = list.filter((x) => !taken.has(x.g.id) && ratingGap(a, x) <= W.maxGap);
    // ближайшая — без оглядки на прошлые битвы; потом — нет ли вместо недавней соперницы другой, близкой по силе
    let b = null;
    for (const x of free) if (!b || pairCost(a, x) < pairCost(a, b)) b = x;
    if (b) {
      const reach = Math.max(W.freshGap || 1, ratingGap(a, b));
      for (const x of free) if (ratingGap(a, x) <= reach && cost(a, x) < cost(a, b)) b = x;
    }
    if (b) taken.add(b.g.id);
    startWar(db, a, b, s.slot, s.startsAt, s.endsAt, now);
    n++;
  }
  return n;
}

// Атаки ботов, чьё время пришло: бой ИИ против ИИ с основной командой участника
function runBots(db, d, now, getU) {
  let changed = false;
  while (d.plan?.length && d.plan[0].at <= now) {
    const p = d.plan.shift();
    const bot = d.B.members.find((x) => x.id === p.by), def = getU(p.to);
    let kos = 0, win = false;
    if (bot && def && teamReady(def)) {
      // нападает бот — ячейки способностей по острову защитника
      const st = createBattle({ a: { name: bot.nick, team: bot.team, captain: bot.captain }, b: { name: def.nick, team: teamUnits(def), captain: def.team.captain },
        seed: crypto.randomInt(2 ** 31), theme: themeOfDay(p.at), cells: cellsOf(def) });
      for (let guard = 0; st.status === 'active' && guard < 300; guard++) aiTurn(st, st.active);
      kos = st.sides.B.units.filter((x) => !x.alive).length;
      win = st.winner === 'A';
    }
    d.attacks.push({ s: 'B', by: p.by, to: p.to, at: p.at, pts: score(kos, win), kos, win });
    changed = true;
  }
  return changed;
}

// Недоигранная атака при подведении итога: бой доигрывает ИИ (за игрока — без навыков, как истёкший таймер хода)
function resolveLive(db, a, warId, now) {
  const row = db.prepare('SELECT * FROM battles WHERE id = ?').get(a.bid);
  let kos = 0, win = false;
  if (row) {
    const b = { id: row.id, state: JSON.parse(row.state), meta: JSON.parse(row.meta) }, st = b.state;
    for (let guard = 0; st.status === 'active' && guard < 300; guard++) aiTurn(st, st.active, { skills: st.active !== 'A' });
    warLogPush(b, st.events.splice(0));
    kos = st.sides.B.units.filter((x) => !x.alive).length;
    win = st.winner === 'A';
    b.meta.result = { win, reason: st.reason, gwar: { war: warId, pts: score(kos, win), kos, max: MAX_PTS, to: b.meta.gwar?.nick || '', forced: true },
      trophies: null, trophiesDelta: 0, iskry: 0, xp: 0, chest: null, newIsland: null };
    storeBattle(db, b, now);
  }
  Object.assign(a, { pts: score(kos, win), kos, win, forced: true });
}

// Итог битвы: оставшиеся атаки ботов, недоигранные бои, счёт; победившей гильдии (при ничьей — обеим) — опыт
function finishWar(db, row, d, now, getU) {
  runBots(db, d, row.ends_at, getU);
  for (const a of d.attacks) if (a.pts === null) resolveLive(db, a, row.id, now);
  const sa = sideScore(d, 'A'), sb = sideScore(d, 'B');
  d.result = { a: sa, b: sb, winner: sa > sb ? 'A' : sb > sa ? 'B' : 'draw' };
  db.prepare("UPDATE guild_wars SET status = 'done', data = ? WHERE id = ?").run(JSON.stringify(d), row.id);
  for (const s of ['A', 'B']) {
    const gid = d[s].gid;
    if (!gid || !guildRow(db, gid)) continue;
    const res = d.result.winner === 'draw' ? 'draw' : d.result.winner === s ? 'win' : 'loss';
    if (res !== 'loss') addGuildXp(db, gid, null, GUILD.points.warWin, now);
    // счёт битв гильдии (п. 11) — до записи в журнал: прежний счёт (до 19.11.2026) берётся из журнала, где этой битвы ещё нет
    warRecordAdd(db, gid, { at: now, vs: d[other(s)].name, ...(d[other(s)].bot ? { bot: true } : {}), a: s === 'A' ? sa : sb, b: s === 'A' ? sb : sa, r: res, mvp: mvpOf(d, s) });
    logGuild(db, gid, { t: 'war', at: now, r: res, vs: d[other(s)].name, a: s === 'A' ? sa : sb, b: s === 'A' ? sb : sa });
  }
}

// Лучший в битве у стороны s: больше всех очков за свои атаки — { nick, pts } или null, если очков ни у кого нет
function mvpOf(d, s) {
  const sum = {};
  for (const a of d.attacks) if (a.s === s && a.pts) sum[a.by] = (sum[a.by] || 0) + a.pts;
  let best = null;
  for (const x of d[s].members) if ((sum[x.id] || 0) > (best ? best.pts : 0)) best = { nick: x.nick, pts: sum[x.id] };
  return best;
}

// Счёт битв гильдии (п. 11: экран между битвами): победы, поражения, ничьи, серия { r, n } и последние W.histKeep битв
// (свежая первой) — guilds.data.wr. Битвы, сыгранные до 19.11.2026, берутся один раз из журнала гильдии (там их итоги;
// журнал хранит последние GUILD.logKeep событий — совсем старые битвы в счёт не попадут).
function addRecord(r, e) {
  r[e.r === 'win' ? 'w' : e.r === 'loss' ? 'l' : 'd'] += 1;
  r.s = r.s && r.s.r === e.r ? { r: e.r, n: r.s.n + 1 } : { r: e.r, n: 1 };
  r.last = [e, ...(r.last || [])].slice(0, W.histKeep);
  return r;
}
function recordFrom(log) {
  const r = { w: 0, l: 0, d: 0, s: null, last: [] };
  for (const e of log || []) if (e.t === 'war' && e.r) addRecord(r, { at: e.at, vs: e.vs, a: e.a, b: e.b, r: e.r });
  return r;
}
function warRecordAdd(db, gid, e) {
  setData(db, gid, (g) => { g.wr = addRecord(g.wr || recordFrom(g.log), e); });
}
export const warRecord = (g) => { const d = guildData(g); return d.wr || recordFrom(d.log); }; // и летописи и итогам недели (guild-week.js)

// За W.finalHours часов до конца битвы бот напоминает тем, у кого остались атаки (п. 9): раз за битву (d.finalAt).
// У короткой битвы из админки (forceWar на несколько часов) — нет: напоминание пришло бы вместе с началом. Какие битвы
// уже напомнили, помнится и в памяти (по базе) — их data не разбирается на каждом запросе все шесть часов.
const finalSeen = new WeakMap();
function finalNotes(db, now) {
  if (!(W.finalHours > 0)) return;
  let seen = finalSeen.get(db);
  if (!seen) finalSeen.set(db, (seen = new Set()));
  for (const r of db.prepare("SELECT id, starts_at, ends_at FROM guild_wars WHERE status = 'active' AND ends_at > ? AND ends_at <= ?").all(now, now + W.finalHours * HOUR)) {
    if (seen.has(r.id) || r.ends_at - r.starts_at <= 2 * W.finalHours * HOUR) continue;
    const row = db.prepare('SELECT * FROM guild_wars WHERE id = ?').get(r.id), d = row && parse(row);
    if (!d) continue;
    if (d.finalAt) { seen.add(r.id); continue; } // отметку в памяти — только после записи в базу (запрос мог упасть)
    d.finalAt = now;
    saveData(db, row.id, d);
    const hours = Math.max(1, Math.ceil((row.ends_at - now) / HOUR));
    for (const s of ['A', 'B']) {
      if (!d[s].gid) continue;
      for (const x of d[s].members) {
        const left = W.attacks - d.attacks.filter((a) => a.s === s && a.by === x.id).length;
        if (left > 0) note(x.id, 'gwend', [left, hours]);
      }
    }
  }
}

// Раз за запрос (me, страница гильдии, вкладка «Битва»): закончить битвы, чьё время вышло, и начать окно расписания.
// u — игрок запроса: его запись берётся из памяти, а не из базы. open: false — закрытый тест (beta.js): битвы по
// расписанию не начинаются, их запускает админ для своей гильдии (forceWar).
export function warTick(db, now = Date.now(), u = null, { open = true } = {}) {
  const getU = (id) => (u && id === u.id ? u : loadUser(db, id));
  for (const row of db.prepare("SELECT * FROM guild_wars WHERE status = 'active' AND ends_at <= ?").all(now)) {
    const d = parse(row);
    if (d) finishWar(db, row, d, now, getU); else db.prepare("UPDATE guild_wars SET status = 'done' WHERE id = ?").run(row.id);
  }
  finalNotes(db, now);
  if (!open) return;
  const s = warSlot(now);
  if (s && (Number(getMeta(db, 'gwar_slot')) || 0) < s.slot) {
    startSlot(db, s, now, u?.id || 0);
    setMeta(db, 'gwar_slot', String(s.slot));
    db.prepare("DELETE FROM guild_wars WHERE status = 'done' AND ends_at < ?").run(now - W.keepDays * DAY);
  }
}

// ---------- вид для клиента ----------
// Вкладка «Битва»: расписание, идущая или последняя битва — счёт, соперники (сколько раз атакованы, можно ли
// атаковать), свои (кто сколько атаковал), лента последних атак, награда.
export function warView(db, u, now = Date.now()) {
  const { g, m } = myGuild(db, u);
  const getU = (id) => (id === u.id ? u : loadUser(db, id));
  const ava = (p) => ({ avatar: p.profile.avatar, photo: shownPhoto(p), avatarAlt: altArt(p.cards[p.profile.avatar]) ? 1 : 0, frame: p.profile.frame || null, power: p.power });
  const face = (x) => {
    if (x.team) return { avatar: x.captain, bot: true, power: x.power };
    const p = getU(x.id);
    return p ? ava(p) : { avatar: null, power: 0 };
  };
  // count — всего участников, active — сколько из них заходило за activeDays дней: в битву идут гильдии, где таких
  // не меньше need (старый клиент смотрит только на count). hist — счёт битв гильдии (п. 11), slot — каким слотом
  // команды игрок атаковал в прошлый раз (п. 2: окно атаки предложит его же)
  const out = { now, next: nextWarStart(now), need: W.minMembers, count: countOf(db, g.id), active: activeCount(db, g.id, now, u.id),
    rules: { attacks: W.attacks, perTarget: W.perTarget, ko: W.koPoint, win: W.winPoints, max: MAX_PTS, hours: W.hours, activeDays: W.activeDays || 0 }, war: null,
    hist: warRecord(g), slot: Number.isInteger(u.gwSlot) ? u.gwSlot : null };
  const row = lastWar(db, g.id), d = row && parse(row);
  const active = !!d && row.status === 'active' && now < row.ends_at;
  // между битвами — кто попадёт в состав следующей (п. 11): заходившие в игру за activeDays дней (сам игрок — в игре)
  if (!active) {
    const since = activeSince(now);
    out.roster = db.prepare('SELECT m.user_id AS id, p.last_seen AS seen FROM guild_members m JOIN users p ON p.id = m.user_id WHERE m.guild_id = ? ORDER BY m.joined_at, m.user_id')
      .all(g.id).map((r) => { const p = getU(r.id); return p ? { id: r.id, nick: p.nick, ...ava(p), on: r.id === u.id || (r.seen || 0) >= since } : null; }).filter(Boolean);
  }
  if (!d) return out;
  if (active && d.plan?.length && runBots(db, d, now, getU)) saveData(db, row.id, d);
  const my = sideOf(d, g.id), th = other(my);
  const inRoster = d[my].members.some((x) => x.id === u.id);
  const mine = d.attacks.filter((a) => a.s === my && a.by === u.id);
  const left = inRoster ? Math.max(0, W.attacks - mine.length) : 0;
  const live = mine.some((a) => a.pts === null);
  const nick = (s, id) => d[s].members.find((x) => x.id === id)?.nick || '?';
  const done = (a) => a.pts !== null;
  // защита (п. 7): сколько раз соперник атаковал участника (законченные бои) и сколько из них его команда выстояла
  const defOf = (id) => { const hit = d.attacks.filter((a) => a.s === th && a.to === id && done(a)); return { n: hit.length, held: hit.filter((a) => !a.win).length }; };
  // идущий бой нашего (п. 3 и 8): кто бьёт; номер боя — чтобы остальные могли его смотреть (самому — «Вернуться в бой»)
  const liveOf = (a) => (a ? { nick: nick(my, a.by), me: a.by === u.id, ...(a.by !== u.id && a.bid ? { bid: a.bid } : {}) } : null);
  const won = d.result ? (d.result.winner === 'draw' ? 'draw' : d.result.winner === my ? 'win' : 'loss') : null;
  const R = won === 'loss' ? W.loss : W.win;
  // у законченной битвы счёт — тот, с которым подведён итог (правило счёта могло с тех пор смениться)
  const score = (s) => (d.result ? (s === 'A' ? d.result.a : d.result.b) : sideScore(d, s));
  const limit = targetLimit(d, my);
  out.war = {
    // limit — сколько раз наша гильдия может бить одного соперника в этой битве (зависит от размеров гильдий)
    id: row.id, startsAt: row.starts_at, endsAt: row.ends_at, active, k: d.k, limit, result: won,
    us: { name: d[my].name, emblem: d[my].emblem, level: d[my].level, score: score(my),
      members: d[my].members.map((x) => ({ id: x.id, nick: x.nick, ...face(x), me: x.id === u.id,
        pts: d.attacks.filter((a) => a.s === my && a.by === x.id).map((a) => a.pts), def: defOf(x.id),
        // res — те же атаки с победой и выбитыми (список «Наши» рисует их фишками с короной и огнём, 19.11.2026)
        res: d.attacks.filter((a) => a.s === my && a.by === x.id).map((a) => ({ pts: a.pts, win: !!a.win, kos: Number.isInteger(a.kos) ? a.kos : null })),
        live: x.id === u.id ? null : liveOf(d.attacks.find((a) => a.s === my && a.by === x.id && !done(a))) })) },
    them: { name: d[th].name, emblem: d[th].emblem, level: d[th].level, bot: !!d[th].bot, score: score(th),
      members: d[th].members.map((x) => {
        const hits = d.attacks.filter((a) => a.s === my && a.to === x.id);
        // top — лучшая законченная атака по нему (список соперников рисует её, как «Твои атаки»: корона, огонь, камешки)
        const top = hits.filter(done).reduce((b, a) => (!b || a.pts > b.pts ? a : b), null);
        return { id: x.id, nick: x.nick, ...face(x), hits: hits.length, best: hits.reduce((b, a) => (a.pts !== null && a.pts > b ? a.pts : b), -1),
          top: top ? { pts: top.pts, kos: Number.isInteger(top.kos) ? top.kos : null, win: !!top.win } : null,
          can: active && inRoster && left > 0 && !live && hits.length < limit,
          // кто из наших уже бил его и с чем (п. 1, окно атаки) и идёт ли по нему бой прямо сейчас (п. 3)
          by: hits.filter(done).map((a) => ({ nick: nick(my, a.by), pts: a.pts, win: !!a.win })), live: liveOf(hits.find((a) => !done(a))) };
      }) },
    // why — почему игрока нет в составе: late — вступил после начала, idle — перед началом давно не заходил
    // kos — выбито тянок (плашка «Твои атаки» рисует их камешками; у атак до 19.11.2026 и у идущей — null)
    me: { in: inRoster, left, live, attacks: mine.map((a) => ({ to: nick(th, a.to), pts: a.pts, win: !!a.win, kos: Number.isInteger(a.kos) ? a.kos : null })), def: defOf(u.id), ...(inRoster ? {} : { why: outWhy(m, row, d) }) },
    feed: d.attacks.filter((a) => a.pts !== null).sort((x, y) => y.at - x.at).slice(0, 8)
      .map((a) => ({ us: a.s === my, by: nick(a.s, a.by), to: nick(other(a.s), a.to), pts: a.pts, win: !!a.win, at: a.at })),
    // весь ход битвы (п. 6): законченные атаки обеих сторон по времени — график счёта и лента; kos — выбито тянок,
    // forced — бой доиграл ИИ, когда битва кончилась
    // byId / toId — номера участников (у ботов меньше нуля): лента «Хода битвы» берёт по ним авы из us/them.members
    log: d.attacks.filter(done).sort((x, y) => x.at - y.at).map((a) => ({ us: a.s === my, by: nick(a.s, a.by), to: nick(other(a.s), a.to), byId: a.by, toId: a.to, pts: a.pts,
      kos: Number.isInteger(a.kos) ? a.kos : null, win: !!a.win, at: a.at, ...(a.forced ? { forced: true } : {}) })),
    reward: row.status === 'done' && inRoster && mine.length ? { claimed: d.claimed.includes(u.id), tokens: R.tokens, iskry: R.iskry, item: R.item } : null,
    // главе и заместителям, пока идёт битва, — когда снова можно «Напомнить» (remindWar)
    remind: active && m.role !== 'member' ? { next: (d.remind?.at || 0) + W.remindHours * HOUR } : null,
  };
  return out;
}

// «Напомнить» (19.11.2026, разбор вкладки «Битва», п. 4: «у главы и заместителей — кнопка „Напомнить“: строка в чат и
// уведомление в Telegram тем, кто ещё не атаковал»). Пока идёт битва, глава или заместитель напоминает тем из состава,
// у кого остались атаки (кроме себя): строка в ленте чата (kind 'ev', t: 'warRemind' — в журнал не идёт) и уведомление
// бота (api.js guildNotices, вид gwar — тем, кого сейчас нет в игре). Не чаще раза в W.remindHours часов за битву.
// В ответе lag — кому и сколько атак осталось, hours — до конца битвы.
export function remindWar(db, u, now = Date.now()) {
  const { g, m } = myGuild(db, u);
  if (m.role === 'member') fail('Напомнить могут глава и заместители');
  const row = lastWar(db, g.id), d = row && parse(row);
  if (!d || row.status !== 'active' || now >= row.ends_at) fail('Битва сейчас не идёт');
  const next = (d.remind?.at || 0) + W.remindHours * HOUR;
  if (now < next) {
    const min = Math.ceil((next - now) / 60e3);
    fail(min < 60 ? `Напомнить снова можно через ${min} мин.` : `Напомнить снова можно через ${Math.ceil(min / 60)} ч.`);
  }
  const my = sideOf(d, g.id);
  const lag = d[my].members.filter((x) => x.id !== u.id)
    .map((x) => ({ id: x.id, left: Math.max(0, W.attacks - d.attacks.filter((a) => a.s === my && a.by === x.id).length) })).filter((x) => x.left > 0);
  if (!lag.length) fail('Все уже сделали свои атаки');
  d.remind = { at: now, by: u.id };
  saveData(db, row.id, d);
  const left = lag.reduce((s, x) => s + x.left, 0);
  chatEvent(db, g.id, u.id, { t: 'warRemind', at: now, who: u.nick, n: lag.length, left }, now);
  return { reminded: lag.length, left, next: now + W.remindHours * HOUR, lag, hours: Math.max(1, Math.ceil((row.ends_at - now) / HOUR)) };
}

// Участника m нет в составе битвы: вступил после того, как состав сняли, — late; иначе — idle (был в гильдии, но
// перед началом не заходил W.activeDays дней)
const outWhy = (m, row, d) => (m.joined_at > (d.at || row.starts_at) ? 'late' : 'idle');

// Коротко для me (метки на вкладке): идёт ли битва и сколько атак осталось, ждёт ли награда
export function warBrief(db, gid, uid, now = Date.now()) {
  const row = lastWar(db, gid), d = row && parse(row);
  if (!d) return null;
  const my = sideOf(d, gid);
  const inRoster = d[my].members.some((x) => x.id === uid);
  const used = d.attacks.filter((a) => a.s === my && a.by === uid).length;
  if (row.status === 'active' && now < row.ends_at) return { on: true, left: inRoster ? Math.max(0, W.attacks - used) : 0, until: row.ends_at };
  return { on: false, claim: row.status === 'done' && inRoster && used > 0 && !d.claimed.includes(uid) };
}

// Битва гильдий строкой над лентой чата (19.11.2026, разбор чата, п. 6: «пока идёт битва, сверху строка „312 : 280 · до
// конца 5 ч · у тебя 2 атаки · В бой“»). Идёт — счёт сторон (своя первой), соперник, сколько атак у игрока (in — он в
// составе этой битвы) и до какого времени; кончилась, а награда игрока ждёт — итог (r: win, loss, draw) и claim. Иначе
// null. Отдаёт api.js в каждом ответе ленты (guild/chat, guild/say) — как warBrief, только со счётом.
export function warChat(db, gid, uid, now = Date.now()) {
  const row = lastWar(db, gid), d = row && parse(row);
  if (!d) return null;
  const my = sideOf(d, gid), th = other(my);
  const inRoster = d[my].members.some((x) => x.id === uid);
  const used = d.attacks.filter((a) => a.s === my && a.by === uid).length;
  if (row.status === 'active' && now < row.ends_at) {
    return { on: true, a: sideScore(d, my), b: sideScore(d, th), vs: d[th].name, in: inRoster, left: inRoster ? Math.max(0, W.attacks - used) : 0, until: row.ends_at };
  }
  if (row.status !== 'done' || !inRoster || !used || d.claimed.includes(uid)) return null;
  const a = d.result ? (my === 'A' ? d.result.a : d.result.b) : sideScore(d, my), b = d.result ? (my === 'A' ? d.result.b : d.result.a) : sideScore(d, th);
  return { on: false, a, b, vs: d[th].name, r: a > b ? 'win' : a < b ? 'loss' : 'draw', claim: true };
}

// ---------- атака ----------
// body: { to } — номер соперника из состава чужой гильдии (у ботов — отрицательный)
export function warAttack(db, u, body, now = Date.now()) {
  const { g, m } = myGuild(db, u);
  const row = lastWar(db, g.id), d = row && parse(row);
  if (!d || row.status !== 'active' || now >= row.ends_at) fail('Битва сейчас не идёт');
  const my = sideOf(d, g.id), th = other(my);
  if (!d[my].members.some((x) => x.id === u.id)) {
    fail(outWhy(m, row, d) === 'late' ? 'Ты вступил после начала битвы — в этой не участвуешь' : `Ты не заходил ${W.activeDays} дн. перед началом битвы — в этой не участвуешь`);
  }
  const to = body.to;
  const target = Number.isSafeInteger(to) ? d[th].members.find((x) => x.id === to) : null;
  if (!target) fail('Нет такого соперника');
  if (d.attacks.filter((a) => a.s === my && a.by === u.id).length >= W.attacks) fail('Атаки в этой битве кончились');
  if (d.attacks.filter((a) => a.s === my && a.to === to).length >= targetLimit(d, my)) fail('По этому сопернику атак больше нет — выбери другого');
  const own = attackTeam(u, body.slot); // своя команда: основная или слот команд (п. 2)
  if (ownBattle(db, u, now)) fail('Сначала закончи текущий бой');
  // команда соперника: у бота — та, с которой он собран; у игрока — его основная сейчас (нет её — бот его рейтинга)
  let team = target.team, captain = target.captain, name = target.nick, extra = {};
  if (!team) {
    const p = loadUser(db, to);
    if (p && teamReady(p)) { team = teamUnits(p, cellsOf(u)); captain = p.team.captain; name = p.nick; extra = avaOf(p); } else {
      const bt = botTeamFor(islandIndex(target.trophies || 0), Math.max(300, target.rating));
      team = bt.team; captain = bt.captain;
    }
  }
  const state = createBattle({ a: { name: u.nick, team: own.units, captain: own.captain }, b: { name, team, captain },
    seed: crypto.randomInt(2 ** 31), theme: themeOfDay(now), cells: cellsOf(u) }); // ячейки способностей — по острову нападающего
  const b = { id: crypto.randomUUID(), state,
    meta: { userId: u.id, createdAt: now, turnStartedAt: now, skills: 0, gwar: { war: row.id, side: my, to, nick: name },
      opp: { kind: 'gwar', id: target.team ? null : to, name, guild: d[th].name, trophies: 0, title: null, power: teamPower(team), myPower: teamPower(own.units),
        rating: matchRating(team, captain), myRating: matchRating(own.units, own.captain), ...extra } } };
  const before = publicState(structuredClone(state));
  if (state.active === 'B') aiTurn(state, 'B');
  const events = state.events.splice(0);
  warLogPush(b, events);
  storeBattle(db, b, now);
  d.attacks.push({ s: my, by: u.id, to, at: now, bid: b.id, pts: null });
  saveData(db, row.id, d);
  addGuildXp(db, g.id, u.id, GUILD.points.warAttack, now); // очки активности — за саму атаку
  return view(b, events, null, before);
}

// Команда атаки (п. 2: «выбор состава перед „В бой“, как в Испытаниях»): без slot — основная; со slot — этот слот
// команд (пять разных открытых тянок, капитан — его). Слот запоминается (u.gwSlot): окно атаки в следующий раз
// предложит его же. Защищает в битве по-прежнему основная команда.
function attackTeam(u, slot) {
  if (slot === undefined || slot === null) {
    if (!teamReady(u)) fail('Собери команду из 5 тянок');
    return { units: teamUnits(u), captain: u.team.captain };
  }
  if (!Number.isInteger(slot) || slot < 0 || slot >= TEAM_SLOTS) fail('Нет такого слота');
  const s = ensureSlots(u)[slot];
  if (!s) fail('Этот слот команды пуст');
  const ids = s.ids;
  if (!Array.isArray(ids) || ids.length !== 5 || new Set(ids).size !== 5 || ids.some((id) => typeof id !== 'string' || !CARD[id] || !u.cards[id]?.u)) fail('В этом слоте не хватает тянок');
  u.gwSlot = slot;
  return { units: ids.map((id) => unitOf(u, id)), captain: ids.includes(s.captain) ? s.captain : ids[0] };
}

// Разведка перед атакой (п. 1: «пять тянок соперника, твоя команда рядом, до +8 очков и кто из наших его уже бил»):
// команда, которую встретит атака, — у бота его собственная, у игрока основная сейчас (её нет — атака соберёт бота
// его силы: тогда team: null). Красота — по уровню и звёздам, как на карте. Кто уже бил — в guild/war (them.members[].by).
// Ничего не меняет.
export function warScout(db, u, body, now = Date.now()) {
  const { g } = myGuild(db, u);
  const row = lastWar(db, g.id), d = row && parse(row);
  if (!d || row.status !== 'active' || now >= row.ends_at) fail('Битва сейчас не идёт');
  const th = other(sideOf(d, g.id));
  const to = body?.to;
  const target = Number.isSafeInteger(to) ? d[th].members.find((x) => x.id === to) : null;
  if (!target) fail('Нет такого соперника');
  let team = target.team, captain = target.captain;
  if (!team) {
    const p = loadUser(db, to);
    if (p && teamReady(p)) { team = teamUnits(p, cellsOf(u)); captain = p.team.captain; }
  }
  team = team?.filter((t) => CARD[t.id]);
  if (!team?.length) return { to, team: null };
  return { to, captain, power: teamPower(team),
    team: team.map((t) => ({ id: t.id, level: t.level, stars: t.stars, alt: t.alt ? 1 : 0, beauty: Math.round(beauty(CARD[t.id], t.level, t.stars)) })) };
}

// Ход атаки для зрителей (п. 8: «Смотреть» атаку своего): события боя атаки копятся в meta.log, как у живого боя
// (duel.js), — guild/war/watch отдаёт их с номера since. Законченный бой хранит только события последнего хода (их ещё
// заберёт зритель), номер первого из них — meta.logBase: весь ход в базе раздул бы бой в несколько раз (обычный — ~3 КБ),
// а бои хранятся две недели. Зовут warAttack, arena.js (ход игрока, догонка таймера) и resolveLive.
export function warLogPush(b, events) {
  if (!b.meta.gwar || !events?.length) return;
  const log = (b.meta.log ||= []);
  log.push(...events);
  if (b.state.status === 'done') { b.meta.logBase = (b.meta.logBase || 0) + log.length - events.length; b.meta.log = events.slice(); }
}

// Смотреть атаку своего (п. 8): бой атаки глазами зрителя, как дружеский бой в чате (duel.js watch) — только участникам
// гильдии атакующего и не ему самому. Без since — нынешнее состояние без событий, с since — события с этого номера.
// Таймер хода тот же, что у атакующего: бросил бой — за него ходит ИИ (catchUpSolo, как при любом его запросе к бою; его
// запись при этом сохраняется здесь же). watch — ники сторон, host — атакующий (плашка внизу экрана).
export function warWatch(db, u, body, now = Date.now()) {
  const { g } = myGuild(db, u);
  const r = db.prepare('SELECT * FROM battles WHERE id = ?').get(String(body?.bid ?? ''));
  if (!r) fail('Боя уже нет');
  const b = { id: r.id, state: JSON.parse(r.state), meta: JSON.parse(r.meta) };
  const G = b.meta.gwar;
  const wr = G && db.prepare('SELECT * FROM guild_wars WHERE id = ?').get(G.war), d = wr && parse(wr);
  if (!d || d[G.side]?.gid !== g.id) fail('Боя уже нет');
  if (b.meta.userId === u.id) fail('Это твой бой — вернись в него');
  const host = loadUser(db, b.meta.userId);
  if (b.state.status === 'active' && host && catchUpSolo(db, host, b, now)) saveUser(db, host);
  const base = b.meta.logBase || 0, log = b.meta.log || [], seq = base + log.length;
  const n = body.since === undefined || body.since === null ? null : Math.max(base, Math.min(Math.floor(Number(body.since) || 0), seq));
  return { ...view(b, n === null ? [] : log.slice(n - base), null, null), seq,
    watch: { a: [host?.nick || '?'], b: [G.nick || b.meta.opp?.name || '?'], gwar: true },
    host: host ? { id: host.id, nick: host.nick, trophies: host.trophies, ...avaOf(host) } : null };
}

// Итог атаки (зовёт finishBattle в arena.js): очки — в битву, игроку — опыт и очки пропуска, как за обычный бой.
// Трофеи и награды арены не трогаются. Битва уже закончилась (бой доиграл ИИ при подведении итога) — счёт прежний.
export function finishWarAttack(db, u, b, now = Date.now()) {
  const st = b.state, G = b.meta.gwar;
  const kos = st.sides.B.units.filter((x) => !x.alive).length, win = st.winner === 'A';
  let pts = score(kos, win), late = false, left = 0;
  const row = db.prepare('SELECT * FROM guild_wars WHERE id = ?').get(G.war), d = row && parse(row);
  if (d) {
    const a = d.attacks.find((x) => x.bid === b.id);
    if (a && a.pts === null && row.status === 'active') { Object.assign(a, { pts, kos, win }); saveData(db, row.id, d); } else { late = true; if (a && a.pts !== null) pts = a.pts; }
    left = Math.max(0, W.attacks - d.attacks.filter((x) => x.s === G.side && x.by === u.id).length);
  }
  u.stats.skills += b.meta.skills;
  u.stats.gwar = (u.stats.gwar || 0) + 1;
  bumpTask(u, 'battles', 1);
  bumpTask(u, 'skills', b.meta.skills);
  const xp = XP.battle + (win ? XP.win : 0);
  addXp(u, xp);
  const pass = SEASON.pass.points.battle + (win ? SEASON.pass.points.win : 0);
  addPassPoints(u, pass);
  return { win, reason: st.reason, gwar: { war: G.war, pts, kos, max: MAX_PTS, to: G.nick, left, ...(late ? { late: true } : {}) },
    trophies: u.trophies, trophiesDelta: 0, iskry: 0, xp, pass, chest: null, newIsland: null };
}

// ---------- награда ----------
// Забрать награды за законченные битвы своей гильдии, в которых игрок атаковал (обычно одна — последняя)
export function claimWar(db, u, now = Date.now()) {
  const { g } = myGuild(db, u);
  const rows = db.prepare("SELECT * FROM guild_wars WHERE (a_id = ? OR b_id = ?) AND status = 'done' AND ends_at > ? ORDER BY ends_at").all(g.id, g.id, now - W.keepDays * DAY);
  const rewards = [];
  for (const row of rows) {
    const d = parse(row);
    if (!d || !d.result) continue;
    const my = sideOf(d, g.id);
    if (d.claimed.includes(u.id) || !d.attacks.some((a) => a.s === my && a.by === u.id)) continue;
    const res = d.result.winner === 'draw' ? 'draw' : d.result.winner === my ? 'win' : 'loss';
    const R = res === 'loss' ? W.loss : W.win;
    addTokens(u, R.tokens);
    u.iskry += R.iskry;
    const item = randInt(1e6) / 1e6 < R.item ? dropItem(u, R.itemQ) : null;
    d.claimed.push(u.id);
    saveData(db, row.id, d);
    rewards.push({ war: row.id, result: res, vs: d[other(my)].name, tokens: R.tokens, iskry: R.iskry, item });
  }
  if (!rewards.length) fail('Награды за битву нет');
  return { rewards };
}

// ---------- для проверок (админка в игре) ----------
// Начать битву гильдии сейчас, не дожидаясь расписания и не глядя на число участников: против гильдии ботов.
// Состав — как в битве по расписанию: кто заходил за W.activeDays дней (asker — игрок, для чьей гильдии её начинают:
// он в составе всегда); не заходил никто — весь список.
export function forceWar(db, gid, now = Date.now(), hours = W.hours, asker = 0) {
  const g = guildRow(db, gid) || fail('Гильдия не найдена');
  if (db.prepare("SELECT 1 FROM guild_wars WHERE (a_id = ? OR b_id = ?) AND status = 'active' AND ends_at > ?").get(gid, gid, now)) fail('У этой гильдии битва уже идёт');
  let members = rosterOf(db, gid, now, asker);
  if (!members.length) members = rosterOf(db, gid, now, 0, true);
  if (!members.length) fail('В гильдии никого нет');
  return startWar(db, { g, members }, null, 0, now, now + hours * HOUR, now);
}
// Закончить идущую битву гильдии сейчас: итог подведёт следующий запрос любого игрока (warTick)
export function endWarNow(db, gid, now = Date.now()) {
  const r = db.prepare("UPDATE guild_wars SET ends_at = ? WHERE (a_id = ? OR b_id = ?) AND status = 'active' AND ends_at > ?").run(now, gid, gid, now);
  if (!Number(r.changes)) fail('У этой гильдии битва сейчас не идёт');
  return true;
}
