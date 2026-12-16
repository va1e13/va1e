// Подставной API ЮKassa и lava.top для проверки оплаты деньгами на своём стенде (20.11.2026, server/game/money.js):
// без ключей провайдеров, без денег и без публичного адреса. Отвечает так же, как их API (только нужное игре), а вместо
// страницы оплаты — своя страница «Оплатить / Отказ»; по нажатию шлёт стенду вебхук, как провайдер.
//
//   node tools/pay-emu.mjs [--port=8829] [--hook=http://127.0.0.1:8820] [--no-hook]
//
// Стенд запускать так (PowerShell; значения — подставные, настоящие ключи не нужны):
//   $env:PORT='8820'; $env:DB_PATH='<копия базы>'; $env:YOOKASSA_SHOP_ID='emu'; $env:YOOKASSA_SECRET_KEY='emu';
//   $env:YOOKASSA_API='http://127.0.0.1:8829/yk/v3'; $env:YOOKASSA_CHECK_IP='0'; $env:LAVA_API_KEY='emu';
//   $env:LAVA_OFFER_ID='00000000-0000-4000-8000-000000000000'; $env:LAVA_API='http://127.0.0.1:8829/lava';
//   $env:LAVA_WEBHOOK_KEY='emu-hook'; node tools/dev.js
// --no-hook — вебхуков нет (проверка опроса pay/status: игра сама спрашивает «провайдера»). Ключ вебхука lava.top —
// EMU_LAVA_KEY (по умолчанию emu-hook). Состояние — в памяти: перезапуск — всё заново.
// Проще — PAY_EMU=1 у стенда (tools/dev.js): он сам поднимает этот сервер (startPayEmu) и направляет оплату на него.
import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let PORT = 8829;
let HOOK = 'http://127.0.0.1:8820';
let NO_HOOK = false;
const LAVA_KEY = process.env.EMU_LAVA_KEY || 'emu-hook';
let SELF = `http://127.0.0.1:${PORT}`;

const yk = new Map(); // id → платёж ЮKassa
const ykIdem = new Map(); // Idempotence-Key → id
const ykRefunds = new Map();
const lava = new Map(); // id → контракт lava.top

