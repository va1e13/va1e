// Приглашение в гильдию письмом (22.11.2026, server/game/guild-invite.js): глава и заместители зовут игрока — ему письмо в
// почту с «Вступить» / «Нет». Права, каждая причина отказа, пределы (за день, того же игрока, у одного игрока), вступление
// в закрытую и по заявке и ниже порога трофеев, пауза и запрет на возврат, места, отказ, срок, роспуск, письмо — не
// награда, закрытый тест, список «Кого позвать», карточка игрока, перевод, два запроса разом, бот, старая база.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDb, loadUser, saveUser, setMeta, getMeta } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { GUILD } from '../server/config.js';
import { makeNotifier } from '../server/notify.js';
import { nextWarStart, warSlot } from '../server/game/guild-war.js';
import { trText, trResponse } from '../server/i18n.js';

const OWNER = 9001;
const INV = GUILD.invite;
const DAY = 86400e3, MSK = 3 * 3600e3;
// часы сервера — Date.now: later сдвигает их вперёд
const real = Date.now;
let shift = 0;
Date.now = () => real() + shift;
process.on('exit', () => { Date.now = real; });
const later = (hours) => { shift += hours * 3600e3; };
// на следующий день по Москве, в hour часов (пределы «за день» не должны перескочить полночь посреди проверки)
const nextMskDay = (hour = 12) => { const now = Date.now(); shift += (Math.floor((now + MSK) / DAY) + 1) * DAY - MSK + hour * 3600e3 - now; };
const tick = () => new Promise((r) => setImmediate(r));

