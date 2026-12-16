// Стартовый набор выгоднее (25.11.2026, хозяин игры: «давай набор новичка сделаем выгоднее» — из трёх вариантов выбрал
// «крутки»): 99 ⭐ — Legendary целиком на выбор, 5 000 искр (было 3 000), 30 круток баннера (было 0) и автобой навсегда;
// ≈ 19 000 искр по ценам Лавки и круток — на карточке «выгоднее наборов ×10» (было ×6). Здесь: состав и выгода, карточка в
// магазине, покупка за звёзды и сообщение бота (и по-английски), счёт Telegram, подарок письмом, возврат — снимает столько
// круток, сколько выдала покупка (набор, купленный до 25.11.2026, круток не давал — их и не снимаем).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { handlePaymentUpdate, packValue, starterText } from '../server/game/payments.js';
import { trText } from '../server/i18n.js';
import { STARS_PACKS } from '../server/config.js';

const OWNER = 9501, A = 9502, B = 9503, C = 9504;
const ST = STARS_PACKS.find((p) => p.once);
const plain = STARS_PACKS.filter((p) => p.iskry && !p.once && !p.sub && !p.pass && !p.deal);
const BEST = Math.max(...plain.map((p) => p.iskry / p.stars)); // самый выгодный набор искр — 19,2 искры за звезду
const xOf = (p) => packValue(p) / p.stars / BEST;

