// Живой фон: ночное небо в стиле бота — луна с ореолом, шёлковые ленты света, лепестки сакуры в трёх слоях глубины,
// мерцающие звёзды, редкие падающие звёзды и порывы ветра при смене вкладок.
// Модуль не трогает страницу: рисует в два холста, которые ему дали (обычные или OffscreenCanvas), и сам решает,
// когда рисовать, по флагам из fx.js. fx.js запускает этот же файл отдельным потоком (Worker) и отдаёт ему холсты —
// тогда главный поток ради фона кадров не делает. Каждый такой кадр заставлял браузер заодно пересчитывать все
// анимации интерфейса (замер 08.11, ×4 CPU, простой: арена 138 мс работы в секунду, лавка 214, профиль 238 —
// с остановленным фоном 3–6). Где Worker с холстом не поддерживается, fx.js зовёт createBackdrop здесь же.

export function hexes(list) { return list.map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]); }
export const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

export function drawPetal(ctx, x, y, size, angle, turn, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(turn, 1);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, size);
  ctx.bezierCurveTo(-size * 1.35, size * .1, -size, -size * .95, -size * .22, -size);
  ctx.quadraticCurveTo(0, -size * .65, size * .23, -size);
  ctx.bezierCurveTo(size, -size, size * 1.1, size * .15, 0, size);
  ctx.fill();
  ctx.restore();
}

export function star(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - r * 2.2);
  ctx.quadraticCurveTo(x, y, x + r * 2.2, y);
  ctx.quadraticCurveTo(x, y, x, y + r * 2.2);
  ctx.quadraticCurveTo(x, y, x - r * 2.2, y);
  ctx.quadraticCurveTo(x, y, x, y - r * 2.2);
  ctx.fill();
}

const copy = (tint) => tint.map((c) => c.slice());

// Размытая копия картинки шириной w (фон острова в бою): уменьшить, три прохода прямоугольного размытия
// ≈ гауссово, как CSS blur(5px) на полной картинке. mk(w, h) — холст (обычный или OffscreenCanvas).
export function softBlur(img, iw, ih, w, mk, opts) {
  const h = Math.round((ih / iw) * w) || 640;
  const c = mk(w, h);
  const g = c.getContext('2d', opts);
  g.drawImage(img, 0, 0, w, h);
  const data = g.getImageData(0, 0, w, h);
  blurRGBA(data.data, w, h, 3);
  blurRGBA(data.data, w, h, 3);
  blurRGBA(data.data, w, h, 3);
  g.putImageData(data, 0, 0);
  return c;
}
// прямоугольное размытие радиусом r по строкам и столбцам (на месте), скользящей суммой — быстро
function blurRGBA(px, w, h, r) {
  const tmp = new Float32Array(Math.max(w, h) * 4);
  const pass = (len, count, idx) => {
    for (let line = 0; line < count; line++) {
      let sr = 0, sg = 0, sb = 0;
      const at = (k) => idx(line, Math.min(len - 1, Math.max(0, k)));
      for (let k = -r; k <= r; k++) { const o = at(k); sr += px[o]; sg += px[o + 1]; sb += px[o + 2]; }
      const n = 2 * r + 1;
      for (let k = 0; k < len; k++) {
        tmp[k * 4] = sr / n; tmp[k * 4 + 1] = sg / n; tmp[k * 4 + 2] = sb / n;
        const a = at(k - r), b = at(k + r + 1);
        sr += px[b] - px[a]; sg += px[b + 1] - px[a + 1]; sb += px[b + 2] - px[a + 2];
      }
      for (let k = 0; k < len; k++) { const o = idx(line, k); px[o] = tmp[k * 4]; px[o + 1] = tmp[k * 4 + 1]; px[o + 2] = tmp[k * 4 + 2]; }
    }
  };
  pass(w, h, (y, x) => (y * w + x) * 4);
  pass(h, w, (x, y) => (y * w + x) * 4);
}

// После праздников достаточно поставить false. Обычное небо и его частицы остаются ниже.
const NEW_YEAR = true;

