// Журнал транзакций (db.js — таблица transactions, game/payments.js — logTransaction, paymentsReport): заполнение при
// оплате, продлении, возврате и тестовой покупке; связи (внешние ключи); перенос старой базы; индексы; отчёт.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDb, loadUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { handlePaymentUpdate, paymentsReport } from '../server/game/payments.js';

const OWNER = 9101, P = 9102, Q = 9103;

function setup() {
  const db = openDb(':memory:');
  const bot = async () => true;
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: String(OWNER) }, bot });
  const call = async (uid, name, body = {}) => {
    try {
      return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const pay = (uid, packId, charge, extra = {}) => handlePaymentUpdate(db, { message: { chat: { id: uid }, from: { id: uid },
    successful_payment: { invoice_payload: JSON.stringify({ u: uid, p: packId }), telegram_payment_charge_id: charge, ...extra } } }, bot);
  const ledger = () => db.prepare('SELECT user_id, service, kind, stars, charge_id FROM transactions ORDER BY id').all().map((r) => ({ ...r }));
  return { db, call, pay, ledger };
}

test('журнал: оплата, продление, возврат (из админки и мимо неё), тестовая покупка; повтор не задваивает', async () => {
  const { db, call, pay, ledger } = setup();
  for (const id of [OWNER, P, Q]) await call(id, 'me');
  const t0 = Date.now();
  await pay(P, 'p50', 'ch-1');
  await pay(P, 'p50', 'ch-1'); // вебхук прислал тот же платёж ещё раз
  await pay(P, 'sub', 'ch-s1', { subscription_expiration_date: Math.floor(t0 / 1000) + 30 * 86400, is_recurring: true, is_first_recurring: true });
  await pay(P, 'sub', 'ch-s2', { subscription_expiration_date: Math.floor(t0 / 1000) + 60 * 86400, is_recurring: true });
  await call(Q, 'stars/dev-buy', { pack: 'p250' });
  assert.ok((await call(OWNER, 'admin/refund', { charge: 'ch-1' })).ok);
  await pay(Q, 'pass', 'ch-p');
  await handlePaymentUpdate(db, { message: { chat: { id: Q }, refunded_payment: { telegram_payment_charge_id: 'ch-p' } } }, async () => true);
  await handlePaymentUpdate(db, { message: { chat: { id: Q }, refunded_payment: { telegram_payment_charge_id: 'ch-p' } } }, async () => true);
  const dev = db.prepare("SELECT charge_id FROM purchases WHERE charge_id LIKE 'dev-%'").get().charge_id;
  assert.deepEqual(ledger(), [
    { user_id: P, service: 'p50', kind: 'payment', stars: 50, charge_id: 'ch-1' },
    { user_id: P, service: 'sub', kind: 'payment', stars: 300, charge_id: 'ch-s1' },
    { user_id: P, service: 'sub', kind: 'renewal', stars: 300, charge_id: 'ch-s2' },
    { user_id: Q, service: 'p250', kind: 'test', stars: 250, charge_id: dev },
    { user_id: P, service: 'p50', kind: 'refund', stars: -50, charge_id: 'ch-1' },
    { user_id: Q, service: 'pass', kind: 'payment', stars: 450, charge_id: 'ch-p' },
    { user_id: Q, service: 'pass', kind: 'refund', stars: -450, charge_id: 'ch-p' },
  ]);
  const row = db.prepare("SELECT date, details FROM transactions WHERE charge_id = 'ch-1' AND kind = 'payment'").get();
  assert.ok(row.date >= t0);
  assert.deepEqual(JSON.parse(row.details), { iskry: 1500 }, 'что выдано');
  assert.deepEqual(JSON.parse(db.prepare("SELECT details FROM transactions WHERE charge_id = 'ch-p' AND kind = 'refund'").get().details),
    { by: 'telegram', revoked: ['премиум снят'] }, 'вернули мимо админки — выданное снято, в журнале видно');
  assert.equal(loadUser(db, Q).season.premium, false);
});

test('журнал: связи — транзакция и покупка только у существующего игрока, транзакция — только к существующему платежу', async () => {
  const { db, call } = setup();
  await call(P, 'me');
  const ins = (user, charge) => db.prepare("INSERT INTO transactions (user_id, service, date, kind, stars, charge_id) VALUES (?, 'p50', 1, 'payment', 50, ?)").run(user, charge);
  assert.throws(() => ins(424242, null), /FOREIGN KEY/);
  assert.throws(() => ins(P, 'нет-такого-платежа'), /FOREIGN KEY/);
  assert.throws(() => db.prepare("INSERT INTO purchases (charge_id, user_id, pack, stars, created_at) VALUES ('x', 424242, 'p50', 50, 1)").run(), /FOREIGN KEY/);
  assert.throws(() => db.prepare("INSERT INTO transactions (user_id, service, date, kind, stars) VALUES (?, 'p50', 1, 'подарок', 0)").run(P), /CHECK/);
  // gift_to — подарок за звёзды (20.11.2026): кому подарено, тоже только существующему игроку
  assert.deepEqual(db.prepare('PRAGMA foreign_key_list(transactions)').all().map((f) => `${f.from}→${f.table}.${f.to}`).sort(),
    ['charge_id→purchases.charge_id', 'gift_to→users.id', 'user_id→users.id']);
  assert.throws(() => db.prepare("INSERT INTO transactions (user_id, service, date, kind, stars, gift_to) VALUES (?, 'p50', 1, 'test', 50, 424242)").run(P), /FOREIGN KEY/);
});

test('журнал: выборки идут по индексам', () => {
  const db = openDb(':memory:');
  const plan = (sql, ...args) => db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...args).map((r) => r.detail).join(' | ');
  assert.match(plan('SELECT * FROM purchases WHERE user_id = ? ORDER BY created_at DESC', 1), /purchases_user/);
  assert.match(plan('SELECT * FROM transactions WHERE user_id = ? ORDER BY date DESC', 1), /transactions_user/);
  assert.match(plan('SELECT sum(stars) FROM transactions WHERE date >= ?', 1), /transactions_date/);
  assert.match(plan("SELECT 1 FROM transactions WHERE charge_id = ? AND kind = 'refund'", 'x'), /transactions_charge/);
});

