// Живой бой с другом (server/game/duel.js): вызов, ответ, бой двух игроков по очереди, зеркальный вид для второго,
// таймер хода на сервере и поражение за пропуски, а ещё лёгкие ответы в бою и чистка старых боёв.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { BATTLE, DUEL } from '../server/config.js';
import { pruneBattles } from '../server/game/arena.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = async (uid, name, body = {}) => {
    const req = { headers: { 'x-dev-user': String(uid) } };
    try { return await api.handle(name, req, body); } catch (e) { return { ok: false, error: e.message }; }
  };
  return { db, call };
}
// часы подменяются: handle берёт Date.now()
const real = Date.now;
let shift = 0;
Date.now = () => real() + shift;
const later = (sec) => { shift += sec * 1000; };

async function friends(call, a, b) {
  await call(a, 'me');
  const nb = (await call(b, 'me')).me.nick;
  await call(a, 'friends/add', { query: nb });
  assert.ok((await call(b, 'friends/accept', { id: a })).ok);
}

test('ожидающий вызов нельзя принять после удаления из друзей или из старой версии без проверки дружбы', async () => {
  const { db, call } = setup();
  await friends(call, 11, 12);
  assert.ok((await call(11, 'duel/invite', { id: 12 })).ok);
  await call(12, 'friends/remove', { id: 11 });
  assert.equal((await call(11, 'duel/status')).data.state, 'none');
  assert.equal((await call(12, 'duel/accept', { from: 11 })).ok, false);
  db.prepare("INSERT INTO duel_invites(from_id,to_id,created_at,status) VALUES(11,12,?,'wait')").run(Date.now());
  assert.equal((await call(12, 'duel/inbox')).data.invite, null);
  assert.equal((await call(12, 'duel/accept', { from: 11 })).ok, false);
  assert.equal((await call(11, 'duel/status')).data.state, 'expired');
});

// бой целиком: каждый ходит в свой ход «авто», номер события у каждого свой
async function playOut(call, ids, view0) {
  const seq = { [ids.a]: view0.a.seq, [ids.b]: view0.b.seq };
  let last = null;
  for (let k = 0; k < 200; k++) {
    const views = {};
    for (const id of [ids.a, ids.b]) views[id] = (await call(id, 'pvp/poll', { battleId: view0.a.id, since: seq[id] })).data;
    for (const id of [ids.a, ids.b]) seq[id] = views[id].seq;
    if (views[ids.a].result) return { views, last };
    const mover = views[ids.a].state.active === 'A' ? ids.a : ids.b;
    assert.equal(views[mover].state.active, 'A', 'свой ход каждый видит стороной A');
    const r = await call(mover, 'battle/act', { battleId: view0.a.id, action: { type: 'auto', plain: true }, since: seq[mover] });
    assert.ok(r.ok, r.error);
    last = r;
    seq[mover] = r.data.seq;
    if (r.data.result) {
      const other = mover === ids.a ? ids.b : ids.a;
      views[other] = (await call(other, 'pvp/poll', { battleId: view0.a.id, since: seq[other] })).data;
      views[mover] = r.data;
      return { views, last };
    }
  }
  throw new Error('бой не закончился');
}