// Все заготовки живут в том же потоке, что и два холста фона. На старых iOS без
// OffscreenCanvas заготовка — копия пустого холста, на страницу она не попадает.
function winterSky(main, tint) {
  const ink = '#160b2a', gold = '#ffda97', snow = '#fff6ff';
  function sprite(w, h, paint) {
    let cv = typeof OffscreenCanvas === 'function' && new OffscreenCanvas(w, h);
    let g = cv && cv.getContext('2d');
    if (!g) {
      cv = main.cloneNode(false);
      cv.width = w; cv.height = h;
      g = cv.getContext('2d');
    }
    paint(g);
    return cv;
  }
  function circle(g, x, y, r, color) {
    g.fillStyle = color;
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  function glow(color) {
    return sprite(64, 64, (g) => {
      const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, rgba(color, 1)); grad.addColorStop(.46, rgba(color, .42)); grad.addColorStop(1, rgba(color, 0));
      g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
    });
  }

  // Шестилучевой кристалл с вырезами и контуром тушью. Один рисунок для подвески,
  // инея и ближнего снега. Координаты в единицах радиуса.
  function crystal(g, x, y, r, tilt, color) {
    g.save(); g.translate(x, y); g.scale(r, r); g.rotate(tilt);
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      g.rotate(Math.PI / 3);
      g.moveTo(0, 0); g.lineTo(0, -1);
      g.moveTo(-.18, -.85); g.lineTo(0, -.67); g.lineTo(.18, -.85);
      g.moveTo(-.22, -.65); g.lineTo(0, -.43); g.lineTo(.22, -.65);
      g.moveTo(0, -.32); g.lineTo(.21, -.36); g.lineTo(.277, -.16);
    }
    g.strokeStyle = ink; g.lineWidth = .12; g.stroke();
    g.strokeStyle = color; g.lineWidth = .062; g.stroke();
    circle(g, 0, 0, .16, ink); star(g, 0, 0, .12, snow);
    g.restore();
  }

  // Луна на закате. Растр сгущается вдоль теневого края, две полоски облаков
  // заходят на диск. Кольца и блики впечатываем в ту же заготовку.
  const moon = sprite(320, 320, (g) => {
    g.translate(160, 160);
    for (const r of [123, 150]) {
      g.strokeStyle = r === 123 ? '#ffdfb78c' : '#ffdace42'; g.lineWidth = 1.5;
      g.beginPath(); g.arc(0, 0, r, 0, 7); g.stroke();
    }
    const grad = g.createLinearGradient(-32, -88, 24, 90);
    grad.addColorStop(0, '#fff1df'); grad.addColorStop(.52, '#ffc6de'); grad.addColorStop(1, '#ce74ba');
    circle(g, 0, 0, 100, ink); circle(g, 0, 0, 97, grad);
    for (let j = -12; j <= 12; j++) for (let i = -12; i <= 12; i++) {
      const x = i * 8 + (j & 1) * 4, y = j * 8;
      if (x * x + y * y < 94 * 94) circle(g, x, y, Math.max(.15, 1.32 + y * .016 + x * .009), '#8b367b88');
    }
    g.strokeStyle = '#fff6d9'; g.lineWidth = 3;
    g.beginPath(); g.arc(0, 0, 95, 2.7, 5.84); g.stroke();
    g.lineCap = 'round';
    for (const [x, y, len, width] of [[-153, 33, 86, 6], [-124, 43, 90, 3], [24, 68, 124, 8], [70, 56, 46, 3]]) {
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y);
      g.strokeStyle = '#6d417c'; g.lineWidth = width + 3; g.stroke();
      g.strokeStyle = '#ffdbcb'; g.lineWidth = width; g.stroke();
    }
    star(g, -107, -61, 9, gold); star(g, 98, -113, 5, snow); star(g, -48, 113, 5, snow);
  });

  // Золотые нити по верхней кромке и ледяная филигрань по краям.
  const chain = sprite(320, 344, (g) => {
    g.scale(2, 2);
    g.strokeStyle = '#ffdfa39c'; g.lineWidth = .75;
    for (const [x, y, r] of [[9, 160, 7], [35, 48, 17], [76, 114, 14], [120, 29, 6]]) {
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, y - r); g.stroke();
      for (let j = 15; j < y - r; j += 26) circle(g, x, j, 1.6, gold);
      star(g, x, y - r - 6, 2.5, gold);
      if (r > 10) crystal(g, x, y, r, 0, '#ffe5aa');
      else star(g, x, y, r * .45, snow);
    }
    g.beginPath(); g.moveTo(0, 72); g.quadraticCurveTo(98, 66, 154, -2); g.stroke();
    for (let i = 0; i < 8; i++) {
      const t = (i + .5) / 8, x = t * (196 - 42 * t), y = 72 - t * (12 + 62 * t);
      circle(g, x, y, 3, ink); circle(g, x, y, 2.2, i === 2 ? '#ff408d' : gold);
    }
  });
  const frost = sprite(260, 450, (g) => {
    g.scale(2, 2);
    g.strokeStyle = '#ffdfa3bd'; g.lineWidth = .8;
    for (const r of [70, 78]) {
      g.beginPath(); g.arc(-9, 98, r, -1.45, 1.7); g.stroke();
    }
    for (let j = 0; j < 32; j++) for (let i = 0; i < 18; i++) {
      const x = i * 6 + (j & 1) * 3, y = 6 * j;
      const r = Math.hypot(x + 9, y - 98);
      if (r > 80 && r < 110) circle(g, x, y, (110 - r) * .047, '#ddaaffb0');
    }
    crystal(g, -9, 98, 62, .29, '#dab5ff');
    star(g, 61, 98, 4, gold); star(g, 32, 32, 2.8, gold);
    crystal(g, 43, 180, 22, -.16, '#cabfff');
    crystal(g, 24, 18, 12, -.34, gold);
    for (let i = 0; i < 13; i++) {
      const x = 10 + Math.sin(i * 1.7) * 7;
      star(g, x, 8 + i * 17, .55 + (i % 4) * .45, gold);
    }
  });
  const ribbon = sprite(192, 56, (g) => {
    const grad = g.createLinearGradient(0, 0, 192, 0);
    grad.addColorStop(0, '#937dff00'); grad.addColorStop(.27, '#b295ff');
    grad.addColorStop(.65, '#ff95e1'); grad.addColorStop(1, '#bf93ff00');
    g.fillStyle = g.strokeStyle = grad;
    g.beginPath(); g.moveTo(0, 44); g.bezierCurveTo(90, 46, 97, 3, 192, 5);
    g.bezierCurveTo(98, 13, 83, 56, 0, 47); g.fill();
    g.beginPath(); g.moveTo(0, 40); g.bezierCurveTo(86, 36, 97, 3, 192, 1); g.stroke();
  });
  const violet = glow([138, 102, 255]), light = glow([255, 185, 101]);
  const spark = sprite(32, 32, (g) => star(g, 16, 16, 7, '#ffe6a5'));
  const flake = sprite(52, 52, (g) => crystal(g, 26, 26, 23, .21, snow));
  const powder = sprite(16, 16, (g) => {
    circle(g, 8, 8, 7, '#3820529c'); circle(g, 8, 8, 5, snow);
  });
  const blur = glow([255, 241, 255]);
  const streak = sprite(128, 64, (g) => {
    const grad = g.createLinearGradient(8, 56, 126, 2);
    grad.addColorStop(0, snow); grad.addColorStop(1, '#ffd6eb00');
    g.fillStyle = grad; g.beginPath(); g.moveTo(8, 54); g.lineTo(126, 2); g.lineTo(8, 58); g.fill();
    star(g, 8, 56, 3.5, snow);
  });

  // Один пул на все размеры окна. Координаты в долях экрана, скорость в px/с.
  // Небольшой разброс внутри рядов оставляет снег по всей высоте даже в статике.
  const flakes = Array.from({ length: 48 }, (_, i) => {
    const k = i % 6, z = k < 3 ? .45 : k < 5 ? .8 : 1.25;
    return {
      x: (i * .618 + Math.random() * .08) % 1, y: (i + Math.random()) / 48,
      z, phase: i * 2.4, speed: z * (16 + Math.random() * 13),
      size: (k < 3 ? 3 : k === 3 ? 6 : k === 4 ? 16 : 13) * (.8 + Math.random() * .5),
      img: k === 4 ? flake : k === 5 ? blur : powder,
    };
  });
  const lights = [[.027, .27], [.195, .135], [.76, .31], [.96, .41], [.07, .55], [.83, .71], [.04, .87], [.96, .92]];
  // Цвета острова: розовое пятно — первый, ореол луны и свет внизу — третий.
  let rose = glow(tint[0]), roseWas = rose, halo = glow(tint[2]), haloWas = halo, mix = 1, last = 0;
  let cometAt = -Infinity, cometX = 0;
  function recolor(target, snap) {
    roseWas = rose; rose = glow(target[0]);
    haloWas = halo; halo = glow(target[2]);
    mix = snap ? 1 : 0;
  }
  function soft(g, B, s, ox, oy) {
    const { w, h } = B;
    const x = w * .79 + ox * .5, y = h * .16 + oy * .5, r = Math.min(w, h) * .44;
    const rx = w * (-.21 + .15 * Math.sin(.18 * s));
    g.globalAlpha = .42 + .12 * B.pulse;
    g.drawImage(violet, w * (-.63 + .12 * Math.cos(.16 * s)), -.32 * h, w * 2.1, h * 1.5);
    // Смена острова — прежние цвета плавно гаснут, новые проявляются.
    if (mix < 1) {
      g.globalAlpha = .29 * (1 - mix);
      g.drawImage(roseWas, rx, h * .22, w * 1.8, h * 1.18);
      g.globalAlpha = .30 * (1 - mix);
      g.drawImage(haloWas, x - r, y - r, 2 * r, 2 * r);
      g.drawImage(haloWas, -r, h * .7 - r, r * 1.5, 2 * r);
    }
    g.globalAlpha = .29 * mix;
    g.drawImage(rose, rx, h * .22, w * 1.8, h * 1.18);
    g.globalAlpha = (.30 + .04 * Math.sin(s * .7)) * mix;
    g.drawImage(halo, x - r, y - r, 2 * r, 2 * r);
    g.drawImage(halo, -r, h * .7 - r, r * 1.5, 2 * r);
    for (let i = 0; i < 3; i++) {
      g.globalAlpha = .09 + i * .036 + B.pulse * .08;
      g.drawImage(ribbon, -.23 * w + Math.cos(s * .21 + i) * w * .14, h * (.21 + i * .23 + .045 * Math.sin(.24 * s + i * 2)) + oy, 1.55 * w, h * (.18 + i * .11));
    }
    for (let i = 0; i < lights.length; i++) {
      const p = lights[i], size = 30 + i % 3 * 13;
      g.globalAlpha = .45 + .17 * Math.sin(s * .8 + i * 7);
      g.drawImage(i === 3 ? rose : light, p[0] * w - size / 2, p[1] * h - size / 2, size, size);
    }
    g.globalAlpha = 1;
  }
  // Подвеска, иней и луна между кадрами остаются на основном холсте: каждый кадр стираем и рисуем
  // заново только клочки под снежинками, огоньками и падающей звездой. Перекрашивать их целиком
  // каждый кадр — треть экрана картинками с прозрачностью, а без Worker это работа главного потока
  // (замер 12.12.2026, ×4 CPU, арена без Worker: прежний фон — 220 мс работы в секунду, так — 272).
  // Края и луна заготовлены сразу в пикселях холста и с прозрачностью: ложатся один в один.
  const slots = flakes.length + lights.length + 1;
  let prev = new Int32Array(4 * slots), next = new Int32Array(4 * slots), nPrev = 0, nNext = 0;
  let edges = [], moonCv = null, moonL = 0, moonT = 0, moonX = 0, moonY = 0, whole = true;
  let W = 1, H = 1, dpr = 1;
  // Новый размер окна: заготовки перерисовываются в те же холсты, а кадр — целиком.
  function fit(B) {
    const { w, h } = B, unit = Math.min(w / 390, h / 650, 1.45), d = 112 * unit;
    dpr = B.dpr; W = main.width; H = main.height;
    const piece = (cv, img, cw, ch, alpha, flip) => {
      const pw = Math.max(1, Math.ceil(cw * dpr)), ph = Math.max(1, Math.ceil(ch * dpr));
      const paint = (g) => {
        g.globalAlpha = alpha;
        if (flip) g.setTransform(-1, 0, 0, 1, pw, 0);
        g.drawImage(img, 0, 0, cw * dpr, ch * dpr);
      };
      if (!cv) return sprite(pw, ph, paint);
      cv.width = pw; cv.height = ph;
      paint(cv.getContext('2d'));
      return cv;
    };
    const [c0, c1, c2] = edges.map((e) => e.cv);
    const top = piece(c0, chain, 160 * unit, 172 * unit, .63);
    const left = piece(c1, frost, 105 * unit, 182 * unit, .36);
    const right = piece(c2, frost, 141 * unit, 244 * unit, .36, true);
    const at = (cv, x, y) => ({ cv, x, y, r: x + cv.width, b: y + cv.height });
    edges = [at(top, 0, 0), at(left, 0, Math.round(h * .5 * dpr)), at(right, W - right.width, Math.round(h * .67 * dpr))];
    moonCv = piece(moonCv, moon, d, d, .55);
    moonL = w * .79 - d / 2; moonT = h * .16 - d / 2;
    whole = true;
  }
  // Клочок холста (в пикселях холста) — снова как без подвижного: стереть и положить края, что в него попали.
  function clean(g, x0, y0, x1, y1) {
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 > W) x1 = W;
    if (y1 > H) y1 = H;
    if (x0 >= x1 || y0 >= y1) return;
    g.clearRect(x0, y0, x1 - x0, y1 - y0);
    for (let k = 0; k < edges.length; k++) {
      const e = edges[k];
      const ax = x0 > e.x ? x0 : e.x, ay = y0 > e.y ? y0 : e.y, bx = x1 < e.r ? x1 : e.r, by = y1 < e.b ? y1 : e.b;
      if (ax < bx && ay < by) g.drawImage(e.cv, ax - e.x, ay - e.y, bx - ax, by - ay, ax, ay, bx - ax, by - ay);
    }
  }
  // Запоминаем, где лёг подвижный рисунок: в пикселях холста, с запасом на сглаживание краёв.
  // false — он целиком за краем экрана, и рисовать его незачем.
  function mark(x, y, ww, hh) {
    const x0 = Math.max(0, Math.floor(x * dpr) - 2), y0 = Math.max(0, Math.floor(y * dpr) - 2);
    const x1 = Math.min(W, Math.ceil((x + ww) * dpr) + 2), y1 = Math.min(H, Math.ceil((y + hh) * dpr) + 2);
    if (x0 >= x1 || y0 >= y1) return false;
    const i = 4 * nNext++;
    next[i] = x0; next[i + 1] = y0; next[i + 2] = x1; next[i + 3] = y1;
    return true;
  }
  function draw(g, B, t, s, ox, oy, live) {
    const { w, h } = B;
    const dt = live && last ? Math.min(.09, Math.max(0, (t - last) / 1000)) : 0;
    last = t;
    const mx = Math.round((moonL + ox * .5) * dpr), my = Math.round((moonT + oy * .5) * dpr);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    let moonAgain = whole;
    if (whole) {
      g.clearRect(0, 0, W, H);
      for (const e of edges) g.drawImage(e.cv, e.x, e.y);
      whole = false;
    } else {
      // Луну кладём заново, только если она сдвинулась за пальцем или её задел стёртый клочок.
      const mr = moonX + moonCv.width, mb = moonY + moonCv.height;
      moonAgain = mx !== moonX || my !== moonY;
      for (let i = 0; i < 4 * nPrev; i += 4) {
        const x0 = prev[i], y0 = prev[i + 1], x1 = prev[i + 2], y1 = prev[i + 3];
        clean(g, x0, y0, x1, y1);
        if (x0 < mr && x1 > moonX && y0 < mb && y1 > moonY) moonAgain = true;
      }
      if (moonAgain) clean(g, moonX, moonY, mr, mb);
    }
    if (moonAgain) { g.drawImage(moonCv, mx, my); moonX = mx; moonY = my; }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    nNext = 0;
    for (let i = 0; i < lights.length; i++) {
      const p = lights[i], size = i % 3 === 0 ? 12 : 7, x = p[0] * w - size / 2, y = p[1] * h - size / 2;
      if (!mark(x, y, size, size)) continue;
      g.globalAlpha = .62 + .3 * Math.sin(s * .8 + i * 7);
      g.drawImage(spark, x, y, size, size);
    }
    if (live && !B.lite) {
      if (t > B.nextComet) {
        B.nextComet = t + 8500 + Math.random() * 6000;
        cometAt = t; cometX = w * (.42 + Math.random() * .48);
      }
      const age = (t - cometAt) / 1100;
      if (age >= 0 && age < 1) {
        const x = cometX - age * 210, y = h * .19 + age * 94;
        if (mark(x, y, 105, 52)) {
          g.globalAlpha = Math.sin(Math.PI * age) * .8;
          g.drawImage(streak, x, y, 105, 52);
        }
      }
    }
    for (let i = 0; i < flakes.length; i++) {
      const p = flakes[i];
      p.y += dt * p.speed / (h + 24);
      p.x += dt * p.z * (18 * B.wind + 7 * Math.sin(.9 * s + p.phase)) / (w + 24);
      if (p.y > 1) p.y--;
      if (p.x < 0) p.x++; else if (p.x > 1) p.x--;
      const a = p.size, x = p.x * (w + 24) - 12 + ox * p.z - a / 2, y = p.y * (h + 24) - 12 + oy * p.z - a / 2;
      if (!mark(x, y, a, a)) continue;
      g.globalAlpha = .46 + .23 * p.z + .13 * Math.sin(s + p.phase);
      g.drawImage(p.img, x, y, a, a);
    }
    g.globalAlpha = 1;
    const done = prev; prev = next; next = done; nPrev = nNext;
  }
  return { soft, draw, fit, recolor, blend: (snap) => { if (mix < 1) mix = snap ? 1 : Math.min(1, mix + .04); } };
}

