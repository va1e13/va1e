// Акция «Дары Тейвата» (03.12.2026, хозяин игры: «давай сделаем новую акцию под выход баннера и вселенной геншина»; 04.12.2026:
// «давай сделаем за 4000 звезд добавим 1 случайную золотую вещь для тянки сделаем 6х выгоду», «сделай еще 6 стикеров рамку
// титул фон профиля и подиума в стилистике геншина», потом «давай сделаем поменьше ресурсов просто тогда и включим цену вещи
// рамки и всего остального оставя 6х», а когда осколок Mythic в Лавке подорожал до 8 000 («давай поднимем цену на мифик в
// магазине до 8000»), — «сделай х6 акцию 3 полных мифика на выбор и остаток влей в другие ресы», следом —
// «давай 350 круток и 75000 искр», «хотя оставь 100к искр»; server/config.js STARS_PACKS — набор с deal, pick.verse, item, looks и looksStars):
// 3 Mythic «Геншина» на выбор (выбрать можно только Райдэн, Царицу и Арлекино — и себе, и в подарке), 350 круток баннера,
// 100 000 искр, 500 эссенции, золотая вещь наугад (+10%) и набор украшений (рамка, титул «Путешественница», фон профиля,
// витрина, шесть живых стикеров) за 4 000 звёзд — ×5,67 к самому выгодному набору искр вместе с ценой вещи и украшений,
// на карточке ×6 (прежний состав — 9 Mythic, 300 круток, 45 000 искр, 300 эссенции — по новой цене Mythic дал бы ×8). Неделя 04.12.2026 00:00 — 11.12.2026 00:00 МСК, когда идёт баннер «Геншин Импакт». Часы —
// подменные (Date.now): тест не зависит от того, когда его запускают.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { handlePaymentUpdate, packValue, dealOn, dealText } from '../server/game/payments.js';
import { randomItem } from '../server/game/items.js';
import { STARS_PACKS, ITEMS, RARITY, STAR_BONUS, SHOP } from '../server/config.js';
import { POOL_ALL, activeBanners, ITEM_KINDS } from '../server/cards.js';
import { LOOK_SETS, EMOTE_PACKS } from '../public/cosmetics.js';
import { trText } from '../server/i18n.js';

const OWNER = 9601, A = 9602, B = 9603;
const DEAL = STARS_PACKS.find((p) => p.id === 'teyvat');
const GOTH = STARS_PACKS.find((p) => p.id === 'goth');
const HOUR = 3600e3;
const GENSHIN_MYTHIC = POOL_ALL.filter((c) => c.verse === 'genshin' && c.rarity === 'mythic').map((c) => c.id).sort();
const OTHER_MYTHIC = POOL_ALL.find((c) => c.verse !== 'genshin' && c.rarity === 'mythic').id;
const L = LOOK_SETS.teyvat;
const KIND_RU = Object.fromEntries(ITEM_KINDS.map((k) => [k, ITEMS.kinds[k].name]));
const KINDS_RU = Object.values(KIND_RU).join('|'), KINDS_EN = ITEM_KINDS.map((k) => trText(KIND_RU[k])).join('|');

const lookState = (u) => ({ frame: u.profile.frames.includes(L.frame), title: u.profile.titles.includes(L.title), bg: (u.profile.bgs || []).includes(L.bg),
  stage: (u.profile.stages || []).includes(L.stage), emotes: (u.profile.emotes || []).includes(L.emotes) });
const ALL = { frame: true, title: true, bg: true, stage: true, emotes: true };
const NONE = { frame: false, title: false, bg: false, stage: false, emotes: false };
// золотых вещей (качество 3) у игрока — всех видов вместе
const gold = (u) => ITEM_KINDS.reduce((s, k) => s + (u.items?.[k]?.[2] || 0), 0);
const goldKinds = (u) => ITEM_KINDS.filter((k) => u.items?.[k]?.[2] > 0);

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

