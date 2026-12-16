// Старые встроенные браузеры Android (06.12.2026; оповещение «Новый сбой у игрока» с основного бота: Xiaomi MI CC 9e,
// Android 10, Telegram — «Uncaught SyntaxError: Unexpected reserved word» при загрузке, игра не открывалась вовсе).
// На телефонах без Google Play встроенный браузер годами не обновляется. Причина — await на верхнем уровне модуля:
// i18n.js ждал английский словарь, а Chrome до 89 такой модуль не разбирает, и вместе с ним не запускается весь код игры.
// Теперь словарь ждёт boot.js (через .then) и только потом грузит app.js; функции браузера новее Chrome 85, которые зовёт
// клиент, index.html дописывает до запуска кода (только если их нет). Нижняя граница — Chrome 85: в коде есть ||=.
// Здесь: await вне функций нет ни в одном файле клиента, синтаксиса новее Chrome 85 нет, игра запускается через boot.js,
// у каждой новой функции, которой пользуется клиент, есть замена, и замены работают там, где своих функций нет.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const PUB = fileURLToPath(new URL('../public/', import.meta.url));
const read = (f) => fs.readFileSync(path.join(PUB, f), 'utf8');
function clientFiles() {
  const out = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.m?js$/.test(e.name)) out.push(p);
    }
  })(PUB);
  return out.map((p) => ({ name: path.relative(PUB, p).split(path.sep).join('/'), src: fs.readFileSync(p, 'utf8') }));
}
const blank = (s) => s.replace(/[^\n]/g, ' '); // строки остаются на своих местах — номер строки в ошибке верный

