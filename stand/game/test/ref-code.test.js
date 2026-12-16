// Сменённая реф-ссылка и разовая чистка «друзей по ссылке» (game/referral.js, 12.11.2026): числовая ссылка хозяина
// игры стояла в рекламном посте, и все пришедшие становились его приглашёнными и друзьями.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser, getMeta, setMeta, tx } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { REFERRAL } from '../server/config.js';
import { resetRefCode, resolveRef, clearSocial, restoreSocial, leakedInviter, leakFix } from '../server/game/referral.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1', BOT_USERNAME: 'testbot' } });
  const call = (uid, name, body = {}, start = null) => api.handle(name, { headers: { 'x-dev-user': String(uid), ...(start ? { 'x-dev-start': start } : {}) } }, body);
  return { db, call };
}
const friendsOf = (db, id) => db.prepare('SELECT b FROM friends WHERE a = ? ORDER BY b').all(id).map((r) => r.b);
const gift = REFERRAL.invitee.ticketsVerse;

test('реф-ссылка: по числовой ссылке новичок привязан к пригласившему и сразу у него в друзьях', async () => {
  const { db, call } = setup();
  assert.match((await call(1, 'me')).me.refLink, /start=ref_1$/);
  const plain = (await call(90, 'me')).me.tickets.verse;
  const invited = (await call(2, 'me', {}, 'ref_1')).me.tickets.verse;
  assert.equal(invited - plain, gift, 'подарок приглашённого');
  assert.equal(loadUser(db, 2).referrerId, 1);
  assert.deepEqual(friendsOf(db, 1), [2]);
});

test('сменённая ссылка: по новому коду — друг, по прежней числовой — только подарок', async () => {
  const { db, call } = setup();
  await call(1, 'me');
  const code = tx(db, () => { const u = loadUser(db, 1); const c = resetRefCode(db, u); saveUser(db, u); return c; });
  assert.match(code, /^[a-z][a-z0-9]{7}$/);
  assert.ok((await call(1, 'me')).me.refLink.endsWith(`start=ref_${code}`), 'в игре показана новая ссылка');
  const plain = (await call(90, 'me')).me.tickets.verse;

  const old = (await call(2, 'me', {}, 'ref_1')).me.tickets.verse;
  assert.equal(old - plain, gift, 'по прежней ссылке подарок остаётся');
  assert.equal(loadUser(db, 2).referrerId, null, 'но пригласившего нет');
  assert.deepEqual(friendsOf(db, 1), [], 'и другом хозяина ссылки он не становится');
  assert.deepEqual(friendsOf(db, 2), []);

  await call(3, 'me', {}, `ref_${code}`);
  assert.equal(loadUser(db, 3).referrerId, 1);
  await call(4, 'me', {}, `ref_${code.toUpperCase()}`);
  assert.equal(loadUser(db, 4).referrerId, 1, 'регистр кода не важен');
  assert.deepEqual(friendsOf(db, 1), [3, 4]);

  const junk = (await call(5, 'me', {}, 'ref_zzzzzzzz')).me.tickets.verse;
  assert.equal(junk, plain, 'чужой набор букв — не код: ни подарка, ни пригласившего');
  assert.equal(loadUser(db, 5).referrerId, null);
  assert.equal(resolveRef(db, 'perf'), null);

  // вторая смена: первый код перестаёт приглашать
  const code2 = tx(db, () => { const u = loadUser(db, 1); const c = resetRefCode(db, u); saveUser(db, u); return c; });
  assert.notEqual(code2, code);
  assert.equal(resolveRef(db, `ref_${code}`), null);
  assert.deepEqual(resolveRef(db, `ref_${code2}`), { id: 1 });
});

test('реф-код из /start у бота: запись бота срабатывает при создании игрока — и новая, и прежняя числовая', async () => {
  const { db, call } = setup();
  await call(1, 'me');
  await call(10, 'me');
  tx(db, () => { const u = loadUser(db, 1); resetRefCode(db, u); saveUser(db, u); });
  setMeta(db, 'pendref:6', 'ref_10'); // так пишет бот теперь
  setMeta(db, 'pendref:7', '10'); // так писал раньше
  setMeta(db, 'pendref:8', '1'); // прежняя запись на игрока, который сменил ссылку
  await call(6, 'me');
  await call(7, 'me');
  await call(8, 'me');
  assert.equal(loadUser(db, 6).referrerId, 10);
  assert.equal(loadUser(db, 7).referrerId, 10);
  assert.equal(loadUser(db, 8).referrerId, null, 'ссылка сменена — пригласившего нет');
  assert.equal(loadUser(db, 8).ref.gift, true, 'подарок выдан');
  assert.deepEqual(friendsOf(db, 1), []);
});

