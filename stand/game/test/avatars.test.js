import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { newUser } from '../server/game/user.js';
import { setProfile } from '../server/game/progress.js';
import { makeAvatars, shownPhoto } from '../server/avatars.js';
import { avaOf } from '../server/game/arena.js';

function setup(photos) {
  const db = openDb(':memory:');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uwu-ava-'));
  const calls = [];
  let t = 1_000_000_000_000;
  const bot = async (method, body) => {
    calls.push(method);
    if (method === 'getUserProfilePhotos') return { total_count: photos().length ? 1 : 0, photos: photos().length ? [photos()] : [] };
    if (method === 'getFile') return { file_path: `photos/${body.file_id}.jpg` };
    throw new Error('unexpected ' + method);
  };
  const av = makeAvatars({ db, dir, bot, download: async (p) => Buffer.from(`img:${p}`), now: () => t });
  const u = newUser({ id: 42, tg: { id: 42, first_name: 'Тест' }, now: t });
  u.nick = 'Тест';
  saveUser(db, u);
  return { db, dir, av, calls, tick: (ms) => { t += ms; } };
}

const SIZES = [
  { file_id: 'small', file_unique_id: 'u160', width: 160, height: 160 },
  { file_id: 'mid', file_unique_id: 'u320', width: 320, height: 320 },
  { file_id: 'big', file_unique_id: 'u640', width: 640, height: 640 },
];

test('ава из Telegram: берётся 640 px, кладётся в файл, версия — в игроке; раз в сутки', async () => {
  let ph = SIZES;
  const s = setup(() => ph);
  assert.equal(await s.av.refresh(42), 'u640');
  assert.equal(fs.readFileSync(s.av.file(42), 'utf8'), 'img:photos/big.jpg');
  const u = loadUser(s.db, 42);
  assert.equal(u.tgPhoto.v, 'u640');
  assert.equal(shownPhoto(u), 'u640');

  assert.equal(s.av.refresh(42), null, 'сразу второй раз не спрашиваем');
  s.tick(11 * 60 * 1000);
  assert.equal(s.av.refresh(42), null, 'и через 10 минут — тоже, проверка раз в сутки');

  s.tick(24 * 3600 * 1000);
  const before = s.calls.length;
  assert.equal(await s.av.refresh(42), 'u640');
  assert.deepEqual(s.calls.slice(before), ['getUserProfilePhotos'], 'то же фото — заново не качаем');

  ph = [];
  s.tick(25 * 3600 * 1000);
  assert.equal(await s.av.refresh(42), '');
  assert.ok(!fs.existsSync(s.av.file(42)), 'фото убрали в Telegram — файла нет');
  assert.equal(shownPhoto(loadUser(s.db, 42)), null, 'показываем карту');
});

test('ава из Telegram: игрок может выбрать карту вместо фото', async () => {
  const s = setup(() => SIZES);
  await s.av.refresh(42);
  const u = loadUser(s.db, 42);
  setProfile(u, { avaTg: false });
  assert.equal(shownPhoto(u), null);
  setProfile(u, { avaTg: true });
  assert.equal(shownPhoto(u), 'u640');
});

test('ава соперника в бою (avaOf): фото, если игрок его не скрыл, и карта-аватар на замену', async () => {
  const s = setup(() => SIZES);
  await s.av.refresh(42);
  const u = loadUser(s.db, 42);
  u.profile.avatar = Object.keys(u.cards)[0];
  assert.deepEqual(avaOf(u), { photo: 'u640', avatar: u.profile.avatar, avatarAlt: 0 });
  setProfile(u, { avaTg: false });
  assert.equal(avaOf(u).photo, null, 'скрыл фото — в бою тоже карта');
  assert.deepEqual(avaOf({ profile: {} }), { photo: null, avatar: null, avatarAlt: 0 }, 'без фото и без карты — пусто');
});
