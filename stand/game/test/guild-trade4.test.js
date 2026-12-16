// Объявления на доске обмена гильдии «хочу эту — отдам одну из этих на выбор» (28.11.2026, хозяин игры: «можно было
// выбирать то что я хочу получить вот эту карту а за нее могу предложить вот эти на выбор чтобы не спрашивать кому какая
// карта нужна»). На его вопросы: до 5 на выбор, той же редкости, предложенные осколки в резерве не держатся, срок и лимит
// прежние (7 дней, 2 с игрока). Откликнувшийся сам выбирает, что получит; при отклике всё проверяется заново — у обоих
// осколки ещё есть и свободны. Прежнее объявление «отдаю одну — хочу одну» — то же самое с одной тянкой на выбор.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { GUILD, TRADE, ISLANDS } from '../server/config.js';
GUILD.chat.events = false;
import { POOL_ALL } from '../server/cards.js';
import { addShards, freeShards } from '../server/game/user.js';
import { trText } from '../server/i18n.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: '9001' } });
  const call = async (uid, name, body = {}) => {
    try { return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body); } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  const mk = async (id) => {
    await call(id, 'me');
    edit(id, (u) => { u.level = TRADE.minLevel; u.iskry = 20000; u.trophies = ISLANDS[1].from; u.stats.island = 1; });
  };
  const guild = async (ids) => {
    const r = await call(ids[0], 'guild/create', { name: 'Луна', emblem: 'star:pink' });
    assert.ok(r.ok, r.error);
    for (const id of ids.slice(1)) assert.ok((await call(id, 'guild/join', { id: r.data.created })).ok);
  };
  // искры ставим после первого запроса игрока после сдвига часов: смена дня и сезона начисляет своё (guild-b.test.js)
  const iskry = async (id, n) => { await call(id, 'me'); edit(id, (u) => { u.iskry = n; }); };
  const free = (id, card) => freeShards(loadUser(db, id).cards[card]);
  const shards = (id, card) => loadUser(db, id).cards[card]?.s || 0;
  return { db, call, edit, mk, guild, iskry, free, shards };
}
const real = Date.now;
let shift = 0;
Date.now = () => real() + shift;
const later = (hours) => { shift += hours * 3600e3; };
const byR = (r) => POOL_ALL.filter((c) => c.rarity === r).map((c) => c.id);
const EPIC = byR('epic'), LEG = byR('legendary');
const W = EPIC[0]; // хочу — у автора её нет
const O = EPIC.slice(1, 6); // предлагает на выбор

