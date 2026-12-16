// Управляем временем самого фона. Для тестов обеих тем не нужно менять сезон в рабочей копии.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../public/bg-draw.js', import.meta.url), 'utf8');
const tint = [[243, 102, 163], [165, 114, 202], [255, 214, 168]];
function sky({ winter = true, offscreen = true, ...opts } = {}) {
  let time = 100, frame, timer, delay, sprites = 0, gradients = 0;
  // Холст пишет, что на нём стирали и рисовали: прямоугольник — в пикселях холста, at — время кадра.
  class Canvas {
    constructor(w, h) {
      this.width = w; this.height = h;
      this.images = 0; this.ops = [];
      let m = [1, 0, 0, 1, 0, 0];
      const box = (x, y, bw, bh) => {
        const x0 = m[0] * x + m[4], y0 = m[3] * y + m[5], x1 = x0 + m[0] * bw, y1 = y0 + m[3] * bh;
        return [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)];
      };
      const gradient = () => { gradients++; return { addColorStop() {} }; };
      this.ctx = new Proxy({
        createLinearGradient: gradient, createRadialGradient: gradient,
        setTransform: (...a) => { m = a; },
        clearRect: (...r) => { this.ops.push({ op: 'clear', at: time, r: box(...r) }); },
        drawImage: (img, ...a) => {
          assert.ok(img instanceof Canvas && a.every(Number.isFinite));
          this.images++;
          const r = a.length === 2 ? [a[0], a[1], img.width, img.height] : a.length === 4 ? a : a.slice(4);
          this.ops.push({ op: 'draw', at: time, img, n: a.length, r: box(...r) });
        },
      }, { get: (obj, name) => obj[name] ?? (() => {}) });
    }
    // кадр — момент времени, когда на холсте что-то стирали или рисовали
    get frames() { return new Set(this.ops.map((o) => o.at)).size; }
    getContext() { return this.ctx; }
    cloneNode() { sprites++; return new Canvas(); }
  }
  const soft = new Canvas(), main = new Canvas();
  const env = {
    performance: { now: () => time },
    requestAnimationFrame(fn) { frame = fn; return 1; }, cancelAnimationFrame() { frame = null; },
    setTimeout(fn, ms) { timer = fn; delay = ms; return 2; }, clearTimeout() { timer = null; },
  };
  if (offscreen) env.OffscreenCanvas = class extends Canvas { constructor(w, h) { super(w, h); sprites++; } };
  const code = source.replace(/^export /gm, '').replace(/const NEW_YEAR = (true|false);/, 'const NEW_YEAR = ' + winter + ';');
  vm.runInNewContext(code, env);
  const bg = env.createBackdrop({ soft, main, w: 390, h: 844, dpr: 1.5, tint, ...opts });
  function step(ms = 34) {
    time += ms;
    const pending = timer; timer = null; pending?.();
    const next = frame; frame = null; next?.(time);
  }
  return { bg, main, soft, step, scheduled: () => !!(frame || timer), delay: () => delay, costs: () => [sprites, gradients] };
}

// кадры основного холста по порядку: [[операции кадра], …]
function framesOf(canvas) {
  const by = new Map();
  for (const o of canvas.ops) { if (!by.has(o.at)) by.set(o.at, []); by.get(o.at).push(o); }
  return [...by.values()];
}
const meets = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
const covers = (a, b) => a[0] <= b[0] && a[1] <= b[1] && a[2] >= b[2] && a[3] >= b[3];
const cut = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
const pixels = (r, W, H) => [Math.max(0, Math.floor(r[0])), Math.max(0, Math.floor(r[1])), Math.min(W, Math.ceil(r[2])), Math.min(H, Math.ceil(r[3]))];

test('снег и свет используют заготовки, мягкий слой обновляется раз в три кадра', () => {
  const s = sky();
  const initial = s.costs();
  assert.ok(initial[0] > 0);
  for (let i = 0; i < 12; i++) s.step();
  assert.deepEqual([s.soft.width, s.soft.height, s.soft.frames, s.main.frames], [98, 211, 5, 12]);
  assert.ok(s.main.images >= 12 * 10);
  assert.ok(s.delay() > 24 && s.delay() < 26);
  s.bg.fps(15); s.bg.gust(-1, .7); s.bg.pointer(.1, .9);
  for (let i = 0; i < 850; i++) s.step(67);
  assert.ok(s.delay() > 57 && s.delay() < 60);
  assert.deepEqual(s.costs(), initial);
  s.bg.tint([tint[0], tint[1], [143, 233, 255]], false);
  assert.ok(s.costs()[0] > initial[0]);
  const recolored = s.costs();
  // новый размер — те же заготовки перерисовываются, новых холстов нет
  s.bg.resize(844, 390, 1);
  for (let i = 0; i < 45; i++) s.step(67);
  assert.deepEqual(s.costs(), recolored);
  assert.deepEqual([s.soft.width, s.soft.height], [211, 98]);
});