test('журнал: старая база — purchases пересобирается со связью, строки на месте, журнал заполняется один раз', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'uwu-ledger-')), 'old.db');
  const old = new DatabaseSync(file);
  old.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY, nick TEXT UNIQUE COLLATE NOCASE, created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL,
      trophies INTEGER NOT NULL DEFAULT 0, power INTEGER NOT NULL DEFAULT 0, referrer_id INTEGER, data TEXT NOT NULL);
    CREATE TABLE purchases (charge_id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, pack TEXT NOT NULL, stars INTEGER NOT NULL, created_at INTEGER NOT NULL);
    INSERT INTO users (id, nick, created_at, last_seen, data) VALUES (1, 'А', 1, 1, '{}'), (2, 'Б', 1, 1, '{}');
    INSERT INTO purchases VALUES ('dev-1-5', 1, 'p50', 50, 100), ('tg-1', 2, 'starter', 99, 200);
  `);
  old.close();
  let db = openDb(file);
  assert.equal(db.prepare('PRAGMA foreign_key_list(purchases)').all()[0]?.table, 'users');
  assert.deepEqual(db.prepare('SELECT charge_id, user_id, pack, stars, created_at, iskry, refunded_at FROM purchases ORDER BY created_at').all().map((r) => ({ ...r })), [
    { charge_id: 'dev-1-5', user_id: 1, pack: 'p50', stars: 50, created_at: 100, iskry: null, refunded_at: null },
    { charge_id: 'tg-1', user_id: 2, pack: 'starter', stars: 99, created_at: 200, iskry: null, refunded_at: null },
  ]);
  const ledger = () => db.prepare('SELECT user_id, service, date, kind, stars, charge_id FROM transactions ORDER BY date').all().map((r) => ({ ...r }));
  const want = [
    { user_id: 1, service: 'p50', date: 100, kind: 'test', stars: 50, charge_id: 'dev-1-5' },
    { user_id: 2, service: 'starter', date: 200, kind: 'payment', stars: 99, charge_id: 'tg-1' },
  ];
  assert.deepEqual(ledger(), want);
  db.close();
  db = openDb(file);
  assert.deepEqual(ledger(), want, 'повторный запуск ничего не задваивает');
  db.close();
});

test('отчёт «Оплаты»: пришло, вернули, итог, покупки и покупатели по периодам; услуги; последние', async () => {
  const { db, call, pay } = setup();
  for (const id of [OWNER, P, Q]) await call(id, 'me');
  await pay(P, 'p50', 'a');
  await pay(P, 'p250', 'b');
  await pay(Q, 'p250', 'c');
  await call(Q, 'stars/dev-buy', { pack: 'p1000' });
  await call(OWNER, 'admin/refund', { charge: 'b' });
  // возврат тестовой покупки — тоже тест: не в «возвраты» и не в итог
  const dev = db.prepare("SELECT charge_id FROM purchases WHERE charge_id LIKE 'dev-%'").get().charge_id;
  assert.ok((await call(OWNER, 'admin/refund', { charge: dev })).ok);
  db.prepare("UPDATE transactions SET date = date - 10 * 86400000 WHERE charge_id = 'a'").run(); // покупка 10 дней назад
  const r = paymentsReport(db, Date.now());
  const by = Object.fromEntries(r.periods.map((x) => [x.label, x]));
  // rub / usd — оплата деньгами (game/money.js, 20.11.2026): здесь только звёзды
  assert.deepEqual({ ...by['Сегодня'] }, { label: 'Сегодня', income: 500, refunds: 250, count: 2, buyers: 2, tests: 2, net: 250, rub: 0, usd: 0 });
  assert.equal(by['30 дней'].income, 550);
  assert.equal(by['7 дней'].income, 500);
  assert.deepEqual(r.services.map((s) => [s.service, s.count, s.stars, s.label]), [['p250', 2, 500, '3 900 искр'.replace(' ', ' ')], ['p50', 1, 50, '750 искр']]);
  assert.equal(r.recent[0].kindName, 'возврат теста');
  assert.equal(r.recent[0].kind, 'test');
  assert.equal(r.recent[1].kindName, 'возврат');
  assert.equal(r.recent[1].stars, -250);
  assert.ok(r.recent.every((t) => t.nick), 'ник покупателя');
  assert.equal((await call(P, 'admin/payments')).error, 'Только для админов');
  assert.ok((await call(OWNER, 'admin/payments')).ok);
});
