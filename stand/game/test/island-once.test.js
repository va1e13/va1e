// Награда «за первое прибытие» на остров — один раз на аккаунт (25.11.2026, хозяин игры: «чтоб награды не выдавались по
// второму разу которые есть за острова»). До этого сброс сезона (кубки выше 2 000 — наполовину) опускал игрока на
// остров-два, и, поднимаясь обратно, он получал награды Оазиса, Небесного и Олимпа заново — Legendary и Mythic целиком
// каждый сезон. Первый сброс сезона — 30.11.2026. С 26.11.2026 сброс — на начало острова по силе колоды
// (test/season-reset.test.js): здесь игроку перед сбросом даётся колода слабее его острова.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { POOL_ALL } from '../server/cards.js';
import { ISLANDS, LADDER } from '../server/config.js';
import { loadBattle, storeBattle, ladderBot } from '../server/game/arena.js';
import { seasonId } from '../server/game/season.js';
import { resetPlayer } from '../server/game/reset.js';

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

// сильная команда, обучение пройдено; игрок стоит в пяти кубках от острова k, лучший остров сезона — предыдущий
function ready(u) {
  const ids = POOL_ALL.slice(0, 5).map((c) => c.id);
  for (const id of ids) u.cards[id] = { s: 0, u: 1, st: 10, lv: 100 };
  u.team = { ids, captain: ids[0] };
  u.tutorial = { step: 0, done: true, gift: true, rewarded: true };
}
const before = (k) => (u) => { u.trophies = ISLANDS[k].from - 5; u.stats.best = Math.max(u.stats.best || 0, u.trophies); };
// вся коллекция — пять карт с силой на экране посреди вилки острова k: по силе колоды игроку место на острове k
const deckOf = (k) => (u) => {
  const [lo, hi] = [LADDER.steps[k][1], LADDER.steps[k + 1][1]];
  const bt = ladderBot(k, (lo + hi) / 2, 0, [lo, hi]);
  u.cards = Object.fromEntries(bt.team.map((t) => [t.id, { s: 0, u: 1, st: t.stars, lv: t.level }]));
  u.team = { ids: bt.team.map((t) => t.id), captain: bt.captain };
  u.slots = null;
};

// победа на арене: у соперницы по 1 Харизмы, дальше автоход до итога
async function win(db, call, uid) {
  const s = await call(uid, 'battle/start');
  assert.ok(s.ok, s.error);
  const b = loadBattle(db, uid);
  for (const x of b.state.sides.B.units) x.hp = 1;
  storeBattle(db, b, Date.now());
  for (let k = 0; k < 40; k++) {
    const r = await call(uid, 'battle/act', { battleId: s.data.id, action: { type: 'auto', plain: true } });
    assert.ok(r.ok, r.error);
    if (r.data.result) { assert.equal(r.data.result.win, true, r.data.result.reason); return r.data.result; }
  }
  assert.fail('бой не кончился');
}
// прошлый сезон кончился: следующий запрос игрока сбрасывает кубки
const seasonOver = (u) => { u.season = { id: seasonId(Date.now()) - 1, bestIsland: u.stats.island, points: 0, premium: false, free: [], prem: [] }; };
const picks = (db, id, source) => loadUser(db, id).claims.filter((c) => c.source === source).length;

