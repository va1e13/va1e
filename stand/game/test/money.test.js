// Оплата деньгами (20.11.2026, game/money.js): ЮKassa (рубли — СБП и карты РФ) и lava.top (доллары — PayPal и карты
// Visa / Mastercard; с 23.11.2026 ещё Apple Pay и рубли — СБП и карта РФ). Запросы к провайдерам подменены (fake ниже — как их API, только нужное игре). Проверяется: способы
// и цены; заказ с чеком 54-ФЗ и почтой; вебхук ЮKassa — только с её адресов и с перечитыванием платежа у неё; вебхук
// lava.top — только с нашим ключом; один платёж — одна выдача (повтор вебхука и опрос не выдают второй раз); отказ, не та
// сумма, конфликт (набор уже есть); опрос pay/status; отмена; подарок; возвраты из админки и из кабинета провайдера.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { paymentsReport, purchasesOf, handlePaymentUpdate } from '../server/game/payments.js';
import { yookassaIp, cleanEmail } from '../server/game/money.js';
import { STARS_PACKS } from '../server/config.js';

const OWNER = 9501, A = 9502, B = 9503;
const pack = (id) => STARS_PACKS.find((p) => p.id === id);
const OFFER = '00000000-0000-4000-8000-000000000000';
const YK_IP = '185.71.76.10';
const ENV = { DEV: '1', OWNER_ID: String(OWNER), APP_URL: 'https://game.test', BOT_USERNAME: 'uwu_test_bot',
  YOOKASSA_SHOP_ID: 'shop', YOOKASSA_SECRET_KEY: 'secret', YOOKASSA_API: 'https://yk.test/v3',
  LAVA_API_KEY: 'lava-key', LAVA_OFFER_ID: OFFER, LAVA_API: 'https://lava.test', LAVA_WEBHOOK_KEY: 'hook-secret' };

// подставные API провайдеров: состояние в памяти, log — все запросы
function fakeProviders() {
  const yk = new Map(), refunds = new Map(), lava = new Map(), log = [];
  const st = { down: false, n: 0 };
  const res = (status, obj) => ({ ok: status >= 200 && status < 300, status, json: async () => obj });
  async function fetchFn(url, opts = {}) {
    if (st.down) throw new Error('нет связи');
    const u = new URL(url);
    const body = opts.body ? JSON.parse(opts.body) : null;
    log.push({ method: opts.method, host: u.host, path: u.pathname, body, headers: opts.headers });
    let m;
    if (u.host === 'yk.test') {
      if (opts.headers?.authorization !== `Basic ${Buffer.from('shop:secret').toString('base64')}`) return res(401, { code: 'invalid_credentials' });
      if (u.pathname === '/v3/payments' && opts.method === 'POST') {
        const id = `2f00${String(++st.n).padStart(4, '0')}-000f-5000-9000-00000000000${st.n % 10}`;
        yk.set(id, { id, status: 'pending', amount: body.amount, metadata: body.metadata, test: true, receipt: body.receipt || null,
          confirmation: { type: 'redirect', confirmation_url: `https://yoomoney.test/checkout/${id}` }, return_url: body.confirmation.return_url, idem: opts.headers['idempotence-key'] });
        return res(200, yk.get(id));
      }
      if ((m = /^\/v3\/payments\/(.+)$/.exec(u.pathname))) return yk.has(m[1]) ? res(200, yk.get(m[1])) : res(404, { code: 'not_found' });
      if (u.pathname === '/v3/refunds' && opts.method === 'POST') {
        const id = `rf${++st.n}`;
        refunds.set(id, { id, payment_id: body.payment_id, status: 'succeeded', amount: body.amount, receipt: body.receipt || null });
        return res(200, refunds.get(id));
      }
      if ((m = /^\/v3\/refunds\/(.+)$/.exec(u.pathname))) return refunds.has(m[1]) ? res(200, refunds.get(m[1])) : res(404, {});
    }
    if (u.host === 'lava.test') {
      if (opts.headers?.['x-api-key'] !== 'lava-key') return res(401, { error: 'Unauthorized' });
      if (u.pathname === '/api/v3/invoice' && opts.method === 'POST') {
        if (!body.email) return res(400, { error: 'email' });
        if (body.email === 'author@lava.test') return res(400, { error: 'Incorrect email to purchase' }); // так она отвечала 23.11.2026
        const id = `c0ffee00-0000-4000-8000-${String(++st.n).padStart(12, '0')}`;
        lava.set(id, { id, status: 'NEW', body });
        return res(201, { id, status: 'new', amountTotal: { currency: body.currency, amount: body.amount }, paymentUrl: `https://pay.lava.test/${id}` });
      }
      if ((m = /^\/api\/v2\/invoices\/(.+)$/.exec(u.pathname))) {
        const c = lava.get(m[1]);
        return c ? res(200, { id: c.id, status: c.status, receipt: { amount: c.paid ?? c.body.amount, currency: c.body.currency }, clientUtm: c.body.clientUtm }) : res(404, {});
      }
    }
    return res(404, {});
  }
  return { fetchFn, yk, lava, refunds, log, st };
}

