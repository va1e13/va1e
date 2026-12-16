// Обязательная подписка на канал игры (config.js, CHANNEL): после обучения играть дальше можно, только подписавшись.
// Подписку проверяет бот (getChatMember) — для этого он должен быть администратором канала. Не смог проверить
// (бот не админ, канал не найден, сбой Telegram) — игрока не держим: отметка soft, новая попытка через softMinutes.
// Подписавшегося перепроверяем каждые recheckMinutes: отписался — экран подписки возвращается.
import { CHANNEL } from '../config.js';

export const channelUrl = () => `https://t.me/${CHANNEL.username}`;
const IN = new Set(['creator', 'administrator', 'member']);

// Показывать ли игроку экран подписки: обучение пройдено (или пропущено), а свежей отметки «подписан» нет.
export function channelNeed(u, now, on) {
  if (!on || !CHANNEL.on) return false;
  if (u.tutorial && !u.tutorial.done) return false;
  const c = u.chan;
  if (!c || !c.ok) return true;
  return now - c.at >= (c.soft ? CHANNEL.softMinutes : CHANNEL.recheckMinutes) * 60e3;
}

// Спросить Telegram. { ok } — подписан ли; soft — проверить не вышло (тогда ok: true, игрока не держим).
export async function channelCheck(bot, userId) {
  try {
    const m = await bot('getChatMember', { chat_id: `@${CHANNEL.username}`, user_id: userId });
    const ok = IN.has(m?.status) || (m?.status === 'restricted' && m.is_member === true);
    return { ok, soft: false };
  } catch (e) {
    return { ok: true, soft: true, error: String(e?.message || e).slice(0, 200) };
  }
}

// Видит ли бот подписчиков канала: он должен быть его администратором. Зовёт index.js при запуске и пишет итог владельцу.
export async function channelProbe(bot) {
  const channel = CHANNEL.username;
  try {
    const me = await bot('getMe', {});
    const m = await bot('getChatMember', { chat_id: `@${channel}`, user_id: me.id });
    if (m?.status === 'administrator' || m?.status === 'creator') return { ok: true, channel };
    return { ok: false, channel, error: `status: ${m?.status || 'unknown'}` };
  } catch (e) {
    return { ok: false, channel, error: String(e?.message || e).slice(0, 200) };
  }
}
