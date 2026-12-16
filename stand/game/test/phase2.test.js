import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser, getMeta, tx } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { CARD, POOL_ALL } from '../server/cards.js';
import { seasonId } from '../server/game/season.js';
import { likesOnce } from '../server/game/social.js';
import { FRIENDS, SUB, BRAG, TITLE_GOALS, passPerTier } from '../server/config.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = async (uid, name, body = {}, start) => {
    const req = { headers: { 'x-dev-user': String(uid), ...(start ? { 'x-dev-start': start } : {}) } };
    try { return await api.handle(name, req, body); } catch (e) { return { ok: false, error: e.message }; }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  return { db, call, edit };
}

const ofRarity = (r, n = 2) => POOL_ALL.filter((c) => c.rarity === r).slice(0, n).map((c) => c.id);

test('друзья: заявка по нику, принятие, подарок, удаление', async () => {
  const { call } = setup();
  await call(1, 'me');
  const b = (await call(2, 'me')).me;
  const req = await call(1, 'friends/add', { query: b.nick });
  assert.ok(req.ok && req.data.requested, req.error);
  assert.equal((await call(2, 'me')).me.badges.requests, 1);
  assert.ok((await call(2, 'friends/accept', { id: 1 })).ok);
  const list = (await call(1, 'friends')).data;
  assert.equal(list.friends.length, 1);
  assert.ok((await call(1, 'friends/gift', { id: 2 })).ok);
  assert.equal((await call(1, 'friends/gift', { id: 2 })).ok, false, 'второй подарок за день нельзя');
  const before = (await call(2, 'me')).me.iskry;
  const g = await call(2, 'friends/claim-gifts');
  assert.equal(g.me.iskry, before + FRIENDS.giftIskry);
  assert.ok((await call(1, 'friends/remove', { id: 2 })).ok);
  assert.equal((await call(1, 'friends')).data.friends.length, 0);
});

test('приглашённый сразу в друзьях у пригласившего', async () => {
  const { call } = setup();
  await call(10, 'me');
  await call(11, 'me', {}, 'ref_10');
  assert.equal((await call(10, 'friends')).data.friends.length, 1);
});

test('дружеский бой: без трофеев и наград', async () => {
  const { call } = setup();
  await call(20, 'me');
  await call(21, 'me');
  await call(20, 'friends/add', { query: '21' });
  await call(21, 'friends/accept', { id: 20 });
  let b = (await call(20, 'friends/duel', { id: 21 })).data;
  assert.equal(b.opp.kind, 'friend');
  for (let k = 0; k < 40 && !b.result; k++) b = (await call(20, 'battle/act', { battleId: b.id, action: { type: 'auto', plain: true } })).data;
  assert.ok(b.result.friendly);
  const me = (await call(20, 'me')).me;
  assert.equal(me.trophies, 0);
  assert.equal(me.stats.battles, 0, 'дружеский бой не считается в арене');
});

test('обмен: закрыт до 7 дней дружбы, потом 1 к 1 с комиссией; привязанные осколки нельзя', async () => {
  const { call, edit, db } = setup();
  await call(30, 'me');
  await call(31, 'me');
  await call(30, 'friends/add', { query: '31' });
  await call(31, 'friends/accept', { id: 30 });
  const [x, y] = ofRarity('epic');
  const prep = (id, card, bound = 0) => edit(id, (u) => {
    u.level = 12; u.trophies = 400; u.stats.island = 1; u.iskry = 5000;
    u.cards[card] = { s: 3, b: bound, u: 0, st: 0, lv: 0, tr: 0 };
  });
  prep(30, x);
  prep(31, y);
  const early = await call(30, 'trade/offer', { to: 31, give: x, want: y });
  assert.equal(early.ok, false);
  assert.match(early.error, /дн\. дружбы/);
  db.prepare('UPDATE friends SET since = ?').run(Date.now() - 8 * 86400e3);
  const offer = await call(30, 'trade/offer', { to: 31, give: x, want: y });
  assert.ok(offer.ok, offer.error);
  const acc = await call(31, 'trade/accept', { id: offer.data.id });
  assert.ok(acc.ok, acc.error);
  const a = loadUser(db, 30), b = loadUser(db, 31);
  assert.equal(a.cards[x].s, 2);
  assert.equal(a.cards[y].s, 1);
  assert.equal(b.cards[y].s, 2);
  assert.equal(b.cards[x].s, 1);
  assert.equal(a.iskry, 5000 - 100);
  assert.equal(b.iskry, 5000 - 100);
  // все осколки привязаны — отдать нельзя
  const [z] = ofRarity('rare', 1);
  edit(30, (u) => { u.cards[z] = { s: 2, b: 2, u: 0, st: 0, lv: 0, tr: 0 }; });
  const [w] = ofRarity('rare', 2).slice(1);
  edit(31, (u) => { u.cards[w] = { s: 1, b: 0, u: 0, st: 0, lv: 0, tr: 0 }; });
  const bound = await call(30, 'trade/offer', { to: 31, give: z, want: w });
  assert.equal(bound.ok, false, 'привязанные осколки не обмениваются');
  // разные редкости — нельзя
  const mix = await call(30, 'trade/offer', { to: 31, give: x, want: w });
  assert.equal(mix.ok, false);
});

