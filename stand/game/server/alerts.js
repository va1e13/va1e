// Оповещения владельцу в Telegram (09.11.2026): новые виды сбоев у игроков (и неожиданные перезагрузки — так падает
// игра на телефоне), ошибки сервера, отказы и сбои оплаты, запуск сервера, сводка за сутки (game/analytics.js).
// Шлёт бот в личку OWNER_ID и тем, кто в ALERT_TO (.env, id через запятую). Без токена бота и в тестах — молчит.
//
// Каждый вид (key) — не чаще раза в every мс: шквал одинаковых ошибок после неудачного обновления не превращается
// в спам. Придержанное приходит строкой «и ещё N таких» со следующим сообщением этого вида. Время последнего —
// в meta (alert:<key>), чтобы перезапуск сервера не сбрасывал паузу.

import { getMeta, setMeta } from './db.js';

let ctx = null;
const held = new Map(); // key → сколько придержали с прошлого сообщения

export function initAlerts({ db, env, bot }) {
  const to = [...new Set([env.OWNER_ID, ...String(env.ALERT_TO || '').split(',')].map((x) => Number(String(x).trim())).filter((x) => x > 0))];
  ctx = env.BOT_TOKEN && to.length ? { db, bot, to } : null;
  return !!ctx;
}

export const escHtml = (s) => String(s ?? '').replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));

export function alert(key, html, { every = 30 * 60e3 } = {}) {
  if (!ctx) return false;
  const now = Date.now();
  const mk = `alert:${String(key).slice(0, 80)}`;
  let last = 0;
  try { last = Number(getMeta(ctx.db, mk)) || 0; } catch {}
  if (every > 0 && now - last < every) { held.set(mk, (held.get(mk) || 0) + 1); return false; }
  try { setMeta(ctx.db, mk, String(now)); } catch {}
  const more = held.get(mk);
  held.delete(mk);
  const text = (html + (more ? `\n<i>и ещё ${more} таких с прошлого сообщения</i>` : '')).slice(0, 4000);
  for (const id of ctx.to) {
    Promise.resolve(ctx.bot('sendMessage', { chat_id: id, text, parse_mode: 'HTML', link_preview_options: { is_disabled: true } }))
      .catch((e) => console.error('оповещение:', e.message));
  }
  return true;
}

// Ошибка сервера: вид — по названию и тексту ошибки (без чисел, чтобы «id 123» и «id 456» были одним видом)
export function serverError(e, where = '') {
  const msg = String(e?.message || e || 'ошибка');
  const sig = `${e?.name || 'Error'}:${msg.replace(/\d+/g, '#')}`.slice(0, 70);
  const stack = String(e?.stack || '').split('\n').slice(1, 4).map((s) => s.trim()).join('\n');
  return alert(`server:${sig}`, `🛑 <b>Ошибка сервера</b>${where ? ` · ${escHtml(where)}` : ''}\n${escHtml(msg.slice(0, 300))}${stack ? `\n<code>${escHtml(stack)}</code>` : ''}`);
}

export const _resetAlerts = () => { ctx = null; held.clear(); }; // тестам