test('«Дары Тейвата»: состав, ×6 вместе с ценой вещи и украшений, неделя сразу после «Сладкой тьмы» — когда идёт баннер «Геншина»', () => {
  assert.ok(DEAL, 'набор акции есть');
  assert.deepEqual({ stars: DEAL.stars, picks: DEAL.picks, pick: DEAL.pick, iskry: DEAL.iskry, tickets: DEAL.ticketsVerse, essence: DEAL.essence, item: DEAL.item, looksStars: DEAL.looksStars, rub: DEAL.rub, usd: DEAL.usd },
    { stars: 4000, picks: 3, pick: { rarity: 'mythic', verse: 'genshin', full: true }, iskry: 100000, tickets: 350, essence: 500, item: { q: 3, value: 8000 }, looksStars: 2000, rub: 7279, usd: 88.79 });
  assert.equal(DEAL.looks, L, 'украшения — набор LOOK_SETS.teyvat');
  assert.deepEqual(L, { name: 'Дары Тейвата', frame: 'look-teyvat', title: 'teyvat', bg: 'teyvat', stage: 'teyvat', emotes: 'teyvat' });
  assert.equal(EMOTE_PACKS.teyvat.ids.length, 6, 'шесть стикеров');
  assert.ok(!EMOTE_PACKS.teyvat.still, 'стикеры живые (Kling)');
  assert.equal(ITEMS.pct[DEAL.item.q - 1], 0.1, 'вещь — золотая, +10%');
  assert.equal(DEAL.exclusive, undefined, 'плашки «больше не вернётся» нет: хозяин игры её не просил');
  assert.deepEqual(GENSHIN_MYTHIC, ['genshin-1', 'genshin-2', 'genshin-3'], 'Mythic «Геншина» — Райдэн, Царица, Арлекино');
  // выгода (04.12.2026, хозяин игры: «включим цену вещи рамки и всего остального оставя 6х»): искры, тянки по цене Лавки, крутки,
  // эссенция — и ещё украшения и вещь
  const best = Math.max(...STARS_PACKS.filter((p) => p.iskry && !p.once && !p.sub && !p.pass && !p.deal).map((p) => p.iskry / p.stars));
  assert.equal(best, 19.2, 'самый выгодный набор искр — 48 000 за 2 500 звёзд');
  // украшения — по цене такого же набора в магазине: «Сладкая тьма» (рамка, титул, фон профиля, витрина, шесть живых стикеров)
  // за 2 000 звёзд, по самому выгодному набору — 38 400 искр
  assert.equal(DEAL.looksStars, GOTH.stars);
  assert.deepEqual(Object.keys(GOTH.looks).sort(), Object.keys(L).sort(), 'у «Сладкой тьмы» — тот же состав украшений');
  // вещь — по силе, которую она даёт: вес её характеристики в силе карты (ITEMS.rating, cards.js itemWeight) × её процент, в
  // среднем по четырём видам (вид выпадает наугад) — ≈ +2,5% у +10%; 1% силы — по цене звёзд Mythic в Лавке: звёзды со 2-й по
  // 5-ю — 8 осколков по 8 000 искр за +20% Красоты, 3 200 искр за 1%. Золотая — ≈ 8 000 искр (до тысяч)
  const w = ITEM_KINDS.reduce((s, k) => s + ITEMS.rating[ITEMS.kinds[k].stat], 0) / ITEM_KINDS.length;
  const st = RARITY.mythic.stars, perPct = st.reduce((a, b) => a + b, 0) * RARITY.mythic.buy / (st.length * STAR_BONUS * 100);
  assert.equal(perPct, 3200);
  assert.equal(DEAL.item.value, Math.round(ITEMS.pct[DEAL.item.q - 1] * 100 * w * perPct / 1000) * 1000);
  // тянки — по цене осколка Mythic в Лавке (Mythic дня): 8 000 с 04.12.2026
  assert.equal(RARITY.mythic.buy, SHOP.weeklyMythic);
  // 100 000 + 3 × 6 × 8 000 + 350 × 200 + 500 × 150 + 38 400 + 8 000 (прежний состав по цене Mythic 8 000 — 628 400, ×8;
  // с 500 крутками — 465 400, ×6,06)
  assert.equal(packValue(DEAL), 435400);
  const x = packValue(DEAL) / DEAL.stars / best;
  assert.ok(x >= 5.6 && x < 5.7, `выгода ×${x.toFixed(2)}`);
  assert.equal(Math.round(x), 6, 'на карточке — «выгоднее наборов ×6» (×5,67, xOf округляет)');
  assert.equal(DEAL.deal.from, Date.UTC(2026, 11, 3, 21), '04.12.2026 00:00 МСК');
  assert.equal(DEAL.deal.to - DEAL.deal.from, 7 * 24 * HOUR, 'неделя');
  assert.equal(DEAL.deal.from, GOTH.deal.to, 'начинается, когда кончается «Сладкая тьма»');
  for (const t of [DEAL.deal.from, DEAL.deal.to - HOUR]) assert.ok(activeBanners(t).some((b) => b.verse === 'genshin'), 'вся неделя — при баннере «Геншина»');
  // в один момент — одна акция
  for (const t of [DEAL.deal.from - 1, DEAL.deal.from, DEAL.deal.to - 1]) assert.ok(STARS_PACKS.filter((p) => dealOn(p, t)).length <= 1);
});

