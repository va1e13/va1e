import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { trResponse } from '../server/i18n.js';

test('общий чат виден вне гильдий, повтор отправки безопасен, на Арену приходит последнее сообщение', async () => {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = (id, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(id) } }, body);
  try {
    const body = { key: 'chat-test-1', text: '  Привет!  ' };
    const sent = (await call(1, 'world/say', body)).data;
    assert.deepEqual((await call(1, 'world/say', body)).data, sent);
    await assert.rejects(call(1, 'world/say', { ...body, key: 'chat-test-2' }), /Не так быстро/);
    const feed = await call(2, 'world/chat');
    assert.equal(feed.me, undefined);
    assert.equal(feed.data.count, 1);
    assert.equal(feed.data.msgs[0].raw, 'Привет!');
    const next = (await call(2, 'world/say', { key: 'chat-test-3', text: 'Привет и тебе!' })).data;
    const delta = (await call(1, 'world/chat', { since: sent.id })).data;
    assert.deepEqual(delta.msgs.map(m => m.id), [next.id]);
    assert.deepEqual((await call(1, 'duel/inbox', { arena: true })).data.worldLatest, delta.msgs[0]);
    assert.equal((await call(1, 'duel/inbox')).data.worldLatest, undefined);
  } finally { db.close(); }
});

// Ответ на сообщение (20.11.2026, хозяин игры: «чтоб можно было отвечать на сообщения»): у ответа в ленте — цитата re
// (автор и начало исходного); исходного нет — re.gone; ответ — только на сообщение этой ленты, которое ещё есть.
test('общий чат: ответ на сообщение — цитата в ленте, проверки и «Сообщение удалено»', async () => {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = (id, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(id) } }, body);
  const key = (n) => `reply-test-${n}`;
  try {
    const a = (await call(1, 'world/say', { key: key(1), text: 'Кто в бой?' })).data;
    // ответ: в ответе на отправку — новое в ленте (since), у ответа — цитата исходного
    const sent = (await call(2, 'world/say', { key: key(2), text: 'Я!', re: a.id, since: a.id })).data;
    assert.deepEqual(sent.msgs.map((m) => m.id), [sent.id]);
    const p1 = (await call(1, 'me')).me;
    assert.deepEqual(sent.msgs[0].re, { id: a.id, uid: 1, nick: p1.nick, raw: 'Кто в бой?' });
    assert.equal(sent.msgs[0].raw, 'Я!');
    // авы авторов — по разу на автора; «в сети» — заходившие только что
    assert.deepEqual(Object.keys(sent.who), ['2']);
    assert.ok('photo' in sent.who[2] && 'avatar' in sent.who[2] && 'avatarAlt' in sent.who[2]);
    assert.ok(sent.on >= 1); // считается раз в 30 с; игрок, который пишет впервые, в базе ещё не записан
    const feed = (await call(3, 'world/chat')).data;
    assert.deepEqual(feed.msgs.map((m) => m.re?.id ?? null), [null, a.id]);
    assert.deepEqual(Object.keys(feed.who).sort(), ['1', '2']);
    // повтор той же попытки (оборвалась связь) — то же сообщение, второго нет
    assert.equal((await call(2, 'world/say', { key: key(2), text: 'Я!', re: a.id })).data.id, sent.id);
    // не номер, отрицательный, дробный, строка, номер, которого нет, — отказ; 0 и null — обычное сообщение
    for (const re of ['5', -1, 1.5, true, { id: a.id }, sent.id + 50]) {
      await assert.rejects(call(3, 'world/say', { key: key(`bad-${String(re).length}-${typeof re}`), text: 'ответ', re }), /уже удалено/, `re = ${JSON.stringify(re)}`);
    }
    // отказ по цитате не тратит «одно сообщение в секунду»: следующее (без цитаты) уходит сразу
    const plain = (await call(3, 'world/say', { key: key(3), text: 'просто так', re: 0 })).data;
    assert.equal((await call(1, 'world/chat', { since: sent.id })).data.msgs.find((m) => m.id === plain.id).re, undefined);
    // свой ответ на своё сообщение — можно (как в Telegram); «одно сообщение в секунду» — сдвигаем время прошлого назад
    db.prepare("UPDATE users SET data = json_set(data, '$.chat.at', 0) WHERE id = 1").run();
    await assert.doesNotReject(call(1, 'world/say', { key: key(4), text: 'и я', re: a.id }));
    // исходное стёрто (старые сообщения уходят из ленты, сброс игрока) — у ответа «Сообщение удалено», ответить нельзя
    db.prepare('DELETE FROM world_chat WHERE id = ?').run(a.id);
    const after = (await call(3, 'world/chat')).data;
    assert.deepEqual(after.msgs.find((m) => m.id === sent.id).re, { id: a.id, gone: true });
    await assert.rejects(call(3, 'world/say', { key: key(5), text: 'поздно', re: a.id }), /уже удалено/);
  } finally { db.close(); }
});