// Модуль без import / export — как обычный код (строки и номера строк те же)
function asScript(src) {
  return src
    .replace(/^[ \t]*import\s+(?:[\w$*{}\s,]+?\s+from\s+)?(['"])[^'"\n]+\1[ \t]*;?/gm, blank)
    .replace(/^[ \t]*export\s*(?:\*\s*(?:as\s+[\w$]+\s*)?from\s*(['"])[^'"\n]+\1|\{[^}]*\}(?:\s*from\s*(['"])[^'"\n]+\2)?)[ \t]*;?/gm, blank)
    .replace(/^([ \t]*)export\s+default\s+/gm, '$1globalThis.__d = ')
    .replace(/^([ \t]*)export\s+(?=(?:async\s+)?function\b|const\b|let\b|var\b|class\b)/gm, '$1')
    .replace(/\bimport\.meta\b/g, '({})');
}

test('await вне функций нет ни в одном файле клиента (Chrome до 89 такой модуль не разбирает — игра не открывается)', () => {
  // Код файла — внутри статического блока класса: там await запрещён так же, как в старых браузерах на верхнем уровне
  // модуля, а внутри async-функций, как и везде, разрешён
  const bad = [];
  const files = clientFiles();
  assert.ok(files.length > 20 && files.some((f) => f.name === 'app.js') && files.some((f) => f.name === 'boot.js'), 'файлы клиента нашлись');
  for (const f of files) {
    try {
      new vm.Script(`class __Probe { static {\n${asScript(f.src)}\n} }`, { filename: f.name, lineOffset: -1 });
    } catch (e) {
      const at = /:(\d+)\s*$/m.exec(String(e.stack).split('\n')[0]);
      bad.push(`${f.name}${at ? `:${at[1]}` : ''} — ${e.message}`);
    }
  }
  assert.deepEqual(bad, [], 'await на верхнем уровне модуля (или код, который так не разбирается) — перенеси ожидание в функцию, как boot.js');
});

test('синтаксиса новее Chrome 85 в клиенте нет', () => {
  const NEW = [
    ['static { } в классе (Chrome 94)', /\bstatic\s*\{/],
    ['#поле in объект (Chrome 91)', /#[A-Za-z_$][\w$]*\s+in\s/],
    ['флаги регулярного выражения d / v (Chrome 90 / 112)', /new RegExp\([^)]*,\s*['"`][gimsuy]*[dv][gimsuy]*['"`]\)/],
    ['модификаторы в регулярном выражении (?i: (Chrome 125)', /\(\?-?[ims]+(?:-[ims]+)?:/],
    ['import … with { type } (Chrome 123)', /\bfrom\s*['"][^'"]+['"]\s*(?:with|assert)\s*\{/],
  ];
  const bad = [];
  for (const f of clientFiles()) {
    for (const [what, re] of NEW) {
      const m = re.exec(f.src);
      if (m) bad.push(`${f.name}:${f.src.slice(0, m.index).split('\n').length} — ${what}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('index.html запускает игру через boot.js: сначала язык и словарь, потом app.js — тот же модуль i18n.js', () => {
  const html = read('index.html'), boot = read('boot.js');
  const mods = [...html.matchAll(/<script\b[^>]*type="module"[^>]*>/g)].map((m) => m[0]);
  assert.deepEqual(mods, ['<script type="module" src="/boot.js">'], 'модуль на странице один — boot.js');
  assert.ok(html.indexOf('window.structuredClone') > 0 && html.indexOf('window.structuredClone') < html.indexOf('src="/boot.js"'), 'замены — до запуска кода');
  assert.match(html, /<link rel="modulepreload" href="\/i18n\.js">/, 'i18n.js грузится сразу, вместе с остальными модулями');
  assert.match(html, /<link rel="modulepreload" href="\/app\.js">/);
  assert.match(boot, /^import \{ loadLang \} from '\/i18n\.js';$/m);
  // за app.js — разбор сбоя загрузки (08.12.2026, test/boot-retry.test.js)
  assert.match(boot, /^loadLang\(\)\.then\(\(\) => import\('\/app\.js'\)\)\.then\($/m);
  // адреса от корня: сервер дописывает к ним одну и ту же ?v= — иначе у boot.js и игры были бы два разных i18n.js, и
  // словарь, загруженный boot.js, игра бы не увидела
  for (const f of clientFiles()) {
    for (const m of f.src.matchAll(/\b(?:from|import)\s*\(?\s*(['"])([^'"\n]*i18n(?:-en)?\.js)\1/g)) {
      assert.ok(m[2] === '/i18n.js' || m[2] === '/i18n-en.js', `${f.name}: ${m[2]} — подключать от корня, как '/i18n.js'`);
    }
  }
  assert.doesNotMatch(read('app.js'), /boot\.js/, 'app.js сам boot.js не грузит');
  // версия кода в отчёте о сбое — из адреса boot.js
  assert.match(html, /document\.querySelector\('script\[src\*="\/boot\.js"\]'\)/);
});

test('i18n.js ничего не ждёт при загрузке; loadLang ставит язык и словарь', async () => {
  const src = read('i18n.js');
  assert.doesNotMatch(src.replace(/\/\/[^\n]*/g, ''), /^(?:await\b|(?:export\s+)?(?:const|let|var)\s+[\w$]+\s*=\s*await\b)/m);
  assert.match(src, /^export async function loadLang\(\) \{$/m);
});

// Замены из index.html: вынимаем блок и запускаем его там, где своих функций нет (их удаляем перед запуском)
function polyfills() {
  const html = read('index.html');
  const m = /<script>\s*(\/\/ Старые WebView[\s\S]*?)<\/script>/.exec(html);
  assert.ok(m, 'блок замен для старых браузеров в index.html');
  return m[1];
}
function oldBrowser() {
  const ctx = vm.createContext({});
  vm.runInContext(`var window = globalThis;
    delete Object.hasOwn; delete Array.prototype.at; delete String.prototype.at;
    delete Array.prototype.findLast; delete Array.prototype.findLastIndex;
    function Element() { this.kids = []; }
    Object.defineProperty(Element.prototype, 'lastChild', { get() { return this.kids[this.kids.length - 1] || null; } });
    Element.prototype.removeChild = function (n) { this.kids.splice(this.kids.lastIndexOf(n), 1); return n; };
    Element.prototype.append = function () { for (var i = 0; i < arguments.length; i++) this.kids.push(arguments[i]); };
    function CanvasRenderingContext2D() { this.ops = []; }
    ['moveTo', 'arcTo', 'closePath'].forEach(function (k) { CanvasRenderingContext2D.prototype[k] = function () { this.ops.push(k); }; });`, ctx);
  return ctx;
}

test('замены работают в браузере без structuredClone, .at, .findLast, Object.hasOwn, roundRect и replaceChildren', () => {
  const ctx = oldBrowser();
  const run = (code) => vm.runInContext(code, ctx);
  assert.equal(run('typeof structuredClone + typeof Object.hasOwn + typeof [].at + typeof [].findLast + typeof Element.prototype.replaceChildren'),
    'undefinedundefinedundefinedundefinedundefined', 'функций до замен нет');
  run(polyfills());
  assert.equal(run('JSON.stringify([[1, 2, 3].at(-1), [1, 2, 3].at(0), [1, 2, 3].at(5), "abc".at(-1), "abc".at(1)])'), '[3,1,null,"c","b"]');
  assert.equal(run('[1, 2, 3].at(5) === undefined && [1, 2, 3].at(-4) === undefined'), true);
  assert.equal(run('JSON.stringify([[1, 2, 3, 2].findLast((x) => x === 2), [1, 2, 3, 2].findLastIndex((x) => x === 2), [1, 2].findLastIndex((x) => x > 5)])'), '[2,3,-1]');
  assert.equal(run('[1, 2].findLast((x) => x > 5) === undefined'), true);
  assert.equal(run('Object.hasOwn({ a: 1 }, "a") === true && Object.hasOwn({}, "toString") === false'), true);
  assert.equal(run(`(function () {
    var o = { a: [1, { b: 2 }], c: null, d: 'x' }, c = structuredClone(o);
    return c !== o && c.a !== o.a && c.a[1] !== o.a[1] && JSON.stringify(c) === JSON.stringify(o) && structuredClone(undefined) === undefined;
  })()`), true, 'structuredClone — отдельная копия данных боя');
  assert.equal(run('(function () { var e = new Element(); e.append(1, 2); e.replaceChildren(3, 4); var a = JSON.stringify(e.kids); e.replaceChildren(); return a + e.kids.length; })()'), '[3,4]0');
  assert.equal(run('(function () { var g = new CanvasRenderingContext2D(); g.roundRect(0, 0, 10, 10, 2); return g.ops.join(); })()'), 'moveTo,arcTo,arcTo,arcTo,arcTo,closePath');
});

test('свои функции браузера замены не трогают', () => {
  const ctx = vm.createContext({});
  vm.runInContext('var window = globalThis; var nat = [Array.prototype.at, Object.hasOwn, Array.prototype.findLast];', ctx);
  vm.runInContext(polyfills(), ctx);
  assert.equal(vm.runInContext('Array.prototype.at === nat[0] && Object.hasOwn === nat[1] && Array.prototype.findLast === nat[2]', ctx), true);
});

test('у каждой функции новее Chrome 85, которую зовёт клиент, есть замена; без замены — их в клиенте нет', () => {
  const code = clientFiles().filter((f) => f.name !== 'i18n-en.js').map((f) => f.src).join('\n');
  const poly = polyfills();
  // [что, как зовут в коде, как называется в блоке замен]
  const HAVE = [
    ['structuredClone (Chrome 98)', /\bstructuredClone\(/, 'window.structuredClone'],
    ['Object.hasOwn (Chrome 93)', /\bObject\.hasOwn\(/, "def(Object, 'hasOwn'"],
    ['.at() (Chrome 92)', /\.at\(/, "def(Array.prototype, 'at'"],
    ['.findLast() (Chrome 97)', /\.findLast\(/, "'findLast'"],
    ['.findLastIndex() (Chrome 97)', /\.findLastIndex\(/, "'findLastIndex'"],
    ['roundRect (Chrome 99)', /\.roundRect\(/, "'roundRect'"],
    ['replaceChildren (Chrome 86)', /\.replaceChildren\(/, "'replaceChildren'"],
  ];
  for (const [what, use, fix] of HAVE) if (use.test(code)) assert.ok(poly.includes(fix), `${what}: клиент её зовёт — нужна замена в index.html`);
  // замен нет — в клиенте не звать (или дописать замену в index.html и сюда)
  const NONE = [
    ['crypto.randomUUID (Chrome 92)', /\brandomUUID\(/],
    ['AbortSignal.timeout (Chrome 103)', /AbortSignal\.timeout\(/],
    ['checkVisibility (Chrome 105)', /\.checkVisibility\(/],
    ['toSorted / toReversed / toSpliced (Chrome 110)', /\.(?:toSorted|toReversed|toSpliced)\(/],
    ['Object.groupBy / Map.groupBy (Chrome 117)', /\b(?:Object|Map)\.groupBy\(/],
    ['Promise.withResolvers (Chrome 119)', /Promise\.withResolvers\(/],
    ['Array.fromAsync (Chrome 121)', /Array\.fromAsync\(/],
    ['методы Set: union, intersection… (Chrome 122)', /\.(?:union|intersection|symmetricDifference|isSubsetOf|isSupersetOf|isDisjointFrom)\(/],
  ];
  for (const [what, use] of NONE) assert.doesNotMatch(code, use, `${what}: на старых телефонах её нет — нужна замена в index.html`);
});
