// Язык игры (09.11.2026, английская версия; README «Английская версия»). Русский — исходный: ключ перевода — сам
// русский текст, {0}, {1} — места для вставок (их проставляет tools/i18n-wrap.mjs). Английский словарь (i18n-en.js)
// грузится, только если язык английский, — до запуска остального кода: страница подключает boot.js, он ждёт loadLang
// и только потом грузит app.js (index.html заранее ставит словарь в modulepreload), русским игрокам он не нужен.
// До 06.12.2026 здесь был await на верхнем уровне модуля — старые встроенные браузеры Android (Chrome до 89) такой
// модуль не разбирают («SyntaxError: Unexpected reserved word»), и игра у них не открывалась: await вне функций не писать.
// Язык: ?lang=en|ru в адресе → выбор в настройках (localStorage uwuLang) → язык Telegram: русскоязычные — ru, остальные — en
// (последнее — только с AUTO_EN). Решает index.html (window.__uwuLang, им же подписаны первые запросы), здесь — запасной путь.
// Нет перевода — остаётся русский текст, ключ копится в window.__i18nMiss (смотреть в консоли при проверке глазами);
// по коду недостающее находит node tools/i18n-check.mjs.

const RU = new Set(['ru', 'uk', 'be', 'kk', 'ky', 'uz', 'tg', 'az', 'hy', 'ka', 'mo', 'tt', 'ba', 'cv', 'sah']);
const AUTO_EN = false; // английский сам по языку Telegram; пока перевод не закончен — только ?lang=en и выбор в настройках
let LANG = 'ru';
let DICT = null, PLURALS = null;

export const lang = () => LANG;
export const locale = () => (LANG === 'en' ? 'en-US' : 'ru-RU'); // числа и даты: 15 005 / 15,005

export function detectLang() {
  const pre = globalThis.__uwuLang; // index.html уже решил (там же AUTO_EN для первых запросов до запуска кода)
  if (pre === 'en' || pre === 'ru') return pre;
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (q === 'en' || q === 'ru') { try { localStorage.setItem('uwuLang', q); } catch {} return q; }
  } catch {}
  try { const s = localStorage.getItem('uwuLang'); if (s === 'en' || s === 'ru') return s; } catch {}
  if (!AUTO_EN) return 'ru';
  const code = String(globalThis.Telegram?.WebApp?.initDataUnsafe?.user?.language_code || globalThis.navigator?.language || 'ru').toLowerCase().slice(0, 2);
  return RU.has(code) ? 'ru' : 'en';
}

export async function loadLang() {
  LANG = detectLang();
  if (LANG === 'en') {
    try { const m = await import('/i18n-en.js'); DICT = m.default; PLURALS = m.PLURALS || {}; } catch (e) { console.warn('перевод не загрузился', e); LANG = 'ru'; }
  }
  try { document.documentElement.lang = LANG; } catch {}
  return LANG;
}

// словарь — до того, как модули игры посчитают свои константы с текстами (дни, стили, вкладки): loadLang зовёт boot.js
// и грузит app.js (а с ним все модули) только после него

export function setLang(l) { try { localStorage.setItem('uwuLang', l === 'en' ? 'en' : 'ru'); } catch {} }

const miss = (k) => { try { (globalThis.__i18nMiss ||= new Set()).add(k); } catch {} };
// {0}, {1} — вставки; {{ и }} — сами скобки (так их пишет i18n-wrap.mjs в ключах из шаблонов). Один проход:
// вставленный текст (ник, число, разметка) больше не разбирается
const fill = (s, args) => (s.includes('{') || s.includes('}')
  ? s.replace(/\{\{|\}\}|\{(\d+)\}/g, (m, k) => (k === undefined ? m[0] : k < args.length ? String(args[k] ?? '') : m))
  : s);

export function $t(key, ...args) {
  let s = key;
  if (DICT) {
    let v = DICT[key];
    if (v === undefined) { // пробелы по краям — не часть перевода
      const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(key);
      if (m[2] !== key && DICT[m[2]] !== undefined) v = m[1] + DICT[m[2]] + m[3];
    }
    if (v !== undefined) s = v; else miss(key);
  }
  return fill(s, args);
}

// Склонение по числу: русские три формы; на английском — две (по первой русской форме в PLURALS)
// или сами формы, если они уже переведены через $t, — по английскому правилу: одна или много
export function plural(n, one, few, many) {
  if (PLURALS) {
    const e = PLURALS[one];
    if (e) return Math.abs(Number(n)) === 1 ? e[0] : e[1];
    if (!/[А-Яа-яЁё]/.test(one)) return Math.abs(Number(n)) === 1 ? one : many;
    miss(`pl:${one}`);
  }
  const m = Math.abs(Math.round(Number(n) || 0)) % 100, k = m % 10;
  return m > 10 && m < 20 ? many : k === 1 ? one : k >= 2 && k <= 4 ? few : many;
}
