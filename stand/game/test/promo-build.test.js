// Акция-конструктор «Собери свою акцию» (10.12.2026, server/config.js STARS_PACKS — набор с parts; game/deal-parts.js). Хозяин
// игры прислал ролик-макет: «давай сделаем новую акцию такого формата только оформи красиво погень в нано банане про на
// анлимитед» — четыре награды со своими ценами, игрок убирает ненужные, цена — сумма оставленных, но не меньше min.
// Здесь: вся акция — сумма частей, цена деньгами — по курсу, честные ×5; выбор частей принимается только из своих id; магазин
// отдаёт части и цены всех вариантов; покупка выдаёт только оставленное и записывает выбор; цена счёта Telegram сверяется с
// ценой выбора; одна покупка на игрока; возврат снимает только купленное; подарок — письмо с оставленными частями; заказ за
// деньги — на сумму выбора. Часы — подменные (Date.now): тест не зависит от того, когда его запускают.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { handlePaymentUpdate, packValue, dealText } from '../server/game/payments.js';
import { partsPack, partIds, partsPrices, partsText } from '../server/game/deal-parts.js';
import { STARS_PACKS, moneyOf, RARITY, GACHA, SHOP } from '../server/config.js';
import { tr } from '../server/i18n.js';

const OWNER = 9801, A = 9802, B = 9803, C = 9804;
const DEAL = STARS_PACKS.find((p) => p.id === 'build');
const HOUR = 3600e3;
const best = Math.max(...STARS_PACKS.filter((p) => p.iskry && !p.once && !p.sub && !p.pass && !p.deal).map((p) => p.iskry / p.stars));

const realNow = Date.now;
function clock(t) { Date.now = () => t; }
function restore() { Date.now = realNow; }

// подставная ЮKassa: только то, что нужно заказу и его оплате (как в test/money.test.js)
function fakeYk() {
  const yk = new Map();
  let n = 0;
  const res = (status, obj) => ({ ok: status >= 200 && status < 300, status, json: async () => obj });
  async function fetchFn(url, opts = {}) {
    const u = new URL(url), body = opts.body ? JSON.parse(opts.body) : null;
    let m;
    if (u.pathname === '/v3/payments' && opts.method === 'POST') {
      const id = `2f00${String(++n).padStart(4, '0')}-000f-5000-9000-00000000000${n % 10}`;
      yk.set(id, { id, status: 'pending', amount: body.amount, metadata: body.metadata, test: true,
        confirmation: { type: 'redirect', confirmation_url: `https://yoomoney.test/checkout/${id}` } });
      return res(200, yk.get(id));
    }
    if ((m = /^\/v3\/payments\/(.+)$/.exec(u.pathname))) return yk.has(m[1]) ? res(200, yk.get(m[1])) : res(404, { code: 'not_found' });
    return res(404, {});
  }
  return { fetchFn, yk };
}
const ENV = { DEV: '1', OWNER_ID: String(OWNER), APP_URL: 'https://game.test', BOT_USERNAME: 'uwu_test_bot',
  YOOKASSA_SHOP_ID: 'shop', YOOKASSA_SECRET_KEY: 'secret', YOOKASSA_API: 'https://yk.test/v3' };

