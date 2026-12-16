// Начала и концы анимаций появления — пачками (public/anim-align.js, fx.js alignEntry; 20.11.2026, docs/perf-2026-11-20.md,
// «Пятая часть»). Проверка счётом: здесь своя модель того, как браузер считает одну анимацию по времени (фазы до, во
// время и после, заливка, общая кривая linear() с точками), и по ней сверяется, что исходная и переделанная анимации
// показывают одно и то же в каждый момент: ход (0…1) — одинаковый, а «то, что под низом» — там же, где и было.
// Ключ 0% / 100% без свойств показывает «то, что под низом» — это та же картина, что и отсутствие анимации.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { alignTiming, pickEnds, canAlign, keyEnds } from '../public/anim-align.js';

// ---- модель браузера: одна итерация, прямой ход
const pts = (easing) => {
  if (easing === 'linear') return [[0, 0], [1, 1]];
  const m = /^linear\((.*)\)$/.exec(easing);
  assert.ok(m, `кривая не разобрана: ${easing}`);
  const raw = m[1].split(',').map((s) => s.trim().split(/\s+/));
  const out = raw.map(([v, p], i) => [p === undefined ? (i === 0 ? 0 : i === raw.length - 1 ? 1 : NaN) : parseFloat(p) / 100, Number(v)]);
  assert.ok(out.every(([x]) => Number.isFinite(x)), 'у средних точек должна быть позиция');
  return out;
};
const ease = (P, x) => {
  if (x <= P[0][0]) return P[0][1];
  for (let i = 1; i < P.length; i++) { const [x0, y0] = P[i - 1], [x1, y1] = P[i]; if (x <= x1) return x1 === x0 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0); }
  return P[P.length - 1][1];
};
// что видно в момент t (мс от начала анимации): число — ход 0…1, 'U' — «то, что под низом»
function look({ delay, duration, fill, P }, kf, t) {
  const back = fill === 'backwards' || fill === 'both', fwd = fill === 'forwards' || fill === 'both';
  let p;
  if (t < delay) p = back ? ease(P, 0) : null;
  else if (t < delay + duration) p = ease(P, (t - delay) / duration);
  else p = fwd ? ease(P, 1) : null;
  if (p === null) return 'U';
  // ход у самого края, где ключ без свойств, — та же картина, что «под низом» (разница — в миллиардных долях: проценты
  // точек кривой записаны с семью знаками)
  if (p < 1e-7 && !kf.s) return 'U';
  if (p > 1 - 1e-7 && !kf.e) return 'U';
  return p;
}
const same = (a, b) => (a === 'U' || b === 'U' ? a === b : Math.abs(a - b) < 1e-7);
// моменты для сверки: сетка, границы прежних и новых фаз и их окрестности
function moments(o, n) {
  const T = Math.max(o.delay + o.duration, n.delay + n.duration) + 50;
  const out = [];
  for (let t = 0; t <= T; t += 1.3) out.push(t);
  for (const b of [o.delay, o.delay + o.duration, n.delay, n.delay + n.duration]) for (const e of [-0.01, -0.001, 0, 0.001, 0.01]) out.push(b + e);
  return out.filter((t) => t >= 0);
}
const rnd = (() => { let s = 20261120; return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648); })();

test('переделанная анимация показывает то же, что исходная, в каждый момент — на 4000 случайных', () => {
  let checked = 0, changed = 0;
  for (let k = 0; k < 4000; k++) {
    const d = rnd() < 0.3 ? 0 : Math.round(rnd() * 600 * 100) / 100, D = 50 + Math.round(rnd() * 900 * 100) / 100;
    const fill = ['none', 'backwards', 'forwards', 'both'][Math.floor(rnd() * 4)];
    const kf = { s: rnd() < 0.5, e: rnd() < 0.5 };
    const ok = canAlign({ delay: d, fill, cur: 0 }, kf);
    const ext = ok.end ? Math.round(rnd() * 250 * 100) / 100 : 0;
    const tm = alignTiming({ d, D, fold: ok.start, ext });
    checked++;
    if (!tm) continue;
    changed++;
    const o = { delay: d, duration: D, fill, P: pts('linear') }, n = { delay: tm.delay, duration: tm.duration, fill, P: pts(tm.easing) };
    for (const t of moments(o, n)) assert.ok(same(look(o, kf, t), look(n, kf, t)), `d=${d} D=${D} fill=${fill} s=${kf.s} e=${kf.e} ext=${ext}: в ${t} мс было ${look(o, kf, t)}, стало ${look(n, kf, t)} (${tm.easing})`);
    // и новое время действительно сводит концы и начала: конец — на ext позже, задержки нет, если её сложили
    assert.ok(Math.abs(n.delay + n.duration - (d + D + (ext >= 1 ? ext : 0))) < 1e-6);
    if (ok.start && d > 0) assert.equal(n.delay, 0);
  }
  assert.ok(changed > 1500, `переделано мало: ${changed} из ${checked}`);
});

