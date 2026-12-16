// Обязательная подписка на канал после обучения (CHANNEL, game/channel.js): кто не подписан — видит экран подписки,
// подписался — проходит; отписался — экран возвращается через несколько минут; проверить не вышло — игрока не держим;
// без бота (разработка, тесты) экрана нет.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { CHANNEL } from '../server/config.js';
import { channelNeed, channelCheck, channelProbe } from '../server/game/channel.js';

function setup(member) {
  const db = openDb(':memory:');
  const calls = [];
  // member: статус в канале; 'boom' — Telegram ответил ошибкой (бот не админ канала)
  const bot = async (method, body) => {
    calls.push([method, body]);
    if (method !== 'getChatMember') return {};
    const st = typeof member === 'function' ? member() : member;
    if (st === 'boom') throw new Error('Bot API getChatMember: Bad Request: member list is inaccessible');
    return { status: st };
  };
  const api = makeApi({ db, env: { DEV: '1' }, bot, channelGate: true });
  const call = (uid, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
  return { db, call, calls };
}

test('подписка на канал: пока идёт обучение, экрана нет; после обучения — нужен', async () => {
  const { call } = setup('left');
  const a = await call(1, 'me');
  assert.equal(a.me.tutorial.done, false);
  assert.equal(a.me.channel.need, false, 'в обучении не спрашиваем');
  assert.equal(a.me.channel.url, `https://t.me/${CHANNEL.username}`);
  const b = await call(1, 'tutorial/skip');
  assert.equal(b.me.tutorial.done, true);
  assert.equal(b.me.channel.need, true, 'обучение позади — нужна подписка');
});

test('подписка на канал: не подписан — не проходит, подписался — проходит и сразу больше не спрашивают', async () => {
  let status = 'left';
  const { call, calls, db } = setup(() => status);
  await call(2, 'tutorial/skip');
  const r1 = await call(2, 'channel/check');
  assert.equal(r1.data.ok, false);
  assert.equal(r1.me.channel.need, true);
  assert.deepEqual(calls.at(-1), ['getChatMember', { chat_id: `@${CHANNEL.username}`, user_id: 2 }]);
  status = 'member';
  const r2 = await call(2, 'channel/check');
  assert.equal(r2.data.ok, true);
  assert.equal(r2.me.channel.need, false);
  assert.equal((await call(2, 'me')).me.channel.need, false);
  assert.equal(loadUser(db, 2).chan.ok, true);
});

test('подписка на канал: подписку перепроверяют через несколько минут; отписался — экран возвращается', async () => {
  let status = 'member';
  const { call, db } = setup(() => status);
  await call(3, 'tutorial/skip');
  assert.equal((await call(3, 'channel/check')).data.ok, true);
  assert.ok(CHANNEL.recheckMinutes <= 10, 'отписка должна сказываться быстро: сутки доверия — это «подписка не обязательна»');
  const u = loadUser(db, 3);
  u.chan.at -= (CHANNEL.recheckMinutes + 1) * 60e3;
  saveUser(db, u);
  assert.equal((await call(3, 'me')).me.channel.need, true, 'отметка устарела — проверить снова');
  status = 'left';
  const r = await call(3, 'channel/check');
  assert.equal(r.data.ok, false);
  assert.equal(r.me.channel.need, true, 'отписался — экран подписки возвращается');
});

test('подписка на канал: Telegram не дал проверить (бот не админ канала) — игрока не держим', async () => {
  const { call, db } = setup('boom');
  await call(4, 'tutorial/skip');
  const r = await call(4, 'channel/check');
  assert.equal(r.data.ok, true);
  assert.equal(r.data.soft, true);
  assert.equal(r.me.channel.need, false);
  assert.equal(loadUser(db, 4).chan.soft, true);
  const u = loadUser(db, 4);
  u.chan.at -= (CHANNEL.softMinutes + 1) * 60e3;
  saveUser(db, u);
  assert.equal((await call(4, 'me')).me.channel.need, true, 'скоро проверить ещё раз: вдруг бота уже сделали админом');
});

test('подписка на канал: без бота (разработка, тесты, симуляции) экрана нет', async () => {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = (name) => api.handle(name, { headers: { 'x-dev-user': '5' } }, {});
  await call('tutorial/skip');
  assert.equal((await call('me')).me.channel.need, false);
  assert.equal((await call('channel/check')).data.ok, true);
});

test('подписка на канал: статусы Telegram', async () => {
  const ask = (st, extra = {}) => channelCheck(async () => ({ status: st, ...extra }), 1);
  for (const st of ['creator', 'administrator', 'member']) assert.equal((await ask(st)).ok, true, st);
  for (const st of ['left', 'kicked']) assert.equal((await ask(st)).ok, false, st);
  assert.equal((await ask('restricted', { is_member: true })).ok, true);
  assert.equal((await ask('restricted', { is_member: false })).ok, false);
  assert.equal(channelNeed({ tutorial: { done: true } }, Date.now(), false), false, 'выключено — не нужен');
});

test('подписка на канал: при запуске сервер узнаёт, видит ли бот подписчиков (админ ли он в канале)', async () => {
  const probe = (status) => channelProbe(async (method, body) => {
    if (method === 'getMe') return { id: 777 };
    assert.deepEqual(body, { chat_id: `@${CHANNEL.username}`, user_id: 777 });
    if (status === 'boom') throw new Error('Bot API getChatMember: Bad Request: member list is inaccessible');
    return { status };
  });
  assert.deepEqual(await probe('administrator'), { ok: true, channel: CHANNEL.username });
  assert.equal((await probe('left')).ok, false);
  const bad = await probe('boom');
  assert.equal(bad.ok, false);
  assert.match(bad.error, /member list is inaccessible/);
});
