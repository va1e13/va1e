import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { CARD } from '../server/cards.js';
import { GACHA, STARS_PACKS } from '../server/config.js';

function setup() {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = async (uid, name, body = {}, start) => {
    const req = { headers: { 'x-dev-user': String(uid), ...(start ? { 'x-dev-start': start } : {}) } };
    try {
      return await api.handle(name, req, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  return { db, api, call };
}

test('новый игрок получает стартовую команду и 10 круток', async () => {
  const { call } = setup();
  const r = await call(1, 'me');
  assert.ok(r.ok, r.error);
  assert.equal(r.me.team.ids.length, 5);
  assert.equal(r.me.tickets.std, 10);
  assert.ok(r.me.power > 0);
  assert.ok(r.me.nick.length >= 3);
});

test('крутки тратят билеты, потом искры; гарант Epic в десятке', async () => {
  const { call, db } = setup();
  await call(2, 'me');
  const r = await call(2, 'pull', { kind: 'std', count: 10 });
  assert.ok(r.ok, r.error);
  assert.equal(r.me.tickets.std, 0);
  assert.equal(r.data.results.length, 10);
  assert.ok(r.data.results.some((x) => ['epic', 'legendary', 'mythic'].includes(x.rarity)));
  const no = await call(2, 'pull', { kind: 'verse', count: 1 });
  assert.equal(no.ok, false);
  const u = loadUser(db, 2); u.iskry = 100000; saveUser(db, u);
  let mythic = 0;
  for (let k = 0; k < 7; k++) {
    const p = await call(2, 'pull', { kind: 'verse', count: 10 });
    assert.ok(p.ok, p.error);
    mythic += p.data.results.filter((x) => x.rarity === 'mythic').length;
  }
  assert.ok(mythic >= 1, 'за 70 круток гарант Mythic должен сработать');
});

test('прокачка: уровень за искры, потолок до звезды, звезда за осколки', async () => {
  const { call, db } = setup();
  const me = (await call(3, 'me')).me;
  const id = me.team.ids[2]; // Common
  const u = loadUser(db, 3); u.iskry = 50000; saveUser(db, u);
  const r = await call(3, 'card/level', { id, n: 60 });
  assert.ok(r.ok, r.error);
  assert.equal(r.me.cards[id].level, 10);
  const cap = await call(3, 'card/level', { id, n: 1 });
  assert.equal(cap.ok, false);
  const u2 = loadUser(db, 3); u2.cards[id].s = 2; saveUser(db, u2);
  const s = await call(3, 'card/star', { id });
  assert.ok(s.ok, s.error);
  assert.equal(s.me.cards[id].stars, 2);
  assert.equal(s.me.cards[id].shards, 0);
});

test('бой доигрывается до конца и даёт трофеи и искры', async () => {
  const { call } = setup();
  await call(4, 'me');
  const start = await call(4, 'battle/start');
  assert.ok(start.ok, start.error);
  let b = start.data;
  let guard = 0;
  while (!b.result && guard++ < 30) {
    const r = await call(4, 'battle/act', { battleId: b.id, action: { type: 'auto', plain: true } });
    assert.ok(r.ok, r.error);
    b = r.data;
  }
  assert.ok(b.result, 'бой должен закончиться');
  assert.equal(b.state.status, 'done');
  const me = (await call(4, 'me')).me;
  assert.equal(me.stats.battles, 1);
  if (b.result.win) assert.ok(me.trophies > 0 && me.iskry > 0);
});

test('ручные действия в бою: удар по сопернице проходит, чужой ход — нет', async () => {
  const { call } = setup();
  await call(5, 'me');
  let b = (await call(5, 'battle/start')).data;
  if (b.state.active !== 'A') return; // бот мог завершить… маловероятно
  const S = b.state.sides.A, E = b.state.sides.B;
  const actor = S.field.find((i) => i !== null && !S.units[i].acted);
  const target = E.field.find((i) => i !== null);
  const r = await call(5, 'battle/act', { battleId: b.id, action: { type: 'attack', u: actor, target } });
  assert.ok(r.ok, r.error);
  const again = await call(5, 'battle/act', { battleId: b.id, action: { type: 'attack', u: actor, target } });
  assert.equal(again.ok, false);
});

test('магазин: бесплатный слот, покупка, обновление', async () => {
  const { call, db } = setup();
  await call(6, 'me');
  const s = await call(6, 'shop');
  assert.ok(s.ok, s.error);
  assert.equal(s.data.slots.length, 6);
  assert.equal(s.data.slots[0].price, 0);
  const free = await call(6, 'shop/buy', { i: 0 });
  assert.ok(free.ok, free.error);
  const u = loadUser(db, 6); u.iskry = 10000; saveUser(db, u);
  assert.ok((await call(6, 'shop/refresh')).ok);
  const dev = await call(6, 'stars/dev-buy', { pack: 'p50' });
  assert.ok(dev.ok, dev.error);
  assert.equal(dev.data.iskry, 2 * STARS_PACKS.find((p) => p.id === 'p50').iskry, 'первая покупка удваивается');
});

test('магазин: билеты за искры по 1 и по 10', async () => {
  const { call, db } = setup();
  await call(7, 'me');
  const u = loadUser(db, 7); u.iskry = GACHA.cost10 + GACHA.cost1; saveUser(db, u);
  const ten = await call(7, 'shop/tickets', { kind: 'verse', n: 10 });
  assert.ok(ten.ok, ten.error);
  assert.equal(ten.me.tickets.verse, 10);
  assert.equal(ten.me.iskry, GACHA.cost1, 'десяток стоит как десятка круток');
  const one = await call(7, 'shop/tickets', { kind: 'std', n: 1 });
  assert.ok(one.ok, one.error);
  assert.equal(one.me.tickets.std, 11, 'стартовые 10 + 1');
  assert.equal(one.me.iskry, 0);
  assert.equal((await call(7, 'shop/tickets', { kind: 'std', n: 1 })).ok, false, 'искр нет');
  assert.equal((await call(7, 'shop/tickets', { kind: 'gold', n: 1 })).ok, false);
});

test('рефералка: бонус новичку сразу, пригласившему — после активации и суток', async () => {
  const { call, db } = setup();
  await call(10, 'me');
  const friend = await call(11, 'me', {}, 'ref_10');
  assert.equal(friend.me.tickets.verse, 10);
  assert.equal(friend.me.iskry, 500);
  // 10 боёв и 3 дня без Пляжного — ещё не засчитан (09.11.2026: засчитывается за остров «Пляжный» и 3 разных дня)
  const { checkActivation } = await import('../server/game/referral.js');
  const f = loadUser(db, 11);
  f.stats.battles = 10; f.playDays = ['2026-11-01', '2026-11-02', '2026-11-03'];
  checkActivation(db, f, Date.now() - 25 * 3600e3);
  assert.ok(!f.ref.activatedAt, 'без Пляжного друг не засчитан');
  // дошёл до Пляжного
  f.trophies = 320; f.stats.island = 1;
  saveUser(db, f);
  const f2 = loadUser(db, 11); checkActivation(db, f2, Date.now() - 25 * 3600e3); saveUser(db, f2);
  assert.ok(f2.ref.activatedAt, 'дошёл до Пляжного и играл 3 дня — засчитан');
  const inv = await call(10, 'me');
  assert.ok(inv.data.granted.length >= 1, 'награда за друга должна прийти');
  assert.ok(inv.me.iskry >= 1000);
  assert.ok(inv.me.essence >= 20, 'за друга — и эссенция');
  assert.ok(inv.me.claims.some((c) => c.rarity === 'epic'));
  const claim = inv.me.claims.find((c) => c.rarity === 'epic');
  const res = await call(10, 'claim/resolve', { claimId: claim.id, cardId: claim.options[0] });
  assert.ok(res.ok, res.error);
  assert.ok(CARD[claim.options[0]].rarity === 'epic');
});

test('ежедневка: вход и задание', async () => {
  const { call } = setup();
  await call(12, 'me');
  const l = await call(12, 'login/claim');
  assert.ok(l.ok, l.error);
  assert.equal((await call(12, 'login/claim')).ok, false);
  await call(12, 'pull', { kind: 'std', count: 1 });
  const t = await call(12, 'task/claim', { id: 'pull' });
  assert.ok(t.ok, t.error);
});

test('тестовый вход не работает через туннель', async () => {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const viaTunnel = { headers: { 'x-dev-user': '77', 'cf-connecting-ip': '1.2.3.4' }, socket: { remoteAddress: '127.0.0.1' } };
  const r = await api.handle('me', viaTunnel, {});
  assert.equal(r.status, 401);
  const g = await api.handle('dev/grant', viaTunnel, { iskry: 100 });
  assert.equal(g.status, 403);
  const local = { headers: { 'x-dev-user': '77' }, socket: { remoteAddress: '127.0.0.1' } };
  assert.ok((await api.handle('me', local, {})).ok);
});

test('вход из Telegram: подпись initData проверяется токеном бота', async () => {
  const crypto = await import('node:crypto');
  const token = '123456:TEST-token';
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { BOT_TOKEN: token, BOT_USERNAME: 'uwu_cards_bot' } });
  const user = JSON.stringify({ id: 4242, first_name: 'Друг', username: 'friend' });
  const params = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), query_id: 'AAA', user, start_param: '' });
  params.delete('start_param');
  const check = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(token).digest();
  params.set('hash', crypto.createHmac('sha256', secret).update(check).digest('hex'));
  const r = await api.handle('me', { headers: { 'x-init-data': params.toString() } }, {});
  assert.ok(r.ok, r.error);
  assert.equal(r.me.id, 4242);
  assert.equal(r.me.refLink, 'https://t.me/uwu_cards_bot?start=ref_4242');
  params.set('hash', 'f'.repeat(64));
  const bad = await api.handle('me', { headers: { 'x-init-data': params.toString() } }, {});
  assert.equal(bad.status, 401, 'поддельная подпись не пускает');
  // подпись не из латиницы: знаков те же 64, а байтов больше — сверка по байтам бросала ошибку, выходило 500 и
  // «Ошибка сервера» владельцу вместо отказа во входе (02.12.2026)
  for (const hash of ['я'.repeat(64), '€'.repeat(64), 'f'.repeat(63) + 'я', '']) {
    params.set('hash', hash);
    const odd = await api.handle('me', { headers: { 'x-init-data': params.toString() } }, {});
    assert.equal(odd.status, 401, `подпись «${hash.slice(0, 3)}…» — отказ во входе, а не сбой сервера`);
  }
});

