// «Длинное ведение» частиц эффектов боя (public/anim-long.js, 20.11.2026): переписанная анимация до прежнего конца даёт
// те же значения в каждый момент, что и исходная, а после него стоит на последнем ключе. Проверка — счётом: здесь своя
// модель того, как браузер считает анимацию из ключей (доли, общая кривая, кривые ключей, линейное смешение), и по ней
// сверяются значения исходной и переписанной анимаций на сетке моментов — на тысячах случайных и на всех видах вызовов,
// какие есть в эффектах боя. Что переписывать нельзя (повторы, обратный ход, непрозрачный конец…) — должно давать null.
import test from 'node:test';
import assert from 'node:assert/strict';
import { stretch, parseEasing, offsetsOf } from '../public/anim-long.js';

// ---- модель браузера (числовые свойства)
const lerp = (a, b, t) => a + (b - a) * t;
const bez = (c0, c1, c2, c3, s) => { const a0 = lerp(c0, c1, s), a1 = lerp(c1, c2, s), a2 = lerp(c2, c3, s); return lerp(lerp(a0, a1, s), lerp(a1, a2, s), s); };
function ease(e, p) {
  const b = parseEasing(e);
  if (b === null) return p;
  assert.notEqual(b, undefined, `кривая не разобрана: ${e}`);
  if (p <= 0) return 0; // до начала и после конца кривая продолжается по касательной — в проверках такие моменты не берём
  if (p >= 1) return 1;
  let lo = 0, hi = 1;
  for (let k = 0; k < 100; k++) { const m = (lo + hi) / 2; if (bez(0, b[0], b[2], 1, m) < p) lo = m; else hi = m; }
  return bez(0, b[1], b[3], 1, (lo + hi) / 2);
}
const SKIP = new Set(['offset', 'easing', 'composite']);
// значение свойства prop в момент t (мс от начала хода, без задержки)
function valueAt(frames, opts, prop, t) {
  const O = offsetsOf(frames);
  const q = ease(opts.easing, Math.min(1, Math.max(0, t / opts.duration)));
  const ks = frames.map((f, i) => ({ o: O[i], v: f[prop], e: f.easing })).filter((k) => k.v !== undefined);
  assert.ok(ks.length >= 2 && ks[0].o === 0 && ks[ks.length - 1].o === 1, 'у свойства нет ключа в начале или в конце');
  // как в Web Animations: при доле за единицей (кривая с выбросом) берётся последний отрезок и продолжается дальше;
  // несколько ключей на единице — последний из них
  if (q >= 1 && ks.filter((k) => k.o === 1).length > 1) return Number(ks[ks.length - 1].v);
  if (q < 0 && ks.filter((k) => k.o === 0).length > 1) return Number(ks[0].v);
  let i = -1;
  for (let k = 0; k < ks.length - 1; k++) if (ks[k].o <= q && ks[k].o < 1) i = k;
  if (i < 0) { for (let k = 0; k < ks.length - 1; k++) if (ks[k].o === 0) i = k; }
  const a = ks[i], b = ks[i + 1];
  if (b.o === a.o) return Number(b.v);
  const r0 = (q - a.o) / (b.o - a.o);
  assert.ok(parseEasing(a.e) === null || (r0 >= 0 && r0 <= 1), 'кривая ключа с долей вне отрезка — в проверках не бывает');
  const r = parseEasing(a.e) === null ? r0 : ease(a.e, r0);
  return lerp(Number(a.v), Number(b.v), r);
}
const propsIn = (frames) => [...new Set(frames.flatMap((f) => Object.keys(f).filter((k) => !SKIP.has(k))))];
// исходная и переписанная совпадают на сетке моментов; после прежнего конца — последний ключ
function same(frames, opts, extra = 4000, tol = 1e-7) {
  const L = stretch(frames, opts, extra);
  assert.ok(L, 'анимация должна переписываться');
  assert.equal(L.opts.duration, opts.duration + extra);
  assert.equal(L.opts.easing, 'linear');
  assert.equal(L.end, (opts.delay || 0) + opts.duration);
  assert.equal(L.opts.delay, opts.delay);
  const last = frames[frames.length - 1];
  for (const p of propsIn(frames)) {
    for (let k = 0; k <= 240; k++) {
      const t = (opts.duration * k) / 240;
      const a = valueAt(frames, opts, p, t), b = valueAt(L.frames, L.opts, p, t);
      assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(a)), `${p} в момент ${t.toFixed(2)} мс: было ${a}, стало ${b}`);
    }
    for (const t of [opts.duration, opts.duration + 0.01, opts.duration + extra / 2, opts.duration + extra]) {
      assert.equal(valueAt(L.frames, L.opts, p, t), Number(last[p]), `${p} после конца хода стоит на последнем ключе`);
    }
  }
  return L;
}

