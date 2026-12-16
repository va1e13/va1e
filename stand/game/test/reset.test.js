// Полный сброс игрока (game/reset.js, 12.11.2026): хозяин игры попросил сбросить свой аккаунт и аккаунт второго
// разработчика перед приходом игроков. Сброшенный — как новый игрок; ник, код реф-ссылки и журнал платежей остаются.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser, getMeta, tx } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { PROMO_GIFT } from '../server/config.js';
import { resetRefCode, resolveRef } from '../server/game/referral.js';
import { resetPlayer, resetNamed } from '../server/game/reset.js';

const NOW = Date.UTC(2026, 10, 13, 12); // идёт акция для новичков
function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1', BOT_USERNAME: 'testbot' } });
  const call = (uid, name, body = {}, start = null) => api.handle(name, { headers: { 'x-dev-user': String(uid), ...(start ? { 'x-dev-start': start } : {}) } }, body);
  return { db, call };
}
const friendsOf = (db, id) => db.prepare('SELECT b FROM friends WHERE a = ? ORDER BY b').all(id).map((r) => r.b);
const count = (db, sql, ...a) => db.prepare(sql).get(...a).n;
const edit = (db, id, fn) => tx(db, () => { const u = loadUser(db, id); fn(u); saveUser(db, u); });

test('полный сброс: игрок как новый, остаются ник, язык, код ссылки, «Блеск» и журнал платежей', async () => {
  const { db, call } = setup();
  await call(1, 'me');
  await call(2, 'me', {}, 'ref_1'); // приглашённый и друг
  await call(1, 'tutorial/skip');
  edit(db, 1, (u) => {
    u.trophies = 900; u.iskry = 123456; u.tickets.verse = 77; u.lang = 'en';
    u.sub = { until: NOW + 5 * 86400e3 };
    resetRefCode(db, u);
  });
  db.prepare("INSERT INTO purchases (charge_id, user_id, pack, stars, created_at) VALUES ('ch1', 1, 'p', 50, ?)").run(NOW - 1000);
  db.prepare("INSERT INTO transactions (user_id, service, date, kind, stars, charge_id) VALUES (1, 'p', ?, 'payment', 50, 'ch1')").run(NOW - 1000);
  db.prepare("INSERT INTO likes (from_id, to_id, day) VALUES (2, 1, '2026-11-12')").run();
  const before = loadUser(db, 1);
  const steps = () => db.prepare('SELECT kind FROM milestones WHERE user_id = 1 ORDER BY kind').all().map((r) => r.kind);
  const stepsBefore = steps();
  const link = (await call(1, 'me')).me.refLink;
  const fresh = (await call(99, 'me')).me; // новый игрок без акции — с ним и сравниваем
  const pre = loadUser(db, 1); // прямо перед сбросом: «Блеск» успел добавить искр за день
  assert.ok(pre.iskry >= 123456);

  assert.equal(tx(db, () => resetPlayer(db, 555, 'bk', NOW)), null, 'игрока нет — ничего не делает');
  assert.deepEqual(tx(db, () => resetPlayer(db, 1, 'bk', NOW, { promo: true })), { id: 1 });
  const u = loadUser(db, 1);
  assert.equal(u.tutorial.done, false);
  assert.equal(u.tutorial.step, 0, 'обучение с начала');
  assert.equal(u.trophies, 0);
  assert.equal(u.iskry, fresh.iskry + PROMO_GIFT.iskry, 'искры как у новичка плюс подарок акции');
  assert.equal(u.tickets.verse, fresh.tickets.verse);
  assert.equal(u.tickets.std, fresh.tickets.std);
  assert.equal(Object.keys(u.cards).length, 5, 'пять стартовых карт');
  assert.equal(u.createdAt, before.createdAt, 'дата регистрации прежняя: в сводках он не новичок');
  assert.deepEqual(steps(), stepsBefore, 'первые шаги в аналитике не тронуты');
  assert.ok(stepsBefore.includes('start'));
  assert.equal(u.nick, before.nick);
  assert.equal(u.lang, 'en');
  assert.equal(u.ref.code, before.ref.code, 'код ссылки остаётся: прежняя числовая ссылка не должна снова приглашать');
  assert.deepEqual(resolveRef(db, 'ref_1'), { gift: true });
  assert.equal(u.sub.until, before.sub.until, 'оплаченный «Блеск» не сгорает');
  assert.equal(u.referrerId, null);
  assert.deepEqual(friendsOf(db, 1), []);
  assert.deepEqual(friendsOf(db, 2), []);
  assert.equal(loadUser(db, 2).referrerId, null, 'его приглашённые остаются без пригласившего');
  assert.equal(count(db, 'SELECT COUNT(*) n FROM likes WHERE to_id = 1'), 0);
  assert.equal(count(db, 'SELECT COUNT(*) n FROM purchases WHERE user_id = 1'), 1, 'журнал платежей на месте');
  assert.equal(count(db, 'SELECT COUNT(*) n FROM transactions WHERE user_id = 1'), 1);
  const backup = JSON.parse(getMeta(db, 'bk'));
  assert.equal(backup.row.trophies, 900, 'прежняя строка игрока сохранена');
  assert.equal(JSON.parse(backup.row.data).iskry, pre.iskry);

  const me = (await call(1, 'me')).me;
  assert.equal(me.tutorial.step, 0);
  assert.equal(me.tutorial.done, false);
  assert.equal(me.refLink, link, 'ссылка в игре та же, что была после смены');
  assert.equal(me.channel.need, false, 'идёт обучение — экран подписки ждёт его конца');
});