test('перековка: 2 → 1 нужной тянки, 5 → 1 редкостью выше; Legendary закрыта до 3-го острова', async () => {
  const { call, edit, db } = setup();
  await call(40, 'me');
  const [a, b, target] = ofRarity('rare', 3);
  edit(40, (u) => { u.iskry = 10000; u.cards[a] = { s: 1, u: 0, st: 0, lv: 0, tr: 0 }; u.cards[b] = { s: 4, u: 0, st: 0, lv: 0, tr: 0 }; });
  const r = await call(40, 'forge/convert', { id: target });
  assert.ok(r.ok, r.error);
  let u = loadUser(db, 40);
  assert.equal(u.cards[target].s, 1);
  assert.equal(u.cards[a].s + u.cards[b].s, 3);
  assert.equal(u.iskry, 10000 - 50);
  const up = await call(40, 'forge/upgrade', { rarity: 'common', verse: 'onepiece' });
  assert.equal(up.ok, false, 'Common мало');
  const cs = ofRarity('common', 3);
  edit(40, (u) => { for (const id of cs) u.cards[id] = { s: 2, u: 1, st: 1, lv: 1, tr: 0 }; });
  const up2 = await call(40, 'forge/upgrade', { rarity: 'common', verse: 'onepiece' });
  assert.ok(up2.ok, up2.error);
  assert.equal(CARD[up2.data.got].rarity, 'rare');
  assert.equal(CARD[up2.data.got].verse, 'onepiece');
  const leg = ofRarity('legendary', 3);
  edit(40, (u) => { u.cards[leg[0]] = { s: 3, u: 0, st: 0, lv: 0, tr: 0 }; });
  const gated = await call(40, 'forge/convert', { id: leg[1] });
  assert.equal(gated.ok, false);
  assert.match(gated.error, /3-м острове/);
});

test('перековка в Основательницу: только у владелицы, 2 осколка любых Mythic → 1, лимит Mythic, звезда', async () => {
  const { call, edit, db } = setup();
  await call(41, 'me');
  const [m1, m2] = ofRarity('mythic', 2);
  edit(41, (u) => { u.iskry = 10000; u.stats.island = 3; u.cards[m1] = { s: 3, u: 0, st: 0, lv: 0, tr: 0 }; u.cards[m2] = { s: 3, u: 0, st: 0, lv: 0, tr: 0 }; });
  const no = await call(41, 'forge/convert', { id: 'founder' });
  assert.equal(no.ok, false, 'без самой карты её осколки не куются — иначе её можно открыть перековкой');
  assert.equal(loadUser(db, 41).cards.founder, undefined);
  edit(41, (u) => { u.cards.founder = { s: 0, u: 1, st: 1, lv: 1, tr: 0 }; });
  const r = await call(41, 'forge/convert', { id: 'founder' });
  assert.ok(r.ok, r.error);
  let u = loadUser(db, 41);
  assert.equal(u.cards.founder.s, 1);
  assert.equal(u.cards[m1].s + u.cards[m2].s, 4);
  assert.equal(u.iskry, 10000 - 1500);
  const again = await call(41, 'forge/convert', { id: 'founder' });
  assert.equal(again.ok, false, 'перековка Mythic — раз в день, и в Основательницу тоже');
  // её осколок сам в источники не идёт: перековка в другую Mythic берёт только осколки обычных Mythic
  edit(41, (u) => { u.forgeLog = []; u.cards.founder.s = 5; u.cards[m1].s = 1; u.cards[m2].s = 0; });
  const other = await call(41, 'forge/convert', { id: m2 });
  assert.equal(other.ok, false);
  const star = await call(41, 'card/star', { id: 'founder' });
  assert.ok(star.ok, star.error);
  u = loadUser(db, 41);
  assert.equal(u.cards.founder.st, 2);
  assert.equal(u.cards.founder.s, 4);
});

