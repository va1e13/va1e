// Дружеские бои в гильдии (часть «б», 15.11.2026, docs/gildii.md §5–6). Вызов (guild_duels) вешается в чат гильдии
// карточкой (хозяин игры: «перенести дружеские бои в чат гильдии»; чат — game/guild.js), его видят все участники;
// кто первым принял — тот и соперник. Карточка живёт в ленте и дальше: «выбирают карты», «бой идёт», кто победил и
// короткая стата боя (chatCard, duelStats в duel.js). Вызов, который не стал боем (истёк, снят, заменён новым,
// отменён посреди выбора), из ленты убирается (chatDrop; 19.11.2026, хозяин игры: «сообщение о том что вызов снят чтоб
// пропадало и оставалось только после проведенного боя с небольшой статой»). Бой живой — тот же, что с другом (game/duel.js: опрос pvp/poll, таймер хода на
// сервере, каждый видит себя внизу), без трофеев, наград и опыта гильдии.
//
// Режимы (GUILD.duel.modes; 16.11.2026, хозяин игры: «оставь ток зеркало и 2 на 2… режим с выбором карт как в клэш
// рояле… у всех были равные карты»; 17.11.2026 — «Зеркало» заменено на «1 на 1»):
//   own    — «1 на 1»: каждый — своей основной командой (те же тянки и капитан, что на арене), но все карты — на
//            максимальном уровне: GUILD.duel.level-го уровня с GUILD.duel.stars звёздами, без вещей и Преображения
//            (ownTeam; второй арт — как выбрал игрок). Хозяин игры, 17.11.2026: «Его основная команда делается сразу
//            же на максимальный левел. И моя основная команда делается на максимальный левел. Вот и всё». Сила не
//            уравнивается — решают сами карты. До этого в тот же день режим уравнивал силу (слабой команде прибавка
//            до силы сильной, 11ea46f) — хозяин игры выбрал максимальный уровень без прибавки;
//   mirror — «Зеркало» (до 17.11.2026): обоим одна и та же случайная команда из пяти тянок. Вызвать его больше нельзя,
//            но вызов, повешенный до обновления, ещё может висеть в базе — его принимают как раньше;
//   draft  — «Выбор карт», как Mega Draft в Clash Royale (GUILD.duel.draft). Приняли вызов — у обоих открывается
//            общее поле: 36 случайных тянок (ряд Mythic, два ряда Legendary, ряд Epic). Берут по очереди: первый —
//            одну, дальше по две, последнюю одну берёт второй. Каждый набирает take — две Mythic, две Legendary и
//            одну Epic (с вечера 16.11.2026; до этого — одну, две и две: числа и слова хозяина игры — в config.js):
//            редкости у команд равные; взятая тянка сопернику уже не достанется. Оба видят поле и обе
//            команды. На одну тянку — pickSeconds секунд: не успел — берёт игра (случайную из доступных), и на
//            следующие выборы этого игрока даётся slowSeconds, пока он не выберет сам. Все десять взяты — бой
//            начинается: первая взятая Mythic — капитан в центре подиума, по бокам вторая Mythic и Legendary, в
//            запасе Legendary и Epic. Состояние выбора —
//            guild_duels.data (см. draftOf). Первая версия (16.11.2026 утром) давала каждому пары «одну себе —
//            вторую сопернику»; хозяину игры она не подошла: «у вас открывается поле с картами… и вы по очереди
//            пикаете»;
//   duo    — 2 на 2 (config.js DUO, battle.js): у пар одинаковые тройки случайных тянок — первый игрок каждой
//            стороны получает одну тройку, второй — другую; в каждой — Mythic, Legendary и Epic (напарники тоже
//            равны); две на подиуме, третья в запасе. Вызов — сбор четверых:
//            каждый встаёт к тому, кто позвал, или против; бой начинается, когда заняты все четыре места.
// Карты у всех — GUILD.duel.level-го уровня с GUILD.duel.stars звёздами, без вещей и Преображения.
// До 16.11.2026 были ещё «Классика» (своя команда) и «Правило» (бой с условием) — в них решала коллекция; их
// карточки остались в лентах чатов (режимы classic и rule клиент по-прежнему умеет подписать).
// Вызов ждёт GUILD.duel.waitSeconds (сбор 2 на 2 — с последнего, кто встал). Фоновых таймеров нет: истёкшее
// убирается и выбор карт двигается на запросах игроков (опрос guild/duel/wait у тех, кто ждёт или выбирает).

import crypto from 'node:crypto';
import { GUILD, DUO, RARITY } from '../config.js';
import { CARD, POOL_ALL, stats } from '../cards.js';
import { loadUser } from '../db.js';
import { createBattle, publicState } from './battle.js';
import { GameError, fail, teamPower, teamReady, altArt } from './user.js';
import { loadBattle, storeBattle, avaOf } from './arena.js';
import { viewFor, ownBattle, abandoned } from './duel.js';
import { chatPost, chatCard, chatDrop, chatRate, muteCheck } from './guild.js';
import { reqView } from './guild-req.js';