const json = (res, status, obj) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); };
const read = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => { s += c; }); req.on('end', () => { try { ok(s ? JSON.parse(s) : {}); } catch { ok({}); } }); });
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function hook(path, body, headers = {}) {
  if (NO_HOOK) return;
  try {
    const r = await fetch(`${HOOK}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
    console.log(`вебхук ${path} → ${r.status}`);
  } catch (e) { console.log(`вебхук ${path} не дошёл: ${e.message}`); }
}

// страница «оплаты»: сумма, что покупается, две кнопки; 375 px — без прокрутки вбок
const page = (title, sum, what, base) => `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>body{margin:0;font:16px/1.4 system-ui,sans-serif;background:#16121f;color:#f4eefc;display:grid;place-items:center;min-height:100vh}
main{width:min(360px,calc(100% - 32px));padding:24px;border-radius:16px;background:#221b30;box-shadow:0 8px 32px #0006}h1{font-size:18px;margin:0 0 4px}
p{margin:0 0 16px;color:#cbbfe0;font-size:14px}b{font-size:28px;display:block;margin:8px 0 16px}form{display:flex;gap:12px}
button{flex:1;min-height:48px;border:0;border-radius:12px;font:600 16px system-ui;cursor:pointer}.ok{background:#ff2e88;color:#fff}.no{background:#3a3150;color:#f4eefc}</style></head>
<body><main><h1>${esc(title)}</h1><p>Подставная оплата для проверки (tools/pay-emu.mjs) — денег не списывает.</p><p>${esc(what)}</p><b>${esc(sum)}</b>
<form method="post"><button class="ok" formaction="${base}/ok">Оплатить</button><button class="no" formaction="${base}/fail">Отказ</button></form></main></body></html>`;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, SELF);
  const p = url.pathname;
  let m;
  // ---------- ЮKassa ----------
  if (p === '/yk/v3/payments' && req.method === 'POST') {
    if (!/^Basic /.test(req.headers.authorization || '')) return json(res, 401, { type: 'error', code: 'invalid_credentials' });
    const key = req.headers['idempotence-key'];
    if (key && ykIdem.has(key)) return json(res, 200, yk.get(ykIdem.get(key)));
    const b = await read(req);
    if (!b.amount?.value || b.amount.currency !== 'RUB') return json(res, 400, { type: 'error', code: 'invalid_request', description: 'amount' });
    if (b.receipt && !b.receipt.customer?.email) return json(res, 400, { type: 'error', code: 'invalid_request', description: 'receipt.customer' });
    const id = `${crypto.randomUUID().slice(0, 8)}-000f-5000-9000-${crypto.randomBytes(6).toString('hex')}`;
    const pay = { id, status: 'pending', paid: false, amount: b.amount, description: b.description, metadata: b.metadata || {}, test: true,
      created_at: new Date().toISOString(), receipt: b.receipt || null, return_url: b.confirmation?.return_url,
      confirmation: { type: 'redirect', confirmation_url: `${SELF}/pay/yk/${id}` } };
    yk.set(id, pay);
    if (key) ykIdem.set(key, id);
    console.log(`ЮKassa: платёж ${id} — ${b.amount.value} ₽, ${b.description}${b.receipt ? ' (с чеком)' : ''}`);
    return json(res, 200, pay);
  }
  if ((m = /^\/yk\/v3\/payments\/([\w-]+)$/.exec(p)) && req.method === 'GET') {
    const pay = yk.get(m[1]);
    return pay ? json(res, 200, pay) : json(res, 404, { type: 'error', code: 'not_found' });
  }
  if (p === '/yk/v3/refunds' && req.method === 'POST') {
    const b = await read(req);
    const pay = yk.get(b.payment_id);
    if (!pay || pay.status !== 'succeeded') return json(res, 400, { type: 'error', code: 'invalid_request', description: 'payment' });
    const id = `rf-${crypto.randomBytes(8).toString('hex')}`;
    const ref = { id, payment_id: pay.id, status: 'succeeded', amount: b.amount, receipt: b.receipt || null };
    ykRefunds.set(id, ref);
    console.log(`ЮKassa: возврат ${id} по ${pay.id}${b.receipt ? ' (с чеком)' : ''}`);
    return json(res, 200, ref);
  }
  if ((m = /^\/yk\/v3\/refunds\/([\w-]+)$/.exec(p)) && req.method === 'GET') {
    const ref = ykRefunds.get(m[1]);
    return ref ? json(res, 200, ref) : json(res, 404, { type: 'error', code: 'not_found' });
  }
  // возврат «в кабинете ЮKassa» (мимо игры): POST /yk/cabinet-refund/<payment> — шлёт стенду refund.succeeded
  if ((m = /^\/yk\/cabinet-refund\/([\w-]+)$/.exec(p)) && req.method === 'POST') {
    const pay = yk.get(m[1]);
    if (!pay) return json(res, 404, { error: 'нет платежа' });
    const id = `rf-${crypto.randomBytes(8).toString('hex')}`;
    ykRefunds.set(id, { id, payment_id: pay.id, status: 'succeeded', amount: pay.amount });
    await hook('/pay/yookassa', { type: 'notification', event: 'refund.succeeded', object: ykRefunds.get(id) });
    return json(res, 200, { ok: true, id });
  }
  if ((m = /^\/pay\/yk\/([\w-]+)$/.exec(p)) && req.method === 'GET') {
    const pay = yk.get(m[1]);
    if (!pay) return json(res, 404, { error: 'нет платежа' });
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(page('ЮKassa · тест', `${pay.amount.value} ₽`, pay.description || '', `/pay/yk/${pay.id}`));
  }
  if ((m = /^\/pay\/yk\/([\w-]+)\/(ok|fail)$/.exec(p)) && req.method === 'POST') {
    const pay = yk.get(m[1]);
    if (!pay) return json(res, 404, { error: 'нет платежа' });
    if (pay.status === 'pending') {
      if (m[2] === 'ok') Object.assign(pay, { status: 'succeeded', paid: true, captured_at: new Date().toISOString() });
      else Object.assign(pay, { status: 'canceled', cancellation_details: { party: 'payment_network', reason: 'card_expired' } });
      await hook('/pay/yookassa', { type: 'notification', event: m[2] === 'ok' ? 'payment.succeeded' : 'payment.canceled', object: pay });
    }
    res.writeHead(303, { location: pay.return_url || '/' });
    return res.end();
  }
  // ---------- lava.top ----------
  if (p === '/lava/api/v3/invoice' && req.method === 'POST') {
    if (!req.headers['x-api-key']) return json(res, 401, { error: 'Unauthorized' });
    const b = await read(req);
    if (!b.email || !b.offerId || !['USD', 'EUR', 'RUB'].includes(b.currency)) return json(res, 400, { error: 'bad request', details: {} });
    // как у настоящей (23.11.2026): рубли — SMART_GLOCAL (карта) или PAY2ME (СБП) и не меньше 50 ₽ (10 ₽ — отказ),
    // доллары и евро — UNLIMINT (карта, Apple Pay) или PAYPAL, от 5 до 10 000
    // почта author@… — отказ, как у настоящей на почту, с которой покупать нельзя (23.11.2026: «Incorrect email to purchase»)
    if (/^author@/i.test(b.email)) return json(res, 400, { error: 'Incorrect email to purchase', details: {} });
    const rubWay = ['SMART_GLOCAL', 'PAY2ME'].includes(b.paymentProvider);
    if (rubWay !== (b.currency === 'RUB')) return json(res, 400, { error: `Provider ${b.paymentProvider} does not support ${b.currency}`, details: {} });
    if (b.currency === 'RUB' && !(Number(b.amount) >= 50)) return json(res, 400, { error: 'The amount is too small to create an invoice. Creation is prohibited', details: {} });
    if (b.currency !== 'RUB' && !(Number(b.amount) >= 5 && Number(b.amount) <= 10000)) {
      return json(res, 400, { error: `Amount=${b.amount} not in allowed limits=(5, 10000) for ${b.currency}`, details: {} });
    }
    const id = crypto.randomUUID();
    const inv = { id, status: 'NEW', email: b.email, amount: Number(b.amount), currency: b.currency, provider: b.paymentProvider, method: b.paymentMethod || null,
      utm: b.clientUtm || {}, ok: b.successful_return_url, fail: b.failure_return_url };
    lava.set(id, inv);
    console.log(`lava.top: контракт ${id} — ${b.amount} ${b.currency}, ${b.paymentProvider}${b.paymentMethod ? `/${b.paymentMethod}` : ''}, ${b.email}`);
    return json(res, 201, { id, status: 'new', amountTotal: { currency: b.currency, amount: Number(b.amount) }, paymentUrl: `${SELF}/pay/lava/${id}` });
  }
  if ((m = /^\/lava\/api\/v2\/invoices\/([\w-]+)$/.exec(p)) && req.method === 'GET') {
    const inv = lava.get(m[1]);
    if (!inv) return json(res, 404, { error: 'not found' });
    return json(res, 200, { id: inv.id, type: 'INVOICE', status: inv.status, receipt: { amount: inv.amount, currency: inv.currency, fee: 0 },
      buyer: { email: inv.email }, clientUtm: inv.utm });
  }
  // возврат «в кабинете lava.top»: POST /lava/cabinet-refund/<контракт> — шлёт стенду refund.success (в нём нет номера контракта)
  if ((m = /^\/lava\/cabinet-refund\/([\w-]+)$/.exec(p)) && req.method === 'POST') {
    const inv = lava.get(m[1]);
    if (!inv) return json(res, 404, { error: 'нет контракта' });
    await hook('/pay/lava', { event_id: crypto.randomUUID(), event_type: 'refund.success', created_at: new Date().toISOString(),
      data: { refund_id: crypto.randomUUID(), refund_type: 'full', initiator: 'creator', amount: inv.amount, currency: inv.currency, customer_email: inv.email } },
    { 'x-api-key': LAVA_KEY });
    return json(res, 200, { ok: true });
  }
  if ((m = /^\/pay\/lava\/([\w-]+)$/.exec(p)) && req.method === 'GET') {
    const inv = lava.get(m[1]);
    if (!inv) return json(res, 404, { error: 'нет контракта' });
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    const way = inv.provider === 'PAYPAL' ? 'PayPal' : inv.method === 'APPLE_PAY' ? 'Apple Pay' : inv.method === 'SBP' ? 'СБП' : inv.currency === 'RUB' ? 'карта РФ' : 'карта';
    const sum = inv.currency === 'RUB' ? `${inv.amount} ₽` : `${inv.currency === 'EUR' ? '€' : '$'}${inv.amount.toFixed(2)}`;
    return res.end(page(`lava.top · ${way} · тест`, sum, inv.email, `/pay/lava/${inv.id}`));
  }
  if ((m = /^\/pay\/lava\/([\w-]+)\/(ok|fail)$/.exec(p)) && req.method === 'POST') {
    const inv = lava.get(m[1]);
    if (!inv) return json(res, 404, { error: 'нет контракта' });
    if (inv.status === 'NEW') {
      inv.status = m[2] === 'ok' ? 'COMPLETED' : 'FAILED';
      await hook('/pay/lava', { eventType: m[2] === 'ok' ? 'payment.success' : 'payment.failed', product: { id: 'emu', title: 'UWU' },
        buyer: { email: inv.email }, contractId: inv.id, amount: inv.amount, currency: inv.currency, timestamp: new Date().toISOString(),
        status: m[2] === 'ok' ? 'completed' : 'failed', errorMessage: m[2] === 'ok' ? '' : 'Payment window is opened but not completed', clientUtm: inv.utm },
      { 'x-api-key': LAVA_KEY });
    }
    res.writeHead(303, { location: (m[2] === 'ok' ? inv.ok : inv.fail) || '/' });
    return res.end();
  }
  json(res, 404, { error: 'нет такого адреса' });
});

// Запуск: из командной строки — с её параметрами; стенд с PAY_EMU=1 (tools/dev.js) зовёт startPayEmu сам
export function startPayEmu({ port = 8829, hook = 'http://127.0.0.1:8820', noHook = false } = {}) {
  PORT = port; HOOK = hook; NO_HOOK = noHook; SELF = `http://127.0.0.1:${PORT}`;
  server.listen(PORT, '127.0.0.1', () => console.log(`Подставные ЮKassa и lava.top: ${SELF} (вебхуки → ${NO_HOOK ? 'выключены' : HOOK})`));
  return server;
}
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=').slice(1).join('=') ?? d;
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  startPayEmu({ port: Number(arg('port', 8829)), hook: arg('hook', 'http://127.0.0.1:8820'), noHook: process.argv.includes('--no-hook') });
}
