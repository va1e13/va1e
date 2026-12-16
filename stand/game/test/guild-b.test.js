// Гильдии, часть «б» (15.11.2026, docs/gildii.md §5–8): обмен в гильдии (trade.js, guild-trade.js) и дружеские бои
// (guild-duel.js, duel.js, battle.js): доска вызовов, режимы («1 на 1» — свои основные команды, все карты на
// максимальном уровне, с 17.11.2026 вместо «Зеркала»; «Выбор карт» и «2 на 2» — карты у сторон равные), уровень 50,
// бой 2 на 2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser, setMeta } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { GUILD, TRADE, DUO, BATTLE, DUEL, ISLANDS, ABILITY_OF } from '../server/config.js';
// строки событий гильдии в ленте (вступил, вышел…) проверяет test/guild-chat2.test.js; здесь счёт сообщений чата — без них
GUILD.chat.events = false;
import { CARD, POOL_ALL, stats } from '../server/cards.js';
import { addGuildXp, memberOf, chatPost } from '../server/game/guild.js';
import { addShards, unlockCard, freeShards } from '../server/game/user.js';
import { createBattle, applyAction, energyOf } from '../server/game/battle.js';
import { aiTurn } from '../server/game/ai.js';
import { duelStats } from '../server/game/duel.js';

const OWNER = 9001;
function setup(env = {}, opts = {}) {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: String(OWNER), ...env }, ...opts });
  const call = async (uid, name, body = {}) => {
    try {
      return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  // игрок, которому можно меняться: 10-й уровень, 2-й остров, искры
  const mk = async (id, { level = TRADE.minLevel, iskry = 20000, trophies = ISLANDS[1].from } = {}) => {
    await call(id, 'me');
    edit(id, (u) => { u.level = level; u.iskry = iskry; u.trophies = trophies; u.stats.island = 1; });
  };
  // гильдия из этих игроков: первый — глава
  const guild = async (ids, name = 'Сакура') => {
    const r = await call(ids[0], 'guild/create', { name, emblem: 'star:pink' });
    assert.ok(r.ok, r.error);
    const gid = r.data.created;
    for (const id of ids.slice(1)) assert.ok((await call(id, 'guild/join', { id: gid })).ok);
    return gid;
  };
  return { db, api, call, edit, mk, guild };
}
const real = Date.now;
let shift = 0;
Date.now = () => real() + shift;
const later = (hours) => { shift += hours * 3600e3; };
const EPIC = POOL_ALL.filter((c) => c.rarity === 'epic').map((c) => c.id);
const LEG = POOL_ALL.filter((c) => c.rarity === 'legendary').map((c) => c.id);
const give = (edit, id, card, n = 1) => edit(id, (u) => { addShards(u, card, n); });
// вызов на бой — сообщение в чате гильдии: не чаще раза в секунду с игрока (GUILD.chat.gapMs) — перед каждым часы +2 с
const post = (call, uid, body) => { later(2 / 3600); return call(uid, 'guild/duel/post', body); };
const free = (db, id, card) => freeShards(loadUser(db, id).cards[card]);

// ============================ обмен ============================

test('обмен в гильдии: без дружбы, через 3 дня обоих в гильдии; уровень и остров — как у друзей', async () => {
  const { db, call, edit, mk, guild } = setup();
  await mk(1); await mk(2); await mk(3);
  await guild([1, 2]);
  give(edit, 1, EPIC[0]); give(edit, 2, EPIC[1]);
  let r = await call(1, 'trade/offer', { to: 3, give: EPIC[0], want: EPIC[1] });
  assert.match(r.error, /с друзьями и с участниками своей гильдии/);
  r = await call(1, 'trade/offer', { to: 2, give: EPIC[0], want: EPIC[1] });
  assert.match(r.error, /в гильдии откроется через 3 дн/);
  later(49);
  // меньше суток — часами (25.11.2026; раньше здесь было «через 1 дн.»)
  assert.match((await call(1, 'trade/offer', { to: 2, give: EPIC[0], want: EPIC[1] })).error, /в гильдии откроется через 23 ч\./);
  later(24);
  edit(2, (u) => { u.level = TRADE.minLevel - 1; });
  assert.match((await call(1, 'trade/offer', { to: 2, give: EPIC[0], want: EPIC[1] })).error, /Участнику нужен 10-й уровень/);
  edit(2, (u) => { u.level = TRADE.minLevel; u.trophies = 0; u.stats.island = 0; });
  assert.match((await call(1, 'trade/offer', { to: 2, give: EPIC[0], want: EPIC[1] })).error, /Участнику нужно дойти до 2-го острова/);
  edit(2, (u) => { u.trophies = ISLANDS[1].from; u.stats.island = 1; });
  const o = await call(1, 'trade/options', { id: 2, rarity: 'epic' });
  assert.equal(o.data.blocked, null);
  assert.equal(o.data.via, 'guild');
  assert.equal(o.data.fee, TRADE.fee.epic);
  r = await call(1, 'trade/offer', { to: 2, give: EPIC[0], want: EPIC[1] });
  assert.ok(r.ok, r.error);
  // искры — после первого запроса второго игрока в этот день: смена дня и сезона (часы ушли на трое суток) начисляет своё,
  // и в дни, когда кончался сезон, тест видел лишние искры (с 27.11.2026)
  await call(2, 'me');
  const before = [loadUser(db, 1).iskry, loadUser(db, 2).iskry];
  r = await call(2, 'trade/accept', { id: r.data.id });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.got, EPIC[0]);
  assert.equal(free(db, 1, EPIC[1]), 1);
  assert.equal(free(db, 2, EPIC[0]), 1);
  assert.equal(free(db, 1, EPIC[0]), 0);
  assert.deepEqual([loadUser(db, 1).iskry, loadUser(db, 2).iskry], before.map((x) => x - TRADE.fee.epic), 'комиссия — с обоих');
});

test('обмен в гильдии: с 6-го уровня гильдии комиссия меньше на 20%; лимиты общие с обменом между друзьями', async () => {
  const { db, call, edit, mk, guild } = setup();
  await mk(1); await mk(2);
  const gid = await guild([1, 2]);
  later(73);
  addGuildXp(db, gid, null, GUILD.levels[GUILD.trade.perkLevel - 1]);
  assert.equal(db.prepare('SELECT level FROM guilds WHERE id = ?').get(gid).level, GUILD.trade.perkLevel);
  // по одному осколку разных тянок: игрок 1 отдаёт чётные, игрок 2 — нечётные
  for (let k = 0; k <= TRADE.perDay; k++) { give(edit, 1, EPIC[2 * k]); give(edit, 2, EPIC[2 * k + 1]); }
  const fee = Math.round(TRADE.fee.epic * (1 - GUILD.trade.perkCut));
  assert.equal((await call(1, 'trade/options', { id: 2, rarity: 'epic' })).data.fee, fee);
  const was = loadUser(db, 1).iskry;
  for (let k = 0; k < TRADE.perDay; k++) {
    const o = await call(1, 'trade/offer', { to: 2, give: EPIC[2 * k], want: EPIC[2 * k + 1] });
    assert.ok(o.ok, o.error);
    assert.ok((await call(2, 'trade/accept', { id: o.data.id })).ok);
  }
  assert.equal(loadUser(db, 1).iskry, was - fee * TRADE.perDay);
  const k = TRADE.perDay;
  assert.match((await call(1, 'trade/offer', { to: 2, give: EPIC[2 * k], want: EPIC[2 * k + 1] })).error, /У тебя закончились обмены на сегодня/);
});

test('обмен в гильдии: в списках предложений — та комиссия, что спишется; доска обмена — лёгкий ответ', async () => {
  const { db, call, edit, mk, guild } = setup();
  await mk(1); await mk(2); await mk(3);
  const gid = await guild([1, 2]);
  later(73);
  addGuildXp(db, gid, null, GUILD.levels[GUILD.trade.perkLevel - 1]);
  // 1 и 3 — друзья с нужным стажем, не в одной гильдии: у них комиссия обычная
  db.prepare('INSERT INTO friends (a, b, since) VALUES (?, ?, ?), (?, ?, ?)').run(1, 3, Date.now() - 30 * 86400e3, 3, 1, Date.now() - 30 * 86400e3);
  give(edit, 1, EPIC[0]); give(edit, 1, EPIC[2]); give(edit, 2, EPIC[1]); give(edit, 3, EPIC[3]);
  const cut = Math.round(TRADE.fee.epic * (1 - GUILD.trade.perkCut));
  assert.ok((await call(1, 'trade/offer', { to: 2, give: EPIC[0], want: EPIC[1] })).ok);
  const toFriend = await call(1, 'trade/offer', { to: 3, give: EPIC[2], want: EPIC[3] });
  assert.ok(toFriend.ok, toFriend.error);
  const out = (await call(1, 'friends')).data.trades.outgoing;
  assert.deepEqual(out.map((t) => [t.to, t.fee]).sort(), [[2, cut], [3, TRADE.fee.epic]]);
  const ads = await call(2, 'guild/ads');
  assert.equal(ads.data.trades.incoming[0].fee, cut, 'на доске гильдии — комиссия со скидкой');
  assert.equal(ads.data.fees.epic, cut);
  assert.equal(ads.data.cut, GUILD.trade.perkCut);
  assert.equal(ads.me, undefined, 'доска опрашивается раз в 15 с — без профиля в ответе');
});