const D = GUILD.duel, DR = D.draft;
const WAIT = D.waitSeconds * 1000;
const RANK = Object.fromEntries(Object.keys(RARITY).map((r, i) => [r, i])); // common … mythic — по возрастанию
// «Выбор карт»: редкости набора от самой редкой, тянок у игрока, выборов на двоих и очередь выборов (0 — тот, кто
// выбирает первым, 1 — второй; DR.order — по сколько тянок берут за ход)
const DRAFT_RAR = Object.keys(DR.take).sort((x, y) => RANK[y] - RANK[x]);
const TEAM_N = DRAFT_RAR.reduce((n, r) => n + DR.take[r], 0);
const PICKS = TEAM_N * 2;
const ORDER = DR.order.flatMap((n, k) => Array(n).fill(k % 2));
if (ORDER.length !== PICKS || ORDER.filter((x) => x === 0).length !== TEAM_N || DRAFT_RAR.some((r) => !(DR.pool[r] >= DR.take[r] * 2))) {
  throw new Error('GUILD.duel.draft: order, take and pool do not match');
}
const memberOf = (db, uid) => db.prepare('SELECT * FROM guild_members WHERE user_id = ?').get(uid) || null;
const need = (db, u) => memberOf(db, u.id) || fail('Ты не в гильдии');
const toId = (x) => { const n = typeof x === 'number' || typeof x === 'string' ? Number(x) : NaN; return Number.isSafeInteger(n) && n >= 1 ? n : fail('Вызова уже нет'); };
const seatsOf = (row) => { try { const s = JSON.parse(row.seats); return { a: Array.isArray(s.a) ? s.a : [], b: Array.isArray(s.b) ? s.b : [] }; } catch { return { a: [], b: [] }; } };
// Выбор карт этого вызова (режим draft после того, как вызов приняли) или null:
// { pool: [id…] — поле по рядам (редкости — от самой редкой), first: 'A' | 'B' — кто выбирает первым (A — позвавший),
//   picks: [{ s: 'A' | 'B', id, auto? }] — взятые тянки по порядку (auto — взяла игра: время вышло),
//   at — когда начался отсчёт текущего выбора, slow: { A, B } — сторона пропустила выбор: ей даётся меньше времени }
const draftOf = (row) => {
  if (!row?.data) return null;
  try {
    const d = JSON.parse(row.data);
    return d && Array.isArray(d.pool) && Array.isArray(d.picks) && (d.first === 'A' || d.first === 'B') && typeof d.at === 'number' ? d : null;
  } catch { return null; }
};
// Истёкшие вызовы уходят с доски, их карточки — из чата. У выбора карт touched — время последней взятой тянки: если за
// WAIT после него никто из двоих не пришёл, бой не состоялся — карточка тоже уходит.
function expire(db, now) {
  for (const r of db.prepare('SELECT id, msg_id, data FROM guild_duels WHERE touched <= ?').all(now - WAIT)) {
    if (r.msg_id) chatDrop(db, r.msg_id);
    db.prepare('DELETE FROM guild_duels WHERE id = ?').run(r.id);
  }
}
const reason = (fn) => { try { fn(); return null; } catch (e) { if (e instanceof GameError) return e.message; throw e; } };
const who = (p) => ({ id: p.id, nick: p.nick, ...avaOf(p) });
const seated = (row, uid) => { const st = seatsOf(row); return st.a.includes(uid) || st.b.includes(uid); };
// вызов гильдии, в котором игрок сейчас выбирает карты
const draftRowOf = (db, gid, uid) => db.prepare('SELECT * FROM guild_duels WHERE guild_id = ? AND data IS NOT NULL').all(gid).find((r) => seated(r, uid)) || null;
const dropRow = (db, row) => {
  if (row.msg_id) chatDrop(db, row.msg_id);
  db.prepare('DELETE FROM guild_duels WHERE id = ?').run(row.id);
};

// ---------- карты ----------
// Карты дружеского боя: уровень и звёзды у всех одни (вещей и второго арта нет)
const unitsOf = (ids) => ids.map((id) => ({ id, level: D.level, stars: D.stars, alt: 0 }));
const take = (pool) => pool.splice(crypto.randomInt(pool.length), 1)[0];
const rarest = (ids) => ids.slice().sort((x, y) => RANK[CARD[y].rarity] - RANK[CARD[x].rarity])[0];
// «Зеркало»: пять случайных разных тянок, капитан — самая редкая из них
function mirrorIds() {
  const pool = POOL_ALL.slice(), ids = [];
  while (ids.length < 5 && pool.length) ids.push(take(pool).id);
  return { ids, captain: rarest(ids) };
}
// «2 на 2»: две тройки случайных разных тянок — первым игрокам сторон и вторым. В каждой — по тянке редкостей D.trio
// (Mythic, Legendary, Epic): равны и пары между собой, и напарники. Первые две — на подиуме, третья в запасе; капитан
// тройки — самая редкая.
function duoTrios() {
  const used = new Set();
  return [0, 1].map(() => {
    const ids = D.trio.slice(0, DUO.cards).map((r) => {
      const c = take(POOL_ALL.filter((x) => x.rarity === r && !used.has(x.id)));
      used.add(c.id);
      return c.id;
    });
    return { ids, captain: rarest(ids) };
  });
}

// «1 на 1»: основная команда игрока (те же тянки по местам и тот же капитан, что на арене), все карты — на
// максимальном уровне (как в других дружеских боях: unitsOf), без вещей; второй арт — как выбрал сам игрок
const ownTeam = (p) => ({ team: p.team.ids.map((id) => ({ id, level: D.level, stars: D.stars, alt: altArt(p.cards[id]) ? 1 : 0 })), captain: p.team.captain });

