// Метка «#1 сезона» (27.11.2026). Хозяин игры: «придумай как можно красиво оформить топ 1 сезона по кубкам … чтоб было
// видно чтоб он #1 сезона … рядом с титулом или гдет еще чтоб когда катка начиналась видно было», и следом: «да не над прям
// огромную награду просто #1 сезона текст куда то и чтоб после каждого сеза передовалась эта тема». Метка — у того, кто
// закончил прошлый сезон первым по кубкам (season.js: fixChamp, seasonChamp, isSeasonChamp); держится весь следующий
// сезон и переходит к новому первому. Берутся только те, кто заходил в игру в том сезоне.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser, getMeta, setMeta } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { seasonId, seasonEndsAt, seasonChamp, isSeasonChamp } from '../server/game/season.js';
import { brief, makeFriends } from '../server/game/social.js';

// часы теста: сезоны листаются сдвигом времени
const realNow = Date.now;
let clock = realNow();
Date.now = () => clock;
after(() => { Date.now = realNow; });
const nextSeason = () => { clock = seasonEndsAt(clock) + 3600e3; }; // час после начала следующего сезона

function setup() {
  clock = realNow();
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = async (uid, name, body = {}) => {
    const req = { headers: { 'x-dev-user': String(uid) } };
    try { return await api.handle(name, req, body); } catch (e) { return { ok: false, error: e.message }; }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  const cups = (id, t) => edit(id, (u) => { u.trophies = t; u.stats.best = Math.max(u.stats.best || 0, t); });
  const champ = async (id) => (await call(id, 'me')).me.champ;
  return { db, call, edit, cups, champ };
}
const A = 9101, B = 9102, C = 9103;

test('пока идёт сезон, метки нет ни у кого; сезон кончился — она у первого по кубкам', async () => {
  const { db, cups, champ } = setup();
  for (const id of [A, B, C]) assert.equal(await champ(id), false);
  cups(A, 3000); cups(B, 2000); cups(C, 1000);
  assert.equal(await champ(A), false, 'первый по кубкам, но сезон ещё идёт');
  assert.equal(seasonChamp(db, clock), null);
  const s = seasonId(clock);
  nextSeason();
  assert.equal(await champ(C), false, 'первым в новый сезон вошёл последний по кубкам — метка не его');
  assert.equal(getMeta(db, `season:${s}:champ`), String(A), 'кто первый — записано один раз, у первого вошедшего');
  assert.equal(await champ(A), true);
  assert.equal(await champ(B), false);
  assert.equal(seasonChamp(db, clock), A);
  assert.ok(isSeasonChamp(A, clock) && !isSeasonChamp(B, clock));
  assert.ok(loadUser(db, A).trophies < 3000, 'кубки первого сброшены по правилу сезона, как у всех: метка — по итогу прошлого сезона');
});

test('первый по кубкам сам вошёл в новый сезон первым — метка у него сразу, до сброса его кубков успели посмотреть', async () => {
  const { cups, champ } = setup();
  for (const id of [A, B]) await champ(id);
  cups(A, 3000); cups(B, 2000);
  nextSeason();
  assert.equal(await champ(A), true);
  assert.equal(await champ(B), false);
});

test('метка переходит: в следующем сезоне первым стал другой — она у него, у прежнего её больше нет', async () => {
  const { cups, champ } = setup();
  for (const id of [A, B, C]) await champ(id);
  cups(A, 3000); cups(B, 2000); cups(C, 1000);
  nextSeason();
  for (const id of [C, A, B]) await champ(id);
  assert.equal(await champ(A), true);
  cups(B, 1500); cups(A, 800); cups(C, 300); // следующий сезон: вперёд вышел B
  assert.equal(await champ(A), true, 'метка держится весь сезон, даже когда её хозяина обогнали');
  assert.equal(await champ(B), false);
  nextSeason();
  assert.equal(await champ(A), false, 'сезон кончился — метка ушла');
  assert.equal(await champ(B), true, 'к новому первому');
  assert.equal(await champ(C), false);
});

test('кто не заходил в игру в сезоне, метку за него не получает — даже если его кубки в базе самые большие', async () => {
  const { db, cups, champ } = setup();
  for (const id of [A, B, C]) await champ(id);
  cups(A, 900); cups(B, 5000); cups(C, 400);
  nextSeason(); // сезон 2: B — первый по итогу сезона 1
  assert.equal(await champ(A), false);
  assert.equal(await champ(C), false);
  assert.equal(seasonChamp(db, clock), B, 'B заходил в прошлом сезоне — метка его, хоть в этом он ещё и не появлялся');
  assert.equal(loadUser(db, B).trophies, 5000, 'B в этот сезон не заходил: его кубки в базе не сброшены');
  cups(A, 1200); cups(C, 600); // A и C играют сезон 2, B так и не зашёл
  nextSeason(); // сезон 3
  assert.equal(await champ(C), false);
  assert.equal(await champ(A), true, 'первый из тех, кто заходил в сезоне 2, — A, а не B с его прежними 5 000');
  assert.equal(await champ(B), false, 'B вернулся — метки у него уже нет');
});

test('никто не подошёл (кубков ни у кого нет) — метки нет, и это записано', async () => {
  const { db, champ } = setup();
  for (const id of [A, B]) await champ(id);
  const s = seasonId(clock);
  nextSeason();
  assert.equal(await champ(A), false);
  assert.equal(await champ(B), false);
  assert.equal(getMeta(db, `season:${s}:champ`), '0');
  assert.equal(seasonChamp(db, clock), null);
});

test('метку выложили после конца сезона: записи о первом нет, а топ зафиксирован — первый из топа', async () => {
  const { db, champ, cups, edit } = setup();
  for (const id of [A, B, C]) await champ(id);
  setMeta(db, `season:${seasonId(clock) - 1}:top`, JSON.stringify([B, A, C]));
  clock += 60e3; // «никого нет» помнится полминуты
  assert.equal(await champ(B), true);
  assert.equal(await champ(A), false);
  // позже в этот сезон входит тот, кто ещё не заходил: кубки в базе уже не те, что в конце сезона (у A их теперь больше
  // всех) — первого по ним не пересчитываем, им остаётся первый из топа
  cups(A, 4000);
  edit(C, (u) => { u.season = { ...u.season, id: seasonId(clock) - 1 }; });
  assert.equal(await champ(C), false);
  assert.equal(getMeta(db, `season:${seasonId(clock) - 1}:champ`), null);
  assert.equal(await champ(B), true);
  assert.equal(await champ(A), false);
});

test('метку видят другие: в карточке игрока, в списках и у соперника перед боем', async () => {
  const { db, call, edit, cups, champ } = setup();
  for (const id of [A, B, C]) await champ(id);
  cups(A, 3000); cups(B, 2000); cups(C, 1000);
  nextSeason();
  for (const id of [C, A, B]) await champ(id);
  assert.equal(brief(loadUser(db, A)).champ, true);
  assert.equal(brief(loadUser(db, B)).champ, false);
  assert.equal((await call(C, 'player', { id: A })).data.champ, true, 'карточка первого, как её видит другой игрок');
  assert.equal((await call(C, 'player', { id: B })).data.champ, false);
  // дружеский бой: у того, кто вызвал первого, соперник — с меткой; у первого соперник — без неё
  for (const id of [A, C]) edit(id, (u) => { u.tutorial = { ...(u.tutorial || {}), step: 0, done: true, gift: true, rewarded: true }; });
  makeFriends(db, A, C, clock);
  const r = await call(C, 'friends/duel', { id: A });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.data.opp.id, A);
  assert.equal(r.data.opp.champ, true);
  const r2 = await call(B, 'player', { id: C });
  assert.equal(r2.data.champ, false);
});