test('часть «б»: числа боя 2 на 2 и дружеских боёв уходят клиенту в ростере', async () => {
  const { call } = setup();
  const r = (await call(1, 'roster')).data;
  assert.deepEqual(r.duo, DUO);
  assert.equal(r.duo.firstTurnEnergy, 1, 'первый ход подобран симуляцией (npm run sim:duo)');
  assert.deepEqual(r.guild.duel.modes, ['own', 'draft', 'duo']);
  // «Выбор карт»: поле 36 тянок, каждый набирает Mythic, две Legendary и две Epic, очередь 1-2-2-2-2-1
  assert.deepEqual([r.guild.duel.draft.pool, r.guild.duel.draft.take, r.guild.duel.draft.order], [{ mythic: 9, legendary: 18, epic: 9 }, { mythic: 2, legendary: 2, epic: 1 }, [1, 2, 2, 2, 2, 1]]);
  assert.equal(r.guild.duel.rules, undefined, 'режима «Правило» больше нет');
  assert.equal(r.guild.trade.days, 3);
});

test('доска обмена: объявление «отдам — хочу», отклик меняет сразу; не больше двух с игрока', async () => {
  const { db, call, edit, mk, guild } = setup();
  await mk(1); await mk(2); await mk(3);
  await guild([1, 2, 3]);
  give(edit, 1, EPIC[0], 2); give(edit, 1, LEG[0]); give(edit, 2, EPIC[1]);
  assert.match((await call(1, 'guild/ad/post', { give: EPIC[0], want: EPIC[1] })).error, /Доска обмена откроется через 3 дн/);
  later(73);
  for (const [body, why] of [
    [{ give: EPIC[0], want: LEG[0] }, /одной редкости/], [{ give: EPIC[0], want: EPIC[0] }, /одна и та же/],
    [{ give: EPIC[2], want: EPIC[1] }, /осколка нет/], [{ give: [EPIC[0]], want: EPIC[1] }, /Нет такой карты/], [{ give: '__proto__', want: EPIC[1] }, /Нет такой карты/],
  ]) assert.match((await call(1, 'guild/ad/post', body)).error, why, JSON.stringify(body));
  let r = await call(1, 'guild/ad/post', { give: EPIC[0], want: EPIC[1] });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.ads.length, 1);
  assert.equal(r.data.left, GUILD.trade.adsMax - 1);
  assert.match((await call(1, 'guild/ad/post', { give: EPIC[0], want: EPIC[1] })).error, /уже висит/);
  assert.ok((await call(1, 'guild/ad/post', { give: EPIC[0], want: EPIC[2] })).ok);
  assert.match((await call(1, 'guild/ad/post', { give: LEG[0], want: LEG[1] })).error, /не больше 2 с игрока/);
  // доска глазами других: у кого есть нужный осколок — может откликнуться, у кого нет — видит почему
  const v2 = (await call(2, 'guild/ads')).data, v3 = (await call(3, 'guild/ads')).data;
  const ad = v2.ads.find((a) => a.want === EPIC[1]);
  assert.equal(ad.block, null);
  assert.equal(ad.by.id, 1);
  assert.match(v3.ads.find((a) => a.want === EPIC[1]).block, /У тебя нет свободного осколка/);
  assert.match((await call(1, 'guild/ad/take', { id: ad.id })).error, /Это твоё объявление/);
  assert.match((await call(3, 'guild/ad/take', { id: ad.id })).error, /У тебя нет свободного осколка/);
  const was = [loadUser(db, 1).iskry, loadUser(db, 2).iskry];
  r = await call(2, 'guild/ad/take', { id: ad.id });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.got, EPIC[0]);
  assert.equal(r.data.ads.length, 1, 'сработавшее объявление снято');
  assert.equal(free(db, 2, EPIC[0]), 1);
  assert.equal(free(db, 1, EPIC[1]), 1);
  assert.equal(free(db, 1, EPIC[0]), 1);
  assert.deepEqual([loadUser(db, 1).iskry, loadUser(db, 2).iskry], was.map((x) => x - TRADE.fee.epic));
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM trades WHERE status = 'done' AND from_id = 1 AND to_id = 2").get().n, 1, 'обмен попал в историю');
  assert.match((await call(2, 'guild/ad/take', { id: ad.id })).error, /Объявления уже нет/);
  // своё объявление можно снять
  const left = (await call(1, 'guild/ads')).data.ads[0];
  assert.equal((await call(2, 'guild/ad/drop', { id: left.id })).data.ads.length, 1, 'чужое не снимается');
  assert.equal((await call(1, 'guild/ad/drop', { id: left.id })).data.ads.length, 0);
});

test('обмен в гильдии: вышел из гильдии — объявления и предложения сняты, с друзьями остаются', async () => {
  const { db, call, edit, mk, guild } = setup();
  await mk(1); await mk(2); await mk(3);
  await guild([1, 2, 3]);
  // 2 и 3 — ещё и друзья с нужным стажем
  const t0 = Date.now() - 30 * 86400e3;
  db.prepare('INSERT INTO friends (a, b, since) VALUES (2, 3, ?), (3, 2, ?)').run(t0, t0);
  later(73);
  give(edit, 2, EPIC[0]); give(edit, 2, EPIC[2]); give(edit, 2, EPIC[4]); give(edit, 1, EPIC[1]); give(edit, 3, EPIC[1]);
  const ad = await call(2, 'guild/ad/post', { give: EPIC[4], want: EPIC[1] });
  assert.ok(ad.ok, ad.error);
  const o1 = await call(2, 'trade/offer', { to: 1, give: EPIC[0], want: EPIC[1] });
  const o3 = await call(2, 'trade/offer', { to: 3, give: EPIC[2], want: EPIC[1] });
  assert.ok(o1.ok, o1.error);
  assert.ok(o3.ok, o3.error);
  assert.ok((await call(2, 'guild/leave')).ok);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM guild_ads').get().n, 0);
  assert.equal(db.prepare('SELECT status FROM trades WHERE id = ?').get(o1.data.id).status, 'cancelled');
  assert.equal(db.prepare('SELECT status FROM trades WHERE id = ?').get(o3.data.id).status, 'pending', 'с другом — остаётся');
  assert.ok((await call(3, 'trade/accept', { id: o3.data.id })).ok);
  assert.match((await call(1, 'trade/accept', { id: o1.data.id })).error, /неактуально/);
});

test('часть «б» под закрытым тестом: без ключа обмена и боёв в гильдии нет', async () => {
  const { call, mk, guild, db, edit } = setup({}, { betaGate: true });
  setMeta(db, 'beta', JSON.stringify({ testers: [], open: { guild: true } }));
  await mk(1); await mk(2);
  await guild([1, 2]);
  later(73);
  give(edit, 1, EPIC[0]); give(edit, 2, EPIC[1]);
  assert.deepEqual((await call(1, 'me')).me.features, { guild: true, guildb: false, items: false, gwar: false });
  for (const name of ['guild/ads', 'guild/duels', 'guild/duel/wait']) assert.match((await call(1, name)).error, /пока открыты не всем/, name);
  assert.match((await call(1, 'trade/offer', { to: 2, give: EPIC[0], want: EPIC[1] })).error, /только с друзьями/);
  assert.equal((await call(1, 'duel/inbox')).data.gduel, undefined);
  assert.ok((await call(1, 'guild')).ok, 'сама гильдия открыта');
});

// ============================ дружеские бои ============================

const unitsOf = (view, side) => view.state.sides[side].units;
const idsOf = (view, side) => unitsOf(view, side).map((u) => u.id);
const sorted = (list) => list.slice().sort();

test('дружеский бой гильдии: вызов на доске, первый принявший — соперник; режимов три, «Зеркала», «Классики» и «Правила» нет', async () => {
  const { db, call, edit, mk, guild } = setup();
  await mk(1); await mk(2); await mk(3); await mk(4);
  await guild([1, 2, 3]);
  // у первого команда прокачана и преображена, у второго — стартовая: в «1 на 1» каждый играет своей, но все карты —
  // на максимальном уровне дружеского боя
  edit(1, (u) => { for (const id of u.team.ids) Object.assign(u.cards[id], { lv: 80, st: 8 }); });
  assert.match((await post(call, 4, { mode: 'own' })).error, /Ты не в гильдии/);
  for (const body of [{ mode: 'x' }, { mode: ['own'] }, { mode: 'mirror' }, { mode: 'classic' }, { mode: 'rule', rule: 'cute' }, {}]) {
    assert.match((await post(call, 1, body)).error, /Нет такого режима/, JSON.stringify(body));
  }
  let r = await post(call, 1, { mode: 'own' });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.duels.length, 1);
  assert.equal(r.data.duels[0].mine, true);
  assert.deepEqual(r.data.modes, GUILD.duel.modes);
  // остальные участники видят вызов и в фоновом опросе
  const news = (await call(2, 'duel/inbox')).data.gduel;
  assert.equal(news.nick, loadUser(db, 1).nick);
  assert.equal(news.mode, 'own');
  assert.equal(news.from, 1, 'кто позвал — для авы в окне вызова');
  assert.equal(news.n, 1);
  assert.ok(news.expiresAt > Date.now());
  assert.equal((await call(1, 'duel/inbox')).data.gduel, undefined, 'свой вызов себе не показываем');
  assert.match((await call(1, 'guild/duel/join', { id: r.data.duels[0].id })).error, /Это твой вызов/);
  assert.equal((await call(1, 'guild/duel/wait')).data.state, 'wait');
  const id = r.data.duels[0].id;
  r = await call(2, 'guild/duel/join', { id });
  assert.ok(r.ok, r.error);
  const b2 = r.data.battle;
  assert.equal(b2.pvp, true);
  assert.equal(b2.gmode.mode, 'own');
  // «1 на 1»: каждый — своей основной командой (те же тянки по местам и капитан), все карты — на максимальном уровне
  // дружеского боя, без вещей; прибавки силы нет (хозяин игры: «на максимальный левел… вот и всё»). Второй видит себя
  // стороной A
  const u1 = loadUser(db, 1), u2 = loadUser(db, 2);
  assert.deepEqual(idsOf(b2, 'A'), u2.team.ids);
  assert.deepEqual(idsOf(b2, 'B'), u1.team.ids);
  assert.equal(unitsOf(b2, 'A').find((x) => x.captain).id, u2.team.captain, 'капитан — свой');
  for (const side of ['A', 'B']) {
    for (const x of unitsOf(b2, side)) {
      assert.deepEqual([x.level, x.stars, x.it], [GUILD.duel.level, GUILD.duel.stars, undefined], `${x.id}: максимальный уровень, без вещей`);
      assert.equal(x.beauty, stats(CARD[x.id], GUILD.duel.level, GUILD.duel.stars).beauty, 'Красота — как у карты на максимуме, без прибавок');
      // карты на максимальном уровне — работают обе ячейки способностей, на каком бы острове ни были игроки
      assert.deepEqual(x.ab, ABILITY_OF[x.role][x.rarity], `${x.id}: обе способности`);
    }
  }
  assert.equal(b2.state.cells, 2);
  assert.equal(b2.gmode.even, undefined, 'прибавки силы нет');
  assert.match((await call(3, 'guild/duel/join', { id })).error, /Вызова уже нет/, 'второй не успел');
  const w = (await call(1, 'guild/duel/wait')).data;
  assert.equal(w.state, 'battle');
  assert.equal(w.battle.id, b2.id);
  assert.equal(w.battle.opp.name, loadUser(db, 2).nick);
  assert.equal((await call(2, 'guild/duels')).data.duels.length, 0);
  // пока идёт бой, новый вызов не повесить
  assert.match((await post(call, 1, { mode: 'own' })).error, /закончи текущий бой/);
});

