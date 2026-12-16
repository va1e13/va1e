import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openDb } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { dueReminder, takeEventSlot, NOTIFY, photoUrl, PHOTO_VER, PHOTOS, TEXTS } from '../server/notify.js';
import { dayKey } from '../server/config.js';

// 15:00 по Москве = 12:00 UTC
const at = (day, hMsk, min = 0) => Date.UTC(2026, 10, day, hMsk - 3, min);

test('плановые напоминания: только днём, раз в сутки, «давно не заходил» один раз за отлучку', () => {
  const now = at(10, 15);
  const u = { id: 5, lastSeen: now - 5 * 3600e3, daily: { day: dayKey(now), boxOpened: false } };
  assert.equal(dueReminder(u, at(10, 9)), null, 'утром не пишем');
  assert.equal(dueReminder(u, at(10, 22)), null, 'вечером не пишем');
  assert.equal(dueReminder(u, now), 'box', 'сундук не открыт, игрока нет 5 часов');
  assert.equal(dueReminder({ ...u, lastSeen: now - 3600e3 }, now), null, 'был час назад — рано');
  assert.equal(dueReminder({ ...u, daily: { day: dayKey(now), boxOpened: true } }, now), null, 'сундук уже открыт');
  assert.equal(dueReminder({ ...u, notify: { lastDay: dayKey(now) } }, now), null, 'сегодня уже писали');
  assert.equal(dueReminder({ ...u, notify: { off: true } }, now), null, 'выключено в настройках');
  const idle = { id: 5, lastSeen: now - (NOTIFY.idleHours + 1) * 3600e3, daily: { day: '2026-11-08' } };
  assert.equal(dueReminder(idle, now), 'idle');
  assert.equal(dueReminder({ ...idle, notify: { idleSince: idle.lastSeen } }, now), null, 'за эту отлучку уже напоминали');
  assert.equal(dueReminder({ ...u, id: 900000000123 }, now), null, 'гостям из браузера не пишем');
});

test('уведомления по событию: не чаще раза в час на вид', () => {
  const u = { id: 7 };
  const now = Date.now();
  assert.equal(takeEventSlot(u, 'friend', now), true);
  assert.equal(takeEventSlot(u, 'friend', now + 60e3), false);
  assert.equal(takeEventSlot(u, 'trade', now + 60e3), true, 'другой вид — можно');
  assert.equal(takeEventSlot(u, 'friend', now + NOTIFY.eventGapMs + 1), true);
  assert.equal(takeEventSlot({ id: 8, notify: { off: true } }, 'friend', now), false);
});

test('настройки: напоминания выключаются и включаются, заявка в друзья зовёт уведомление', async () => {
  const sent = [];
  const api = makeApi({ db: openDb(':memory:'), env: { DEV: '1' }, notify: { event: (id, kind, text) => sent.push([id, kind, text]) } });
  const call = (uid, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
  assert.equal((await call(31, 'me')).me.settings.notify, true);
  assert.equal((await call(31, 'settings', { notify: false })).me.settings.notify, false);
  assert.equal((await call(31, 'settings', { notify: true })).me.settings.notify, true);
  const b = (await call(32, 'me')).me;
  assert.ok((await call(31, 'friends/add', { query: b.nick })).ok);
  assert.equal(sent.length, 1);
  assert.equal(sent[0][0], 32);
  assert.equal(sent[0][1], 'friend');
});

test('картинка напоминания: адрес с версией и по языку игрока, файл есть у каждого вида', () => {
  // Telegram держит картинку по адресу: без версии бот пять дней слал прежние картинки (до 12.11.2026)
  assert.equal(photoUrl('box', 'https://uwu.example/'), `https://uwu.example/visuals/bot/remind-box.jpg?v=${PHOTO_VER}`);
  assert.equal(photoUrl('box', 'https://uwu.example/', 'en'), `https://uwu.example/visuals/bot/remind-box-en.jpg?v=${PHOTO_VER}`, 'на картинке текст — английскому игроку своя');
  assert.equal(photoUrl('duel', 'https://uwu.example/?x=1'), `https://uwu.example/visuals/bot/remind-duel.jpg?v=${PHOTO_VER}`, 'у вызова на бой своя картинка: на ней заголовок');
  assert.deepEqual(Object.keys(PHOTOS).sort(), Object.keys(TEXTS).sort(), 'у каждого напоминания есть картинка');
  for (const kind of Object.keys(PHOTOS)) for (const lang of ['ru', 'en']) {
    const { pathname } = new URL(photoUrl(kind, 'https://uwu.example/', lang));
    assert.match(pathname, /^\/visuals\/bot\/remind-[a-z]+(-en)?\.jpg$/);
    assert.ok(fs.existsSync(new URL(`../public${pathname}`, import.meta.url)), `нет файла ${pathname} — собери: python promo/telegram/make.py remind`);
  }
  assert.ok(PHOTO_VER >= 3, 'версия поднята: 12.11.2026 на картинках появились логотип и заголовок');
});
