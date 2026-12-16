// Закрытый тест (14.11.2026, хозяин игры: «залить обнову, чтобы затестить, но чтоб эта обнова была только у нескольких
// игроков, чтоб можно было проверить баги и исправить их»). Новое выкладывается на боевой сервер как обычно, но видят
// его только тестеры — админы и игроки из списка, — пока хозяин не откроет его всем в админке (вкладка «Тест»).
//
// Что сейчас на тесте — BETA_KEYS. Состояние — meta 'beta': { testers: [id, …], open: { <ключ>: true } }.
// Закрытый тест включает только боевой сервер (index.js, betaGate): в разработке и в тестах новое видят все.
// Раздел, которого в BETA_KEYS нет, открыт всегда: убрал ключ отсюда — новое вышло для всех насовсем.
// Список и переключатель — в game/admin-panel.js (betaView, betaAdd, betaRemove, betaOpen); кто что видит — api.js.
import { getMeta, setMeta } from '../db.js';

export const BETA_KEYS = ['guild', 'guildb', 'items', 'gwar'];
const KEY = 'beta';

// состояние теста; мусор в записи — как пустое
export function readBeta(db) {
  let s = null;
  try { s = JSON.parse(getMeta(db, KEY) || 'null'); } catch {}
  return {
    testers: Array.isArray(s?.testers) ? [...new Set(s.testers.filter((x) => Number.isSafeInteger(x) && x > 0))] : [],
    open: Object.fromEntries(BETA_KEYS.map((k) => [k, s?.open?.[k] === true])),
  };
}
export const writeBeta = (db, s) => setMeta(db, KEY, JSON.stringify({ testers: s.testers, open: s.open }));

// Видит ли игрок раздел key. gate — закрытый тест включён на этом сервере; admin — игрок админ (админы видят всё).
export function hasFeature(db, gate, key, id, admin) {
  if (!gate || !BETA_KEYS.includes(key) || admin) return true;
  const s = readBeta(db);
  return s.open[key] || s.testers.includes(id);
}