// ---------- кто может в бой ----------
// Можно ли этому игроку сейчас в бой (нет — отказ с причиной): не выбирает ли он карты и не идёт ли другой бой. В
// «1 на 1» нужна своя основная команда (mode — режим вызова); в остальных режимах карты выдаёт игра.
function checkFighter(db, u, gid, now, mode) {
  if (draftRowOf(db, gid, u.id)) fail('Сначала закончи выбор карт');
  if (ownBattle(db, u, now)) fail('Сначала закончи текущий бой');
  if (mode === 'own' && !teamReady(u)) fail('Собери команду из 5 тянок');
}
// то же про игрока, который уже стоит в вызове (не игрок запроса): его бой не догоняем — только смотрим
function stillFits(db, p, row, now) {
  if (!p || memberOf(db, p.id)?.guild_id !== row.guild_id) return false;
  const pb = loadBattle(db, p.id);
  return !pb || abandoned(pb, now);
}

function rowView(db, u, row, now) {
  const st = seatsOf(row), ids = [...st.a, ...st.b];
  const ppl = Object.fromEntries(ids.map((id) => [id, id === u.id ? u : loadUser(db, id)]));
  const seat = (list) => list.map((id) => (ppl[id] ? who(ppl[id]) : null)).filter(Boolean);
  const joined = ids.includes(u.id);
  // личный вызов (19.11.2026): принять может только тот, кому он брошен
  const to = row.to_id ? (row.to_id === u.id ? u : loadUser(db, row.to_id)) : null;
  const notMine = !!to && to.id !== u.id && row.from_id !== u.id;
  return { id: row.id, mode: row.mode, rule: row.rule || null, from: row.from_id, a: seat(st.a), b: seat(st.b), need: row.mode === 'duo' ? 2 : 1,
    expiresAt: row.touched + WAIT, mine: row.from_id === u.id, joined, ...(to ? { to: to.id, toNick: to.nick } : {}),
    block: joined ? null : notMine ? `Этот вызов — лично для ${to.nick}` : reason(() => checkFighter(db, u, row.guild_id, now, row.mode)) };
}

// Доска вызовов своей гильдии: свой вызов и те, где игрок уже стоит, — первыми. Вызовы, где уже выбирают карты,
// на доску не идут: принять их нельзя.
export function duelBoard(db, u, now = Date.now()) {
  const m = need(db, u);
  expire(db, now);
  const duels = db.prepare('SELECT * FROM guild_duels WHERE guild_id = ? AND data IS NULL ORDER BY id DESC').all(m.guild_id).map((r) => rowView(db, u, r, now))
    .sort((x, y) => Number(y.joined) - Number(x.joined));
  return { duels, modes: D.modes, wait: D.waitSeconds };
}

// Игрок выходит из всех вызовов, кроме keep: свой снимается (карточка уходит из чата), из чужих сборов 2 на 2
// он уходит. Вызов, где он уже выбирает карты, снимается целиком — без него бой не начать.
function leaveAll(db, uid, gid, keep = 0) {
  for (const r of db.prepare('SELECT * FROM guild_duels WHERE guild_id = ? OR from_id = ?').all(gid, uid)) {
    if (r.id === keep) continue;
    if (r.from_id === uid) { dropRow(db, r); continue; }
    const st = seatsOf(r);
    if (!st.a.includes(uid) && !st.b.includes(uid)) continue;
    if (r.data) { dropRow(db, r); continue; }
    db.prepare('UPDATE guild_duels SET seats = ? WHERE id = ?').run(JSON.stringify({ a: st.a.filter((x) => x !== uid), b: st.b.filter((x) => x !== uid) }), r.id);
  }
}

// Повесить вызов: режим из GUILD.duel.modes. Вызов встаёт в чат гильдии карточкой — это сообщение, с той же частотой,
// что текст (chatRate). Прежний свой вызов заменяется (его карточка уходит из чата). В ответе — доска и номер карточки.
export function postDuel(db, u, body, now = Date.now()) {
  const m = need(db, u);
  expire(db, now);
  const mode = typeof body?.mode === 'string' && D.modes.includes(body.mode) ? body.mode : fail('Нет такого режима');
  // лично участнику (19.11.2026, «Состав», вторая пачка: «Вызвать на бой» из его карточки): принять может только он;
  // 2 на 2 лично не зовут — там нужны четверо
  let to = null;
  if (body?.to !== undefined && body.to !== null) {
    const tid = Number(body.to);
    if (!Number.isSafeInteger(tid) || tid <= 0) fail('Игрок не найден');
    if (tid === u.id) fail('Себя не вызвать');
    if (memberOf(db, tid)?.guild_id !== m.guild_id) fail('Этот игрок не в твоей гильдии');
    if (mode === 'duo') fail('Лично — только «1 на 1» и «Выбор карт»');
    to = loadUser(db, tid) || fail('Игрок не найден');
  }
  muteCheck(m, now); // вызов — тоже сообщение в чате
  checkFighter(db, u, m.guild_id, now, mode);
  chatRate(u, now);
  leaveAll(db, u.id, m.guild_id);
  const id = Number(db.prepare("INSERT INTO guild_duels (guild_id, from_id, mode, rule, seats, created_at, touched, to_id) VALUES (?, ?, ?, '', ?, ?, ?, ?)")
    .run(m.guild_id, u.id, mode, JSON.stringify({ a: [u.id], b: [] }), now, now, to ? to.id : null).lastInsertRowid);
  const msg = chatPost(db, m.guild_id, u.id, { kind: 'duel', data: { duel: id, mode, rule: null, s: 'open', ...(to ? { to: to.id, toNick: to.nick } : {}) } }, now);
  db.prepare('UPDATE guild_duels SET msg_id = ? WHERE id = ?').run(msg, id);
  return { ...duelBoard(db, u, now), msg, ...(to ? { to: to.id } : {}) };
}

