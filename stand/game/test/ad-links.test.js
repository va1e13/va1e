// Рекламные ссылки (24.11.2026, game/analytics.js adStart / adJoin / adOpen / adStats, admin-panel.js adPost): переход по
// t.me/<бот>?start=ad_<код> записывается, новичок — пришедшим по коду, прежний игрок — переходом без новичка; любой код
// считается отдельно; статистика и пост с кнопкой — только админам, пост присылает бот, без гиперссылки в тексте.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { openDb, getMeta } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { adCode, adStart, adStats, AD_PER_USER } from '../server/game/analytics.js';
import { AD_POST_FILE, AD_BUTTON } from '../server/game/admin-panel.js';

const OWNER = 9501;
function setup() {
  const db = openDb(':memory:');
  const sent = [];
  const bot = async (method, body) => { sent.push({ method, body }); return { message_id: sent.length }; };
  const env = { DEV: '1', OWNER_ID: String(OWNER), BOT_USERNAME: 'uwu_cards_bot', APP_URL: 'https://uwu.test' };
  const api = makeApi({ db, env, bot });
  const call = (uid, name, body = {}, start = null) => api.handle(name, { headers: { 'x-dev-user': String(uid), ...(start ? { 'x-dev-start': start } : {}) } }, body)
    .catch((e) => ({ ok: false, error: e.message }));
  const starts = (code) => db.prepare('SELECT user_id, n, was_player FROM ad_starts WHERE code = ? ORDER BY user_id').all(code).map((r) => ({ ...r }));
  const joined = (id) => db.prepare('SELECT code FROM ad_players WHERE user_id = ?').get(id)?.code ?? null;
  return { db, sent, call, starts, joined };
}

test('рекламные ссылки: код из ссылки — латиница, цифры и _, без регистра', () => {
  assert.equal(adCode('ad_Bot1'), 'bot1');
  assert.equal(adCode('ad_anime_cards_bot'), 'anime_cards_bot');
  for (const bad of ['', 'ad_', 'ref_123', 'g_5', 'ad_тест', 'ad_a-b', `ad_${'x'.repeat(25)}`, null, undefined]) assert.equal(adCode(bad), null, String(bad));
});

test('рекламные ссылки: «Старт» по ссылке — переход; новичок записывается пришедшим по коду, прежний игрок — нет', async () => {
  const { db, call, starts, joined } = setup();
  const t = Date.now();
  // прежний игрок
  assert.ok((await call(7, 'me')).ok);
  // бот: /start ad_Bot1 — двое новых (один нажал дважды) и прежний
  assert.ok(adStart(db, 101, adCode('ad_Bot1'), t));
  assert.ok(adStart(db, 101, adCode('ad_bot1'), t + 1000));
  assert.ok(adStart(db, 102, 'bot1', t));
  assert.ok(adStart(db, 7, 'bot1', t));
  assert.deepEqual(starts('bot1'), [{ user_id: 7, n: 1, was_player: 1 }, { user_id: 101, n: 2, was_player: 0 }, { user_id: 102, n: 1, was_player: 0 }]);
  assert.equal(getMeta(db, 'pendsrc:101'), 'bot1');
  assert.equal(getMeta(db, 'pendsrc:7'), null, 'прежнему игроку метки нет');
  // открыли игру: новичок — пришёл по коду, метка снята; прежний игрок новичком не становится
  assert.ok((await call(101, 'me')).ok);
  assert.ok((await call(7, 'me')).ok);
  assert.equal(joined(101), 'bot1');
  assert.equal(getMeta(db, 'pendsrc:101'), '');
  assert.equal(joined(7), null);
  // второй код — отдельно; гости и чужие нагрузки не пишутся
  assert.ok(adStart(db, 103, 'other', t));
  assert.equal(adStart(db, 9e11 + 1, 'bot1', t), false);
  assert.equal(adStart(db, 104, adCode('ref_104'), t), false);
  assert.equal(db.prepare("SELECT count(*) AS c FROM ad_starts WHERE code = 'other'").get().c, 1);
  // перебор кодов одним человеком: не больше AD_PER_USER разных, повтор прежнего кода — по-прежнему считается
  for (let k = 0; k < AD_PER_USER + 5; k++) adStart(db, 500, `spam${k}`, t);
  assert.equal(db.prepare('SELECT count(*) AS c FROM ad_starts WHERE user_id = 500').get().c, AD_PER_USER);
  assert.ok(adStart(db, 500, 'spam0', t + 1));
  assert.equal(adStart(db, 500, 'spam99', t + 1), false);
});