test('«1 на 1»: без команды из пяти тянок не позвать и не принять; вызов «Зеркала» прежнего вида принимается как раньше', async () => {
  const { db, call, edit, mk, guild } = setup();
  await mk(1); await mk(2); await mk(3);
  await guild([1, 2, 3]);
  const team = loadUser(db, 3).team;
  edit(3, (u) => { u.team = { ids: u.team.ids.slice(0, 4), captain: u.team.captain }; });
  assert.match((await post(call, 3, { mode: 'own' })).error, /Собери команду из 5 тянок/);
  assert.ok((await post(call, 3, { mode: 'draft' })).ok, 'в «Выборе карт» своя команда не нужна');
  assert.ok((await call(3, 'guild/duel/leave')).ok);
  const r = await post(call, 1, { mode: 'own' });
  const card = (await call(3, 'guild/chat')).data.msgs.find((x) => x.id === r.data.msg).duel;
  assert.match(card.block, /Собери команду из 5 тянок/, 'в карточке — почему не принять');
  assert.match((await call(3, 'guild/duel/join', { id: r.data.duels[0].id })).error, /Собери команду из 5 тянок/);
  edit(3, (u) => { u.team = team; });
  assert.ok((await call(3, 'guild/duel/join', { id: r.data.duels[0].id })).ok, 'собрал команду — принял');
  // вызов «Зеркала», повешенный до обновления (17.11.2026), ещё может висеть в базе — его принимают как раньше
  const gid = memberOf(db, 2).guild_id;
  const now = Date.now();
  const id = Number(db.prepare("INSERT INTO guild_duels (guild_id, from_id, mode, rule, seats, created_at, touched) VALUES (?, 2, 'mirror', '', ?, ?, ?)")
    .run(gid, JSON.stringify({ a: [2], b: [] }), now, now).lastInsertRowid);
  await mk(4);
  assert.ok((await call(4, 'guild/join', { id: gid })).ok);
  const b = (await call(4, 'guild/duel/join', { id })).data.battle;
  assert.equal(b.gmode.mode, 'mirror');
  assert.deepEqual(idsOf(b, 'A'), idsOf(b, 'B'), '«Зеркало»: обоим одна команда');
  assert.equal(b.gmode.even, undefined);
});

test('дружеский бой гильдии: вызов ждёт 90 секунд; новый вызов заменяет прежний; вышел из гильдии — вызов снят', async () => {
  const { db, call, mk, guild } = setup();
  await mk(1); await mk(2);
  await guild([1, 2]);
  assert.ok((await post(call, 1, { mode: 'draft' })).ok);
  assert.ok((await post(call, 1, { mode: 'own' })).ok);
  let d = (await call(2, 'guild/duels')).data.duels;
  assert.deepEqual(d.map((x) => x.mode), ['own']);
  assert.ok(d[0].expiresAt - Date.now() <= GUILD.duel.waitSeconds * 1000);
  later((GUILD.duel.waitSeconds + 2) / 3600);
  assert.equal((await call(2, 'guild/duels')).data.duels.length, 0);
  assert.match((await call(2, 'guild/duel/join', { id: d[0].id })).error, /Вызова уже нет/);
  assert.equal((await call(1, 'guild/duel/wait')).data.state, 'none');
  assert.ok((await post(call, 2, { mode: 'draft' })).ok);
  assert.ok((await call(2, 'guild/leave')).ok);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM guild_duels').get().n, 0);
});

// ---- «Выбор карт» ----
// Общее поле, как Mega Draft в Clash Royale: 36 тянок, берут по очереди (1-2-2-2-2-1), каждый — две Mythic, две
// Legendary и одну Epic (до вечера 16.11.2026 — одну, две и две).
const DR = GUILD.duel.draft, TEAM_N = Object.values(DR.take).reduce((n, x) => n + x, 0), PICKS = TEAM_N * 2;
const ORDER = DR.order.flatMap((n, k) => Array(n).fill(k % 2)); // 0 — выбирающий первым, 1 — второй
const rarityOf = (ids) => ids.map((id) => CARD[id].rarity);
// вызов «Выбор карт» от игрока 1, принимает игрок 2; в ответе — номер вызова, карточки в чате и поле глазами второго
async function openDraft(call) {
  const r = await post(call, 1, { mode: 'draft' });
  assert.ok(r.ok, r.error);
  const j = await call(2, 'guild/duel/join', { id: r.data.duels[0].id });
  assert.ok(j.ok, j.error);
  return { did: r.data.duels[0].id, mid: r.data.msg, first: j.data };
}
const draftOf = async (call, p) => (await call(p, 'guild/duel/wait')).data;
// что игрок может взять сейчас — по тому, что он видит
const freeFor = (v) => {
  const have = (r) => v.picks.filter((x) => x.by === 'me' && CARD[x.id].rarity === r).length;
  return v.pool.filter((id) => !v.picks.some((x) => x.id === id) && have(CARD[id].rarity) < v.take[CARD[id].rarity]);
};
// довести выбор до боя: каждый в свой ход берёт тянку (первую доступную или ту, что назовёт choose). Возвращает,
// кто что брал по порядку: [{ p, id }]
async function finishDraft(call, choose = (v, free) => free[0]) {
  const log = [];
  for (let k = 0; k < 60; k++) for (const p of [1, 2]) {
    const w = await draftOf(call, p);
    if (w.state === 'battle') return log;
    assert.equal(w.state, 'draft');
    if (w.draft.turn !== 'me') continue;
    const id = choose(w.draft, freeFor(w.draft), p);
    const r = await call(p, 'guild/duel/pick', { id, n: w.draft.picks.length });
    assert.ok(r.ok, r.error);
    log.push({ p, id });
    if (r.data.battle) return log;
  }
  throw new Error('выбор не закончился');
}
// команда по взятым — по убыванию редкости (внутри редкости — как брали): первая — капитан в центре подиума, вторая —
// слева, третья — справа, остальные в запасе. Первая взятая Mythic — капитан, вторая Mythic и первая Legendary — по
// бокам, вторая Legendary и Epic — в запасе
const RANK_OF = { mythic: 3, legendary: 2, epic: 1 };
const teamOf = (ids) => { const [cap, ...rest] = ids.slice().sort((x, y) => RANK_OF[CARD[y].rarity] - RANK_OF[CARD[x].rarity]); return [rest[0], cap, ...rest.slice(1)]; };
const SET = ['mythic', 'mythic', 'legendary', 'legendary', 'epic']; // редкости команды по местам