test('объявление «хочу — отдам на выбор»: повесить до 5 своих тянок одной редкости; тело запроса — чужое', async () => {
  const { call, edit, mk, guild } = setup();
  await mk(1); await mk(2);
  await guild([1, 2]);
  later(73);
  edit(1, (u) => { for (const id of [...O, EPIC[6]]) addShards(u, id, 1); addShards(u, LEG[0], 1); addShards(u, EPIC[7], 2, true); });
  const bad = [
    [{ want: W, opts: 'x' }, /Нет такой карты/], [{ want: W }, /Нет такой карты/], [{ want: W, opts: [] }, /Нет такой карты/],
    [{ want: W, opts: [O[0], 7] }, /Нет такой карты/], [{ want: W, opts: [[O[0]]] }, /Нет такой карты/], [{ want: W, opts: [{ id: O[0] }] }, /Нет такой карты/],
    [{ want: W, opts: ['__proto__'] }, /Нет такой карты/], [{ want: W, opts: ['constructor', O[0]] }, /Нет такой карты/], [{ want: W, opts: ['toString'] }, /Нет такой карты/],
    [{ want: '__proto__', opts: [O[0]] }, /Нет такой карты/], [{ want: [W], opts: [O[0]] }, /Нет такой карты/], [{ want: 5, opts: [O[0]] }, /Нет такой карты/],
    [{ want: W, opts: [...O, EPIC[6]] }, /не больше 5 тянок/], [{ want: W, opts: [O[0], O[1], O[0]] }, /предложена дважды/],
    [{ want: W, opts: [O[0], LEG[0]] }, /одной редкости/], [{ want: W, opts: [O[0], W] }, /одна и та же/],
    [{ want: W, opts: [O[0], EPIC[8]] }, /осколка нет/], // у автора её нет
    [{ want: W, opts: [O[0], EPIC[7]] }, /осколка нет/], // только привязанные осколки (из наград) — не обмениваются
  ];
  for (const [body, why] of bad) assert.match((await call(1, 'guild/ad/post', body)).error, why, JSON.stringify(body));
  assert.equal((await call(1, 'guild/ads')).data.ads.length, 0, 'ни одно не повесилось');

  const r = await call(1, 'guild/ad/post', { want: W, give: O[0], opts: O.slice(0, 3) });
  assert.ok(r.ok, r.error);
  const mine = r.data.ads[0];
  assert.deepEqual(mine.opts, O.slice(0, 3));
  assert.equal(mine.give, O[0], 'первая из предложенных — и в give: прежний клиент видит её');
  assert.deepEqual(mine.out, []);
  assert.equal(mine.gone, false);
  assert.equal(r.data.optsMax, GUILD.trade.optsMax);
  // на одну тянку — одно объявление; всего — не больше двух
  assert.match((await call(1, 'guild/ad/post', { want: W, opts: [O[3]] })).error, /На эту тянку объявление у тебя уже висит/);
  assert.ok((await call(1, 'guild/ad/post', { want: EPIC[9], opts: [O[0], O[3], O[4]] })).ok, 'та же тянка — в двух объявлениях на разные');
  assert.match((await call(1, 'guild/ad/post', { want: EPIC[10], opts: [O[1]] })).error, /не больше 2 с игрока/);
  // глазами другого участника: что предложено, сколько у него нужной тянки
  edit(2, (u) => { addShards(u, W, 1); });
  const theirs = (await call(2, 'guild/ads')).data.ads.find((a) => a.want === W);
  assert.deepEqual(theirs.opts, O.slice(0, 3));
  assert.equal(theirs.block, null);
  assert.equal(theirs.have, 1);
});

test('отклик: сам выбирает, что получит, — обмен сразу, в одной транзакции; у обоих всё проверяется заново', async () => {
  const { db, call, edit, mk, guild, iskry, free, shards } = setup();
  await mk(1); await mk(2); await mk(3);
  await guild([1, 2, 3]);
  later(73);
  edit(1, (u) => { for (const id of O.slice(0, 3)) addShards(u, id, 1); });
  edit(2, (u) => { addShards(u, W, 2); });
  const posted = await call(1, 'guild/ad/post', { want: W, opts: O.slice(0, 3) });
  assert.ok(posted.ok, posted.error);
  const id = posted.data.ads[0].id;
  // выбрать можно только из предложенного
  for (const pick of [EPIC[9], '__proto__', 'toString', '', [O[1]], { id: O[1] }, 7, W]) {
    assert.match((await call(2, 'guild/ad/take', { id, pick })).error, /Этой тянки в объявлении нет/, JSON.stringify(pick));
  }
  // у автора не хватает искр на комиссию — отказ, и ничего не поменялось
  await iskry(1, TRADE.fee.epic - 1);
  assert.match((await call(2, 'guild/ad/take', { id, pick: O[1] })).error, /Участнику не хватает искр/);
  assert.deepEqual([free(1, O[1]), free(2, W), free(2, O[1])], [1, 2, 0]);
  await iskry(1, 20000); await iskry(2, 20000);

  const r = await call(2, 'guild/ad/take', { id, pick: O[1] });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.got, O[1]);
  assert.equal(r.data.gave, W);
  assert.equal(r.data.ads.length, 0, 'сработавшее объявление снято');
  assert.deepEqual([shards(2, O[1]), free(2, W), free(1, W), free(1, O[1]), free(1, O[0]), free(1, O[2])], [1, 1, 1, 0, 1, 1], 'ушла только выбранная');
  assert.deepEqual([loadUser(db, 1).iskry, loadUser(db, 2).iskry], [20000 - TRADE.fee.epic, 20000 - TRADE.fee.epic]);
  assert.deepEqual((await call(2, 'guild/ads')).data.limits.day, [1, TRADE.perDay], 'обмен — в лимитах');
  const h = db.prepare("SELECT give, want FROM trades WHERE status = 'done' AND from_id = 1 AND to_id = 2").all().map((x) => ({ ...x }));
  assert.deepEqual(h, [{ give: O[1], want: W }], 'в истории — то, что выбрали');
  assert.match((await call(3, 'guild/ad/take', { id, pick: O[0] })).error, /Объявления уже нет/);
});

