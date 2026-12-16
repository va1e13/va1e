// Сцены выпадения Mythic Геншина: Raiden Shogun, Tsaritsa, Arlecchino (30.11.2026). Хозяин игры: «можешь для этих генш
// персонажей прописать промтом мне анимации выпадения, используя проф инструменты аниматора в этом деле ориентируясь на
// выпадения других карт» → бриф (раскадровка по времени) → «Да, собери». Бриф — docs/genshin-vypadenie-brif.md: время,
// цвета и движение — оттуда, вышло иначе — правится бриф.
//
// Отдельный модуль со своими стилями (scenes-genshin.css): грузится, только когда такая карта выпала (scenes.js: LAZY,
// prepare) или её сцену смотрят, — у остальных игроков старт игры не тяжелее. Каркас общий, из scenes.js (kit): run,
// sceneRoot, покров, подписи. Правило то же: двигаются только transform и opacity, картинки рисуются в canvas один раз.
//
// Каждая сцена — замах, удар, след. Перед ударом картинка не замирает: замах замедляется, но ползёт до самого удара, карта
// дрожит, погода идёт (30.11.2026, хозяин игры про первую сборку, где всё вставало на четверть секунды: «у первых двух есть
// стоп кадр какой то пофикси это»). Остановка (класс hold) осталась только у Арлекино — её сцену он принял. Ударный кадр — на
// пять кадров экрана поверх всего ложится двухцветная картинка.

import * as fx from '/fx.js';
import { $t } from '/i18n.js';

