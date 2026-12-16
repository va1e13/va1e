// «Блеск» выгоднее (25.11.2026, хозяин игры: «и блеск тоже давай апнем» — из трёх вариантов выбрал второй): 300 ⭐ / 539 ₽
// за 30 дней — каждый день 500 искр (было 250) и 2 крутки (было 1), второй сундук дня, +5 наградных побед и четвёртый сундук
// подиума — как были. В выгоду на карточке (packValue) теперь идёт и второй сундук дня (среднее по DAILY_BOX): ≈ 31 300 искр,
// «выгоднее наборов ×5» (было ≈ 13 500, ×2) — тогда вровень с премиум-пропуском. С 04.12.2026 осколок Mythic в Лавке — 8 000
// (было 5 000), и пропуск с его осколками Mythic — ×7 (≈ 61 000 искр), «Блеск» — по-прежнему ×5. Здесь: числа и выгода,
// карточка в магазине, бонус дня (при покупке и на следующий день), сообщение бота, счёт Telegram, письмо-подарок — и
// по-английски. Часы — подменные.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { handlePaymentUpdate, packValue, paidNote } from '../server/game/payments.js';
import { STARS_PACKS, SUB, DAILY_BOX, GACHA, REWARDS } from '../server/config.js';

const A = 9602, B = 9603, C = 9604;
const DAY = 86400e3;
const SHINE = STARS_PACKS.find((p) => p.sub);
const PASS = STARS_PACKS.find((p) => p.pass);
const plain = STARS_PACKS.filter((p) => p.iskry && !p.once && !p.sub && !p.pass && !p.deal);
const BEST = Math.max(...plain.map((p) => p.iskry / p.stars));
const xOf = (p) => packValue(p) / p.stars / BEST;

// часы сервера — Date.now (тест «на следующий день» двигает их и возвращает настоящие)
const realNow = Date.now;
function clock(t) { Date.now = () => t; }
function restore() { Date.now = realNow; }