test('отклик: предложенная ушла в другой обмен или продана — гаснет, её не выбрать; нет ни одной — объявление не взять', async () => {
  const { call, edit, mk, guild, free } = setup();
  await mk(1); await mk(2); await mk(3);
  await guild([1, 2, 3]);
  later(73);
  edit(1, (u) => { for (const id of O.slice(0, 2)) addShards(u, id, 1); addShards(u, EPIC[8], 1); });
  edit(2, (u) => { addShards(u, W, 1); });
  edit(3, (u) => { addShards(u, EPIC[9], 1); addShards(u, W, 1); });
  assert.ok((await call(1, 'guild/ad/post', { want: W, opts: O.slice(0, 2) })).ok);
  // та же O[0] — и во втором объявлении автора: её забрали там — здесь она гаснет
  assert.ok((await call(1, 'guild/ad/post', { want: EPIC[9], opts: [O[0], EPIC[8]] })).ok);
  const two = (await call(3, 'guild/ads')).data.ads.find((a) => a.want === EPIC[9]);
  assert.ok((await call(3, 'guild/ad/take', { id: two.id, pick: O[0] })).ok);
  let v = (await call(2, 'guild/ads')).data.ads[0];
  assert.deepEqual(v.out, [O[0]]);
  assert.equal(v.block, null, 'вторая ещё есть — откликнуться можно');
  assert.match((await call(2, 'guild/ad/take', { id: v.id, pick: O[0] })).error, /У участника этого осколка уже нет/);
  assert.equal(free(2, W), 1, 'отказ ничего не списал');
  // автор продал и вторую — у него не осталось ни одной
  edit(1, (u) => { u.cards[O[1]].s -= 1; });
  const mine = (await call(1, 'guild/ads')).data.ads[0];
  assert.deepEqual([mine.out, mine.gone], [O.slice(0, 2), true]);
  v = (await call(2, 'guild/ads')).data.ads[0];
  assert.match(v.block, /У участника этих осколков уже нет/);
  assert.match((await call(2, 'guild/ad/take', { id: v.id, pick: O[1] })).error, /У участника этого осколка уже нет/);
  // и у откликающегося: его осколок нужной тянки ушёл раньше — отказ
  edit(1, (u) => { addShards(u, O[1], 1); });
  edit(2, (u) => { u.cards[W].s = 0; });
  assert.match((await call(2, 'guild/ad/take', { id: v.id, pick: O[1] })).error, /У тебя нет свободного осколка этой тянки/);
  // привязанный осколок (из награды) — тоже не в счёт
  edit(2, (u) => { addShards(u, W, 1, true); });
  assert.match((await call(2, 'guild/ad/take', { id: v.id, pick: O[1] })).error, /У тебя нет свободного осколка этой тянки/);
});