test('снять друзей и приглашённых у игрока и вернуть обратно: остальных не трогает', async () => {
  const { db, call } = setup();
  await call(1, 'me');
  await call(5, 'me');
  await call(2, 'me', {}, 'ref_1');
  await call(3, 'me', {}, 'ref_1');
  await call(6, 'me', {}, 'ref_5'); // чужая пара — не трогать
  await call(4, 'me');
  await call(4, 'friends/add', { query: '1' }); // друг по заявке
  await call(1, 'friends/add', { query: '4' });
  assert.deepEqual(friendsOf(db, 1), [2, 3, 4]);
  const before = loadUser(db, 2).tickets.verse;
  const oldLink = (await call(1, 'me')).me.refLink;

  assert.equal(tx(db, () => clearSocial(db, 999, 'bk')), null, 'игрока нет — ничего не делает');
  assert.deepEqual(tx(db, () => clearSocial(db, 1, 'bk')), { friends: 3, referred: 2 });
  assert.deepEqual(friendsOf(db, 1), []);
  for (const id of [2, 3, 4]) assert.deepEqual(friendsOf(db, id), [], `у игрока ${id} его в друзьях больше нет`);
  assert.equal(loadUser(db, 2).referrerId, null);
  assert.equal(loadUser(db, 3).ref.by, null);
  assert.equal(loadUser(db, 2).tickets.verse, before, 'подарок приглашённого остаётся у игрока');
  assert.equal(loadUser(db, 6).referrerId, 5, 'чужие приглашённые на месте');
  assert.deepEqual(friendsOf(db, 5), [6]);
  assert.notEqual((await call(1, 'me')).me.refLink, oldLink, 'ссылка сменена');
  const backup = JSON.parse(getMeta(db, 'bk'));
  assert.equal(backup.id, 1);
  assert.deepEqual(backup.friends.map((f) => f[0]).sort(), [2, 3, 4], 'что было — сохранено');
  assert.deepEqual(backup.referred.sort(), [2, 3]);

  assert.deepEqual(tx(db, () => restoreSocial(db, 'bk')), { friends: 3, referred: 2 });
  assert.deepEqual(friendsOf(db, 1), [2, 3, 4]);
  assert.deepEqual(friendsOf(db, 4), [1]);
  assert.equal(loadUser(db, 2).referrerId, 1);
  assert.equal(loadUser(db, 3).ref.by, 1);
  assert.equal((await call(1, 'me')).me.refLink, oldLink, 'прежняя ссылка вернулась');
  assert.deepEqual(resolveRef(db, 'ref_1'), { id: 1 }, 'и снова приглашает');
});

test('чистка по ссылке из поста: аккаунту OWNER_ID всё возвращается, чистится тот, к кому идёт поток', async () => {
  const { db, call } = setup();
  // владелец сервера 1: трое друзей (двое приглашённых и один по заявке)
  await call(1, 'me');
  await call(2, 'me', {}, 'ref_1');
  await call(3, 'me', {}, 'ref_1');
  await call(4, 'me');
  await call(4, 'friends/add', { query: '1' });
  await call(1, 'friends/add', { query: '4' });
  // аккаунт 50: его ссылка стоит в посте — семеро новичков
  await call(50, 'me');
  for (const id of [51, 52, 53, 54, 55, 56, 57]) await call(id, 'me', {}, 'ref_50');
  assert.equal(leakedInviter(db), 50);
  // первая чистка прошла не по тому аккаунту, как на живом сервере: в сохранённом нет id
  assert.deepEqual(tx(db, () => clearSocial(db, 1, 'owner_ref_backup_20261112')), { friends: 3, referred: 2 });
  { const b = JSON.parse(getMeta(db, 'owner_ref_backup_20261112')); delete b.id; setMeta(db, 'owner_ref_backup_20261112', JSON.stringify(b)); }
  setMeta(db, 'owner_ref_reset_20261112', Date.now());
  assert.deepEqual(friendsOf(db, 1), []);
  assert.equal(leakedInviter(db), 50);

  const r = tx(db, () => leakFix(db, 1));
  assert.equal(r.found, true);
  assert.equal(r.by, 'flow', 'ника va1le в базе нет — аккаунт найден по потоку приглашённых');
  assert.equal(r.flow, true);
  assert.deepEqual({ friends: r.friends, referred: r.referred }, { friends: 7, referred: 7 });
  assert.deepEqual(r.undone, { friends: 3, referred: 2 });
  // владельцу сервера всё вернулось
  assert.deepEqual(friendsOf(db, 1), [2, 3, 4]);
  assert.equal(loadUser(db, 2).referrerId, 1);
  assert.deepEqual(resolveRef(db, 'ref_1'), { id: 1 }, 'его числовая ссылка снова приглашает');
  assert.match((await call(1, 'me')).me.refLink, /start=ref_1$/);
  // аккаунт из поста очищен
  assert.deepEqual(friendsOf(db, 50), []);
  for (const id of [51, 57]) { assert.equal(loadUser(db, id).referrerId, null); assert.deepEqual(friendsOf(db, id), []); }
  assert.deepEqual(resolveRef(db, 'ref_50'), { gift: true });
  await call(58, 'me', {}, 'ref_50');
  assert.deepEqual(friendsOf(db, 50), [], 'по ссылке из поста друзей больше не прибавляется');
  assert.equal(loadUser(db, 58).ref.gift, true, 'подарок по ней остаётся');
  const backup = JSON.parse(getMeta(db, 'ref_leak_backup_20261112'));
  assert.equal(backup.id, 50);
  assert.equal(backup.friends.length, 7);

  assert.equal(tx(db, () => leakFix(db, 1)), null, 'второй запуск ничего не делает');
  assert.deepEqual(friendsOf(db, 1), [2, 3, 4]);
});