// сброс трофеев — на начало острова по силе колоды (26.11.2026; подробно — test/season-reset.test.js): у игрока 50
// стартовая колода, по силе это Остров новичков
test('сезон: сброс трофеев, награда по лучшему острову, титул топ-10', async () => {
  const { call, edit } = setup();
  await call(50, 'me');
  await call(51, 'me');
  const cur = seasonId(Date.now());
  edit(50, (u) => { u.trophies = 3000; u.season = { id: cur - 1, bestIsland: 5, points: 0, premium: false, free: [], prem: [] }; u.iskry = 0; });
  const r = await call(50, 'me');
  assert.equal(r.me.trophies, 0);
  assert.equal(r.me.seasonReport.trophiesBefore, 3000);
  assert.equal(r.me.seasonReport.trophiesAfter, 0);
  assert.equal(r.me.seasonReport.season, cur - 1);
  assert.equal(r.me.seasonReport.place, 1);
  assert.ok(r.me.profile.titles.includes(`season-${cur - 1}-top10`));
  assert.equal(r.me.profile.titleNames[`season-${cur - 1}-top10`], `Мисс сезона ${cur - 1}`);
  assert.ok(r.me.iskry >= 2000, 'награда за 6-й остров');
  edit(50, (u) => { u.trophies = 450; });
  const again = await call(50, 'me');
  assert.equal(again.me.trophies, 450, 'второй раз не сбрасывается');
});

test('пропуск сезона: очки за бои и задания, награды бесплатные и премиум', async () => {
  const { call, edit } = setup();
  await call(60, 'me');
  // два уровня и ещё немного: очков на уровень — по сезону (1-й — 300, дальше 400; с 30.11.2026 тест с 650 очками падал)
  edit(60, (u) => { u.season.points = 2 * passPerTier(u.season.id) + 50; u.iskry = 5000; });
  const s = (await call(60, 'season')).data;
  assert.equal(s.tier, 2);
  assert.ok((await call(60, 'season/claim', { tier: 1 })).ok);
  assert.equal((await call(60, 'season/claim', { tier: 3 })).ok, false, 'уровень 3 не открыт');
  assert.equal((await call(60, 'season/claim', { tier: 1, premium: true })).ok, false, 'без премиума');
  const before = (await call(60, 'me')).me.iskry;
  assert.equal((await call(60, 'season/buy-pass')).ok, false, 'за искры пропуск не продаётся');
  assert.equal((await call(60, 'me')).me.iskry, before, 'искры не списались');
  const bought = await call(60, 'stars/dev-buy', { pack: 'pass' });
  assert.ok(bought.ok, bought.error);
  const all = await call(60, 'season/claim', { all: true });
  assert.ok(all.ok, all.error);
  assert.equal(all.data.count, 3); // free 2 + prem 1, prem 2
});

test('подписка «Блеск»: искры и крутка в день, +5 наградных побед', async () => {
  const { call } = setup();
  await call(70, 'me');
  const r = await call(70, 'stars/dev-buy', { pack: 'sub' });
  assert.ok(r.ok, r.error);
  assert.ok(r.me.sub.active);
  assert.equal(r.me.daily.winsPerDay, 20);
  assert.equal(r.data.iskry, SUB.dailyIskry);
  assert.equal(r.me.tickets.std, 10 + SUB.dailyStd, '10 стартовых и крутки «Блеска» за день');
});

