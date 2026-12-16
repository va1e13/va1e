// Пауза после выхода из гильдии (14.11.2026, закрытый тест, хозяин игры: «сбрось лимиты игроку vale, чтобы он мог
// вступить в гильдию»): админка в игре снимает её («Снять паузу гильдии»), разовый шаг при запуске — у названного игрока.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser, getMeta } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { GUILD } from '../server/config.js';
import { liftGuildWaitNamed } from '../server/game/reset.js';

const OWNER = 7001;
function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: String(OWNER) } });
  const call = async (uid, name, body = {}) => {
    try {
      return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  const mk = async (id, { nick = null, username = null } = {}) => {
    await call(id, 'me');
    edit(id, (u) => { u.level = GUILD.createLevel; u.iskry = 10000; if (nick) u.nick = nick; if (username) u.tg = { ...(u.tg || {}), username }; });
  };
  const me = async (id) => (await call(id, 'me')).me;
  // гильдия главы lead, игрок id вступил и вышел — у него пауза
  const leftGuild = async (lead, id, name) => {
    const gid = (await call(lead, 'guild/create', { name, emblem: 'star:pink' })).data.view.guild.id;
    assert.ok((await call(id, 'guild/join', { id: gid })).ok);
    assert.ok((await call(id, 'guild/leave')).ok);
    return gid;
  };
  return { db, call, edit, mk, me, leftGuild };
}

test('пауза гильдии: админ снимает её в игре, игрок сразу может вступить', async () => {
  const { call, mk, me, leftGuild } = setup();
  await mk(OWNER); await mk(1); await mk(2);
  // паузы нет — снимать нечего
  let r = await call(OWNER, 'admin/grant', { to: 2, kind: 'guildwait' });
  assert.match(r.error, /Паузы нет/);

  const gid = await leftGuild(1, 2, 'Пауза');
  assert.ok((await me(2)).guildWait > Date.now());
  assert.match((await call(2, 'guild/join', { id: gid })).error, /через \d+ ч/);
  assert.equal((await call(2, 'admin/grant', { to: 2, kind: 'guildwait' })).error, 'Только для админов');

  r = await call(OWNER, 'admin/grant', { to: 2, kind: 'guildwait' });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.text, 'Снята пауза после выхода из гильдии');
  assert.equal(r.data.log[0].text, 'Снята пауза после выхода из гильдии');
  assert.equal((await me(2)).guildWait, null);
  assert.ok((await call(2, 'guild/join', { id: gid })).ok, 'после снятия паузы игрок вступает');
  assert.match((await call(OWNER, 'admin/grant', { to: 2, kind: 'guildwait' })).error, /Паузы нет/);

  // себе — тоже: выдача идёт прямо в запись вызывающего
  const own = (await call(2, 'guild/view', { id: gid })).ok && gid;
  assert.ok((await call(OWNER, 'guild/join', { id: own })).ok);
  assert.ok((await call(OWNER, 'guild/leave')).ok);
  assert.ok((await me(OWNER)).guildWait > Date.now());
  assert.ok((await call(OWNER, 'admin/grant', { to: OWNER, kind: 'guildwait' })).ok);
  assert.equal((await me(OWNER)).guildWait, null);
});

test('пауза гильдии: разовый шаг снимает её у названного игрока — по нику в Telegram, один раз', async () => {
  const { db, call, mk, me, leftGuild } = setup();
  await mk(1); await mk(2, { nick: 'Другой', username: 'Va1Le' }); await mk(3, { nick: 'Vale' });
  const gid = await leftGuild(1, 2, 'Шаг');
  assert.ok((await call(3, 'guild/join', { id: gid })).ok);
  assert.ok((await call(3, 'guild/leave')).ok);

  // ник в Telegram найден (регистр не важен) — ник в игре не смотрим; тёзку по нику в игре не трогаем
  let out = liftGuildWaitNamed(db, [{ username: 'va1le', nick: 'Vale' }]);
  assert.deepEqual(out, [{ username: 'va1le', found: true, by: 'username', id: 2, nick: 'Другой', lifted: true }]);
  assert.equal((await me(2)).guildWait, null);
  assert.ok((await me(3)).guildWait > Date.now(), 'игрок с ником Vale в игре не тронут');
  assert.deepEqual(JSON.parse(getMeta(db, 'guild_wait_lift_va1le_20261114')).lifted, true);
  assert.ok((await call(2, 'guild/join', { id: gid })).ok);

  // второй раз шаг ничего не делает — и новую паузу не снимает
  assert.ok((await call(2, 'guild/leave')).ok);
  assert.deepEqual(liftGuildWaitNamed(db, [{ username: 'va1le', nick: 'Vale' }]), []);
  assert.ok((await me(2)).guildWait > Date.now());
});

test('пауза гильдии: разовый шаг — по нику в игре, если ника в Telegram нет; не найден — никого не трогает', async () => {
  const { db, call, mk, me, leftGuild } = setup();
  await mk(1); await mk(2, { nick: 'vale' }); await mk(3, { nick: 'Вася' });
  const gid = await leftGuild(1, 2, 'Ник');

  // ника в Telegram нет ни у кого — ищем по нику в игре без учёта регистра
  let out = liftGuildWaitNamed(db, [{ username: 'va1le', nick: 'Vale' }]);
  assert.deepEqual(out, [{ username: 'va1le', found: true, by: 'nick', id: 2, nick: 'vale', lifted: true }]);
  assert.equal((await me(2)).guildWait, null);

  // паузы не было — игрок найден, снимать нечего
  out = liftGuildWaitNamed(db, [{ username: 'nobody1', nick: 'Вася' }]);
  assert.deepEqual(out, [{ username: 'nobody1', found: true, by: 'nick', id: 3, nick: 'Вася', lifted: false }]);

  // не найден: метка всё равно ставится — шаг не повторяется
  out = liftGuildWaitNamed(db, [{ username: 'nobody2', nick: 'Никто' }]);
  assert.deepEqual(out, [{ username: 'nobody2', found: false, by: 'nick', id: null, nick: null, lifted: false }]);
  assert.deepEqual(liftGuildWaitNamed(db, [{ username: 'nobody2', nick: 'Никто' }]), []);
  // ник в игре у игроков не повторяется (в базе он уникален без учёта регистра) — тёзок по нику быть не может
  assert.throws(() => { const u = loadUser(db, 3); u.nick = 'VALE'; saveUser(db, u); }, /UNIQUE/);
  assert.ok(gid);
});
