// Бездна: напоминания бота и то, что лист отдаёт для заставки недели и друзей (разбор Бездны 04.12.2026, пункты 10–12)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { dueReminder, makeNotifier, PHOTOS, TEXTS } from '../server/notify.js';
import { abyssReminder, abyssView } from '../server/game/abyss.js';
import { lbAbyss } from '../server/game/social.js';
import { ABYSS } from '../server/config.js';
import { abyssWeekKey as weekKey } from '../server/cards.js';

// декабрь 2026 (по Москве): неделя Бездны — с пятницы 00:00, вместе со сменой баннера (05.12.2026; до этого — с понедельника);
// 10.12 — четверг, последний день недели 04.12–11.12, 11.12 — пятница, первый день следующей; 6.12 — воскресенье, 14.12 — понедельник
const at = (day, hMsk, min = 0) => Date.UTC(2026, 11, day, hMsk - 3, min);
const WEEK = 7 * 86400e3;
// игрок, которому Бездна открыта (остров «Пляжный» и дальше, обучение пройдено), был в игре 5 часов назад, сундук не открыт
const player = (now, abyss, extra = {}) => ({ id: 5, trophies: 1500, stats: { best: 1500 }, tutorial: { done: true }, lastSeen: now - 5 * 3600e3,
  daily: { day: 'x', boxOpened: false }, abyss, ...extra });
const stars = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, 7])); // n залов по 3 звезды

test('пятница: «Бездна обновилась» — тем, кто брал звёзды на прошлой неделе и ещё не заходил на этой', () => {
  const fri = at(11, 13), prev = weekKey(fri - WEEK);
  const u = player(fri, { wk: prev, stars: stars(2) });
  assert.deepEqual(abyssReminder(u, fri), { kind: 'abyssNew' });
  assert.equal(dueReminder(u, fri), 'abyssNew', 'вместо сундука дня');
  assert.equal(dueReminder({ ...u, abyss: { wk: prev, stars: {} } }, fri), 'box', 'на прошлой неделе звёзд не брал — обычное');
  assert.equal(dueReminder({ ...u, abyss: { wk: weekKey(fri), stars: {} } }, fri), 'box', 'на этой неделе уже заходил');
  assert.equal(dueReminder({ ...u, notify: { abNew: weekKey(fri) } }, fri), 'box', 'на этой неделе уже писали');
  assert.equal(dueReminder({ ...u, notify: { off: true } }, fri), null, 'напоминания выключены');
  assert.equal(dueReminder({ ...u, trophies: 0, stats: {} }, fri), 'box', 'Бездна игроку ещё не открыта');
  assert.equal(dueReminder(u, at(11, 9)), null, 'утром не пишем');
  const mon = at(14, 13);
  assert.equal(abyssReminder(player(mon, { wk: weekKey(mon - WEEK), stars: stars(2) }), mon), null, 'в понедельник — нет: неделя идёт с пятницы');
});

test('четверг вечером: «до смены N ч, не взято N звёзд»; до вечера — ничего, чтобы место дня осталось ему', () => {
  const thuDay = at(10, 13), thuEve = at(10, ABYSS.remind.endHour, 30), wk = weekKey(thuEve);
  const u = player(thuEve, { wk, stars: stars(4) }); // 12 звёзд из 36
  assert.equal(dueReminder(player(thuDay, u.abyss), thuDay), null, 'днём сундук дня не напоминаем — вечером будет Бездна');
  assert.deepEqual(abyssReminder(u, thuEve), { kind: 'abyssEnd', hours: 6, left: 24 }, 'смена в 00:00 пятницы — через 5,5 ч, округляем вверх');
  assert.equal(dueReminder(u, thuEve), 'abyssEnd');
  assert.equal(TEXTS.abyssEnd(6, 24), 'До смены Бездны 6 ч — не взято звёзд: 24');
  assert.equal(dueReminder({ ...u, abyss: { wk, stars: stars(12) } }, thuEve), 'box', 'все 36 звёзд — не о чем');
  assert.equal(dueReminder({ ...u, abyss: { wk: weekKey(thuEve - WEEK), stars: stars(2) } }, thuEve), 'box', 'на этой неделе не заходил');
  assert.equal(dueReminder({ ...u, notify: { abEnd: wk } }, thuEve), 'box', 'уже писали');
  assert.equal(abyssReminder(u, at(12, 20)), null, 'в субботу — нет');
  const sunEve = at(6, ABYSS.remind.endHour, 30);
  assert.equal(abyssReminder(player(sunEve, { wk: weekKey(sunEve), stars: stars(4) }), sunEve), null, 'в воскресенье вечером — нет: до смены ещё четыре дня');
});