// Снять свой вызов или уйти из чужого сбора 2 на 2 (посреди выбора карт — выбор отменяется)
export function leaveDuel(db, u, now = Date.now()) {
  const m = need(db, u);
  leaveAll(db, u.id, m.guild_id);
  return duelBoard(db, u, now);
}

const card = (p, team) => ({ id: p.id, nick: p.nick, power: teamPower(team), title: p.profile?.title || null, trophies: p.trophies, ...avaOf(p) });
const battleView = (b, u) => viewFor(b, u.id, { since: 0, before: b.meta.start });

// Принять вызов. «1 на 1» (и прежнее «Зеркало») — бой начинается сразу (в ответе battle). «Выбор карт» — начинается
// выбор (в ответе draft).
// 2 на 2 — side: 'a' — к тому, кто позвал, 'b' — против; бой начинается, когда заняты все четыре места, до того в
// ответе — доска.
export function joinDuel(db, u, body, now = Date.now()) {
  const m = need(db, u);
  expire(db, now);
  const row = db.prepare('SELECT * FROM guild_duels WHERE id = ? AND guild_id = ?').get(toId(body?.id), m.guild_id);
  if (!row) fail('Вызова уже нет');
  if (row.data) fail('Этот вызов уже приняли');
  const st = seatsOf(row);
  if (row.from_id === u.id) fail('Это твой вызов');
  if (row.to_id && row.to_id !== u.id) fail(`Этот вызов — лично для ${loadUser(db, row.to_id)?.nick || '…'}`);
  checkFighter(db, u, m.guild_id, now, row.mode);
  // кто уже стоит, но больше не может в бой (вышел из гильдии, ушёл в другой бой) — освобождает место
  const ppl = {};
  for (const id of [...st.a, ...st.b]) ppl[id] = loadUser(db, id);
  const keep = (id) => id !== u.id && stillFits(db, ppl[id], row, now);
  st.a = st.a.filter(keep);
  st.b = st.b.filter(keep);
  // позвавший пропал (или в «1 на 1» у него больше нет команды) — вызова больше нет
  if (!st.a.includes(row.from_id) || (row.mode === 'own' && !teamReady(ppl[row.from_id]))) {
    dropRow(db, row);
    fail('Вызова уже нет');
  }
  if (row.mode !== 'duo') {
    st.b = [u.id];
  } else {
    const side = body?.side === 'a' ? 'a' : body?.side === 'b' ? 'b' : fail('Выбери сторону');
    if (st[side].length >= 2) fail('На этой стороне уже двое');
    st[side].push(u.id);
  }
  leaveAll(db, u.id, m.guild_id); // свой вызов и места в других сборах — снимаются (этот вызов — чужой, его не трогает: себя в нём ещё нет)
  ppl[u.id] = u;
  const full = row.mode === 'duo' ? st.a.length === 2 && st.b.length === 2 : st.b.length === 1;
  if (!full) {
    db.prepare('UPDATE guild_duels SET seats = ?, touched = ? WHERE id = ?').run(JSON.stringify(st), now, row.id);
    return duelBoard(db, u, now);
  }
  for (const id of [...st.a, ...st.b]) if (id !== u.id) leaveAll(db, id, m.guild_id, row.id);
  const names = { an: st.a.map((id) => ppl[id].nick), bn: st.b.map((id) => ppl[id].nick) };
  if (row.mode === 'draft') {
    // выбор карт: вызов остаётся в базе до начала боя, его карточка — «выбирают карты»
    const d = newDraft(now);
    const next = { ...row, seats: JSON.stringify(st), data: JSON.stringify(d), touched: now };
    db.prepare('UPDATE guild_duels SET seats = ?, data = ?, touched = ? WHERE id = ?').run(next.seats, next.data, now, row.id);
    if (row.msg_id) chatCard(db, row.msg_id, { s: 'draft', a: st.a, b: st.b, ...names });
    return { draft: draftView(db, u, next, d) };
  }
  db.prepare('DELETE FROM guild_duels WHERE id = ?').run(row.id);
  let b;
  if (row.mode === 'duo') b = startDuo(db, row, st, ppl, now);
  else if (row.mode === 'own') b = startOwn(db, row, ppl[row.from_id], u, now);
  else { const t = mirrorIds(), tm = { team: unitsOf(t.ids), captain: t.captain }; b = startSolo(db, row, ppl[row.from_id], u, now, { A: tm, B: tm }); }
  // карточка в чате: бой идёт — кто против кого (ники на момент боя; итог допишет finishDuel в duel.js)
  if (row.msg_id) chatCard(db, row.msg_id, { s: 'battle', a: st.a, b: st.b, ...names, bid: b.id });
  return { battle: battleView(b, u) };
}

