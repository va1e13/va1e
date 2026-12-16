// Акция «Сладкая тьма» (26.11.2026, server/config.js STARS_PACKS — набор с deal и looks; game/looks.js grantLooks, revokeLooks,
// emoteOk; каталог — public/cosmetics.js LOOK_SETS, PROFILE_BGS, SHOWCASES, EMOTE_PACKS): 2 000 звёзд — 20 000 искр, 100 эссенции
// и пять украшений навсегда (рамка, титул «Милая тьма», фон профиля, витрина, шесть живых эмодзи); неделя 27.11–03.12 по Москве; одна на
// игрока, подарком — одна на получателя; возврат снимает выданное и надетое. Фон и витрину видно в карточке игрока; эмоции набора
// в бою — только у владельца. Часы — подменные (Date.now): тест не зависит от того, когда его запускают.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openDb, loadUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { handlePaymentUpdate, packValue, dealOn } from '../server/game/payments.js';
import { emoteOk } from '../server/game/looks.js';
import { STARS_PACKS, TITLES, EMOTES } from '../server/config.js';
import { LOOK_SETS, PROFILE_BGS, SHOWCASES, EMOTE_PACKS } from '../public/cosmetics.js';

const OWNER = 9501, A = 9502, B = 9503, C = 9504;
const GOTH = STARS_PACKS.find((p) => p.id === 'goth');
const HOUR = 3600e3;
const ROOT = new URL('../public/', import.meta.url);
const has = (p) => fs.existsSync(new URL(p.replace(/^\//, '').replace(/\?.*$/, ''), ROOT));

const realNow = Date.now;
let at = GOTH.deal.from + HOUR;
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
    await handlePaymentUpdate(db, { pre_checkout_query: { id, from: { id: uid }, total_amount: GOTH.stars, invoice_payload: JSON.stringify({ u: uid, p: GOTH.id }) } }, bot, Date.now());
    return calls.filter((c) => c.method === 'answerPreCheckoutQuery').pop().body;
  };
  const pay = (uid, charge) => handlePaymentUpdate(db, { message: { chat: { id: uid }, from: { id: uid },
    successful_payment: { invoice_payload: JSON.stringify({ u: uid, p: GOTH.id }), telegram_payment_charge_id: charge, total_amount: GOTH.stars } } }, bot, Date.now());
  return { db, call, calls, pre, pay };
}
const L = LOOK_SETS.goth;
const lookState = (u) => ({ frame: u.profile.frames.includes(L.frame), title: u.profile.titles.includes(L.title), bg: (u.profile.bgs || []).includes(L.bg),
  stage: (u.profile.stages || []).includes(L.stage), emotes: (u.profile.emotes || []).includes(L.emotes) });
const ALL = { frame: true, title: true, bg: true, stage: true, emotes: true };
const NONE = { frame: false, title: false, bg: false, stage: false, emotes: false };

// состав и цена — по слову хозяина игры: «1250 звезд и добавь искр к нему» → «10000», потом «давай сделаем за 2000 звезд и 100
// эссенций добавим»; неделя, «Сладкая тьма» / «Милая тьма»
test('«Сладкая тьма»: состав, цена, неделя, картинки украшений на месте', () => {
  assert.ok(GOTH, 'набор акции есть');
  assert.deepEqual({ name: GOTH.name, stars: GOTH.stars, iskry: GOTH.iskry, essence: GOTH.essence, rub: GOTH.rub, usd: GOTH.usd },
    { name: 'Сладкая тьма', stars: 2000, iskry: 20000, essence: 100, rub: 3639, usd: 44.39 }); // 27.11: «сделай 20000 искр»
  assert.equal(GOTH.looks, L, 'украшения — общий набор cosmetics.js');
  assert.deepEqual({ ...L, name: undefined }, { name: undefined, frame: 'look-goth', title: 'goth', bg: 'goth', stage: 'goth', emotes: 'goth' });
  assert.equal(TITLES.goth, 'Милая тьма');
  assert.equal(EMOTE_PACKS.goth.ids.length, 6);
  assert.ok(EMOTE_PACKS.goth.ids.every((id) => !EMOTES.ids.includes(id)), 'id эмодзи набора не совпадают с прежними');
  assert.equal(packValue(GOTH), 35000, 'выгода — искры и эссенция по цене Лавки, украшения не в счёт («×N» на карточке нет)');
  // неделя: 27.11.2026 00:00 — 04.12.2026 00:00 по Москве
  assert.equal(GOTH.deal.from, Date.UTC(2026, 10, 26, 21));
  assert.equal(GOTH.deal.to - GOTH.deal.from, 7 * 24 * HOUR);
  // картинки: рамка и её превью, плашка титула, фоны, витрина, стикеры и живые стикеры, шапка и значок акции, частица рамки
  const files = ['/visuals/frames/look-goth.webp', '/visuals/frames/sm/look-goth.webp', '/visuals/titles/goth.webp', '/visuals/frames/fx/bat.svg',
    PROFILE_BGS.goth.img, PROFILE_BGS.goth.sq, SHOWCASES.goth.img, '/visuals/stars/goth.webp', '/visuals/stars/goth-hero.webp',
    // с 26.11.2026 у эмодзи набора свои голоса (sounds/emotes/<id>.mp3, «и озвучку давай сделаем другую для этих эмодзи»)
    ...EMOTE_PACKS.goth.ids.flatMap((id) => [`/visuals/emotes/${id}.webp`, `/visuals/emotes/anim/${id}.avif`, `/sounds/emotes/${id}.mp3`])];
  for (const f of files) assert.ok(has(f), `нет файла ${f}`);
});

test('«Сладкая тьма»: продаётся только в свою неделю, у счёта Telegram — тоже', async () => {
  try {
    const { call, pre } = setup();
    clock(GOTH.deal.from - HOUR);
    await call(A, 'me');
    assert.ok(!(await call(A, 'shop')).data.packs.some((p) => p.id === GOTH.id), 'до начала — нет');
    clock(GOTH.deal.from + HOUR);
    const card = (await call(A, 'shop')).data.packs.find((p) => p.id === GOTH.id);
    assert.ok(card, 'в неделю акции — есть');
    assert.deepEqual({ name: card.name, to: card.deal.to, looks: card.looks.frame, iskry: card.iskry, essence: card.essence, double: card.double, exclusive: card.exclusive },
      { name: GOTH.name, to: GOTH.deal.to, looks: L.frame, iskry: 20000, essence: 100, double: false, exclusive: true }); // exclusive — плашка «больше не вернётся»
    assert.equal((await pre(A, 'qa')).ok, true);
    clock(GOTH.deal.to);
    assert.equal(dealOn(GOTH, Date.now()), false);
    assert.equal((await call(A, 'stars/dev-buy', { pack: GOTH.id })).error, 'Акция уже закончилась');
    assert.equal((await pre(A, 'qb')).error_message, 'Акция уже закончилась');
  } finally { restore(); }
});

test('«Сладкая тьма»: покупка — искры без ×2 и пять украшений; надеть можно только своё; вторую — нельзя', async () => {
  try {
    const { db, call, pre, pay, calls } = setup();
    clock(GOTH.deal.from + HOUR);
    await call(A, 'me');
    // до покупки фон, витрину, рамку и титул набора не надеть
    assert.equal((await call(A, 'profile', { bg: 'goth' })).error, 'Этого фона у тебя нет');
    assert.equal((await call(A, 'profile', { stage: 'goth' })).error, 'Этой витрины у тебя нет');
    assert.equal((await call(A, 'profile', { frame: L.frame })).error, 'Эта рамка ещё не открыта');
    assert.equal((await call(A, 'profile', { title: L.title })).error, 'Этот титул ещё не открыт');
    const a0 = loadUser(db, A);
    assert.deepEqual(lookState(a0), NONE);
    assert.equal((await pre(A, 'q1')).ok, true);
    await pay(A, 'ch-goth-1');
    const a1 = loadUser(db, A);
    assert.equal(a1.iskry, a0.iskry + GOTH.iskry, 'искры ровно набора, без ×2');
    assert.equal(a1.essence, (a0.essence || 0) + 100, 'и 100 эссенции');
    assert.deepEqual(lookState(a1), ALL);
    assert.equal(a1.purchases.deals[GOTH.id], true);
    assert.match(calls.filter((c) => c.method === 'sendMessage').pop().body.text,
      /^Готово: «Сладкая тьма» — 20\s000 искр, 100 эссенции, рамка профиля, титул «Милая тьма», фон профиля, витрина и 6 живых эмодзи\. Надень украшения в окне «Профиль»\./);
    // надеть всё одним запросом (кнопка «Надеть всё» в окне «Профиль») и снять фон и витрину
    assert.ok((await call(A, 'profile', { frame: L.frame, title: L.title, bg: L.bg, stage: L.stage })).ok);
    const me = (await call(A, 'me')).me.profile;
    assert.deepEqual({ frame: me.frame, title: me.title, bg: me.bg, stage: me.stage, bgs: me.bgs, stages: me.stages, emotes: me.emotes },
      { frame: L.frame, title: L.title, bg: L.bg, stage: L.stage, bgs: [L.bg], stages: [L.stage], emotes: [L.emotes] });
    assert.equal(me.titleName, 'Милая тьма');
    // чужой и выдуманный ключ — отказ; null — обычные
    assert.equal((await call(A, 'profile', { bg: 'nope' })).error, 'Этого фона у тебя нет');
    assert.equal((await call(A, 'profile', { stage: ['goth'] })).error, 'Этой витрины у тебя нет');
    assert.equal((await call(A, 'profile', { bg: 'toString' })).error, 'Этого фона у тебя нет');
    // карточка игрока: фон и витрину видит другой
    await call(B, 'me');
    const card = (await call(B, 'player', { id: A })).data;
    assert.deepEqual({ bg: card.bg, stage: card.stage, frame: card.frame, titleKey: card.titleKey }, { bg: L.bg, stage: L.stage, frame: L.frame, titleKey: L.title });
    assert.ok((await call(A, 'profile', { bg: null, stage: null })).ok);
    assert.deepEqual([(await call(B, 'player', { id: A })).data.bg, (await call(B, 'player', { id: A })).data.stage], [null, null]);
    // вторая — нельзя; в подарок другим — можно
    assert.equal((await call(A, 'stars/dev-buy', { pack: GOTH.id })).error, 'Этот набор недоступен');
    assert.equal((await call(A, 'shop')).data.gifts.find((p) => p.id === GOTH.id).mine, 'have');
  } finally { restore(); }
});

test('«Сладкая тьма»: эмоции набора в бою — только у владельца', async () => {
  try {
    const { db, call } = setup();
    clock(GOTH.deal.from + HOUR);
    await call(C, 'me');
    const b = await call(C, 'battle/start');
    assert.ok(b.ok, b.error);
    const e = EMOTE_PACKS.goth.ids[1];
    assert.equal((await call(C, 'battle/emote', { battleId: b.data.id, e })).error, 'Нет такой эмоции');
    assert.equal(emoteOk(loadUser(db, C), 'hi'), true, 'прежние — всем');
    assert.ok((await call(C, 'dev/grant', { looks: GOTH.id })).ok);
    assert.equal(emoteOk(loadUser(db, C), e), true);
    const r = await call(C, 'battle/emote', { battleId: b.data.id, e });
    assert.ok(r.ok && r.data.ok, r.error);
    if (r.data.reply) assert.ok(EMOTES.ids.includes(r.data.reply), 'бот отвечает прежними');
    assert.equal(emoteOk(loadUser(db, C), 'goth-nope'), false);
  } finally { restore(); }
});

test('«Сладкая тьма» в подарок: письмо, одна на получателя; забрал — украшения у него; возврат снимает и надетое', async () => {
  try {
    const { db, call } = setup();
    clock(GOTH.deal.from + HOUR);
    for (const id of [OWNER, A, B]) await call(id, 'me');
    const r = await call(A, 'stars/dev-buy', { pack: GOTH.id, to: B });
    assert.ok(r.ok, r.error);
    assert.equal((await call(OWNER, 'stars/dev-buy', { pack: GOTH.id, to: B })).error, `У этого игрока уже есть «${GOTH.name}»`, 'ждёт в почте — второй не подарить');
    const Lm = (await call(B, 'mail')).data.list.find((m) => m.reward?.pack === GOTH.id);
    assert.equal(Lm.reward.deal, true);
    assert.equal(Lm.reward.iskry, GOTH.iskry);
    assert.equal(Lm.reward.essence, 100);
    assert.equal(Lm.reward.looks.frame, L.frame);
    assert.match(Lm.raw.body, /дарит тебе «Сладкая тьма»\.\nВнутри — 20\s000 искр, 100 эссенции и пять украшений навсегда/);
    const b0 = loadUser(db, B);
    assert.deepEqual(lookState(b0), NONE);
    const got = await call(B, 'mail/claim', { id: Lm.id });
    assert.ok(got.ok, got.error);
    assert.deepEqual(Object.keys(got.data.got.looks).sort(), ['bg', 'emotes', 'frame', 'stage', 'title']);
    const b1 = loadUser(db, B);
    assert.deepEqual(lookState(b1), ALL);
    assert.equal(b1.iskry, b0.iskry + GOTH.iskry);
    assert.equal(b1.essence, (b0.essence || 0) + 100);
    // получатель надел всё, потом звёзды вернули — украшения сняты, надетое снято, титул — «Перекус дня»
    assert.ok((await call(B, 'profile', { frame: L.frame, title: L.title, bg: L.bg, stage: L.stage })).ok);
    const charge = db.prepare('SELECT charge_id FROM purchases WHERE gift_to = ?').get(B).charge_id;
    const back = await call(OWNER, 'admin/refund', { charge });
    assert.ok(back.ok, back.error);
    assert.match(back.data.text, /у получателя украшения сняты: рамка, титул, фон профиля, витрина, эмодзи/);
    const b2 = loadUser(db, B);
    assert.deepEqual(lookState(b2), NONE);
    assert.deepEqual({ frame: b2.profile.frame, title: b2.profile.title, bg: b2.profile.bg, stage: b2.profile.stage }, { frame: null, title: 'snack', bg: null, stage: null });
    assert.equal(b2.purchases.deals[GOTH.id], undefined);
    assert.ok((await call(B, 'shop')).data.packs.some((p) => p.id === GOTH.id), 'после возврата набор снова в продаже, пока акция идёт');
  } finally { restore(); }
});

test('«Сладкая тьма»: возврат своей покупки снимает искры, эссенцию и украшения', async () => {
  try {
    const { db, call } = setup();
    clock(GOTH.deal.from + HOUR);
    for (const id of [OWNER, A]) await call(id, 'me');
    const a0 = loadUser(db, A);
    assert.ok((await call(A, 'stars/dev-buy', { pack: GOTH.id })).ok);
    assert.ok((await call(A, 'profile', { bg: L.bg, frame: L.frame })).ok);
    const charge = db.prepare('SELECT charge_id FROM purchases WHERE user_id = ? AND pack = ?').get(A, GOTH.id).charge_id;
    const back = await call(OWNER, 'admin/refund', { charge });
    assert.ok(back.ok, back.error);
    assert.match(back.data.text, /украшения сняты/);
    const a1 = loadUser(db, A);
    assert.equal(a1.iskry, a0.iskry);
    assert.equal(a1.essence || 0, a0.essence || 0);
    assert.deepEqual(lookState(a1), NONE);
    assert.deepEqual([a1.profile.bg, a1.profile.frame], [null, null]);
  } finally { restore(); }
});

// колода эмодзи (вкладка «Эмодзи», 26.11.2026, хозяин игры: «…как в клеш рояле чтобы можно было выбирать до 8 эмодзи активными»)
test('колода эмодзи: по умолчанию восемь прежних; до восьми своих без повторов; эмодзи набора — после покупки; возврат убирает их', async () => {
  try {
    const { db, call } = setup();
    clock(GOTH.deal.from + HOUR);
    for (const id of [OWNER, A]) await call(id, 'me');
    assert.deepEqual((await call(A, 'me')).me.profile.emoDeck, EMOTES.defaultDeck);
    assert.equal(EMOTES.defaultDeck.length, EMOTES.deck);
    const g = EMOTE_PACKS.goth.ids;
    const bad = 'Колода — от 1 до 8 разных своих эмодзи';
    assert.equal((await call(A, 'profile', { emoDeck: [g[0], 'hi'] })).error, bad, 'чужой набор — нельзя');
    assert.equal((await call(A, 'profile', { emoDeck: [] })).error, bad);
    assert.equal((await call(A, 'profile', { emoDeck: ['hi', 'hi'] })).error, bad);
    assert.equal((await call(A, 'profile', { emoDeck: [...EMOTES.ids.slice(0, 9)] })).error, bad, 'больше восьми — нельзя');
    assert.equal((await call(A, 'profile', { emoDeck: 'hi' })).error, bad);
    assert.ok((await call(A, 'profile', { emoDeck: ['wow', 'shock'] })).ok);
    assert.deepEqual((await call(A, 'me')).me.profile.emoDeck, ['wow', 'shock']);
    assert.ok((await call(A, 'stars/dev-buy', { pack: GOTH.id })).ok);
    const deck = [g[1], 'wow', g[0], g[2], g[3], g[4], g[5], 'clown'];
    assert.ok((await call(A, 'profile', { emoDeck: deck })).ok);
    assert.deepEqual((await call(A, 'me')).me.profile.emoDeck, deck);
    // возврат: эмодзи набора уходят из колоды, остальное остаётся
    const charge = db.prepare('SELECT charge_id FROM purchases WHERE user_id = ? AND pack = ?').get(A, GOTH.id).charge_id;
    assert.ok((await call(OWNER, 'admin/refund', { charge })).ok);
    assert.deepEqual((await call(A, 'me')).me.profile.emoDeck, ['wow', 'clown']);
  } finally { restore(); }
});