test('обучение: подарок и награда по одному разу, первый бой — с Наставницей, первым ходит игрок', async () => {
  const { call } = setup();
  const me = (await call(31, 'me')).me;
  assert.equal(me.tutorial.done, false);
  const g1 = await call(31, 'tutorial/gift');
  assert.equal(g1.me.iskry, 300);
  const g2 = await call(31, 'tutorial/gift');
  assert.equal(g2.me.iskry, 300, 'второй раз подарок не выдаётся');
  const b = (await call(31, 'battle/start')).data;
  assert.equal(b.opp.name, 'Наставница');
  assert.equal(b.opp.tutorial, true);
  assert.equal(b.state.first, 'A');
  const d1 = await call(31, 'tutorial/done');
  assert.equal(d1.me.iskry, 800);
  assert.equal(d1.me.tickets.verse, 5);
  await call(31, 'tutorial/restart');
  const d2 = await call(31, 'tutorial/done');
  assert.equal(d2.me.iskry, 800, 'повторное прохождение без награды');
});

test('крутка: выбор оплаты — крутками с доплатой искрами или искрами', async () => {
  const db = openDb(':memory:');
  const api = makeApi({ db, env: { DEV: '1' } });
  const call = async (uid, name, body = {}) => {
    try { return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body); } catch (e) { return { ok: false, error: e.message }; }
  };
  await call(41, 'me');
  const u = loadUser(db, 41);
  u.tickets.std = 3; u.iskry = 5000;
  saveUser(db, u);
  // крутками: 3 крутки + 7 недостающих по цене крутки в десятке (со скидкой десятки, 09.11.2026)
  assert.equal(GACHA.topUp10, GACHA.cost10 / 10);
  assert.ok(GACHA.topUp10 < GACHA.cost1);
  const a = await call(41, 'pull', { kind: 'std', count: 10, pay: 'tickets' });
  assert.ok(a.ok, a.error);
  assert.deepEqual(a.data.paid, { tickets: 3, iskry: 7 * GACHA.topUp10 });
  assert.equal(a.me.tickets.std, 0);
  assert.equal(a.me.iskry, 5000 - 7 * GACHA.topUp10);
  // с одним билетом десятка дешевле десятки за искры, а не столько же
  const w = loadUser(db, 41); w.tickets.std = 1; saveUser(db, w);
  const one = await call(41, 'pull', { kind: 'std', count: 10, pay: 'tickets' });
  assert.ok(one.ok, one.error);
  assert.ok(one.data.paid.iskry < GACHA.cost10, `1 билет + ${one.data.paid.iskry} искр`);
  // круток нет — крутками нельзя
  assert.equal((await call(41, 'pull', { kind: 'std', count: 10, pay: 'tickets' })).ok, false);
  // искрами: десятка со скидкой, крутки не трогаются
  const v = loadUser(db, 41); v.tickets.std = 5; saveUser(db, v);
  const b = await call(41, 'pull', { kind: 'std', count: 10, pay: 'iskry' });
  assert.ok(b.ok, b.error);
  assert.deepEqual(b.data.paid, { iskry: GACHA.cost10 });
  assert.equal(b.me.tickets.std, 5);
});