// свой генератор случайных чисел — тест повторяется слово в слово
let seed = 20261120;
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const R = (a, b) => a + rnd() * (b - a);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const OUT = 'cubic-bezier(.16, 1, .3, 1)', IN = 'cubic-bezier(.5, 0, .75, 0)';
const CURVES = ['ease-in', 'ease-out', 'ease-in-out', 'ease', OUT, IN, 'cubic-bezier(.2,.8,.3,1)', 'cubic-bezier(.4,0,.6,1)', 'cubic-bezier(.15,.9,.3,1)', 'cubic-bezier(.6,.05,.9,.4)', 'cubic-bezier(.45, 0, .3, 1)', 'cubic-bezier(.7,0,.84,0)'];
function randomFrames(n, { gaps = true, perKey = false, holes = false } = {}) {
  const frames = [];
  for (let i = 0; i < n; i++) {
    const f = { x: R(-400, 400), opacity: i === n - 1 ? 0 : R(0, 1) };
    if (holes && i > 0 && i < n - 1 && rnd() < 0.4) delete f.x; // свойства нет в среднем ключе
    if (perKey && rnd() < 0.6) f.easing = pick(CURVES);
    frames.push(f);
  }
  // доли: часть задана, часть пропущена (браузер расставит поровну)
  const cuts = Array.from({ length: n - 2 }, () => rnd()).sort((a, b) => a - b);
  for (let i = 1; i < n - 1; i++) if (!gaps || rnd() < 0.6) frames[i].offset = Number(cuts[i - 1].toFixed(3));
  return frames;
}

test('длинное ведение: общая кривая linear — значения те же при любых ключах, их кривых и пропусках свойств', () => {
  for (let k = 0; k < 600; k++) {
    const n = 2 + Math.floor(rnd() * 6);
    same(randomFrames(n, { perKey: true, holes: true }), { duration: R(120, 2400), delay: rnd() < 0.5 ? Math.round(R(0, 900)) : undefined, easing: 'linear', fill: 'both' });
  }
});

test('длинное ведение: общая cubic-bezier и два ключа — кривая переезжает в первый ключ (и с выбросом тоже)', () => {
  for (const e of [...CURVES, 'cubic-bezier(.3, 1.5, .5, 1)', 'cubic-bezier(.34, 1.56, .64, 1)']) {
    for (let k = 0; k < 20; k++) {
      const L = same(randomFrames(2), { duration: R(120, 2400), easing: e, fill: 'both' });
      assert.equal(L.frames.length, 3);
      assert.deepEqual(parseEasing(L.frames[0].easing).map((v) => Number(v.toFixed(8))), parseEasing(e).map((v) => Number(v.toFixed(8))));
    }
  }
});

test('длинное ведение: общая cubic-bezier и три ключа и больше — у каждого отрезка свой кусок общей кривой', () => {
  let done = 0;
  for (const e of CURVES) {
    for (let k = 0; k < 120; k++) {
      const n = 3 + Math.floor(rnd() * 5);
      const frames = randomFrames(n), opts = { duration: R(120, 2400), delay: rnd() < 0.3 ? Math.round(R(0, 600)) : undefined, easing: e, fill: 'both' };
      if (!stretch(frames, opts, 4000)) continue; // кусок не лёг в cubic-bezier CSS — ведём по-старому, это не ошибка
      same(frames, opts);
      done++;
    }
  }
  assert.ok(done > CURVES.length * 100, `переписано ${done} из ${CURVES.length * 120} — почти все случаи должны переписываться`);
});

