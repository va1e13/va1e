// Подарки за звёзды (20.11.2026, game/payments.js: checkGift, grantGift, giftWho, giftPacksView; game/mail.js: sendPackGift,
// giftWaiting): подарить можно всё, что продаётся за звёзды; получатель — друг, участник гильдии или найденный по id, @нику,
// нику; себе — нельзя; перед списанием — проверки заново (стартовый набор и премиум-пропуск — если у получателя их нет и
// не ждут в почте); после оплаты — письмо «Подарок от <ник>», получатель забирает его в почте; ×2 первой покупки у подарка
// нет и не тратится; возврат звёзд — письмо отзывается или снимается забранное; журнал — с получателем.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { handlePaymentUpdate, purchasesOf, paymentsReport, dealOn } from '../server/game/payments.js';
import { STARS_PACKS, SUB, GUILD, nyActive } from '../server/config.js';

const OWNER = 9301, A = 9302, B = 9303, C = 9304;
const pack = (id) => STARS_PACKS.find((p) => p.id === id);
const DAY = 86400e3;

function setup() {
  const db = openDb(':memory:');
  const calls = [];
  const events = [];
  const bot = async (method, body) => { calls.push({ method, body }); return true; };
  const notify = { event: (id, kind, text) => events.push({ id, kind, text }) };
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: String(OWNER) }, bot, notify });
  const call = async (uid, name, body = {}, lang) => {
    try {
      return await api.handle(name, { headers: { 'x-dev-user': String(uid), ...(lang ? { 'x-lang': lang } : {}) } }, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const pre = async (uid, packId, to, id = 'q1', amount = pack(packId).stars) => {
    await handlePaymentUpdate(db, { pre_checkout_query: { id, from: { id: uid }, total_amount: amount,
      invoice_payload: JSON.stringify(to === undefined ? { u: uid, p: packId } : { u: uid, p: packId, g: to }) } }, bot);
    return calls.filter((c) => c.method === 'answerPreCheckoutQuery').pop().body;
  };
  const pay = (uid, packId, to, charge) => handlePaymentUpdate(db, { message: { chat: { id: uid }, from: { id: uid },
    successful_payment: { invoice_payload: JSON.stringify(to === undefined ? { u: uid, p: packId } : { u: uid, p: packId, g: to }),
      telegram_payment_charge_id: charge, total_amount: pack(packId).stars } } }, bot, Date.now(), { notify });
  const edit = (id, fn) => { const u = loadUser(db, id); fn(u); saveUser(db, u); };
  return { db, call, calls, events, pre, pay, edit };
}
const giftLetter = async (call, uid) => (await call(uid, 'mail')).data.list.find((m) => m.reward?.pack);

test('подарок: в магазине — все товары за звёзды; разовый набор и пропуск, что уже есть, — только в подарок', async () => {
  const { call, edit } = setup();
  await call(A, 'me');
  edit(A, (u) => { u.purchases.starter = true; });
  const shop = (await call(A, 'shop')).data;
  // набор акции недели (deal) — только пока она идёт; вращения рулетки и наряды новогоднего ивента (14.12.2026) — пока идёт он
  assert.deepEqual(shop.gifts.map((p) => p.id), STARS_PACKS.filter((p) => (!p.deal || dealOn(p, Date.now())) && (!(p.nyTickets || p.skin) || nyActive(Date.now())))
    .map((p) => p.id), 'подарить можно всё');
  assert.ok(!shop.packs.some((p) => p.starter), 'себе стартовый уже не купить');
  assert.equal(shop.gifts.find((p) => p.starter).mine, 'have');
  assert.equal(shop.gifts.find((p) => p.sub).days, SUB.days);
  assert.equal(shop.gifts.find((p) => p.id === 'p50').mine, undefined);
});

test('подарок: кому — друзья и гильдия без повторов, поиск по id, @нику и нику; себе и тому, у кого набор есть, — нельзя', async () => {
  const { db, call, edit } = setup();
  for (const id of [A, B, C, OWNER]) await call(id, 'me');
  edit(B, (u) => { u.nick = 'Мейли'; u.tg = { ...u.tg, username: 'MeiLi_tg' }; });
  edit(C, (u) => { u.nick = 'Мейстер'; u.purchases.starter = true; });
  db.prepare('UPDATE users SET nick = ? WHERE id = ?').run('Мейли', B);
  db.prepare('UPDATE users SET nick = ? WHERE id = ?').run('Мейстер', C);
  // A и B — друзья; A, B и C — в одной гильдии
  const fr = db.prepare('INSERT INTO friends (a, b, since) VALUES (?, ?, ?)');
  fr.run(A, B, 1); fr.run(B, A, 1);
  for (const id of [A, B, C]) edit(id, (u) => { u.level = GUILD.createLevel; u.iskry = 10000; });
  const made = await call(A, 'guild/create', { name: 'Подарки', emblem: 'star:pink' });
  assert.ok(made.ok, made.error);
  for (const id of [B, C]) assert.ok((await call(id, 'guild/join', { id: made.data.created })).ok);
  const who = await call(A, 'gift/who', { pack: 'starter' });
  assert.ok(who.ok, who.error);
  assert.equal(who.me, undefined, 'лёгкий ответ');
  assert.deepEqual(who.data.friends.map((p) => p.id), [B]);
  assert.deepEqual(who.data.guild.map((p) => p.id), [C], 'друг в гильдии — только среди друзей');
  assert.equal(who.data.guild[0].why, 'У этого игрока уже есть стартовый набор');
  assert.equal(who.data.friends[0].why, undefined);
  const byId = await call(A, 'gift/who', { pack: 'p50', q: String(C) });
  assert.deepEqual(byId.data.list.map((p) => p.id), [C]);
  assert.equal(byId.data.list[0].why, undefined, 'искры подарить можно и тому, у кого стартовый есть');
  assert.deepEqual((await call(A, 'gift/who', { pack: 'p50', q: '@meili_TG' })).data.list.map((p) => p.id), [B], '@ник в Telegram — без учёта регистра');
  assert.deepEqual((await call(A, 'gift/who', { pack: 'p50', q: 'мей' })).data.list.map((p) => p.id).sort(), [B, C].sort(), 'начало ника');
  const self = (await call(A, 'gift/who', { pack: 'p50', q: String(A) })).data.list[0];
  assert.equal(self.why, 'Себе подарок не отправить — купи в магазине');
  assert.deepEqual((await call(A, 'gift/who', { pack: 'p50', q: '100%_' })).data.list, [], 'знаки LIKE — буквально');
  assert.equal((await call(A, 'gift/who', { pack: 'nope' })).ok, false);
  assert.equal((await call(A, 'gift/who', { pack: ['p50'] })).ok, false, 'набор — только строкой');
});

test('подарок искр (тестовая покупка): у дарителя не меняется ничего, кроме журнала; получатель забирает в почте без ×2', async () => {
  const { db, call, edit } = setup();
  await call(A, 'me'); await call(B, 'me');
  edit(A, (u) => { u.nick = 'Даритель'; });
  db.prepare('UPDATE users SET nick = ? WHERE id = ?').run('Даритель', A);
  const a0 = loadUser(db, A), b0 = loadUser(db, B);
  const r = await call(A, 'stars/dev-buy', { pack: 'p250', to: B });
  assert.ok(r.ok, r.error);
  assert.deepEqual({ gift: r.data.gift, to: r.data.to.id }, { gift: true, to: B });
  const a1 = loadUser(db, A);
  assert.equal(a1.iskry, a0.iskry, 'дарителю искры не пришли');
  assert.deepEqual(a1.purchases.first, a0.purchases.first, 'его ×2 первой покупки не потрачено');
  assert.equal(a1.purchases.totalStars, pack('p250').stars, 'звёзды — его');
  assert.equal(r.me.paid, pack('p250').stars);
  // у получателя — письмо и плашка
  const me = (await call(B, 'me')).me;
  assert.equal(me.mail.top.raw, 'Подарок от Даритель');
  assert.deepEqual(me.mail.top.gift, { from: 'Даритель', pack: 'p250' });
  const inbox = await call(B, 'duel/inbox');
  assert.equal(inbox.data.mail.top.id, me.mail.top.id, 'опрос тоже приносит новое письмо');
  const L = await giftLetter(call, B);
  assert.equal(L.raw.from, 'Даритель');
  assert.match(L.raw.body, /^Даритель дарит тебе 3\s900 искр\./);
  assert.deepEqual(L.reward, { gift: true, pack: 'p250', iskry: pack('p250').iskry });
  assert.ok(L.expiresAt - Date.now() > 365 * DAY, 'подарок за звёзды не сгорает');
  const got = await call(B, 'mail/claim', { id: L.id });
  assert.ok(got.ok, got.error);
  const b1 = loadUser(db, B);
  assert.equal(b1.iskry, b0.iskry + pack('p250').iskry, 'ровно набор, без ×2');
  assert.deepEqual(b1.purchases.first, b0.purchases.first, 'и его ×2 не тронуто');
  assert.equal((await call(B, 'mail/claim', { id: L.id })).ok, false, 'второй раз — нет');
  // английскому получателю — текст письма по-английски
  const en = (await call(B, 'mail', {}, 'en')).data.list.find((m) => m.id === L.id);
  assert.equal(en.raw.title, 'A gift from Даритель');
  assert.match(en.raw.body, /^Даритель gives you 3,900 sparks\./);
  // журнал — с получателем
  const t = db.prepare("SELECT kind, gift_to, details FROM transactions WHERE user_id = ? AND service = 'p250'").get(A);
  assert.equal(t.kind, 'test');
  assert.equal(t.gift_to, B);
  assert.equal(JSON.parse(t.details).gift.to, B);
  const row = db.prepare('SELECT gift_to, gift_mail, iskry FROM purchases WHERE user_id = ?').get(A);
  assert.deepEqual({ ...row }, { gift_to: B, gift_mail: L.id, iskry: pack('p250').iskry });
});

test('подарок стартового набора: пока ждёт в почте — получателю его не купить и не подарить ещё раз; забрал — тянка на выбор и автобой', async () => {
  const { db, call } = setup();
  for (const id of [A, B, C]) await call(id, 'me');
  assert.ok((await call(A, 'stars/dev-buy', { pack: 'starter', to: B })).ok);
  assert.ok(!(await call(B, 'shop')).data.packs.some((p) => p.starter), 'в магазине получателя стартового больше нет');
  assert.equal((await call(B, 'shop')).data.gifts.find((p) => p.starter).mine, 'mail');
  assert.equal((await call(B, 'stars/dev-buy', { pack: 'starter' })).error, 'Этот набор недоступен');
  assert.equal((await call(C, 'stars/dev-buy', { pack: 'starter', to: B })).error, 'У этого игрока уже есть стартовый набор');
  assert.ok((await call(A, 'stars/dev-buy', { pack: 'starter', to: C })).ok, 'даритель может дарить стартовый и другим');
  assert.ok((await call(A, 'shop')).data.packs.some((p) => p.starter), 'а свой стартовый у дарителя на месте');
  const L = await giftLetter(call, B);
  assert.deepEqual(L.reward, { gift: true, pack: 'starter', iskry: pack('starter').iskry, pick: { rarity: 'legendary', n: 1 }, starter: true, ticketsVerse: pack('starter').ticketsVerse });
  const b0 = loadUser(db, B);
  const r = await call(B, 'mail/claim', { id: L.id });
  assert.ok(r.ok, r.error);
  assert.equal(r.data.got.picks.length, 1);
  assert.equal(r.data.got.autoBattle, true);
  const b1 = loadUser(db, B);
  assert.equal(b1.iskry, b0.iskry + pack('starter').iskry);
  assert.equal(b1.tickets.verse, b0.tickets.verse + pack('starter').ticketsVerse, 'крутки стартового набора (25.11.2026)');
  assert.equal(b1.purchases.starter, true);
  assert.equal(r.me.autoBattle, true);
  assert.equal(b1.claims.at(-1).rarity, 'legendary');
  assert.equal(b1.claims.at(-1).source, `mail-${L.id}`);
  assert.ok(!(await call(B, 'shop')).data.packs.some((p) => p.starter));
});

test('подарок «Блеска» — сразу бонус дня, второй — дни сверх оплаченных; премиум-пропуск — если премиума этого сезона нет', async () => {
  const { db, call, edit } = setup();
  for (const id of [A, B]) await call(id, 'me');
  assert.ok((await call(A, 'stars/dev-buy', { pack: 'sub', to: B })).ok);
  assert.ok((await call(A, 'stars/dev-buy', { pack: 'sub', to: B })).ok, '«Блеск» можно дарить и тому, у кого он есть');
  const [L2, L1] = (await call(B, 'mail')).data.list.filter((m) => m.reward?.pack === 'sub');
  assert.deepEqual(L1.reward, { gift: true, pack: 'sub', subDays: SUB.days });
  const before = loadUser(db, B);
  const r = await call(B, 'mail/claim', { id: L1.id });
  assert.ok(r.ok, r.error);
  let after = loadUser(db, B);
  assert.ok(Math.abs(after.sub.until - (Date.now() + SUB.days * DAY)) < 1000, '«Блеск» на 30 дней');
  assert.equal(r.data.got.subDays, SUB.days);
  assert.equal(r.data.got.iskry, SUB.dailyIskry);
  assert.equal(after.iskry, before.iskry + SUB.dailyIskry, 'бонус дня — сразу');
  assert.equal(r.me.sub.active, true);
  const was = after.sub.until;
  assert.ok((await call(B, 'mail/claim', { id: L2.id })).ok);
  after = loadUser(db, B);
  assert.equal(after.sub.until, was + SUB.days * DAY, 'второй подарок — дни сверх оплаченных');
  assert.equal(after.iskry, before.iskry + SUB.dailyIskry, 'бонус дня — один раз в день');
  let L;
  // пропуск
  assert.ok((await call(A, 'stars/dev-buy', { pack: 'pass', to: B })).ok);
  assert.equal((await call(A, 'stars/dev-buy', { pack: 'pass', to: B })).error, 'У этого игрока уже есть премиум-пропуск этого сезона', 'пропуск уже ждёт');
  assert.ok(!(await call(B, 'shop')).data.packs.some((p) => p.pass), 'себе — тоже нет, пока ждёт');
  L = (await call(B, 'mail')).data.list.find((m) => m.reward?.pack === 'pass');
  // премиум этого сезона появился другим путём — подарок ждёт следующего сезона, «Забрать всё» его не трогает
  edit(B, (u) => { u.season.premium = true; });
  const view = (await call(B, 'mail')).data.list.find((m) => m.id === L.id);
  assert.match(view.wait, /забери подарок в следующем сезоне/);
  assert.equal((await call(B, 'mail/claim', { id: L.id })).ok, false);
  assert.equal((await call(B, 'mail/claim-all')).error, 'Нечего забирать');
  edit(B, (u) => { u.season.premium = false; });
  const ok = await call(B, 'mail/claim', { id: L.id });
  assert.ok(ok.ok, ok.error);
  assert.equal(ok.data.got.pass, true);
  assert.equal(loadUser(db, B).season.premium, true);
  assert.equal((await call(A, 'stars/dev-buy', { pack: 'pass', to: B })).error, 'У этого игрока уже есть премиум-пропуск этого сезона');
});

test('подарок: себе, несуществующему, мимо цены — нельзя; «Блеск» и искры — любому', async () => {
  const { call, pre } = setup();
  for (const id of [A, B]) await call(id, 'me');
  assert.equal((await call(A, 'stars/dev-buy', { pack: 'p50', to: A })).error, 'Себе подарок не отправить — купи в магазине');
  assert.equal((await call(A, 'stars/dev-buy', { pack: 'p50', to: 123456789 })).error, 'Игрок не найден');
  assert.equal((await call(A, 'stars/dev-buy', { pack: 'p50', to: 'x' })).error, 'Игрок не найден');
  assert.equal((await call(A, 'stars/dev-buy', { pack: 'p50', to: [B] })).error, 'Игрок не найден');
  assert.equal((await pre(A, 'p50', A)).ok, false);
  assert.equal((await pre(A, 'p50', B, 'q2', 1)).error_message, 'Цена набора изменилась — открой магазин заново');
  assert.equal((await pre(A, 'p50', B, 'q3')).ok, true);
  assert.equal((await pre(B, 'p50', A, 'q4')).ok, true);
});

test('подарок через бота: проверка перед списанием, метка «идёт оплата» у получателя, письмо, сообщения; повтор платежа — ничего', async () => {
  const { db, call, calls, events, pre, pay, edit } = setup();
  for (const id of [A, B]) await call(id, 'me');
  edit(A, (u) => { u.nick = 'Даритель'; });
  db.prepare('UPDATE users SET nick = ? WHERE id = ?').run('Даритель', A);
  edit(B, (u) => { u.nick = 'Получатель'; });
  db.prepare('UPDATE users SET nick = ? WHERE id = ?').run('Получатель', B);
  assert.deepEqual(await pre(A, 'starter', B, 'qa'), { pre_checkout_query_id: 'qa', ok: true });
  // пока идёт оплата подарка, сам получатель стартовый не оплатит (и наоборот)
  const own = await pre(B, 'starter', undefined, 'qb');
  assert.equal(own.ok, false);
  assert.equal(own.error_message, 'Оплата этого набора уже идёт — попробуй через пару минут');
  await pay(A, 'starter', B, 'ch-gift-1');
  assert.equal(loadUser(db, B).purchases.hold?.starter, undefined, 'метка снята');
  const msg = calls.filter((c) => c.method === 'sendMessage').pop();
  assert.equal(msg.body.chat_id, A);
  assert.equal(msg.body.text, 'Готово: стартовый набор в подарок для Получатель. Подарок уже в почте игры получателя.');
  assert.deepEqual(events.map((e) => [e.id, e.kind]), [[B, 'sgift']]);
  assert.equal(events[0].text, 'Даритель дарит тебе стартовый набор — подарок ждёт в почте игры');
  assert.ok(await giftLetter(call, B));
  await pay(A, 'starter', B, 'ch-gift-1');
  assert.equal((await call(B, 'mail')).data.list.filter((m) => m.reward?.pack).length, 1, 'тот же платёж — одно письмо');
  assert.equal(events.length, 1);
  // второй стартовый тому же — до списания
  assert.equal((await pre(A, 'starter', B, 'qc')).error_message, 'У этого игрока уже есть стартовый набор');
  const t = db.prepare('SELECT kind, gift_to FROM transactions WHERE charge_id = ?').get('ch-gift-1');
  assert.deepEqual({ ...t }, { kind: 'payment', gift_to: B });
  // отчёт «Оплаты» и покупки в админке — с получателем
  assert.equal(paymentsReport(db).recent[0].label, 'Подарок: Стартовый набор → Получатель');
  assert.equal(purchasesOf(db, A)[0].label, 'Подарок: Стартовый набор → Получатель');
  assert.equal(purchasesOf(db, A)[0].giftClaimed, false);
});

test('подарок: возврат звёзд — не забранное письмо отзывается, забранное снимается у получателя', async () => {
  const { db, call, calls, pay, edit } = setup();
  for (const id of [OWNER, A, B]) await call(id, 'me');
  await pay(A, 'starter', B, 'ch-st');
  await pay(A, 'p500', B, 'ch-500');
  await pay(A, 'sub', B, 'ch-sub');
  // стартовый — не забран: письмо отзывается, набор снова в продаже у получателя
  let r = await call(OWNER, 'admin/refund', { charge: 'ch-st' });
  assert.ok(r.ok, r.error);
  assert.match(r.data.text, /письмо-подарок отозвано/);
  assert.ok(!(await call(B, 'mail')).data.list.some((m) => m.reward?.pack === 'starter'));
  assert.ok((await call(B, 'shop')).data.packs.some((p) => p.starter));
  // искры и «Блеск» забраны — снимаются у получателя
  edit(B, (u) => { u.iskry = 100; });
  const claimed = await call(B, 'mail/claim-all');
  assert.ok(claimed.ok, claimed.error);
  assert.deepEqual(claimed.data.got.packs.sort(), ['p500', 'sub']);
  const subUntil = loadUser(db, B).sub.until;
  r = await call(OWNER, 'admin/refund', { charge: 'ch-500' });
  assert.match(r.data.text, /у получателя −8\s250 искр/);
  r = await call(OWNER, 'admin/refund', { charge: 'ch-sub' });
  assert.match(r.data.text, /у получателя «Блеск»/);
  assert.ok(loadUser(db, B).sub.until <= Math.max(Date.now(), subUntil - SUB.days * DAY) + 5);
  assert.ok(!calls.some((c) => c.method === 'editUserStarSubscription'), 'подарок «Блеска» — не подписка, отменять нечего');
  assert.equal(calls.filter((c) => c.method === 'refundStarPayment').length, 3);
  assert.equal(loadUser(db, A).purchases.totalStars, 0);
  const refunds = db.prepare("SELECT gift_to FROM transactions WHERE kind = 'refund'").all();
  assert.deepEqual(refunds.map((x) => x.gift_to), [B, B, B]);
});

test('подарок: забранный стартовый при возврате снимается вместе с невыбранной тянкой', async () => {
  const { db, call, pay } = setup();
  for (const id of [OWNER, A, B]) await call(id, 'me');
  await pay(A, 'starter', B, 'ch-st2');
  const L = await giftLetter(call, B);
  assert.ok((await call(B, 'mail/claim', { id: L.id })).ok);
  const r = await call(OWNER, 'admin/refund', { charge: 'ch-st2' });
  assert.match(r.data.text, /у получателя набор снят вместе с невыбранной тянкой/);
  const b = loadUser(db, B);
  assert.equal(b.purchases.starter, false);
  assert.ok(!b.claims.some((c) => c.source === `mail-${L.id}`));
});

test('подарок: счёт Telegram — получатель в payload, «Блеск» в подарок не подписка', async () => {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1', BOT_TOKEN: 'test:token' } });
  const call = (uid, name, body = {}) => api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
  await call(A, 'me'); await call(B, 'me');
  db.prepare('UPDATE users SET nick = ? WHERE id = ?').run('Получатель', B);
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { sent.push(JSON.parse(init.body)); return { json: async () => ({ ok: true, result: 'https://t.me/$inv' }) }; };
  try {
    const r = await call(A, 'stars/invoice', { pack: 'sub', to: B });
    assert.equal(r.data.link, 'https://t.me/$inv');
    assert.deepEqual(JSON.parse(sent[0].payload), { u: A, p: 'sub', g: B });
    assert.equal(sent[0].subscription_period, undefined, 'подарок — разовая оплата');
    assert.equal(sent[0].title, 'Подарок для Получатель');
    assert.equal(sent[0].prices[0].amount, pack('sub').stars);
    await call(A, 'stars/invoice', { pack: 'sub' });
    assert.equal(sent[1].subscription_period, 30 * 86400, 'себе — по-прежнему подписка');
    await assert.rejects(call(A, 'stars/invoice', { pack: 'p50', to: A }), /Себе подарок не отправить/);
  } finally {
    globalThis.fetch = realFetch;
  }
});