test('плановый проход шлёт напоминание Бездны с картинкой «бездна» и отмечает неделю', async () => {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = (uid, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
  await call(41, 'me');
  const thuEve = at(10, ABYSS.remind.endHour, 30);
  // игрок на «Пляжном», обучение пройдено, на этой неделе взял одну звезду
  const { loadUser, saveUser } = await import('../server/db.js');
  const u = loadUser(db, 41);
  Object.assign(u, { trophies: 1500, lastSeen: thuEve - 5 * 3600e3 });
  u.stats.best = 1500;
  u.tutorial = { ...(u.tutorial || {}), done: true };
  u.abyss = { wk: weekKey(thuEve), stars: { 1: 1 }, halves: {}, chests: [], slotFor: {} };
  saveUser(db, u);
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { calls.push([String(url), JSON.parse(init.body)]); return { ok: true, json: async () => ({ ok: true, result: {} }) }; };
  try {
    const n = await makeNotifier({ db, env: { BOT_TOKEN: 'x' }, appUrl: () => 'https://uwu.example/' }).run(thuEve);
    assert.equal(n, 1);
  } finally { globalThis.fetch = realFetch; }
  assert.equal(calls.length, 1);
  assert.match(calls[0][0], /sendPhoto$/);
  assert.match(calls[0][1].photo, /remind-abyss\.jpg/);
  assert.equal(calls[0][1].caption, 'До смены Бездны 6 ч — не взято звёзд: 35');
  assert.equal(PHOTOS.abyssNew, 'abyss');
  assert.equal(loadUser(db, 41).notify.abEnd, weekKey(thuEve), 'второй раз за неделю не напишет');
});

test('лист: прошлая неделя (звёзды и место) и друзья со звёздами этой недели', async () => {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = (uid, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
  const now = Date.now(), wk = weekKey(now), prev = weekKey(now - WEEK);
  for (const id of [51, 52, 53, 54]) await call(id, 'me');
  // 51 и 52 — друзья; 53 — не друг (его звёзды в листе 51 не видны)
  const b = (await call(52, 'me')).me;
  await call(51, 'friends/add', { query: b.nick });
  await call(52, 'friends/accept', { id: 51 });
  lbAbyss(db, 52, wk, 9, now - 1000);
  lbAbyss(db, 53, wk, 30, now - 1000);
  lbAbyss(db, 53, prev, 20, now - WEEK);
  lbAbyss(db, 51, prev, 14, now - WEEK + 5000);
  const { loadUser } = await import('../server/db.js');
  const v = abyssView(db, loadUser(db, 51), now);
  assert.deepEqual(v.prev, { stars: 14, place: 2 }, 'второй после 53-го');
  assert.deepEqual(v.friends.map((f) => [f.id, f.stars]), [[52, 9]]);
  assert.equal(v.friends[0].nick, b.nick);
  assert.ok('avatar' in v.friends[0] && 'photo' in v.friends[0], 'для авы в листе');
  assert.equal(abyssView(db, loadUser(db, 54), now).prev, null, 'на прошлой неделе не был');
});
