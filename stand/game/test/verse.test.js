import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { CARD, POOL_ALL } from '../server/cards.js';
import { RARITY } from '../server/config.js';
import { addShards } from '../server/game/user.js';

const RARITY_UNLOCK = (id) => RARITY[CARD[id].rarity].unlock;

test('собрал весь верс — титул «Знаток „Верс“»', async () => {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = (name, body = {}) => api.handle(name, { headers: { 'x-dev-user': '7' } }, body);
  await call('me');
  const verse = POOL_ALL[0].verse;
  const ids = POOL_ALL.filter((c) => c.verse === verse).map((c) => c.id);
  const u = loadUser(db, 7);
  // стартовая команда случайная и может уже содержать карты этого верса — последней берём ту, которой нет
  const last = ids.findLast((id) => !u.cards[id]?.u);
  for (const id of ids.filter((x) => x !== last)) addShards(u, id, RARITY_UNLOCK(id));
  assert.ok(!u.profile.titles.includes(`verse_${verse}`), 'титул не должен выдаваться раньше последней карты');
  addShards(u, last, RARITY_UNLOCK(last));
  assert.ok(u.profile.titles.includes(`verse_${verse}`));
  saveUser(db, u);
  const me = (await call('me')).me;
  assert.match(me.profile.titleNames[`verse_${verse}`], /^Знаток «.+»$/);
});
