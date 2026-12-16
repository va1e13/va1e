// Живой бой с другом (фаза 3): вызов → ответ → бой двух игроков по очереди, в реальном времени.
// Бой — тот же движок (battle.js) и та же таблица battles: user_id — вызвавший (сторона A), opp_id — принявший (B).
// Каждый видит себя внизу: для стороны B состояние, события и итог зеркалятся (A ↔ B) — клиент один и тот же.
// О ходах соперника клиент узнаёт опросом pvp/poll (~раз в секунду) по номеру последнего увиденного события:
// meta.log — все события боя по порядку, у каждого игрока свой номер. Таймер хода — на сервере: не сходил за
// время хода (+ запас на связь) — за него ходит тот же ИИ, DUEL.missedToLose пропусков подряд — поражение.
// Время хода отсчитывается заново после каждого действия картой (duelAction) — как на арене.
// Без трофеев и наград, как дружеский бой; в статистике игрока — duels / duelWins.

import crypto from 'node:crypto';
import { BATTLE, DUEL, EMOTES } from '../config.js';
import { loadUser, saveUser } from '../db.js';
import { createBattle, applyAction, publicState, forfeit } from './battle.js';
import { aiTurn } from './ai.js';
import { areFriends } from './social.js';
import { isSeasonChamp } from './season.js';
import { cellsOf, fail, hasAutoBattle, teamReady, teamUnits, pickRandom } from './user.js';
import { loadBattle, storeBattle, catchUpSolo, avaOf } from './arena.js';
import { chatCard } from './guild.js';
import { emoteOk } from './looks.js';

const flip = (s) => (s === 'A' ? 'B' : s === 'B' ? 'A' : s);
const swapAB = (o) => ({ A: o.B, B: o.A });
// Кто на какой стороне. Бой 2 на 2 (дружеский бой гильдии, game/guild-duel.js): meta.pvp.seats — { A: [id, id],
// B: [id, id] }, место игрока в стороне — его номер там (0 или 1); остальные бои — по одному игроку на сторону.
const seatsOf = (b) => b.meta.pvp.seats || { A: [b.meta.pvp.a.id], B: [b.meta.pvp.b.id] };
export const sideOf = (b, uid) => (b.meta.pvp && seatsOf(b).B.includes(uid) ? 'B' : 'A');
export const seatOf = (b, uid) => (b.meta.pvp ? Math.max(0, seatsOf(b)[sideOf(b, uid)].indexOf(uid)) : 0);
const BATTLE_OF = 'SELECT * FROM battles WHERE id = ? AND (user_id = ? OR opp_id = ? OR ally_id = ? OR opp2_id = ?)';

function mirrorState(st) {
  if (!st) return st;
  return { ...st, sides: { A: st.sides.B, B: st.sides.A }, energy: { A: st.energy.B, B: st.energy.A },
    ...(st.duo ? { duo: { en: swapAB(st.duo.en), ready: swapAB(st.duo.ready), out: swapAB(st.duo.out) } } : {}),
    // способности: чей метеор летит и кто недополучит Вдохновение после «Кражи»
    ...(st.meteors ? { meteors: st.meteors.map((m) => ({ ...m, s: flip(m.s) })) } : {}),
    ...(st.debt ? { debt: swapAB(st.debt) } : {}),
    active: flip(st.active), first: flip(st.first), winner: flip(st.winner) };
}
function mirrorEvent(e) {
  const x = { ...e };
  for (const k of ['s', 'd', 'winner']) if (k in x) x[k] = flip(x[k]);
  if (e.t === 'jury') { x.a = e.b; x.b = e.a; }
  return x;
}

// Итог для игрока: без трофеев и наград (клиент показывает его как дружеский бой)
function resultFor(b, side) {
  const st = b.state;
  return { win: st.winner === side, reason: st.reason, friendly: true, pvp: true, trophiesDelta: 0, iskry: 0, xp: 0, chest: null, newIsland: null,
    ...(b.meta.pvp.mode ? { gmode: b.meta.pvp.mode, grule: b.meta.pvp.rule || null } : {}) };
}

