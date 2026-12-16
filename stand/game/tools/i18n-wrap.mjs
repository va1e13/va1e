// Обернуть русские тексты клиента в перевод $t(…) (i18n.js) и собрать ключи для словаря (09.11.2026, английская версия).
//   node tools/i18n-wrap.mjs public/app.js public/phase2.js …   — переписывает файлы на месте
//   node tools/i18n-wrap.mjs --keys public/app.js …             — только напечатать ключи (JSON), ничего не меняя
//
// Что оборачивается:
//   'Русская строка'                         → $t('Русская строка')
//   `<b>Текст ${a} текст</b> ${b}`            → `<b>${$t('Текст {0} текст', a)}</b> ${b}` — фраза между тегами целиком,
//                                              выражения внутри неё — местами {0}, {1}; атрибуты (placeholder, title,
//                                              aria-label) — так же, по значению.
// Что нет: комментарии и регулярные выражения; уже переведённое ($t(…)); формы слова для pl()/plural() (их переводит
// сам pl по таблице PLURALS); строки-сравнения (=== 'Текст', case 'Текст'), ключи объектов, аргументы .test/.includes/
// .startsWith/.match/.split/.replace/querySelector/… ; участки между «// i18n:off» и «// i18n:on» (админка).
import fs from 'node:fs';

const CYR = /[А-Яа-яЁё]/;
const SKIP_CALLS = new Set(['pl', 'plural', '$t', 'test', 'includes', 'startsWith', 'endsWith', 'match', 'matchAll', 'indexOf',
  'lastIndexOf', 'split', 'replace', 'replaceAll', 'querySelector', 'querySelectorAll', 'getElementById', 'closest', 'matches',
  'RegExp', 'sfx', 'api', 'setItem', 'getItem', 'removeItem', 'emit', 'haptic', 'notifyHaptic', 'localeCompare']);
const isIdent = (c) => /[A-Za-z0-9_$Ѐ-ӿ]/.test(c);
const KW_REGEX = new Set(['return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'new', 'delete', 'void', 'throw', 'yield', 'await']);

export function wrapSource(src, keys = new Set()) {
  let i = 0;
  const n = src.length;
  let off = false; // i18n:off
  // код до закрывающей скобки depth (для выражений ${…}); возвращает новый текст
  function code(stopAtBrace) {
    let out = '';
    let prev = ''; // последний значимый символ
    let prevAt = -1; // где он в исходнике (== и != отличить от присваивания)
    let prevWord = '';
    const calls = []; // имя вызова на каждую открытую «(» (или '' — просто скобка)
    let braces = 0;
    while (i < n) {
      const c = src[i];
      // комментарии
      if (c === '/' && src[i + 1] === '/') {
        const e = src.indexOf('\n', i);
        const text = src.slice(i, e < 0 ? n : e);
        if (/i18n:off/.test(text)) off = true;
        if (/i18n:on/.test(text)) off = false;
        out += text; i = e < 0 ? n : e; continue;
      }
      if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); out += src.slice(i, e + 2); i = e + 2; continue; }
      if (c === "'" || c === '"') {
        const s = i;
        i++;
        while (i < n && src[i] !== c) { if (src[i] === '\\') i++; i++; }
        i++;
        const lit = src.slice(s, i);
        // контекст: следующий значимый символ
        let k = i; while (k < n && /\s/.test(src[k])) k++;
        const next = src.slice(k, k + 3);
        const call = calls.length ? calls[calls.length - 1] : '';
        const keyPos = next[0] === ':' && (prev === '{' || prev === ',') ;
        // сравнение: == / != / === / !== перед строкой или после неё; одиночное «=» (присваивание, значение по умолчанию) — переводим
        const cmp = (prev === '=' && '=!'.includes(src[prevAt - 1] || '')) || prevWord === 'case' || /^(===|!==|==|!=)/.test(next);
        if (!off && CYR.test(lit) && !SKIP_CALLS.has(call) && !keyPos && !cmp && !(prev === '[' && next[0] === ']')) {
          keys.add(unquote(lit));
          out += `$t(${lit})`;
        } else out += lit;
        prev = c; prevAt = i - 1; prevWord = ''; continue;
      }
      if (c === '`') { out += template(); prev = '`'; prevWord = ''; continue; }
      if (c === '/') {
        const regex = !prev || '(,=:[!&|?{};+-*%<>~^'.includes(prev) || KW_REGEX.has(prevWord);
        if (regex) {
          const s = i; i++;
          let cls = false;
          while (i < n) { const d = src[i]; if (d === '\\') { i += 2; continue; } if (d === '[') cls = true; else if (d === ']') cls = false; else if (d === '/' && !cls) break; i++; }
          i++;
          while (i < n && /[a-z]/.test(src[i])) i++;
          out += src.slice(s, i); prev = ')'; prevWord = ''; continue;
        }
      }
      if (c === '{') { braces++; out += c; i++; prev = c; prevWord = ''; continue; }
      if (c === '}') {
        if (stopAtBrace && braces === 0) return out; // конец ${…}: «}» не съедаем
        braces--; out += c; i++; prev = c; prevWord = ''; continue;
      }
      if (c === '(') { calls.push(prevWord); out += c; i++; prev = c; prevWord = ''; continue; }
      if (c === ')') { calls.pop(); out += c; i++; prev = c; prevWord = ''; continue; }
      if (isIdent(c)) {
        let k = i; while (k < n && isIdent(src[k])) k++;
        prevWord = src.slice(i, k); out += prevWord; prev = 'a'; i = k; continue;
      }
      if (/\s/.test(c)) { out += c; i++; continue; }
      out += c; prev = c; prevAt = i; prevWord = ''; i++;
    }
    return out;
  }
  // `…` на позиции i: части — текст и выражения (выражения переводятся рекурсивно); потом обёртка фраз
  function template() {
    i++; // `
    const parts = []; // { s: текст } | { e: код выражения (уже переписанный) }
    let s = '';
    while (i < n) {
      const c = src[i];
      if (c === '\\') { s += src.slice(i, i + 2); i += 2; continue; }
      if (c === '`') { i++; break; }
      if (c === '$' && src[i + 1] === '{') {
        parts.push({ s }); s = '';
        i += 2;
        const e = code(true);
        i++; // }
        parts.push({ e });
        continue;
      }
      s += c; i++;
    }
    parts.push({ s });
    return '`' + (off ? parts.map((p) => (p.e !== undefined ? '${' + p.e + '}' : p.s)).join('') : wrapTemplate(parts, keys)) + '`';
  }
  const out = code(false);
  return out;
}

