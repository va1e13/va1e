// Проверка оплаты звёздами (11.11.2026, к audit.test.js): когда звёзды списаны, а игрок остался без покупки, и когда
// разовый набор можно было оплатить дважды. Первые четыре проверки падали на прежнем коде; остальные — что уже было
// верно и должно таким остаться (повтор вебхука, два возврата разом, возврат и его отголосок от Telegram).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb, loadUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { makeAdmin } from '../server/admin.js';
import { handlePaymentUpdate } from '../server/game/payments.js';
import { STARS_PACKS, SUB } from '../server/config.js';

const OWNER = 9101, P = 9102;
const DAY = 86400e3;
const pack = (id) => STARS_PACKS.find((p) => p.id === id);

function setup() {
  const db = openDb(':memory:');
  const calls = [];
  const bot = async (method, body) => { calls.push({ method, body }); return true; };
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: String(OWNER) }, bot });
  const call = async (uid, name, body = {}) => {
    try {
      return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const paid = (uid, packId, charge, extra = {}) => ({ message: { chat: { id: uid }, from: { id: uid },
    successful_payment: { invoice_payload: JSON.stringify({ u: uid, p: packId }), telegram_payment_charge_id: charge, total_amount: pack(packId).stars, ...extra } } });
  const pay = (uid, packId, charge, extra = {}, now = Date.now()) => handlePaymentUpdate(db, paid(uid, packId, charge, extra), bot, now);
  const preCheckout = async (uid, packId, qid, now = Date.now()) => {
    await handlePaymentUpdate(db, { pre_checkout_query: { id: qid, from: { id: uid }, invoice_payload: JSON.stringify({ u: uid, p: packId }), total_amount: pack(packId).stars } }, bot, now);
    return calls.filter((c) => c.method === 'answerPreCheckoutQuery').pop().body;
  };
  return { db, bot, call, calls, pay, paid, preCheckout };
}

test('Stars: два счёта на разовый набор — пока идёт оплата по первому, второй не подтверждается', async () => {
  const { db, call, pay, preCheckout } = setup();
  await call(P, 'me');
  const t = Date.now();
  for (const id of ['starter', 'pass']) {
    assert.equal((await preCheckout(P, id, `${id}-1`, t)).ok, true, `${id}: первый счёт`);
    const second = await preCheckout(P, id, `${id}-2`, t + 500);
    assert.equal(second.ok, false, `${id}: второй счёт, пока первый не зачислен`);
    assert.ok(second.error_message);
    assert.equal((await preCheckout(P, id, `${id}-1`, t + 800)).ok, true, `${id}: тот же запрос, присланный повторно, — снова да`);
  }
  // оплата по первому счёту дошла — набор куплен один раз, второй счёт по-прежнему не оплатить
  const was = loadUser(db, P);
  await pay(P, 'starter', 'ch-st-1', {}, t + 2000);
  const u = loadUser(db, P);
  assert.equal(u.iskry, was.iskry + pack('starter').iskry);
  assert.equal(u.claims.filter((c) => c.source === 'buy-starter').length, 1, 'одна Legendary на выбор');
  assert.equal((await preCheckout(P, 'starter', 'starter-2', t + 3000)).ok, false);
  // оплата по первому счёту так и не прошла — через две минуты набор снова можно оплатить
  assert.equal((await preCheckout(P, 'pass', 'pass-3', t + 60e3)).ok, false, 'минута — ещё рано');
  assert.equal((await preCheckout(P, 'pass', 'pass-3', t + 121e3)).ok, true);
  // обычные наборы искр можно оплачивать подряд
  assert.equal((await preCheckout(P, 'p50', 'p-1', t)).ok, true);
  assert.equal((await preCheckout(P, 'p50', 'p-2', t + 100)).ok, true);
});

test('Stars: счёт, выписанный по другой цене, не подтверждается', async () => {
  const { db, bot, call, calls } = setup();
  await call(P, 'me');
  const ask = async (amount) => {
    await handlePaymentUpdate(db, { pre_checkout_query: { id: `a${amount}`, from: { id: P }, invoice_payload: JSON.stringify({ u: P, p: 'p250' }), total_amount: amount } }, bot);
    return calls.filter((c) => c.method === 'answerPreCheckoutQuery').pop().body;
  };
  assert.equal((await ask(pack('p250').stars)).ok, true);
  assert.equal((await ask(pack('p250').stars - 100)).ok, false, 'счёт дешевле нынешней цены');
  assert.equal((await ask(1)).ok, false);
});

test('Stars: «Продлить» при активном «Блеске» — оплаченные дни прибавляются, а не пропадают', async () => {
  const { db, call, pay } = setup();
  await call(P, 'me');
  const t0 = Date.now();
  const exp = (t) => Math.floor((t + SUB.days * DAY) / 1000);
  await pay(P, 'sub', 'ch-s1', { subscription_expiration_date: exp(t0), is_recurring: true, is_first_recurring: true }, t0);
  assert.ok(Math.abs(loadUser(db, P).sub.until - (t0 + SUB.days * DAY)) < 2000);
  // через 10 дней игрок жмёт «Продлить»: Telegram заводит вторую подписку, её срок — 30 дней от этой оплаты
  const t1 = t0 + 10 * DAY;
  await pay(P, 'sub', 'ch-s2', { subscription_expiration_date: exp(t1), is_recurring: true, is_first_recurring: true }, t1);
  const until = loadUser(db, P).sub.until;
  assert.ok(Math.abs(until - (t0 + 2 * SUB.days * DAY)) < 2000, `оплачено дважды — 60 дней от первой оплаты, а вышло ${Math.round((until - t0) / DAY)}`);
  // обычное продление той же подписки в срок — те же +30 дней, без накопления лишнего
  const { db: db2, call: call2, pay: pay2 } = setup();
  await call2(P, 'me');
  await pay2(P, 'sub', 'ch-a', { subscription_expiration_date: exp(t0), is_recurring: true, is_first_recurring: true }, t0);
  const t2 = t0 + SUB.days * DAY + 3000;
  await pay2(P, 'sub', 'ch-b', { subscription_expiration_date: exp(t0 + SUB.days * DAY), is_recurring: true }, t2);
  assert.ok(Math.abs(loadUser(db2, P).sub.until - (t0 + 2 * SUB.days * DAY)) < 10000);
});

test('Stars: возврат одной из двух оплат «Блеска» снимает 30 дней, а не всю подписку', async () => {
  const { db, call, pay } = setup();
  await call(OWNER, 'me');
  await call(P, 'me');
  const t0 = Date.now() - 5 * DAY;
  const exp = (t) => Math.floor((t + SUB.days * DAY) / 1000);
  await pay(P, 'sub', 'ch-s1', { subscription_expiration_date: exp(t0), is_recurring: true, is_first_recurring: true }, t0);
  await pay(P, 'sub', 'ch-s2', { subscription_expiration_date: exp(t0 + DAY), is_recurring: true, is_first_recurring: true }, t0 + DAY);
  const r = await call(OWNER, 'admin/refund', { charge: 'ch-s2' });
  assert.ok(r.ok, r.error);
  const u = loadUser(db, P);
  assert.ok(Math.abs(u.sub.until - (t0 + SUB.days * DAY)) < 2000, 'первая оплата осталась: «Блеск» до её срока');
  assert.equal((await call(P, 'me')).me.sub.active, true);
  // вернули и вторую — подписки нет
  assert.ok((await call(OWNER, 'admin/refund', { charge: 'ch-s1' })).ok);
  assert.equal((await call(P, 'me')).me.sub.active, false);
});

test('Stars: оплата админа не теряется, пока бот ждёт от него картинку в админке', async () => {
  const { db, bot, call, paid } = setup();
  await call(OWNER, 'me');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uwu-audit-'));
  const admin = makeAdmin({ db, env: { OWNER_ID: String(OWNER) }, bot: async (m, b) => { await bot(m, b); return m.startsWith('getMy') ? {} : { message_id: 1 }; },
    upload: async () => true, download: async () => Buffer.alloc(8), artDir: path.join(dir, 'cards'), backupDir: path.join(dir, 'backup'),
    grabFrame: async () => null, makeCopies: async () => false });
  // тот же порядок, что в server/index.js handleUpdate: сначала админка бота, потом оплата
  const update = async (u) => ((await admin.handle(u)) ? 'админка' : (await handlePaymentUpdate(db, u, bot)) ? 'оплата' : 'дальше');
  const click = (data) => admin.handle({ callback_query: { id: 'q', from: { id: OWNER }, data, message: { chat: { id: OWNER, type: 'private' }, message_id: 9 } } });
  const was = loadUser(db, OWNER).iskry;
  for (const [step, charge] of [['adm:bp', 'ch-adm-1'], [`adm:art:${Object.keys(loadUser(db, OWNER).cards)[0]}:1`, 'ch-adm-2']]) {
    await click(step); // бот ждёт фото для аватара / арт карты файлом
    const u = paid(OWNER, 'p50', charge);
    u.message.chat.type = 'private';
    assert.equal(await update(u), 'оплата', `${step}: сообщение об оплате уходит в оплату, а не в диалог админки`);
    assert.ok(db.prepare('SELECT 1 FROM purchases WHERE charge_id = ?').get(charge), 'покупка записана');
  }
  assert.equal(loadUser(db, OWNER).iskry, was + pack('p50').iskry * 2 + pack('p50').iskry, 'искры зачислены оба раза');
  // и возврат звёзд мимо админки — тоже
  await click('adm:bp');
  assert.equal(await update({ message: { chat: { id: OWNER, type: 'private' }, from: { id: OWNER }, refunded_payment: { telegram_payment_charge_id: 'ch-adm-2' } } }), 'оплата');
  assert.ok(db.prepare('SELECT refunded_at FROM purchases WHERE charge_id = ?').get('ch-adm-2').refunded_at > 0);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('Stars: оплата с непонятным содержимым счёта не роняет разбор вебхука', async () => {
  const { db, bot, call } = setup();
  await call(P, 'me');
  const bad = (payload) => handlePaymentUpdate(db, { message: { chat: { id: P }, from: { id: P },
    successful_payment: { invoice_payload: payload, telegram_payment_charge_id: `ch-${payload.length}`, total_amount: 50 } } }, bot);
  assert.equal(await bad('не json'), true, 'обработано: владельцу уходит «звёзды списаны, а покупка не зачислилась»');
  assert.equal(await bad('null'), true);
  assert.equal(await bad(JSON.stringify({ u: 123456, p: 'p50' })), true, 'игрока нет');
  assert.equal(await bad(JSON.stringify({ u: P, p: 'нет такого' })), true, 'набора нет');
  assert.equal(db.prepare('SELECT count(*) AS c FROM purchases').get().c, 0);
});

// ---------- уже было верно: остаётся под проверкой ----------

test('Stars: тот же платёж дважды разом и два разных платежа разом — выдача по одной на платёж', async () => {
  const { db, call, pay } = setup();
  const was = (await call(P, 'me')).me.iskry;
  await Promise.all([pay(P, 'p50', 'ch-same'), pay(P, 'p50', 'ch-same'), pay(P, 'p50', 'ch-same')]);
  assert.equal(loadUser(db, P).iskry, was + pack('p50').iskry * 2, 'первая покупка вдвое, один раз');
  await Promise.all([pay(P, 'p50', 'ch-a'), pay(P, 'p50', 'ch-b')]);
  assert.equal(loadUser(db, P).iskry, was + pack('p50').iskry * 4, 'удвоение — только у первой');
  assert.equal(db.prepare("SELECT count(*) AS c FROM transactions WHERE kind = 'payment'").get().c, 3);
  assert.equal(loadUser(db, P).purchases.totalStars, pack('p50').stars * 3);
});

test('Stars: два возврата одной покупки разом и отголосок от Telegram — выданное снимается один раз', async () => {
  const { db, call, calls, pay } = setup();
  await call(OWNER, 'me');
  await call(P, 'me');
  await pay(P, 'p250', 'ch-r');
  const before = loadUser(db, P).iskry;
  const [a, b, echo] = await Promise.all([
    call(OWNER, 'admin/refund', { charge: 'ch-r' }),
    call(OWNER, 'admin/refund', { charge: 'ch-r' }),
    handlePaymentUpdate(db, { message: { chat: { id: P }, refunded_payment: { telegram_payment_charge_id: 'ch-r' } } }, async () => true),
  ]);
  assert.ok(a.ok && b.ok && echo === true);
  assert.equal(loadUser(db, P).iskry, before - pack('p250').iskry * 2, 'искры сняты один раз');
  assert.equal(db.prepare("SELECT count(*) AS c FROM transactions WHERE kind = 'refund'").get().c, 1);
  assert.equal(loadUser(db, P).purchases.totalStars, 0);
  assert.ok(calls.filter((c) => c.method === 'refundStarPayment').length >= 1);
});

test('Stars: счёт подтверждается только тому, для кого он выписан, и только на существующий набор', async () => {
  const { call, preCheckout, calls, db, bot } = setup();
  await call(P, 'me');
  await call(OWNER, 'me');
  await handlePaymentUpdate(db, { pre_checkout_query: { id: 'x1', from: { id: OWNER }, invoice_payload: JSON.stringify({ u: P, p: 'p50' }) } }, bot);
  assert.equal(calls.filter((c) => c.method === 'answerPreCheckoutQuery').pop().body.ok, false, 'чужой счёт');
  await handlePaymentUpdate(db, { pre_checkout_query: { id: 'x2', from: { id: P }, invoice_payload: '{' } }, bot);
  assert.equal(calls.filter((c) => c.method === 'answerPreCheckoutQuery').pop().body.ok, false, 'битый счёт');
  assert.equal((await preCheckout(P, 'p50', 'x3')).ok, true);
});
