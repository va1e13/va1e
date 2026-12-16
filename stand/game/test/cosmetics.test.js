import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { newUser } from '../server/game/user.js';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';

test('оформление профиля: доступность по достижениям, сохранение и прежние аватары', async () => {
  const db = openDb(':memory:');
  try {
    const api = makeApi({ db, env: { DEV: '1' } });
    const request = { headers: { 'x-dev-user': '81001' } };
    const call = (name, body = {}) => api.handle(name, request, body);
    const initial = await call('me');
    const originalAvatar = initial.me.profile.avatar;
    assert.ok(initial.me.profile.frames.includes('look-island-rookie'));
    assert.ok(!initial.me.profile.frames.includes('look-island-sakura'));
    await assert.rejects(call('profile', { avatar: 'look-island-sakura' }));
    await assert.rejects(call('profile', { frame: 'look-champion-crown' }));

    const u = loadUser(db, 81001);
    u.stats.best = 1200;
    u.profile.titles.push('verse_onepiece', 'season-1-top10');
    saveUser(db, u);
    const earned = await call('me');
    for (const id of ['look-island-sakura', 'look-verse-onepiece', 'look-champion-crown', 'look-champion-star', 'look-champion-laurel']) {
      assert.ok(earned.me.profile.frames.includes(id), id);
    }
    await assert.rejects(call('profile', { avatar: 'look-verse-onepiece' }));
    await call('profile', { avatar: originalAvatar, frame: 'look-island-sakura' });
    const equipped = loadUser(db, 81001).profile;
    assert.equal(equipped.avatar, originalAvatar);
    assert.equal(equipped.frame, 'look-island-sakura');
    await call('profile', { avatar: originalAvatar, frame: null });
    assert.equal(loadUser(db, 81001).profile.avatar, originalAvatar);
    await assert.rejects(call('profile', { avatar: 'not-a-portrait' }));
  } finally {
    db.close();
  }
});

// 01.12.2026: игрок с 8 000 кубков (ещё при восьми островах) — «мне выдались 2 новые рамки сами по себе»
test('рамки островов: первые восемь — по лучшим кубкам, с девятого — только кто на остров пришёл; надетая незаслуженная снимается', async () => {
  const db = openDb(':memory:');
  try {
    const api = makeApi({ db, env: { DEV: '1' } });
    const call = (name, body = {}) => api.handle(name, { headers: { 'x-dev-user': '81003' } }, body);
    const edit = (fn) => { const u = loadUser(db, 81003); fn(u); saveUser(db, u); };
    const isl = (m) => m.profile.frames.filter((x) => x.startsWith('look-island-')).map((x) => x.slice(12));
    await call('me');
    // набрал 8 000 до открытия новых островов, сброс сезона поставил на Олимп
    edit((u) => { u.trophies = 4200; u.stats.best = 8000; u.stats.island = 7; u.stats.islandGot = 7; u.profile.frame = 'look-island-dragon'; });
    let m = (await call('me')).me;
    assert.deepEqual(isl(m), ['rookie', 'beach', 'neon', 'sakura', 'ice', 'oasis', 'sky', 'olympus'], 'до Олимпа — все, новых нет');
    assert.equal(m.profile.frame, null, 'надетая рамка острова, где он не был, снята');
    assert.equal(loadUser(db, 81003).profile.frame, null);
    await assert.rejects(call('profile', { frame: 'look-island-inferno' }), /ещё не открыта/);
    // пришёл на Инферно
    edit((u) => { u.trophies = 5230; u.stats.island = 8; u.stats.islandGot = 8; });
    m = (await call('me')).me;
    assert.equal(isl(m).at(-1), 'inferno');
    assert.equal(isl(m).length, 9);
    await call('profile', { frame: 'look-island-inferno' });
    assert.equal((await call('me')).me.profile.frame, 'look-island-inferno', 'своя — не снимается');
    // новый сезон опустил ниже — рамка остаётся
    edit((u) => { u.trophies = 3300; u.stats.island = 6; });
    assert.equal((await call('me')).me.profile.frame, 'look-island-inferno');
    // прежние острова — по лучшим кубкам, даже если запись о приходе ниже
    edit((u) => { u.trophies = 0; u.stats.best = 1200; u.stats.island = 0; u.stats.islandGot = 0; u.profile.frame = 'look-island-sakura'; });
    m = (await call('me')).me;
    assert.deepEqual(isl(m), ['rookie', 'beach', 'neon', 'sakura']);
    assert.equal(m.profile.frame, 'look-island-sakura');
    // рамку нового острова выдал админ — она его
    edit((u) => { u.profile.frames = ['look-island-throne']; u.profile.frame = 'look-island-throne'; });
    assert.equal((await call('me')).me.profile.frame, 'look-island-throne');
  } finally {
    db.close();
  }
});

test('удалённый иллюстрированный аватар заменяется картой при обновлении базы', () => {
  const file = join(tmpdir(), `uwu-avatars-${randomUUID()}.sqlite`);
  let db;
  try {
    db = openDb(file);
    const u = newUser({ id: 81002, tg: {}, now: Date.now(), founders: false });
    u.nick = 'Migration Preview';
    const avatar = u.team.ids[0];
    u.profile.avatar = 'look-island-sakura';
    u.profile.frame = 'look-island-sakura';
    saveUser(db, u);
    db.close();
    db = undefined;
    db = openDb(file);
    const updated = loadUser(db, u.id);
    assert.equal(updated.profile.avatar, avatar);
    assert.equal(updated.profile.frame, 'look-island-sakura');
    assert.deepEqual(updated.cards, u.cards);
    assert.deepEqual(updated.team, u.team);
    db.close();
    db = undefined;
    db = openDb(file);
    assert.equal(loadUser(db, u.id).profile.avatar, avatar);
  } finally {
    db?.close();
    for (const suffix of ['', '-wal', '-shm']) rmSync(file + suffix, { force: true });
  }
});