test('общий чат: цитата — начало длинного сообщения; текст игрока английскому не переводится', async () => {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = (id, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(id) } }, body);
  try {
    const long = 'Ура'.repeat(50); // 150 знаков
    const a = (await call(1, 'world/say', { key: 'long-msg-1', text: long })).data;
    const b = (await call(2, 'world/say', { key: 'long-msg-2', text: 'Попробуй ещё раз', re: a.id })).data;
    const c = (await call(3, 'world/say', { key: 'long-msg-3', text: 'Ок', re: b.id })).data; // не первый: одно сообщение в секунду
    const feed = (await call(4, 'world/chat')).data;
    const re = feed.msgs.find((m) => m.id === b.id).re;
    assert.equal(re.raw, `${long.slice(0, 90)}…`);
    // «Попробуй ещё раз» есть в словаре сервера, но это текст игрока: в ответе английскому он остаётся как есть — и в
    // сообщении, и в цитате
    const en = trResponse('world/chat', feed, 'en');
    assert.equal(en.msgs.find((m) => m.id === b.id).raw, 'Попробуй ещё раз');
    assert.equal(en.msgs.find((m) => m.id === c.id).re.raw, 'Попробуй ещё раз');
  } finally { db.close(); }
});

// Удалить своё сообщение (20.11.2026, «в меню своего сообщения — пункт „Удалить“ с подтверждением вторым нажатием»):
// только автор; номер уходит в gone ленты (у читающих гаснет на месте), у ответов на него — «Сообщение удалено».
test('общий чат: удалить можно только своё сообщение, у ответов — «Сообщение удалено»', async () => {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = (id, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(id) } }, body);
  try {
    const a = (await call(1, 'world/say', { key: 'unsay-test-1', text: 'Удалю потом' })).data;
    const b = (await call(2, 'world/say', { key: 'unsay-test-2', text: 'Ответ', re: a.id })).data;
    // чужое — нельзя
    await assert.rejects(call(2, 'world/unsay', { id: a.id }), /только своё/);
    for (const id of ['1', 0, -3, 1.5, null]) await assert.rejects(call(1, 'world/unsay', { id }), /Сообщения уже нет/, `id = ${JSON.stringify(id)}`);
    // своё — удаляется; в ответе (since) — лента без него и номер в gone
    const r = (await call(1, 'world/unsay', { id: a.id, since: 0 })).data;
    assert.equal(r.id, a.id);
    assert.deepEqual(r.gone, [a.id]);
    assert.equal(r.count, 1);
    assert.deepEqual(r.msgs.map((m) => m.id), [b.id]);
    assert.deepEqual(r.msgs[0].re, { id: a.id, gone: true });
    // у других — тоже: в опросе gone, ответ показывает «Сообщение удалено»
    const feed = (await call(3, 'world/chat')).data;
    assert.deepEqual(feed.gone, [a.id]);
    assert.deepEqual(feed.msgs.find((m) => m.id === b.id).re, { id: a.id, gone: true });
    // повтор (оборвалась связь) — не ошибка; номер в gone один раз
    assert.deepEqual((await call(1, 'world/unsay', { id: a.id })).data, { id: a.id, gone: [a.id] });
    // список удалённых помнит последние GUILD.chat.goneKeep
    db.prepare("UPDATE meta SET v = ? WHERE k = 'world_gone'").run(JSON.stringify(Array.from({ length: 40 }, (_, i) => 1000 + i)));
    await call(2, 'world/unsay', { id: b.id });
    const g = (await call(3, 'world/chat')).data.gone;
    assert.equal(g.length, 40);
    assert.equal(g.at(-1), b.id);
    assert.equal(g[0], 1001);
  } finally { db.close(); }
});

