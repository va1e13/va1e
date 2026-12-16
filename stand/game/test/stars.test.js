// Оплата Stars через бота (game/payments.js): проверка перед списанием, зачисление и сообщение, возврат звёзд
// из админки, команды /paysupport /support /terms.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { handlePaymentUpdate, botCommand, TERMS_TEXT } from '../server/game/payments.js';
import { STARS_PACKS } from '../server/config.js';

const OWNER = 9001, P = 9002;
const pack = (id) => STARS_PACKS.find((p) => p.id === id);

function setup() {
  const db = openDb(':memory:');
  const calls = [];
  let refundFails = false;
  const bot = async (method, body) => {
    calls.push({ method, body });
    if (method === 'refundStarPayment' && refundFails) throw new Error('Bot API refundStarPayment: CHARGE_ALREADY_REFUNDED');
    return true;
  };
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
    successful_payment: { invoice_payload: JSON.stringify({ u: uid, p: packId }), telegram_payment_charge_id: charge, total_amount: pack(packId).stars, ...extra } } }, bot);
  const preCheckout = async (uid, packId, from = uid) => {
    await handlePaymentUpdate(db, { pre_checkout_query: { id: 'q1', from: { id: from }, invoice_payload: JSON.stringify({ u: uid, p: packId }) } }, bot);
    return calls.filter((c) => c.method === 'answerPreCheckoutQuery').pop().body;
  };
  return { db, call, calls, pay, preCheckout, failRefund: () => { refundFails = true; } };
}

test('Stars: перед списанием — платит тот, для кого счёт, и набор ещё доступен', async () => {
  const { call, pay, preCheckout } = setup();
  await call(P, 'me');
  assert.deepEqual(await preCheckout(P, 'starter'), { pre_checkout_query_id: 'q1', ok: true });
  assert.equal((await preCheckout(P, 'starter', 777)).ok, false, 'чужой счёт');
  await pay(P, 'starter', 'ch-start');
  const again = await preCheckout(P, 'starter');
  assert.equal(again.ok, false, 'второй стартовый набор по старому счёту не купить');
  assert.equal(again.error_message, 'Этот набор недоступен');
  assert.equal((await preCheckout(P, 'nope')).ok, false);
});

test('Stars: зачисление, сообщение в чат, повтор того же платежа ничего не даёт; me.paid растёт', async () => {
  const { db, call, calls, pay } = setup();
  const was = (await call(P, 'me')).me;
  assert.equal(was.paid, 0);
  await pay(P, 'p50', 'ch-1');
  const u = loadUser(db, P);
  assert.equal(u.iskry, was.iskry + pack('p50').iskry * 2, 'первая покупка — вдвое');
  const msg = calls.filter((c) => c.method === 'sendMessage');
  assert.equal(msg.length, 1);
  assert.match(msg[0].body.text, /^Готово: 1\s500 искр зачислено/);
  await pay(P, 'p50', 'ch-1');
  assert.equal(loadUser(db, P).iskry, u.iskry, 'тот же платёж второй раз — ничего');
  assert.equal(calls.filter((c) => c.method === 'sendMessage').length, 1, 'и второго сообщения нет');
  assert.equal((await call(P, 'me')).me.paid, pack('p50').stars);
  const row = db.prepare('SELECT iskry, refunded_at FROM purchases WHERE charge_id = ?').get('ch-1');
  assert.deepEqual({ ...row }, { iskry: pack('p50').iskry * 2, refunded_at: null });
  await pay(P, 'sub', 'ch-sub', { subscription_expiration_date: Math.floor(Date.now() / 1000) + 30 * 86400 });
  assert.match(calls.filter((c) => c.method === 'sendMessage').pop().body.text, /^Готово: «Блеск» до /);
  await pay(P, 'sub', 'ch-sub-2', { subscription_expiration_date: Math.floor(Date.now() / 1000) + 60 * 86400, is_recurring: true });
  assert.match(calls.filter((c) => c.method === 'sendMessage').pop().body.text, /^«Блеск» продлён до /);
});

