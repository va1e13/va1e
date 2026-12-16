// Подарок новичкам на время рекламы (PROMO_GIFT): только в дни акции, один раз, без него — обычный старт.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb, loadUser, saveUser } from '../server/db.js';
import { makeApi } from '../server/api.js';
import { PROMO_GIFT } from '../server/config.js';
import { newUser } from '../server/game/user.js';
import { promoGift, promoBackfill, promoActive } from '../server/game/promo.js';

const DAY = 24 * 3600 * 1000;
const tg = (id) => ({ id, first_name: 'T' + id });

test('подарок новичкам: дни акции — с 12 по 19 ноября 2026 включительно по Москве', () => {
  const msk = (s) => Date.parse(s + '+03:00');
  assert.equal(promoActive(msk('2026-11-11T23:59:59')), false);
  assert.equal(promoActive(msk('2026-11-12T00:00:00')), true);
  assert.equal(promoActive(msk('2026-11-19T23:59:59')), true);
  assert.equal(promoActive(msk('2026-11-20T00:00:00')), false);
  assert.equal(PROMO_GIFT.iskry, 5000);
});

test('подарок новичкам: в дни акции — искры сверх старта, один раз; вне акции — ничего', () => {
  const inside = PROMO_GIFT.from + DAY, outside = PROMO_GIFT.to + DAY;
  const a = newUser({ id: 1, tg: tg(1), now: inside, founders: false });
  const before = a.iskry;
  assert.equal(promoGift(a, inside), true);
  assert.equal(a.iskry, before + PROMO_GIFT.iskry);
  assert.equal(promoGift(a, inside), false, 'второй раз не выдаётся');
  assert.equal(a.iskry, before + PROMO_GIFT.iskry);
  const b = newUser({ id: 2, tg: tg(2), now: outside, founders: false });
  assert.equal(promoGift(b, outside), false);
  assert.equal(b.iskry, 0);
  assert.equal(b.promo, undefined);
});

test('подарок новичкам: кто пришёл в дни акции до выкладки — получает при запуске, остальные и повторный запуск — нет', () => {
  const db = openDb(':memory:');
  const mk = (id, createdAt, promo) => { const u = newUser({ id, tg: tg(id), now: createdAt, founders: false }); u.nick = 'n' + id; if (promo) u.promo = promo; saveUser(db, u); };
  mk(11, PROMO_GIFT.from - DAY);                       // до акции
  mk(12, PROMO_GIFT.from + 3600 * 1000);               // в акцию, без подарка
  mk(13, PROMO_GIFT.from + 2 * 3600 * 1000, { gift: PROMO_GIFT.iskry, at: 1 }); // в акцию, уже с подарком
  assert.equal(promoBackfill(db, PROMO_GIFT.from + DAY), 1);
  assert.equal(loadUser(db, 11).iskry, 0);
  assert.equal(loadUser(db, 12).iskry, PROMO_GIFT.iskry);
  assert.equal(loadUser(db, 12).promo.late, true);
  assert.equal(loadUser(db, 13).iskry, 0, 'у кого отметка уже есть — второй раз не начисляется');
  assert.equal(promoBackfill(db, PROMO_GIFT.from + DAY), 0, 'повторный запуск ничего не добавляет');
});

test('подарок новичкам: выдаёт только сервер, собранный с promo: true (тесты и симуляции — без него)', async () => {
  const run = async (promo) => {
    const db = openDb(':memory:');
    const api = makeApi({ db, env: { DEV: '1' }, promo });
    await api.handle('me', { headers: { 'x-dev-user': '1' } }, {});
    return loadUser(db, 1);
  };
  const plain = await run(false), gifted = await run(true);
  assert.equal(plain.iskry, 0);
  assert.equal(plain.promo, undefined);
  // тест идёт по настоящим часам: в дни акции подарок есть, после неё — нет
  assert.equal(gifted.iskry, promoActive(Date.now()) ? PROMO_GIFT.iskry : 0);
});