export default function genshin(kit) {
  const { W, H, rnd, f1, run, sceneRoot, kanjiCol, frontHtml, textHtml, shatter, seeded, blobUrl, oneByOne, roundRect, MOTIF } = kit;
  const TAU = Math.PI * 2;
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
  // ломаная молния от точки к точке: сдвиг поперёк, к концам сходит на нет
  const jag = (a, b, n, amp) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    let d = `M${f1(a[0])} ${f1(a[1])}`;
    for (let i = 1; i <= n; i++) {
      const u = i / n, o = i < n ? rnd(-amp, amp) : 0;
      d += `L${f1(a[0] + (b[0] - a[0]) * u + nx * o)} ${f1(a[1] + (b[1] - a[1]) * u + ny * o)}`;
    }
    return d;
  };
  // плавный замкнутый контур по точкам: через середины отрезков
  const smooth = (pts) => {
    const n = pts.length, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const m0 = mid(pts[n - 1], pts[0]);
    let d = `M${f1(m0[0])} ${f1(m0[1])}`;
    for (let i = 0; i < n; i++) { const m = mid(pts[i], pts[(i + 1) % n]); d += `Q${f1(pts[i][0])} ${f1(pts[i][1])} ${f1(m[0])} ${f1(m[1])}`; }
    return d + 'Z';
  };
  // линии сосредоточения (манга): клинья от края экрана телефона к середине (рамка вокруг карты: −200…400 × −300…600);
  // острие — на доле k0…k1 пути от середины до края экрана, чтобы у узкого экрана бока тоже были в линиях
  const focusLines = (n, k0, k1, seed) => {
    const r = seeded(seed);
    let d = '';
    for (let i = 0; i < n; i++) {
      const a = (i + r() * 0.9) / n * TAU, c = Math.cos(a), s = Math.sin(a), w = 0.006 + r() * 0.02;
      const edge = Math.min(180 / Math.max(0.001, Math.abs(c)), (s < 0 ? 340 : 436) / Math.max(0.001, Math.abs(s))), ri = edge * (k0 + r() * (k1 - k0));
      d += `M${f1(100 + c * ri)} ${f1(150 + s * ri)}L${f1(100 + Math.cos(a - w) * 1100)} ${f1(150 + Math.sin(a - w) * 1100)}L${f1(100 + Math.cos(a + w) * 1100)} ${f1(150 + Math.sin(a + w) * 1100)}Z`;
    }
    return d;
  };
  // клин-линия через точку карты: толстая в середине, острая на концах (удар)
  const wedge = (x, y, dx, dy, half, len = 900) => `M${f1(x - dx * len)} ${f1(y - dy * len)}L${f1(x - dy * half)} ${f1(y + dx * half)}L${f1(x + dx * len)} ${f1(y + dy * len)}L${f1(x + dy * half)} ${f1(y - dx * half)}Z`;
  const STAR4 = 'M0 -10C1 -2.4 2.4 -1 10 0C2.4 1 1 2.4 0 10C-1 2.4 -2.4 1 -10 0C-2.4 -1 -1 -2.4 0 -10Z'; // четырёхлучевая искра
  const stage = 'viewBox="-200 -300 600 900" aria-hidden="true"'; // рамка вокруг карты: карта — 0…200 × 0…300

  // ================================================================ Raiden Shogun — «Один удар»
  // Электро Архонт, её идеал — вечность: всё замирает ради одного удара. Мицудомоэ — герб сёгуната, кольцо меток за
  // картой — «Чакра желаний» из её взрыва стихии: метки загораются, пока копится удар.
  // 0,15 и 0,55 с зарницы за облаками
  // 0,35 с   за картой чертится герб: кольцо, потом три запятые
  // 1,15 с   сверху ровно сходит лаковая панель, в 1,72 с встаёт, как меч в ножны
  // 1,95 с   замах: разряды сходятся в точку над правым верхним углом, метки кольца загораются, герб сжимается и всё
  //          медленнее, но доворачивается до самого удара; с 2,24 с панель дрожит всё сильнее, искра мерцает и растёт
  // 2,70 с   один удар через весь экран, ударный кадр
  // 2,86 с   половины панели расходятся вдоль разреза
  // 3,00 с   раскрытие: половины уходят, под ними карта

  // Запятая (томоэ) в круге радиуса R: голова — круг, хвост загибается вдоль края и сходит на нет
  function tomoePts(R, a0) {
    const rh = R * 0.29, r0 = R * 0.45, rt = R * 0.95, sweep = 2.75, N = 44, c = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N, a = a0 + sweep * u, r = r0 + (rt - r0) * (1 - (1 - u) ** 2.1);
      c.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    const L = [], Rr = [];
    let cap = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N, p = c[Math.max(0, i - 1)], q = c[Math.min(N, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const nx = -(q[1] - p[1]) / l, ny = (q[0] - p[0]) / l, w = rh * (1 - u) ** 1.12;
      L.push([c[i][0] + nx * w, c[i][1] + ny * w]); Rr.push([c[i][0] - nx * w, c[i][1] - ny * w]);
      if (!i) cap = Array.from({ length: 9 }, (_, k) => { const t = Math.PI * (k + 1) / 10, tx = -(q[0] - p[0]) / l, ty = -(q[1] - p[1]) / l; return [c[0][0] + (-nx * Math.cos(t) + tx * Math.sin(t)) * w, c[0][1] + (-ny * Math.cos(t) + ty * Math.sin(t)) * w]; });
    }
    return [...cap, ...L, ...Rr.reverse()];
  }
  const TOMOE = [0, 1, 2].map((k) => smooth(tomoePts(70, -Math.PI / 2 + k * TAU / 3)));
  const TOMOE1 = smooth(tomoePts(10, -Math.PI / 2)); // метка кольца — одна маленькая запятая
  const MARKS = 12;
  const marks = (cls) => Array.from({ length: MARKS }, (_, k) => `<path class="${cls}" style="--k:${k}" transform="rotate(${k * 360 / MARKS}) translate(0 -87)" d="${TOMOE1}"/>`).join('');
  // герб линиями: у каждой линии широкая тусклая подложка — свечение без размытия
  const crest = () => `<svg class="gr-mon" viewBox="-104 -104 208 208" aria-hidden="true">
      <circle class="ln wide" r="97" pathLength="1" style="--o:0s"/><circle class="ln" r="97" pathLength="1" style="--o:0s"/>
      <circle class="ln thin" r="77" pathLength="1" style="--o:.12s"/>
      <g>${marks('mk')}</g>
      ${TOMOE.map((d, k) => `<path class="fill" style="--k:${k}" d="${d}"/><path class="tm wide" style="--k:${k}" d="${d}" pathLength="1"/><path class="tm" style="--k:${k}" d="${d}" pathLength="1"/>`).join('')}
    </svg>`;

  let gr = null, grP = null;
  const raidenArt = () => (grP ||= oneByOne([lacquer, genjiCloud]).then(([panel, cloud]) => (gr = { panel, cloud })));

  // Лаковая панель 460×690: чёрно-фиолетовый лак, золотая пыль, рамка с громовым узором (раймон), золотой герб
  function lacquer() {
    const w = 460, h = 690, [c, g] = canvas(w, h), r = seeded(7021);
    const base = g.createLinearGradient(0, 0, w * 0.5, h);
    base.addColorStop(0, '#23123f'); base.addColorStop(0.42, '#150a2b'); base.addColorStop(1, '#080312');
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) { g.globalAlpha = 0.02 + r() * 0.05; g.fillStyle = r() < 0.5 ? '#b99cff' : '#000'; g.fillRect(0, y, w, 1); } // штрих лака
    g.globalAlpha = 1;
    const lit = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, h * 0.42);
    lit.addColorStop(0, 'rgba(150,90,255,.34)'); lit.addColorStop(0.5, 'rgba(120,60,230,.12)'); lit.addColorStop(1, 'rgba(90,40,200,0)');
    g.fillStyle = lit; g.fillRect(0, 0, w, h);
    // косые блики
    g.save(); g.translate(w * 0.1, 0); g.rotate(0.42);
    for (const [x, ww, a] of [[60, 70, 0.07], [150, 18, 0.1], [300, 120, 0.045]]) { const b = g.createLinearGradient(x, 0, x + ww, 0); b.addColorStop(0, 'rgba(255,255,255,0)'); b.addColorStop(0.5, `rgba(235,220,255,${a})`); b.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = b; g.fillRect(x, -300, ww, h * 2); }
    g.restore();
    const metal = (x0, y0, x1, y1) => { const m = g.createLinearGradient(x0, y0, x1, y1); for (const [o, col] of [[0, '#fff3c8'], [0.2, '#ecc97a'], [0.4, '#b98434'], [0.58, '#ffe9a8'], [0.8, '#d3a04a'], [1, '#9a6f22']]) m.addColorStop(o, col); return m; };
    const gold = metal(0, 0, w, h), gold0 = metal(-w * 0.34, -w * 0.34, w * 0.34, w * 0.34), goldC = metal(0, 0, 96, 96); // gold0 — вокруг середины, goldC — для углов
    // золотая пыль гуще к углам (насидзи)
    for (let i = 0; i < 1500; i++) {
      const x = r() * w, y = r() * h, d = Math.hypot((x - w / 2) / (w / 2), (y - h / 2) / (h / 2));
      if (r() > (d - 0.45) * 0.9) continue;
      g.globalAlpha = 0.25 + r() * 0.6; g.fillStyle = r() < 0.3 ? '#fff0c0' : '#d8ad57'; g.fillRect(x, y, 0.8 + r() * 1.5, 0.8 + r() * 1.5);
    }
    g.globalAlpha = 1;
    // рамка: две золотые линии, между ними раймон
    g.strokeStyle = gold; g.lineJoin = 'miter';
    g.lineWidth = 5; g.strokeRect(11, 11, w - 22, h - 22);
    g.lineWidth = 1.6; g.strokeRect(48, 48, w - 96, h - 96); g.strokeRect(54, 54, w - 108, h - 108);
    const unit = (x, y, s, a) => {
      g.save(); g.translate(x, y); g.rotate(a); g.beginPath();
      const q = s * 0.5;
      g.moveTo(-q, q); g.lineTo(-q, -q); g.lineTo(q * 0.72, -q); g.lineTo(q * 0.72, q * 0.46); g.lineTo(-q * 0.3, q * 0.46); g.lineTo(-q * 0.3, -q * 0.24); g.lineTo(q * 0.2, -q * 0.24);
      g.moveTo(-q, q); g.lineTo(q, q);
      g.stroke(); g.restore();
    };
    g.lineWidth = 2.2; g.globalAlpha = 0.85;
    const s = 21, band = 30, nx = Math.round((w - 96) / (s + 3)), ny = Math.round((h - 96) / (s + 3));
    for (let i = 0; i < nx; i++) { const x = 48 + (i + 0.5) * (w - 96) / nx; unit(x, band, s, 0); unit(x, h - band, s, Math.PI); }
    for (let i = 0; i < ny; i++) { const y = 48 + (i + 0.5) * (h - 96) / ny; unit(band, y, s, -Math.PI / 2); unit(w - band, y, s, Math.PI / 2); }
    g.globalAlpha = 1;
    const vig = g.createRadialGradient(w / 2, h / 2, h * 0.32, w / 2, h / 2, h * 0.66);
    vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,.5)'); g.fillStyle = vig; g.fillRect(0, 0, w, h);
    // угловые накладки
    for (const [x, y, sx, sy] of [[0, 0, 1, 1], [w, 0, -1, 1], [0, h, 1, -1], [w, h, -1, -1]]) {
      g.save(); g.translate(x, y); g.scale(sx, sy);
      g.beginPath(); g.moveTo(5, 5); g.lineTo(92, 5); g.lineTo(92, 13); g.bezierCurveTo(72, 18, 64, 30, 60, 46); g.lineTo(46, 60); g.bezierCurveTo(30, 64, 18, 72, 13, 92); g.lineTo(5, 92); g.closePath();
      g.fillStyle = goldC; g.fill(); g.strokeStyle = '#3a2408'; g.lineWidth = 2; g.stroke();
      g.beginPath(); g.arc(33, 33, 12, 0, 7); g.fillStyle = '#150a2b'; g.fill(); g.strokeStyle = '#fff0c0'; g.lineWidth = 1.2; g.stroke();
      g.translate(33, 33); g.fillStyle = '#f0d186'; g.fill(new Path2D(smooth(tomoePts(9.5, 0)))); g.fill(new Path2D(smooth(tomoePts(9.5, Math.PI))));
      g.restore();
    }
    // молнии сверху и снизу от герба
    for (const sy of [1, -1]) {
      g.save(); g.translate(w / 2, h / 2); g.scale(1, sy);
      for (const [y, ww, lw, a] of [[-232, 96, 5, 0.95], [-250, 66, 3, 0.75], [-264, 38, 2, 0.6]]) {
        g.globalAlpha = a; g.strokeStyle = gold0; g.lineWidth = lw; g.beginPath();
        g.moveTo(-ww, y + 8); g.lineTo(-ww * 0.45, y - 8); g.lineTo(-ww * 0.3, y + 6); g.lineTo(ww * 0.3, y - 6); g.lineTo(ww * 0.45, y + 8); g.lineTo(ww, y - 8); g.stroke();
      }
      g.restore();
    }
    g.globalAlpha = 1;
    // герб
    g.save(); g.translate(w / 2, h / 2);
    const R = w * 0.315;
    g.strokeStyle = gold0; g.lineWidth = 9; g.beginPath(); g.arc(0, 0, R, 0, 7); g.stroke();
    g.lineWidth = 1.6; g.beginPath(); g.arc(0, 0, R + 11, 0, 7); g.stroke(); g.beginPath(); g.arc(0, 0, R - 11, 0, 7); g.stroke();
    for (let k = 0; k < 24; k++) { g.save(); g.rotate(k / 24 * TAU); g.beginPath(); g.moveTo(0, -R - 22); g.lineTo(4, -R - 16); g.lineTo(0, -R - 11); g.lineTo(-4, -R - 16); g.closePath(); g.fillStyle = '#ecc97a'; g.fill(); g.restore(); }
    for (let k = 0; k < 3; k++) {
      const p = new Path2D(smooth(tomoePts(R * 0.84, -Math.PI / 2 + k * TAU / 3)));
      g.save(); g.translate(2.5, 4); g.fillStyle = 'rgba(0,0,0,.6)'; g.fill(p); g.restore();
      g.fillStyle = gold0; g.fill(p); g.strokeStyle = '#fff6d8'; g.lineWidth = 1.6; g.stroke(p);
    }
    g.restore();
    return blobUrl(c, 'image/jpeg', 0.9);
  }

  // Облако с японских ширм (гэндзи-гумо) 820×250: полосы с круглыми концами, тёмный лак, золотой край
  function genjiCloud() {
    const [c, g] = canvas(820, 250);
    const bars = [[70, 18, 470, 46], [0, 60, 640, 50], [150, 106, 640, 48], [60, 150, 430, 46], [250, 192, 330, 40]];
    const all = (grow) => { for (const [x, y, ww, hh] of bars) { roundRect(g, x + 8 - grow, y + 4 - grow, ww - 16 + grow * 2, hh + grow * 2, (hh + grow * 2) / 2); g.fill(); } };
    const gold = g.createLinearGradient(0, 0, 820, 250);
    for (const [o, col] of [[0, '#8a6117'], [0.3, '#f2d68a'], [0.6, '#b98530'], [1, '#e9c672']]) gold.addColorStop(o, col);
    g.fillStyle = gold; all(3);
    const body = g.createLinearGradient(0, 0, 0, 250);
    body.addColorStop(0, '#3a1f6b'); body.addColorStop(1, '#170a30');
    g.fillStyle = body; all(0);
    // внутренние линии полос
    g.strokeStyle = 'rgba(201,162,255,.28)'; g.lineWidth = 2; g.lineCap = 'round';
    for (const [x, y, ww, hh] of bars) { g.beginPath(); g.moveTo(x + hh * 0.7, y + hh * 0.5 + 8); g.lineTo(x + ww * 0.62, y + hh * 0.5 + 8); g.stroke(); g.beginPath(); g.moveTo(x + ww * 0.7, y + hh * 0.5 + 8); g.lineTo(x + ww * 0.78, y + hh * 0.5 + 8); g.stroke(); }
    return blobUrl(c, 'image/png');
  }

  const CUT = [0.5547, -0.832]; // разрез идёт по диагонали карты: из правого верхнего угла в левый нижний
  const onCut = (t, n = 0) => [100 + CUT[0] * t - CUT[1] * n, 150 + CUT[1] * t + CUT[0] * n];
  function raiden({ cardHtml, label = 'Mythic', name = '', sub = '' }) {
    const lite = fx.lite, pics = gr || {};
    const el = sceneRoot('sc-g sc-raiden', label, name);
    el.style.setProperty('--slab', `url(${pics.panel})`);
    el.style.setProperty('--cloud', `url(${pics.cloud})`);
    // разряды сходятся в точку над углом панели — оттуда пойдёт удар
    const T = onCut(202);
    const pull = lite ? '' : Array.from({ length: 14 }, (_, k) => {
      const a = 0.35 * Math.PI + k * 5 % 14 / 14 * 1.55 * Math.PI + rnd(-0.14, 0.14), far = rnd(95, 190);
      const d = jag([T[0] + Math.cos(a) * far, T[1] + Math.sin(a) * far * 1.15], T, 5, 11), t = (1.95 + 0.61 * (k / 13) ** 0.84).toFixed(3); // последние обрывает удар
      return `<path class="w" style="--t0:${t}s" d="${d}" pathLength="1"/><path class="c" style="--t0:${t}s" d="${d}" pathLength="1"/>`;
    }).join('');
    // короткие разряды по кромке разреза
    const arcs = Array.from({ length: lite ? 3 : 6 }, (_, k) => {
      const t = -150 + k * (300 / (lite ? 2 : 5)) + rnd(-16, 16), l = rnd(26, 46);
      const d = jag(onCut(t, rnd(-5, 5)), onCut(t + l, rnd(-5, 5)), 4, 12);
      return `<path class="gr-ap w" style="--k:${k}" d="${d}" pathLength="1"/><path class="gr-ap c" style="--k:${k}" d="${d}" pathLength="1"/>`;
    }).join('');
    const far = [[-150, -290, -110, -60], [330, -300, 300, -90], [40, -300, 70, -170]].map(([x0, y0, x1, y1], k) => `<path class="b${k}" d="${jag([x0, y0], [x1, y1], 7, 17)}"/>`).join('');
    // ударный кадр: огромное мицудомоэ за картой, карта — силуэтом, разрез — клином через весь экран
    const monAt = `<g transform="translate(100 150) rotate(-18)"><circle class="r" r="236"/>${TOMOE.map((d) => `<path class="t" transform="scale(3.05)" d="${d}"/>`).join('')}</g>`;
    const impact = (cls, seed) => `<div class="gr-fr ${cls}"><svg class="g-stage" ${stage}><path class="foc" d="${focusLines(76, 0.7, 0.99, seed)}"/>${monAt}<rect class="cd" x="0" y="0" width="200" height="300" rx="9"/><path class="l1" d="${wedge(100, 150, CUT[0], CUT[1], 15)}"/><path class="l2" d="${wedge(100, 150, CUT[0], CUT[1], 6)}"/></svg></div>`;
    // золотые щепки из разреза на раскрытии
    const chips = Array.from({ length: lite ? 6 : 14 }, (_, k) => {
      const t = rnd(-170, 170), side = k % 2 ? 1 : -1, [x, y] = onCut(t), far = rnd(70, 190), n = [-CUT[1] * side, CUT[0] * side];
      return `<i style="left:${f1(x / 2)}%;top:${f1(y / 3)}%;--tx:${Math.round(n[0] * far + CUT[0] * rnd(-70, 70))}px;--ty:${Math.round(n[1] * far + CUT[1] * rnd(-70, 70) + rnd(10, 60))}px;--r:${Math.round(rnd(-420, 420))}deg;--s:${f1(rnd(0.6, 1.5))};--t:${f1(rnd(0.6, 1))}s" class="gr-ch c${k % 3}"></i>`;
    }).join('');
    const motes = Array.from({ length: lite ? 6 : 12 }, () => `<i class="gr-mt" style="--x:${Math.round(rnd(5, 95))}%;--t:${f1(rnd(6, 10))}s;--d:${f1(rnd(-7, 1))}s;--s:${f1(rnd(0.5, 1.15))};--r:${Math.round(rnd(-160, 160))}deg"></i>`).join('');

    el.innerHTML = `
      <div class="sc-bg gr-bg pre"></div>
      <svg class="g-stage gr-far" ${stage}>${far}</svg>
      <div class="gr-flick"></div>
      <div class="gr-cloud t pre"><i class="gr-cl"></i></div><div class="gr-cloud b pre"><i class="gr-cl"></i></div>
      <div class="sc-stage">
        <div class="gr-glow pre"></div>
        <div class="gr-crest"><div class="gr-wind pre">${crest()}</div></div>
      </div>
      <div class="gr-dim skip"></div>
      ${kanjiCol('Raiden', 'l latin', 0.9)}${kanjiCol('Shogun', 'r latin', 1.2)}
      <div class="sc-stage">
        <div class="sc-shake gr-shake pre"><div class="gr-back pre">
          <div class="sc-card gr-drop pre">
            ${frontHtml(cardHtml)}
            <div class="gr-panel"><i class="sc-whole"></i><i class="gr-half a"></i><i class="gr-half b"></i><i class="gr-sheen pre"></i></div>
            <svg class="gr-arcs skip" viewBox="0 0 ${W} ${H}" aria-hidden="true">${arcs}</svg>
            <div class="gr-chips" aria-hidden="true">${chips}</div>
          </div>
        </div></div>
        <svg class="g-in gr-pull skip" ${stage}>${pull}<g transform="translate(${f1(T[0])} ${f1(T[1])})"><path class="star" d="${STAR4}"/></g></svg>
      </div>
      <div class="gr-cutbox skip" aria-hidden="true"><i class="gr-cut"><b></b><u></u></i></div>
      ${lite ? '' : `<div class="gr-imp skip" aria-hidden="true">${impact('a', 31)}${impact('b', 77)}</div>`}
      <div class="sc-flash"></div>
      <div class="gr-motes" aria-hidden="true">${motes}</div>
      ${textHtml({ label, name, sub, title: $t('Электро Архонт'), quote: $t('Инадзума сияет вечно') })}`;

    return run(el, {
      boomAt: 3000,
      cues: [
        [150, 'rigid', null, ['power', 'bolt:0']],  // зарница
        [550, 'medium'],                            // ещё одна
        [1720, 'heavy', 'landed', 'slam'],          // панель встала
        [1950, 'light', null, ['power', 'slash:0']], // меч выходит из ножен
        [2150, 'light'],
        [2350, 'light'],
        [2520, 'light'],
        [2620, 'light'],
        [2700, 'rigid', 'crack', ['power', 'slash:3']], // удар
        [2760, 'heavy', null, ['power', 'bolt:3']],
        [2860, 'medium'],                           // половины разошлись
      ],
    });
  }

  // ================================================================ Tsaritsa — «Сердце подо льдом»
  // Крио Архонт Снежной: лёд, под которым осталось тепло. Ни одного удара: всё собирается, бьётся сердце — и осыпается.
  // 0 с      с углов экрана наползает иней, 0,3 с — полярное сияние, 0,45 с — снег
  // 0,55 с   за картой чертится знак Крио
  // 1,25 с   лёд собирается: осколки слетаются на место карты — раскол наоборот; 1,85 с — плита целая
  // 2,0 с    вокруг по одному загораются семь огней стихий и стягиваются в плиту
  // 2,62 и 2,92 с подо льдом дважды бьётся тёплая точка; после второго удара тепло уже не спадает
  // 2,98 с   от неё ползут трещины, всё быстрее, плита дрожит; снег и сияние идут
  // 3,3 с    раскрытие: плита осыпается

  // знак Крио: шесть лучей, у каждого две пары веточек и ромб на конце
  const ARM = 'M0 -9V-80M0 -34L-13 -48M0 -34L13 -48M0 -54L-12 -67M0 -54L12 -67';
  const TIP = 'M0 -80L4.6 -87L0 -95L-4.6 -87Z';
  const flake = (f) => [0, 1, 2, 3, 4, 5].map((k) => `<g transform="rotate(${k * 60})">${f(k)}</g>`).join('');
  const hex = (r) => `M${Array.from({ length: 6 }, (_, k) => { const a = k / 6 * TAU - Math.PI / 2; return `${f1(Math.cos(a) * r)} ${f1(Math.sin(a) * r)}`; }).join('L')}Z`;
  // семь стихий по порядку странствия: анемо, гео, электро, дендро, гидро, пиро, последняя — её крио
  const SWIRL = '<path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" d="M4 15C8 18 13 17 14.5 13.5C15.6 10.6 13 8.4 10.8 9.6C9.2 10.5 9.4 12.6 11 13M9 5.5C14 3.6 20 6.4 20 12"/>';
  const GEO = '<path d="M12 2.5L19.5 10L12 21.5L4.5 10Z"/><path fill="#000" fill-opacity=".28" d="M12 2.5L19.5 10L12 12.4Z"/>';
  const FLAME = '<path d="M12.6 2C13.4 6.4 18.6 8.6 18.6 14.4A6.6 6.6 0 0 1 5.4 14.6C5.4 11.4 7.2 9.8 8.2 7.4C9.4 8.4 9.9 9.4 10 10.8C11.8 8.6 12.9 5.6 12.6 2Z"/>';
  const ELEMENTS = [['#7fe8c9', SWIRL], ['#f2c14e', GEO], ['#b98cff', MOTIF.bolt], ['#9be36b', MOTIF.leaf], ['#5fb8ff', MOTIF.drop], ['#ff6b5a', FLAME], ['#e8fbff', MOTIF.snow]];

  let gt = null, gtP = null;
  const tsaritsaArt = () => (gtP ||= oneByOne([icePlate, frost, () => aurora(11, '127,240,207', '110,190,255', '185,162,255'), () => aurora(37, '150,230,255', '160,150,255', '225,170,255')])
    .then(([plate, frostPic, a1, a2]) => (gt = { plate, frost: frostPic, a1, a2 })));

  // Ледяная плита 460×690: грани разной светлоты, трещины и пузыри внутри, иней по краю, вмороженный знак Крио
  function icePlate() {
    const w = 460, h = 690, [c, g] = canvas(w, h), r = seeded(9051);
    const base = g.createLinearGradient(0, 0, w, h);
    base.addColorStop(0, '#e9f8ff'); base.addColorStop(0.4, '#a5d5f2'); base.addColorStop(0.75, '#6aa6d6'); base.addColorStop(1, '#3d76a8');
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    // грани: сетка со сдвигом, каждый треугольник — своя светлота по «наклону»
    const nx = 6, ny = 9, pts = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) pts.push([i * w / nx + (i && i < nx ? (r() - 0.5) * 62 : 0), j * h / ny + (j && j < ny ? (r() - 0.5) * 62 : 0)]);
    const P = (i, j) => pts[j * (nx + 1) + i];
    const tri = (a, b, d) => {
      const tilt = r(); g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.lineTo(...d); g.closePath();
      g.fillStyle = tilt > 0.62 ? `rgba(255,255,255,${0.1 + (tilt - 0.62) * 0.8})` : tilt < 0.4 ? `rgba(22,70,124,${0.07 + (0.4 - tilt) * 0.5})` : 'rgba(255,255,255,.03)';
      g.fill(); g.strokeStyle = `rgba(255,255,255,${0.1 + r() * 0.35})`; g.lineWidth = 0.7 + r() * 0.8; g.stroke();
    };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = P(i, j), b = P(i + 1, j), d = P(i, j + 1), e = P(i + 1, j + 1); if (r() < 0.5) { tri(a, b, d); tri(b, e, d); } else { tri(a, b, e); tri(a, e, d); } }
    // глубина: тёмная середина, свет сверху
    const deep = g.createRadialGradient(w / 2, h * 0.52, 20, w / 2, h * 0.52, h * 0.46);
    deep.addColorStop(0, 'rgba(14,56,104,.42)'); deep.addColorStop(1, 'rgba(14,56,104,0)'); g.fillStyle = deep; g.fillRect(0, 0, w, h);
    // трещинки внутри льда
    g.lineCap = 'round';
    for (let i = 0; i < 12; i++) {
      let x = r() * w, y = r() * h, a = r() * TAU;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 7; k++) { a += (r() - 0.5) * 0.9; x += Math.cos(a) * 18; y += Math.sin(a) * 18; g.lineTo(x, y); }
      g.strokeStyle = `rgba(255,255,255,${0.18 + r() * 0.3})`; g.lineWidth = 0.8 + r() * 1.1; g.stroke();
    }
    // пузырьки
    for (let i = 0; i < 90; i++) { const x = w * (0.15 + r() * 0.7), y = h * (0.3 + r() * 0.65), rr = 0.8 + r() * 3; g.beginPath(); g.arc(x, y, rr, 0, 7); g.strokeStyle = `rgba(255,255,255,${0.25 + r() * 0.4})`; g.lineWidth = 0.8; g.stroke(); }
    // вмороженный знак: тень вглубь, белая линия
    g.save(); g.translate(w / 2, h / 2); g.scale(1.62, 1.62); g.lineJoin = 'round';
    const draw = (dx, dy, style, lw) => {
      g.save(); g.translate(dx, dy); g.strokeStyle = style; g.fillStyle = style; g.lineWidth = lw;
      for (let k = 0; k < 6; k++) { g.save(); g.rotate(k * Math.PI / 3); g.stroke(new Path2D(ARM)); g.fill(new Path2D(TIP)); g.restore(); }
      g.stroke(new Path2D(hex(9))); g.lineWidth = lw * 0.6; g.stroke(new Path2D(hex(22)));
      g.restore();
    };
    draw(1.6, 3, 'rgba(10,46,92,.55)', 5); draw(0, 0, 'rgba(255,255,255,.28)', 8); draw(0, 0, '#ffffff', 2.8);
    g.restore();
    // иней от краёв
    for (let i = 0; i < 2600; i++) {
      const e = r() < 0.5, d = (r() ** 2.2) * 74, x = e ? (r() < 0.5 ? d : w - d) : r() * w, y = e ? r() * h : (r() < 0.5 ? d : h - d);
      g.globalAlpha = (1 - d / 74) * (0.25 + r() * 0.5); g.fillStyle = '#fff'; g.fillRect(x, y, 1 + r() * 1.6, 1 + r() * 1.6);
    }
    g.globalAlpha = 1;
    // скол по краю: свет слева сверху, тень справа снизу
    g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 5; g.beginPath(); g.moveTo(3, h - 3); g.lineTo(3, 3); g.lineTo(w - 3, 3); g.stroke();
    g.strokeStyle = 'rgba(16,62,112,.65)'; g.beginPath(); g.moveTo(w - 3, 3); g.lineTo(w - 3, h - 3); g.lineTo(3, h - 3); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1.5; g.strokeRect(14, 14, w - 28, h - 28);
    return blobUrl(c, 'image/jpeg', 0.9);
  }

  // Иней в углу 400×400: перья льда веером из левого верхнего угла
  function frost() {
    const S = 400, [c, g] = canvas(S, S), r = seeded(612);
    g.lineCap = 'round';
    // перо: стебель с изгибом, веточки парами, на них редкие иголки; к краю картинки всё тает
    const fern = (x, y, a, len, w, level, bend) => {
      const step = [15, 9, 6][level], n = Math.max(2, Math.round(len / step));
      for (let i = 1; i <= n; i++) {
        const x2 = x + Math.cos(a) * step, y2 = y + Math.sin(a) * step, u = i / n;
        const fade = Math.max(0, 1 - (Math.hypot(x2, y2) / (S * 0.96)) ** 2);
        g.strokeStyle = `rgba(236,248,255,${([0.95, 0.7, 0.42][level] * fade).toFixed(3)})`; g.lineWidth = Math.max(0.7, w * (1 - u * 0.75));
        g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
        x = x2; y = y2; a += bend + (r() - 0.5) * 0.05;
        if (level === 0 && i > 1) for (const s of [-1, 1]) fern(x, y, a + s * (0.86 + r() * 0.16), 74 * Math.sin(Math.PI * (0.18 + u * 0.8)) * (0.6 + r() * 0.5), w * 0.55, 1, s * 0.035);
        if (level === 1 && i > 1 && r() < 0.62) for (const s of [-1, 1]) fern(x, y, a + s * (0.9 + r() * 0.2), 12 * (1 - u * 0.6), w * 0.6, 2, 0);
      }
    };
    for (const [ang, len, bend] of [[0.2, 250, 0.022], [0.79, 300, -0.008], [1.37, 260, -0.022]]) fern(Math.cos(ang) * 4, Math.sin(ang) * 4, ang, len, 3.2, 0, bend);
    for (let i = 0; i < 26; i++) {
      const a = 0.1 + r() * 1.37, q = 60 + r() * 290, x = Math.cos(a) * q, y = Math.sin(a) * q, rr = 2 + r() * 4.5;
      g.strokeStyle = `rgba(240,250,255,${(0.75 * (1 - (q / S) ** 2)).toFixed(3)})`; g.lineWidth = 0.9; g.beginPath();
      for (let k = 0; k < 3; k++) { const t = k * Math.PI / 3 + q; g.moveTo(x - Math.cos(t) * rr, y - Math.sin(t) * rr); g.lineTo(x + Math.cos(t) * rr, y + Math.sin(t) * rr); }
      g.stroke();
    }
    const veil = g.createRadialGradient(0, 0, 0, 0, 0, S * 0.8);
    veil.addColorStop(0, 'rgba(206,236,255,.34)'); veil.addColorStop(0.5, 'rgba(180,222,255,.1)'); veil.addColorStop(1, 'rgba(180,222,255,0)');
    g.globalCompositeOperation = 'destination-over'; g.fillStyle = veil; g.fillRect(0, 0, S, S);
    return blobUrl(c, 'image/png');
  }

  // Занавес полярного сияния 360×560: лучи разной высоты над волнистой кромкой; цвета — «r,g,b» снизу вверх
  function aurora(seed, low, mid, high) {
    const w = 360, h = 560, [c, g] = canvas(w, h), r = seeded(seed), q = Array.from({ length: 6 }, () => r() * TAU);
    let grit = 0.7;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const base = h * (0.8 + 0.085 * Math.sin(u * 6.5 + q[0]) + 0.04 * Math.sin(u * 15 + q[1]));
      const len = h * (0.46 + 0.16 * Math.sin(u * 5 + q[2]) + 0.1 * Math.sin(u * 19 + q[3]));
      grit += (r() - 0.5) * 0.35; grit = Math.min(1, Math.max(0.35, grit));
      const ray = (0.45 + 0.55 * (0.5 + 0.5 * Math.sin(u * 46 + q[4] + Math.sin(u * 8 + q[5]) * 2.4))) * grit * Math.sin(Math.PI * u) ** 0.7;
      const gr = g.createLinearGradient(0, base + h * 0.05, 0, base - len);
      const A = (k) => Math.min(1, k * ray).toFixed(3);
      gr.addColorStop(0, `rgba(${low},0)`); gr.addColorStop(0.045, `rgba(${low},${A(0.45)})`); gr.addColorStop(0.11, `rgba(${low},${A(1.2)})`); gr.addColorStop(0.26, `rgba(${low},${A(0.85)})`);
      gr.addColorStop(0.52, `rgba(${mid},${A(0.52)})`); gr.addColorStop(0.78, `rgba(${high},${A(0.3)})`); gr.addColorStop(1, `rgba(${high},0)`);
      g.fillStyle = gr; g.fillRect(x, base - len, 1.4, len + h * 0.05);
    }
    return blobUrl(c, 'image/png');
  }

  // пик: тёмная и освещённая грань по ломаному ребру, снежная шапка зигзагом
  const peaksSvg = () => {
    const r = seeded(77);
    const peak = (cx, y, hw, far) => {
      const h = 170 - y, P = (u, v) => `${f1(cx + hw * u)} ${f1(y + h * v)}`, j = () => (r() - 0.5) * 0.09;
      const edge = [[-0.05 + j(), 0.2], [0.09 + j(), 0.42], [-0.02 + j(), 0.64], [0.2, 1]];
      const cap = [[-0.3, 0.3], [-0.2 + j(), 0.23], [-0.13 + j(), 0.36], [-0.03 + j(), 0.25], [0.07 + j(), 0.4], [0.15 + j(), 0.27], [0.27, 0.27]];
      return `<path class="b${far}" d="M${P(0, 0)}L${P(1, 1)}L${P(-1, 1)}Z"/><path class="l${far}" d="M${P(0, 0)}L${edge.map(([u, v]) => P(u, v)).join('L')}L${P(-1, 1)}Z"/><path class="s${far}" d="M${P(0, 0)}L${cap.map(([u, v]) => P(u, v)).join('L')}Z"/><path class="w${far}" d="M${P(0, 0)}L${P(-0.05, 0.2)}L${P(-0.03, 0.25)}L${P(-0.13, 0.36)}L${P(-0.2, 0.23)}L${P(-0.3, 0.3)}Z"/>`;
    };
    return `<svg class="gt-peaks" viewBox="0 0 400 160" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${[[30, 40, 92], [370, 26, 104], [112, 92, 70], [292, 88, 76], [200, 132, 90]].map(([x, y, w]) => peak(x, y, w, 0)).join('')}${[[-6, 84, 84], [76, 118, 66], [160, 146, 60], [246, 146, 60], [330, 110, 74], [408, 88, 70]].map(([x, y, w]) => peak(x, y, w, 1)).join('')}</svg>`;
  };

  function tsaritsa({ cardHtml, label = 'Mythic', name = '', sub = '' }) {
    const lite = fx.lite, pics = gt || {};
    const shards = shatter(lite ? 5 : 6, [100, 150]);
    const el = sceneRoot('sc-g sc-tsaritsa', label, name);
    for (const [k, v] of [['--slab', pics.plate], ['--frost', pics.frost], ['--a1', pics.a1], ['--a2', pics.a2]]) el.style.setProperty(k, `url(${v})`);
    // плита: каждый осколок прилетает оттуда, куда отлетел бы при расколе; на раскрытии осыпается вниз — нижние первыми
    const pieces = shards.list.map((s, k) => {
      const dx = s.x - 100, dy = s.y - 150, d = Math.hypot(dx, dy) || 1, far = rnd(230, 380);
      return `<i class="sc-shard gt-sh pre" style="${s.style};--k:${k};--fx:${Math.round(dx / d * far)}px;--fy:${Math.round(dy / d * far)}px;--fr:${Math.round(rnd(-130, 130))}deg;`
        + `--cx:${Math.round(dx * 0.34 + rnd(-18, 18))}px;--cy2:${Math.round(rnd(150, 290))}px;--cr:${Math.round(rnd(-16, 16))}deg;--cd:${((1 - s.y / H) * 0.15 + rnd(0, 0.04)).toFixed(2)}s"></i>`;
    }).join('');
    const N = ELEMENTS.length;
    const lights = ELEMENTS.map(([col, g], k) => `<b class="gt-l" style="--k:${k};--a:${f1(-90 + (k + 1) * 360 / N)}deg;--c:${col}"><i class="pre"><u><svg viewBox="0 0 24 24" fill="currentColor">${g}</svg></u></i></b>`).join('');
    const dots = ELEMENTS.map(([col], k) => `<circle cx="0" cy="-99" r="2.8" fill="${col}" transform="rotate(${f1((k + 1) * 360 / N)})"/>`).join('');
    const snow = Array.from({ length: lite ? 6 : 11 }, () => `<i class="gt-sn" style="--x:${Math.round(rnd(-4, 100))}%;--t:${f1(rnd(7, 12))}s;--d:${f1(-rnd(0, 12))}s;--s:${f1(rnd(0.45, 1))};--w:${Math.round(rnd(-34, 34))}px"></i>`).join('');
    const near = lite ? '' : [[12, 5.4, -1.2, 1.25], [70, 6.4, -4.6, 1], [44, 7.2, -2.4, 0.8]].map(([x, t, d, s]) => `<i class="gt-nf" style="--x:${x}%;--t:${t}s;--d:${d}s;--s:${s}"><svg viewBox="-104 -104 208 208">${flake(() => `<path d="${ARM}"/>`)}</svg></i>`).join('');
    const puffs = lite ? '' : [[30, 70, 1], [72, 84, 1.25], [50, 52, 0.9], [18, 40, 0.8]].map(([x, y, s], k) => `<b class="gt-pf" style="--x:${x}%;--y:${y}%;--s:${s};--k:${k}"></b>`).join('');
    const dust = Array.from({ length: lite ? 8 : 14 }, (_, k) => { const a = rnd(0, TAU); return `<i class="gt-du" style="--k:${k};--x:${f1(50 + Math.cos(a) * rnd(6, 46))}%;--y:${f1(50 + Math.sin(a) * rnd(6, 46))}%;--tx:${Math.round(rnd(-90, 90))}px;--ty:${Math.round(rnd(-30, 160))}px;--s:${f1(rnd(0.6, 1.5))};--t:${f1(rnd(0.8, 1.5))}s"></i>`; }).join('');
    const glint = lite ? '' : Array.from({ length: 6 }, () => `<i class="gt-gl" style="--x:${f1(rnd(8, 92))}%;--y:${f1(rnd(12, 78))}%;--t:${f1(rnd(2.6, 4.6))}s;--d:${f1(rnd(0, 3))}s;--s:${f1(rnd(0.6, 1.2))}"></i>`).join('');
    const stars = (() => { const r = seeded(88); return Array.from({ length: 46 }, () => `<circle cx="${f1(r() * 100)}" cy="${f1(r() * 78)}" r="${f1(0.08 + r() * 0.2) || 0.1}" opacity="${f1(0.25 + r() * 0.6)}"/>`).join(''); })();

    el.innerHTML = `
      <div class="sc-bg gt-bg pre"></div>
      <svg class="gt-stars" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${stars}</svg>
      <div class="gt-aur n0 pre"><i class="gt-ai"></i></div><div class="gt-aur n1 pre"><i class="gt-ai"></i></div>${lite ? '' : '<div class="gt-aur n2 pre"><i class="gt-ai"></i></div>'}
      ${peaksSvg()}
      <div class="gt-snow" aria-hidden="true">${snow}</div>
      <div class="sc-stage">
        <div class="gt-glow pre"></div>
        <div class="gt-sign" aria-hidden="true"><div class="gt-spin">
          <svg class="gt-sg glow" viewBox="-104 -104 208 208">${flake(() => `<path class="wide" d="${ARM}"/><path class="tip" d="${TIP}"/>`)}<path class="hx" d="${hex(9)}"/><path class="hx" d="${hex(24)}"/></svg>
          <svg class="gt-sg" viewBox="-104 -104 208 208"><circle class="rg" r="101" pathLength="1"/><circle class="rg thin" r="97"/>${flake((k) => `<path class="ln" style="--k:${k}" d="${ARM}" pathLength="1"/>`)}</svg>
          <svg class="gt-sg dots" viewBox="-104 -104 208 208">${dots}</svg>
        </div></div>
        <i class="gt-wave"></i>
      </div>
      <div class="gt-dim skip"></div>
      ${kanjiCol('Tsaritsa', 'l latin', 0.9)}${kanjiCol('Snezhnaya', 'r latin', 1.2)}
      <div class="sc-stage">
        <i class="gt-halo skip"></i>
        <div class="sc-shake gt-shake pre">
          <div class="sc-card">
            ${frontHtml(cardHtml)}
            <div class="gt-plate">
              <i class="sc-whole"></i>${pieces}
              <i class="gt-warm skip"></i><i class="gt-heart skip"></i>
              <svg class="gt-cracks" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${shards.cracks}</svg>
            </div>
            <div class="gt-dust" aria-hidden="true">${puffs}${dust}</div>
          </div>
        </div>
        <div class="gt-lights skip" aria-hidden="true">${lights}</div>
      </div>
      <div class="gt-frost tl pre"></div><div class="gt-frost tr pre"></div><div class="gt-frost bl pre"></div><div class="gt-frost br pre"></div>
      <div class="gt-near" aria-hidden="true">${near}</div>
      <div class="sc-flash"></div>
      <div class="gt-glint" aria-hidden="true">${glint}</div>
      ${textHtml({ label, name, sub, title: $t('Крио Архонт'), quote: $t('Эта война — ради мира') })}`;

    return run(el, {
      boomAt: 3300,
      cues: [
        [100, 'soft', null, ['power', 'frost:0']],  // иней
        [1250, 'light'],                            // лёд собирается
        [1850, 'heavy', 'landed', ['power', 'frost:1']], // плита целая
        [2000, 'light'],                            // семь огней
        [2160, 'light'],
        [2320, 'light'],
        [2600, 'medium', null, ['power', 'frost:2']], // огни сошлись
        [2620, 'soft', null, 'beat'],               // сердце
        [2920, 'soft', null, 'beat'],
        [2980, 'light', 'crack'],                   // по льду поползли трещины
        [3080, 'light'],
        [3160, 'rigid', null, 'crack'],             // треснуло насквозь
      ],
    });
  }

  // ================================================================ Arlecchino — «Багровая луна»
  // Четвёртая из Предвестников, «Слуга» (The Knave — ещё и валет), «Отец» Дома очага. Коса, пиро, восход багровой луны.
  // 0 с      угли; 0,25 с — из-за нижнего края встаёт багровая луна, в 0,9 с по ней расходятся чёрные прожилки
  // 1,15 с   сбоку влетает, вращаясь, карта-валет в ромбах арлекина; 1,7 с — встала
  // 1,95 с   на ней открывается глаз с крестом-зрачком; крест горит красным с глубоким свечением
  // 2,25 и 2,45 с два взмаха косы — «×» через всю карту, ударный кадр
  // 2,48 с   остановка: треть секунды всё стоит («Неловкая пауза» — навык её роли), угли замерли
  // 2,53 с   в остановке — её метка: неоновый «×» по разрезам, луна гаснет, горит один её ободок
  // 2,80 с   ромбы сгорают волной от центра, метка улетает в камеру
  // 3,05 с   раскрытие: пепел вниз, угли вверх
  // 04.12.2026, хозяин игры, глядя на запись сцены и конец её взрыва стихии в игре: «можно ли у нее сделать глаз поярче,
  // типа на этот крестик накинуть дип глоу и более красным … с луной … тож было бы прикольно, в видео в конце метка такая —
  // ее тоже добавь, сделай такой стиль» — красный неон: тонкая светлая сердцевина, красная линия, широкое мягкое свечение.
  // Свечение размытой тенью — в canvas один раз (pupilBitmap, markBitmap), поверх — чёткие линии SVG.

  let ga = null, gaP = null;
  const arlecchinoArt = () => (gaP ||= oneByOne([moonBitmap, markBitmap, pupilBitmap]).then(([moon, mark, pupil]) => (ga = { moon, mark, pupil })));

  // Метка: контур толстого «×» с остриями и четыре клинка вдоль его рукавов, в середине — глаз карты. Оси — диагонали карты
  // (по ним прошли разрезы косы), единицы — карты W×H (середина — W/2, H/2); рамка метки MK_BOX — карта с полями по 40%.
  const MK_BOX = [-80, -120, 360, 540];
  const MK = (() => {
    const l = Math.hypot(W, H), D = [[W / l, -H / l], [W / l, H / l]], N = D.map(([x, y]) => [-y, x]); // вверх-вправо, вниз-вправо
    const P = (a, k, n, m) => [W / 2 + a[0] * k + n[0] * m, H / 2 + a[1] * k + n[1] * m];
    const arms = [[D[0], N[0]], [[-D[0][0], -D[0][1]], N[0]], [D[1], N[1]], [[-D[1][0], -D[1][1]], N[1]]];
    const R = 196, T = 50, w = 21, pts = [];
    for (const [a, n] of arms) pts.push(P(a, R, n, w), P(a, R + T, n, 0), P(a, R, n, -w));
    // внутренние углы — там, где сходятся края рукавов (n1·x = ±w, n2·x = ±w)
    const [[a1, b1], [a2, b2]] = N, det = a1 * b2 - a2 * b1;
    for (const s1 of [-w, w]) for (const s2 of [-w, w]) pts.push([W / 2 + (s1 * b2 - s2 * b1) / det, H / 2 + (a1 * s2 - a2 * s1) / det]);
    const ang = ([x, y]) => Math.atan2(y - H / 2, x - W / 2);
    // клинки — от круга глаза наружу; «/» длиннее, как у креста в её зрачке
    const blades = arms.map(([a, n], i) => { const L = i < 2 ? 170 : 138; return [P(a, 70, n, 0), P(a, 88, n, 8), P(a, L, n, 0), P(a, 88, n, -8)]; });
    return [pts.sort((p, q) => ang(p) - ang(q)), ...blades];
  })();
  const mkPath = (poly) => 'M' + poly.map(([x, y]) => `${f1(x)} ${f1(y)}`).join('L') + 'Z';
  // крест-зрачок — по тем же диагоналям, что и метка (единицы глаза: viewBox −60…60, середина зрачка — 0, −1)
  const PX = (() => { const l = Math.hypot(W, H), x = W / l * 17, y = H / l * 17; return [[-x, -1 + y, x, -1 - y], [-x, -1 - y, x, -1 + y]]; })();

  // свечение метки: три обводки с размытой тенью — от широкой бледной к узкой яркой
  function markBitmap() {
    const [x0, y0, w, h] = MK_BOX, k = 1.5, [c, g] = canvas(w * k, h * k);
    g.scale(k, k); g.translate(-x0, -y0);
    g.lineJoin = 'round'; g.shadowColor = '#ff1030';
    for (const [lw, blur, col] of [[11, 34, 'rgba(255, 24, 50, .5)'], [6, 16, 'rgba(255, 34, 58, .78)'], [3, 6, '#ff3c50']]) {
      g.shadowBlur = blur * k; g.lineWidth = lw; g.strokeStyle = col;
      g.beginPath();
      for (const poly of MK) { poly.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); }
      g.stroke();
    }
    return blobUrl(c, 'image/png');
  }
  // свечение креста-зрачка: красный жар под ним и обводка с размытой тенью; рамка — −44…44 единиц глаза (почти весь
  // чёрный круг медальона: свечение ложится и на него)
  function pupilBitmap() {
    const S = 352, k = S / 88, [c, g] = canvas(S, S);
    g.translate(S / 2, S / 2); g.scale(k, k);
    const hot = g.createRadialGradient(0, -1, 0, 0, -1, 42);
    hot.addColorStop(0, 'rgba(255, 80, 90, .95)'); hot.addColorStop(0.3, 'rgba(245, 26, 52, .55)'); hot.addColorStop(0.62, 'rgba(220, 8, 38, .2)'); hot.addColorStop(1, 'rgba(200, 0, 30, 0)');
    g.fillStyle = hot; g.fillRect(-44, -44, 88, 88);
    g.lineCap = 'round'; g.shadowColor = '#ff1235';
    for (const [lw, blur, col] of [[11, 16, 'rgba(255, 26, 52, .6)'], [8, 9, 'rgba(255, 30, 56, .85)'], [4.6, 4, '#ff3a4f']]) {
      g.shadowBlur = blur * k; g.lineWidth = lw; g.strokeStyle = col;
      g.beginPath(); for (const [ax, ay, bx, by] of PX) { g.moveTo(ax, ay); g.lineTo(bx, by); } g.stroke();
    }
    return blobUrl(c, 'image/png');
  }

  // Луна 680×680: алый диск, тень серпом с растром, моря и кратеры, светлый край слева сверху
  function moonBitmap() {
    const S = 680, cx = S / 2, R = 322, [c, g] = canvas(S, S), r = seeded(1313);
    g.save(); g.beginPath(); g.arc(cx, cx, R, 0, 7); g.clip();
    const base = g.createRadialGradient(cx - 120, cx - 140, 20, cx, cx, R * 1.15);
    base.addColorStop(0, '#f4465a'); base.addColorStop(0.35, '#d3122e'); base.addColorStop(0.75, '#9d0d23'); base.addColorStop(1, '#5a0717');
    g.fillStyle = base; g.fillRect(0, 0, S, S);
    // моря: пятна с жёстким краем
    const blot = (x, y, rr, n, col) => { const pts = Array.from({ length: n }, (_, k) => { const a = k / n * TAU, q = rr * (0.72 + r() * 0.5); return [x + Math.cos(a) * q, y + Math.sin(a) * q * 0.86]; }); g.fillStyle = col; g.fill(new Path2D(smooth(pts))); };
    for (const [x, y, rr] of [[-110, -70, 92], [30, -150, 66], [120, -20, 84], [-30, 90, 70], [-170, 100, 48], [90, 160, 60], [200, -120, 40]]) blot(cx + x, cx + y, rr, 9, 'rgba(110,6,26,.42)');
    for (const [x, y, rr] of [[-120, -80, 52], [130, -16, 44], [-24, 96, 34]]) blot(cx + x, cx + y, rr, 8, 'rgba(70,2,16,.34)');
    // кратеры
    for (let i = 0; i < 26; i++) {
      const a = r() * TAU, q = Math.sqrt(r()) * R * 0.92, x = cx + Math.cos(a) * q, y = cx + Math.sin(a) * q, rr = 4 + r() * 15;
      g.beginPath(); g.arc(x, y, rr, 0, 7); g.fillStyle = 'rgba(60,0,14,.3)'; g.fill();
      g.beginPath(); g.arc(x, y, rr, 0.5, 2.9); g.strokeStyle = 'rgba(255,150,140,.4)'; g.lineWidth = 1.6; g.stroke();
    }
    // тень: второй круг со сдвигом; по краю тени — растр
    const sh = new Path2D(); sh.rect(0, 0, S, S); sh.moveTo(cx - 108 + R * 1.06, cx - 96); sh.arc(cx - 108, cx - 96, R * 1.06, 0, TAU, true); sh.closePath();
    g.fillStyle = 'rgba(28,0,8,.62)'; g.fill(sh, 'evenodd');
    g.fillStyle = 'rgba(28,0,8,.62)';
    for (let y = 0; y < S; y += 9) for (let x = (y / 9 % 2) * 4.5; x < S; x += 9) { const d = R * 1.06 - Math.hypot(x - cx + 108, y - cx + 96); if (d < 0 || d > 70) continue; g.beginPath(); g.arc(x, y, 4.1 * (1 - d / 70), 0, 7); g.fill(); }
    g.restore();
    g.beginPath(); g.arc(cx, cx, R - 2, Math.PI * 0.78, Math.PI * 1.82); g.strokeStyle = 'rgba(255,214,200,.95)'; g.lineWidth = 5; g.lineCap = 'round'; g.stroke();
    g.beginPath(); g.arc(cx, cx, R, 0, 7); g.strokeStyle = 'rgba(255,90,100,.55)'; g.lineWidth = 3; g.stroke();
    return blobUrl(c, 'image/png');
  }

  // Ромбы арлекина на карте: клетка 50×75 (в рамке 200×200, растянутой по высоте в 1,5 раза, — квадраты, повёрнутые на 45°)
  const LATTICE = [];
  for (let j = 0; j <= 8; j++) for (let i = 0; i <= 8; i++) if ((i + j) % 2 === 0) LATTICE.push([i * 25, j * 25, j % 2 ? 1 : 0]);

  function arlecchino({ cardHtml, label = 'Mythic', name = '', sub = '' }) {
    const lite = fx.lite, pics = ga || {};
    const el = sceneRoot('sc-g sc-arlecchino', label, name);
    el.style.setProperty('--moon', `url(${pics.moon})`);
    el.style.setProperty('--mark', `url(${pics.mark})`);
    // волна от середины: чем дальше ромб, тем позже вспыхивает; от каждого третьего вверх уходит уголёк
    const tiles = LATTICE.map(([x, y, odd], k) => {
      const d = Math.hypot((x - 100) / 25, (y - 100) / 25);
      return `<i class="ga-d ${odd ? 'o' : 'e'}" style="left:${x / 2}%;top:${y / 2}%;--d:${(d * 0.018 + rnd(0, 0.014)).toFixed(3)}s"></i>`;
    }).join('');
    const pips = LATTICE.filter(([x, y]) => x > 0 && x < 200 && y > 0 && y < 200 && !(x === 100 && y === 100)).map(([x, y]) => `<path transform="translate(${x} ${y * 1.5}) scale(.34 .5)" d="M0 -10L10 0L0 10L-10 0Z"/>`).join('');
    // чёрные прожилки по луне, как на её руках: от середины к краю, тонеют (три штриха разной длины по одному пути), с отростком
    const veins = lite ? '' : Array.from({ length: 8 }, (_, k) => {
      const a0 = k / 8 * TAU + 0.2 + rnd(-0.12, 0.12);
      const walk = (x, y, a, n, st) => { let d = `M${f1(x)} ${f1(y)}`; const pts = [[x, y, a]]; for (let i = 0; i < n; i++) { a += rnd(-0.36, 0.36); a += Math.sin(a0 - a) * 0.3; x += Math.cos(a) * st; y += Math.sin(a) * st; d += `L${f1(x)} ${f1(y)}`; pts.push([x, y, a]); } return [d, pts]; };
      const [d, pts] = walk(50 + Math.cos(a0) * 2, 50 + Math.sin(a0) * 2, a0, 14, 3.2);
      const twig = (n, s) => walk(pts[n][0], pts[n][1], pts[n][2] + s, 5, 2.3)[0];
      return [0, 1, 2].map((t) => `<path class="v${t}" style="--k:${k}" d="${d}" pathLength="1"/>`).join('') + `<path class="v0 s" style="--k:${k}" d="${twig(7 + (k % 2), k % 2 ? 0.75 : -0.75)}${twig(10, k % 2 ? -0.7 : 0.7)}" pathLength="1"/>`;
    }).join('');
    // взмах косы: полумесяц во весь экран — тушь, тело, сердцевина и два тонких следа
    const moonArc = (x0, y0, x1, y1, b0, b1) => { // концы и изгибы внешней и внутренней дуги
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, l = Math.hypot(x1 - x0, y1 - y0), px = -(y1 - y0) / l, py = (x1 - x0) / l;
      return `M${x0} ${y0}Q${f1(mx + px * b0)} ${f1(my + py * b0)} ${x1} ${y1}Q${f1(mx + px * b1)} ${f1(my + py * b1)} ${x0} ${y0}Z`;
    };
    const sweep = (cls, x0, y0, x1, y1, s) => `<svg class="g-stage ga-sweep ${cls} skip" ${stage}><g><path class="ink" d="${moonArc(x0, y0, x1, y1, 330 * s, 128 * s)}"/><path class="body" d="${moonArc(x0, y0, x1, y1, 312 * s, 156 * s)}"/><path class="core" d="${moonArc(x0, y0, x1, y1, 286 * s, 226 * s)}"/><path class="th" d="${moonArc(x0 + 6, y0 + 24, x1 - 6, y1 - 14, 392 * s, 380 * s)}"/><path class="th" d="${moonArc(x0 - 4, y0 + 8, x1, y1 - 4, 92 * s, 84 * s)}"/></g></svg>`;
    const D = Math.hypot(200, 300), X1 = wedge(100, 150, 200 / D, 300 / D, 10), X2 = wedge(100, 150, -200 / D, 300 / D, 10);
    const impact = (cls, seed) => `<div class="ga-fr ${cls}"><svg class="g-stage" ${stage}><path class="foc" d="${focusLines(76, 0.72, 0.99, seed)}"/><circle class="mn" cx="100" cy="150" r="212"/><rect class="cd" x="0" y="0" width="200" height="300" rx="9"/><path class="x" d="${X1}"/><path class="x" d="${X2}"/></svg></div>`;
    // крыши Дома очага: силуэт с трубами и шпилем, в нескольких окнах свет
    const roofs = 'M-60 170V90H-38V76H-28V90H-10L8 58L26 90V66H30V30L38 -22L46 30V66H52V98L76 76L98 98V116H112V108H120V122L142 132H156V126H164V136H196L214 124L232 136V142H252L276 120L298 142V92H302V58H298V51H320V58H316V88L336 68L356 88V48H353V41H369V48H366V96L390 76L416 96V82H426V100L470 112V170Z';
    const windows = [[33, 76, 1], [40, 76, 0], [36, 98, 0], [72, 100, 0], [79, 100, 1], [140, 142, 1], [272, 138, 1], [332, 96, 1], [340, 96, 0], [386, 102, 0], [4, 86, 1], [12, 86, 0], [305, 102, 0], [305, 120, 1], [360, 112, 0]].map(([x, y, on]) => `<rect x="${x}" y="${y}" width="4" height="7" class="${on ? 'on' : ''}"/>`).join('');
    const ember = (n, cls) => Array.from({ length: n }, () => `<i class="${cls}" style="--x:${Math.round(rnd(2, 98))}%;--t:${f1(rnd(4.5, 8.5))}s;--d:${f1(-rnd(0, 8))}s;--s:${f1(rnd(0.5, 1.3))};--w:${Math.round(rnd(-46, 46))}px"></i>`).join('');
    const ash = Array.from({ length: lite ? 8 : 20 }, (_, k) => `<i style="--x:${f1(rnd(-8, 108))}%;--y:${f1(rnd(0, 96))}%;--tx:${Math.round(rnd(-110, 110))}px;--ty:${Math.round(rnd(120, 330))}px;--r:${Math.round(rnd(-240, 240))}deg;--s:${f1(rnd(0.5, 1.4))};--t:${f1(rnd(1.4, 2.6))}s;--d:${f1(rnd(0, 0.2))}s" class="ga-as a${k % 3}"></i>`).join('');
    const fly = lite ? '' : Array.from({ length: 14 }, (_, k) => `<i class="ga-fl" style="--x:${f1(rnd(4, 96))}%;--y:${f1(rnd(6, 96))}%;--tx:${Math.round(rnd(-50, 50))}px;--ty:${Math.round(rnd(-240, -110))}px;--s:${f1(rnd(0.6, 1.3))};--t:${f1(rnd(0.7, 1.2))}s;--d:${f1(0.05 + k * 0.02)}s"></i>`).join('');
    const idleAsh = Array.from({ length: lite ? 3 : 6 }, () => `<i class="ga-ia" style="--x:${Math.round(rnd(4, 96))}%;--t:${f1(rnd(8, 12))}s;--d:${f1(rnd(0, 6))}s;--s:${f1(rnd(0.5, 1))};--w:${Math.round(rnd(-40, 40))}px;--r:${Math.round(rnd(-260, 260))}deg"></i>`).join('');

    el.innerHTML = `
      <div class="sc-bg ga-bg pre"></div>
      <div class="sc-stage">
        <div class="ga-rise pre">
          <i class="ga-halo"></i>
          <i class="ga-disc"></i>
          <svg class="ga-veins" viewBox="0 0 100 100" aria-hidden="true">${veins}</svg>
          <i class="ga-ecl"></i>
          <i class="ga-rim"></i>
        </div>
      </div>
      <div class="ga-red pre"></div>
      <svg class="ga-roofs" viewBox="0 0 390 160" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><path class="rf" d="${roofs}"/>${windows}</svg>
      <div class="ga-dim skip"></div>
      <div class="ga-embers" aria-hidden="true">${ember(lite ? 4 : 8, 'ga-em')}</div>
      ${kanjiCol('Arlecchino', 'l latin', 0.9)}${kanjiCol('The Knave', 'r latin', 1.2)}
      <div class="sc-stage">
        ${(lite ? [0] : [0, 1, 2]).map((k) => `<i class="ga-ghost skip" style="--k:${k}"></i>`).join('')}
        <i class="ga-ring"></i>
        <div class="sc-shake ga-shake pre">
          <div class="sc-card ga-throw pre">
            ${frontHtml(cardHtml)}
            <div class="ga-cover">
              <i class="ga-hot"></i>
              <div class="ga-lat"><div>${tiles}</div></div>
              <svg class="ga-pips" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${pips}<g class="suit"><path transform="translate(20 27) scale(.82 1.15)" d="M0 -10L8 0L0 10L-8 0Z"/><path transform="translate(180 273) scale(.82 1.15)" d="M0 -10L8 0L0 10L-8 0Z"/></g></svg>
              <i class="ga-shade"></i>
              <svg class="ga-eye" viewBox="-60 -60 120 120" aria-hidden="true">
                <circle class="bk" r="46"/><circle class="rim" r="46"/><circle class="rim2" r="41"/>
                <path class="lid wide" d="M-40 2C-24 -25 22 -28 40 -4C24 22 -20 26 -40 2Z" pathLength="1"/><path class="lid" d="M-40 2C-24 -25 22 -28 40 -4C24 22 -20 26 -40 2Z" pathLength="1"/>
                <circle class="iris" cx="0" cy="-1" r="18.5"/><circle class="iris in" cx="0" cy="-1" r="13"/>
                <image class="pg" href="${pics.pupil}" x="-44" y="-44" width="88" height="88"/>
                ${['', ' c'].map((cls) => PX.map(([ax, ay, bx, by], k) => `<path class="px${cls}" style="--k:${k}" d="M${f1(ax)} ${f1(ay)}L${f1(bx)} ${f1(by)}" pathLength="1"/>`).join('')).join('')}
              </svg>
              <i class="ga-edge"></i>
              <svg class="ga-cuts" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${['M-4 -6L204 306', 'M204 -6L-4 306'].map((d, q) => ['g', 'h', 'w', 'c'].map((s) => `<path class="ga-q${q + 1} ${s}" d="${d}" pathLength="1"/>`).join('')).join('')}</svg>
            </div>
            <div class="ga-fly" aria-hidden="true">${fly}</div>
            <div class="ga-ash" aria-hidden="true">${ash}</div>
          </div>
        </div>
        <div class="ga-mkw" aria-hidden="true">
          <i class="ga-mkb"></i>
          <svg class="ga-mk" viewBox="${MK_BOX.join(' ')}">${['l', 'c'].map((cls) => MK.map((poly, k) => `<path class="${cls}" style="--k:${k}" d="${mkPath(poly)}" pathLength="1"/>`).join('')).join('')}</svg>
        </div>
      </div>
      ${sweep('s1', -160, -310, 510, 470, 1)}${sweep('s2', 360, -310, -310, 470, -1)}
      ${lite ? '' : `<div class="ga-imp skip" aria-hidden="true">${impact('a', 5)}${impact('b', 19)}</div>`}
      <div class="sc-flash"></div>
      <div class="ga-idle" aria-hidden="true">${ember(lite ? 6 : 12, 'ga-ie')}${idleAsh}</div>
      ${textHtml({ label, name, sub, title: $t('Отец Дома очага'), quote: $t('Зови меня Отцом') })}`;

    return run(el, {
      boomAt: 3050,
      cues: [
        [100, 'soft', null, ['power', 'blast:0']],  // гул, угли
        [900, 'light'],                             // прожилки
        [1250, 'medium'],                           // луна встала
        [1700, 'heavy', 'landed', 'slam'],          // карта встала
        [1950, 'light'],                            // глаз
        [2250, 'rigid', 'cut1', ['power', 'slash:1']], // первый взмах
        [2450, 'rigid', 'crack', ['power', 'slash:3']], // второй
        [2500, 'soft', 'hold'],                     // остановка
        [2530, 'rigid', 'mark', ['power', 'beam:0']], // её метка
        [2800, 'light', 'burn', ['power', 'blast:1']], // всё станет пеплом
        [2900, 'light'],
        [2980, 'light'],
      ],
    });
  }

  return { scenes: { raiden, tsaritsa, arlecchino }, art: { raiden: raidenArt, tsaritsa: tsaritsaArt, arlecchino: arlecchinoArt } };
}
