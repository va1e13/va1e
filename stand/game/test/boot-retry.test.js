// Код игры не скачался при запуске (08.12.2026, оповещение «Новый сбой у игрока» с основного бота: «ошибка в промисе —
// Importing a module script failed.», где: загрузка — iPhone, iOS 18.7, Telegram iOS). Не скачался хоть один файл кода
// (boot.js, i18n.js, app.js и модули за ним) — обрыв связи или перезапуск сервера после выкладки, — и браузер запоминает
// неудачу до перезагрузки страницы: повторный import() в той же странице сразу падает, а игрок оставался на заставке
// «Загрузка…» навсегда. Теперь index.html (window.__uwuBootFail) перезагружает страницу сам — до трёх раз, через 1,5, 4 и
// 8 с; потом на заставке — «Не удалось загрузить игру» и «Попробовать снова», а сбой уходит в «Ошибки у игроков».
// Здесь настоящий код из index.html выполняется с подставной страницей:
// 1. сбой загрузки (тексты WebKit, Chrome, Firefox) — перезагрузка через 1,5 / 4 / 8 с, счёт в sessionStorage, на заставке —
//    «Связь пропала — пробую ещё раз…»; четвёртый раз — текст, кнопка и отчёт; кнопка сбрасывает счёт и перезагружает;
// 2. сбой самого кода (SyntaxError, TypeError из кода) — не перехватывается: уходит в отчёт, как раньше;
// 3. старый счёт (больше 3 минут) — с начала; sessionStorage недоступен — сразу кнопка, без перезагрузок по кругу;
// 4. не скачался сам boot.js (ошибка на теге скрипта) — то же, что сбой загрузки; картинки и видео — мимо;
// 5. boot.js: загрузился app.js — счёт сброшен; сбой — в __uwuBootFail, не его — дальше (в «Ошибки у игроков»);
// 6. английская заставка — английские тексты.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const PUB = fileURLToPath(new URL('../public/', import.meta.url));
const read = (f) => fs.readFileSync(path.join(PUB, f), 'utf8');
const HTML = read('index.html');
// встроенный скрипт с отчётом о сбоях и __uwuBootFail
const SRC = [...HTML.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('window.__uwuBootFail'));