// Бой 1 на 1. t — команды сторон: { A: { team, captain }, B: … } (team — карты для боя: unitsOf или ownTeam). extra —
// что ещё записать в бой (у «Выбора карт» — кто что взял: клиент доигрывает последние полёты тянок, когда бой уже
// начат).
function startSolo(db, row, a, bUser, now, t, extra = {}) {
  const ta = t.A, tb = t.B;
  const state = createBattle({
    a: { name: a.nick, team: ta.team, captain: ta.captain },
    b: { name: bUser.nick, team: tb.team, captain: tb.captain },
    seed: crypto.randomInt(2 ** 31), theme: null,
    cells: 2, // карты на максимальном уровне у обоих — работают обе ячейки способностей, остров игроков не важен
  });
  const start = publicState(structuredClone(state));
  const b = { id: crypto.randomUUID(), state,
    meta: { userId: a.id, createdAt: now, turnStartedAt: now, skills: 0, start, log: state.events.splice(0),
      pvp: { a: card(a, ta.team), b: card(bUser, tb.team), missed: { A: 0, B: 0 }, guild: row.guild_id, mode: row.mode, rule: null, chat: row.msg_id || null, ...extra } } };
  storeBattle(db, b, now);
  return b;
}

// «1 на 1»: основные команды обоих на максимальном уровне (ownTeam)
const startOwn = (db, row, a, bUser, now) => startSolo(db, row, a, bUser, now, { A: ownTeam(a), B: ownTeam(bUser) });

// Бой 2 на 2: у пар одинаковые тройки — первый игрок каждой стороны получает одну, второй — другую; две тянки на
// подиуме, третья в запасе
function startDuo(db, row, st, ppl, now) {
  const trios = duoTrios(), teams = {};
  const player = (id, k) => {
    teams[id] = unitsOf(trios[k].ids);
    return { name: ppl[id].nick, team: teams[id], captain: trios[k].captain };
  };
  const A = st.a.map(player), B = st.b.map(player);
  const state = createBattle({
    a: { name: A.map((x) => x.name).join(' & '), players: A }, b: { name: B.map((x) => x.name).join(' & '), players: B },
    seed: crypto.randomInt(2 ** 31), theme: null, duo: true, cells: 2,
  });
  const start = publicState(structuredClone(state));
  const cards = Object.fromEntries([...st.a, ...st.b].map((id) => [id, card(ppl[id], teams[id])]));
  const side = (ids) => ({ ...cards[ids[0]], nick: ids.map((id) => cards[id].nick).join(' & '), power: ids.reduce((s, id) => s + cards[id].power, 0) });
  const b = { id: crypto.randomUUID(), state,
    meta: { userId: st.a[0], createdAt: now, turnStartedAt: now, skills: 0, start, log: state.events.splice(0),
      pvp: { a: side(st.a), b: side(st.b), seats: { A: st.a.slice(), B: st.b.slice() }, cards, missed: { A: [0, 0], B: [0, 0] },
        guild: row.guild_id, mode: 'duo', rule: null, chat: row.msg_id || null } } };
  storeBattle(db, b, now);
  return b;
}