// Вид боя для игрока uid: себя он видит стороной A. События — с номера since (или переданные events).
export function viewFor(b, uid, { since = null, events = null, before = null } = {}) {
  const side = sideOf(b, uid), mir = side === 'B';
  const log = b.meta.log || [];
  const evs = events ?? (since === null ? [] : log.slice(since));
  const pv = b.meta.pvp, mine = side === 'A' ? pv.a : pv.b, opp = side === 'A' ? pv.b : pv.a;
  const st = publicState(b.state);
  // бой 2 на 2: кто я в своей стороне, напарник и оба соперника (pv.cards — карточки всех четверых)
  const seats = seatsOf(b), who = (id) => { const c = pv.cards?.[id] || {}; return { id, nick: c.nick || '?', photo: c.photo || null, avatar: c.avatar || null, avatarAlt: c.avatarAlt || 0 }; };
  const duo = b.state.duo ? { seat: seatOf(b, uid), mates: seats[side].map(who), foes: seats[flip(side)].map(who) } : null;
  return {
    id: b.id, pvp: true, seq: log.length,
    ...(duo ? { duo } : {}),
    ...(pv.mode ? { gmode: { mode: pv.mode, rule: pv.rule || null } } : {}),
    state: mir ? mirrorState(st) : st,
    events: mir ? evs.map(mirrorEvent) : evs,
    before: before ? (mir ? mirrorState(before) : before) : null,
    opp: { kind: 'duel', id: opp.id, name: opp.nick, trophies: opp.trophies, title: opp.title, power: opp.power, myPower: mine.power,
      ...(isSeasonChamp(opp.id) ? { champ: true } : {}), // «#1 сезона» — метка на заставке перед боем (season.js)
      photo: opp.photo || null, avatar: opp.avatar || null, avatarAlt: opp.avatarAlt || 0 },
    result: b.state.status === 'done' ? resultFor(b, side) : null,
    turnStartedAt: b.meta.turnStartedAt, turnSeconds: BATTLE.turnSeconds, trial: null,
    emo: oppEmotes(b.meta, side),
  };
}

// Короткая стата боя для карточки в чате гильдии (19.11.2026, хозяин игры: «оставалось только после проведенного боя
// с небольшой статой»): k — сколько тянок выбила каждая сторона [A, B] (A — та, что позвала), t — ходов, r — чем
// кончился (ko, jury, surrender, afk), mvp — «Звезда боя» победителей: карта и вклад — урон, лечение и отражённое щитом,
// как battleMvp в app.js (там — по событиям, которые проиграл клиент, здесь — по всему журналу боя). Лечение — той, что
// применила навык или способность в этот ход (от неё летит лечение), иначе — той, кого лечили.
export function duelStats(b) {
  const st = b.state, w = st.winner === 'B' ? 'B' : 'A';
  const down = (s) => st.sides[s].units.filter((u) => !u.alive).length;
  const by = {};
  const add = (i, n) => { if (Number.isInteger(i) && n > 0) by[i] = (by[i] || 0) + n; };
  let caster = null;
  for (const e of b.meta.log || []) {
    if (e.t === 'turn') caster = null;
    if (e.t === 'skill' || e.t === 'ability') caster = { s: e.s, a: e.a };
    const blow = e.t === 'attack' || e.t === 'hit' || e.t === 'abhit';
    if (blow && !(e.t === 'abhit' && e.ff) && e.s === w && e.dmg) add(e.a, e.dmg - (e.abs || 0));
    if (e.t === 'heal' && e.s === w && e.amt) add(caster && caster.s === w ? caster.a : e.ti, e.amt);
    if (blow && e.d === w && e.abs) add(e.ti, e.abs);
  }
  let best = -1;
  for (const i of Object.keys(by).map(Number)) if (best < 0 || by[i] > by[best]) best = i;
  const u = best >= 0 ? st.sides[w].units[best] : null;
  return { k: [down('B'), down('A')], t: st.turn, r: st.reason, ...(u ? { mvp: { id: u.id, v: Math.round(by[best]) } } : {}) };
}

