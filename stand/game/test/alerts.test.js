// Оповещения владельцу в Telegram (server/alerts.js): кому (OWNER_ID и ALERT_TO), пауза по виду и «и ещё N таких»,
// новые виды сбоев у игроков (game/errors.js), ошибки сервера одним видом без чисел, отказ и сбой оплаты, возврат мимо админки.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, setMeta } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { initAlerts, alert, serverError, _resetAlerts } from '../server/alerts.js';
import { handlePaymentUpdate } from '../server/game/payments.js';

let sent = [];
function setup(env = { BOT_TOKEN: 'x', OWNER_ID: '5', ALERT_TO: '6, 7' }) {
  const db = openDb(':memory:');
  sent = [];
  initAlerts({ db, env, bot: async (m, b) => { sent.push([m, b]); return true; } });
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = (uid, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
  return { db, call };
}
const flush = () => new Promise((r) => setImmediate(r));
beforeEach(() => _resetAlerts());

test('оповещения: владельцу и ALERT_TO; один вид — не чаще паузы, потом «и ещё N таких»', async () => {
  const { db } = setup();
  assert.equal(alert('k', 'первое', { every: 60e3 }), true);
  await flush();
  assert.deepEqual(sent.map(([, b]) => b.chat_id).sort(), [5, 6, 7]);
  assert.equal(sent[0][0], 'sendMessage');
  assert.equal(sent[0][1].parse_mode, 'HTML');
  sent = [];
  assert.equal(alert('k', 'второе', { every: 60e3 }), false, 'пауза');
  assert.equal(alert('k', 'третье', { every: 60e3 }), false);
  assert.equal(alert('other', 'другой вид', { every: 60e3 }), true, 'другой вид — сразу');
  setMeta(db, 'alert:k', String(Date.now() - 61e3)); // пауза прошла
  assert.equal(alert('k', 'четвёртое', { every: 60e3 }), true);
  await flush();
  assert.match(sent.at(-1)[1].text, /четвёртое\n<i>и ещё 2 таких/);
});

test('оповещения: без токена бота или владельца — молчат', async () => {
  setup({ OWNER_ID: '5' });
  assert.equal(alert('k', 'x'), false);
  setup({ BOT_TOKEN: 'x' });
  assert.equal(alert('k', 'x'), false);
});

test('новый вид сбоя у игрока — сообщение; тот же вид у другого игрока — нет; вылет назван вылетом', async () => {
  const { call } = setup();
  await call(11, 'me'); await call(12, 'me');
  const err = { kind: 'error', msg: 'Cannot read properties of undefined', src: 'https://x/app.js?v=1:10:5', place: 'арена', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)' };
  await call(11, 'client/error', err);
  await flush();
  const toOwner = () => sent.filter(([, b]) => b.chat_id === 5);
  assert.equal(toOwner().length, 1);
  assert.match(toOwner()[0][1].text, /Новый сбой у игрока[\s\S]*Cannot read properties[\s\S]*где: арена[\s\S]*iPhone, iOS 18\.1[\s\S]*id 11/);
  sent = [];
  await call(12, 'client/error', { ...err, src: 'https://x/app.js?v=2:10:5' }); // та же ошибка после обновления
  await call(11, 'client/error', err); // и повтор
  await flush();
  assert.equal(sent.length, 0, 'вид уже известен');
});

test('вылет игры (неожиданная перезагрузка) — отдельный вид', async () => {
  const { db, call } = setup();
  await call(13, 'me');
  setMeta(db, 'alert:client', '0');
  await call(13, 'client/error', { kind: 'reload', msg: 'перезагрузка', place: 'бой' });
  await flush();
  assert.match(sent.at(-1)[1].text, /перезапустилась сама — похоже на вылет/);
});

test('ошибка сервера: числа в тексте не делают новый вид', async () => {
  setup();
  assert.equal(serverError(new Error('нет игрока 123'), '/api/me'), true);
  assert.equal(serverError(new Error('нет игрока 456'), '/api/me'), false, 'тот же вид — пауза');
  await flush();
  assert.match(sent[0][1].text, /Ошибка сервера<\/b> · \/api\/me\nнет игрока 123/);
});

test('оплата: отказ перед списанием, сбой выдачи после списания, возврат мимо админки', async () => {
  const { db, call } = setup();
  await call(21, 'me');
  const bot = async () => true;
  // стартовый набор уже куплен — отказ
  db.prepare("UPDATE users SET data = json_set(data, '$.purchases.starter', 1) WHERE id = 21").run();
  await handlePaymentUpdate(db, { pre_checkout_query: { id: 'q1', from: { id: 21 }, total_amount: 99, invoice_payload: JSON.stringify({ u: 21, p: 'starter' }) } }, bot);
  await flush();
  assert.match(sent.at(-1)[1].text, /Отказ при оплате<\/b>: Этот набор недоступен\n.*\(id 21\) · Стартовый набор · 99 ⭐/);
  // списали, а выдать нечего (такого набора нет) — сразу владельцу, с номером платежа
  await handlePaymentUpdate(db, { message: { chat: { id: 21 }, successful_payment: { invoice_payload: JSON.stringify({ u: 21, p: 'nope' }), telegram_payment_charge_id: 'ch-x', total_amount: 50 } } }, bot);
  await flush();
  assert.match(sent.at(-1)[1].text, /Звёзды списаны, а покупка не зачислилась[\s\S]*ch-x/);
  // покупка и возврат через Telegram мимо админки
  await handlePaymentUpdate(db, { message: { chat: { id: 21 }, successful_payment: { invoice_payload: JSON.stringify({ u: 21, p: 'p50' }), telegram_payment_charge_id: 'ch-ok' } } }, bot);
  await handlePaymentUpdate(db, { message: { chat: { id: 21 }, refunded_payment: { telegram_payment_charge_id: 'ch-ok' } } }, bot);
  await flush();
  assert.match(sent.at(-1)[1].text, /Telegram вернул звёзды мимо админки[\s\S]*id 21/);
});