test('чистка по ссылке из поста: аккаунт хозяина игры находится по нику в Telegram — «мой аккаунт va1le»', async () => {
  const { db, call } = setup();
  await call(1, 'me'); // OWNER_ID сервера — другой аккаунт
  await call(2, 'me', {}, 'ref_1');
  tx(db, () => clearSocial(db, 1, 'owner_ref_backup_20261112')); // первая чистка задела его
  setMeta(db, 'owner_ref_reset_20261112', Date.now());
  await call(70, 'me');
  { const u = loadUser(db, 70); u.tg.username = 'Va1Le'; saveUser(db, u); } // регистр ника не важен
  for (const id of [71, 72, 73]) await call(id, 'me', {}, 'ref_70'); // приглашённых мало — по потоку его бы не нашли
  assert.equal(leakedInviter(db), null);

  const r = tx(db, () => leakFix(db, 1));
  assert.equal(r.by, 'username');
  assert.deepEqual({ friends: r.friends, referred: r.referred }, { friends: 3, referred: 3 });
  assert.deepEqual(friendsOf(db, 70), []);
  assert.equal(loadUser(db, 71).referrerId, null);
  assert.deepEqual(resolveRef(db, 'ref_70'), { gift: true }, 'его прежняя ссылка — только подарок');
  assert.deepEqual(friendsOf(db, 1), [2], 'аккаунту OWNER_ID друзья возвращены');
  assert.deepEqual(resolveRef(db, 'ref_1'), { id: 1 });

  // хозяин игры и есть OWNER_ID: возвращать нечего, чистится он сам
  const same = setup();
  await same.call(1, 'me');
  { const u = loadUser(same.db, 1); u.tg.username = 'va1le'; saveUser(same.db, u); }
  await same.call(2, 'me', {}, 'ref_1');
  tx(same.db, () => clearSocial(same.db, 1, 'owner_ref_backup_20261112'));
  setMeta(same.db, 'owner_ref_reset_20261112', Date.now());
  const r2 = tx(same.db, () => leakFix(same.db, 1));
  assert.equal(r2.by, 'username');
  assert.equal(r2.undone, null);
  assert.deepEqual(friendsOf(same.db, 1), [], 'снятые друзья остаются снятыми');
});

test('чистка по ссылке из поста: явного потока нет — ничего не делает и метку не ставит', async () => {
  const { db, call } = setup();
  await call(1, 'me');
  await call(10, 'me');
  for (const id of [11, 12, 13, 14, 15]) await call(id, 'me', {}, 'ref_10');
  for (const id of [2, 21, 22]) await call(id, 'me', {}, 'ref_1'); // у 10 пятеро, у 1 трое: втрое не набирается
  assert.equal(leakedInviter(db), null);
  assert.deepEqual(tx(db, () => leakFix(db, 1)), { found: false });
  assert.equal(getMeta(db, 'ref_leak_fix_20261112'), null);
  assert.deepEqual(friendsOf(db, 10), [11, 12, 13, 14, 15]);

  const empty = setup();
  await empty.call(1, 'me');
  assert.deepEqual(tx(empty.db, () => leakFix(empty.db, 1)), { found: false }, 'пустая база (разработка) — тоже ничего');
});