test('вещь наугад: вид — любой из четырёх поровну, качество — набора', () => {
  assert.deepEqual(randomItem(3, () => 0), { kind: ITEM_KINDS[0], q: 3 });
  assert.deepEqual(randomItem(3, () => 0.9999), { kind: ITEM_KINDS[ITEM_KINDS.length - 1], q: 3 });
  const seen = new Set(Array.from({ length: ITEM_KINDS.length }, (_, i) => randomItem(3, () => (i + 0.5) / ITEM_KINDS.length).kind));
  assert.equal(seen.size, ITEM_KINDS.length, 'каждый вид выпадает');
});

test('«Дары Тейвата»: в магазине только в свою неделю; на карточке — тянки «Геншина», вещь и украшения', async () => {
  try {
    const { call } = setup();
    clock(DEAL.deal.from - HOUR);
    await call(A, 'me');
    assert.ok(!(await call(A, 'shop')).data.packs.some((p) => p.id === DEAL.id), 'до начала — нет');
    clock(DEAL.deal.from + HOUR);
    const card = (await call(A, 'shop')).data.packs.find((p) => p.id === DEAL.id);
    assert.ok(card, 'в неделю акции — есть');
    assert.deepEqual({ name: card.name, picks: card.picks, pick: card.pick, value: card.value, double: card.double, to: card.deal.to, item: card.item, looks: card.looks, tickets: card.ticketsVerse, essence: card.essence },
      { name: 'Дары Тейвата', picks: 3, pick: DEAL.pick, value: 435400, double: false, to: DEAL.deal.to, item: { q: 3 }, looks: L, tickets: 350, essence: 500 });
    // подарить можно — та же карточка в «В подарок»
    assert.ok((await call(A, 'shop')).data.gifts.some((p) => p.id === DEAL.id && p.item?.q === 3));
    clock(DEAL.deal.to);
    assert.ok(!(await call(A, 'shop')).data.packs.some((p) => p.id === DEAL.id), 'после конца — нет');
    assert.equal((await call(A, 'stars/dev-buy', { pack: DEAL.id })).error, 'Акция уже закончилась');
  } finally { restore(); }
});