test('награда за остров: первый раз выдаётся, после сброса сезона — уже нет, новый остров — снова да', async () => {
  const { db, call, edit } = setup();
  const OASIS = 5, SKY = 6;
  await call(1, 'me');
  edit(1, (u) => { ready(u); u.stats.island = OASIS - 1; u.stats.islandGot = OASIS - 1; before(OASIS)(u); });
  assert.equal((await call(1, 'me')).me.islandGot, OASIS - 1);

  // первый приход на Оазис — Legendary на выбор
  const r1 = await win(db, call, 1);
  assert.equal(r1.newIsland.index, OASIS);
  assert.deepEqual(r1.newIsland.reward, ISLANDS[OASIS].firstReward);
  assert.equal(r1.newIsland.again, undefined);
  assert.equal(picks(db, 1, `island-${OASIS}`), 1);
  assert.equal((await call(1, 'me')).me.islandGot, OASIS);

  // сезон кончился: колода игрока тянет на Ледяной — 2 600 кубков → 1 800, его порог; что награда Оазиса получена — помнится
  edit(1, (u) => { u.trophies = 2600; deckOf(OASIS - 1)(u); seasonOver(u); });
  const m = (await call(1, 'me')).me;
  assert.equal(m.trophies, ISLANDS[OASIS - 1].from);
  assert.equal(m.island.index, OASIS - 1);
  assert.equal(m.stats.island, OASIS - 1, 'лучший остров сезона — заново');
  assert.equal(m.islandGot, OASIS, 'а награды получены до Оазиса');

  // снова дошёл до Оазиса — остров тот же, награды нет
  edit(1, before(OASIS));
  const r2 = await win(db, call, 1);
  assert.equal(r2.newIsland.index, OASIS);
  assert.equal(r2.newIsland.again, true);
  assert.equal(r2.newIsland.reward, null);
  assert.equal(picks(db, 1, `island-${OASIS}`), 1, 'второй Legendary не выдан');

  // Небесный — впервые: его награда выдаётся
  const iskry0 = loadUser(db, 1).iskry, t0 = loadUser(db, 1).tickets.verse;
  edit(1, before(SKY));
  const r3 = await win(db, call, 1);
  assert.equal(r3.newIsland.index, SKY);
  assert.deepEqual(r3.newIsland.reward, ISLANDS[SKY].firstReward);
  const u3 = loadUser(db, 1);
  assert.ok(u3.iskry - iskry0 >= ISLANDS[SKY].firstReward.iskry, 'искры за Небесный');
  assert.equal(u3.tickets.verse - t0, ISLANDS[SKY].firstReward.ticketsVerse);
  assert.equal(u3.stats.islandGot, SKY);
});

test('награда за остров: игрок, пришедший до правки (поля нет), после сброса сезона ничего не получает заново', async () => {
  const { db, call, edit } = setup();
  const SKY = 6, OLYMP = 7;
  await call(2, 'me');
  // стоял на Олимпе и все награды уже брал; записи islandGot у него нет — как у всех, кто играл до 25.11.2026
  // (колода — по силе Оазиса: сброс опустит с Олимпа на его порог)
  edit(2, (u) => { ready(u); deckOf(5)(u); u.trophies = 4300; u.stats.best = 4300; u.stats.island = OLYMP; delete u.stats.islandGot; seasonOver(u); });
  const m = (await call(2, 'me')).me;
  assert.equal(m.trophies, ISLANDS[5].from);
  assert.equal(m.island.index, 5, 'после сброса — Оазис');
  assert.equal(m.islandGot, OLYMP, 'до сброса лучший остров сезона — это и есть полученные награды');

  const iskry0 = loadUser(db, 2).iskry;
  edit(2, before(SKY));
  const r1 = await win(db, call, 2);
  assert.equal(r1.newIsland.again, true);
  assert.ok(loadUser(db, 2).iskry - iskry0 < ISLANDS[SKY].firstReward.iskry, '5 000 искр за Небесный второй раз не выданы');

  edit(2, before(OLYMP));
  const r2 = await win(db, call, 2);
  assert.equal(r2.newIsland.index, OLYMP);
  assert.equal(r2.newIsland.again, true);
  assert.equal(r2.newIsland.reward, null);
  assert.equal(picks(db, 2, `island-${OLYMP}`), 0, 'Mythic за Олимп второй раз не выдан');
});