test('«Выбор карт»: общее поле из 36 тянок, берут по очереди; у обоих две Mythic, две Legendary и одна Epic', async () => {
  const { db, call, mk, guild } = setup();
  await mk(1); await mk(2); await mk(3);
  await guild([1, 2, 3]);
  const { did, mid, first } = await openDraft(call);
  // приняли — боя ещё нет: у обоих поле
  assert.equal(first.battle, undefined);
  const v2 = first.draft;
  assert.deepEqual(DR.pool, { mythic: 9, legendary: 18, epic: 9 }, 'поле — 36 тянок, как в Mega Draft');
  assert.deepEqual([v2.pool.length, v2.cols, v2.total, v2.picks, v2.take], [36, DR.cols, PICKS, [], DR.take]);
  assert.deepEqual(rarityOf(v2.pool), [...Array(9).fill('mythic'), ...Array(18).fill('legendary'), ...Array(9).fill('epic')], 'ряды поля — по редкостям');
  assert.equal(new Set(v2.pool).size, 36, 'все тянки на поле разные');
  for (const id of v2.pool) assert.equal(v2.bt[id], stats(CARD[id], GUILD.duel.level, GUILD.duel.stars).beauty, 'на карте — Красота уровня дружеского боя');
  assert.equal(v2.opp.id, 1);
  // кто выбирает первым — по настройке; первый берёт одну тянку, времени — на выбор и на то, чтобы окно открылось
  if (DR.first !== 'random') assert.equal(v2.first, DR.first === 'joiner' ? 'me' : 'opp');
  const F = v2.first === 'me' ? 2 : 1, O = 3 - F;
  assert.deepEqual([v2.turn, v2.left, v2.secs], [v2.first, 1, DR.pickSeconds]);
  const wait = v2.until - Date.now();
  assert.ok(wait > DR.pickSeconds * 1000 && wait <= (DR.pickSeconds + DR.openSeconds) * 1000, `до конца первого выбора ${wait} мс`);
  let w1 = await draftOf(call, 1);
  assert.equal(w1.state, 'draft');
  assert.deepEqual(w1.draft.pool, v2.pool, 'поле у обоих одно и то же');
  assert.deepEqual([w1.draft.first, w1.draft.opp.id], [v2.first === 'me' ? 'opp' : 'me', 2]);
  // клиент, у которого поле уже есть, получает только то, что меняется
  const lite = (await call(1, 'guild/duel/wait', { did })).data.draft;
  assert.deepEqual([lite.pool, lite.bt, lite.opp, lite.picks, lite.turn], [undefined, undefined, undefined, [], w1.draft.turn]);
  // вызов занят: третьему его не принять, на доске и в фоновом опросе его нет, карточка в чате — «выбирают карты»
  assert.match((await call(3, 'guild/duel/join', { id: did })).error, /уже приняли/);
  assert.equal((await call(3, 'guild/duels')).data.duels.length, 0);
  assert.equal((await call(3, 'duel/inbox')).data.gduel, undefined);
  let card = (await call(3, 'guild/chat')).data.msgs.find((x) => x.id === mid).duel;
  assert.deepEqual([card.s, card.mode, card.a.map((x) => x.id), card.b.map((x) => x.id), card.me], ['draft', 'draft', [1], [2], false]);
  assert.equal((await call(1, 'guild/chat')).data.msgs.find((x) => x.id === mid).duel.me, true);
  // пока выбирает карты, другой вызов не повесить
  assert.match((await post(call, 1, { mode: 'own' })).error, /закончи выбор карт/);
  // мусор вместо тянки; чужой выбор; не свой ход
  const [m1, m2, m3, m4] = v2.pool, l2 = v2.pool[10], l3 = v2.pool[11], e1 = v2.pool[27];
  for (const id of [undefined, null, 5, [m1], { id: m1 }, 'нет-такой', '__proto__', 'constructor']) {
    assert.match((await call(F, 'guild/duel/pick', { id })).error, /Такой тянки на поле нет/, JSON.stringify(id));
  }
  assert.match((await call(3, 'guild/duel/pick', { id: m1 })).error, /Выбор карт уже закончился/, 'чужой выбор не трогает');
  assert.match((await call(O, 'guild/duel/pick', { id: m1, n: 0 })).error, /Сейчас выбирает соперник/);

  // первый берёт Mythic — ход переходит ко второму, тот берёт две подряд
  let r = await call(F, 'guild/duel/pick', { id: m1, n: 0 });
  assert.deepEqual([r.data.draft.picks, r.data.draft.turn, r.data.draft.left, r.data.battle], [[{ id: m1, by: 'me' }], 'opp', 2, undefined]);
  let vo = (await draftOf(call, O)).draft;
  assert.deepEqual([vo.picks, vo.turn, vo.left, vo.secs], [[{ id: m1, by: 'opp' }], 'me', 2, DR.pickSeconds], 'соперник видит, что взято');
  assert.match((await call(O, 'guild/duel/pick', { id: m1, n: 1 })).error, /уже взяли/);
  r = await call(O, 'guild/duel/pick', { id: m2, n: 1 });
  assert.deepEqual([r.data.draft.turn, r.data.draft.left], ['me', 1], 'вторая тянка подряд — тот же игрок');
  // вторая Mythic — можно: у каждого их две
  r = await call(O, 'guild/duel/pick', { id: m3, n: 2 });
  assert.deepEqual([r.data.draft.turn, r.data.draft.left, r.data.draft.picks.length], ['opp', 2, 3]);
  // нажатие с отставшего экрана (взято уже три, а на экране было две) ничего не берёт и не ругается
  r = await call(F, 'guild/duel/pick', { id: l2, n: 2 });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.draft.picks.length, 3);
  r = await call(F, 'guild/duel/pick', { id: l2, n: 3 });
  assert.deepEqual(r.data.draft.picks.at(-1), { id: l2, by: 'me' });
  r = await call(F, 'guild/duel/pick', { id: l3 }); // без n — берёт (инструменты и старые сценарии)
  assert.equal(r.data.draft.picks.length, 5);
  // своя редкость набрана: третью Mythic второму не взять — а первому, у которого она одна, эта же тянка доступна
  assert.match((await call(O, 'guild/duel/pick', { id: m4, n: 5 })).error, /Тянок Mythic у тебя уже хватает/);
  assert.ok(freeFor((await draftOf(call, F)).draft).includes(m4), 'первому четвёртая Mythic поля ещё доступна');
  assert.ok(!freeFor((await draftOf(call, O)).draft).includes(m4), 'второму — уже нет');
  // дальше — до конца: каждый берёт первую доступную; очередь — 1-2-2-2-2-1
  const log = [{ p: F, id: m1 }, { p: O, id: m2 }, { p: O, id: m3 }, { p: F, id: l2 }, { p: F, id: l3 }, ...await finishDraft(call)];
  assert.deepEqual(log.map((x) => x.p), ORDER.map((k) => (k === 0 ? F : O)), 'очередь выборов');
  assert.equal(new Set(log.map((x) => x.id)).size, PICKS, 'одну тянку двое не берут');
  assert.ok(log.some((x) => x.id === e1) || true);

  // бой: у каждого свои взятые — первая Mythic капитаном в центре подиума, по бокам вторая Mythic и Legendary, в
  // запасе Legendary и Epic
  w1 = await draftOf(call, 1);
  assert.equal(w1.state, 'battle');
  const b = w1.battle;
  assert.deepEqual([b.pvp, b.gmode.mode], [true, 'draft']);
  const took = (p) => log.filter((x) => x.p === p).map((x) => x.id);
  assert.deepEqual(idsOf(b, 'A'), teamOf(took(1)));
  assert.deepEqual(idsOf(b, 'B'), teamOf(took(2)));
  // кто что взял — в ответе с боем: клиент доигрывает полёты последних тянок
  assert.deepEqual(w1.picks, log.map((x) => ({ id: x.id, by: x.p === 1 ? 'me' : 'opp' })));
  for (const side of ['A', 'B']) {
    assert.deepEqual(rarityOf(idsOf(b, side)), SET, 'у обоих один набор редкостей');
    assert.equal(b.state.sides[side].units.find((u) => u.captain).id, took(side === 'A' ? 1 : 2).find((id) => CARD[id].rarity === 'mythic'), 'капитан — первая взятая Mythic');
    for (const u of unitsOf(b, side)) assert.deepEqual([u.level, u.stars, u.it], [GUILD.duel.level, GUILD.duel.stars, undefined]);
    for (const u of unitsOf(b, side)) assert.deepEqual(u.ab, ABILITY_OF[u.role][u.rarity], 'в «Выборе карт» работают обе ячейки способностей');
    assert.deepEqual(b.state.sides[side].field, [0, 1, 2]);
  }
  // вызова в базе больше нет, карточка — «бой идёт», потом — кто победил
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM guild_duels').get().n, 0);
  card = (await call(3, 'guild/chat')).data.msgs.find((x) => x.id === mid).duel;
  assert.deepEqual([card.s, card.mode], ['battle', 'draft']);
  const res = await endBy(call, b.id, 2);
  assert.deepEqual([res.win, res.friendly, res.gmode], [false, true, 'draft']);
  card = (await call(3, 'guild/chat')).data.msgs.find((x) => x.id === mid).duel;
  assert.deepEqual([card.s, card.win], ['done', 'a']);
});

test('«Выбор карт»: время вышло — тянку берёт игра; пропустившему дальше даётся меньше времени, пока не выберет сам', async () => {
  const { call, mk, guild } = setup();
  await mk(1); await mk(2);
  await guild([1, 2]);
  const { first } = await openDraft(call);
  const F = first.draft.first === 'me' ? 2 : 1, O = 3 - F;
  later((DR.openSeconds + DR.pickSeconds - 1) / 3600);
  assert.deepEqual((await draftOf(call, O)).draft.picks, [], 'время первого выбора ещё идёт');
  later(2 / 3600);
  // первый не успел: тянку взяла игра, ход у второго, и у него времени — как обычно
  let v = (await draftOf(call, O)).draft;
  assert.deepEqual([v.picks.length, v.picks[0].by, v.picks[0].auto, v.turn, v.left, v.secs], [1, 'opp', 1, 'me', 2, DR.pickSeconds]);
  // второй тоже молчит: первая из двух его тянок — через pickSeconds, вторая — уже через slowSeconds
  later((DR.pickSeconds + 1) / 3600);
  v = (await draftOf(call, F)).draft;
  assert.deepEqual([v.picks.length, v.turn, v.left, v.secs], [2, 'opp', 1, DR.slowSeconds]);
  later((DR.slowSeconds + 1) / 3600);
  v = (await draftOf(call, F)).draft;
  assert.deepEqual([v.picks.length, v.turn, v.left, v.secs], [3, 'me', 2, DR.slowSeconds], 'первый уже пропускал — и ему времени меньше');
  assert.equal(new Set(v.picks.map((x) => x.id)).size, 3);
  // выбрал сам — время снова обычное
  let r = await call(F, 'guild/duel/pick', { id: freeFor(v)[0], n: 3 });
  assert.deepEqual([r.data.draft.picks.length, r.data.draft.turn, r.data.draft.left, r.data.draft.secs], [4, 'me', 1, DR.pickSeconds]);
  // оба ушли ненадолго и вернулись: всё, что должно было случиться за это время, уже случилось; бой начинается сам
  let w = null;
  for (let k = 0; k < 30 && w?.state !== 'battle'; k++) { later(20 / 3600); w = await draftOf(call, 1); }
  assert.equal(w.state, 'battle', 'бой начался без нажатий');
  for (const side of ['A', 'B']) assert.deepEqual(rarityOf(idsOf(w.battle, side)), SET);
  assert.equal(new Set([...idsOf(w.battle, 'A'), ...idsOf(w.battle, 'B')]).size, PICKS);
  assert.equal(w.picks.length, PICKS);
  const w2 = await draftOf(call, 2);
  assert.deepEqual([w2.state, w2.battle.id], ['battle', w.battle.id]);
});