test('живой бой: вызов, ответ, каждый видит себя внизу, ходят по очереди, итог у обоих, без трофеев', async () => {
  const { call } = setup();
  await friends(call, 11, 12);
  const n11 = (await call(11, 'me')).me.nick, n12 = (await call(12, 'me')).me.nick;
  const tr = { 11: (await call(11, 'me')).me.trophies, 12: (await call(12, 'me')).me.trophies };

  const inv = await call(11, 'duel/invite', { id: 12 });
  assert.ok(inv.ok, inv.error);
  assert.equal((await call(11, 'duel/status')).data.state, 'wait');
  const box = (await call(12, 'duel/inbox')).data.invite;
  assert.equal(box.from, 11);
  assert.equal(box.nick, n11);
  assert.equal((await call(13, 'duel/invite', { id: 12 })).ok, false, 'не друг — нельзя');

  const acc = await call(12, 'duel/accept', { from: 11 });
  assert.ok(acc.ok, acc.error);
  const vb = acc.data;
  assert.equal(vb.pvp, true);
  assert.equal(vb.state.sides.A.name, n12, 'принявший видит себя стороной A');
  assert.equal(vb.opp.name, n11);
  assert.equal(vb.opp.kind, 'duel');
  assert.equal((await call(12, 'duel/inbox')).data.invite, null, 'вызов погашен');

  const st = (await call(11, 'duel/status')).data;
  assert.equal(st.state, 'battle');
  const va = st.battle;
  assert.equal(va.id, vb.id);
  assert.equal(va.state.sides.A.name, n11, 'вызвавший — тоже стороной A');
  assert.equal(va.state.sides.B.name, n12);
  assert.equal(va.state.active === 'A', vb.state.active === 'B', 'ход виден зеркально');
  // первые события у обоих одни и те же, у второго — зеркально
  assert.deepEqual(va.events.map((e) => e.t), vb.events.map((e) => e.t));
  const t0a = va.events.find((e) => e.t === 'turn'), t0b = vb.events.find((e) => e.t === 'turn');
  assert.notEqual(t0a.s, t0b.s);

  // занятость: в живом бою — ни арены, ни Испытаний, ни второго вызова
  const ar = await call(11, 'battle/start');
  assert.equal(ar.data.pvp, true, '«В бой» возвращает живой бой');
  assert.equal((await call(12, 'friends/duel', { id: 11 })).ok, false);
  assert.equal((await call(11, 'duel/invite', { id: 12 })).ok, false);

  // ход не в свою очередь ничего не меняет
  const idle = va.state.active === 'A' ? 12 : 11;
  const before = (await call(idle, 'pvp/poll', { battleId: va.id, since: 0 })).data.seq;
  const wrong = await call(idle, 'battle/act', { battleId: va.id, action: { type: 'end' }, since: before });
  assert.ok(wrong.ok);
  assert.equal(wrong.data.seq, before, 'чужой ход не сделан');
  assert.equal(wrong.me, undefined, 'ход в бою — без профиля в ответе');

  const { views } = await playOut(call, { a: 11, b: 12 }, { a: va, b: vb });
  const ra = views[11].result, rb = views[12].result;
  assert.ok(ra && rb);
  assert.notEqual(ra.win, rb.win, 'один победил, другой проиграл');
  assert.equal(ra.pvp && rb.pvp && ra.friendly, true);
  const m11 = (await call(11, 'me')).me, m12 = (await call(12, 'me')).me;
  assert.equal(m11.stats.duels, 1);
  assert.equal(m12.stats.duels, 1);
  assert.equal((m11.stats.duelWins || 0) + (m12.stats.duelWins || 0), 1);
  assert.equal(m11.trophies, tr[11]);
  assert.equal(m12.trophies, tr[12]);
  assert.equal(m11.battleActive, false);
  assert.equal(m12.battleActive, false);
});

// 20.11.2026: в свой ход клиент спрашивает только эмоции соперника (emoOnly) — и о сдаче соперника не узнавал, пока не
// сходит сам или не выйдет время хода. Лёгкий ответ теперь несёт over, по нему клиент забирает итог полным опросом.
test('живой бой: соперник сдался в ход игрока — лёгкий опрос говорит, что бой окончен, полный отдаёт итог', async () => {
  const { call } = setup();
  await friends(call, 41, 42);
  assert.ok((await call(41, 'duel/invite', { id: 42 })).ok);
  assert.ok((await call(42, 'duel/accept', { from: 41 })).ok);
  const va = (await call(41, 'duel/status')).data.battle;
  const mover = va.state.active === 'A' ? 41 : 42, idle = mover === 41 ? 42 : 41;
  const seq = (await call(mover, 'pvp/poll', { battleId: va.id, since: 0 })).data.seq;
  assert.equal((await call(mover, 'pvp/poll', { battleId: va.id, emoOnly: true })).data.over, false, 'бой идёт');
  const sur = await call(idle, 'battle/act', { battleId: va.id, action: { type: 'surrender' } });
  assert.ok(sur.ok, sur.error);
  assert.equal(sur.data.result.win, false, 'сдавшийся проиграл');
  const only = (await call(mover, 'pvp/poll', { battleId: va.id, emoOnly: true })).data;
  assert.equal(only.over, true, 'лёгкий опрос: бой окончен');
  assert.deepEqual(only.emo, []);
  const full = (await call(mover, 'pvp/poll', { battleId: va.id, since: seq })).data;
  assert.ok(full.events.length > 0, 'конец боя приходит событиями');
  assert.equal(full.result.win, true, 'победа у того, чей был ход');
});