test('«Дары Тейвата»: покупка — 3 Mythic на выбор только из «Геншина», искры без ×2, крутки, эссенция, золотая вещь, украшения; текст бота', async () => {
  try {
    const { db, call, pre, pay, calls } = setup();
    clock(DEAL.deal.from + HOUR);
    await call(A, 'me');
    const a0 = loadUser(db, A);
    assert.deepEqual(lookState(a0), NONE);
    assert.equal(gold(a0), 0);
    assert.equal((await pre(A, 'q1')).ok, true);
    await pay(A, 'ch-teyvat-1');
    const a1 = loadUser(db, A);
    assert.equal(a1.iskry, a0.iskry + DEAL.iskry, 'искры ровно набора, без ×2');
    assert.equal(a1.tickets.verse, a0.tickets.verse + DEAL.ticketsVerse);
    assert.equal(a1.essence, (a0.essence || 0) + DEAL.essence);
    assert.equal(a1.purchases.deals[DEAL.id], true);
    assert.deepEqual(lookState(a1), ALL, 'украшения — у игрока');
    assert.equal(gold(a1), 1, 'одна золотая вещь');
    const [kind] = goldKinds(a1);
    // какая вещь выпала — в журнале транзакций (по нему возврат снимет именно её)
    const det = JSON.parse(db.prepare(`SELECT details FROM transactions WHERE charge_id = 'ch-teyvat-1' AND kind = 'payment'`).get().details);
    assert.deepEqual(det.items, [{ kind, q: 3 }]);
    const mine = a1.claims.filter((c) => c.source === `buy-${DEAL.id}`);
    assert.equal(mine.length, 3);
    assert.ok(mine.every((c) => c.rarity === 'mythic' && c.full && c.verse === 'genshin'));
    const text = calls.filter((c) => c.method === 'sendMessage').pop().body.text;
    assert.equal(text, `Готово: «Дары Тейвата» — 3 Mythic из «Геншин Импакт» на выбор, 100 000 искр, 350 круток баннера, 500 эссенции, случайная золотая вещь +10%, рамка профиля, титул «Путешественница», фон профиля, витрина и 6 живых эмодзи. Выпала вещь: ${KIND_RU[kind]} +10%. Тянок выбери в игре, украшения надень в окне «Профиль».`);
    // выбор: в списке — только три Mythic «Геншина»; чужую Mythic не взять, одну и ту же дважды — можно
    const claims = (await call(A, 'me')).me.claims.filter((c) => c.source === `buy-${DEAL.id}`);
    for (const c of claims) assert.deepEqual([...c.options].sort(), GENSHIN_MYTHIC);
    assert.match((await call(A, 'claim/resolve', { claimId: claims[0].id, cardId: OTHER_MYTHIC })).error, /только для тянок/);
    assert.ok((await call(A, 'claim/resolve', { claimId: claims[0].id, cardId: 'genshin-1' })).ok);
    assert.ok((await call(A, 'claim/resolve', { claimId: claims[1].id, cardId: 'genshin-1' })).ok, 'та же тянка — её копии в звёзды');
    assert.ok(loadUser(db, A).cards['genshin-1']?.u, 'Райдэн открыта');
    // вещь можно надеть на тянку
    const w = await call(A, 'item/wear', { card: 'genshin-1', kind, q: 3 });
    assert.ok(w.ok, w.error);
    assert.equal(loadUser(db, A).cards['genshin-1'].it[kind], 3);
    // второй раз — нельзя
    assert.equal((await call(A, 'stars/dev-buy', { pack: DEAL.id })).error, 'Этот набор недоступен', 'один на игрока');
  } finally { restore(); }
});

test('«Дары Тейвата»: возврат своей покупки снимает и надетую золотую вещь, и украшения', async () => {
  try {
    const { db, call } = setup();
    clock(DEAL.deal.from + HOUR);
    for (const id of [OWNER, A]) await call(id, 'me');
    const a0 = loadUser(db, A);
    assert.ok((await call(A, 'stars/dev-buy', { pack: DEAL.id })).ok);
    const [kind] = goldKinds(loadUser(db, A));
    const c0 = (await call(A, 'me')).me.claims.find((c) => c.source === `buy-${DEAL.id}`);
    assert.ok((await call(A, 'claim/resolve', { claimId: c0.id, cardId: 'genshin-2' })).ok);
    assert.ok((await call(A, 'item/wear', { card: 'genshin-2', kind, q: 3 })).ok, 'надета');
    assert.ok((await call(A, 'profile', { frame: L.frame, title: L.title, bg: L.bg, stage: L.stage })).ok, 'украшения надеты');
    const charge = db.prepare('SELECT charge_id FROM purchases WHERE user_id = ? AND pack = ?').get(A, DEAL.id).charge_id;
    const back = await call(OWNER, 'admin/refund', { charge });
    assert.ok(back.ok, back.error);
    assert.match(back.data.text, new RegExp(`−${KIND_RU[kind]} \\+10%`));
    assert.match(back.data.text, /украшения сняты/);
    assert.match(back.data.text, /невыбранных тянок снято: 2/, 'из трёх выбрана одна');
    const a1 = loadUser(db, A);
    assert.equal(gold(a1), 0, 'вещи нет');
    assert.equal(a1.cards['genshin-2'].it?.[kind], undefined, 'с тянки снята');
    assert.deepEqual(lookState(a1), NONE);
    assert.deepEqual([a1.profile.frame, a1.profile.title, a1.profile.bg, a1.profile.stage], [null, 'snack', null, null]);
    assert.equal(a1.iskry, a0.iskry);
    assert.equal(a1.essence || 0, a0.essence || 0);
    assert.equal(a1.tickets.verse, a0.tickets.verse);
    assert.equal(a1.purchases.deals[DEAL.id], undefined);
    assert.ok(a1.cards['genshin-2']?.u, 'выбранная тянка остаётся — как у стартового набора');
  } finally { restore(); }
});