// Конец боя: статистика у всех участников (actor — игрок этого запроса: его сохранит api.js, остальных — сохраняем
// здесь). Дружеский бой гильдии опыта ей не даёт (15.11.2026, хозяин игры: опыт гильдии — за арену, Испытания и битвы
// гильдий); его карточка в чате гильдии (meta.pvp.chat) показывает, кто победил (сторона A — та, что позвала), и стату.
function finishDuel(db, actor, b) {
  if (b.meta.done) return;
  b.meta.done = true;
  const seats = seatsOf(b), pv = b.meta.pvp;
  for (const side of ['A', 'B']) for (const id of seats[side]) {
    const u = actor && actor.id === id ? actor : loadUser(db, id);
    if (!u) continue;
    u.stats.duels = (u.stats.duels || 0) + 1;
    if (b.state.winner === side) u.stats.duelWins = (u.stats.duelWins || 0) + 1;
    if (u !== actor) saveUser(db, u);
  }
  if (pv.chat) chatCard(db, pv.chat, { s: 'done', w: b.state.winner === 'B' ? 'b' : 'a', ...duelStats(b) });
}

// Бой 2 на 2: за игрока, который вышел из боя или не ходит DUEL.missedToLose ходов подряд, ИИ ходит сразу, не дожидаясь
// конца времени, — напарник и соперники его не ждут. Вернулся и сходил сам — счётчик пропусков обнуляется.
function autoSeats(b) {
  const st = b.state;
  if (!st.duo) return false;
  let moved = false;
  for (let guard = 0; guard < 40 && st.status === 'active'; guard++) {
    const side = st.active, miss = b.meta.pvp.missed[side];
    const o = [0, 1].find((k) => !st.duo.ready[side][k] && (st.duo.out[side][k] || (miss[k] || 0) >= DUEL.missedToLose));
    if (o === undefined) break;
    aiTurn(st, side, { seat: o });
    moved = true;
  }
  return moved;
}

// Таймер хода на сервере: время хода (+ запас) вышло — за того, чей ход, ходит ИИ; пропуски подряд — поражение.
// Вызывается при любом запросе к бою (опрос соперника, ход, возврат в бой) — фоновых таймеров нет.
function catchUp(db, b, now, actor) {
  const st = b.state;
  let moved = false;
  if (autoSeats(b)) { // 2 на 2: ходы тех, за кого играет ИИ
    const evs = st.events.splice(0);
    b.meta.log.push(...evs);
    if (evs.some((e) => e.t === 'turn')) b.meta.turnStartedAt = now;
    moved = true;
  }
  for (let guard = 0; guard < 40 && st.status === 'active'; guard++) {
    const limit = b.meta.turnStartedAt + (BATTLE.turnSeconds + DUEL.graceSeconds) * 1000;
    if (now < limit) break;
    const side = st.active;
    if (st.duo) { // время общего хода вышло: за каждого, кто не нажал «Готово», ходит ИИ (поражения за пропуски нет)
      const miss = b.meta.pvp.missed[side];
      for (const o of [0, 1]) {
        if (st.status !== 'active' || st.active !== side || st.duo.ready[side][o]) continue;
        miss[o] = (miss[o] || 0) + 1;
        aiTurn(st, side, { seat: o });
      }
      autoSeats(b);
    } else {
      const miss = (b.meta.pvp.missed[side] = (b.meta.pvp.missed[side] || 0) + 1);
      if (miss >= DUEL.missedToLose) forfeit(st, side, 'afk');
      else aiTurn(st, side);
    }
    b.meta.log.push(...st.events.splice(0));
    b.meta.turnStartedAt = limit; // следующий ход отсчитывается с того момента, когда этот должен был кончиться
    moved = true;
  }
  if (moved && st.status === 'done') finishDuel(db, actor, b, now);
  return moved;
}