function setup() {
  const db = openDb(':memory:');
  const calls = [];
  const bot = async (method, body) => { calls.push({ method, body }); return true; };
  const fake = fakeYk();
  const api = makeApi({ db, env: ENV, bot, payFetch: fake.fetchFn });
  const call = async (uid, name, body = {}, lang = null) => {
    try {
      return await api.handle(name, { headers: { 'x-dev-user': String(uid), ...(lang ? { 'x-lang': lang } : {}) } }, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  // счёт Telegram: s — выбор частей (как его кладёт stars/invoice), amount — сумма в счёте
  const payload = (uid, s, to) => JSON.stringify({ u: uid, p: DEAL.id, ...(to ? { g: to } : {}), ...(s ? { s } : {}) });
  const pre = async (uid, amount, s, id = 'q1', to = null) => {
    await handlePaymentUpdate(db, { pre_checkout_query: { id, from: { id: uid }, total_amount: amount, invoice_payload: payload(uid, s, to) } }, bot, Date.now());
    return calls.filter((c) => c.method === 'answerPreCheckoutQuery').pop().body;
  };
  const pay = (uid, charge, amount, s, to = null) => handlePaymentUpdate(db, { message: { chat: { id: uid }, from: { id: uid },
    successful_payment: { invoice_payload: payload(uid, s, to), telegram_payment_charge_id: charge, total_amount: amount } } }, bot, Date.now());
  const lastMsg = () => calls.filter((c) => c.method === 'sendMessage').pop()?.body.text;
  return { db, api, call, calls, edit, pre, pay, lastMsg, fake };
}
const row = (db, uid) => db.prepare('SELECT * FROM purchases WHERE user_id = ? ORDER BY created_at DESC').get(uid);

test('конструктор: вся акция — сумма частей, цены деньгами — по курсу, выгода ×5 у всей акции и у каждой части', () => {
  assert.ok(DEAL, 'набор акции есть');
  const sum = (k) => DEAL.parts.reduce((s, x) => s + (x[k] || 0), 0);
  assert.deepEqual({ stars: sum('stars'), iskry: sum('iskry'), tickets: sum('ticketsVerse'), essence: sum('essence') },
    { stars: DEAL.stars, iskry: DEAL.iskry, tickets: DEAL.ticketsVerse, essence: DEAL.essence }, 'числа набора — сумма частей');
  assert.deepEqual({ stars: DEAL.stars, iskry: DEAL.iskry, tickets: DEAL.ticketsVerse, essence: DEAL.essence, picks: DEAL.picks, min: DEAL.min },
    { stars: 2990, iskry: 100000, tickets: 250, essence: 300, picks: 2, min: 500 });
  assert.deepEqual(DEAL.parts.map((x) => [x.id, x.stars]), [['m', 990], ['i', 1030], ['t', 510], ['e', 460]]);
  const withPick = DEAL.parts.filter((x) => x.pick);
  assert.equal(withPick.length, 1, 'тянки на выбор — в одной части');
  assert.deepEqual([withPick[0].pick, withPick[0].picks], [DEAL.pick, DEAL.picks]);
  assert.ok(DEAL.parts.length <= 6 && new Set(DEAL.parts.map((x) => x.id)).size === DEAL.parts.length, 'частей немного, id разные');
  assert.ok(DEAL.parts.every((x) => /^[a-z]+$/.test(x.id)), 'id части — латиница: в счёте они идут через точку');
  // цена деньгами — по курсу хозяина игры; та же формула даёт цены прежних акций недели
  assert.deepEqual(moneyOf(DEAL.stars), { rub: DEAL.rub, usd: DEAL.usd });
  for (const id of ['snow', 'goth', 'teyvat']) { const p = STARS_PACKS.find((x) => x.id === id); assert.deepEqual(moneyOf(p.stars), { rub: p.rub, usd: p.usd }, id); }
  assert.deepEqual(moneyOf(DEAL.min), { rub: 909, usd: 11.09 });
  // выгода: тянка — по цене Лавки, крутка — по цене крутки, эссенция — по цене недельной в Лавке
  const value = 2 * RARITY.mythic.unlock * RARITY.mythic.buy + 100000 + 250 * GACHA.cost1 + 300 * (SHOP.weeklyEssence.price / SHOP.weeklyEssence.n);
  assert.equal(packValue(DEAL), value);
  assert.equal(value, 291000);
  const x = value / DEAL.stars / best;
  assert.ok(x >= 5 && x < 5.2, `вся акция — ×${x.toFixed(2)}`);
  for (const part of DEAL.parts) {
    const e = partsPack(DEAL, [part.id]), px = packValue(e) / part.stars / best;
    assert.ok(px >= 5 && px < 5.2, `часть ${part.id} по своей цене — ×${px.toFixed(2)}`);
  }
  // наименьшая цена: одна эссенция стоит 460, продаётся за 500 — и всё равно выгоднее наборов больше чем вчетверо
  const e = partsPack(DEAL, ['e']);
  assert.equal(e.stars, 500);
  assert.ok(packValue(e) / e.stars / best > 4.5);
  assert.equal(DEAL.deal.to - DEAL.deal.from, 7 * 24 * HOUR, 'неделя');
  assert.equal(DEAL.deal.from, STARS_PACKS.find((p) => p.id === 'teyvat').deal.to, 'начинается, когда кончаются «Дары Тейвата»');
});

test('конструктор: набор из оставленных частей — цена, награды и выбор; чужой выбор — отказ', () => {
  const all = partsPack(DEAL);
  assert.deepEqual({ stars: all.stars, rub: all.rub, usd: all.usd, iskry: all.iskry, tickets: all.ticketsVerse, essence: all.essence, picks: all.picks, sel: all.sel, whole: all.whole },
    { stars: DEAL.stars, rub: DEAL.rub, usd: DEAL.usd, iskry: DEAL.iskry, tickets: DEAL.ticketsVerse, essence: DEAL.essence, picks: DEAL.picks, sel: 'm.i.t.e', whole: true });
  for (const empty of [undefined, null, '']) assert.equal(partsPack(DEAL, empty).sel, 'm.i.t.e', 'без выбора — вся акция');
  const me = partsPack(DEAL, ['e', 'm']); // порядок — как в наборе, а не как прислали
  assert.deepEqual({ sel: me.sel, stars: me.stars, iskry: me.iskry, tickets: me.ticketsVerse, essence: me.essence, picks: me.picks, whole: me.whole, id: me.id, name: me.name },
    { sel: 'm.e', stars: 1450, iskry: 0, tickets: 0, essence: 300, picks: 2, whole: false, id: 'build', name: DEAL.name });
  assert.deepEqual(moneyOf(1450), { rub: me.rub, usd: me.usd });
  const it = partsPack(DEAL, 'i.t');
  assert.deepEqual({ sel: it.sel, stars: it.stars, pick: it.pick, picks: it.picks }, { sel: 'i.t', stars: 1540, pick: undefined, picks: undefined }, 'без части с тянками — тянок нет');
  assert.deepEqual(partIds(DEAL, 't.m'), ['m', 't']);
  for (const bad of [[], ['x'], ['m', 'm'], 'm..i', 'm,i', 5, {}, true, ['m', 1], ['m', 'i', 't', 'e', 'm'], '.']) {
    assert.throws(() => partsPack(DEAL, bad), /Выбери, что оставить в акции/, JSON.stringify(bad));
  }
  // у набора без частей выбор не смотрится
  const p50 = STARS_PACKS.find((p) => p.id === 'p50');
  assert.equal(partsPack(p50, ['m']), p50);
  // цены всех вариантов выбора — как у набора из них
  const prices = partsPrices(DEAL);
  assert.equal(Object.keys(prices).length, 2 ** DEAL.parts.length - 1);
  for (const [sel, [stars, rub, usd]] of Object.entries(prices)) {
    const e = partsPack(DEAL, sel);
    assert.deepEqual([e.sel, e.stars, e.rub, e.usd], [sel, stars, rub, usd]);
    assert.ok(stars >= DEAL.min && stars <= DEAL.stars);
    assert.ok(rub % 10 === 9 && Math.round(usd * 100) % 10 === 9, `${sel}: цены деньгами — до …9`);
  }
  // тексты: список оставленного на двух языках
  assert.equal(partsText(all), '2 Mythic на выбор, 100 000 искр, 250 круток баннера и 300 эссенции');
  assert.equal(partsText(all, 'en'), '2 Mythic waifus of your choice, 100,000 sparks, 250 banner pulls and 300 essence');
  assert.equal(partsText(it), '100 000 искр и 250 круток баннера');
  assert.equal(partsText(partsPack(DEAL, 'e'), 'en'), '300 essence');
  assert.equal(dealText(me), '2 Mythic на выбор и 300 эссенции');
});

test('конструктор в магазине: части с ценами и выгодой, цены всех вариантов, наименьшая цена; только в свою неделю', async () => {
  try {
    const { call } = setup();
    clock(DEAL.deal.from - HOUR);
    await call(A, 'me');
    assert.ok(!(await call(A, 'shop')).data.packs.some((p) => p.id === DEAL.id), 'до начала — нет');
    clock(DEAL.deal.from + HOUR);
    const shop = (await call(A, 'shop')).data;
    const card = shop.packs.find((p) => p.id === DEAL.id);
    assert.deepEqual({ name: card.name, stars: card.stars, rub: card.rub, usd: card.usd, min: card.min, to: card.deal.to, double: card.double, value: card.value },
      { name: DEAL.name, stars: 2990, rub: DEAL.rub, usd: DEAL.usd, min: 500, to: DEAL.deal.to, double: false, value: 291000 });
    assert.deepEqual(card.parts, [
      { id: 'm', stars: 990, value: 96000, iskry: 0, ticketsVerse: 0, essence: 0, pick: { rarity: 'mythic', full: true }, picks: 2 },
      { id: 'i', stars: 1030, value: 100000, iskry: 100000, ticketsVerse: 0, essence: 0 },
      { id: 't', stars: 510, value: 50000, iskry: 0, ticketsVerse: 250, essence: 0 },
      { id: 'e', stars: 460, value: 45000, iskry: 0, ticketsVerse: 0, essence: 300 },
    ]);
    assert.deepEqual(card.prices, partsPrices(DEAL));
    assert.deepEqual(card.prices['m.i.t.e'], [2990, DEAL.rub, DEAL.usd]);
    assert.deepEqual(card.prices.e, [500, 909, 11.09]);
    const gift = shop.gifts.find((p) => p.id === DEAL.id);
    assert.deepEqual([gift.parts.length, gift.min, Object.keys(gift.prices).length], [4, 500, 15], 'в подарок — те же части');
    assert.deepEqual((await call(A, 'me')).me.deals, [DEAL.id], '«+1» новой акции');
    // английскому игроку название переводится
    assert.equal(tr(card.name, 'en'), 'Build your own deal');
    clock(DEAL.deal.to);
    assert.ok(!(await call(A, 'shop')).data.packs.some((p) => p.id === DEAL.id), 'после конца — нет');
    assert.equal((await call(A, 'stars/dev-buy', { pack: DEAL.id, parts: ['m'] })).error, 'Акция уже закончилась');
  } finally { restore(); }
});

test('конструктор: покупка части — выдаётся только оставленное, выбор записан; вторая покупка — нельзя', async () => {
  try {
    const { db, call } = setup();
    clock(DEAL.deal.from + HOUR);
    await call(A, 'me');
    const a0 = loadUser(db, A);
    for (const bad of [['x'], [], 'm..e', ['m', 'm'], 7]) {
      assert.equal((await call(A, 'stars/dev-buy', { pack: DEAL.id, parts: bad })).error, 'Выбери, что оставить в акции', JSON.stringify(bad));
    }
    assert.equal(loadUser(db, A).purchases.deals?.[DEAL.id], undefined, 'отказ ничего не выдал');
    const r = await call(A, 'stars/dev-buy', { pack: DEAL.id, parts: ['e', 'm'] });
    assert.ok(r.ok, r.error);
    assert.equal(r.data.parts, 'm.e');
    const a1 = loadUser(db, A);
    assert.equal(a1.iskry, a0.iskry, 'искры не оставлял — не получил');
    assert.equal(a1.tickets.verse, a0.tickets.verse, 'крутки не оставлял — не получил');
    assert.equal(a1.essence, (a0.essence || 0) + 300);
    const mine = a1.claims.filter((c) => c.source === `buy-${DEAL.id}`);
    assert.equal(mine.length, 2);
    assert.ok(mine.every((c) => c.rarity === 'mythic' && c.full));
    assert.equal(a1.purchases.deals[DEAL.id], 'm.e', 'какие части куплены');
    assert.ok(!a1.purchases.first.includes(DEAL.id), '×2 первой покупки у акции нет');
    const p = row(db, A);
    assert.deepEqual({ pack: p.pack, stars: p.stars, iskry: p.iskry, parts: p.parts }, { pack: DEAL.id, stars: 1450, iskry: 0, parts: 'm.e' });
    assert.equal(a1.purchases.totalStars, (a0.purchases.totalStars || 0) + 1450, 'в счёт игрока — цена выбора');
    // одна покупка на игрока: остальные части потом не докупить
    assert.equal((await call(A, 'stars/dev-buy', { pack: DEAL.id, parts: ['i'] })).error, 'Этот набор недоступен');
    assert.ok(!(await call(A, 'shop')).data.packs.some((x) => x.id === DEAL.id));
    assert.deepEqual((await call(A, 'me')).me.deals, []);
    // в админке у покупки видно, что куплено
    await call(OWNER, 'me');
    const buys = (await call(OWNER, 'admin/find', { q: String(A) })).data;
    assert.ok(JSON.stringify(buys).includes('Собери свою акцию (Mythic, эссенция)'), 'покупка в админке — с частями');
    // без выбора — вся акция
    await call(B, 'me');
    const b0 = loadUser(db, B);
    const all = await call(B, 'stars/dev-buy', { pack: DEAL.id });
    assert.ok(all.ok, all.error);
    const b1 = loadUser(db, B);
    assert.deepEqual([b1.iskry - b0.iskry, b1.tickets.verse - b0.tickets.verse, (b1.essence || 0) - (b0.essence || 0), b1.claims.length - b0.claims.length, b1.purchases.deals[DEAL.id]],
      [100000, 250, 300, 2, 'm.i.t.e']);
    assert.equal(row(db, B).stars, 2990);
  } finally { restore(); }
});

test('конструктор и счёт Telegram: цена счёта — цена выбора; наименьшая цена; сообщение называет купленное', async () => {
  try {
    const { db, call, pre, pay, lastMsg, edit } = setup();
    clock(DEAL.deal.from + HOUR);
    for (const id of [A, B, C]) await call(id, 'me');
    // выбор «искры и крутки» стоит 1 540: счёт на другую сумму не подтверждается
    assert.equal((await pre(A, 2990, 'i.t', 'q1')).error_message, 'Цена набора изменилась — открой магазин заново');
    assert.equal((await pre(A, 1030, 'i.t', 'q2')).error_message, 'Цена набора изменилась — открой магазин заново');
    assert.equal((await pre(A, 1540, 'x', 'q3')).error_message, 'Выбери, что оставить в акции');
    assert.equal((await pre(A, 1540, 'i.t', 'q4')).ok, true);
    const a0 = loadUser(db, A);
    await pay(A, 'ch-build-1', 1540, 'i.t');
    const a1 = loadUser(db, A);
    assert.deepEqual([a1.iskry - a0.iskry, a1.tickets.verse - a0.tickets.verse, (a1.essence || 0) - (a0.essence || 0), a1.claims.length - a0.claims.length], [100000, 250, 0, 0]);
    assert.equal(a1.purchases.deals[DEAL.id], 'i.t');
    assert.deepEqual([row(db, A).stars, row(db, A).parts], [1540, 'i.t']);
    assert.equal(lastMsg(), 'Готово: «Собери свою акцию» — 100 000 искр и 250 круток баннера. Всё уже в игре.');
    // одна эссенция — 460, но дешевле 500 акция не бывает
    assert.equal((await pre(B, 460, 'e', 'q5')).error_message, 'Цена набора изменилась — открой магазин заново');
    assert.equal((await pre(B, 500, 'e', 'q6')).ok, true);
    // пока идёт оплата одного счёта, второй (с другим выбором) не подтверждается
    assert.equal((await pre(B, 990, 'm', 'q7')).error_message, 'Оплата этого набора уже идёт — попробуй через пару минут');
    edit(B, (u) => { u.lang = 'en'; });
    await pay(B, 'ch-build-2', 500, 'e');
    assert.equal(lastMsg(), 'Done: “Build your own deal” — 300 essence. Everything is already in the game.');
    assert.deepEqual([row(db, B).stars, row(db, B).parts, loadUser(db, B).essence], [500, 'e', 300]);
    // счёт без выбора (вся акция) — 2 990; тянки выбираются в игре
    assert.equal((await pre(C, 2990, null, 'q8')).ok, true);
    await pay(C, 'ch-build-3', 2990, null);
    assert.equal(lastMsg(), 'Готово: «Собери свою акцию» — 2 Mythic на выбор, 100 000 искр, 250 круток баннера и 300 эссенции. Тянок выбери в игре.');
    assert.equal(loadUser(db, C).purchases.deals[DEAL.id], 'm.i.t.e');
    // повтор того же платежа второй раз не выдаёт
    const c1 = loadUser(db, C);
    await pay(C, 'ch-build-3', 2990, null);
    assert.equal(loadUser(db, C).iskry, c1.iskry);
  } finally { restore(); }
});

test('конструктор: возврат снимает только купленные части; набор снова можно купить', async () => {
  try {
    const { db, call, edit } = setup();
    clock(DEAL.deal.from + HOUR);
    for (const id of [OWNER, A]) await call(id, 'me');
    // своя эссенция и крутки — не из акции
    edit(A, (u) => { u.essence = 120; u.tickets.verse += 7; });
    const a0 = loadUser(db, A);
    assert.ok((await call(A, 'stars/dev-buy', { pack: DEAL.id, parts: ['m', 't'] })).ok);
    const a1 = loadUser(db, A);
    assert.deepEqual([a1.tickets.verse - a0.tickets.verse, a1.essence, a1.iskry - a0.iskry], [250, 120, 0]);
    const back = await call(OWNER, 'admin/refund', { charge: row(db, A).charge_id });
    assert.ok(back.ok, back.error);
    assert.match(back.data.text, /Собери свою акцию \(Mythic, крутки\)/);
    assert.match(back.data.text, /набор акции снят/);
    assert.match(back.data.text, /−250 круток баннера/);
    assert.match(back.data.text, /невыбранных тянок снято: 2/);
    assert.doesNotMatch(back.data.text, /эссенци|искр/, 'чего не покупал — не снимается');
    const a2 = loadUser(db, A);
    assert.deepEqual([a2.tickets.verse, a2.essence, a2.iskry, a2.claims.filter((c) => c.source === `buy-${DEAL.id}`).length, a2.purchases.deals[DEAL.id]],
      [a0.tickets.verse, 120, a0.iskry, 0, undefined]);
    assert.ok((await call(A, 'shop')).data.packs.some((p) => p.id === DEAL.id), 'после возврата акция снова в продаже');
    clock(DEAL.deal.from + 2 * HOUR); // номер тестовой покупки — из времени: в тот же миг вышел бы тот же платёж
    assert.ok((await call(A, 'stars/dev-buy', { pack: DEAL.id, parts: ['e'] })).ok, 'и купить можно с другим выбором');
    assert.equal(loadUser(db, A).purchases.deals[DEAL.id], 'e');
  } finally { restore(); }
});

test('конструктор в подарок: в письме — только оставленные части; одна на получателя; возврат снимает их у получателя', async () => {
  try {
    const { db, call, pre, pay } = setup();
    clock(DEAL.deal.from + HOUR);
    for (const id of [OWNER, A, B, C]) await call(id, 'me');
    assert.equal((await call(A, 'stars/dev-buy', { pack: DEAL.id, to: B, parts: ['zz'] })).error, 'Выбери, что оставить в акции');
    const r = await call(A, 'stars/dev-buy', { pack: DEAL.id, to: B, parts: ['i', 'e'] });
    assert.ok(r.ok, r.error);
    assert.equal(r.data.parts, 'i.e');
    assert.deepEqual([row(db, A).stars, row(db, A).parts, row(db, A).gift_to], [1490, 'i.e', B]);
    assert.equal(loadUser(db, A).purchases.deals?.[DEAL.id], undefined, 'подарил — себе акция по-прежнему доступна');
    assert.equal((await call(C, 'stars/dev-buy', { pack: DEAL.id, to: B, parts: ['m'] })).error, `У этого игрока уже есть «${DEAL.name}»`, 'ждёт в почте — второй не подарить');
    const L = (await call(B, 'mail')).data.list.find((m) => m.reward?.pack === DEAL.id);
    assert.deepEqual(L.reward, { gift: true, pack: DEAL.id, iskry: 100000, essence: 300, deal: true, parts: 'i.e' });
    assert.match(L.raw.body, /дарит тебе «Собери свою акцию»\./);
    assert.match(L.raw.body, /Внутри — 100\s000 искр и 300 эссенции\.$/);
    const en = (await call(B, 'mail', {}, 'en')).data.list.find((m) => m.reward?.pack === DEAL.id);
    assert.match(en.raw.body, /Inside: 100,000 sparks and 300 essence\.$/);
    const b0 = loadUser(db, B);
    const got = await call(B, 'mail/claim', { id: L.id });
    assert.ok(got.ok, got.error);
    const b1 = loadUser(db, B);
    assert.deepEqual([b1.iskry - b0.iskry, (b1.essence || 0) - (b0.essence || 0), b1.tickets.verse - b0.tickets.verse, b1.claims.length - b0.claims.length, b1.purchases.deals[DEAL.id]],
      [100000, 300, 0, 0, 'i.e']);
    assert.ok(!(await call(B, 'shop')).data.packs.some((p) => p.id === DEAL.id), 'у получателя акция есть — себе не купит');
    const back = await call(OWNER, 'admin/refund', { charge: row(db, A).charge_id });
    assert.ok(back.ok, back.error);
    assert.match(back.data.text, /у получателя −100 000 искр/);
    assert.match(back.data.text, /у получателя −300 эссенции/);
    assert.doesNotMatch(back.data.text, /круток/);
    const b2 = loadUser(db, B);
    assert.deepEqual([b2.iskry, b2.essence || 0, b2.tickets.verse, b2.purchases.deals[DEAL.id]], [b0.iskry, b0.essence || 0, b0.tickets.verse, undefined]);
    // подарок счётом Telegram: тянки — в письме, выберет получатель; цена — выбора
    assert.equal((await pre(A, 990, 'm', 'g1', C)).ok, true);
    await pay(A, 'ch-gift-1', 990, 'm', C);
    const LC = (await call(C, 'mail')).data.list.find((m) => m.reward?.pack === DEAL.id);
    assert.deepEqual(LC.reward, { gift: true, pack: DEAL.id, pick: { rarity: 'mythic', n: 2 }, deal: true, parts: 'm' });
    assert.match(LC.raw.body, /Внутри — 2 Mythic на выбор\. Тянок выберешь, когда заберёшь\.$/);
  } finally { restore(); }
});

test('конструктор за деньги: заказ — на сумму выбора по курсу; оплата выдаёт только оставленное', async () => {
  try {
    const { db, call, api, fake, lastMsg } = setup();
    clock(DEAL.deal.from + HOUR);
    await call(A, 'me');
    const a0 = loadUser(db, A);
    assert.equal((await call(A, 'pay/create', { pack: DEAL.id, method: 'yookassa', email: 'a@b.ru', parts: ['q'] })).error, 'Выбери, что оставить в акции');
    const r = await call(A, 'pay/create', { pack: DEAL.id, method: 'yookassa', email: 'a@b.ru', parts: ['m', 'i'] });
    assert.ok(r.ok, r.error);
    const want = moneyOf(990 + 1030).rub; // 2 020 ⭐ → 3 669 ₽
    assert.equal(want, 3669);
    assert.deepEqual([r.data.amount, r.data.currency], [want * 100, 'RUB']);
    const o = db.prepare('SELECT * FROM pay_orders WHERE id = ?').get(r.data.order);
    assert.deepEqual([o.pack, o.parts, o.amount], [DEAL.id, 'm.i', want * 100]);
    const ext = r.data.url.split('/').pop();
    assert.equal(fake.yk.get(ext).amount.value, `${want}.00`, 'провайдеру ушла сумма выбора');
    Object.assign(fake.yk.get(ext), { status: 'succeeded', paid: true });
    await api.payHook('yookassa', { body: { type: 'notification', event: 'payment.succeeded', object: { id: ext } }, ip: '185.71.76.10', headers: {} });
    const a1 = loadUser(db, A);
    assert.deepEqual([a1.iskry - a0.iskry, a1.claims.length - a0.claims.length, a1.tickets.verse - a0.tickets.verse, (a1.essence || 0) - (a0.essence || 0), a1.purchases.deals[DEAL.id]],
      [100000, 2, 0, 0, 'm.i']);
    const p = row(db, A);
    assert.deepEqual({ stars: p.stars, parts: p.parts, amount: p.amount, currency: p.currency }, { stars: 0, parts: 'm.i', amount: want * 100, currency: 'RUB' });
    assert.equal(lastMsg(), 'Готово: «Собери свою акцию» — 2 Mythic на выбор и 100 000 искр. Тянок выбери в игре.');
  } finally { restore(); }
});

// описание счёта — как в server/api.js stars/invoice: своя покупка и подарок, каждый вариант выбора, оба языка; у Telegram
// предел — 255 знаков; английскому игроку — без русских слов (список собран сразу по-английски, остальное переводит словарь)
test('конструктор: тексты счёта Telegram — не длиннее 255 знаков и переводятся целиком при любом выборе', () => {
  for (const sel of Object.keys(partsPrices(DEAL))) {
    const e = partsPack(DEAL, sel);
    for (const lang of ['ru', 'en']) {
      const inside = dealText(e, lang);
      for (const text of [`${inside} — акция недели, один на игрока`, `«${e.name}»: ${inside}. Придёт в почту игры`]) {
        const out = tr(text, lang);
        assert.ok(out.length <= 255, `${sel} ${lang}: ${out.length} знаков`);
        if (lang === 'en') assert.doesNotMatch(out, /[А-Яа-яЁё]/, `${sel}: ${out}`);
      }
    }
  }
  assert.equal(tr(`${dealText(partsPack(DEAL, 'm.e'), 'en')} — акция недели, один на игрока`, 'en'), "2 Mythic waifus of your choice and 300 essence — this week's offer, one per player");
  assert.equal(tr(DEAL.name, 'en').length <= 32, true, 'название счёта — до 32 знаков');
  // сообщение дарителю после оплаты: название акции в кавычках тоже переводится
  assert.equal(tr('Готово: «Собери свою акцию» в подарок для Nick. Подарок уже в почте игры получателя.', 'en'),
    "Done: “Build your own deal” as a gift for Nick. The gift is already in the recipient's game mail.");
});