function setup(env = ENV) {
  const db = openDb(':memory:');
  const calls = [], events = [];
  const bot = async (method, body) => { calls.push({ method, body }); return true; };
  const notify = { event: (id, kind, text) => events.push({ id, kind, text }) };
  const fake = fakeProviders();
  const api = makeApi({ db, env, bot, notify, payFetch: fake.fetchFn });
  const call = async (uid, name, body = {}) => {
    try { return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body); } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  // «провайдер принял оплату» и его уведомление
  const ykPaid = (id, patch = {}) => Object.assign(fake.yk.get(id), { status: 'succeeded', paid: true }, patch);
  const ykHook = (id, event = 'payment.succeeded', ip = YK_IP) => api.payHook('yookassa', { body: { type: 'notification', event, object: { id } }, ip, headers: {} });
  const lavaHook = (contractId, ok = true, key = 'hook-secret', extra = {}) => api.payHook('lava', { body: { eventType: ok ? 'payment.success' : 'payment.failed',
    contractId, amount: fake.lava.get(contractId)?.body.amount, currency: fake.lava.get(contractId)?.body.currency || 'USD', status: ok ? 'completed' : 'failed', ...extra },
  ip: '1.1.1.1', headers: { 'x-api-key': key } });
  const extOf = (r) => r.data.url.split('/').pop();
  return { db, api, call, calls, events, fake, edit, ykPaid, ykHook, lavaHook, extOf };
}

test('деньги: способы в ростере, цены у наборов; без ключей способов нет', async () => {
  const s = setup();
  const roster = (await s.call(A, 'roster')).data;
  // ЮKassa подключена — рубли через lava.top не предлагаются (23.11.2026: СБП и карта РФ — только без неё)
  assert.deepEqual(roster.pay, { yookassa: { email: true }, lava: { email: true, via: ['card', 'applepay', 'paypal'], min: 5, minRub: 50 } });
  const shop = (await s.call(A, 'shop')).data;
  for (const p of shop.packs) assert.equal(p.rub, pack(p.id).rub, `рубли у ${p.id}`);
  assert.equal(shop.gifts.find((p) => p.id === 'p1000').usd, 21.99);
  assert.deepEqual((await s.call(A, 'me')).me.pay, { email: null, wait: null });
  // курс хозяина игры: 100 ⭐ = 181,99 ₽, 182 ₽ = $2,2214; цены — вниз до …9 (пропуск — 819 ₽ при точных 818,96), не дороже звёзд с округлением и не больше чем на 3% дешевле
  const RUB = 1.8199, USD = 1.8199 * 2.2214 / 182;
  for (const p of STARS_PACKS) {
    assert.ok(p.rub <= Math.round(p.stars * RUB) && p.rub >= p.stars * RUB * 0.97 && p.rub % 10 === 9, `${p.id}: рубли по курсу, вниз до …9`);
    assert.ok(p.usd <= p.stars * USD + 0.005 && p.usd >= p.stars * USD * 0.97 && Math.round(p.usd * 100) % 10 === 9, `${p.id}: доллары по курсу, вниз до …9`);
  }

  const bare = setup({ DEV: '1', OWNER_ID: String(OWNER) });
  assert.deepEqual((await bare.call(A, 'roster')).data.pay, { yookassa: false, lava: false });
  assert.equal((await bare.call(A, 'me')).me.pay, null);
  const r = await bare.call(A, 'pay/create', { pack: 'p50', method: 'yookassa', email: 'a@b.ru' });
  assert.equal(r.ok, false);
  assert.match(r.error, /не подключён/);
});