function page({ lang = 'ru', store = new Map(), noStorage = false, now = 1_000_000 } = {}) {
  const P = { reloads: 0, timers: [], posts: [], listeners: {}, store, now };
  const el = (tag) => {
    const e = { tagName: tag.toUpperCase(), children: [], style: {}, className: '', type: '', _text: '', handlers: {},
      appendChild(c) { this.children.push(c); return c; },
      addEventListener(k, f) { (this.handlers[k] = this.handlers[k] || []).push(f); },
      querySelector() { return null; } };
    Object.defineProperty(e, 'textContent', { get() { return this._text + this.children.map((c) => c.textContent).join(''); }, set(v) { this._text = String(v); this.children = []; } });
    return e;
  };
  const box = el('div'), bar = el('div');
  box._text = 'Загрузка…';
  const splash = el('div');
  splash.querySelector = (s) => (s === '.sp-text' ? box : s === '.sp-bar' ? bar : null);
  P.box = box; P.bar = bar;
  const storage = noStorage ? null : {
    getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const win = {
    __uwuLang: lang,
    Telegram: { WebApp: { initData: 'query_id=1&user=%7B%22id%22%3A1%7D&hash=x', platform: 'ios', version: '8.0' } },
    location: { search: '', origin: 'https://uwu.test', reload() { P.reloads++; } },
    navigator: { userAgent: 'test' },
    document: { getElementById: (id) => (id === 'splash' ? splash : null), querySelector: () => null, createElement: el },
    addEventListener(k, f) { (P.listeners[k] = P.listeners[k] || []).push(f); },
    setTimeout(f, ms) { P.timers.push({ f, ms }); },
    fetch(url, o) { P.posts.push({ url, body: JSON.parse(o.body) }); return Promise.resolve({}); },
    URLSearchParams,
    JSON,
    Date: { now: () => P.now },
  };
  Object.defineProperty(win, 'sessionStorage', { get() { if (noStorage) throw new Error('SecurityError'); return storage; } });
  win.window = win;
  win.localStorage = { getItem: () => null };
  vm.runInNewContext(SRC, win);
  P.win = win;
  P.global = vm.runInContext('window', win); // окно, каким его видит код страницы (в vm это не сам объект win)
  P.fail = (e) => win.__uwuBootFail(e);
  return P;
}
const IOS = () => Object.assign(new TypeError('Importing a module script failed.'), { stack: '' });
const CHROME = () => new TypeError('Failed to fetch dynamically imported module: https://uwu.test/app.js?v=abc');
const FIREFOX = () => new TypeError('error loading dynamically imported module: https://uwu.test/app.js');
const FETCH_IOS = () => new TypeError('Load failed');

test('сбой загрузки: перезагрузка через 1,5 / 4 / 8 с, потом текст, кнопка и отчёт', () => {
  const store = new Map();
  const gaps = [];
  for (const [k, err] of [IOS, CHROME, FIREFOX].entries()) {
    const P = page({ store, now: 1_000_000 + k * 10_000 }); // каждая перезагрузка — новая страница с тем же sessionStorage
    assert.equal(P.fail(err()), true, 'сбой загрузки перехвачен');
    assert.equal(P.timers.length, 1);
    gaps.push(P.timers[0].ms);
    assert.equal(P.reloads, 0, 'перезагрузка — не сразу');
    P.timers[0].f();
    assert.equal(P.reloads, 1);
    assert.equal(JSON.parse(store.get('uwuBootTry')).n, k + 1);
    assert.equal(P.box.textContent, 'Связь пропала — пробую ещё раз…');
    assert.equal(P.posts.length, 0, 'пока страница перезагружается сама — без отчёта');
  }
  assert.deepEqual(gaps, [1500, 4000, 8000]);
  // четвёртый сбой подряд — перезагрузок больше нет
  const P = page({ store, now: 1_030_000 });
  assert.equal(P.fail(FETCH_IOS()), true);
  assert.equal(P.timers.length, 0, 'по кругу не перезагружается');
  assert.equal(P.reloads, 0);
  assert.equal(P.box.children[0].textContent, 'Не удалось загрузить игру — проверь интернет');
  const btn = P.box.children[1];
  assert.equal(btn.tagName, 'BUTTON');
  assert.equal(btn.className, 'btn primary sp-retry');
  assert.equal(btn.textContent, 'Попробовать снова');
  assert.equal(P.bar.style.display, 'none', 'полоса загрузки убрана');
  assert.equal(P.posts.length, 1, 'сбой — в «Ошибки у игроков»');
  assert.equal(P.posts[0].url, '/api/client/error');
  assert.deepEqual([P.posts[0].body.kind, P.posts[0].body.msg, P.posts[0].body.place], ['promise', 'Load failed', 'загрузка']);
  // повторный вызов на той же странице — ничего не добавляет
  assert.equal(P.fail(IOS()), true);
  assert.equal(P.box.children.length, 2);
  assert.equal(P.posts.length, 1);
  // кнопка: счёт с начала и перезагрузка
  btn.handlers.click[0]();
  assert.equal(store.has('uwuBootTry'), false);
  assert.equal(P.reloads, 1);
});

test('сбой самого кода — не перехватывается (уходит в отчёт, как раньше)', () => {
  const P = page();
  for (const e of [new SyntaxError('Unexpected reserved word'), new TypeError("Cannot read properties of undefined (reading 'loadLang')"),
    new TypeError("undefined is not an object (evaluating 'S.roster.guild')"), new ReferenceError('x is not defined'), null]) {
    assert.equal(P.fail(e), false, String(e));
  }
  assert.equal(P.timers.length + P.reloads + P.posts.length, 0);
  assert.equal(P.box.textContent, 'Загрузка…');
});

test('старый счёт — с начала; без sessionStorage — сразу кнопка, без перезагрузок', () => {
  const store = new Map([['uwuBootTry', JSON.stringify({ n: 3, at: 1_000_000 })]]);
  const P = page({ store, now: 1_000_000 + 181_000 });
  assert.equal(P.fail(IOS()), true);
  assert.equal(P.timers[0].ms, 1500, 'прошло больше 3 минут — первая попытка');
  assert.equal(JSON.parse(store.get('uwuBootTry')).n, 1);
  const Q = page({ noStorage: true });
  assert.equal(Q.fail(IOS()), true);
  assert.equal(Q.timers.length, 0, 'считать негде — по кругу не перезагружаем');
  assert.equal(Q.box.children[1].textContent, 'Попробовать снова');
  assert.equal(Q.posts.length, 1);
  Q.box.children[1].handlers.click[0]();
  assert.equal(Q.reloads, 1, 'кнопка работает и без sessionStorage');
});

test('не скачался сам boot.js — ошибка на теге скрипта; картинки и видео — мимо', () => {
  const P = page();
  const [onError] = P.listeners.error;
  onError({ target: { tagName: 'IMG', src: '/cards/x.webp' } });
  onError({ target: { tagName: 'SCRIPT', src: 'https://telegram.org/js/telegram-web-app.js' } });
  assert.equal(P.timers.length + P.posts.length, 0);
  onError({ target: { tagName: 'SCRIPT', src: 'https://uwu.test/boot.js?v=abc' } });
  assert.equal(P.timers.length, 1, 'boot.js не скачался — перезагрузка');
  assert.equal(P.timers[0].ms, 1500);
  // обычная ошибка страницы — по-прежнему в отчёт
  onError({ target: P.global, message: 'boom', filename: 'https://uwu.test/app.js', lineno: 1, colno: 2, error: { stack: 's' } });
  assert.equal(P.posts.length, 1);
  assert.equal(P.posts[0].body.msg, 'boom');
});

test('английская заставка — английские тексты', () => {
  const store = new Map([['uwuBootTry', JSON.stringify({ n: 2, at: 1_000_000 })]]);
  const P = page({ lang: 'en', store, now: 1_005_000 });
  P.fail(IOS());
  assert.equal(P.box.textContent, 'Connection lost — retrying…');
  const Q = page({ lang: 'en', store, now: 1_010_000 });
  Q.fail(IOS());
  assert.equal(Q.box.children[0].textContent, 'Couldn’t load the game — check your connection');
  assert.equal(Q.box.children[1].textContent, 'Try again');
});

test('boot.js: загрузился app.js — счёт сброшен; сбой загрузки — в __uwuBootFail, чужой — дальше', async () => {
  const src = read('boot.js').replace(/^import \{ loadLang \} from '\/i18n\.js';$/m, '');
  const run = async (appOk, err, handled) => {
    const store = new Map([['uwuBootTry', '{"n":1,"at":1}']]);
    const seen = [];
    const ctx = { window: { __uwuBootFail: (e) => { seen.push(e); return handled; } }, sessionStorage: { removeItem: (k) => store.delete(k) },
      loadLang: () => Promise.resolve() };
    // import('/app.js') — подставной
    const code = src.replace("import('/app.js')", '__importApp()');
    ctx.__importApp = () => (appOk ? Promise.resolve({}) : Promise.reject(err));
    let rejected = null;
    ctx.__out = null;
    vm.runInNewContext(`__out = ${code.trim().replace(/;\s*$/, '')};`, ctx);
    await ctx.__out.catch((e) => { rejected = e; });
    return { store, seen, rejected };
  };
  const ok = await run(true);
  assert.equal(ok.store.has('uwuBootTry'), false, 'загрузился — счёт перезагрузок сброшен');
  const net = await run(false, IOS(), true);
  assert.equal(net.seen.length, 1);
  assert.equal(net.rejected, null, 'сбой загрузки перехвачен — без «ошибки в промисе»');
  assert.equal(net.store.has('uwuBootTry'), true);
  const bug = await run(false, new TypeError('x is not a function'), false);
  assert.equal(bug.rejected?.message, 'x is not a function', 'сбой кода — дальше, в «Ошибки у игроков»');
});