// ---------- вызов ----------
const inviteOf = (db, from) => db.prepare('SELECT * FROM duel_invites WHERE from_id = ?').get(from);
const fresh = (inv, now) => !!inv && now - inv.created_at < DUEL.inviteSeconds * 1000;
const hasTeam = (u) => !!u && teamReady(u);

// Брошенный бой не держит игрока «в бою» (10.11.2026: «я не принял прошлый вызов, теперь кенту пишет — друг сейчас
// в бою», а друг был в игре 2 часа назад). Бой, брошенный посреди, сервер доигрывает только по запросу самого игрока
// (арена и Испытания — catchUpSolo в arena.js, живой бой — catchUp): фоновых таймеров нет, и такой бой висел
// «идущим», пока игрок не откроет арену. Теперь бой соперника по вызову брошен, если его время вышло так, что сервер
// уже доиграл бы его сам: на арене и в Испытаниях — ход дольше turnSeconds + serverGraceSeconds (2 мин), в живом бою —
// DUEL.missedToLose ходов подряд без ответа. Тренировочный бой обучения без предела — он брошенным не считается.
export function abandoned(b, now) {
  if (b.state.status !== 'active') return true;
  if (b.meta.pvp) return now >= b.meta.turnStartedAt + (BATTLE.turnSeconds + DUEL.graceSeconds) * 1000 * DUEL.missedToLose;
  if (b.meta.opp?.tutorial) return false;
  return now >= (b.meta.turnStartedAt || b.meta.createdAt) + (BATTLE.turnSeconds + BATTLE.serverGraceSeconds) * 1000;
}
// Свой бой того, кто зовёт или принимает вызов: брошенный — сервер догоняет время так же, как при возвращении в бой
// (живой — до поражения за пропуски, арена — по ходу за каждые прошедшие 2 мин, может и закончить), и вызов идёт
// дальше; недоигранный бой арены ждёт и продолжится после живого, как любой брошенный. Идущий бой (время хода
// не вышло) — занят: «сначала закончи текущий бой». Брошен ли — смотрим до догонялки: она сдвигает начало хода.
export function ownBattle(db, u, now) {
  const b = loadBattle(db, u.id);
  if (!b) return null;
  const left = abandoned(b, now);
  if (b.meta.pvp) { if (b.state.status === 'active' && catchUp(db, b, now, u)) storeBattle(db, b, now); }
  else catchUpSolo(db, u, b, now);
  return b.state.status === 'active' && !left ? b : null;
}

export function invite(db, u, friendId, now) {
  friendId = Number(friendId);
  if (!areFriends(db, u.id, friendId)) fail('Живой бой — только с друзьями');
  if (!hasTeam(u)) fail('Собери команду из 5 тянок');
  if (ownBattle(db, u, now)) fail('Сначала закончи текущий бой');
  const f = loadUser(db, friendId);
  if (!hasTeam(f)) fail('У друга ещё нет команды');
  const fb = loadBattle(db, friendId);
  if (fb && !abandoned(fb, now)) fail('Друг сейчас в бою — позови чуть позже');
  const busy = db.prepare("SELECT 1 FROM duel_invites JOIN friends ON a = from_id AND b = to_id WHERE to_id = ? AND from_id != ? AND status = 'wait' AND created_at > ?")
    .get(friendId, u.id, now - DUEL.inviteSeconds * 1000);
  if (busy) fail('Другу уже бросили вызов — попробуй через минуту');
  db.prepare(`INSERT INTO duel_invites (from_id, to_id, created_at, status) VALUES (?, ?, ?, 'wait')
    ON CONFLICT(from_id) DO UPDATE SET to_id = excluded.to_id, created_at = excluded.created_at, status = 'wait'`).run(u.id, friendId, now);
  return { to: friendId, nick: f.nick, expiresAt: now + DUEL.inviteSeconds * 1000 };
}

