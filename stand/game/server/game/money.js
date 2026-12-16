// Оплата деньгами (20.11.2026, хозяин игры: «настрой и оформи оплату через сбп и ру карты через мой акк юкассы в хроме
// и также добавь пейпал и иностранные карты виза и мастеркард через лаватоп»). Рядом со звёздами Telegram (payments.js):
//  • ЮKassa — рубли: СБП и карты РФ (её страница оплаты показывает способы, включённые в магазине). Чек 54-ФЗ — «Чеки от
//    ЮKassa» (ИП, без НДС — ответ хозяина игры): в платёж и в возврат уходит чек с товаром и почтой покупателя;
//  • lava.top — доллары: карты Visa / Mastercard (провайдер UNLIMINT) и PayPal. В кабинете один товар с «Ценой по запросу
//    через API»: цену и валюту передаёт игра, а напрямую на lava.top его не купить (LAVA_OFFER_ID — его оффер).
//    23.11.2026 (хозяин игры: «Да, добавь» — СБП и карты РФ через lava.top, «и apple pay тоже добавь»): ещё рубли —
//    СБП (PAY2ME) и карта РФ (SMART_GLOCAL), пока ЮKassa не подключена (подключена — рубли идут через неё; LAVA_RUB=0 —
//    рублей через lava.top нет), и Apple Pay в долларах (тот же провайдер, что у карты). Способ — via заказа (LAVA_WAYS).
// Цены — rub / usd у наборов STARS_PACKS (config.js). Как идёт заказ (таблица pay_orders, db.js):
//  pay/create — проверки, как у счёта за звёзды (checkPack / checkGift; у разового набора и пропуска метка «идёт оплата»
//  на PAY.waitMinutes — holdPack), платёж у провайдера и ссылка на его страницу → игрок платит там (клиент открывает её
//  через Telegram.WebApp.openLink) → вебхук (/pay/yookassa, /pay/lava — index.js) или опрос игры (pay/status, не чаще
//  раза в PAY.checkSeconds) → платёж перечитывается у провайдера его API: вебхуку ЮKassa на слово не верим (подписи у
//  него нет — проверяются адрес отправителя и сам платёж), вебхук lava.top приходит с нашим ключом (X-Api-Key) → выдача
//  тем же путём, что за звёзды: grantPack / grantGift (один платёж — одна выдача: purchases.charge_id «yk:…» / «lava:…»).
// Деньги пришли, а набор выдать уже нельзя (стартовый куплен звёздами, пока шла оплата) — conflict: ЮKassa возвращает
// деньги сама (API), про lava.top — оповещение владельцу. Сумма не та — mismatch: ничего не выдаём, оповещение.
// Возврат: из админки — payments.js refundPurchase (ЮKassa — через API: refundMoney; lava.top — API возвратов нет, деньги
// возвращают в её кабинете); вернули в кабинете провайдера — его вебхук снимает выданное (revokeCharge).
// Проверить без провайдеров — tools/pay-emu.mjs (подставной API ЮKassa и lava.top со страницей «Оплатить / Отказ»).

import crypto from 'node:crypto';
import { STARS_PACKS, SUB, PAY, plural, LAVA_OFFER, LAVA_OFFERS } from '../config.js';
import { loadUser, saveUser, tx } from '../db.js';
import { GameError, fail } from './user.js';
import { checkPack, checkGift, giftBlock, premiumNow, grantPack, grantGift, holdPack, releaseHold, revokeCharge, giftNotice,
  paidNote, moneyText, PROVIDER_NAME, holdKind, hasPack } from './payments.js';
import { alert, escHtml } from '../alerts.js';
import { tr, botLang } from '../i18n.js';

const YK_API = 'https://api.yookassa.ru/v3';
const LAVA_API = 'https://gate.lava.top';
const PREFIX = { yookassa: 'yk', lava: 'lava' };
// способы lava.top (via заказа): валюта и провайдер с методом её API (/api/v3/invoice; card — провайдер карты в долларах,
// LAVA_CARD_PROVIDER). В рублях lava.top сейчас не принимает карты части банков (её справка: Сбербанк, Т-Банк, Росбанк,
// Альфа-Банк) — с ними платят по СБП (клиент говорит об этом под кнопками)
const LAVA_WAYS = {
  card: { currency: 'USD', provider: 'card', method: 'CARD' },
  applepay: { currency: 'USD', provider: 'card', method: 'APPLE_PAY' },
  paypal: { currency: 'USD', provider: 'PAYPAL', method: null },
  sbp: { currency: 'RUB', provider: 'PAY2ME', method: 'SBP' },
  rucard: { currency: 'RUB', provider: 'SMART_GLOCAL', method: 'CARD' },
};
const currencyOf = (method, via) => (method === 'lava' ? (LAVA_WAYS[via] || LAVA_WAYS.card).currency : 'RUB');
const MINUTE = 60e3;

