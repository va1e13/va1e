// Второй разбор «Перековки» (17.11.2026, хозяин игры: «Все пункты»): ×N одним запросом, «не трогать» тянку,
// в 5 → 1 ещё не открытые выпадают вдвое чаще (FORGE.newWeight).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { CARD, POOL_ALL } from '../server/cards.js';
import { FORGE } from '../server/config.js';
import { forgeUpgrade } from '../server/game/forge.js';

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
const locked = (s) => ({ s, u: 0, st: 0, lv: 0, tr: 0 });

test('перековка ×N: одним запросом, встали на лимите дня — сделанное остаётся и причина в ответе', async () => {
  const { call, edit, db } = setup();
  await call(50, 'me');
  const [a, b, target] = ofRarity('common', 3);
  edit(50, (u) => { u.iskry = 100000; u.cards[a] = locked(30); u.cards[b] = locked(30); });
  const r = await call(50, 'forge/convert', { id: target, n: 5 });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.done, 5);
  assert.equal(r.data.asked, 5);
  assert.equal(r.data.stop, null);
  assert.equal(r.data.fee, 5 * FORGE.fee.common);
  assert.equal(r.data.used.reduce((n, x) => n + x.n, 0), 5 * FORGE.convertIn);
  let u = loadUser(db, 50);
  assert.equal(u.iskry, 100000 - 5 * FORGE.fee.common);
  assert.equal(u.forgeLog.length, 5);
  // в лимите дня осталось 5 — просим 20: сделано 5, причина — лимит
  const more = await call(50, 'forge/convert', { id: target, n: 20 });
  assert.ok(more.ok, more.error);
  assert.equal(more.data.done, FORGE.perDay.common - 5);
  assert.match(more.data.stop, /в день/);
  u = loadUser(db, 50);
  assert.equal(u.forgeLog.length, FORGE.perDay.common);
  // лимит кончился совсем — первая же не проходит: отказ, как у одной перековки
  const none = await call(50, 'forge/convert', { id: target, n: 3 });
  assert.equal(none.ok, false);
  // 5 → 1 той же редкости — тот же дневной лимит (он один на редкость)
  const up = await call(50, 'forge/upgrade', { rarity: 'common', verse: 'onepiece', n: 2 });
  assert.equal(up.ok, false);
});

test('перековка ×N: число из запроса — чужое; без n ответ прежний (старый клиент)', async () => {
  const { call, edit } = setup();
  await call(51, 'me');
  const [a, b, target] = ofRarity('common', 3);
  edit(51, (u) => { u.iskry = 100000; u.cards[a] = locked(50); u.cards[b] = locked(50); });
  for (const n of ['abc', -3, 0, null, [], {}]) {
    const r = await call(51, 'forge/convert', { id: target, n });
    assert.ok(r.ok, r.error);
    assert.equal(r.data.done, 1, `n = ${JSON.stringify(n)} — одна перековка`);
  }
  edit(51, (u) => { u.forgeLog = []; });
  const big = await call(51, 'forge/convert', { id: target, n: 1e9 });
  assert.equal(big.data.asked, FORGE.maxTimes);
  assert.equal(big.data.done, FORGE.perDay.common);
  edit(51, (u) => { u.forgeLog = []; });
  const old = await call(51, 'forge/convert', { id: target });
  assert.ok(old.ok, old.error);
  assert.equal(old.data.done, undefined, 'без n — прежний ответ одной перековки');
  assert.equal(old.data.target, target);
});

test('перековка ×N в 5 → 1: кто выпал и кто открылся; искры кончились посередине', async () => {
  const { call, edit, db } = setup();
  await call(52, 'me');
  const cs = ofRarity('common', 4);
  edit(52, (u) => { u.iskry = 3 * FORGE.fee.common + 5; for (const id of cs) u.cards[id] = locked(10); });
  const r = await call(52, 'forge/upgrade', { rarity: 'common', verse: 'naruto', n: 5 });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.done, 3, 'на четвёртую искр не хватило');
  assert.match(r.data.stop, /стоит/);
  assert.equal(r.data.got.length, 3);
  for (const id of r.data.got) { assert.equal(CARD[id].rarity, 'rare'); assert.equal(CARD[id].verse, 'naruto'); }
  const u = loadUser(db, 52);
  assert.equal(u.iskry, 5);
  for (const id of r.data.opened) assert.equal(u.cards[id].u, 1);
});

test('«не трогать»: осколки отмеченной тянки перековка не берёт; список проверяется', async () => {
  const { call, edit, db } = setup();
  await call(53, 'me');
  const [a, b, target] = ofRarity('rare', 3);
  edit(53, (u) => { u.iskry = 100000; u.cards[a] = locked(1); u.cards[b] = { s: 6, u: 1, st: 1, lv: 1, tr: 0 }; });
  const k = await call(53, 'forge/keep', { id: b, on: true });
  assert.ok(k.ok, k.error);
  assert.deepEqual(k.data.keep, [b]);
  // осколков без неё — один, а нужно два: отказ, её 6 осколков целы
  const r = await call(53, 'forge/convert', { id: target });
  assert.equal(r.ok, false);
  const dry = await call(53, 'forge/convert', { id: target, dry: true });
  assert.equal(dry.data.plan, null);
  assert.equal(loadUser(db, 53).cards[b].s, 6);
  // сняли отметку — берёт
  await call(53, 'forge/keep', { id: b, on: false });
  const ok = await call(53, 'forge/convert', { id: target });
  assert.ok(ok.ok, ok.error);
  assert.ok(loadUser(db, 53).cards[b].s < 6);
  // чужое в запросе
  for (const id of [['x'], '__proto__', 'нет-такой', 5, null]) {
    const bad = await call(53, 'forge/keep', { id, on: true });
    assert.equal(bad.ok, false, `id = ${JSON.stringify(id)}`);
  }
  // не больше keepMax
  const many = POOL_ALL.slice(0, FORGE.keepMax).map((c) => c.id);
  edit(53, (u) => { u.forgeKeep = many; });
  const over = await call(53, 'forge/keep', { id: POOL_ALL[FORGE.keepMax].id, on: true });
  assert.equal(over.ok, false);
  const again = await call(53, 'forge/keep', { id: many[0], on: true });
  assert.ok(again.ok, 'уже отмеченную отметить ещё раз можно');
});

test('5 → 1: ещё не открытые выпадают вдвое чаще (FORGE.newWeight)', () => {
  const verse = 'onepiece';
  const pool = POOL_ALL.filter((c) => c.verse === verse && c.rarity === 'rare');
  assert.equal(pool.length, 3);
  const owned = pool[0].id;
  const src = ofRarity('common', 1)[0];
  const got = {};
  const N = 3000;
  for (let k = 0; k < N; k++) {
    const u = { iskry: 1e9, stats: { island: 5 }, forgeLog: [], cards: { [owned]: { s: 0, u: 1, st: 1, lv: 1, tr: 0 }, [src]: locked(5) } };
    const r = forgeUpgrade(u, 'common', verse, Date.now());
    got[r.got] = (got[r.got] || 0) + 1;
  }
  const share = (got[owned] || 0) / N;
  const want = 1 / (1 + 2 * FORGE.newWeight);
  assert.ok(Math.abs(share - want) < 0.04, `открытая выпадает в ${(share * 100).toFixed(1)}% (ждём ${(want * 100).toFixed(1)}%)`);
});