function setup(env = {}) {
  const db = openDb(':memory:');
  const calls = [];
  const bot = async (method, body) => { calls.push({ method, body }); return true; };
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: String(OWNER), ...env }, bot });
  const call = async (uid, name, body = {}, lang) => {
    try {
      return await api.handle(name, { headers: { 'x-dev-user': String(uid), ...(lang ? { 'x-lang': lang } : {}) } }, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const pay = (uid, charge) => handlePaymentUpdate(db, { message: { chat: { id: uid }, from: { id: uid },
    successful_payment: { invoice_payload: JSON.stringify({ u: uid, p: ST.id }), telegram_payment_charge_id: charge, total_amount: ST.stars } } }, bot);
  return { db, call, calls, pay };
}
const said = (calls) => calls.filter((c) => c.method === 'sendMessage').pop()?.body.text;

test('стартовый набор: состав и выгода — ≈ 19 000 искр, ×10 к лучшему набору искр, выгоднее всего в магазине', () => {
  assert.deepEqual({ stars: ST.stars, iskry: ST.iskry, tickets: ST.ticketsVerse, pick: ST.pick, autoBattle: ST.autoBattle, rub: ST.rub, usd: ST.usd },
    { stars: 99, iskry: 5000, tickets: 30, pick: { rarity: 'legendary', full: true }, autoBattle: true, rub: 179, usd: 2.19 });
  assert.equal(packValue(ST), 19000, 'Legendary 8 000 (4 осколка по 2 000) + 5 000 искр + 30 круток по 200');
  assert.equal(Math.round(xOf(ST)), 10, 'на карточке — «выгоднее наборов ×10»');
  for (const p of STARS_PACKS.filter((x) => x !== ST)) assert.ok(xOf(ST) > xOf(p), `стартовый выгоднее, чем ${p.id}`);
});

test('стартовый набор в магазине: крутки и выгода — на карточке и в витрине подарков', async () => {
  const { call } = setup();
  await call(A, 'me');
  const shop = (await call(A, 'shop')).data;
  const card = shop.packs.find((p) => p.starter);
  assert.deepEqual({ iskry: card.iskry, tickets: card.ticketsVerse, pick: card.pick, autoBattle: card.autoBattle, value: card.value, double: card.double, stars: card.stars, rub: card.rub },
    { iskry: 5000, tickets: 30, pick: { rarity: 'legendary', full: true }, autoBattle: true, value: 19000, double: false, stars: 99, rub: 179 });
  const gift = shop.gifts.find((p) => p.starter);
  assert.equal(gift.ticketsVerse, 30);
  assert.equal(gift.value, 19000);
  // у остальных наборов искр поля круток нет
  assert.ok(shop.packs.filter((p) => !p.starter && !p.deal).every((p) => p.ticketsVerse === undefined));
});

test('покупка за звёзды: Legendary на выбор, 5 000 искр без ×2, 30 круток баннера, автобой; сообщение бота — и по-английски', async () => {
  const { db, call, calls, pay } = setup();
  await call(A, 'me');
  const a0 = loadUser(db, A);
  await pay(A, 'ch-st-1');
  const a1 = loadUser(db, A);
  assert.equal(a1.iskry, a0.iskry + 5000, 'искры ровно набора, без ×2');
  assert.equal(a1.tickets.verse, a0.tickets.verse + 30, '30 круток баннера');
  const mine = a1.claims.filter((c) => c.source === 'buy-starter');
  assert.equal(mine.length, 1, 'одна Legendary на выбор');
  assert.ok(mine[0].rarity === 'legendary' && mine[0].full);
  assert.equal(a1.purchases.starter, true);
  assert.equal((await call(A, 'me')).me.autoBattle, true, 'автобой открыт');
  assert.equal(said(calls), 'Готово: стартовый набор — Legendary на выбор, 5 000 искр, 30 круток баннера и автобой навсегда. Тянку выбери в игре.');
  assert.ok(!(await call(A, 'shop')).data.packs.some((p) => p.starter), 'один раз');
  // английский игрок: тот же текст словарём сервера, одной фразой
  await call(B, 'me', {}, 'en');
  await pay(B, 'ch-st-en');
  assert.equal(said(calls), 'Done: starter pack — Legendary of your choice, 5 000 sparks, 30 banner pulls and auto battle forever. Pick the waifu in the game.');
});

test('счёт Telegram: в описании — Legendary, искры, крутки и автобой; подарком — то же и «придёт в почту»', async () => {
  const { call } = setup({ BOT_TOKEN: 'test:token' });
  for (const id of [A, B]) await call(id, 'me');
  await call(C, 'me', {}, 'en');
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { sent.push(JSON.parse(init.body)); return { json: async () => ({ ok: true, result: 'https://t.me/$inv' }) }; };
  try {
    assert.ok((await call(A, 'stars/invoice', { pack: ST.id })).ok);
    assert.equal(sent[0].title, 'Стартовый набор');
    assert.equal(sent[0].description, starterText(ST));
    assert.equal(sent[0].description, 'Legendary на выбор, 5 000 искр, 30 круток баннера и автобой навсегда');
    assert.equal(sent[0].prices[0].amount, 99);
    assert.ok((await call(A, 'stars/invoice', { pack: ST.id, to: B })).ok);
    assert.equal(sent[1].description, `Стартовый набор: ${starterText(ST)}. Придёт в почту игры`);
    assert.ok((await call(C, 'stars/invoice', { pack: ST.id }, 'en')).ok);
    assert.equal(sent[2].title, 'Starter pack');
    assert.equal(sent[2].description, 'Legendary of your choice, 5 000 sparks, 30 banner pulls and auto battle forever');
    assert.equal(trText(sent[1].description), 'Starter pack: Legendary of your choice, 5 000 sparks, 30 banner pulls and auto battle forever. It arrives in the game mail');
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('подарок: в письме — крутки; забрал — +30 круток; возврат после того, как забрал, снимает их у получателя', async () => {
  const { db, call } = setup();
  for (const id of [OWNER, A, B]) await call(id, 'me');
  assert.ok((await call(A, 'stars/dev-buy', { pack: ST.id, to: B })).ok);
  const L = (await call(B, 'mail')).data.list.find((m) => m.reward?.pack === ST.id);
  assert.deepEqual(L.reward, { gift: true, pack: ST.id, iskry: 5000, pick: { rarity: 'legendary', n: 1 }, starter: true, ticketsVerse: 30 });
  assert.match(L.raw.body, /Внутри — Legendary на выбор, 5\s000 искр, 30 круток баннера и автобой навсегда\./);
  const en = (await call(B, 'mail', {}, 'en')).data.list.find((m) => m.id === L.id);
  assert.match(en.raw.body, /Inside: a Legendary of your choice, 5,000 sparks, 30 banner pulls and Auto battle forever\./);
  const b0 = loadUser(db, B);
  assert.ok((await call(B, 'mail/claim', { id: L.id })).ok);
  const b1 = loadUser(db, B);
  assert.equal(b1.tickets.verse, b0.tickets.verse + 30);
  assert.equal(b1.iskry, b0.iskry + 5000);
  assert.equal(b1.purchases.starter, true);
  const charge = db.prepare('SELECT charge_id FROM purchases WHERE gift_to = ?').get(B).charge_id;
  const back = await call(OWNER, 'admin/refund', { charge });
  assert.ok(back.ok, back.error);
  assert.match(back.data.text, /у получателя −30 круток баннера/);
  const b2 = loadUser(db, B);
  assert.equal(b2.tickets.verse, b0.tickets.verse, 'крутки сняты');
  assert.equal(b2.purchases.starter, false);
});

test('возврат: снимает 30 круток, искры, набор и невыбранную тянку; набор, купленный до 25.11.2026, круток не снимает', async () => {
  const { db, call } = setup();
  for (const id of [OWNER, A, B]) await call(id, 'me');
  const a0 = loadUser(db, A);
  assert.ok((await call(A, 'stars/dev-buy', { pack: ST.id })).ok);
  const charge = db.prepare('SELECT charge_id FROM purchases WHERE user_id = ?').get(A).charge_id;
  const back = await call(OWNER, 'admin/refund', { charge });
  assert.ok(back.ok, back.error);
  assert.match(back.data.text, /−5\s000 искр/);
  assert.match(back.data.text, /набор снят вместе с невыбранной тянкой/);
  assert.match(back.data.text, /−30 круток баннера/);
  const a1 = loadUser(db, A);
  assert.equal(a1.tickets.verse, a0.tickets.verse);
  assert.equal(a1.iskry, a0.iskry);
  assert.equal(a1.purchases.starter, false);
  assert.ok((await call(A, 'shop')).data.packs.some((p) => p.starter), 'после возврата набор снова в продаже');

  // «старая» покупка: в журнале транзакций нет круток (так выдавал набор до 25.11.2026) — возврат их не трогает
  assert.ok((await call(B, 'stars/dev-buy', { pack: ST.id })).ok);
  const old = db.prepare('SELECT charge_id FROM purchases WHERE user_id = ?').get(B).charge_id;
  db.prepare("UPDATE transactions SET details = json_remove(details, '$.ticketsVerse') WHERE charge_id = ?").run(old);
  const b0 = loadUser(db, B);
  const back2 = await call(OWNER, 'admin/refund', { charge: old });
  assert.ok(back2.ok, back2.error);
  assert.doesNotMatch(back2.data.text, /круток/);
  assert.equal(loadUser(db, B).tickets.verse, b0.tickets.verse, 'крутки на месте');
});