function setup(env = {}) {
  const db = openDb(':memory:');
  const calls = [];
  const bot = async (method, body) => { calls.push({ method, body }); return true; };
  const api = makeApi({ db, env: { DEV: '1', ...env }, bot });
  const call = async (uid, name, body = {}, lang) => {
    try {
      return await api.handle(name, { headers: { 'x-dev-user': String(uid), ...(lang ? { 'x-lang': lang } : {}) } }, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  return { db, call, calls, bot };
}

test('«Блеск»: 500 искр и 2 крутки в день, остальное прежнее; выгода со вторым сундуком дня — ≈ 31 300, ×5 (пропуск — ×7)', () => {
  assert.deepEqual(SUB, { days: 30, dailyIskry: 500, dailyStd: 2, extraWins: 5, extraChests: 1, boxes: 2 });
  assert.deepEqual({ stars: SHINE.stars, rub: SHINE.rub, usd: SHINE.usd }, { stars: 300, rub: 539, usd: 6.59 }, 'цена прежняя');
  // второй сундук дня в среднем: (50·60 + 25·120 + 12·240 + 1·600) / 100 искр и (8·2 + 4·2) / 100 крутки
  const box = DAILY_BOX.reduce((s, r) => s + r.w * ((r.iskry || 0) + ((r.ticketsStd || 0) + (r.ticketsVerse || 0)) * GACHA.cost1), 0) / DAILY_BOX.reduce((s, r) => s + r.w, 0);
  assert.ok(Math.abs(box - 142.8) < 1e-9, `сундук дня ≈ ${box}`);
  assert.equal(packValue(SHINE), 31300, '15 000 искр + 60 круток по 200 + 30 вторых сундуков ≈ 4 284 — до сотни');
  assert.equal(Math.round(xOf(SHINE)), 5, 'на карточке — «выгоднее наборов ×5»');
  assert.equal(packValue(PASS), 61000, 'премиум-пропуск: осколки Mythic — по цене Лавки, 8 000 с 04.12.2026 (было ≈ 43 000)');
  assert.equal(Math.round(xOf(PASS)), 7, 'пропуск — ×7 (было ×5, вровень с «Блеском»)');
});

test('«Блеск» в магазине — выгода на карточке; покупка — бонус дня сразу, на следующий день — снова 500 искр и 2 крутки', async () => {
  const t0 = Date.UTC(2026, 10, 25, 12); // 25.11.2026 15:00 МСК
  try {
    clock(t0);
    const { db, call } = setup();
    await call(A, 'me');
    assert.equal((await call(A, 'shop')).data.packs.find((p) => p.sub).value, 31300);
    const a0 = loadUser(db, A);
    const r = await call(A, 'stars/dev-buy', { pack: 'sub' });
    assert.ok(r.ok, r.error);
    assert.deepEqual({ iskry: r.data.iskry, tickets: r.data.ticketsStd }, { iskry: 500, tickets: 2 }, 'бонус дня — сразу');
    assert.equal(r.me.tickets.std, REWARDS.starterTicketsStd + SUB.dailyStd);
    const a1 = loadUser(db, A);
    assert.equal(a1.iskry, a0.iskry + 500);
    assert.equal(a1.tickets.std, a0.tickets.std + 2);
    await call(A, 'me');
    assert.equal(loadUser(db, A).iskry, a1.iskry, 'в тот же день — второй раз не даётся');
    clock(t0 + DAY);
    await call(A, 'me');
    const a2 = loadUser(db, A);
    assert.equal(a2.iskry, a1.iskry + 500, 'на следующий день — 500 искр');
    assert.equal(a2.tickets.std, a1.tickets.std + 2, 'и 2 крутки');
    assert.equal((await call(A, 'me')).me.daily.winsPerDay, REWARDS.winsPerDay + SUB.extraWins, '+5 наградных побед — как были');
  } finally { restore(); }
});

test('«Блеск»: сообщение бота после первой оплаты (Telegram шлёт её с is_recurring и is_first_recurring) — «500 искр и 2 крутки», и по-английски; продление — «продлён»; за деньги — «оплачено разово»', async () => {
  const { db, call, calls, bot } = setup();
  await call(A, 'me');
  await call(B, 'me', {}, 'en');
  const pay = (uid, charge) => handlePaymentUpdate(db, { message: { chat: { id: uid }, from: { id: uid }, successful_payment: {
    invoice_payload: JSON.stringify({ u: uid, p: 'sub' }), telegram_payment_charge_id: charge, total_amount: SHINE.stars,
    subscription_expiration_date: Math.floor((Date.now() + SUB.days * DAY) / 1000), is_recurring: true, is_first_recurring: true } } }, bot);
  const said = () => calls.filter((c) => c.method === 'sendMessage').pop().body.text;
  await pay(A, 'ch-sub-1');
  assert.match(said(), /^Готово: «Блеск» до \d\d\.\d\d\.\d{4} — каждый день 500 искр и 2 крутки\. Отменить можно в Telegram в любой момент\.$/);
  await pay(B, 'ch-sub-en');
  assert.match(said(), /^Done: Shine until \d\d\.\d\d\.\d{4} — 500 sparks and 2 pulls every day\. You can cancel in Telegram at any time\.$/);
  // продление (повторное списание подписки) — короткое «продлён», а не всё заново
  await handlePaymentUpdate(db, { message: { chat: { id: A }, from: { id: A }, successful_payment: {
    invoice_payload: JSON.stringify({ u: A, p: 'sub' }), telegram_payment_charge_id: 'ch-sub-2', total_amount: SHINE.stars,
    subscription_expiration_date: Math.floor((Date.now() + 2 * SUB.days * DAY) / 1000), is_recurring: true } } }, bot);
  assert.match(said(), /^«Блеск» продлён до /);
  assert.match(paidNote('sub', { sub: Date.now() + SUB.days * DAY }, true), /каждый день 500 искр и 2 крутки\. Оплачено разово: сам не продлится\.$/);
});

test('«Блеск»: счёт Telegram и письмо-подарок — «500 искр и 2 крутки», и по-английски', async () => {
  const { call } = setup({ BOT_TOKEN: 'test:token' });
  for (const id of [A, B]) await call(id, 'me');
  await call(C, 'me', {}, 'en');
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { sent.push(JSON.parse(init.body)); return { json: async () => ({ ok: true, result: 'https://t.me/$inv' }) }; };
  try {
    assert.ok((await call(A, 'stars/invoice', { pack: 'sub' })).ok);
    assert.equal(sent[0].description, '30 дней: каждый день 500 искр, 2 крутки и второй сундук дня, +5 наградных побед и ещё один сундук подиума');
    assert.ok((await call(C, 'stars/invoice', { pack: 'sub' }, 'en')).ok);
    assert.equal(sent[1].description, '30 days: 500 sparks and 2 pulls every day, a second daily chest, +5 reward wins and one more podium chest');
    assert.ok((await call(A, 'stars/invoice', { pack: 'sub', to: B })).ok);
    assert.equal(sent[2].description, '«Блеск» на 30 дней: каждый день 500 искр и 2 крутки, второй сундук дня, +5 наградных побед и ещё один сундук подиума. Придёт в почту игры');
  } finally {
    globalThis.fetch = realFetch;
  }
  // письмо-подарок: текст на двух языках — в самом письме
  assert.ok((await call(A, 'stars/dev-buy', { pack: 'sub', to: B })).ok);
  const L = (await call(B, 'mail')).data.list.find((m) => m.reward?.pack === 'sub');
  assert.match(L.raw.body, /Каждый день — 500 искр и 2 крутки, второй сундук дня/);
  const en = (await call(B, 'mail', {}, 'en')).data.list.find((m) => m.id === L.id);
  assert.match(en.raw.body, /Every day: 500 sparks and 2 pulls, a second daily chest/);
});