test('нельзя — значит, null или прежнее время: явный ключ и заливка none', () => {
  // явный последний ключ и без заливки вперёд — конец не переносится; явный первый и без заливки назад — начало
  assert.deepEqual(canAlign({ delay: 250, fill: 'none' }, { s: true, e: true }), { start: false, end: false });
  assert.deepEqual(canAlign({ delay: 250, fill: 'backwards' }, { s: true, e: true }), { start: true, end: false });
  assert.deepEqual(canAlign({ delay: 250, fill: 'forwards' }, { s: true, e: true }), { start: false, end: true });
  assert.deepEqual(canAlign({ delay: 250, fill: 'none' }, { s: false, e: false }), { start: true, end: true });
  assert.deepEqual(canAlign({ delay: 0, fill: 'both' }, { s: true, e: true }), { start: false, end: true }, 'без задержки складывать нечего');
  assert.deepEqual(canAlign({ delay: 100, fill: 'backwards', cur: 120 }, { s: true, e: false }), { start: false, end: true }, 'задержка уже прошла');
  assert.equal(alignTiming({ d: 200, D: 500, fold: false, ext: 0 }), null);
  assert.equal(alignTiming({ d: 0, D: 500, fold: true, ext: 0.4 }), null, 'меньше миллисекунды — не трогаем');
  // искорки меню (navSpark: 0% и 100% заданы, заливка none, задержка .25 с) и «распускание» значка (iconBloom) — как были
  const css = fs.readFileSync(new URL('../public/fx.css', import.meta.url), 'utf8');
  assert.match(css, /@keyframes navSpark \{ 0% \{[^}]+\} 100% \{[^}]+\} \}/);
  assert.match(css, /\.nav\.moved \.nav-ind b \{ animation: navSpark \.55s var\(--out\) \.25s; \}/);
});

test('кривая linear(): точки в процентах, средние — с позицией', () => {
  const a = alignTiming({ d: 0, D: 480, fold: false, ext: 120 });
  assert.deepEqual([a.delay, a.duration], [0, 600]);
  assert.equal(a.easing, 'linear(0, 1 80.0000000%, 1)');
  const b = alignTiming({ d: 66, D: 480, fold: true, ext: 0 });
  assert.deepEqual([b.delay, b.duration], [0, 546]);
  assert.match(b.easing, /^linear\(0, 0 12\.0879121%, 1\)$/);
  const c = alignTiming({ d: 100, D: 400, fold: true, ext: 100 });
  assert.equal(c.easing, 'linear(0, 0 16.6666667%, 1 83.3333333%, 1)');
  const e = alignTiming({ d: 250, D: 550, fold: false, ext: 50 });
  assert.deepEqual([e.delay, e.duration, e.easing], [250, 600, 'linear(0, 1 91.6666667%, 1)'], 'задержку не сложили — она остаётся задержкой');
});