test('основной холст: неподвижное кладётся один раз, каждый кадр стираются только клочки под подвижным', () => {
  const s = sky();
  for (let i = 0; i < 4; i++) s.step();
  s.bg.pointer(.15, .8); // луна поедет за пальцем
  for (let i = 0; i < 400; i++) s.step(i % 7 ? 34 : 51); // и успеет пролететь падающая звезда
  s.bg.resize(360, 740, 2);
  for (let i = 0; i < 40; i++) s.step();
  // целиком (3 аргумента drawImage): подвеска, иней слева и справа, затем луна
  const whole = (ops) => ops.filter((o) => o.op === 'draw' && o.n === 2);
  const [first, ...rest] = framesOf(s.main);
  let W = 585, H = 1266;
  const full = (o) => o.op === 'clear' && covers(o.r, [0, 0, W, H]);
  assert.ok(full(first[0]));
  const placed = whole(first);
  assert.equal(placed.length, 4);
  const edges = placed.slice(0, 3).map((o) => o.img), moon = placed[3].img;
  let edgeAt = placed.slice(0, 3).map((o) => o.r), moonAt = placed[3].r;
  let before = first, moonMoved = 0, resized = 0, comets = 0;
  for (const ops of rest) {
    if (ops[0].op === 'clear' && covers(ops[0].r, [0, 0, 720, 1480])) { // новый размер — снова целиком
      resized++; W = 720; H = 1480;
      const again = whole(ops);
      assert.deepEqual(again.map((o) => o.img), [...edges, moon], 'те же холсты-заготовки');
      edgeAt = again.slice(0, 3).map((o) => o.r); moonAt = again[3].r;
      before = ops;
      continue;
    }
    assert.ok(!ops.some(full), 'весь холст стирается только при новом размере');
    const clears = ops.filter((o) => o.op === 'clear').map((o) => o.r);
    // всё подвижное прошлого кадра стёрто
    for (const o of before) {
      if (o.op !== 'draw' || edges.includes(o.img) || o.img === moon) continue;
      const r = pixels(o.r, W, H);
      if (r[0] >= r[2] || r[1] >= r[3]) continue;
      assert.ok(clears.some((c) => covers(c, r)), 'след подвижного стёрт');
    }
    // где стёрли край — его кусок положен обратно, после стирания
    ops.forEach((o, k) => {
      if (o.op !== 'clear') return;
      edges.forEach((e, j) => {
        if (!meets(o.r, edgeAt[j])) return;
        const need = cut(o.r, edgeAt[j]);
        assert.ok(ops.slice(k + 1).some((d) => d.img === e && covers(d.r, need)), 'край положен обратно');
      });
    });
    // луну задели или она сдвинулась — её место стёрто целиком и она положена заново; иначе её не трогают
    const moonDraw = ops.findIndex((o) => o.img === moon);
    const hit = ops.findIndex((o) => o.op === 'clear' && meets(o.r, moonAt));
    if (hit >= 0) {
      assert.ok(moonDraw > hit, 'задетая луна нарисована заново');
      assert.ok(ops.some((o, k) => k < moonDraw && o.op === 'clear' && covers(o.r, pixels(moonAt, W, H))), 'старая луна стёрта целиком');
    }
    if (moonDraw >= 0) {
      assert.ok(hit >= 0, 'луну не кладут поверх самой себя');
      const r = ops[moonDraw].r;
      if (r[0] !== moonAt[0] || r[1] !== moonAt[1]) moonMoved++;
      moonAt = r;
    }
    if (ops.some((o) => o.n === 4 && o.r[2] - o.r[0] >= 150 && o.r[3] - o.r[1] < 100)) comets++;
    // стирают клочки, а не весь холст
    const area = clears.reduce((a, c) => a + (c[2] - c[0]) * (c[3] - c[1]), 0);
    assert.ok(area < W * H * .25, 'стёрто ' + area);
    before = ops;
  }
  assert.equal(resized, 1);
  assert.ok(moonMoved > 0, 'луна ехала за пальцем');
  assert.ok(comets > 0, 'пролетела падающая звезда');
});

