// Гильдии, часть «а» (server/game/guild.js, docs/gildii.md): создание и лимит 12, вход (открытая, по заявке, закрытая,
// порог трофеев), роли и права, выход, исключение и пауза, прокачка (очки, дневные пределы, уровни), пропавший глава,
// сброс игрока, поля профиля и ссылка-приглашение.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser, tx, setMeta } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { GUILD, ISLANDS, weekKey } from '../server/config.js';
import { guildPoints, addGuildXp, guildLevel, memberOf, syncGuildLevels } from '../server/game/guild.js';
import { resetPlayer } from '../server/game/reset.js';
import { ensureDay } from '../server/game/user.js';

const OWNER = 9001;
function setup(env = {}) {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: String(OWNER), ...env } });
  const call = async (uid, name, body = {}) => {
    try {
      return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  // игрок нужного уровня с искрами и трофеями
  const mk = async (id, { level = GUILD.createLevel, iskry = 10000, trophies = 0 } = {}) => {
    await call(id, 'me');
    edit(id, (u) => { u.level = level; u.iskry = iskry; u.trophies = trophies; });
  };
  const guildRow = (id) => db.prepare('SELECT * FROM guilds WHERE id = ?').get(id);
  return { db, api, call, edit, mk, guildRow };
}
// часы подменяются: handle берёт Date.now()
const real = Date.now;
let shift = 0;
Date.now = () => real() + shift;
const later = (hours) => { shift += hours * 3600e3; };

const create = (call, id, name = 'Сакура', extra = {}) => call(id, 'guild/create', { name, emblem: 'star:pink', ...extra });

test('гильдии: создание — уровень, искры, имя и значок', async () => {
  const { call, mk, edit, guildRow } = setup();
  await mk(1, { level: GUILD.createLevel - 1 });
  let r = await create(call, 1);
  assert.equal(r.ok, false);
  assert.match(r.error, /с 8-го уровня/);

  edit(1, (u) => { u.level = GUILD.createLevel; u.iskry = GUILD.createCost - 1; });
  r = await create(call, 1);
  assert.match(r.error, /стоит 2000 искр/);

  edit(1, (u) => { u.iskry = 5000; });
  for (const [body, why] of [
    [{ name: 'аб', emblem: 'star:pink' }, /3–16 символов/],
    [{ name: 'длинное-предлинное имя гильдии', emblem: 'star:pink' }, /3–16 символов/],
    [{ name: ['Сакура'], emblem: 'star:pink' }, /3–16 символов/],
    [{ name: 'fuck you', emblem: 'star:pink' }, /нельзя/],
    [{ name: 'Сакура' }, /значок/],
    [{ name: 'Сакура', emblem: 'star:black' }, /значок/],
    [{ name: 'Сакура', emblem: 'star:pink:x' }, /значок/],
    [{ name: 'Сакура', emblem: { shape: 'star' } }, /значок/],
    [{ name: 'Сакура', emblem: 'star:pink', entry: 'vip' }, /как вступают/],
    [{ name: 'Сакура', emblem: 'star:pink', minTrophies: 123 }, /границам островов/],
    [{ name: 'Сакура', emblem: 'star:pink', minTrophies: '300' }, /границам островов/],
    [{ name: 'Сакура', emblem: 'star:pink', about: 'x'.repeat(GUILD.aboutMax + 1) }, /не длиннее/],
  ]) {
    r = await call(1, 'guild/create', body);
    assert.equal(r.ok, false, JSON.stringify(body));
    assert.match(r.error, why, JSON.stringify(body));
  }
  assert.equal((await call(1, 'me')).me.iskry, 5000, 'отказы ничего не списали');

  r = await create(call, 1, '  Сакура   Тян ', { about: ' Только  свои ', entry: 'request', minTrophies: 300 });
  assert.ok(r.ok, r.error);
  assert.equal(r.me.iskry, 5000 - GUILD.createCost);
  const g = r.data.view.guild;
  assert.equal(g.name, 'Сакура Тян', 'пробелы в имени схлопнуты');
  assert.equal(g.about, 'Только свои');
  assert.deepEqual([g.entry, g.minTrophies, g.level, g.xp, g.count, g.max, g.role], ['request', 300, 1, 0, 1, GUILD.max, 'leader']);
  assert.deepEqual([g.xpFrom, g.xpNext], [0, GUILD.levels[1]]);
  assert.equal(g.members[0].role, 'leader');
  assert.equal(g.log[0].t, 'create');
  // war и chest — часть «г»: битвы у новой гильдии нет, сундука прошлой недели — тоже
  const { reqEpic, ...mg } = r.me.guild; // reqEpic — открыт ли воскресный Epic: зависит от дня недели
  assert.equal(typeof reqEpic, 'boolean');
  assert.deepEqual(mg, { id: g.id, name: 'Сакура Тян', emblem: 'star:pink', role: 'leader', level: 1, requests: 0, unread: 0, mention: 0, reqNext: 0, war: null, chest: false });
  assert.equal(guildRow(g.id).leader_id, 1);

  // вторую — нельзя; то же имя в другом регистре — нельзя
  assert.match((await create(call, 1, 'Другая')).error, /уже в гильдии/);
  await mk(2);
  assert.match((await create(call, 2, 'сакура тян')).error, /уже есть/);
  assert.ok((await create(call, 2, 'Сакура 2')).ok);
});

test('гильдии: вход в открытую — уровень, порог трофеев и лимит 12', async () => {
  const { call, mk, edit } = setup();
  await mk(1);
  const gid = (await create(call, 1, 'Дюжина', { minTrophies: 300 })).data.view.guild.id;

  await mk(50, { level: GUILD.joinLevel - 1, trophies: 500 });
  assert.match((await call(50, 'guild/join', { id: gid })).error, /с 3-го уровня/);
  edit(50, (u) => { u.level = GUILD.joinLevel; u.trophies = 299; });
  assert.match((await call(50, 'guild/join', { id: gid })).error, /нужно 300 трофеев/);
  for (const bad of [0, -1, 1.5, 'abc', null, [gid], 999]) assert.match((await call(50, 'guild/join', { id: bad })).error, /не найдена/, String(bad));

  for (let id = 2; id <= GUILD.max; id++) {
    await mk(id, { level: GUILD.joinLevel, trophies: 300 });
    const r = await call(id, 'guild/join', { id: gid });
    assert.ok(r.ok, r.error);
    assert.equal(r.data.joined, gid);
    assert.equal(r.data.view.guild.count, id);
    assert.equal(r.me.guild.role, 'member');
  }
  edit(50, (u) => { u.trophies = 300; });
  assert.match((await call(50, 'guild/join', { id: gid })).error, /нет мест/);
  // карточка гильдии говорит то же самое заранее
  const card = (await call(50, 'guild/view', { id: gid })).data.card;
  assert.equal(card.count, GUILD.max);
  assert.equal(card.members.length, GUILD.max);
  assert.match(card.block, /нет мест/);
  assert.equal(card.mine, false);
  // в списке «куда вступить» полной гильдии нет, поиском по имени она находится
  assert.deepEqual((await call(50, 'guild/list')).data.list, []);
  assert.equal((await call(50, 'guild/list', { q: 'дюж' })).data.list[0].id, gid);
});

test('гильдии: вход по заявке, закрытая, свои заявки', async () => {
  const { db, call, mk } = setup();
  await mk(1); await mk(2); await mk(3);
  const gid = (await create(call, 1, 'По заявке', { entry: 'request' })).data.view.guild.id;
  const closed = (await create(call, 2, 'Закрытая', { entry: 'closed' })).data.view.guild.id;
  const open = (await create(call, 3, 'Открытая')).data.view.guild.id;

  await mk(10, { level: 3 }); await mk(11, { level: 3 }); await mk(12, { level: 3 });
  assert.match((await call(10, 'guild/join', { id: closed })).error, /закрыта/);

  let r = await call(10, 'guild/join', { id: gid });
  assert.equal(r.data.requested, gid);
  assert.equal(r.me.guild, null, 'заявка — ещё не вступление');
  assert.equal(r.data.view.lobby.requests[0].id, gid);
  assert.equal((await call(10, 'guild/view', { id: gid })).data.card.requested, true);
  assert.equal((await call(10, 'guild/join', { id: gid })).data.requested, gid, 'повторная заявка — та же');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM guild_requests').get().n, 1);

  // глава видит заявку: в профиле — счётчик, на странице — сам игрок
  const lead = await call(1, 'guild');
  assert.equal(lead.me.guild.requests, 1);
  assert.equal(lead.data.view.guild.requests[0].id, 10);

  // участник заявки не видит и принять не может
  await call(1, 'guild/edit', { entry: 'open' });
  assert.ok((await call(11, 'guild/join', { id: gid })).ok);
  await call(1, 'guild/edit', { entry: 'request' });
  assert.deepEqual((await call(11, 'guild')).data.view.guild.requests, []);
  assert.equal((await call(11, 'guild')).me.guild.requests, 0);
  assert.match((await call(11, 'guild/accept', { user: 10 })).error, /только глава и заместители/);
  assert.match((await call(11, 'guild/decline', { user: 10 })).error, /только глава и заместители/);

  // отклонили — заявки нет; подал снова и ещё в открытую вступил — заявка снялась сама
  assert.ok((await call(1, 'guild/decline', { user: 10 })).ok);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM guild_requests').get().n, 0);
  await call(10, 'guild/join', { id: gid });
  assert.ok((await call(10, 'guild/join', { id: open })).data.joined);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM guild_requests').get().n, 0, 'вступил в гильдию — заявки сняты');
  r = await call(1, 'guild/accept', { user: 10 });
  assert.equal(r.data.note, 'Заявки уже нет');

  // принять заявку
  await call(12, 'guild/join', { id: gid });
  r = await call(1, 'guild/accept', { user: 12 });
  assert.equal(r.data.accepted, 12);
  assert.equal(r.data.view.guild.count, 3);
  assert.equal((await call(12, 'me')).me.guild.id, gid);
  assert.equal((await call(1, 'guild')).data.view.guild.log[0].t, 'join');

  // отозвать свою заявку
  await mk(13, { level: 3 });
  await call(13, 'guild/join', { id: gid });
  r = await call(13, 'guild/cancel', { id: gid });
  assert.deepEqual(r.data.view.lobby.requests, []);
});

test('гильдии: заявок одновременно — три, заявка живёт неделю', async () => {
  const { db, call, mk } = setup();
  const ids = [];
  for (let k = 1; k <= 4; k++) { await mk(k); ids.push((await create(call, k, `Гильдия ${k}`, { entry: 'request' })).data.view.guild.id); }
  await mk(20, { level: 3 });
  for (const id of ids.slice(0, GUILD.requestsMax)) assert.equal((await call(20, 'guild/join', { id })).data.requested, id);
  assert.match((await call(20, 'guild/join', { id: ids[3] })).error, /не больше 3/);
  later(GUILD.requestDays * 24 + 1);
  assert.equal((await call(1, 'guild')).data.view.guild.requests.length, 0, 'старую заявку глава не видит');
  assert.equal((await call(1, 'guild/accept', { user: 20 })).data.note, 'Заявки уже нет');
  assert.equal((await call(20, 'guild/join', { id: ids[3] })).data.requested, ids[3], 'старые заявки больше не в счёт');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM guild_requests WHERE user_id = 20').get().n, 1);
});

test('гильдии: роли и права', async () => {
  const { call, mk, guildRow } = setup();
  await mk(1);
  const gid = (await create(call, 1, 'Права')).data.view.guild.id;
  for (const id of [2, 3, 4, 5]) { await mk(id, { level: 3 }); await call(id, 'guild/join', { id: gid }); }
  const roles = async () => Object.fromEntries((await call(1, 'guild')).data.view.guild.members.map((m) => [m.id, m.role]));

  // заместителей назначает только глава, не больше двух
  assert.match((await call(2, 'guild/role', { user: 3, role: 'deputy' })).error, /только глава/);
  assert.ok((await call(1, 'guild/role', { user: 2, role: 'deputy' })).ok);
  assert.ok((await call(1, 'guild/role', { user: 3, role: 'deputy' })).ok);
  assert.match((await call(1, 'guild/role', { user: 4, role: 'deputy' })).error, /не больше 2/);
  assert.match((await call(1, 'guild/role', { user: 4, role: 'leader' })).error, /Нет такой роли/);
  assert.match((await call(1, 'guild/role', { user: 1, role: 'member' })).error, /нет в гильдии/);
  assert.match((await call(1, 'guild/role', { user: 777, role: 'deputy' })).error, /нет в гильдии/);
  assert.deepEqual(await roles(), { 1: 'leader', 2: 'deputy', 3: 'deputy', 4: 'member', 5: 'member' });

  // заместитель: исключает участника, но не заместителя и не главу; участник — никого
  assert.match((await call(4, 'guild/kick', { user: 5 })).error, /только глава и заместители/);
  assert.match((await call(2, 'guild/kick', { user: 3 })).error, /нет прав/);
  assert.match((await call(2, 'guild/kick', { user: 1 })).error, /нет прав/);
  assert.match((await call(2, 'guild/kick', { user: 2 })).error, /Себя/);
  assert.ok((await call(2, 'guild/kick', { user: 5 })).ok);
  assert.equal((await call(5, 'me')).me.guild, null);
  assert.ok((await call(5, 'me')).me.guildWait > Date.now(), 'исключённому — пауза');

  // настройки: описание и вход — глава и заместители; имя и значок — только глава, имя — за искры
  assert.match((await call(4, 'guild/edit', { about: 'x' })).error, /только глава и заместители/);
  let r = await call(2, 'guild/edit', { about: 'Играем каждый день', entry: 'request', minTrophies: ISLANDS[2].from });
  assert.ok(r.ok, r.error);
  assert.deepEqual([guildRow(gid).about, guildRow(gid).entry, guildRow(gid).min_trophies], ['Играем каждый день', 'request', ISLANDS[2].from]);
  assert.match((await call(2, 'guild/edit', { emblem: 'moon:blue' })).error, /только глава/);
  assert.match((await call(2, 'guild/edit', { name: 'Новое имя' })).error, /только глава/);
  const before = (await call(1, 'me')).me.iskry;
  r = await call(1, 'guild/edit', { emblem: 'moon:blue', name: 'Новое имя' });
  assert.ok(r.ok, r.error);
  assert.equal(r.me.iskry, before - GUILD.renameCost);
  assert.deepEqual([r.me.guild.name, r.me.guild.emblem], ['Новое имя', 'moon:blue']);
  r = await call(1, 'guild/edit', { name: 'Новое имя', about: 'То же имя — бесплатно' });
  assert.equal(r.me.iskry, before - GUILD.renameCost);
  assert.equal(guildRow(gid).name_key, 'новое имя');

  // снять заместителя; передать главенство: прежний глава — заместитель, если есть место
  assert.ok((await call(1, 'guild/role', { user: 3, role: 'member' })).ok);
  assert.match((await call(2, 'guild/transfer', { user: 3 })).error, /только глава/);
  assert.ok((await call(1, 'guild/transfer', { user: 4 })).ok);
  assert.deepEqual(await roles(), { 4: 'leader', 1: 'deputy', 2: 'deputy', 3: 'member' });
  assert.equal(guildRow(gid).leader_id, 4);
  // мест для заместителя нет — прежний глава становится участником
  assert.ok((await call(4, 'guild/transfer', { user: 3 })).ok);
  assert.deepEqual(await roles(), { 3: 'leader', 1: 'deputy', 2: 'deputy', 4: 'member' });
});

test('гильдии: выход, пауза 24 часа, роспуск', async () => {
  const { db, call, mk, edit, guildRow } = setup();
  await mk(1); await mk(2);
  const a = (await create(call, 1, 'Первая')).data.view.guild.id;
  const b = (await create(call, 2, 'Вторая')).data.view.guild.id;
  await mk(3, { level: 3 });
  await call(3, 'guild/join', { id: a });

  // глава не выходит, пока в гильдии кто-то есть; один — только распускает
  assert.match((await call(1, 'guild/leave')).error, /передай главенство/);
  assert.match((await call(2, 'guild/leave')).error, /только распустить/);
  assert.match((await call(3, 'guild/disband')).error, /только глава/);

  let r = await call(3, 'guild/leave');
  assert.equal(r.data.left, a);
  assert.equal(r.me.guild, null);
  assert.ok(r.data.view.lobby.wait > Date.now());
  assert.match((await call(3, 'guild/join', { id: b })).error, /через 24 ч/);
  later(GUILD.rejoinHours - 1);
  assert.match((await call(3, 'guild/join', { id: b })).error, /через 1 ч/);
  later(1.01);
  assert.equal((await call(3, 'me')).me.guildWait, null);
  assert.equal((await call(3, 'guild/join', { id: b })).data.joined, b);

  // вышедшему нельзя и создать свою, пока идёт пауза
  await call(3, 'guild/leave');
  edit(3, (u) => { u.level = GUILD.createLevel; });
  assert.match((await create(call, 3, 'Своя')).error, /Создать гильдию можно через/);

  // роспуск: гильдии нет, участники свободны сразу, без паузы
  await mk(4, { level: 3 });
  await call(4, 'guild/join', { id: a });
  r = await call(1, 'guild/disband');
  assert.equal(r.data.disbanded, a);
  assert.equal(guildRow(a), undefined);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM guild_members WHERE guild_id = ?').get(a).n, 0);
  assert.equal((await call(1, 'me')).me.guildWait, null);
  assert.equal((await call(4, 'guild/join', { id: b })).data.joined, b, 'после роспуска паузы нет');
});

test('гильдии: прокачка — очки, дневные пределы, уровни и вклад', async () => {
  const { db, call, mk, guildRow } = setup();
  await mk(1);
  const gid = (await create(call, 1, 'Рост')).data.view.guild.id;
  await mk(2, { level: 3 });
  await call(2, 'guild/join', { id: gid });
  const P = GUILD.points;
  const now = Date.now();
  const points = (id, kind, t = now) => tx(db, () => { const u = loadUser(db, id); ensureDay(u, t); const n = guildPoints(db, u, kind, t); saveUser(db, u); return n; });

  // арена: 1 очко за победу, в счёт идут 15 побед в день
  let got = 0;
  for (let k = 0; k < P.arenaPerDay + 5; k++) got += points(1, 'arenaWin');
  assert.equal(got, P.arenaPerDay * P.arenaWin);
  // Испытания: 2 очка, три победы в день
  got = 0;
  for (let k = 0; k < P.trialPerDay + 2; k++) got += points(1, 'trialWin');
  assert.equal(got, P.trialPerDay * P.trialWin);
  assert.equal(points(1, 'unknown'), 0);
  const day1 = P.arenaPerDay * P.arenaWin + P.trialPerDay * P.trialWin; // 21
  assert.equal(guildRow(gid).xp, day1);
  // второй участник копит отдельно; игрок без гильдии не получает ничего
  assert.equal(points(2, 'arenaWin'), 1);
  await mk(3);
  assert.equal(points(3, 'arenaWin'), 0);
  assert.equal(guildRow(gid).xp, day1 + 1);
  // завтра предел снова полный
  assert.equal(points(1, 'arenaWin', now + 86400e3), 1);

  // вклад: всего и за неделю (следующая неделя — с нуля)
  let g = (await call(1, 'guild')).data.view.guild;
  const me = g.members.find((m) => m.id === 1);
  assert.equal(me.xp, day1 + 1);
  assert.equal(g.xp, day1 + 2);
  const m1 = memberOf(db, 1);
  assert.equal(m1.week, weekKey(now + 86400e3));
  db.prepare("UPDATE guild_members SET week = 'w0' WHERE user_id = 1").run();
  g = (await call(1, 'guild')).data.view.guild;
  assert.equal(g.members.find((m) => m.id === 1).wxp, 0, 'вклад прошлой недели не показывается');
  tx(db, () => addGuildXp(db, gid, 1, 4, Date.now()));
  assert.equal(memberOf(db, 1).wxp, 4);

  // уровни: пороги из GUILD.levels, новый уровень — в журнал
  assert.deepEqual([0, 299, 300, 1499, 1500, 29999, 30000, 1e9].map(guildLevel), [1, 1, 2, 2, 3, 9, 10, 10]);
  tx(db, () => addGuildXp(db, gid, null, GUILD.levels[1], Date.now()));
  g = (await call(1, 'guild')).data.view.guild;
  assert.equal(g.level, 2);
  assert.deepEqual([g.xpFrom, g.xpNext], [GUILD.levels[1], GUILD.levels[2]]);
  assert.deepEqual([g.log[0].t, g.log[0].v], ['level', 2]);
  assert.equal((await call(1, 'me')).me.guild.level, 2);
  tx(db, () => addGuildXp(db, gid, null, GUILD.levels.at(-1), Date.now()));
  g = (await call(1, 'guild')).data.view.guild;
  assert.deepEqual([g.level, g.xpNext], [GUILD.levels.length, null]);
  assert.equal(tx(db, () => addGuildXp(db, gid, null, NaN, Date.now())), 0);
});

test('гильдии: пороги уровней поменяли — уровни уже созданных гильдий пересчитываются при запуске', async () => {
  const { db, call, mk } = setup();
  await mk(1); await mk(2); await mk(3);
  const a = (await call(1, 'guild/create', { name: 'Старая', emblem: 'star:pink' })).data.created;
  const b = (await call(2, 'guild/create', { name: 'Новичок', emblem: 'moon:blue' })).data.created;
  const c = (await call(3, 'guild/create', { name: 'Сниженная', emblem: 'gem:teal' })).data.created;
  // как после смены порога 2-го уровня с 500 на 300: опыта уже хватает, а в строке гильдии — прежний уровень
  db.prepare('UPDATE guilds SET xp = ? WHERE id = ?').run(GUILD.levels[1] + 50, a);
  db.prepare('UPDATE guilds SET xp = ? WHERE id = ?').run(GUILD.levels[1] - 1, b);
  // и наоборот: пороги подняли — уровень опускается, в журнал это не идёт
  db.prepare('UPDATE guilds SET xp = ?, level = 4 WHERE id = ?').run(GUILD.levels[1], c);
  assert.equal((await call(1, 'guild')).data.view.guild.level, 1);
  assert.equal(tx(db, () => syncGuildLevels(db)), 2);
  const ga = (await call(1, 'guild')).data.view.guild;
  assert.deepEqual([ga.level, ga.xpFrom, ga.xpNext, ga.log[0].t, ga.log[0].v], [2, GUILD.levels[1], GUILD.levels[2], 'level', 2]);
  assert.equal((await call(2, 'guild')).data.view.guild.level, 1, 'до порога не хватает — уровень прежний');
  const gc = (await call(3, 'guild')).data.view.guild;
  assert.deepEqual([gc.level, gc.log.some((e) => e.t === 'level')], [2, false]);
  assert.equal(tx(db, () => syncGuildLevels(db)), 0, 'второй раз менять нечего');
});

test('гильдии: победа на арене даёт очко гильдии, поражение и обучение — нет', async () => {
  const { call, mk, guildRow } = setup();
  await mk(1);
  await call(1, 'tutorial/skip');
  await call(1, 'dev/grant', { autoBattle: true });
  const gid = (await create(call, 1, 'Арена')).data.view.guild.id;
  let wins = 0;
  for (let k = 0; k < 8; k++) {
    let b = (await call(1, 'battle/start')).data;
    assert.ok(!b.opp.tutorial);
    for (let guard = 0; !b.result && guard < 40; guard++) b = (await call(1, 'battle/act', { battleId: b.id, action: { type: 'auto' } })).data;
    assert.ok(b.result, 'бой должен закончиться');
    if (b.result.win) wins += 1;
    assert.equal(guildRow(gid).xp, wins * GUILD.points.arenaWin, `бой ${k + 1}`);
  }
  assert.ok(wins >= 1, `побед ${wins}: тест должен увидеть хотя бы одну победу`);
  // тренировочный бой обучения очков не даёт
  await mk(2);
  const g2 = (await create(call, 2, 'Новичок')).data.view.guild.id;
  let b = (await call(2, 'battle/start')).data;
  assert.equal(b.opp.tutorial, true);
  for (let guard = 0; !b.result && guard < 40; guard++) b = (await call(2, 'battle/act', { battleId: b.id, action: { type: 'auto', plain: true } })).data;
  assert.ok(b.result);
  assert.equal(guildRow(g2).xp, 0);
});

test('гильдии: глава пропал на 7 дней — главенство переходит', async () => {
  const { db, call, mk, guildRow } = setup();
  await mk(1);
  const gid = (await create(call, 1, 'Без главы')).data.view.guild.id;
  for (const id of [2, 3, 4]) { await mk(id, { level: 3 }); await call(id, 'guild/join', { id: gid }); later(0.01); }
  await call(1, 'guild/role', { user: 3, role: 'deputy' });
  const seen = (id, daysAgo) => db.prepare('UPDATE users SET last_seen = ? WHERE id = ?').run(Date.now() - daysAgo * 86400e3, id);

  // глава заходил 6 дней назад — на месте
  seen(1, GUILD.leaderIdleDays - 1);
  assert.equal((await call(2, 'guild')).data.view.guild.leaderId, 1);

  // пропал: заместитель тоже давно не заходил — главой становится самый давний участник из тех, кто заходил.
  // Страницу открывает четвёртый: он «заходит сейчас», но второй в гильдии дольше и заходил вчера
  seen(1, GUILD.leaderIdleDays + 1); seen(3, GUILD.leaderIdleDays + 2); seen(2, 1);
  let g = (await call(4, 'guild')).data.view.guild;
  assert.equal(g.leaderId, 2);
  assert.equal(guildRow(gid).leader_id, 2);
  const role = Object.fromEntries(g.members.map((m) => [m.id, m.role]));
  assert.deepEqual(role, { 2: 'leader', 1: 'deputy', 3: 'deputy', 4: 'member' });
  assert.deepEqual([g.log[0].t, g.log[0].auto], ['leader', 1]);

  // заместитель заходил — он первый в очереди, даже если участник в гильдии дольше
  seen(2, GUILD.leaderIdleDays + 1); seen(3, 2); seen(1, 30);
  g = (await call(4, 'guild')).data.view.guild;
  assert.equal(g.leaderId, 3);

  // никто, кроме открывшего, не заходил — главой становится он сам; открыл сам пропавший глава — ничего не меняется
  seen(3, 20); seen(2, 20); seen(1, 20);
  assert.equal((await call(3, 'guild')).data.view.guild.leaderId, 3);
  assert.equal((await call(4, 'guild')).data.view.guild.leaderId, 3, 'глава только что заходил');
});

test('гильдии: полный сброс игрока — он уходит из гильдии', async () => {
  const { db, call, mk, guildRow } = setup();
  await mk(1); await mk(5);
  const gid = (await create(call, 1, 'Сброс')).data.view.guild.id;
  const solo = (await create(call, 5, 'Одиночка', { entry: 'request' })).data.view.guild.id;
  for (const id of [2, 3]) { await mk(id, { level: 3 }); await call(id, 'guild/join', { id: gid }); later(0.01); }
  await mk(6, { level: 3 });
  await call(6, 'guild/join', { id: solo });
  await call(1, 'guild/role', { user: 3, role: 'deputy' });

  // участник
  tx(db, () => resetPlayer(db, 2, 'bk2', Date.now()));
  assert.equal(memberOf(db, 2), null);
  assert.equal((await call(2, 'me')).me.guild, null);
  assert.equal((await call(2, 'me')).me.guildWait, null, 'сброшенный начинает с чистого листа');
  // глава с людьми: главой становится заместитель
  tx(db, () => resetPlayer(db, 1, 'bk1', Date.now()));
  assert.equal(guildRow(gid).leader_id, 3);
  assert.deepEqual(db.prepare('SELECT user_id, role FROM guild_members WHERE guild_id = ?').all(gid).map((r) => [r.user_id, r.role]), [[3, 'leader']]);
  // глава-одиночка: гильдия удаляется вместе с заявками в неё
  tx(db, () => resetPlayer(db, 5, 'bk5', Date.now()));
  assert.equal(guildRow(solo), undefined);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM guild_requests').get().n, 0);
  // заявки сброшенного снимаются
  await mk(7, { level: 3 });
  await call(3, 'guild/edit', { entry: 'request' });
  await call(7, 'guild/join', { id: gid });
  tx(db, () => resetPlayer(db, 7, 'bk7', Date.now()));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM guild_requests').get().n, 0);
});

test('гильдии: профиль, ростер, ссылка-приглашение и выдача опыта из админки', async () => {
  const { db, api, call, mk, guildRow } = setup();
  assert.equal(api.roster().guild, GUILD);
  await mk(1);
  let me = (await call(1, 'me')).me;
  assert.deepEqual([me.guild, me.guildWait], [null, null]);
  const r = await create(call, 1, 'Ссылка');
  const gid = r.data.view.guild.id;
  assert.equal(r.data.view.guild.link, `g_${gid}`, 'без бота — только код');
  assert.equal((await call(1, 'guild/view', { id: gid })).data.card.link, `g_${gid}`);

  // с ботом — ссылка на игру (startapp) или на бота (start)
  const bot = setup({ BOT_USERNAME: 'uwu_cards_bot' });
  await bot.mk(1);
  assert.equal((await create(bot.call, 1, 'Бот')).data.view.guild.link, 'https://t.me/uwu_cards_bot?start=g_1');
  const app = setup({ BOT_USERNAME: 'uwu_cards_bot', APP_SHORT_NAME: 'play' });
  await app.mk(1);
  assert.equal((await create(app.call, 1, 'Игра')).data.view.guild.link, 'https://t.me/uwu_cards_bot/play?startapp=g_1');

  // приглашение через /start у бота: профиль отдаёт его один раз
  setMeta(db, 'pendguild:1', String(gid));
  assert.equal((await call(1, 'me')).data.guildInvite, gid);
  assert.equal((await call(1, 'me')).data.guildInvite, undefined);

  // админка: опыт гильдии игрока
  await call(OWNER, 'me');
  let g = await call(OWNER, 'admin/grant', { to: 1, kind: 'guildxp', n: 700 });
  assert.ok(g.ok, g.error);
  assert.deepEqual([guildRow(gid).xp, guildRow(gid).level], [700, 2]);
  await mk(2);
  g = await call(OWNER, 'admin/grant', { to: 2, kind: 'guildxp', n: 5 });
  assert.match(g.error, /не в гильдии/);
});

test('гильдии: поиск — без регистра, знаки % и _ не шаблоны', async () => {
  const { call, mk } = setup();
  const names = ['Сакура', 'сакура-2', 'Неон_сити', 'Неон сити', '100.процентов'];
  for (let k = 0; k < names.length; k++) { await mk(k + 1); assert.ok((await create(call, k + 1, names[k], k === 1 ? { entry: 'closed' } : {})).ok); }
  await mk(20, { level: 3 });
  const find = async (q) => (await call(20, 'guild/list', { q })).data.list.map((g) => g.name).sort();
  assert.deepEqual(await find('САКУРА'), ['Сакура', 'сакура-2'], 'поиском находится и закрытая');
  assert.deepEqual(await find('н_с'), ['Неон_сити']);
  assert.deepEqual(await find('%'), []);
  assert.deepEqual(await find({ a: 1 }), names.filter((n) => n !== 'сакура-2').sort(), 'мусор в запросе — как пустой: список открытых');
  const row = (await call(20, 'guild/list')).data.list.find((g) => g.name === 'Сакура');
  // с 19.11.2026 строка списка несёт ещё то, по чему выбирают: кто заходит (on, act) и счёт битв (wr); описание (raw), друзья
  // (fr, frN) и запрет на возврат (back) — только если есть (test/guild-lobby.test.js)
  assert.deepEqual(Object.keys(row).sort(), ['act', 'count', 'emblem', 'entry', 'id', 'level', 'max', 'minTrophies', 'name', 'on', 'wr']);
});