// soft — мягкий слой (пятна света, ореол луны, ленты, боке) в четверть разрешения: его растягивает на экран видеочип
// при сборке кадра; main — звёзды, луна, кометы и лепестки на прозрачном, поверх. tint — три цвета острова [[r,g,b]…].
// gate — почему фон стоит: hold (сцена закрыла), idle (покой), battle, hidden (приложение свёрнуто).
// live — сколько миллисекунд от сейчас фон живёт в лёгком режиме. onRun(true|false) — фон пошёл / встал (счётчик ?perf=1).
export function createBackdrop({ soft, main, w, h, dpr, lite = false, reduced = false, fps = 30, tint, live = 0, gate = {}, onRun }) {
  const ctx = main.getContext('2d');
  const sctx = soft.getContext('2d');
  if (!ctx || !sctx) return null;
  const winter = NEW_YEAR ? winterSky(main, tint) : null;
  const now = () => performance.now();
  const B = {
    w: 0, h: 0, dpr: 0, petals: [], stars: [], bokeh: [], comets: [],
    tint: copy(tint), target: copy(tint), lite, fps, t0: 0, frame: 0, softReady: false,
    wind: 0.18, windTo: 0.18, nextGust: 0, nextComet: 0, px: 0.5, py: 0.5, mx: 0.5, my: 0.5, pulse: 0,
    gate: { hold: false, idle: false, battle: false, hidden: false, ...gate }, liveUntil: live > 0 ? now() + live : 0,
    raf: 0, timer: 0, running: false,
  };
  // в потоке без requestAnimationFrame — просто таймер
  const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (f) => setTimeout(() => f(now()), 0);
  const caf = typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame : clearTimeout;

  // z — глубина: дальние лепестки мельче, медленнее и бледнее
  function newPetal(anywhere) {
    const z = 0.45 + Math.random() * 0.85;
    return {
      x: Math.random() * B.w * 1.2 - B.w * 0.1,
      y: anywhere ? Math.random() * B.h : -20 - Math.random() * 60,
      z, r: (2.6 + Math.random() * 3.4) * z,
      vy: (0.35 + Math.random() * 0.35) * z,
      ph: Math.random() * Math.PI * 2, spin: (Math.random() - 0.5) * 0.06,
      pale: Math.random() < 0.3,
    };
  }
  function newStar() {
    return { x: Math.random(), y: Math.random() * 0.62, r: 0.5 + Math.random() * 1.3, ph: Math.random() * 7, sp: 0.6 + Math.random() * 1.6, c: Math.random() < 0.5 ? 2 : 0 };
  }
  function newBokeh(anywhere) {
    return { x: Math.random() * B.w, y: anywhere ? Math.random() * B.h : B.h + 40, r: 16 + Math.random() * 36, vy: -(0.06 + Math.random() * 0.14), ph: Math.random() * 7, c: (Math.random() * 3) | 0 };
  }

  // Мягкий слой в четверть разрешения (см. draw). step — через сколько кадров он обновляется:
  // боке за это время должно пролететь столько же, сколько пролетело бы по кадрам.
  function drawSoft(s, ox, oy, live, step) {
    const { w, h } = B;
    const sw = Math.max(1, Math.ceil(w / 4)), sh = Math.max(1, Math.ceil(h / 4));
    if (soft.width !== sw || soft.height !== sh) { soft.width = sw; soft.height = sh; }
    const ctx = sctx;
    ctx.setTransform(sw / w, 0, 0, sh / h, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, w, h);
    if (winter) return winter.soft(ctx, B, s, ox, oy);
    const [c1, c2, c3] = B.tint;

    // дальний свет: два больших пятна дрейфуют
    const radius = Math.max(w, h) * 0.7;
    const washes = [
      [w * (0.25 + Math.sin(s * 0.17) * 0.16), h * (0.22 + Math.cos(s * 0.15) * 0.1), c1, 0.2 + B.pulse * 0.15],
      [w * (0.74 + Math.cos(s * 0.13) * 0.14), h * (0.8 + Math.sin(s * 0.16) * 0.1), c2, 0.17],
    ];
    for (const [x, y, color, a] of washes) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
      g.addColorStop(0, rgba(color, a));
      g.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }

    // ореол луны
    const mxp = w * 0.8 + ox * 0.5, myp = h * 0.13 + oy * 0.5, mr = Math.min(w, h) * 0.075;
    const halo = ctx.createRadialGradient(mxp, myp, mr * 0.6, mxp, myp, mr * 4.2);
    halo.addColorStop(0, rgba(c3, 0.22 + 0.05 * Math.sin(s * 0.7)));
    halo.addColorStop(1, rgba(c3, 0));
    ctx.fillStyle = halo;
    ctx.beginPath(); ctx.arc(mxp, myp, mr * 4.2, 0, 7); ctx.fill();

    // шёлковые ленты света
    ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < (B.lite ? 0 : 3); k++) {
      const base = h * (0.3 + k * 0.22) + oy * (0.4 + k * 0.2);
      const amp = h * (0.05 + k * 0.012);
      const col = B.tint[k];
      const g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, rgba(col, 0));
      g.addColorStop(0.35 + 0.15 * Math.sin(s * 0.2 + k), rgba(col, 0.07 + B.pulse * 0.06));
      g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      const top = [];
      for (let x = -40; x <= w + 40; x += 30) {
        const y = base + Math.sin(x * 0.006 + s * (0.32 + k * 0.07) + k * 2) * amp + Math.sin(x * 0.013 - s * 0.21 + k) * amp * 0.4;
        top.push([x + ox * 0.4, y]);
      }
      ctx.moveTo(top[0][0], top[0][1]);
      for (const [x, y] of top) ctx.lineTo(x, y);
      for (let i = top.length - 1; i >= 0; i--) {
        const [x, y] = top[i];
        ctx.lineTo(x, y + 10 + 16 * (0.5 + 0.5 * Math.sin(x * 0.01 + s * 0.6 + k)));
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';

    // боке поднимается
    for (let i = 0; i < B.bokeh.length; i++) {
      const p = B.bokeh[i];
      if (live) p.y += p.vy * step;
      if (p.y < -60) { B.bokeh[i] = newBokeh(false); continue; }
      const a = 0.05 + 0.03 * Math.sin(s + p.ph);
      const col = B.tint[p.c];
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
      g.addColorStop(0, rgba(col, a));
      g.addColorStop(0.7, rgba(col, a * 0.5));
      g.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(p.x + ox * 0.6, p.y + oy * 0.6, p.r, 0, 7); ctx.fill();
    }
  }

  function draw(t) {
    const { w, h } = B;
    if (B.gate.battle) return;
    // плавный переход цвета при смене острова
    if (winter) winter.blend(reduced || (B.lite && t >= B.liveUntil));
    else for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) B.tint[i][k] += (B.target[i][k] - B.tint[i][k]) * 0.04;
    const s = winter && reduced ? 0 : (t - B.t0) / 1000;
    const live = !reduced;
    if (live) {
      // ветер: редкие порывы, потом снова штиль
      if (t > B.nextGust) { B.windTo = (Math.random() < 0.5 ? -1 : 1) * (0.9 + Math.random() * 0.8); B.nextGust = t + 7000 + Math.random() * 7000; }
      B.windTo += (0.18 - B.windTo) * 0.012;
      B.wind += (B.windTo - B.wind) * 0.05;
      B.mx += (B.px - B.mx) * 0.05; B.my += (B.py - B.my) * 0.05;
      B.pulse *= 0.93;
    }
    const ox = (B.mx - 0.5) * -14, oy = (B.my - 0.5) * -10; // лёгкий параллакс за пальцем

    // Мягкий слой (пятна света, ореол луны, ленты, боке) — сплошь размытые градиенты: рисуем его в четверть
    // разрешения и раз в три кадра (~10 в секунду), а на экран кладём одной растянутой картинкой.
    // Так телефон не заливает каждый кадр весь экран градиентами — на вид то же самое.
    B.frame++;
    const step = B.lite || reduced ? 1 : 3;
    if (!B.softReady || B.frame % step === 0) { drawSoft(s, ox, oy, live, step); B.softReady = true; }
    // новогоднее небо стирает на основном холсте само и только то, что сдвинулось
    if (winter) return winter.draw(ctx, B, t, s, ox, oy, live);
    ctx.clearRect(0, 0, w, h); // мягкий слой — отдельный холст под этим

    const [c1, , c3] = B.tint;
    // звёзды мерцают в верхней части
    for (const st of B.stars) {
      const tw = 0.5 + 0.5 * Math.sin(s * st.sp + st.ph);
      star(ctx, st.x * w + ox * 0.3, st.y * h + oy * 0.3, st.r * (0.7 + tw * 0.5), rgba(B.tint[st.c], 0.18 + 0.4 * tw));
    }

    // луна: диск и тонкое кольцо — чёткие, их рисуем в полном разрешении
    const mxp = w * 0.8 + ox * 0.5, myp = h * 0.13 + oy * 0.5, mr = Math.min(w, h) * 0.075;
    const disc = ctx.createRadialGradient(mxp - mr * 0.3, myp - mr * 0.3, 0, mxp, myp, mr);
    disc.addColorStop(0, 'rgba(252, 240, 255,.3)');
    disc.addColorStop(1, rgba(c1, 0.08));
    ctx.fillStyle = disc;
    ctx.beginPath(); ctx.arc(mxp, myp, mr, 0, 7); ctx.fill();
    ctx.strokeStyle = rgba(c3, 0.08);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(mxp, myp, mr * (1.9 + 0.08 * Math.sin(s * 0.5)), 0, 7); ctx.stroke();

    ctx.globalCompositeOperation = 'lighter';
    // падающие звёзды
    if (live && !B.lite && t > B.nextComet) {
      B.comets.push({ x: w * (0.15 + Math.random() * 0.7), y: h * (0.04 + Math.random() * 0.25), a: Math.PI * (0.72 + Math.random() * 0.12), life: 1 });
      B.nextComet = t + 6000 + Math.random() * 9000;
    }
    for (const c of B.comets) {
      c.life -= 0.035;
      const len = 90 * Math.sin(Math.PI * Math.max(0, c.life));
      const hx = c.x + Math.cos(c.a) * (1 - c.life) * 240, hy = c.y + Math.sin(c.a) * (1 - c.life) * 240;
      const g = ctx.createLinearGradient(hx, hy, hx - Math.cos(c.a) * len, hy - Math.sin(c.a) * len);
      g.addColorStop(0, `rgba(251, 236, 255,${0.75 * c.life})`);
      g.addColorStop(1, 'rgba(240, 180, 255,0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx - Math.cos(c.a) * len, hy - Math.sin(c.a) * len); ctx.stroke();
    }
    B.comets = B.comets.filter((c) => c.life > 0);
    ctx.globalCompositeOperation = 'source-over';

    // лепестки: ближние крупнее, быстрее и ярче, ветер сдувает их вбок
    for (let i = 0; i < B.petals.length; i++) {
      const p = B.petals[i];
      if (live) {
        p.y += p.vy;
        p.x += (B.wind * 1.4 + Math.sin(s * 0.9 + p.ph) * 0.45) * p.z;
        p.ph += p.spin;
      }
      if (p.y > h + 30 || p.x < -60 || p.x > w + 60) { B.petals[i] = newPetal(false); if (B.wind < -0.4) B.petals[i].x = w + 20; else if (B.wind > 0.6) B.petals[i].x = -20; continue; }
      const a = (p.pale ? 0.42 : 0.55) * Math.min(1, p.z);
      drawPetal(ctx, p.x + ox * p.z, p.y + oy * p.z, p.r, p.ph + s * 0.5, 0.5 + 0.45 * Math.sin(s * 1.3 + p.ph), p.pale ? `rgba(251, 232, 255,${a})` : `rgba(240, 164, 255,${a})`);
    }
  }

  // Рисуем, только когда нужен: не под сценой, не в бою, не в свёрнутом приложении, не в покое; в лёгком режиме
  // фон стоит и оживает на ~1,5 с при смене острова или вкладки. Цепочка кадров при этом останавливается целиком.
  const g = B.gate;
  const needed = (t) => !g.hold && !g.idle && !g.battle && !g.hidden && (!B.lite || t < B.liveUntil);
  const running = (on) => { if (B.running !== on) { B.running = on; onRun?.(on); } };
  const nextFrame = () => { B.timer = 0; B.raf = raf(loop); };
  const loop = (t) => {
    if (!needed(t)) {
      B.raf = 0;
      running(false);
      // лёгкий режим: перед остановкой докрашиваем цвет острова до конца, чтобы фон не застыл на полпути
      if (B.lite && !g.hold && !g.battle && !g.hidden) { B.tint = copy(B.target); draw(t); }
      return;
    }
    draw(t);
    // ~30 кадров в секунду хватает фону (в лёгком режиме ~20). Следующий кадр заказываем таймером, а не каждым
    // кадром экрана с пропуском лишних: в главном потоке каждое пробуждение страницы заставляет браузер заодно
    // пересчитать все анимации на ней — на телефоне это вдвое больше работы и нагрева, чем нужно.
    B.raf = -1;
    B.timer = setTimeout(nextFrame, Math.max(8, 1000 / (B.lite ? Math.min(20, B.fps || 30) : B.fps || 30) - 8));
  };
  const start = () => { if (!reduced && !B.raf && needed(now())) { running(true); B.raf = raf(loop); } };
  const stop = () => { if (B.raf > 0) caf(B.raf); clearTimeout(B.timer); B.raf = 0; B.timer = 0; running(false); };

  function resize(nw, nh, ndpr) {
    if (B.dpr === ndpr && B.w === nw && B.h === nh) return;
    B.dpr = ndpr; B.w = nw; B.h = nh;
    main.width = Math.round(nw * ndpr); main.height = Math.round(nh * ndpr);
    ctx.setTransform(ndpr, 0, 0, ndpr, 0, 0);
    B.softReady = false;
    winter?.fit(B);
    if (B.t0 && (reduced || B.lite)) draw(now());
  }

  resize(w, h, dpr);
  if (!winter) {
    const area = (B.w * B.h) / 10000;
    for (let i = 0, n = Math.round(Math.min(26, area * .7)); i < n; i++) B.petals.push(newPetal(true));
    for (let i = 0, n = Math.round(Math.min(34, area)); i < n; i++) B.stars.push(newStar());
    for (let i = 0; i < 7; i++) B.bokeh.push(newBokeh(true));
  }
  B.t0 = now();
  B.nextGust = B.t0 + 5000;
  B.nextComet = B.t0 + 3500;
  if (reduced) draw(B.t0);
  else { start(); if (B.lite) draw(B.t0); }

  const kick = (ms = 1500) => { B.liveUntil = Math.max(B.liveUntil, now() + ms); start(); };
  return {
    resize, kick,
    // флаги остановки; приложение свернули — цепочку кадров рвём сразу, остальное она заметит сама на следующем кадре
    gate: (next) => { Object.assign(g, next); if (g.hidden) stop(); else start(); },
    fps: (n) => { B.fps = n; },
    tint: (target, snap) => {
      if (winter) winter.recolor(target, snap);
      else { B.target = copy(target); if (snap) B.tint = copy(target); }
    },
    pointer: (px, py) => { B.px = px; B.py = py; },
    // порыв ветра в сторону перехода и короткая вспышка света (смена вкладки, награда)
    gust: (dir, glow) => { if (reduced) return; B.windTo = dir * -2.2; B.pulse = Math.max(B.pulse, glow); kick(1500); },
    lite: (on) => { B.lite = !!on; if (B.lite) B.petals.length = Math.min(B.petals.length, 10); },
    drawOnce: () => draw(B.t0),
  };
}