test('длинное ведение: виды вызовов из эффектов боя', () => {
  const T = (x, y, extra = '') => `translate(${x}px, ${y}px) ${extra}`; // строки свойств не разбираются — сверяется только то, что ключи те же
  // разлёт частиц (burst): три ключа, средний на 0,45, общая кривая OUT
  let L = stretch([{ transform: T(10, 20, 'scale(.4)'), opacity: 1 }, { transform: T(40, 30), opacity: 1, offset: 0.45 }, { transform: T(60, 40, 'scale(.5)'), opacity: 0 }], { fill: 'both', easing: OUT, duration: 613 }, 4000);
  assert.ok(L);
  assert.equal(L.frames.length, 4);
  assert.equal(L.frames[0].transform, T(10, 20, 'scale(.4)'));
  assert.equal(L.frames[3].transform, L.frames[2].transform); // конец стоит
  assert.equal(L.frames[3].opacity, 0);
  assert.ok(L.frames[1].offset > 0 && L.frames[1].offset < L.frames[2].offset && Math.abs(L.frames[2].offset - 613 / 4613) < 1e-12 && L.frames[3].offset === 1);
  // цифра урона: шесть ключей, общая linear, кривые в ключах
  L = stretch([
    { transform: 'a', opacity: 0, easing: 'cubic-bezier(.15,.9,.3,1)' }, { transform: 'b', opacity: 1, offset: 0.13, easing: 'ease-in-out' }, { transform: 'c', opacity: 1, offset: 0.23, easing: 'ease-out' },
    { transform: 'd', opacity: 1, offset: 0.33 }, { transform: 'e', opacity: 1, offset: 0.76, easing: 'ease-in' }, { transform: 'f', opacity: 0 },
  ], { fill: 'both', duration: 1050, delay: 120, easing: 'linear' }, 4000);
  assert.ok(L);
  assert.deepEqual(L.frames.map((f) => f.easing), ['cubic-bezier(.15,.9,.3,1)', 'ease-in-out', 'ease-out', undefined, 'ease-in', undefined, undefined]);
  assert.deepEqual(L.frames.map((f) => Number((f.offset * 5050).toFixed(6))), [0, 136.5, 241.5, 346.5, 798, 1050, 5050]);
  assert.equal(L.end, 1170);
  // числовая сверка тех же видов
  same([{ x: 0, opacity: 1 }, { x: 70, opacity: 1, offset: 0.45 }, { x: 100, opacity: 0 }], { fill: 'both', easing: OUT, duration: 613 });
  same([{ x: 0, opacity: 1 }, { x: 0, opacity: 1, offset: 0.6 }, { x: 0, opacity: 0 }], { fill: 'both', easing: 'ease-in', duration: 880, delay: 200 }); // лента удара
  same([{ x: 0.3, opacity: 1 }, { x: 1.7, opacity: 0 }], { fill: 'both', easing: OUT, duration: 480 }); // кольцо
  same([0, 0.3, 0.55, 0.78, 1].map((t) => ({ x: 100 * (1 - (1 - t) ** 2.2), opacity: t < 0.6 ? 1 : 1 - (t - 0.6) / 0.4, offset: t })), { fill: 'both', duration: 655, easing: 'linear' }); // копии удара
  same([{ opacity: 0 }, { opacity: 0.8, offset: 0.2 }, { opacity: 0.8, offset: 0.7 }, { opacity: 0 }], { fill: 'both', duration: 1400, easing: 'linear' }); // затемнение
});

test('длинное ведение: чего переписывать нельзя — null', () => {
  const ok = [{ x: 0, opacity: 1 }, { x: 50, opacity: 1, offset: 0.5 }, { x: 100, opacity: 0 }];
  const o = { duration: 500, easing: 'ease-out', fill: 'both' };
  assert.ok(stretch(ok, o, 4000));
  const no = (frames, opts, why) => assert.equal(stretch(frames, opts, 4000), null, why);
  no([{ x: 0, opacity: 1 }, { x: 100, opacity: 1 }], o, 'конец виден');
  no([{ x: 0, opacity: 1 }, { x: 100, opacity: 0.01 }], o, 'конец почти, но не совсем прозрачен');
  no(ok, { ...o, iterations: 2 }, 'повторы');
  no(ok, { ...o, iterations: Infinity }, 'вечная');
  no(ok, { ...o, direction: 'alternate' }, 'обратный ход');
  no(ok, { ...o, endDelay: 100 }, 'задержка в конце');
  no(ok, { ...o, composite: 'add' }, 'сложение');
  no(ok, { ...o, easing: 'steps(4)' }, 'ступени');
  no(ok, { ...o, easing: 'cubic-bezier(.3, 1.5, .5, 1)' }, 'выброс при трёх ключах');
  no(ok, { ...o, duration: 'auto' }, 'длительность не числом');
  no(ok, { ...o, duration: 0 }, 'нулевая длительность');
  no([{ x: 0, opacity: 1 }, { x: 50, opacity: 1, offset: 0.5, easing: 'ease-in' }, { x: 100, opacity: 0 }], o, 'общая кривая и кривая ключа сразу');
  no([{ x: 0, opacity: 1 }, { opacity: 1, offset: 0.5 }, { x: 100, opacity: 0 }], o, 'при общей кривой свойства нет в среднем ключе');
  no([{ opacity: 1 }, { x: 50, opacity: 1, offset: 0.5 }, { x: 100, opacity: 0 }], { ...o, easing: 'linear' }, 'свойства нет в первом ключе');
  no([{ x: 0, opacity: 1 }, { x: 50, opacity: 1, offset: 0.5 }, { opacity: 0 }], { ...o, easing: 'linear' }, 'свойства нет в последнем ключе');
  no([{ x: 0, opacity: 1, offset: 0.1 }, { x: 100, opacity: 0 }], o, 'первый ключ не с нуля');
  no([{ x: 0, opacity: 1 }, { x: 100, opacity: 0, offset: 0.9 }], o, 'последний ключ не на единице');
  no([{ x: 0, opacity: 1 }, { x: 50, opacity: 1, offset: 0.7 }, { x: 60, opacity: 1, offset: 0.3 }, { x: 100, opacity: 0 }], o, 'доли не по порядку');
  no([{ x: 0, opacity: 1, composite: 'add' }, { x: 100, opacity: 0 }], o, 'сложение в ключе');
  no({ x: [0, 100], opacity: [1, 0] }, o, 'ключи не списком');
  no([{ x: 0, opacity: 0 }], o, 'один ключ');
});

