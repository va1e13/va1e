// Разовый шаг 01.12.2026: кубки названного игрока (хозяин игры: «дай killm в боте 3300 кубков у нее ща 4200»; reset.js setCupsNamed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser, getMeta } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { ISLANDS, LADDER } from '../server/config.js';
import { loadBattle, storeBattle, ladderBot } from '../server/game/arena.js';
import { seasonId } from '../server/game/season.js';
import { setCupsNamed, CUPS_20261201 } from '../server/game/reset.js';

const SKY = 6, OLYMP = 7, ONE = [{ id: 1, cups: 3300 }];
async function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = async (uid, name, body = {}) => {
    try { return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body); } catch (e) { return { ok: false, error: e.message }; }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  await call(1, 'me');
  // сезон только что сбросился: колода по силе Олимпа, было 4 600 — стало 4 200
  edit(1, (u) => {
    const [lo, hi] = [LADDER.steps[OLYMP][1], LADDER.steps[OLYMP + 1][1]];
    const bt = ladderBot(OLYMP, (lo + hi) / 2, 0, [lo, hi]);
    u.cards = Object.fromEntries(bt.team.map((t) => [t.id, { s: 0, u: 1, st: t.stars, lv: t.level }]));
    u.team = { ids: bt.team.map((t) => t.id), captain: bt.captain }; u.slots = null;
    u.tutorial = { step: 0, done: true, gift: true, rewarded: true };
    u.trophies = 4600; u.stats.best = 4600; u.stats.island = OLYMP; u.stats.islandGot = OLYMP; u.stats.battles = 30;
    u.season = { id: seasonId(Date.now()) - 1, bestIsland: OLYMP, points: 0, premium: false, free: [], prem: [] };
  });
  await call(1, 'me');
  return { db, call, edit };
}
async function fight(db, call, hp) { // hp: 'B' — соперница почти без Харизмы (победа), 'A' — сдаёмся
  const s = await call(1, 'battle/start');
  assert.ok(s.ok, s.error);
  if (hp === 'A') return (await call(1, 'battle/act', { battleId: s.data.id, action: { type: 'surrender' } })).data.result;
  const b = loadBattle(db, 1);
  for (const x of b.state.sides.B.units) x.hp = 1;
  storeBattle(db, b, Date.now());
  for (let k = 0; k < 60; k++) { const r = await call(1, 'battle/act', { battleId: s.data.id, action: { type: 'auto', plain: true } }); if (r.data.result) return r.data.result; }
  assert.fail('бой не кончился');
}

test('кубки поставлены: остров и пол сезона — по новым, полученное не теряется, следующий бой назад не возвращает', async () => {
  const { db, call } = await setup();
  assert.equal((await call(1, 'me')).me.trophies, 4200);
  const r = setCupsNamed(db, ONE);
  assert.deepEqual(r.map((x) => [x.set, x.was, x.cups]), [[true, 4200, 3300]]);
  const m = (await call(1, 'me')).me;
  assert.equal(m.trophies, 3300);
  assert.equal(m.island.index, SKY);
  assert.equal(m.stats.island, SKY);
  assert.equal(m.islandGot, OLYMP, 'награды до Олимпа — полученные');
  assert.equal(m.stats.best, 4600, 'лучшие кубки за всё время прежние');
  assert.equal(m.road.best, 4600);
  assert.equal(m.seasonReport.trophiesAfter, 3300, 'итоги сезона показывают то же');
  assert.equal(m.seasonReport.start.island, SKY);
  assert.equal(loadUser(db, 1).season.bestIsland, SKY);
  const lost = await fight(db, call, 'A');
  assert.equal(lost.trophies, ISLANDS[SKY].from, 'проиграл — ниже порога Небесного не падает и на 4 200 не прыгает');
  const won = await fight(db, call, 'B');
  assert.ok(won.win && won.trophies > 3300 && won.trophies < 3400, `победа — обычная прибавка (${won.trophies})`);
});

test('один раз; меньше или столько же — не трогает; игрока нет — только метка', async () => {
  const { db, call, edit } = await setup();
  setCupsNamed(db, ONE);
  edit(1, (u) => { u.trophies = 3900; });
  assert.deepEqual(setCupsNamed(db, ONE), [], 'второй запуск ничего не делает');
  assert.equal(loadUser(db, 1).trophies, 3900);
  assert.equal(JSON.parse(getMeta(db, 'cups_set_1_20261201')).was.trophies, 4200, 'что было — в метке');
  await call(2, 'me');
  assert.equal(setCupsNamed(db, [{ id: 2, cups: 3300 }])[0].set, false, 'кубков меньше — не поднимает');
  assert.equal(loadUser(db, 2).trophies, 0);
  assert.deepEqual(setCupsNamed(db, [{ id: 777, cups: 3300 }]).map((x) => [x.found, x.set]), [[false, false]]);
  assert.deepEqual(CUPS_20261201, [{ id: 5079147458, cups: 3300 }]);
});

test('index.js: шаг — только на боевом сервере, тестовый бот (DEV) не трогается', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../server/index.js', import.meta.url), 'utf8');
  const i = src.indexOf('tx(db, () => setCupsNamed(db))');
  assert.ok(i > 0);
  assert.ok(src.slice(0, i).lastIndexOf("if ((env.BOT_TOKEN && env.DEV !== '1') || env.DATA_STEPS === '1') {") > i - 400);
});
