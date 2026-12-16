// Путь наград (26.11.2026, хозяин игры прислал запись «Пути трофеев» из Clash Royale: «разбери и сделай нам такой же путь с
// наградами чтоб челы могли поднимать кубки и забирать»): между островами — плитки с наградами, каждую забирают один раз
// на аккаунт, когда лучшие кубки за всё время дошли до неё. Числа — ROAD в config.js, правила — server/game/road.js.
import { test } from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { POOL_ALL } from '../server/cards.js';
import { ISLANDS, ROAD, RARITY, GACHA, SHOP } from '../server/config.js';
import { loadBattle, storeBattle } from '../server/game/arena.js';
import { seasonId } from '../server/game/season.js';
import { resetPlayer } from '../server/game/reset.js';
import { ROAD_TILES, roadTiles, roadView, roadNewly } from '../server/game/road.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = async (uid, name, body = {}) => {
    const req = { headers: { 'x-dev-user': String(uid) } };
    try { return await api.handle(name, req, body); } catch (e) { return { ok: false, error: e.message }; }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  return { db, api, call, edit };
}
// игрок дошёл до t кубков (и стоит на них)
const at = (t) => (u) => { u.trophies = t; u.stats.best = Math.max(u.stats.best || 0, t); };
function ready(u) {
  const ids = POOL_ALL.slice(0, 5).map((c) => c.id);
  for (const id of ids) u.cards[id] = { s: 0, u: 1, st: 10, lv: 100 };
  u.team = { ids, captain: ids[0] };
  u.tutorial = { step: 0, done: true, gift: true, rewarded: true };
}
async function fight(db, call, uid, win = true) {
  const s = await call(uid, 'battle/start');
  assert.ok(s.ok, s.error);
  const b = loadBattle(db, uid);
  for (const x of b.state.sides[win ? 'B' : 'A'].units) x.hp = 1;
  if (!win) for (const x of b.state.sides.B.units) x.hp = 9e6;
  storeBattle(db, b, Date.now());
  for (let k = 0; k < 60; k++) {
    const r = await call(uid, 'battle/act', { battleId: s.data.id, action: { type: 'auto', plain: true } });
    assert.ok(r.ok, r.error);
    if (r.data.result) { assert.equal(r.data.result.win, win, r.data.result.reason); return r.data.result; }
  }
  assert.fail('бой не кончился');
}
// цена награды по ценам лавки: крутка, эссенция недели, осколок редкости
const worth = (r) => (r.iskry || 0) + ((r.ticketsStd || 0) + (r.ticketsVerse || 0)) * GACHA.cost1
  + (r.essence || 0) * (SHOP.weeklyEssence.price / SHOP.weeklyEssence.n) + (r.pick ? RARITY[r.pick.rarity].buy * (r.pick.count || 1) : 0);

test('путь наград: плитки стоят между островами по порядку, их столько, сколько шагов до следующего острова', () => {
  assert.equal(ROAD.length, ISLANDS.length, 'строка пути — на каждый остров (остров добавили — добавь его плитки в ROAD)');
  ISLANDS.forEach((isl, i) => {
    const next = ISLANDS[i + 1], r = ROAD[i];
    assert.ok(Number.isInteger(r.step) && r.step > 0, `${isl.name}: шаг плиток — целое число`);
    if (!next) { assert.equal(r.tiles.length, 0, `${isl.name}: выше последнего острова плиток нет`); return; }
    const steps = (next.from - isl.from) / r.step;
    assert.ok(Number.isInteger(steps), `${isl.name}: шаг ${r.step} делит остров на целое число шагов`);
    assert.equal(r.tiles.length, steps - 1, `${isl.name}: плиток ${r.tiles.length}, шагов до «${next.name}» — ${steps - 1}`);
  });
  const froms = new Set(ISLANDS.map((x) => x.from));
  let prev = 0;
  for (const t of ROAD_TILES) {
    assert.ok(t.at > prev, `плитка ${t.at} — выше прежней (${prev})`);
    assert.ok(!froms.has(t.at), `на пороге острова (${t.at}) плитки нет: там награда за прибытие`);
    assert.ok(t.at > ISLANDS[t.isl].from && t.at < ISLANDS[t.isl + 1].from, `плитка ${t.at} стоит на своём острове`);
    prev = t.at;
    // награда — только то, что умеет grant и показывает экран: искры, крутки, эссенция, осколки тянки на выбор
    const keys = Object.keys(t.reward);
    assert.ok(keys.length === 1 && ['iskry', 'ticketsStd', 'ticketsVerse', 'essence', 'pick'].includes(keys[0]), `плитка ${t.at}: одна награда известного вида (${keys})`);
    if (t.reward.pick) assert.ok(RARITY[t.reward.pick.rarity] && !t.reward.pick.full && Number.isInteger(t.reward.pick.count) && t.reward.pick.count >= 1, `плитка ${t.at}: осколки на выбор`);
    else assert.ok(Number.isInteger(t.reward[keys[0]]) && t.reward[keys[0]] > 0, `плитка ${t.at}: целое число больше нуля`);
  }
  assert.deepEqual(roadTiles().map((t) => t.at), ROAD_TILES.map((t) => t.at));
});

