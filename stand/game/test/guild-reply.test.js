// Ответ на сообщение в чате гильдии (28.11.2026). Хозяин игры: «сделай так чтоб в основном боте в гильдии можно было
// отвечать на определенное сообщение пользователя как в общем чате». Сервер — game/guild.js: guild/say { re } — номер
// текста или стикера своей гильдии, который ещё в ленте; в ленте у ответа re — цитата ({ id, uid, nick, raw } или
// стикер st), а исходного уже нет — { id, gone: true }.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { GUILD, TRADE, ISLANDS, EMOTES } from '../server/config.js';
import { chatBrag, chatEvent } from '../server/game/guild.js';

const CHAT = GUILD.chat;
const real = Date.now;
let shift = 0;
Date.now = () => real() + shift;
const later = (hours) => { shift += hours * 3600e3; };
const pause = () => later(2 / 3600); // сообщения — не чаще раза в секунду с игрока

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
  // сказать: текст (или { sticker }), re — на что ответ; возвращает ответ сервера
  const say = async (uid, text, re) => { pause(); return call(uid, 'guild/say', { ...(typeof text === 'string' ? { text } : text), ...(re === undefined ? {} : { re }) }); };
  // номер последнего сообщения игрока в ленте
  const lastOf = async (uid, by) => (await feed(uid)).msgs.filter((m) => m.uid === by && !m.ev).at(-1);
  const nick = (id) => loadUser(db, id).nick;
  return { db, call, edit, mk, guild, feed, say, lastOf, nick };
}
const GONE = /Сообщение, на которое ты отвечаешь, уже удалено/;

test('ответ на сообщение: в ленте у ответа — цитата исходного (кто и начало текста), у обычного сообщения её нет', async () => {
  const { mk, guild, feed, say, lastOf, nick } = setup();
  await mk(1); await mk(2);
  await guild([1, 2]);
  assert.equal(CHAT.reply, true, 'ответы включены — клиент узнаёт это из настроек чата');
  assert.ok((await say(1, 'Кто сегодня в битву?')).ok);
  const src = await lastOf(2, 1);
  assert.equal(src.re, undefined);
  const r = await say(2, 'Я иду', src.id);
  assert.ok(r.ok, r.error);
  // своё сообщение приходит уже с цитатой — в ответе на отправку
  const mine = r.data.msgs.at(-1);
  assert.deepEqual(mine.re, { id: src.id, uid: 1, nick: nick(1), raw: 'Кто сегодня в битву?' });
  assert.equal(mine.raw, 'Я иду');
  // и у другого участника, и в полной ленте
  const seen = (await feed(1)).msgs.find((m) => m.id === mine.id);
  assert.deepEqual(seen.re, mine.re);
  // ответить можно и на свой текст, и на ответ
  const r2 = await say(1, 'Отлично', mine.id);
  assert.equal(r2.data.msgs.at(-1).re.raw, 'Я иду');
  assert.equal(r2.data.msgs.at(-1).re.uid, 2);
});

test('длинное исходное в цитате — только начало; отвечают и на стикер, и стикером', async () => {
  const { mk, guild, say, lastOf, feed } = setup();
  await mk(1); await mk(2);
  await guild([1, 2]);
  const long = 'а'.repeat(CHAT.max);
  assert.ok((await say(1, long)).ok);
  const src = await lastOf(2, 1);
  const r = await say(2, 'ого', src.id);
  assert.equal([...r.data.msgs.at(-1).re.raw].length, 91, '90 знаков и многоточие');
  assert.ok(r.data.msgs.at(-1).re.raw.endsWith('…'));
  // стикер: в цитате вместо текста — какой стикер
  const st = EMOTES.defaultDeck?.[0] || EMOTES.ids[0];
  assert.ok((await say(1, { sticker: st })).ok);
  const sticker = await lastOf(2, 1);
  assert.equal(sticker.st, st);
  const r2 = await say(2, 'красиво', sticker.id);
  assert.deepEqual(r2.data.msgs.at(-1).re, { id: sticker.id, uid: 1, nick: sticker.nick, raw: '', st });
  // ответ стикером
  const r3 = await say(1, { sticker: st }, r2.data.msgs.at(-1).id);
  assert.ok(r3.ok, r3.error);
  const back = (await feed(2)).msgs.at(-1);
  assert.equal(back.st, st);
  assert.equal(back.re.raw, 'красиво');
});

test('исходное удалили: новый ответ на него — отказ, у прежних ответов в ленте — «удалено»; отказ не тратит сообщение в секунду', async () => {
  const { call, mk, guild, feed, say, lastOf } = setup();
  await mk(1); await mk(2);
  await guild([1, 2]);
  await say(1, 'первое');
  const src = await lastOf(2, 1);
  const ans = (await say(2, 'ответ', src.id)).data.msgs.at(-1);
  assert.equal(ans.re.raw, 'первое');
  assert.ok((await call(1, 'guild/unsay', { id: src.id })).ok);
  const after = (await feed(2)).msgs.find((m) => m.id === ans.id);
  assert.deepEqual(after.re, { id: src.id, gone: true });
  const no = await say(2, 'ещё ответ', src.id);
  assert.equal(no.ok, false);
  assert.match(no.error, GONE);
  // отказ пришёл до проверки частоты: то же сообщение без цитаты уходит сразу, без паузы
  const r = await call(2, 'guild/say', { text: 'ещё ответ' });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.msgs.at(-1).re, undefined);
});

