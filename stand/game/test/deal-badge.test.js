// «+N» новой акции на вкладке «Магазин» (04.12.2026, хозяин игры: «сделай еще что после новой акции в магазине тут значок был +1
// до того момента пока не просмотрит»). Сервер отдаёт в me.deals идущие акции, которых у игрока нет (payments.js dealsOn): своя
// покупка или забранный подарок акцию из списка убирают. Видел ли игрок её карточку, помнит клиент (app.js dealsNew, localStorage
// uwuDealSeen:<id>) — здесь не проверяется. Часы — подменные (Date.now): тест не зависит от того, когда его запускают.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { dealsOn } from '../server/game/payments.js';
import { STARS_PACKS } from '../server/config.js';

const OWNER = 9701, A = 9702, B = 9703;
const TEYVAT = STARS_PACKS.find((p) => p.id === 'teyvat');
const GOTH = STARS_PACKS.find((p) => p.id === 'goth');
// акция, которая начинается, когда кончаются «Дары Тейвата», и последняя из всех (после неё акций нет)
const NEXT = STARS_PACKS.find((p) => p.deal && p.deal.from === TEYVAT.deal.to);
const LAST = STARS_PACKS.filter((p) => p.deal).sort((a, b) => b.deal.to - a.deal.to)[0];
const HOUR = 3600e3;

const realNow = Date.now;
function clock(t) { Date.now = () => t; }
function restore() { Date.now = realNow; }

function setup() {
  const db = openDb(':memory:');
  const bot = async () => true;
  const api = makeApi({ db, env: { DEV: '1', OWNER_ID: String(OWNER) }, bot });
  const call = async (uid, name, body = {}) => {
    try {
      return await api.handle(name, { headers: { 'x-dev-user': String(uid) } }, body);
    } catch (e) {
      if (e.constructor.name === 'GameError') return { ok: false, error: e.message };
      throw e;
    }
  };
  const deals = async (uid) => (await call(uid, 'me')).me.deals;
  return { call, deals };
}

test('dealsOn: только идущие акции и только те, которых у игрока нет', () => {
  const t = TEYVAT.deal.from + HOUR;
  assert.deepEqual(dealsOn({ purchases: {} }, t), ['teyvat']);
  assert.deepEqual(dealsOn({ purchases: { deals: { teyvat: true } } }, t), [], 'уже купил');
  assert.deepEqual(dealsOn({ purchases: { deals: { goth: true } } }, t), ['teyvat'], 'купленная прошлая акция не мешает');
  assert.deepEqual(dealsOn({}, TEYVAT.deal.from - 1), ['goth'], 'за миг до начала идёт прежняя');
  assert.deepEqual(dealsOn({}, TEYVAT.deal.to), NEXT ? [NEXT.id] : [], 'кончилась — идёт следующая, если она есть');
  assert.deepEqual(dealsOn({}, LAST.deal.to), [], 'последняя кончилась — пусто');
  assert.ok(!dealsOn({}, t).includes(STARS_PACKS.find((p) => p.once).id), 'стартовый набор — не акция');
});

test('me.deals: в неделю каждой акции — она, после конца — пусто', async () => {
  try {
    const { deals } = setup();
    clock(GOTH.deal.from + HOUR);
    assert.deepEqual(await deals(A), ['goth']);
    clock(TEYVAT.deal.from + HOUR);
    assert.deepEqual(await deals(A), ['teyvat'], 'новая акция — снова «+1»');
    clock(TEYVAT.deal.to + HOUR);
    assert.deepEqual(await deals(A), NEXT ? [NEXT.id] : [], 'следующая акция — снова «+1»');
    clock(LAST.deal.to + HOUR);
    assert.deepEqual(await deals(A), []);
  } finally { restore(); }
});

test('me.deals: купил — акция уходит из списка; подарок — когда забрал письмо', async () => {
  try {
    const { call, deals } = setup();
    clock(TEYVAT.deal.from + HOUR);
    for (const id of [OWNER, A, B]) await call(id, 'me');
    const r = await call(A, 'stars/dev-buy', { pack: TEYVAT.id });
    assert.ok(r.ok, r.error);
    assert.deepEqual(await deals(A), []);
    clock(TEYVAT.deal.from + 2 * HOUR); // номер тестового платежа — по времени: в тот же миг вторая покупка сочлась бы повтором первой
    const g = await call(A, 'stars/dev-buy', { pack: TEYVAT.id, to: B });
    assert.ok(g.ok, g.error);
    assert.deepEqual(await deals(B), ['teyvat'], 'письмо ещё в почте — акции у него нет');
    const m = (await call(B, 'mail')).data.list.find((x) => x.reward?.pack === TEYVAT.id);
    const got = await call(B, 'mail/claim', { id: m.id });
    assert.ok(got.ok, got.error);
    assert.deepEqual(await deals(B), []);
  } finally { restore(); }
});