// адреса, с которых ЮKassa шлёт уведомления (её документация, «Входящие уведомления»)
const YK_NETS = ['185.71.76.0/27', '185.71.77.0/27', '77.75.153.0/25', '77.75.156.11/32', '77.75.156.35/32', '77.75.154.128/25'];
const ip4 = (s) => s.split('.').reduce((a, x) => ((a << 8) >>> 0) + Number(x), 0) >>> 0;
export function yookassaIp(ip) {
  const a = String(ip || '').trim().replace(/^::ffff:/i, '');
  if (/^2a02:5180:/i.test(a)) return true; // 2a02:5180::/32
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(a)) return false;
  const n = ip4(a);
  return YK_NETS.some((c) => {
    const [base, bits] = c.split('/');
    const mask = Number(bits) === 32 ? 0xffffffff : (~((1 << (32 - Number(bits))) - 1)) >>> 0;
    return ((n & mask) >>> 0) === ((ip4(base) & mask) >>> 0);
  });
}

// почта для чека: одна строка, без пробелов, с доменом; хранится у игрока (u.payEmail) и в заказе
export function cleanEmail(v) {
  const s = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return s.length <= 254 && /^[^\s@<>()",;:]{1,64}@[a-z0-9а-яё.-]{1,190}\.[a-zа-яё]{2,24}$/i.test(s) ? s : null;
}
const sameKey = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const h = (s) => crypto.createHash('sha256').update(s).digest();
  return crypto.timingSafeEqual(h(a), h(b));
};
const toMinor = (v) => Math.round(Number(v) * 100);
const packOf = (id) => STARS_PACKS.find((p) => p.id === id) || null;
const priceOf = (p, currency) => (currency === 'USD' ? p.usd : p.rub);
const num = (n) => Number(n).toLocaleString('ru-RU');

// что куплено — для чека, описания платежа и товара lava.top (до 128 знаков)
export function packWhat(p) {
  if (p.sub) return `«Блеск» на ${SUB.days} дней`;
  if (p.pass) return 'Премиум-пропуск сезона';
  if (p.once) return 'Стартовый набор';
  if (p.deal) return p.name; // набор акции недели (20.11.2026)
  return `${num(p.iskry)} ${plural(p.iskry, 'искра', 'искры', 'искр')}`;
}

class ProviderError extends Error {}

// ---------- ЮKassa (API v3: платежи, возвраты; Basic-авторизация id магазина и секретным ключом) ----------
function yookassa(env, fetchFn) {
  const base = (env.YOOKASSA_API || YK_API).replace(/\/+$/, '');
  const auth = `Basic ${Buffer.from(`${env.YOOKASSA_SHOP_ID}:${env.YOOKASSA_SECRET_KEY}`).toString('base64')}`;
  const receipts = env.YOOKASSA_RECEIPTS !== '0'; // ИП: чек по 54-ФЗ на каждую оплату («Чеки от ЮKassa»)
  const vat = Number(env.YOOKASSA_VAT_CODE || 1); // 1 — без НДС
  const subject = env.YOOKASSA_PAYMENT_SUBJECT || 'service';
  async function call(method, pathName, body, idem) {
    let r;
    try {
      r = await fetchFn(`${base}${pathName}`, { method, signal: AbortSignal.timeout(15e3),
        headers: { authorization: auth, 'content-type': 'application/json', ...(idem ? { 'idempotence-key': idem } : {}) },
        body: body ? JSON.stringify(body) : undefined });
    } catch (e) { throw new ProviderError(`ЮKassa не ответила: ${e.message}`); }
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new ProviderError(`ЮKassa ${r.status}: ${j?.description || j?.code || 'ошибка'}`);
    return j;
  }
  const value = (minor) => (minor / 100).toFixed(2);
  const receipt = (o, p) => ({
    customer: { email: o.email },
    items: [{ description: `UWU: ${packWhat(p)}${o.gift_to ? ' (подарок)' : ''}`.slice(0, 128), quantity: '1.00',
      amount: { value: value(o.amount), currency: 'RUB' }, vat_code: vat, payment_mode: 'full_payment', payment_subject: subject }],
  });
  // статус платежа ЮKassa → наш: succeeded — оплачен, canceled — не прошёл, остальное — ждём
  const norm = (j) => ({
    state: j.status === 'succeeded' ? 'paid' : j.status === 'canceled' ? 'failed' : 'pending',
    amount: toMinor(j.amount?.value), currency: j.amount?.currency || null, test: !!j.test,
    reason: j.cancellation_details?.reason || null, order: j.metadata?.order || null,
  });
  return {
    id: 'yookassa', receipts,
    async create(o, p, { returnUrl }) {
      const j = await call('POST', '/payments', {
        amount: { value: value(o.amount), currency: 'RUB' }, capture: true,
        confirmation: { type: 'redirect', return_url: returnUrl },
        description: `UWU: ${packWhat(p)}${o.gift_to ? ' — подарок' : ''} · заказ ${o.id}`.slice(0, 128),
        metadata: { order: o.id, user: String(o.user_id), pack: p.id, ...(o.gift_to ? { gift_to: String(o.gift_to) } : {}) },
        ...(receipts && o.email ? { receipt: receipt(o, p) } : {}),
      }, o.id);
      const url = j?.confirmation?.confirmation_url;
      if (!j?.id || !url) throw new ProviderError('ЮKassa не дала ссылку на оплату');
      return { extId: String(j.id), url, test: !!j.test };
    },
    async get(extId) { return norm(await call('GET', `/payments/${encodeURIComponent(extId)}`)); },
    // возврат всей суммы; с чеком возврата, если чеки включены (почта — из заказа)
    async refund(extId, amount, o, p) {
      const j = await call('POST', '/refunds', { payment_id: extId, amount: { value: value(amount), currency: 'RUB' },
        ...(receipts && o?.email && p ? { receipt: receipt({ ...o, amount }, p) } : {}) }, `refund-${extId}`);
      if (j?.status === 'canceled') throw new ProviderError(`ЮKassa отклонила возврат: ${j.cancellation_details?.reason || 'без причины'}`);
      return { id: j?.id, status: j?.status };
    },
    async getRefund(id) {
      const j = await call('GET', `/refunds/${encodeURIComponent(id)}`);
      return { status: j?.status, paymentId: j?.payment_id ? String(j.payment_id) : null };
    },
  };
}