test('рекламные ссылки: startapp=ad_<код> — сразу в игру; прежнему игроку переход раз в день, а не на каждый запрос', async () => {
  const { db, call, starts, joined } = setup();
  assert.ok((await call(201, 'me', {}, 'ad_bot1')).ok);
  assert.ok((await call(201, 'me', {}, 'ad_bot1')).ok);
  assert.equal(joined(201), 'bot1');
  assert.deepEqual(starts('bot1'), [{ user_id: 201, n: 1, was_player: 0 }], 'новичок — один переход, повторные запросы его не множат');
  assert.ok((await call(8, 'me')).ok);
  for (let k = 0; k < 3; k++) assert.ok((await call(8, 'me', {}, 'ad_bot1')).ok);
  assert.deepEqual(starts('bot1').find((r) => r.user_id === 8), { user_id: 8, n: 1, was_player: 1 });
  assert.equal(joined(8), null);
  // ссылка не рекламная — ничего
  assert.ok((await call(202, 'me', {}, 'ref_8')).ok);
  assert.equal(joined(202), null);
  assert.equal(db.prepare('SELECT count(*) AS c FROM ad_starts WHERE user_id = 202').get().c, 0);
});

test('рекламные ссылки: статистика по коду — переходы, новые, пришли и их первые шаги', async () => {
  const { db, call } = setup();
  const t = Date.now();
  await call(9, 'me'); // прежний игрок
  for (const id of [301, 302, 303]) adStart(db, id, 'bot1', t);
  adStart(db, 301, 'bot1', t + 5);
  adStart(db, 9, 'bot1', t);
  for (const id of [301, 302]) assert.ok((await call(id, 'me')).ok); // 303 нажал «Старт», но в игру не зашёл
  assert.ok((await call(301, 'tutorial/done')).ok);
  assert.ok((await call(302, 'tutorial/skip')).ok);
  db.prepare("INSERT INTO milestones (user_id, kind, at) VALUES (301, 'battle', ?), (301, 'pay', ?)").run(t, t);
  adStart(db, 401, 'other', t);
  const rows = adStats(db, t);
  const b = rows.find((r) => r.code === 'bot1');
  assert.deepEqual({ users: b.users, presses: b.presses, fresh: b.fresh, joined: b.joined, tutorial: b.tutorial, skip: b.skip, battle: b.battle, battle5: b.battle5, pay: b.pay, active7: b.active7 },
    { users: 4, presses: 5, fresh: 3, joined: 2, tutorial: 1, skip: 1, battle: 1, battle5: 0, pay: 1, active7: 2 });
  assert.deepEqual(rows.find((r) => r.code === 'other'), { ...rows.find((r) => r.code === 'other'), users: 1, joined: 0 });
});

