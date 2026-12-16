// Лишние осколки — продажа разом (19.11.2026, разбор панели «Лишние осколки», хозяин игры: «Все пункты»): одним запросом
// card/sell-spare, всё или ничего; у каждой тянки уходят только лишние (сверх нужного на звёзды); «Не трогать» из
// Перековки не продаётся; чужое в теле запроса — отказ без изменений.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { POOL_ALL } from '../server/cards.js';
import { RARITY, redShardsLeft } from '../server/config.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = async (uid, name, body = {}) => {
    const req = { headers: { 'x-dev-user': String(uid) } };
    try { return await api.handle(name, req, body); } catch (e) { return { ok: false, error: e.message }; }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  return { db, call, edit };
}
const ofRarity = (r, n) => POOL_ALL.filter((c) => c.rarity === r).slice(0, n).map((c) => c.id);
// открытая тянка на 5 звёздах: s — всего осколков; лишние — сверх нужного на красно-чёрные звёзды
const five = (r, s) => ({ s, u: 1, st: 5, lv: 50, tr: 0 });
const spareOf = (r, s) => Math.max(0, s - redShardsLeft(r, 5));

test('лишние осколки: продаются разом, у каждой — только лишние, искры по цене редкости', async () => {
  const { call, edit, db } = setup();
  await call(60, 'me');
  const [a, b] = ofRarity('common', 2), [c] = ofRarity('rare', 1);
  const need = (r) => redShardsLeft(r, 5);
  edit(60, (u) => { u.iskry = 0; u.cards[a] = five('common', need('common') + 40); u.cards[b] = five('common', need('common') + 7); u.cards[c] = five('rare', need('rare') + 3); });
  const r = await call(60, 'card/sell-spare', { ids: [a, b, c] });
  assert.ok(r.ok, r.error);
  const want = (40 + 7) * RARITY.common.sell + 3 * RARITY.rare.sell;
  assert.equal(r.data.iskry, want);
  assert.deepEqual(r.data.sold.map((x) => [x.id, x.n]), [[a, 40], [b, 7], [c, 3]]);
  const u = loadUser(db, 60);
  assert.equal(u.iskry, want);
  assert.equal(u.cards[a].s, need('common')); // на звёзды осталось сколько нужно
  assert.equal(u.cards[c].s, need('rare'));
  // в профиле — лишних больше нет
  const me = await call(60, 'me');
  assert.equal(me.me.cards[a].spare, 0);
});

test('лишние осколки: всё или ничего — одна тянка без лишних отменяет всю продажу', async () => {
  const { call, edit, db } = setup();
  await call(61, 'me');
  const [a, b] = ofRarity('common', 2);
  edit(61, (u) => { u.iskry = 0; u.cards[a] = five('common', redShardsLeft('common', 5) + 20); u.cards[b] = five('common', redShardsLeft('common', 5)); });
  const r = await call(61, 'card/sell-spare', { ids: [a, b] });
  assert.equal(r.ok, false);
  assert.match(r.error, /Лишних осколков у неё нет/);
  const u = loadUser(db, 61);
  assert.equal(u.iskry, 0);
  assert.equal(u.cards[a].s, redShardsLeft('common', 5) + 20); // первая тоже не продалась
});

test('лишние осколки: «Не трогать» из Перековки не продаётся, отметка видна в профиле', async () => {
  const { call, edit, db } = setup();
  await call(62, 'me');
  const [a] = ofRarity('epic', 1);
  edit(62, (u) => { u.iskry = 0; u.cards[a] = five('epic', redShardsLeft('epic', 5) + 5); });
  const k = await call(62, 'forge/keep', { id: a, on: true });
  assert.ok(k.ok, k.error);
  assert.deepEqual(k.me.forgeKeep, [a]);
  const r = await call(62, 'card/sell-spare', { ids: [a] });
  assert.equal(r.ok, false);
  assert.match(r.error, /Не трогать/);
  assert.equal(loadUser(db, 62).iskry, 0);
});

test('лишние осколки: чужое в теле запроса — отказ без изменений', async () => {
  const { call, edit, db } = setup();
  await call(63, 'me');
  const [a] = ofRarity('common', 1);
  edit(63, (u) => { u.iskry = 0; u.cards[a] = five('common', redShardsLeft('common', 5) + 10); });
  for (const ids of [undefined, [], a, [a, a], [[a]], ['__proto__'], ['нет-такой'], [1], Array(401).fill(a)]) {
    const r = await call(63, 'card/sell-spare', { ids });
    assert.equal(r.ok, false, JSON.stringify(ids)?.slice(0, 40));
  }
  const u = loadUser(db, 63);
  assert.equal(u.iskry, 0);
  assert.equal(spareOf('common', u.cards[a].s), 10);
});