test('длинное ведение: заливка и задержка', () => {
  const ok = [{ x: 0, opacity: 1 }, { x: 100, opacity: 0 }];
  assert.equal(stretch(ok, { duration: 300, fill: 'both' }, 1000).opts.fill, 'both');
  assert.equal(stretch(ok, { duration: 300, fill: 'backwards' }, 1000).opts.fill, 'both');
  assert.equal(stretch(ok, { duration: 300, fill: 'forwards' }, 1000).opts.fill, 'forwards');
  assert.equal(stretch(ok, { duration: 300 }, 1000).opts.fill, 'forwards');
  assert.equal(stretch(ok, { duration: 300, delay: 250, fill: 'both' }, 1000).end, 550);
  assert.equal(stretch(ok, { duration: 300, delay: 250, fill: 'both' }, 1000).opts.delay, 250);
});

// ---- как этим пользуется battle-fx.js (чтение исходника: то, что легко сломать следующей правкой, не заметив)
test('длинное ведение в battle-fx.js: уборка отменяет анимацию до удаления, запас времени есть, ручек проб нет', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const pub = path.join(import.meta.dirname, '..', 'public');
  const src = fs.readFileSync(path.join(pub, 'battle-fx.js'), 'utf8');
  assert.match(src, /import \{ stretch \} from '\/anim-long\.js';/);
  // модуль грузится заранее вместе с остальными (иначе лишний запрос по цепочке при первом бое)
  assert.match(fs.readFileSync(path.join(pub, 'index.html'), 'utf8'), /<link rel="modulepreload" href="\/anim-long\.js">/);
  const num = (name) => Number(new RegExp(`const ${name} = (\\d+);`).exec(src)?.[1]);
  const linger = num('LINGER_MS'), sweepMs = num('SWEEP_MS');
  assert.ok(linger > 0 && sweepMs > 0, 'LINGER_MS и SWEEP_MS — числа в исходнике');
  // на скорости боя ×2 невидимый «хвост» вдвое короче по настоящим часам: уборка должна успевать до его конца с запасом
  assert.ok(linger / 2 >= sweepMs * 2, `хвост ${linger} мс на скорости ×2 короче двух уборок по ${sweepMs} мс`);
  const body = (name) => { const a = src.indexOf(`function ${name}(`); assert.ok(a >= 0, `нет function ${name}`); return src.slice(a, src.indexOf('\n}\n', a)); };
  const sweep = body('sweep');
  // анимацию на убранном элементе Chrome считал бы на главном потоке каждый кадр до её конца — сначала cancel, потом remove
  assert.ok(sweep.indexOf('x.a.cancel()') >= 0 && sweep.indexOf('x.a.cancel()') < sweep.indexOf('x.el.remove()'), 'в уборке cancel стоит раньше remove');
  assert.match(sweep, /t >= x\.end/, 'убирается только частица, дошедшая до прежнего конца');
  assert.match(sweep, /!x\.el\.isConnected/, 'частицы снятого с экрана боя не копятся');
  const play = body('play');
  assert.match(play, /stretch\(frames, o, LINGER_MS\)/);
  // только в верхнем слое эффектов: невидимая частица под картами меняла сглаживание табличек над ней (покадровая сверка)
  assert.match(play, /!plain\.has\(el\) && layer\?\.contains\(el\)/, 'длинное ведение — только внутри слоя .bfx');
  assert.match(play, /a\.finished\.then\(done, done\)/, 'что переписать нельзя — ведётся по-старому, с уборкой по концу анимации');
  // эффекты арены на смене хода идут через тот же play; лежат они в слое за картами, поэтому убираются по-старому,
  // по концу анимации (раньше у них был свой animate с такой же уборкой)
  const stage = body('stageTurn');
  assert.match(stage, /play\(el, frames, \{ easing: 'linear', \.\.\.opt \}\);/);
  assert.doesNotMatch(src, /__uwu(Linger|Sweep|Ride)/, 'ручки проб в коде не остались');
});