test('«Дары Тейвата» в подарок: вещь выпадает при оплате и названа в письме; забрал — всё у получателя; возврат снимает', async () => {
  try {
    const { db, call } = setup();
    clock(DEAL.deal.from + HOUR);
    for (const id of [OWNER, A, B]) await call(id, 'me');
    const r = await call(A, 'stars/dev-buy', { pack: DEAL.id, to: B });
    assert.ok(r.ok, r.error);
    assert.equal(gold(loadUser(db, A)), 0, 'у покупателя вещи нет');
    const Lm = (await call(B, 'mail')).data.list.find((m) => m.reward?.pack === DEAL.id);
    const it = Lm.reward.item;
    assert.ok(ITEM_KINDS.includes(it?.kind) && it.q === 3, 'в письме — готовая золотая вещь');
    assert.deepEqual(Lm.reward, { gift: true, pack: DEAL.id, iskry: 100000, pick: { rarity: 'mythic', n: 3, verse: 'genshin' }, ticketsVerse: 350, essence: 500,
      looks: L, item: it, deal: true });
    const row = db.prepare('SELECT body, body_en FROM mail WHERE id = ?').get(Lm.id);
    // в тексте письма пробел в числах обычный: письмо чистит текст при записи (как у прежних акций)
    assert.equal(row.body.split('\n')[1], `Внутри — 3 Mythic из «Геншин Импакт» на выбор, 100 000 искр, 350 круток баннера, 500 эссенции, золотая вещь «${KIND_RU[it.kind]} +10%» и пять украшений навсегда: рамка профиля, титул «Путешественница», фон профиля, витрина и живые эмодзи. Тянок выберешь, когда заберёшь, украшения наденешь в окне «Профиль».`);
    assert.match(row.body_en, new RegExp(`gives you the “Gifts of Teyvat”\\.\\nInside: 3 Genshin Impact Mythic waifus of your choice, 100,000 sparks, 350 banner pulls, 500 essence, a gold item “(${KINDS_EN}) \\+10%” and five cosmetics forever: a profile frame, the “Traveler” title,`));
    assert.match(row.body_en, new RegExp(`“${trText(KIND_RU[it.kind])} \\+10%”`), 'вид вещи в английском — тот же');
    const got = await call(B, 'mail/claim', { id: Lm.id });
    assert.ok(got.ok, got.error);
    assert.equal(got.data.got.picks.length, 3);
    assert.deepEqual(got.data.got.items, [it]);
    assert.deepEqual(Object.keys(got.data.got.looks).sort(), ['bg', 'emotes', 'frame', 'stage', 'title']);
    const b1 = loadUser(db, B);
    assert.deepEqual(goldKinds(b1), [it.kind]);
    assert.deepEqual(lookState(b1), ALL);
    const mine = b1.claims.filter((c) => c.source === `mail-${Lm.id}`);
    assert.equal(mine.length, 3);
    assert.ok(mine.every((c) => c.rarity === 'mythic' && c.full && c.verse === 'genshin'), 'подарок — тоже только «Геншин»');
    assert.match((await call(B, 'claim/resolve', { claimId: mine[0].id, cardId: OTHER_MYTHIC })).error, /только для тянок/);
    assert.equal(b1.purchases.deals[DEAL.id], true);
    // звёзды вернули — у получателя снимается та же вещь и украшения
    const charge = db.prepare('SELECT charge_id FROM purchases WHERE gift_to = ?').get(B).charge_id;
    const back = await call(OWNER, 'admin/refund', { charge });
    assert.ok(back.ok, back.error);
    assert.match(back.data.text, new RegExp(`у получателя −${KIND_RU[it.kind]} \\+10%`));
    const b2 = loadUser(db, B);
    assert.equal(gold(b2), 0);
    assert.deepEqual(lookState(b2), NONE);
    assert.equal(b2.purchases.deals[DEAL.id], undefined);
  } finally { restore(); }
});