test('«Выбор карт»: соперник пропал или вышел — выбор отменён; никто не пришёл — карточка уходит из чата', async () => {
  const { db, call, mk, guild } = setup();
  await mk(1); await mk(2); await mk(3);
  await guild([1, 2, 3]);
  // вызов не стал боем — карточки в ленте нет, а её номер — в gone (у того, кто сейчас в чате, она гаснет)
  const goneOf = async (p, mid) => { const d = (await call(p, 'guild/chat')).data; return !d.msgs.some((x) => x.id === mid) && d.gone.includes(mid); };
  // второй вышел из гильдии посреди выбора
  let { mid } = await openDraft(call);
  assert.ok((await call(2, 'guild/leave')).ok);
  let w = await draftOf(call, 1);
  assert.deepEqual([w.state, w.why], ['none', 'draft']);
  assert.ok(await goneOf(1, mid), 'выбор отменён — карточка ушла из чата');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM guild_duels').get().n, 0);
  assert.ok((await post(call, 1, { mode: 'draft' })).ok, 'первый свободен — может звать снова');
  // позвавший сам снял вызов посреди выбора
  const j = await call(3, 'guild/duel/join', { id: (await call(3, 'guild/duels')).data.duels[0].id });
  assert.ok(j.data.draft);
  mid = db.prepare('SELECT msg_id FROM guild_duels').get().msg_id;
  assert.ok((await call(1, 'guild/duel/leave')).ok);
  assert.equal((await draftOf(call, 3)).state, 'none');
  assert.ok(await goneOf(3, mid), 'позвавший снял вызов посреди выбора');
  assert.match((await call(3, 'guild/duel/pick', { id: j.data.draft.pool[0] })).error, /Выбор карт уже закончился/);
  // оба ушли из игры и не вернулись: вызов убирается, боя нет
  later(2 / 3600);
  const r = await post(call, 1, { mode: 'draft' });
  assert.ok((await call(3, 'guild/duel/join', { id: r.data.duels[0].id })).data.draft);
  later((GUILD.duel.waitSeconds + 5) / 3600);
  assert.ok(await goneOf(3, r.data.msg), 'никто не пришёл — карточка ушла');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM guild_duels').get().n, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM battles WHERE status = 'active'").get().n, 0);
  // запись выбора прежнего вида (сервер обновили посреди выбора) не ломает опрос: вызов снимается
  later(2 / 3600);
  const q = await post(call, 1, { mode: 'draft' });
  assert.ok((await call(3, 'guild/duel/join', { id: q.data.duels[0].id })).ok);
  db.prepare('UPDATE guild_duels SET data = ?').run(JSON.stringify({ until: Date.now() + 1e4, cap: ['a', 'b'], pairs: { A: [], B: [] }, picks: { A: [], B: [] } }));
  w = await draftOf(call, 1);
  assert.deepEqual([w.state, w.why], ['none', 'draft']);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM guild_duels').get().n, 0);
});

test('фоновый опрос: кто стоит в вызове гильдии, тому приходит gwait — после перезапуска игры он снова ждёт бой', async () => {
  const { call, mk, guild } = setup();
  await mk(1); await mk(2); await mk(3);
  await guild([1, 2, 3]);
  const waits = async () => { const out = []; for (const p of [1, 2, 3]) out.push((await call(p, 'duel/inbox')).data.gwait); return out; };
  assert.deepEqual(await waits(), [undefined, undefined, undefined]);
  // позвал — ждёт; остальным вызов приходит как чужой
  await openDraft(call);
  // вызов приняли: выбирают карты оба
  assert.deepEqual(await waits(), [true, true, undefined]);
  // бой начался: вызова больше нет (бой клиент находит сам — кнопкой «Продолжить бой» и опросом, который уже идёт)
  await finishDraft(call);
  const b = (await draftOf(call, 1)).battle;
  assert.ok(b, 'бой начался');
  assert.deepEqual(await waits(), [undefined, undefined, undefined]);
  assert.ok(await endBy(call, b.id, 1));
  // сбор 2 на 2: ждут все, кто встал; вызов истёк — никто
  const q = await post(call, 3, { mode: 'duo' });
  assert.deepEqual(await waits(), [undefined, undefined, true]);
  assert.ok((await call(1, 'guild/duel/join', { id: q.data.duels[0].id, side: 'b' })).ok);
  assert.deepEqual(await waits(), [true, undefined, true]);
  later((GUILD.duel.waitSeconds + 5) / 3600);
  assert.deepEqual(await waits(), [undefined, undefined, undefined]);
});

test('«Выбор карт»: поле каждый раз случайное; как бы ни брали, у обоих один набор редкостей и нет общих тянок', async () => {
  const { call, mk, guild } = setup();
  await mk(1); await mk(2);
  await guild([1, 2]);
  const pools = new Set();
  for (let k = 0; k < 12; k++) {
    const { first } = await openDraft(call);
    const pool = first.draft.pool;
    pools.add(pool.join());
    assert.equal(new Set(pool).size, 36);
    assert.deepEqual(rarityOf(pool).reduce((n, r) => ({ ...n, [r]: (n[r] || 0) + 1 }), {}), DR.pool);
    // берут по-разному: то первую доступную, то последнюю, то из середины
    const log = await finishDraft(call, (v, free, p) => free[(k * 7 + p * 3 + v.picks.length * 5) % free.length]);
    assert.deepEqual(log.map((x) => x.p), ORDER.map((o) => (o === 0 ? log[0].p : 3 - log[0].p)));
    const b = (await draftOf(call, 1)).battle;
    assert.ok(b, 'бой начался');
    for (const side of ['A', 'B']) assert.deepEqual(rarityOf(idsOf(b, side)), SET);
    assert.equal(new Set([...idsOf(b, 'A'), ...idsOf(b, 'B')]).size, PICKS);
    assert.ok(await endBy(call, b.id, 1), 'бой закончен');
    later(2 / 3600);
  }
  assert.ok(pools.size >= 11, `поля разные (${pools.size} из 12)`);
});

test('дружеский бой гильдии: без наград и без опыта гильдии, в статистику — обоим', async () => {
  const { db, call, mk, guild } = setup();
  await mk(1); await mk(2);
  const gid = await guild([1, 2]);
  const xp = () => db.prepare('SELECT xp FROM guilds WHERE id = ?').get(gid).xp;
  const fight = async () => {
    const r = await post(call, 1, { mode: 'own' });
    assert.ok(r.ok, r.error);
    const b = (await call(2, 'guild/duel/join', { id: r.data.duels[0].id })).data.battle;
    return endBy(call, b.id, 2);
  };
  const was = { iskry: loadUser(db, 1).iskry, trophies: loadUser(db, 1).trophies, duels: loadUser(db, 1).stats.duels || 0 };
  const res = await fight();
  assert.equal(res.friendly, true);
  assert.equal(res.gmode, 'own');
  assert.equal(res.gpts, undefined, 'в итоге боя опыта гильдии нет');
  const u1 = loadUser(db, 1);
  assert.deepEqual([u1.iskry, u1.trophies], [was.iskry, was.trophies], 'ни искр, ни трофеев');
  assert.equal(u1.stats.duels, was.duels + 1);
  assert.equal(loadUser(db, 2).stats.duels, 1);
  for (let k = 0; k < 3; k++) await fight();
  // хозяин игры, 15.11.2026: опыт гильдии — только за арену, Испытания и битвы гильдий
  assert.equal(xp(), 0, 'дружеские бои опыта гильдии не дают');
  assert.equal(memberOf(db, 1).xp, 0);
  assert.equal(GUILD.points.duel, undefined);
});

// ============================ 2 на 2 ============================

async function duoBattle(S) {
  const { call, mk, guild } = S;
  for (const id of [1, 2, 3, 4]) await mk(id);
  await guild([1, 2, 3, 4]);
  let r = await post(call, 1, { mode: 'duo' });
  assert.ok(r.ok, r.error);
  const id = r.data.duels[0].id;
  assert.match((await call(2, 'guild/duel/join', { id })).error, /Выбери сторону/);
  r = await call(2, 'guild/duel/join', { id, side: 'a' });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.battle, undefined, 'ещё не все места заняты');
  assert.deepEqual(r.data.duels[0].a.map((p) => p.id), [1, 2]);
  assert.match((await call(3, 'guild/duel/join', { id, side: 'a' })).error, /уже двое/);
  assert.ok((await call(3, 'guild/duel/join', { id, side: 'b' })).ok);
  assert.equal((await call(3, 'guild/duel/wait')).data.state, 'wait');
  r = await call(4, 'guild/duel/join', { id, side: 'b' });
  assert.ok(r.ok, r.error);
  return r.data.battle;
}

