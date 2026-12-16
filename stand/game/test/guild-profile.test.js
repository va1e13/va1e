// Гильдия в карточке игрока (19.11.2026, хозяин игры: «добавь чтобы в профиле писался клан и можно было его просмотреть»):
// запрос player отдаёт guild — имя, значок, уровень, роль и сколько в ней; не в гильдии — null; ушёл — пропадает.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { GUILD, ISLANDS } from '../server/config.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: '9001' } });
  const call = async (uid, name, body = {}) => {
    try { return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body); } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const mk = async (id) => {
    await call(id, 'me');
    const u = loadUser(db, id); u.level = GUILD.createLevel; u.iskry = 50000; u.trophies = ISLANDS[1].from; u.stats.island = 1; saveUser(db, u);
  };
  return { db, call, mk };
}

test('карточка игрока: его гильдия с ролью и числом участников; без гильдии — null; после выхода — null', async () => {
  GUILD.chat.events = false;
  const { call, mk } = setup();
  for (const id of [1, 2, 3]) await mk(id);
  const gid = (await call(1, 'guild/create', { name: 'Луна', emblem: 'moon:violet' })).data.created;
  assert.ok((await call(2, 'guild/join', { id: gid })).ok);
  const lead = (await call(3, 'player', { id: 1 })).data;
  assert.deepEqual(lead.guild, { id: gid, name: 'Луна', emblem: 'moon:violet', level: 1, role: 'leader', count: 2, max: GUILD.max });
  const mem = (await call(1, 'player', { id: 2 })).data;
  assert.equal(mem.guild.role, 'member');
  assert.equal(mem.guild.id, gid);
  // свой профиль глазами других — тоже с гильдией
  assert.equal((await call(1, 'player', { id: 1 })).data.guild.id, gid);
  assert.equal((await call(1, 'player', { id: 3 })).data.guild, null, 'не в гильдии');
  assert.ok((await call(2, 'guild/leave')).ok);
  assert.equal((await call(3, 'player', { id: 2 })).data.guild, null, 'вышел — гильдии в карточке нет');
});