test('путь наград: награды растут с островами, весь путь — как записано в настройках', () => {
  const by = ISLANDS.map((_, i) => ROAD_TILES.filter((t) => t.isl === i).reduce((s, t) => s + worth(t.reward), 0));
  for (let i = 1; i < ISLANDS.length - 1; i++) assert.ok(by[i] > by[i - 1], `плитки «${ISLANDS[i].name}» (${by[i]}) ценнее плиток «${ISLANDS[i - 1].name}» (${by[i - 1]})`);
  // числа из комментария к ROAD (config.js) — поменял награды, поправь и там, и здесь; с 04.12.2026 осколок Mythic по цене
  // Лавки — 8 000 (было 5 000: 227 650 и 49 050), плитки те же
  assert.equal(ROAD_TILES.length, 91);
  assert.equal(by.reduce((a, b) => a + b, 0), 260650);
  assert.equal(ROAD_TILES.filter((t) => t.isl < 8).length, 47);
  assert.equal(by.slice(0, 8).reduce((a, b) => a + b, 0), 52050);
  // эссенция — не раньше Олимпа: до него Преображение не начинается
  assert.ok(ROAD_TILES.filter((t) => t.reward.essence).every((t) => t.isl >= 7));
});

test('путь наград: забрать можно только открытую плитку и только один раз', async () => {
  const { db, call, edit } = setup();
  const m0 = (await call(1, 'me')).me;
  assert.deepEqual(m0.road, { best: 0, got: [], ready: 0 });
  assert.equal((await call(1, 'road/claim', { at: 50 })).error, 'Эта награда пути ещё не открыта');

  edit(1, at(120));
  assert.deepEqual((await call(1, 'me')).me.road, { best: 120, got: [], ready: 2 });
  const u0 = loadUser(db, 1);
  const r1 = await call(1, 'road/claim', { at: 50 });
  assert.ok(r1.ok, r1.error);
  assert.deepEqual(r1.data, { at: 50, iskry: 100 });
  assert.equal(loadUser(db, 1).iskry, u0.iskry + 100);
  assert.deepEqual(r1.me.road, { best: 120, got: [50], ready: 1 });
  assert.equal((await call(1, 'road/claim', { at: 50 })).error, 'Эта награда пути уже получена');
  assert.equal(loadUser(db, 1).iskry, u0.iskry + 100, 'второй раз искры не выданы');

  const r2 = await call(1, 'road/claim', { at: 100 });
  assert.deepEqual(r2.data, { at: 100, ticketsStd: 1 });
  assert.equal(loadUser(db, 1).tickets.std, u0.tickets.std + 1);
  assert.equal((await call(1, 'road/claim', { at: 150 })).error, 'Эта награда пути ещё не открыта');
  assert.deepEqual((await call(1, 'me')).me.road, { best: 120, got: [50, 100], ready: 0 });
});

test('путь наград: чужие данные в запросе — отказ, а не награда', async () => {
  const { db, call, edit } = setup();
  await call(1, 'me');
  edit(1, at(2000));
  const before = loadUser(db, 1);
  for (const bad of [60, 0, -50, 300, 50.5, '50', [50], { at: 50 }, null, undefined, true, NaN, Infinity, 1e9])
    assert.equal((await call(1, 'road/claim', { at: bad })).error, 'Такой награды на пути нет', `at = ${JSON.stringify(bad)}`);
  // «всё» — только настоящим true: строка и единица — запрос одной плитки без номера
  for (const all of ['true', 1, {}, [true]]) assert.equal((await call(1, 'road/claim', { all })).error, 'Такой награды на пути нет', `all = ${JSON.stringify(all)}`);
  const after = loadUser(db, 1);
  assert.equal(after.iskry, before.iskry);
  assert.deepEqual(after.tickets, before.tickets);
  assert.equal(after.road, undefined, 'ничего не забрано');
});