test('ЮKassa: заказ с чеком, вебхук с её адреса — выдача как за звёзды (×2 первой), повтор вебхука и опрос — без второй выдачи', async () => {
  const s = setup();
  await s.call(A, 'me');
  const iskry0 = loadUser(s.db, A).iskry;
  const noMail = await s.call(A, 'pay/create', { pack: 'p250', method: 'yookassa' });
  assert.equal(noMail.ok, false, 'чек нужен — почта обязательна');
  assert.match(noMail.error, /почту/);
  assert.match((await s.call(A, 'pay/create', { pack: 'p250', method: 'yookassa', email: 'плохая@' })).error, /Проверь почту/);
  const r = await s.call(A, 'pay/create', { pack: 'p250', method: 'yookassa', email: ' Buyer@Mail.RU ' });
  assert.equal(r.ok, true);
  assert.equal(r.data.status, 'wait');
  assert.equal(r.data.amount, 44900);
  assert.equal(r.data.currency, 'RUB');
  const id = s.extOf(r);
  const sent = s.fake.yk.get(id);
  assert.deepEqual(sent.amount, { value: '449.00', currency: 'RUB' });
  assert.equal(sent.metadata.order, r.data.order);
  assert.equal(sent.idem, r.data.order, 'ключ идемпотентности — номер заказа');
  assert.match(sent.return_url, /^https:\/\/game\.test\/pay-done\.html\?o=/);
  assert.equal(sent.receipt.customer.email, 'buyer@mail.ru', 'почта для чека — без пробелов, строчными');
  assert.equal(sent.receipt.items[0].vat_code, 1, 'без НДС');
  assert.equal(sent.receipt.items[0].amount.value, '449.00');
  assert.equal(loadUser(s.db, A).payEmail, 'buyer@mail.ru', 'почта запомнилась');
  assert.equal((await s.call(A, 'me')).me.pay.wait, r.data.order, 'заказ ждёт оплату — игра вернётся к нему после перезапуска');

  // пока не оплачен — вебхук ничего не выдаёт: платёж перечитывается у ЮKassa, а там pending
  assert.equal((await s.ykHook(id)).status, 200);
  assert.equal(loadUser(s.db, A).iskry, iskry0);
  s.ykPaid(id);
  assert.equal((await s.ykHook(id, 'payment.succeeded', '8.8.8.8')).status, 403, 'не с адреса ЮKassa — не она');
  assert.equal(loadUser(s.db, A).iskry, iskry0);
  assert.equal((await s.ykHook(id)).status, 200);
  const u = loadUser(s.db, A);
  assert.equal(u.iskry, iskry0 + pack('p250').iskry * 2, 'первая покупка набора — ×2, как за звёзды');
  assert.equal(u.purchases.totalStars, 0, 'звёзд не было');
  assert.equal((await s.ykHook(id)).status, 200);
  const st = await s.call(A, 'pay/status', { order: r.data.order });
  assert.equal(st.data.status, 'paid');
  assert.equal(loadUser(s.db, A).iskry, iskry0 + pack('p250').iskry * 2, 'повтор вебхука и опрос не выдают второй раз');
  const row = s.db.prepare('SELECT * FROM purchases WHERE charge_id = ?').get(`yk:${id}`);
  assert.deepEqual([row.stars, row.amount, row.currency, row.provider], [0, 44900, 'RUB', 'yookassa']);
  const t = s.db.prepare("SELECT * FROM transactions WHERE charge_id = ? AND kind IN ('payment', 'test')").get(`yk:${id}`);
  assert.equal(t.kind, 'test', 'платёж тестового магазина ЮKassa (test: true) — тестовый');
  assert.equal(t.amount, 44900);
  assert.ok(s.calls.some((c) => c.method === 'sendMessage' && c.body.chat_id === A && /искр зачислено/.test(c.body.text)), 'бот написал, что пришло');
});