test('сброс названных аккаунтов: по нику в Telegram, один раз; ник в игре не совпал — не трогаем', async () => {
  const { db, call } = setup();
  const list = [{ username: 'va1le' }, { username: 'zaldrizass', nick: 'sas' }];
  for (const id of [70, 80, 90]) await call(id, 'tutorial/skip');
  edit(db, 70, (u) => { u.tg.username = 'Va1le'; u.trophies = 500; });
  edit(db, 80, (u) => { u.tg.username = 'Zaldrizass'; u.nick = 'SAS'; u.trophies = 700; });
  edit(db, 90, (u) => { u.trophies = 300; });

  const r = tx(db, () => resetNamed(db, list, NOW));
  assert.deepEqual(r, [{ username: 'va1le', found: true, by: 'username' }, { username: 'zaldrizass', found: true, by: 'username' }]);
  assert.equal(loadUser(db, 70).trophies, 0);
  assert.equal(loadUser(db, 80).trophies, 0);
  assert.equal(loadUser(db, 80).nick, 'SAS', 'ник остаётся');
  assert.equal(loadUser(db, 90).trophies, 300, 'остальных не трогает');
  assert.equal(JSON.parse(getMeta(db, 'reset_va1le_20261112_backup')).row.trophies, 500);
  assert.equal(JSON.parse(getMeta(db, 'reset_zaldrizass_20261112_backup')).row.trophies, 700);

  edit(db, 70, (u) => { u.trophies = 40; });
  assert.deepEqual(tx(db, () => resetNamed(db, list, NOW)), [], 'второй запуск ничего не делает');
  assert.equal(loadUser(db, 70).trophies, 40);

  // ник в Telegram найден, но в игре он под другим ником — не тот человек: не трогаем и метку не ставим
  const other = setup();
  await other.call(80, 'me');
  await other.call(81, 'me');
  edit(other.db, 80, (u) => { u.tg.username = 'zaldrizass'; u.nick = 'kto-to'; u.trophies = 700; });
  edit(other.db, 81, (u) => { u.nick = 'sas'; u.trophies = 600; });
  assert.deepEqual(tx(other.db, () => resetNamed(other.db, list, NOW)), [{ username: 'va1le', found: false }, { username: 'zaldrizass', found: true, mismatch: true }]);
  assert.equal(loadUser(other.db, 80).trophies, 700);
  assert.equal(loadUser(other.db, 81).trophies, 600);
  assert.equal(getMeta(other.db, 'reset_zaldrizass_20261112'), null);

  // ника в Telegram в базе нет — берём по нику в игре
  const byNick = setup();
  await byNick.call(81, 'me');
  edit(byNick.db, 81, (u) => { u.nick = 'Sas'; u.trophies = 600; });
  assert.deepEqual(tx(byNick.db, () => resetNamed(byNick.db, list, NOW)), [{ username: 'va1le', found: false }, { username: 'zaldrizass', found: true, by: 'nick' }]);
  assert.equal(loadUser(byNick.db, 81).trophies, 0);
});