test('путь наград: «забрать всё» выдаёт все открытые плитки разом и по одной награде каждой', async () => {
  const { db, call, edit } = setup();
  await call(1, 'me');
  edit(1, at(1000));
  const open = ROAD_TILES.filter((t) => t.at <= 1000);
  assert.equal(open.length, 11); // 5 на Острове новичков, 3 на Пляжном, 3 на Неоновом (800, 900, 1 000)
  const one = await call(1, 'road/claim', { at: 500 }); // одну — отдельно: в «всё» она второй раз не войдёт
  assert.deepEqual(one.data, { at: 500, ticketsStd: 2 });
  const u0 = loadUser(db, 1);
  const r = await call(1, 'road/claim', { all: true });
  assert.ok(r.ok, r.error);
  const rest = open.filter((t) => t.at !== 500);
  const sum = (k) => rest.reduce((s, t) => s + (t.reward[k] || 0), 0);
  assert.equal(r.data.count, rest.length);
  assert.deepEqual(r.data.ats, rest.map((t) => t.at));
  assert.equal(r.data.iskry, sum('iskry'));
  assert.equal(r.data.ticketsStd, sum('ticketsStd'));
  assert.equal(r.data.ticketsVerse, sum('ticketsVerse'));
  assert.equal(r.data.picks.length, 1, 'на 1 000 кубков — осколок Epic на выбор');
  const u1 = loadUser(db, 1);
  assert.equal(u1.iskry, u0.iskry + sum('iskry'));
  assert.equal(u1.tickets.std, u0.tickets.std + sum('ticketsStd'));
  assert.equal(u1.tickets.verse, u0.tickets.verse + sum('ticketsVerse'));
  const claim = u1.claims.find((c) => c.source === 'road-1000');
  assert.ok(claim && claim.rarity === 'epic' && claim.count === 1 && !claim.full, 'награда на выбор лежит у игрока');
  assert.deepEqual(r.me.road, { best: 1000, got: open.map((t) => t.at), ready: 0 });
  assert.equal(r.me.claims.length, 1);
  assert.equal((await call(1, 'road/claim', { all: true })).error, 'На пути пока нечего забрать');
  assert.equal(loadUser(db, 1).iskry, u1.iskry);
});

test('путь наград: сброс сезона ничего не возвращает и не отнимает', async () => {
  const { db, call, edit } = setup();
  await call(1, 'me');
  edit(1, at(3000));
  const first = await call(1, 'road/claim', { all: true });
  assert.ok(first.ok, first.error);
  const got = first.me.road.got;
  assert.equal(got.length, ROAD_TILES.filter((t) => t.at <= 3000).length);
  // дошёл до 3 150, плитку 3 100 не забрал; сезон кончился: колода стартовая, по силе это Остров новичков — 3 150 → 0 кубков
  edit(1, (u) => { at(3150)(u); u.season = { id: seasonId(Date.now()) - 1, bestIsland: u.stats.island, points: 0, premium: false, free: [], prem: [] }; });
  const m = (await call(1, 'me')).me;
  assert.equal(m.trophies, 0);
  assert.deepEqual(m.road, { best: 3150, got, ready: 1 }, 'забранное — забрано, открытое до сброса — по-прежнему открыто');
  assert.equal((await call(1, 'road/claim', { at: 2600 })).error, 'Эта награда пути уже получена');
  const late = await call(1, 'road/claim', { at: 3100 });
  assert.deepEqual(late.data, { at: 3100, ticketsStd: 4 });
  assert.equal((await call(1, 'road/claim', { at: 3200 })).error, 'Эта награда пути ещё не открыта');
  assert.equal(loadUser(db, 1).road.got.length, got.length + 1);
});

test('путь наград: итог боя говорит об открывшейся плитке — один раз', async () => {
  const { db, call, edit } = setup();
  await call(1, 'me');
  edit(1, (u) => { ready(u); u.stats.island = 1; u.stats.islandGot = 1; at(395)(u); });
  const r1 = await fight(db, call, 1);
  assert.ok(r1.trophies >= 400, `после победы кубков ${r1.trophies}`);
  assert.deepEqual(r1.road, { n: 1, at: 400, reward: { iskry: 200 } });
  assert.equal((await call(1, 'me')).me.road.ready, 6, 'пять плиток Острова новичков и новая на 400');
  // следующая победа плитку не открывает — в итоге о пути ничего
  const r2 = await fight(db, call, 1);
  assert.ok(r2.trophies < 500);
  assert.equal(r2.road, undefined);
  // упал ниже 400 и поднялся снова — плитка уже была открыта, второй раз о ней не говорим
  edit(1, (u) => { u.trophies = 395; });
  const r3 = await fight(db, call, 1);
  assert.ok(r3.trophies >= 400 && r3.trophies < 500);
  assert.equal(r3.road, undefined);
  // поражение пути не открывает
  edit(1, (u) => { u.trophies = 495; u.stats.best = 495; });
  const r4 = await fight(db, call, 1, false);
  assert.equal(r4.road, undefined);
  assert.equal(roadNewly(395, 520).length, 2);
});