test('опрос pay/status: без вебхуков выдаёт, когда провайдер ответил «оплачено»; отказ — failed и снятая метка разового набора', async () => {
  const s = setup();
  await s.call(A, 'me');
  const r = await s.call(A, 'pay/create', { pack: 'starter', method: 'yookassa', email: 'a@b.ru' });
  assert.ok(loadUser(s.db, A).purchases.hold.starter, 'разовый набор: метка «идёт оплата»');
  const twice = await s.call(A, 'pay/create', { pack: 'starter', method: 'yookassa', email: 'a@b.ru' });
  assert.match(twice.error, /уже идёт/, 'второй заказ того же разового набора не начать');
  const inv = await s.call(A, 'stars/invoice', { pack: 'starter' });
  assert.equal(inv.ok, false, 'и счёт за звёзды тоже (набор держит метка)');
  Object.assign(s.fake.yk.get(s.extOf(r)), { status: 'canceled', cancellation_details: { reason: 'expired_on_confirmation' } });
  const st = await s.call(A, 'pay/status', { order: r.data.order });
  assert.equal(st.data.status, 'failed');
  assert.equal(st.data.reason, 'expired_on_confirmation');
  assert.equal(loadUser(s.db, A).purchases.hold?.starter, undefined, 'метка снята');
  const again = await s.call(A, 'pay/create', { pack: 'starter', method: 'yookassa' });
  assert.equal(again.ok, true, 'почта запомнилась — второй раз не спрашиваем');
  s.ykPaid(s.extOf(again));
  const st2 = await s.call(A, 'pay/status', { order: again.data.order });
  assert.equal(st2.data.status, 'paid');
  assert.ok(st2.me, 'после оплаты — со свежим профилем');
  const u = loadUser(s.db, A);
  assert.equal(u.purchases.starter, true);
  assert.ok(u.claims.some((c) => c.source === 'buy-starter'), 'тянка на выбор ждёт');
  assert.equal((await s.call(B, 'pay/status', { order: again.data.order })).ok, false, 'чужой заказ не виден');
});

test('lava.top: карта и PayPal — свои провайдеры, почта обязательна; вебхук только с нашим ключом; отказ — failed', async () => {
  const s = setup();
  await s.call(A, 'me');
  const iskry0 = loadUser(s.db, A).iskry;
  const cheap = await s.call(A, 'pay/create', { pack: 'p50', method: 'lava', via: 'card', email: 'buyer@gmail.com' });
  assert.ok(cheap.error.includes('от $5'), 'lava.top принимает от $5 — 750 искр ($1.09) через неё не купить');
  const card = await s.call(A, 'pay/create', { pack: 'p250', method: 'lava', via: 'card', email: 'buyer@gmail.com' });
  const pp = await s.call(A, 'pay/create', { pack: 'p500', method: 'lava', via: 'paypal' });
  const cBody = s.fake.lava.get(s.extOf(card)).body, pBody = s.fake.lava.get(s.extOf(pp)).body;
  assert.deepEqual([cBody.paymentProvider, cBody.paymentMethod, cBody.currency, cBody.amount, cBody.offerId], ['UNLIMINT', 'CARD', 'USD', 5.49, OFFER]);
  assert.deepEqual([pBody.paymentProvider, pBody.paymentMethod, pBody.amount], ['PAYPAL', undefined, 10.99]);
  assert.equal(cBody.clientUtm.utm_content, card.data.order, 'номер заказа — в UTM контракта');
  assert.match(cBody.successful_return_url, /pay-done\.html\?o=.+&s=ok$/);
  assert.equal((await s.lavaHook(s.extOf(card), true, 'not-the-key')).status, 401);
  assert.equal(loadUser(s.db, A).iskry, iskry0, 'без нашего ключа — ничего');
  s.fake.lava.get(s.extOf(card)).status = 'COMPLETED';
  assert.equal((await s.lavaHook(s.extOf(card))).status, 200);
  assert.equal(loadUser(s.db, A).iskry, iskry0 + 7800, '3 900 искр ×2');
  assert.equal((await s.lavaHook(s.extOf(card))).status, 200);
  assert.equal(loadUser(s.db, A).iskry, iskry0 + 7800, 'повтор — без второй выдачи');
  s.fake.lava.get(s.extOf(pp)).status = 'FAILED';
  await s.lavaHook(s.extOf(pp), false);
  assert.equal((await s.call(A, 'pay/status', { order: pp.data.order })).data.status, 'failed');
  const t = s.db.prepare("SELECT * FROM transactions WHERE charge_id = ? AND kind = 'payment'").get(`lava:${s.extOf(card)}`);
  assert.deepEqual([t.amount, t.currency, t.stars], [549, 'USD', 0]);
});