// ---------- выбор карт ----------
const other = (s) => (s === 'A' ? 'B' : 'A');
const sideOf = (row, uid) => (seatsOf(row).a[0] === uid ? 'A' : 'B');
// Новый выбор: поле — DR.pool случайных тянок каждой редкости, ряд за рядом; первый выбор ждёт на openSeconds дольше
function newDraft(now) {
  const pool = [];
  for (const r of DRAFT_RAR) {
    const src = POOL_ALL.filter((c) => c.rarity === r);
    if (src.length < DR.pool[r]) fail('Для выбора карт не хватает тянок');
    for (let k = 0; k < DR.pool[r]; k++) pool.push(take(src).id);
  }
  const first = DR.first === 'poster' ? 'A' : DR.first === 'joiner' ? 'B' : crypto.randomInt(2) ? 'A' : 'B';
  return { pool, first, picks: [], at: now + DR.openSeconds * 1000, slow: { A: 0, B: 0 } };
}
// чей сейчас выбор (null — все тянки взяты), сколько на него времени и когда оно выйдет
const pickerOf = (d) => (d.picks.length >= PICKS ? null : ORDER[d.picks.length] === 0 ? d.first : other(d.first));
const pickMs = (d, s) => (d.slow?.[s] ? DR.slowSeconds : DR.pickSeconds) * 1000;
const deadlineOf = (d) => d.at + pickMs(d, pickerOf(d));
// тянка ещё на поле; сторона ещё набирает эту редкость; что стороне можно взять сейчас
const takenIn = (d, id) => d.picks.some((p) => p.id === id);
const haveOf = (d, s, rarity) => d.picks.filter((p) => p.s === s && CARD[p.id]?.rarity === rarity).length;
const roomFor = (d, s, id) => haveOf(d, s, CARD[id].rarity) < (DR.take[CARD[id].rarity] || 0);
const legalFor = (d, s) => d.pool.filter((id) => !takenIn(d, id) && roomFor(d, s, id));
// Время текущего выбора вышло — тянку берёт игра (случайную из тех, что стороне можно взять), и дальше этой стороне
// даётся меньше времени (slow), пока она не выберет сама: соперник не ждёт пропавшего по pickSeconds на каждую тянку.
// Отсчёт следующего выбора идёт от конца прежнего — сколько бы запросов ни было. true — что-то взято.
function tickDraft(d, now) {
  let changed = false;
  for (let s = pickerOf(d); s && now >= deadlineOf(d); s = pickerOf(d)) {
    const opts = legalFor(d, s);
    if (!opts.length) break;
    const at = deadlineOf(d);
    d.picks.push({ s, id: opts[crypto.randomInt(opts.length)], auto: 1 });
    d.slow = { ...d.slow, [s]: 1 };
    d.at = at;
    changed = true;
  }
  return changed;
}
// Команда стороны по взятым тянкам — по убыванию редкости, внутри редкости — в порядке выбора: первая — капитан в
// центре подиума, вторая — слева, третья — справа, остальные — в запасе. При наборе «две Mythic, две Legendary,
// одна Epic»: первая взятая Mythic — капитан, вторая Mythic и первая Legendary — по бокам, вторая Legendary и Epic —
// в запасе. Клиент расставляет места так же (guild-board.js dSlotOf).
function draftTeam(d, s) {
  const [cap, ...rest] = d.picks.filter((p) => p.s === s).map((p) => p.id).sort((x, y) => RANK[CARD[y].rarity] - RANK[CARD[x].rarity]);
  return { ids: [rest[0], cap, ...rest.slice(1)], captain: cap };
}
// Что видит игрок u. Меняется от выбора к выбору: picks — кто что взял (by: 'me' | 'opp'; auto — взяла игра), turn —
// чей выбор, left — сколько тянок подряд он ещё берёт, until и secs — до какого времени и сколько всего давалось.
// Не меняется (full; клиенту, у которого поле уже есть, не шлётся): pool — поле, cols — тянок в ряду, take — сколько
// какой редкости набирает каждый, first — кто выбирал первым, bt — Красота тянок на уровне дружеского боя (на карте
// у игрока иначе стояла бы Красота его собственной), opp — соперник.
function draftView(db, u, row, d, full = true) {
  const s = sideOf(row, u.id), cur = pickerOf(d);
  let left = 0;
  for (let k = d.picks.length; k < PICKS && ORDER[k] === ORDER[d.picks.length]; k++) left++;
  const v = { id: row.id, total: PICKS, picks: d.picks.map((p) => ({ id: p.id, by: p.s === s ? 'me' : 'opp', ...(p.auto ? { auto: 1 } : {}) })),
    turn: cur ? (cur === s ? 'me' : 'opp') : null, left, until: cur ? deadlineOf(d) : 0, secs: cur ? pickMs(d, cur) / 1000 : 0 };
  if (!full) return v;
  const st = seatsOf(row), p = loadUser(db, (s === 'A' ? st.b : st.a)[0]);
  return { ...v, pool: d.pool, cols: DR.cols, take: DR.take, first: d.first === s ? 'me' : 'opp',
    bt: Object.fromEntries(d.pool.map((id) => [id, stats(CARD[id], D.level, D.stars).beauty])),
    opp: p ? who(p) : { id: 0, nick: '?' } };
}
// кто что взял — для игрока боя, начатого выбором карт (клиент доигрывает полёты последних тянок)
const picksFor = (b, u) => { const s = b.meta.pvp.a.id === u.id ? 'A' : 'B'; return (b.meta.pvp.draft || []).map((p) => ({ id: p.id, by: p.s === s ? 'me' : 'opp' })); };
// Выбор идёт дальше (changed — в d уже есть несохранённое). Вышедшее время — за игрока берёт игра. Все тянки взяты —
// вызов уходит с доски, бой начинается, карточка в чате — «бой идёт». Возвращает бой, null (ещё выбирают) или 'gone':
// кто-то из двоих больше не может в бой (вышел из гильдии, ушёл в другой бой) — выбор отменён, карточка «снят».
function advanceDraft(db, row, d, now, u, changed = false) {
  const st = seatsOf(row), ids = [st.a[0], st.b[0]];
  const ppl = ids.map((id) => (id === u.id ? u : id ? loadUser(db, id) : null));
  const fits = (p) => !!p && (p.id === u.id ? memberOf(db, p.id)?.guild_id === row.guild_id && !ownBattle(db, u, now) : stillFits(db, p, row, now));
  if (!ppl.every(fits)) {
    dropRow(db, row);
    return 'gone';
  }
  if (tickDraft(d, now)) changed = true;
  if (d.picks.length < PICKS) {
    if (changed) {
      row.data = JSON.stringify(d);
      db.prepare('UPDATE guild_duels SET data = ?, touched = ? WHERE id = ?').run(row.data, now, row.id);
    }
    return null;
  }
  db.prepare('DELETE FROM guild_duels WHERE id = ?').run(row.id);
  const team = (s) => { const t = draftTeam(d, s); return { team: unitsOf(t.ids), captain: t.captain }; };
  const b = startSolo(db, row, ppl[0], ppl[1], now, { A: team('A'), B: team('B') }, { draft: d.picks.map((p) => ({ s: p.s, id: p.id })) });
  if (row.msg_id) chatCard(db, row.msg_id, { s: 'battle', a: st.a, b: st.b, an: [ppl[0].nick], bn: [ppl[1].nick], bid: b.id });
  return b;
}
// Взять тянку с поля: body.id — её id. body.n — сколько тянок было взято на экране игрока (клиент шлёт всегда): не
// столько, сколько сейчас, — экран отстал (время вышло, и тянку взяла игра): нажатие ничего не берёт, игрок получает
// свежее поле. В ответе — что дальше: draft (поле), battle (все тянки взяты; picks — кто что взял) или gone (выбор
// отменён).
export function pickDraft(db, u, body, now = Date.now()) {
  const m = need(db, u);
  const row = draftRowOf(db, m.guild_id, u.id), d = draftOf(row);
  if (!d) fail('Выбор карт уже закончился');
  const id = body?.id;
  if (typeof id !== 'string' || !d.pool.includes(id)) fail('Такой тянки на поле нет');
  const s = sideOf(row, u.id);
  let changed = tickDraft(d, now); // сначала то, что уже решило время
  if ((body.n === undefined || body.n === d.picks.length) && d.picks.length < PICKS) {
    if (pickerOf(d) !== s) fail('Сейчас выбирает соперник');
    if (takenIn(d, id)) fail('Эту тянку уже взяли');
    if (!roomFor(d, s, id)) fail(`Тянок ${RARITY[CARD[id].rarity].label} у тебя уже хватает`);
    d.picks.push({ s, id });
    d.slow = { ...d.slow, [s]: 0 };
    d.at = now;
    changed = true;
  }
  const r = advanceDraft(db, row, d, now, u, changed);
  return r === 'gone' ? { gone: true } : r ? { battle: battleView(r, u), picks: picksFor(r, u) } : { draft: draftView(db, u, row, d) };
}

