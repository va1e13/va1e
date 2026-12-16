// Закрытый тест (server/game/beta.js, 14.11.2026): на боевом сервере гильдии видят только админы и тестеры из списка,
// пока их не откроют всем. Список и переключатель — в админке (admin/beta*). Без betaGate (разработка) новое видят все.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser, setMeta, getMeta } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { GUILD } from '../server/config.js';
import { memberOf } from '../server/game/guild.js';

const OWNER = 7001, ADMIN = 7002, P1 = 7003, P2 = 7004, P3 = 7005;
const CLOSED = /открыты не всем/;
const GUILD_ROUTES = ['guild', 'guild/list', 'guild/view', 'guild/create', 'guild/join', 'guild/cancel', 'guild/accept', 'guild/decline',
  'guild/leave', 'guild/kick', 'guild/role', 'guild/transfer', 'guild/edit', 'guild/disband', 'guild/chat', 'guild/say', 'guild/unsay'];

function setup(betaGate = true) {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: String(OWNER) }, betaGate });
  const call = async (uid, name, body = {}) => {
    try {
      return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  // игрок, которому хватает уровня и искр на гильдию
  const mk = async (id, nick = null) => {
    await call(id, 'me');
    edit(id, (u) => { u.level = GUILD.createLevel; u.iskry = 10000; if (nick) u.nick = nick; });
  };
  const me = async (id) => (await call(id, 'me')).me;
  const create = (id, name = 'Тестовая') => call(id, 'guild/create', { name, emblem: 'star:pink' });
  return { db, call, edit, mk, me, create };
}

test('закрытый тест выключен (разработка, тесты): гильдии видят все', async () => {
  const { call, mk, me, create } = setup(false);
  await mk(P1); await mk(OWNER);
  assert.deepEqual((await me(P1)).features, { guild: true, guildb: true, items: true, gwar: true });
  assert.ok((await create(P1)).ok);
  const v = await call(OWNER, 'admin/beta');
  assert.equal(v.data.beta.gate, false);
  assert.deepEqual(v.data.beta.features, [{ id: 'guild', label: 'Гильдии', open: false }, { id: 'guildb', label: 'Гильдии: обмен и бои', open: false }, { id: 'items', label: 'Вещи для карт', open: false }, { id: 'gwar', label: 'Гильдии: битвы, сундук и лавка', open: false }]);
});

test('закрытый тест: гильдии видят только админы и тестеры', async () => {
  const { db, call, mk, me, create } = setup();
  await mk(OWNER); await mk(ADMIN); await mk(P1);
  setMeta(db, 'admins', JSON.stringify([{ id: ADMIN }]));

  // обычный игрок: раздела нет, гильдии в профиле нет, запросы гильдий закрыты
  let m = await me(P1);
  assert.deepEqual(m.features, { guild: false, guildb: false, items: false, gwar: false });
  assert.equal(m.guild, null);
  assert.equal(m.guildWait, null);
  for (const name of GUILD_ROUTES) {
    const r = await call(P1, name, { id: 1, name: 'Тайная', emblem: 'star:pink', text: 'привет', user: OWNER });
    assert.equal(r.ok, false, name);
    assert.match(r.error, CLOSED, name);
  }
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM guilds').get().n, 0);
  assert.equal('gchat' in (await call(P1, 'duel/inbox')).data, false);
  assert.ok((await call(P1, 'roster')).data.guild, 'числа гильдий в ростере остаются: вкладку решает features');

  // владелец и админ из списка бота — видят
  assert.deepEqual((await me(OWNER)).features, { guild: true, guildb: true, items: true, gwar: true });
  assert.deepEqual((await me(ADMIN)).features, { guild: true, guildb: true, items: true, gwar: true });
  const g = await create(OWNER);
  assert.ok(g.ok, g.error);
  assert.equal((await me(OWNER)).guild.id, g.data.view.guild.id);
  assert.ok((await call(ADMIN, 'guild/join', { id: g.data.view.guild.id })).ok);
  assert.equal((await call(ADMIN, 'duel/inbox')).data.gchat, 0);
});

test('закрытый тест: тестеров добавляют и убирают только админы', async () => {
  const { db, call, edit, mk, me, create } = setup();
  await mk(OWNER); await mk(P1, 'Аня Первая'); await mk(P2, 'Аня Вторая'); await mk(P3, 'Борис');
  edit(P3, (u) => { u.tg = { ...(u.tg || {}), username: 'boris_tg' }; });
  const gid = (await create(OWNER)).data.view.guild.id;

  for (const [name, body] of [['admin/beta', {}], ['admin/beta/add', { id: P1 }], ['admin/beta/remove', { id: P1 }], ['admin/beta/open', { key: 'guild', open: true }]]) {
    const r = await call(P1, name, body);
    assert.equal(r.error, 'Только для админов', name);
  }
  assert.deepEqual((await me(P1)).features, { guild: false, guildb: false, items: false, gwar: false }, 'сам себя игрок в тестеры не добавил');

  let v = (await call(OWNER, 'admin/beta')).data.beta;
  assert.equal(v.gate, true);
  assert.deepEqual(v.testers, []);

  // по нику в игре: один найден — добавлен
  let r = await call(OWNER, 'admin/beta/add', { q: 'Борис' });
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.data.beta.testers.map((p) => p.id), [P3]);
  assert.match(r.data.text, /добавлен в тестеры/);
  assert.equal(r.data.log[0].toNick, 'Борис');
  assert.deepEqual((await me(P3)).features, { guild: true, guildb: true, items: true, gwar: true });
  assert.ok((await call(P3, 'guild/join', { id: gid })).ok, 'тестер вступает в гильдию');
  assert.match((await call(OWNER, 'admin/beta/add', { q: '@boris_tg' })).error, /уже тестер/);

  // несколько подходящих — список на выбор, никто не добавлен; выбор — по номеру
  r = await call(OWNER, 'admin/beta/add', { q: 'аня' });
  assert.deepEqual(r.data.found.map((p) => p.id).sort(), [P1, P2]);
  assert.equal(r.data.beta, undefined);
  assert.deepEqual((await me(P1)).features, { guild: false, guildb: false, items: false, gwar: false });
  r = await call(OWNER, 'admin/beta/add', { id: P1 });
  assert.deepEqual(r.data.beta.testers.map((p) => p.id), [P3, P1]);
  // id строкой в поле поиска
  r = await call(OWNER, 'admin/beta/add', { q: String(P2) });
  assert.deepEqual(r.data.beta.testers.map((p) => p.id), [P3, P1, P2]);

  for (const [body, why] of [[{ q: '' }, /Впиши ник/], [{}, /Впиши ник/], [{ q: 'нет-такого-игрока' }, /Никого не нашли/], [{ id: 999999 }, /не найден/],
    [{ id: -1 }, /не найден/], [{ id: 1.5 }, /не найден/], [{ id: NaN }, /не найден|Впиши ник/], [{ id: String(P1) }, /Впиши ник/], [{ id: [P1] }, /Впиши ник/]]) {
    assert.match((await call(OWNER, 'admin/beta/add', body)).error, why, JSON.stringify(body));
  }

  // убрали из тестеров: раздел пропал, гильдия в профиле не видна, но игрок в ней остался
  r = await call(OWNER, 'admin/beta/remove', { id: P3 });
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.data.beta.testers.map((p) => p.id), [P1, P2]);
  let m = await me(P3);
  assert.deepEqual(m.features, { guild: false, guildb: false, items: false, gwar: false });
  assert.equal(m.guild, null);
  assert.match((await call(P3, 'guild')).error, CLOSED);
  assert.equal(memberOf(db, P3).guild_id, gid);
  for (const bad of [P3, String(P1), null, [P1], undefined]) assert.match((await call(OWNER, 'admin/beta/remove', { id: bad })).error, /нет в тестерах/, JSON.stringify(bad));
  // вернули — гильдия на месте
  assert.ok((await call(OWNER, 'admin/beta/add', { id: P3 })).ok);
  assert.equal((await me(P3)).guild.id, gid);
});