test('на что нельзя ответить: чужая гильдия, выдуманный номер, строка события, хвастовство; null и 0 — обычное сообщение', async () => {
  const { db, call, mk, guild, feed, say, lastOf } = setup();
  await mk(1); await mk(2); await mk(3); await mk(4);
  const g1 = await guild([1, 2]);
  await guild([3, 4], 'Луна');
  await say(3, 'у нас своя лента');
  const foreign = await lastOf(4, 3);
  for (const re of [foreign.id, 999999, -5, 1.5, '7', {}]) {
    const r = await say(1, 'ответ', re);
    assert.equal(r.ok, false, `re = ${JSON.stringify(re)}`);
    assert.match(r.error, GONE);
  }
  // событие гильдии и хвастовство — не сообщения участников: на них не отвечают
  const ev = chatEvent(db, g1, 1, { t: 'warRemind', at: Date.now() });
  const brag = chatBrag(db, loadUser(db, 1), { w: 'mythic', ids: [], open: [] });
  for (const id of [ev, brag]) {
    assert.ok(id > 0);
    assert.match((await say(2, 'ответ', id)).error, GONE);
  }
  for (const re of [null, 0]) {
    const r = await say(1, 'просто текст', re);
    assert.ok(r.ok, r.error);
    assert.equal(r.data.msgs.at(-1).re, undefined);
  }
  // в чужой ленте нашего ответа нет
  assert.ok((await feed(4)).msgs.every((m) => m.raw !== 'ответ'));
});

test('исходное старше суток: ответить нельзя, а у прежнего ответа цитата становится «удалено», когда исходное стёрлось', async () => {
  const { mk, guild, feed, say, lastOf } = setup();
  await mk(1); await mk(2);
  await guild([1, 2]);
  await say(1, 'утреннее');
  const src = await lastOf(2, 1);
  later(CHAT.keepHours - 1);
  const ans = (await say(2, 'успел ответить', src.id)).data.msgs.at(-1);
  assert.equal(ans.re.raw, 'утреннее');
  later(2); // исходному больше суток, ответу — два часа
  const no = await say(1, 'опоздал', src.id);
  assert.match(no.error, GONE);
  const kept = (await feed(1)).msgs.find((m) => m.id === ans.id);
  assert.deepEqual(kept.re, { id: src.id, gone: true });
});

test('история («Показать раньше») и опрос новых отдают цитату так же, как первая страница', async () => {
  const { call, mk, guild, feed, say, lastOf } = setup();
  await mk(1); await mk(2);
  await guild([1, 2]);
  await say(1, 'вопрос');
  const src = await lastOf(2, 1);
  const ans = (await say(2, 'ответ', src.id)).data.msgs.at(-1);
  // опрос новых с номера исходного
  const fresh = (await feed(1, { since: src.id })).msgs.find((m) => m.id === ans.id);
  assert.equal(fresh.re.id, src.id);
  // страница сообщений: набиваем ленту, ответ уходит в историю
  for (let i = 0; i < CHAT.page + 3; i++) assert.ok((await say(i % 2 ? 1 : 2, `сообщение ${i}`)).ok);
  const first = (await feed(1)).msgs;
  assert.ok(first.every((m) => m.id !== ans.id), 'ответ уже не на последней странице');
  const older = (await call(1, 'guild/chat', { before: first[0].id })).data.msgs.find((m) => m.id === ans.id);
  assert.deepEqual(older.re, ans.re);
});

test('заглушённый не отвечает; закреп и удаление чужого главой работают с ответами как с обычным текстом', async () => {
  const { call, mk, guild, feed, say, lastOf } = setup();
  await mk(1); await mk(2);
  await guild([1, 2]);
  await say(1, 'объявление');
  const src = await lastOf(2, 1);
  const ans = (await say(2, 'принято', src.id)).data.msgs.at(-1);
  // глава закрепляет ответ участника — объявление без цитаты, как обычный текст
  const pin = await call(1, 'guild/pin', { id: ans.id });
  assert.ok(pin.ok, pin.error);
  assert.equal(pin.data.pin.raw, 'принято');
  // глава удаляет ответ участника
  assert.ok((await call(1, 'guild/unsay', { id: ans.id })).ok);
  assert.ok((await feed(2)).msgs.every((m) => m.id !== ans.id));
  // заглушённый участник
  assert.ok((await call(1, 'guild/mute', { user: 2, hours: 1 })).ok);
  const no = await say(2, 'я в заглушке', src.id);
  assert.equal(no.ok, false);
  assert.match(no.error, /заглушили/);
});
