// Сброс сезона сразу у всех (30.11.2026, хозяин игры: «сделай чтоб у всех был сброс даже псли не зашел в игру»): сервер сам
// проходит по всем игрокам в начале сезона (season.js rollAllSeasons, зовёт index.js) — кто не заходил, тоже сброшен.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser, getMeta } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { ISLANDS, LADDER, SEASON } from '../server/config.js';
import { ladderBot } from '../server/game/arena.js';
import { seasonId, seasonStartsAt, rollAllSeasons } from '../server/game/season.js';
import { islandIndex } from '../server/game/user.js';

const realNow = Date.now;
const AT = Date.parse('2026-12-01T00:00:00+03:00'), JAN = Date.parse('2027-01-01T00:00:00+03:00'), FEB = Date.parse('2027-02-01T00:00:00+03:00');
const setNow = (t) => { Date.now = () => t; };
const SKY = 6, OLYMP = 7, SAKURA = 3;
function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = async (uid, name, body = {}) => {
    try { return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body); } catch (e) { return { ok: false, error: e.message }; }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  return { db, call, edit };
}
const deckOf = (k) => (u) => {
  const [lo, hi] = [LADDER.steps[k][1], LADDER.steps[k + 1][1]];
  const bt = ladderBot(k, (lo + hi) / 2, 0, [lo, hi]);
  u.cards = Object.fromEntries(bt.team.map((t) => [t.id, { s: 0, u: 1, st: t.stars, lv: t.level }]));
  u.team = { ids: bt.team.map((t) => t.id), captain: bt.captain }; u.slots = null;
  u.tutorial = { step: 0, done: true, gift: true, rewarded: true };
};
const at = (t) => (u) => { u.trophies = t; u.stats.best = t; u.stats.island = islandIndex(t); u.stats.islandGot = u.stats.island; u.season.bestIsland = u.stats.island; };
const run = (db) => rollAllSeasons(db, { pause: 0, chunk: 2 });

test('в начале сезона сбрасываются все — и кто не заходил; итоги сезона каждый увидит при входе, второй раз не сбрасывается', async () => {
  const { db, call, edit } = setup();
  try {
    setNow(AT - 3600e3);
    for (const id of [1, 2, 3, 4, 5]) await call(id, 'me');
    edit(1, (u) => { deckOf(SKY)(u); at(4600)(u); });
    edit(2, (u) => { deckOf(SKY)(u); at(1500)(u); });
    edit(3, (u) => { deckOf(SAKURA)(u); at(4300)(u); });
    edit(4, (u) => { deckOf(SKY)(u); at(3900)(u); });
    edit(5, (u) => { deckOf(OLYMP)(u); at(5000)(u); });
    assert.equal((await run(db)).rolled, 0, 'сезон идёт — сбрасывать некого');
    assert.equal(loadUser(db, 1).trophies, 4600);

    setNow(AT);
    await call(5, 'me'); // этот зашёл сам раньше, чем до него дошла очередь
    const iskry5 = loadUser(db, 5).iskry;
    const r = await run(db);
    assert.equal(r.rolled, 4);
    assert.equal(r.failed, 0);
    assert.deepEqual([1, 2, 3, 4, 5].map((id) => loadUser(db, id).trophies), [3300, 1500, 1200, 3300, 4200], 'на остров по силе, вверх не поднимает');
    assert.equal(loadUser(db, 5).iskry, iskry5, 'у кого сброс уже был — второй награды нет');
    for (const id of [1, 2, 3, 4]) {
      const u = loadUser(db, id);
      assert.equal(u.season.id, seasonId(AT));
      assert.equal(u.season.auto, 1);
      assert.equal(u.seasonReport.season, seasonId(AT) - 1);
      assert.equal(u.stats.island, islandIndex(u.trophies));
      assert.ok(u.iskry >= SEASON.rewards[u.seasonReport.bestIsland].iskry, 'награда сезона уже у игрока');
    }
    const top = (await call(5, 'leaderboard', { kind: 'trophies' })).data.top.map((x) => [x.id, x.value]);
    assert.deepEqual(top.slice(0, 3), [[5, 4200], [1, 3300], [4, 3300]], 'в «Лидерах» — уже новые кубки');
    assert.equal(getMeta(db, `season:${seasonId(AT)}:rolled`), '4');
    assert.equal(await run(db), null, 'второй проход ничего не делает');

    // зашёл позже: итоги ждут, награды второй раз нет, кубки те же
    setNow(AT + 5 * 86400e3);
    const iskry1 = loadUser(db, 1).iskry;
    const m = (await call(1, 'me')).me;
    assert.equal(m.trophies, 3300);
    assert.equal(m.seasonReport.trophiesBefore, 4600);
    assert.equal(m.seasonReport.trophiesAfter, 3300);
    assert.equal(m.iskry, iskry1);
    assert.equal(loadUser(db, 1).season.auto, undefined);
  } finally { Date.now = realNow; }
});

