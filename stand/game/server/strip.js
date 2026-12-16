// Комментарии в стилях и коде игрокам не нужны: сервер снимает их при отдаче (в репозитории они остаются).
// Замер 09.11.2026 (brotli 11): стили 121 → 92 КБ, код 215 → 172 КБ — первый вход на ~70 КБ легче.
// CSS — все /* … */ вне строк, отступы и пустые строки. JS — только строки целиком из // комментария и только
// если разбор файла сошёлся (строки, шаблоны `…${}`, регулярные выражения); не сошёлся — файл отдаётся как есть.

const NL = 10, CR = 13, SP = 32, TAB = 9, SLASH = 47, STAR = 42, BSL = 92, BQ = 96, DQ = 34, SQ = 39;

export function stripCss(src) {
  const out = [];
  let i = 0, from = 0, q = 0;
  const n = src.length;
  while (i < n) {
    const c = src.charCodeAt(i);
    if (q) {
      if (c === BSL) i += 2;
      else { if (c === q) q = 0; i++; }
      continue;
    }
    if (c === DQ || c === SQ) { q = c; i++; continue; }
    // url(без кавычек) — внутри может быть что угодно, кроме ")"
    if ((c === 117 || c === 85) && /^url\(\s*[^'"\s)]/i.test(src.slice(i, i + 6))) {
      const j = src.indexOf(')', i);
      i = j < 0 ? n : j + 1;
      continue;
    }
    if (c === SLASH && src.charCodeAt(i + 1) === STAR) {
      out.push(src.slice(from, i));
      const j = src.indexOf('*/', i + 2);
      i = from = j < 0 ? n : j + 2;
      continue;
    }
    i++;
  }
  if (q) return src; // строка не закрылась — не трогаем
  out.push(src.slice(from));
  const text = out.join('');
  // отступы и пустые строки; строка с переносом через «\» (продолжение строки в CSS) — тогда только комментарии
  return /\\\r?\n/.test(text) ? text : text.replace(/[ \t\r]*\n[ \t\r\n]*/g, '\n').trim() + '\n';
}

const KEYWORDS_BEFORE_REGEX = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);
const isIdent = (c) => (c >= 97 && c <= 122) || (c >= 65 && c <= 90) || (c >= 48 && c <= 57) || c === 95 || c === 36 || c > 127;

// Строки-комментарии [от, до) в коде; null — разбор не сошёлся (тогда файл не трогаем).
export function commentLines(src) {
  const n = src.length;
  const cut = []; // [от, до) — строки-комментарии целиком
  const stack = []; // фигурные скобки: 0 — обычная, 1 — `${` внутри шаблона
  let i = 0, prev = 0, prevWord = '', lineStart = true, tpl = 0; // tpl — сколько `${` открыто
  const fail = () => null;
  const lineComment = (at) => { // строка целиком из // комментария, начиная с at
    let k = at;
    while (k < n && (src.charCodeAt(k) === SP || src.charCodeAt(k) === TAB)) k++;
    if (src.charCodeAt(k) !== SLASH || src.charCodeAt(k + 1) !== SLASH) return -1;
    const e = src.indexOf('\n', k);
    return e < 0 ? n : e + 1;
  };
  // шаблон `…`: до закрывающей «`» или до «${»; возвращает позицию после неё, -1 — не закрыт
  const template = (k) => {
    while (k < n) {
      const c = src.charCodeAt(k);
      if (c === BSL) { k += 2; continue; }
      if (c === BQ) return { at: k + 1, open: false };
      if (c === 36 && src.charCodeAt(k + 1) === 123) return { at: k + 2, open: true };
      k++;
    }
    return null;
  };
  while (i < n) {
    if (lineStart && !tpl) { // комментарий-строка только в обычном коде, не внутри `${}`
      const e = lineComment(i);
      if (e >= 0) { cut.push([i, e]); i = e; continue; }
    }
    lineStart = false;
    const c = src.charCodeAt(i);
    if (c === NL) { lineStart = true; i++; continue; }
    if (c === SP || c === TAB || c === CR) { i++; continue; }
    if (c === SLASH && src.charCodeAt(i + 1) === SLASH) { const e = src.indexOf('\n', i); i = e < 0 ? n : e; continue; }
    if (c === SLASH && src.charCodeAt(i + 1) === STAR) { const e = src.indexOf('*/', i + 2); if (e < 0) return fail(); i = e + 2; continue; }
    if (c === DQ || c === SQ) {
      let k = i + 1;
      for (;;) {
        if (k >= n) return fail();
        const d = src.charCodeAt(k);
        if (d === BSL) { k += 2; continue; }
        if (d === NL) return fail();
        k++;
        if (d === c) break;
      }
      i = k; prev = c; prevWord = ''; continue;
    }
    if (c === BQ) {
      const t = template(i + 1);
      if (!t) return fail();
      if (t.open) { stack.push(1); tpl++; }
      i = t.at; prev = c; prevWord = ''; continue;
    }
    if (c === 123) { stack.push(0); i++; prev = c; prevWord = ''; continue; }
    if (c === 125) {
      if (!stack.length) return fail();
      if (stack.pop() === 1) { // конец `${…}` — дальше снова текст шаблона
        tpl--;
        const t = template(i + 1);
        if (!t) return fail();
        if (t.open) { stack.push(1); tpl++; }
        i = t.at; prev = BQ; prevWord = ''; continue;
      }
      i++; prev = c; prevWord = ''; continue;
    }
    if (c === SLASH) {
      const regex = !prev || '(,=:[!&|?{};+-*%<>~^'.includes(String.fromCharCode(prev)) || KEYWORDS_BEFORE_REGEX.has(prevWord);
      if (!regex) { i++; prev = c; prevWord = ''; continue; }
      let k = i + 1, cls = false;
      for (;;) {
        if (k >= n) return fail();
        const d = src.charCodeAt(k);
        if (d === NL) return fail();
        if (d === BSL) { k += 2; continue; }
        if (d === 91) cls = true; else if (d === 93) cls = false; else if (d === SLASH && !cls) break;
        k++;
      }
      k++;
      while (k < n && isIdent(src.charCodeAt(k))) k++; // флаги
      i = k; prev = 41; prevWord = ''; continue; // после регулярного выражения «/» — деление, как после «)»
    }
    if (isIdent(c)) {
      let k = i + 1;
      while (k < n && isIdent(src.charCodeAt(k))) k++;
      prevWord = src.slice(i, k); prev = c; i = k; continue;
    }
    prev = c; prevWord = ''; i++;
  }
  return stack.length ? fail() : cut;
}

export function stripJs(src) {
  const cut = commentLines(src);
  if (!cut?.length) return src;
  const out = [];
  let from = 0;
  for (const [a, b] of cut) { out.push(src.slice(from, a)); from = b; }
  out.push(src.slice(from));
  return out.join('');
}