test('Stars: возврат из админки — звёзды в Telegram, покупка снимается, журнал; дважды нельзя; только админам', async () => {
  const { db, call, calls, pay, failRefund } = setup();
  await call(OWNER, 'me');
  await call(P, 'me');
  await pay(P, 'p50', 'ch-1');
  await pay(P, 'starter', 'ch-st');
  await pay(P, 'sub', 'ch-sub', { subscription_expiration_date: Math.floor(Date.now() / 1000) + 30 * 86400 });
  const before = loadUser(db, P);
  assert.equal(before.purchases.starter, true);
  assert.equal(before.claims.filter((c) => c.source === 'buy-starter').length, 1);

  assert.equal((await call(P, 'admin/refund', { charge: 'ch-1' })).error, 'Только для админов');
  const r = await call(OWNER, 'admin/refund', { charge: 'ch-1' });
  assert.ok(r.ok, r.error);
  assert.deepEqual(calls.find((c) => c.method === 'refundStarPayment').body, { user_id: P, telegram_payment_charge_id: 'ch-1' });
  assert.match(r.data.text, /^возврат 50 звёзд: 750 искр, −1\s500 искр$/);
  const u = loadUser(db, P);
  assert.equal(u.iskry, before.iskry - 1500);
  assert.ok(!u.purchases.first.includes('p50'), 'удвоение первой покупки снова доступно');
  assert.equal(r.data.player.purchases.find((x) => x.charge === 'ch-1').refunded > 0, true);
  assert.equal(r.data.log[0].text, r.data.text);
  assert.equal((await call(OWNER, 'admin/refund', { charge: 'ch-1' })).error, 'Звёзды за неё уже вернули');

  const st = await call(OWNER, 'admin/refund', { charge: 'ch-st' });
  assert.match(st.data.text, /набор снят вместе с невыбранной тянкой/);
  const u2 = loadUser(db, P);
  assert.equal(u2.purchases.starter, false);
  assert.equal(u2.claims.filter((c) => c.source === 'buy-starter').length, 0);

  const sb = await call(OWNER, 'admin/refund', { charge: 'ch-sub' });
  assert.match(sb.data.text, /«Блеск» отключён/);
  assert.ok(calls.some((c) => c.method === 'editUserStarSubscription' && c.body.is_canceled), 'продление подписки отменено');
  assert.equal((await call(P, 'me')).me.sub.active, false);

  await pay(P, 'p250', 'ch-2');
  failRefund();
  const bad = await call(OWNER, 'admin/refund', { charge: 'ch-2' });
  assert.equal(bad.error, 'Telegram не вернул звёзды: CHARGE_ALREADY_REFUNDED');
  assert.equal(db.prepare('SELECT refunded_at FROM purchases WHERE charge_id = ?').get('ch-2').refunded_at, null, 'не вернулось — ничего не снимаем');
  assert.equal((await call(OWNER, 'admin/refund', { charge: 'nope' })).error, 'Покупка не найдена');
});

test('Stars: звёзды вернули мимо админки (refunded_payment) — покупка отмечена', async () => {
  const { db, call, pay } = setup();
  await call(P, 'me');
  await pay(P, 'p50', 'ch-x');
  assert.equal(await handlePaymentUpdate(db, { message: { chat: { id: P }, refunded_payment: { telegram_payment_charge_id: 'ch-x' } } }, async () => true), true);
  assert.ok(db.prepare('SELECT refunded_at FROM purchases WHERE charge_id = ?').get('ch-x').refunded_at > 0);
});