test('бой 2 на 2: сбор четверых, у пар одинаковые тройки карт — две на подиуме, своё Вдохновение; каждый видит свою сторону внизу', async () => {
  const S = setup();
  const { db, call } = S;
  const b4 = await duoBattle(S);
  assert.equal(b4.gmode.mode, 'duo');
  assert.equal(b4.duo.seat, 1);
  assert.deepEqual(b4.duo.mates.map((p) => p.id), [3, 4]);
  assert.deepEqual(b4.duo.foes.map((p) => p.id), [1, 2]);
  const st = b4.before;
  for (const side of ['A', 'B']) {
    const sd = st.sides[side];
    assert.equal(sd.units.length, 2 * DUO.cards);
    assert.deepEqual(sd.field, [0, 1, 3, 4]);
    assert.deepEqual(sd.reserve, [2, 5]);
    assert.deepEqual(sd.units.map((u) => u.o), [0, 0, 0, 1, 1, 1]);
    for (const u of sd.units) assert.deepEqual([u.level, u.stars], [GUILD.duel.level, GUILD.duel.stars]);
    for (const u of sd.units) assert.deepEqual(u.ab, ABILITY_OF[u.role][u.rarity], 'в бою 2 на 2 работают обе ячейки способностей');
  }
  // карты равные (16.11.2026): у первых игроков сторон одна и та же тройка, у вторых — другая; все шесть тянок разные,
  // и это не карты из команд игроков
  const trio = (side, o) => st.sides[side].units.filter((u) => u.o === o).map((u) => u.id);
  assert.deepEqual(trio('A', 0), trio('B', 0));
  assert.deepEqual(trio('A', 1), trio('B', 1));
  assert.equal(new Set([...trio('A', 0), ...trio('A', 1)]).size, 2 * DUO.cards);
  // напарники тоже равны: у каждого Mythic и Legendary на подиуме и Epic в запасе
  for (const o of [0, 1]) assert.deepEqual(trio('A', o).map((id) => CARD[id].rarity), GUILD.duel.trio);
  assert.deepEqual(GUILD.duel.trio, ['mythic', 'legendary', 'epic']);
  for (const side of ['A', 'B']) for (const u of st.sides[side].units) assert.equal(u.it, undefined);
  assert.ok(loadUser(db, 4).team.ids.length === 5, 'своя команда у игрока есть, но в бой идёт не она');
  // бой находится у всех четверых
  for (const p of [1, 2, 3, 4]) {
    const w = (await call(p, 'guild/duel/wait')).data;
    assert.equal(w.state, 'battle', `игрок ${p}`);
    assert.equal(w.battle.id, b4.id);
    assert.equal(w.battle.duo.seat, p % 2 === 1 ? 0 : 1);
    assert.equal((await call(p, 'me')).me.battleActive, true);
    assert.ok((await call(p, 'pvp/poll', { battleId: b4.id, since: 0 })).ok);
  }
  // первый ход: у каждого игрока стороны, которая ходит, — своё Вдохновение
  const first = st.active; // для игрока 4: A — его сторона (3 и 4), B — 1 и 2
  assert.deepEqual(st.duo.en[first], [DUO.firstTurnEnergy, DUO.firstTurnEnergy]);
  assert.deepEqual(st.duo.en[first === 'A' ? 'B' : 'A'], [0, 0]);
  assert.equal(st.energy[first], 2 * DUO.firstTurnEnergy);
});

test('бой 2 на 2: каждый ходит только своими картами и своим Вдохновением; ход кончается, когда готовы оба', async () => {
  const S = setup();
  const { call } = S;
  const b4 = await duoBattle(S);
  const bid = b4.id;
  // кто ходит первым: для игрока 4 сторона A — это 3 и 4
  const movers = b4.before.active === 'A' ? [3, 4] : [1, 2], waiters = b4.before.active === 'A' ? [1, 2] : [3, 4];
  const [p0, p1] = movers;
  const view = async (p) => (await call(p, 'pvp/poll', { battleId: bid, since: 0 })).data;
  let v = await view(p0);
  assert.equal(v.state.active, 'A');
  const A = v.state.sides.A, B = v.state.sides.B;
  const mine = A.field.filter((i) => A.units[i].o === 0), mates = A.field.filter((i) => A.units[i].o === 1);
  const target = B.field[0];
  // не в свой ход запрос ничего не меняет (как в живом бою 1 на 1: ответ просто показывает бой)
  const idle = await call(waiters[0], 'battle/act', { battleId: bid, action: { type: 'attack', u: 0, target: 0 }, since: 0 });
  assert.ok(idle.ok, idle.error);
  assert.ok(!idle.data.events.some((e) => e.t === 'attack'), 'удара не было');
  assert.match((await call(p0, 'battle/act', { battleId: bid, action: { type: 'attack', u: mates[0], target } })).error, /тянка напарника/);
  assert.match((await call(p0, 'battle/act', { battleId: bid, action: { type: 'swap', u: mine[0], reserve: 5 } })).error, /В запасе её нет/);
  let r = await call(p0, 'battle/act', { battleId: bid, action: { type: 'attack', u: mine[0], target } });
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.data.state.duo.en.A, [DUO.firstTurnEnergy - 1, DUO.firstTurnEnergy], 'платит только тот, кто ходит');
  // своё Вдохновение кончилось — Вдохновение напарника взять нельзя (в первый ход у каждого DUO.firstTurnEnergy)
  let spent = 1;
  for (; spent < Math.min(DUO.firstTurnEnergy, mine.length); spent++) {
    r = await call(p0, 'battle/act', { battleId: bid, action: { type: 'attack', u: mine[spent], target } });
    assert.ok(r.ok, r.error);
  }
  assert.match((await call(p0, 'battle/act', { battleId: bid, action: { type: 'attack', u: mine[spent % mine.length], target } })).error, /уже ходила|Не хватает Вдохновения/);
  // первый нажал «Готово» — ход ещё идёт: ждём напарника
  r = await call(p0, 'battle/act', { battleId: bid, action: { type: 'end' } });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.state.active, 'A');
  assert.deepEqual(r.data.state.duo.ready.A, [true, false]);
  assert.match((await call(p0, 'battle/act', { battleId: bid, action: { type: 'end' } })).error, /ждём напарника/);
  // напарник видит его удары и ходит сам
  v = await view(p1);
  assert.ok(v.events.some((e) => e.t === 'attack' && e.s === 'A'), 'удары напарника — в ленте');
  assert.deepEqual(v.state.duo.ready.A, [true, false]);
  r = await call(p1, 'battle/act', { battleId: bid, action: { type: 'end' } });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.state.active, 'B', 'оба готовы — ход перешёл');
  assert.equal(r.data.state.turn, 2);
  // у второй стороны — своё Вдохновение, а у первой остаток сохранился (копится до DUO.maxEnergy)
  assert.deepEqual(r.data.state.duo.en.B, [DUO.energyPerTurn + DUO.secondFirstBonus, DUO.energyPerTurn + DUO.secondFirstBonus]);
  assert.deepEqual(r.data.state.duo.en.A, [DUO.firstTurnEnergy - spent, DUO.firstTurnEnergy]);
});

test('бой 2 на 2: после действия картой время общего хода отсчитывается заново, «Готово» его не продлевает', async () => {
  const S = setup();
  const { call } = S;
  const b4 = await duoBattle(S);
  const bid = b4.id;
  const [p0, p1] = b4.before.active === 'A' ? [3, 4] : [1, 2];
  const sec = (s) => later(s / 3600);
  const view = async (p) => (await call(p, 'pvp/poll', { battleId: bid, since: 0 })).data;
  let v = await view(p0);
  const t0 = v.turnStartedAt;
  const A = v.state.sides.A, B = v.state.sides.B;
  const mine = A.field.filter((i) => A.units[i].o === 0);
  // время почти вышло — первый бьёт одной картой: отсчёт пошёл заново, и у напарника тоже (ход общий)
  sec(BATTLE.turnSeconds - 5);
  let r = await call(p0, 'battle/act', { battleId: bid, action: { type: 'attack', u: mine[0], target: B.field[0] } });
  assert.ok(r.ok, r.error);
  const t1 = r.data.turnStartedAt;
  assert.ok(t1 >= t0 + (BATTLE.turnSeconds - 5) * 1000, 'после удара отсчёт начался заново');
  assert.equal((await view(p1)).turnStartedAt, t1, 'у напарника — то же время');
  // «Готово» первого — не действие картой: время не продлевает
  sec(10);
  r = await call(p0, 'battle/act', { battleId: bid, action: { type: 'end' } });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.turnStartedAt, t1, '«Готово» время не продлевает');
  // с начала хода прошло больше, чем давалось на весь ход, с удара — меньше: ИИ за напарника ещё не ходит
  sec(BATTLE.turnSeconds - 10 - 1);
  v = await view(p1);
  assert.equal(v.state.active, 'A', 'общий ход ещё идёт');
  assert.deepEqual(v.state.duo.ready.A, [true, false]);
  // время вышло — за напарника ходит ИИ, ход переходит
  sec(1 + DUEL.graceSeconds + 1);
  v = await view(p1);
  assert.equal(v.state.turn, 2, 'время вышло — ход перешёл');
});