test('прежнее объявление «отдаю — хочу» и прежний клиент: одна тянка, выбор не шлётся — берётся она', async () => {
  const { db, call, edit, mk, guild, free } = setup();
  await mk(1); await mk(2);
  await guild([1, 2]);
  later(73);
  edit(1, (u) => { addShards(u, O[0], 1); addShards(u, O[1], 1); addShards(u, O[2], 1); });
  edit(2, (u) => { addShards(u, W, 2); addShards(u, EPIC[9], 1); });
  // прежний клиент вешает { give, want }
  const a = await call(1, 'guild/ad/post', { give: O[0], want: W });
  assert.ok(a.ok, a.error);
  assert.deepEqual(a.data.ads[0].opts, [O[0]]);
  // объявление, повешенное до 28.11.2026: в базе нет opts
  const gid = db.prepare('SELECT guild_id FROM guild_members WHERE user_id = 1').get().guild_id;
  db.prepare('INSERT INTO guild_ads (guild_id, user_id, give, want, rarity, created_at) VALUES (?, 1, ?, ?, ?, ?)').run(gid, O[1], EPIC[9], 'epic', Date.now());
  const old = (await call(2, 'guild/ads')).data.ads.find((x) => x.want === EPIC[9]);
  assert.deepEqual([old.opts, old.out, old.block], [[O[1]], [], null]);
  assert.equal((await call(2, 'guild/ad/take', { id: old.id })).data.got, O[1]);
  // новое на выбор, а клиент старый (выбора не шлёт) — первая предложенная
  assert.ok((await call(1, 'guild/ad/drop', { id: a.data.ads[0].id })).ok);
  const b = await call(1, 'guild/ad/post', { want: W, opts: [O[2], O[0]] });
  const r = await call(2, 'guild/ad/take', { id: b.data.ads[0].id });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.got, O[2]);
  assert.deepEqual([free(2, O[2]), free(1, O[2]), free(1, O[0])], [1, 0, 1]);
});

test('объявление на выбор: снять может только автор, через 7 дней оно снимается само', async () => {
  const { call, edit, mk, guild } = setup();
  await mk(1); await mk(2);
  await guild([1, 2]);
  later(73);
  edit(1, (u) => { for (const id of O) addShards(u, id, 1); });
  const r = await call(1, 'guild/ad/post', { want: W, opts: O });
  assert.ok(r.ok, r.error);
  const id = r.data.ads[0].id;
  assert.equal((await call(2, 'guild/ad/drop', { id })).data.ads.length, 1, 'чужое не снимается');
  for (const bad of ['__proto__', [id], { id }, -1, 1.5]) assert.equal((await call(1, 'guild/ad/drop', { id: bad })).error, 'Объявления уже нет', JSON.stringify(bad));
  assert.equal((await call(1, 'guild/ad/drop', { id })).data.ads.length, 0);
  assert.ok((await call(1, 'guild/ad/post', { want: W, opts: O })).ok, 'после снятия — можно снова');
  later(GUILD.trade.adDays * 24 - 1);
  assert.equal((await call(2, 'guild/ads')).data.ads.length, 1);
  later(2);
  assert.equal((await call(2, 'guild/ads')).data.ads.length, 0, 'срок вышел');
  assert.equal((await call(1, 'guild/ads')).data.left, GUILD.trade.adsMax);
});

test('объявление на выбор: новые отказы переведены на английский', () => {
  for (const [ru, en] of [
    [`На выбор можно предложить не больше ${GUILD.trade.optsMax} тянок`, `You can offer at most ${GUILD.trade.optsMax} waifus to choose from`],
    ['Тянка предложена дважды', 'The same waifu is offered twice'],
    ['На эту тянку объявление у тебя уже висит', 'You already have a listing for this waifu'],
    ['У участника этих осколков уже нет', 'Your guildmate no longer has any of these shards'],
    ['Этой тянки в объявлении нет', "This waifu isn't in the listing"],
  ]) assert.equal(trText(ru), en);
});
