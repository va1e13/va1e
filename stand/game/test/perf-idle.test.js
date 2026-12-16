// Нагрев: сон игры и окна (30.11.2026, docs/perf-2026-11-30.md). Код берётся из public/fx.js как есть и выполняется с подставными
// анимациями: то, что найдено замером и легко сломать следующей правкой, не заметив.
// 1. После сна не оживают анимации элементов, которых на странице уже нет: play() у такой анимации запускал её заново, и браузер
//    вёл её на главном потоке каждый кадр до перезапуска игры (13 → 240–800 мс работы в секунду на любом экране).
// 2. Под открытым окном стоят вечные анимации и ролики страницы, которых не видно, а когда окно ушло — идут так, будто не стояли.
// 3. Живой фон под окном не рисуется зря: за окном во весь экран стоит, под обычным — обрезан по его край.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const PUB = path.join(import.meta.dirname, '..', 'public');
const read = (f) => fs.readFileSync(path.join(PUB, f), 'utf8').replace(/\r\n/g, '\n');
const FX = read('fx.js'), APP = read('app.js');
const END = '\n}\n'; // конец функции верхнего уровня
const cut = (src, from, to) => { const a = src.indexOf(from); assert.ok(a >= 0, `нет «${from}»`); const b = src.indexOf(to, a); assert.ok(b > a, `нет «${to}» после «${from}»`); return src.slice(a, b); };

// подставная анимация: вечная или конечная, на элементе страницы или без него
const anim = ({ state = 'running', inf = true, top = 0, connected = true, far = null, time = 1000 } = {}) => {
  const el = { isConnected: connected, getBoundingClientRect: () => ({ top, bottom: top + 60 }), closest: () => far };
  return { playState: state, currentTime: time, playbackRate: 1, effect: { target: el, getTiming: () => ({ iterations: inf ? Infinity : 1 }) }, played: 0,
    pause() { this.playState = 'paused'; }, play() { this.played++; this.playState = 'running'; } };
};

test('сон: будим только анимации, которые стоят и чей элемент на странице', () => {
  const src = cut(FX, 'function animResume(a)', '\nfunction setIdle');
  const animResume = new Function(`${src}; return animResume;`)();
  const ok = anim({ state: 'paused' }), gone = anim({ state: 'paused', connected: false }), dead = anim({ state: 'idle' }), noTarget = { playState: 'paused', effect: null, played: 0, play() { this.played++; } };
  for (const a of [ok, gone, dead, noTarget]) animResume(a);
  assert.equal(ok.played, 1, 'стоящая анимация живого элемента пошла дальше');
  assert.equal(gone.played, 0, 'анимация убранного элемента не оживает');
  assert.equal(dead.played, 0, 'снятая стилями анимация не оживает');
  assert.equal(noTarget.played, 0);
});

test('сон: setIdle будит только через animResume, а экран, собранный во сне, проверяет settle', () => {
  const src = cut(FX, 'function setIdle(on) {', '\nfunction poke()');
  assert.ok(src.includes('idlePaused.forEach(animResume);'), 'пробуждение — через animResume');
  assert.ok(!/for \(const a of idlePaused\)[^;]*a\.play\(\)/.test(src), 'прямого a.play() по списку нет');
  assert.ok(src.includes('if (settleMissed) settleSoon();'), 'застрявшее во сне проверяется после пробуждения');
  const settle = cut(FX, 'function settle() {', END);
  assert.ok(settle.includes('if (BG.idle || document.hidden) { settleMissed = true; return; }'));
});