// Опрос того, кто ждёт (позвал, стоит в сборе 2 на 2 или выбирает карты): бой начался — его вид (и кто что взял,
// если бой начат выбором карт); идёт выбор карт — поле (здесь же выбор двигается, когда вышло время); иначе — вызов,
// в котором он стоит. body.did — номер вызова, поле которого у клиента уже есть: тогда в ответе только то, что меняется.
export function duelWait(db, u, now = Date.now(), body = null) {
  const b = loadBattle(db, u.id);
  if (b?.meta.pvp) return { state: 'battle', battle: battleView(b, u), ...(b.meta.pvp.draft ? { picks: picksFor(b, u) } : {}) };
  const m = memberOf(db, u.id);
  if (!m) return { state: 'none' };
  expire(db, now);
  const row = db.prepare('SELECT * FROM guild_duels WHERE guild_id = ?').all(m.guild_id).find((r) => seated(r, u.id));
  if (!row) return { state: 'none' };
  if (!row.data) return { state: 'wait', duel: rowView(db, u, row, now) };
  const d = draftOf(row);
  if (!d) { // запись выбора прежнего вида (сервер обновили посреди выбора) — продолжить её нельзя
    dropRow(db, row);
    return { state: 'none', why: 'draft' };
  }
  const r = advanceDraft(db, row, d, now, u);
  if (r === 'gone') return { state: 'none', why: 'draft' };
  return r ? { state: 'battle', battle: battleView(r, u), picks: picksFor(r, u) } : { state: 'draft', draft: draftView(db, u, row, d, body?.did !== row.id) };
}

