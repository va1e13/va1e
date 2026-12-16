// Админка в игре (game/admin-panel.js): права, поиск игрока, выдача ресурсов, журнал. И второй арт аватара в списках.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser, setMeta } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { POOL_ALL } from '../server/cards.js';
import { RARITY, TITLES } from '../server/config.js';

const OWNER = 7001, ADMIN = 7002, P1 = 7003, P2 = 7004;

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: String(OWNER) } });
  const call = async (uid, name, body = {}) => {
    try {
      return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  return { db, call, edit };
}
const grant = (call, to, kind, extra = {}) => call(OWNER, 'admin/grant', { to, kind, ...extra });

test('админка: только владельцу OWNER_ID и админам из списка бота', async () => {
  const { db, call } = setup();
  await call(P1, 'me');
  const me1 = (await call(P1, 'me')).me;
  assert.equal(me1.admin, undefined, 'у игрока поля нет');
  for (const [name, body] of [['admin/kinds', {}], ['admin/find', { q: 'a' }], ['admin/grant', { to: P1, kind: 'iskry', n: 100 }]]) {
    const r = await call(P1, name, body);
    assert.equal(r.ok, false, name);
    assert.equal(r.error, 'Только для админов');
  }
  assert.equal(loadUser(db, P1).iskry, me1.iskry, 'не админ себе ничего не выдал');

  assert.equal((await call(OWNER, 'me')).me.admin, true);
  const k = await call(OWNER, 'admin/kinds');
  assert.ok(k.ok, k.error);
  // + «Опыт гильдии игрока» и «Снять паузу гильдии» (гильдии, 14.11.2026), «Вещь для тянки» (вещи, 15.11.2026)
  // и четыре вида части «г» гильдий: жетоны, «закрыть неделю сундука», «начать битву», «закончить битву»
  assert.equal(k.data.kinds.length, 23); // 19.11.2026: + «Шапка гильдии игрока: убрать» (guildart)
  assert.deepEqual(k.data.log, []);

  setMeta(db, 'admins', JSON.stringify([{ id: ADMIN }]));
  assert.equal((await call(ADMIN, 'me')).me.admin, true, 'админ из «👑 Админы»');
  assert.ok((await call(ADMIN, 'admin/grant', { to: P1, kind: 'iskry', n: 5 })).ok);
  setMeta(db, 'admins', JSON.stringify([]));
  assert.equal((await call(ADMIN, 'admin/grant', { to: P1, kind: 'iskry', n: 5 })).error, 'Только для админов', 'сняли — сразу без прав');
});

test('админка: поиск по id, @нику в Telegram и нику в игре без учёта регистра', async () => {
  const { call, edit } = setup();
  for (const id of [OWNER, P1, P2]) await call(id, 'me');
  edit(P1, (u) => { u.nick = 'Котик'; u.tg.username = 'NamiFan'; });
  edit(P2, (u) => { u.nick = 'Котёнок'; });
  const find = async (q) => (await call(OWNER, 'admin/find', { q })).data.list.map((p) => p.id);
  assert.deepEqual(await find(String(P2)), [P2]);
  assert.deepEqual(await find('@namifan'), [P1]);
  assert.deepEqual(await find('кот'), [P1, P2]);
  assert.deepEqual(await find('КОТЁНОК'), [P2], 'точный ник — без учёта регистра');
  assert.deepEqual(await find('нет такого'), []);
  assert.equal((await call(OWNER, 'admin/find', { q: '  ' })).error, 'Впиши ник, @ник или id');
  const p = (await call(OWNER, 'admin/find', { q: '@NamiFan' })).data.list[0];
  assert.equal(p.username, 'NamiFan');
  assert.equal(p.nick, 'Котик');
  assert.ok(p.island && Number.isFinite(p.iskry) && p.tickets && Array.isArray(p.frames));
});

test('админка: валюта — выдать и снять (не ниже нуля), пределы за раз, журнал', async () => {
  const { db, call } = setup();
  await call(OWNER, 'me');
  await call(P1, 'me');
  const was = loadUser(db, P1);
  let r = await grant(call, P1, 'iskry', { n: 1000 });
  assert.ok(r.ok, r.error);
  assert.match(r.data.text, /^\+1\s000 искр$/);
  assert.equal(loadUser(db, P1).iskry, was.iskry + 1000);
  assert.equal(r.data.player.iskry, was.iskry + 1000);
  assert.equal(r.me.id, OWNER, 'в ответе — профиль админа');

  r = await grant(call, P1, 'iskry', { n: -(was.iskry + 1500) });
  assert.ok(r.ok, r.error);
  assert.equal(loadUser(db, P1).iskry, 0, 'снятие не уводит в минус');
  assert.match(r.data.text, /^−1\s000 искр$/, 'в журнале — сколько снялось на самом деле');

  assert.ok((await grant(call, P1, 'verse', { n: 10 })).ok);
  assert.ok((await grant(call, P1, 'std', { n: 5 })).ok);
  assert.ok((await grant(call, P1, 'essence', { n: 50 })).ok);
  const u = loadUser(db, P1);
  assert.equal(u.tickets.verse, was.tickets.verse + 10);
  assert.equal(u.tickets.std, was.tickets.std + 5);
  assert.equal(u.essence, (was.essence || 0) + 50);

  assert.match((await grant(call, P1, 'iskry', { n: 1000001 })).error, /^За раз — не больше 1\s000\s000$/);
  assert.equal((await grant(call, P1, 'iskry', { n: 0 })).error, 'Сколько выдать? Минус — снять');
  assert.equal((await grant(call, P1, 'xp', { n: -5 })).error, 'Это можно только выдать');
  assert.equal((await grant(call, P1, 'gold', { n: 5 })).error, 'Нет такого ресурса');
  assert.equal((await grant(call, 99999, 'iskry', { n: 5 })).error, 'Игрок не найден');

  const log = (await call(OWNER, 'admin/kinds')).data.log;
  assert.equal(log.length, 5, 'отказы в журнал не попадают');
  assert.equal(log[0].text, `+50 эссенции`);
  assert.equal(log[0].to, P1);
  assert.equal(log[0].by, OWNER);
  assert.match(log[4].text, /^\+1\s000 искр$/, 'новые сверху');
});

test('админка: тянки, на выбор, рамка, титул, пропуск, Блеск, автобой, опыт', async () => {
  const { db, call } = setup();
  await call(OWNER, 'me');
  await call(P1, 'me');
  const free = POOL_ALL.filter((c) => !loadUser(db, P1).cards[c.id]?.u && c.rarity === 'mythic');
  const [a, b] = free;

  let r = await grant(call, P1, 'shards', { card: a.id, n: RARITY.mythic.unlock });
  assert.ok(r.ok, r.error);
  assert.ok(r.data.text.endsWith('(открылась)'), r.data.text);
  assert.equal(loadUser(db, P1).cards[a.id].u, 1);
  assert.ok((await grant(call, P1, 'card', { card: b.id, n: 1 })).ok);
  assert.equal(loadUser(db, P1).cards[b.id].u, 1);
  assert.equal((await grant(call, P1, 'card', { card: 'nope-1', n: 1 })).error, 'Выбери тянку');

  const claims = loadUser(db, P1).claims.length;
  r = await grant(call, P1, 'pick', { rarity: 'legendary', n: 2 });
  assert.equal(r.data.text, 'Legendary на выбор ×2');
  const cl = loadUser(db, P1).claims;
  assert.equal(cl.length, claims + 2);
  assert.ok(cl.slice(-2).every((c) => c.rarity === 'legendary' && c.full));
  assert.equal((await grant(call, P1, 'pick', { rarity: 'gold', n: 1 })).error, 'Выбери редкость');

  assert.ok((await grant(call, P1, 'frame', { frame: 'anim' })).ok);
  assert.ok((await call(P1, 'me')).me.profile.frames.includes('anim'));
  assert.equal((await grant(call, P1, 'frame', { frame: 'anim' })).error, 'Эта рамка уже есть');
  assert.equal((await grant(call, P1, 'frame', { frame: 'golden' })).error, 'Выбери рамку');

  const title = Object.keys(TITLES).find((t) => !loadUser(db, P1).profile.titles.includes(t));
  assert.equal((await grant(call, P1, 'title', { title })).data.text, `Титул «${TITLES[title]}»`);
  assert.equal((await grant(call, P1, 'title', { title })).error, 'Этот титул уже есть');

  const pts = loadUser(db, P1).season.points;
  assert.ok((await grant(call, P1, 'pass', { n: 300 })).ok);
  assert.equal(loadUser(db, P1).season.points, pts + 300);
  assert.ok((await grant(call, P1, 'premium')).ok);
  assert.equal((await grant(call, P1, 'premium')).error, 'Премиум-пропуск уже есть');
  assert.equal((await grant(call, P1, 'sub', { n: 30 })).data.text, 'Подписка «Блеск» +30 дней');
  assert.ok((await grant(call, P1, 'auto')).ok);
  assert.equal((await grant(call, P1, 'auto')).error, 'Автобой уже есть');
  const lv = loadUser(db, P1).level;
  assert.ok((await grant(call, P1, 'xp', { n: 100000 })).ok);

  const me = (await call(P1, 'me')).me;
  assert.equal(me.season.premium, true);
  assert.equal(me.sub.active, true);
  assert.equal(me.autoBattle, true);
  assert.ok(me.level > lv);
  assert.ok(me.profile.titles.includes(title));
});

test('админка: выдача себе не затирается сохранением своего же запроса', async () => {
  const { db, call } = setup();
  const was = (await call(OWNER, 'me')).me.iskry;
  const r = await grant(call, OWNER, 'iskry', { n: 777 });
  assert.ok(r.ok, r.error);
  assert.equal(r.me.iskry, was + 777);
  assert.equal(loadUser(db, OWNER).iskry, was + 777);
});

test('аватар: преображённая карта-аватар — второй арт видят все (avatarAlt в лидерах и у админа)', async () => {
  const { call, edit } = setup();
  await call(OWNER, 'me');
  await call(P1, 'me');
  const id = POOL_ALL.find((c) => c.rarity === 'legendary').id;
  edit(P1, (u) => { u.cards[id] = { s: 0, u: 1, st: 6, lv: 50, art: 2 }; u.profile.avatar = id; u.trophies = 999999; });
  const row = async () => (await call(OWNER, 'leaderboard', { kind: 'trophies' })).data.top.find((p) => p.id === P1);
  assert.equal((await row()).avatarAlt, 1);
  assert.equal((await call(OWNER, 'admin/find', { q: String(P1) })).data.list[0].avatarAlt, 1);
  edit(P1, (u) => { u.cards[id].art = 1; });
  assert.equal((await row()).avatarAlt, 0, 'владелец вернул прежний арт — у всех прежний');
  edit(P1, (u) => { u.cards[id].st = 5; u.cards[id].art = 2; });
  assert.equal((await row()).avatarAlt, 0, 'без Преображения второго арта нет');
});