test('лайки: один раз на профиль навсегда, топ — за всё время', async () => {
  const { db, call } = setup();
  for (const id of [80, 81, 82, 83]) await call(id, 'me');
  const card = async (from, id) => (await call(from, 'player', { id })).data;
  assert.equal((await card(80, 81)).liked, false);
  assert.ok((await call(80, 'like', { id: 81 })).ok);
  const again = await call(80, 'like', { id: 81 });
  assert.equal(again.ok, false);
  assert.equal(again.error, 'Ты уже лайкал этот профиль');
  assert.equal((await call(80, 'like', { id: 80 })).ok, false, 'себя нельзя');
  // лайк из прошлого дня тоже считается: назавтра второй раз нельзя, число не растёт
  db.prepare("UPDATE likes SET day = '2026-01-05' WHERE from_id = 80 AND to_id = 81").run();
  assert.equal((await call(80, 'like', { id: 81 })).ok, false, 'и в другой день нельзя');
  const c = await card(80, 81);
  assert.equal(c.likes, 1);
  assert.equal(c.liked, true, 'кнопка в карточке погашена и в другой день');
  assert.equal(c.likedToday, true, 'и у игры, открытой до правки');
  assert.equal((await card(82, 81)).liked, false, 'у другого игрока — своя отметка');
  // других лайкать можно, и обратно — тоже: ограничение на пару «кто → кого»
  assert.ok((await call(82, 'like', { id: 81 })).ok);
  assert.ok((await call(81, 'like', { id: 80 })).ok);
  assert.ok((await call(80, 'like', { id: 83 })).ok);
  assert.equal((await card(80, 81)).likes, 2);
  // топ лайков — за всё время (03.12.2026; был за неделю): лайк из прошлых недель (80 → 81, январь) в счёте; при равном числе и дне — по id
  const lb = (await call(80, 'leaderboard', { kind: 'likes' })).data;
  assert.deepEqual(lb.top.map((r) => [r.place, r.id, r.value]), [[1, 81, 2], [2, 80, 1], [3, 83, 1]]);
  assert.deepEqual([lb.me.place, lb.me.total, lb.me.value, lb.me.gap], [2, 3, 1, 2], 'своё место, «из N», свои лайки и сколько до места выше');
  for (const r of lb.top) assert.equal(r.value, (await card(84, r.id)).likes, `число в топе — то же, что у профиля ${r.id}`);
  const first = (await call(81, 'leaderboard', { kind: 'likes' })).data.me;
  assert.deepEqual([first.place, first.value, first.gap], [1, 2, 0], 'первому догонять некого');
  const none = (await call(84, 'leaderboard', { kind: 'likes' })).data.me;
  assert.deepEqual([none.place, none.total, none.value, none.gap], [0, 3, 0, 0], 'без лайков — не в списке');
  // лайк игроку, которого в базе нет (строка осталась от удалённого вручную), топ не ломает и в него не идёт
  db.prepare("INSERT INTO likes (from_id, to_id, day) VALUES (80, 999001, '2026-01-08')").run();
  const safe = await call(80, 'leaderboard', { kind: 'likes' });
  assert.ok(safe.ok, safe.error);
  assert.deepEqual([safe.data.top.map((r) => r.id), safe.data.me.total], [[81, 80, 83], 3]);
  // в базе прежние лайки могут стоять по нескольку дней от одного игрока — ещё один он всё равно не поставит
  for (const d of ['2026-01-06', '2026-01-07']) db.prepare('INSERT INTO likes (from_id, to_id, day) VALUES (83, 82, ?)').run(d);
  assert.equal((await call(83, 'like', { id: 82 })).ok, false);
  for (const kind of ['trophies', 'friends', 'collection']) assert.ok((await call(80, 'leaderboard', { kind })).ok, kind);
});

test('топ лайков: не сбрасывается с новой неделей, место — и за первой сотней', async () => {
  const { db, call } = setup();
  const ids = Array.from({ length: 102 }, (_, i) => 3001 + i);
  for (const id of ids) await call(id, 'me');
  // 101 профиль — по два лайка, давно (месяц с лишним назад); у 3001 — один. Лайкавшие — игроки, которых в игре уже нет: строки остаются
  const put = db.prepare('INSERT INTO likes (from_id, to_id, day) VALUES (?, ?, ?)');
  tx(db, () => { for (const id of ids) { put.run(9001, id, '2026-10-20'); if (id !== 3001) put.run(9002, id, '2026-10-21'); } });
  const lb = (await call(3001, 'leaderboard', { kind: 'likes' })).data;
  assert.equal(lb.top.length, 100, 'в списке — первая сотня');
  assert.ok(lb.top.every((r) => r.value === 2), 'давние лайки в счёте — с новой неделей топ не пустеет');
  assert.deepEqual(lb.top.slice(0, 3).map((r) => r.id), [3002, 3003, 3004], 'при равном числе и дне — по id');
  assert.ok(!lb.top.some((r) => r.id === 3001));
  assert.deepEqual([lb.me.place, lb.me.total, lb.me.value, lb.me.gap], [102, 102, 1, 2], 'место за сотней посчитано, до места выше — 2 лайка');
  // новый лайк сегодня: 3001 сравнялся с остальными, но набрал своё позже всех — последний среди равных
  await call(3200, 'me');
  assert.ok((await call(3200, 'like', { id: 3001 })).ok);
  const after = (await call(3001, 'leaderboard', { kind: 'likes' })).data.me;
  assert.deepEqual([after.place, after.value, after.gap], [102, 2, 1]);
});

