// Экран без гильдии (19.11.2026, разбор «оцени эту страницу как дизайнер» → «Все пункты»): строки списка гильдий несут то, по
// чему выбирают (кто заходит, счёт битв, описание, друзья, запрет на возврат), а экран — друзей в гильдиях.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { GUILD, TRADE, ISLANDS } from '../server/config.js';
import { setData } from '../server/game/guild.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: '9001' } });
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
  const befriend = (a, b) => { for (const [x, y] of [[a, b], [b, a]]) db.prepare('INSERT OR IGNORE INTO friends (a, b, since) VALUES (?, ?, ?)').run(x, y, Date.now()); };
  return { db, call, edit, mk, away, befriend };
}

test('строка списка: в сети и за сутки, счёт битв, описание полем raw, друзья — и в поиске тоже; друзья в гильдиях на экране', async () => {
  GUILD.chat.events = false;
  const { db, call, mk, away, befriend } = setup();
  for (const id of [1, 2, 3, 4]) await mk(id);
  const gid = (await call(1, 'guild/create', { name: 'Луна', emblem: 'moon:violet', about: 'Играем каждый вечер' })).data.created;
  assert.ok((await call(2, 'guild/join', { id: gid })).ok);
  await call(1, 'me');
  away(2, 30 * 60e3); // не в сети, но заходил за сутки
  away(3, 3 * 86400e3);
  setData(db, gid, (d) => { d.wr = { w: 3, l: 1, d: 0, s: null, last: [] }; });
  befriend(4, 2);
  const L = (await call(4, 'guild')).data.view.lobby;
  const row = L.list.find((g) => g.id === gid);
  assert.ok(row, 'гильдия в списке');
  assert.equal(row.on, 1, 'в сети — только глава');
  assert.equal(row.act, 2, 'за сутки — оба');
  assert.deepEqual(row.wr, { w: 3, l: 1, d: 0 });
  assert.equal(row.raw, 'Играем каждый вечер');
  assert.deepEqual(row.fr, [loadUser(db, 2).nick]);
  assert.equal(row.frN, 1);
  assert.equal(row.back, undefined);
  assert.deepEqual(L.friends.map((f) => [f.nick, f.gid, f.gname]), [[loadUser(db, 2).nick, gid, 'Луна']]);
  // поиск отдаёт те же поля
  const found = (await call(4, 'guild/list', { q: 'лун' })).data.list[0];
  assert.equal(found.id, gid);
  assert.equal(found.act, 2);
  assert.deepEqual(found.fr, [loadUser(db, 2).nick]);
  // без друзей в гильдиях — пустой список
  assert.deepEqual((await call(3, 'guild')).data.view.lobby.friends, []);
});

test('строка списка: гильдия начала битву без ушедшего — в его строке «back» (до какого времени закрыт возврат)', async () => {
  GUILD.chat.events = false;
  const { db, call, mk } = setup();
  for (const id of [1, 2]) await mk(id);
  const gid = (await call(1, 'guild/create', { name: 'Звезда', emblem: 'star:pink' })).data.created;
  assert.ok((await call(2, 'guild/join', { id: gid })).ok);
  assert.ok((await call(2, 'guild/leave')).ok);
  assert.ok(loadUser(db, 2).guildOut[gid] > 0);
  const leftAt = Date.now() - 3600e3; // ушёл час назад (битва ниже — после ухода и уже идёт)
  const u2 = loadUser(db, 2); u2.guildOut[gid] = leftAt; saveUser(db, u2);
  db.prepare('UPDATE guilds SET created_at = ? WHERE id = ?').run(leftAt - 2 * 86400e3, gid); // гильдия старше ухода — та же гильдия
  // битвы не было — возврат открыт
  let row = (await call(2, 'guild')).data.view.lobby.list.find((g) => g.id === gid);
  assert.equal(row.back, undefined);
  // гильдия начала битву после его ухода — возврат закрыт на GUILD.rejoinSameDays дней от ухода
  db.prepare("INSERT INTO guild_wars (slot, a_id, b_id, starts_at, ends_at, status, data) VALUES (1, ?, NULL, ?, ?, 'active', '{}')").run(gid, leftAt + 1800e3, leftAt + 48 * 3600e3);
  row = (await call(2, 'guild')).data.view.lobby.list.find((g) => g.id === gid);
  assert.equal(row.back, leftAt + GUILD.rejoinSameDays * 86400e3);
});

test('карточка гильдии: счёт битв, друзья игрока в составе, шапка гильдии — и чужому', async () => {
  GUILD.chat.events = false;
  const { db, call, mk, befriend } = setup();
  for (const id of [1, 2, 3]) await mk(id);
  const gid = (await call(1, 'guild/create', { name: 'Сакура', emblem: 'flower:pink' })).data.created;
  assert.ok((await call(2, 'guild/join', { id: gid })).ok);
  setData(db, gid, (d) => { d.wr = { w: 2, l: 2, d: 1, s: null, last: [] }; });
  befriend(3, 2);
  let card = (await call(3, 'guild/view', { id: gid })).data.card;
  assert.deepEqual(card.wr, { w: 2, l: 2, d: 1 });
  assert.equal(card.members.find((p) => p.id === 2).friend, true);
  assert.equal(card.members.find((p) => p.id === 1).friend, undefined);
  assert.equal(card.art, null, 'своей шапки нет');
  // своя шапка (картинка или гифка) — в карточке у всех, не только у участников
  setData(db, gid, (d) => { d.art = { ext: 'gif', v: 3, w: 400, h: 200 }; });
  card = (await call(3, 'guild/view', { id: gid })).data.card;
  assert.equal(card.art.url, `/guild-art/${gid}.gif?v=3`);
  assert.equal(card.art.gif, true);
});