test('«Дары Тейвата»: подарок, не забранный до возврата, — письмо отзывается, вещи ни у кого нет', async () => {
  try {
    const { db, call } = setup();
    clock(DEAL.deal.from + HOUR);
    for (const id of [OWNER, A, B]) await call(id, 'me');
    assert.ok((await call(A, 'stars/dev-buy', { pack: DEAL.id, to: B })).ok);
    const charge = db.prepare('SELECT charge_id FROM purchases WHERE gift_to = ?').get(B).charge_id;
    const back = await call(OWNER, 'admin/refund', { charge });
    assert.ok(back.ok, back.error);
    assert.match(back.data.text, /письмо-подарок отозвано/);
    assert.ok(!(await call(B, 'mail')).data.list.some((m) => m.reward?.pack === DEAL.id));
    assert.equal(gold(loadUser(db, B)) + gold(loadUser(db, A)), 0);
  } finally { restore(); }
});

test('«Дары Тейвата»: тексты счёта Telegram — не длиннее 255 знаков и переводятся целиком', () => {
  const t = dealText(DEAL);
  assert.equal(t, '3 Mythic из «Геншин Импакт» на выбор, 100 000 искр, 350 круток баннера, 500 эссенции, случайная золотая вещь +10%, рамка профиля, титул «Путешественница», фон профиля, витрина и 6 живых эмодзи');
  assert.equal(trText(t), '3 Genshin Impact Mythic of your choice, 100 000 sparks, 350 banner pulls, 500 essence, a random gold item +10%, a profile frame, the “Traveler” title, a profile background, a showcase and 6 animated emotes');
  // описание счёта — как в server/api.js stars/invoice: своя покупка и подарок; у Telegram предел — 255 знаков
  for (const s of [`${t} — акция недели, один на игрока`, `«${DEAL.name}»: ${t}. Придёт в почту игры`]) {
    assert.ok(s.length <= 255, `${s.length} знаков: ${s}`);
    const en = trText(s);
    assert.ok(!/[А-Яа-яЁё]/.test(en), `без русского: ${en}`);
    assert.ok(en.length <= 255, `${en.length} знаков: ${en}`);
  }
  // сообщение бота после оплаты — по-английски целиком, с видом вещи
  for (const k of ITEM_KINDS) {
    const en = trText(`Готово: «${DEAL.name}» — ${t}. Выпала вещь: ${KIND_RU[k]} +10%. Тянок выбери в игре, украшения надень в окне «Профиль».`);
    assert.ok(!/[А-Яа-яЁё]/.test(en), en);
    assert.match(en, new RegExp(`^Done: “Gifts of Teyvat” — .+\\. Your item: (${KINDS_EN}) \\+10%\\. Pick the waifus`));
  }
  // прежние акции — прежние шаблоны
  const snow = STARS_PACKS.find((p) => p.id === 'snow');
  assert.equal(trText(dealText(snow)), '5 Mythic of your choice, 75 000 sparks, 100 banner pulls and 300 essence');
  assert.match(trText(dealText(GOTH)), /^20 000 sparks, 100 essence, a profile frame, the “Lovely Darkness” title/);
});