test('закрытый тест: открыть всем и снова оставить тестерам', async () => {
  const { call, mk, me, create } = setup();
  await mk(OWNER); await mk(P1);
  await create(OWNER);
  assert.deepEqual((await me(P1)).features, { guild: false, guildb: false, items: false, gwar: false });

  for (const [body, why] of [[{ key: '__proto__', open: true }, /Нет такого раздела/], [{ key: ['guild'], open: true }, /Нет такого раздела/], [{ open: true }, /Нет такого раздела/],
    [{ key: 'guild', open: 'yes' }, /Открыть или закрыть/], [{ key: 'guild' }, /Открыть или закрыть/], [{ key: 'guild', open: false }, /Уже только у тестеров/]]) {
    assert.match((await call(OWNER, 'admin/beta/open', body)).error, why, JSON.stringify(body));
  }

  let r = await call(OWNER, 'admin/beta/open', { key: 'guild', open: true });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.beta.features[0].open, true);
  assert.equal(r.data.log[0].text, 'Гильдии: открыто всем игрокам');
  assert.deepEqual((await me(P1)).features, { guild: true, guildb: false, items: false, gwar: false }, 'открыт один раздел — второй остаётся тестерам');
  assert.ok((await call(P1, 'guild/list')).ok);
  assert.match((await call(OWNER, 'admin/beta/open', { key: 'guild', open: true })).error, /Уже открыто всем/);

  r = await call(OWNER, 'admin/beta/open', { key: 'guild', open: false });
  assert.equal(r.data.log[0].text, 'Гильдии: снова только тестерам');
  assert.deepEqual((await me(P1)).features, { guild: false, guildb: false, items: false, gwar: false });
  assert.match((await call(P1, 'guild/list')).error, CLOSED);
});

