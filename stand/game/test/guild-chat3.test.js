// Чат гильдии, третья пачка (19.11.2026, разбор чата — хозяин игры: «6 9»): строка битвы гильдий над лентой (warChat в
// ответе guild/chat) и уведомления бота в Telegram — упомянули, позвали на бой, подарили осколок — тем, кого нет в игре,
// со своим выключателем и не чаще раза в час на вид (notify.js eventAllowed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser, tx } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { GUILD, TRADE, ISLANDS } from '../server/config.js';
import { POOL_ALL } from '../server/cards.js';
import { addShards, unlockCard } from '../server/game/user.js';
import { forceWar, endWarNow } from '../server/game/guild-war.js';
import { eventAllowed, NOTIFY } from '../server/notify.js';

const CHAT = GUILD.chat;
const real = Date.now;
let shift = 0;
Date.now = () => real() + shift;
const later = (hours) => { shift += hours * 3600e3; };
const pause = () => later(2 / 3600);

function setup() {
  const db = openDb(':memory:');
  const events = [];
  const notify = { event: (id, kind, text, now, opts) => events.push({ id, kind, text, opts }) };
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: '9001' }, notify });
  const call = async (uid, name, body = {}) => {
    try {
      return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  const mk = async (id) => {
    await call(id, 'me');
    edit(id, (u) => { u.level = TRADE.minLevel; u.iskry = 20000; u.trophies = ISLANDS[1].from; u.stats.island = 1; });
  };
  const guild = async (ids, name = 'Сакура') => {
    const r = await call(ids[0], 'guild/create', { name, emblem: 'star:pink' });
    assert.ok(r.ok, r.error);
    for (const id of ids.slice(1)) assert.ok((await call(id, 'guild/join', { id: r.data.created })).ok);
    return r.data.created;
  };
  return { db, call, edit, mk, guild, events };
}

test('битва гильдий над лентой: идёт — счёт, соперник, атаки игрока и до конца; кончилась с наградой — итог; забрал — строки нет', async () => {
  const { db, call, mk, guild } = setup();
  await mk(1); await mk(2);
  const gid = await guild([1, 2]);
  assert.equal((await call(1, 'guild/chat')).data.war, null, 'битвы нет — строки нет');
  tx(db, () => { forceWar(db, gid, Date.now()); });
  let w = (await call(1, 'guild/chat')).data.war;
  assert.deepEqual([w.on, w.in, w.left, w.a, w.b, typeof w.vs, w.until > Date.now()], [true, true, GUILD.war.attacks, 0, 0, 'string', true]);
  // атака игрока 1 — в журнал битвы напрямую (как в тестах счёта), потом битва кончается
  const row = db.prepare('SELECT id, data FROM guild_wars WHERE a_id = ?').get(gid);
  const d = JSON.parse(row.data);
  d.plan = [];
  d.attacks.push({ s: 'A', by: 1, to: d.B.members[0].id, at: Date.now(), pts: 5 });
  db.prepare('UPDATE guild_wars SET data = ? WHERE id = ?').run(JSON.stringify(d), row.id);
  w = (await call(1, 'guild/chat')).data.war;
  assert.deepEqual([w.a, w.left], [5, GUILD.war.attacks - 1]);
  tx(db, () => { endWarNow(db, gid, Date.now()); });
  assert.equal((await call(1, 'guild/chat')).data.war, null, 'время вышло, итог ещё не подведён — строки нет');
  await call(1, 'me'); // итог битвы подводит запрос me / страницы гильдии (warTick)
  w = (await call(1, 'guild/chat')).data.war;
  assert.deepEqual([w.on, w.claim, w.r, w.a], [false, true, 'win', 5]);
  assert.equal((await call(2, 'guild/chat')).data.war, null, 'не атаковал — награды нет, строки нет');
  assert.ok((await call(1, 'guild/war/claim')).ok);
  assert.equal((await call(1, 'guild/chat')).data.war, null, 'забрал — строки нет');
  assert.equal((await call(1, 'guild/chat', { before: 999999 })).data.war, undefined, 'в истории строки не шлём');
});

test('уведомления чата гильдии: упоминание, вызов на бой, подарок осколка — кому и что, с условиями «не в игре» и «чат гильдии»', async () => {
  const { db, call, edit, mk, guild, events } = setup();
  await mk(1); await mk(2); await mk(3);
  await guild([1, 2, 3]);
  edit(2, (u) => { u.nick = 'Мей'; });
  events.length = 0;
  pause();
  assert.ok((await call(1, 'guild/say', { text: 'Привет, @Мей! Идёшь в бой?' })).ok);
  const opts = { offline: CHAT.onlineMs, guild: true };
  const nick1 = loadUser(db, 1).nick;
  assert.deepEqual(events, [{ id: 2, kind: 'gmention', text: `${nick1} упоминает тебя в чате гильдии: «Привет, @Мей! Идёшь в бой?»`, opts }]);
  events.length = 0;
  pause();
  assert.ok((await call(1, 'guild/duel/post', { mode: 'own' })).ok);
  assert.deepEqual(events.map((e) => [e.id, e.kind]).sort(), [[2, 'gduel'], [3, 'gduel']]);
  assert.ok(events.every((e) => e.text === `${nick1} зовёт на дружеский бой в гильдии — вызов ждёт полторы минуты`));
  // подарок осколка — тому, кто просил
  later(25);
  const C = POOL_ALL.find((c) => c.rarity === 'common' && !loadUser(db, 3).cards[c.id]).id;
  edit(3, (u) => { unlockCard(u, C); });
  edit(2, (u) => { addShards(u, C, 3); });
  pause();
  const rq = await call(3, 'guild/req/post', { card: C });
  assert.ok(rq.ok, rq.error);
  events.length = 0;
  assert.ok((await call(2, 'guild/req/give', { id: rq.data.msg })).ok);
  assert.deepEqual(events, [{ id: 3, kind: 'ggift', text: `Мей дарит тебе осколок ${POOL_ALL.find((c) => c.id === C).name} — собрано 1 из ${GUILD.req.need.common}`, opts }]);
});

test('уведомление бота по событию: в игре — не пишем; «Чат гильдии в Telegram» выключен — не пишем; один вид — раз в час', () => {
  const now = Date.now();
  const u = { id: 5, lastSeen: now - 30e3, notify: {} };
  const g = { offline: CHAT.onlineMs, guild: true };
  assert.equal(eventAllowed(u, 'gmention', now, g), false, 'только что был в игре');
  u.lastSeen = now - CHAT.onlineMs - 1;
  assert.equal(eventAllowed(u, 'gmention', now, g), true);
  assert.equal(eventAllowed(u, 'gmention', now + 60e3, g), false, 'тот же вид — не чаще раза в час');
  assert.equal(eventAllowed(u, 'gduel', now + 60e3, g), true, 'другой вид — можно');
  assert.equal(eventAllowed(u, 'gmention', now + NOTIFY.eventGapMs + 1, g), true);
  u.notify.guildOff = true;
  assert.equal(eventAllowed(u, 'ggift', now, g), false, 'выключил чат гильдии');
  assert.equal(eventAllowed(u, 'friend', now), true, 'остальные уведомления — как были');
  u.notify.off = true;
  assert.equal(eventAllowed(u, 'trade', now), false, 'выключил все');
});

test('настройка «Чат гильдии в Telegram»: в профиле — gnotify, выключил — u.notify.guildOff', async () => {
  const { db, call, mk } = setup();
  await mk(1);
  assert.equal((await call(1, 'me')).me.settings.gnotify, true);
  assert.ok((await call(1, 'settings', { gnotify: false })).ok);
  assert.equal(loadUser(db, 1).notify.guildOff, true);
  assert.equal((await call(1, 'me')).me.settings.gnotify, false);
  assert.ok((await call(1, 'settings', { gnotify: true })).ok);
  assert.equal(loadUser(db, 1).notify.guildOff, false);
});

test('«Напомнить» о битве: глава и заместители — тем, у кого остались атаки: строка в чат и бот; не чаще раза в 3 ч', async () => {
  const { db, call, mk, guild, events } = setup();
  await mk(1); await mk(2); await mk(3);
  const gid = await guild([1, 2, 3]);
  assert.ok((await call(1, 'guild/role', { user: 2, role: 'deputy' })).ok);
  assert.match((await call(1, 'guild/war/remind')).error, /Битва сейчас не идёт/);
  tx(db, () => { forceWar(db, gid, Date.now()); });
  assert.match((await call(3, 'guild/war/remind')).error, /глава и заместители/);
  assert.equal((await call(3, 'guild/war')).data.war.remind, null, 'участнику кнопки нет');
  assert.ok((await call(1, 'guild/war')).data.war.remind.next <= Date.now(), 'главе — можно сейчас');
  events.length = 0;
  const r = await call(1, 'guild/war/remind');
  assert.ok(r.ok, r.error);
  assert.deepEqual([r.data.reminded, r.data.left, r.data.hours], [2, GUILD.war.attacks * 2, GUILD.war.hours]);
  assert.deepEqual(events.map((e) => [e.id, e.kind, e.text]).sort(), [2, 3].map((id) => [id, 'gwar', `Битва гильдий идёт — у тебя осталось атак: ${GUILD.war.attacks}, до конца ${GUILD.war.hours} ч`]));
  assert.ok(events.every((e) => e.opts.offline && e.opts.guild));
  const line = (await call(3, 'guild/chat')).data.msgs.findLast((x) => x.ev?.t === 'warRemind');
  assert.deepEqual([line.ev.who, line.ev.n, line.ev.left, line.uid], [loadUser(db, 1).nick, 2, GUILD.war.attacks * 2, 1]);
  assert.match((await call(2, 'guild/war/remind')).error, /Напомнить снова можно через 3 ч/, 'раз в 3 ч на битву — и для заместителя');
  // через 3 ч: у второго атаки сделаны — напоминание только третьему
  later(GUILD.war.remindHours + 0.01);
  const row = db.prepare('SELECT id, data FROM guild_wars WHERE a_id = ?').get(gid);
  const d = JSON.parse(row.data);
  for (let k = 0; k < GUILD.war.attacks; k++) d.attacks.push({ s: 'A', by: 2, to: d.B.members[0].id, at: Date.now(), pts: 1 });
  db.prepare('UPDATE guild_wars SET data = ? WHERE id = ?').run(JSON.stringify(d), row.id);
  events.length = 0;
  const r2 = await call(2, 'guild/war/remind');
  assert.ok(r2.ok, r2.error);
  assert.deepEqual([r2.data.reminded, events.map((e) => e.id)], [2, [1, 3]], 'заместитель напоминает главе и третьему; себя — нет');
});