// код «под окном» из fx.js с подставной страницей: корень — список анимаций и роликов
const makeUnder = ({ idle = false } = {}) => {
  const src = cut(FX, 'const UNDER_PASS', '\n// Игру свернули в Telegram').replaceAll('export ', '');
  const resume = cut(FX, 'function animResume(a)', '\nfunction setIdle');
  const env = new Function('T', `let idlePaused = [], reduced = false, innerWidth = 390, innerHeight = 844;
    const BG = T.BG, performance = { now: () => T.now }, document = { hidden: false, querySelectorAll: () => T.videos };
    const loopSync = () => { T.loops++; }, syncGate = () => { T.gates++; };
    ${resume}
    ${src}
    return { pauseUnder, resumeUnder, underSheet, under, idle: () => idlePaused, setIdleList: (l) => { idlePaused = l; } };`);
  const wrap = { classList: { set: new Set(), toggle(c, on) { if (on) this.set.add(c); else this.set.delete(c); } }, style: {}, offsetHeight: 844, children: [{ style: {} }, { style: {} }] };
  const T = { BG: { wrap, idle }, now: 1000, loops: 0, gates: 0, videos: [] };
  return { T, wrap, ...env(T) };
};
const root = (list, vids = []) => ({ contains: (el) => list.some((a) => a.effect.target === el) || vids.includes(el), getAnimations: () => list });

test('под окном: стоит вечное ниже края (с запасом), остальное идёт; окно ушло — ход тот же, что без остановки', () => {
  const E = makeUnder();
  const below = anim({ top: 400, time: 700 }), above = anim({ top: 40 }), near = anim({ top: 180 }), finite = anim({ top: 400, inf: false });
  const inFar = anim({ top: 400, far: { getBoundingClientRect: () => ({ top: 60, bottom: 500 }) } }), stopped = anim({ top: 400, state: 'paused' });
  const off = anim({ top: -400 }), offNear = anim({ top: -150 });
  const r = root([below, above, near, finite, inFar, stopped, off, offNear]);
  E.pauseUnder([{ root: r, line: 90 }, { root: null, line: 90 }], false, 90);
  assert.equal(below.playState, 'paused', 'закрытое окном стоит');
  assert.equal(above.playState, 'running', 'выше края идёт');
  assert.equal(near.playState, 'running', 'у самого края идёт: частицы поднимаются выше своего места');
  assert.equal(finite.playState, 'running', 'конечные не трогаем');
  assert.equal(inFar.playState, 'running', 'частицы блока, который виден хоть краем, идут');
  assert.deepEqual([off.playState, offNear.playState], ['paused', 'running'], 'прокрученное далеко выше экрана стоит');
  assert.equal(E.under.size, 2);
  assert.equal(E.wrap.style.height, '90px', 'живой фон обрезан по край окна');
  assert.equal(E.wrap.children[0].style.height, '844px', 'холсты остаются в полный рост');
  E.T.now = 9000;
  E.resumeUnder();
  assert.equal(below.playState, 'running');
  assert.equal(below.currentTime, 700 + 8000, 'ход тот же, что без остановки');
  assert.equal(stopped.playState, 'paused', 'чужую остановку не снимаем');
  assert.equal(E.wrap.style.height, '');
  assert.equal(E.wrap.children[0].style.height, '');
});

test('под окном во весь экран стоит всё, и живой фон тоже', () => {
  const E = makeUnder();
  const a = anim({ top: 0 }), inFar = anim({ top: 400, far: { getBoundingClientRect: () => ({ top: 60, bottom: 500 }) } });
  E.pauseUnder([{ root: root([a, inFar]), line: -1 }], true);
  assert.equal(a.playState, 'paused');
  assert.equal(inFar.playState, 'paused');
  assert.equal(E.T.BG.full, true);
  assert.ok(E.wrap.classList.set.has('under'));
  E.resumeUnder();
  assert.equal(E.T.BG.full, false);
  assert.ok(!E.wrap.classList.set.has('under'));
  assert.equal(a.playState, 'running');
});

