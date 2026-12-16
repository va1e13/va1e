// Чат гильдии (server/game/guild.js, 14.11.2026): пишут и читают только участники, чистка текста и фильтр слов,
// частота, лента (первая страница, опрос since, история before), непрочитанное и «увиденное», удаление и права на него,
// хранение последних сообщений, исключение, роспуск и сброс игрока, лёгкие ответы, текст игрока не переводится.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser, tx } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { GUILD } from '../server/config.js';
import { resetPlayer } from '../server/game/reset.js';
import { trDeep } from '../server/i18n.js';

const CHAT = GUILD.chat;
// События гильдии строкой в ленте (вступил, вышел…, 19.11.2026) проверяет test/guild-chat2.test.js; здесь — сама
// переписка, и счёт сообщений должен быть точным: строки событий выключены (у каждого файла тестов свой процесс)
CHAT.events = false;
// часы подменяются: handle берёт Date.now()
const real = Date.now;
let shift = 0;
Date.now = () => real() + shift;
const tick = (ms) => { shift += ms; };

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: '9001' } });
  const call = async (uid, name, body = {}) => {
    try {
      return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const mk = async (id, level = GUILD.createLevel) => {
    await call(id, 'me');
    const u = loadUser(db, id);
    u.level = level; u.iskry = 10000;
    saveUser(db, u);
  };
  // гильдия: первый — глава, остальные вступают
  const guild = async (name, ids) => {
    await mk(ids[0]);
    const gid = (await call(ids[0], 'guild/create', { name, emblem: 'star:pink' })).data.view.guild.id;
    for (const id of ids.slice(1)) { await mk(id, GUILD.joinLevel); assert.ok((await call(id, 'guild/join', { id: gid })).ok); }
    return gid;
  };
  // сообщение с паузой: чаще раза в секунду и больше perMin в минуту сервер не принимает
  const say = async (uid, text, extra = {}) => { tick(3100); return call(uid, 'guild/say', { text, ...extra }); };
  // сразу много сообщений — прямо в базу
  const fill = (gid, uid, n) => {
    const ins = db.prepare('INSERT INTO guild_chat (guild_id, user_id, at, text) VALUES (?, ?, ?, ?)');
    for (let i = 1; i <= n; i++) ins.run(gid, uid, Date.now(), `№${i}`);
  };
  const count = (gid) => db.prepare('SELECT COUNT(*) AS n FROM guild_chat WHERE guild_id = ?').get(gid).n;
  return { db, call, mk, guild, say, fill, count };
}

test('чат гильдии: пишут и читают только участники, ответы лёгкие', async () => {
  const { call, mk, guild, say } = setup();
  await guild('Чат', [1, 2]);
  await mk(9);
  for (const [name, body] of [['guild/chat', {}], ['guild/say', { text: 'привет' }], ['guild/unsay', { id: 1 }]]) {
    assert.match((await call(9, name, body)).error, /не в гильдии/, name);
  }

  let r = await say(1, 'Всем привет');
  assert.ok(r.ok, r.error);
  assert.equal(r.me, undefined, 'guild/say — без профиля');
  assert.equal(r.data.msgs.length, 1);
  const m = r.data.msgs[0];
  assert.deepEqual(Object.keys(m).sort(), ['at', 'id', 'nick', 'raw', 'uid']);
  assert.equal(m.raw, 'Всем привет');
  assert.equal(m.uid, 1);
  assert.equal(r.data.last, m.id);

  r = await call(2, 'guild/chat');
  assert.equal(r.me, undefined, 'guild/chat — без профиля');
  assert.equal(r.data.reset, true);
  assert.equal(r.data.more, false);
  assert.deepEqual(r.data.msgs.map((x) => x.raw), ['Всем привет']);
  assert.equal(r.data.msgs[0].nick, (await call(1, 'me')).me.nick);

  // числа чата уходят клиенту в ростере: по ним он показывает вкладку
  assert.equal((await call(1, 'roster')).data.guild.chat.max, CHAT.max);
});

test('чат гильдии: чистка текста, длина и фильтр слов', async () => {
  const { call, guild, say } = setup();
  await guild('Текст', [1]);
  const ch = String.fromCharCode;
  const sent = async (text) => { const r = await say(1, text); assert.ok(r.ok, `${JSON.stringify(text)}: ${r.error}`); return r.data.msgs.at(-1).raw; };

  assert.equal(await sent('  привет \n\t  мир  '), 'привет мир', 'переводы строк и пробелы подряд — один пробел');
  assert.equal(await sent(`при${ch(0x200b)}вет${ch(0xfeff)}`), 'привет', 'знаки нулевой ширины убираются');
  assert.equal(await sent(`${ch(0x202e)}abc${ch(0x2066)}`), 'abc', 'смена направления письма убирается');
  assert.equal(await sent(`a${ch(0x2028)}b${ch(0x2029)}c${ch(0)}d`), 'a b c d', 'разделители строк и нулевой байт — в пробел');
  const family = String.fromCodePoint(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467);
  assert.equal(await sent(family), family, 'соединитель в составном эмодзи остаётся');
  assert.equal(await sent('<b>жир</b> & "кавычки"'), '<b>жир</b> & "кавычки"', 'разметка хранится как текст');

  // длина — в знаках, а не в половинках эмодзи
  assert.equal([...(await sent('я'.repeat(CHAT.max)))].length, CHAT.max);
  assert.equal([...(await sent(String.fromCodePoint(0x1f600).repeat(CHAT.max)))].length, CHAT.max);
  assert.match((await say(1, 'я'.repeat(CHAT.max + 1))).error, new RegExp(`не длиннее ${CHAT.max}`));

  for (const bad of ['', '   ', `${ch(0x200b)}${ch(0x200f)}`, '\n\n', ['привет'], { text: 'x' }, 123, null, undefined]) {
    assert.match((await say(1, bad)).error, /Пустое сообщение/, JSON.stringify(bad));
  }

  // слова из фильтра ника закрываются звёздочками, сообщение уходит
  assert.equal(await sent('ну ты и сука, FUCK'), 'ну ты и ****, ****');
  assert.equal(await sent(`ху${ch(0x200b)}йня`), '***ня', 'невидимый знак внутри слова не прячет его от фильтра');
});

test('чат гильдии: не чаще раза в секунду и не больше предела в минуту', async () => {
  const { call, guild, count } = setup();
  const gid = await guild('Частота', [1]);
  tick(5000);
  assert.ok((await call(1, 'guild/say', { text: 'раз' })).ok);
  assert.match((await call(1, 'guild/say', { text: 'два' })).error, /одно сообщение в секунду/);
  assert.equal(count(gid), 1);
  // пустое сообщение предел не тратит
  tick(CHAT.gapMs);
  assert.match((await call(1, 'guild/say', { text: ' ' })).error, /Пустое/);
  assert.ok((await call(1, 'guild/say', { text: 'два' })).ok);

  for (let i = 3; i <= CHAT.perMin; i++) { tick(CHAT.gapMs); assert.ok((await call(1, 'guild/say', { text: `№${i}` })).ok, String(i)); }
  tick(CHAT.gapMs);
  assert.match((await call(1, 'guild/say', { text: 'лишнее' })).error, /Подожди минуту/);
  assert.equal(count(gid), CHAT.perMin);
  tick(60e3);
  assert.ok((await call(1, 'guild/say', { text: 'снова можно' })).ok);
});

test('чат гильдии: первая страница, опрос новых и история', async () => {
  const { call, guild, say, fill } = setup();
  const gid = await guild('Лента', [1, 2]);
  fill(gid, 1, CHAT.page * 2 + 20); // 120 сообщений

  let r = await call(2, 'guild/chat');
  assert.equal(r.data.msgs.length, CHAT.page);
  assert.equal(r.data.reset, true);
  assert.equal(r.data.more, true);
  assert.equal(r.data.msgs.at(-1).raw, '№120');
  assert.equal(r.data.msgs[0].raw, '№71');
  assert.ok(r.data.msgs.every((m, i, a) => !i || m.id > a[i - 1].id), 'по порядку');
  const last = r.data.last, first = r.data.msgs[0].id;
  assert.equal(last, r.data.msgs.at(-1).id);

  // история: страница старше первой показанной
  r = await call(2, 'guild/chat', { before: first });
  assert.equal(r.data.older, true);
  assert.equal(r.data.reset, undefined);
  assert.equal(r.data.msgs.length, CHAT.page);
  assert.equal(r.data.msgs.at(-1).raw, '№70');
  assert.equal(r.data.more, true);
  r = await call(2, 'guild/chat', { before: r.data.msgs[0].id });
  assert.equal(r.data.msgs.length, 20);
  assert.equal(r.data.msgs[0].raw, '№1');
  assert.equal(r.data.more, false);

  // опрос: новых нет — пусто; появились — только они
  r = await call(2, 'guild/chat', { since: last });
  assert.deepEqual(r.data.msgs, []);
  assert.equal(r.data.reset, undefined);
  for (const t of ['а', 'б', 'в']) assert.ok((await say(1, t)).ok);
  r = await call(2, 'guild/chat', { since: last });
  assert.deepEqual(r.data.msgs.map((m) => m.raw), ['а', 'б', 'в']);
  assert.equal(r.data.reset, undefined);

  // накопилось больше страницы — лента целиком (последняя страница)
  fill(gid, 1, CHAT.page + 5);
  r = await call(2, 'guild/chat', { since: r.data.last });
  assert.equal(r.data.reset, true);
  assert.equal(r.data.more, true);
  assert.equal(r.data.msgs.length, CHAT.page);
  assert.equal(r.data.msgs.at(-1).raw, `№${CHAT.page + 5}`);

  // номера из запроса — только целые числа ≥ 1: всё прочее — «с начала»
  for (const bad of ['5', -1, 1.5, null, [3], {}, NaN, 1e300]) {
    r = await call(2, 'guild/chat', { since: bad, before: bad });
    assert.equal(r.data.reset, true, JSON.stringify(bad));
    assert.equal(r.data.older, undefined, JSON.stringify(bad));
  }
});

test('чат гильдии: непрочитанное — в профиле и в фоновом опросе, «увиденное»', async () => {
  const { call, mk, guild, say } = setup();
  await guild('Метки', [1, 2, 3]);
  await mk(9);
  assert.equal((await call(2, 'me')).me.guild.unread, 0);
  const a = (await say(1, 'первое')).data.last;
  const b = (await say(1, 'второе')).data.last;

  assert.equal((await call(1, 'me')).me.guild.unread, 0, 'свои сообщения — не непрочитанные');
  assert.equal((await call(2, 'me')).me.guild.unread, 2);
  assert.equal((await call(2, 'duel/inbox')).data.gchat, 2);
  assert.equal((await call(1, 'duel/inbox')).data.gchat, 0);
  const out = (await call(9, 'duel/inbox')).data;
  assert.equal('gchat' in out, false, 'не в гильдии — поля нет');
  assert.equal(out.invite, null);

  // открыл чат — прочитано; seen — до какого номера читал раньше
  let r = await call(2, 'guild/chat');
  assert.equal(r.data.seen, 0);
  assert.equal(r.data.last, b);
  assert.equal((await call(2, 'me')).me.guild.unread, 0);
  assert.equal((await call(2, 'duel/inbox')).data.gchat, 0);

  await say(1, 'третье');
  assert.equal((await call(2, 'me')).me.guild.unread, 1);
  r = await call(2, 'guild/chat', { since: b });
  assert.equal(r.data.seen, b);
  assert.deepEqual(r.data.msgs.map((m) => m.raw), ['третье']);
  assert.equal((await call(2, 'me')).me.guild.unread, 0);

  // история «увиденное» не двигает
  r = await call(3, 'guild/chat', { before: 1e9 });
  assert.equal(r.data.msgs.length, 3);
  assert.equal((await call(3, 'me')).me.guild.unread, 3);
  // написал сам — чужое до этого считается прочитанным (ответ приходит лентой)
  r = await say(3, 'я тут');
  assert.equal(r.data.seen, 0);
  assert.equal(r.data.msgs.length, 4);
  assert.equal((await call(3, 'me')).me.guild.unread, 0);
  assert.ok(a < b);
});

test('чат гильдии: своё сообщение удаляет автор, чужое — глава и заместители', async () => {
  const { db, call, guild, say, count } = setup();
  const gid = await guild('Удаление', [1, 2, 3, 4]);
  const other = await guild('Чужая', [7]);
  assert.ok((await call(1, 'guild/role', { user: 2, role: 'deputy' })).ok);
  const id = async (uid, text) => (await say(uid, text)).data.last;
  const m3 = await id(3, 'от третьего'), m4 = await id(4, 'от четвёртого'), m1 = await id(1, 'от главы'), m3b = await id(3, 'ещё от третьего');
  const foreign = await id(7, 'в другой гильдии');
  const feed = async (uid) => (await call(uid, 'guild/chat')).data;

  assert.match((await call(4, 'guild/unsay', { id: m3 })).error, /только глава и заместители/);
  assert.equal(count(gid), 4);

  let r = await call(3, 'guild/unsay', { id: m3 });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.gone, m3);
  assert.ok(r.me, 'guild/unsay — обычный ответ с профилем');
  assert.ok((await call(2, 'guild/unsay', { id: m4 })).ok, 'заместитель — чужое');
  assert.ok((await call(2, 'guild/unsay', { id: m1 })).ok, 'заместитель — и сообщение главы');
  assert.ok((await call(1, 'guild/unsay', { id: m3b })).ok, 'глава — чужое');
  let f = await feed(4);
  assert.deepEqual(f.msgs, []);
  assert.deepEqual(f.gone, [m3, m4, m1, m3b], 'номера удалённых уходят тем, кто в чате');
  assert.equal(f.last, 0);

  // уже удалено — не ошибка; сообщение другой гильдии не трогается
  assert.equal((await call(4, 'guild/unsay', { id: m3 })).data.gone, m3);
  assert.equal((await call(1, 'guild/unsay', { id: foreign })).data.gone, foreign);
  assert.equal(count(other), 1);
  assert.deepEqual((await feed(1)).gone, [m3, m4, m1, m3b], 'чужой номер в список не попал');
  for (const bad of ['1', 0, -1, 1.5, null, [m1], {}, undefined]) assert.match((await call(1, 'guild/unsay', { id: bad })).error, /уже нет/, JSON.stringify(bad));

  // гильдия помнит только последние goneKeep номеров
  for (let i = 0; i < CHAT.goneKeep + 3; i++) {
    const n = db.prepare('INSERT INTO guild_chat (guild_id, user_id, at, text) VALUES (?, ?, ?, ?)').run(gid, 1, Date.now(), 'x').lastInsertRowid;
    assert.ok((await call(1, 'guild/unsay', { id: Number(n) })).ok);
  }
  f = await feed(1);
  assert.equal(f.gone.length, CHAT.goneKeep);
  assert.equal(count(gid), 0);
});