function setup({ betaGate = false, notifier = null } = {}) {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: String(OWNER) }, betaGate, notify: notifier ? notifier(db) : null });
  const call = async (uid, name, body = {}) => {
    try {
      return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  const mk = async (id, { level = GUILD.createLevel, trophies = 0, nick = null } = {}) => {
    await call(id, 'me');
    edit(id, (u) => { u.level = level; u.iskry = 10000; u.trophies = trophies; if (nick) u.nick = nick; });
  };
  const create = async (id, name, extra = {}) => {
    const r = await call(id, 'guild/create', { name, emblem: 'star:pink', ...extra });
    assert.ok(r.ok, r.error);
    return r.data.view.guild.id;
  };
  const join = async (id, gid) => { const r = await call(id, 'guild/join', { id: gid }); assert.ok(r.ok, r.error); };
  const invite = (from, to) => call(from, 'guild/invite', { to });
  const letters = async (id) => (await call(id, 'mail')).data.list;
  const invites = async (id) => (await letters(id)).filter((l) => l.invite);
  const answer = (id, mail, a) => call(id, 'mail/invite', { id: mail, answer: a });
  const member = (id) => db.prepare('SELECT guild_id FROM guild_members WHERE user_id = ?').get(id)?.guild_id || null;
  // гильдия до полного состава: игроки с номерами from, from + 1, …
  const fill = async (gid, from) => {
    let id = from;
    while (db.prepare('SELECT COUNT(*) AS n FROM guild_members WHERE guild_id = ?').get(gid).n < GUILD.max) { await mk(id); await join(id, gid); id++; }
  };
  return { db, api, call, edit, mk, create, join, invite, letters, invites, answer, member, fill };
}

test('позвать могут только глава и заместители; мусор вместо игрока — отказ, а не ошибка сервера', async () => {
  const t = setup();
  await t.mk(1, { nick: 'Глава' }); await t.mk(2, { nick: 'Участница' }); await t.mk(3, { nick: 'Зам' });
  await t.mk(4, { nick: 'Свободная' }); await t.mk(5, { nick: 'Ещё_одна' });
  const gid = await t.create(1, 'Сакура');
  await t.join(2, gid); await t.join(3, gid);
  assert.ok((await t.call(1, 'guild/role', { user: 3, role: 'deputy' })).ok);

  assert.match((await t.invite(4, 5)).error, /Ты не в гильдии/);
  for (const name of ['guild/invite', 'guild/invite/who']) {
    const r = await t.call(2, name, { to: 4 });
    assert.equal(r.ok, false, name);
    assert.match(r.error, /только глава и заместители/, name);
  }
  for (const to of [undefined, null, '', 'abc', '4x', ' 4', -4, 0, 4.5, NaN, Infinity, [4], [[4]], { id: 4 }, '__proto__', 'constructor', true, '9'.repeat(16), 999999]) {
    const r = await t.invite(1, to);
    assert.equal(r.ok, false, String(to));
    assert.match(r.error, /Игрок не найден/, JSON.stringify(to) ?? String(to));
  }
  assert.match((await t.invite(1, 1)).error, /Себя не пригласить/);
  assert.match((await t.invite(1, 2)).error, /Игрок уже в гильдии/, 'участник своей гильдии');
  assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM guild_invites').get().n, 0, 'отказы ничего не записали');

  const r = await t.invite(1, '4'); // номер строкой из цифр — можно
  assert.ok(r.ok, r.error);
  assert.equal(r.me, undefined, 'лёгкий ответ — без профиля');
  assert.equal(r.data.sent.id, 4);
  assert.equal(r.data.sent.nick, 'Свободная');
  assert.equal(r.data.left, INV.perDay - 1);
  assert.equal(r.data.sent.until - r.data.sent.at, INV.days * DAY);
  const d = await t.invite(3, 5); // заместитель — тоже
  assert.ok(d.ok, d.error);
  assert.equal(d.data.left, INV.perDay - 2, 'предел за день — общий на гильдию');
  assert.match((await t.invite(3, 4)).error, /Уже звали — снова можно через 3 дн\./, 'того же игрока второй раз — нет');
  const row = t.db.prepare('SELECT * FROM guild_invites WHERE user_id = 5').get();
  assert.deepEqual([row.guild_id, row.from_id, row.role, row.g_name, row.answered_at], [gid, 3, 'deputy', 'Сакура', null]);
});

test('письмо приглашения: в почте от позвавшего, без награды — «Забрать всё» его не трогает, me.mail считает, пока не прочитано', async () => {
  const t = setup();
  await t.mk(OWNER); await t.mk(1, { nick: 'Мей' }); await t.mk(4, { nick: 'Аня' });
  const gid = await t.create(1, 'Лунный альянс', { about: 'Только свои', entry: 'request', minTrophies: 300 });
  assert.ok((await t.invite(1, 4)).ok);

  let me = (await t.call(4, 'me')).me;
  assert.deepEqual([me.mail.n, me.mail.unread, me.mail.rewards], [1, 1, 0]);
  assert.equal(me.mail.top.invite, true);
  assert.match(me.mail.top.raw, /Приглашение в гильдию «Лунный альянс»/);
  const [L] = await t.letters(4);
  assert.equal(L.reward, null);
  assert.equal(L.personal, true);
  assert.equal(L.raw.from, 'Мей', 'от позвавшего, а не от команды игры');
  assert.match(L.raw.body, /^Глава Мей зовёт тебя в гильдию «Лунный альянс»/);
  assert.equal(L.expiresAt - L.at, INV.days * DAY);
  assert.deepEqual(L.invite, {
    guild: { id: gid, emblem: 'star:pink', level: 1, count: 1, max: GUILD.max, entry: 'request', minTrophies: 300, raw: { name: 'Лунный альянс', about: 'Только свои' } },
    by: { id: 1, nick: 'Мей', role: 'leader' }, state: 'open',
  }, 'по заявке и ниже порога трофеев — по приглашению можно сразу');

  assert.match((await t.call(4, 'mail/claim', { id: L.id })).error, /нет награды/);
  assert.match((await t.call(4, 'mail/claim-all')).error, /Нечего забирать/);
  assert.ok((await t.call(OWNER, 'admin/mail/send', { to: 4, title: 'Подарок', body: 'Держи', reward: { iskry: 100 } })).ok);
  const all = await t.call(4, 'mail/claim-all');
  assert.ok(all.ok, all.error);
  assert.equal(all.data.n, 1, 'забрана только награда');
  assert.equal((await t.invites(4))[0].invite.state, 'open', 'приглашение осталось как было');
  assert.ok((await t.call(4, 'mail/read', { id: L.id })).ok);
  me = (await t.call(4, 'me')).me;
  assert.equal(me.mail.n, 0, 'прочитано — больше не ждёт');
  const adm = await t.call(OWNER, 'admin/mail');
  assert.ok(adm.data.mail.sent.length > 0 && adm.data.mail.sent.every((m) => !/Приглашение/.test(m.title)), 'в почте админки приглашений нет');
  const j = await t.answer(4, L.id, 'join');
  assert.ok(j.ok, j.error);
  assert.equal(t.member(4), gid, 'в гильдию по заявке и ниже порога трофеев — сразу, без заявки');
  assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM guild_requests').get().n, 0);
});

test('вступление по приглашению: в закрытую, ниже порога трофеев; заявки снимаются, журнал и чат — «по приглашению»', async () => {
  const t = setup();
  await t.mk(1, { nick: 'Мей' }); await t.mk(2, { nick: 'Зам_Рин', trophies: 700 }); await t.mk(3, { nick: 'Глава_Б' }); await t.mk(4, { nick: 'Аня', trophies: 0 });
  const gid = await t.create(1, 'Закрытые', { entry: 'closed', minTrophies: 700 });
  await t.call(1, 'guild/edit', { entry: 'open' }); await t.join(2, gid); await t.call(1, 'guild/edit', { entry: 'closed' });
  assert.ok((await t.call(1, 'guild/role', { user: 2, role: 'deputy' })).ok);
  const other = await t.create(3, 'Заявочные', { entry: 'request' });
  assert.ok((await t.call(4, 'guild/join', { id: other })).data.requested, 'у Ани висит заявка в другую гильдию');
  assert.match((await t.call(4, 'guild/join', { id: gid })).error, /закрыта/, 'сама — не вступить');

  assert.ok((await t.invite(2, 4)).ok);
  const [L] = await t.invites(4);
  assert.equal(L.invite.state, 'open');
  assert.equal(L.invite.by.role, 'deputy');
  assert.match(L.raw.body, /^Заместитель главы Зам_Рин зовёт/);
  for (const a of ['JOIN', 'yes', '', null, ['join'], { a: 'join' }, 1]) {
    const r = await t.answer(4, L.id, a);
    assert.match(r.error, /Нет такого ответа/, JSON.stringify(a));
  }
  for (const id of [[L.id], String(L.id) + 'x', -1, 0, null, { id: L.id }]) assert.match((await t.answer(4, id, 'join')).error, /Нет такого письма/, JSON.stringify(id));
  assert.match((await t.answer(3, L.id, 'join')).error, /Письмо не найдено/, 'чужое письмо');
  const r = await t.answer(4, String(L.id), 'join');
  assert.ok(r.ok, r.error);
  assert.ok(r.me, 'ответ — с профилем, как у guild/join');
  assert.equal(r.me.guild.id, gid);
  assert.equal(r.data.joined, gid);
  assert.equal(r.data.view.guild.id, gid, 'и со страницей гильдии');
  assert.equal(r.data.letter.invite.state, 'joined');
  assert.equal(r.data.letter.read, true);
  assert.equal(t.member(4), gid);
  assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM guild_requests WHERE user_id = 4').get().n, 0, 'заявки сняты');
  const log = r.data.view.guild.log[0];
  assert.deepEqual([log.t, log.who, log.by], ['join', 'Аня', 'Зам_Рин']);
  const ev = t.db.prepare("SELECT data FROM guild_chat WHERE guild_id = ? AND kind = 'ev' ORDER BY id DESC LIMIT 1").get(gid);
  assert.deepEqual(JSON.parse(ev.data), { t: 'join', at: log.at, who: 'Аня', by: 'Зам_Рин' });
  assert.match((await t.answer(4, L.id, 'join')).error, /уже ответили/);
  assert.match((await t.answer(4, L.id, 'no')).error, /уже ответили/);
});

test('вступление по приглашению сначала снимает состав битвы гильдий (warTick, как перед guild/join), отказ — нет', async () => {
  const t = setup();
  await t.mk(1, { nick: 'Глава_А' }); await t.mk(2, { nick: 'Глава_Б' }); await t.mk(4, { nick: 'Аня' });
  await t.create(1, 'Альфа'); await t.create(2, 'Бета');
  assert.ok((await t.invite(1, 4)).ok); assert.ok((await t.invite(2, 4)).ok);
  const [fromB, fromA] = await t.invites(4);
  // идёт следующее окно битв, а ни один запрос его ещё не открыл (прежнее могли открыть запросы выше — тест идёт в любой день)
  shift += nextWarStart(Date.now()) + 3600e3 - Date.now();
  const was = getMeta(t.db, 'gwar_slot'), slot = String(warSlot(Date.now()).slot);
  assert.notEqual(was, slot);
  assert.ok((await t.answer(4, fromA.id, 'no')).ok);
  assert.equal(getMeta(t.db, 'gwar_slot'), was, 'отказ состав не трогает');
  assert.ok((await t.answer(4, fromB.id, 'join')).ok);
  assert.equal(getMeta(t.db, 'gwar_slot'), slot, 'окно битв открыто до вступления');
});

test('пауза после выхода и запрет на возврат: позвать можно, вступить — когда кончатся', async () => {
  const t = setup();
  await t.mk(1, { nick: 'Глава_А' }); await t.mk(2, { nick: 'Глава_Б' }); await t.mk(4, { nick: 'Аня' });
  const a = await t.create(1, 'Альфа'), b = await t.create(2, 'Бета');
  await t.join(4, b);
  assert.ok((await t.call(4, 'guild/leave')).ok);
  const inv = await t.invite(1, 4);
  assert.ok(inv.ok, 'пауза отправке не мешает: письмо живёт 7 дней');
  let [L] = await t.invites(4);
  assert.equal(L.invite.state, 'closed');
  assert.match(L.invite.why, /Вступить в гильдию можно через 24 ч\./);
  assert.match((await t.answer(4, L.id, 'join')).error, /Вступить в гильдию можно через 24 ч\./);
  later(25);
  [L] = await t.invites(4);
  assert.equal(L.invite.state, 'open', 'пауза кончилась');

  // Бета начала битву без Ани — в Бету ей 7 дней от ухода
  const left = loadUser(t.db, 4).guildOut[b];
  t.db.prepare("INSERT INTO guild_wars (slot, a_id, b_id, starts_at, ends_at, status, data) VALUES (0, ?, NULL, ?, ?, 'done', '{}')").run(b, left + 3600e3, left + 50 * 3600e3);
  assert.ok((await t.invite(2, 4)).ok);
  const fromB = (await t.invites(4)).find((x) => x.invite.guild.id === b);
  assert.equal(fromB.invite.state, 'closed');
  assert.match(fromB.invite.why, /Гильдия начала битву без тебя — вернуться можно через 6 дн\./);
  assert.match((await t.answer(4, fromB.id, 'join')).error, /начала битву без тебя/);
  assert.ok((await t.answer(4, L.id, 'join')).ok, 'в другую гильдию — можно');
  assert.equal(t.member(4), a);
  assert.equal((await t.invites(4)).find((x) => x.invite.guild.id === b).invite.why, 'Ты уже в гильдии', 'остальные приглашения — закрыты');
});

test('места: полная гильдия не зовёт, а приглашение ждёт, пока место не освободится', async () => {
  const t = setup();
  await t.mk(1, { nick: 'Глава' }); await t.mk(4, { nick: 'Аня' }); await t.mk(5, { nick: 'Боря' });
  const gid = await t.create(1, 'Полные');
  assert.ok((await t.invite(1, 4)).ok);
  await t.fill(gid, 100);
  assert.match((await t.invite(1, 5)).error, /В гильдии нет мест/);
  const [L] = await t.invites(4);
  assert.deepEqual([L.invite.state, L.invite.why, L.invite.guild.count], ['closed', 'В гильдии нет мест', GUILD.max]);
  assert.match((await t.answer(4, L.id, 'join')).error, /В гильдии нет мест/);
  assert.ok((await t.call(1, 'guild/kick', { user: 100 })).ok);
  assert.ok((await t.answer(4, L.id, 'join')).ok, 'место освободилось — вступила');
});

test('отказ: письмо отвечено, позвавшему 3 дня «уже звали»; через 3 дня — снова можно', async () => {
  const t = setup();
  await t.mk(1, { nick: 'Глава' }); await t.mk(4, { nick: 'Аня' });
  await t.create(1, 'Сакура');
  assert.ok((await t.invite(1, 4)).ok);
  later(30);
  const [L] = await t.invites(4);
  const r = await t.answer(4, L.id, 'no');
  assert.ok(r.ok, r.error);
  assert.equal(r.data.letter.invite.state, 'no');
  assert.equal(r.data.letter.read, true);
  assert.equal(t.member(4), null);
  const card = (await t.call(1, 'player', { id: 4 })).data.invite;
  assert.deepEqual(card, { can: false, why: 'Уже звали — снова можно через 3 дн.' }, 'от отказа — 3 дня, ждущего ответа приглашения нет');
  later(3 * 24 - 12);
  assert.equal((await t.call(1, 'player', { id: 4 })).data.invite.why, 'Уже звали — снова можно через 12 ч.', 'меньше суток — часами');
  later(13);
  assert.deepEqual((await t.call(1, 'player', { id: 4 })).data.invite, { can: true });
  assert.ok((await t.invite(1, 4)).ok);
  const list = await t.invites(4);
  assert.deepEqual(list.map((x) => x.invite.state), ['open', 'no'], 'новое письмо сверху, отвеченное — как было');
});

test('ждёт ответа дольше 3 дней — новое приглашение заменяет старое; через 7 дней письмо пропадает', async () => {
  const t = setup();
  await t.mk(1, { nick: 'Глава' }); await t.mk(4, { nick: 'Аня' });
  await t.create(1, 'Сакура');
  assert.ok((await t.invite(1, 4)).ok);
  const [first] = await t.invites(4);
  let row = (await t.call(1, 'guild/invite/who', { q: 'Аня' })).data.list[0];
  assert.equal(row.why, 'Уже звали — снова можно через 3 дн.');
  assert.deepEqual(Object.keys(row.sent), ['at', 'until'], 'ждёт ответа');
  later(3 * 24 + 1);
  row = (await t.call(1, 'guild/invite/who', { q: 'Аня' })).data.list[0];
  assert.equal(row.why, undefined, 'три дня прошли — можно позвать ещё раз');
  assert.ok(row.sent, 'а прежнее всё ещё ждёт');
  assert.ok((await t.invite(1, 4)).ok);
  const now = await t.invites(4);
  assert.equal(now.length, 1, 'у игрока одно письмо от гильдии');
  assert.notEqual(now[0].id, first.id);
  assert.match((await t.answer(4, first.id, 'join')).error, /Письмо не найдено или срок вышел/, 'прежнее отозвано');
  assert.equal(t.db.prepare('SELECT answer FROM guild_invites WHERE mail_id = ?').get(first.id).answer, 'renew');

  later(INV.days * 24 + 1);
  assert.equal((await t.invites(4)).length, 0, 'срок вышел — письма нет');
  assert.match((await t.answer(4, now[0].id, 'join')).error, /Письмо не найдено или срок вышел/);
  assert.equal(t.member(4), null);
  assert.ok((await t.invite(1, 4)).ok, 'истёкшее не держит: можно позвать снова');
});

test('у игрока не больше 5 приглашений без ответа; распущенная гильдия места не занимает и показывает «гильдии больше нет»', async () => {
  const t = setup();
  await t.mk(4, { nick: 'Аня' });
  const g = [];
  for (let i = 1; i <= INV.holdMax + 1; i++) { await t.mk(i * 10, { nick: `Глава_${i}` }); g.push(await t.create(i * 10, `Гильдия ${i}`)); }
  for (let i = 1; i <= INV.holdMax; i++) assert.ok((await t.invite(i * 10, 4)).ok, `гильдия ${i}`);
  const sixth = (INV.holdMax + 1) * 10;
  assert.match((await t.invite(sixth, 4)).error, /много приглашений/);
  assert.match((await t.call(sixth, 'guild/invite/who', { q: 'Аня' })).data.list[0].why, /много приглашений/);
  assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM guild_invites WHERE user_id = 4').get().n, INV.holdMax);

  assert.ok((await t.call(10, 'guild/disband')).ok);
  const gone = (await t.invites(4)).find((x) => x.invite.guild.id === g[0]);
  assert.deepEqual([gone.invite.state, gone.invite.guild.raw.name, gone.invite.guild.emblem], ['gone', 'Гильдия 1', 'star:pink']);
  assert.match((await t.answer(4, gone.id, 'join')).error, /Этой гильдии больше нет/);
  // номер гильдии занят новой (номера не повторяются, но база могла вернуться из копии) — это другая гильдия
  t.db.prepare("INSERT INTO guilds (id, name, name_key, emblem, leader_id, created_at) VALUES (?, 'Новая', 'новая', 'heart:red', 10, ?)").run(g[0], Date.now());
  const again = (await t.invites(4)).find((x) => x.id === gone.id);
  assert.deepEqual([again.invite.state, again.invite.guild.raw.name], ['gone', 'Гильдия 1']);
  assert.match((await t.answer(4, gone.id, 'join')).error, /Этой гильдии больше нет/);
  t.db.prepare('DELETE FROM guilds WHERE id = ?').run(g[0]);
  assert.ok((await t.invite(sixth, 4)).ok, 'распущенная гильдия место освободила');
  // отказ тоже освобождает место
  assert.ok((await t.answer(4, (await t.invites(4)).find((x) => x.invite.guild.id === g[1]).id, 'no')).ok);
  await t.mk(70, { nick: 'Глава_7' }); await t.create(70, 'Гильдия 7');
  assert.ok((await t.invite(70, 4)).ok);
});

test('гильдия зовёт не больше 20 игроков за день по Москве; список свободных — до 20', async () => {
  const t = setup();
  nextMskDay(10);
  await t.mk(1, { nick: 'Глава' });
  await t.create(1, 'Сакура');
  for (let i = 0; i <= INV.perDay; i++) await t.mk(200 + i, { nick: `Игрок_${i}` });
  const who = await t.call(1, 'guild/invite/who');
  assert.equal(who.data.free.length, INV.freeMax);
  assert.deepEqual([who.data.left, who.data.perDay], [INV.perDay, INV.perDay]);
  for (let i = 0; i < INV.perDay; i++) assert.ok((await t.invite(1, 200 + i)).ok, String(i));
  const last = 200 + INV.perDay;
  assert.equal((await t.invite(1, last)).error, `Приглашений на сегодня больше нет: ${INV.perDay} в день`);
  const r = await t.call(1, 'guild/invite/who', { q: String(last) });
  assert.equal(r.data.left, 0);
  assert.equal(r.data.list[0].why, `Приглашений на сегодня больше нет: ${INV.perDay} в день`);
  assert.deepEqual((await t.call(1, 'player', { id: last })).data.invite, { can: false, why: `Приглашений на сегодня больше нет: ${INV.perDay} в день` });
  nextMskDay(0.1); // полночь по Москве — новый день
  const n = await t.invite(1, last);
  assert.ok(n.ok, n.error);
  assert.equal(n.data.left, INV.perDay - 1);
});

test('кого позвать: друзья без гильдии, свободные — сначала по порогу трофеев, потом кто заходил позже; поиск', async () => {
  const t = setup();
  nextMskDay(12);
  await t.mk(1, { nick: 'Глава' }); await t.mk(2, { nick: 'Чужой_глава' });
  const gid = await t.create(1, 'Сакура', { minTrophies: 300 });
  const other = await t.create(2, 'Другая');
  // заходил 3 дня и полчаса назад: в те же сутки по Москве, что и начало трёх дней, — отсекает время, а не день
  await t.mk(30, { nick: 'Старый', trophies: 900 });
  later(3 * 24 + 0.5);
  await t.mk(32, { nick: 'Малыш', level: 2, trophies: 900 });
  await t.mk(33, { nick: 'В_гильдии', trophies: 900 }); await t.join(33, other);
  await t.mk(34, { nick: 'Друг', trophies: 0 });
  await t.mk(35, { nick: 'Друг_в_гильдии', trophies: 300 }); await t.join(35, gid);
  await t.mk(900000000001, { nick: 'Гость_браузера', trophies: 900 });
  await t.mk(36, { nick: 'Порог_раньше', trophies: 400 });
  later(0.25);
  await t.mk(37, { nick: 'Порог_позже', trophies: 300 });
  later(0.25);
  await t.mk(31, { nick: 'Ниже_порога', trophies: 100 }); // заходил позже всех, но порог не проходит
  later(0.1);
  for (const f of [34, 35]) t.db.prepare('INSERT INTO friends (a, b, since) VALUES (?, ?, ?), (?, ?, ?)').run(1, f, Date.now(), f, 1, Date.now());

  const r = await t.call(1, 'guild/invite/who');
  assert.ok(r.ok, r.error);
  assert.equal(r.me, undefined, 'лёгкий ответ — без профиля');
  assert.deepEqual(r.data.friends.map((x) => x.nick), ['Друг'], 'друзья — только без гильдии');
  assert.deepEqual(r.data.free.map((x) => x.nick), ['Порог_позже', 'Порог_раньше', 'Ниже_порога'],
    'без гильдии, с 3-го уровня, заходили за 3 дня, без гостей и без друзей; сначала проходящие порог');
  const one = r.data.free[0];
  for (const k of ['id', 'nick', 'level', 'trophies', 'power', 'avatar', 'lastSeen', 'island']) assert.ok(k in one, k);
  assert.equal(one.why, undefined);

  assert.ok((await t.invite(1, 37)).ok);
  const after = (await t.call(1, 'guild/invite/who')).data;
  assert.equal(after.left, INV.perDay - 1);
  const sent = after.free.find((x) => x.id === 37);
  assert.ok(sent.sent && sent.why, 'позванный — «ждёт ответа» и «уже звали»');

  const s = (await t.call(1, 'guild/invite/who', { q: 'в_гил' })).data;
  assert.equal(s.q, 'в_гил');
  assert.deepEqual(s.list.map((x) => [x.nick, x.why]), [['В_гильдии', 'Игрок уже в гильдии']]);
  assert.equal((await t.call(1, 'guild/invite/who', { q: 'Глава' })).data.list.find((x) => x.id === 1).why, 'Себя не пригласить');
  assert.equal((await t.call(1, 'guild/invite/who', { q: 'Малыш' })).data.list[0].why, `Гильдии игроку откроются с ${GUILD.joinLevel}-го уровня`);
  for (const q of [['Друг'], { q: 1 }, 5, null]) assert.ok((await t.call(1, 'guild/invite/who', { q })).data.free, 'не строка — как без поиска');
});

test('карточка игрока: у главы и заместителя — можно ли позвать; у участника, к игроку в гильдии и к себе — поля нет', async () => {
  const t = setup();
  await t.mk(1, { nick: 'Глава' }); await t.mk(2, { nick: 'Участница' }); await t.mk(4, { nick: 'Аня' }); await t.mk(5, { nick: 'Малыш', level: 2 });
  const gid = await t.create(1, 'Сакура');
  await t.join(2, gid);
  assert.deepEqual((await t.call(1, 'player', { id: 4 })).data.invite, { can: true });
  assert.deepEqual((await t.call(1, 'player', { id: 5 })).data.invite, { can: false, why: `Гильдии игроку откроются с ${GUILD.joinLevel}-го уровня` });
  assert.equal('invite' in (await t.call(2, 'player', { id: 4 })).data, false, 'участник не зовёт');
  assert.equal('invite' in (await t.call(1, 'player', { id: 2 })).data, false, 'игрок в гильдии');
  assert.equal('invite' in (await t.call(1, 'player', { id: 1 })).data, false, 'сам');
  assert.equal('invite' in (await t.call(4, 'player', { id: 5 })).data, false, 'смотрит не из гильдии');
  assert.ok((await t.invite(1, 4)).ok);
  const c = (await t.call(1, 'player', { id: 4 })).data.invite;
  assert.equal(c.can, false);
  assert.ok(c.sent && /Уже звали/.test(c.why));
});

test('закрытый тест: guild/invite* закрыты общим правилом, mail/invite и поле invite — только с гильдиями, закрытого не позвать', async () => {
  const t = setup({ betaGate: true });
  const P = 7003, Q = 7004;
  await t.mk(OWNER, { nick: 'Владелец' }); await t.mk(P, { nick: 'Аня' }); await t.mk(Q, { nick: 'Боря' });
  await t.create(OWNER, 'Тестовая');
  for (const name of ['guild/invite', 'guild/invite/who']) assert.match((await t.call(P, name, { to: Q })).error, /открыты не всем/, name);
  assert.equal((await t.invite(OWNER, P)).error, 'Этого игрока пока нельзя позвать');
  assert.equal((await t.call(OWNER, 'player', { id: P })).data.invite.why, 'Этого игрока пока нельзя позвать');
  assert.deepEqual((await t.call(OWNER, 'guild/invite/who')).data.free, [], 'свободные — только те, кому гильдии открыты');

  setMeta(t.db, 'beta', JSON.stringify({ testers: [P], open: {} }));
  assert.deepEqual((await t.call(OWNER, 'guild/invite/who')).data.free.map((x) => x.id), [P]);
  assert.ok((await t.invite(OWNER, P)).ok);
  assert.equal((await t.invites(P)).length, 1);
  assert.equal((await t.call(P, 'me')).me.mail.top.invite, true);

  setMeta(t.db, 'beta', JSON.stringify({ testers: [], open: {} })); // тестера убрали из списка
  const [L] = await t.letters(P);
  assert.equal('invite' in L, false, 'письмо есть, а приглашения в нём нет');
  assert.equal(L.raw.from, 'Владелец');
  assert.equal((await t.call(P, 'me')).me.mail.top.invite, undefined);
  assert.match((await t.answer(P, L.id, 'join')).error, /открыты не всем/);
  assert.equal(t.member(P), null);
});

test('перевод: английскому игроку — причины по-английски, имя и описание гильдии — как есть', async () => {
  const t = setup();
  await t.mk(1, { nick: 'Глава' }); await t.mk(4, { nick: 'Аня' }); await t.mk(5, { nick: 'Боря' });
  await t.create(1, 'Сакура', { about: 'Нужно 5 искр' }); // имя совпадает с тянкой, описание — с фразой словаря
  t.edit(4, (u) => { u.lang = 'en'; });
  assert.ok((await t.invite(1, 4)).ok);
  const mail = trResponse('mail', await t.call(4, 'mail'), 'en');
  const L = mail.data.list[0];
  assert.equal(L.raw.title, 'An invite to the guild “Сакура”');
  assert.match(L.raw.body, /^Guild leader Глава invites you to the guild “Сакура”/);
  assert.deepEqual(L.invite.guild.raw, { name: 'Сакура', about: 'Нужно 5 искр' });
  for (const [ru, en] of [
    ['Уже звали — снова можно через 3 дн.', 'Already invited — you can invite again in 3 d'],
    ['Уже звали — снова можно через 5 ч.', 'Already invited — you can invite again in 5 h'],
    [`Гильдии игроку откроются с ${GUILD.joinLevel}-го уровня`, `Guilds open for this player at level ${GUILD.joinLevel}`],
    [`Приглашений на сегодня больше нет: ${INV.perDay} в день`, `No invites left for today: ${INV.perDay} a day`],
    ['Ты уже в гильдии', "You're already in a guild"],
  ]) assert.equal(trText(ru), en);
  assert.equal(trText((await t.invite(1, 4)).error), 'Already invited — you can invite again in 3 d');
  assert.equal(trText('Уже звали — снова можно через 5 ч'), 'Already called — you can call again in 5 h', '«Позвать в игру» — своя фраза, как была');
});

test('два запроса разом: одно приглашение и одно вступление', async () => {
  const t = setup();
  await t.mk(1, { nick: 'Глава' }); await t.mk(2, { nick: 'Зам' }); await t.mk(3, { nick: 'Глава_Б' }); await t.mk(4, { nick: 'Аня' });
  const a = await t.create(1, 'Альфа');
  await t.join(2, a);
  assert.ok((await t.call(1, 'guild/role', { user: 2, role: 'deputy' })).ok);
  await t.create(3, 'Бета');
  const two = await Promise.all([t.invite(1, 4), t.invite(2, 4)]);
  assert.equal(two.filter((r) => r.ok).length, 1, 'глава и заместитель разом — одно приглашение');
  assert.ok((await t.invite(3, 4)).ok);
  const list = await t.invites(4);
  assert.equal(list.length, 2);
  const joins = await Promise.all([t.answer(4, list[0].id, 'join'), t.answer(4, list[1].id, 'join'), t.answer(4, list[0].id, 'join')]);
  assert.equal(joins.filter((r) => r.ok).length, 1, 'вступила в одну гильдию и один раз');
  assert.ok(t.member(4));
  assert.equal(t.db.prepare("SELECT COUNT(*) AS n FROM guild_invites WHERE user_id = 4 AND answer = 'join'").get().n, 1);
});

test('бот пишет приглашённому, которого нет в игре: раз в сутки на все приглашения; в игре или с выключателем — нет', async () => {
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => { sent.push({ method: String(url).split('/').pop(), ...JSON.parse(opts.body) }); return { json: async () => ({ ok: true, result: {} }) }; };
  try {
    const t = setup({ notifier: (db) => makeNotifier({ db, env: { BOT_TOKEN: '1:test' }, appUrl: () => 'https://game.test/' }) });
    for (const [id, nick] of [[1, 'Mei'], [2, 'Rin'], [3, 'Aya']]) { await t.mk(id, { nick }); await t.create(id, `Guild ${nick}`); }
    await t.mk(4, { nick: 'Аня' }); await t.mk(5, { nick: 'Боря' }); await t.mk(6, { nick: 'Выключил' }); await t.mk(7, { nick: 'Без_чата' });
    t.edit(6, (u) => { u.notify = { off: true }; });
    t.edit(7, (u) => { u.notify = { guildOff: true }; });
    later(1); // все приглашённые не в игре
    assert.ok((await t.invite(1, 4)).ok); await tick();
    assert.equal(sent.length, 1);
    assert.deepEqual([sent[0].method, sent[0].chat_id], ['sendPhoto', 4]);
    assert.equal(sent[0].caption, 'Mei зовёт тебя в гильдию «Guild Mei» — приглашение ждёт в почте');
    assert.match(sent[0].photo, /remind-friend\.jpg/);
    later(5);
    assert.ok((await t.invite(2, 4)).ok); await tick();
    assert.equal(sent.length, 1, 'вторая гильдия в те же сутки — только письмом');
    later(INV.notifyHours - 4);
    assert.ok((await t.invite(3, 4)).ok); await tick();
    assert.equal(sent.length, 2, 'прошли сутки — снова');
    assert.equal(sent[1].caption, 'Aya зовёт тебя в гильдию «Guild Aya» — приглашение ждёт в почте');

    await t.call(5, 'me'); // Боря в игре
    assert.ok((await t.invite(1, 5)).ok); await tick();
    assert.ok((await t.invite(1, 6)).ok); await tick();
    assert.ok((await t.invite(1, 7)).ok); await tick();
    assert.equal(sent.length, 2, 'в игре, «Напоминания от бота» и «Чат гильдии в Telegram» выключены — не пишем');
    t.edit(5, (u) => { u.lang = 'en'; });
    later(1);
    assert.ok((await t.invite(2, 5)).ok); await tick();
    assert.equal(sent.length, 3, 'Боря вышел из игры — следующее приглашение с ботом');
    assert.equal(sent[2].caption, 'Rin invites you to the guild «Guild Rin» — the invite is waiting in your mail');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('база только дополняется: у почты старой базы — столбец kind, таблица приглашений; второй запуск ничего не ломает', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uwu-ginv-'));
  const file = path.join(dir, 'old.db');
  try {
    const old = new DatabaseSync(file);
    old.exec(`CREATE TABLE mail (id INTEGER PRIMARY KEY AUTOINCREMENT, to_id INTEGER, title TEXT NOT NULL, body TEXT NOT NULL, title_en TEXT, body_en TEXT,
      reward TEXT, from_id INTEGER NOT NULL, from_nick TEXT, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, new_too INTEGER NOT NULL DEFAULT 0, revoked_at INTEGER);
      INSERT INTO mail (to_id, title, body, from_id, created_at, expires_at) VALUES (NULL, 'Старое', 'Письмо всем', 1, 1, 99999999999999);`);
    old.close();
    let db = openDb(file);
    assert.equal(db.prepare('SELECT kind FROM mail').get().kind, '', 'старое письмо — обычное');
    const cols = db.prepare('PRAGMA table_info(guild_invites)').all().map((c) => c.name);
    assert.deepEqual(cols, ['id', 'guild_id', 'user_id', 'from_id', 'role', 'g_name', 'g_emblem', 'mail_id', 'created_at', 'answered_at', 'answer']);
    db.close();
    db = openDb(file);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM mail').get().n, 1);
    db.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