test('повторные лайки: чистка оставляет по одному от игрока, прежнее сохраняется, второй раз не идёт', async () => {
  const { db, call, edit } = setup();
  for (const id of [80, 81, 82, 83, 84]) await call(id, 'me');
  const put = db.prepare('INSERT INTO likes (from_id, to_id, day) VALUES (?, ?, ?)');
  for (const d of ['2026-11-10', '2026-11-11', '2026-11-12']) put.run(80, 81, d); // трижды от одного
  put.run(82, 81, '2026-11-12');
  for (const d of ['2026-11-20', '2026-11-30']) put.run(83, 80, d);
  put.run(80, 84, '2026-11-30'); // повторов нет — не трогаем
  for (const [id, n] of [[81, 4], [80, 2], [84, 1], [82, 5]]) edit(id, (u) => { u.likes = n; }); // у 82 — лайки игрока, которого сбросили: строк нет
  edit(81, (u) => { u.profile.titles.push('beloved'); });
  const r = tx(db, () => likesOnce(db));
  assert.deepEqual(r, { rows: 3, profiles: 3, cut: 8 });
  const likes = (id) => loadUser(db, id).likes;
  assert.deepEqual([81, 80, 84, 82].map(likes), [2, 1, 1, 0], 'сколько разных игроков лайкнули');
  assert.deepEqual(db.prepare('SELECT from_id || \'-\' || to_id || \' \' || day AS s FROM likes ORDER BY s').all().map((x) => x.s),
    ['80-81 2026-11-10', '80-84 2026-11-30', '82-81 2026-11-12', '83-80 2026-11-20'], 'остался первый лайк');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM likes_repeat').get().n, 3, 'снятые строки сохранены');
  assert.deepEqual(JSON.parse(getMeta(db, 'likes_once_20261201')).was, { 80: 2, 81: 4, 82: 5 }, 'прежние числа сохранены');
  assert.ok(loadUser(db, 81).profile.titles.includes('beloved'), 'титул, полученный раньше, остаётся');
  assert.equal(tx(db, () => likesOnce(db)), null, 'один раз');
  assert.equal((await call(80, 'like', { id: 81 })).ok, false, 'после чистки второй лайк всё так же нельзя');
  assert.ok((await call(84, 'like', { id: 81 })).ok);
  assert.equal(likes(81), 3);
});

test('титул «Любимица публики» — за 35 лайков', async () => {
  assert.equal(TITLE_GOALS.beloved, 35);
  const { call, edit } = setup();
  await call(85, 'me');
  await call(86, 'me');
  edit(85, (u) => { u.likes = 34; });
  const a = (await call(85, 'me')).me;
  assert.ok(!a.profile.titles.includes('beloved'));
  assert.deepEqual((({ have, need }) => ({ have, need }))(a.titleGoals.find((g) => g.key === 'beloved' || g.name === 'Любимица публики')), { have: 34, need: 35 });
  assert.ok((await call(86, 'like', { id: 85 })).ok);
  const b = await call(85, 'me');
  const c = await call(85, 'me');
  assert.ok((b.me.profile.titles.includes('beloved') || c.me.profile.titles.includes('beloved')), '35-й лайк — титул');
});

test('«Похвастаться» — награда раз в день', async () => {
  const { call } = setup();
  await call(90, 'me');
  const a = await call(90, 'brag');
  assert.equal(a.data.iskry, BRAG.iskry);
  const b = await call(90, 'brag');
  assert.equal(b.data.iskry, 0);
});
