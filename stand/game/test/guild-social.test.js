// «Состав» гильдии, вторая пачка (19.11.2026, хозяин игры: «2 4 10 12 13»): личный вызов на бой из карточки участника,
// «Позвать в игру», заявка с сообщением главе (и уведомления ботом), итоги недели и летопись гильдии.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { GUILD, TRADE, ISLANDS } from '../server/config.js';
import { addGuildXp } from '../server/game/guild.js';

function setup() {
  const db = openDb(':memory:');
  const sent = []; // уведомления бота: [кому, вид, текст]
  const notify = { event: (id, kind, text) => sent.push([id, kind, text]) };
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: '9001' }, notify });
  const call = async (uid, name, body = {}) => {
    try { return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body); } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  const mk = async (id) => {
    await call(id, 'me');
    edit(id, (u) => { u.level = Math.max(GUILD.createLevel, TRADE.minLevel); u.iskry = 50000; u.trophies = ISLANDS[1].from; u.stats.island = 1; });
  };
  const away = (id, ms) => db.prepare('UPDATE users SET last_seen = ? WHERE id = ?').run(Date.now() - ms, id);
  return { db, call, edit, mk, sent, away };
}
const real = Date.now;
let shift = 0;
Date.now = () => real() + shift;
const later = (hours) => { shift += hours * 3600e3; };

test('личный вызов: только адресату — принять может он один, в опросе вызов только у него, бот пишет только ему', async () => {
  GUILD.chat.events = false;
  const { db, call, mk, sent } = setup();
  for (const id of [1, 2, 3]) await mk(id);
  const r = await call(1, 'guild/create', { name: 'Луна', emblem: 'star:pink' });
  const gid = r.data.created;
  for (const id of [2, 3]) assert.ok((await call(id, 'guild/join', { id: gid })).ok);
  assert.match((await call(1, 'guild/duel/post', { mode: 'draft', to: 1 })).error, /Себя не вызвать/);
  assert.match((await call(1, 'guild/duel/post', { mode: 'duo', to: 2 })).error, /Лично — только/);
  sent.length = 0;
  const p = await call(1, 'guild/duel/post', { mode: 'draft', to: 2 });
  assert.ok(p.ok, p.error);
  assert.deepEqual(sent.map((x) => [x[0], x[1]]), [[2, 'gduel']]);
  assert.match(sent[0][2], /вызывает тебя на дружеский бой/);
  // в опросе: адресату — с пометкой «лично», третьему — нет
  assert.equal((await call(2, 'duel/inbox')).data.gduel?.personal, true);
  assert.equal((await call(3, 'duel/inbox')).data.gduel, undefined);
  // на доске третьему — причина, принять он не может
  const board = (await call(3, 'guild/duels')).data.duels[0];
  assert.equal(board.toNick, loadUser(db, 2).nick);
  assert.match(board.block, /лично для/);
  assert.match((await call(3, 'guild/duel/join', { id: board.id })).error, /лично для/);
  const j = await call(2, 'guild/duel/join', { id: board.id });
  assert.ok(j.ok, j.error);
  assert.ok(j.data.draft, 'адресат принял — начался выбор карт');
});

test('«Позвать в игру»: глава и заместители — участнику не в игре, раз в сутки; бот пишет ему', async () => {
  GUILD.chat.events = false;
  const { call, mk, sent, away } = setup();
  for (const id of [1, 2, 3]) await mk(id);
  const gid = (await call(1, 'guild/create', { name: 'Луна', emblem: 'star:pink' })).data.created;
  for (const id of [2, 3]) assert.ok((await call(id, 'guild/join', { id: gid })).ok);
  assert.match((await call(1, 'guild/call', { user: 2 })).error, /и так в игре/);
  away(2, 3 * 3600e3);
  assert.match((await call(3, 'guild/call', { user: 2 })).error, /глава и заместители/);
  sent.length = 0;
  const r = await call(1, 'guild/call', { user: 2 });
  assert.ok(r.ok, r.error);
  assert.deepEqual(sent.map((x) => [x[0], x[1]]), [[2, 'gcall']]);
  assert.match(sent[0][2], /зовёт тебя в игру/);
  assert.ok(r.data.view.guild.members.find((p) => p.id === 2).called > 0, 'главе видно, что уже звали');
  assert.match((await call(1, 'guild/call', { user: 2 })).error, /Уже звали — снова можно через/);
  later(GUILD.callHours + 1);
  away(2, 3 * 3600e3);
  assert.ok((await call(1, 'guild/call', { user: 2 })).ok);
  assert.match((await call(1, 'guild/call', { user: 1 })).error, /Себя не позвать/);
});