test('живой бой: время хода вышло — за игрока ходит ИИ, три пропуска подряд — поражение', async () => {
  const { call } = setup();
  await friends(call, 21, 22);
  await call(21, 'duel/invite', { id: 22 });
  const vb = (await call(22, 'duel/accept', { from: 21 })).data;
  const sleeper = vb.state.active === 'A' ? 22 : 21; // кто ходит первым — тот и «уснул»
  const waiter = sleeper === 21 ? 22 : 21;
  let seq = 0;
  const p0 = (await call(waiter, 'pvp/poll', { battleId: vb.id, since: 0 })).data;
  seq = p0.seq;
  assert.equal(p0.state.active, 'B', 'у ждущего ход соперника');
  later(BATTLE.turnSeconds - 5);
  assert.equal((await call(waiter, 'pvp/poll', { battleId: vb.id, since: seq })).data.seq, seq, 'время ещё есть');
  later(5 + DUEL.graceSeconds + 1);
  const p1 = (await call(waiter, 'pvp/poll', { battleId: vb.id, since: seq })).data;
  assert.ok(p1.events.some((e) => e.t === 'endturn' && e.s === 'B'), 'за уснувшего сходил ИИ');
  assert.equal(p1.state.active, 'A', 'теперь ход ждущего');
  seq = p1.seq;
  // ждущий ходит сам, уснувший пропускает ещё два хода — поражение
  for (let k = 0; k < 2 && !p1.result; k++) {
    const r = await call(waiter, 'battle/act', { battleId: vb.id, action: { type: 'auto', plain: true }, since: seq });
    seq = r.data.seq;
    if (r.data.result) break;
    later(BATTLE.turnSeconds + DUEL.graceSeconds + 1);
    const p = (await call(waiter, 'pvp/poll', { battleId: vb.id, since: seq })).data;
    seq = p.seq;
    if (p.result) { assert.equal(p.result.reason, 'afk'); assert.equal(p.result.win, true); break; }
  }
  const fin = (await call(sleeper, 'battle/current')).data;
  assert.equal(fin, null, 'бой закончен');
  const sMe = (await call(sleeper, 'me')).me, wMe = (await call(waiter, 'me')).me;
  assert.equal(sMe.stats.duels, 1);
  assert.equal(wMe.stats.duelWins, 1);
});

// удар первой картой, которой можно ходить, по первой сопернице, которую можно бить (в своём виде игрок — сторона A)
async function hitOnce(call, uid, v) {
  for (const u of v.state.sides.A.field) for (const target of v.state.sides.B.field) {
    if (u === null || target === null) continue;
    const r = await call(uid, 'battle/act', { battleId: v.id, action: { type: 'attack', u, target }, since: v.seq });
    if (r.ok && r.data.events.some((e) => e.t === 'attack')) return r;
  }
  throw new Error('ударить не вышло');
}

test('живой бой: после действия картой время хода отсчитывается заново (как на арене), у соперника — то же время', async () => {
  const { call } = setup();
  await friends(call, 51, 52);
  await call(51, 'duel/invite', { id: 52 });
  const vb = (await call(52, 'duel/accept', { from: 51 })).data;
  const mover = vb.state.active === 'A' ? 52 : 51, waiter = mover === 51 ? 52 : 51;
  const mv = (await call(mover, 'battle/current')).data;
  assert.equal(mv.state.active, 'A', 'ходит он');
  let seq = (await call(waiter, 'pvp/poll', { battleId: vb.id, since: 0 })).data.seq;
  const t0 = mv.turnStartedAt;
  // время хода почти вышло — игрок бьёт одной картой: ход всё ещё его, отсчёт пошёл заново
  later(BATTLE.turnSeconds - 5);
  const hit = await hitOnce(call, mover, mv);
  assert.equal(hit.data.state.active, 'A', 'ход всё ещё его');
  assert.ok(hit.data.turnStartedAt >= t0 + (BATTLE.turnSeconds - 5) * 1000, 'после удара отсчёт начался заново');
  const w1 = (await call(waiter, 'pvp/poll', { battleId: vb.id, since: seq })).data;
  assert.ok(w1.events.some((e) => e.t === 'attack' && e.s === 'B'), 'соперник видит удар');
  assert.equal(w1.turnStartedAt, hit.data.turnStartedAt, 'и то же время хода');
  seq = w1.seq;
  // с начала хода прошло больше, чем давалось на весь ход, но с удара — меньше: ИИ за игрока не ходит
  later(BATTLE.turnSeconds - 5);
  const w2 = (await call(waiter, 'pvp/poll', { battleId: vb.id, since: seq })).data;
  assert.equal(w2.seq, seq, 'ничего не случилось');
  assert.equal(w2.state.active, 'B', 'ход всё ещё соперника');
  // дальше игрок молчит — время выходит как обычно, за него доигрывает ИИ
  later(5 + DUEL.graceSeconds + 1);
  const w3 = (await call(waiter, 'pvp/poll', { battleId: vb.id, since: seq })).data;
  assert.ok(w3.events.some((e) => e.t === 'endturn' && e.s === 'B'), 'время вышло — ход закончил ИИ');
  assert.equal(w3.state.active, 'A');
});