// ---------------------------------------------------------------- вспышки частиц
// Лепестки и звёзды разлетаются из точки (открытие набора, заставка боя, победа, новая звезда). fx.js отдаёт холст
// вспышки потоку фона (burst): частицы на весь экран каждый кадр в главном потоке — это ещё и кадр страницы,
// в котором браузер пересчитывает все анимации на ней. Одна система частиц на холст: новая вспышка на том же
// холсте добавляет свои частицы к идущим (раньше два цикла стирали друг другу кадр, и первая вспышка мигала).
// frame — requestAnimationFrame или его замена. w, h — размер экрана, dpr — плотность пикселей холста.
const bursts = new WeakMap();
export function burstRun(cv, { x, y, color, count = 70, power = 1, gold = false, petals = false, w, h, dpr }, frame) {
  const cols = hexes([color, '#ffffff', gold ? '#ffd27a' : color]);
  const fresh = Array.from({ length: count }, (_, i) => {
    const a = Math.random() * Math.PI * 2;
    const v = (2 + Math.random() * 7) * power;
    return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1.5, r: 1 + Math.random() * 2.6, life: 1, dec: 0.012 + Math.random() * 0.018, c: cols[(Math.random() * 3) | 0], rot: Math.random() * 6, petal: petals && i % 3 !== 0 };
  });
  const run = bursts.get(cv);
  if (run) { run.ps.push(...fresh); return new Promise((res) => run.done.push(res)); }
  const sys = { ps: fresh, done: [] };
  bursts.set(cv, sys);
  cv.width = w * dpr; cv.height = h * dpr;
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return new Promise((res) => {
    sys.done.push(res);
    const step = () => {
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';
      let alive = 0;
      for (const p of sys.ps) {
        if (p.life <= 0) continue;
        alive++;
        p.vx *= 0.965; p.vy = p.vy * 0.965 + 0.09; p.x += p.vx; p.y += p.vy; p.life -= p.dec;
        const opacity = Math.max(0, p.life);
        if (p.petal) drawPetal(ctx, p.x, p.y, p.r * 1.6, p.rot + opacity * 5, .72, rgba(p.c, opacity));
        else star(ctx, p.x, p.y, p.r * (0.6 + p.life), rgba(p.c, opacity));
      }
      // холст убрали со страницы — дальше не рисуем (у холста потока isConnected нет)
      if (alive && cv.isConnected !== false) frame(step);
      else { ctx.clearRect(0, 0, w, h); bursts.delete(cv); for (const done of sys.done) done(); }
    };
    frame(step);
  });
}