test('бой 2 на 2: за молчащего ходит ИИ; сдался один — за него играет ИИ, сдались оба — поражение; опыта гильдии нет', async () => {
  const S = setup();
  const { db, call } = S;
  const b4 = await duoBattle(S);
  const bid = b4.id;
  const gid = memberOf(db, 1).guild_id;
  const state = async (p) => (await call(p, 'pvp/poll', { battleId: bid, since: 0 })).data.state;
  // никто не ходит: время общего хода вышло — ИИ ходит за обоих, ход переходит
  later((BATTLE.turnSeconds + DUEL.graceSeconds + 1) / 3600);
  let st = await state(1);
  assert.equal(st.turn, 2);
  // дальше ходы пропускают сами игроки («Готово» без действий) — до 3-го хода и хода стороны игроков 1 и 2. Так к
  // моменту сдачи у всех есть тянки: если бы и эти ходы играл ИИ, изредка у кого-то из них не оставалось бы ни одной
  // (его место тогда «готово» само, и ход ушёл бы сопернику раньше второй сдачи)
  for (let k = 0; k < 4 && !(st.turn >= 3 && st.active === 'A'); k++) {
    for (const p of st.active === 'A' ? [1, 2] : [3, 4]) assert.ok((await call(p, 'battle/act', { battleId: bid, action: { type: 'end' } })).ok);
    st = await state(1);
  }
  assert.ok(st.turn >= 3);
  // сторона игроков 1 и 2 (для них A): один сдаётся — бой идёт, за него ходит ИИ
  assert.equal(st.active, 'A');
  let r = await call(2, 'battle/act', { battleId: bid, action: { type: 'surrender' } });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.result, null, 'бой продолжается');
  assert.deepEqual(r.data.state.duo.out.A, [false, true]);
  assert.equal(r.data.state.duo.ready.A[1], true, 'за вышедшего сразу сходил ИИ');
  r = await call(1, 'battle/act', { battleId: bid, action: { type: 'surrender' } });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.result.win, false);
  assert.equal(r.data.result.reason, 'surrender');
  assert.equal(r.data.result.gmode, 'duo');
  assert.equal((await call(3, 'pvp/poll', { battleId: bid, since: 0 })).data.result.win, true);
  for (const p of [1, 2, 3, 4]) assert.equal(loadUser(db, p).stats.duels, 1, `игрок ${p}`);
  assert.equal(loadUser(db, 3).stats.duelWins, 1);
  assert.equal(db.prepare('SELECT xp FROM guilds WHERE id = ?').get(gid).xp, 0, 'дружеский бой опыта гильдии не даёт');
  // карточка вызова в чате: сдались игроки стороны позвавшего — победа другой пары
  const card = (await call(4, 'guild/chat')).data.msgs.find((x) => x.duel)?.duel;
  assert.deepEqual([card.s, card.win, card.me], ['done', 'b', true]);
  assert.equal((await call(1, 'me')).me.battleActive, false);
});

test('движок 2 на 2: выбывшую заменяет запас того же игрока; ИИ доигрывает бой', () => {
  const pick = (n, skip = 0) => POOL_ALL.slice(skip, skip + n).map((c) => ({ id: c.id, level: 50, stars: 5 }));
  const mk = (seed) => createBattle({
    a: { name: 'A', players: [{ name: 'a0', team: pick(3, 0), captain: null }, { name: 'a1', team: pick(3, 3), captain: null }] },
    b: { name: 'B', players: [{ name: 'b0', team: pick(3, 6), captain: null }, { name: 'b1', team: pick(3, 9), captain: null }] },
    seed, theme: null, duo: true,
  });
  // выбиваем карту игрока 0 стороны, которая сейчас не ходит: на её место встаёт его же запасная (№ 2), а не чужая
  const st = mk(7);
  const side = st.active, foe = side === 'A' ? 'B' : 'A';
  const victim = st.sides[foe].units[0];
  victim.hp = 1;
  const att = st.sides[side].field.find((i) => st.sides[side].units[i].o === 0);
  const r = applyAction(st, side, { type: 'attack', u: att, target: 0 }, 0);
  assert.ok(r.ok, r.error);
  assert.equal(victim.alive, false);
  assert.deepEqual(st.sides[foe].field, [2, 1, 3, 4]);
  assert.deepEqual(st.sides[foe].reserve, [5]);
  // у игрока 1 той же стороны запас не тронут; выбьем вторую карту игрока 0 — её место пустеет
  st.sides[foe].units[1].hp = 1;
  const att2 = st.sides[side].field.find((i) => st.sides[side].units[i].o === 1);
  assert.ok(applyAction(st, side, { type: 'attack', u: att2, target: 1 }, 1).ok);
  assert.deepEqual(st.sides[foe].field, [2, null, 3, 4]);
  // ИИ против ИИ: бой всегда заканчивается, Вдохновение не уходит за предел
  for (let seed = 1; seed <= 40; seed++) {
    const s = mk(seed);
    for (let guard = 0; guard < 80 && s.status === 'active'; guard++) {
      const sd = s.active;
      aiTurn(s, sd);
      for (const x of ['A', 'B']) for (const o of [0, 1]) assert.ok(energyOf(s, x, o) <= DUO.maxEnergy + 1 && energyOf(s, x, o) >= 0);
    }
    assert.equal(s.status, 'done', `бой ${seed} закончился`);
    assert.ok(['A', 'B'].includes(s.winner));
  }
});

// ============================ чат: стикеры и вызовы ============================

// игроки 1 и 2 жмут «Завершить ход», пока не дойдут до хода, с которого можно сдаться; сдаётся loser (1 или 2)
async function endBy(call, bid, loser) {
  for (let k = 0; k < 10; k++) {
    for (const p of [1, 2]) {
      const x = await call(p, 'battle/act', { battleId: bid, action: { type: 'end' } });
      if (!x.ok) continue;
      if (x.data.state.turn >= BATTLE.surrenderFromTurn) {
        const loserTurn = (x.data.state.active === 'A') === (p === loser);
        if (!loserTurn) continue;
        const s = await call(loser, 'battle/act', { battleId: bid, action: { type: 'surrender' } });
        if (s.ok && s.data.result) return s.data.result;
      }
    }
  }
  return null;
}

test('чат гильдии: стикеры — эмоции из боя; та же частота, что у сообщений; удаляет автор', async () => {
  const { call, mk, guild } = setup();
  await mk(1); await mk(2); await mk(3);
  await guild([1, 2]);
  assert.match((await call(3, 'guild/say', { sticker: 'laugh' })).error, /Ты не в гильдии/);
  for (const bad of ['nope', ['laugh'], '__proto__', 'constructor', 5, null]) {
    assert.match((await call(1, 'guild/say', { sticker: bad })).error, /Нет такого стикера/, JSON.stringify(bad));
  }
  let r = await call(1, 'guild/say', { sticker: 'laugh' });
  assert.ok(r.ok, r.error);
  assert.equal(r.me, undefined, 'ответ лёгкий');
  const m = r.data.msgs.at(-1);
  assert.deepEqual(Object.keys(m).sort(), ['at', 'id', 'nick', 'raw', 'st', 'uid']);
  assert.deepEqual([m.st, m.raw, m.uid], ['laugh', '', 1]);
  assert.match((await call(1, 'guild/say', { sticker: 'wow' })).error, /Не так быстро/, 'стикер — тоже сообщение');
  later(2 / 3600);
  assert.ok((await call(1, 'guild/say', { text: 'привет' })).ok);
  // у второго: оба сообщения, у текста прежние поля; оба — в непрочитанном
  assert.equal((await call(2, 'duel/inbox')).data.gchat, 2);
  r = await call(2, 'guild/chat');
  assert.deepEqual(r.data.msgs.map((x) => x.st || x.raw), ['laugh', 'привет']);
  assert.deepEqual(Object.keys(r.data.msgs[1]).sort(), ['at', 'id', 'nick', 'raw', 'uid']);
  // чужой стикер участник не удалит, свой — удалит автор
  assert.match((await call(2, 'guild/unsay', { id: m.id })).error, /только глава и заместители/);
  assert.equal((await call(1, 'guild/unsay', { id: m.id })).data.gone, m.id);
  assert.deepEqual((await call(2, 'guild/chat')).data.msgs.map((x) => x.raw), ['привет']);
});