// Вызвавший ждёт ответа: wait — ещё ждём; declined / expired / none — боя не будет; battle — бой начался (его вид).
export function inviteStatus(db, u, now) {
  const b = loadBattle(db, u.id);
  if (b?.meta.pvp) {
    catchUp(db, b, now, u) && storeBattle(db, b, now);
    return { state: 'battle', battle: viewFor(b, u.id, { since: 0, before: b.meta.start }) };
  }
  const inv = inviteOf(db, u.id);
  if (!inv) return { state: 'none' };
  if (inv.status === 'declined' || !fresh(inv, now) || !areFriends(db, u.id, inv.to_id)) {
    db.prepare('DELETE FROM duel_invites WHERE from_id = ?').run(u.id);
    return { state: inv.status === 'declined' ? 'declined' : 'expired' };
  }
  return { state: 'wait', to: inv.to_id, expiresAt: inv.created_at + DUEL.inviteSeconds * 1000 };
}

export function cancelInvite(db, u) {
  db.prepare('DELETE FROM duel_invites WHERE from_id = ?').run(u.id);
  return {};
}

// Входящий вызов (клиент спрашивает раз в несколько секунд, пока игра открыта)
export function inbox(db, u, now) {
  const inv = db.prepare("SELECT duel_invites.* FROM duel_invites JOIN friends ON a = from_id AND b = to_id WHERE to_id = ? AND status = 'wait' AND created_at > ? ORDER BY created_at DESC LIMIT 1")
    .get(u.id, now - DUEL.inviteSeconds * 1000);
  if (!inv) return { invite: null };
  const f = loadUser(db, inv.from_id);
  if (!f) return { invite: null };
  return { invite: { from: f.id, nick: f.nick, power: f.power, ...avaOf(f), title: f.profile?.title || null,
    expiresAt: inv.created_at + DUEL.inviteSeconds * 1000 } };
}

export function decline(db, u, from) {
  db.prepare("UPDATE duel_invites SET status = 'declined' WHERE from_id = ? AND to_id = ?").run(Number(from), u.id);
  return {};
}

// Принять вызов: бой начинается сразу — вызвавший (A) узнаёт о нём из duel/status
export function accept(db, u, from, now) {
  from = Number(from);
  const inv = inviteOf(db, from);
  if (!inv || inv.to_id !== u.id || inv.status !== 'wait' || !fresh(inv, now)) fail('Вызов уже не действует');
  if (!areFriends(db, u.id, from)) fail('Живой бой — только с друзьями');
  if (!hasTeam(u)) fail('Собери команду из 5 тянок');
  if (ownBattle(db, u, now)) fail('Сначала закончи текущий бой');
  const a = loadUser(db, from);
  if (!hasTeam(a)) fail('У друга нет команды');
  const ab = loadBattle(db, from);
  if (ab && !abandoned(ab, now)) fail('Друг уже в другом бою');
  db.prepare('DELETE FROM duel_invites WHERE from_id = ?').run(from);
  // ячейки способностей — по меньшему из двух островов: у кого остров ниже, тот не встретит того, чего у него нет
  const cells = Math.min(cellsOf(a), cellsOf(u));
  const state = createBattle({
    a: { name: a.nick, team: teamUnits(a), captain: a.team.captain },
    b: { name: u.nick, team: teamUnits(u), captain: u.team.captain },
    seed: crypto.randomInt(2 ** 31), theme: null, cells,
  });
  const card = (x) => ({ id: x.id, nick: x.nick, power: x.power, title: x.profile?.title || null, trophies: x.trophies, ...avaOf(x) });
  const start = publicState(structuredClone(state));
  const b = { id: crypto.randomUUID(), state,
    meta: { userId: a.id, createdAt: now, turnStartedAt: now, skills: 0, start, log: state.events.splice(0),
      pvp: { a: card(a), b: card(u), missed: { A: 0, B: 0 } } } };
  storeBattle(db, b, now);
  return viewFor(b, u.id, { since: 0, before: start });
}