test('рекламные ссылки: игроки одной ссылки — каждый по отдельности, только админам', async () => {
  const { db, call } = setup();
  const t = Date.now();
  await call(OWNER, 'me');
  await call(9, 'me'); // прежний игрок
  assert.ok((await call(601, 'me', {}, 'ad_tiktok')).ok); // сразу в игру по ссылке
  adStart(db, 602, 'tiktok', t); // через бота: «Старт», потом игра
  assert.ok((await call(602, 'me')).ok);
  adStart(db, 603, 'tiktok', t); // нажал «Старт», игру не открыл
  adStart(db, 9, 'tiktok', t); // прежний игрок по ссылке — не новичок этой ссылки
  assert.ok((await call(701, 'me', {}, 'ad_other')).ok); // другая ссылка
  assert.ok((await call(601, 'tutorial/done')).ok);
  assert.ok((await call(602, 'tutorial/skip')).ok);
  db.prepare("INSERT INTO purchases (charge_id, user_id, pack, stars, created_at) VALUES ('c601', 601, 'p1', 250, ?)").run(t);
  db.prepare("INSERT INTO transactions (user_id, service, date, kind, stars, charge_id) VALUES (601, 'p1', ?, 'payment', 250, 'c601')").run(t);
  // не админ и кривой код — отказ
  assert.equal((await call(5, 'admin/adplayers', { code: 'tiktok' })).ok, false);
  const bad = await call(OWNER, 'admin/adplayers', { code: 'тик ток' });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /Код ссылки/);
  // код — как в ссылке: с ad_ и любым регистром
  const r = await call(OWNER, 'admin/adplayers', { code: 'ad_TikTok' });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.code, 'tiktok');
  assert.equal(r.data.total, 2);
  assert.equal(r.data.waiting, 1, 'нажал «Старт», но игру не открыл');
  assert.deepEqual(r.data.players.map((p) => p.id).sort(), [601, 602]);
  const a = r.data.players.find((p) => p.id === 601), b = r.data.players.find((p) => p.id === 602);
  assert.equal(a.tutorial, 'done');
  assert.equal(b.tutorial, 'skip');
  assert.equal(a.paid, 250);
  assert.equal(a.buys, 1);
  assert.equal(b.paid, 0);
  assert.equal(a.days, 1);
  for (const p of [a, b]) {
    assert.equal(typeof p.island, 'string');
    assert.ok(Number.isFinite(p.trophies) && Number.isFinite(p.level) && Number.isFinite(p.battles) && Number.isFinite(p.cards));
    assert.ok(p.at > 0 && p.lastSeen > 0);
  }
  // пустая ссылка — пустой список, не отказ
  const none = await call(OWNER, 'admin/adplayers', { code: 'nobody' });
  assert.ok(none.ok);
  assert.deepEqual([none.data.total, none.data.waiting, none.data.players.length], [0, 0, 0]);
});

test('рекламные ссылки: статистика и пост — только админам; пост присылает бот, ссылка — кнопкой', async () => {
  const { sent, call } = setup();
  await call(OWNER, 'me');
  const no = await call(5, 'admin/adpost', { code: '1' });
  assert.equal(no.ok, false);
  assert.match(no.error, /админ/);
  assert.equal((await call(5, 'admin/stats')).ok, false);
  const bad = await call(OWNER, 'admin/adpost', { code: 'бот рассылки' });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /Код ссылки/);
  assert.equal(sent.length, 0);
  const r = await call(OWNER, 'admin/adpost', { code: 'ad_Anime_Bot', origin: 'https://evil.test' });
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.data, { code: 'anime_bot', link: 'https://t.me/uwu_cards_bot?start=ad_anime_bot' });
  assert.equal(sent.length, 1);
  const { method, body } = sent[0];
  assert.equal(method, 'sendAnimation');
  assert.equal(body.chat_id, OWNER);
  assert.equal(body.animation, 'https://uwu.test/visuals/promo/ad-gameplay.mp4?v=1', 'ролик — с адреса игры из .env, не с присланного');
  assert.equal(body.parse_mode, 'HTML');
  assert.deepEqual(body.reply_markup, { inline_keyboard: [[{ text: AD_BUTTON, url: 'https://t.me/uwu_cards_bot?start=ad_anime_bot' }]] });
  assert.match(body.caption, /ИГРАТЬ БЕСПЛАТНО/);
  assert.doesNotMatch(body.caption, /<a\b|https?:\/\//, 'ссылки в тексте нет — только кнопка');
  // подпись Telegram — до 1024 знаков (UTF-16), разметка — только теги, которые понимает бот
  const plain = body.caption.replace(/<[^>]+>/g, '');
  assert.ok(plain.length <= 1024, `подпись ${plain.length} знаков`);
  assert.deepEqual([...new Set(body.caption.match(/<\/?([a-z-]+)/g).map((x) => x.replace(/[</]/g, '')))], ['b']);
  // ролик лежит в игре, текст — файлом
  assert.ok(fs.existsSync(path.join(import.meta.dirname, '..', 'public', 'visuals', 'promo', 'ad-gameplay.mp4')));
  assert.ok(fs.existsSync(AD_POST_FILE));
  const st = await call(OWNER, 'admin/stats');
  assert.ok(st.ok, st.error);
  assert.ok(Array.isArray(st.data.ads));
  assert.equal(st.data.adBot, 'uwu_cards_bot');
  assert.equal(st.data.adApp, null, 'без APP_SHORT_NAME ссылки сразу в игру нет');
});