test('lava.top не приняла почту («Incorrect email to purchase», 23.11.2026): понятный отказ, почту не запоминаем, с другой — оплата идёт', async () => {
  const s = setup();
  await s.call(A, 'me');
  const last = () => s.db.prepare('SELECT status FROM pay_orders WHERE user_id = ? ORDER BY rowid DESC').get(A).status;
  const bad = await s.call(A, 'pay/create', { pack: 'p250', method: 'lava', via: 'card', email: 'author@lava.test' });
  assert.equal(bad.error, 'lava.top не принимает эту почту — укажи другую');
  assert.equal(last(), 'failed');
  assert.equal(loadUser(s.db, A).payEmail ?? null, null, 'отклонённую почту не запомнили');
  // запомненная раньше почта, которую lava.top не приняла, забывается — следующая попытка спросит почту заново
  s.edit(A, (u) => { u.payEmail = 'author@lava.test'; });
  assert.match((await s.call(A, 'pay/create', { pack: 'p250', method: 'lava', via: 'card' })).error, /не принимает эту почту/);
  assert.equal(loadUser(s.db, A).payEmail ?? null, null);
  assert.match((await s.call(A, 'pay/create', { pack: 'p250', method: 'lava', via: 'card' })).error, /Укажи почту/);
  const ok = await s.call(A, 'pay/create', { pack: 'p250', method: 'lava', via: 'card', email: 'buyer@gmail.com' });
  assert.ok(ok.data?.order, ok.error);
  assert.equal(loadUser(s.db, A).payEmail, 'buyer@gmail.com');
});

test('lava.top в рублях (23.11.2026): СБП и карта РФ — пока нет ЮKassa; Apple Pay — в долларах; LAVA_RUB=0 — рублей нет', async () => {
  const { YOOKASSA_SHOP_ID, YOOKASSA_SECRET_KEY, ...noYk } = ENV;
  const s = setup(noYk);
  assert.deepEqual((await s.call(A, 'roster')).data.pay, { yookassa: false, lava: { email: true, via: ['card', 'applepay', 'paypal', 'sbp', 'rucard'], min: 5, minRub: 50 } });
  await s.call(A, 'me');
  const iskry0 = loadUser(s.db, A).iskry;
  // 750 искр за 89 ₽ — по СБП можно (в долларах lava.top их не берёт: $1.09 меньше $5)
  const sbp = await s.call(A, 'pay/create', { pack: 'p50', method: 'lava', via: 'sbp', email: 'buyer@mail.ru' });
  assert.ok(sbp.data?.order, sbp.error);
  const card = await s.call(A, 'pay/create', { pack: 'starter', method: 'lava', via: 'rucard' });
  const apple = await s.call(A, 'pay/create', { pack: 'p250', method: 'lava', via: 'applepay' });
  const sent = (r) => ['paymentProvider', 'paymentMethod', 'currency', 'amount'].map((k) => s.fake.lava.get(s.extOf(r)).body[k]);
  assert.deepEqual(sent(sbp), ['PAY2ME', 'SBP', 'RUB', 89]);
  assert.deepEqual(sent(card), ['SMART_GLOCAL', 'CARD', 'RUB', 179]);
  assert.deepEqual(sent(apple), ['UNLIMINT', 'APPLE_PAY', 'USD', 5.49]);
  assert.deepEqual([sbp.data.currency, sbp.data.amount, sbp.data.via, apple.data.currency], ['RUB', 8900, 'sbp', 'USD']);
  // оплатили по СБП: уведомление в рублях — выдача (×2 первой покупки), в журнале — рубли
  s.fake.lava.get(s.extOf(sbp)).status = 'COMPLETED';
  assert.equal((await s.lavaHook(s.extOf(sbp))).status, 200);
  assert.equal(loadUser(s.db, A).iskry, iskry0 + 1500, '750 искр ×2');
  const t = s.db.prepare("SELECT * FROM transactions WHERE charge_id = ? AND kind = 'payment'").get(`lava:${s.extOf(sbp)}`);
  assert.deepEqual([t.amount, t.currency, t.stars], [8900, 'RUB', 0]);
  // вернули в кабинете, а валюты в уведомлении нет — заказ всё равно находится по почте и сумме
  const h = await s.api.payHook('lava', { body: { event_type: 'refund.success', data: { refund_id: 'r-rub', amount: 89, customer_email: 'buyer@mail.ru' } },
    ip: '1.1.1.1', headers: { 'x-api-key': 'hook-secret' } });
  assert.equal(h.status, 200);
  assert.equal(s.db.prepare('SELECT status FROM pay_orders WHERE id = ?').get(sbp.data.order).status, 'refunded');
  assert.equal(loadUser(s.db, A).iskry, iskry0, 'возврат снял выданное');

  // ЮKassa подключена — рубли идут через неё: СБП через lava.top не принимается
  const both = setup();
  assert.deepEqual((await both.call(A, 'roster')).data.pay.lava.via, ['card', 'applepay', 'paypal']);
  assert.match((await both.call(A, 'pay/create', { pack: 'p250', method: 'lava', via: 'sbp', email: 'a@b.ru' })).error, /не подключён/);
  // LAVA_RUB=0 — рублей через lava.top нет и без ЮKassa
  const off = setup({ ...noYk, LAVA_RUB: '0' });
  assert.deepEqual((await off.call(A, 'roster')).data.pay.lava.via, ['card', 'applepay', 'paypal']);
  assert.match((await off.call(A, 'pay/create', { pack: 'p250', method: 'lava', via: 'rucard', email: 'a@b.ru' })).error, /не подключён/);
});