test('концы: к существующему не дальше окна, раньше своего — никогда, последний не сдвигается', () => {
  for (let k = 0; k < 3000; k++) {
    const fixed = Array.from({ length: Math.floor(rnd() * 6) }, () => Math.round(rnd() * 1500));
    const movers = Array.from({ length: 1 + Math.floor(rnd() * 40) }, () => Math.round(rnd() * 1500 * 10) / 10);
    const span = [100, 250, 400][k % 3];
    const to = pickEnds(fixed, movers, span);
    assert.equal(to.length, movers.length);
    const last = Math.max(...fixed, ...movers);
    const allowed = new Set([...fixed, ...movers]);
    movers.forEach((v, i) => {
      assert.ok(to[i] >= v - 1e-9, `раньше своего: ${v} → ${to[i]}`);
      assert.ok(to[i] <= v + span + 1e-9, `дальше окна: ${v} → ${to[i]}`);
      assert.ok(allowed.has(to[i]) || Math.abs(to[i] - v) < 0.5 + 1e-9, `цель — не существующий конец: ${to[i]}`);
    });
    assert.ok(Math.max(...fixed, ...to) <= last + 1e-9, 'последний конец страницы сдвинулся');
    assert.ok(new Set([...fixed, ...to]).size <= new Set([...fixed, ...movers]).size);
  }
  // настоящий случай: у «Круток» неподвижны концы переходов, меню и касания; плитки подтягиваются к ним и друг к другу
  const to = pickEnds([288, 320, 352, 480, 736, 768], [448, 464, 496, 512, 528, 560, 576, 592, 624, 640, 672, 688, 720, 736, 768, 800, 816, 960, 1104, 1216], 250);
  assert.ok(new Set([288, 320, 352, 480, 736, 768, ...to]).size <= 10, `моментов конца: ${new Set(to).size}`);
});

test('ключи @keyframes: from/to и списки', () => {
  assert.deepEqual(keyEnds([['0%', 2]]), { s: true, e: false });
  assert.deepEqual(keyEnds([['100%', 1]]), { s: false, e: true });
  assert.deepEqual(keyEnds([['0%, 100%', 1], ['50%', 2]]), { s: true, e: true });
  assert.deepEqual(keyEnds([['50%', 2], ['100%', 0]]), { s: false, e: false }, 'пустой ключ — как неявный');
  assert.deepEqual(keyEnds([['10%', 1], ['20%, 90%', 1]]), { s: false, e: false });
});

test('в игре: модуль подключён, зовётся при входе на страницу, кроме обучения; обучению досылаются прежние концы', () => {
  const read = (f) => fs.readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');
  const fx = read('fx.js'), app = read('app.js'), tut = read('tutorial.js'), html = read('index.html');
  assert.match(fx, /import \{ alignTiming, pickEnds, canAlign, keyEnds \} from '\/anim-align\.js';/);
  assert.match(html, /<link rel="modulepreload" href="\/anim-align\.js">/);
  assert.match(app, /if \(\(cont \|\| entering \|\| softEnter\) && !tut\.isActive\(\)\) fx\.alignEntry\(\$\('#app'\), tut\.poke\);/);
  assert.match(tut, /poke: later/);
  // только анимации стилей под root, вечные — нет, браузер без linear() — ничего
  assert.match(fx, /a instanceof CSSAnimation && root\.contains\(ef\.target\)/);
  assert.match(fx, /if \(!\(t\.endTime < Infinity\)\) continue;/);
  assert.match(fx, /CSS\.supports\('animation-timing-function', 'linear\(0, 1\)'\)/);
  assert.ok(fx.includes('const LINEAR_OK = /Chrome\\/\\d/.test(navigator.userAgent) && '), 'только Chromium: на iPhone (WebKit) не проверено');
  // два прохода: сразу после сборки (анимации ещё не ушли на видеочип) и через два кадра — только у стартовавших
  // (анимацию «в пути» браузер от правки перезапускает, и она отстаёт на кадр — покадровая сверка 20.11.2026)
  const entry = fx.slice(fx.indexOf('export function alignEntry'));
  assert.match(entry, /queueMicrotask\(\(\) => alignEnds\(root, onEnd, true\)\);/);
  assert.match(entry, /\.filter\(\(a\) => a\.pending\)\.map\(\(a\) => a\.ready\.catch\(\(\) => \{\}\)\)/);
  assert.match(entry, /Promise\.all\(wait\)\.then\(\(\) => alignEnds\(root, onEnd, false\)\);/);
  assert.match(fx, /\(fresh \|\| !a\.pending\) && a instanceof CSSAnimation/);
});