// ---------- бой ----------
// Ход в живом бою (зовёт battleAction в arena.js): игрок ходит за свою сторону; номера тянок у сторон свои, так что
// зеркалить действие не нужно — только сторону. После конца хода ИИ за соперника не ходит: ходит сам соперник.
// since — номер последнего события, которое клиент видел: в ответе всё после него (и то, что успел сделать
// таймер, пока игрок думал). Ход уже не его (время вышло, бой кончился) — ответ просто показывает, что случилось.
export function duelAction(db, u, b, action, now, since = null) {
  const st = b.state, side = sideOf(b, u.id), seat = seatOf(b, u.id);
  const from = Number.isInteger(since) ? Math.max(0, Math.min(since, b.meta.log.length)) : b.meta.log.length;
  catchUp(db, b, now, u);
  // сдаться можно и в ход соперника (applyAction в battle.js)
  if (st.status === 'active' && (st.active === side || action.type === 'surrender')) {
    let r;
    // с навыками — только при автобое (стартовый набор), иначе ход без навыков (как в arena.js battleAction);
    // в бою 2 на 2 — ход только за себя (seat)
    if (action.type === 'auto') {
      if (st.duo && st.duo.ready[side][seat]) fail('Ты уже завершил ход — ждём напарника');
      aiTurn(st, side, { skills: !action.plain && hasAutoBattle(u), seat: st.duo ? seat : null });
      r = { ok: true };
    } else r = applyAction(st, side, action, seat);
    if (!r.ok) fail(r.error);
    if (st.duo) { b.meta.pvp.missed[side][seat] = 0; autoSeats(b); } else b.meta.pvp.missed[side] = 0;
    const evs = st.events.splice(0);
    b.meta.log.push(...evs);
    // Время хода отсчитывается заново после каждого действия картой — удар, навык, способность, замена, автоход
    // (18.11.2026, хозяин игры: «хочу чтобы после каждой карты в моей команде таймер сбрасывался»; до этого
    // BATTLE.turnSeconds давались на весь ход, и анимации своих же карт съедали время на следующие). На арене так
    // было всегда (arena.js battleAction). В бою 2 на 2 ход общий — отсчёт заново идёт и у напарника. «Готово» одного
    // из двоих и выход из боя время не продлевают: это не действие картой. Смена хода — отсчёт с начала, как раньше.
    const card = action.type !== 'end' && action.type !== 'surrender';
    if (card || evs.some((e) => e.t === 'turn')) b.meta.turnStartedAt = now;
    if (st.status === 'done') finishDuel(db, u, b, now);
  }
  storeBattle(db, b, now);
  return viewFor(b, u.id, { since: from });
}

// Опрос живого боя: события с номера since, таймер хода соперника, итог. Находит и законченный бой (итог).
// emoOnly — только эмоции соперника (так клиент спрашивает в свой ход): без таймера хода и без записи в базу.
// over (20.11.2026) — бой уже окончен: соперник сдался в ход игрока, а событий тот в свой ход не спрашивает — раньше
// он видел идущий бой, пока не сходит сам или не выйдет его время; по over клиент забирает итог полным опросом.
export function poll(db, u, battleId, since, now, emoOnly = false) {
  const row = db.prepare(BATTLE_OF).get(String(battleId), u.id, u.id, u.id, u.id);
  if (!row) fail('Бой не найден');
  const b = { id: row.id, state: JSON.parse(row.state), meta: JSON.parse(row.meta) };
  if (!b.meta.pvp) fail('Бой не найден');
  if (emoOnly) return { emo: oppEmotes(b.meta, sideOf(b, u.id)), over: b.state.status !== 'active' };
  if (b.state.status === 'active' && catchUp(db, b, now, u)) storeBattle(db, b, now);
  const n = Math.max(0, Math.min(Math.floor(Number(since) || 0), b.meta.log.length));
  return viewFor(b, u.id, { since: n });
}

// Возврат в живой бой (battle/start, battle/current): без старых событий — дальше клиент опрашивает с seq
export function resumeView(db, u, b, now) {
  if (catchUp(db, b, now, u)) storeBattle(db, b, now);
  return viewFor(b, u.id, { events: [] });
}

