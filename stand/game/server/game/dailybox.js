// Сундук дня: раз в сутки (по Москве) бесплатная случайная награда с весами из DAILY_BOX.
// С подпиской «Блеск» сундуков в день два (SUB.boxes).
// u.daily.boxN — сколько открыто сегодня; u.daily.boxOpened — открыт ли хоть один (по нему бот решает, напоминать ли).

import { DAILY_BOX, SUB } from '../config.js';
import { fail, grant, randInt, subActive } from './user.js';

export const boxLimit = (u, now = Date.now()) => (subActive(u, now) ? SUB.boxes : 1);
const opened = (u) => u.daily.boxN ?? (u.daily.boxOpened ? 1 : 0);
export const boxesLeft = (u, now = Date.now()) => Math.max(0, boxLimit(u, now) - opened(u));
// Следующий сундук — бонусный от «Блеска» (первый уже открыт сегодня).
export const boxBonus = (u, now = Date.now()) => opened(u) >= 1 && boxesLeft(u, now) > 0;

export function openDailyBox(u, now = Date.now()) {
  if (!boxesLeft(u, now)) fail('Сундук дня уже открыт — новый после 00:00 МСК');
  const total = DAILY_BOX.reduce((sum, r) => sum + r.w, 0);
  let roll = randInt(total);
  let idx = 0;
  while (roll >= DAILY_BOX[idx].w) { roll -= DAILY_BOX[idx].w; idx += 1; }
  u.daily.boxN = opened(u) + 1;
  u.daily.boxOpened = true;
  const { w, ...reward } = DAILY_BOX[idx];
  return { idx, reward: grant(u, reward, `daily-box-${u.daily.boxN}`), left: boxesLeft(u, now) };
}
