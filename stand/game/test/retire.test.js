import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { CARD, POOL_ALL } from '../server/cards.js';
import { retireVerses } from '../server/migrate.js';

async function player() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  await api.handle('me', { headers: { 'x-dev-user': '42' } }, {});
  return { db, api };
}

test('убранный верс: карта переезжает в карту той же редкости другого верса, ссылки и команда целы', async () => {
  const { db, api } = await player();
  assert.ok(!CARD['sxf-8'], 'Семьи шпиона больше нет в составе');
  const u = loadUser(db, 42);
  const free = POOL_ALL.find((c) => c.rarity === 'common' && !u.cards[c.id]).id; // sxf-8 была Common
  u.cards['sxf-8'] = { u: 1, st: 2, lv: 7, s: 3 };
  u.team.ids[4] = 'sxf-8';
  u.team.captain = 'sxf-8';
  u.profile.avatar = 'sxf-8';
  u.profile.showcase = ['sxf-8'];
  saveUser(db, u);

  const r = retireVerses(db);
  assert.equal(r.users, 1);
  const v = loadUser(db, 42);
  assert.ok(!Object.keys(v.cards).some((id) => id.startsWith('sxf-')));
  assert.deepEqual(v.cards[free], { u: 1, st: 2, lv: 7, s: 3 }, 'уровень, звёзды и осколки сохранены');
  assert.equal(v.team.ids[4], free);
  assert.equal(v.team.captain, free);
  assert.equal(v.profile.avatar, free);
  assert.deepEqual(v.profile.showcase, [free]);
  assert.equal(new Set(v.team.ids).size, 5);
  assert.equal(retireVerses(db).users, 0, 'повторный запуск ничего не делает');
  const me = (await api.handle('me', { headers: { 'x-dev-user': '42' } }, {})).me;
  assert.ok(me.cards[free].unlocked);
});

test('убранный верс: если все карты той же редкости уже есть — осколками в первую, команда без повторов', async () => {
  const { db } = await player();
  const u = loadUser(db, 42);
  const all5 = POOL_ALL.filter((c) => c.rarity === 'rare').map((c) => c.id); // sxf-5 была Rare
  for (const id of all5) u.cards[id] ||= { u: 1, st: 1, lv: 1, s: 0 };
  const before = u.cards[all5[0]].s;
  u.cards['sxf-5'] = { u: 1, st: 1, lv: 1, s: 4 };
  u.team.ids = [all5[0], 'sxf-5', ...u.team.ids.filter((id) => id !== all5[0]).slice(0, 3)];
  saveUser(db, u);
  retireVerses(db);
  const v = loadUser(db, 42);
  assert.equal(v.cards[all5[0]].s, before + 4 + 2, 'осколки + цена открытия Rare (2)');
  assert.equal(v.team.ids.length, 5);
  assert.equal(new Set(v.team.ids).size, 5);
  assert.ok(v.team.ids.every((id) => v.cards[id]?.u));
});