// ---------- lava.top (Public API: X-Api-Key; контракт на покупку — /api/v3/invoice, статус — /api/v2/invoices/{id}) ----------
function lavaTop(env, fetchFn) {
  const base = (env.LAVA_API || LAVA_API).replace(/\/+$/, '');
  const card = env.LAVA_CARD_PROVIDER || 'UNLIMINT';
  // тариф набора (в письме lava.top — его название): свои тарифы есть только у товара с общим тарифом LAVA_OFFER
  const offerOf = (id) => (env.LAVA_OFFER_ID === LAVA_OFFER && LAVA_OFFERS[id]) || env.LAVA_OFFER_ID;
  async function call(method, pathName, body) {
    let r;
    try {
      r = await fetchFn(`${base}${pathName}`, { method, signal: AbortSignal.timeout(15e3),
        headers: { 'x-api-key': env.LAVA_API_KEY, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined });
    } catch (e) { throw new ProviderError(`lava.top не ответила: ${e.message}`); }
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new ProviderError(`lava.top ${r.status}: ${j?.error || 'ошибка'}`);
    return j;
  }
  return {
    id: 'lava',
    async create(o, p, { returnUrl, lang }) {
      const back = (s) => `${returnUrl}${returnUrl.includes('?') ? '&' : '?'}s=${s}`;
      const way = LAVA_WAYS[o.via] || LAVA_WAYS.card;
      const j = await call('POST', '/api/v3/invoice', {
        email: o.email, offerId: offerOf(p.id), currency: way.currency, amount: o.amount / 100,
        paymentProvider: way.provider === 'card' ? card : way.provider, ...(way.method ? { paymentMethod: way.method } : {}),
        buyerLanguage: lang === 'en' ? 'EN' : 'RU',
        clientUtm: { utm_source: 'uwu', utm_medium: o.via || 'card', utm_campaign: p.id, utm_content: o.id },
        successful_return_url: back('ok'), failure_return_url: back('fail'), cancel_return_url: back('cancel'),
      });
      if (!j?.id || !j.paymentUrl) throw new ProviderError('lava.top не дала ссылку на оплату');
      return { extId: String(j.id), url: j.paymentUrl, test: false };
    },
    async get(extId) {
      const j = await call('GET', `/api/v2/invoices/${encodeURIComponent(extId)}`);
      const amount = j?.receipt?.amount !== undefined && j?.receipt?.amount !== null ? toMinor(j.receipt.amount) : null;
      return { state: j?.status === 'COMPLETED' ? 'paid' : j?.status === 'FAILED' ? 'failed' : 'pending',
        amount, currency: j?.receipt?.currency || null, test: false, reason: null, order: j?.clientUtm?.utm_content || null };
    },
  };
}

// Провайдеры из .env: ЮKassa — YOOKASSA_SHOP_ID и YOOKASSA_SECRET_KEY; lava.top — LAVA_API_KEY и LAVA_OFFER_ID (вебхук —
// ещё LAVA_WEBHOOK_KEY). Нет ключей — способа нет (клиент его не показывает).
export function providersFrom(env, fetchFn = globalThis.fetch) {
  return {
    yookassa: env.YOOKASSA_SHOP_ID && env.YOOKASSA_SECRET_KEY ? yookassa(env, fetchFn) : null,
    lava: env.LAVA_API_KEY && env.LAVA_OFFER_ID ? lavaTop(env, fetchFn) : null,
  };
}

// ---------- заказы ----------
const getOrder = (db, id) => (typeof id === 'string' && /^o[0-9a-z]{6,30}$/.test(id) ? db.prepare('SELECT * FROM pay_orders WHERE id = ?').get(id) || null : null);
const orderByExt = (db, provider, extId) => (extId ? db.prepare('SELECT * FROM pay_orders WHERE provider = ? AND ext_id = ?').get(provider, String(extId)) || null : null);
function setOrder(db, id, f) {
  const keys = Object.keys(f);
  db.prepare(`UPDATE pay_orders SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => f[k]), id);
}
const newId = (now) => `o${now.toString(36)}${crypto.randomBytes(5).toString('hex')}`;
const DONE = new Set(['paid', 'refunded', 'conflict', 'mismatch']);

// что видит игрок: ждём / оплачено / не прошло (+ причина) / деньги пришли, но набор уже есть / проверяем вручную
function orderView(o) {
  if (!o) return null;
  const status = o.status === 'paid' || o.status === 'refunded' ? o.status
    : o.status === 'conflict' ? 'conflict' : o.status === 'mismatch' ? 'review'
    : o.status === 'failed' || o.status === 'canceled' ? 'failed' : 'wait';
  return { order: o.id, status, pack: o.pack, provider: o.provider, via: o.via || null, amount: o.amount, currency: o.currency,
    url: status === 'wait' ? o.url : undefined, ...(o.gift_to ? { to: o.gift_to } : {}), reason: status === 'failed' ? o.error || null : undefined };
}

// makePay — оплата деньгами для api.js и index.js. fetchFn — запросы к провайдерам (тесты подставляют свой), bot — Bot API
// (сообщение после оплаты), notify — уведомления (получателю подарка)
export function makePay({ db, env, fetchFn = globalThis.fetch, bot = null, notify = null, providers = null }) {
  const P = providers || providersFrom(env, fetchFn);
  const on = (m) => !!P[m];
  // способы lava.top: рубли — только пока нет ЮKassa (у неё проходят карты всех банков) и если не выключены (LAVA_RUB=0)
  const lavaVia = () => Object.keys(LAVA_WAYS).filter((v) => LAVA_WAYS[v].currency !== 'RUB' || (!P.yookassa && env.LAVA_RUB !== '0'));

  // для ростера: какие способы есть; у ЮKassa — нужна ли почта (чеки), у lava.top почта нужна всегда; min — от скольких
  // долларов, minRub — от скольких рублей она принимает
  function methods() {
    return { yookassa: P.yookassa ? { email: P.yookassa.receipts } : false,
      lava: P.lava ? { email: true, via: lavaVia(), min: PAY.lavaMinUsd, minRub: PAY.lavaMinRub } : false };
  }
  // для me: своя почта для чека и заказ, который ещё ждёт оплату (игру закрыли и открыли — она снова ждёт его)
  function meView(u, now = Date.now()) {
    if (!on('yookassa') && !on('lava')) return null;
    const w = db.prepare("SELECT id FROM pay_orders WHERE user_id = ? AND status = 'pending' AND created_at > ? ORDER BY created_at DESC LIMIT 1")
      .get(u.id, now - PAY.waitMinutes * MINUTE);
    return { email: u.payEmail || null, wait: w?.id || null };
  }

  // адрес, куда провайдер вернёт игрока после оплаты: страница «Оплата прошла — вернись в Telegram» (public/pay-done.html)
  function returnUrl(o, origin) {
    const base = [env.APP_URL, origin].find((x) => /^https?:\/\/[^/?#\s]+\/?$/.test(String(x || '')));
    if (!base) throw new GameError('Оплата заработает, когда у игры будет адрес');
    const q = new URLSearchParams({ o: o.id, ...(env.BOT_USERNAME ? { b: env.BOT_USERNAME } : {}), ...(env.APP_SHORT_NAME ? { a: env.APP_SHORT_NAME } : {}), l: o.lang || 'ru' });
    return `${base.replace(/\/+$/, '')}/pay-done.html?${q}`;
  }

  // ---- новый заказ (pay/create): проверки и метка — в транзакции, платёж у провайдера — вне её ----
  async function create(userId, body, now = Date.now(), lang = 'ru', origin = '') {
    const method = body?.method;
    if (method !== 'yookassa' && method !== 'lava') fail('Нет такого способа оплаты');
    const prov = P[method] || fail('Этот способ оплаты пока не подключён');
    const via = method === 'lava' ? (Object.hasOwn(LAVA_WAYS, body.via) ? body.via : 'card') : null;
    if (via && !lavaVia().includes(via)) fail('Этот способ оплаты пока не подключён');
    const currency = currencyOf(method, via);
    const o = tx(db, () => {
      const u = loadUser(db, userId);
      const recent = db.prepare('SELECT count(*) AS n FROM pay_orders WHERE user_id = ? AND created_at > ?').get(userId, now - 10 * MINUTE).n;
      if (recent >= PAY.perTenMinutes) fail('Слишком много оплат подряд — подожди пару минут');
      // акция-конструктор (10.12.2026): body.parts — какие части оставлены; p — набор из них, цена — его (deal-parts.js)
      const gift = body.to !== undefined ? checkGift(db, u, body.pack, body.to, now, body.parts) : null;
      const p = gift ? gift.p : checkPack(u, body.pack, now, db, body.parts);
      const price = priceOf(p, currency);
      if (!(price > 0)) fail('Этот набор пока продаётся только за звёзды');
      if (method === 'lava' && currency === 'USD' && price < PAY.lavaMinUsd) fail('lava.top принимает оплату от $5 — этот набор оплати звёздами или картой РФ');
      if (method === 'lava' && currency === 'RUB' && price < PAY.lavaMinRub) fail('lava.top принимает оплату от 50 ₽ — этот набор оплати звёздами');
      const typed = body.email === undefined || body.email === null || body.email === '' ? null : cleanEmail(body.email);
      if (body.email && !typed) fail('Проверь почту — в ней ошибка');
      const email = typed || u.payEmail || null;
      const needEmail = method === 'lava' || P.yookassa?.receipts;
      if (needEmail && !email) fail('Укажи почту — пришлём на неё чек');
      const row = { id: newId(now), user_id: u.id, pack: p.id, gift_to: gift ? gift.to.id : null, provider: method, via,
        amount: toMinor(price), currency, email, lang: lang === 'en' ? 'en' : 'ru', status: 'new', created_at: now, parts: p.sel || null };
      // разовый набор (стартовый, набор акции) и пропуск: метка «идёт оплата» — у того, кому он достанется (holdPack), пока
      // заказ ждёт оплату
      if (holdKind(p)) holdPack(db, gift ? gift.to : u, p.id, row.id, now, PAY.waitMinutes * MINUTE);
      if (typed && typed !== u.payEmail) { const u2 = loadUser(db, u.id); u2.payEmail = typed; saveUser(db, u2); }
      db.prepare(`INSERT INTO pay_orders (id, user_id, pack, gift_to, provider, via, amount, currency, email, lang, status, created_at, parts)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(row.id, row.user_id, row.pack, row.gift_to, row.provider, row.via, row.amount,
        row.currency, row.email, row.lang, row.status, row.created_at, row.parts);
      return row;
    });
    const p = packOf(o.pack);
    let made;
    try {
      made = await prov.create(o, p, { returnUrl: returnUrl(o, origin), lang: o.lang });
    } catch (e) {
      // почту не приняла lava.top (23.11.2026, первая оплата на живом: «Incorrect email to purchase» — так она отвечает,
      // например, на почту самого автора; «Email is not valid» — на кривую): это не сбой — игрок укажет другую почту,
      // а эту не запоминаем (иначе следующая попытка ушла бы с ней же и снова упала)
      const badMail = method === 'lava' && e instanceof ProviderError && /email/i.test(e.message);
      tx(db, () => {
        setOrder(db, o.id, { status: 'failed', error: String(e.message).slice(0, 300) });
        if (holdKind(p)) releaseHold(db, o.gift_to || o.user_id, p.id, o.id);
        const u = badMail ? loadUser(db, o.user_id) : null;
        if (u && u.payEmail === o.email) { u.payEmail = null; saveUser(db, u); }
      });
      if (e instanceof GameError) throw e;
      if (badMail) { console.error('оплата: lava.top не приняла почту:', e.message); fail('lava.top не принимает эту почту — укажи другую'); }
      console.error('оплата: заказ не создан:', e.message);
      alert(`pay:create:${method}`, `💳 <b>${PROVIDER_NAME[method]}: оплата не началась</b>\n${escHtml(String(e.message).slice(0, 300))}\nигрок id ${o.user_id} · ${escHtml(packWhat(p))}`, { every: 10 * MINUTE });
      fail('Не получилось начать оплату — попробуй ещё раз чуть позже');
    }
    tx(db, () => setOrder(db, o.id, { ext_id: made.extId, url: made.url, status: 'pending', test: made.test ? 1 : 0 }));
    return { ...orderView(getOrder(db, o.id)), url: made.url };
  }

  // ---- выдача по ответу провайдера: один платёж — одна выдача; вызывать с remote = нормализованный платёж ----
  // возвращает { order, got?, fresh, conflict? } — fresh: выдали только что (сообщение боту, уведомление получателю)
  function settle(orderId, remote, now) {
    return tx(db, () => {
      const o = getOrder(db, orderId);
      if (!o || DONE.has(o.status)) return { order: o, fresh: false };
      if (remote.state === 'pending') { setOrder(db, o.id, { checked_at: now }); return { order: getOrder(db, o.id), fresh: false }; }
      if (remote.state === 'failed') {
        if (o.status !== 'failed') {
          setOrder(db, o.id, { status: 'failed', error: remote.reason || null, checked_at: now });
          const p = packOf(o.pack);
          if (holdKind(p)) releaseHold(db, o.gift_to || o.user_id, o.pack, o.id);
        }
        return { order: getOrder(db, o.id), fresh: false };
      }
      // оплачено: сумма и валюта — те, что в заказе (у lava.top сумма в ответе бывает не всегда — тогда по валюте)
      const short = remote.amount !== null && remote.amount !== undefined && !Number.isNaN(remote.amount) && remote.amount < o.amount;
      if ((remote.currency && remote.currency !== o.currency) || short) {
        setOrder(db, o.id, { status: 'mismatch', error: `пришло ${moneyText(remote.amount, remote.currency || o.currency)}, ждали ${moneyText(o.amount, o.currency)}`, checked_at: now });
        return { order: getOrder(db, o.id), fresh: false, mismatch: true };
      }
      const p = packOf(o.pack);
      const u = loadUser(db, o.user_id);
      // набор ещё можно выдать? (пока шла оплата, его могли купить звёздами или получить подарком)
      const to = o.gift_to ? loadUser(db, o.gift_to) : null;
      const why = o.gift_to ? giftBlock(db, u.id, to, p, now)
        : p.once && u.purchases.starter ? 'стартовый набор у игрока уже есть'
        : p.deal && hasPack(u, p) ? 'набор акции у игрока уже есть'
        : p.pass && premiumNow(u, now) ? 'премиум-пропуск этого сезона у игрока уже есть' : null;
      if (why) {
        setOrder(db, o.id, { status: 'conflict', error: why, checked_at: now, paid_at: now });
        return { order: getOrder(db, o.id), fresh: false, conflict: why };
      }
      const charge = `${PREFIX[o.provider]}:${o.ext_id}`;
      const money = { provider: o.provider, amount: o.amount, currency: o.currency, test: !!remote.test || !!o.test };
      const got = o.gift_to ? grantGift(db, o.user_id, o.pack, o.gift_to, charge, now, money, o.parts)
        : grantPack(db, o.user_id, o.pack, charge, now, null, false, money, o.parts);
      setOrder(db, o.id, { status: 'paid', paid_at: now, checked_at: now, test: money.test ? 1 : 0 });
      return { order: getOrder(db, o.id), got, fresh: !got.duplicate };
    });
  }

  // после выдачи (вне транзакции): сообщение покупателю, уведомление получателю подарка; конфликт — вернуть деньги или
  // сказать владельцу; сумма не та — владельцу
  async function after(r, now) {
    const o = r.order;
    if (!o) return;
    if (r.fresh && r.got) {
      if (bot) {
        const lang = botLang(loadUser(db, o.user_id), o.lang);
        bot('sendMessage', { chat_id: o.user_id, text: tr(paidNote(o.pack, r.got, true, lang), lang) }).catch(() => {});
      }
      if (r.got.gift) giftNotice(notify, r.got, now);
    }
    if (r.conflict) {
      let refunded = false;
      if (o.provider === 'yookassa' && P.yookassa) {
        try { await P.yookassa.refund(o.ext_id, o.amount, o, packOf(o.pack)); refunded = true; } catch (e) { console.error('оплата: возврат при конфликте:', e.message); }
      }
      if (refunded) tx(db, () => setOrder(db, o.id, { status: 'refunded' }));
      alert(`pay:conflict:${o.id}`, `🛑 <b>Деньги пришли, а набор выдать нельзя</b>: ${escHtml(r.conflict)}\n${PROVIDER_NAME[o.provider]} · заказ <code>${o.id}</code> · игрок id ${o.user_id}${o.gift_to ? ` · подарок игроку id ${o.gift_to}` : ''} · ${escHtml(packWhat(packOf(o.pack)))} · ${moneyText(o.amount, o.currency)}\n`
        + (refunded ? 'ЮKassa уже вернула деньги.' : o.provider === 'lava' ? 'Верни деньги в кабинете lava.top: «Продажи» → эта покупка.' : 'Верни деньги в кабинете ЮKassa.'), { every: 0 });
    }
    if (r.mismatch) {
      alert(`pay:mismatch:${o.id}`, `🛑 <b>Оплата пришла с другой суммой</b> — ничего не выдано\n${PROVIDER_NAME[o.provider]} · заказ <code>${o.id}</code> · игрок id ${o.user_id} · ${escHtml(o.error || '')}\nПроверь платёж в кабинете: выдай вручную или верни деньги.`, { every: 0 });
    }
  }

  // ---- опрос игры (pay/status): спросить провайдера не чаще раза в PAY.checkSeconds ----
  async function status(userId, orderId, now = Date.now()) {
    const o = getOrder(db, orderId);
    if (!o || o.user_id !== userId) fail('Оплата не найдена');
    if ((o.status === 'pending' || o.status === 'canceled') && o.ext_id && P[o.provider] && now - (o.checked_at || 0) >= PAY.checkSeconds * 1000 - 300) {
      tx(db, () => setOrder(db, o.id, { checked_at: now }));
      let remote = null;
      try { remote = await P[o.provider].get(o.ext_id); } catch (e) { console.error('оплата: статус не получен:', e.message); }
      if (remote) await after(settle(o.id, remote, now), now);
    }
    return orderView(getOrder(db, o.id));
  }

  // игрок закрыл ожидание («Отмена»): заказ больше не ждём и снимаем метку «идёт оплата». Если он всё же оплатит —
  // вебхук и опрос выдадут покупку как обычно (canceled — не окончательное состояние)
  function cancel(userId, orderId) {
    return tx(db, () => {
      const o = getOrder(db, orderId);
      if (!o || o.user_id !== userId) fail('Оплата не найдена');
      if (o.status === 'pending' || o.status === 'new') {
        setOrder(db, o.id, { status: 'canceled' });
        const p = packOf(o.pack);
        if (holdKind(p)) releaseHold(db, o.gift_to || o.user_id, o.pack, o.id);
      }
      return orderView(getOrder(db, o.id));
    });
  }

  // ---- вебхуки (index.js: POST /pay/yookassa, /pay/lava). Ответ { status } — 200: принято (провайдер больше не шлёт) ----
  async function hook(provider, { body, ip, headers = {} }, now = Date.now()) {
    if (provider === 'yookassa') return hookYookassa(body, ip, now);
    if (provider === 'lava') return hookLava(body, headers, now);
    return { status: 404 };
  }

  async function hookYookassa(body, ip, now) {
    if (!P.yookassa) return { status: 404 };
    // не с адреса ЮKassa — не она (YOOKASSA_CHECK_IP=0 — только для стенда с подставным API, tools/pay-emu.mjs)
    if (env.YOOKASSA_CHECK_IP !== '0' && !yookassaIp(ip)) return { status: 403 };
    const ev = typeof body?.event === 'string' ? body.event : '';
    const id = typeof body?.object?.id === 'string' && /^[\w-]{8,64}$/.test(body.object.id) ? body.object.id : null;
    if (!id) return { status: 400 };
    try {
      if (ev === 'refund.succeeded') {
        // деньги вернули в кабинете ЮKassa (или это отголосок возврата из админки): возврат перечитываем у неё же
        const ref = await P.yookassa.getRefund(id);
        if (ref.status === 'succeeded' && ref.paymentId) refunded(`yk:${ref.paymentId}`, 'yookassa', now);
        return { status: 200 };
      }
      if (!ev.startsWith('payment.')) return { status: 200 };
      const o = orderByExt(db, 'yookassa', id);
      if (!o) { unknownPayment('yookassa', id, null); return { status: 200 }; }
      const remote = await P.yookassa.get(id); // платёж — у самой ЮKassa: тело уведомления только подсказывает, какой
      await after(settle(o.id, remote, now), now);
      return { status: 200 };
    } catch (e) {
      console.error('вебхук ЮKassa:', e.message);
      return { status: 500 }; // ЮKassa повторит уведомление
    }
  }

  async function hookLava(body, headers, now) {
    if (!P.lava || !env.LAVA_WEBHOOK_KEY) return { status: 404 };
    // ключ вебхука задаётся в кабинете lava.top («API key вашего сервиса») и приходит заголовком X-Api-Key
    if (!sameKey(String(headers['x-api-key'] || ''), env.LAVA_WEBHOOK_KEY)) return { status: 401 };
    const type = String(body?.eventType || body?.event_type || '');
    try {
      if (type === 'payment.success' || type === 'payment.failed') {
        const cid = typeof body.contractId === 'string' ? body.contractId : null;
        const o = orderByExt(db, 'lava', cid) || (getOrder(db, body.clientUtm?.utm_content)?.provider === 'lava' ? getOrder(db, body.clientUtm.utm_content) : null);
        if (!o) { unknownPayment('lava', cid, body); return { status: 200 }; }
        // контракт перечитываем у lava.top; не ответила — верим вебхуку: он пришёл с нашим ключом
        let remote = null;
        try { remote = await P.lava.get(o.ext_id); } catch (e) { console.error('lava.top: контракт не прочитан:', e.message); }
        const fromHook = { state: type === 'payment.success' && body.status !== 'failed' ? 'paid' : 'failed',
          amount: typeof body.amount === 'number' ? toMinor(body.amount) : null, currency: body.currency || null, test: false,
          reason: typeof body.errorMessage === 'string' && body.errorMessage ? body.errorMessage.slice(0, 200) : null };
        if (!remote || remote.state === 'pending') remote = { ...fromHook, ...(remote?.amount ? { amount: remote.amount, currency: remote.currency } : {}) };
        else if (remote.state === 'failed' && fromHook.state === 'paid') {
          alert(`pay:lava:odd:${o.id}`, `⚠️ <b>lava.top: вебхук «оплачено», а контракт — нет</b>\nзаказ <code>${o.id}</code> · контракт <code>${escHtml(String(o.ext_id))}</code> · игрок id ${o.user_id} — ничего не выдано, проверь в кабинете`, { every: 0 });
          return { status: 200 };
        }
        await after(settle(o.id, remote, now), now);
        return { status: 200 };
      }
      if (type === 'refund.success') { lavaRefund(body?.data || {}, now); return { status: 200 }; }
      if (type === 'chargeback.initiated') {
        const d = body?.data || {};
        alert(`pay:lava:cb:${String(d.chargeback_id || now)}`, `⚠️ <b>lava.top: чарджбэк</b> — покупатель оспаривает оплату\n${escHtml(String(d.customer_email || ''))} · ${escHtml(String(d.amount ?? '?'))} ${escHtml(String(d.currency || ''))} · ${escHtml(String(d.reason_description || d.reason_category || ''))}`, { every: 0 });
      }
      return { status: 200 };
    } catch (e) {
      console.error('вебхук lava.top:', e.message);
      return { status: 500 }; // lava.top повторит
    }
  }

  // деньги вернули в кабинете провайдера — снять выданное (если ещё не сняли) и сказать владельцу
  function refunded(chargeId, by, now) {
    const r = tx(db, () => {
      const res = revokeCharge(db, chargeId, now, by);
      if (res) db.prepare("UPDATE pay_orders SET status = 'refunded' WHERE provider = ? AND ext_id = ?").run(by, chargeId.slice(chargeId.indexOf(':') + 1));
      return res;
    });
    if (r) alert(`pay:refund:${chargeId}`, `↩️ <b>${PROVIDER_NAME[by]} вернула деньги</b> — выданное снято\nигрок id ${r.to} · ${escHtml(r.text)}`, { every: 0 });
    return r;
  }

  // возврат lava.top: в его вебхуке нет номера контракта — ищем свой заказ по номеру (если он там есть), иначе по почте,
  // сумме и валюте среди оплаченных и не возвращённых; нашёлся не один — пусть решит владелец
  function lavaRefund(d, now) {
    const ids = [d.contract_id, d.contractId, d.invoice_id, d.invoiceId, d.parent_contract_id].filter((x) => typeof x === 'string');
    let o = ids.map((x) => orderByExt(db, 'lava', x)).find(Boolean) || null;
    if (!o) {
      const email = cleanEmail(d.customer_email);
      const amount = typeof d.amount === 'number' ? toMinor(d.amount) : null;
      // валюта — если lava.top её прислала (с 23.11.2026 через неё идут и рубли, и доллары)
      const cur = typeof d.currency === 'string' && d.currency ? d.currency : null;
      const list = email && amount ? db.prepare(`SELECT * FROM pay_orders WHERE provider = 'lava' AND status = 'paid' AND email = ? AND amount = ?${cur ? ' AND currency = ?' : ''}
        ORDER BY paid_at DESC`).all(email, amount, ...(cur ? [cur] : [])) : [];
      if (list.length === 1) [o] = list;
      else {
        alert(`pay:lava:refund:${String(d.refund_id || now)}`, `↩️ <b>lava.top вернула деньги</b>, а заказ не найден однозначно (${list.length})\n${escHtml(String(d.customer_email || ''))} · ${escHtml(String(d.amount ?? '?'))} ${escHtml(String(d.currency || ''))}\nСними выданное вручную: админка → игрок → «Покупки» → «Вернуть».`, { every: 0 });
        return null;
      }
    }
    return refunded(`lava:${o.ext_id}`, 'lava', now);
  }

  // оплата, которой нет в заказах игры (купили мимо игры или чужой магазин) — владельцу, раз в 10 минут
  function unknownPayment(provider, id, body) {
    alert(`pay:unknown:${provider}`, `⚠️ <b>${PROVIDER_NAME[provider]}: оплата без заказа в игре</b>\nплатёж <code>${escHtml(String(id || '?'))}</code>${body?.buyer?.email ? ` · ${escHtml(String(body.buyer.email))}` : ''} — проверь в кабинете`, { every: 10 * MINUTE });
  }

  // возврат из админки (payments.js refundPurchase): ЮKassa — через её API, с чеком возврата
  async function refundMoney(row) {
    if (row.provider !== 'yookassa' || !P.yookassa) throw new ProviderError('этот провайдер не возвращает деньги через API');
    const extId = String(row.charge_id).slice(3);
    const o = orderByExt(db, 'yookassa', extId);
    return P.yookassa.refund(extId, row.amount, o, packOf(row.pack));
  }

  return { methods, meView, create, status, cancel, hook, refundMoney, on, providers: P };
}

// IP отправителя: за туннелем Cloudflare (запрос пришёл с этого же компьютера) — cf-connecting-ip, иначе — адрес соединения
export function clientIp(req) {
  const addr = String(req.socket?.remoteAddress || '').replace(/^::ffff:/i, '');
  const local = !addr || addr === '127.0.0.1' || addr === '::1';
  return local && req.headers?.['cf-connecting-ip'] ? String(req.headers['cf-connecting-ip']) : addr;
}

// сколько пришло деньгами за промежуток (для сводки владельцу): копейки и центы за вычетом возвратов, без тестовых
export function moneyIncome(db, from, to = Date.now() + 1) {
  const r = db.prepare(`SELECT currency, coalesce(sum(CASE WHEN kind = 'payment' THEN amount END), 0) + coalesce(sum(CASE WHEN kind = 'refund' THEN amount END), 0) AS net
    FROM transactions WHERE currency IS NOT NULL AND date >= ? AND date < ? GROUP BY currency`).all(from, to);
  return Object.fromEntries(r.map((x) => [x.currency, x.net]));
}
