// Подарок новичкам на время рекламы игры (config.js, PROMO_GIFT): каждому, кто зарегистрировался в дни акции, —
// искры сверх обычного старта. Один раз на игрока (отметка u.promo).
import { PROMO_GIFT } from '../config.js';
import { loadUser, saveUser, tx } from '../db.js';

export const promoActive = (now) => now >= PROMO_GIFT.from && now < PROMO_GIFT.to;

// Новому игроку при создании (api.js getOrCreate). Вне дней акции и повторно — ничего.
export function promoGift(u, now) {
  if (u.promo || !promoActive(now)) return false;
  u.iskry += PROMO_GIFT.iskry;
  u.promo = { gift: PROMO_GIFT.iskry, at: now };
  return true;
}

// Тем, кто зарегистрировался в дни акции до того, как сервер о ней узнал (выкладка шла в первый её день):
// при запуске сервера, по дате регистрации. Повторный запуск никому ничего не добавляет.
export function promoBackfill(db, now = Date.now()) {
  const ids = db.prepare('SELECT id FROM users WHERE created_at >= ? AND created_at < ?').all(PROMO_GIFT.from, PROMO_GIFT.to).map((r) => r.id);
  let n = 0;
  tx(db, () => {
    for (const id of ids) {
      const u = loadUser(db, id);
      if (!u || u.promo) continue;
      u.iskry = (u.iskry || 0) + PROMO_GIFT.iskry;
      u.promo = { gift: PROMO_GIFT.iskry, at: now, late: true };
      saveUser(db, u);
      n++;
    }
  });
  return n;
}