test('заявка с сообщением: глава видит пару слов, длинное — нельзя; главе и заместителям — уведомление ботом', async () => {
  GUILD.chat.events = false;
  const { call, mk, sent, away } = setup();
  for (const id of [1, 2, 3]) await mk(id);
  const gid = (await call(1, 'guild/create', { name: 'Луна', emblem: 'star:pink', entry: 'request' })).data.created;
  away(1, 3 * 3600e3);
  assert.match((await call(2, 'guild/join', { id: gid, note: 'а'.repeat(GUILD.reqNoteMax + 1) })).error, /не длиннее/);
  sent.length = 0;
  const j = await call(2, 'guild/join', { id: gid, note: '  Привет!   Играю каждый день  ' });
  assert.ok(j.ok, j.error);
  assert.equal(j.data.requested, gid);
  assert.deepEqual(sent.map((x) => [x[0], x[1]]), [[1, 'greq']]);
  assert.ok((await call(3, 'guild/join', { id: gid })).ok); // без сообщения — тоже можно
  const reqs = (await call(1, 'guild')).data.view.guild.requests;
  assert.equal(reqs.find((p) => p.id === 2).raw, 'Привет! Играю каждый день');
  assert.equal(reqs.find((p) => p.id === 3).raw, undefined);
});

test('итоги недели и летопись: очки, ступень сундука, трое лучших, строка в ленте — одна на неделю', async () => {
  const was = GUILD.chat.events;
  GUILD.chat.events = true;
  try {
    const { db, call, mk } = setup();
    for (const id of [1, 2, 3, 4]) await mk(id);
    const gid = (await call(1, 'guild/create', { name: 'Луна', emblem: 'star:pink' })).data.created;
    for (const id of [2, 3, 4]) assert.ok((await call(id, 'guild/join', { id: gid })).ok);
    let g = (await call(1, 'guild')).data.view.guild;
    assert.equal(g.summary, null, 'прошлой недели ещё нет');
    assert.equal(g.chron.maxN, 4);
    assert.ok(g.chron.createdAt > 0);
    addGuildXp(db, gid, 2, 300); addGuildXp(db, gid, 3, 150); addGuildXp(db, gid, 1, 60);
    later(24 * 7); // неделя закрылась
    g = (await call(1, 'guild')).data.view.guild;
    assert.equal(g.summary.pts, 510);
    assert.equal(g.summary.tier, GUILD.chest.tiers.filter((t) => 510 >= t).length);
    assert.deepEqual(g.summary.top.map((p) => [p.id, p.pts]), [[2, 300], [3, 150], [1, 60]]);
    assert.ok(g.chron.best >= 510);
    // строка «Итоги недели» в ленте — одна, сколько ни открывай страницу
    await call(2, 'guild');
    const lines = (await call(1, 'guild/chat')).data.msgs.filter((m) => m.ev?.t === 'week');
    assert.equal(lines.length, 1);
    assert.equal(lines[0].ev.mvp, loadUser(db, 2).nick);
    // новая неделя с очками — лучшая неделя в летописи остаётся
    addGuildXp(db, gid, 4, 20);
    later(24 * 7);
    g = (await call(1, 'guild')).data.view.guild;
    assert.equal(g.summary.pts, 20);
    assert.ok(g.chron.best >= 510, 'лучшая неделя помнится');
  } finally { GUILD.chat.events = was; }
});