// 30.11.2026: порог острова перешла отбитая атака (+5 кубков без своего боя), и на этом кончился сезон. Сброс записывал остров
// «лучшим в сезоне», и награда за прибытие пропадала — числилась полученной
test('награда за остров: порог перешла отбитая атака, сезон кончился — награду выдаёт первая победа, а не съедает сброс', async () => {
  const { db, call, edit } = setup();
  const SAKURA = 3, SKY = 6;
  await call(4, 'me');
  edit(4, (u) => {
    ready(u); deckOf(SKY)(u); // колода сильнее острова — сброс кубков не трогает
    u.trophies = ISLANDS[SAKURA].from + 3; u.stats.best = ISLANDS[SAKURA].from - 2;
    u.stats.island = SAKURA - 1; u.stats.islandGot = SAKURA - 1; seasonOver(u);
  });
  let m = (await call(4, 'me')).me;
  assert.equal(m.trophies, ISLANDS[SAKURA].from + 3, 'кубки прежние');
  assert.equal(m.stats.island, SAKURA, 'пол сезона — Сакура');
  assert.equal(m.islandGot, SAKURA - 1, 'награда Сакуры ещё не получена');
  assert.equal(picks(db, 4, `island-${SAKURA}`), 0);

  // сдался — прибытия нет, кубки не ниже порога, награда всё ещё ждёт
  const s = await call(4, 'battle/start');
  const lost = (await call(4, 'battle/act', { battleId: s.data.id, action: { type: 'surrender' } })).data.result;
  assert.equal(lost.win, false);
  assert.equal(lost.newIsland, null);
  assert.equal(lost.trophies, ISLANDS[SAKURA].from, 'ниже порога острова в сезоне не падает');
  assert.equal((await call(4, 'me')).me.islandGot, SAKURA - 1);

  // победил — обычное прибытие с наградой, один раз
  const r1 = await win(db, call, 4);
  assert.equal(r1.newIsland.index, SAKURA);
  assert.equal(r1.newIsland.again, undefined);
  assert.deepEqual(r1.newIsland.reward, ISLANDS[SAKURA].firstReward);
  assert.equal(picks(db, 4, `island-${SAKURA}`), 1);
  m = (await call(4, 'me')).me;
  assert.equal(m.islandGot, SAKURA);
  assert.equal(loadUser(db, 4).stats.islandDue, undefined);
  const r2 = await win(db, call, 4);
  assert.equal(r2.newIsland, null, 'вторая победа — уже просто победа');
  assert.equal(picks(db, 4, `island-${SAKURA}`), 1);
});

test('награда за остров: ждёт и через весь сезон без побед; у обычного игрока отметки ожидания нет', async () => {
  const { db, call, edit } = setup();
  const NEON = 2, SKY = 6;
  await call(5, 'me');
  edit(5, (u) => { ready(u); deckOf(SKY)(u); u.trophies = ISLANDS[NEON].from + 4; u.stats.island = NEON - 1; u.stats.islandGot = NEON - 1; seasonOver(u); });
  await call(5, 'me');
  assert.equal(loadUser(db, 5).stats.islandDue, NEON - 1);
  edit(5, seasonOver); // ни одной победы — и снова конец сезона
  assert.equal((await call(5, 'me')).me.islandGot, NEON - 1);
  assert.equal(loadUser(db, 5).stats.islandDue, NEON - 1);
  const r = await win(db, call, 5);
  assert.deepEqual(r.newIsland.reward, ISLANDS[NEON].firstReward);

  await call(6, 'me');
  edit(6, (u) => { ready(u); deckOf(SKY)(u); u.trophies = ISLANDS[NEON].from + 4; u.stats.island = NEON; u.stats.islandGot = NEON; seasonOver(u); });
  await call(6, 'me');
  assert.equal(loadUser(db, 6).stats.islandDue, undefined);
  assert.equal((await win(db, call, 6)).newIsland, null);
});

test('награда за остров: после полного сброса аккаунта острова награждают заново — это новый путь', async () => {
  const { db, call, edit } = setup();
  await call(3, 'me');
  edit(3, (u) => { ready(u); u.stats.island = 3; u.stats.islandGot = 5; u.trophies = 1300; });
  resetPlayer(db, 3, 'test_reset_backup', Date.now(), {});
  const u = loadUser(db, 3);
  assert.equal(u.stats.island, 0);
  assert.equal(u.stats.islandGot, 0);
  assert.equal((await call(3, 'me')).me.islandGot, 0);
});
