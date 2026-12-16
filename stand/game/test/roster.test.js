import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser, setMeta } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { VERSES } from '../data/roster.js';
import { CARD, POOL_ALL, stats } from '../server/cards.js';
import { matchRating } from '../server/game/user.js';
import { RARITIES } from '../server/config.js';
import { applyRosterChanges } from '../server/migrate.js';

test('состав: в каждом версе 15 карт и все пять редкостей, заглушек нет', () => {
  for (const v of VERSES) {
    const list = POOL_ALL.filter((c) => c.verse === v.id);
    assert.equal(list.length, 15, v.id);
    // без какой-то редкости крутка баннера упадёт на пустом списке
    for (const r of RARITIES) assert.ok(list.some((c) => c.rarity === r), `${v.id}: нет ${r}`);
    assert.ok(!list.some((c) => c.name.startsWith('Тянка')), `${v.id}: осталась заглушка`);
  }
  assert.equal(new Set(POOL_ALL.map((c) => c.name + c.verse)).size, POOL_ALL.length, 'повторы имён в версе');
});

test('Основательница на 10% сильнее обычной Mythic той же роли — статы и рейтинг подбора (boost)', () => {
  const f = CARD.founder, m = POOL_ALL.find((c) => c.rarity === 'mythic' && c.role === f.role);
  for (const [lv, st] of [[1, 1], [10, 1], [50, 5], [100, 10]]) {
    const a = stats(f, lv, st), b = stats(m, lv, st);
    for (const k of ['beauty', 'charm', 'charisma']) assert.equal(a[k], Math.round(stats({ ...m, boost: 1.1 }, lv, st)[k]), `${k} на ${lv} ур. ${st}★`);
    assert.ok(a.beauty > b.beauty && a.charm > b.charm && a.charisma > b.charisma);
  }
  assert.equal(stats(f, 1, 1).beauty, 308); // 280 × 1,1
  // четыре подруги из другого верса, чем у сравниваемой Mythic: союз верса в обеих командах одинаковый
  const fv = POOL_ALL.find((c) => c.verse !== m.verse).verse;
  const team = (id) => [id, ...POOL_ALL.filter((c) => c.verse === fv).slice(0, 4).map((c) => c.id)].map((x) => ({ id: x, level: 10, stars: 1 }));
  assert.ok(matchRating(team('founder'), 'founder') > matchRating(team(m.id), m.id));
});

// Баннеры и Mythic дня в лавке — test/banners.test.js

test('новый состав: сила, цены лавки и обмены пересчитываются один раз', async () => {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  await api.handle('me', { headers: { 'x-dev-user': '7' } }, {});
  await api.handle('shop', { headers: { 'x-dev-user': '7' } }, {});
  const u = loadUser(db, 7);
  // как будто сохранено при старом составе: сила 0, в лавке Mythic-карта по цене Common
  u.power = 0;
  const myth = POOL_ALL.find((c) => c.rarity === 'mythic');
  u.shop.slots[1] = { ...u.shop.slots[1], id: myth.id, rarity: 'common', count: 3, price: 150 };
  saveUser(db, u);
  const [g, w] = POOL_ALL.filter((c) => c.rarity === 'epic');
  db.prepare("INSERT INTO trades (from_id, to_id, give, want, rarity, status, created_at, updated_at) VALUES (7, 8, ?, ?, 'rare', 'pending', 0, 0)").run(g.id, w.id);
  setMeta(db, 'roster_sig', 'старый');

  const r = applyRosterChanges(db);
  assert.ok(r.users >= 1);
  assert.equal(r.trades, 1);
  const after = loadUser(db, 7);
  assert.ok(after.power > 0, 'сила пересчитана');
  assert.equal(after.shop.slots[1].rarity, 'mythic');
  assert.equal(after.shop.slots[1].count, 1);
  assert.equal(after.shop.slots[1].price, 8000, 'по цене осколка Mythic — RARITY.mythic.buy');
  assert.equal(db.prepare("SELECT status FROM trades").get().status, 'declined');
  assert.equal(applyRosterChanges(db), null, 'второй раз ничего не делает');
  assert.ok(CARD[myth.id]);
});

test('режим отображения: хранится у игрока, в ростере есть второй арт и версия', async () => {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const h = { headers: { 'x-dev-user': '9' } };
  const me = (await api.handle('me', h, {})).me;
  assert.equal(me.firstArt, true, 'по умолчанию 18+ арты отключены: галочка стоит, пока игрок сам её не снимет');
  assert.ok(me.rosterVer !== undefined);
  assert.equal((await api.handle('settings', h, { firstArt: false })).me.firstArt, false, 'снял галочку — второй арт виден');
  assert.equal((await api.handle('me', h, {})).me.firstArt, false, 'выбор игрока хранится');
  const r = await api.handle('settings', h, { firstArt: true });
  assert.equal(r.me.firstArt, true);
  assert.equal(r.me.admin, undefined, 'не админ — поля нет');
  const ro = api.roster();
  assert.equal(ro.ver, me.rosterVer);
  assert.ok(ro.cards.every((c) => 'art2' in c), 'у каждой карты есть поле второго арта');
});