test('бот: /paysupport, /support, /terms — фото с подписью; без адреса игры или если фото не ушло — текстом', async () => {
  const db = openDb(':memory:');
  const sent = [];
  let photoFails = false;
  const bot = async (m, b) => {
    sent.push([m, b]);
    if (m === 'sendPhoto' && photoFails) throw new Error('Bot API sendPhoto: Bad Request: wrong file identifier');
    return true;
  };
  const env = { SUPPORT: '@uwu_help' };
  const base = 'https://uwu.example';
  assert.equal(await botCommand(db, env, { chat: { id: 1 }, from: { id: 5 }, text: '/terms' }, bot, base), true);
  let [m, b] = sent.pop();
  assert.equal(m, 'sendPhoto');
  assert.equal(b.photo, 'https://uwu.example/visuals/bot/cmd-terms.jpg?v=2'); // 20.11.2026 картинку перерисовали — версия 2 (CMD_IMAGES)
  assert.equal(b.parse_mode, 'HTML');
  assert.ok(b.caption.startsWith('<b>Условия покупок в UWU</b>\n'), b.caption.slice(0, 40));
  assert.ok(b.caption.length <= 1024, 'подпись к фото — до 1024');
  assert.ok(b.caption.includes(TERMS_TEXT.split('\n').slice(2).join('\n')), 'весь текст условий на месте');

  await botCommand(db, env, { chat: { id: 1 }, from: { id: 5 }, text: '/paysupport' }, bot, base);
  [m, b] = sent.pop();
  assert.equal(b.photo, 'https://uwu.example/visuals/bot/cmd-paysupport.jpg?v=1');
  assert.equal(b.caption, '<b>Помощь с оплатой</b>\nНапиши @uwu_help — ответим. Укажи, когда и что покупал.\nТвой id в игре: <code>5</code>');

  await botCommand(db, env, { chat: { id: 1 }, from: { id: 5 }, text: '/support@uwu_cards_bot' }, bot, base);
  [m, b] = sent.pop();
  assert.equal(b.photo, 'https://uwu.example/visuals/bot/cmd-support.jpg?v=1');
  assert.match(b.caption, /^<b>Поддержка UWU<\/b>\nНапиши @uwu_help — ответим\./);

  // без адреса игры — текстом, с тем же оформлением
  await botCommand(db, env, { chat: { id: 1 }, from: { id: 5 }, text: '/support' }, bot);
  [m, b] = sent.pop();
  assert.equal(m, 'sendMessage');
  assert.equal(b.parse_mode, 'HTML');
  assert.match(b.text, /^<b>Поддержка UWU<\/b>/);

  // фото не ушло — тот же текст сообщением
  photoFails = true;
  await botCommand(db, env, { chat: { id: 1 }, from: { id: 5 }, text: '/terms' }, bot, base);
  assert.deepEqual(sent.slice(-2).map(([x]) => x), ['sendPhoto', 'sendMessage']);
  assert.ok(sent.at(-1)[1].text.startsWith('<b>Условия покупок в UWU</b>'));

  assert.equal(await botCommand(db, env, { chat: { id: 1 }, text: '/start' }, bot, base), false);
  assert.equal(await botCommand(db, env, { chat: { id: 1 }, text: '/supportive' }, bot, base), false);
  // без SUPPORT в .env — чат поддержки из config.js (SUPPORT_CHAT, с 21.11.2026 — @perekusnik)
  await botCommand(db, {}, { chat: { id: 1 }, from: { id: 5 }, text: '/support' }, bot);
  assert.equal(sent.at(-1)[1].text, '<b>Поддержка UWU</b>\nНапиши @perekusnik — ответим.\nТвой id в игре: <code>5</code>');
});

test('админка: у игрока видны его покупки за Stars', async () => {
  const { call, pay } = setup();
  await call(OWNER, 'me');
  await call(P, 'me');
  await pay(P, 'pass', 'ch-pass');
  const p = (await call(OWNER, 'admin/find', { q: String(P) })).data.list[0];
  assert.deepEqual(p.purchases.map((x) => [x.charge, x.label, x.stars, x.refunded]), [['ch-pass', 'Премиум-пропуск', 450, null]]);
});