test('чат гильдии: в базе — последние сообщения, остальные уходят', async () => {
  const { db, call, guild, say, fill, count } = setup();
  const gid = await guild('Хранение', [1]);
  const other = await guild('Соседи', [7]);
  fill(other, 7, 3);
  fill(gid, 1, CHAT.keep + 5);
  assert.equal(count(gid), CHAT.keep + 5);
  const r = await say(1, 'новое');
  assert.ok(r.ok, r.error);
  assert.equal(count(gid), CHAT.keep);
  assert.equal(count(other), 3, 'чужая гильдия не тронута');
  const rows = db.prepare('SELECT text FROM guild_chat WHERE guild_id = ? ORDER BY id').all(gid);
  assert.equal(rows[0].text, '№7');
  assert.equal(rows.at(-1).text, 'новое');
});

// 17.11.2026, хозяин игры: «чтобы чат стирал все переписки… оставлял только свежие… за последние 24 часа»
test('чат гильдии: сообщения старше суток удаляются — при чтении, при новом сообщении и при запуске сервера', async () => {
  const { db, call, guild, say, count } = setup();
  const gid = await guild('Сутки', [1, 2]);
  const quiet = await guild('Тихая', [3]);
  const H = 3600e3, keep = CHAT.keepHours * H;
  const put = (g, uid, text, ago) => db.prepare('INSERT INTO guild_chat (guild_id, user_id, at, text) VALUES (?, ?, ?, ?)').run(g, uid, Date.now() - ago, text);
  put(gid, 2, 'позавчера', 2 * keep);
  put(gid, 2, 'сутки и минута назад', keep + 60e3);
  put(gid, 2, 'почти сутки назад', keep - 60e3);
  put(gid, 2, 'час назад', H);
  put(quiet, 3, 'давно', 3 * keep);
  put(quiet, 3, 'только что', 0);
  // непрочитанное — только по свежим, ещё до того, как кто-то открыл ленту
  assert.equal((await call(1, 'me')).me.guild.unread, 2, 'старые сообщения в непрочитанное не идут');
  assert.equal((await call(1, 'duel/inbox')).data.gchat, 2);
  // лента: старше суток — нет, и в базе их больше нет
  const f = (await call(1, 'guild/chat')).data;
  assert.deepEqual(f.msgs.map((m) => m.raw), ['почти сутки назад', 'час назад']);
  assert.equal(f.more, false, 'раньше ничего нет');
  assert.equal(count(gid), 2);
  assert.equal(count(quiet), 2, 'чужая гильдия не тронута, пока её ленту не открыли');
  // прошли сутки: «почти сутки назад» тоже уходит — новое сообщение чистит ленту
  tick(2 * 60e3);
  assert.ok((await say(2, 'новое')).ok);
  assert.deepEqual(db.prepare('SELECT text FROM guild_chat WHERE guild_id = ? ORDER BY id').all(gid).map((r) => r.text), ['час назад', 'новое']);
  // при запуске сервера — у всех гильдий разом
  const { chatPurgeAll } = await import('../server/game/guild.js');
  assert.equal(chatPurgeAll(db), 1);
  assert.deepEqual(db.prepare('SELECT text FROM guild_chat WHERE guild_id = ?').all(quiet).map((r) => r.text), ['только что']);
  assert.equal((await call(1, 'roster')).data.guild.chat.keepHours, 24, 'клиенту — сколько хранятся сообщения');
});