test('край окна опустился — открывшееся идёт дальше, остальное стоит', () => {
  const E = makeUnder();
  const a = anim({ top: 300 }), b = anim({ top: 700 }), r = root([a, b]);
  E.pauseUnder([{ root: r, line: 90 }]);
  assert.deepEqual([a.playState, b.playState], ['paused', 'paused']);
  E.pauseUnder([{ root: r, line: 400 }]);
  assert.deepEqual([a.playState, b.playState], ['running', 'paused']);
  assert.equal(E.under.size, 1);
});

test('окно закрылось во сне — закрытое им не просыпается раньше игры; убранное не оживает', () => {
  const E = makeUnder();
  const a = anim({ top: 400, time: 1000 }), gone = anim({ top: 400 });
  E.pauseUnder([{ root: root([a, gone]), line: 90 }]);
  E.T.BG.idle = true;
  gone.effect.target.isConnected = false;
  E.T.now = 3000;
  E.resumeUnder();
  assert.equal(a.playState, 'paused', 'игра спит');
  assert.equal(a.currentTime, 3000, 'ход досчитан');
  assert.deepEqual(E.idle(), [a], 'пойдёт, когда игра проснётся');
  assert.equal(gone.playState, 'paused');
  assert.equal(E.under.size, 0);
});

test('окно открылось во сне — закрытое им не проснётся вместе с игрой', () => {
  const E = makeUnder({ idle: true });
  const a = anim({ top: 400, state: 'paused' }), b = anim({ top: 20, state: 'paused' });
  E.setIdleList([a, b]);
  E.pauseUnder([{ root: root([a, b]), line: 90 }]);
  assert.deepEqual(E.idle(), [b]);
  assert.ok(E.under.has(a));
});

test('ролики: закрытый окном стоит, открытый — нет', () => {
  const v = (top) => ({ getBoundingClientRect: () => ({ top }), paused: false, _inView: true, pause() { this.paused = true; }, play() { this.paused = false; return Promise.resolve(); } });
  const E = makeUnder(), hid = v(400), seen = v(40);
  E.T.videos = [hid, seen];
  E.pauseUnder([{ root: root([], [hid, seen]), line: 90 }]);
  assert.deepEqual([hid.paused, seen.paused], [true, false]);
  assert.ok(E.underSheet(hid) && !E.underSheet(seen));
  assert.ok(E.T.loops > 0, 'ролики-петли сверены');
  E.resumeUnder();
  assert.equal(hid.paused, false, 'окно ушло — ролик идёт');
  assert.ok(!E.underSheet(hid));
});

test('обвязка: окно открылось — pauseUnder, уходит — resumeUnder; ролики и карусель баннера смотрят на окно', () => {
  const off = cut(APP, 'function sheetUnderOff() {', END), on = cut(APP, 'function sheetUnder() {', END);
  assert.ok(off.includes('fx.resumeUnder();'));
  assert.ok(off.includes('if (sheetWhole(sheetKept()))'), 'под ждущим окном во весь экран страница так и закрыта');
  assert.ok(on.includes('fx.pauseUnder(parts, whole,'));
  assert.ok(on.includes('if (underSettled !== sheet)'), 'окно доехало — ждём кадр: в движке Safari его место ещё с последнего кадра въезда');
  assert.ok(cut(APP, 'function bannerRot() {', END).includes('fx.underSheet(box)'));
  assert.ok(cut(FX, 'function loopSync() {', END).includes('!underSheet(L.img)'));
  assert.ok(cut(FX, 'const vio = ', '}) : null;').includes('!underSheet(v)'));
  assert.ok(FX.includes('hold: BG.hold || !!BG.full'), 'под окном во весь экран фон не рисуется');
  assert.ok(read('fx.css').includes('#bg.under { visibility: hidden; }'));
  assert.ok(cut(FX, 'export function sceneCover(on) {', END).includes('if (!coverN) uncovered?.();') && APP.includes("fx.onUncover(() => { pvDrop(); pvSoon(); if ($('#overlay .sheet')) sheetUnder(); });"), 'сцена поверх окна ушла — под окном снова стоит');
});