function unquote(lit) {
  const q = lit[0];
  return lit.slice(1, -1).replace(new RegExp('\\\\' + q, 'g'), q).replace(/\\\\/g, '\\');
}
const jsStr = (s) => "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n') + "'";

// Фразы шаблона: последовательности [текст без тегов | выражение] между тегами, где есть кириллица.
// Внутри тега — только значения атрибутов (="…") с кириллицей.
function wrapTemplate(parts, keys) {
  // разметить поток символов: каждый текстовый символ — 'tag' | 'attr' | 'text'; выражения — 'expr'
  const items = []; // { kind: 'ch', ch, zone } | { kind: 'expr', e, zone }
  let inTag = false, inAttr = false, attrQ = '';
  for (const p of parts) {
    if (p.e !== undefined) { items.push({ kind: 'expr', e: p.e, zone: inTag ? (inAttr ? 'attr' : 'tag') : 'text' }); continue; }
    for (let k = 0; k < p.s.length; k++) {
      const ch = p.s[k];
      let zone;
      if (!inTag && ch === '<' && /[A-Za-z/!]/.test(p.s[k + 1] || '')) { inTag = true; zone = 'tag'; }
      else if (inTag && !inAttr && ch === '>') { zone = 'tag'; inTag = false; }
      else if (inTag && !inAttr && (ch === '"' || ch === "'") && p.s[k - 1] === '=') { inAttr = true; attrQ = ch; zone = 'tag'; }
      else if (inTag && inAttr && ch === attrQ) { inAttr = false; zone = 'tag'; }
      else zone = inTag ? (inAttr ? 'attr' : 'tag') : 'text';
      items.push({ kind: 'ch', ch, zone });
    }
  }
  // группы подряд идущих элементов одной зоны text / attr
  let out = '';
  let k = 0;
  while (k < items.length) {
    const it = items[k];
    if (it.zone === 'tag') { out += it.kind === 'ch' ? it.ch : '${' + it.e + '}'; k++; continue; }
    let j = k;
    while (j < items.length && items[j].zone === it.zone) j++;
    out += phrase(items.slice(k, j), keys);
    k = j;
  }
  return out;
}

// фраза: если в тексте есть кириллица — ${$t('ключ с {0}…', выражения…)}, пробелы по краям — снаружи
function phrase(list, keys) {
  const text = list.filter((x) => x.kind === 'ch').map((x) => x.ch).join('');
  const raw = () => list.map((x) => (x.kind === 'ch' ? x.ch : '${' + x.e + '}')).join('');
  if (!CYR.test(text)) return raw();
  // края: пробелы и выражения по краям, если за ними нет кириллицы до края, оставляем снаружи
  let a = 0, b = list.length;
  const lead = () => { let s = ''; while (a < b && list[a].kind === 'ch' && /\s/.test(list[a].ch)) s += list[a++].ch; return s; };
  const pre = lead();
  let post = '';
  while (b > a && list[b - 1].kind === 'ch' && /\s/.test(list[b - 1].ch)) post = list[--b].ch + post;
  const body = list.slice(a, b);
  // кириллица только в выражениях → оставить как есть
  let key = '';
  const args = [];
  for (const x of body) {
    if (x.kind === 'ch') key += x.ch === '{' ? '{{' : x.ch === '}' ? '}}' : x.ch;
    else { key += `{${args.length}}`; args.push(x.e); }
  }
  // HTML-сущности и экранирование шаблона внутри ключа оставляем как есть (ключ = видимый исходный текст)
  const plain = key.replace(/\\`/g, '`').replace(/\\\$/g, '$').replace(/\\\\/g, '\\');
  keys.add(plain);
  return pre + '${$t(' + jsStr(plain) + (args.length ? ', ' + args.join(', ') : '') + ')}' + post;
}

if (process.argv[1] && process.argv[1].endsWith('i18n-wrap.mjs')) {
  const args = process.argv.slice(2);
  const onlyKeys = args.includes('--keys');
  const files = args.filter((a) => !a.startsWith('--'));
  const all = new Set();
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    const keys = new Set();
    const out = wrapSource(src, keys);
    for (const k of keys) all.add(k);
    if (!onlyKeys && out !== src) fs.writeFileSync(f, out);
    console.error(`${f}: ${keys.size} фраз`);
  }
  if (onlyKeys) console.log(JSON.stringify([...all].sort(), null, 1));
}
