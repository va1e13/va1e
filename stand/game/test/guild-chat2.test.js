// Чат гильдии, вторая пачка (19.11.2026, разбор чата — хозяин игры: «1 3 4 6 8 9 11 12 13»): события гильдии
// строкой в ленте, кто в сети, объявление главы, заглушка, упоминания, хвастовство, просьбы об осколках, смотреть
// чужой дружеский бой.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { GUILD, RARITY, TRADE, ISLANDS, EMOTES, TRANSFORM } from '../server/config.js';
import { POOL_ALL } from '../server/cards.js';
import { addShards, unlockCard, freeShards } from '../server/game/user.js';
import { chatBrag } from '../server/game/guild.js';

const CHAT = GUILD.chat, R = GUILD.req;
const real = Date.now;
let shift = 0;
Date.now = () => real() + shift;
const later = (hours) => { shift += hours * 3600e3; };
const pause = () => later(2 / 3600); // сообщения — не чаще раза в секунду с игрока
// часы — вперёд до ближайшего дня недели dow по Москве (0 — воскресенье), к hour часам (по умолчанию 12:00)
const goTo = (dow, hour = 12) => {
  const msk = Date.now() + 3 * 3600e3, d = new Date(msk);
  let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + ((dow - d.getUTCDay() + 7) % 7) * 86400e3 + hour * 3600e3;
  if (t <= msk) t += 7 * 86400e3;
  shift += t - msk;
};

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: '9001' } });
  const call = async (uid, name, body = {}) => {
    try {
      return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  const mk = async (id) => {
    await call(id, 'me');
    edit(id, (u) => { u.level = TRADE.minLevel; u.iskry = 20000; u.trophies = ISLANDS[1].from; u.stats.island = 1; });
  };
  const guild = async (ids, name = 'Сакура') => {
    const r = await call(ids[0], 'guild/create', { name, emblem: 'star:pink' });
    assert.ok(r.ok, r.error);
    for (const id of ids.slice(1)) assert.ok((await call(id, 'guild/join', { id: r.data.created })).ok);
    return r.data.created;
  };
  const feed = async (uid, body = {}) => (await call(uid, 'guild/chat', body)).data;
  const say = async (uid, text) => { pause(); return call(uid, 'guild/say', { text }); };
  const nick = (id) => loadUser(db, id).nick;
  return { db, call, edit, mk, guild, feed, say, nick };
}

test('события гильдии — строками в ленте: вступил, заместитель, вышел; в непрочитанное не идут, журнал прежний', async () => {
  const { call, mk, guild, feed, nick } = setup();
  await mk(1); await mk(2); await mk(3);
  await guild([1, 2, 3]);
  assert.ok((await call(1, 'guild/role', { user: 2, role: 'deputy' })).ok);
  assert.ok((await call(3, 'guild/leave')).ok);
  const f = await feed(1);
  // строка — от имени того, о ком событие
  assert.deepEqual(f.msgs.filter((x) => x.ev).map((x) => [x.ev.t, x.ev.who, x.uid]),
    [['join', nick(2), 2], ['join', nick(3), 3], ['up', nick(2), 2], ['leave', nick(3), 3]]);
  assert.equal((await call(2, 'me')).me.guild.unread, 0, 'строки событий — не непрочитанное');
  const v = (await call(1, 'guild')).data.view.guild;
  assert.deepEqual(v.log.map((e) => e.t).slice(0, 4), ['leave', 'up', 'join', 'join']);
});

test('кто в сети: участники, которые заходили за последние две минуты, кроме самого игрока', async () => {
  const { call, mk, guild, feed } = setup();
  await mk(1); await mk(2); await mk(3);
  await guild([1, 2, 3]);
  later(1);
  await call(2, 'me');
  assert.deepEqual((await feed(1)).on, [2]);
  later(CHAT.onlineMs / 3600e3 + 0.01);
  assert.deepEqual((await feed(1)).on, []);
});

test('объявление: глава и заместители закрепляют текст над лентой, видят все; удалили сообщение — объявление снято', async () => {
  const { call, mk, guild, feed, say } = setup();
  await mk(1); await mk(2); await mk(3);
  await guild([1, 2, 3]);
  const m1 = (await say(2, 'Битва в 12:00 — все атакуем')).data.msgs.at(-1).id;
  pause();
  const st = (await call(3, 'guild/say', { sticker: EMOTES.ids[0] })).data.msgs.at(-1).id;
  assert.match((await call(3, 'guild/pin', { id: m1 })).error, /глава и заместители/);
  assert.match((await call(1, 'guild/pin', { id: st })).error, /только текст/);
  const r = await call(1, 'guild/pin', { id: m1 });
  assert.deepEqual([r.data.pin.id, r.data.pin.raw, r.data.pin.uid], [m1, 'Битва в 12:00 — все атакуем', 2]);
  assert.equal((await feed(3)).pin.id, m1);
  assert.ok((await call(1, 'guild/unpin')).ok);
  assert.equal((await feed(3)).pin, null);
  // снова закрепить и удалить само сообщение — объявление снимается
  assert.ok((await call(1, 'guild/pin', { id: m1 })).ok);
  assert.ok((await call(2, 'guild/unsay', { id: m1 })).ok);
  assert.equal((await feed(3)).pin, null);
});

test('заглушка: глава — любого, заместитель — только участника; заглушённый не пишет и не зовёт на бой; срок и снятие', async () => {
  const { call, mk, guild, feed, say } = setup();
  for (const id of [1, 2, 3, 4]) await mk(id);
  await guild([1, 2, 3, 4]);
  assert.ok((await call(1, 'guild/role', { user: 2, role: 'deputy' })).ok);
  assert.match((await call(2, 'guild/mute', { user: 1, hours: 1 })).error, /нет прав/);
  assert.match((await call(3, 'guild/mute', { user: 4, hours: 1 })).error, /глава и заместители/);
  assert.match((await call(2, 'guild/mute', { user: 4, hours: 5 })).error, /Нет такого срока/);
  assert.match((await call(2, 'guild/mute', { user: 2, hours: 1 })).error, /Себя заглушить нельзя/);
  const r = await call(2, 'guild/mute', { user: 4, hours: 1 });
  assert.ok(r.ok, r.error);
  assert.ok(r.data.view.guild.members.find((p) => p.id === 4).muted > Date.now(), 'в составе видно, до какого времени');
  assert.match((await say(4, 'привет')).error, /заглушили в чате гильдии — ещё 1 ч/);
  pause();
  assert.match((await call(4, 'guild/say', { sticker: EMOTES.ids[0] })).error, /заглушили/);
  pause();
  assert.match((await call(4, 'guild/duel/post', { mode: 'own' })).error, /заглушили/);
  const f = await feed(4);
  assert.ok(f.mute > Date.now(), 'сам заглушённый видит срок');
  assert.ok(f.msgs.some((x) => x.ev?.t === 'mute' && x.ev.h === 1 && x.uid === 4), 'в ленте — строка, кто и на сколько');
  later(1.01);
  assert.ok((await say(4, 'я снова тут')).ok, 'срок вышел');
  assert.ok((await call(1, 'guild/mute', { user: 4, hours: 24 })).ok);
  assert.match((await say(4, 'а')).error, /ещё 24 ч/);
  assert.ok((await call(1, 'guild/mute', { user: 4, hours: 0 })).ok);
  assert.ok((await say(4, 'б')).ok, 'сняли раньше');
  assert.ok((await feed(1)).msgs.some((x) => x.ev?.t === 'unmute'));
});

test('упоминания: @ник участника — кого упомянули, метка в профиле и фоновом опросе; прочитал — метки нет', async () => {
  const { call, edit, mk, guild, feed, say } = setup();
  await mk(1); await mk(2); await mk(3);
  await guild([1, 2, 3]);
  edit(2, (u) => { u.nick = 'Мей Ли'; });
  edit(3, (u) => { u.nick = 'Мей'; });
  let m = (await say(1, 'Привет @мей ли и @Мей, кто в бой?')).data.msgs.at(-1);
  assert.deepEqual([...m.men].sort(), [2, 3]);
  m = (await say(1, '@Мей Ли, ты где?')).data.msgs.at(-1);
  assert.deepEqual(m.men, [2], '«@Мей Ли» — не ещё и «Мей»');
  m = (await say(1, '@Мейли тут? и @Тест1')).data.msgs.at(-1);
  assert.equal(m.men, undefined, 'ник внутри другого слова и сам себя — не упоминания');
  assert.equal((await call(3, 'me')).me.guild.mention, 1);
  assert.equal((await call(3, 'duel/inbox')).data.gment, 1);
  await feed(3);
  assert.equal((await call(3, 'me')).me.guild.mention, 0, 'прочитал ленту — метки нет');
});

test('хвастовство: Преображение и Mythic — карточкой в ленту гильдии от имени игрока; вне гильдии — ничего', async () => {
  const { db, call, edit, mk, guild, feed } = setup();
  await mk(1); await mk(2); await mk(3);
  await guild([1, 2]);
  const id = POOL_ALL.find((c) => c.rarity === 'epic').id;
  edit(1, (u) => { unlockCard(u, id); Object.assign(u.cards[id], { st: 5, lv: TRANSFORM.level }); u.essence = 1e6; u.iskry = 1e7; });
  assert.ok((await call(1, 'card/transform', { id })).ok);
  const my = POOL_ALL.find((c) => c.rarity === 'mythic').id;
  assert.ok(chatBrag(db, loadUser(db, 1), { w: 'mythic', ids: [my], open: [my] }) > 0);
  assert.equal((await call(2, 'me')).me.guild.unread, 2, 'хвастовство — как сообщение: в непрочитанном');
  const f = await feed(2);
  assert.deepEqual(f.msgs.filter((x) => x.brag).map((x) => [x.uid, x.brag.w, x.brag.ids]), [[1, 'transform', [id]], [1, 'mythic', [my]]]);
  assert.equal(chatBrag(db, loadUser(db, 3), { w: 'mythic', ids: [my] }), 0, 'не в гильдии');
});

test('просьба об осколках: 3 Common или 1 Rare раз в 12 ч, в воскресенье вместо них — Epic, раз за воскресенье; дарят свободные, по пределу; дарящему — искры', async () => {
  const { db, call, edit, mk, guild, feed } = setup();
  const per = R.perDonor.common;
  R.perDonor.common = 2; // предел на дарящего (сейчас — вся просьба) проверяем на Common: двое — 2 и 1
  try {
    await mk(1); await mk(2); await mk(3);
    await guild([1, 2, 3]);
    const u1 = loadUser(db, 1);
    const pick = (r, not = []) => POOL_ALL.find((c) => c.rarity === r && !u1.cards[c.id] && !not.includes(c.id)).id;
    const C = pick('common'), RR = pick('rare'), E = pick('epic'), NOT = pick('common', [C]);
    const L = POOL_ALL.find((c) => c.rarity === 'legendary').id;
    edit(1, (u) => { unlockCard(u, C); unlockCard(u, RR); unlockCard(u, E); unlockCard(u, L); });
    pause();
    assert.match((await call(1, 'guild/req/post', { card: C })).error, /после первых суток/);
    later(24.1);
    goTo(1); // понедельник по Москве — не день Epic
    assert.equal((await call(1, 'me')).me.guild.reqEpic, false);
    assert.match((await call(1, 'guild/req/post', { card: E })).error, /только в воскресенье/);
    assert.match((await call(1, 'guild/req/post', { card: L })).error, /Common, Rare и Epic/);
    assert.match((await call(1, 'guild/req/post', { card: NOT })).error, /только своих/);
    const r = await call(1, 'guild/req/post', { card: C });
    assert.ok(r.ok, r.error);
    assert.equal(r.data.epic, false);
    const mid = r.data.msg;
    pause();
    assert.match((await call(1, 'guild/req/post', { card: RR })).error, /Новая просьба — через 12 ч/, 'либо Common, либо Rare');
    // у второго нет осколков; из наград (привязанные) — не дарятся
    const f0 = await feed(2);
    let card = f0.msgs.find((x) => x.id === mid).req;
    assert.deepEqual([card.s, card.need, card.got, card.mine, card.can, card.why], ['open', R.need.common, 0, false, false, 'Свободных осколков этой тянки нет']);
    edit(2, (u) => { addShards(u, C, 2, true); });
    assert.equal((await feed(2)).msgs.find((x) => x.id === mid).req.can, false);
    edit(2, (u) => { addShards(u, C, 5); });
    const s1 = loadUser(db, 1).cards[C].s, isk2 = loadUser(db, 2).iskry, free2 = freeShards(loadUser(db, 2).cards[C]), b2 = loadUser(db, 2).cards[C].b;
    const g = await call(2, 'guild/req/give', { id: mid });
    assert.ok(g.ok, g.error);
    assert.equal(g.data.iskry, RARITY.common.sell);
    assert.equal(loadUser(db, 2).iskry, isk2 + RARITY.common.sell, 'дарящему — искры по цене продажи');
    assert.equal(loadUser(db, 1).cards[C].s, s1 + 1, 'просящему — осколок сразу');
    assert.equal(freeShards(loadUser(db, 2).cards[C]), free2 - 1, 'ушёл свободный осколок');
    assert.equal(loadUser(db, 2).cards[C].b, b2, 'привязанные не тронуты');
    // карточка поменялась — опрос с номером изменения её отдаёт
    const f1 = await feed(3, { since: f0.last, cu: f0.cu });
    assert.deepEqual(f1.cards.filter((x) => x.k === 'req').map((x) => [x.id, x.req.got]), [[mid, 1]]);
    assert.ok((await call(2, 'guild/req/give', { id: mid })).ok);
    assert.match((await call(2, 'guild/req/give', { id: mid })).error, /больше дарить нельзя/);
    assert.match((await call(1, 'guild/req/give', { id: mid })).error, /твоя просьба/);
    edit(3, (u) => { addShards(u, C, 10); });
    assert.ok((await call(3, 'guild/req/give', { id: mid })).ok);
    assert.match((await call(3, 'guild/req/give', { id: mid })).error, /Уже собрано/);
    card = (await feed(1)).msgs.find((x) => x.id === mid).req;
    assert.deepEqual([card.s, card.mine, card.donors.map((p) => [p.id, p.n])], ['done', true, [[2, 2], [3, 1]]]);
    // через 12 ч — снова; Rare — один осколок
    later(R.everyHours);
    const rr = await call(1, 'guild/req/post', { card: RR });
    assert.ok(rr.ok, rr.error);
    assert.equal((await feed(1)).msgs.find((x) => x.id === rr.data.msg).req.need, R.need.rare);
    // воскресенье: Epic — вместо обычной просьбы (тратит её) и один раз за воскресенье
    goTo(0, 0.2);
    assert.equal((await call(1, 'me')).me.guild.reqEpic, true);
    pause();
    const re = await call(1, 'guild/req/post', { card: E });
    assert.ok(re.ok, re.error);
    assert.deepEqual([re.data.epic, (await call(1, 'me')).me.guild.reqEpic], [false, false]);
    assert.equal((await feed(1)).msgs.find((x) => x.id === re.data.msg).req.need, R.need.epic);
    pause();
    assert.match((await call(1, 'guild/req/post', { card: C })).error, /Новая просьба — через 12 ч/, 'Epic потратил просьбу');
    later(R.everyHours);
    assert.match((await call(1, 'guild/req/post', { card: E })).error, /в это воскресенье уже просили/);
    pause();
    const rc = await call(1, 'guild/req/post', { card: C });
    assert.ok(rc.ok, 'через 12 ч — снова Common или Rare');
    // предел подаренного за день
    edit(2, (u) => { addShards(u, C, 3); u.greqGive = { d: Math.floor((Date.now() + 3 * 3600e3) / 86400e3), n: R.giveDay }; });
    assert.match((await call(2, 'guild/req/give', { id: rc.data.msg })).error, /предел 10 в день/);
    // просьба висит hours часов — потом закрыта
    later(R.hours + 0.1);
    edit(3, (u) => { addShards(u, C, 3); });
    assert.match((await call(3, 'guild/req/give', { id: rc.data.msg })).error, /уже закрыта/);
  } finally { R.perDonor.common = per; }
});

test('смотреть бой гильдии: участник, который не в бою, видит его стороной позвавшего; свой бой и чужая гильдия — нет', async () => {
  const { call, mk, guild, feed, nick } = setup();
  for (const id of [1, 2, 3, 4]) await mk(id);
  await guild([1, 2, 3]);
  await guild([4], 'Луна');
  pause();
  const p = await call(1, 'guild/duel/post', { mode: 'own' });
  assert.ok(p.ok, p.error);
  const d = (await call(2, 'guild/duels')).data.duels[0];
  const j = await call(2, 'guild/duel/join', { id: d.id });
  const bid = j.data.battle.id;
  assert.equal((await feed(3)).msgs.find((x) => x.id === p.data.msg).duel.bid, bid, 'у карточки «бой идёт» — номер боя');
  const w = await call(3, 'guild/duel/watch', { bid });
  assert.ok(w.ok, w.error);
  assert.deepEqual([w.data.watch.a, w.data.watch.b, w.data.events.length, w.data.state.status], [[nick(1)], [nick(2)], 0, 'active']);
  // ход — зритель получает события с номера
  const who = w.data.state.active === 'A' ? 1 : 2;
  assert.ok((await call(who, 'battle/act', { battleId: bid, action: { type: 'end' } })).ok);
  const w2 = await call(3, 'guild/duel/watch', { bid, since: w.data.seq });
  assert.ok(w2.data.events.length > 0);
  assert.match((await call(1, 'guild/duel/watch', { bid })).error, /твой бой/);
  assert.match((await call(4, 'guild/duel/watch', { bid })).error, /Боя уже нет/);
});