test('путь наград: плитки уходят клиенту в настройках игры, полный сброс игрока начинает путь заново', async () => {
  const { db, api, call, edit } = setup();
  assert.deepEqual(api.roster().road, ROAD_TILES.map((t) => ({ at: t.at, reward: t.reward })));
  assert.equal(api.roster().road[0].at, 50);
  await call(1, 'me');
  edit(1, at(700));
  assert.ok((await call(1, 'road/claim', { all: true })).ok);
  assert.equal(roadView(loadUser(db, 1)).got.length, 8);
  resetPlayer(db, 1, 'reset_test_backup', Date.now());
  assert.deepEqual((await call(1, 'me')).me.road, { best: 0, got: [], ready: 0 });
});

test('путь наград: запись игрока с мусором в поле пути не ломает ни профиль, ни выдачу', async () => {
  const { db, call, edit } = setup();
  await call(1, 'me');
  edit(1, (u) => { at(260)(u); u.road = { got: 'все' }; });
  assert.deepEqual((await call(1, 'me')).me.road, { best: 260, got: [], ready: 5 });
  edit(1, (u) => { u.road = { got: [50, 55, '100', null, 50] }; });
  assert.equal((await call(1, 'me')).me.road.ready, 4, 'в счёт идут только настоящие плитки');
  const r = await call(1, 'road/claim', { at: 100 });
  assert.deepEqual(r.data, { at: 100, ticketsStd: 1 });
  edit(1, (u) => { u.road = null; });
  assert.ok((await call(1, 'road/claim', { at: 150 })).ok);
  assert.deepEqual(loadUser(db, 1).road.got, [150]);
});

// Друзья на шкале пути (27.11.2026, хозяин игры: «и давай на шкале отметки друзей добавим с автарками»)
test('путь наград: road/friends — друзья с трофеями и авой, лёгким ответом; чужих и скрытого фото нет', async () => {
  const { db, call, edit } = setup();
  for (const id of [1, 2, 3, 4]) await call(id, 'me');
  assert.deepEqual((await call(1, 'road/friends')).data, { friends: [] }, 'без друзей — пустой список');
  const now = Date.now();
  db.prepare('INSERT INTO friends (a, b, since) VALUES (1, 2, ?), (2, 1, ?), (1, 3, ?), (3, 1, ?)').run(now, now, now, now);
  edit(2, (u) => { u.trophies = 1234; u.tgPhoto = { v: 'p7', at: now }; u.profile.nickColor = true; });
  edit(3, (u) => { u.trophies = 77; u.tgPhoto = { v: 'p9', at: now }; u.profile.avaTg = false; });
  edit(4, (u) => { u.trophies = 999; }); // не друг
  const r = await call(1, 'road/friends');
  assert.ok(r.ok, r.error);
  assert.equal(r.me, undefined, 'лёгкий ответ — без профиля');
  const by = Object.fromEntries(r.data.friends.map((f) => [f.id, f]));
  assert.deepEqual(Object.keys(by).map(Number).sort(), [2, 3]);
  const u2 = loadUser(db, 2), u3 = loadUser(db, 3);
  assert.deepEqual(by[2], { id: 2, nick: u2.nick, trophies: 1234, avatar: u2.profile.avatar, avatarAlt: 0, photo: 'p7', nickColor: true });
  assert.deepEqual(by[3], { id: 3, nick: u3.nick, trophies: 77, avatar: u3.profile.avatar, avatarAlt: 0, photo: null, nickColor: false }, 'фото скрыто — только карта');
  // карта-аватар преображена и выбран второй арт — его видят все
  edit(2, (u) => { u.cards[u.profile.avatar] = { ...u.cards[u.profile.avatar], st: 6, art: 2 }; });
  assert.equal((await call(1, 'road/friends')).data.friends.find((f) => f.id === 2).avatarAlt, 1);
  // друг 2 видит своего друга 1, а не друзей друга
  assert.deepEqual((await call(2, 'road/friends')).data.friends.map((f) => f.id), [1]);
});

// 01.12.2026: блок «За первое прибытие» на пути был пуст — его награды лежали в .rd-fr, а этот же класс у отметок друзей на шкале
// (27.11.2026), и frPaint перед отрисовкой убирает все .rd-fr дороги. Увидел стенд (hq/tools/stand/iskry-first.mjs)
test('путь наград: награды «За первое прибытие» не носят класс отметок друзей', () => {
  const js = fs.readFileSync(new URL('../public/road.js', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../public/skin.css', import.meta.url), 'utf8');
  assert.ok(js.includes("querySelectorAll('.rd-fr').forEach((e) => e.remove())"), 'отметки друзей убираются по .rd-fr');
  assert.ok(!/<div class="rd-fr[ "]/.test(js), 'у остального пути класса rd-fr нет');
  assert.ok(/<div class="rd-fw">/.test(js) && css.includes('.rd-fw, .rd-ol {'), 'награды за прибытие — .rd-fw, со стилем');
});
