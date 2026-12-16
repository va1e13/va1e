// Акция недели «Сокровищница первого снега» (20.11.2026, server/config.js STARS_PACKS — набор с deal; game/payments.js dealOn,
// hasPack, holdKind, packValue): выгода ×5 к самому выгодному набору искр; продаётся только в свою неделю; одна на игрока (и
// подарком — одна на получателя); ×2 первой покупки нет; содержимое — 5 Mythic на выбор, искры, крутки баннера, эссенция;
// оплата, начатая до конца акции, выдаётся и после него; возврат снимает выданное. Часы — подменные (Date.now): тест не
// зависит от того, когда его запускают.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { handlePaymentUpdate, packValue, dealOn } from '../server/game/payments.js';
import { STARS_PACKS } from '../server/config.js';

const OWNER = 9401, A = 9402, B = 9403;
const DEAL = STARS_PACKS.find((p) => p.deal);
const HOUR = 3600e3;

// часы сервера — Date.now: внутри акции, до неё или после (каждый тест ставит свои и возвращает настоящие)
const realNow = Date.now;
let at = DEAL.deal.from + HOUR;
function clock(t) { at = t; Date.now = () => at; }
function restore() { Date.now = realNow; }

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
  const pre = async (uid, id = 'q1') => {
    await handlePaymentUpdate(db, { pre_checkout_query: { id, from: { id: uid }, total_amount: DEAL.stars, invoice_payload: JSON.stringify({ u: uid, p: DEAL.id }) } }, bot, Date.now());
    return calls.filter((c) => c.method === 'answerPreCheckoutQuery').pop().body;
  };
  const pay = (uid, charge) => handlePaymentUpdate(db, { message: { chat: { id: uid }, from: { id: uid },
    successful_payment: { invoice_payload: JSON.stringify({ u: uid, p: DEAL.id }), telegram_payment_charge_id: charge, total_amount: DEAL.stars } } }, bot, Date.now());
  return { db, call, calls, pre, pay };
}

// состав — по слову хозяина игры: «сделай прям биг акцию она будет стоить 3к звезд», потом «а если 4х сделать» → «5 Mythic,
// меньше ресурсов», потом «а если 5х сделать». Выгода по ценам Лавки и круток — ×5,0, на карточке — ×5 (пока шла акция:
// осколок Mythic в Лавке стоил 5 000). С 04.12.2026 он 8 000 (хозяин игры: «давай поднимем цену на мифик в магазине до 8000»), и та же формула
// даёт 380 000 искр, ×6,6 — акция прошла 26.11.2026 и в магазине не показывается
test('акция: состав и выгода по ценам Лавки и круток (≈ 380 000 искр по нынешней цене Mythic, ×6,6 к лучшему набору)', () => {
  assert.ok(DEAL, 'набор акции есть');
  assert.deepEqual({ stars: DEAL.stars, picks: DEAL.picks, rarity: DEAL.pick.rarity, iskry: DEAL.iskry, tickets: DEAL.ticketsVerse, essence: DEAL.essence },
    { stars: 3000, picks: 5, rarity: 'mythic', iskry: 75000, tickets: 100, essence: 300 });
  assert.equal(packValue(DEAL), 380000);
  const best = Math.max(...STARS_PACKS.filter((p) => p.iskry && !p.once && !p.sub && !p.pass && !p.deal).map((p) => p.iskry / p.stars));
  const x = packValue(DEAL) / DEAL.stars / best;
  assert.ok(x >= 6.5 && x < 6.7, `выгода ×${x.toFixed(2)}`);
  assert.equal(Math.round(x), 7, 'по нынешним ценам — ×7');
  assert.equal(DEAL.deal.to - DEAL.deal.from, 7 * 24 * HOUR, 'неделя');
});

test('акция: продаётся только в свою неделю; после конца — «Акция уже закончилась», и у счёта Telegram тоже', async () => {
  try {
    const { call, pre } = setup();
    clock(DEAL.deal.from - HOUR);
    await call(A, 'me');
    assert.ok(!(await call(A, 'shop')).data.packs.some((p) => p.deal), 'до начала — нет');
    assert.ok(!(await call(A, 'shop')).data.gifts.some((p) => p.deal), 'и в подарок — нет');
    clock(DEAL.deal.from + HOUR);
    const shop = (await call(A, 'shop')).data;
    const card = shop.packs.find((p) => p.deal);
    assert.deepEqual({ id: card.id, name: card.name, to: card.deal.to, picks: card.picks, essence: card.essence, tickets: card.ticketsVerse, double: card.double },
      { id: DEAL.id, name: DEAL.name, to: DEAL.deal.to, picks: DEAL.picks, essence: DEAL.essence, tickets: DEAL.ticketsVerse, double: false });
    assert.equal(card.value, packValue(DEAL));
    assert.equal(card.rub, DEAL.rub);
    assert.deepEqual((await pre(A, 'qa')).ok, true);
    clock(DEAL.deal.to);
    assert.equal(dealOn(DEAL, Date.now()), false);
    // с концом этой акции начинается следующая («Сладкая тьма», 27.11.2026) — смотрим именно эту
    assert.ok(!(await call(A, 'shop')).data.packs.some((p) => p.id === DEAL.id), 'после конца — нет');
    assert.equal((await call(A, 'stars/dev-buy', { pack: DEAL.id })).error, 'Акция уже закончилась');
    assert.equal((await call(A, 'stars/dev-buy', { pack: DEAL.id, to: B })).error, 'Акция уже закончилась');
    assert.equal((await pre(A, 'qb')).error_message, 'Акция уже закончилась');
  } finally { restore(); }
});