test('lava.top: API не ответило — выдача по вебхуку с нашим ключом; сумма меньше заказа — ничего не выдаём', async () => {
  const s = setup();
  await s.call(A, 'me');
  const iskry0 = loadUser(s.db, A).iskry;
  const r = await s.call(A, 'pay/create', { pack: 'p1000', method: 'lava', email: 'x@y.com' });
  s.fake.st.down = true;
  assert.equal((await s.lavaHook(s.extOf(r))).status, 200);
  s.fake.st.down = false;
  assert.equal(loadUser(s.db, A).iskry, iskry0 + 36000, 'по вебхуку с нашим ключом');
  const r2 = await s.call(A, 'pay/create', { pack: 'p2500', method: 'yookassa', email: 'x@y.com' });
  s.ykPaid(s.extOf(r2), { amount: { value: '1.00', currency: 'RUB' } });
  await s.ykHook(s.extOf(r2));
  assert.equal((await s.call(A, 'pay/status', { order: r2.data.order })).data.status, 'review');
  assert.equal(loadUser(s.db, A).iskry, iskry0 + 36000, 'сумма не та — не выдано');
});

test('конфликт: пока шла оплата, стартовый набор уже купили — ЮKassa возвращает деньги, второй набор не выдан', async () => {
  const s = setup();
  await s.call(A, 'me');
  const r = await s.call(A, 'pay/create', { pack: 'starter', method: 'yookassa', email: 'a@b.ru' });
  await s.call(A, 'pay/cancel', { order: r.data.order }); // бросил ожидание — метка снята
  assert.equal(loadUser(s.db, A).purchases.hold?.starter, undefined);
  await s.call(A, 'stars/dev-buy', { pack: 'starter' }); // и купил за звёзды
  const claims = loadUser(s.db, A).claims.length;
  s.ykPaid(s.extOf(r)); // а потом всё-таки оплатил на странице ЮKassa
  await s.ykHook(s.extOf(r));
  assert.equal((await s.call(A, 'pay/status', { order: r.data.order })).data.status, 'refunded', 'деньги вернула ЮKassa');
  assert.equal(loadUser(s.db, A).claims.length, claims, 'второй тянки на выбор нет');
  assert.equal(s.fake.refunds.size, 1);
  assert.equal([...s.fake.refunds.values()][0].receipt.customer.email, 'a@b.ru', 'возврат — с чеком возврата');
});