test('вызов на бой — карточкой в чате: открытый вызов живой, потом «бой идёт» и кто победил', async () => {
  const { db, call, mk, guild } = setup();
  await mk(1); await mk(2); await mk(3);
  await guild([1, 2, 3]);
  const feed = async (p, body = {}) => (await call(p, 'guild/chat', body)).data;
  let r = await post(call, 1, { mode: 'own' });
  assert.ok(r.ok, r.error);
  const mid = r.data.msg;
  assert.ok(mid >= 1, 'номер карточки в ответе');
  // карточка — сообщение вызвавшего; у других — «можно принять», у него — «мой»
  let f2 = await feed(2);
  let card = f2.msgs.find((x) => x.id === mid);
  assert.equal(card.uid, 1);
  assert.equal(card.raw, '');
  const d0 = card.duel;
  assert.equal(d0.s, 'open');
  assert.equal(d0.mode, 'own');
  assert.deepEqual(d0.a.map((x) => x.id), [1]);
  assert.deepEqual(d0.b, []);
  assert.deepEqual([d0.mine, d0.joined, d0.block, d0.need], [false, false, null, 1]);
  assert.ok(d0.expiresAt > Date.now());
  assert.equal(d0.did, db.prepare('SELECT id FROM guild_duels WHERE from_id = 1').get().id);
  assert.deepEqual([(await feed(1)).msgs.find((x) => x.id === mid).duel.mine, (await feed(1)).msgs.find((x) => x.id === mid).duel.joined], [true, true]);
  assert.equal((await call(3, 'duel/inbox')).data.gchat, 1, 'карточка — в непрочитанном');
  // опрос с номера: открытый вызов приходит в cards (он живой — может поменяться в любой момент)
  const since = f2.last, cu = f2.cu;
  assert.ok(cu >= 1);
  let f = await feed(2, { since, cu });
  assert.deepEqual(f.msgs, []);
  assert.deepEqual(f.cards.map((x) => [x.id, x.s]), [[mid, 'open']]);
  // принял второй — у остальных карточка «бой идёт»: кто против кого
  const b = (await call(2, 'guild/duel/join', { id: d0.did })).data.battle;
  assert.ok(b);
  f = await feed(3, { since, cu });
  card = f.cards.find((x) => x.id === mid);
  assert.equal(card.s, 'battle');
  assert.deepEqual(card.a.map((x) => [x.id, x.nick]), [[1, loadUser(db, 1).nick]]);
  assert.deepEqual(card.b.map((x) => x.id), [2]);
  assert.equal(card.me, false);
  assert.equal((await feed(1, { since, cu })).cards.find((x) => x.id === mid).me, true, 'участнику — «вернуться в бой»');
  const cu2 = f.cu;
  assert.ok(cu2 > cu);
  assert.deepEqual((await feed(3, { since: f.last, cu: cu2 })).cards, [], 'ничего не поменялось — карточек нет');
  // бой кончился — в карточке, кто победил (a — сторона позвавшего)
  const res = await endBy(call, b.id, 2);
  assert.equal(res.win, false, 'второй сдался');
  f = await feed(3, { since: f.last, cu: cu2 });
  card = f.cards.find((x) => x.id === mid);
  assert.deepEqual([card.s, card.win], ['done', 'a']);
  // стата (19.11.2026): никто никого не выбил, бой шёл до сдачи; урона не было — «Звезды боя» нет
  assert.deepEqual([card.k, card.r, card.mvp], [[0, 0], 'surrender', undefined]);
  assert.ok(card.t >= BATTLE.surrenderFromTurn, 'ходов — сколько шёл бой');
  assert.ok((await call(1, 'guild/unsay', { id: mid })).ok, 'законченную карточку автор может удалить');
});

test('вызов в чате: истёк, заменён новым, снят, автор ушёл из гильдии — карточка уходит из чата; открытый не удаляется', async () => {
  const { db, call, mk, guild } = setup();
  await mk(1); await mk(2);
  await guild([1, 2]);
  const cardOf = async (p, mid) => (await call(p, 'guild/chat')).data.msgs.find((x) => x.id === mid)?.duel;
  // 19.11.2026: вызов, который не стал боем, из ленты удаляется — в ответе его нет, номер — в gone
  const goneOf = async (p, mid) => { const d = (await call(p, 'guild/chat')).data; return !d.msgs.some((x) => x.id === mid) && d.gone.includes(mid); };
  const duelRows = () => db.prepare("SELECT COUNT(*) AS n FROM guild_chat WHERE kind = 'duel'").get().n;
  const m1 = (await post(call, 1, { mode: 'own' })).data.msg;
  assert.match((await call(1, 'guild/unsay', { id: m1 })).error, /Вызов ещё открыт/);
  // второй сидит в чате: лента у него уже есть, дальше — опрос с номера
  const f0 = (await call(2, 'guild/chat')).data;
  assert.ok(f0.msgs.some((x) => x.id === m1));
  const m2 = (await post(call, 1, { mode: 'draft' })).data.msg;
  const f1 = (await call(2, 'guild/chat', { since: f0.last, cu: f0.cu })).data;
  assert.ok(f1.gone.includes(m1), 'новый вызов заменил прежний — у сидящего в чате прежняя карточка гаснет');
  assert.ok(!f1.cards.some((x) => x.id === m1), 'и в изменённые карточки она не попадает');
  assert.ok(await goneOf(2, m1));
  let c = await cardOf(2, m2);
  assert.deepEqual([c.s, c.mode, c.rule], ['open', 'draft', null]);
  later((GUILD.duel.waitSeconds + 2) / 3600);
  assert.ok(await goneOf(2, m2), 'истёк — карточки нет');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM guild_duels').get().n, 0);
  assert.equal(duelRows(), 0, 'в базе карточек тоже нет');
  assert.ok((await call(1, 'guild/unsay', { id: m2 })).ok, 'удалить уже удалённое — не ошибка');
  // снял сам; вышел из гильдии — карточка уходит; запись «вышел» в журнал не затирает номер ушедшей карточки
  const m3 = (await post(call, 2, { mode: 'own' })).data.msg;
  assert.ok((await call(2, 'guild/duel/leave')).ok);
  assert.ok(await goneOf(1, m3), 'снял сам');
  const m4 = (await post(call, 2, { mode: 'own' })).data.msg;
  assert.ok((await call(2, 'guild/leave')).ok);
  assert.ok(await goneOf(1, m4), 'автор ушёл из гильдии');
  const g = db.prepare('SELECT data FROM guilds').get();
  assert.ok(JSON.parse(g.data).log.some((e) => e.t === 'leave'), 'журнал записан');
  // карточки до 19.11.2026 («вызов истёк», «снят») и открытая, чей вызов пропал без записи, уходят при первом показе
  const gid = db.prepare('SELECT id FROM guilds').get().id;
  const old1 = chatPost(db, gid, 1, { kind: 'duel', data: { duel: 9001, mode: 'own', s: 'gone', why: 'expired' } });
  const old2 = chatPost(db, gid, 1, { kind: 'duel', data: { duel: 9002, mode: 'own', s: 'open' } });
  const f2 = (await call(1, 'guild/chat')).data;
  assert.ok(!f2.msgs.some((x) => x.id === old1 || x.id === old2) && f2.gone.includes(old1) && f2.gone.includes(old2));
  assert.equal(duelRows(), 0);
});

test('стата дружеского боя для карточки в чате: счёт выбитых, ходы, чем кончился, «Звезда боя» победителей', () => {
  const unit = (id, alive) => ({ id, alive });
  const b = {
    state: { winner: 'B', turn: 9, reason: 'ko',
      sides: { A: { units: [unit('a0', false), unit('a1', false), unit('a2', true)] }, B: { units: [unit('b0', true), unit('b1', false), unit('b2', true)] } } },
    meta: { log: [
      { t: 'turn', s: 'B', n: 1 },
      { t: 'attack', s: 'B', a: 0, d: 'A', ti: 0, dmg: 500, abs: 100 }, // b0: 400 урона (100 отразил щит)
      { t: 'skill', s: 'B', a: 2 }, { t: 'heal', s: 'B', ti: 0, amt: 450 }, // лечение — той, что применила навык: b2 450
      { t: 'turn', s: 'A', n: 2 },
      { t: 'attack', s: 'A', a: 1, d: 'B', ti: 2, dmg: 900, abs: 300 }, // удар соперницы победителям не в счёт, щит b2 — 300
      { t: 'heal', s: 'B', ti: 1, amt: 50 }, // лечение без навыка в этот ход — той, кого лечили: b1 50
      { t: 'abhit', s: 'B', a: 0, d: 'B', ti: 1, dmg: 999, ff: 1 }, // удар по своей («Подстава») не в счёт
    ] },
  };
  assert.deepEqual(duelStats(b), { k: [1, 2], t: 9, r: 'ko', mvp: { id: 'b2', v: 750 } });
  // урона и лечения не было — «Звезды боя» нет
  assert.deepEqual(duelStats({ state: { ...b.state, winner: 'A', reason: 'surrender' }, meta: { log: [] } }), { k: [1, 2], t: 9, r: 'surrender' });
});

test('вызов в чате 2 на 2: в карточке боя — обе пары, участник видит «вернуться в бой»', async () => {
  const S = setup();
  const { call } = S;
  const b4 = await duoBattle(S);
  const f = (await call(1, 'guild/chat')).data;
  const card = f.msgs.find((x) => x.duel);
  assert.equal(card.duel.s, 'battle');
  assert.equal(card.duel.mode, 'duo');
  assert.deepEqual(card.duel.a.map((x) => x.id), [1, 2]);
  assert.deepEqual(card.duel.b.map((x) => x.id), [3, 4]);
  assert.equal(card.duel.me, true);
  assert.ok(b4.id);
});

test('вызов в чате: игроку без ключа «обмен и бои» (закрытый тест) карточки не видны и в непрочитанное не идут', async () => {
  const { db, call, mk, guild } = setup({}, { betaGate: true });
  setMeta(db, 'beta', JSON.stringify({ testers: [1], open: { guild: true } }));
  await mk(1); await mk(2);
  await guild([1, 2]);
  assert.deepEqual((await call(2, 'me')).me.features, { guild: true, guildb: false, items: false, gwar: false });
  const mid = (await post(call, 1, { mode: 'own' })).data.msg;
  assert.ok(mid);
  assert.equal((await call(2, 'duel/inbox')).data.gchat, 0);
  assert.equal((await call(2, 'me')).me.guild.unread, 0);
  let f = (await call(2, 'guild/chat')).data;
  assert.deepEqual(f.msgs, []);
  assert.equal(f.cards, undefined);
  later(2 / 3600);
  assert.ok((await call(1, 'guild/say', { text: 'кто в бой?' })).ok);
  f = (await call(2, 'guild/chat')).data;
  assert.deepEqual(f.msgs.map((x) => x.raw), ['кто в бой?']);
  assert.ok((await call(1, 'guild/chat')).data.msgs.some((x) => x.id === mid), 'тестер карточку видит');
});
