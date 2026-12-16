// Нагрузочная проверка 24.11.2026 (наплыв до 10 тыс. игроков): подбор соперника по индексу, игрок не переписывается без
// изменений, время захода — не чаще SEEN_EVERY, ростер собирается раз в ROSTER_TTL или после правки в админке.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser, setMeta } from '../server/db.js';
import { makeApi, SEEN_EVERY, ROSTER_TTL } from '../server/api.js';
import { nearestRows } from '../server/game/arena.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = (uid, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
  return { db, api, call };
}
const changes = (db) => db.prepare('SELECT total_changes() AS n').get().n;

test('подбор: восьмёрка ближайших по индексу — та же, что прежний ORDER BY ABS(mpow - ?) (расстояния совпадают)', () => {
  const db = openDb(':memory:');
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const ins = db.prepare(`INSERT INTO users (id, nick, created_at, last_seen, trophies, power, mpow, data) VALUES (?, NULL, 0, 0, ?, ?, ?, '{}')`);
  for (let i = 0; i < 3000; i++) {
    const mpow = rnd() < 0.05 ? 0 : 200 + Math.floor(rnd() * 4000); // и игроки без команды (mpow 0)
    ins.run(100000 + i, Math.floor(rnd() * 3000), mpow, mpow);
  }
  const old = db.prepare(`SELECT id, mpow FROM users WHERE id != ? AND mpow > 0
      AND trophies BETWEEN ? AND ? AND mpow BETWEEN ? AND ? ORDER BY ABS(mpow - ?) LIMIT 8`);
  for (let k = 0; k < 300; k++) {
    const u = { id: 100000 + Math.floor(rnd() * 3000), trophies: Math.floor(rnd() * 3000), lastOpp: null };
    const p = 200 + rnd() * 4000, lo = Math.floor(p * 0.75), hi = Math.ceil(p * 1.35);
    const ref = rnd() < 0.2 ? p * (rnd() < 0.5 ? 0.5 : 2) : p * (0.8 + rnd() * 0.4); // ориентир бывает и вне [lo, hi]
    const dt = rnd() < 0.5 ? 100 : 250;
    const want = old.all(u.id, u.trophies - dt, u.trophies + dt, lo, hi, ref).map((r) => Math.abs(r.mpow - ref));
    const got = nearestRows(db, u, ref, lo, hi, dt).map((r) => Math.abs(r.mpow - ref));
    assert.deepEqual(got, want, `случай ${k}: p ${p.toFixed(0)}, ref ${ref.toFixed(0)}, кубки ${u.trophies} ±${dt}`);
  }
  // прошлый соперник выпадает, как раньше (после восьмёрки)
  const u = { id: 1, trophies: 1500, lastOpp: null };
  const first = nearestRows(db, u, 2000, 1000, 3000, 250);
  assert.ok(first.length);
  assert.ok(!nearestRows(db, { ...u, lastOpp: first[0].id }, 2000, 1000, 3000, 250).some((r) => r.id === first[0].id));
});

test('игрок, в котором ничего не поменялось, в базу не пишется; поменялся — пишется', async () => {
  const { db, call } = setup();
  await call(901, 'me');
  const u = loadUser(db, 901);
  let n = changes(db);
  saveUser(db, u);
  assert.equal(changes(db), n, 'без изменений — без записи');
  u.iskry += 5;
  saveUser(db, u);
  assert.equal(changes(db), n + 1, 'изменился — записан');
  assert.equal(loadUser(db, 901).iskry, u.iskry);
  n = changes(db);
  saveUser(db, u);
  assert.equal(changes(db), n, 'повтор того же — без записи');
  // объект не из loadUser (новый, копия) — пишется всегда
  saveUser(db, { ...u });
  assert.equal(changes(db), n + 1);
});

test('время захода — не чаще SEEN_EVERY; опрос duel/inbox без изменений игрока не пишет', async (t) => {
  const { db, call } = setup();
  let now = Date.UTC(2026, 10, 24, 12);
  t.mock.method(Date, 'now', () => now);
  await call(902, 'me');
  await call(902, 'tutorial/skip');
  const seen0 = loadUser(db, 902).lastSeen;
  await call(902, 'duel/inbox'); // первый опрос дня может отметить своё (задания, вход дня)
  now += 4000;
  let n = changes(db);
  for (let i = 0; i < 5; i++) { await call(902, 'duel/inbox'); now += 4000; }
  assert.equal(changes(db), n, 'пять опросов подряд — ни одной записи');
  assert.equal(loadUser(db, 902).lastSeen, seen0, 'время захода не сдвинулось раньше срока');
  now = seen0 + SEEN_EVERY;
  await call(902, 'duel/inbox');
  assert.equal(loadUser(db, 902).lastSeen, now, 'через SEEN_EVERY — сдвинулось');
});

test('ростер: тот же объект, пока не прошла минута и не было правки в админке', async (t) => {
  const { db, api } = setup();
  let now = Date.UTC(2026, 10, 24, 12);
  t.mock.method(Date, 'now', () => now);
  const a = (await api.handle('roster', { headers: {} }, {})).data;
  const b = (await api.handle('roster', { headers: {} }, {})).data;
  assert.equal(a, b, 'второй запрос — из памяти');
  setMeta(db, 'roster_ver', '77');
  const c = (await api.handle('roster', { headers: {} }, {})).data;
  assert.notEqual(c, b, 'правка в админке (roster_ver) — собран заново');
  assert.equal(c.ver, '77');
  now += ROSTER_TTL;
  const d = (await api.handle('roster', { headers: {} }, {})).data;
  assert.notEqual(d, c, 'через ROSTER_TTL — собран заново');
  assert.deepEqual(JSON.parse(JSON.stringify(d)), JSON.parse(JSON.stringify(c)), 'а содержимое то же');
});