// Смотреть дружеский бой гильдии (19.11.2026, разбор чата, п. 12: «на карточке „бой идёт“ кнопка „Смотреть“: бой
// глазами зрителя, без ходов»). Только участникам той же гильдии и только тем, кто сам в этом бою не стоит (своему —
// «Вернуться в бой»). Зритель видит бой стороной позвавшего (A): без since — нынешнее состояние без событий (как
// возврат в бой), с since — события с этого номера. Таймер хода тот же, что у игроков (catchUp): брошенный бой зрителю
// не стоит — за пропавшего ходит ИИ, как при любом запросе к бою. watch — ники сторон (у зрителя «себя» в бою нет).
export function watch(db, u, gid, body, now = Date.now()) {
  if (!gid) fail('Ты не в гильдии');
  const row = db.prepare('SELECT * FROM battles WHERE id = ?').get(String(body?.bid ?? ''));
  if (!row) fail('Боя уже нет');
  const b = { id: row.id, state: JSON.parse(row.state), meta: JSON.parse(row.meta) };
  const pv = b.meta.pvp;
  if (!pv || pv.guild !== gid) fail('Боя уже нет');
  const seats = seatsOf(b);
  if ([...seats.A, ...seats.B].includes(u.id)) fail('Это твой бой — вернись в него');
  if (b.state.status === 'active' && catchUp(db, b, now, null)) storeBattle(db, b, now);
  const n = body.since === undefined || body.since === null ? null : Math.max(0, Math.min(Math.floor(Number(body.since) || 0), b.meta.log.length));
  const nick = (id) => pv.cards?.[id]?.nick || (id === pv.a.id ? pv.a.nick : id === pv.b.id ? pv.b.nick : '?');
  // host — сторона позвавшего для плашки внизу экрана (ник, кубки, ава): у зрителя «себя» в бою нет
  return { ...viewFor(b, seats.A[0], n === null ? { events: [] } : { since: n }), emo: [], watch: { a: seats.A.map(nick), b: seats.B.map(nick) }, host: pv.a };
}

// ---------- эмоции ----------
// Последние эмоции соперника для игрока стороны side: { n, e }. Номер n растёт на весь бой — клиент показывает те,
// что новее виденных (и после возврата в бой старые не повторяет).
function oppEmotes(meta, side) {
  return (meta.emo || []).filter((x) => x.s !== side).slice(-5).map(({ n, e }) => ({ n, e }));
}
// Эмоция в бою (battle/emote). Живой бой: ложится в meta.emo, соперник забирает её опросом pvp/poll (в чужой ход —
// вместе с событиями, в свой — запросом emoOnly). Бой с ИИ: соперника в сети нет, эмоцию видит только сам игрок;
// бот иногда отвечает (reply), а за команду настоящего игрока никто не отвечает — он этого не видел.
// Чаще, чем раз в cooldownMs, эмоция не принимается ({ ok: false }) — кнопка у клиента в это время тоже заперта.
export function emote(db, u, battleId, e, now) {
  if (!emoteOk(u, e)) fail('Нет такой эмоции'); // прежние десять — всем, из набора акции — его владельцу (game/looks.js)
  const row = db.prepare(BATTLE_OF).get(String(battleId), u.id, u.id, u.id, u.id);
  if (!row) fail('Бой не найден');
  const meta = JSON.parse(row.meta);
  if (!meta.pvp) {
    const bot = meta.opp?.kind === 'bot' && !meta.opp.tutorial;
    return { ok: true, reply: bot && Math.random() < EMOTES.botReply ? pickRandom(EMOTES.replies[e] || EMOTES.ids) : null };
  }
  const side = sideOf({ meta }, u.id);
  const list = (meta.emo ||= []);
  const last = list.findLast((x) => x.s === side);
  if (last && now - last.at < EMOTES.cooldownMs) return { ok: false };
  meta.emoN = (meta.emoN || 0) + 1;
  list.push({ n: meta.emoN, s: side, e, at: now });
  if (list.length > EMOTES.keep) list.splice(0, list.length - EMOTES.keep);
  db.prepare('UPDATE battles SET meta = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(meta), now, row.id);
  return { ok: true };
}