test('живой бой: брошенный бой на арене не держит друга «в бою» — вызов проходит, принять можно, идущий бой — занят', async () => {
  const { call } = setup();
  await friends(call, 31, 32);
  // первый бой новичка — тренировочный бой обучения (у него нет предела хода); здесь нужен обычный бой арены
  for (const id of [31, 32]) assert.ok((await call(id, 'tutorial/skip')).ok);
  // у 32 идёт бой на арене: пока он в нём (время хода не вышло) — занят
  const ar = await call(32, 'battle/start');
  assert.ok(!ar.data.opp?.tutorial, 'бой арены, не тренировочный');
  assert.ok(ar.ok, ar.error);
  const busy = await call(31, 'duel/invite', { id: 32 });
  assert.equal(busy.ok, false);
  assert.match(busy.error, /в бою/);
  // 32 бросил бой и ушёл: время хода на сервере вышло — бой брошен, вызов проходит
  later(BATTLE.turnSeconds + BATTLE.serverGraceSeconds + 5);
  const inv = await call(31, 'duel/invite', { id: 32 });
  assert.ok(inv.ok, inv.error);
  // 32 принимает: его брошенный бой сервер догоняет (как при возвращении в бой), и начинается живой бой
  const acc = await call(32, 'duel/accept', { from: 31 });
  assert.ok(acc.ok, acc.error);
  assert.ok(acc.data.pvp, 'начался живой бой');
  const cur = await call(32, 'battle/current');
  assert.ok(cur.data?.pvp, 'текущий бой у 32 — живой (недоигранный бой арены подождёт)');
  // а пока 32 в живом бою, звать его снова нельзя — бой идёт, время хода не вышло
  assert.equal((await call(31, 'duel/invite', { id: 32 })).ok, false);
});

test('живой бой: бой арены, брошенный давно, сервер при вызове доигрывает до конца', async () => {
  const { call } = setup();
  await friends(call, 41, 42);
  for (const id of [41, 42]) assert.ok((await call(id, 'tutorial/skip')).ok);
  assert.ok((await call(42, 'battle/start')).ok);
  later(2 * 3600);                                   // «был 2 ч назад»
  assert.ok((await call(41, 'duel/invite', { id: 42 })).ok, 'друг не в бою');
  const n0 = (await call(42, 'me')).me.stats.battles || 0;
  assert.ok((await call(42, 'duel/accept', { from: 41 })).ok);
  const me = (await call(42, 'me')).me;
  // кубки на острове новичков за поражение не снимаются — считаем по числу боёв
  assert.equal(me.stats.battles, n0 + 1, 'брошенный бой доигран и засчитан');
  const cur = await call(42, 'battle/current');
  assert.ok(cur.data?.pvp, 'остался только живой бой');
});

test('живой бой: отказ, вызов истёк, отмена', async () => {
  const { call } = setup();
  await friends(call, 31, 32);
  await call(31, 'duel/invite', { id: 32 });
  assert.ok((await call(32, 'duel/decline', { from: 31 })).ok);
  assert.equal((await call(31, 'duel/status')).data.state, 'declined');
  assert.equal((await call(31, 'duel/status')).data.state, 'none', 'отказ показан один раз');
  assert.equal((await call(32, 'duel/accept', { from: 31 })).ok, false);

  await call(31, 'duel/invite', { id: 32 });
  later(DUEL.inviteSeconds + 1);
  assert.equal((await call(32, 'duel/inbox')).data.invite, null);
  assert.equal((await call(32, 'duel/accept', { from: 31 })).ok, false, 'истёкший вызов не принять');
  assert.equal((await call(31, 'duel/status')).data.state, 'expired');

  await call(31, 'duel/invite', { id: 32 });
  assert.ok((await call(31, 'duel/cancel')).ok);
  assert.equal((await call(32, 'duel/inbox')).data.invite, null, 'отменённый вызов пропал');
});

test('чистка: законченные бои старше двух недель удаляются, идущие — нет', async () => {
  const { db, call } = setup();
  await call(41, 'me');
  const ins = db.prepare('INSERT INTO battles (id, user_id, status, state, meta, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const now = Date.now();
  ins.run('old', 41, 'done', '{}', '{}', now - 20 * 86400e3, now - 20 * 86400e3);
  ins.run('new', 41, 'done', '{}', '{}', now - 2 * 86400e3, now - 2 * 86400e3);
  ins.run('live', 41, 'active', '{}', '{}', now - 30 * 86400e3, now - 30 * 86400e3);
  assert.equal(pruneBattles(db, now), 1);
  assert.deepEqual(db.prepare('SELECT id FROM battles ORDER BY id').all().map((r) => r.id), ['live', 'new']);
});