test('розовое пятно и ореол луны берут цвета нового острова', () => {
  const s = sky();
  for (let i = 0; i < 6; i++) s.step();
  const softDraws = () => framesOf(s.soft).at(-1).filter((o) => o.op === 'draw').map((o) => o.img);
  const [violet, rose, halo] = softDraws();
  s.bg.tint([[143, 233, 255], tint[1], [255, 120, 90]], false);
  for (let i = 0; i < 6; i++) s.step();
  const mid = softDraws(); // переход: прежние цвета гаснут, новые проявляются
  assert.deepEqual(mid.slice(0, 4), [violet, rose, halo, halo]);
  assert.ok(mid[4] !== rose && mid[5] !== halo);
  for (let i = 0; i < 90; i++) s.step();
  const [, rose2, halo2] = softDraws();
  assert.ok(rose2 !== rose && halo2 !== halo && rose2 === mid[4] && halo2 === mid[5]);
});

test('сцена, покой, бой и скрытая вкладка останавливают и возобновляют обе темы', () => {
  for (const winter of [true, false]) {
    const s = sky({ winter });
    s.step();
    if (!winter) assert.deepEqual(s.costs().slice(0, 1), [0]);
    for (const key of ['hold', 'idle', 'battle', 'hidden']) {
      const count = s.main.frames;
      s.bg.gate({ [key]: true }); s.step(); s.bg.kick(); s.step();
      assert.equal(s.main.frames, count, key);
      assert.equal(s.scheduled(), false);
      s.bg.gate({ [key]: false }); s.step();
      assert.equal(s.main.frames, count + 1);
    }
  }
});

test('лёгкий режим засыпает после порыва, меньше движения работает и без OffscreenCanvas', () => {
  const s = sky({ lite: true });
  assert.ok(s.main.images > 0 && !s.scheduled());
  s.bg.gust(1, .6); s.step(1400); assert.ok(s.scheduled());
  s.step(150); assert.ok(!s.scheduled());
  const r = sky({ reduced: true, offscreen: false });
  assert.ok(r.main.images > 0 && r.costs()[0] > 0);
  r.bg.kick(); r.bg.gust(1, .6); r.step();
  assert.ok(!r.scheduled());
  const n = r.main.images;
  r.bg.resize(360, 720, 1);
  assert.ok(r.main.images > n && !r.scheduled());
});

test('покой фона отсчитывается от последнего ввода без нового таймера на каждое событие', () => {
  const fx = fs.readFileSync(new URL('../public/fx.js', import.meta.url), 'utf8');
  const from = (a, b) => fx.slice(fx.indexOf(a), fx.indexOf(b, fx.indexOf(a)));
  const state = { idle: false, battle: false };
  let now = 0, timers = 0, pending = null;
  const env = {
    BG: state, performance: { now: () => now },
    document: { hidden: false, documentElement: { classList: { add() {}, remove() {} } } },
    setIdle: (on) => { state.idle = on; },
    setTimeout(fn, ms) { assert.equal(pending, null); pending = { fn, at: now + ms }; return ++timers; },
    clearTimeout() { pending = null; },
  };
  const boot = from('const IDLE_MS =', 'function animResume(') +
    from('function poke()', 'export const isIdle') +
    from('let tgMin = false;', '// Смена вкладки').replaceAll('export ', '');
  vm.runInNewContext(boot, env);
  function fire() { now = pending.at; const { fn } = pending; pending = null; fn(); }
  for (let i = 0; i <= 500; i++) { now = i * 10; env.poke(); }
  assert.equal(timers, 1);
  fire(); // 20 с от начала прокрутки, 15 с от конца
  assert.equal(state.idle, false);
  assert.equal(pending.at, 25000);
  fire();
  assert.ok(state.idle && !pending);
  env.wakeNow();
  assert.ok(!state.idle && pending);
  state.battle = true; fire();
  assert.ok(!state.idle && pending);
  state.battle = false; env.sleepNow();
  assert.ok(state.idle && !pending);
  env.wakeNow();
  assert.equal(pending.at, now + 20000);
  fire();
  assert.ok(state.idle && !pending);
});
