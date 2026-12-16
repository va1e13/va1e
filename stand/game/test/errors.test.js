// Ошибки у игроков (game/errors.js): приём от игры, склейка повторов, пределы, админка, телефон по строке браузера,
// ссылка «Поддержка».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { reportError, errorGroups, deviceLabel, supportLink } from '../server/game/errors.js';
import { SUPPORT_CHAT } from '../server/config.js';

const OWNER = 8001, P1 = 8002, P2 = 8003;
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const ANDROID = 'Mozilla/5.0 (Linux; Android 13; SM-A515F Build/TP1A.220624.014; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/129.0 Mobile Safari/537.36 Telegram-Android/11.2.3 (Samsung SM-A515F; Android 13; SDK 33; AVERAGE)';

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
  return { db, api, call };
}

test('ошибки: игра шлёт сбой, повтор склеивается, ответ без профиля', async () => {
  const { db, call } = setup();
  const err = { kind: 'error', msg: 'TypeError: x is undefined', src: '/app.js?v=abc123:120:5', stack: 'at f (/app.js?v=abc123:120:5)', place: 'Коллекция · сцена su-wrap', ua: IPHONE, tg: 'ios 8.0', ver: 'abc123' };
  const r = await call(P1, 'client/error', err);
  assert.ok(r.ok, r.error);
  assert.equal(r.me, undefined, 'лёгкий ответ');
  await call(P1, 'client/error', { ...err, src: '/app.js?v=def456:120:5', ver: 'def456' });
  const rows = db.prepare('SELECT * FROM client_errors').all();
  assert.equal(rows.length, 1, 'та же ошибка после обновления кода — тот же вид');
  assert.equal(rows[0].n, 2);
  assert.equal(rows[0].ver, 'def456');
  await call(P1, 'client/error', { kind: 'nonsense', msg: '' });
  const r2 = db.prepare("SELECT kind, msg FROM client_errors WHERE msg = '(без текста)'").get();
  assert.deepEqual({ ...r2 }, { kind: 'error', msg: '(без текста)' }, 'мусорный вид — error, пустой текст — заглушка');
});

test('ошибки: от игрока не больше 30 новых видов в сутки, старше 14 дней — удаляются', () => {
  const db = openDb(':memory:');
  const t0 = Date.UTC(2026, 10, 9, 12);
  for (let i = 0; i < 35; i++) reportError(db, P1, { msg: `e${i}` }, t0 + i);
  assert.equal(db.prepare('SELECT count(*) AS c FROM client_errors').get().c, 30);
  assert.equal(reportError(db, P1, { msg: 'e0' }, t0 + 100).saved, true, 'повтор знакомого вида проходит и сверх предела');
  reportError(db, P2, { msg: 'другой игрок' }, t0 + 15 * 86400e3);
  assert.deepEqual(db.prepare('SELECT user_id FROM client_errors').all().map((r) => r.user_id), [P2], 'старые удалены');
});

test('ошибки в админке: по видам, сколько раз, у кого, телефоны и экраны; только админам', async () => {
  const { db, call } = setup();
  await call(P1, 'me');
  await call(P2, 'me');
  const base = { kind: 'promise', msg: 'Load failed', src: '' };
  await call(P1, 'client/error', { ...base, ua: IPHONE, tg: 'ios 8.0', place: 'Крутки' });
  await call(P1, 'client/error', { ...base, ua: IPHONE, tg: 'ios 8.0', place: 'Крутки' });
  await call(P2, 'client/error', { ...base, ua: ANDROID, tg: 'android 8.0', place: 'Бой' });
  await call(P2, 'client/error', { kind: 'reload', msg: 'Игра перезагрузилась сама', ua: ANDROID, place: 'Коллекция · сцена su-wrap' });

  assert.equal((await call(P1, 'admin/errors')).error, 'Только для админов');
  const r = await call(OWNER, 'admin/errors');
  assert.ok(r.ok, r.error);
  const g = r.data.groups;
  assert.equal(g.length, 2);
  assert.equal(g[0].kind, 'reload', 'свежие сверху');
  const load = g.find((x) => x.msg === 'Load failed');
  assert.equal(load.n, 3);
  assert.equal(load.users, 2);
  assert.deepEqual(load.devices.map((d) => d.k).sort(), ['Samsung SM-A515F, Android 13 (AVERAGE) · Telegram Android', 'iPhone, iOS 17.5 · Telegram iOS']);
  assert.equal(load.places.find((p) => p.k === 'Крутки').n, 2);
  assert.ok(load.players.every((p) => p.nick), 'ник из базы');
  assert.equal(errorGroups(db, Date.now() + 8 * 86400e3).length, 0, 'показываем неделю');
});

test('телефон по строке браузера', () => {
  assert.equal(deviceLabel(IPHONE, 'ios 8.0'), 'iPhone, iOS 17.5 · Telegram iOS');
  assert.equal(deviceLabel(ANDROID, 'android 8.0'), 'Samsung SM-A515F, Android 13 (AVERAGE) · Telegram Android');
  assert.equal(deviceLabel('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/129 Mobile Safari/537.36'), 'Android 10');
  assert.equal(deviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'tdesktop 8.0'), 'Windows · Telegram Desktop');
  assert.equal(deviceLabel(''), 'неизвестно');
});

test('«Поддержка»: SUPPORT из .env, иначе SUPPORT_CHAT из config.js, иначе @ник владельца; в ростере', async () => {
  const { db, api, call } = setup();
  assert.equal(SUPPORT_CHAT, 'perekusnik', 'с 21.11.2026 поддержка — @perekusnik');
  assert.equal(api.roster().support, 'https://t.me/perekusnik', 'без SUPPORT в .env — чат поддержки из config.js');
  assert.equal(supportLink(db, { OWNER_ID: String(OWNER) }, ''), null, 'чата в config.js нет, владелец ещё не заходил — ссылки нет');
  await call(OWNER, 'me');
  const u = loadUser(db, OWNER);
  u.tg.username = 'uwu_owner';
  saveUser(db, u);
  assert.equal(supportLink(db, { OWNER_ID: String(OWNER) }, ''), 'https://t.me/uwu_owner', 'чата в config.js нет — личка владельца');
  assert.equal(api.roster().support, 'https://t.me/perekusnik', 'чат поддержки важнее лички владельца');
  assert.equal(supportLink(db, { SUPPORT: '@uwu_help', OWNER_ID: String(OWNER) }), 'https://t.me/uwu_help');
  assert.equal(supportLink(db, { SUPPORT: 'https://t.me/uwu_help2' }), 'https://t.me/uwu_help2');
  assert.equal(supportLink(db, { SUPPORT: 'bad name!' }), null);
});
