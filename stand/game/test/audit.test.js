// Проверка денег и честности сервера (11.11.2026): что игрок мог получить лишнего, потерять своего или куда зайти,
// куда не должен. Каждая проверка сначала падала на прежнем коде. Оплата звёздами — в audit-stars.test.js,
// переезд карт убранного верса — в audit-retire.test.js, раздача файлов и разбор запроса — в audit-http.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { CARD, POOL_ALL } from '../server/cards.js';
import { TRIALS, TRADE, TUTORIAL, BRAG, FRIENDS } from '../server/config.js';
import { fitsRule } from '../server/game/trials.js';
import { ABYSS } from '../server/config.js';
ABYSS.on = false; // Испытания с 03.12.2026 закрыты Бездной (api.js trials/start) — проверки Испытаний идут с выключенной Бездной

const P = 7001, F = 7002;

function setup(env = { DEV: '1' }) {
  const db = openDb(':memory:');
  const api = makeApi({ db, env });
  const call = async (uid, name, body = {}, headers = null) => {
    try {
      return await api.handle(name, { headers: headers || { 'x-dev-user': String(uid) } }, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  return { db, api, call };
}
// та же карта пять раз: пять разных значений, которые как ключ объекта читаются одинаково
const fiveTimes = (id) => [id, [id], [[id]], [[[id]]], [[[[id]]]]];

test('вход: гостя без Telegram сервер не пускает, пока гостевой вход не включён явно (GUEST=1)', async () => {
  const guest = { 'x-guest': 'a'.repeat(32), 'x-start': 'ref_7001' };
  const off = setup({ BOT_TOKEN: '1:test' });
  const r = await off.call(0, 'me', {}, guest);
  assert.equal(r.status, 401, 'по умолчанию гостевого входа нет');
  assert.equal(off.db.prepare('SELECT count(*) AS c FROM users').get().c, 0, 'игрок не создан');
  assert.equal(off.db.prepare("SELECT count(*) AS c FROM meta WHERE k LIKE 'guest%'").get().c, 0, 'и следа в базе нет');
  const on = setup({ BOT_TOKEN: '1:test', GUEST: '1', DEV: '1' });
  await on.call(P, 'me'); // тот, чью ссылку гость подставил в x-start
  const g = await on.call(0, 'me', {}, guest);
  assert.ok(g.ok, 'включили GUEST=1 — гость входит, как раньше');
  assert.ok(g.me.id >= 9e11);
  // но приглашённым другом гость не считается: ни подарка новичку, ни награды пригласившему
  const gu = loadUser(on.db, g.me.id);
  assert.equal(gu.referrerId, null);
  assert.equal(gu.tickets.verse, 0, 'подарка за вход по ссылке нет');
  assert.equal(on.db.prepare('SELECT count(*) AS c FROM friends').get().c, 0, 'и в друзья к пригласившему он не попал');
  // гость, записанный приглашённым до исправления, награду пригласившему не приносит
  gu.referrerId = P; gu.ref.by = P; gu.ref.activatedAt = 1; gu.ref.rewardAt = 1;
  saveUser(on.db, gu);
  const inviter = await on.call(P, 'me');
  assert.deepEqual(inviter.data.granted, []);
  assert.equal(loadUser(on.db, P).ref.actives, 0);
});

test('команда: одну карту нельзя поставить пять раз (id карты — только строка)', async () => {
  const { db, call } = setup();
  const was = (await call(P, 'me')).me;
  const best = was.team.ids[0];
  for (const [name, body] of [
    ['team', { ids: fiveTimes(best), captain: best }],
    ['team/slot', { slot: 1, ids: fiveTimes(best), captain: best }],
    ['profile', { showcase: [best, [best], [[best]]] }],
    ['profile', { avatar: [best] }],
  ]) {
    const r = await call(P, name, body);
    assert.equal(r.ok, false, `${name}: ${JSON.stringify(body).slice(0, 60)}`);
  }
  const u = loadUser(db, P);
  assert.deepEqual(u.team.ids, was.team.ids, 'команда прежняя');
  assert.equal(new Set(u.team.ids.map(String)).size, 5);
  assert.equal(u.power, was.power);
  // Испытания принимали состав прямо из запроса — туда же
  u.stats.island = TRIALS.island; u.tutorial.done = true;
  saveUser(db, u);
  const t = await call(P, 'trials/start', { step: 1, ids: fiveTimes(best), captain: best });
  assert.equal(t.ok, false, 'Испытание пятью копиями одной карты не начинается');
  assert.equal((await call(P, 'battle/current')).data, null);
});

test('команда из пяти копий, сохранённая до исправления, в бой не идёт и соперником не выходит', async () => {
  const { db, call } = setup();
  await call(P, 'me');
  await call(F, 'me');
  for (const id of [P, F]) {
    const u = loadUser(db, id);
    u.team.ids = fiveTimes(u.team.ids[0]);
    u.stats.battles = 5; u.tutorial.done = true; u.stats.island = TRIALS.island;
    saveUser(db, u);
  }
  assert.equal((await call(P, 'battle/start')).ok, false, 'арена');
  assert.equal((await call(P, 'trials/start', { step: 1 })).ok, false, 'Испытание основной командой');
  assert.equal((await call(P, 'team/main', { slot: 0 })).ok, false, 'и основным такой слот не сделать');
  // соперник с такой командой: у другого игрока бой начинается, но не с ним
  const fixed = loadUser(db, P);
  fixed.team.ids = POOL_ALL.filter((c) => fixed.cards[c.id]?.u).slice(0, 5).map((c) => c.id);
  fixed.slots = null;
  saveUser(db, fixed);
  const b = await call(P, 'battle/start');
  assert.ok(b.ok, b.error);
  assert.notEqual(b.data.opp.id, F, 'игрок с командой из копий соперником не выходит');
  assert.equal(new Set(b.data.state.sides.B.units.map((x) => x.id)).size, 5);
});

test('продажа осколков: «не число» не обнуляет искры и осколки', async () => {
  const { db, call } = setup();
  await call(P, 'me');
  await call(P, 'dev/grant', { iskry: 1000 });
  const u = loadUser(db, P);
  const id = u.team.ids[0];
  u.cards[id].s = 4;
  saveUser(db, u);
  for (const n of ['abc', undefined, {}, [1, 2], 'NaN']) {
    const r = await call(P, 'card/sell', { id, n });
    assert.equal(r.ok, false, `n = ${JSON.stringify(n)}`);
  }
  const v = loadUser(db, P);
  assert.equal(v.iskry, u.iskry, 'искры на месте');
  assert.equal(v.cards[id].s, 4, 'осколки на месте');
  const ok = await call(P, 'card/sell', { id, n: 1 });
  assert.ok(ok.ok && ok.data.sold === 1 && ok.me.iskry > u.iskry, 'обычная продажа работает');
});

test('id карты «__proto__» и ему подобные: отказ игроку, а не запись в общий прототип объектов сервера', async () => {
  const { call } = setup();
  await call(P, 'me');
  try {
    for (const id of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
      for (const [name, body] of [['card/sell', { id, n: 1 }], ['card/level', { id }], ['card/star', { id }], ['essence/distill', { id, n: 1 }],
        ['forge/convert', { id }], ['claim/resolve', { claimId: 1, cardId: id }], ['profile', { avatar: id }]]) {
        const r = await call(P, name, body); // не GameError — call бросит, и тест упадёт
        assert.equal(r.ok, false, `${name} ${id}`);
      }
    }
    assert.equal(Object.hasOwn(Object.prototype, 's'), false, 'в Object.prototype ничего не появилось');
    assert.equal(({}).s, undefined);
    assert.equal(CARD.__proto__, undefined, 'в списке карт нет ключей прототипа');
  } finally {
    delete Object.prototype.s; // чтобы упавшая проверка не испортила остальные
  }
});

test('имя запроса из прототипа объекта («constructor», «toString») — «нет такого запроса»', async () => {
  const { call } = setup();
  await call(P, 'me');
  for (const name of ['constructor', 'toString', 'valueOf', '__proto__', 'hasOwnProperty']) {
    const r = await call(P, name);
    assert.equal(r.status, 404, name);
    assert.equal(r.data, undefined, `${name}: в ответе нет данных`);
  }
});

// двое, которым уже можно меняться: друзья дольше недели, уровень и остров — по правилам обмена
function tradePair(db, a, b) {
  for (const [id, card] of [[P, a], [F, b]]) {
    const u = loadUser(db, id);
    u.level = TRADE.minLevel; u.stats.island = TRADE.minIsland; u.iskry = 1000;
    u.cards[card] = { u: 1, st: 1, lv: 1, s: 3 };
    saveUser(db, u);
  }
  const since = Date.now() - (TRADE.friendDays + 1) * 86400e3;
  db.prepare('INSERT OR REPLACE INTO friends (a, b, since) VALUES (?, ?, ?), (?, ?, ?)').run(P, F, since, F, P, since);
}

test('обмен: карта «в скобках» вместо id — отказ игроку, а не ошибка сервера', async () => {
  const { db, call } = setup();
  await call(P, 'me');
  await call(F, 'me');
  const [a, b] = POOL_ALL.filter((c) => c.rarity === 'common').map((c) => c.id);
  tradePair(db, a, b);
  for (const body of [{ to: F, give: a, want: [b] }, { to: F, give: [a], want: b }, { to: F, give: a, want: { id: b } }]) {
    const r = await call(P, 'trade/offer', body); // не GameError — call бросит, и тест упадёт
    assert.equal(r.ok, false, JSON.stringify(body));
  }
  assert.equal(db.prepare('SELECT count(*) AS c FROM trades').get().c, 0);
  assert.ok((await call(P, 'trade/offer', { to: F, give: a, want: b })).ok, 'обычный обмен предлагается');
});

// ---------- уже было верно: остаётся под проверкой ----------

test('два одинаковых запроса разом: награда, покупка, бой, обмен и вызов — по одному разу', async () => {
  const { db, call } = setup();
  await call(P, 'me');
  await call(F, 'me');
  const twice = (uid, name, body = {}) => Promise.all([call(uid, name, body), call(uid, name, body)]);
  const oks = async (uid, name, body) => (await twice(uid, name, body)).filter((r) => r.ok).length;
  const iskry = () => loadUser(db, P).iskry;

  assert.equal(await oks(P, 'login/claim'), 1, 'награда за вход');
  assert.equal(await oks(P, 'daily/box'), 1, 'сундук дня');
  assert.equal(await oks(P, 'shop/buy', { i: 0 }), 1, 'бесплатный слот лавки');
  let was = iskry();
  await twice(P, 'tutorial/gift');
  assert.equal(iskry(), was + TUTORIAL.gift.iskry, 'подарок обучения');
  was = iskry();
  await twice(P, 'tutorial/done');
  assert.equal(iskry(), was + TUTORIAL.reward.iskry, 'награда за обучение');
  was = iskry();
  await twice(P, 'brag');
  assert.equal(iskry(), was + BRAG.iskry, '«похвастаться»');
  await call(P, 'dev/grant', { seasonPoints: 400 });
  assert.equal(await oks(P, 'season/claim', { tier: 1 }), 1, 'уровень пропуска');
  assert.equal(await oks(P, 'stars/dev-buy', { pack: 'starter' }), 1, 'разовый набор');

  // подарок друга и обмен: тянки, которых ни у кого из двоих ещё нет (сундук дня и награды выше по дате дают осколки
  // разных Common — с первой же парой тест падал в дни, когда она выпадала: +9 и +11 дней от 22.11.2026)
  const fresh = (id) => !loadUser(db, P).cards[id] && !loadUser(db, F).cards[id];
  const [a, b] = POOL_ALL.filter((c) => c.rarity === 'common' && fresh(c.id)).map((c) => c.id);
  tradePair(db, a, b);
  assert.equal(await oks(P, 'friends/gift', { id: F }), 1, 'подарок другу — один в день');
  was = loadUser(db, F).iskry;
  assert.equal(await oks(F, 'friends/claim-gifts'), 1);
  assert.equal(loadUser(db, F).iskry, was + FRIENDS.giftIskry, 'подарок забран один раз');
  const offer = await call(P, 'trade/offer', { to: F, give: a, want: b });
  const before = [loadUser(db, P), loadUser(db, F)];
  assert.equal(await oks(F, 'trade/accept', { id: offer.data.id }), 1, 'обмен принят один раз');
  const after = [loadUser(db, P), loadUser(db, F)];
  assert.deepEqual([after[0].cards[a].s, after[0].cards[b]?.s ?? 0, after[1].cards[b].s, after[1].cards[a]?.s ?? 0], [2, 1 - (after[0].cards[b].u && !before[0].cards[b]?.u ? 1 : 0), 2, 1 - (after[1].cards[a].u && !before[1].cards[a]?.u ? 1 : 0)],
    'по одному осколку в каждую сторону (первый осколок Common открывает карту)');
  assert.equal(after[0].iskry, before[0].iskry - TRADE.fee.common);
  assert.equal(after[1].iskry, before[1].iskry - TRADE.fee.common);

  // вызов на живой бой принят дважды — бой один
  await call(P, 'duel/invite', { id: F });
  const acc = await twice(F, 'duel/accept', { from: P });
  assert.equal(acc.filter((r) => r.ok).length, 1, 'вызов принят один раз');
  assert.equal(db.prepare("SELECT count(*) AS c FROM battles WHERE status = 'active'").get().c, 1);
  const duel = acc.find((r) => r.ok).data;
  // живой бой доигрываем автоходом обоих
  for (let k = 0; k < 80; k++) {
    const st = db.prepare('SELECT state FROM battles WHERE id = ?').get(duel.id);
    const state = JSON.parse(st.state);
    if (state.status !== 'active') break;
    await call(state.active === 'A' ? P : F, 'battle/act', { battleId: duel.id, action: { type: 'auto', plain: true } });
  }
  assert.equal(db.prepare("SELECT count(*) AS c FROM battles WHERE status = 'active'").get().c, 0, 'живой бой доигран');
  assert.equal(loadUser(db, P).stats.duels, 1);
  assert.equal(loadUser(db, F).stats.duels, 1, 'бой засчитан каждому по разу');

  // бой на арене: два старта — один бой; один и тот же удар дважды — проходит один
  const st = await twice(P, 'battle/start');
  assert.equal(st[0].data.id, st[1].data.id, 'бой один');
  const view = st[0].data;
  // бот мог сходить первым и Смутить одну из тянок — бьём той, что может ходить
  const me = view.state.sides.A, unit = me.field.map((i) => me.units[i]).find((x) => x && x.alive && !x.emb && !x.acted).i;
  const foes = view.state.sides.B;
  const target = (foes.field.map((i) => foes.units[i]).find((x) => x && x.alive && x.taunt) || foes.field.map((i) => foes.units[i]).find((x) => x && x.alive)).i;
  const hits = await twice(P, 'battle/act', { battleId: view.id, action: { type: 'attack', u: unit, target } });
  assert.equal(hits.filter((r) => r.ok).length, 1, 'одна тянка бьёт один раз за ход');

  // Испытание: два старта — один бой, энергия и попытки не тратятся дважды. Команда — под правило босса дня: в дни
  // «Только Элегантные» / «Только Дерзкие» стартовая команда не годится, и тест падал по дате (22–23.11.2026)
  const rule = (await call(F, 'trials')).data.queen.rule;
  const t = loadUser(db, F);
  t.stats.island = TRIALS.island; t.tutorial.done = true;
  const fit = POOL_ALL.filter((c) => fitsRule(rule, c.id)).slice(0, 5).map((c) => c.id);
  for (const id of fit) t.cards[id] = { s: 0, ...t.cards[id], u: 1, st: Math.max(1, t.cards[id]?.st || 0), lv: Math.max(1, t.cards[id]?.lv || 0) };
  t.team = { ids: fit, captain: fit[0] };
  saveUser(db, t);
  const tr = await twice(F, 'trials/start', { step: 1 });
  assert.equal(tr.filter((r) => r.ok).length, 1, 'Испытание начато один раз');
  assert.equal(db.prepare("SELECT count(*) AS c FROM battles WHERE user_id = ? AND status = 'active'").get(F).c, 1);
});
