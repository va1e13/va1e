// Аналитика (game/analytics.js): дни входа и первые шаги новичка пишутся сами (вход, крутка, бой, обучение, острова,
// покупка), удержание по дню регистрации, воронка, оплаты, перенос старой базы, утренняя сводка, запрос только админам.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser, setMeta } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { dayKey } from '../server/config.js';
import { trackDay, milestone, statsView, backfillAnalytics, digestText } from '../server/game/analytics.js';
import { handlePaymentUpdate } from '../server/game/payments.js';

const DAY = 86400e3, OWNER = 9501;
function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: String(OWNER) } });
  const call = (uid, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body).catch((e) => ({ ok: false, error: e.message }));
  const kinds = (uid) => db.prepare('SELECT kind FROM milestones WHERE user_id = ? ORDER BY kind').all(uid).map((r) => r.kind);
  return { db, call, kinds };
}

test('аналитика: вход и первые шаги пишутся сами — по разу', async () => {
  const { db, call, kinds } = setup();
  await call(1, 'me');
  assert.deepEqual(kinds(1), ['start']);
  assert.equal(db.prepare('SELECT count(*) AS c FROM activity WHERE user_id = 1').get().c, 1);
  await call(1, 'me'); await call(1, 'me');
  assert.equal(db.prepare('SELECT count(*) AS c FROM activity WHERE user_id = 1').get().c, 1, 'день один — строка одна');
  assert.ok((await call(1, 'pull', { kind: 'std', count: 10, pay: 'tickets' })).ok);
  await call(1, 'tutorial/done');
  const st = await call(1, 'battle/start');
  assert.ok(st.ok, st.error);
  for (let k = 0; k < 60; k++) { // доиграть автоходом (сдаться в начале боя нельзя)
    const r = await call(1, 'battle/act', { battleId: st.data.id, action: { type: 'auto', plain: true } });
    if (!r.ok || r.data.result) break;
  }
  assert.deepEqual(kinds(1), ['battle', 'pull', 'start', 'tutorial']);
  // пропустил обучение — отдельный шаг, награды нет
  await call(2, 'me');
  await call(2, 'tutorial/skip');
  assert.deepEqual(kinds(2), ['skip', 'start']);
  // гости из браузера — не в счёт
  trackDay(db, 9e11 + 5, Date.now());
  milestone(db, 9e11 + 5, 'start');
  assert.equal(db.prepare('SELECT count(*) AS c FROM milestones WHERE user_id >= 900000000000').get().c, 0);
});

test('аналитика: удержание по дню регистрации, воронка и оплаты', async () => {
  const { db, call } = setup();
  const now = Date.now();
  // три игрока пришли 8 дней назад: один вернулся на следующий день и через неделю, второй — только назавтра
  for (const id of [11, 12, 13]) await call(id, 'me');
  db.prepare('UPDATE users SET created_at = ? WHERE id IN (11, 12, 13)').run(now - 8 * DAY);
  db.prepare('DELETE FROM activity').run();
  for (const id of [11, 12, 13]) db.prepare('INSERT INTO activity (user_id, day) VALUES (?, ?)').run(id, dayKey(now - 8 * DAY));
  for (const [id, k] of [[11, 7], [11, 1], [12, 1]]) db.prepare('INSERT INTO activity (user_id, day) VALUES (?, ?)').run(id, dayKey(now - (8 - k) * DAY));
  // сегодня пришёл четвёртый и купил
  await call(14, 'me');
  await handlePaymentUpdate(db, { message: { chat: { id: 14 }, successful_payment: { invoice_payload: JSON.stringify({ u: 14, p: 'p250' }), telegram_payment_charge_id: 'ch-1' } } }, async () => true);
  const v = statsView(db, now);
  assert.equal(v.overview.players, 4);
  assert.equal(v.overview.newToday, 1);
  assert.equal(v.overview.dau, 1);
  const c = v.retention.cohorts.find((x) => x.day === dayKey(now - 8 * DAY));
  assert.deepEqual({ n: c.n, d1: c.d1, d7: c.d7 }, { n: 3, d1: 2 / 3, d7: 1 / 3 });
  assert.equal(v.retention.cohorts.at(-1).d1, null, 'сегодняшние — завтрашнего дня ещё не было');
  const step = Object.fromEntries(v.funnel.map((f) => [f.kind, f]));
  assert.equal(step.start.n, 4);
  assert.equal(step.pay.n, 1);
  assert.equal(step.pay.ofStart, 0.25);
  assert.equal(v.payments.payers, 1);
  assert.equal(v.payments.net30, 250);
  assert.equal(v.payments.conversion, 0.25);
  // тестовая покупка — не оплата и не шаг воронки
  await call(13, 'stars/dev-buy', { pack: 'p50' });
  assert.equal(db.prepare("SELECT count(*) AS c FROM milestones WHERE user_id = 13 AND kind = 'pay'").get().c, 0);
  assert.equal(statsView(db, now).payments.payers, 1);
});

test('аналитика: игроки из старой базы досчитываются один раз', async () => {
  const { db, call, kinds } = setup();
  await call(21, 'me');
  const u = loadUser(db, 21);
  u.stats.battles = 6; u.stats.island = 2; u.tutorial.rewarded = true; u.tutorial.done = true;
  u.cards['onepiece-5'] = { s: 2, u: 0 };
  saveUser(db, u);
  db.prepare('DELETE FROM milestones').run();
  setMeta(db, 'analytics_backfill', '');
  assert.equal(backfillAnalytics(db), 1);
  assert.deepEqual(kinds(21), ['battle', 'battle5', 'island1', 'island2', 'pull', 'start', 'tutorial']);
  assert.equal(backfillAnalytics(db), 0, 'второй раз — ничего');
});

test('аналитика: утренняя сводка за вчера и вкладка только для админов', async () => {
  const { db, call } = setup();
  const now = Date.now();
  await call(31, 'me'); await call(32, 'me');
  db.prepare('UPDATE users SET created_at = ? WHERE id IN (31, 32)').run(now - DAY);
  db.prepare('INSERT OR IGNORE INTO activity (user_id, day) VALUES (31, ?), (32, ?)').run(dayKey(now - DAY), dayKey(now - DAY));
  const t = digestText(db, now);
  const [, mm, dd] = dayKey(now - DAY).split('-');
  assert.match(t, new RegExp(`Сводка за ${dd}\\.${mm}`));
  assert.match(t, /новых игроков: 2 · заходили: 2/);
  assert.equal((await call(31, 'admin/stats')).error, 'Только для админов');
  await call(OWNER, 'me');
  assert.ok((await call(OWNER, 'admin/stats')).ok);
});