test('поздняя оплата после «Отмены» всё равно выдаётся', async () => {
  const s = setup();
  await s.call(A, 'me');
  const r = await s.call(A, 'pay/create', { pack: 'p50', method: 'yookassa', email: 'a@b.ru' });
  assert.equal((await s.call(A, 'pay/cancel', { order: r.data.order })).data.status, 'failed');
  const iskry0 = loadUser(s.db, A).iskry;
  s.ykPaid(s.extOf(r));
  await s.ykHook(s.extOf(r));
  assert.equal(loadUser(s.db, A).iskry, iskry0 + 1500);
});

test('подарок деньгами: письмо получателю; возврат из админки — через API ЮKassa, письмо отзывается; lava.top — снять и вернуть в кабинете', async () => {
  const s = setup();
  for (const id of [OWNER, A, B]) await s.call(id, 'me');
  const self = await s.call(A, 'pay/create', { pack: 'p50', method: 'yookassa', email: 'a@b.ru', to: A });
  assert.match(self.error, /Себе/);
  const r = await s.call(A, 'pay/create', { pack: 'sub', method: 'yookassa', email: 'a@b.ru', to: B });
  assert.equal(r.data.to, B);
  assert.match(s.fake.yk.get(s.extOf(r)).receipt.items[0].description, /подарок/);
  s.ykPaid(s.extOf(r));
  await s.ykHook(s.extOf(r));
  const letter = (await s.call(B, 'mail')).data.list.find((m) => m.reward?.pack === 'sub');
  assert.ok(letter, 'подарок пришёл письмом');
  assert.ok(s.events.some((e) => e.id === B && e.kind === 'sgift'), 'получателю — уведомление бота');
  const buy = purchasesOf(s.db, A)[0];
  assert.deepEqual([buy.amount, buy.currency, buy.provider, buy.giftTo], [53900, 'RUB', 'yookassa', B]);
  const ref = await s.call(OWNER, 'admin/refund', { charge: buy.charge });
  assert.equal(ref.ok, true);
  assert.match(ref.data.text, /539 ₽ \(ЮKassa\)/);
  assert.match(ref.data.text, /отозвано/);
  assert.equal(s.fake.refunds.size, 1, 'деньги вернула ЮKassa');
  assert.equal((await s.call(B, 'mail')).data.list.find((m) => m.reward?.pack === 'sub'), undefined, 'письмо отозвано');

  const l = await s.call(A, 'pay/create', { pack: 'p250', method: 'lava', email: 'a@b.ru' });
  s.fake.lava.get(s.extOf(l)).status = 'COMPLETED';
  await s.lavaHook(s.extOf(l));
  const lr = await s.call(OWNER, 'admin/refund', { charge: `lava:${s.extOf(l)}` });
  assert.match(lr.data.text, /кабинете lava\.top/, 'lava.top: деньги — в её кабинете');
});

test('возврат в кабинете провайдера: refund.succeeded ЮKassa и refund.success lava.top снимают выданное один раз', async () => {
  const s = setup();
  await s.call(A, 'me');
  const r = await s.call(A, 'pay/create', { pack: 'p250', method: 'yookassa', email: 'a@b.ru' });
  s.ykPaid(s.extOf(r));
  await s.ykHook(s.extOf(r));
  const after = loadUser(s.db, A).iskry;
  s.fake.refunds.set('rfX', { id: 'rfX0000000', payment_id: s.extOf(r), status: 'succeeded' });
  s.fake.refunds.set('rfX0000000', s.fake.refunds.get('rfX'));
  assert.equal((await s.ykHook('rfX0000000', 'refund.succeeded')).status, 200);
  assert.equal(loadUser(s.db, A).iskry, after - 7800, 'искры набора сняты');
  await s.ykHook('rfX0000000', 'refund.succeeded');
  assert.equal(loadUser(s.db, A).iskry, after - 7800, 'второй раз не снимается');

  const l = await s.call(A, 'pay/create', { pack: 'p500', method: 'lava', email: 'Lava@Mail.com' });
  s.fake.lava.get(s.extOf(l)).status = 'COMPLETED';
  await s.lavaHook(s.extOf(l));
  const before = loadUser(s.db, A).iskry;
  // в вебхуке возврата lava.top нет номера контракта — заказ находится по почте, сумме и валюте
  const h = await s.api.payHook('lava', { body: { event_type: 'refund.success', data: { refund_id: 'r1', amount: 10.99, currency: 'USD', customer_email: 'lava@mail.com' } },
    ip: '1.1.1.1', headers: { 'x-api-key': 'hook-secret' } });
  assert.equal(h.status, 200);
  assert.equal(loadUser(s.db, A).iskry, before - 16500, '8 250 искр ×2 сняты');
  assert.equal((await s.call(A, 'pay/status', { order: l.data.order })).data.status, 'refunded');
});