test('чат гильдии: исключённый не читает, роспуск и сброс игрока убирают сообщения', async () => {
  const { db, call, guild, say, count } = setup();
  const gid = await guild('Уход', [1, 2, 3]);
  await say(2, 'от второго');
  await say(3, 'от третьего');
  await say(1, 'от главы');

  // исключённый: ни читать, ни писать; его сообщения остаются остальным
  assert.ok((await call(1, 'guild/kick', { user: 3 })).ok);
  assert.match((await call(3, 'guild/chat')).error, /не в гильдии/);
  assert.match((await call(3, 'guild/say', { text: 'пустите' })).error, /не в гильдии/);
  assert.equal((await call(3, 'me')).me.guild, null);
  let f = (await call(1, 'guild/chat')).data;
  assert.deepEqual(f.msgs.map((m) => m.raw), ['от второго', 'от третьего', 'от главы']);
  assert.ok(f.msgs[1].nick, 'ник ушедшего на месте');

  // полный сброс игрока — его сообщения пропадают
  tx(db, () => resetPlayer(db, 2, 'bk2', Date.now()));
  f = (await call(1, 'guild/chat')).data;
  assert.deepEqual(f.msgs.map((m) => m.raw), ['от третьего', 'от главы']);

  // роспуск — чата нет
  assert.ok((await call(1, 'guild/disband')).ok);
  assert.equal(count(gid), 0);
  assert.match((await call(1, 'guild/chat')).error, /не в гильдии/);
});

test('чат гильдии: текст игрока не переводится английскому игроку', () => {
  const r = trDeep({ msgs: [{ id: 1, nick: 'Ник', raw: 'Ты не в гильдии' }], error: 'Ты не в гильдии' });
  assert.equal(r.msgs[0].raw, 'Ты не в гильдии');
  assert.notEqual(r.error, 'Ты не в гильдии', 'обычные строки ответа переводятся по-прежнему');
});