// Холсты вспышек, отданные потоку: номер → холст. Холст бывает общий на несколько вспышек (показ карт набора),
// поэтому не забываем его сразу; после вспышки он ужимается до 1×1 (память), лишние старые — забываются.
const burstCanvases = new Map();
const frame16 = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (f) => setTimeout(() => f(performance.now()), 16);

// Работа, которую главный поток отдаёт сюда (fx.offThread, fx.js burst): ответ — результат или null (сделай сам).
const JOBS = {
  burst(key, canvas, o) {
    if (canvas) burstCanvases.set(key, canvas);
    const cv = burstCanvases.get(key);
    if (!cv) return null;
    burstCanvases.delete(key); burstCanvases.set(key, cv); // свежие — в конец
    for (const [k, c] of burstCanvases) { if (burstCanvases.size <= 24) break; if (!bursts.has(c)) burstCanvases.delete(k); }
    return burstRun(cv, o, frame16).then(() => { if (!bursts.has(cv)) { cv.width = 1; cv.height = 1; } return true; });
  },
  // размытый фон острова для боя (battle-fx.js softArt)
  async soft(url, w) {
    const bmp = await createImageBitmap(await (await fetch(url)).blob());
    const c = softBlur(bmp, bmp.width, bmp.height, w, (cw, ch) => new OffscreenCanvas(cw, ch), { willReadFrequently: true });
    bmp.close?.();
    return c.convertToBlob({ type: 'image/jpeg', quality: 0.86 });
  },
};

// Этот же файл — поток фона: fx.js создаёт его через new Worker('/bg-draw.js', { type: 'module' }) и шлёт
// ['init', { soft, main, … }] с переданными холстами, потом [имя метода, …аргументы] или ['job', id, задача, …].
// Отвечает ['ready'] или ['fail'] (холст в потоке не рисует — fx.js вернёт фон в главный поток),
// ['run', true|false] для счётчика ?perf=1 и ['job', id, результат].
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  let bd = null;
  self.onmessage = (e) => {
    const [m, ...a] = e.data;
    if (m === 'job') {
      const [id, name, ...args] = a;
      Promise.resolve().then(() => JOBS[name](...args))
        .then((r) => self.postMessage(['job', id, r ?? null]), () => self.postMessage(['job', id, null]));
      return;
    }
    if (m === 'init') {
      try { bd = createBackdrop({ ...a[0], onRun: (on) => self.postMessage(['run', on]) }); } catch { bd = null; }
      self.postMessage([bd ? 'ready' : 'fail']);
      return;
    }
    bd?.[m]?.(...a);
  };
}
