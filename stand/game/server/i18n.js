// Английская версия на сервере (09.11.2026). Игра считает и пишет всё по-русски, а английским игрокам ответ
// переводится целиком перед отправкой: каждая строка ответа (значения, не ключи), в которой есть кириллица, ищется
// в словаре server/i18n-en.js — сначала как есть, потом по шаблонам с {0}, {1} (части шаблона переводятся тем же
// словарём: имя карты, слово после числа). Чего нет в словаре — уходит по-русски. Ответ копируется, исходные объекты
// (конфиг, кэши) не меняются. Язык: заголовок x-lang (en / ru) у запросов игры, ?lang= у GET /api/roster;
// для сообщений бота — u.lang (последний язык игрока в игре, пишет api.js).
import EN from './i18n-en.js';

const CYR = /[А-Яа-яЁё]/;
const exact = new Map();
const templates = [];
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

for (const [k, v] of Object.entries(EN)) {
  if (!/\{\d+\}/.test(k)) { exact.set(k, v); continue; }
  // шаблон без русских слов вне вставок («{0} {1}») поймал бы что угодно — такие не берём
  if (!CYR.test(k.replace(/\{\d+\}/g, ''))) continue;
  const order = [];
  let lit = 0;
  const src = k.split(/(\{\d+\})/).map((p) => {
    const m = /^\{(\d+)\}$/.exec(p);
    if (m) { order.push(Number(m[1])); return '([\\s\\S]+?)'; }
    lit += p.length;
    return escRe(p);
  }).join('');
  templates.push({ re: new RegExp(`^${src}$`), order, v, lit, first: k[0] === '{' ? '' : k[0] });
}
// сначала шаблоны с самым длинным постоянным текстом: «Тебе нужен {0}-й уровень» раньше «{0} нужен {1}-й уровень»
templates.sort((a, b) => b.lit - a.lit);

export const LANGS = ['ru', 'en'];
export const langOf = (v) => (v === 'en' ? 'en' : 'ru');
// Английский сам по языку Telegram — как AUTO_EN в public/i18n.js (и в index.html): пока перевод не проверен
// целиком, английский только у тех, кто выбрал его в игре (u.lang)
export const AUTO_EN = false;
const RU_CODES = new Set(['ru', 'uk', 'be', 'kk', 'ky', 'uz', 'tg', 'az', 'hy', 'ka', 'mo', 'tt', 'ba', 'cv', 'sah']);
/** Язык сообщений бота: выбранный в игре, иначе (с AUTO_EN) — по языку Telegram */
export function botLang(u, tgCode) {
  if (u?.lang === 'en' || u?.lang === 'ru') return u.lang;
  if (!AUTO_EN || !tgCode) return 'ru';
  return RU_CODES.has(String(tgCode).toLowerCase().slice(0, 2)) ? 'ru' : 'en';
}

/** Язык запроса игры: x-lang, у GET — ?lang= */
export function reqLang(req, url) {
  const h = req?.headers?.['x-lang'];
  if (h) return langOf(String(h));
  return langOf(url?.searchParams?.get('lang'));
}

export function trText(s, depth = 0) {
  if (typeof s !== 'string' || !CYR.test(s)) return s;
  const e = exact.get(s);
  if (e !== undefined) return e;
  const sp = /^(\s*)([\s\S]*?)(\s*)$/.exec(s);
  if (sp[1] || sp[3]) {
    const e2 = exact.get(sp[2]);
    if (e2 !== undefined) return sp[1] + e2 + sp[3];
  }
  if (depth > 3) return s;
  for (const t of templates) {
    if (t.first && s[0] !== t.first) continue;
    const m = t.re.exec(s);
    if (!m) continue;
    const args = [];
    t.order.forEach((n, i) => { args[n] = trText(m[i + 1], depth + 1); });
    return t.v.replace(/\{(\d+)\}/g, (x, n) => (args[n] !== undefined ? args[n] : x));
  }
  return s;
}

// Поля с текстом самих игроков (сообщение чата гильдии — raw): перевод их не трогает. Иначе фраза, совпавшая со строкой
// или шаблоном словаря («Нужно 5 искр»), пришла бы английскому игроку «переведённой».
const RAW_KEYS = new Set(['raw']);
/** Копия значения с переведёнными строками (ключи объектов не трогаются) */
export function trDeep(x, seen = new Map()) {
  if (typeof x === 'string') return trText(x);
  if (!x || typeof x !== 'object') return x;
  if (seen.has(x)) return seen.get(x);
  if (Array.isArray(x)) {
    const out = [];
    seen.set(x, out);
    for (const v of x) out.push(trDeep(v, seen));
    return out;
  }
  if (typeof x.toJSON === 'function' || Buffer.isBuffer(x)) return x;
  const out = {};
  seen.set(x, out);
  for (const k of Object.keys(x)) out[k] = RAW_KEYS.has(k) ? x[k] : trDeep(x[k], seen);
  return out;
}

/** Текст на языке игрока (для бота): t('Открыть UWU', u.lang) */
export const tr = (s, lang) => (lang === 'en' ? trText(s) : s);
export const trFor = (x, lang) => (lang === 'en' ? trDeep(x) : x);

/** Ответ API на языке запроса; админка остаётся по-русски */
export function trResponse(name, r, lang) {
  if (lang !== 'en' || name.startsWith('admin/')) return r;
  return trDeep(r);
}
