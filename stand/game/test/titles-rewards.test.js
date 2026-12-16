// Титулы за игру с наградами (18.11.2026, хозяин игры: «1 2 3 4 5 7 8 9 10 11 12 13 14 и за все награды сделай»): условие выполнено —
// титул и награда TITLE_REWARDS один раз (и тем, кто выполнил его раньше: подарки и дни заходов — из базы); выбор Legendary / Mythic —
// заявкой «на выбор»; титул, выданный в админке, — без награды; окно титулов получает цели с прогрессом (me.titleGoals).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { POOL_ALL } from '../server/cards.js';
import { TITLE_REWARDS, TITLE_GOALS, SEASON, ISLANDS, passPerTier } from '../server/config.js';

const OWNER = 7001;
function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: String(OWNER) } });
  const call = (uid, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body).catch((e) => ({ ok: false, error: e.message }));
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  return { db, call, edit };
}
const dayN = (n) => new Date(Date.UTC(2026, 0, 1) + n * 864e5).toISOString().slice(0, 10);

test('титул за игру: по условию — титул и награда, один раз; цель в окне — с прогрессом и наградой', async () => {
  const { db, call, edit } = setup();
  await call(1, 'me');
  edit(1, (u) => { u.stats.battles = TITLE_GOALS.veteran - 1; });
  let me = (await call(1, 'me')).me;
  assert.ok(!me.profile.titles.includes('veteran'));
  const goal = me.titleGoals.find((g) => g.k === 'veteran');
  assert.deepEqual([goal.have, goal.need, goal.name], [TITLE_GOALS.veteran - 1, TITLE_GOALS.veteran, 'Ветеран арены']);
  assert.deepEqual(goal.reward, TITLE_REWARDS.veteran);
  assert.ok(me.titleGoals.some((g) => g.k === 'queen' && g.reward === null), 'прежние титулы без награды — тоже целями');
  const before = loadUser(db, 1);
  edit(1, (u) => { u.stats.battles = TITLE_GOALS.veteran; });
  me = (await call(1, 'me')).me;
  assert.ok(me.profile.titles.includes('veteran'));
  assert.ok(me.titleRw.includes('veteran'));
  assert.equal(me.profile.titleNames.veteran, 'Ветеран арены');
  assert.ok(!me.titleGoals.some((g) => g.k === 'veteran'), 'полученный — не цель');
  const after = loadUser(db, 1);
  assert.equal(after.iskry - before.iskry, TITLE_REWARDS.veteran.iskry);
  assert.equal(after.tickets.verse - before.tickets.verse, TITLE_REWARDS.veteran.ticketsVerse);
  await call(1, 'me');
  assert.equal(loadUser(db, 1).iskry, after.iskry, 'второй раз награды нет');
  assert.equal(roster(await call(1, 'roster')).titleRewards.veteran.iskry, TITLE_REWARDS.veteran.iskry);
});
const roster = (r) => r.data || r;

test('«Щедрое сердце» и «Старожил» засчитывают прошлое: подарки и дни заходов — из базы; новый подарок прибавляет', async () => {
  const { db, call, edit } = setup();
  await call(1, 'me'); await call(2, 'me');
  const gift = db.prepare('INSERT INTO gifts (from_id, to_id, day) VALUES (?, ?, ?)');
  for (let d = 0; d < TITLE_GOALS.generous - 1; d++) gift.run(1, 2, dayN(d));
  const day = db.prepare('INSERT OR IGNORE INTO activity (user_id, day) VALUES (?, ?)');
  for (let d = 0; d < TITLE_GOALS.oldtimer; d++) day.run(1, dayN(d));
  edit(1, (u) => { delete u.stats.days; delete u.stats.giftsSent; }); // прежний игрок: счётчиков ещё нет
  let me = (await call(1, 'me')).me;
  assert.ok(me.profile.titles.includes('oldtimer'));
  assert.ok(!me.profile.titles.includes('generous'));
  assert.equal(loadUser(db, 1).stats.giftsSent, TITLE_GOALS.generous - 1);
  const now = Date.now();
  db.prepare('INSERT INTO friends (a, b, since) VALUES (?, ?, ?), (?, ?, ?)').run(1, 2, now, 2, 1, now);
  const r = await call(1, 'friends/gift', { id: 2 });
  assert.ok(r.ok, r.error);
  me = r.me;
  assert.ok(me.profile.titles.includes('generous'), 'сотый подарок — титул');
  assert.ok(me.titleRw.includes('generous'));
});

test('выбор Legendary / Mythic — заявкой «на выбор»; эссенция; вся коллекция, Олимп, Абсолют, пропуск сезона', async () => {
  const { db, call, edit } = setup();
  await call(1, 'me');
  const before = loadUser(db, 1);
  edit(1, (u) => {
    for (const c of POOL_ALL) u.cards[c.id] = { s: 0, u: 1, st: 1, lv: 1 };
    u.cards[POOL_ALL[0].id].st = 10;
    u.stats.island = ISLANDS.length - 1;
    u.season.points = SEASON.pass.tiers * passPerTier(u.season.id);
  });
  const me = (await call(1, 'me')).me;
  for (const k of ['connoisseur', 'collector', 'fullset', 'mythic', 'absolute', 'olympus', 'tireless']) assert.ok(me.profile.titles.includes(k), k);
  const u = loadUser(db, 1);
  assert.equal((u.essence || 0) - (before.essence || 0), TITLE_REWARDS.mythic.essence + TITLE_REWARDS.absolute.essence);
  const picks = me.claims.filter((c) => String(c.source || '').startsWith('title-')).map((c) => [c.source, c.rarity, c.full]);
  const want = [['title-fullset', 'mythic', true], ['title-olympus', 'legendary', true]];
  // «Звёздная королева» (27.11.2026) — за 13-й остров: игрок здесь стоит на последнем, и если Звёздный трон есть в игре — и она
  if (ISLANDS.length >= TITLE_GOALS.throne) { assert.ok(me.profile.titles.includes('throne'), 'throne'); want.push(['title-throne', 'mythic', true]); }
  assert.deepEqual(picks.sort(), want.sort());
  assert.ok(!me.titleRw.includes('connoisseur'), '«Ценитель красоты» — без награды, как раньше');
});

test('титул, выданный в админке, — без награды', async () => {
  const { db, call, edit } = setup();
  await call(OWNER, 'me'); await call(2, 'me');
  const r = await call(OWNER, 'admin/grant', { to: 2, kind: 'title', title: 'veteran' });
  assert.ok(r.ok, r.error);
  const before = loadUser(db, 2);
  edit(2, (u) => { u.stats.battles = TITLE_GOALS.veteran; });
  const me = (await call(2, 'me')).me;
  assert.ok(me.profile.titles.includes('veteran'));
  assert.ok(!me.titleRw.includes('veteran'));
  assert.equal(loadUser(db, 2).iskry, before.iskry);
});