test('закрытый тест: приглашение по ссылке ждёт, пока гильдии игроку закрыты', async () => {
  const { db, call, mk, create } = setup();
  await mk(OWNER); await mk(P1);
  const gid = (await create(OWNER)).data.view.guild.id;
  setMeta(db, `pendguild:${P1}`, String(gid));
  assert.equal((await call(P1, 'me')).data.guildInvite, undefined);
  assert.equal(getMeta(db, `pendguild:${P1}`), String(gid), 'приглашение не потрачено');
  assert.ok((await call(OWNER, 'admin/beta/add', { id: P1 })).ok);
  assert.equal((await call(P1, 'me')).data.guildInvite, gid);
  assert.equal((await call(P1, 'me')).data.guildInvite, undefined);
});

test('закрытый тест: мусор в записи — как пустой список', async () => {
  const { db, call, mk, me } = setup();
  await mk(OWNER); await mk(P1);
  for (const junk of ['{bad', '[]', '"x"', JSON.stringify({ testers: 'все', open: { guild: 'yes' } }), JSON.stringify({ testers: [String(P1), -1, 1.5, null], open: [] })]) {
    setMeta(db, 'beta', junk);
    assert.deepEqual((await me(P1)).features, { guild: false, guildb: false, items: false, gwar: false }, junk);
    assert.deepEqual((await me(OWNER)).features, { guild: true, guildb: true, items: true, gwar: true }, junk);
    assert.deepEqual((await call(OWNER, 'admin/beta')).data.beta.testers, [], junk);
  }
  assert.ok((await call(OWNER, 'admin/beta/add', { id: P1 })).ok);
  assert.deepEqual(JSON.parse(getMeta(db, 'beta')), { testers: [P1], open: { guild: false, guildb: false, items: false, gwar: false } });
});