test('топ и «#1 сезона» — по кубкам до сброса, хотя сбросил всех сервер', async () => {
  const { db, call, edit } = setup();
  try {
    setNow(AT - 3600e3);
    for (const id of [1, 2, 3]) await call(id, 'me');
    edit(1, (u) => { deckOf(SAKURA)(u); at(4900)(u); });
    edit(2, (u) => { deckOf(SKY)(u); at(4700)(u); });
    edit(3, (u) => { deckOf(OLYMP)(u); at(4600)(u); });
    setNow(AT + 500);
    await run(db);
    assert.deepEqual(JSON.parse(getMeta(db, `season:${seasonId(AT) - 1}:top`)), [1, 2, 3]);
    assert.equal(getMeta(db, `season:${seasonId(AT) - 1}:champ`), '1');
    assert.equal(loadUser(db, 1).seasonReport.place, 1);
    assert.ok(loadUser(db, 1).profile.titles.includes(`season-${seasonId(AT) - 1}-top10`));
    assert.equal((await call(1, 'me')).me.champ, true);
  } finally { Date.now = realNow; }
});

test('кто не заходил весь сезон: в конце — только сброс, без награды и места; прежние итоги ждут его', async () => {
  const { db, call, edit } = setup();
  try {
    setNow(AT - 3600e3);
    await call(1, 'me'); await call(2, 'me');
    edit(1, (u) => { deckOf(SKY)(u); at(4600)(u); });
    edit(2, (u) => { deckOf(SKY)(u); at(4000)(u); });
    setNow(AT); await run(db);
    setNow(AT + 86400e3); await call(2, 'me'); // второй в декабре играл, первый — нет
    const a = loadUser(db, 1), claims = a.claims.length;
    edit(1, (u) => { u.trophies += 25; }); // отбитые атаки
    setNow(JAN); const r = await run(db);
    assert.equal(r.rolled, 2);
    const b = loadUser(db, 1);
    assert.equal(b.season.id, seasonId(JAN));
    assert.equal(b.trophies, 3300, 'кубки снова на пороге острова по силе');
    assert.equal(b.iskry, a.iskry, 'за сезон, в котором не был, награды нет');
    assert.equal(b.claims.length, claims);
    assert.equal(b.seasonReport.season, seasonId(AT) - 1, 'итоги ноября так и ждут');
    assert.equal(loadUser(db, 2).seasonReport.season, seasonId(AT), 'у игравшего — итоги декабря');
    // вернулся в январе и доиграл его — февраль уже обычный
    setNow(JAN + 86400e3); await call(1, 'me');
    setNow(FEB); await run(db);
    assert.equal(loadUser(db, 1).seasonReport.season, seasonId(JAN));
    assert.ok(loadUser(db, 1).iskry > b.iskry);
  } finally { Date.now = realNow; }
});

test('испорченная запись одного игрока остальным не мешает', async () => {
  const { db, call, edit } = setup();
  try {
    setNow(AT - 3600e3);
    for (const id of [1, 2, 3]) await call(id, 'me');
    edit(1, (u) => { deckOf(SKY)(u); at(4600)(u); });
    edit(3, (u) => { deckOf(SKY)(u); at(4500)(u); });
    edit(2, (u) => { at(4550)(u); u.stats = null; });
    setNow(AT);
    const r = await run(db);
    assert.equal(r.rolled, 2);
    assert.equal(r.failed, 1);
    assert.equal(loadUser(db, 1).trophies, 3300);
    assert.equal(loadUser(db, 3).trophies, 3300);
  } finally { Date.now = realNow; }
});

test('index.js: проверка раз в секунду и при запуске, новое открывается до сброса', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../server/index.js', import.meta.url), 'utf8');
  assert.ok(src.includes('seasonTick();\nsetInterval(seasonTick, 1000).unref();'));
  const body = src.slice(src.indexOf('const seasonTick'));
  assert.ok(body.indexOf('openNew();') < body.indexOf('rollAllSeasons(db)'));
  assert.ok(src.indexOf('holdNew(') < src.indexOf('seasonTick();'), 'закрытие нового — до первой проверки');
  assert.equal(seasonStartsAt(seasonId(AT)), AT);
});