test('акция: покупка — 5 Mythic на выбор, искры без ×2, крутки баннера, эссенция; вторая — нельзя; оплата, начатая в неделю, выдаётся и после неё', async () => {
  try {
    const { db, call, pre, pay, calls } = setup();
    clock(DEAL.deal.to - HOUR);
    await call(A, 'me');
    const a0 = loadUser(db, A);
    assert.equal((await pre(A, 'q1')).ok, true);
    clock(DEAL.deal.to + HOUR); // звёзды списаны до конца, вебхук пришёл после — выдаём
    await pay(A, 'ch-deal-1');
    const a1 = loadUser(db, A);
    assert.equal(a1.iskry, a0.iskry + DEAL.iskry, 'искры ровно набора, без ×2');
    assert.equal(a1.tickets.verse, a0.tickets.verse + DEAL.ticketsVerse);
    assert.equal(a1.essence, (a0.essence || 0) + DEAL.essence);
    const mine = a1.claims.filter((c) => c.source === `buy-${DEAL.id}`);
    assert.equal(mine.length, DEAL.picks, 'Mythic на выбор — столько, сколько в наборе');
    assert.ok(mine.every((c) => c.rarity === 'mythic' && c.full));
    assert.equal(a1.purchases.deals[DEAL.id], true);
    assert.ok(!a1.purchases.first.includes(DEAL.id), '×2 первой покупки у набора акции нет');
    assert.match(calls.filter((c) => c.method === 'sendMessage').pop().body.text, /^Готово: «Сокровищница первого снега» — 5 Mythic на выбор, 75\s000 искр, 100 круток баннера и 300 эссенции\./);
    clock(DEAL.deal.from + HOUR);
    assert.equal((await call(A, 'stars/dev-buy', { pack: DEAL.id })).error, 'Этот набор недоступен', 'один на игрока');
    assert.ok(!(await call(A, 'shop')).data.packs.some((p) => p.deal));
    assert.equal((await call(A, 'shop')).data.gifts.find((p) => p.deal).mine, 'have', 'себе — уже есть, подарить можно');
  } finally { restore(); }
});

test('акция: пока идёт оплата одного счёта, второй не подтверждается (метка «идёт оплата»)', async () => {
  try {
    const { call, pre } = setup();
    clock(DEAL.deal.from + HOUR);
    await call(A, 'me');
    assert.equal((await pre(A, 'q1')).ok, true);
    assert.equal((await pre(A, 'q2')).error_message, 'Оплата этого набора уже идёт — попробуй через пару минут');
  } finally { restore(); }
});

test('акция в подарок: письмо со всем набором, одна на получателя; забрал — набор у него есть; возврат снимает выданное', async () => {
  try {
    const { db, call } = setup();
    clock(DEAL.deal.from + HOUR);
    for (const id of [OWNER, A, B]) await call(id, 'me');
    const r = await call(A, 'stars/dev-buy', { pack: DEAL.id, to: B });
    assert.ok(r.ok, r.error);
    assert.equal((await call(A, 'stars/dev-buy', { pack: DEAL.id, to: B })).error, `У этого игрока уже есть «${DEAL.name}»`, 'ждёт в почте — второй не подарить');
    assert.ok(!(await call(B, 'shop')).data.packs.some((p) => p.deal), 'и себе получатель не купит, пока подарок ждёт');
    const L = (await call(B, 'mail')).data.list.find((m) => m.reward?.pack === DEAL.id);
    assert.deepEqual(L.reward, { gift: true, pack: DEAL.id, iskry: DEAL.iskry, pick: { rarity: 'mythic', n: DEAL.picks }, ticketsVerse: DEAL.ticketsVerse, essence: DEAL.essence, deal: true });
    assert.match(L.raw.body, /дарит тебе «Сокровищница первого снега»\./);
    const b0 = loadUser(db, B);
    const got = await call(B, 'mail/claim', { id: L.id });
    assert.ok(got.ok, got.error);
    assert.equal(got.data.got.picks.length, DEAL.picks);
    const b1 = loadUser(db, B);
    assert.equal(b1.iskry, b0.iskry + DEAL.iskry);
    assert.equal(b1.essence, (b0.essence || 0) + DEAL.essence);
    assert.equal(b1.purchases.deals[DEAL.id], true);
    assert.equal((await call(OWNER, 'stars/dev-buy', { pack: DEAL.id, to: B })).error, `У этого игрока уже есть «${DEAL.name}»`);
    // возврат: у получателя снимается набор — отметка, крутки, эссенция, невыбранные тянки (выбранных тут нет)
    const charge = db.prepare('SELECT charge_id FROM purchases WHERE gift_to = ?').get(B).charge_id;
    const back = await call(OWNER, 'admin/refund', { charge });
    assert.ok(back.ok, back.error);
    assert.match(back.data.text, /у получателя набор акции снят/);
    assert.match(back.data.text, /невыбранных тянок снято: 5/);
    const b2 = loadUser(db, B);
    assert.equal(b2.purchases.deals[DEAL.id], undefined);
    assert.equal(b2.essence, b0.essence || 0);
    assert.equal(b2.tickets.verse, b0.tickets.verse);
    assert.ok((await call(B, 'shop')).data.packs.some((p) => p.deal), 'после возврата набор снова в продаже, пока акция идёт');
  } finally { restore(); }
});