// Комнаты (20.11.2026, «сделай тут значок ру флага и сша для анг чата»): русская и английская — у каждой своя лента;
// без room (старый клиент) — русская; ответ — только на сообщение своей комнаты.
test('общий чат: русская и английская комнаты — разные ленты, ответ только внутри комнаты', async () => {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = (id, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(id) } }, body);
  try {
    const ru = (await call(1, 'world/say', { key: 'room-test-1', text: 'Привет' })).data; // без room — русская
    const en = (await call(2, 'world/say', { key: 'room-test-2', text: 'Hello', room: 'en' })).data;
    const fr = (await call(3, 'world/say', { key: 'room-test-3', text: 'Bonjour', room: 'fr' })).data; // нет такой — русская
    const ruFeed = (await call(4, 'world/chat', { room: 'ru' })).data;
    const enFeed = (await call(4, 'world/chat', { room: 'en' })).data;
    assert.equal(ruFeed.room, 'ru');
    assert.equal(enFeed.room, 'en');
    assert.deepEqual(ruFeed.msgs.map((m) => m.id), [ru.id, fr.id]);
    assert.deepEqual(enFeed.msgs.map((m) => m.id), [en.id]);
    assert.equal(ruFeed.count, 2);
    assert.equal(enFeed.count, 1);
    assert.equal(enFeed.first, en.id);
    assert.deepEqual((await call(4, 'world/chat')).data.msgs.map((m) => m.id), [ru.id, fr.id]); // старый клиент
    // ответ из английской на русское — отказ; внутри английской — можно, с цитатой
    await assert.rejects(call(5, 'world/say', { key: 'room-test-4', text: 'reply', re: ru.id, room: 'en' }), /уже удалено/);
    const r = (await call(5, 'world/say', { key: 'room-test-5', text: 'Hi!', re: en.id, room: 'en', since: en.id })).data;
    assert.equal(r.room, 'en');
    assert.deepEqual(r.msgs.map((m) => [m.id, m.re?.id]), [[r.id, en.id]]);
    // удаление своего — ответ с лентой своей комнаты
    const d = (await call(2, 'world/unsay', { id: en.id, room: 'en', since: 0 })).data;
    assert.equal(d.room, 'en');
    assert.deepEqual(d.msgs.map((m) => m.id), [r.id]);
    assert.deepEqual(d.msgs[0].re, { id: en.id, gone: true });
    assert.equal((await call(4, 'world/chat', { room: 'ru' })).data.count, 2);
  } finally { db.close(); }
});

// Точка на значке общего чата (13.12.2026, хозяин игры: «давай сделаем красную точку на общем чате когда там новые сообщения
// но не раздражающую»): опрос duel/inbox с комнатой отдаёт номер последнего чужого сообщения в ней — world (клиент сверяет его
// с тем, что видел в открытом чате). Своё — не в счёт, комнаты раздельно, удалённое автором — не в счёт.
test('общий чат: опрос duel/inbox с комнатой — номер последнего чужого сообщения (точка на значке)', async () => {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = (id, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(id) } }, body);
  const news = async (id, room) => (await call(id, 'duel/inbox', { room })).data.world;
  try {
    assert.equal(await news(1, 'ru'), 0); // чат пуст
    assert.equal((await call(1, 'duel/inbox')).data.world, undefined); // старый клиент комнату не шлёт — и поля нет
    const a = (await call(2, 'world/say', { key: 'dot-test-1', text: 'Есть кто?' })).data;
    assert.equal(await news(1, 'ru'), a.id);
    assert.equal(await news(2, 'ru'), 0); // своё сообщение — не новость для автора
    const b = (await call(1, 'world/say', { key: 'dot-test-2', text: 'Я тут' })).data;
    assert.equal(await news(1, 'ru'), a.id);
    assert.equal(await news(2, 'ru'), b.id);
    // английская комната — своя; незнакомая комната — русская
    const c = (await call(3, 'world/say', { key: 'dot-test-3', text: 'Hi!', room: 'en' })).data;
    assert.equal(await news(1, 'en'), c.id);
    assert.equal(await news(1, 'ru'), a.id);
    assert.equal(await news(1, 'xx'), a.id);
    // автор удалил своё — у остальных его больше нет
    await call(2, 'world/unsay', { id: a.id });
    assert.equal(await news(1, 'ru'), 0);
    assert.equal(await news(3, 'ru'), b.id);
    // запрос идёт по индексу комнаты, а не перебором всей таблицы
    const plan = db.prepare('EXPLAIN QUERY PLAN SELECT id FROM world_chat WHERE room = ? AND user_id <> ? ORDER BY id DESC LIMIT 1').all('ru', 1);
    assert.ok(plan.some((r) => /world_chat_room/.test(r.detail)), JSON.stringify(plan));
  } finally { db.close(); }
});