// Карточки вызовов в чате (зовёт api.js после chatView / chatSay). Карточка открытого вызова — живая: кто встал, сколько
// осталось ждать, можно ли этому игроку принять (block — почему нет); остальные — из того, что записано в data:
// draft — выбирают карты, battle — бой идёт (кто против кого; me — игрок среди них), done — кто победил (win: 'a' —
// сторона позвавшего) и стата (doneStats). Карточки в out.msgs дорисовываются на месте, а в out.cards уходят те,
// что клиент уже видел, но они поменялись: изменённые после номера cu и все открытые. out.cu — номер последнего
// изменения карточек гильдии (клиент пришлёт его в следующий раз). Карточка вызова, который не стал боем, в ответ не
// идёт: она удаляется (chatDrop), а её номер — в out.gone, и у клиента она гаснет. Так уходят и карточки, записанные
// до 19.11.2026 («вызов истёк», «снят»), и открытые, чей вызов пропал, а записать не успели.
const parseData = (s) => { try { return JSON.parse(s) || {}; } catch { return {}; } };
// Стата законченного боя из data (duelStats в duel.js): k — сколько тянок выбила каждая сторона [a, b], t — ходов, r —
// чем кончился (ko, jury, surrender, afk), mvp — «Звезда боя» победителей { id карты, v — вклад }. У карточек до
// 19.11.2026 статы нет — клиент показывает только, кто победил.
const okN = (x) => Number.isSafeInteger(x) && x >= 0 && x < 1000;
function doneStats(d) {
  const out = {};
  if (Array.isArray(d.k) && d.k.length === 2 && d.k.every(okN)) out.k = d.k;
  if (okN(d.t) && d.t > 0) out.t = d.t;
  if (['ko', 'jury', 'surrender', 'afk'].includes(d.r)) out.r = d.r;
  if (d.mvp && typeof d.mvp.id === 'string' && CARD[d.mvp.id]) out.mvp = { id: d.mvp.id, v: Math.max(0, Math.round(Number(d.mvp.v) || 0)) };
  return out;
}
function cardView(db, u, uid, d, row, now) {
  const base = { mode: d.mode || 'classic', rule: d.rule || null, ...(d.to ? { to: d.to, toNick: d.toNick || '' } : {}) };
  if (row && !row.data) {
    const v = rowView(db, u, row, now);
    return { s: 'open', did: row.id, ...base, a: v.a, b: v.b, need: v.need, expiresAt: v.expiresAt, mine: v.mine, joined: v.joined, block: v.block };
  }
  if ((d.s === 'draft' && row) || d.s === 'battle' || d.s === 'done') {
    const side = (ids, nicks) => (Array.isArray(ids) ? ids : []).map((id, k) => ({ id, nick: (Array.isArray(nicks) && nicks[k]) || '?' }));
    const a = side(d.a, d.an), b = side(d.b, d.bn);
    return { s: d.s, ...base, a, b, me: [...a, ...b].some((p) => p.id === u.id), ...(d.s === 'done' ? { win: d.w === 'b' ? 'b' : 'a', ...doneStats(d) } : {}),
      ...(d.s === 'battle' && typeof d.bid === 'string' ? { bid: d.bid } : {}) };
  }
  // вызов не стал боем: истёк, снят (карточки до 19.11.2026) или пропал, а записать не успели — карточку уберёт chatCards
  return { s: 'gone' };
}
export function chatCards(db, u, out, cu, now = Date.now()) {
  const m = memberOf(db, u.id);
  if (!out || !m) return out;
  expire(db, now);
  const live = new Map(db.prepare('SELECT * FROM guild_duels WHERE guild_id = ? AND msg_id IS NOT NULL').all(m.guild_id).map((r) => [r.msg_id, r]));
  const drop = new Set(); // карточки вызовов, которые не стали боем: из ответа — вон, из базы — удалить
  for (const x of out.msgs) {
    if (x.duel) x.duel = cardView(db, u, x.uid, x.duel, live.get(x.id), now);
    else if (x.req) x.req = reqView(db, u, x.uid, x.req, now);
  }
  out.msgs = out.msgs.filter((x) => { if (x.duel?.s !== 'gone') return true; drop.add(x.id); return false; });
  const have = new Set(out.msgs.map((x) => x.id)), cards = [];
  // карточка просьбы об осколках (guild-req.js) уходит в cards с пометкой k: 'req' — клиент кладёт её в m.req
  const add = (r) => {
    if (!r || have.has(r.id) || drop.has(r.id)) return;
    have.add(r.id);
    if (r.kind === 'req') { cards.push({ id: r.id, k: 'req', req: reqView(db, u, r.user_id, parseData(r.data), now) }); return; }
    const v = cardView(db, u, r.user_id, parseData(r.data), live.get(r.id), now);
    if (v.s === 'gone') drop.add(r.id); else cards.push({ id: r.id, ...v });
  };
  const c0 = typeof cu === 'number' && Number.isSafeInteger(cu) && cu >= 1 ? cu : 0;
  if (c0) for (const r of db.prepare("SELECT id, user_id, kind, data FROM guild_chat WHERE guild_id = ? AND kind IN ('duel', 'req') AND upd > ? ORDER BY id").all(m.guild_id, c0)) add(r);
  for (const mid of live.keys()) add(db.prepare('SELECT id, user_id, kind, data FROM guild_chat WHERE id = ?').get(mid));
  for (const id of drop) chatDrop(db, id);
  if (drop.size) out.gone = [...(out.gone || []), ...drop];
  out.cards = cards;
  out.cu = db.prepare("SELECT COALESCE(MAX(upd), 0) AS n FROM guild_chat WHERE guild_id = ? AND kind IN ('duel', 'req')").get(m.guild_id).n;
  return out;
}

// Для фонового опроса (duel/inbox в api.js): стоит ли игрок в вызове своей гильдии — позвал, встал в сбор 2 на 2 или
// выбирает карты. Клиент по этому снова начинает ждать бой (guild/duel/wait), если игру перезапустили: иначе бой
// начался бы без него, а выбор карт прошёл бы мимо.
export function duelSeated(db, u, now = Date.now()) {
  const m = memberOf(db, u.id);
  return !!m && db.prepare('SELECT seats FROM guild_duels WHERE guild_id = ? AND touched > ?').all(m.guild_id, now - WAIT).some((r) => seated(r, u.id));
}

// Для фонового опроса (duel/inbox в api.js): самый свежий чужой вызов гильдии, который ещё можно принять и в котором
// игрока ещё нет, и сколько их всего. Не в гильдии или вызовов нет — null.
export function duelNews(db, u, now = Date.now()) {
  const m = memberOf(db, u.id);
  if (!m) return null;
  const rows = db.prepare('SELECT * FROM guild_duels WHERE guild_id = ? AND data IS NULL AND touched > ? ORDER BY id DESC').all(m.guild_id, now - WAIT)
    .filter((r) => !seated(r, u.id) && (!r.to_id || r.to_id === u.id)); // личный вызов — только тому, кому он брошен
  if (!rows.length) return null;
  const r = rows[0], p = loadUser(db, r.from_id);
  if (!p) return null;
  return { n: rows.length, id: r.id, from: p.id, mode: r.mode, rule: r.rule || null, nick: p.nick, ...avaOf(p), expiresAt: r.touched + WAIT, ...(r.to_id ? { personal: true } : {}) };
}