test('отчёт «Оплаты»: рубли и доллары отдельно, звёзды — как были; адреса ЮKassa и почта', async () => {
  const s = setup();
  await s.call(A, 'me');
  const l = await s.call(A, 'pay/create', { pack: 'p250', method: 'lava', email: 'a@b.ru' });
  s.fake.lava.get(s.extOf(l)).status = 'COMPLETED';
  await s.lavaHook(s.extOf(l));
  await handlePaymentUpdate(s.db, { message: { chat: { id: A }, from: { id: A }, successful_payment: { invoice_payload: JSON.stringify({ u: A, p: 'p250' }),
    telegram_payment_charge_id: 'tg-1', total_amount: 250 } } }, async () => true);
  const rep = paymentsReport(s.db);
  const all = rep.periods.find((p) => p.label === 'Всё время');
  assert.deepEqual([all.net, all.usd, all.rub], [250, 549, 0]);
  assert.ok(rep.recent.some((t) => t.money === '+$5.49' && t.provider === 'lava'));
  assert.equal(yookassaIp('185.71.77.31'), true);
  assert.equal(yookassaIp('77.75.156.11'), true);
  assert.equal(yookassaIp('77.75.156.12'), false);
  assert.equal(yookassaIp('::ffff:77.75.153.100'), true);
  assert.equal(yookassaIp('2a02:5180:0:1::5'), true);
  assert.equal(yookassaIp('10.0.0.1'), false);
  assert.equal(cleanEmail('Ann.Smith+uwu@Example.co.uk'), 'ann.smith+uwu@example.co.uk');
  assert.equal(cleanEmail('a b@c.d'), null);
  assert.equal(cleanEmail(['a@b.ru']), null);
});

// db.js при каждом запуске дописывает в журнал покупки, которых в нём нет. До 20.11.2026 «нет» значило «нет записи вида
// оплата», и продление «Блеска» (renewal) или тестовая оплата деньгами (test) получали вторую строку «оплата» без суммы.
test('журнал: перезапуск не дописывает «оплату» к продлению и к тестовой оплате деньгами', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'uwu-money-')), 'game.db');
  let db = openDb(f);
  db.exec("INSERT INTO users (id, nick, data, created_at, last_seen) VALUES (1, 'a', '{}', 1, 1)");
  db.prepare('INSERT INTO purchases (charge_id, user_id, pack, stars, created_at, iskry) VALUES (?, ?, ?, ?, ?, ?)').run('tg-renew', 1, 'sub', 300, 1, 0);
  db.prepare("INSERT INTO transactions (user_id, service, date, kind, stars, charge_id) VALUES (1, 'sub', 1, 'renewal', 300, 'tg-renew')").run();
  db.prepare('INSERT INTO purchases (charge_id, user_id, pack, stars, created_at, iskry, provider, amount, currency) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run('yk:t1', 1, 'p50', 0, 2, 1500, 'yookassa', 8900, 'RUB');
  db.prepare("INSERT INTO transactions (user_id, service, date, kind, stars, charge_id, amount, currency) VALUES (1, 'p50', 2, 'test', 0, 'yk:t1', 8900, 'RUB')").run();
  db.prepare('INSERT INTO purchases (charge_id, user_id, pack, stars, created_at, iskry) VALUES (?, ?, ?, ?, ?, ?)').run('tg-old', 1, 'p50', 50, 3, 750);
  db.close();
  db = openDb(f); db.close();
  db = openDb(f);
  const rows = db.prepare('SELECT charge_id, kind FROM transactions ORDER BY charge_id, kind').all().map((r) => `${r.charge_id}:${r.kind}`);
  db.close();
  assert.deepEqual(rows, ['tg-old:payment', 'tg-renew:renewal', 'yk:t1:test'], 'покупке без записи — одна «оплата», остальным ничего');
});
