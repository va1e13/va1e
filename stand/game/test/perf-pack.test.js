// Сцена пака и показ одной крутки (26.11.2026, хозяин игры: «когда открываешь 1 карту анимация поворота карты лагает»).
// Замер: пока пакет на экране — а это и весь вылет карты с вращением — кадр стоил видеочипу вдвое дороже остального
// показа. Тесты читают исходники клиента: то, что найдено замером и легко сломать следующей правкой, не заметив.
// 1. Тень пакета-картинки — заранее нарисованные холсты (fx.js packShadow), фильтр на .op-pack остаётся только запасным
//    (картинка не загрузилась): числа холста и фильтра — одни и те же, обёртка тени обжима движется как сам обжим.
// 2. Маска — не на движущемся элементе: у лучей, фона-арта и луча из пакета движется обёртка, рисунок под маской —
//    вложенный слой. Лучи обрезаны по видимому кругу, ступени маски — на тех же расстояниях от центра, что были.
// 3. Холсты искр сцены скрыты, пока искры не летят.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const PUB = path.join(import.meta.dirname, '..', 'public');
const read = (f) => fs.readFileSync(path.join(PUB, f), 'utf8');
// тело первого правила с таким селектором (селектор — с начала строки)
function rule(css, sel) {
  const at = css.split('\n').findIndex((l) => l.startsWith(sel + ' {'));
  assert.ok(at >= 0, `нет правила «${sel}»`);
  const from = css.split('\n').slice(0, at).join('\n').length + (at ? 1 : 0);
  return css.slice(css.indexOf('{', from) + 1, css.indexOf('}', from));
}
const near = (a, b, eps, what) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} против ${b}`);

test('тень пакета: холсты вместо фильтра, числа те же, тень обжима движется как обжим', () => {
  const fx = read('fx.css'), vis = read('visuals.css'), js = read('fx.js');
  // запасной фильтр и его числа
  const f = rule(fx, '.op-pack').match(/filter:\s*drop-shadow\(0 (\d+)px (\d+)px #000a\) drop-shadow\(0 0 (\d+)px color-mix\(in srgb, var\(--tc\) 50%, transparent\)\)/);
  assert.ok(f, 'у .op-pack остался запасной фильтр прежнего вида');
  const sh = js.match(/const PACK_SH = \{ m: (\d+), dy: (\d+), dark: (\d+), darkColor: 'rgba\(0, 0, 0, \.667\)', glow: (\d+) \};/);
  assert.ok(sh, 'PACK_SH в fx.js');
  assert.deepEqual([sh[2], sh[3], sh[4]], [f[1], f[2], f[3]], 'сдвиг и размытия холста — как у фильтра');
  assert.match(js, /shadowBlur = PACK_SH\.dark \* 2/, 'у холста размытие — два отклонения (у фильтра одно)');
  assert.match(js, /shadowBlur = PACK_SH\.glow \* 2/);
  // фильтр снят, когда холсты готовы; поля холста — те же, что в коде
  assert.match(rule(vis, '.op-wrap.has-cover.sh-on .op-pack'), /filter:\s*none/);
  assert.match(rule(vis, '.op-wrap.has-cover.sh-on .op-sh'), /visibility:\s*visible/);
  const box = rule(vis, '.op-sh');
  assert.match(box, /visibility:\s*hidden/, 'до готовности холсты не видны');
  assert.ok(box.includes(`left: -${sh[1]}px`) && box.includes(`top: -${sh[1]}px`) && box.includes(`calc(100% + ${sh[1] * 2}px)`), 'поля холста в стиле и в коде совпадают');
  // обёртка тени обжима повторяет обжим: точка поворота, сдвиг за пальцем, переход и срыв
  const strip = rule(fx, '.op-strip'), cover = rule(vis, '.op-wrap.has-cover .op-strip'), shs = rule(vis, '.op-strip-sh');
  const prop = (body, name) => (body.match(new RegExp(`(?:^|[;\\s])${name}:\\s*([^;]+);`)) || [])[1];
  assert.equal(prop(shs, 'transform'), prop(strip, 'transform'));
  assert.equal(prop(shs, 'transition'), prop(strip, 'transition'));
  assert.equal(prop(shs, 'transform-origin'), prop(cover, 'transform-origin'));
  assert.equal(prop(rule(vis, '.op-wrap.tear .op-strip-sh'), 'animation'), prop(rule(fx, '.op-wrap.tear .op-strip'), 'animation'));
  // холсты лежат под телом пакета, тени рисуются не в первом кадре и до срыва
  assert.match(js, /<canvas class="op-sh" aria-hidden="true"><\/canvas><i class="op-strip-sh" aria-hidden="true"><canvas class="op-sh"><\/canvas><\/i>' : ''\}\s*<div class="op-body">/);
  assert.match(js, /timer = setTimeout\(ready, \d+\)/, 'тени — не в первых кадрах сцены');
  assert.match(js, /opening = true;\s*shadow\?\.now\(\);/, 'нажали сразу — тени рисуются до разгорания');
  assert.match(js, /shadow\?\.tint\(RARITY_COLOR\[tier\]\)/, 'свечение перекрашивается на ступени разгорания');
});

test('лучи, фон и луч пакета: маска — на неподвижном вложенном слое, лучи — по видимому кругу', () => {
  const fx = read('fx.css'), js = read('fx.js');
  for (const [wrap, inner] of [['.op-rays', '.op-rays-in'], ['.op-bg', '.op-bg-in'], ['.op-beam', '.op-beam-in'], ['.sq-rays', '.sq-rays-in']]) {
    const w = rule(fx, wrap), i = rule(fx, inner);
    assert.ok(!/mask/.test(w), `${wrap}: маски на обёртке нет`);
    assert.ok(!/gradient/.test(w), `${wrap}: рисунка на обёртке нет`);
    assert.match(i, /-webkit-mask:[^;]+;\s*mask:/, `${inner}: маска на вложенном слое`);
    assert.ok(!/animation|transition/.test(i), `${inner}: сам не движется`);
    assert.ok(js.includes(`class="${inner.slice(1)}"`), `${inner} есть в разметке сцены`);
  }
  // лучи пакета: было 170vmax и маска «circle, #000 4%, transparent 42%» (радиус — до угла)
  const half = (css, sel) => Number(rule(css, sel).match(/width:\s*([\d.]+)vmax/)[1]) / 2;
  const stops = (css, sel) => [...rule(css, sel).match(/mask:\s*radial-gradient\(circle closest-side,([^;]+)\);/)[1].matchAll(/([\d.]+)%/g)].map((m) => Number(m[1]) / 100);
  const corner = (side) => side * Math.SQRT2 / 2;
  let r = half(fx, '.op-rays'), s = stops(fx, '.op-rays-in');
  near(r * s[0], corner(170) * 0.04, 0.01, 'лучи пакета: непрозрачны до того же расстояния');
  near(r * s[1], corner(170) * 0.42, 0.02, 'лучи пакета: гаснут на том же расстоянии');
  assert.ok(r >= corner(170) * 0.42, 'обёртка не меньше видимого круга');
  // лучи показа карты: было 150vmax и «circle, transparent 9%, #000 19%, transparent 44%»
  r = half(fx, '.sq-rays'); s = stops(fx, '.sq-rays-in');
  near(r * s[0], corner(150) * 0.09, 0.01, 'лучи показа: начало');
  near(r * s[1], corner(150) * 0.19, 0.01, 'лучи показа: полная яркость');
  near(r * s[2], corner(150) * 0.44, 0.02, 'лучи показа: конец');
  assert.match(rule(fx, '.sq-rays'), new RegExp(`margin:\\s*-${r}vmax 0 0 -${r}vmax`), 'лучи показа стоят по центру карты');
});

test('холсты искр сцены пака скрыты, пока искры не летят', () => {
  const fx = read('fx.css'), js = read('fx.js');
  assert.match(rule(fx, '.sq-fx'), /visibility:\s*hidden/);
  assert.match(rule(fx, '.op-wrap > .fx-layer'), /visibility:\s*hidden/);
  assert.match(js, /cv\.style\.visibility = 'visible';\s*return burst\(cv, o\)\.then\(\(\) => \{ if \(--cv\._lit <= 0\) cv\.style\.visibility = ''; \}\);/);
  assert.match(js, /burstOn\(fxCv, /, 'вспышка показа карты — через burstOn');
  assert.match(js, /const layer = wrap\.querySelector\('canvas\.fx-layer'\);\s*burstOn\(layer, /, 'вспышка срыва — через burstOn и по классу: первый холст сцены теперь тень пакета');
});

// 4. Переворот крупной карты — одна анимация на весь ход (26.11.2026, «все лагает поворот»): между прежними двумя
//    анимациями карта стояла ребром, пока страница не начнёт вторую. Движение — то же: кривая ease-out второй половины
//    разрезана там, где проходит 70% пути.
test('переворот карты: одна анимация на весь ход, движение совпадает с прежними двумя', () => {
  const js = read('fx.js');
  const src = js.slice(js.indexOf('const FLIP = (() => {') + 'const FLIP = '.length, js.indexOf('function packSeq('));
  const FLIP = new Function(`return ${src.trim().replace(/;\s*$/, '')}`)();
  assert.equal(FLIP.squeeze, 150);
  assert.equal(FLIP.turn, 300);
  const bez = (x1, y1, x2, y2) => (t) => {
    let lo = 0, hi = 1;
    for (let i = 0; i < 50; i++) { const u = (lo + hi) / 2; if (3 * (1 - u) * (1 - u) * u * x1 + 3 * (1 - u) * u * u * x2 + u * u * u < t) lo = u; else hi = u; }
    const u = (lo + hi) / 2;
    return 3 * (1 - u) * (1 - u) * u * y1 + 3 * (1 - u) * u * u * y2 + u * u * u;
  };
  const parse = (s) => bez(...s.match(/cubic-bezier\(([^)]+)\)/)[1].split(',').map(Number));
  const eIn = bez(0.55, 0, 0.9, 0.5), eOut = bez(0, 0, 0.58, 1), o1 = parse(FLIP.out1), o2 = parse(FLIP.out2);
  // прежние две анимации: сжатие 1 → .02 (0,15 с) и ключи [.02 → 1.06 (70%) → 1] под общей кривой ease-out (0,3 с)
  const was = (t) => { if (t <= 150) return 1 + (0.02 - 1) * eIn(t / 150); const p = eOut((t - 150) / 300); return p <= 0.7 ? 0.02 + 1.04 * (p / 0.7) : 1.06 - 0.06 * ((p - 0.7) / 0.3); };
  const now = (t) => { if (t <= 150) return 1 + (0.02 - 1) * parse(FLIP.in)(t / 150); const a = 300 * FLIP.peak; return t <= 150 + a ? 0.02 + 1.04 * o1((t - 150) / a) : 1.06 - 0.06 * o2((t - 150 - a) / (300 - a)); };
  let worst = 0;
  for (let t = 0; t <= 450; t += 1) worst = Math.max(worst, Math.abs(was(t) - now(t)));
  assert.ok(worst < 1e-4, `масштаб карты расходится с прежним не больше чем на 0,0001: ${worst}`);
  // в коде — один заказ на масштаб с кривыми по отрезкам и смена рубашки на лицо прозрачностью в миг ребра
  assert.match(js, /hop = play\(inner, \[\{ transform: 'scaleX\(1\)', easing: calmMotion\(\) \? FLIP\.inCalm : FLIP\.in \}, \{ transform: 'scaleX\(\.02\)', offset: edge, easing: FLIP\.out1 \},\s*\{ transform: 'scaleX\(1\.06\)', offset: edge \+ \(1 - edge\) \* FLIP\.peak, easing: FLIP\.out2 \}, \{ transform: 'none' \}\], \{ duration: T \}\);/);
  assert.match(js, /play\(backImg, \[\{ opacity: 1 \}, \{ opacity: 1, offset: edge \}, \{ opacity: 0, offset: snap \}, \{ opacity: 0 \}\], \{ duration: T \}\);/);
  assert.match(js, /play\(front, \[\{ opacity: FLIP\.hid \}, \{ opacity: FLIP\.hid, offset: edge \}, \{ opacity: 1, offset: snap \}, \{ opacity: 1 \}\], \{ duration: T \}\);/);
  assert.ok(!/await play\(inner, \[\{ transform: 'scaleX\(1\)' \}, \{ transform: 'scaleX\(\.02\)' \}\]/.test(js), 'прежнего «сжатие, потом ждём, потом разворот» нет');
  // лицо нарисовано заранее: на подъёме оно видно движку под почти нулевой прозрачностью, а не скрыто
  assert.match(js, /front\.style\.visibility = faceUp \|\| pre \? '' : 'hidden';\s*front\.style\.opacity = pre && !faceUp \? FLIP\.hid : '';/);
  assert.match(js, /await rise\(k, up \? from : rarity, faceUp, !assemble\);/);
  assert.ok(Number(FLIP.hid) > 0 && Number(FLIP.hid) < 0.5 / 255, 'лицо до разворота не видно: прозрачность меньше половины ступени яркости');
});

// 5. Движение под экран 60 кадров в секунду (26.11.2026, хозяин игры с iPhone после двух правок скорости: «проверил в
//    тестово все равно лагает»). Быстрое движение подбиралось по экрану ПК (165 кадров): при 60 кадрах карта на вылете
//    проворачивалась на 73° за кадр, а сжатие кончалось шагом в треть ширины — рывки без единого потерянного кадра.
//    На экранах медленнее 100 кадров — спокойный вариант: пол-оборота и сжатие «как у настоящего поворота».
test('вылет и переворот на экране 60 Гц: спокойный вариант движения без рывков', () => {
  const js = read('fx.js'), css = read('fx.css');
  const bez = (x1, y1, x2, y2) => (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let lo = 0, hi = 1;
    for (let i = 0; i < 50; i++) { const u = (lo + hi) / 2; if (3 * (1 - u) * (1 - u) * u * x1 + 3 * (1 - u) * u * u * x2 + u * u * u < t) lo = u; else hi = u; }
    const u = (lo + hi) / 2;
    return 3 * (1 - u) * (1 - u) * u * y1 + 3 * (1 - u) * u * u * y2 + u * u * u;
  };
  // вылет одной карты: opCardOne 1s cubic-bezier(.2, 1.15, .35, 1), до ключа 70% — от --op-turn до −14°
  assert.match(css, /\.op-one\.tear \.op-card \{ animation: opCardOne 1s cubic-bezier\(\.2, 1\.15, \.35, 1\) both \.15s; \}/);
  assert.match(css, /0% \{ opacity: 0; transform: translate\(-50%, 0\) scale\(\.2\) rotateY\(var\(--op-turn, 540deg\)\); \}/);
  assert.match(css, /70% \{ transform: translate\(-50%, calc\(-50% \+ var\(--y\) - 14px\)\) scale\(1\.08\) rotateY\(-14deg\); \}/);
  const turn = js.match(/const turn = calmMotion\(\) \? (\d+) : (\d+);/);
  assert.match(js, /wrap\.style\.setProperty\('--op-turn', `\$\{turn\}deg`\);/);
  assert.ok(turn, 'число оборотов вылета ставит openPack по частоте кадров экрана');
  assert.equal(turn[2], '540', 'на быстром экране — прежние полтора оборота');
  const E = bez(0.2, 1.15, 0.35, 1);
  const worst = (deg, hz) => { let prev = deg, mx = 0; for (let k = 1; k * 1000 / hz <= 700; k++) { const a = deg + (-14 - deg) * E(k * 1000 / hz / 700); mx = Math.max(mx, Math.abs(a - prev)); prev = a; } return mx; };
  assert.ok(worst(540, 60) > 60, 'полтора оборота на 60 кадрах — больше 60° за кадр (отсюда рывки)');
  assert.ok(worst(Number(turn[1]), 60) <= 30, `спокойный вылет на 60 кадрах — не больше 30° за кадр: ${worst(Number(turn[1]), 60).toFixed(1)}`);
  assert.ok(worst(540, 165) <= 30, 'полтора оборота на 165 кадрах — те же 27° за кадр');
  // сжатие в ребро
  const src = js.slice(js.indexOf('const FLIP = (() => {') + 'const FLIP = '.length, js.indexOf('function packSeq('));
  const FLIP = new Function(`return ${src.trim().replace(/;\s*$/, '')}`)();
  const parse = (x) => bez(...x.match(/cubic-bezier\(([^)]+)\)/)[1].split(',').map(Number));
  const step = (curve, hz) => { const e = parse(curve); let prev = 1, mx = 0; for (let k = 1; (k - 1) * 1000 / hz < 150; k++) { const w = 1 + (0.02 - 1) * e(Math.min(1, k * 1000 / hz / 150)); mx = Math.max(mx, Math.abs(w - prev)); prev = w; } return mx; };
  assert.ok(step(FLIP.in, 60) > 0.3, 'прежнее сжатие на 60 кадрах кончается шагом в треть ширины');
  assert.ok(step(FLIP.inCalm, 60) <= 0.2, `спокойное сжатие — не больше пятой части ширины за кадр: ${step(FLIP.inCalm, 60).toFixed(2)}`);
  // экран считается быстрым только по замеру; до замера — спокойный вариант
  assert.match(js, /let screenHz = 60;/);
  assert.match(js, /export const calmMotion = \(\) => screenHz < 100;/);
});

// 6. Вылет одной карты на iPhone — покадрово из кода (26.11.2026, запись экрана хозяина игры с iPhone, основной бот).
//    На записи анимация opCardOne стояла: карта после вскрытия 0,3–0,5 с висела полоской «ребром» и одним кадром
//    оказывалась на месте, хотя прозрачность шла плавно и искры (их рисует страница) двигались каждый кадр. В движках
//    не на Chromium вылет ведёт fx.js (FLY, flyOne) — тем же движением: сверяем с ключами и кривой из fx.css.
test('вылет одной карты на iPhone: код ведёт то же движение, что анимация opCardOne', () => {
  const js = read('fx.js'), css = read('fx.css');
  const bez = (x1, y1, x2, y2) => (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let lo = 0, hi = 1;
    for (let i = 0; i < 60; i++) { const u = (lo + hi) / 2; if (3 * (1 - u) * (1 - u) * u * x1 + 3 * (1 - u) * u * u * x2 + u * u * u < t) lo = u; else hi = u; }
    const u = (lo + hi) / 2;
    return 3 * (1 - u) * (1 - u) * u * y1 + 3 * (1 - u) * u * u * y2 + u * u * u;
  };
  // движок: всё, что не Chromium (там же, где искры рисует сама страница)
  assert.match(js, /const FLY_JS = !\/Chrome\\\/\\d\/\.test\(navigator\.userAgent\);/);
  const src = js.slice(js.indexOf('const FLY = (() => {') + 'const FLY = '.length, js.indexOf('function flyOne('));
  const FLY = new Function(`return ${src.trim().replace(/;\s*$/, '')}`)();
  // время и кривая — из правила анимации
  const rule = css.match(/\.op-one\.tear \.op-card \{ animation: opCardOne ([\d.]+)s cubic-bezier\(([^)]+)\) both ([\d.]+)s; \}/);
  assert.ok(rule, 'правило анимации вылета в fx.css');
  const dur = Number(rule[1]) * 1000, delay = Number(rule[3]) * 1000, E = bez(...rule[2].split(',').map(Number));
  assert.equal(FLY.dur, dur);
  assert.equal(FLY.delay, delay);
  // ключи — из @keyframes
  const k0 = css.match(/0% \{ opacity: 0; transform: translate\(-50%, 0\) scale\(([\d.]+)\) rotateY\(var\(--op-turn, (\d+)deg\)\); \}/);
  const k30 = css.match(/(\d+)% \{ opacity: 1; \}\n  \d+% \{ transform: translate\(-50%, calc\(-50% \+ var\(--y\) - \d+px\)\)/);
  const k70 = css.match(/(\d+)% \{ transform: translate\(-50%, calc\(-50% \+ var\(--y\) - (\d+)px\)\) scale\(([\d.]+)\) rotateY\((-?\d+)deg\); \}/);
  assert.ok(k0 && k30 && k70, 'ключи opCardOne в fx.css');
  assert.match(css, /100% \{ opacity: 1; transform: translate\(-50%, calc\(-50% \+ var\(--y\)\)\) scale\(1\) rotateY\(0\); \}/);
  const tOp = Number(k30[1]) / 100 * dur, tMid = Number(k70[1]) / 100 * dur, lift = Number(k70[2]), s0 = Number(k0[1]), s1 = Number(k70[3]), a1 = Number(k70[4]);
  let n = 0;
  for (const turn of [180, 540]) for (let t = 0; t <= dur; t += 1000 / 240) {
    const p = FLY.pose(t, turn);
    const o = t < tOp ? Math.min(1, Math.max(0, E(t / tOp))) : 1; // прозрачность: к ключу 30% по кривой, выше единицы не бывает
    let y, up, sc, an;
    if (t < tMid) { const e = E(t / tMid); y = e; up = lift * e; sc = s0 + (s1 - s0) * e; an = turn + (a1 - turn) * e; }
    else { const e = E((t - tMid) / (dur - tMid)); y = 1; up = lift * (1 - e); sc = s1 + (1 - s1) * e; an = a1 * (1 - e); }
    for (const [name, got, want] of [['o', p.o, o], ['y', p.y, y], ['lift', p.lift, up], ['s', p.s, sc], ['a', p.a, an]]) {
      assert.ok(Math.abs(got - want) < 1e-6, `${name} на ${t.toFixed(1)} мс, поворот ${turn}: ${got} против ${want}`);
      n += 1;
    }
  }
  assert.ok(n > 2000, 'сверено по всей длине вылета');
  // на последнем кадре — как последний ключ
  const last = FLY.pose(dur, 540);
  assert.deepEqual([last.o, last.y, last.lift, last.s, last.a].map((v) => +v.toFixed(6)), [1, 1, 0, 1, 0]);
  // стили: в этом режиме анимация браузера выключена, слой карты — заранее
  assert.match(css, /\.op-one\.fly-js\.tear \.op-card \{ animation: none; \}/);
  assert.match(css, /\.op-one\.fly-js \.op-card \{ will-change: transform, opacity; \}/);
  // код: класс ставит openPack, вылет стартует на вскрытии, перед показом карты она точно на месте
  assert.match(js, /\$\{one && FLY_JS \? 'fly-js' : ''\}/);
  assert.match(js, /wrap\.classList\.add\('tear'\);\n[^\n]*\n      const fly = one && FLY_JS \? flyOne\(wrap, wrap\.querySelector\('\.op-card'\), turn\) : null;/);
  assert.match(js, /await wait\(one \? 1250 : 1150 \+ n \* 55\);\n      if \(finished\) return;\n      fly\?\.stop\(\);/);
  // запись позы: путь «в центр» — долей от (−50% + --y), как между ключами; конец — последний ключ без лишних функций
  assert.ok(js.includes("card.style.transform = `translate(-50%, calc(${p.y.toFixed(5)} * (-50% + var(--y)) - ${p.lift.toFixed(2)}px)) scale(${p.s.toFixed(4)}) rotateY(${p.a.toFixed(2)}deg)`;"));
  assert.ok(js.includes("card.style.transform = 'translate(-50%, calc(-50% + var(--y)))';"));
  // кадры — по времени кадра страницы, а не по счёту кадров: пропущенный кадр не замедляет вылет
  assert.match(js, /const t = ts - t0 - FLY\.delay;/);
});
