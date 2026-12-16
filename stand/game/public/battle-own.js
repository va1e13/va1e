// Каноничные приёмы Mythic — версия 2 (docs/mifiki-priyomy-brif.md; хозяин игры 18.11.2026 про первую версию: «все
// анимации у мификов… вообще не уровень»). У способности 50-го уровня каждой Mythic — приём её героини: не эффект поверх
// поля, а короткая сцена в четыре такта. 1) «Имя» — вставка во весь экран в цветах героини, на табличке название приёма
// (battle-fx.js cutIn, look). 2) «Мир» — арена темнеет в её цвет, за картами встаёт фон приёма, её карта заряжается.
// 3) «Удар» — главное действие, на вершине ударный кадр: арена на два кадра экрана двухцветная. 4) «След» — оседает и
// гаснет. Правила боя общие: меняются только картинки, движение и звук.
//
// Рисуем свет, энергию и геометрию (молния, лёд, разрез, взрыв, кольца, лучи, растр, осколки, цепи, ленты); предметы и
// части тела — только силуэтом и на мгновение: нарисованные кодом, они выходят деревянными (первая версия — «наклейки»).
// Всё на transform и opacity, вечных анимаций нет. Картинки героини рисуются, только когда она вышла в бой (warm):
// описания уходят в общую очередь battle-fx.js (kit.define). В лёгком режиме — без фона и ударного кадра.
//
// Модуль собирает battle-abilities.js: createOwn(h) получает его кирпичи (слой, облегчённое попадание…) и отдаёт
// OWN[id карты][id способности] — запись того же вида, что в его общих таблицах: time и run (применение),
// hit: { gap, run } (свой удар), ev: { вид: fn } (событие-следствие), trace (рисунок следа на карте), end (след сошёл).

import { kit as K, addSprites, cutWarm } from '/battle-fx.js';
import { createBosses } from '/battle-bosses.js';
import { sfx } from '/sound.js';
import { $t } from '/i18n.js';

const INK = '#160b2a', TAU = Math.PI * 2;
let T = null; // инструменты рисования набора боя (make, mix, rng, bit, pow, lines, ht, shock, debris, SH) — отдаёт plan()
addSprites((sp, tools) => { T = tools; });

// ---------------------------------------------------------------- рисование (canvas, один раз на картинку)
const poly = (pts, close = true) => { const p = new Path2D(); pts.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); if (close) p.closePath(); return p; };
const disc = (x, y, r) => { const p = new Path2D(); p.arc(x, y, r, 0, TAU); return p; };
// фигура в контуре тушью
const inkFill = (g, p, fill, w = 6) => { g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = w; g.stroke(p); g.fillStyle = fill; g.fill(p); };
// линия цветом поверх туши
const inkLine = (g, p, col, w, ink = w + 5) => { g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = ink; g.stroke(p); g.strokeStyle = col; g.lineWidth = w; g.stroke(p); };
const inside = (g, p, fn) => { g.save(); g.clip(p); fn(); g.restore(); };
// скринтон: точки на косой сетке, size(x, y) — радиус точки
const tone = (g, x0, y0, x1, y1, step, col, size) => {
  g.fillStyle = col;
  for (let row = 0, y = y0; y < y1; y += step * 0.86, row++) for (let x = x0 + (row % 2 ? step / 2 : 0); x < x1; x += step) { const r = size(x, y); if (r > 0.3) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); } }
};
const SPARK = 'M0 -12C1.6 -3 3 -1.6 12 0C3 1.6 1.6 3 0 12C-1.6 3 -3 1.6 -12 0C-3 -1.6 -1.6 -3 0 -12Z';
// искра в четыре луча размером s; ink — толщина контура тушью (0 — без него)
const spark = (g, x, y, s, fill, ink = 0, rot = 0) => {
  g.save(); g.translate(x, y); g.rotate(rot); g.scale(s / 24, s / 24);
  const p = new Path2D(SPARK);
  if (ink) { g.strokeStyle = INK; g.lineWidth = (ink * 24) / s; g.lineJoin = 'round'; g.stroke(p); }
  g.fillStyle = fill; g.fill(p);
  g.restore();
};
// звезда в n лучей: r1 — остриё, r0 — впадина
const starN = (cx, cy, n, r0, r1, rot = -Math.PI / 2) => poly(Array.from({ length: n * 2 }, (_, k) => { const a = rot + (k / (n * 2)) * TAU, r = k % 2 ? r0 : r1; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; }));
// клинья от центра: линии удара и фокуса
const wedges = (g, cx, cy, n, rnd, r0, r1, wide, cols) => {
  for (let k = 0; k < n; k++) {
    const a = (k / n) * TAU + (rnd() - 0.5) * 0.12, a0 = r0[0] + rnd() * (r0[1] - r0[0]), a1 = r1[0] + rnd() * (r1[1] - r1[0]), w = wide[0] + rnd() * (wide[1] - wide[0]);
    g.fillStyle = cols[k % cols.length];
    g.beginPath(); g.moveTo(cx + Math.cos(a) * a0, cy + Math.sin(a) * a0); g.lineTo(cx + Math.cos(a - w) * a1, cy + Math.sin(a - w) * a1); g.lineTo(cx + Math.cos(a + w) * a1, cy + Math.sin(a + w) * a1); g.closePath(); g.fill();
  }
};
// та же картинка одним плоским цветом — силуэт для ударного кадра
const flat = (d, col) => T.make(d.w, d.h, (g, w, hh) => { d.draw(g, w, hh); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, w, hh); });
// свой цвет попаданий героини — тем же набором, что у ролей: «ёж», линии, растр, кольцо, осколки
const hitKit = (kind, col, shapes, seed) => ({
  [`pow-${kind}`]: T.pow(col, 11, seed, false), [`powx-${kind}`]: T.pow(col, 15, seed + 7, true), [`lines-${kind}`]: T.lines(col, seed + 3),
  [`ht-${kind}`]: T.ht(col), [`shock-${kind}`]: T.shock(col), [`debris-${kind}-a`]: T.debris(shapes, col, seed + 5),
});

// Версия 3 (19.11.2026, хозяин игры: «сделай анимации способностей 50 уровня у мификов красивее с помощью нано бананы про»,
// «и основательнице сделай»): фоны приёмов и главные элементы — картинки Nano Banana Pro, visuals/own/<карта>/<спрайт>.webp.
// Холст и место рисунка на нём — как у прежней картинки из кода (нарезка — E:/uwu-trial/scenes/own3/cut_own.py: спрайт
// растягивается по своему прямоугольнику, .bfx-s), поэтому постановка, времена и звук не менялись; силуэты для ударного
// кадра (-k, -w) испечены из прозрачности нового рисунка. Мелочь — искры, пыль, линии, попадания — по-прежнему кодом.
// battle-fx.js define принимает такое описание ({ url }) и раскодирует картинку заранее, когда героиня вышла в бой.
const OWN_V = 1;
const PIC = (card, name) => ({ url: `/visuals/own/${card}/${name}.webp?v=${OWN_V}` });

// точки кривой: fn(u) → [x, y], n отрезков
const curve = (fn, n) => Array.from({ length: n + 1 }, (_, i) => fn(i / n));
// полоса вдоль ломаной: ширина по функции от доли пути (ленты, шарф, хвосты, молнии)
const band = (pts, width) => {
  const L = [], R = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const [x, y] = pts[i], [ax, ay] = pts[Math.max(0, i - 1)], [bx, by] = pts[Math.min(n - 1, i + 1)];
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1, w = width(i / (n - 1)) / 2;
    L.push([x - (dy / len) * w, y + (dx / len) * w]); R.push([x + (dy / len) * w, y - (dx / len) * w]);
  }
  return poly([...L, ...R.reverse()]);
};
// ломаная от (x0, y0) к (x1, y1): seg колен, jag — размах в долях длины
const zigzag = (rnd, x0, y0, x1, y1, seg = 7, jag = 0.16) => {
  const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len, pts = [[x0, y0]];
  for (let i = 1; i < seg; i++) { const u = i / seg, off = (0.45 + rnd() * 0.55) * jag * len * (i % 2 ? 1 : -1); pts.push([x0 + dx * u + nx * off, y0 + dy * u + ny * off]); }
  pts.push([x1, y1]);
  return pts;
};
// молния по ломаной: тушь, цветное тело, белая сердцевина; толщина сходит к концу
const boltDraw = (g, pts, w, col, core = '#fff', thin = 0.75) => {
  const wd = (k, add) => (u) => w * k * (1 - u * thin) + add;
  g.fillStyle = INK; g.fill(band(pts, wd(1, 6))); g.fillStyle = col; g.fill(band(pts, wd(1, 0))); g.fillStyle = core; g.fill(band(pts, wd(0.42, 0)));
};
// серп: дуга с толщиной, сходящей к концам (центр окружности, радиус, углы a0 → a1, толщина в середине)
const crescent = (cx, cy, r, a0, a1, w, n = 18) => band(curve((u) => { const a = a0 + (a1 - a0) * u; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; }, n), (u) => Math.sin(u * Math.PI) ** 0.7 * w + 0.6);
// клуб (облако, дым, огонь): бугры вокруг эллипса
const scallop = (rnd, cx, cy, rx, ry, n, jit = 0.25, bump = 0.5) => {
  const p = new Path2D(), pts = Array.from({ length: n }, (_, k) => { const a = (k / n) * TAU, q = 1 + (rnd() - 0.5) * jit; return [cx + Math.cos(a) * rx * q, cy + Math.sin(a) * ry * q]; });
  pts.forEach(([x, y], k) => {
    const [nx, ny] = pts[(k + 1) % n], mx = (x + nx) / 2, my = (y + ny) / 2, ox = mx - cx, oy = my - cy, ol = Math.hypot(ox, oy) || 1, d = Math.hypot(nx - x, ny - y) * bump;
    if (!k) p.moveTo(x, y);
    p.quadraticCurveTo(mx + (ox / ol) * d, my + (oy / ol) * d, nx, ny);
  });
  p.closePath();
  return p;
};
// глыба: неровный многоугольник в три грани (свет сверху слева); rim — цветная кайма снаружи туши
const rockDraw = (g, rnd, cx, cy, r, n, [c1, c2, c3], rim = null, k = 1) => { // k — толщина туши (мелким камням тоньше)
  const pts = Array.from({ length: n }, (_, k) => { const a = (k / n) * TAU + (rnd() - 0.5) * 0.4, q = r * (0.74 + rnd() * 0.3); return [cx + Math.cos(a) * q, cy + Math.sin(a) * q * 0.92]; });
  const body = poly(pts), at = (f) => pts[Math.round(f * n) % n], mid = [cx + (rnd() - 0.5) * r * 0.3, cy + (rnd() - 0.5) * r * 0.3];
  g.lineJoin = 'round';
  if (rim) { g.strokeStyle = rim; g.lineWidth = 13; g.stroke(body); }
  inkFill(g, body, c2, 6 * k);
  inside(g, body, () => {
    g.fillStyle = c1; g.fill(poly([at(0.5), at(0.625), at(0.75), at(0.875), mid]));
    g.fillStyle = c3; g.fill(poly([at(0), at(0.125), at(0.25), at(0.375), mid]));
    tone(g, cx - r, cy, cx + r, cy + r, 8, c3, (x, y) => Math.max(0, (y - cy) / r) * 2.4);
  });
  g.strokeStyle = INK; g.lineWidth = 2 * k;
  for (const f of [0.5, 0.875, 0.375, 0]) g.stroke(poly([mid, at(f)], false));
  g.lineWidth = 2.8 * k; g.stroke(body);
};
// лепесток в точке (остриём вверх): два тона и тушь
const petalAt = (g, x, y, s, rot, c1, c2, ink = 3) => {
  g.save(); g.translate(x, y); g.rotate(rot); g.scale(s / 24, s / 24);
  const p = new Path2D('M0 -12C8 -6 9 5 0 12C-9 5 -8 -6 0 -12Z');
  g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = (ink * 24) / s; g.stroke(p); g.fillStyle = c1; g.fill(p);
  g.fillStyle = c2; g.fill(new Path2D('M0 -12C8 -6 9 5 0 12C3 4 3 -5 0 -12Z'));
  g.restore();
};
// перо (остриём вверх): тёмное тело, светлая кромка и стержень
const featherAt = (g, x, y, len, rot, c1, c2) => {
  g.save(); g.translate(x, y); g.rotate(rot); g.scale(len / 100, len / 100);
  const p = new Path2D('M0 -50C16 -30 18 6 8 34L4 28L0 50L-4 28L-8 34C-18 6 -16 -30 0 -50Z');
  g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 6; g.stroke(p); g.fillStyle = c1; g.fill(p);
  g.fillStyle = c2; g.fill(new Path2D('M0 -50C16 -30 18 6 8 34L4 28L2 36C8 8 8 -24 0 -50Z'));
  g.strokeStyle = c2; g.lineWidth = 2.4; g.beginPath(); g.moveTo(0, -42); g.lineTo(0, 46); g.stroke();
  g.restore();
};
// ворона силуэтом: тело, голова с клювом вправо, хвост, крылья вверх (pose 0) или вниз (pose 1); глаз — точка
const crowAt = (g, x, y, s, pose, rot, body, rim, eye) => {
  g.save(); g.translate(x, y); g.rotate(rot); g.scale(s / 100, s / 100);
  const k = pose ? -1 : 1;
  const wing = (dir) => new Path2D(`M${-6 * dir} -2C${-22 * dir} ${-34 * k} ${-58 * dir} ${-52 * k} ${-92 * dir} ${-44 * k}C${-72 * dir} ${-36 * k} ${-66 * dir} ${-26 * k} ${-70 * dir} ${-14 * k}C${-52 * dir} ${-20 * k} ${-40 * dir} ${-12 * k} ${-36 * dir} 4C${-24 * dir} 2 ${-14 * dir} 6 ${-6 * dir} 10Z`);
  const parts = [wing(1), wing(-1), new Path2D('M-34 0C-20 -14 22 -14 36 -4L58 -2L38 6C24 14 -18 14 -34 6L-62 14L-48 0L-62 -8Z')];
  g.lineJoin = 'round'; g.strokeStyle = rim; g.lineWidth = 9; for (const p of parts) g.stroke(p);
  g.fillStyle = body; for (const p of parts) g.fill(p);
  g.fillStyle = eye; g.beginPath(); g.arc(34, -3, 3.4, 0, TAU); g.fill();
  g.restore();
};
// бабочка: open — раскрытие крыльев (1 — раскрыты, 0,35 — сложены); два тона, клетки светом, тушь
const bflyAt = (g, x, y, s, open, rot, c1, c2, c3) => {
  g.save(); g.translate(x, y); g.rotate(rot); g.scale((s / 100) * open, s / 100);
  const up = (d) => new Path2D(`M0 -6C${14 * d} -44 ${58 * d} -56 ${64 * d} -26C${68 * d} -4 ${36 * d} 6 0 2Z`), low = (d) => new Path2D(`M0 2C${22 * d} 8 ${50 * d} 22 ${40 * d} 44C${28 * d} 56 ${8 * d} 34 0 10Z`);
  g.lineJoin = 'round';
  for (const d of [1, -1]) {
    for (const p of [up(d), low(d)]) { g.strokeStyle = INK; g.lineWidth = 7; g.stroke(p); g.fillStyle = c1; g.fill(p); }
    g.fillStyle = c2; g.fill(new Path2D(`M${6 * d} -8C${18 * d} -34 ${46 * d} -42 ${52 * d} -24C${54 * d} -10 ${30 * d} -2 ${6 * d} -4Z`));
    g.fillStyle = c3; g.beginPath(); g.ellipse(40 * d, -30, 7, 5, 0.5 * d, 0, TAU); g.fill(); g.beginPath(); g.ellipse(26 * d, 30, 5, 7, 0, 0, TAU); g.fill();
  }
  g.restore();
  g.save(); g.translate(x, y); g.rotate(rot); g.scale(s / 100, s / 100);
  g.fillStyle = INK; g.beginPath(); g.ellipse(0, 4, 4.4, 20, 0, 0, TAU); g.fill();
  g.strokeStyle = INK; g.lineWidth = 2.4; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, -14); g.lineTo(-8, -30); g.moveTo(0, -14); g.lineTo(8, -30); g.stroke();
  g.restore();
};
// сердце размером s (середина — x, y)
const HEART = 'M0 10.5C-8 4 -12 -0.5 -12 -5.5C-12 -9.5 -9 -12 -5.8 -12C-3.2 -12 -1 -10.4 0 -8C1 -10.4 3.2 -12 5.8 -12C9 -12 12 -9.5 12 -5.5C12 -0.5 8 4 0 10.5Z';
const heartPath = (x, y, s) => { const p = new Path2D(), m = new DOMMatrix().translate(x, y).scale(s / 24); p.addPath(new Path2D(HEART), m); return p; };
// искры веером вверх: клинья из одной точки (низ картинки 320×320)
const sparksFan = (cols, seed, spread = 2.5) => T.make(320, 320, (g) => {
  const rnd = T.rng(seed), cx = 160, cy = 300;
  for (let k = 0; k < 30; k++) {
    const a = -Math.PI / 2 + (rnd() - 0.5) * spread, r0 = 16 + rnd() * 40, r1 = r0 + 60 + rnd() * 170, w = 0.012 + rnd() * 0.02;
    const wedge = (q0, q1, ww) => { g.beginPath(); g.moveTo(cx + Math.cos(a) * q0, cy + Math.sin(a) * q0); g.lineTo(cx + Math.cos(a - ww) * q1, cy + Math.sin(a - ww) * q1); g.lineTo(cx + Math.cos(a + ww) * q1, cy + Math.sin(a + ww) * q1); g.closePath(); g.fill(); };
    g.fillStyle = INK; wedge(r0 - 5, r1, w + 0.012);
    g.fillStyle = cols[k % cols.length]; wedge(r0, r1 - 4, w);
  }
  for (let k = 0; k < 16; k++) { const a = -Math.PI / 2 + (rnd() - 0.5) * (spread + 0.1), r = 60 + rnd() * 220; spark(g, cx + Math.cos(a) * r, cy + Math.sin(a) * r, 8 + rnd() * 12, cols[k % cols.length], 2.6); }
});
// фон приёма 480×640: вертикальный градиент в три цвета, свой рисунок (draw), виньетка цветом vig
const backdrop = (c0, c1, c2, vig, seed, draw) => T.make(480, 640, (g) => {
  const bg = g.createLinearGradient(0, 0, 0, 640);
  bg.addColorStop(0, c0); bg.addColorStop(0.55, c1); bg.addColorStop(1, c2);
  g.fillStyle = bg; g.fillRect(0, 0, 480, 640);
  draw(g, T.rng(seed));
  g.globalAlpha = 1;
  const v = g.createRadialGradient(240, 320, 150, 240, 320, 430);
  v.addColorStop(0, `rgba(${vig},0)`); v.addColorStop(1, `rgba(${vig},.64)`);
  g.fillStyle = v; g.fillRect(0, 0, 480, 640);
});
// косые линии скорости по фону
const streaks = (g, rnd, n, col, slope = 0.5, len = [80, 260]) => {
  g.fillStyle = col;
  for (let k = 0; k < n; k++) { const x = rnd() * 560 - 40, y = rnd() * 640, L = len[0] + rnd() * (len[1] - len[0]), w = 0.8 + rnd() * 2.2; g.globalAlpha = 0.12 + rnd() * 0.3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + L, y + L * slope); g.lineTo(x + L, y + L * slope + w); g.lineTo(x, y + w * 0.4); g.closePath(); g.fill(); }
  g.globalAlpha = 1;
};

// ---------------------------------------------------------------- сборка
export function createOwn(h) {
  const { el, hitLite, live } = h;
  const now = () => performance.now();
  // ---- место действия
  // ряд карт одним прямоугольником (слева направо): края, середина, размеры карты
  const rowBox = (els) => {
    const bs = (els || []).filter(live).map(K.box).sort((p, q) => p.x - q.x);
    if (!bs.length) return null;
    const x0 = bs[0].left, x1 = bs[bs.length - 1].right;
    return { bs, x0, x1, x: (x0 + x1) / 2, W: x1 - x0, y: bs[0].y, top: bs[0].top, bottom: bs[0].bottom, w: bs[0].w, h: bs[0].h };
  };
  // арена — то, что между верхней панелью боя и нижней: фон приёма и ударный кадр не выходят за неё
  const arena = () => {
    const top = K.root?.querySelector('.b-top')?.getBoundingClientRect().bottom ?? 0;
    const bot = K.root?.querySelector('.b-bottom')?.getBoundingClientRect().top ?? innerHeight;
    return { x: innerWidth / 2, y: (top + bot) / 2, w: innerWidth, h: bot - top, top, bottom: bot, left: 0 };
  };
  // место упавшей, куда она вернётся: середина её места на подиуме, размеры — как у соседней карты
  const fallenSpot = (next, slot, allies) => {
    const ev = next.find((x) => x.t === 'revive'), place = ev && ev.slot >= 0 ? slot(ev.s, ev.slot) : null, sib = (allies?.() || []).filter(live)[0];
    if (!place || !sib) return null;
    const pr = place.getBoundingClientRect(), s = K.box(sib);
    return { x: pr.left + pr.width / 2, y: s.y, w: s.w, h: s.h, top: s.top, bottom: s.bottom, left: pr.left + pr.width / 2 - s.w / 2, right: pr.left + pr.width / 2 + s.w / 2 };
  };
  const P = (b, extra = '') => K.pos(b.x, b.y, extra);

  // ---- кирпичи сцены
  // арена темнеет в цвет героини: один слой за картами, только прозрачность
  function shade(col, peak, ms, inMs = 220, outMs = 380) {
    if (!K.root) return;
    const e = el('bfx-dim', true);
    e.style.background = col;
    K.play(e, [{ opacity: 0 }, { opacity: peak, offset: inMs / ms }, { opacity: peak, offset: 1 - outMs / ms }, { opacity: 0 }], { duration: ms, easing: 'linear' });
  }
  // фон приёма: картинка 3:4 закрывает арену за картами, проявляется, медленно плывёт (dx, dy — на сколько px) и гаснет
  function world(name, A, ms, { inMs = 260, outMs = 420, dx = 0, dy = 14, peak = 1 } = {}) {
    if (K.lite) return;
    const k = Math.max(A.w / 480, A.h / 640) * 1.1;
    const at = (u, s) => K.pos(A.x + dx * (u - 0.5), A.y + dy * (u - 0.5), `scale(${s})`);
    K.play(K.sprUnder(name, 0, { w: 480 * k, h: 640 * k }), [
      { transform: at(0, 1.07), opacity: 0 },
      { transform: at(inMs / ms, 1.03), opacity: peak, offset: inMs / ms },
      { transform: at(1 - outMs / ms, 1), opacity: peak, offset: 1 - outMs / ms },
      { transform: at(1, 1), opacity: 0 },
    ], { duration: ms, easing: 'linear' });
  }
  // «Прорисовка»: картинка открывается вдоль себя — окно едет, картинка стоит. at — середина, w × hh — размер,
  // dir — куда бежит край ('r', 'l', 'd', 'u'), rot — поворот в градусах; дальше стоит hold мс и гаснет за out мс
  // (pass — не гаснет, а уходит тем же краем: росчерк проносится насквозь). Два элемента, оба — только transform.
  // life — «дыхание» на стоянке (версия 3, «эти статичные моменты анимируй»): после прорисовки картинка внутри окна качается
  // отдельными свойствами — s (масштаб), r (градусы), ty (px поперёк), o (прозрачность) — туда-обратно за period мс, вокруг
  // origin; окно перестаёт обрезать, чтобы края не срезались. С основной анимацией (transform) не спорит.
  // flip — картинка зеркально по горизонтали (30.11.2026, Геншин: росчерк и взмах косы рисуются в одну сторону, а бьют в обе);
  // dir — по-прежнему направление на экране.
  function drawOn(name, at, w, hh, { dir = 'r', rot = 0, dur = 160, delay = 0, hold = 300, out = 200, under = false, ease = 'cubic-bezier(.2,.7,.3,1)', peak = 1, pass = false, life = null, flip = false } = {}) {
    if (!K.layer) return null;
    const wrap = el('bfx-w', under);
    wrap.style.cssText = `width:${w.toFixed(1)}px;height:${hh.toFixed(1)}px;margin:${(-hh / 2).toFixed(1)}px 0 0 ${(-w / 2).toFixed(1)}px`;
    const img = K.spr(name, 0, { w, h: hh });
    img.style.margin = '0';
    if (flip) {
      // зеркало — отдельной обёрткой: внутри неё окно и картинка едут как обычно, поэтому сторона внутри — обратная
      const fb = document.createElement('i');
      fb.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;transform:scaleX(-1)';
      fb.append(img); wrap.append(fb);
      if (dir === 'r' || dir === 'l') dir = dir === 'r' ? 'l' : 'r';
    } else wrap.append(img);
    const sx = dir === 'r' ? -1 : dir === 'l' ? 1 : 0, sy = dir === 'd' ? -1 : dir === 'u' ? 1 : 0;
    const tr = (k) => `translate(${(sx * w * k).toFixed(1)}px, ${(sy * hh * k).toFixed(1)}px)`;
    const base = K.pos(at.x, at.y, rot ? `rotate(${rot}deg)` : ''), all = delay + dur + hold + out, f = (ms) => ms / all;
    K.play(wrap, [
      { transform: `${base} ${tr(1)}`, opacity: peak },
      { transform: `${base} ${tr(1)}`, opacity: peak, offset: f(delay), easing: ease },
      { transform: `${base} ${tr(0)}`, opacity: peak, offset: f(delay + dur) },
      { transform: `${base} ${tr(0)}`, opacity: peak, offset: f(delay + dur + hold), easing: pass ? 'cubic-bezier(.5,0,.9,.5)' : 'linear' },
      { transform: `${base} ${tr(pass ? -1 : 0)}`, opacity: pass ? peak : 0 },
    ], { duration: all, easing: 'linear' });
    img.animate([
      { transform: tr(-1) },
      { transform: tr(-1), offset: f(delay), easing: ease },
      { transform: tr(0), offset: f(delay + dur) },
      { transform: tr(0), offset: f(delay + dur + hold), easing: pass ? 'cubic-bezier(.5,0,.9,.5)' : 'linear' },
      { transform: tr(pass ? 1 : 0) },
    ], { duration: all, easing: 'linear', fill: 'both' });
    if (life && !K.lite && hold > 120) {
      const half = (life.period || 900) / 2, from = {}, to = {};
      if (life.s) { from.scale = '1'; to.scale = `${1 + life.s}`; }
      if (life.r) { from.rotate = `${-life.r}deg`; to.rotate = `${life.r}deg`; }
      if (life.ty) { from.translate = `0 ${-life.ty}px`; to.translate = `0 ${life.ty}px`; }
      if (life.o) { from.opacity = 1; to.opacity = 1 - life.o; }
      img.style.transformOrigin = life.origin || '50% 50%';
      K.later(delay + dur, () => { wrap.style.overflow = 'visible'; });
      img.animate([from, to], { duration: half, delay: delay + dur, iterations: Math.max(1, Math.floor(hold / half)), direction: 'alternate', easing: 'ease-in-out' });
    }
    return wrap;
  }
  // колебания на стоянке для ключей основной анимации: ключ каждые half мс с fromMs до toMs; tf(j) — transform j-го ключа,
  // op(j) — прозрачность (по умолчанию 1); f — мс → доля
  const osc = (fromMs, toMs, half, f, tf, op = () => 1) => {
    const out = [];
    for (let t = fromMs + half, j = 0; t < toMs - half * 0.4; t += half, j++) out.push({ transform: tf(j), opacity: op(j), offset: f(t), easing: 'ease-in-out' });
    return out;
  };
  // блики: белые искры вспыхивают в случайных точках прямоугольника box с t0 до t1 мс (лёгкий режим — вдвое реже)
  function glints(box, t0, t1, { every = 200, size = 22 } = {}) {
    const step = K.lite ? every * 2 : every;
    for (let t = t0; t < t1; t += step * (0.7 + Math.random() * 0.6)) {
      K.flareAt({ x: box.x + (Math.random() - 0.5) * box.w * 0.8, y: box.y + (Math.random() - 0.5) * box.h * 0.8 }, size * (0.7 + Math.random() * 0.6), 260, t);
    }
  }
  // «Живая лента» (версия 3, 19.11.2026, хозяин игры: «эти статичные моменты анимируй» — хлыст Мицури стоял картинкой):
  // картинка, разрезанная поперёк на n полосок; полоски появляются одна за другой вдоль ленты (лента разматывается), а
  // по ним бежит волна — каждая качается поперёк со своим отставанием по фазе. amp — размах в долях высоты, waves —
  // сколько волн укладывается в длину, period — мс на волну. Только transform, translate и opacity; в лёгком режиме —
  // обычная «прорисовка».
  function waveOn(name, at, w, hh, { rot = 0, delay = 0, dur = 300, hold = 300, out = 200, n = 18, amp = 0.08, waves = 1.2, period = 560 } = {}) {
    if (!K.layer) return null;
    if (K.lite) return drawOn(name, at, w, hh, { dir: 'r', rot, delay, dur, hold, out });
    const wrap = el('bfx-w'), sw = w / n, A = hh * amp, all = delay + dur + hold + out, half = period / 2;
    wrap.style.cssText = `width:${w.toFixed(1)}px;height:${hh.toFixed(1)}px;margin:${(-hh / 2).toFixed(1)}px 0 0 ${(-w / 2).toFixed(1)}px;overflow:visible`;
    for (let i = 0; i < n; i++) {
      const s = K.spr(name, 0, { w: sw + 1, h: hh });
      s.style.margin = '0';
      s.style.left = `${(i * sw).toFixed(1)}px`;
      s.style.backgroundSize = `${w.toFixed(1)}px ${hh.toFixed(1)}px`;
      s.style.backgroundPosition = `${(-i * sw).toFixed(1)}px 0`;
      wrap.append(s);
      s.animate([{ opacity: 0, transform: 'scaleY(.15)' }, { opacity: 1, transform: 'none' }], { duration: 110, delay: delay + (dur * i) / n, fill: 'backwards', easing: 'cubic-bezier(.2,.9,.3,1.3)' });
      // волна бежит от основания к концу: дальняя полоска отстаёт по фазе
      s.animate([{ translate: `0 ${-A.toFixed(1)}px` }, { translate: `0 ${A.toFixed(1)}px` }], { duration: half, iterations: Math.ceil(all / half) + 2, direction: 'alternate', easing: 'ease-in-out', delay: -(((1 - i / n) * waves * period) % period) });
    }
    const base = K.pos(at.x, at.y, rot ? `rotate(${rot}deg)` : ''), f = (ms) => ms / all;
    K.play(wrap, [
      { transform: base, opacity: 1 },
      { transform: base, opacity: 1, offset: f(delay + dur + hold), easing: 'ease-in' },
      { transform: `${base} scale(1.04, .8)`, opacity: 0 },
    ], { duration: all, easing: 'linear' });
    return wrap;
  }
  // силуэт карты цветом: кадры строит вызывающий (послеобраз, иней, белый кадр)
  function ghost(b, col, frames, opts) {
    const v = el('bfx-veil');
    v.style.cssText = `width:${b.w.toFixed(1)}px;height:${b.h.toFixed(1)}px;margin:${(-b.h / 2).toFixed(1)}px 0 0 ${(-b.w / 2).toFixed(1)}px;background:${col}`;
    K.play(v, frames, opts);
  }
  // Ударный кадр: арена на несколько кадров экрана двухцветная. phases — подряд идущие кадры:
  // { bg — цвет арены, ms, items: [{ name, x, y, w, h, extra }] — плоские силуэты, cards: [box] и cardCol — силуэты карт,
  // tops — силуэты поверх карт }
  function strike(A, phases, delay = 0) {
    if (K.lite) return;
    K.later(delay, () => { if (K.layer) sfx('ab', 'own:impact'); });
    let t = delay;
    for (const ph of phases) {
      const at = t;
      t += ph.ms;
      K.later(at, () => {
        if (!K.layer) return;
        const wrap = el('bfx-w');
        wrap.style.cssText = `width:${A.w}px;height:${A.h.toFixed(1)}px;margin:${(-A.h / 2).toFixed(1)}px 0 0 ${-A.w / 2}px;background:${ph.bg}`;
        const lx = A.x - A.w / 2, ly = A.top;
        const put = (it) => { const e = K.spr(it.name, 0, { w: it.w, h: it.h }); e.style.transform = K.pos(it.x - lx, it.y - ly, it.extra || ''); wrap.append(e); };
        for (const it of ph.items || []) put(it);
        for (const b of ph.cards || []) {
          const v = document.createElement('i');
          v.className = 'bfx-veil';
          v.style.cssText = `width:${b.w.toFixed(1)}px;height:${b.h.toFixed(1)}px;margin:${(-b.h / 2).toFixed(1)}px 0 0 ${(-b.w / 2).toFixed(1)}px;background:${ph.cardCol || '#000'};transform:${K.pos(b.x - lx, b.y - ly)}`;
          wrap.append(v);
        }
        for (const it of ph.tops || []) put(it);
        K.play(wrap, [{ transform: K.pos(A.x, A.y), opacity: 1 }, { transform: K.pos(A.x, A.y), opacity: 1 }], { duration: ph.ms, easing: 'linear' });
      });
    }
    return t - delay;
  }
  // вспышка арены цветом после ударного кадра: один слой, только прозрачность
  function flashA(A, col, peak, ms, delay = 0) {
    if (K.lite) return;
    const wrap = el('bfx-w');
    wrap.style.cssText = `width:${A.w}px;height:${A.h.toFixed(1)}px;margin:${(-A.h / 2).toFixed(1)}px 0 0 ${-A.w / 2}px;background:${col}`;
    K.play(wrap, [{ transform: K.pos(A.x, A.y), opacity: 0 }, { transform: K.pos(A.x, A.y), opacity: peak, offset: 0.01 }, { transform: K.pos(A.x, A.y), opacity: 0 }], { duration: ms, delay, easing: 'ease-out' });
  }
  // картинка появляется на месте, стоит и уходит: s — размеры в ключах [старт, пик, покой, уход], rot — градусы так же
  // flip — зеркально по горизонтали
  function pop(name, at, w, hh, { s = [0.3, 1.12, 1, 1.3], rot = [0, 0, 0, 0], inMs = 90, hold = 200, out = 220, delay = 0, under = false, peak = 1, settle = 70, flip = false, life = null } = {}) {
    const all = inMs + settle + hold + out, f = (ms) => ms / all, tr = (i) => K.pos(at.x, at.y, `rotate(${rot[i]}deg) scale(${flip ? -s[i] : s[i]}, ${s[i]})`);
    // life { s, r, half } — на стоянке пульсирует (масштаб) и покачивается (градусы)
    const T = (k, j) => K.pos(at.x, at.y, `rotate(${rot[2] + (j % 2 ? -1 : 1) * (life.r || 0)}deg) scale(${(flip ? -1 : 1) * s[2] * (1 + (j % 2 ? 0 : life.s || 0))}, ${s[2] * (1 + (j % 2 ? 0 : life.s || 0))})`);
    K.play((under ? K.sprUnder : K.spr)(name, 0, { w, h: hh }), [
      { transform: tr(0), opacity: 0, easing: 'cubic-bezier(.1,.9,.2,1)' },
      { transform: tr(1), opacity: peak, offset: f(inMs), easing: 'ease-out' },
      { transform: tr(2), opacity: peak, offset: f(inMs + settle) },
      ...(life && !K.lite ? osc(inMs + settle, inMs + settle + hold, life.half || 140, f, (j) => T(0, j), () => peak) : []),
      { transform: tr(2), opacity: peak, offset: f(inMs + settle + hold), easing: 'ease-in' },
      { transform: tr(3), opacity: 0 },
    ], { duration: all, delay, easing: 'linear' });
  }
  // своя карта заряжается на время приёма: приседает (замах), поднимается, держится и возвращается
  const charge = (c, all, up = 12) => K.move(c, [
    { transform: 'none', easing: 'ease-out' },
    { transform: 'translateY(3px) scale(.96, .98)', offset: 90 / (all + 320), easing: 'cubic-bezier(.2,.9,.3,1.2)' },
    { transform: `translateY(${-up}px) scale(1.08)`, offset: 260 / (all + 320), easing: 'linear' },
    { transform: `translateY(${-up + 4}px) scale(1.05)`, offset: all / (all + 320), easing: 'ease-in-out' },
    { transform: 'none' },
  ], { duration: all + 320, easing: 'linear' });

  // ---- каркасы по способностям
  // «Звездопад»: мир (open) — удар по каждой сопернице на её событии abhit (hit возвращает, через сколько мс попадание) —
  // финал после последнего (close). S — сцена: место своей карты, ряд, арена, времена; её читают удары и финал.
  // Звуки: 'starfall@<карта>' (заявка), ':hit' (каждое попадание), ':end' (финал)
  const starScene = (card, L, { open, hit, close, lead = 640, gap = 170, gaps = null, tail = 520, power = 1.3 }) => {
    let S = null;
    const gapOf = (n) => gaps?.[n] ?? gap; // gaps — свои паузы после первого, второго… удара (ускоряющийся ритм)
    return {
      time: () => lead,
      run(c, { foes, next, onImpact }) {
        onImpact?.();
        const r = rowBox(foes?.());
        if (!r) return;
        const n = next.filter((x) => x.t === 'abhit').length || r.bs.length;
        let all = lead;
        for (let k = 0; k < n; k++) all += gapOf(k);
        S = { c, a: K.box(c), r, A: arena(), n, all, lead, gap, up: r.y < innerHeight / 2 };
        shade(L.dark, 0.9, all + tail + 260);
        charge(c, all);
        open(S);
        K.later(all + 70, () => {
          if (!K.layer) return;
          sfx('ab', `starfall@${card}:end`);
          close(S);
          K.haptic('heavy');
        });
      },
      hit: {
        gap: (n, more) => (more ? gapOf(n) : gapOf(n) + tail),
        run(from, to, { dmg, crit, final, onImpact, n }) {
          const d = K.box(to), at = hit(S || { a: d, r: null, A: arena(), n: 1, all: 0 }, d, n, to);
          K.later(at, () => { sfx('ab', `starfall@${card}:hit`); hitLite(to, { x: d.x, y: d.y - d.h }, { kind: L.kind, dmg, crit, final, onImpact, power }); });
          return at;
        },
      },
    };
  };

  // ================================================================= Люси — «Урано Метрия»
  const LUCY = { kind: 'o2-ft4', dark: '#060a2c', a: '#ffd67a', b: '#8fb0ff', veil: 'rgba(4, 7, 32, .78)', soft: '#ffe9b0' };
  const lucyArt = () => {
    const GOLD = '#ffd67a', GOLD_D = '#e59a2e', GOLD_L = '#fff2cc', SKY = '#bccbff';
    const planet = (g, x, y, r, base, dark, ring) => {
      const p = disc(x, y, r);
      if (ring) { g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.ellipse(x, y, r * 1.9, r * 0.5, -0.4, 0, TAU); g.stroke(); g.strokeStyle = ring; g.lineWidth = 1.8; g.stroke(); }
      inkFill(g, p, base, 3.4);
      inside(g, p, () => { g.fillStyle = dark; g.beginPath(); g.arc(x + r * 0.45, y + r * 0.4, r, 0, TAU); g.fill(); });
      g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.ellipse(x - r * 0.36, y - r * 0.4, r * 0.3, r * 0.16, -0.6, 0, TAU); g.fill();
    };
    const sky = T.make(480, 640, (g) => {
      const rnd = T.rng(88);
      const bg = g.createLinearGradient(0, 0, 0, 640);
      bg.addColorStop(0, '#04071f'); bg.addColorStop(0.55, '#0b1446'); bg.addColorStop(1, '#19297a');
      g.fillStyle = bg; g.fillRect(0, 0, 480, 640);
      // млечный путь — скринтоном по косой полосе
      const band = (x, y) => Math.max(0, 1 - Math.abs((x - 240) * 0.62 + (y - 330) * 0.78) / 160);
      tone(g, 0, 0, 480, 640, 9, '#2b3ea8', (x, y) => band(x, y) ** 0.8 * 3.7);
      tone(g, 4.5, 4, 480, 640, 9, '#6079ea', (x, y) => Math.max(0, band(x, y) - 0.5) * 5);
      for (let k = 0; k < 150; k++) {
        const x = rnd() * 480, y = rnd() * 640, r = 0.5 + rnd() * rnd() * 2.1;
        g.globalAlpha = 0.45 + rnd() * 0.55; g.fillStyle = k % 5 ? '#fff' : k % 2 ? '#ffe9a8' : '#a9c4ff';
        g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
      }
      g.globalAlpha = 1;
      // созвездия: тонкие линии и узлы-искры
      const figs = [[[36, 92], [84, 60], [132, 96], [176, 66], [214, 110]], [[300, 470], [352, 432], [404, 462], [440, 420]], [[60, 520], [112, 560], [96, 612]], [[330, 130], [382, 96], [428, 150], [396, 200], [338, 186], [330, 130]]];
      g.lineJoin = 'round'; g.lineCap = 'round';
      for (const f of figs) { g.strokeStyle = 'rgba(188,203,255,.5)'; g.lineWidth = 1.6; g.stroke(poly(f, false)); f.forEach(([x, y], i) => spark(g, x, y, i % 2 ? 15 : 11, i % 2 ? GOLD : '#fff')); }
      for (let k = 0; k < 16; k++) spark(g, 14 + rnd() * 452, 14 + rnd() * 612, 6 + rnd() * 12, k % 3 ? '#fff' : GOLD);
      planet(g, 404, 318, 15, '#ffc98a', '#e08a4e', '#ffe9c4');
      planet(g, 70, 262, 10, '#9fd6ff', '#5a8fd8');
      planet(g, 250, 590, 8, '#ffb0cf', '#d86a9a');
      planet(g, 228, 34, 7, '#d8ccff', '#8f7fe0');
      const v = g.createRadialGradient(240, 320, 150, 240, 320, 420);
      v.addColorStop(0, 'rgba(2,3,15,0)'); v.addColorStop(1, 'rgba(2,3,15,.62)');
      g.fillStyle = v; g.fillRect(0, 0, 480, 640);
    });
    // астрономический круг: два кольца с насечками, знаки по кругу, звезда из двух квадратов, светила на внутренней орбите
    const astro = T.make(512, 512, (g) => {
      const c = 256;
      g.translate(c, c); g.lineJoin = 'round'; g.lineCap = 'round';
      const ring = (r, w, col, ink = w + 5) => { g.strokeStyle = INK; g.lineWidth = ink; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); };
      ring(238, 7, GOLD); ring(204, 3, GOLD_L, 7); ring(150, 4.5, GOLD); ring(96, 2.2, SKY, 6);
      for (const [w, col] of [[5.4, INK], [2.2, GOLD_L]]) {
        g.strokeStyle = col; g.lineWidth = w;
        for (let k = 0; k < 72; k++) { const a = (k / 72) * TAU, r0 = k % 6 ? 216 : 208; g.beginPath(); g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); g.lineTo(Math.cos(a) * 230, Math.sin(a) * 230); g.stroke(); }
      }
      for (const off of [0, Math.PI / 4]) {
        const sq = poly([0, 1, 2, 3].map((k) => [Math.cos(off + (k * Math.PI) / 2) * 150, Math.sin(off + (k * Math.PI) / 2) * 150]));
        inkLine(g, sq, GOLD, 2.8, 7);
      }
      for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU + 0.13; spark(g, Math.cos(a) * 177, Math.sin(a) * 177, k % 3 ? 15 : 24, k % 3 ? '#fff' : GOLD, 3.4, a); }
      g.setLineDash([10, 12]); g.strokeStyle = SKY; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 122, 0, TAU); g.stroke(); g.setLineDash([]);
      for (const [a, r, base, dark] of [[0.5, 9, '#ffc98a', '#e08a4e'], [2.3, 7, '#9fd6ff', '#5a8fd8'], [4.1, 8, '#ffb0cf', '#d86a9a'], [5.4, 6, '#d8ccff', '#8f7fe0']]) planet(g, Math.cos(a) * 122, Math.sin(a) * 122, r, base, dark);
    });
    // комета головой вправо (середина головы — 252, 42): три вложенных хвоста, голова со вспышкой
    const comet = (outer, mid) => T.make(300, 84, (g) => {
      g.lineJoin = 'round';
      const tail = (y0, x0) => new Path2D(`M252 ${42 - y0}C190 ${42 - y0 * 0.92} 100 ${42 - y0 * 0.34} ${x0} 42C100 ${42 + y0 * 0.34} 190 ${42 + y0 * 0.92} 252 ${42 + y0}Z`);
      inkFill(g, tail(25, 6), outer, 6);
      g.fillStyle = mid; g.fill(tail(16, 50));
      g.fillStyle = '#fff'; g.fill(tail(8, 104));
      g.strokeStyle = '#fff'; g.lineWidth = 2.2; g.lineCap = 'round';
      for (const [x0, x1, y] of [[40, 120, 12], [84, 170, 74], [150, 206, 6]]) { g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); }
      spark(g, 252, 42, 78, mid, 5.5);
      inkFill(g, disc(252, 42, 19), '#fff', 5);
      g.fillStyle = mid; g.beginPath(); g.arc(256, 46, 12, 0, TAU); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(250, 39, 9, 0, TAU); g.fill();
    });
    // новая звезда: восемь лучей, растр кольцом
    const nova = T.make(320, 320, (g) => {
      const c = 160;
      tone(g, 0, 0, 320, 320, 11, GOLD, (x, y) => { const d = Math.hypot(x - c, y - c) / 150; return d > 1 || d < 0.42 ? 0 : (1 - d) * 6; });
      const big = starN(c, c, 4, 20, 152), small = starN(c, c, 4, 16, 96, -Math.PI / 4);
      g.lineJoin = 'round';
      g.strokeStyle = INK; g.lineWidth = 9; g.stroke(big); g.stroke(small);
      g.fillStyle = GOLD; g.fill(big); g.fillStyle = GOLD_D; g.fill(small); g.fillStyle = GOLD; g.fill(starN(c, c, 4, 12, 70, -Math.PI / 4));
      g.fillStyle = '#fff'; g.fill(starN(c, c, 4, 11, 104)); g.fill(disc(c, c, 26));
    });
    const dust = T.make(320, 240, (g) => {
      const rnd = T.rng(31);
      for (let k = 0; k < 34; k++) { g.fillStyle = k % 3 ? '#fff' : GOLD; g.globalAlpha = 0.5 + rnd() * 0.5; g.beginPath(); g.arc(8 + rnd() * 304, 8 + rnd() * 224, 0.8 + rnd() * 1.8, 0, TAU); g.fill(); }
      g.globalAlpha = 1;
      for (let k = 0; k < 22; k++) spark(g, 14 + rnd() * 292, 14 + rnd() * 212, 7 + rnd() * 13, k % 3 ? '#fff' : GOLD, k % 4 ? 0 : 2.6);
    });
    const link = T.make(256, 28, (g) => {
      g.lineCap = 'round';
      for (const [w, col] of [[8, INK], [3.4, SKY]]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(14, 14); g.lineTo(242, 14); g.stroke(); }
      spark(g, 14, 14, 24, GOLD, 3.2); spark(g, 242, 14, 24, GOLD, 3.2);
    });
    const orb = T.make(64, 64, (g) => { spark(g, 32, 32, 60, GOLD, 4); inkFill(g, disc(32, 32, 11), '#fff', 4); g.fillStyle = GOLD_L; g.beginPath(); g.arc(34, 34, 6, 0, TAU); g.fill(); });
    return {
      'o2-ft4-sky': PIC('ft-4', 'o2-ft4-sky'), 'o2-ft4-astro': PIC('ft-4', 'o2-ft4-astro'), 'o2-ft4-nova': PIC('ft-4', 'o2-ft4-nova'), 'o2-ft4-nova-k': PIC('ft-4', 'o2-ft4-nova-k'), 'o2-ft4-nova-w': PIC('ft-4', 'o2-ft4-nova-w'), 'o2-ft4-dust': dust, 'o2-ft4-link': link, 'o2-ft4-orb': orb,
      'o2-ft4-comet0': PIC('ft-4', 'o2-ft4-comet0'), 'o2-ft4-comet1': PIC('ft-4', 'o2-ft4-comet1'), 'o2-ft4-comet2': PIC('ft-4', 'o2-ft4-comet2'),
      ...hitKit(LUCY.kind, GOLD, ['star', 'spark', 'dot'], 301),
    };
  };
  // комета летит в точку d сверху слева; under — дальняя, за картами (звёздный дождь), мельче и бледнее
  const lucyComet = (d, n, under, delay) => {
    const from = { x: d.x - d.w * (1.25 + (n % 3) * 0.3), y: d.y - d.h * (1.75 - (n % 2) * 0.25) };
    const ang = Math.atan2(d.y - from.y, d.x - from.x), w = d.w * (under ? 2 : 3), hh = w * (84 / 300), back = -w * 0.34;
    const tr = (u, s) => K.pos(from.x + (d.x - from.x) * u, from.y + (d.y - from.y) * u, `rotate(${ang.toFixed(3)}rad) translateX(${back.toFixed(1)}px) scale(${s})`);
    K.play((under ? K.sprUnder : K.spr)(`o2-ft4-comet${n % 3}`, 0, { w, h: hh }), [
      { transform: tr(0, 0.7), opacity: 0, easing: 'cubic-bezier(.5,0,.9,.6)' },
      { transform: tr(0.12, 0.9), opacity: under ? 0.7 : 1, offset: 0.16, easing: 'cubic-bezier(.5,0,.9,.6)' },
      { transform: tr(under ? 1.5 : 1, 1.1), opacity: under ? 0.7 : 1, offset: 0.82, easing: 'ease-out' },
      { transform: tr(under ? 1.7 : 1.02, 0.5), opacity: 0 },
    ], { duration: under ? 300 : 210, delay, easing: 'linear' });
  };
  const lucy = starScene('ft-4', LUCY, {
    lead: 580, gap: 170,
    open(S) {
      const { a, r, A, all } = S;
      world('o2-ft4-sky', A, all + 700, { dx: -16, dy: 20 });
      // звёздный дождь за картами — пока идут удары
      if (!K.lite) for (let k = 0; k < 4; k++) lucyComet({ x: A.x + (((k * 3) % 4) / 3 - 0.5) * A.w * 0.9, y: A.y + ((k * 3) % 5 - 2) * A.h * 0.12, w: r.w, h: r.h }, k + 1, true, S.lead - 180 + k * ((all - S.lead + 240) / 4));
      // фокус на её карте, огоньки уходят в небо
      K.linesAt(a, LUCY.kind, Math.hypot(a.w, a.h) * 1.9, { dur: 300, delay: 60, inward: true });
      K.htAt(a, LUCY.kind, Math.hypot(a.w, a.h) * 1.5, { dur: 620, delay: 120, under: true });
      [-1, 0, 1].forEach((k, i) => {
        const to = { x: r.x + k * r.W * 0.3, y: r.y + (S.up ? -r.h * 0.2 : -r.h * 0.9) }, from = { x: a.x + k * a.w * 0.22, y: a.top + a.h * 0.2 };
        const pts = K.arc(from, to, k * 30 + (a.x < to.x ? -18 : 18), 5);
        K.play(K.spr('o2-ft4-orb', 34), pts.map((p, j) => ({ transform: K.pos(p.x, p.y, `scale(${[0.4, 1, 0.9, 0.7, 0.2][j]})`), opacity: j === 0 || j === 4 ? 0 : 1 })), { duration: 420, delay: 140 + i * 55, easing: 'cubic-bezier(.3,0,.3,1)' });
      });
      // астрономический круг за рядом соперниц: раскручивается, медленно идёт и расходится
      const D = r.W * 1.18, T2 = all + 380, f = (ms) => ms / T2, R = (deg, s) => K.pos(r.x, r.y, `rotate(${deg}deg) scale(${s})`);
      K.play(K.sprUnder('o2-ft4-astro', D), [
        { transform: R(-70, 0.45), opacity: 0, easing: 'cubic-bezier(.16,1,.3,1)' },
        { transform: R(0, 1), opacity: 1, offset: f(520), easing: 'linear' },
        { transform: R(26, 1.02), opacity: 1, offset: f(all + 60), easing: 'ease-in' },
        { transform: R(40, 1.3), opacity: 0 },
      ], { duration: T2, delay: 160, easing: 'linear' });
    },
    hit(S, d, n) {
      // комета по косой, каждая своего цвета и под своим углом
      lucyComet(d, n, false, 0);
      pop('o2-ft4-nova', d, d.h * 1.25, d.h * 1.25, { delay: 170, s: [0.25, 1.1, 0.96, 1.5], rot: [0, 16, 22, 40], inMs: 60, hold: 90, out: 200 });
      return 170;
    },
    close(S) {
      const { r, A } = S, N = r.W * 1.5;
      // ударный кадр: светлый с тёмной звездой, потом тёмный со светлой
      const item = (name) => ({ name, x: r.x, y: r.y, w: N, h: N, extra: 'rotate(8deg)' });
      const t = strike(A, [
        { bg: '#fff7dc', ms: 50, items: [item('o2-ft4-nova-k')], cards: r.bs, cardCol: '#0a1238' },
        { bg: '#0a1238', ms: 50, items: [item('o2-ft4-nova-w')], cards: r.bs, cardCol: '#fff7dc' },
      ]) || 0;
      K.later(t, () => {
        if (!K.layer) return;
        flashA(A, '#fff7dc', 0.5, 200);
        K.shake(10, 420);
        // звезда встаёт за рядом: цифры урона и карты остаются поверх
        pop('o2-ft4-nova', r, N * 0.92, N * 0.92, { s: [0.7, 1.08, 1, 1.35], rot: [8, 14, 18, 30], inMs: 60, hold: 110, out: 260, under: true });
        K.shockAt({ x: r.x, y: r.y }, LUCY.kind, { from: 0.3, to: 1.3, size: r.W * 1.2, dur: 600, flat: 0.44 });
        // линии созвездия между соперницами
        r.bs.slice(1).forEach((b, i) => {
          const p = r.bs[i], L = b.x - p.x, mid = K.pos((p.x + b.x) / 2, p.y - p.h * 0.18 + (i % 2 ? 10 : -4), `rotate(${i % 2 ? 4 : -4}deg)`);
          K.play(K.spr('o2-ft4-link', 0, { w: L, h: Math.max(16, L * 0.11) }), [{ transform: `${mid} scale(.2, 1)`, opacity: 0 }, { transform: `${mid} scale(1, 1)`, opacity: 1, offset: 0.3 }, { transform: `${mid} scale(1, 1)`, opacity: 1, offset: 0.7 }, { transform: `${mid} scale(1.04, 1)`, opacity: 0 }], { duration: 560, delay: 60 + i * 50, easing: 'ease-out' });
        });
        // звёздная пыль опускается
        if (!K.lite) [0, 1].forEach((k) => K.play(K.spr('o2-ft4-dust', 0, { w: r.W * 1.1, h: r.W * 0.82 }), [
          { transform: K.pos(r.x + (k ? 14 : -10), r.y - r.h * 0.5, `scale(${k ? -1 : 1}, 1)`), opacity: 0 },
          { transform: K.pos(r.x + (k ? 10 : -6), r.y - r.h * 0.3, `scale(${k ? -1 : 1}, 1)`), opacity: 1, offset: 0.25 },
          { transform: K.pos(r.x, r.y + r.h * 0.25, `scale(${k ? -1 : 1}, 1)`), opacity: 0 },
        ], { duration: 760 + k * 140, delay: 80 + k * 90, easing: 'linear' }));
      });
    },
  });

  // «Бунт»: мир (open) — захват каждой соперницы на её событии Смущения (seize) — финал (close) через hold мс после
  // последнего. Звуки: 'riot@<карта>' (заявка), ':hold' (каждый захват), ':break' (финал)
  const riotScene = (card, L, { open, seize, close, lead = 820, gap = 90, hold = 260, tail = 620 }) => {
    let S = null;
    return {
      time: () => lead,
      run(c, { foes, next, onImpact }) {
        onImpact?.();
        const els = (foes?.() || []).filter((e) => live(e) && !e.classList.contains('ux-away')), r = rowBox(els);
        if (!r) return;
        const n = next.filter((x) => x.t === 'stun').length || r.bs.length, all = lead + gap * n;
        S = { c, a: K.box(c), r, els, A: arena(), n, all, lead, gap, hold, end: all + hold, t0: now(), up: r.y < innerHeight / 2 };
        shade(L.dark, 0.9, all + hold + tail + 200);
        charge(c, all + hold);
        open(S);
        K.later(all + hold, () => { if (!K.layer) return; sfx('ab', `riot@${card}:break`); close(S); K.haptic('heavy'); });
      },
      ev: {
        stun(o) {
          o.onImpact?.();
          const d = K.box(o.to);
          sfx('ab', `riot@${card}:hold`);
          seize(S || { a: d, r: null, A: arena(), n: 1, all: 0 }, d, o);
          K.number(o.to, $t('Смущение'), 'stun', { delay: 60, dy: o.n % 2 ? -22 : 0 });
          return o.more ? gap : hold + tail;
        },
      },
    };
  };
  // упавшая снова на подиуме: силуэт сходит сверху вниз, карта мягко встаёт, кольцо цвета приёма, «+N»
  const standUp = (S, o, L, card) => {
    const d = K.box(o.to);
    ghost(d, '#fff', [
      { transform: P(d), opacity: 0.95, easing: 'ease-in' },
      { transform: K.pos(d.x, d.y + d.h * 0.3, 'scale(1, .4)'), opacity: 0.85, offset: 0.6 },
      { transform: K.pos(d.x, d.bottom - 2, 'scale(1, .03)'), opacity: 0 },
    ], { duration: 240, easing: 'linear' });
    sfx('ab', `revive@${card}:up`);
    K.move(o.to, [{ transform: 'translateY(-7px) scale(1.04)' }, { transform: 'translateY(0) scale(1.05, .95)', offset: 0.5, easing: 'ease-out' }, { transform: 'none' }], { duration: 420, easing: 'ease-in' });
    K.shockAt(d, L.kind, { from: 0.5, to: 1.45, size: Math.max(d.w, d.h) * 1.1, dur: 480 });
    if (!K.lite) K.debrisAt(d, L.kind, Math.max(d.w, d.h) * 1.4, false, 60, true);
    K.later(200, () => { if (!K.layer) return; if (live(o.to) && o.amt) K.number(o.to, o.amt, 'heal'); K.haptic('medium'); });
    return 720;
  };
  // «Воскрешение»: мир и сборка силуэта на месте упавшей (open, lead мс) — карта встаёт на событии revive (up)
  const reviveScene = (card, L, { open, lead = 1400, up = standUp }) => {
    let S = null;
    return {
      time: () => lead,
      run(c, { next, slot, allies, onImpact }) {
        onImpact?.();
        const d = fallenSpot(next, slot, allies);
        if (!d) return;
        S = { c, a: K.box(c), d, A: arena(), lead };
        shade(L.dark, 0.9, lead + 900);
        charge(c, lead + 100, 8);
        open(S);
      },
      ev: { revive: (o) => up(S, o, L, card) },
    };
  };
  // «Купол»: мир и главный удар (open, lead мс; итог боя применяется на ударе) — щит на каждой своей карте на её
  // событии shield; trace — рисунок следа на картах, пока щит держится, end — след сошёл
  const domeScene = (card, L, { open, lead = 900, trace, end }) => {
    let S = null;
    return {
      time: () => lead,
      run(c, { allies, onImpact }) {
        const r = rowBox(allies?.());
        if (!r) { onImpact?.(); return; }
        S = { c, a: K.box(c), r, A: arena(), lead, up: r.y < innerHeight / 2 };
        shade(L.dark, 0.88, lead + 900);
        charge(c, lead, 8);
        open(S);
        K.later(lead - 10, () => onImpact?.());
      },
      ev: {
        shield(o) {
          o.onImpact?.();
          const d = K.box(o.to);
          K.htAt(d, L.kind, Math.hypot(d.w, d.h) * 1.1, { dur: 420, under: true });
          K.move(o.to, [{ transform: 'none' }, { transform: 'translateY(-5px) scale(1.05)', offset: 0.4 }, { transform: 'translateY(1px) scale(.99)', offset: 0.75 }, { transform: 'none' }], { duration: 320, easing: 'ease-out' });
          K.number(o.to, o.amt || o.text, 'shield');
          return o.more ? 70 : 420;
        },
      },
      trace, end,
    };
  };
  // то, что сыплется сверху (снег, пепел, пыль): две копии одной картинки плывут вниз за картами
  const fall = (name, A, ms, { drift = 40, peak = 0.9, n = 2, under = true } = {}) => {
    if (K.lite) return;
    for (let k = 0; k < n; k++) {
      const w = A.w * 0.95, hh = w * 0.75, x0 = A.x + (k ? drift : -drift * 0.6), y0 = A.y - A.h * 0.34 + k * A.h * 0.2, flip = k % 2 ? 'scale(-1, 1)' : '';
      K.play((under ? K.sprUnder : K.spr)(name, 0, { w, h: hh }), [
        { transform: K.pos(x0, y0, flip), opacity: 0 },
        { transform: K.pos(x0 - drift * 0.15, y0 + A.h * 0.07, flip), opacity: peak, offset: 0.14 },
        { transform: K.pos(x0 - drift * 0.85, y0 + A.h * 0.4, flip), opacity: peak, offset: 0.84 },
        { transform: K.pos(x0 - drift, y0 + A.h * 0.47, flip), opacity: 0 },
      ], { duration: ms, delay: k * 120, easing: 'linear' });
    }
  };
  // крупные куски разлетаются от точки: вверх и в стороны, с вращением, потом падают (одна длительность у всех)
  const chunks = (name, at, n, { size = 44, reach = 150, dur = 640, delay = 0, up = 1 } = {}) => {
    for (let k = 0; k < (K.lite ? Math.ceil(n / 2) : n); k++) {
      const a = -Math.PI / 2 + ((k + 0.5) / n - 0.5) * Math.PI * 1.5, far = reach * (0.7 + ((k * 37) % 10) / 16), s = size * (0.7 + ((k * 53) % 10) / 14), spin = (k % 2 ? 1 : -1) * (160 + ((k * 29) % 9) * 22);
      const x1 = at.x + Math.cos(a) * far, y1 = at.y + Math.sin(a) * far * 0.8 * up;
      K.play(K.spr(name, 0, { w: s, h: s * 1.5 }), [
        { transform: K.pos(at.x, at.y, 'rotate(0deg) scale(.4)'), opacity: 1, easing: 'cubic-bezier(.1,.8,.3,1)' },
        { transform: K.pos(x1, y1, `rotate(${(spin * 0.6).toFixed(0)}deg) scale(1)`), opacity: 1, offset: 0.5, easing: 'cubic-bezier(.5,0,.9,.5)' },
        { transform: K.pos(x1 + Math.cos(a) * far * 0.22, y1 + far * 0.55, `rotate(${spin}deg) scale(.85)`), opacity: 0 },
      ], { duration: dur, delay, easing: 'linear' });
    }
  };

  // ================================================================= Рукия — «Первый танец: Белая луна»
  const RUKIA = { kind: 'o2-bl5', dark: '#040a1c', a: '#bfe6ff', b: '#ffffff', veil: 'rgba(3, 8, 24, .8)', soft: '#cfeeff' };
  const rukiaArt = () => {
    const L = '#f4fbff', M = '#bfe6ff', D = '#7fb3e0', DD = '#4f86c6', NAVY = '#071433';
    // гранёный кристалл: основание в (x, y0), ширина w, высота hh, наклон вершины lean; грани — свет, основа, тень
    const crystal = (g, x, y0, w, hh, lean, [c1, c2, c3] = [L, M, D], k = 1) => {
      const top = y0 - hh, sh = Math.min(hh * 0.22, w * 0.95), tip = [x + lean, top];
      const body = poly([[x - w / 2, y0], [x - w / 2 + lean * 0.3, top + sh], tip, [x + w / 2 + lean * 0.3, top + sh * 0.8], [x + w / 2, y0]]);
      const r1 = [[x + w * 0.17, y0], [x + w * 0.17 + lean * 0.5, top + sh * 0.92], tip], r0 = [[x - w * 0.15, y0], [x - w * 0.15 + lean * 0.5, top + sh * 1.1], tip];
      inkFill(g, body, c2, 6 * k);
      inside(g, body, () => {
        g.fillStyle = c3; g.fill(poly([...r1, [x + w, top], [x + w, y0]]));
        g.fillStyle = c1; g.fill(poly([...r0, [x - w, top], [x - w, y0]]));
        g.fillStyle = '#fff'; g.fillRect(x - w * 0.37 + lean * 0.2, top + sh * 1.6, Math.max(2, w * 0.055), hh * 0.46);
        g.fillRect(x + w * 0.02 + lean * 0.3, top + sh * 1.9, Math.max(1.5, w * 0.03), hh * 0.2);
      });
      g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 2 * k;
      g.stroke(poly(r1, false)); g.stroke(poly(r0, false));
      g.lineWidth = 3 * k; g.stroke(body);
    };
    const night = T.make(480, 640, (g) => {
      const rnd = T.rng(57);
      const bg = g.createLinearGradient(0, 0, 0, 640);
      bg.addColorStop(0, '#020613'); bg.addColorStop(0.5, '#0a1c40'); bg.addColorStop(1, '#1b3d74');
      g.fillStyle = bg; g.fillRect(0, 0, 480, 640);
      // морозная дымка у земли — скринтоном
      tone(g, 0, 300, 480, 640, 10, '#3f6fb4', (x, y) => Math.max(0, (y - 330) / 310) ** 1.3 * 4.2);
      tone(g, 5, 420, 480, 640, 10, '#8fbcec', (x, y) => Math.max(0, (y - 470) / 170) ** 1.6 * 3.6);
      // холодные лучи сверху
      g.globalAlpha = 0.07; g.fillStyle = '#cfe6ff';
      for (const [x, w] of [[60, 50], [190, 90], [330, 60], [420, 36]]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + w, 0); g.lineTo(x + w * 1.6 + 40, 640); g.lineTo(x - w * 0.4 + 40, 640); g.closePath(); g.fill(); }
      g.globalAlpha = 1;
      for (let k = 0; k < 120; k++) { g.globalAlpha = 0.35 + rnd() * 0.6; g.fillStyle = '#fff'; g.beginPath(); g.arc(rnd() * 480, rnd() * 640, 0.6 + rnd() * rnd() * 2.6, 0, TAU); g.fill(); }
      g.globalAlpha = 1;
      const v = g.createRadialGradient(240, 320, 160, 240, 320, 430);
      v.addColorStop(0, 'rgba(1,3,10,0)'); v.addColorStop(1, 'rgba(1,3,10,.6)');
      g.fillStyle = v; g.fillRect(0, 0, 480, 640);
    });
    const moon = T.make(400, 400, (g) => {
      const c = 200, body = disc(c, c, 172);
      tone(g, 0, 0, 400, 400, 10, '#e6f4ff', (x, y) => { const d = Math.hypot(x - c, y - c); return d < 176 || d > 198 ? 0 : (198 - d) / 22 * 3.2; });
      inkFill(g, body, '#f7fcff', 7);
      inside(g, body, () => {
        g.fillStyle = '#d2e8fb'; g.beginPath(); g.arc(c + 52, c + 44, 172, 0, TAU); g.fill();
        g.fillStyle = '#f7fcff'; g.beginPath(); g.arc(c - 26, c - 22, 150, 0, TAU); g.fill();
        tone(g, 0, 0, 400, 400, 9, '#a9cdf0', (x, y) => { const d = Math.hypot(x - (c - 26), y - (c - 22)); return d < 150 ? 0 : Math.min(3.4, (d - 150) / 14); });
        for (const [x, y, rx, ry] of [[140, 150, 30, 22], [236, 110, 18, 13], [250, 226, 38, 27], [150, 262, 22, 16], [296, 170, 14, 10]]) {
          g.fillStyle = '#c4dcf4'; g.beginPath(); g.ellipse(x, y, rx, ry, -0.4, 0, TAU); g.fill();
          g.fillStyle = '#e4f1fd'; g.beginPath(); g.ellipse(x - 3, y - 3, rx * 0.74, ry * 0.7, -0.4, 0, TAU); g.fill();
        }
      });
      g.strokeStyle = INK; g.lineWidth = 3; g.stroke(body);
    });
    // круг на земле (эллипс): белая линия в туши, внутренний круг и насечки
    const ring = T.make(512, 132, (g) => {
      const e = (rx, ry, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.ellipse(256, 66, rx, ry, 0, 0, TAU); g.stroke(); };
      g.fillStyle = 'rgba(230,247,255,.24)'; g.beginPath(); g.ellipse(256, 66, 240, 52, 0, 0, TAU); g.fill();
      e(240, 52, 15, INK); e(240, 52, 9, '#fff'); e(204, 42, 7, INK); e(204, 42, 3, M);
      g.lineCap = 'round';
      for (const [w, col] of [[6, INK], [2.6, L]]) { g.strokeStyle = col; g.lineWidth = w; for (let k = 0; k < 24; k++) { const a = (k / 24) * TAU, c = Math.cos(a), s = Math.sin(a); g.beginPath(); g.moveTo(256 + c * 212, 66 + s * 44); g.lineTo(256 + c * 230, 66 + s * 49.5); g.stroke(); } }
    });
    // колонна: дальний ряд кристаллов темнее и выше, ближний — светлее; у основания иней
    const pillar = T.make(520, 640, (g) => {
      const back = [L, '#a8d8f7', DD];
      for (const [x, w, hh, lean] of [[66, 50, 430, -8], [150, 74, 566, 7], [254, 100, 632, 0], [356, 78, 584, -7], [446, 54, 446, 10]]) crystal(g, x, 646, w, hh, lean, back);
      for (const [x, w, hh, lean] of [[30, 46, 236, -10], [106, 58, 330, 8], [198, 62, 396, -6], [304, 64, 414, 6], [396, 58, 344, -8], [482, 48, 250, 12]]) crystal(g, x, 646, w, hh, lean);
      tone(g, 0, 560, 520, 640, 9, '#fff', (x, y) => Math.max(0, (y - 566) / 74) * 3.8);
      for (const [x, y, s] of [[92, 250, 22], [262, 120, 30], [384, 210, 20], [180, 420, 16], [330, 470, 18], [452, 360, 14]]) spark(g, x, y, s, '#fff', 3);
    });
    // иней на карте: бледная плёнка со скошенным бликом, кристаллы по углам
    const frost = T.make(200, 300, (g) => {
      const box = new Path2D(); box.roundRect(3, 3, 194, 294, 22);
      inside(g, box, () => {
        g.fillStyle = 'rgba(206,236,255,.66)'; g.fillRect(0, 0, 200, 300);
        g.fillStyle = 'rgba(255,255,255,.5)'; g.fill(poly([[-10, 210], [120, -10], [164, -10], [-10, 280]])); g.fill(poly([[120, 310], [210, 150], [210, 196], [150, 310]]));
        for (const [x, y0, w, hh, lean] of [[18, 306, 34, 112, 10], [50, 306, 26, 70, -6], [182, 306, 34, 96, -10], [150, 306, 24, 60, 6], [100, 306, 22, 44, 0]]) crystal(g, x, y0, w, hh, lean, [L, M, D], 0.7);
        g.save(); g.translate(200, 0); g.rotate(Math.PI); for (const [x, y0, w, hh, lean] of [[16, 6, 30, 86, 8], [176, 6, 32, 104, -8], [48, 6, 22, 52, -4]]) crystal(g, x, y0, w, hh, lean, [L, M, D], 0.7); g.restore();
      });
      g.strokeStyle = INK; g.lineWidth = 6; g.stroke(box); g.strokeStyle = '#fff'; g.lineWidth = 2.6; g.stroke(box);
      for (const [x, y, s] of [[60, 96, 22], [140, 150, 16], [84, 204, 14]]) spark(g, x, y, s, '#fff', 3);
    });
    // осколок льда: гранёный клин (остриём вверх)
    const shardAt = (g, x, y, len, w, rot) => {
      g.save(); g.translate(x, y); g.rotate(rot);
      const body = poly([[0, -len / 2], [w / 2, -len * 0.08], [w * 0.2, len / 2], [-w * 0.3, len * 0.4], [-w / 2, -len * 0.02]]);
      inkFill(g, body, M, 5);
      inside(g, body, () => { g.fillStyle = L; g.fill(poly([[0, -len / 2], [-w, -len / 2], [-w, len], [-w * 0.05, len / 2]])); g.fillStyle = D; g.fill(poly([[0, -len / 2], [w * 0.2, len / 2], [w, len], [w, 0]])); });
      g.strokeStyle = INK; g.lineWidth = 2; g.stroke(poly([[0, -len / 2], [-w * 0.05, len / 2]], false)); g.lineWidth = 2.6; g.stroke(body);
      g.restore();
    };
    const shards = T.make(480, 480, (g) => {
      const rnd = T.rng(141);
      for (let k = 0; k < 20; k++) { const a = (k / 20) * TAU + (rnd() - 0.5) * 0.3, r = 76 + rnd() * 118; shardAt(g, 240 + Math.cos(a) * r, 240 + Math.sin(a) * r, 46 + rnd() * 62, 16 + rnd() * 20, a + Math.PI / 2 + (rnd() - 0.5) * 0.7); }
      for (let k = 0; k < 14; k++) { const a = rnd() * TAU, r = 40 + rnd() * 180; spark(g, 240 + Math.cos(a) * r, 240 + Math.sin(a) * r, 8 + rnd() * 12, '#fff', 2.6); }
    });
    const chunk = T.make(96, 144, (g) => shardAt(g, 48, 72, 128, 64, 0.12));
    // трещина по колонне: ломаные от середины, белые в туши
    const crack = T.make(520, 640, (g) => {
      const rnd = T.rng(9), paths = [];
      for (let k = 0; k < 8; k++) {
        let a = (k / 8) * TAU + (rnd() - 0.5) * 0.5, x = 260, y = 380;
        const pts = [[x, y]];
        for (let i = 0; i < 6; i++) { a += (rnd() - 0.5) * 1.1; const len = 34 + rnd() * 46; x += Math.cos(a) * len; y += Math.sin(a) * len * 1.25; pts.push([x, y]); if (i === 2) paths.push(poly([[x, y], [x + Math.cos(a + 0.9) * 44, y + Math.sin(a + 0.9) * 50]], false)); }
        paths.push(poly(pts, false));
      }
      g.lineJoin = 'round'; g.lineCap = 'round';
      for (const p of paths) { g.strokeStyle = INK; g.lineWidth = 9; g.stroke(p); }
      for (const p of paths) { g.strokeStyle = '#fff'; g.lineWidth = 3.4; g.stroke(p); }
      inkFill(g, starN(260, 380, 6, 9, 30, 0.3), '#fff', 5);
    });
    const snow = T.make(320, 240, (g) => {
      const rnd = T.rng(77);
      for (let k = 0; k < 46; k++) { g.globalAlpha = 0.45 + rnd() * 0.55; g.fillStyle = '#fff'; g.beginPath(); g.arc(6 + rnd() * 308, 6 + rnd() * 228, 1 + rnd() * 2.6, 0, TAU); g.fill(); }
      g.globalAlpha = 1; g.strokeStyle = '#fff'; g.lineWidth = 1.8; g.lineCap = 'round';
      for (let k = 0; k < 9; k++) { const x = 18 + rnd() * 284, y = 18 + rnd() * 204, s = 5 + rnd() * 6; for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI + 0.3; g.beginPath(); g.moveTo(x - Math.cos(a) * s, y - Math.sin(a) * s); g.lineTo(x + Math.cos(a) * s, y + Math.sin(a) * s); g.stroke(); } }
    });
    return {
      'o2-bl5-night': PIC('bleach-5', 'o2-bl5-night'), 'o2-bl5-moon': PIC('bleach-5', 'o2-bl5-moon'), 'o2-bl5-ring': PIC('bleach-5', 'o2-bl5-ring'), 'o2-bl5-pillar': PIC('bleach-5', 'o2-bl5-pillar'), 'o2-bl5-pillar-w': PIC('bleach-5', 'o2-bl5-pillar-w'), 'o2-bl5-pillar-k': PIC('bleach-5', 'o2-bl5-pillar-k'),
      'o2-bl5-frost': frost, 'o2-bl5-shards': PIC('bleach-5', 'o2-bl5-shards'), 'o2-bl5-chunk': chunk, 'o2-bl5-crack': crack, 'o2-bl5-snow': snow,
      ...hitKit(RUKIA.kind, M, ['shard', 'diamond', 'dot'], 521),
    };
  };
  const rukia = riotScene('bleach-5', RUKIA, {
    lead: 800, gap: 90, hold: 280, tail: 720,
    open(S) {
      const { r, A, end } = S; // end — когда колонна рассыплется
      world('o2-bl5-night', A, end + 780, { dx: 10, dy: 26 });
      fall('o2-bl5-snow', A, end + 760, { drift: 36 });
      // белая луна встаёт за рядом
      const D = r.W * 0.94, my = r.y - r.h * 0.16, T1 = end + 300, f1 = (ms) => ms / T1;
      K.play(K.sprUnder('o2-bl5-moon', D), [
        { transform: K.pos(r.x, my + 30, 'scale(.7)'), opacity: 0, easing: 'cubic-bezier(.2,.8,.3,1)' },
        { transform: K.pos(r.x, my, 'scale(1)'), opacity: 1, offset: f1(440), easing: 'linear' },
        { transform: K.pos(r.x, my - 6, 'scale(1.02)'), opacity: 1, offset: f1(end), easing: 'ease-in' },
        { transform: K.pos(r.x, my - 6, 'scale(1.22)'), opacity: 0 },
      ], { duration: T1, easing: 'linear' });
      // круг на земле: линия обегает ряд и загорается
      const gw = r.W * 1.3, gh = gw * (132 / 512), gy = r.bottom + 4;
      drawOn('o2-bl5-ring', { x: r.x, y: gy }, gw, gh, { dir: 'r', delay: 150, dur: 300, hold: end - 450, out: 160, under: true, ease: 'cubic-bezier(.4,0,.2,1)', life: { o: 0.3, s: 0.02, period: 760 } });
      K.later(470, () => { if (K.layer) K.shockAt({ x: r.x, y: gy }, RUKIA.kind, { from: 0.92, to: 1.16, size: gw * 0.95, dur: 320, flat: 0.25 }); });
      // колонна льда растёт из круга снизу вверх и стоит до финала
      const pw = r.W * 1.22, ph = Math.min(pw * (640 / 520), r.h * 2.8);
      S.pillar = { x: r.x, y: r.bottom + 12 - ph / 2, w: pw, h: ph };
      drawOn('o2-bl5-pillar', S.pillar, pw, ph, { dir: 'u', delay: 560, dur: 190, hold: end - 750, out: 0, under: true, ease: 'cubic-bezier(.1,.8,.2,1)', life: { s: 0.012, o: 0.08, period: 1100, origin: '50% 100%' } });
      glints(S.pillar, 780, end - 160, { every: 150, size: 26 });
      K.later(600, () => { if (K.layer) { K.shake(6, 240); sfx('ab', 'riot@bleach-5:ice'); K.haptic('medium'); } });
      // карты внутри белеют и покрываются инеем
      r.bs.forEach((b, i) => {
        ghost(b, '#fff', [{ transform: P(b), opacity: 0 }, { transform: P(b), opacity: 0.92, offset: 0.3 }, { transform: P(b), opacity: 0 }], { duration: 280, delay: 620 + i * 30, easing: 'linear' });
        const T2 = end - 660 + 200, f2 = (ms) => ms / T2;
        K.play(K.spr('o2-bl5-frost', 0, { w: b.w * 1.05, h: b.h * 1.04 }), [
          { transform: P(b, 'scale(1.14)'), opacity: 0 },
          { transform: P(b), opacity: 1, offset: f2(110) },
          ...osc(110, end - 660, 230, f2, (j) => P(b, j % 2 ? 'scale(1)' : 'scale(1.012)'), (j) => (j % 2 ? 1 : 0.84)),
          { transform: P(b), opacity: 1, offset: f2(end - 660), easing: 'ease-in' },
          { transform: P(b, 'scale(1.08)'), opacity: 0 },
        ], { duration: T2, delay: 660 + i * 30, easing: 'linear' });
        glints(b, 780 + i * 40, end - 120, { every: 300, size: 20 });
      });
      // тишина — и трещина перед ударом
      const p = S.pillar;
      pop('o2-bl5-crack', { x: p.x, y: p.y }, p.w, p.h, { delay: end - 150, s: [0.6, 1, 1, 1.02], inMs: 50, settle: 10, hold: 90, out: 10 });
      K.later(end - 150, () => { if (K.layer) K.shake(4, 140); });
    },
    seize(S, d, o) {
      K.shockAt(d, RUKIA.kind, { from: 0.6, to: 1.12, size: Math.max(d.w, d.h) * 0.95, dur: 360 });
      K.move(o.to, [{ transform: 'none' }, { transform: 'scale(.96)', offset: 0.3 }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
    },
    close(S) {
      const { r, A, pillar: p } = S, item = (name) => ({ name, x: p.x, y: p.y, w: p.w, h: p.h });
      // ударный кадр: белая колонна на синем, карты внутри силуэтами; потом наоборот
      const t = strike(A, [
        { bg: '#071433', ms: 50, items: [item('o2-bl5-pillar-w')], cards: r.bs, cardCol: '#071433' },
        { bg: '#f4fbff', ms: 50, items: [item('o2-bl5-pillar-k')], cards: r.bs, cardCol: '#f4fbff' },
      ]) || 0;
      K.later(t, () => {
        if (!K.layer) return;
        flashA(A, '#eaf7ff', 0.55, 240);
        K.shake(11, 460);
        const o = { x: r.x, y: r.y - r.h * 0.15 }, B = r.W * 1.55;
        pop('o2-bl5-shards', o, B, B, { s: [0.45, 1, 1.12, 1.55], rot: [0, 5, 8, 15], inMs: 90, settle: 130, hold: 40, out: 380, under: true });
        if (!K.lite) pop('o2-bl5-shards', o, B * 0.8, B * 0.8, { s: [0.3, 1.1, 1.3, 1.9], rot: [40, 30, 26, 14], inMs: 110, settle: 150, hold: 20, out: 340 });
        chunks('o2-bl5-chunk', o, 5, { size: r.w * 0.5, reach: r.W * 0.5, dur: 700 });
        K.shockAt({ x: r.x, y: r.bottom }, RUKIA.kind, { from: 0.4, to: 1.3, size: r.W * 1.2, dur: 560, flat: 0.3 });
      });
    },
  });

  // ================================================================= Сёко — «Обратная проклятая техника»
  const SHOKO = { kind: 'o2-jjk4', dark: '#03100f', a: '#8ff0dc', b: '#dafff7', veil: 'rgba(2, 14, 14, .8)', soft: '#b6f7e8' };
  const shokoArt = () => {
    const MINT = '#8ff0dc', MINT_L = '#dafff7', MINT_D = '#3fb9a4', DEEP = '#031a1a';
    const pulse = [[8, 60], [150, 60], [170, 44], [186, 60], [214, 60], [236, 10], [262, 108], [284, 60], [330, 60], [352, 48], [372, 60], [430, 60], [452, 14], [478, 104], [500, 60], [632, 60]];
    const clinic = T.make(480, 640, (g) => {
      const bg = g.createLinearGradient(0, 0, 0, 640);
      bg.addColorStop(0, '#010909'); bg.addColorStop(0.55, '#062526'); bg.addColorStop(1, '#0f4146');
      g.fillStyle = bg; g.fillRect(0, 0, 480, 640);
      // миллиметровка: каждая пятая линия ярче
      for (let k = 0; k <= 30; k++) { g.fillStyle = `rgba(143,240,220,${k % 5 ? 0.06 : 0.16})`; g.fillRect(k * 16, 0, k % 5 ? 1 : 1.6, 640); }
      for (let k = 0; k <= 40; k++) { g.fillStyle = `rgba(143,240,220,${k % 5 ? 0.06 : 0.16})`; g.fillRect(0, k * 16, 480, k % 5 ? 1 : 1.6); }
      // линии пульса — тенью по фону
      g.lineJoin = 'round'; g.lineCap = 'round';
      for (const [y, s, al] of [[120, 0.9, 0.2], [330, 1.25, 0.12], [540, 0.8, 0.22]]) { g.save(); g.translate(240 - 320 * s, y - 60 * s); g.scale(s, s); g.strokeStyle = `rgba(143,240,220,${al})`; g.lineWidth = 3; g.stroke(poly(pulse, false)); g.restore(); }
      tone(g, 0, 380, 480, 640, 10, '#1f7a78', (x, y) => Math.max(0, (y - 400) / 240) ** 1.5 * 3.8);
      const v = g.createRadialGradient(240, 320, 150, 240, 320, 430);
      v.addColorStop(0, 'rgba(0,6,6,0)'); v.addColorStop(1, 'rgba(0,6,6,.66)');
      g.fillStyle = v; g.fillRect(0, 0, 480, 640);
    });
    // сгусток отрицательной энергии: тёмная запятая с хвостом
    const comma = T.make(200, 200, (g) => {
      const body = new Path2D('M168 84A48 48 0 1 0 104 130C94 156 70 176 34 186C86 192 132 166 154 122A48 48 0 0 0 168 84Z');
      inkFill(g, body, '#1b5560', 8);
      inside(g, body, () => { g.fillStyle = '#2f8a90'; g.beginPath(); g.arc(112, 74, 38, 0, TAU); g.fill(); tone(g, 20, 100, 180, 200, 8, '#0c2a30', (x, y) => Math.max(0, (y - 110) / 80) * 3.2); });
      g.strokeStyle = MINT; g.lineWidth = 4; g.stroke(body);
      inkFill(g, disc(122, 82, 13), MINT_L, 4);
    });
    // вспышка «минус на минус»: мятная звезда в четыре луча, растр кольцом
    const plus = T.make(320, 320, (g) => {
      const c = 160;
      tone(g, 0, 0, 320, 320, 11, MINT, (x, y) => { const d = Math.hypot(x - c, y - c) / 150; return d > 1 || d < 0.4 ? 0 : (1 - d) * 6; });
      const big = starN(c, c, 4, 30, 150), small = starN(c, c, 4, 20, 84, -Math.PI / 4);
      g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 9; g.stroke(big); g.stroke(small);
      g.fillStyle = MINT; g.fill(big); g.fillStyle = MINT_D; g.fill(small);
      g.fillStyle = '#fff'; g.fill(starN(c, c, 4, 18, 104)); g.fill(disc(c, c, 30));
    });
    // линия пульса: ровно — зубец — ровно — зубец (бежит слева направо)
    const ecg = T.make(640, 120, (g) => {
      const p = poly(pulse, false);
      inkLine(g, p, MINT, 8, 15);
      g.strokeStyle = '#fff'; g.lineWidth = 2.8; g.stroke(p);
    });
    // обломки карты: россыпь четырёхугольников кольцом
    const bits = T.make(400, 400, (g) => {
      const rnd = T.rng(203);
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * TAU + (rnd() - 0.5) * 0.3, r = 70 + rnd() * 112, s = 14 + rnd() * 24, x = 200 + Math.cos(a) * r, y = 200 + Math.sin(a) * r, rot = rnd() * TAU;
        const q = poly([[-s, -s * 0.7], [s * 0.8, -s], [s, s * 0.6], [-s * 0.7, s]].map(([px, py]) => [x + px * Math.cos(rot) - py * Math.sin(rot), y + px * Math.sin(rot) + py * Math.cos(rot)]));
        inkFill(g, q, k % 3 ? '#fff' : MINT_L, 4.4);
        inside(g, q, () => { g.fillStyle = k % 3 ? MINT_L : MINT; g.fillRect(x, y - s * 2, s * 2, s * 4); });
        g.strokeStyle = INK; g.lineWidth = 2; g.stroke(q);
      }
      for (let k = 0; k < 10; k++) { const a = rnd() * TAU, r = 50 + rnd() * 140; spark(g, 200 + Math.cos(a) * r, 200 + Math.sin(a) * r, 8 + rnd() * 10, MINT, 2.6); }
    });
    // шов: ломаная трещина и стежки поперёк
    const stitch = T.make(200, 300, (g) => {
      const pts = [[70, 14], [112, 60], [80, 104], [124, 150], [86, 196], [128, 242], [98, 288]], line = poly(pts, false);
      g.lineJoin = 'round'; g.lineCap = 'round';
      g.strokeStyle = DEEP; g.lineWidth = 9; g.stroke(line); g.strokeStyle = MINT_D; g.lineWidth = 3; g.stroke(line);
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], mx = (x0 + x1) / 2, my = (y0 + y1) / 2, L = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / L, ny = (x1 - x0) / L;
        const bar = poly([[mx - nx * 17, my - ny * 17], [mx + nx * 17, my + ny * 17]], false);
        g.strokeStyle = INK; g.lineWidth = 9; g.stroke(bar); g.strokeStyle = '#fff'; g.lineWidth = 4; g.stroke(bar);
      }
    });
    // крест: главный кадр и вспышка
    const cross = T.make(320, 320, (g) => {
      const c = 160, p = new Path2D('M122 26H198V122H294V198H198V294H122V198H26V122H122Z');
      tone(g, 0, 0, 320, 320, 11, MINT, (x, y) => { const d = Math.hypot(x - c, y - c) / 156; return d > 1 || d < 0.5 ? 0 : (1 - d) * 7; });
      inkFill(g, p, MINT, 10);
      inside(g, p, () => { g.fillStyle = MINT_D; g.fillRect(160, 0, 160, 320); tone(g, 0, 160, 320, 320, 9, MINT_D, () => 2); });
      g.fillStyle = '#fff'; g.fill(new Path2D('M140 52H180V140H268V180H180V268H140V180H52V140H140Z'));
      g.strokeStyle = INK; g.lineWidth = 3; g.stroke(p);
    });
    return {
      'o2-jjk4-clinic': PIC('jjk-4', 'o2-jjk4-clinic'), 'o2-jjk4-comma': PIC('jjk-4', 'o2-jjk4-comma'), 'o2-jjk4-plus': PIC('jjk-4', 'o2-jjk4-plus'), 'o2-jjk4-ecg': ecg, 'o2-jjk4-bits': PIC('jjk-4', 'o2-jjk4-bits'), 'o2-jjk4-stitch': stitch,
      'o2-jjk4-cross': PIC('jjk-4', 'o2-jjk4-cross'), 'o2-jjk4-cross-w': PIC('jjk-4', 'o2-jjk4-cross-w'), 'o2-jjk4-cross-k': PIC('jjk-4', 'o2-jjk4-cross-k'),
      ...hitKit(SHOKO.kind, MINT, ['plus', 'spark', 'dot'], 611),
    };
  };
  const shoko = reviveScene('jjk-4', SHOKO, {
    lead: 1480,
    open(S) {
      const { a, d, A, lead } = S, B1 = 1200, B2 = 1400; // B1, B2 — удары сердца
      world('o2-jjk4-clinic', A, lead + 820, { dx: 0, dy: 18 });
      // минус на минус: два тёмных сгустка сходятся над её картой — и вспышка мятным
      const o = { x: a.x, y: a.top + a.h * 0.2 }, R0 = a.w * 1.05, cw = a.w * 1.2;
      [0, 1].forEach((k) => {
        const tr = (deg, rad, s) => K.pos(o.x, o.y, `rotate(${deg + k * 180}deg) translateX(${rad.toFixed(1)}px) rotate(96deg) scale(${s})`);
        K.play(K.spr('o2-jjk4-comma', cw), [
          { transform: tr(-210, R0 * 1.3, 0.5), opacity: 0 },
          { transform: tr(-130, R0, 1), opacity: 1, offset: 0.3 },
          { transform: tr(30, R0 * 0.55, 0.92), opacity: 1, offset: 0.76, easing: 'cubic-bezier(.5,0,.9,.4)' },
          { transform: tr(150, 0, 0.36), opacity: 1 },
        ], { duration: 400, delay: 40, easing: 'linear' });
      });
      pop('o2-jjk4-plus', o, a.w * 2.2, a.w * 2.2, { delay: 430, s: [0.2, 1.1, 0.95, 1.4], rot: [0, 20, 28, 45], inMs: 70, hold: 110, out: 240 });
      K.later(440, () => { if (K.layer) { K.shockAt(o, SHOKO.kind, { from: 0.3, to: 1.3, size: a.w * 1.9, dur: 420 }); K.haptic('medium'); } });
      // линия пульса — во всю арену за картами: бежит слева направо, зубцы приходятся на удары сердца
      const run = (B2 - B1) / 0.33;
      if (!K.lite) drawOn('o2-jjk4-ecg', { x: A.x, y: d.y }, A.w * 1.04, A.w * 0.2, { dir: 'r', delay: B1 - run * 0.4, dur: run, hold: 60, out: 220, under: true, ease: 'linear', peak: 0.9 });
      // обломки слетаются к месту упавшей и складываются в силуэт карты — разбитие задом наперёд
      const bw = d.h * 2.3;
      K.play(K.spr('o2-jjk4-bits', bw), [
        { transform: P(d, 'rotate(-34deg) scale(1.5)'), opacity: 0 },
        { transform: P(d, 'rotate(-16deg) scale(1.12)'), opacity: 1, offset: 0.35, easing: 'cubic-bezier(.5,0,.8,.5)' },
        { transform: P(d, 'rotate(0deg) scale(.42)'), opacity: 1, offset: 0.92 },
        { transform: P(d, 'rotate(2deg) scale(.36)'), opacity: 0 },
      ], { duration: 430, delay: 690, easing: 'linear' });
      // силуэт: проступает, когда обломки сошлись, вздрагивает на ударах сердца и стоит до события «встала»
      const t0 = 1050, T2 = lead + 80 - t0, f = (ms) => (ms - t0) / T2;
      ghost(d, '#eafff9', [
        { transform: P(d, 'scale(.84)'), opacity: 0, easing: 'ease-out' },
        { transform: P(d, 'scale(1.05)'), opacity: 0.95, offset: f(t0 + 80) },
        { transform: P(d), opacity: 0.9, offset: f(t0 + 150) },
        { transform: P(d), opacity: 0.9, offset: f(B1), easing: 'ease-out' },
        { transform: P(d, 'scale(1.07)'), opacity: 1, offset: f(B1 + 50) },
        { transform: P(d), opacity: 0.9, offset: f(B1 + 150) },
        { transform: P(d), opacity: 0.9, offset: f(B2), easing: 'ease-out' },
        { transform: P(d, 'scale(1.12)'), opacity: 1, offset: f(B2 + 50) },
        { transform: P(d), opacity: 0.95, offset: f(B2 + 160) },
        { transform: P(d), opacity: 0.95 },
      ], { duration: T2, delay: t0, easing: 'linear' });
      // по трещине пробегают стежки
      drawOn('o2-jjk4-stitch', d, d.w * 0.92, d.h * 0.92, { dir: 'd', delay: t0 + 50, dur: 120, hold: B2 - t0 - 170 - 60, out: 60, ease: 'linear' });
      K.later(B1, () => { if (K.layer) { K.shockAt(d, SHOKO.kind, { from: 0.6, to: 1.1, size: Math.max(d.w, d.h), dur: 300 }); sfx('ab', 'revive@jjk-4:beat'); K.haptic('light'); } });
      // второй удар сердца — главный кадр: мятный крест на тёмном
      const C = d.h * 2.5, item = (name) => ({ name, x: d.x, y: d.y, w: C, h: C });
      strike(A, [
        { bg: '#031a1a', ms: 50, items: [item('o2-jjk4-cross-w')], cards: [d], cardCol: '#031a1a' },
        { bg: '#eafff9', ms: 40, items: [item('o2-jjk4-cross-k')], cards: [d], cardCol: '#eafff9' },
      ], B2);
      K.later(B2 + 90, () => {
        if (!K.layer) return;
        flashA(A, '#dafff7', 0.45, 220);
        sfx('ab', 'revive@jjk-4:beat');
        K.shake(7, 300); K.haptic('heavy');
        pop('o2-jjk4-cross', d, C * 0.9, C * 0.9, { s: [0.7, 1.06, 1, 1.3], inMs: 60, hold: 100, out: 260, under: true });
        K.shockAt(d, SHOKO.kind, { from: 0.4, to: 1.5, size: Math.max(d.w, d.h) * 1.5, dur: 520 });
      });
    },
  });

  // ================================================================= Эрза — «Адамантовый доспех»
  const ERZA = { kind: 'o2-ft1', dark: '#0c0707', a: '#e8eef6', b: '#ff6b6b', veil: 'rgba(12, 5, 6, .8)', soft: '#ffd0d0' };
  // стальные накладки по углам карты — след «Адамантового доспеха». Над серединой верха пусто: корона капитана
  const PLATE = 'M-3 -3H28L22 6.500H6.500V22L-3 28Z';
  const PLATES = h.svg(`<g stroke-linejoin="round">${[[0, 0, 1, 1], [100, 0, -1, 1], [0, 150, 1, -1], [100, 150, -1, -1]].map(([x, y, sx, sy]) => `<g transform="translate(${x} ${y}) scale(${sx} ${sy})">
  <path d="${PLATE}" fill="#d4dbe4" stroke="${INK}" stroke-width="2.6"/><path d="M-.500 -.500H23L20 2.800H2.800V20L-.500 23Z" fill="#f4f7fb"/><circle cx="2.600" cy="2.600" r="1.900" fill="#606a77"/></g>`).join('')}</g>`);
  const erzaArt = () => {
    const ST = '#d4dbe4', ST_L = '#f6f9fc', ST_D = '#8f9aa8', ST_DD = '#5a6472', RED = '#ff6b6b', RED_D = '#c93a4a';
    const forge = T.make(480, 640, (g) => {
      const rnd = T.rng(19);
      const bg = g.createLinearGradient(0, 0, 0, 640);
      bg.addColorStop(0, '#070405'); bg.addColorStop(0.55, '#1c1114'); bg.addColorStop(1, '#40191c');
      g.fillStyle = bg; g.fillRect(0, 0, 480, 640);
      // косые полосы стали
      for (let k = -3; k < 9; k++) { g.fillStyle = `rgba(212,219,228,${k % 2 ? 0.05 : 0.09})`; g.beginPath(); g.moveTo(k * 70, 0); g.lineTo(k * 70 + (k % 3 ? 26 : 44), 0); g.lineTo(k * 70 + (k % 3 ? 26 : 44) + 220, 640); g.lineTo(k * 70 + 220, 640); g.closePath(); g.fill(); }
      tone(g, 0, 380, 480, 640, 10, '#a8323c', (x, y) => Math.max(0, (y - 400) / 240) ** 1.4 * 4);
      for (let k = 0; k < 70; k++) { const y = 200 + rnd() * 440; g.globalAlpha = 0.4 + rnd() * 0.6; g.fillStyle = k % 3 ? '#ffb46b' : '#fff'; g.beginPath(); g.arc(rnd() * 480, y, 0.7 + rnd() * 1.8, 0, TAU); g.fill(); }
      g.globalAlpha = 1;
      const v = g.createRadialGradient(240, 320, 150, 240, 320, 430);
      v.addColorStop(0, 'rgba(6,2,3,0)'); v.addColorStop(1, 'rgba(6,2,3,.66)');
      g.fillStyle = v; g.fillRect(0, 0, 480, 640);
    });
    // круг перевооружения: кольца с насечками и восемь клинков остриём наружу
    const circle = T.make(512, 512, (g) => {
      g.translate(256, 256); g.lineJoin = 'round'; g.lineCap = 'round';
      const ring = (r, w, col, ink = w + 5) => { g.strokeStyle = INK; g.lineWidth = ink; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); };
      ring(236, 7, RED); ring(206, 3, ST_L, 7); ring(118, 4, RED);
      for (const [w, col] of [[5.4, INK], [2.2, ST_L]]) { g.strokeStyle = col; g.lineWidth = w; for (let k = 0; k < 60; k++) { const a = (k / 60) * TAU, r0 = k % 5 ? 216 : 209; g.beginPath(); g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); g.lineTo(Math.cos(a) * 229, Math.sin(a) * 229); g.stroke(); } }
      for (let k = 0; k < 8; k++) {
        g.save(); g.rotate((k / 8) * TAU);
        const blade = poly([[0, -198], [11, -150], [8, -72], [-8, -72], [-11, -150]]), guard = poly([[-22, -72], [22, -72], [18, -62], [-18, -62]]), grip = poly([[-5, -62], [5, -62], [5, -40], [-5, -40]]);
        inkFill(g, blade, ST, 5); g.fillStyle = ST_L; g.fill(poly([[0, -198], [-11, -150], [-8, -72], [0, -72]]));
        inkFill(g, guard, RED, 5); inkFill(g, grip, ST_DD, 4);
        g.strokeStyle = INK; g.lineWidth = 2; g.stroke(blade);
        g.restore();
      }
      inkLine(g, starN(0, 0, 4, 60, 118, 0), RED, 2.8, 7);
    });
    // створка щита (левая: шов — правая кромка, x = 420): обод, пластина в три тона, шипы, заклёпки, половина герба
    const half = T.make(420, 560, (g) => {
      const X = (x) => 420 - (300 - x) * 1.4, pp = (pts) => poly(pts.map(([x, y]) => [X(x), y]));
      const rim = pp([[300, 26], [226, 26], [196, 4], [150, 32], [86, 50], [40, 98], [20, 184], [32, 304], [70, 404], [132, 484], [212, 534], [300, 556]]);
      const plate = pp([[300, 54], [214, 54], [150, 62], [98, 78], [66, 114], [50, 186], [60, 296], [92, 384], [146, 452], [218, 498], [300, 520]]);
      for (const [x, y, rot] of [[30, 150, -1.5], [36, 300, -1.75], [96, 440, -2.2]]) { g.save(); g.translate(X(x), y); g.rotate(rot); inkFill(g, poly([[-18, 6], [0, -38], [18, 6]]), ST_D, 6); g.fillStyle = ST_L; g.fill(poly([[-18, 6], [0, -38], [-2, 6]])); g.restore(); }
      inkFill(g, rim, ST_D, 9);
      inside(g, rim, () => { g.fillStyle = ST_DD; g.fill(poly([[0, 300], [420, 420], [420, 560], [0, 560]])); });
      inkFill(g, plate, ST, 5);
      inside(g, plate, () => {
        g.fillStyle = ST_L; g.fill(poly([[0, 0], [420, 0], [420, 90], [56, 250], [0, 250]]));
        g.fillStyle = ST_D; g.fill(poly([[0, 360], [420, 250], [420, 560], [0, 560]]));
        tone(g, 40, 300, 420, 520, 10, ST_DD, (x, y) => Math.max(0, (y - 330 + (420 - x) * 0.22) / 200) * 3.4);
        g.fillStyle = 'rgba(255,255,255,.7)'; g.fill(pp([[70, 250], [190, 60], [214, 60], [94, 250]]));
        g.fillStyle = 'rgba(255,255,255,.45)'; g.fill(pp([[112, 250], [226, 68], [236, 68], [122, 250]]));
      });
      // кромка шва: брус с заклёпками
      const bar = poly([[380, 30], [420, 30], [420, 552], [380, 538]]);
      inkFill(g, bar, ST_L, 5);
      inside(g, bar, () => { g.fillStyle = ST_D; g.fillRect(380, 300, 44, 260); });
      for (let k = 0; k < 9; k++) inkFill(g, disc(400, 62 + k * 56, 7), ST_DD, 3);
      // половина герба
      inkFill(g, poly([[380, 190], [292, 280], [380, 370]]), RED, 6);
      g.fillStyle = RED_D; g.fill(poly([[380, 230], [330, 280], [380, 330]]));
      g.strokeStyle = INK; g.lineWidth = 3; g.lineJoin = 'round'; g.stroke(rim);
    });
    // искры веером вверх: клинья из одной точки
    const sparks = T.make(320, 320, (g) => {
      const rnd = T.rng(71), cx = 160, cy = 300;
      for (let k = 0; k < 30; k++) {
        const a = -Math.PI / 2 + (rnd() - 0.5) * 2.5, r0 = 16 + rnd() * 40, r1 = r0 + 60 + rnd() * 170, w = 0.012 + rnd() * 0.02;
        g.fillStyle = INK; g.beginPath(); g.moveTo(cx + Math.cos(a) * (r0 - 5), cy + Math.sin(a) * (r0 - 5)); g.lineTo(cx + Math.cos(a - w - 0.012) * r1, cy + Math.sin(a - w - 0.012) * r1); g.lineTo(cx + Math.cos(a + w + 0.012) * r1, cy + Math.sin(a + w + 0.012) * r1); g.closePath(); g.fill();
        g.fillStyle = k % 3 === 0 ? '#ffd27a' : k % 3 === 1 ? '#fff' : '#ff9a5a'; g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a - w) * (r1 - 4), cy + Math.sin(a - w) * (r1 - 4)); g.lineTo(cx + Math.cos(a + w) * (r1 - 4), cy + Math.sin(a + w) * (r1 - 4)); g.closePath(); g.fill();
      }
      for (let k = 0; k < 16; k++) { const a = -Math.PI / 2 + (rnd() - 0.5) * 2.6, r = 60 + rnd() * 220; spark(g, cx + Math.cos(a) * r, cy + Math.sin(a) * r, 8 + rnd() * 12, k % 2 ? '#fff' : '#ffd27a', 2.6); }
    });
    // шов: раскалённая черта
    const seam = T.make(64, 560, (g) => {
      const p = poly([[32, 0], [44, 180], [38, 420], [32, 560], [26, 420], [20, 180]]);
      inkFill(g, p, '#ffb46b', 6); g.fillStyle = '#fff'; g.fill(poly([[32, 20], [38, 190], [34, 420], [32, 540], [30, 420], [26, 190]]));
    });
    return {
      'o2-ft1-forge': PIC('ft-1', 'o2-ft1-forge'), 'o2-ft1-circle': PIC('ft-1', 'o2-ft1-circle'), 'o2-ft1-half': PIC('ft-1', 'o2-ft1-half'), 'o2-ft1-half-k': PIC('ft-1', 'o2-ft1-half-k'), 'o2-ft1-sparks': PIC('ft-1', 'o2-ft1-sparks'), 'o2-ft1-sparks-w': PIC('ft-1', 'o2-ft1-sparks-w'),
      'o2-ft1-seam': seam, 'o2-ft1-seam-w': flat(seam, '#fff'),
      ...hitKit(ERZA.kind, ST, ['shard', 'diamond', 'dot'], 711),
    };
  };
  const erza = domeScene('ft-1', ERZA, {
    lead: 840,
    trace: PLATES,
    open(S) {
      const { a, r, A, lead } = S, SL = 640, HIT = 715; // SL — створки пошли, HIT — сомкнулись
      world('o2-ft1-forge', A, lead + 780, { dx: 0, dy: 12 });
      // круг перевооружения за её картой
      pop('o2-ft1-circle', a, a.h * 1.55, a.h * 1.55, { s: [0.3, 1.06, 1, 1.3], rot: [-90, 0, 16, 44], inMs: 260, settle: 60, hold: 320, out: 240, delay: 40, under: true });
      K.linesAt(a, ERZA.kind, Math.hypot(a.w, a.h) * 1.8, { dur: 280, delay: 80, inward: true });
      // створки: влетают с краёв, расходятся шире (замах), дрожат — и смыкаются перед рядом
      const hh = r.h * 1.42, hw = hh * (420 / 560), T2 = HIT + 520, f = (ms) => ms / T2, wide = r.W * 0.2, far = A.w * 0.6;
      [-1, 1].forEach((k) => {
        const X = (dx, s = 1, deg = 0) => K.pos(r.x + k * (hw / 2 + dx), r.y, `rotate(${k * deg}deg) scale(${(k < 0 ? 1 : -1) * s}, ${s})`);
        K.play(K.spr('o2-ft1-half', 0, { w: hw, h: hh }), [
          { transform: X(far, 1, -8), opacity: 0, easing: 'cubic-bezier(.16,1,.3,1)' },
          { transform: X(wide, 1, -3), opacity: 1, offset: f(380), easing: 'ease-in-out' },
          { transform: X(wide + 20, 1, -5), opacity: 1, offset: f(540) },
          { transform: X(wide + 15, 1, -4), opacity: 1, offset: f(566) },
          { transform: X(wide + 21, 1, -5), opacity: 1, offset: f(592) },
          { transform: X(wide + 16, 1, -4), opacity: 1, offset: f(616) },
          { transform: X(wide + 20, 1, -5), opacity: 1, offset: f(SL), easing: 'cubic-bezier(.7,0,1,.55)' },
          { transform: X(0), opacity: 1, offset: f(HIT) },
          { transform: X(3), opacity: 1, offset: f(HIT + 50), easing: 'ease-out' },
          { transform: X(0), opacity: 1, offset: f(HIT + 120) },
          { transform: X(0), opacity: 1, offset: f(HIT + 300), easing: 'ease-in' },
          { transform: X(0, 1.05), opacity: 0 },
        ], { duration: T2, easing: 'linear' });
      });
      [0, 1, 2].forEach((k) => K.flareAt({ x: r.x, y: r.y + (k - 1) * hh * 0.3 }, 42, 260, HIT + 40 + k * 70));
      // главный кадр: белый шов на чёрном, искры веером; потом створки чёрным на белом
      const fan = (name, up) => ({ name, x: r.x, y: r.y + (up ? -hh * 0.5 : hh * 0.5) + (up ? -hh * 0.28 : hh * 0.28), w: hh * 0.9, h: hh * 0.9, extra: up ? '' : 'rotate(180deg)' });
      strike(A, [
        { bg: '#0c0707', ms: 50, items: [{ name: 'o2-ft1-seam-w', x: r.x, y: r.y, w: hh * 0.1, h: hh * 1.05 }, fan('o2-ft1-sparks-w', true), fan('o2-ft1-sparks-w', false)] },
        { bg: '#f6f9fc', ms: 40, items: [-1, 1].map((k) => ({ name: 'o2-ft1-half-k', x: r.x + k * hw / 2, y: r.y, w: hw, h: hh, extra: `scale(${k < 0 ? 1 : -1}, 1)` })) },
      ], HIT);
      K.later(HIT + 90, () => {
        if (!K.layer) return;
        flashA(A, '#fff', 0.5, 200);
        sfx('ab', 'dome@ft-1:clang');
        K.shake(12, 480); K.haptic('heavy');
        // искры из шва вверх и вниз, раскалённая черта, волна по ряду
        for (const up of [1, 0]) pop('o2-ft1-sparks', { x: r.x, y: r.y + (up ? -1 : 1) * hh * 0.78 }, hh * 0.9, hh * 0.9, { s: [0.3, 1.05, 1.12, 1.4], rot: up ? [0, 0, 0, 0] : [180, 180, 180, 180], inMs: 70, settle: 120, hold: 40, out: 300 });
        pop('o2-ft1-seam', r, hh * 0.1, hh * 1.05, { s: [1, 1.3, 1, 0.6], inMs: 40, settle: 60, hold: 120, out: 260 });
        K.shockAt({ x: r.x, y: r.y }, ERZA.kind, { from: 0.25, to: 1.3, size: r.W * 1.25, dur: 620, flat: 0.46 });
        if (!K.lite) { K.puffAt({ x: r.x0 + r.w * 0.2, y: r.bottom }, -1, 54); K.puffAt({ x: r.x1 - r.w * 0.2, y: r.bottom }, 1, 54, 40); }
      });
    },
    end(list) {
      sfx('ab', 'dome@ft-1:end');
      for (const e of list) { const b = K.box(e); K.debrisAt(b, ERZA.kind, Math.max(b.w, b.h) * 1.3, false, 0, true); }
      return 260;
    },
  });

  // ближайшее по x из списка { x, e } (плита, глыба — то, что стоит у своей цели и уходит на её ударе)
  const nearest = (list, x) => (list || []).reduce((best, q) => (!best || Math.abs(q.x - x) < Math.abs(best.x - x) ? q : best), null);

  // ================================================================= Хэнкок — «Мэро Мэро Меллоу»
  const HANCOCK = { kind: 'o2-op1', dark: '#17051a', a: '#ff5fb0', b: '#ffd0e8', veil: 'rgba(22, 4, 22, .8)', soft: '#ffc0de' };
  const hancockArt = () => {
    const PINK = '#ff5fb0', PINK_L = '#ffd0e8', PINK_D = '#d42a86', ST = ['#cfc6d8', '#9a8fa6', '#6d6279'];
    const bg = backdrop('#0e0312', '#35093a', '#7a1a5e', '10,2,12', 31, (g, rnd) => {
      tone(g, 0, 330, 480, 640, 10, '#c0308a', (x, y) => Math.max(0, (y - 350) / 290) ** 1.4 * 4);
      g.lineJoin = 'round';
      for (let k = 0; k < 16; k++) { g.globalAlpha = 0.1 + rnd() * 0.16; g.strokeStyle = PINK_L; g.lineWidth = 2.4; g.stroke(heartPath(rnd() * 480, rnd() * 640, 16 + rnd() * 40)); }
      for (let k = 0; k < 60; k++) { g.globalAlpha = 0.3 + rnd() * 0.6; g.fillStyle = k % 3 ? '#fff' : PINK_L; g.beginPath(); g.arc(rnd() * 480, rnd() * 640, 0.6 + rnd() * 1.6, 0, TAU); g.fill(); }
    });
    // волна: три вложенных сердца-контура — карты под ней видны
    const wave = T.make(512, 512, (g) => {
      g.lineJoin = 'round';
      for (const [sz, w, col] of [[470, 20, PINK], [350, 15, PINK_L], [236, 11, PINK]]) {
        const p = heartPath(256, 262, sz);
        g.strokeStyle = INK; g.lineWidth = w + 7; g.stroke(p); g.strokeStyle = col; g.lineWidth = w; g.stroke(p); g.strokeStyle = '#fff'; g.lineWidth = 2.4; g.stroke(p);
      }
      for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU; spark(g, 256 + Math.cos(a) * 214, 250 + Math.sin(a) * 200, k % 2 ? 22 : 14, '#fff', 3); }
    });
    // каменная плита точно по карте: три тона, трещины
    const stone = T.make(200, 300, (g) => {
      const rnd = T.rng(5), box = new Path2D();
      box.roundRect(3, 3, 194, 294, 22);
      inkFill(g, box, ST[1], 6);
      inside(g, box, () => {
        g.fillStyle = ST[0]; g.fill(poly([[0, 0], [200, 0], [200, 60], [60, 150], [0, 130]]));
        g.fillStyle = ST[2]; g.fill(poly([[0, 240], [200, 170], [200, 300], [0, 300]]));
        tone(g, 0, 150, 200, 300, 9, ST[2], (x, y) => Math.max(0, (y - 170) / 130) * 3.2);
        g.fillStyle = 'rgba(255,255,255,.5)'; g.fill(poly([[20, 120], [100, 6], [124, 6], [44, 120]]));
      });
      g.lineJoin = 'round'; g.lineCap = 'round';
      for (const [x0, y0, x1, y1] of [[40, 3, 110, 150], [197, 90, 96, 160], [3, 210, 104, 156], [150, 297, 100, 158]]) {
        const p = poly(zigzag(rnd, x0, y0, x1, y1, 6, 0.09), false);
        g.strokeStyle = INK; g.lineWidth = 5; g.stroke(p); g.strokeStyle = ST[2]; g.lineWidth = 1.6; g.stroke(p);
      }
      g.strokeStyle = INK; g.lineWidth = 3; g.stroke(box);
    });
    const rubble = T.make(400, 400, (g) => { const rnd = T.rng(61); for (let k = 0; k < 16; k++) { const a = (k / 16) * TAU + (rnd() - 0.5) * 0.4, r = 70 + rnd() * 100; rockDraw(g, rnd, 200 + Math.cos(a) * r, 200 + Math.sin(a) * r, 14 + rnd() * 20, 6, ST, null, 0.7); } });
    const chunk = T.make(96, 144, (g) => rockDraw(g, T.rng(7), 48, 72, 44, 7, ST));
    // удар каблука: косой серп
    const kick = T.make(320, 320, (g) => {
      inkFill(g, crescent(120, 210, 170, -1.25, 0.2, 54), PINK, 8);
      g.fillStyle = '#fff'; g.fill(crescent(120, 210, 170, -1.1, 0.05, 26));
      for (const [x, y, sz] of [[250, 70, 26], [290, 150, 18], [200, 40, 14]]) spark(g, x, y, sz, '#fff', 3);
    });
    const heart = T.make(320, 320, (g) => {
      const c = 160, p = heartPath(c, c + 6, 236);
      tone(g, 0, 0, 320, 320, 11, PINK, (x, y) => { const d = Math.hypot(x - c, y - c) / 156; return d > 1 || d < 0.5 ? 0 : (1 - d) * 7; });
      inkFill(g, p, PINK, 10);
      inside(g, p, () => { g.fillStyle = PINK_D; g.fillRect(160, 0, 160, 320); });
      g.fillStyle = '#fff'; g.fill(heartPath(c, c + 4, 150));
      g.strokeStyle = INK; g.lineWidth = 3; g.stroke(p);
    });
    const grit = T.make(320, 240, (g) => { const rnd = T.rng(13); for (let k = 0; k < 26; k++) rockDraw(g, rnd, 12 + rnd() * 296, 12 + rnd() * 216, 3 + rnd() * 7, 5, ST, null, 0.45); });
    return {
      'o2-op1-bg': PIC('onepiece-1', 'o2-op1-bg'), 'o2-op1-wave': PIC('onepiece-1', 'o2-op1-wave'), 'o2-op1-stone': PIC('onepiece-1', 'o2-op1-stone'), 'o2-op1-rubble': PIC('onepiece-1', 'o2-op1-rubble'), 'o2-op1-chunk': chunk, 'o2-op1-kick': PIC('onepiece-1', 'o2-op1-kick'),
      'o2-op1-heart': PIC('onepiece-1', 'o2-op1-heart'), 'o2-op1-heart-w': PIC('onepiece-1', 'o2-op1-heart-w'), 'o2-op1-heart-k': PIC('onepiece-1', 'o2-op1-heart-k'), 'o2-op1-grit': grit,
      ...hitKit(HANCOCK.kind, PINK, ['heart', 'spark', 'dot'], 811),
    };
  };
  const hancock = starScene('onepiece-1', HANCOCK, {
    lead: 660, gap: 180,
    open(S) {
      const { a, r, A, all, lead } = S;
      world('o2-op1-bg', A, all + 720, { dx: 12, dy: 16 });
      K.linesAt(a, HANCOCK.kind, Math.hypot(a.w, a.h) * 1.9, { dur: 300, delay: 40, inward: true });
      // три сердца веером от её карты
      [0, 1, 2].forEach((k) => pop('o2-op1-heart', { x: a.x + (k - 1) * a.w * 0.5, y: a.top + a.h * 0.25 - (k === 1 ? 14 : 0) }, a.w * 0.7, a.w * 0.7,
        { delay: 80 + k * 70, s: [0.2, 1.15, 1, 1.5], rot: [(k - 1) * 20, (k - 1) * 14, (k - 1) * 12, (k - 1) * 12], inMs: 110, hold: 120, out: 200 }));
      // волна сердец идёт от её карты к ряду соперниц и растёт на ходу — проходит насквозь
      const D = r.W * 1.3, T1 = 480, t0 = lead - 380, W = (u, sc) => K.pos(a.x + (r.x - a.x) * u, a.y + (r.y - a.y) * u, `scale(${sc})`);
      K.play(K.spr('o2-op1-wave', D), [
        { transform: W(0, 0.16), opacity: 0, easing: 'cubic-bezier(.3,0,.4,1)' },
        { transform: W(0.2, 0.34), opacity: 1, offset: 0.2 },
        { transform: W(1, 1), opacity: 1, offset: 0.7, easing: 'ease-out' },
        { transform: W(1.25, 1.3), opacity: 0 },
      ], { duration: T1, delay: t0, easing: 'linear' });
      // кого накрыла — каменеет: плита встаёт по карте и стоит до своего удара
      S.stones = r.bs.map((b, i) => {
        const at0 = t0 + T1 * 0.62 + i * 40, hold = all + 400 - at0, e = K.spr('o2-op1-stone', 0, { w: b.w * 1.04, h: b.h * 1.03 });
        ghost(b, '#fff', [{ transform: P(b), opacity: 0 }, { transform: P(b), opacity: 0.95, offset: 0.4 }, { transform: P(b), opacity: 0 }], { duration: 160, delay: at0 - 40, easing: 'linear' });
        const fh = (ms) => ms / hold;
        K.play(e, [
          { transform: P(b, 'translate(0px, 0px) rotate(0deg) scale(1.12)'), opacity: 0 },
          { transform: P(b, 'translate(0px, 0px) rotate(0deg) scale(1)'), opacity: 1, offset: fh(70) },
          ...osc(70, hold - 60, 110, fh, (j) => P(b, `translate(${j % 2 ? 1.5 : -1.5}px, 0px) rotate(${j % 2 ? 0.6 : -0.6}deg) scale(1)`)),
          { transform: P(b, 'translate(0px, 0px) rotate(0deg) scale(1)'), opacity: 1, offset: fh(hold - 60) },
          { transform: P(b, 'translate(0px, 0px) rotate(0deg) scale(1)'), opacity: 0 },
        ], { duration: hold, delay: at0, easing: 'linear' });
        // от плиты отваливаются камешки
        if (!K.lite) for (let k = 0, t = 260; t < hold - 200; k++, t += 240) {
          const x = b.x + ((k * 37) % 70 - 35) / 100 * b.w, y = b.bottom - b.h * 0.08;
          K.play(K.spr('o2-op1-chunk', b.w * 0.16), [
            { transform: K.pos(x, y, 'rotate(0deg) scale(.6)'), opacity: 0 },
            { transform: K.pos(x + 3, y + 10, 'rotate(40deg) scale(1)'), opacity: 1, offset: 0.25, easing: 'cubic-bezier(.5,0,.9,.6)' },
            { transform: K.pos(x + 8, y + 44, 'rotate(140deg) scale(.9)'), opacity: 0 },
          ], { duration: 460, delay: at0 + t, easing: 'linear' });
        }
        return { x: b.x, e };
      });
    },
    hit(S, d, n) {
      // удар каблука по плите — и она разлетается
      pop('o2-op1-kick', d, d.h * 1.35, d.h * 1.35, { s: [0.5, 1.08, 1, 1.25], rot: [-24, 0, 6, 16], inMs: 70, settle: 40, hold: 70, out: 160, flip: n % 2 === 1 });
      K.later(90, () => {
        if (!K.layer) return;
        const st = nearest(S.stones, d.x);
        if (st && Math.abs(st.x - d.x) < d.w * 0.5) { st.e.remove(); st.x = 1e9; }
        pop('o2-op1-rubble', d, d.h * 1.7, d.h * 1.7, { s: [0.4, 1, 1.1, 1.5], rot: [0, 8, 12, 24], inMs: 80, settle: 100, hold: 20, out: 300 });
        chunks('o2-op1-chunk', d, 3, { size: d.w * 0.34, reach: d.w * 0.9, dur: 560 });
      });
      return 90;
    },
    close(S) {
      const { r, A } = S, N = r.W * 1.15, item = (name) => ({ name, x: r.x, y: r.y, w: N, h: N });
      const t = strike(A, [
        { bg: '#ff3f9f', ms: 50, items: [item('o2-op1-heart-w')], cards: r.bs, cardCol: '#3a0626' },
        { bg: '#fff0f8', ms: 50, items: [item('o2-op1-heart-k')], cards: r.bs, cardCol: '#ff3f9f' },
      ]) || 0;
      K.later(t, () => {
        if (!K.layer) return;
        flashA(A, '#ffd0e8', 0.5, 220);
        K.shake(10, 420);
        pop('o2-op1-heart', r, N * 0.95, N * 0.95, { s: [0.7, 1.08, 1, 1.35], inMs: 60, hold: 110, out: 280, under: true });
        K.shockAt({ x: r.x, y: r.y }, HANCOCK.kind, { from: 0.3, to: 1.3, size: r.W * 1.2, dur: 600, flat: 0.44 });
        fall('o2-op1-grit', A, 760, { drift: 14, under: false });
      });
    },
  });

  // ================================================================= Нами — «Удар грома»
  const NAMI = { kind: 'o2-op3', dark: '#050f26', a: '#ffe066', b: '#ffffff', veil: 'rgba(4, 10, 30, .8)', soft: '#ffe9a0' };
  const namiArt = () => {
    const Y = '#ffe066', Y_D = '#ffb02e', CL = ['#93a9d6', '#4d6498', '#2a3b68'];
    const bg = backdrop('#020612', '#0b1f44', '#1f3d70', '1,4,12', 44, (g, rnd) => {
      for (const [cx, cy, rx, ry, col] of [[110, 40, 190, 70, '#0a1630'], [370, 30, 200, 80, '#0d1c3a'], [240, 90, 260, 60, '#122448']]) { g.fillStyle = col; g.fill(scallop(rnd, cx, cy, rx, ry, 11, 0.2, 0.5)); }
      tone(g, 0, 60, 480, 240, 10, '#1d3564', (x, y) => Math.max(0, 1 - Math.abs(y - 150) / 90) * 3);
      streaks(g, rnd, 90, '#bcd2ff', 2.6, [30, 90]); // косой дождь
      tone(g, 0, 420, 480, 640, 10, '#3f66a8', (x, y) => Math.max(0, (y - 440) / 200) ** 1.4 * 3.6);
    });
    // грозовой фронт: клубы в три тона, растр снизу, просветы от разрядов
    const front = T.make(640, 300, (g) => {
      const rnd = T.rng(23);
      const back = scallop(rnd, 320, 150, 300, 110, 15, 0.22, 0.55), mid = scallop(rnd, 300, 170, 250, 84, 12, 0.2, 0.55), lit = scallop(rnd, 250, 150, 170, 56, 9, 0.2, 0.5);
      inkFill(g, back, CL[2], 8);
      inside(g, back, () => {
        g.fillStyle = CL[1]; g.fill(mid);
        g.fillStyle = CL[0]; g.fill(lit);
        tone(g, 0, 170, 640, 300, 10, '#18264a', (x, y) => Math.max(0, (y - 180) / 100) * 4.2);
        g.fillStyle = 'rgba(255,240,170,.85)';
        for (const [x, y, rx, ry] of [[200, 190, 46, 16], [420, 170, 60, 18], [320, 226, 40, 12]]) { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU); g.fill(); }
      });
      g.strokeStyle = INK; g.lineWidth = 3; g.stroke(back);
    });
    // молния сверху вниз: ствол и две ветки
    const bolt = (seed) => T.make(200, 480, (g) => {
      const rnd = T.rng(seed), main = zigzag(rnd, 100, 6, 100 + (rnd() - 0.5) * 30, 470, 8, 0.11);
      for (const k of [2, 4]) { const [x, y] = main[k], dir = k === 2 ? 1 : -1; boltDraw(g, zigzag(rnd, x, y, x + dir * (50 + rnd() * 30), y + 90 + rnd() * 50, 4, 0.14), 15, Y, '#fff', 0.9); }
      boltDraw(g, main, 42, Y, '#fff', 0.5);
      spark(g, main[8][0], 462, 44, '#fff', 4);
    });
    // разряды по рамке карты
    const arcs = T.make(240, 340, (g) => {
      const rnd = T.rng(3);
      for (const [x0, y0, x1, y1] of [[24, 30, 216, 24], [216, 24, 222, 312], [222, 312, 20, 316], [20, 316, 24, 30]]) boltDraw(g, zigzag(rnd, x0, y0, x1, y1, 7, 0.06), 7, Y, '#fff', 0.2);
      for (const [x, y, sz] of [[24, 30, 30], [216, 24, 24], [222, 312, 30], [20, 316, 22]]) spark(g, x, y, sz, '#fff', 3);
    });
    const ball = (c1, c2) => T.make(64, 64, (g) => {
      const p = disc(32, 32, 22);
      inkFill(g, p, c1, 5);
      inside(g, p, () => { g.fillStyle = c2; g.beginPath(); g.arc(42, 42, 22, 0, TAU); g.fill(); });
      g.fillStyle = '#fff'; g.beginPath(); g.ellipse(24, 22, 8, 5, -0.6, 0, TAU); g.fill();
    });
    const rain = T.make(320, 240, (g) => {
      const rnd = T.rng(8);
      g.lineCap = 'round';
      for (let k = 0; k < 46; k++) { const x = rnd() * 320, y = rnd() * 220, len = 14 + rnd() * 22; g.globalAlpha = 0.4 + rnd() * 0.6; g.strokeStyle = k % 4 ? '#d6e6ff' : '#fff'; g.lineWidth = 1.6 + rnd(); g.beginPath(); g.moveTo(x, y); g.lineTo(x - len * 0.3, y + len); g.stroke(); }
    });
    const b = [bolt(11), bolt(29), bolt(47)], out = {};
    b.forEach((d, i) => { out[`o2-op3-bolt${i}`] = d; out[`o2-op3-bolt${i}-k`] = flat(d, '#071433'); out[`o2-op3-bolt${i}-w`] = flat(d, '#ffffff'); });
    return {
      'o2-op3-bg': PIC('onepiece-3', 'o2-op3-bg'), 'o2-op3-front': PIC('onepiece-3', 'o2-op3-front'), 'o2-op3-bolt0': PIC('onepiece-3', 'o2-op3-bolt0'), 'o2-op3-bolt0-k': PIC('onepiece-3', 'o2-op3-bolt0-k'), 'o2-op3-bolt0-w': PIC('onepiece-3', 'o2-op3-bolt0-w'), 'o2-op3-bolt1': PIC('onepiece-3', 'o2-op3-bolt1'), 'o2-op3-bolt1-k': PIC('onepiece-3', 'o2-op3-bolt1-k'), 'o2-op3-bolt1-w': PIC('onepiece-3', 'o2-op3-bolt1-w'), 'o2-op3-bolt2': PIC('onepiece-3', 'o2-op3-bolt2'), 'o2-op3-bolt2-k': PIC('onepiece-3', 'o2-op3-bolt2-k'), 'o2-op3-bolt2-w': PIC('onepiece-3', 'o2-op3-bolt2-w'), 'o2-op3-arcs': PIC('onepiece-3', 'o2-op3-arcs'), 'o2-op3-ball0': ball('#ff8a5a', '#e0553a'), 'o2-op3-ball1': ball('#8fd0ff', '#4f96dd'), 'o2-op3-ball2': ball(Y, Y_D), 'o2-op3-rain': rain,
      ...hitKit(NAMI.kind, Y, ['spark', 'shard', 'dot'], 911),
    };
  };
  // молния из тучи в карту: место и размер (остриё — чуть ниже середины карты)
  const namiBox = (S, d, n, suf = '') => {
    const top = S.cloud ? S.cloud.top : d.top - d.h, hh = Math.max(d.h * 0.9, d.y - top + d.h * 0.2);
    return { name: `o2-op3-bolt${n % 3}${suf}`, x: d.x, y: d.y + d.h * 0.2 - hh / 2, w: hh * (200 / 480), h: hh };
  };
  const namiBolt = (S, d, n, dur, hold, out) => { const b = namiBox(S, d, n); drawOn(b.name, b, b.w, b.h, { dir: 'd', dur, hold, out, ease: 'linear' }); };
  const nami = starScene('onepiece-3', NAMI, {
    lead: 660, gap: 170,
    open(S) {
      const { a, r, A, all } = S;
      world('o2-op3-bg', A, all + 740, { dx: 18, dy: 10 });
      K.linesAt(a, NAMI.kind, Math.hypot(a.w, a.h) * 1.9, { dur: 300, delay: 40, inward: true });
      // грозовой фронт накатывает сверху и встаёт над рядом соперниц; после финала рвётся
      const cw = A.w * 1.16, ch = cw * (300 / 640), cy = Math.max(A.top + ch * 0.2, r.top - ch * 0.12), T1 = all + 520, f = (ms) => ms / T1;
      S.cloud = { y: cy, top: Math.max(A.top - 8, cy - ch * 0.22) }; // top — откуда бьют молнии
      K.play(K.sprUnder('o2-op3-front', 0, { w: cw, h: ch }), [
        { transform: K.pos(A.x - 40, cy - ch * 0.9, 'scale(1.1)'), opacity: 0, easing: 'cubic-bezier(.2,.8,.3,1)' },
        { transform: K.pos(A.x, cy, 'scale(1)'), opacity: 1, offset: f(460), easing: 'linear' },
        { transform: K.pos(A.x + 14, cy, 'scale(1.02)'), opacity: 1, offset: f(all + 160), easing: 'ease-in' },
        { transform: K.pos(A.x + 60, cy - 10, 'scale(1.25, 1.1)'), opacity: 0 },
      ], { duration: T1, delay: 120, easing: 'linear' });
      // три погодных шара уходят от её карты в тучу и лопаются
      [0, 1, 2].forEach((k) => {
        const to = { x: A.x + (k - 1) * A.w * 0.24, y: cy + ch * 0.1 }, from = { x: a.x + (k - 1) * a.w * 0.3, y: a.top + a.h * 0.3 }, pts = K.arc(from, to, (k - 1) * 26 + 14, 5);
        K.play(K.spr(`o2-op3-ball${k}`, a.w * 0.36), pts.map((p, j) => ({ transform: K.pos(p.x, p.y, `scale(${[0.5, 1, 1, 1.1, 1.6][j]})`), opacity: j === 0 || j === 4 ? 0 : 1 })), { duration: 400, delay: 60 + k * 60, easing: 'cubic-bezier(.3,0,.4,1)' });
        K.later(60 + k * 60 + 380, () => { if (K.layer) K.htAt(to, NAMI.kind, a.w * 1.3, { dur: 320, under: true }); });
      });
    },
    hit(S, d, n) {
      // молния прорисовывается сверху вниз и держится паузу удара; по рамке карты бегут разряды
      namiBolt(S, d, n, 70, 110, 130);
      pop('o2-op3-arcs', d, d.w * 1.24, d.h * 1.16, { delay: 70, s: [1.1, 0.98, 1, 1.06], inMs: 40, settle: 40, hold: 150, out: 140 });
      ghost(d, '#fffbe0', [{ transform: P(d), opacity: 0 }, { transform: P(d), opacity: 0.9, offset: 0.35 }, { transform: P(d), opacity: 0 }], { duration: 170, delay: 60, easing: 'linear' });
      return 80;
    },
    close(S) {
      const { r, A } = S, items = (suf) => r.bs.map((b, i) => namiBox(S, b, i + 1, suf));
      // тройная молния разом
      r.bs.forEach((b, i) => namiBolt(S, b, i + 1, 50, 150, 160));
      const t = strike(A, [
        { bg: '#fff6c0', ms: 50, items: items('-k'), cards: r.bs, cardCol: '#071433' },
        { bg: '#071433', ms: 50, items: items('-w'), cards: r.bs, cardCol: '#fff6c0' },
      ], 50) || 0;
      K.later(50 + t, () => {
        if (!K.layer) return;
        flashA(A, '#fff6c0', 0.6, 240);
        K.shake(12, 460);
        K.shockAt({ x: r.x, y: r.bottom - 4 }, NAMI.kind, { from: 0.3, to: 1.3, size: r.W * 1.2, dur: 600, flat: 0.36 });
        r.bs.forEach((b) => pop('o2-op3-arcs', b, b.w * 1.24, b.h * 1.16, { s: [1.12, 0.98, 1, 1.1], inMs: 40, settle: 40, hold: 170, out: 180 }));
        fall('o2-op3-rain', A, 720, { drift: 50, under: false, peak: 0.8 });
      });
    },
  });

  // ================================================================= Йоруичи — «Шунко»
  const YORU = { kind: 'o2-bl1', dark: '#0c0518', a: '#ffcf6b', b: '#ffffff', veil: 'rgba(12, 5, 24, .82)', soft: '#ffe4a8' };
  const yoruArt = () => {
    const G = '#ffcf6b';
    const bg = backdrop('#05020b', '#1c0e34', '#3d2162', '4,1,9', 71, (g, rnd) => {
      streaks(g, rnd, 110, '#ffffff', 0.02, [90, 330]); // линии скорости
      streaks(g, rnd, 40, G, 0.02, [60, 200]);
      tone(g, 0, 400, 480, 640, 10, '#6a3ea8', (x, y) => Math.max(0, (y - 420) / 220) ** 1.4 * 3.6);
    });
    // крыло-разряд: веер молний из одной точки (нижний правый угол), вверх и влево
    const wing = T.make(256, 256, (g) => {
      const rnd = T.rng(17);
      for (let k = 0; k < 6; k++) { const a = -2.6 + k * 0.36, len = 150 + rnd() * 80; boltDraw(g, zigzag(rnd, 236, 236, 236 + Math.cos(a) * len, 236 + Math.sin(a) * len, 5, 0.1), 15 - k, G, '#fff', 0.85); }
      spark(g, 236, 236, 40, '#fff', 4);
    });
    // траектория: зигзаг через весь ряд
    const zig = T.make(640, 200, (g) => {
      const pts = [[8, 150], [130, 40], [226, 160], [330, 36], [424, 164], [520, 44], [632, 120]];
      boltDraw(g, pts, 16, G, '#fff', 0.25);
      pts.slice(1, -1).forEach(([x, y], i) => spark(g, x, y, i % 2 ? 30 : 40, '#fff', 4));
    });
    // росчерк: узкий клин с двумя остриями
    const slash = T.make(360, 110, (g) => {
      inkFill(g, band(curve((u) => [10 + u * 340, 55 - Math.sin(u * Math.PI) * 18], 14), (u) => Math.sin(u * Math.PI) ** 0.6 * 30 + 1), G, 7);
      g.fillStyle = '#fff'; g.fill(band(curve((u) => [40 + u * 280, 53 - Math.sin(u * Math.PI) * 17], 14), (u) => Math.sin(u * Math.PI) ** 0.6 * 13 + 0.5));
    });
    // общий разряд: молнии во все стороны
    const burst = T.make(480, 480, (g) => {
      const rnd = T.rng(41), c = 240;
      tone(g, 0, 0, 480, 480, 12, G, (x, y) => { const d = Math.hypot(x - c, y - c) / 230; return d > 1 || d < 0.3 ? 0 : (1 - d) * 6; });
      for (let k = 0; k < 9; k++) { const a = (k / 9) * TAU + rnd() * 0.3, len = 150 + rnd() * 80; boltDraw(g, zigzag(rnd, c, c, c + Math.cos(a) * len, c + Math.sin(a) * len, 6, 0.11), 20, G, '#fff', 0.85); }
      inkFill(g, starN(c, c, 8, 22, 60, 0.2), '#fff', 7);
    });
    return {
      'o2-bl1-bg': PIC('bleach-1', 'o2-bl1-bg'), 'o2-bl1-wing': PIC('bleach-1', 'o2-bl1-wing'), 'o2-bl1-zig': PIC('bleach-1', 'o2-bl1-zig'), 'o2-bl1-zig-g': PIC('bleach-1', 'o2-bl1-zig-g'), 'o2-bl1-zig-k': PIC('bleach-1', 'o2-bl1-zig-k'), 'o2-bl1-slash': PIC('bleach-1', 'o2-bl1-slash'), 'o2-bl1-burst': PIC('bleach-1', 'o2-bl1-burst'),
      ...hitKit(YORU.kind, G, ['spark', 'shard', 'dot'], 1011),
    };
  };
  const yoru = starScene('bleach-1', YORU, {
    lead: 600, gaps: [170, 130, 100, 90], tail: 620,
    open(S) {
      const { c, a, r, A, all, lead } = S, dirx = r.x >= a.x ? 1 : -1, T1 = all + 380;
      world('o2-bl1-bg', A, all + 780, { dx: 40, dy: 0 });
      // с плеч срываются два крыла-разряда
      [-1, 1].forEach((k) => pop('o2-bl1-wing', { x: a.x + k * a.w * 0.62, y: a.top + a.h * 0.16 }, a.w * 1.5, a.w * 1.5, { delay: 60 + (k > 0 ? 40 : 0), s: [0.3, 1.1, 1, 1.3], inMs: 90, hold: 170, out: 200, flip: k > 0 }));
      K.htAt(a, YORU.kind, Math.hypot(a.w, a.h) * 1.5, { dur: 520, delay: 60, under: true });
      // послеобразы — и её не видно: остаётся бледный контур
      [1, 2, 3].forEach((k) => ghost(a, '#ffe9b0', [
        { transform: P(a), opacity: 0 },
        { transform: K.pos(a.x + dirx * k * 10, a.y - k * 6, 'scale(1.02)'), opacity: 0.7 - k * 0.15, offset: 0.4 },
        { transform: K.pos(a.x + dirx * k * 26, a.y - k * 16, 'scale(1.04)'), opacity: 0 },
      ], { duration: 300, delay: 300 + k * 40, easing: 'ease-out' }));
      K.move(c, [{ opacity: 1 }, { opacity: 1, offset: 330 / T1 }, { opacity: 0.16, offset: 420 / T1 }, { opacity: 0.16, offset: (all + 120) / T1 }, { opacity: 1 }], { duration: T1, easing: 'linear' });
      // траектория через ряд: прорисовывается, пока идут удары
      const zw = r.W * 1.16, zh = zw * (200 / 640);
      S.zig = { x: r.x, y: r.y, w: zw, h: zh };
      drawOn('o2-bl1-zig', S.zig, zw, zh, { dir: dirx > 0 ? 'r' : 'l', delay: lead - 40, dur: all - lead + 40, hold: 140, out: 160, ease: 'linear', peak: 0.95, under: true });
    },
    hit(S, d, n) {
      // у цели на мгновение встаёт белый силуэт её карты — и росчерк
      const dir = n % 2 ? -1 : 1;
      ghost(d, '#fff', [
        { transform: K.pos(d.x + dir * d.w * 0.6, d.y - d.h * 0.12, 'skewX(-8deg) scale(.9)'), opacity: 0 },
        { transform: K.pos(d.x + dir * d.w * 0.34, d.y - d.h * 0.06, 'skewX(-8deg) scale(.94)'), opacity: 0.85, offset: 0.3 },
        { transform: K.pos(d.x, d.y, 'skewX(0deg) scale(1)'), opacity: 0 },
      ], { duration: 150, easing: 'ease-in' });
      pop('o2-bl1-slash', d, d.h * 1.5, d.h * 1.5 * (110 / 360), { delay: 50, s: [0.3, 1.1, 1, 1.25], rot: [40, 34, 32, 30], inMs: 50, settle: 30, hold: 60, out: 150, flip: dir < 0 });
      return 60;
    },
    close(S) {
      const { a, r, A } = S, z = S.zig || { x: r.x, y: r.y, w: r.W * 1.16, h: r.W * 0.36 }, item = (name) => ({ name, x: z.x, y: z.y, w: z.w * 1.1, h: z.h * 1.1 });
      // она снова на месте…
      ghost(a, '#fff', [{ transform: P(a, 'scale(1.1)'), opacity: 0.9 }, { transform: P(a), opacity: 0 }], { duration: 220, easing: 'ease-out' });
      // …а за рядом соперниц с опозданием гремит общий разряд
      const t = strike(A, [
        { bg: '#0c0518', ms: 50, items: [item('o2-bl1-zig-g')], cards: r.bs, cardCol: '#ffffff' },
        { bg: '#ffe9b0', ms: 50, items: [item('o2-bl1-zig-k')], cards: r.bs, cardCol: '#0c0518' },
      ], 140) || 0;
      K.later(140 + t, () => {
        if (!K.layer) return;
        flashA(A, '#fff2cc', 0.55, 220);
        K.shake(11, 440);
        pop('o2-bl1-burst', r, r.W * 1.35, r.W * 1.35, { s: [0.5, 1.08, 1, 1.3], rot: [0, 8, 10, 18], inMs: 60, hold: 100, out: 280, under: true });
        K.shockAt({ x: r.x, y: r.y }, YORU.kind, { from: 0.3, to: 1.3, size: r.W * 1.2, dur: 580, flat: 0.44 });
      });
    },
  });

  // ================================================================= Мицури — «Трепет первой любви»
  const MITSU = { kind: 'o2-kny1', dark: '#1a0616', a: '#ff9fd0', b: '#bff59e', veil: 'rgba(26, 5, 20, .8)', soft: '#ffd8ec' };
  const mitsuArt = () => {
    const PK = '#ff9fd0', PK_L = '#ffd8ec', GR = '#bff59e';
    const bg = backdrop('#10030c', '#3c1030', '#86305f', '10,2,8', 53, (g, rnd) => {
      tone(g, 0, 300, 480, 640, 10, '#d0508f', (x, y) => Math.max(0, (y - 320) / 320) ** 1.4 * 4);
      for (let k = 0; k < 10; k++) { g.globalAlpha = 0.07 + rnd() * 0.08; g.fillStyle = PK_L; g.fill(heartPath(rnd() * 480, rnd() * 640, 50 + rnd() * 90)); }
      for (let k = 0; k < 50; k++) { g.globalAlpha = 0.35 + rnd() * 0.6; g.fillStyle = k % 3 ? PK_L : GR; g.beginPath(); g.arc(rnd() * 480, rnd() * 640, 0.8 + rnd() * 1.8, 0, TAU); g.fill(); }
    });
    // лента клинка по кривой: салатовая кромка, розовое тело, белая середина
    const ribbon = (g, pts, w) => {
      g.fillStyle = INK; g.fill(band(pts, (u) => w(u) + 7));
      g.fillStyle = GR; g.fill(band(pts, w));
      g.fillStyle = PK; g.fill(band(pts, (u) => w(u) * 0.76));
      g.fillStyle = '#fff'; g.fill(band(pts, (u) => w(u) * 0.24));
    };
    // петля вокруг карты (середина холста — середина карты)
    const loop = T.make(400, 440, (g) => ribbon(g, curve((u) => { const a = -2.5 + u * 7.2; return [200 + Math.cos(a) * (150 - u * 14), 220 + Math.sin(a) * (176 - u * 16)]; }, 60), (u) => 14 + Math.sin(u * Math.PI) * 30));
    // лента в длину — волной: разматывается от её карты
    const whip = T.make(640, 120, (g) => ribbon(g, curve((u) => [10 + u * 620, 60 + Math.sin(u * 9) * 22 * (1 - u * 0.5)], 60), (u) => 40 * (1 - u * 0.7) + 6));
    // лента струной: общий разрез
    const taut = T.make(640, 60, (g) => { ribbon(g, [[6, 30], [200, 28], [440, 32], [634, 30]], (u) => 12 + Math.sin(u * Math.PI) * 30); for (const [x, sz] of [[120, 26], [330, 34], [520, 24]]) spark(g, x, 30, sz, '#fff', 3); });
    // крест на карте: два клина
    const xcut = T.make(240, 320, (g) => {
      for (const [x0, y0, x1, y1] of [[30, 40, 210, 280], [210, 40, 30, 280]]) {
        inkFill(g, band(curve((u) => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u], 10), (u) => Math.sin(u * Math.PI) ** 0.6 * 26 + 1), PK, 7);
        g.fillStyle = '#fff'; g.fill(band(curve((u) => [x0 + (x1 - x0) * (0.1 + u * 0.8), y0 + (y1 - y0) * (0.1 + u * 0.8)], 10), (u) => Math.sin(u * Math.PI) ** 0.6 * 10 + 0.5));
      }
    });
    const hearts = T.make(320, 240, (g) => { const rnd = T.rng(27); for (let k = 0; k < 22; k++) inkFill(g, heartPath(16 + rnd() * 288, 16 + rnd() * 208, 12 + rnd() * 20), k % 3 ? PK : k % 2 ? '#fff' : GR, 3.4); });
    return {
      'o2-kny1-bg': PIC('kny-1', 'o2-kny1-bg'), 'o2-kny1-loop': PIC('kny-1', 'o2-kny1-loop'), 'o2-kny1-whip': PIC('kny-1', 'o2-kny1-whip'), 'o2-kny1-taut': taut, 'o2-kny1-taut-w': flat(taut, '#ffffff'), 'o2-kny1-taut-k': flat(taut, '#5a0f3c'), 'o2-kny1-xcut': PIC('kny-1', 'o2-kny1-xcut'), 'o2-kny1-hearts': hearts,
      ...hitKit(MITSU.kind, PK, ['heart', 'spark', 'dot'], 1111),
    };
  };
  const mitsu = starScene('kny-1', MITSU, {
    lead: 580, gap: 180,
    open(S) {
      const { a, r, A, all, lead } = S;
      world('o2-kny1-bg', A, all + 720, { dx: -14, dy: 14 });
      K.linesAt(a, MITSU.kind, Math.hypot(a.w, a.h) * 1.9, { dur: 300, delay: 40, inward: true });
      // лента разматывается из-за её карты к ряду соперниц и вьётся — по ней бежит волна (версия 3: стояла картинкой)
      const len = Math.hypot(r.x - a.x, r.y - a.y), ang = (Math.atan2(r.y - a.y, r.x - a.x) * 180) / Math.PI;
      waveOn('o2-kny1-whip', { x: (a.x + r.x) / 2, y: (a.y + r.y) / 2 }, len, len * 0.19, { rot: ang, delay: 120, dur: 300, hold: lead - 380, out: 160 });
    },
    hit(S, d, n) {
      // петля прорисовывается вокруг цели и затягивается ударом — на карте остаётся крест
      const w = d.h * 1.4;
      drawOn('o2-kny1-loop', d, w, w * 1.1, { dir: n % 2 ? 'l' : 'r', dur: 110, hold: 30, out: 140, ease: 'linear' });
      pop('o2-kny1-xcut', d, d.w * 1.2, d.h * 1.07, { delay: 130, s: [1.3, 0.96, 1, 1.12], inMs: 50, settle: 40, hold: 110, out: 180 });
      return 130;
    },
    close(S) {
      const { r, A } = S, tw = r.W * 1.3, th = tw * (60 / 640) * 1.6, item = (name) => ({ name, x: r.x, y: r.y, w: tw, h: th });
      // лента натянута струной через весь ряд — один общий разрез
      drawOn('o2-kny1-taut', r, tw, th, { dir: 'r', dur: 60, hold: 200, out: 200, ease: 'linear' });
      const t = strike(A, [
        { bg: '#ff7fc0', ms: 50, items: [item('o2-kny1-taut-w')], cards: r.bs, cardCol: '#5a0f3c' },
        { bg: '#fff0f8', ms: 50, items: [item('o2-kny1-taut-k')], cards: r.bs, cardCol: '#ff7fc0' },
      ], 60) || 0;
      K.later(60 + t, () => {
        if (!K.layer) return;
        flashA(A, '#ffd8ec', 0.5, 220);
        K.shake(9, 400);
        K.shockAt({ x: r.x, y: r.y }, MITSU.kind, { from: 0.3, to: 1.3, size: r.W * 1.2, dur: 580, flat: 0.44 });
        fall('o2-kny1-hearts', A, 760, { drift: 20, under: false });
      });
    },
  });

  // ================================================================= Микаса — «Привод и клинки»
  const MIKASA = { kind: 'o2-aot1', dark: '#090b0f', a: '#e9eef4', b: '#ff5f5f', veil: 'rgba(7, 9, 12, .84)', soft: '#ffb0b0' };
  const mikasaArt = () => {
    const ST = '#e3e9f0', ST_D = '#8f9aa8', RED = '#e8303e', RED_D = '#a5121f';
    const bg = backdrop('#030405', '#161b23', '#2e3744', '2,3,4', 63, (g, rnd) => {
      streaks(g, rnd, 120, '#ffffff', -0.5, [80, 300]);
      tone(g, 0, 380, 480, 640, 10, '#5b6878', (x, y) => Math.max(0, (y - 400) / 240) ** 1.4 * 3.6);
    });
    // трос с якорем: остриё справа
    const wire = T.make(640, 28, (g) => { inkLine(g, poly([[4, 14], [600, 14]], false), ST, 3.4, 8); inkFill(g, poly([[596, 4], [636, 14], [596, 24], [604, 14]]), ST, 5); });
    // диск двух клинков: два серпа по кругу и дуги скорости
    const blades = T.make(320, 320, (g) => {
      const c = 160;
      g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 3; g.lineCap = 'round';
      for (const [r, a0, a1] of [[138, 0.3, 1.5], [138, 3.4, 4.6], [108, 1.9, 2.8], [108, 5, 5.9]]) { g.beginPath(); g.arc(c, c, r, a0, a1); g.stroke(); }
      for (const off of [0, Math.PI]) {
        inkFill(g, crescent(c, c, 120, off - 0.2, off + 1.9, 44), ST, 8);
        g.fillStyle = ST_D; g.fill(crescent(c, c, 106, off + 0.1, off + 1.6, 16));
        g.fillStyle = '#fff'; g.fill(crescent(c, c, 126, off, off + 1.7, 14));
      }
      inkFill(g, disc(c, c, 16), ST_D, 6);
    });
    // шарф-след: алая лента
    const scarf = T.make(640, 140, (g) => {
      const w = (u) => 10 + Math.sin(u * Math.PI) ** 0.5 * 54 * (0.5 + u * 0.5), line = (dy, ph = 0) => curve((u) => [8 + u * 624, 70 + dy + Math.sin(u * 7 + ph) * 16], 50);
      g.fillStyle = INK; g.fill(band(line(0), (u) => w(u) + 8));
      g.fillStyle = RED; g.fill(band(line(0), w));
      g.fillStyle = RED_D; g.fill(band(line(14), (u) => w(u) * 0.36));
      g.fillStyle = '#ff8a8a'; g.fill(band(line(-14, 0.4), (u) => w(u) * 0.1));
    });
    // двойной серп по карте
    const cres = T.make(320, 320, (g) => {
      for (const [cx, cy, a0, a1] of [[90, 230, -1.3, 0.25], [230, 90, 1.85, 3.4]]) { inkFill(g, crescent(cx, cy, 170, a0, a1, 46), ST, 8); g.fillStyle = '#fff'; g.fill(crescent(cx, cy, 172, a0 + 0.12, a1 - 0.12, 18)); }
    });
    // крест из двух резов во всю ширину ряда
    const xrow = T.make(640, 300, (g) => {
      for (const [x0, y0, x1, y1] of [[10, 30, 630, 270], [630, 30, 10, 270]]) {
        inkFill(g, band(curve((u) => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u], 12), (u) => Math.sin(u * Math.PI) ** 0.55 * 38 + 1), ST, 8);
        g.fillStyle = '#fff'; g.fill(band(curve((u) => [x0 + (x1 - x0) * (0.06 + u * 0.88), y0 + (y1 - y0) * (0.06 + u * 0.88)], 12), (u) => Math.sin(u * Math.PI) ** 0.55 * 15 + 0.5));
      }
    });
    return {
      'o2-aot1-bg': PIC('aot-1', 'o2-aot1-bg'), 'o2-aot1-wire': wire, 'o2-aot1-disc': PIC('aot-1', 'o2-aot1-disc'), 'o2-aot1-scarf': PIC('aot-1', 'o2-aot1-scarf'), 'o2-aot1-scarf-r': PIC('aot-1', 'o2-aot1-scarf-r'), 'o2-aot1-cres': PIC('aot-1', 'o2-aot1-cres'),
      'o2-aot1-xrow': PIC('aot-1', 'o2-aot1-xrow'), 'o2-aot1-xrow-w': PIC('aot-1', 'o2-aot1-xrow-w'), 'o2-aot1-xrow-k': PIC('aot-1', 'o2-aot1-xrow-k'), 'o2-aot1-sparks': PIC('aot-1', 'o2-aot1-sparks'),
      ...hitKit(MIKASA.kind, ST, ['shard', 'diamond', 'dot'], 1211),
    };
  };
  const mikasa = starScene('aot-1', MIKASA, {
    lead: 600, gap: 150,
    open(S) {
      const { a, r, A, all, lead } = S;
      world('o2-aot1-bg', A, all + 720, { dx: 30, dy: 0 });
      K.linesAt(a, MIKASA.kind, Math.hypot(a.w, a.h) * 1.9, { dur: 300, delay: 40, inward: true });
      // два троса выстреливают к дальним краям ряда; в точках зацепа — искра
      [-1, 1].forEach((k, i) => {
        const to = { x: k < 0 ? r.x0 - 4 : r.x1 + 4, y: r.y - r.h * 0.3 }, from = { x: a.x + k * a.w * 0.3, y: a.y - a.h * 0.1 };
        const len = Math.hypot(to.x - from.x, to.y - from.y), ang = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
        drawOn('o2-aot1-wire', { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, len, Math.max(10, len * 0.05), { dir: 'r', rot: ang, delay: 100 + i * 60, dur: 110, hold: all - 200, out: 140, ease: 'linear', life: { ty: 1.4, period: 110 } });
        K.later(210 + i * 60, () => { if (K.layer) { K.flareAt(to, 34, 200); K.htAt(to, MIKASA.kind, 60, { dur: 300 }); } });
      });
      // диск клинков проносится по ряду, за ним — алый след шарфа
      const span = all - lead + 120, fwd = a.x <= r.x ? 1 : -1, xs = fwd > 0 ? [r.x0 - r.w * 0.5, r.x1 + r.w * 0.5] : [r.x1 + r.w * 0.5, r.x0 - r.w * 0.5], X = (u) => xs[0] + (xs[1] - xs[0]) * u;
      K.play(K.spr('o2-aot1-disc', r.h * 1.05), [
        { transform: K.pos(X(0), r.y, 'rotate(0deg) scale(.6)'), opacity: 0 },
        { transform: K.pos(X(0.08), r.y, `rotate(${fwd * 120}deg) scale(1)`), opacity: 1, offset: 0.08 },
        { transform: K.pos(X(0.92), r.y, `rotate(${fwd * 1300}deg) scale(1)`), opacity: 1, offset: 0.92 },
        { transform: K.pos(X(1), r.y, `rotate(${fwd * 1440}deg) scale(.7)`), opacity: 0 },
      ], { duration: span, delay: lead - 90, easing: 'linear' });
      drawOn('o2-aot1-scarf', { x: r.x, y: r.y + r.h * 0.06 }, r.W * 1.3, r.W * 1.3 * (140 / 640), { dir: fwd > 0 ? 'r' : 'l', delay: lead - 60, dur: span, hold: 40, out: 180, ease: 'linear', peak: 0.92 });
    },
    hit(S, d, n) {
      const q = n % 2 ? 90 : 0;
      pop('o2-aot1-cres', d, d.h * 1.3, d.h * 1.3, { s: [0.4, 1.1, 1, 1.25], rot: [q - 30, q - 8, q, q + 12], inMs: 50, settle: 30, hold: 60, out: 150 });
      pop('o2-aot1-sparks', { x: d.x, y: d.y - d.h * 0.3 }, d.h * 0.9, d.h * 0.9, { delay: 40, s: [0.3, 1, 1.1, 1.3], inMs: 60, settle: 80, hold: 20, out: 200 });
      return 50;
    },
    close(S) {
      const { r, A } = S, xw = r.W * 1.3, xh = xw * (300 / 640), item = (name, w = xw, hh = xh) => ({ name, x: r.x, y: r.y, w, h: hh });
      drawOn('o2-aot1-xrow', r, xw, xh, { dir: 'r', dur: 60, hold: 160, out: 200, ease: 'linear' });
      const t = strike(A, [
        { bg: '#090b0f', ms: 50, items: [item('o2-aot1-scarf-r', r.W * 1.4, r.W * 1.4 * (140 / 640)), item('o2-aot1-xrow-w')], cards: r.bs, cardCol: '#2e3744' },
        { bg: '#f1f4f8', ms: 50, items: [item('o2-aot1-xrow-k')], cards: r.bs, cardCol: '#e8303e' },
      ], 60) || 0;
      K.later(60 + t, () => {
        if (!K.layer) return;
        flashA(A, '#ffffff', 0.5, 220);
        K.shake(11, 440);
        K.shockAt({ x: r.x, y: r.y }, MIKASA.kind, { from: 0.3, to: 1.3, size: r.W * 1.2, dur: 580, flat: 0.44 });
        for (const up of [1, 0]) pop('o2-aot1-sparks', { x: r.x, y: r.y + (up ? -1 : 1) * r.h * 0.5 }, r.h * 1.1, r.h * 1.1, { s: [0.3, 1.05, 1.12, 1.4], rot: up ? [0, 0, 0, 0] : [180, 180, 180, 180], inMs: 70, settle: 120, hold: 30, out: 280 });
      });
    },
  });

  // ================================================================= Резе — «Бомба»
  const REZE = { kind: 'o2-csm5', dark: '#0c0603', a: '#ff9a3c', b: '#ffe2a0', veil: 'rgba(12, 6, 3, .84)', soft: '#ffd2a0' };
  const rezeArt = () => {
    const OR = '#ff9a3c', OR_D = '#e0531a', YL = '#ffe27a', SM = ['#8a7a70', '#5a4c46', '#33292a'];
    const bg = backdrop('#040201', '#1e0f07', '#52240c', '4,2,1', 83, (g, rnd) => {
      for (const [cx, cy, rx, ry, col] of [[120, 60, 200, 90, '#120906'], [380, 90, 210, 100, '#170b07']]) { g.fillStyle = col; g.fill(scallop(rnd, cx, cy, rx, ry, 10, 0.25, 0.55)); }
      tone(g, 0, 360, 480, 640, 10, '#c2511a', (x, y) => Math.max(0, (y - 380) / 260) ** 1.3 * 4.2);
      for (let k = 0; k < 80; k++) { g.globalAlpha = 0.4 + rnd() * 0.6; g.fillStyle = k % 3 ? '#ffb46b' : '#fff'; g.beginPath(); g.arc(rnd() * 480, 120 + rnd() * 520, 0.7 + rnd() * 2, 0, TAU); g.fill(); }
    });
    // взрыв: кольцо дыма, огненный шар, жёлтое ядро, белая сердцевина
    const boomDraw = (g, rnd, c, R) => {
      const smoke = scallop(rnd, c, c, R, R * 0.96, 13, 0.24, 0.6), fire = scallop(rnd, c, c, R * 0.74, R * 0.7, 11, 0.26, 0.55), core = scallop(rnd, c, c, R * 0.46, R * 0.44, 9, 0.24, 0.5);
      inkFill(g, smoke, SM[1], 9);
      inside(g, smoke, () => { g.fillStyle = SM[0]; g.beginPath(); g.arc(c - R * 0.3, c - R * 0.35, R * 0.8, 0, TAU); g.fill(); tone(g, c - R, c, c + R, c + R, 10, SM[2], (x, y) => Math.max(0, (y - c) / R) * 4.4); });
      inkFill(g, fire, OR, 7);
      inside(g, fire, () => {
        g.fillStyle = OR_D; g.beginPath(); g.arc(c + R * 0.3, c + R * 0.34, R * 0.6, 0, TAU); g.fill();
        tone(g, c - R, c - R, c + R, c + R, 9, YL, (x, y) => { const d = Math.hypot(x - c, y - c) / (R * 0.74); return d > 1 ? 0 : (1 - d) * 3; });
      });
      inkFill(g, core, YL, 5);
      g.fillStyle = '#fff'; g.fill(scallop(rnd, c, c, R * 0.26, R * 0.25, 8, 0.2, 0.5));
    };
    const boom = T.make(320, 320, (g) => {
      const rnd = T.rng(91);
      wedges(g, 160, 160, 16, rnd, [120, 136], [150, 158], [0.02, 0.05], [INK]);
      boomDraw(g, rnd, 160, 122);
      for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU + 0.3; spark(g, 160 + Math.cos(a) * 138, 160 + Math.sin(a) * 138, 16 + (k % 2) * 8, YL, 3); }
    });
    const smoke = T.make(256, 256, (g) => {
      const rnd = T.rng(15);
      for (const [x, y, r] of [[92, 150, 66], [164, 136, 60], [128, 84, 54]]) {
        const p = scallop(rnd, x, y, r, r * 0.9, 9, 0.24, 0.55);
        inkFill(g, p, SM[1], 7);
        inside(g, p, () => { g.fillStyle = SM[0]; g.beginPath(); g.arc(x - r * 0.3, y - r * 0.3, r * 0.7, 0, TAU); g.fill(); tone(g, x - r, y, x + r, y + r, 9, SM[2], (px, py) => Math.max(0, (py - y) / r) * 3.6); });
      }
    });
    // общий взрыв за рядом: стена огня и дыма во всю ширину
    const plume = T.make(640, 420, (g) => {
      const rnd = T.rng(33);
      wedges(g, 320, 250, 26, rnd, [150, 190], [300, 330], [0.015, 0.04], [INK, OR]);
      for (const [x, R] of [[130, 100], [510, 104], [320, 150]]) { g.save(); g.translate(x - 160, 90); boomDraw(g, rnd, 160, R); g.restore(); }
    });
    const ash = T.make(320, 240, (g) => { const rnd = T.rng(18); for (let k = 0; k < 50; k++) { g.globalAlpha = 0.5 + rnd() * 0.5; g.fillStyle = k % 3 === 0 ? OR : k % 3 === 1 ? '#3a2a24' : YL; const sz = 1.4 + rnd() * 3; g.fillRect(rnd() * 320, rnd() * 240, sz, sz * (0.6 + rnd())); } });
    // чека: кольцо со шпилькой
    const pin = T.make(96, 96, (g) => {
      g.lineCap = 'round';
      inkLine(g, poly([[48, 50], [48, 88]], false), '#cfd6de', 5, 10);
      g.strokeStyle = INK; g.lineWidth = 12; g.beginPath(); g.arc(48, 30, 20, 0, TAU); g.stroke();
      g.strokeStyle = '#e8edf2'; g.lineWidth = 6; g.beginPath(); g.arc(48, 30, 20, 0, TAU); g.stroke();
    });
    const fuse = T.make(640, 28, (g) => { const p = poly(curve((u) => [6 + u * 628, 14 + Math.sin(u * 14) * 5], 50), false); inkLine(g, p, '#6a4a2e', 4, 9); g.setLineDash([6, 10]); g.strokeStyle = '#ffd27a'; g.lineWidth = 2; g.stroke(p); g.setLineDash([]); });
    const flare = T.make(128, 128, (g) => {
      tone(g, 0, 0, 128, 128, 8, OR, (x, y) => { const d = Math.hypot(x - 64, y - 64) / 60; return d > 1 ? 0 : (1 - d) * 3.4; });
      inkFill(g, starN(64, 64, 8, 9, 54, 0.2), YL, 6);
      g.fillStyle = '#fff'; g.fill(starN(64, 64, 8, 6, 30, 0.2));
    });
    return {
      'o2-csm5-bg': PIC('csm-5', 'o2-csm5-bg'), 'o2-csm5-boom': PIC('csm-5', 'o2-csm5-boom'), 'o2-csm5-smoke': PIC('csm-5', 'o2-csm5-smoke'), 'o2-csm5-plume': PIC('csm-5', 'o2-csm5-plume'), 'o2-csm5-plume-k': PIC('csm-5', 'o2-csm5-plume-k'), 'o2-csm5-plume-w': PIC('csm-5', 'o2-csm5-plume-w'),
      'o2-csm5-ash': ash, 'o2-csm5-pin': PIC('csm-5', 'o2-csm5-pin'), 'o2-csm5-fuse': fuse, 'o2-csm5-flare': flare,
      'o2-csm5-bomb': PIC('csm-5', 'o2-csm5-bomb'), 'o2-csm5-spark': PIC('csm-5', 'o2-csm5-spark'), 'o2-csm5-flash': PIC('csm-5', 'o2-csm5-flash'), 'o2-csm5-mush': PIC('csm-5', 'o2-csm5-mush'), 'o2-csm5-ring': PIC('csm-5', 'o2-csm5-ring'),
      ...hitKit(REZE.kind, OR, ['shard', 'spark', 'dot'], 1311),
    };
  };
  // Резе, версия 3 «получше» (19.11.2026, хозяин игры: «у резе получше сделай»): вместо шнура с огоньком — бомбы. Чека
  // срывается с её карты и улетает; в каждую соперницу по дуге летит бомба с горящим фитилём, долетев — подпрыгивает и
  // трясётся всё чаще, фитиль шипит, пока на своём ударе не взорвётся (вспышка, два огненных шара, огненное кольцо, дым
  // поднимается); финал — стена огня раскрывается от середины, цепочка взрывов по ряду, гриб дыма над ним.
  const PIN_A = 1.307; // ширина к высоте у картинки чеки (Nano Banana Pro, белая середина кольца выбита — patch/cut_pin.py)
  const reze = starScene('csm-5', REZE, {
    lead: 660, gap: 190, power: 1.45,
    open(S) {
      const { a, r, A, all, lead } = S;
      world('o2-csm5-bg', A, all + 760, { dx: 0, dy: 18 });
      // чека срывается с её карты и улетает, крутясь; вспышка и толчок
      const p0 = { x: a.x + a.w * 0.12, y: a.top + a.h * 0.18 }, pw = a.w * 0.6;
      K.play(K.spr('o2-csm5-pin', 0, { w: pw * PIN_A, h: pw }), [
        { transform: K.pos(p0.x, p0.y, 'rotate(15deg) scale(.4)'), opacity: 0, easing: 'ease-out' },
        { transform: K.pos(p0.x, p0.y, 'rotate(15deg) scale(1)'), opacity: 1, offset: 0.18, easing: 'ease-in-out' },
        { transform: K.pos(p0.x + 6, p0.y - 10, 'rotate(22deg) scale(1.04, 1.12)'), opacity: 1, offset: 0.42, easing: 'cubic-bezier(.6,0,.9,.4)' },
        { transform: K.pos(p0.x + 40, p0.y - 70, 'rotate(160deg) scale(1)'), opacity: 1, offset: 0.66, easing: 'ease-out' },
        { transform: K.pos(p0.x + 90, p0.y - 40, 'rotate(420deg) scale(.8)'), opacity: 0 },
      ], { duration: 620, delay: 40, easing: 'linear' });
      K.later(300, () => { if (K.layer) { K.flareAt(p0, 46, 220); K.haptic('light'); } });
      // бомбы: на каждую соперницу своя, по дуге из её карты; долетев — подпрыгивает и трясётся всё чаще, фитиль шипит
      const BH = a.w * 0.7, BW = BH * (266 / 300), tip = { x: BW * 0.19, y: -BH * 0.38 };
      S.bombs = r.bs.map((b, i) => {
        const from = { x: a.x + (i - (r.bs.length - 1) / 2) * a.w * 0.2, y: a.top + a.h * 0.3 }, to = { x: b.x, y: b.y + b.h * 0.14 };
        const t0 = 260 + i * 70, fly = Math.max(260, lead - 120 - t0), L = fly + Math.max(300, all + 520 - (t0 + fly)), f = (ms) => Math.min(1, ms / L);
        const pts = K.arc(from, to, (b.x < a.x ? -1 : 1) * 70, 6), spin = i % 2 ? -1 : 1;
        const kf = pts.map((p, j) => ({ transform: K.pos(p.x, p.y, `rotate(${spin * j * 72}deg) scale(${[0.35, 0.75, 0.95, 1, 1, 1][j]})`), opacity: j ? 1 : 0, offset: f((fly * j) / (pts.length - 1)) }));
        const land = (dx, dy, deg, sc) => K.pos(to.x + dx, to.y + dy, `rotate(${spin * 360 + deg}deg) scale(${sc})`);
        kf.push({ transform: land(0, -16, 8, 1.06), opacity: 1, offset: f(fly + 90), easing: 'ease-in' }, { transform: land(0, 0, -4, 1), opacity: 1, offset: f(fly + 170) });
        for (let t = fly + 170, j = 0, step = 120; t + step < L - 40; t += step, j++, step = Math.max(50, step * 0.82)) kf.push({ transform: land(j % 2 ? 2 : -2, 0, j % 2 ? 6 : -6, 1 + 0.04 * (j % 2)), opacity: 1, offset: f(t + step) });
        kf.push({ transform: land(0, 0, 0, 1.2), opacity: 0, offset: 1 });
        const e = K.spr('o2-csm5-bomb', 0, { w: BW, h: BH });
        K.play(e, kf, { duration: L, delay: t0, easing: 'linear' });
        // искра на фитиле: появляется, когда бомба легла, и шипит до взрыва
        const at = (sc, deg = 0) => K.pos(to.x + tip.x, to.y + tip.y, `rotate(${deg}deg) scale(${sc})`);
        const sk = [{ transform: at(0.3), opacity: 0, offset: 0 }, { transform: at(0.3), opacity: 0, offset: f(fly + 120) }];
        for (let t = fly + 170, j = 0; t < L - 60; t += 70, j++) sk.push({ transform: at(j % 2 ? 0.8 : 1.2, (j * 47) % 360), opacity: 1, offset: f(t) });
        sk.push({ transform: at(1.6), opacity: 0, offset: 1 });
        const sp = K.spr('o2-csm5-spark', BH * 0.42);
        K.play(sp, sk, { duration: L, delay: t0, easing: 'linear' });
        return { x: b.x, e, s: sp };
      });
    },
    hit(S, d, n) {
      // бомба у цели взрывается: белая вспышка, два огненных шара в разные стороны, огненное кольцо, дым поднимается за картой
      const bm = nearest(S.bombs, d.x);
      if (bm && Math.abs(bm.x - d.x) < d.w * 0.6) { bm.e.remove(); bm.s.remove(); bm.x = 1e9; }
      const c = { x: d.x, y: d.y + d.h * 0.1 };
      ghost(d, '#fff', [{ transform: P(d), opacity: 0.95 }, { transform: P(d), opacity: 0 }], { duration: 120, easing: 'linear' });
      pop('o2-csm5-flash', c, d.h * 1.3, d.h * 1.3, { s: [0.3, 1.2, 1.25, 1.5], rot: [n * 30, n * 30 + 12, n * 30 + 14, n * 30 + 20], inMs: 50, settle: 20, hold: 10, out: 120 });
      pop('o2-csm5-boom', c, d.h * 1.5, d.h * 1.5, { delay: 40, s: [0.25, 1.1, 1.2, 1.45], rot: [n * 40, n * 40 + 18, n * 40 + 30, n * 40 + 50], inMs: 90, settle: 120, hold: 40, out: 220 });
      pop('o2-csm5-boom', { x: c.x + d.w * 0.12, y: c.y - d.h * 0.08 }, d.h * 1.1, d.h * 1.1, { delay: 90, s: [0.2, 0.95, 1.05, 1.3], rot: [-n * 30, -n * 30 - 24, -n * 30 - 36, -n * 30 - 60], inMs: 100, settle: 100, hold: 30, out: 200, flip: true });
      pop('o2-csm5-ring', c, d.h * 1.25, d.h * 1.25, { delay: 30, s: [0.3, 1, 1.25, 1.6], rot: [0, 10, 14, 20], inMs: 90, settle: 60, hold: 0, out: 200, under: true });
      [0, 1].forEach((k) => K.play(K.sprUnder('o2-csm5-smoke', d.h * (1.05 + k * 0.25)), [
        { transform: K.pos(c.x + (k ? 14 : -10), c.y, 'scale(.5)'), opacity: 0 },
        { transform: K.pos(c.x + (k ? 18 : -14), c.y - d.h * 0.25, 'scale(1)'), opacity: 0.95, offset: 0.3 },
        { transform: K.pos(c.x + (k ? 26 : -22), c.y - d.h * 0.75, `rotate(${k ? 8 : -8}deg) scale(1.45)`), opacity: 0 },
      ], { duration: 820 + k * 180, delay: 160 + k * 60, easing: 'cubic-bezier(.2,.6,.4,1)' }));
      return 60;
    },
    close(S) {
      const { r, A } = S, pw = r.W * 1.5, ph = pw * (420 / 640), at = { x: r.x, y: r.y - r.h * 0.1 }, item = (name) => ({ name, x: at.x, y: at.y, w: pw, h: ph });
      for (const bm of S.bombs || []) if (bm.x < 1e9) { bm.e.remove(); bm.s.remove(); bm.x = 1e9; } // цель упала раньше — бомба уходит с финалом
      const t = strike(A, [
        { bg: '#ff9a3c', ms: 50, items: [item('o2-csm5-plume-k')], cards: r.bs, cardCol: '#0c0603' },
        { bg: '#0c0603', ms: 50, items: [item('o2-csm5-plume-w')], cards: r.bs, cardCol: '#ff9a3c' },
      ]) || 0;
      K.later(t, () => {
        if (!K.layer) return;
        flashA(A, '#ffd9a0', 0.6, 260);
        K.shake(13, 560);
        // стена огня раскрывается от середины в стороны
        K.play(K.sprUnder('o2-csm5-plume', 0, { w: pw, h: ph }), [
          { transform: K.pos(at.x, at.y, 'scale(.25, .5)'), opacity: 0, easing: 'cubic-bezier(.1,.8,.2,1)' },
          { transform: K.pos(at.x, at.y, 'scale(1.05, 1)'), opacity: 1, offset: 0.3 },
          { transform: K.pos(at.x, at.y - 10, 'scale(1.12, 1.06)'), opacity: 1, offset: 0.6, easing: 'ease-in' },
          { transform: K.pos(at.x, at.y - 24, 'scale(1.25, 1.15)'), opacity: 0 },
        ], { duration: 760, easing: 'linear' });
        // цепочка взрывов по ряду слева направо
        const n = K.lite ? 3 : 5;
        for (let k = 0; k < n; k++) {
          const x = r.x0 + ((k + 0.5) / n) * r.W, y = r.y + (k % 2 ? -1 : 1) * r.h * 0.12;
          pop('o2-csm5-flash', { x, y }, r.h * 0.9, r.h * 0.9, { delay: k * 70, s: [0.3, 1.1, 1.2, 1.4], inMs: 50, settle: 20, hold: 0, out: 110 });
          pop('o2-csm5-boom', { x, y }, r.h * 1.15, r.h * 1.15, { delay: 30 + k * 70, s: [0.3, 1.05, 1.15, 1.35], rot: [k * 50, k * 50 + 15, k * 50 + 25, k * 50 + 40], inMs: 90, settle: 90, hold: 40, out: 220, flip: k % 2 === 1 });
        }
        // гриб дыма поднимается над рядом
        const mh = r.h * 2.2, mw = mh * (477 / 560);
        K.play(K.sprUnder('o2-csm5-mush', 0, { w: mw, h: mh }), [
          { transform: K.pos(r.x, r.y - r.h * 0.2, 'scale(.3, .2)'), opacity: 0, easing: 'cubic-bezier(.2,.8,.3,1)' },
          { transform: K.pos(r.x, r.y - r.h * 0.55, 'scale(.9)'), opacity: 1, offset: 0.35 },
          { transform: K.pos(r.x, r.y - r.h * 0.8, 'scale(1.1)'), opacity: 0.9, offset: 0.75, easing: 'ease-in' },
          { transform: K.pos(r.x, r.y - r.h, 'scale(1.25)'), opacity: 0 },
        ], { duration: 1300, delay: 120, easing: 'linear' });
        K.shockAt({ x: r.x, y: r.y }, REZE.kind, { from: 0.3, to: 1.4, size: r.W * 1.25, dur: 640, flat: 0.44 });
        fall('o2-csm5-ash', A, 900, { drift: 24, under: false });
      });
    },
  });

  // ================================================================= Тацумаки — «Психокинез»
  const TATSU = { kind: 'o2-opm1', dark: '#03120a', a: '#63f5a0', b: '#dbffea', veil: 'rgba(3, 16, 9, .84)', soft: '#b0ffd0' };
  const tatsuArt = () => {
    const GRN = '#63f5a0', RK = ['#d3dcd6', '#94a39a', '#57665d'];
    const bg = backdrop('#010804', '#0a2817', '#17522f', '1,6,3', 93, (g, rnd) => {
      g.lineCap = 'round';
      for (let k = 0; k < 14; k++) { const r = 60 + k * 26, a0 = k * 0.9 + rnd(), len = 1.2 + rnd() * 1.6; g.globalAlpha = 0.1 + rnd() * 0.14; g.strokeStyle = k % 3 ? GRN : '#dbffea'; g.lineWidth = 2 + rnd() * 5; g.beginPath(); g.ellipse(240, 320, r, r * 1.1, 0, a0, a0 + len); g.stroke(); }
      g.globalAlpha = 1;
      tone(g, 0, 380, 480, 640, 10, '#2f9a5c', (x, y) => Math.max(0, (y - 400) / 240) ** 1.4 * 3.8);
      for (let k = 0; k < 26; k++) rockDraw(g, rnd, rnd() * 480, rnd() * 640, 3 + rnd() * 6, 5, RK, null, 0.4);
    });
    const rock = (seed, n) => T.make(180, 180, (g) => rockDraw(g, T.rng(seed), 90, 90, 70, n, RK, GRN));
    const big = T.make(360, 340, (g) => {
      rockDraw(g, T.rng(55), 180, 170, 150, 9, RK, GRN);
      for (const [x, y, r] of [[110, 120, 22], [230, 210, 30], [170, 250, 16]]) { g.fillStyle = RK[2]; g.beginPath(); g.ellipse(x, y, r, r * 0.6, 0.4, 0, TAU); g.fill(); }
    });
    // вихрь вокруг карты: дуги по кругу
    const aura = T.make(320, 320, (g) => { for (let k = 0; k < 9; k++) { const a0 = (k / 9) * TAU; inkFill(g, crescent(160, 160, 96 + (k % 3) * 22, a0, a0 + 0.9, 13 + (k % 2) * 6), k % 3 ? GRN : '#dbffea', 5); } });
    // трещины по полу (эллипс)
    const floor = T.make(512, 180, (g) => {
      const rnd = T.rng(77), paths = [];
      for (let k = 0; k < 11; k++) { const a = (k / 11) * TAU; paths.push(poly(zigzag(rnd, 256, 90, 256 + Math.cos(a) * (190 + rnd() * 50), 90 + Math.sin(a) * (58 + rnd() * 20), 5, 0.08), false)); }
      g.lineJoin = 'round'; g.lineCap = 'round';
      for (const p of paths) { g.strokeStyle = INK; g.lineWidth = 9; g.stroke(p); }
      for (const p of paths) { g.strokeStyle = '#dbffea'; g.lineWidth = 3.4; g.stroke(p); }
    });
    const grit = T.make(320, 240, (g) => { const rnd = T.rng(14); for (let k = 0; k < 26; k++) rockDraw(g, rnd, 12 + rnd() * 296, 12 + rnd() * 216, 3 + rnd() * 7, 5, RK, null, 0.45); });
    const chip = T.make(96, 144, (g) => rockDraw(g, T.rng(9), 48, 72, 42, 7, RK));
    return {
      'o2-opm1-bg': PIC('opm-1', 'o2-opm1-bg'), 'o2-opm1-rock0': PIC('opm-1', 'o2-opm1-rock0'), 'o2-opm1-rock1': PIC('opm-1', 'o2-opm1-rock1'), 'o2-opm1-rock2': PIC('opm-1', 'o2-opm1-rock2'), 'o2-opm1-big': PIC('opm-1', 'o2-opm1-big'), 'o2-opm1-big-k': PIC('opm-1', 'o2-opm1-big-k'), 'o2-opm1-big-w': PIC('opm-1', 'o2-opm1-big-w'),
      'o2-opm1-aura': PIC('opm-1', 'o2-opm1-aura'), 'o2-opm1-floor': PIC('opm-1', 'o2-opm1-floor'), 'o2-opm1-grit': grit, 'o2-opm1-chip': chip,
      ...hitKit(TATSU.kind, GRN, ['shard', 'diamond', 'dot'], 1411),
    };
  };
  const tatsu = starScene('opm-1', TATSU, {
    lead: 700, gap: 180, tail: 660, power: 1.45,
    open(S) {
      const { a, r, A, all } = S, Tq = all + 300;
      world('o2-opm1-bg', A, all + 800, { dx: 0, dy: 16 });
      // вихрь вокруг её карты
      K.play(K.sprUnder('o2-opm1-aura', Math.hypot(a.w, a.h) * 1.5), [
        { transform: P(a, 'rotate(0deg) scale(.4)'), opacity: 0, easing: 'cubic-bezier(.16,1,.3,1)' },
        { transform: P(a, 'rotate(160deg) scale(1)'), opacity: 1, offset: 0.22, easing: 'linear' },
        { transform: P(a, 'rotate(620deg) scale(1.04)'), opacity: 1, offset: 0.86, easing: 'ease-in' },
        { transform: P(a, 'rotate(720deg) scale(1.3)'), opacity: 0 },
      ], { duration: Tq, easing: 'linear' });
      // глыбы выламываются из пола между рядами и повисают — каждая против своей цели
      const midY = (a.y + r.y) / 2 + (S.up ? 1 : -1) * r.h * 0.2, sz = r.w * 0.84;
      S.midY = midY;
      S.rocks = r.bs.map((b, i) => {
        const e = K.spr(`o2-opm1-rock${i % 3}`, sz), t0 = 200 + i * 70, hold = all + 300 - t0, f = (ms) => ms / hold, from = midY + (S.up ? 1 : -1) * r.h * 0.5;
        K.play(e, [
          { transform: K.pos(b.x, from, 'rotate(-30deg) scale(.5)'), opacity: 0, easing: 'cubic-bezier(.2,.9,.3,1)' },
          { transform: K.pos(b.x, midY - 6, 'rotate(0deg) scale(1)'), opacity: 1, offset: f(300), easing: 'ease-in-out' },
          ...osc(300, hold - 60, 200 + i * 20, f, (j) => K.pos(b.x + (j % 2 ? 2 : -2), midY + (j % 2 ? 6 : -6), `rotate(${(j % 2 ? 7 : -5) + j * 3}deg) scale(1)`)),
          { transform: K.pos(b.x, midY - 5, 'rotate(-4deg) scale(1)'), opacity: 1, offset: f(hold - 60) },
          { transform: K.pos(b.x, midY - 5, 'rotate(-4deg) scale(1)'), opacity: 0 },
        ], { duration: hold, delay: t0, easing: 'linear' });
        return { x: b.x, e };
      });
      K.later(220, () => { if (K.layer) K.shake(5, 300); });
    },
    hit(S, d, n) {
      // своя глыба срывается в цель: замах назад — и удар
      const st = nearest(S.rocks, d.x), y0 = S.midY ?? d.y + d.h, back = (y0 > d.y ? 1 : -1) * 14;
      if (st && Math.abs(st.x - d.x) < d.w * 0.5) { st.e.remove(); st.x = 1e9; }
      K.play(K.spr(`o2-opm1-rock${n % 3}`, d.w * 0.84), [
        { transform: K.pos(d.x, y0, 'rotate(0deg) scale(1)'), opacity: 1, easing: 'ease-out' },
        { transform: K.pos(d.x, y0 + back, 'rotate(-14deg) scale(1.06)'), opacity: 1, offset: 0.36, easing: 'cubic-bezier(.7,0,1,.6)' },
        { transform: K.pos(d.x, d.y, 'rotate(60deg) scale(1.1)'), opacity: 1, offset: 0.9 },
        { transform: K.pos(d.x, d.y, 'rotate(70deg) scale(1.3)'), opacity: 0 },
      ], { duration: 170, easing: 'linear' });
      K.later(150, () => { if (K.layer) chunks('o2-opm1-chip', d, 3, { size: d.w * 0.3, reach: d.w * 0.85, dur: 540 }); });
      return 150;
    },
    close(S) {
      const { r, A } = S, bw = r.W * 0.9, bh = bw * (340 / 360), y0 = S.midY ?? r.y + r.h, item = (name) => ({ name, x: r.x, y: r.y, w: bw, h: bh });
      // самая большая глыба — в центр ряда
      K.play(K.spr('o2-opm1-big', 0, { w: bw, h: bh }), [
        { transform: K.pos(r.x, y0 + (y0 > r.y ? 30 : -30), 'rotate(-10deg) scale(.5)'), opacity: 0, easing: 'cubic-bezier(.7,0,1,.6)' },
        { transform: K.pos(r.x, y0, 'rotate(-6deg) scale(.7)'), opacity: 1, offset: 0.2, easing: 'cubic-bezier(.7,0,1,.6)' },
        { transform: K.pos(r.x, r.y, 'rotate(6deg) scale(1)'), opacity: 1, offset: 0.9 },
        { transform: K.pos(r.x, r.y, 'rotate(8deg) scale(1.05)'), opacity: 0 },
      ], { duration: 160, easing: 'linear' });
      const t = strike(A, [
        { bg: '#63f5a0', ms: 50, items: [item('o2-opm1-big-k')], cards: r.bs, cardCol: '#03120a' },
        { bg: '#03120a', ms: 50, items: [item('o2-opm1-big-w')], cards: r.bs, cardCol: '#63f5a0' },
      ], 150) || 0;
      K.later(150 + t, () => {
        if (!K.layer) return;
        const fw = r.W * 1.3;
        flashA(A, '#dbffea', 0.5, 240);
        K.shake(14, 520);
        pop('o2-opm1-floor', { x: r.x, y: r.bottom + 2 }, fw, fw * (180 / 512), { s: [0.4, 1.04, 1, 1.08], inMs: 70, settle: 60, hold: 260, out: 300, under: true });
        chunks('o2-opm1-chip', r, 6, { size: r.w * 0.42, reach: r.W * 0.5, dur: 680 });
        K.shockAt({ x: r.x, y: r.y }, TATSU.kind, { from: 0.3, to: 1.4, size: r.W * 1.25, dur: 640, flat: 0.44 });
        fall('o2-opm1-grit', A, 780, { drift: 10, under: false });
      });
    },
  });

  // стая машет: две позы одной картинки идут вместе, а прозрачность переливается из одной в другую (каждые beat мс)
  const flap = (nameA, nameB, w, hh, frames, opts, { beat = 110, under = false } = {}) => {
    const n = Math.max(2, Math.round(opts.duration / beat));
    [nameA, nameB].forEach((name, k) => {
      const e = (under ? K.sprUnder : K.spr)(name, 0, { w, h: hh });
      K.play(e, frames, opts);
      e.animate(Array.from({ length: n + 1 }, (_, i) => ({ opacity: i === 0 || i === n ? 0 : (i + k) % 2 ? 1 : 0, easing: 'cubic-bezier(.8,0,.2,1)' })), { duration: opts.duration, delay: opts.delay || 0, easing: 'linear', fill: 'both' });
    });
  };

  // ================================================================= Робин — «Сто цветков: Клатч»
  const ROBIN = { kind: 'o2-op2', dark: '#100820', a: '#c9a6ff', b: '#ffb7dc', veil: 'rgba(14, 7, 28, .84)', soft: '#e6d2ff' };
  const robinArt = () => {
    const VI = '#c9a6ff', PK = '#ffb7dc', PK_D = '#f07fb0', ARM = '#2a1648';
    T.SH.o2petal = 'M0 -12C8 -6 9 5 0 12C-9 5 -8 -6 0 -12Z';
    const bg = backdrop('#06030f', '#1f1140', '#4a2878', '5,2,10', 59, (g, rnd) => {
      tone(g, 0, 360, 480, 640, 10, '#8a5ad0', (x, y) => Math.max(0, (y - 380) / 260) ** 1.4 * 3.8);
      for (let k = 0; k < 34; k++) { g.globalAlpha = 0.25 + rnd() * 0.4; petalAt(g, rnd() * 480, rnd() * 640, 8 + rnd() * 12, rnd() * TAU, PK, PK_D, 0.1); }
    });
    const petals = T.make(320, 240, (g) => { const rnd = T.rng(29); for (let k = 0; k < 30; k++) petalAt(g, 10 + rnd() * 300, 10 + rnd() * 220, 10 + rnd() * 14, rnd() * TAU, k % 4 ? PK : '#fff', k % 4 ? PK_D : PK, 2.6); });
    // рука силуэтом: предплечье от нижнего угла карты наискось, кисть с пальцами у противоположного плеча
    const armDraw = (g, flip) => {
      g.save();
      if (flip) { g.translate(240, 0); g.scale(-1, 1); }
      const pts = curve((u) => [-14 + u * 176, 268 - u * 164 - Math.sin(u * Math.PI) * 14], 12), [hx, hy] = pts[12], ang = Math.atan2(-164, 176);
      const palm = new Path2D();
      palm.ellipse(hx + 8, hy - 8, 28, 23, ang, 0, TAU);
      const parts = [band(pts, (u) => 46 - u * 12), palm];
      for (let k = 0; k < 4; k++) { const a = ang - 0.7 + k * 0.42, x0 = hx + 8 + Math.cos(a) * 20, y0 = hy - 8 + Math.sin(a) * 20; parts.push(band([[x0, y0], [x0 + Math.cos(a) * 26, y0 + Math.sin(a) * 26]], () => 13)); }
      parts.push(band([[hx - 2, hy + 8], [hx - 2 + Math.cos(ang + 1.9) * 26, hy + 8 + Math.sin(ang + 1.9) * 26]], () => 14));
      g.lineJoin = 'round'; g.lineCap = 'round';
      g.strokeStyle = INK; g.lineWidth = 9; for (const p of parts) g.stroke(p);
      g.fillStyle = ARM; for (const p of parts) g.fill(p);
      g.strokeStyle = VI; g.lineWidth = 3.4; g.stroke(poly(pts.slice(1, 11).map(([x, y]) => [x - 9, y - 12]), false));
      g.restore();
    };
    const arms = T.make(240, 340, (g) => {
      const rnd = T.rng(2);
      armDraw(g, false); armDraw(g, true);
      for (const [x, y] of [[14, 280], [226, 280], [30, 310], [210, 312], [6, 246], [234, 244]]) petalAt(g, x, y, 14 + rnd() * 10, rnd() * TAU, PK, PK_D, 2.6);
    });
    // косой крест: скрещённые руки на её карте
    const xmark = T.make(256, 256, (g) => {
      for (const [x0, y0, x1, y1] of [[24, 24, 232, 232], [232, 24, 24, 232]]) {
        inkFill(g, band(curve((u) => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u], 10), (u) => Math.sin(u * Math.PI) ** 0.6 * 34 + 1), VI, 8);
        g.fillStyle = '#fff'; g.fill(band(curve((u) => [x0 + (x1 - x0) * (0.1 + u * 0.8), y0 + (y1 - y0) * (0.1 + u * 0.8)], 10), (u) => Math.sin(u * Math.PI) ** 0.6 * 13 + 0.5));
      }
    });
    // рывок: вспышка-трещина
    const snap = T.make(256, 256, (g) => {
      const rnd = T.rng(3), c = 128;
      wedges(g, c, c, 14, rnd, [70, 84], [112, 126], [0.03, 0.06], [INK]);
      inkFill(g, poly(Array.from({ length: 20 }, (_, k) => { const a = (k / 20) * TAU, r = k % 2 ? 34 + rnd() * 10 : 76 + rnd() * 30; return [c + Math.cos(a) * r, c + Math.sin(a) * r]; })), '#fff', 8);
      g.fillStyle = PK; g.fill(starN(c, c, 8, 12, 34, 0.3));
    });
    return {
      'o2-op2-bg': PIC('onepiece-2', 'o2-op2-bg'), 'o2-op2-petals': petals, 'o2-op2-arms': PIC('onepiece-2', 'o2-op2-arms'), 'o2-op2-arms-k': PIC('onepiece-2', 'o2-op2-arms-k'), 'o2-op2-arms-w': PIC('onepiece-2', 'o2-op2-arms-w'), 'o2-op2-xmark': PIC('onepiece-2', 'o2-op2-xmark'), 'o2-op2-snap': PIC('onepiece-2', 'o2-op2-snap'),
      'o2-op2-arm': PIC('onepiece-2', 'o2-op2-arm'), 'o2-op2-armr': PIC('onepiece-2', 'o2-op2-armr'), 'o2-op2-puff': PIC('onepiece-2', 'o2-op2-puff'),
      ...hitKit(ROBIN.kind, PK, ['o2petal', 'spark', 'dot'], 1511),
    };
  };
  // Хватка (версия 3, 19.11.2026, хозяин игры: «эти статичные моменты анимируй» — руки стояли одной картинкой «крест»):
  // две руки — картинка 'o2-op2-arm' и её зеркало; основание (лепестки) и кисть — в долях картинки (cut_live.py). Ось
  // поворота — основание (transform-origin), длина «основание → кисть» подгоняется под карту: основание у нижнего угла,
  // кисть — у противоположного верхнего. Рука вырастает раскрытой наружу, сходится крестом с перехлёстом, сжимает в такт
  // и дёргает на рывке. L — сколько держит (до рывка), t0 — когда вырастает.
  const ARM = { w: 467, h: 480, base: [0.164, 0.844], hand: [0.815, 0.22] };
  const clutch = (b, t0, L0) => {
    const L = Math.max(L0, 520), f = (ms) => Math.min(1, Math.max(0, ms / L)); // ключи по порядку и при коротком держании
    [1, -1].forEach((m) => {
      const bx = m > 0 ? ARM.base[0] : 1 - ARM.base[0], hx = m > 0 ? ARM.hand[0] : 1 - ARM.hand[0], by = ARM.base[1];
      const P0 = { x: b.x - m * b.w * 0.4, y: b.y + b.h * 0.4 }, H0 = { x: b.x + m * b.w * 0.36, y: b.y - b.h * 0.34 };
      const dx = hx - bx, dy = (ARM.hand[1] - by) * (ARM.h / ARM.w), tx = H0.x - P0.x, ty = H0.y - P0.y;
      const w = Math.hypot(tx, ty) / Math.hypot(dx, dy), hh = w * (ARM.h / ARM.w);
      const rot = ((Math.atan2(ty, tx) - Math.atan2(dy, dx)) * 180) / Math.PI;
      const cx = P0.x + w * (0.5 - bx), cy = P0.y + hh * (0.5 - by), open = -m * 38;
      const T = (deg, s) => K.pos(cx, cy, `rotate(${(rot + deg).toFixed(1)}deg) scale(${s})`);
      const e = K.spr(m > 0 ? 'o2-op2-arm' : 'o2-op2-armr', 0, { w, h: hh });
      e.style.transformOrigin = `${(bx * 100).toFixed(1)}% ${(by * 100).toFixed(1)}%`;
      const kf = [
        { transform: T(open, 0.15), opacity: 0, offset: 0, easing: 'cubic-bezier(.2,.9,.3,1)' },
        { transform: T(open * 0.75, 1), opacity: 1, offset: f(130), easing: 'cubic-bezier(.5,0,.3,1.5)' },
        { transform: T(m * 6, 1.03), opacity: 1, offset: f(270), easing: 'ease-out' },
        { transform: T(0, 1), opacity: 1, offset: f(360), easing: 'ease-in-out' },
      ];
      // сжимает в такт: перехлёст чуть глубже и обратно, пока держит
      for (let t = 570, j = 0; t < L - 200; t += 210, j++) kf.push({ transform: T(j % 2 ? 0 : m * 3, j % 2 ? 1 : 1.02), opacity: 1, offset: f(t), easing: 'ease-in-out' });
      kf.push({ transform: T(m * 8, 1.05), opacity: 1, offset: f(L - 110), easing: 'ease-in' }, { transform: T(m * 11, 1.1), opacity: 0, offset: 1 });
      K.play(e, kf, { duration: L, delay: t0, easing: 'linear' });
      // лепестки у основания распускаются, когда рука вырастает, и держатся с ней
      pop('o2-op2-puff', P0, b.w * 0.42, b.w * 0.39, { delay: t0, s: [0.2, 1.25, 1, 1.4], rot: [0, 25, 30, 60], inMs: 110, settle: 60, hold: Math.max(80, L - 390), out: 220 });
    });
  };
  const robin = riotScene('onepiece-2', ROBIN, {
    lead: 760, gap: 90, hold: 300, tail: 700,
    open(S) {
      const { a, r, A, end, lead } = S;
      world('o2-op2-bg', A, end + 760, { dx: -12, dy: 14 });
      // скрещённые руки — косой крест на её карте
      pop('o2-op2-xmark', a, a.h * 1.1, a.h * 1.1, { delay: 60, s: [1.5, 0.94, 1, 1.2], inMs: 80, settle: 50, hold: 160, out: 200 });
      K.htAt(a, ROBIN.kind, Math.hypot(a.w, a.h) * 1.5, { dur: 520, delay: 60, under: true });
      // вихрь лепестков проносится от неё к ряду соперниц
      [0, 1].forEach((k) => {
        const w = A.w * 0.9, to = { x: r.x + (k ? 40 : -40), y: r.y }, q = k ? 1 : -1;
        K.play(K.spr('o2-op2-petals', 0, { w, h: w * 0.75 }), [
          { transform: K.pos(a.x, a.y, `rotate(${q * 35}deg) scale(.3)`), opacity: 0 },
          { transform: K.pos((a.x + to.x) / 2 + q * 50, (a.y + to.y) / 2, `rotate(${q * 95}deg) scale(.8)`), opacity: 1, offset: 0.4 },
          { transform: K.pos(to.x, to.y, `rotate(${q * 190}deg) scale(1.1)`), opacity: 1, offset: 0.8 },
          { transform: K.pos(to.x, to.y, `rotate(${q * 230}deg) scale(1.3)`), opacity: 0 },
        ], { duration: 560, delay: 180 + k * 90, easing: 'cubic-bezier(.3,0,.3,1)' });
      });
      // на каждой цели из лепестков у нижних углов вырастают две руки, тянутся крестом и сжимают карту до рывка
      r.bs.forEach((b, i) => { const t0 = lead - 190 + i * 55; clutch(b, t0, end - t0 + 40); });
    },
    seize(S, d, o) {
      K.shockAt(d, ROBIN.kind, { from: 0.6, to: 1.12, size: Math.max(d.w, d.h) * 0.95, dur: 360 });
      K.move(o.to, [{ transform: 'none' }, { transform: 'scale(.96)', offset: 0.3 }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
    },
    close(S) {
      const { r, A } = S, items = (name) => r.bs.map((b) => ({ name, x: b.x, y: b.y, w: b.w * 1.2, h: b.h * 1.13 }));
      // главный кадр: скрещённые руки чёрным силуэтом на розовом
      const t = strike(A, [
        { bg: '#ffb7dc', ms: 50, cards: r.bs, cardCol: '#8a4fc0', tops: items('o2-op2-arms-k') },
        { bg: '#1a0a2e', ms: 50, cards: r.bs, cardCol: '#ffb7dc', tops: items('o2-op2-arms-w') },
      ]) || 0;
      K.later(t, () => {
        if (!K.layer) return;
        flashA(A, '#ffd9ec', 0.5, 220);
        K.shake(10, 420);
        // рывок: карты прогибаются назад, руки рассыпаются лепестками
        r.bs.forEach((b, i) => {
          pop('o2-op2-snap', b, b.h * 1.2, b.h * 1.2, { s: [0.3, 1.1, 1, 1.3], rot: [i * 30, i * 30 + 8, i * 30 + 10, i * 30 + 20], inMs: 50, settle: 40, hold: 60, out: 180 });
          K.debrisAt(b, ROBIN.kind, Math.max(b.w, b.h) * 1.5, false, 40, true);
        });
        (S.els || []).filter(live).forEach((e, i) => K.move(e, [{ transform: 'none' }, { transform: `translateY(4px) rotate(${i % 2 ? 5 : -5}deg) scale(1.02, .94)`, offset: 0.2 }, { transform: `rotate(${i % 2 ? -3 : 3}deg)`, offset: 0.5 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' }));
        K.shockAt({ x: r.x, y: r.y }, ROBIN.kind, { from: 0.3, to: 1.3, size: r.W * 1.2, dur: 580, flat: 0.44 });
        fall('o2-op2-petals', A, 780, { drift: 30, under: false });
      });
    },
  });

  // ================================================================= Мэй Мэй — «Птичий удар»
  const MEI = { kind: 'o2-jjk2', dark: '#060509', a: '#b9a8ff', b: '#e8d29a', veil: 'rgba(5, 4, 9, .86)', soft: '#d8ccff' };
  const meiArt = () => {
    const BK = '#0d0a14', VI = '#7a68c8', GOLD = '#e8d29a';
    const bg = backdrop('#030206', '#0f0b1c', '#241a40', '2,1,5', 67, (g, rnd) => {
      tone(g, 0, 360, 480, 640, 10, '#4a3a8a', (x, y) => Math.max(0, (y - 380) / 260) ** 1.4 * 3.8);
      g.globalAlpha = 0.5;
      for (let k = 0; k < 14; k++) featherAt(g, rnd() * 480, rnd() * 640, 34 + rnd() * 44, rnd() * TAU, '#15101f', '#2a2140');
      for (let k = 0; k < 60; k++) { g.globalAlpha = 0.3 + rnd() * 0.5; g.fillStyle = '#b9a8ff'; g.beginPath(); g.arc(rnd() * 480, rnd() * 640, 0.6 + rnd() * 1.4, 0, TAU); g.fill(); }
    });
    // стая клином (клювами вправо): pose — взмах; часть птиц машет в противофазе
    const flock = (pose) => T.make(640, 300, (g) => {
      const rnd = T.rng(5);
      for (const [x, y, sz] of [[120, 96, 92], [130, 212, 96], [236, 44, 104], [244, 258, 108], [300, 150, 116], [392, 86, 126], [398, 218, 128], [512, 150, 156]]) crowAt(g, x, y, sz, (pose + (rnd() < 0.3 ? 1 : 0)) % 2, (rnd() - 0.5) * 0.3, BK, VI, GOLD);
    });
    // пике: чёрный росчерк с вороной на острие
    const dive = T.make(300, 90, (g) => {
      const tail = new Path2D('M236 28C170 30 80 38 6 45C80 52 170 60 236 62Z');
      g.lineJoin = 'round'; g.strokeStyle = VI; g.lineWidth = 9; g.stroke(tail); g.fillStyle = BK; g.fill(tail);
      g.strokeStyle = '#b9a8ff'; g.lineWidth = 2.2; g.lineCap = 'round';
      for (const [x0, x1, y] of [[40, 130, 20], [70, 170, 72]]) { g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); }
      crowAt(g, 238, 45, 86, 0, 0, BK, VI, GOLD);
    });
    const feathers = T.make(400, 400, (g) => {
      const rnd = T.rng(51);
      for (let k = 0; k < 18; k++) { const a = (k / 18) * TAU + (rnd() - 0.5) * 0.3, r = 60 + rnd() * 96; featherAt(g, 200 + Math.cos(a) * r, 200 + Math.sin(a) * r, 80 + rnd() * 60, a + Math.PI / 2 + (rnd() - 0.5) * 0.6, BK, VI); }
      for (let k = 0; k < 7; k++) featherAt(g, 150 + rnd() * 100, 140 + rnd() * 120, 70 + rnd() * 40, rnd() * TAU, BK, VI);
      for (let k = 0; k < 6; k++) { const a = rnd() * TAU, r = 50 + rnd() * 130; spark(g, 200 + Math.cos(a) * r, 200 + Math.sin(a) * r, 10 + rnd() * 10, GOLD, 2.6); }
    });
    const feather = T.make(64, 140, (g) => featherAt(g, 32, 70, 122, 0, BK, VI));
    const fallf = T.make(320, 240, (g) => { const rnd = T.rng(22); for (let k = 0; k < 13; k++) featherAt(g, 16 + rnd() * 288, 16 + rnd() * 208, 30 + rnd() * 26, rnd() * TAU, BK, VI); });
    const f0 = flock(0), f1 = flock(1);
    return {
      'o2-jjk2-bg': PIC('jjk-2', 'o2-jjk2-bg'), 'o2-jjk2-flock0': PIC('jjk-2', 'o2-jjk2-flock0'), 'o2-jjk2-flock1': PIC('jjk-2', 'o2-jjk2-flock1'), 'o2-jjk2-flock0-k': PIC('jjk-2', 'o2-jjk2-flock0-k'), 'o2-jjk2-flock1-w': PIC('jjk-2', 'o2-jjk2-flock1-w'),
      'o2-jjk2-dive': dive, 'o2-jjk2-feathers': PIC('jjk-2', 'o2-jjk2-feathers'), 'o2-jjk2-feather': feather, 'o2-jjk2-fallf': fallf,
      'o2-jjk2-quill0': PIC('jjk-2', 'o2-jjk2-quill0'), 'o2-jjk2-quill1': PIC('jjk-2', 'o2-jjk2-quill1'), 'o2-jjk2-quill2': PIC('jjk-2', 'o2-jjk2-quill2'),
      ...hitKit(MEI.kind, '#b9a8ff', ['shard', 'diamond', 'dot'], 1611),
    };
  };
  // Перья вокруг карты (версия 3): n перьев ('o2-jjk2-quill0…2') вылетают из середины карты по кругу, крутясь, дальше
  // медленно облетают её, покачиваясь, и на финале разлетаются дальше и гаснут. Путь — несколько точек по окружности
  // (эллипс по форме карты); только transform и opacity. В лёгком режиме — три пера.
  const QUILL = [254 / 300, 300 / 288, 300 / 224]; // ширина к высоте у картинок перьев (cut_live.py)
  const quills = (b, t0, T, seed) => {
    const n = K.lite ? 3 : 7, f = (ms) => Math.min(1, Math.max(0, ms / T));
    for (let k = 0; k < n; k++) {
      const a0 = (k / n) * TAU + seed * 0.7, R = b.w * (0.62 + (k % 3) * 0.1), sz = b.h * (0.34 + (k % 3) * 0.06), d0 = (a0 * 180) / Math.PI;
      const at = (u, rr, deg, s) => K.pos(b.x + Math.cos(u) * rr, b.y + Math.sin(u) * rr * 1.3, `rotate(${deg.toFixed(0)}deg) scale(${s})`);
      const dir = k % 2 ? 1 : -1, kf = [{ transform: at(a0, R * 0.08, d0 - 90, 0.3), opacity: 0, offset: 0, easing: 'cubic-bezier(.15,.9,.3,1)' }];
      kf.push({ transform: at(a0, R, d0 + 120, 1), opacity: 1, offset: f(260), easing: 'ease-in-out' });
      for (let s = 1; s <= 4; s++) {
        const u = s / 4;
        kf.push({ transform: at(a0 + dir * u * 0.9, R * (1 + 0.07 * Math.sin(u * 7 + k)), d0 + 120 + dir * u * 110 + Math.sin(u * 9 + k) * 16, 1), opacity: 1, offset: f(260 + u * (T - 420)), easing: 'ease-in-out' });
      }
      kf.push({ transform: at(a0 + dir * 1.1, R * 1.9, d0 + 120 + dir * 200, 0.8), opacity: 0, offset: 1 });
      K.play(K.spr(`o2-jjk2-quill${k % 3}`, 0, { w: sz * QUILL[k % 3], h: sz }), kf, { duration: T, delay: t0 + k * 18, easing: 'linear' });
    }
  };
  const mei = riotScene('jjk-2', MEI, {
    lead: 760, gap: 90, hold: 280, tail: 720,
    open(S) {
      const { a, r, A, end, lead } = S, fw = A.w * 1.05, fh = fw * (300 / 640), tilt = r.y < a.y ? -1 : 1;
      world('o2-jjk2-bg', A, end + 760, { dx: 14, dy: 10 });
      K.htAt(a, MEI.kind, Math.hypot(a.w, a.h) * 1.5, { dur: 520, delay: 60, under: true });
      // стая поднимается из-за её карты, собирается клином и проносится через ряд
      const F = (x, y, sc, deg) => K.pos(x, y, `rotate(${deg}deg) scale(${sc})`);
      flap('o2-jjk2-flock0', 'o2-jjk2-flock1', fw, fh, [
        { transform: F(a.x - fw * 0.4, a.y, 0.3, tilt * 50), easing: 'cubic-bezier(.3,0,.3,1)' },
        { transform: F(A.x - fw * 0.5, (a.y + r.y) / 2, 0.75, tilt * 24), offset: 0.38, easing: 'linear' },
        { transform: F(A.x - fw * 0.1, r.y, 1, 0), offset: 0.62 },
        { transform: F(A.x + fw * 0.95, r.y - 10, 1.05, -4) },
      ], { duration: lead + 140, delay: 60, easing: 'linear' }, { beat: 110 });
      // на каждую цель пикирует ворона — и взрыв перьев накрывает карту до финала
      r.bs.forEach((b, i) => {
        const t0 = lead - 200 + i * 60, from = { x: b.x - b.w * 1.4, y: b.y - b.h * 1.3 }, ang = Math.atan2(b.y - from.y, b.x - from.x), w = b.w * 2.2;
        const tr = (u, sc) => K.pos(from.x + (b.x - from.x) * u, from.y + (b.y - from.y) * u, `rotate(${ang.toFixed(3)}rad) translateX(${(-w * 0.3).toFixed(1)}px) scale(${sc})`);
        K.play(K.spr('o2-jjk2-dive', 0, { w, h: w * 0.3 }), [
          { transform: tr(0, 0.7), opacity: 0, easing: 'cubic-bezier(.5,0,.9,.6)' },
          { transform: tr(0.15, 0.9), opacity: 1, offset: 0.18, easing: 'cubic-bezier(.5,0,.9,.6)' },
          { transform: tr(1, 1.1), opacity: 1, offset: 0.85 },
          { transform: tr(1.03, 0.5), opacity: 0 },
        ], { duration: 170, delay: t0, easing: 'linear' });
        // взрыв перьев — вспышкой, без стоянки; дальше перья по одному разлетаются от карты и кружат вокруг неё до финала
        // (версия 3, 19.11.2026, хозяин игры: «эти статичные моменты анимируй» — взрыв стоял на карте картинкой)
        const T2 = Math.max(end - (t0 + 150) + 60, 700), f = (ms) => Math.min(1, ms / T2);
        K.play(K.spr('o2-jjk2-feathers', b.h * 1.45), [
          { transform: P(b, 'rotate(-30deg) scale(.3)'), opacity: 0, easing: 'cubic-bezier(.1,.9,.2,1)' },
          { transform: P(b, 'rotate(0deg) scale(1.05)'), opacity: 1, offset: 0.35, easing: 'ease-in' },
          { transform: P(b, 'rotate(16deg) scale(1.55)'), opacity: 0 },
        ], { duration: 340, delay: t0 + 150, easing: 'linear' });
        quills(b, t0 + 170, T2, i);
      });
    },
    seize(S, d, o) {
      K.move(o.to, [{ transform: 'none' }, { transform: 'translateX(-4px) rotate(-1.5deg)', offset: 0.25 }, { transform: 'translateX(4px) rotate(1.5deg)', offset: 0.6 }, { transform: 'none' }], { duration: 280, easing: 'ease-out' });
    },
    close(S) {
      const { r, A } = S, fw = A.w * 1.2, item = (name) => ({ name, x: A.x, y: r.y, w: fw, h: fw * (300 / 640), extra: 'rotate(-6deg)' });
      // главный кадр: белый экран, чёрные силуэты ворон
      const t = strike(A, [
        { bg: '#f4f0ff', ms: 50, cards: r.bs, cardCol: '#0d0a14', tops: [item('o2-jjk2-flock0-k')] },
        { bg: '#0d0a14', ms: 50, cards: r.bs, cardCol: '#b9a8ff', tops: [item('o2-jjk2-flock1-w')] },
      ]) || 0;
      K.later(t, () => {
        if (!K.layer) return;
        flashA(A, '#e8e0ff', 0.45, 220);
        K.shake(9, 400);
        chunks('o2-jjk2-feather', r, 6, { size: r.w * 0.36, reach: r.W * 0.5, dur: 700 });
        K.shockAt({ x: r.x, y: r.y }, MEI.kind, { from: 0.3, to: 1.3, size: r.W * 1.2, dur: 580, flat: 0.44 });
        fall('o2-jjk2-fallf', A, 900, { drift: 26, under: false });
      });
    },
  });

  // ================================================================= Шинобу — «Танец бабочки: Каприз»
  const SHINOBU = { kind: 'o2-kny2', dark: '#0d061e', a: '#c9a6ff', b: '#93ece4', veil: 'rgba(12, 5, 28, .84)', soft: '#ecdcff' };
  const shinobuArt = () => {
    const VI = '#c9a6ff', TEAL = '#93ece4', LIL = ['#e6d4ff', '#b790f0', '#7d4fc4'];
    T.SH.o2petal = 'M0 -12C8 -6 9 5 0 12C-9 5 -8 -6 0 -12Z';
    // кисть глицинии: гроздь лепестков вниз от (x, y) длиной len
    const wisteria = (g, rnd, x, y, len, k = 1) => {
      const n = Math.round(len / (9 * k));
      for (let i = 0; i < n; i++) { const u = i / n, w = (1 - u) * 16 * k + 4; for (const dx of [-1, 1, 0]) petalAt(g, x + dx * w * (0.5 + rnd() * 0.5), y + u * len + rnd() * 5, (11 - u * 4) * k + 4, Math.PI + dx * 0.5, LIL[(i + dx + 3) % 3], LIL[(i + dx + 4) % 3], 2); }
    };
    const bg = backdrop('#04020c', '#190c36', '#3a1f6a', '3,1,8', 73, (g, rnd) => {
      g.globalAlpha = 0.55;
      for (let k = 0; k < 9; k++) wisteria(g, rnd, 30 + k * 54 + rnd() * 20, -6, 110 + rnd() * 150, 0.9);
      g.globalAlpha = 1;
      tone(g, 0, 380, 480, 640, 10, '#6a48b8', (x, y) => Math.max(0, (y - 400) / 240) ** 1.4 * 3.6);
      for (let k = 0; k < 40; k++) { g.globalAlpha = 0.4 + rnd() * 0.6; g.fillStyle = k % 2 ? TEAL : '#fff'; g.beginPath(); g.arc(rnd() * 480, rnd() * 640, 0.8 + rnd() * 1.8, 0, TAU); g.fill(); }
    });
    // рой: open — раскрытие крыльев; каждая третья машет в противофазе
    const swarm = (open) => T.make(512, 300, (g) => {
      const rnd = T.rng(12);
      for (let k = 0; k < 10; k++) bflyAt(g, 40 + rnd() * 432, 36 + rnd() * 228, 46 + rnd() * 44, k % 3 === 0 ? 1.4 - open : open, (rnd() - 0.5) * 1.2, k % 2 ? VI : TEAL, k % 2 ? TEAL : VI, '#fff');
    });
    // веер из шести уколов: тонкие клинья сходятся в точку
    const stabs = T.make(320, 320, (g) => {
      const c = 160;
      for (let k = 0; k < 6; k++) {
        const a = -Math.PI / 2 + (k - 2.5) * 0.36, pts = [[c + Math.cos(a) * 150, c + 30 + Math.sin(a) * 150], [c + Math.cos(a) * 14, c + 30 + Math.sin(a) * 14]];
        g.fillStyle = INK; g.fill(band(pts, (u) => 11 * (1 - u) + 6));
        g.fillStyle = k % 2 ? VI : '#fff'; g.fill(band(pts, (u) => 11 * (1 - u) + 1));
      }
      inkFill(g, starN(c, c + 30, 6, 8, 26, 0.2), '#fff', 5);
      for (const [x, y, sz] of [[110, 120, 14], [214, 136, 16], [160, 96, 12]]) spark(g, x, y, sz, TEAL, 2.6);
    });
    // глициния на карте: кисти сверху и лиловые прожилки яда
    const bloom = T.make(200, 300, (g) => {
      const rnd = T.rng(6), box = new Path2D();
      box.roundRect(3, 3, 194, 294, 22);
      inside(g, box, () => {
        g.fillStyle = 'rgba(125,79,196,.5)'; g.fillRect(0, 0, 200, 300);
        g.lineJoin = 'round'; g.lineCap = 'round';
        for (const x1 of [30, 170, 100]) { const p = poly(zigzag(rnd, 100, 150, x1, 296, 6, 0.1), false); g.strokeStyle = INK; g.lineWidth = 6; g.stroke(p); g.strokeStyle = LIL[0]; g.lineWidth = 2.4; g.stroke(p); }
        for (const [x, len] of [[40, 150], [100, 190], [160, 140], [70, 90], [132, 100]]) wisteria(g, rnd, x, 0, len, 1.25);
      });
      g.strokeStyle = INK; g.lineWidth = 6; g.stroke(box); g.strokeStyle = LIL[0]; g.lineWidth = 2.6; g.stroke(box);
    });
    const big = T.make(480, 440, (g) => bflyAt(g, 240, 226, 360, 1, 0, VI, TEAL, '#fff'));
    const fallp = T.make(320, 240, (g) => { const rnd = T.rng(31); for (let k = 0; k < 30; k++) petalAt(g, 10 + rnd() * 300, 10 + rnd() * 220, 9 + rnd() * 10, rnd() * TAU, LIL[k % 3], LIL[(k + 1) % 3], 2.4); });
    return {
      'o2-kny2-bg': PIC('kny-2', 'o2-kny2-bg'), 'o2-kny2-swarm0': PIC('kny-2', 'o2-kny2-swarm0'), 'o2-kny2-swarm1': PIC('kny-2', 'o2-kny2-swarm1'), 'o2-kny2-stabs': PIC('kny-2', 'o2-kny2-stabs'), 'o2-kny2-bloom': PIC('kny-2', 'o2-kny2-bloom'),
      'o2-kny2-big': PIC('kny-2', 'o2-kny2-big'), 'o2-kny2-big-w': PIC('kny-2', 'o2-kny2-big-w'), 'o2-kny2-big-k': PIC('kny-2', 'o2-kny2-big-k'), 'o2-kny2-fallp': fallp,
      ...hitKit(SHINOBU.kind, VI, ['o2petal', 'spark', 'dot'], 1711),
    };
  };
  const shinobu = riotScene('kny-2', SHINOBU, {
    lead: 740, gap: 90, hold: 280, tail: 700,
    open(S) {
      const { c, a, r, A, end, lead } = S, sw = A.w * 0.95, sh = sw * (300 / 512), T1 = end + 300;
      world('o2-kny2-bg', A, end + 760, { dx: -10, dy: 22 });
      // вокруг её карты поднимаются бабочки и летят к ряду соперниц; она исчезает в стае
      const F = (x, y, sc, deg) => K.pos(x, y, `rotate(${deg}deg) scale(${sc})`);
      flap('o2-kny2-swarm0', 'o2-kny2-swarm1', sw, sh, [
        { transform: F(a.x, a.y, 0.35, -10), easing: 'cubic-bezier(.3,0,.3,1)' },
        { transform: F((a.x + r.x) / 2, (a.y + r.y) / 2, 0.8, 6), offset: 0.3, easing: 'ease-out' },
        { transform: F(r.x, r.y - r.h * 0.1, 1, -4), offset: 0.55, easing: 'linear' },
        { transform: F(r.x + 14, r.y - r.h * 0.2, 1.06, 5) },
      ], { duration: end + 40, delay: 60, easing: 'linear' }, { beat: 120 });
      K.move(c, [{ opacity: 1 }, { opacity: 1, offset: 260 / T1 }, { opacity: 0.2, offset: 360 / T1 }, { opacity: 0.2, offset: (end + 60) / T1 }, { opacity: 1 }], { duration: T1, easing: 'linear' });
      // по каждой цели — веер уколов; на месте укола распускается глициния
      r.bs.forEach((b, i) => {
        const t0 = lead - 180 + i * 60;
        pop('o2-kny2-stabs', { x: b.x, y: b.y - b.h * 0.12 }, b.h * 1.15, b.h * 1.15, { delay: t0, s: [1.5, 0.96, 1, 1.1], inMs: 60, settle: 30, hold: 80, out: 140 });
        ghost(b, '#fff', [{ transform: P(b), opacity: 0 }, { transform: P(b), opacity: 0.8, offset: 0.4 }, { transform: P(b), opacity: 0 }], { duration: 140, delay: t0 + 40, easing: 'linear' });
        drawOn('o2-kny2-bloom', b, b.w * 1.04, b.h * 1.03, { dir: 'd', delay: t0 + 90, dur: 220, hold: Math.max(60, end - (t0 + 310)), out: 200, ease: 'cubic-bezier(.3,0,.3,1)', life: { r: 2.2, s: 0.01, period: 1000, origin: '50% 0%' } });
        glints(b, t0 + 330, end - 100, { every: 280, size: 18 });
      });
    },
    seize(S, d) { K.shockAt(d, SHINOBU.kind, { from: 0.6, to: 1.12, size: Math.max(d.w, d.h) * 0.95, dur: 360 }); },
    close(S) {
      const { r, A } = S, bw = r.W * 1.25, bh = bw * (440 / 480), item = (name) => ({ name, x: r.x, y: r.y, w: bw, h: bh });
      // главный кадр: силуэт бабочки во весь ряд
      const t = strike(A, [
        { bg: '#7a4fd0', ms: 50, cards: r.bs, cardCol: '#2a1450', tops: [item('o2-kny2-big-w')] },
        { bg: '#f4ecff', ms: 50, cards: r.bs, cardCol: '#c9a6ff', tops: [item('o2-kny2-big-k')] },
      ]) || 0;
      K.later(t, () => {
        if (!K.layer) return;
        flashA(A, '#ecdcff', 0.5, 220);
        K.shake(8, 380);
        pop('o2-kny2-big', r, bw, bh, { s: [0.8, 1.05, 1, 1.3], inMs: 60, hold: 90, out: 280, under: true });
        K.shockAt({ x: r.x, y: r.y }, SHINOBU.kind, { from: 0.3, to: 1.3, size: r.W * 1.2, dur: 580, flat: 0.44 });
        fall('o2-kny2-fallp', A, 820, { drift: 22, under: false });
      });
    },
  });

  // ================================================================= Макима — «Контроль»
  const MAKIMA = { kind: 'o2-csm1', dark: '#0b0304', a: '#ff4d5a', b: '#ffd9a0', veil: 'rgba(10, 2, 3, .88)', soft: '#ffb4b4' };
  const makimaArt = () => {
    const RED = '#ff4d5a', RED_D = '#b81f2e', GOLD = '#ffd9a0', STL = ['#c9ccd4', '#8a8e9a', '#4c4f5a'];
    T.SH.o2link = 'M-11 -6H11A6 6 0 0 1 11 6H-11A6 6 0 0 1 -11 -6Z';
    const bg = backdrop('#030101', '#1a0508', '#4d0d16', '3,0,1', 97, (g) => {
      g.lineWidth = 2;
      for (let k = 1; k < 12; k++) { g.globalAlpha = 0.05 + (k % 3) * 0.03; g.strokeStyle = RED; g.beginPath(); g.arc(240, 320, k * 34, 0, TAU); g.stroke(); }
      g.globalAlpha = 1;
      tone(g, 0, 380, 480, 640, 10, '#b01828', (x, y) => Math.max(0, (y - 400) / 240) ** 1.3 * 4.2);
    });
    // глаз: веки двумя дугами и радужка из колец (зрачок — отдельной картинкой: в финале он сжимается)
    const iris = T.make(512, 512, (g) => {
      const c = 256, lid = new Path2D('M10 256Q256 60 502 256Q256 452 10 256Z');
      g.lineJoin = 'round';
      inside(g, lid, () => tone(g, 0, 0, 512, 512, 12, RED_D, (x, y) => { const d = Math.hypot(x - c, y - c); return d < 164 ? 0 : Math.min(4.4, (d - 164) / 20); }));
      g.strokeStyle = INK; g.lineWidth = 16; g.stroke(lid); g.strokeStyle = RED; g.lineWidth = 8; g.stroke(lid); g.strokeStyle = GOLD; g.lineWidth = 2.4; g.stroke(lid);
      for (const [r, w, col] of [[150, 16, RED], [118, 9, GOLD], [90, 13, RED], [64, 7, GOLD], [42, 10, RED]]) {
        g.strokeStyle = INK; g.lineWidth = w + 7; g.beginPath(); g.arc(c, c, r, 0, TAU); g.stroke();
        g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(c, c, r, 0, TAU); g.stroke();
      }
    });
    const pupil = T.make(128, 128, (g) => {
      inkFill(g, disc(64, 64, 40), '#12060a', 8);
      g.strokeStyle = GOLD; g.lineWidth = 4; g.beginPath(); g.arc(64, 64, 40, 0, TAU); g.stroke();
      g.fillStyle = '#fff'; g.beginPath(); g.ellipse(50, 48, 10, 6, -0.6, 0, TAU); g.fill();
    });
    // звено цепи в точке: через одно — кольцом и плашмя
    const link = (g, x, y, ang, ringed, k = 1) => {
      const p = new Path2D();
      g.save(); g.translate(x, y); g.rotate(ang);
      if (ringed) p.roundRect(-20 * k, -16 * k, 40 * k, 32 * k, 14 * k); else p.roundRect(-22 * k, -6 * k, 44 * k, 12 * k, 6 * k);
      g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = (ringed ? 13 : 6) * k; g.stroke(p);
      if (ringed) { g.strokeStyle = STL[0]; g.lineWidth = 6.5 * k; g.stroke(p); g.strokeStyle = STL[2]; g.lineWidth = 2 * k; g.beginPath(); g.arc(0, 0, 15 * k, 0.3, 2.6); g.stroke(); } else { g.fillStyle = STL[1]; g.fill(p); }
      g.restore();
    };
    // цепь: звенья в ряд, остриё справа
    const chain = T.make(640, 56, (g) => { for (let k = 0; k < 16; k++) link(g, 20 + k * 38, 28, 0, k % 2 === 0); inkFill(g, poly([[612, 10], [638, 28], [612, 46], [620, 28]]), RED, 5); });
    // оковы на карте: две цепи крест-накрест и кольцо-замок
    const cuffs = T.make(240, 340, (g) => {
      for (const [x0, y0, x1, y1] of [[4, 90, 236, 250], [236, 90, 4, 250]]) for (let k = 0; k < 9; k++) { const u = (k + 0.5) / 9; link(g, x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, Math.atan2(y1 - y0, x1 - x0), k % 2 === 0, 0.72); }
      for (const [w, col] of [[14, INK], [8, RED], [2.4, GOLD]]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(120, 170, 22, 0, TAU); g.stroke(); }
    });
    return {
      'o2-csm1-bg': PIC('csm-1', 'o2-csm1-bg'), 'o2-csm1-iris': PIC('csm-1', 'o2-csm1-iris'), 'o2-csm1-iris-r': PIC('csm-1', 'o2-csm1-iris-r'), 'o2-csm1-iris-k': PIC('csm-1', 'o2-csm1-iris-k'), 'o2-csm1-pupil': pupil, 'o2-csm1-chain': chain, 'o2-csm1-cuffs': PIC('csm-1', 'o2-csm1-cuffs'),
      ...hitKit(MAKIMA.kind, RED, ['o2link', 'dot', 'diamond'], 1811),
    };
  };
  const makima = riotScene('csm-1', MAKIMA, {
    lead: 780, gap: 90, hold: 300, tail: 700,
    open(S) {
      const { a, r, A, end, lead } = S, D = A.w * 1.04, T1 = end + 260, f = (ms) => ms / T1, eye = { x: A.x, y: A.y };
      S.eye = eye; S.D = D;
      world('o2-csm1-bg', A, end + 760, { dx: 0, dy: 10 });
      // посреди арены открывается огромный глаз из колец; в финале зрачок сжимается в точку
      const E = (sx, sy, deg = 0, dx = 0, dy = 0) => K.pos(eye.x + dx, eye.y + dy, `rotate(${deg}deg) scale(${sx}, ${sy})`);
      K.play(K.sprUnder('o2-csm1-iris', D), [
        { transform: E(0.2, 0.02), opacity: 0, easing: 'cubic-bezier(.16,1,.3,1)' },
        { transform: E(1.04, 0.1), opacity: 1, offset: f(200), easing: 'cubic-bezier(.2,.9,.3,1.1)' },
        { transform: E(1, 1), opacity: 1, offset: f(460), easing: 'ease-in-out' },
        ...osc(460, end, 300, f, (j) => E(j % 2 ? 1 : 1.035, j % 2 ? 1 : 1.035, (j + 1) * 4)),
        { transform: E(1.03, 1.03, 30), opacity: 1, offset: f(end), easing: 'ease-in' },
        { transform: E(1.2, 1.2, 40), opacity: 0 },
      ], { duration: T1, delay: 80, easing: 'linear' });
      K.play(K.sprUnder('o2-csm1-pupil', D * 0.22), [
        { transform: E(0.1, 0.1), opacity: 0 },
        { transform: E(0.1, 0.1), opacity: 0, offset: f(380), easing: 'cubic-bezier(.2,.9,.3,1.2)' },
        { transform: E(1, 1), opacity: 1, offset: f(520) },
        ...osc(520, end - 80, 260, f, (j) => E(1, 1, 0, [10, -8, 4, -12][j % 4], [-4, 5, -6, 3][j % 4])),
        { transform: E(1, 1), opacity: 1, offset: f(end - 80), easing: 'cubic-bezier(.6,0,.9,.4)' },
        { transform: E(0.22, 0.22), opacity: 1, offset: f(end) },
        { transform: E(0.1, 0.1), opacity: 0 },
      ], { duration: T1, delay: 80, easing: 'linear' });
      // от её карты к каждой цели выстреливает цепь — звенья бегут по линии — и оборачивает карту
      r.bs.forEach((b, i) => {
        const t0 = lead - 200 + i * 55, from = { x: a.x, y: a.y + (S.up ? -1 : 1) * a.h * 0.2 }, len = Math.hypot(b.x - from.x, b.y - from.y), ang = (Math.atan2(b.y - from.y, b.x - from.x) * 180) / Math.PI;
        drawOn('o2-csm1-chain', { x: (from.x + b.x) / 2, y: (from.y + b.y) / 2 }, len, Math.max(16, len * 0.09), { dir: 'r', rot: ang, delay: t0, dur: 130, hold: Math.max(60, end - t0 - 130), out: 120, ease: 'cubic-bezier(.3,0,.6,1)', life: { ty: 1.2, period: 120 } });
        const T2 = end - (t0 + 120) + 100, ff = (ms) => ms / T2;
        K.play(K.spr('o2-csm1-cuffs', 0, { w: b.w * 1.2, h: b.h * 1.13 }), [
          { transform: P(b, 'scale(1.4)'), opacity: 0, easing: 'cubic-bezier(.2,.9,.3,1.2)' },
          { transform: P(b, 'scale(1)'), opacity: 1, offset: ff(90) },
          ...osc(90, T2 - 160, 160, ff, (j) => P(b, j % 2 ? 'scale(1)' : 'scale(.965)')),
          { transform: P(b, 'scale(1)'), opacity: 1, offset: ff(T2 - 160), easing: 'ease-in' },
          { transform: P(b, 'scale(.94)'), opacity: 1, offset: ff(T2 - 100) },
          { transform: P(b, 'scale(1.15)'), opacity: 0 },
        ], { duration: T2, delay: t0 + 120, easing: 'linear' });
      });
    },
    seize(S, d, o) {
      // цепь натянулась: цель рывком склоняется к ней
      const dy = S.a && S.a.y > d.y ? 7 : -7, q = o.n % 2 ? 1 : -1;
      K.move(o.to, [{ transform: 'none', easing: 'cubic-bezier(.2,.9,.3,1)' }, { transform: `translateY(${dy}px) rotate(${q * 3}deg)`, offset: 0.3 }, { transform: `translateY(${dy * 0.6}px) rotate(${q * 2}deg)`, offset: 0.8 }, { transform: 'none' }], { duration: 520, easing: 'linear' });
    },
    close(S) {
      const { r, A } = S, D = S.D || A.w, eye = S.eye || A, item = (name) => ({ name, x: eye.x, y: eye.y, w: D, h: D });
      // главный кадр: красные кольца на чёрном
      const t = strike(A, [
        { bg: '#0b0304', ms: 50, items: [item('o2-csm1-iris-r')], cards: r.bs, cardCol: '#3a0c12' },
        { bg: '#ff4d5a', ms: 50, items: [item('o2-csm1-iris-k')], cards: r.bs, cardCol: '#0b0304' },
      ]) || 0;
      K.later(t, () => {
        if (!K.layer) return;
        flashA(A, '#ff8a92', 0.45, 220);
        K.shake(9, 400);
        // цепи рассыпаются звеньями
        r.bs.forEach((b) => K.debrisAt(b, MAKIMA.kind, Math.max(b.w, b.h) * 1.5, false, 0, true));
        K.shockAt({ x: r.x, y: r.y }, MAKIMA.kind, { from: 0.3, to: 1.3, size: r.W * 1.2, dur: 580, flat: 0.44 });
      });
    },
  });

  // ================================================================= Фубуки — «Адская буря»
  const FUBUKI = { kind: 'o2-opm2', dark: '#03120e', a: '#6ff0c0', b: '#e0fff3', veil: 'rgba(2, 16, 12, .84)', soft: '#b0ffdc' };
  const fubukiArt = () => {
    const MN = '#6ff0c0', MN_L = '#e0fff3', RK = ['#cfdcd6', '#8ea69c', '#4f665d'];
    const bg = backdrop('#010906', '#0a2a22', '#175446', '1,6,4', 87, (g, rnd) => {
      streaks(g, rnd, 100, MN_L, -0.24, [90, 300]);
      tone(g, 0, 380, 480, 640, 10, '#2c9a7a', (x, y) => Math.max(0, (y - 400) / 240) ** 1.4 * 3.6);
      for (let k = 0; k < 70; k++) { g.globalAlpha = 0.4 + rnd() * 0.6; g.fillStyle = '#fff'; g.beginPath(); g.arc(rnd() * 480, rnd() * 640, 0.7 + rnd() * 1.9, 0, TAU); g.fill(); }
    });
    // кольцо ветра: серпы по кругу в одну сторону; rocks — сколько обломков летит в нём
    const wind = (seed, n, rocks) => T.make(512, 512, (g) => {
      const rnd = T.rng(seed), c = 256;
      for (let k = 0; k < n; k++) { const a0 = (k / n) * TAU + rnd() * 0.3; inkFill(g, crescent(c, c, 150 + rnd() * 86, a0, a0 + 0.5 + rnd() * 0.7, 12 + rnd() * 16), k % 3 ? MN : MN_L, 5); }
      for (let k = 0; k < rocks; k++) { const a = rnd() * TAU, r = 130 + rnd() * 110; rockDraw(g, rnd, c + Math.cos(a) * r, c + Math.sin(a) * r, 9 + rnd() * 13, 6, RK, null, 0.6); }
    });
    // малый смерч на карте: воронка из полос, сужается книзу
    const twist = T.make(240, 340, (g) => {
      const rnd = T.rng(4);
      for (let k = 0; k < 7; k++) {
        const u = k / 6, y = 40 + u * 260, rx = 104 - u * 76, w = 20 - u * 8;
        const pts = curve((q) => { const a = Math.PI * (1.1 - q * 1.2) + (k % 2 ? 0.3 : 0); return [120 + Math.cos(a) * rx + (k % 2 ? 6 : -6), y + Math.sin(a) * rx * 0.28]; }, 16);
        g.fillStyle = INK; g.fill(band(pts, (q) => Math.sin(q * Math.PI) ** 0.6 * w + 7));
        g.fillStyle = k % 2 ? MN_L : MN; g.fill(band(pts, (q) => Math.sin(q * Math.PI) ** 0.6 * w + 1));
      }
      for (let k = 0; k < 5; k++) rockDraw(g, rnd, 50 + rnd() * 140, 60 + rnd() * 200, 7 + rnd() * 8, 5, RK, null, 0.55);
    });
    // спираль во всю арену: главный кадр
    const spiral = T.make(640, 640, (g) => {
      g.fillStyle = MN;
      for (const off of [0, Math.PI]) g.fill(band(curve((u) => { const a = off + u * 7.6, r = 16 + u * 290; return [320 + Math.cos(a) * r, 320 + Math.sin(a) * r]; }, 80), (u) => 8 + u * 70));
    });
    const grit = T.make(320, 240, (g) => {
      const rnd = T.rng(16);
      for (let k = 0; k < 24; k++) rockDraw(g, rnd, 12 + rnd() * 296, 12 + rnd() * 216, 3 + rnd() * 7, 5, RK, null, 0.45);
      for (let k = 0; k < 20; k++) { g.fillStyle = '#fff'; g.beginPath(); g.arc(rnd() * 320, rnd() * 240, 1 + rnd() * 2, 0, TAU); g.fill(); }
    });
    return {
      'o2-opm2-bg': PIC('opm-2', 'o2-opm2-bg'), 'o2-opm2-windA': PIC('opm-2', 'o2-opm2-windA'), 'o2-opm2-windB': PIC('opm-2', 'o2-opm2-windB'), 'o2-opm2-twist': PIC('opm-2', 'o2-opm2-twist'), 'o2-opm2-spiral-k': PIC('opm-2', 'o2-opm2-spiral-k'), 'o2-opm2-spiral-w': PIC('opm-2', 'o2-opm2-spiral-w'), 'o2-opm2-grit': grit,
      ...hitKit(FUBUKI.kind, MN, ['shard', 'diamond', 'dot'], 1911),
    };
  };
  const fubuki = riotScene('opm-2', FUBUKI, {
    lead: 760, gap: 90, hold: 280, tail: 700,
    open(S) {
      const { r, A, end, lead } = S, D = r.W * 1.7, T1 = end + 240, f = (ms) => ms / T1;
      world('o2-opm2-bg', A, end + 760, { dx: 30, dy: 0 });
      // два кольца ветра вокруг ряда: в разные стороны, «лежат» (эллипс) и сжимаются к финалу
      const ring = (name, under, dir, s0, s1, peak) => K.play((under ? K.sprUnder : K.spr)(name, D), [
        { transform: K.pos(r.x, r.y, `scale(${s0 * 1.2}, ${s0 * 0.66}) rotate(0deg)`), opacity: 0, easing: 'ease-out' },
        { transform: K.pos(r.x, r.y, `scale(${s0}, ${s0 * 0.55}) rotate(${dir * 150}deg)`), opacity: peak, offset: f(300), easing: 'linear' },
        { transform: K.pos(r.x, r.y, `scale(${s1}, ${s1 * 0.55}) rotate(${dir * 760}deg)`), opacity: peak, offset: f(end), easing: 'ease-in' },
        { transform: K.pos(r.x, r.y, `scale(${s1 * 0.8}, ${s1 * 0.44}) rotate(${dir * 900}deg)`), opacity: 0 },
      ], { duration: T1, delay: 80, easing: 'linear' });
      ring('o2-opm2-windA', true, 1, 1.05, 0.82, 1);
      ring('o2-opm2-windB', false, -1, 1.2, 0.9, 0.92);
      // на каждой цели закручивается малый смерч (поворот — зеркалом через ноль)
      r.bs.forEach((b, i) => {
        const t0 = lead - 160 + i * 60, T2 = end - t0 + 80, ff = (ms) => ms / T2;
        K.play(K.spr('o2-opm2-twist', 0, { w: b.w * 1.25, h: b.h * 1.18 }), [
          { transform: P(b, 'translateX(0px) rotate(0deg) scale(.3, 1.2)'), opacity: 0, easing: 'cubic-bezier(.2,.9,.3,1.2)' },
          { transform: P(b, 'translateX(0px) rotate(0deg) scale(1, 1)'), opacity: 1, offset: ff(120), easing: 'linear' },
          ...osc(120, T2 - 80, 110, ff, (j) => P(b, `translateX(${[3, 0, -3, 0][j % 4]}px) rotate(${[4, 0, -4, 0][j % 4]}deg) scale(${[0.86, 1, 0.86, 1][j % 4] * (j % 8 < 4 ? 1 : -1)}, 1)`)),
          { transform: P(b, 'translateX(0px) rotate(0deg) scale(1, 1)'), opacity: 1, offset: ff(T2 - 80), easing: 'ease-in' },
          { transform: P(b, 'translateX(0px) rotate(0deg) scale(1.3, .7)'), opacity: 0 },
        ], { duration: T2, delay: t0, easing: 'linear' });
      });
    },
    seize(S, d, o) {
      // цель приподнимает и разворачивает — до финала; там её бросает
      const left = Math.max(260, (S.end || 0) - (now() - (S.t0 || now())) + 140), q = o.n % 2 ? 1 : -1;
      K.move(o.to, [
        { transform: 'none', easing: 'cubic-bezier(.2,.8,.3,1)' },
        { transform: `translateY(-13px) rotate(${q * 7}deg)`, offset: Math.min(0.4, 160 / left), easing: 'ease-in-out' },
        { transform: `translateY(-10px) rotate(${-q * 5}deg)`, offset: 1 - 150 / left, easing: 'cubic-bezier(.6,0,.9,.4)' },
        { transform: 'translateY(2px)', offset: 1 - 40 / left },
        { transform: 'none' },
      ], { duration: left, easing: 'linear' });
    },
    close(S) {
      const { r, A } = S, D = Math.max(A.w, A.h) * 1.15, item = (name) => ({ name, x: r.x, y: r.y, w: D, h: D });
      // главный кадр: спираль ветра во всю арену
      const t = strike(A, [
        { bg: '#6ff0c0', ms: 50, items: [item('o2-opm2-spiral-k')], cards: r.bs, cardCol: '#03120e' },
        { bg: '#03120e', ms: 50, items: [item('o2-opm2-spiral-w')], cards: r.bs, cardCol: '#6ff0c0' },
      ]) || 0;
      K.later(t, () => {
        if (!K.layer) return;
        flashA(A, '#e0fff3', 0.5, 220);
        K.shake(10, 420);
        r.bs.forEach((b) => K.debrisAt(b, FUBUKI.kind, Math.max(b.w, b.h) * 1.5, false, 0, true));
        K.shockAt({ x: r.x, y: r.bottom }, FUBUKI.kind, { from: 0.3, to: 1.3, size: r.W * 1.2, dur: 580, flat: 0.34 });
        fall('o2-opm2-grit', A, 780, { drift: 40, under: false });
      });
    },
  });

  // ================================================================= Хината — «Мягкий кулак: шестьдесят четыре ладони»
  const HINATA = { kind: 'o2-nar2', dark: '#0a061e', a: '#c3b4ff', b: '#a9d8ff', veil: 'rgba(9, 5, 26, .84)', soft: '#e9e0ff' };
  const hinataArt = () => {
    const LAV = '#c3b4ff', LAV_L = '#ece6ff', LAV_D = '#7f6cd0', BLUE = '#8fc6ff', BLUE_D = '#4f8ee0';
    const bg = backdrop('#04020e', '#150e38', '#2f2266', '3,1,10', 39, (g, rnd) => {
      g.lineJoin = 'round';
      for (const [r, al] of [[230, 0.12], [170, 0.09], [110, 0.07]]) { g.globalAlpha = al; g.strokeStyle = LAV; g.lineWidth = 3; g.stroke(poly(Array.from({ length: 8 }, (_, k) => [240 + Math.cos((k * Math.PI) / 4 + Math.PI / 8) * r, 320 + Math.sin((k * Math.PI) / 4 + Math.PI / 8) * r]))); }
      g.globalAlpha = 1;
      tone(g, 0, 380, 480, 640, 10, '#5a48b0', (x, y) => Math.max(0, (y - 400) / 240) ** 1.4 * 3.6);
      for (let k = 0; k < 50; k++) { g.globalAlpha = 0.3 + rnd() * 0.6; g.fillStyle = k % 2 ? BLUE : '#fff'; g.beginPath(); g.arc(rnd() * 480, rnd() * 640, 0.7 + rnd() * 1.6, 0, TAU); g.fill(); }
    });
    // Бьякуган: ветвящиеся прожилки от середины и бледный круг без зрачка
    const veins = T.make(400, 400, (g) => {
      const rnd = T.rng(25), c = 200, paths = [];
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * TAU + (rnd() - 0.5) * 0.3, len = 120 + rnd() * 70, pts = zigzag(rnd, c + Math.cos(a) * 34, c + Math.sin(a) * 34, c + Math.cos(a) * len, c + Math.sin(a) * len, 5, 0.09), [bx, by] = pts[3];
        paths.push(pts, zigzag(rnd, bx, by, bx + Math.cos(a + 0.7) * 50, by + Math.sin(a + 0.7) * 50, 3, 0.1));
      }
      for (const pts of paths) boltDraw(g, pts, 8, LAV, '#fff', 0.8);
      inkFill(g, disc(c, c, 30), LAV_L, 7);
      g.strokeStyle = LAV_D; g.lineWidth = 3; g.beginPath(); g.arc(c, c, 17, 0, TAU); g.stroke();
    });
    // круг восьми триграмм: кольца, восемь троек черт (часть разорвана), инь и ян в середине
    const bagua = T.make(512, 512, (g) => {
      g.translate(256, 256); g.lineJoin = 'round'; g.lineCap = 'round';
      const ring = (r, w, col, ink = w + 5) => { g.strokeStyle = INK; g.lineWidth = ink; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); };
      ring(240, 7, LAV); ring(150, 4, LAV_L, 8); ring(74, 5, LAV);
      const TRI = [[1, 1, 1], [0, 1, 1], [1, 0, 1], [0, 0, 1], [1, 1, 0], [0, 1, 0], [1, 0, 0], [0, 0, 0]];
      for (let k = 0; k < 8; k++) {
        g.save(); g.rotate((k * Math.PI) / 4);
        for (let i = 0; i < 3; i++) for (const [x0, x1] of TRI[k][i] ? [[-34, 34]] : [[-34, -9], [9, 34]]) { const p = poly([[x0, -176 - i * 22], [x1, -176 - i * 22]], false); g.strokeStyle = INK; g.lineWidth = 15; g.stroke(p); g.strokeStyle = i === 1 ? LAV_L : LAV; g.lineWidth = 9; g.stroke(p); }
        g.restore();
      }
      const yy = disc(0, 0, 60);
      inkFill(g, yy, LAV_L, 6);
      inside(g, yy, () => { g.fillStyle = LAV_D; g.beginPath(); g.arc(0, 0, 60, -Math.PI / 2, Math.PI / 2); g.fill(); g.beginPath(); g.arc(0, 30, 30, 0, TAU); g.fill(); g.fillStyle = LAV_L; g.beginPath(); g.arc(0, -30, 30, 0, TAU); g.fill(); });
      g.fillStyle = LAV_D; g.beginPath(); g.arc(0, -30, 9, 0, TAU); g.fill(); g.fillStyle = LAV_L; g.beginPath(); g.arc(0, 30, 9, 0, TAU); g.fill();
      for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4 + Math.PI / 8; spark(g, Math.cos(a) * 112, Math.sin(a) * 112, 20, '#fff', 3.2, a); }
    });
    // точка чакры: кольцо и искра
    const point = T.make(128, 128, (g) => {
      const c = 64;
      for (const [w, col] of [[10, INK], [5, BLUE]]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(c, c, 40, 0, TAU); g.stroke(); }
      inkFill(g, starN(c, c, 4, 9, 46), '#fff', 6);
      inkFill(g, disc(c, c, 13), BLUE, 4);
    });
    // язык синего пламени
    const flame = T.make(160, 300, (g) => {
      const outer = new Path2D('M80 6C104 60 144 110 136 190C132 250 104 290 80 294C56 290 28 250 24 190C16 120 60 90 62 40C70 60 76 40 80 6Z');
      inkFill(g, outer, BLUE, 8);
      inside(g, outer, () => { g.fillStyle = BLUE_D; g.fillRect(80, 0, 80, 300); tone(g, 0, 150, 160, 300, 9, BLUE_D, (x, y) => Math.max(0, (y - 170) / 130) * 3); });
      g.fillStyle = '#eaf6ff'; g.fill(new Path2D('M80 90C94 130 112 160 108 204C104 244 92 268 80 272C68 268 56 244 54 206C52 168 74 140 80 90Z'));
      g.strokeStyle = INK; g.lineWidth = 3; g.stroke(outer);
    });
    return {
      'o2-nar2-bg': PIC('naruto-2', 'o2-nar2-bg'), 'o2-nar2-veins': PIC('naruto-2', 'o2-nar2-veins'), 'o2-nar2-bagua': PIC('naruto-2', 'o2-nar2-bagua'), 'o2-nar2-bagua-w': PIC('naruto-2', 'o2-nar2-bagua-w'), 'o2-nar2-bagua-k': PIC('naruto-2', 'o2-nar2-bagua-k'), 'o2-nar2-point': point, 'o2-nar2-flame': PIC('naruto-2', 'o2-nar2-flame'),
      ...hitKit(HINATA.kind, LAV, ['spark', 'diamond', 'dot'], 2011),
    };
  };
  const hinata = reviveScene('naruto-2', HINATA, {
    lead: 1520,
    up(S, o, L, card) {
      // карта встаёт в двух языках синего пламени
      const t = standUp(S, o, L, card), d = K.box(o.to);
      [-1, 1].forEach((k) => K.play(K.spr('o2-nar2-flame', 0, { w: d.w * 0.62, h: d.h * 1.1 }), [
        { transform: K.pos(d.x + k * d.w * 0.5, d.y + d.h * 0.3, `scale(${k * 0.5}, .3)`), opacity: 0, easing: 'cubic-bezier(.2,.8,.3,1)' },
        { transform: K.pos(d.x + k * d.w * 0.52, d.y - d.h * 0.06, `scale(${k}, 1)`), opacity: 1, offset: 0.3 },
        { transform: K.pos(d.x + k * d.w * 0.5, d.y - d.h * 0.16, `scale(${k * 0.9}, 1.1)`), opacity: 0.9, offset: 0.7, easing: 'ease-in' },
        { transform: K.pos(d.x + k * d.w * 0.46, d.y - d.h * 0.4, `scale(${k * 0.6}, 1.2)`), opacity: 0 },
      ], { duration: 640, delay: 40, easing: 'linear' }));
      return t;
    },
    open(S) {
      const { a, d, A, lead } = S, FIN = 1430; // FIN — последняя ладонь
      world('o2-nar2-bg', A, lead + 820, { dx: 0, dy: 16 });
      // Бьякуган: лучи-прожилки от её карты
      pop('o2-nar2-veins', { x: a.x, y: a.top + a.h * 0.3 }, a.h * 1.5, a.h * 1.5, { delay: 40, s: [0.3, 1.06, 1, 1.2], rot: [0, 0, 4, 10], inMs: 120, settle: 60, hold: 260, out: 240 });
      // под местом упавшей раскрывается круг восьми триграмм: раскручивается, стоит до конца и гаснет
      const D = d.h * 2.1, T1 = lead + 500, f = (ms) => ms / T1, B = (deg, sc) => K.pos(d.x, d.y, `rotate(${deg}deg) scale(${sc})`);
      K.play(K.sprUnder('o2-nar2-bagua', D), [
        { transform: B(-120, 0.3), opacity: 0, easing: 'cubic-bezier(.16,1,.3,1)' },
        { transform: B(0, 1), opacity: 1, offset: f(460), easing: 'linear' },
        { transform: B(40, 1.02), opacity: 1, offset: f(lead + 200), easing: 'ease-in' },
        { transform: B(60, 1.25), opacity: 0 },
      ], { duration: T1, delay: 140, easing: 'linear' });
      // силуэт упавшей — в круге: наливается светом к последней ладони
      const t0 = 520, T2 = lead + 80 - t0, g2 = (ms) => (ms - t0) / T2;
      ghost(d, '#ece6ff', [
        { transform: P(d, 'scale(.86)'), opacity: 0, easing: 'ease-out' },
        { transform: P(d, 'scale(1.03)'), opacity: 0.6, offset: g2(t0 + 100) },
        { transform: P(d), opacity: 0.55, offset: g2(t0 + 160) },
        { transform: P(d), opacity: 0.9, offset: g2(FIN) },
        { transform: P(d, 'scale(1.1)'), opacity: 1, offset: g2(FIN + 50) },
        { transform: P(d), opacity: 0.95, offset: g2(FIN + 150) },
        { transform: P(d), opacity: 0.95 },
      ], { duration: T2, delay: t0, easing: 'linear' });
      // удары ладонью в ускоряющемся ритме — два, четыре, восемь: точки чакры загораются
      [640, 770, 900, 980, 1060, 1140, 1200, 1228, 1256, 1284, 1312, 1340, 1368, 1396].forEach((t, i) => {
        const sz = d.w * (i < 2 ? 0.6 : i < 6 ? 0.5 : 0.42);
        pop('o2-nar2-point', { x: d.x + (((i * 37) % 9) / 8 - 0.5) * d.w * 0.7, y: d.y + (((i * 53) % 11) / 10 - 0.5) * d.h * 0.76 }, sz, sz, { delay: t, s: [0.3, 1.15, 1, 1.3], rot: [0, 20, 30, 50], inMs: 40, settle: 30, hold: 50, out: 110 });
        if (i < 6 || i % 2 === 0) K.later(t, () => { if (K.layer) sfx('ab', 'revive@naruto-2:tap'); });
      });
      // последняя ладонь — главный кадр: белый круг триграмм на лиловом
      const item = (name) => ({ name, x: d.x, y: d.y, w: D, h: D, extra: 'rotate(22deg)' });
      strike(A, [
        { bg: '#7f6cd0', ms: 50, items: [item('o2-nar2-bagua-w')], cards: [d], cardCol: '#0a061e' },
        { bg: '#ece6ff', ms: 40, items: [item('o2-nar2-bagua-k')], cards: [d], cardCol: '#7f6cd0' },
      ], FIN);
      K.later(FIN + 90, () => {
        if (!K.layer) return;
        flashA(A, '#ece6ff', 0.45, 220);
        K.shake(8, 320); K.haptic('heavy');
        K.shockAt(d, HINATA.kind, { from: 0.4, to: 1.5, size: Math.max(d.w, d.h) * 1.5, dur: 520 });
      });
    },
  });

  // ================================================================= Хистория — «Воля королевы»
  const HISTORIA = { kind: 'o2-aot3', dark: '#110c03', a: '#ffd27a', b: '#d3e4ff', veil: 'rgba(16, 11, 2, .84)', soft: '#fff2c9' };
  const historiaArt = () => {
    const GOLD = '#ffd27a', GOLD_D = '#d89a2e', GOLD_L = '#fff2c9', SKY = '#d3e4ff';
    const bg = backdrop('#06040a', '#231a10', '#6a4c16', '8,5,1', 49, (g, rnd) => {
      // небо Путей: звёзды вверху, пески внизу
      for (let k = 0; k < 110; k++) { g.globalAlpha = 0.35 + rnd() * 0.6; g.fillStyle = k % 4 ? '#fff' : SKY; g.beginPath(); g.arc(rnd() * 480, rnd() * 380, 0.6 + rnd() * rnd() * 2.2, 0, TAU); g.fill(); }
      g.globalAlpha = 1;
      g.fillStyle = '#8a6420'; g.fill(new Path2D('M0 520C80 490 160 500 240 520C330 544 400 500 480 510V640H0Z'));
      g.fillStyle = '#b08430'; g.fill(new Path2D('M0 570C100 540 200 560 300 580C380 596 430 570 480 566V640H0Z'));
      tone(g, 0, 480, 480, 640, 9, '#e0b860', (x, y) => Math.max(0, (y - 500) / 140) * 3.2);
    });
    // дерево света: ствол снизу и ветви вверх
    const tree = T.make(512, 640, (g) => {
      const rnd = T.rng(13), segs = [];
      const grow = (x, y, a, len, w, depth) => {
        const x1 = x + Math.cos(a) * len, y1 = y + Math.sin(a) * len;
        segs.push([zigzag(rnd, x, y, x1, y1, 4, 0.05), w]);
        if (depth > 0) for (const da of [-0.42 - rnd() * 0.2, 0.36 + rnd() * 0.2].concat(depth > 2 && rnd() < 0.6 ? [0] : [])) grow(x1, y1, a + da, len * (0.66 + rnd() * 0.12), w * 0.66, depth - 1);
      };
      grow(256, 640, -Math.PI / 2, 190, 26, 5);
      for (const [pts, w] of segs) { g.fillStyle = INK; g.fill(band(pts, () => w + 6)); }
      for (const [pts, w] of segs) { g.fillStyle = GOLD; g.fill(band(pts, () => w)); }
      for (const [pts, w] of segs) { g.fillStyle = '#fff'; g.fill(band(pts, () => w * 0.4)); }
    });
    // столб света: расширяется книзу, белая сердцевина, растр по краям
    const beam = T.make(240, 640, (g) => {
      tone(g, 0, 0, 240, 640, 10, GOLD, (x, y) => { const half = 46 + (y / 640) * 74, d = Math.abs(x - 120); return d < half || d > half + 30 ? 0 : (1 - (d - half) / 30) * 3.4; });
      g.fillStyle = 'rgba(255,210,122,.72)'; g.fill(poly([[92, 0], [148, 0], [226, 640], [14, 640]]));
      g.fillStyle = 'rgba(255,255,255,.86)'; g.fill(poly([[108, 0], [132, 0], [172, 640], [68, 640]]));
    });
    // венец из лучей: обруч и пять зубцов света
    const crown = T.make(320, 220, (g) => {
      for (const [bx, tx, ty] of [[60, 38, 60], [110, 96, 24], [160, 160, 6], [210, 224, 24], [260, 282, 60]]) {
        inkFill(g, poly([[bx - 22, 150], [tx, ty], [bx + 22, 150]]), GOLD, 8);
        g.fillStyle = GOLD_L; g.fill(poly([[bx - 22, 150], [tx, ty], [bx - 2, 150]]));
        spark(g, tx, ty, 26, '#fff', 3.4);
      }
      const hoop = new Path2D('M30 150C100 132 220 132 290 150L282 196C220 180 100 180 38 196Z');
      inkFill(g, hoop, GOLD, 8);
      inside(g, hoop, () => { g.fillStyle = GOLD_D; g.fillRect(0, 172, 320, 40); });
      for (const x of [80, 160, 240]) inkFill(g, disc(x, 164, 9), x === 160 ? '#ff7a8a' : SKY, 4);
    });
    // венец над её картой: лучи кольцом
    const halo = T.make(320, 320, (g) => {
      wedges(g, 160, 160, 22, T.rng(5), [66, 80], [134, 160], [0.034, 0.064], [INK]);
      wedges(g, 160, 160, 22, T.rng(5), [72, 86], [126, 150], [0.022, 0.05], [GOLD, GOLD_L, '#fff']);
    });
    const motes = T.make(320, 240, (g) => {
      const rnd = T.rng(44);
      for (let k = 0; k < 16; k++) featherAt(g, 16 + rnd() * 288, 16 + rnd() * 208, 22 + rnd() * 20, rnd() * TAU, GOLD_L, '#fff');
      for (let k = 0; k < 20; k++) spark(g, rnd() * 320, rnd() * 240, 6 + rnd() * 10, k % 2 ? '#fff' : GOLD);
    });
    return {
      'o2-aot3-bg': PIC('aot-3', 'o2-aot3-bg'), 'o2-aot3-tree': PIC('aot-3', 'o2-aot3-tree'), 'o2-aot3-beam': PIC('aot-3', 'o2-aot3-beam'), 'o2-aot3-crown': PIC('aot-3', 'o2-aot3-crown'), 'o2-aot3-crown-w': PIC('aot-3', 'o2-aot3-crown-w'), 'o2-aot3-crown-k': PIC('aot-3', 'o2-aot3-crown-k'), 'o2-aot3-halo': PIC('aot-3', 'o2-aot3-halo'), 'o2-aot3-motes': motes,
      ...hitKit(HISTORIA.kind, GOLD, ['star', 'spark', 'dot'], 2111),
    };
  };
  const historia = reviveScene('aot-3', HISTORIA, {
    lead: 1400,
    up(S, o, L, card) {
      const t = standUp(S, o, L, card);
      if (S) fall('o2-aot3-motes', S.A, 820, { drift: 14, under: false });
      return t;
    },
    open(S) {
      const { a, d, A, lead } = S, LAND = 1240; // LAND — венец лёг на силуэт
      world('o2-aot3-bg', A, lead + 820, { dx: 0, dy: 14 });
      // над её картой вспыхивает венец из лучей
      pop('o2-aot3-halo', { x: a.x, y: a.top + a.h * 0.2 }, a.h * 1.3, a.h * 1.3, { delay: 40, s: [0.3, 1.08, 1, 1.25], rot: [0, 10, 16, 30], inMs: 120, settle: 60, hold: 240, out: 240, under: true });
      // в небо уходят ветви света: дерево растёт снизу вверх за картами
      const tw = A.w * 1.02, th = Math.min(A.h * 1.02, tw * 1.25);
      drawOn('o2-aot3-tree', { x: A.x, y: A.bottom - th / 2 }, tw, th, { dir: 'u', delay: 160, dur: 460, hold: lead - 420, out: 320, under: true, ease: 'cubic-bezier(.3,0,.3,1)', peak: 0.9, life: { s: 0.015, o: 0.12, period: 900, origin: '50% 100%' } });
      glints({ x: A.x, y: A.bottom - th / 2, w: tw, h: th }, 640, lead + 80, { every: 160, size: 22 });
      // по ветви свет приходит столбом на место упавшей
      const bw = d.w * 1.5, bh = d.bottom - A.top + 14;
      drawOn('o2-aot3-beam', { x: d.x, y: d.bottom + 10 - bh / 2 }, bw, bh, { dir: 'd', delay: 640, dur: 130, hold: lead - 610, out: 260, under: true, ease: 'cubic-bezier(.4,0,.8,.6)', life: { s: 0.03, o: 0.25, period: 260 } });
      K.later(770, () => { if (K.layer) { K.shockAt({ x: d.x, y: d.bottom }, HISTORIA.kind, { from: 0.3, to: 1.2, size: d.w * 1.8, dur: 420, flat: 0.3 }); K.haptic('medium'); } });
      // в столбе — силуэт
      const t0 = 780, T2 = lead + 80 - t0, g2 = (ms) => (ms - t0) / T2;
      ghost(d, '#fff6dc', [
        { transform: K.pos(d.x, d.y + d.h * 0.3, 'scale(.9, .4)'), opacity: 0, easing: 'ease-out' },
        { transform: P(d), opacity: 0.85, offset: g2(t0 + 160) },
        { transform: P(d), opacity: 0.85, offset: g2(LAND), easing: 'ease-out' },
        { transform: P(d, 'scale(1.08)'), opacity: 1, offset: g2(LAND + 50) },
        { transform: P(d), opacity: 0.95, offset: g2(LAND + 150) },
        { transform: P(d), opacity: 0.95 },
      ], { duration: T2, delay: t0, easing: 'linear' });
      // венец опускается на силуэт
      const cw = d.w * 1.16, ch = cw * (220 / 320), y1 = d.top + ch * 0.2, y0 = Math.max(A.top + ch * 0.5, y1 - d.h * 0.9), c0 = 860, Tc = lead + 60 - c0, c2 = (ms) => (ms - c0) / Tc;
      K.play(K.spr('o2-aot3-crown', 0, { w: cw, h: ch }), [
        { transform: K.pos(d.x, y0, 'rotate(-8deg) scale(.4)'), opacity: 0, easing: 'cubic-bezier(.2,.9,.3,1.2)' },
        { transform: K.pos(d.x, y0, 'rotate(0deg) scale(1)'), opacity: 1, offset: c2(1000), easing: 'cubic-bezier(.5,0,.6,1)' },
        { transform: K.pos(d.x, y1 + 5, 'rotate(0deg) scale(1.04, .94)'), opacity: 1, offset: c2(LAND), easing: 'ease-out' },
        { transform: K.pos(d.x, y1, 'rotate(0deg) scale(1)'), opacity: 1, offset: c2(LAND + 80) },
        { transform: K.pos(d.x, y1, 'rotate(0deg) scale(1)'), opacity: 1, offset: c2(lead), easing: 'ease-in' },
        { transform: K.pos(d.x, y1 - 6, 'rotate(0deg) scale(1.08)'), opacity: 0 },
      ], { duration: Tc, delay: c0, easing: 'linear' });
      // главный кадр: венец на силуэте, золотое на тёмном
      const item = (name) => ({ name, x: d.x, y: y1, w: cw, h: ch });
      strike(A, [
        { bg: '#110c03', ms: 50, cards: [d], cardCol: '#ffd27a', tops: [item('o2-aot3-crown-w')] },
        { bg: '#ffd27a', ms: 40, cards: [d], cardCol: '#110c03', tops: [item('o2-aot3-crown-k')] },
      ], LAND);
      K.later(LAND + 90, () => {
        if (!K.layer) return;
        flashA(A, '#fff2c9', 0.45, 220);
        K.shake(7, 300); K.haptic('heavy');
        K.shockAt(d, HISTORIA.kind, { from: 0.4, to: 1.5, size: Math.max(d.w, d.h) * 1.5, dur: 520 });
      });
    },
  });

  // ================================================================= Сакура — «Печать Бьякуго»
  const SAKURA = { kind: 'o2-nar5', dark: '#14050e', a: '#ff9cc8', b: '#a8f0c4', veil: 'rgba(18, 4, 12, .84)', soft: '#ffd6e8' };
  // узор печати по бокам карты — след «Купола» у Сакуры (низ и середина верха свободны: имя, корона капитана)
  const SEALMARK = h.svg(`<g stroke-linejoin="round" stroke="${INK}" stroke-width="2.2">
  <path d="M1 14C11 44 11 106 1 136L7.500 136C17 106 17 44 7.500 14Z" fill="#3a1650"/><path d="M99 14C89 44 89 106 99 136L92.500 136C83 106 83 44 92.500 14Z" fill="#3a1650"/>
  <path d="M9 68L15 75L9 82L3 75Z" fill="#c98bff"/><path d="M91 68L97 75L91 82L85 75Z" fill="#c98bff"/></g>`);
  const sakuraArt = () => {
    const PK = '#ff9cc8', PK_L = '#ffd6e8', MINT = '#a8f0c4', MINT_D = '#4fc48a', SEAL = '#b46bff', MARK = '#22102e';
    T.SH.o2petal = 'M0 -12C8 -6 9 5 0 12C-9 5 -8 -6 0 -12Z';
    const bg = backdrop('#0c030a', '#34102a', '#7a2a56', '8,2,6', 79, (g, rnd) => {
      tone(g, 0, 360, 480, 640, 10, '#c04a86', (x, y) => Math.max(0, (y - 380) / 260) ** 1.4 * 3.8);
      for (let k = 0; k < 40; k++) { g.globalAlpha = 0.3 + rnd() * 0.5; petalAt(g, rnd() * 480, rnd() * 640, 8 + rnd() * 14, rnd() * TAU, PK_L, PK, 0.1); }
    });
    // ромб печати: два ромба и растр
    const seal = T.make(256, 256, (g) => {
      const c = 128, big = poly([[c, 18], [c + 66, c], [c, 238], [c - 66, c]]);
      tone(g, 0, 0, 256, 256, 10, SEAL, (x, y) => { const d = (Math.abs(x - c) + Math.abs(y - c) * 0.7) / 120; return d > 1 || d < 0.5 ? 0 : (1 - d) * 6; });
      inkFill(g, big, SEAL, 9);
      inside(g, big, () => { g.fillStyle = '#8a3fd8'; g.fillRect(c, 0, c, 256); });
      g.fillStyle = '#fff'; g.fill(poly([[c, 70], [c + 30, c], [c, 186], [c - 30, c]]));
      g.strokeStyle = INK; g.lineWidth = 3; g.stroke(big);
    });
    // ленты-узоры печати: три полосы с остриём на конце (бегут вправо)
    const marks = T.make(640, 200, (g) => {
      for (const [y0, amp, ph] of [[60, 20, 0], [100, 14, 1.2], [140, 20, 2.2]]) {
        const pts = curve((u) => [8 + u * 600, y0 + Math.sin(u * 7 + ph) * amp * (1 - u * 0.4)], 50), [ex, ey] = pts[50];
        g.fillStyle = SEAL; g.fill(band(pts, (u) => 30 * (1 - u * 0.6) + 10));
        g.fillStyle = MARK; g.fill(band(pts, (u) => 30 * (1 - u * 0.6) + 3));
        inkFill(g, poly([[ex - 4, ey - 16], [ex + 26, ey], [ex - 4, ey + 16], [ex + 6, ey]]), MARK, 4);
      }
    });
    // узор на карте: ленты по бокам и поперёк углов, ромб в середине
    const wrap = T.make(200, 300, (g) => {
      const box = new Path2D();
      box.roundRect(3, 3, 194, 294, 22);
      inside(g, box, () => {
        for (const flip of [0, 1]) {
          g.save();
          if (flip) { g.translate(200, 0); g.scale(-1, 1); }
          for (const pts of [curve((u) => [10 + Math.sin(u * Math.PI) * 26, 16 + u * 268], 24), curve((u) => [-6 + u * 96, 60 - Math.sin(u * 2.4) * 44], 16), curve((u) => [-6 + u * 96, 240 + Math.sin(u * 2.4) * 44], 16)]) {
            g.fillStyle = SEAL; g.fill(band(pts, (u) => 14 * Math.sin(u * Math.PI) ** 0.5 + 7));
            g.fillStyle = MARK; g.fill(band(pts, (u) => 14 * Math.sin(u * Math.PI) ** 0.5 + 1.5));
          }
          g.restore();
        }
      });
      inkFill(g, poly([[100, 118], [118, 150], [100, 182], [82, 150]]), SEAL, 5);
    });
    // пламя чакры вокруг карты: языки снизу и по бокам, середина пустая
    const chakra = T.make(240, 360, (g) => {
      const rnd = T.rng(21), tongues = [];
      for (let k = 0; k < 9; k++) { const x = 30 + k * 22.5, hh = 50 + rnd() * 60; tongues.push(new Path2D(`M${x - 16} 340C${x - 20} ${340 - hh * 0.5} ${x - 4} ${340 - hh * 0.7} ${x} ${340 - hh}C${x + 6} ${340 - hh * 0.6} ${x + 20} ${340 - hh * 0.5} ${x + 16} 340Z`)); }
      for (const [x, dir] of [[26, -1], [214, 1]]) for (let k = 0; k < 5; k++) { const y = 300 - k * 56, hh = 44 + rnd() * 30; tongues.push(new Path2D(`M${x} ${y + 20}C${x + dir * 10} ${y} ${x + dir * 4} ${y - hh * 0.5} ${x + dir * 14} ${y - hh}C${x - dir * 2} ${y - hh * 0.6} ${x - dir * 14} ${y - hh * 0.3} ${x - dir * 10} ${y + 20}Z`)); }
      g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 8;
      for (const p of tongues) g.stroke(p);
      g.fillStyle = MINT;
      for (const p of tongues) g.fill(p);
      tone(g, 0, 250, 240, 344, 8, MINT_D, (x, y) => Math.max(0, (y - 270) / 74) * 2.6);
      for (let k = 0; k < 8; k++) spark(g, 30 + rnd() * 180, 40 + rnd() * 260, 10 + rnd() * 12, '#fff', 2.6);
    });
    const fallp = T.make(320, 240, (g) => { const rnd = T.rng(35); for (let k = 0; k < 30; k++) petalAt(g, 10 + rnd() * 300, 10 + rnd() * 220, 10 + rnd() * 14, rnd() * TAU, k % 4 ? PK : '#fff', k % 4 ? '#e0558f' : PK, 2.6); });
    return {
      'o2-nar5-bg': PIC('naruto-5', 'o2-nar5-bg'), 'o2-nar5-seal': PIC('naruto-5', 'o2-nar5-seal'), 'o2-nar5-seal-w': PIC('naruto-5', 'o2-nar5-seal-w'), 'o2-nar5-seal-k': PIC('naruto-5', 'o2-nar5-seal-k'), 'o2-nar5-marks': PIC('naruto-5', 'o2-nar5-marks'), 'o2-nar5-wrap': PIC('naruto-5', 'o2-nar5-wrap'), 'o2-nar5-chakra': PIC('naruto-5', 'o2-nar5-chakra'), 'o2-nar5-fallp': fallp,
      ...hitKit(SAKURA.kind, PK, ['o2petal', 'spark', 'dot'], 2211),
    };
  };
  const sakura = domeScene('naruto-5', SAKURA, {
    lead: 860,
    trace: SEALMARK,
    open(S) {
      const { a, r, A, lead } = S, HIT = 700; // HIT — печать раскрылась
      world('o2-nar5-bg', A, lead + 780, { dx: 10, dy: 14 });
      K.linesAt(a, SAKURA.kind, Math.hypot(a.w, a.h) * 1.8, { dur: 280, delay: 40, inward: true });
      // на её карте загорается ромб
      pop('o2-nar5-seal', { x: a.x, y: a.top + a.h * 0.24 }, a.w * 0.9, a.w * 0.9, { delay: 60, s: [0.2, 1.25, 1, 1.5], rot: [0, 0, 0, 90], inMs: 110, settle: 70, hold: 420, out: 260 });
      // из ромба в обе стороны по ряду разбегаются ленты-узоры
      [-1, 1].forEach((k) => {
        const len = Math.max(a.w * 0.8, (k < 0 ? a.x - r.x0 : r.x1 - a.x) + a.w * 0.3);
        drawOn('o2-nar5-marks', { x: a.x + (k * len) / 2, y: r.y }, len, a.h * 0.5, { dir: 'r', rot: k > 0 ? 0 : 180, delay: 300, dur: 260, hold: 180, out: 200, ease: 'cubic-bezier(.3,0,.2,1)' });
      });
      // узор перекидывается на союзниц: обвивает карту, вокруг — мятное пламя чакры
      r.bs.forEach((b) => {
        const t0 = 500 + (Math.abs(b.x - a.x) / r.W) * 160;
        pop('o2-nar5-chakra', { x: b.x, y: b.y - b.h * 0.04 }, b.w * 1.36, b.h * 1.3, { delay: t0, s: [0.7, 1.06, 1, 1.12], inMs: 120, settle: 60, hold: 380, out: 300, under: true });
        pop('o2-nar5-wrap', b, b.w * 1.04, b.h * 1.03, { delay: t0 + 30, s: [1.2, 0.97, 1, 1.05], inMs: 90, settle: 50, hold: 360, out: 260, life: { s: 0.025, half: 120 } });
      });
      // главный кадр: ромб раскрыт во весь ряд
      const N = r.h * 1.9, item = (name) => ({ name, x: r.x, y: r.y, w: N, h: N });
      strike(A, [
        { bg: '#ff9cc8', ms: 50, cards: r.bs, cardCol: '#3a0f4a', tops: [item('o2-nar5-seal-k')] },
        { bg: '#14050e', ms: 40, cards: r.bs, cardCol: '#ff9cc8', tops: [item('o2-nar5-seal-w')] },
      ], HIT);
      K.later(HIT + 90, () => {
        if (!K.layer) return;
        flashA(A, '#ffd6e8', 0.45, 220);
        sfx('ab', 'dome@naruto-5:seal');
        K.shake(7, 320); K.haptic('heavy');
        K.shockAt({ x: r.x, y: r.y }, SAKURA.kind, { from: 0.25, to: 1.3, size: r.W * 1.25, dur: 600, flat: 0.46 });
        fall('o2-nar5-fallp', A, 760, { drift: 24, under: false });
      });
    },
    end(list) {
      sfx('ab', 'dome@naruto-5:end');
      for (const e of list) { const b = K.box(e); K.debrisAt(b, SAKURA.kind, Math.max(b.w, b.h) * 1.3, false, 0, true); }
      return 260;
    },
  });

  // ================================================================= Основательница — «Первая звезда» (версия 3, 19.11.2026)
  // Своего приёма у неё не было — играл общий «Звездопад». Сцена — по каркасу «Звездопада», как у Люси, но в её цветах:
  // арена уходит в ночь дворца-театра с сердцем-созвездием (фон), за соперницами раскрывается розово-золотой герб-сердце,
  // из её карты в небо уходят огоньки, за картами идёт дождь из комет-сердец; на каждую соперницу падает комета, на
  // попадании — звезда-сердце; главный кадр — звезда-сердце во весь ряд (сначала тёмная на светлом, потом светлая на
  // тёмном), между соперницами — линии созвездия, оседает розово-золотая пыль. Фон, герб, звезда и кометы — Nano Banana Pro.
  const FOUNDER = { kind: 'o2-fnd', dark: '#1c0619', a: '#ff8fd0', b: '#ffd36b', veil: 'rgba(28, 6, 25, .8)', soft: '#ffd6ec' };
  const founderArt = () => {
    const PINK = '#ff8fd0', GOLD = '#ffd36b', PINK_L = '#ffe3f2';
    const dust = T.make(320, 240, (g) => {
      const rnd = T.rng(57);
      for (let k = 0; k < 34; k++) { g.fillStyle = k % 3 ? '#fff' : PINK; g.globalAlpha = 0.5 + rnd() * 0.5; g.beginPath(); g.arc(8 + rnd() * 304, 8 + rnd() * 224, 0.8 + rnd() * 1.8, 0, TAU); g.fill(); }
      g.globalAlpha = 1;
      for (let k = 0; k < 22; k++) spark(g, 14 + rnd() * 292, 14 + rnd() * 212, 7 + rnd() * 13, k % 3 ? GOLD : PINK, k % 4 ? 0 : 2.6);
    });
    const link = T.make(256, 28, (g) => {
      g.lineCap = 'round';
      for (const [w, col] of [[8, INK], [3.4, PINK_L]]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(14, 14); g.lineTo(242, 14); g.stroke(); }
      spark(g, 14, 14, 24, GOLD, 3.2); spark(g, 242, 14, 24, GOLD, 3.2);
    });
    const orb = T.make(64, 64, (g) => { spark(g, 32, 32, 60, PINK, 4); inkFill(g, disc(32, 32, 11), '#fff', 4); g.fillStyle = PINK_L; g.beginPath(); g.arc(34, 34, 6, 0, TAU); g.fill(); });
    const p = (n) => PIC('founder', n);
    return {
      'o2-fnd-sky': p('o2-fnd-sky'), 'o2-fnd-crest': p('o2-fnd-crest'), 'o2-fnd-star': p('o2-fnd-star'), 'o2-fnd-star-k': p('o2-fnd-star-k'), 'o2-fnd-star-w': p('o2-fnd-star-w'),
      'o2-fnd-comet0': p('o2-fnd-comet0'), 'o2-fnd-comet1': p('o2-fnd-comet1'), 'o2-fnd-dust': dust, 'o2-fnd-link': link, 'o2-fnd-orb': orb,
      ...hitKit(FOUNDER.kind, PINK, ['heart', 'star', 'dot'], 777),
    };
  };
  // комета с сердцем летит в точку d сверху слева; under — дальняя, за картами (дождь из сердец), мельче и бледнее
  const founderComet = (d, n, under, delay) => {
    const from = { x: d.x - d.w * (1.25 + (n % 3) * 0.3), y: d.y - d.h * (1.75 - (n % 2) * 0.25) };
    const ang = Math.atan2(d.y - from.y, d.x - from.x), w = d.w * (under ? 2 : 3), hh = w * (84 / 300), back = -w * 0.34;
    const tr = (u, s) => K.pos(from.x + (d.x - from.x) * u, from.y + (d.y - from.y) * u, `rotate(${ang.toFixed(3)}rad) translateX(${back.toFixed(1)}px) scale(${s})`);
    K.play((under ? K.sprUnder : K.spr)(`o2-fnd-comet${n % 2}`, 0, { w, h: hh }), [
      { transform: tr(0, 0.7), opacity: 0, easing: 'cubic-bezier(.5,0,.9,.6)' },
      { transform: tr(0.12, 0.9), opacity: under ? 0.7 : 1, offset: 0.16, easing: 'cubic-bezier(.5,0,.9,.6)' },
      { transform: tr(under ? 1.5 : 1, 1.1), opacity: under ? 0.7 : 1, offset: 0.82, easing: 'ease-out' },
      { transform: tr(under ? 1.7 : 1.02, 0.5), opacity: 0 },
    ], { duration: under ? 300 : 210, delay, easing: 'linear' });
  };
  const founder = starScene('founder', FOUNDER, {
    lead: 600, gap: 170,
    open(S) {
      const { a, r, A, all } = S;
      world('o2-fnd-sky', A, all + 700, { dx: 12, dy: 20 });
      if (!K.lite) for (let k = 0; k < 4; k++) founderComet({ x: A.x + (((k * 3) % 4) / 3 - 0.5) * A.w * 0.9, y: A.y + ((k * 3) % 5 - 2) * A.h * 0.12, w: r.w, h: r.h }, k + 1, true, S.lead - 180 + k * ((all - S.lead + 240) / 4));
      K.linesAt(a, FOUNDER.kind, Math.hypot(a.w, a.h) * 1.9, { dur: 300, delay: 60, inward: true });
      K.htAt(a, FOUNDER.kind, Math.hypot(a.w, a.h) * 1.5, { dur: 620, delay: 120, under: true });
      [-1, 0, 1].forEach((k, i) => {
        const to = { x: r.x + k * r.W * 0.3, y: r.y + (S.up ? -r.h * 0.2 : -r.h * 0.9) }, from = { x: a.x + k * a.w * 0.22, y: a.top + a.h * 0.2 };
        const pts = K.arc(from, to, k * 30 + (a.x < to.x ? -18 : 18), 5);
        K.play(K.spr('o2-fnd-orb', 34), pts.map((p, j) => ({ transform: K.pos(p.x, p.y, `scale(${[0.4, 1, 0.9, 0.7, 0.2][j]})`), opacity: j === 0 || j === 4 ? 0 : 1 })), { duration: 420, delay: 140 + i * 55, easing: 'cubic-bezier(.3,0,.3,1)' });
      });
      // герб-сердце за рядом соперниц: раскручивается, медленно идёт и расходится
      const D = r.W * 1.18, T2 = all + 380, f = (ms) => ms / T2, R = (deg, s) => K.pos(r.x, r.y, `rotate(${deg}deg) scale(${s})`);
      K.play(K.sprUnder('o2-fnd-crest', D), [
        { transform: R(-60, 0.45), opacity: 0, easing: 'cubic-bezier(.16,1,.3,1)' },
        { transform: R(0, 1), opacity: 1, offset: f(520), easing: 'linear' },
        { transform: R(18, 1.02), opacity: 1, offset: f(all + 60), easing: 'ease-in' },
        { transform: R(30, 1.3), opacity: 0 },
      ], { duration: T2, delay: 160, easing: 'linear' });
    },
    hit(S, d, n) {
      founderComet(d, n, false, 0);
      pop('o2-fnd-star', d, d.h * 1.25, d.h * 1.25, { delay: 170, s: [0.25, 1.1, 0.96, 1.5], rot: [0, 8, 12, 22], inMs: 60, hold: 90, out: 200 });
      return 170;
    },
    close(S) {
      const { r, A } = S, N = r.W * 1.5;
      const item = (name) => ({ name, x: r.x, y: r.y, w: N, h: N, extra: 'rotate(-6deg)' });
      const t = strike(A, [
        { bg: '#fff1f8', ms: 50, items: [item('o2-fnd-star-k')], cards: r.bs, cardCol: '#2a0822' },
        { bg: '#2a0822', ms: 50, items: [item('o2-fnd-star-w')], cards: r.bs, cardCol: '#fff1f8' },
      ]) || 0;
      K.later(t, () => {
        if (!K.layer) return;
        flashA(A, '#ffe3f2', 0.5, 200);
        K.shake(10, 420);
        pop('o2-fnd-star', r, N * 0.92, N * 0.92, { s: [0.7, 1.08, 1, 1.35], rot: [-6, -2, 2, 12], inMs: 60, hold: 110, out: 260, under: true });
        K.shockAt({ x: r.x, y: r.y }, FOUNDER.kind, { from: 0.3, to: 1.3, size: r.W * 1.2, dur: 600, flat: 0.44 });
        r.bs.slice(1).forEach((b, i) => {
          const p = r.bs[i], L = b.x - p.x, mid = K.pos((p.x + b.x) / 2, p.y - p.h * 0.18 + (i % 2 ? 10 : -4), `rotate(${i % 2 ? 4 : -4}deg)`);
          K.play(K.spr('o2-fnd-link', 0, { w: L, h: Math.max(16, L * 0.11) }), [{ transform: `${mid} scale(.2, 1)`, opacity: 0 }, { transform: `${mid} scale(1, 1)`, opacity: 1, offset: 0.3 }, { transform: `${mid} scale(1, 1)`, opacity: 1, offset: 0.7 }, { transform: `${mid} scale(1.04, 1)`, opacity: 0 }], { duration: 560, delay: 60 + i * 50, easing: 'ease-out' });
        });
        if (!K.lite) [0, 1].forEach((k) => K.play(K.spr('o2-fnd-dust', 0, { w: r.W * 1.1, h: r.W * 0.82 }), [
          { transform: K.pos(r.x + (k ? 14 : -10), r.y - r.h * 0.5, `scale(${k ? -1 : 1}, 1)`), opacity: 0 },
          { transform: K.pos(r.x + (k ? 10 : -6), r.y - r.h * 0.3, `scale(${k ? -1 : 1}, 1)`), opacity: 1, offset: 0.25 },
          { transform: K.pos(r.x, r.y + r.h * 0.25, `scale(${k ? -1 : 1}, 1)`), opacity: 0 },
        ], { duration: 760 + k * 140, delay: 80 + k * 90, easing: 'linear' }));
      });
    },
  });

  // ================================================================= Верс «Геншин Импакт» (30.11.2026, хозяин игры: «давай теперь
  // способки мификам тоже нарисуем и анимируем»). Картинки — Nano Banana Pro, как у версии 3 (tools/prompts/mythic-moves-v3.md,
  // раздел «Геншин Импакт»); прежних рисунков кодом у них не было — раскладку элементов задал E:/uwu-trial/scenes/own3/genshin_batch.py.

  // ================================================================= Райдэн — «Мусо Синсэцу»
  // Знак с томоэ раскрывается за её картой, из груди выходит клинок; волны клинка летят в каждую соперницу; в финале — один
  // огромный росчерк через весь ряд, и сыплется сакура.
  const RAIDEN = { kind: 'o2-gi1', dark: '#0d0620', a: '#b78cff', b: '#ffc2e2', veil: 'rgba(10, 4, 26, .84)', soft: '#e3d2ff' };
  const raidenArt = () => {
    const V = '#b78cff', PK = '#ffb3d6', PK_L = '#ffe0ef';
    // лепестки сакуры и искры разряда — сыплются над ареной
    const sakura = T.make(320, 240, (g) => {
      const rnd = T.rng(31);
      for (let k = 0; k < 18; k++) petalAt(g, 14 + rnd() * 292, 14 + rnd() * 212, 14 + rnd() * 10, rnd() * TAU, PK, PK_L, 2.4);
      for (let k = 0; k < 10; k++) spark(g, rnd() * 320, rnd() * 240, 6 + rnd() * 8, k % 2 ? '#fff' : V);
    });
    const out = { 'o2-gi1-sakura': sakura };
    for (const n of ['bg', 'sword', 'eye', 'wave', 'big', 'big-w', 'big-k', 'burst', 'bloom']) out[`o2-gi1-${n}`] = PIC('genshin-1', `o2-gi1-${n}`);
    return { ...out, ...hitKit(RAIDEN.kind, V, ['spark', 'shard', 'dot'], 3011) };
  };
  const raiden = starScene('genshin-1', RAIDEN, {
    lead: 700, gaps: [170, 150, 130, 120], tail: 660,
    open(S) {
      const { a, r, A, all } = S, dirx = r.x >= a.x ? 1 : -1, sgn = S.up ? -1 : 1;
      world('o2-gi1-bg', A, all + 800, { dx: 0, dy: 18 });
      fall('o2-gi1-sakura', A, all + 780, { drift: 46 });
      // из груди выходит клинок: поднимается над картой (остриём к соперницам) и висит до финала
      const sh = Math.min(a.h * 1.6, A.h * 0.52), sw = sh * (192 / 768), rot = S.up ? 0 : 180;
      const sy = Math.min(A.bottom - sh * 0.5, Math.max(A.top + sh * 0.5, a.y + sgn * (a.h * 0.42 + sh * 0.28)));
      S.tip = { x: a.x, y: sy + sgn * sh * 0.42 };
      // на её карте открывается знак — глаз с томоэ в кольце молний (поверх: под картами его не видно), из него выходит клинок
      pop('o2-gi1-eye', a, a.w * 1.55, a.w * 1.55, { delay: 30, s: [0.3, 1.1, 1, 1.3], rot: [-40, -4, 0, 8], inMs: 130, settle: 60, hold: 300, out: 220, life: { r: 3, s: 0.035, half: 120 } });
      K.htAt(a, RAIDEN.kind, Math.hypot(a.w, a.h) * 1.4, { dur: 520, delay: 80, under: true });
      const T2 = all + 330, g2 = (ms) => ms / T2, swd = (y, deg, s) => K.pos(a.x, y, `rotate(${rot + deg}deg) scale(${s})`);
      K.play(K.spr('o2-gi1-sword', 0, { w: sw, h: sh }), [
        { transform: swd(a.y, 0, 0.2), opacity: 0, easing: 'ease-out' },
        { transform: swd(a.y + sgn * a.h * 0.08, 0, 0.55), opacity: 1, offset: g2(140), easing: 'cubic-bezier(.2,.9,.3,1.15)' },
        { transform: swd(sy, 0, 1), opacity: 1, offset: g2(360) },
        ...osc(360, all + 40, 160, g2, (j) => swd(sy + (j % 2 ? 3 : -3), j % 2 ? 1.5 : -1.5, 1)),
        { transform: swd(sy, 0, 1), opacity: 1, offset: g2(all + 40), easing: 'cubic-bezier(.6,0,.9,.5)' },   // замах
        { transform: swd(sy - sgn * 8, dirx * sgn * 80, 1.08), opacity: 1, offset: g2(all + 170), easing: 'ease-out' },
        { transform: swd(sy - sgn * 10, dirx * sgn * 96, 1.1), opacity: 0 },
      ], { duration: T2, delay: 60, easing: 'linear' });
      // клинок вышел: вспышка на её карте
      ghost(a, '#f3e8ff', [{ transform: P(a), opacity: 0 }, { transform: P(a, 'scale(1.04)'), opacity: 0.85, offset: 0.3 }, { transform: P(a), opacity: 0 }], { duration: 300, delay: 120, easing: 'ease-out' });
      K.linesAt(a, RAIDEN.kind, Math.hypot(a.w, a.h) * 1.8, { dur: 320, delay: 60, inward: true });
      glints({ x: a.x, y: sy, w: sw * 2, h: sh }, 420, all, { every: 220, size: 20 });
    },
    hit(S, d, n) {
      // волна клинка летит от острия в соперницу; на ней — разряд
      const from = S.tip || { x: S.a.x, y: S.a.y }, deg = (Math.atan2(d.y - from.y, d.x - from.x) * 180) / Math.PI, ww = d.w * 0.6, wh = ww * (720 / 300), fly = 110;
      K.play(K.spr('o2-gi1-wave', 0, { w: ww, h: wh }), [
        { transform: K.pos(from.x, from.y, `rotate(${deg}deg) scale(.5)`), opacity: 0 },
        { transform: K.pos(from.x + (d.x - from.x) * 0.2, from.y + (d.y - from.y) * 0.2, `rotate(${deg}deg) scale(.9)`), opacity: 1, offset: 0.2 },
        { transform: K.pos(d.x, d.y, `rotate(${deg}deg) scale(1.1)`), opacity: 1, offset: 0.86 },
        { transform: K.pos(d.x + (d.x - from.x) * 0.06, d.y + (d.y - from.y) * 0.06, `rotate(${deg}deg) scale(1.25)`), opacity: 0 },
      ], { duration: fly + 40, easing: 'cubic-bezier(.4,0,.9,.6)' });
      pop('o2-gi1-burst', d, d.w * 1.75, d.w * 1.75, { delay: fly - 10, s: [0.4, 1.1, 1, 1.3], rot: [n * 30, n * 30 + 12, n * 30 + 16, n * 30 + 24], inMs: 60, settle: 30, hold: 70, out: 190, under: true });
      ghost(d, '#fff', [{ transform: P(d), opacity: 0 }, { transform: P(d), opacity: 0.85, offset: 0.3 }, { transform: P(d), opacity: 0 }], { duration: 170, delay: fly - 10, easing: 'linear' });
      return fly;
    },
    close(S) {
      const { a, r, A } = S, dirx = r.x >= a.x ? 1 : -1, bw = r.W * 1.5, bh = bw * (200 / 800), rot = -12 * dirx;
      const item = (name) => ({ name, x: r.x, y: r.y, w: bw * 1.04, h: bh * 1.04, extra: `rotate(${rot}deg)${dirx < 0 ? ' scale(-1, 1)' : ''}` });
      // один огромный росчерк через весь ряд
      drawOn('o2-gi1-big', { x: r.x, y: r.y }, bw, bh, { dir: dirx > 0 ? 'r' : 'l', flip: dirx < 0, rot, dur: 90, hold: 200, out: 240, ease: 'cubic-bezier(.3,0,.2,1)' });
      const t = strike(A, [
        { bg: '#0d0620', ms: 50, cards: r.bs, cardCol: '#3b2470', tops: [item('o2-gi1-big-w')] }, // разрез — поверх карт
        { bg: '#c9a6ff', ms: 50, cards: r.bs, cardCol: '#efe4ff', tops: [item('o2-gi1-big-k')] },
      ], 90) || 0;
      K.later(90 + t, () => {
        if (!K.layer) return;
        flashA(A, '#f1e8ff', 0.55, 240);
        K.shake(12, 480);
        pop('o2-gi1-burst', r, r.W * 1.3, r.W * 1.3, { s: [0.5, 1.08, 1, 1.3], rot: [0, 8, 10, 18], inMs: 60, hold: 100, out: 280, under: true });
        // сакура разлетается кольцом и сыплется
        pop('o2-gi1-bloom', r, r.W * 0.95, r.W * 0.95, { s: [0.4, 0.95, 1.08, 1.3], rot: [0, 10, 16, 30], inMs: 110, settle: 160, hold: 60, out: 360 });
        fall('o2-gi1-sakura', A, 900, { drift: 60, under: false, peak: 0.85 });
        K.shockAt({ x: r.x, y: r.y }, RAIDEN.kind, { from: 0.3, to: 1.3, size: r.W * 1.2, dur: 580, flat: 0.44 });
      });
    },
  });

  // ================================================================= Царица — «Объятия зимы»
  // Над её картой — венец из ледяных шипов; над местом упавшей проступает снежинка, от неё опускается столб холодного света,
  // из земли растёт ледяной кокон; ледяное сердце опускается в силуэт — кокон разлетается, она встаёт.
  const TSARITSA = { kind: 'o2-gi2', dark: '#050d1e', a: '#9fdcff', b: '#ffffff', veil: 'rgba(4, 10, 26, .84)', soft: '#d8f1ff' };
  const tsaritsaArt = () => {
    const ICE = '#9fdcff', ICE_L = '#e2f6ff';
    // снежинки в шесть лучей и искры
    const snow = T.make(320, 240, (g) => {
      const rnd = T.rng(57);
      g.lineCap = 'round';
      for (let k = 0; k < 22; k++) {
        const x = rnd() * 320, y = rnd() * 240, s = 4 + rnd() * 7, rot = rnd() * TAU;
        g.strokeStyle = k % 3 ? '#ffffff' : ICE; g.lineWidth = 1.6 + rnd();
        for (let j = 0; j < 3; j++) { const q = rot + (j * Math.PI) / 3; g.beginPath(); g.moveTo(x - Math.cos(q) * s, y - Math.sin(q) * s); g.lineTo(x + Math.cos(q) * s, y + Math.sin(q) * s); g.stroke(); }
      }
      for (let k = 0; k < 10; k++) spark(g, rnd() * 320, rnd() * 240, 6 + rnd() * 8, k % 2 ? '#fff' : ICE_L);
    });
    const out = { 'o2-gi2-snow': snow };
    for (const n of ['bg', 'flake', 'heart', 'heart-w', 'heart-k', 'crown', 'ice', 'beam', 'shard']) out[`o2-gi2-${n}`] = PIC('genshin-2', `o2-gi2-${n}`);
    return { ...out, ...hitKit(TSARITSA.kind, ICE, ['diamond', 'spark', 'dot'], 3111) };
  };
  const tsaritsa = reviveScene('genshin-2', TSARITSA, {
    lead: 1500,
    up(S, o, L, card) {
      const t = standUp(S, o, L, card);
      if (S) fall('o2-gi2-snow', S.A, 860, { drift: 16, under: false });
      return t;
    },
    open(S) {
      const { a, d, A, lead } = S, LAND = 1280; // LAND — сердце вошло в силуэт
      world('o2-gi2-bg', A, lead + 820, { dx: 0, dy: 14 });
      fall('o2-gi2-snow', A, lead + 800, { drift: 30 });
      // над её картой — венец из ледяных шипов (поверх карты: под ней на снежном фоне его не было видно)
      pop('o2-gi2-crown', { x: a.x, y: a.top + a.h * 0.04 }, a.w * 1.45, a.w * 1.45, { delay: 40, s: [0.3, 1.08, 1, 1.25], rot: [-30, 0, 6, 24], inMs: 130, settle: 60, hold: 420, out: 260, life: { r: 4, s: 0.03, half: 200 } });
      // за местом упавшей (оно пустое) проступает снежинка и медленно вращается; fy — откуда опускается сердце
      const F = d.w * 2.1, fy = Math.max(A.top + d.h * 0.3, d.top - d.h * 0.42), T1 = lead + 140, f1 = (ms) => (ms - 160) / T1;
      const fl = (deg, s) => K.pos(d.x, d.y, `rotate(${deg}deg) scale(${s})`);
      K.play(K.sprUnder('o2-gi2-flake', F), [
        { transform: fl(-60, 0.2), opacity: 0, easing: 'cubic-bezier(.16,1,.3,1)' },
        { transform: fl(-10, 1.04), opacity: 1, offset: f1(520), easing: 'linear' },
        { transform: fl(50, 1), opacity: 1, offset: f1(LAND), easing: 'ease-out' },
        { transform: fl(62, 1.12), opacity: 1, offset: f1(LAND + 80), easing: 'linear' },
        { transform: fl(80, 1.04), opacity: 0.9, offset: f1(lead), easing: 'ease-in' },
        { transform: fl(96, 1.3), opacity: 0 },
      ], { duration: T1, delay: 160, easing: 'linear' });
      // сверху на место упавшей опускается столб холодного света
      const bh = d.bottom + 10 - A.top, bw = d.w * 1.35;
      drawOn('o2-gi2-beam', { x: d.x, y: A.top + bh / 2 }, bw, bh, { dir: 'd', delay: 560, dur: 150, hold: lead - 610, out: 260, under: true, ease: 'cubic-bezier(.4,0,.8,.6)', life: { s: 0.03, o: 0.25, period: 300 } });
      K.later(700, () => { if (K.layer) { K.shockAt({ x: d.x, y: d.bottom }, TSARITSA.kind, { from: 0.3, to: 1.2, size: d.w * 1.8, dur: 420, flat: 0.3 }); K.haptic('medium'); } });
      // из земли растут ледяные кристаллы — кокон вокруг места
      const iw = d.w * 1.95, ih = iw * (600 / 720);
      drawOn('o2-gi2-ice', { x: d.x, y: d.bottom + d.h * 0.06 - ih / 2 }, iw, ih, { dir: 'u', delay: 720, dur: 240, hold: LAND - 900, out: 0, under: true, ease: 'cubic-bezier(.1,.8,.2,1)', life: { s: 0.012, o: 0.1, period: 1000, origin: '50% 100%' } });
      K.later(760, () => { if (K.layer) { sfx('ab', 'revive@genshin-2:ice'); K.shake(4, 200); } });
      glints({ x: d.x, y: d.bottom - ih / 2, w: iw, h: ih }, 900, LAND, { every: 150, size: 22 });
      // в коконе — силуэт
      const t0 = 820, T2 = lead + 80 - t0, g2 = (ms) => (ms - t0) / T2;
      ghost(d, '#eef9ff', [
        { transform: K.pos(d.x, d.y + d.h * 0.3, 'scale(.9, .4)'), opacity: 0, easing: 'ease-out' },
        { transform: P(d), opacity: 0.85, offset: g2(t0 + 180) },
        { transform: P(d, 'scale(1.015)'), opacity: 0.78, offset: g2(1100), easing: 'ease-in-out' },
        { transform: P(d), opacity: 0.85, offset: g2(LAND), easing: 'ease-out' },
        { transform: P(d, 'scale(1.08)'), opacity: 1, offset: g2(LAND + 50) },
        { transform: P(d), opacity: 0.95, offset: g2(LAND + 150) },
        { transform: P(d), opacity: 0.95 },
      ], { duration: T2, delay: t0, easing: 'linear' });
      // ледяное сердце опускается сверху в силуэт
      const hw = d.w * 0.9, hh = hw * (495 / 540), c0 = 880, Tc = LAND + 140 - c0, c2 = (ms) => (ms - c0) / Tc;
      const ht = (y, deg, sx, sy) => K.pos(d.x, y, `rotate(${deg}deg) scale(${sx}, ${sy})`);
      K.play(K.spr('o2-gi2-heart', 0, { w: hw, h: hh }), [
        { transform: ht(fy, 0, 0.3, 0.3), opacity: 0, easing: 'cubic-bezier(.2,.9,.3,1.2)' },
        { transform: ht(fy, -5, 1, 1), opacity: 1, offset: c2(1010), easing: 'ease-in-out' },
        { transform: ht(fy + (d.y - fy) * 0.4, 5, 1.02, 1.02), opacity: 1, offset: c2(1150), easing: 'cubic-bezier(.5,0,.9,.5)' },
        { transform: ht(d.y, 0, 1.06, 0.92), opacity: 1, offset: c2(LAND), easing: 'ease-out' },
        { transform: ht(d.y, 0, 0.6, 0.6), opacity: 0 },
      ], { duration: Tc, delay: c0, easing: 'linear' });
      // главный кадр: сердце в силуэте
      const item = (name) => ({ name, x: d.x, y: d.y, w: hw * 1.1, h: hh * 1.1 });
      strike(A, [
        { bg: '#050d1e', ms: 50, cards: [d], cardCol: '#9fdcff', tops: [item('o2-gi2-heart-w')] },
        { bg: '#bfe8ff', ms: 40, cards: [d], cardCol: '#050d1e', tops: [item('o2-gi2-heart-k')] },
      ], LAND);
      K.later(LAND + 90, () => {
        if (!K.layer) return;
        flashA(A, '#e6f6ff', 0.5, 240);
        sfx('ab', 'revive@genshin-2:ice');
        K.shake(8, 320); K.haptic('heavy');
        // кокон разлетается льдинками
        chunks('o2-gi2-shard', { x: d.x, y: d.y + d.h * 0.25 }, 6, { size: d.w * 0.3, reach: d.w * 1.25, dur: 720 });
        K.shockAt(d, TSARITSA.kind, { from: 0.4, to: 1.5, size: Math.max(d.w, d.h) * 1.5, dur: 520 });
        pop('o2-gi2-flake', d, d.w * 1.6, d.w * 1.6, { s: [0.5, 1.1, 1.15, 1.5], rot: [0, 30, 40, 70], inMs: 70, settle: 120, hold: 40, out: 280, under: true, peak: 0.85 });
      });
    },
  });

  // ================================================================= Арлекино — «Кровавая луна»
  // Её карта в чёрно-алом пламени, за рядом соперниц восходит алая луна; коса рубит через ряд — на каждой сопернице клеймо
  // долга, оно пульсирует до финала; в финале луна вспыхивает, клейма взрываются пламенем.
  const ARLE = { kind: 'o2-gi3', dark: '#0d0306', a: '#ff3046', b: '#ffe3e6', veil: 'rgba(12, 2, 5, .86)', soft: '#ffb0ba' };
  const arleArt = () => {
    const RED = '#ff3046';
    // угольки и пепел
    const embers = T.make(320, 240, (g) => {
      const rnd = T.rng(77);
      for (let k = 0; k < 26; k++) { const x = rnd() * 320, y = rnd() * 240, s = 2 + rnd() * 4; g.fillStyle = k % 3 ? RED : k % 2 ? '#ffd0d6' : '#1a0508'; g.beginPath(); g.ellipse(x, y, s * 0.7, s * 1.3, rnd() * TAU, 0, TAU); g.fill(); }
      for (let k = 0; k < 8; k++) spark(g, rnd() * 320, rnd() * 240, 6 + rnd() * 6, k % 2 ? '#fff' : RED);
    });
    const out = { 'o2-gi3-embers': embers };
    for (const n of ['bg', 'moon', 'moon-w', 'moon-k', 'sigil', 'flame', 'sweep', 'burst', 'scythe']) out[`o2-gi3-${n}`] = PIC('genshin-3', `o2-gi3-${n}`);
    return { ...out, ...hitKit(ARLE.kind, RED, ['shard', 'dot', 'diamond'], 3211) };
  };
  // то, что поднимается снизу (угольки): две копии одной картинки плывут вверх за картами — fall наоборот
  const rise = (name, A, ms, { drift = 30, peak = 0.85 } = {}) => {
    if (K.lite) return;
    for (let k = 0; k < 2; k++) {
      const w = A.w * 0.95, hh = w * 0.75, x0 = A.x + (k ? drift : -drift * 0.6), y0 = A.y + A.h * 0.3 - k * A.h * 0.2, flip = k % 2 ? 'scale(-1, 1)' : '';
      K.play(K.sprUnder(name, 0, { w, h: hh }), [
        { transform: K.pos(x0, y0, flip), opacity: 0 },
        { transform: K.pos(x0 + drift * 0.15, y0 - A.h * 0.07, flip), opacity: peak, offset: 0.14 },
        { transform: K.pos(x0 + drift * 0.85, y0 - A.h * 0.4, flip), opacity: peak, offset: 0.84 },
        { transform: K.pos(x0 + drift, y0 - A.h * 0.47, flip), opacity: 0 },
      ], { duration: ms, delay: k * 120, easing: 'linear' });
    }
  };
  const arle = riotScene('genshin-3', ARLE, {
    lead: 840, gap: 90, hold: 320, tail: 700,
    open(S) {
      const { a, r, A, end, lead } = S, dirx = r.x >= a.x ? 1 : -1;
      world('o2-gi3-bg', A, end + 780, { dx: 0, dy: 12 });
      rise('o2-gi3-embers', A, end + 760, { drift: 26 });
      // посреди арены восходит алая луна — поверх всего, на полсекунды — и отступает за карты, где медленно поворачивается до
      // финала (только за картами её почти не было видно). Серп — в левой части картинки: она сдвинута вправо на 0,16 размера
      const D = Math.min(A.w * 0.98, A.h * 0.62), mx = A.x + D * 0.16, my = A.y, T1 = end + 320, f1 = (ms) => ms / T1;
      S.moon = { x: mx, y: my, D };
      const mt = (dy, deg, s) => K.pos(mx, my + dy, `rotate(${deg}deg) scale(${s})`);
      K.play(K.spr('o2-gi3-moon', D), [
        { transform: mt(50, -20, 0.6), opacity: 0, easing: 'cubic-bezier(.2,.8,.3,1)' },
        { transform: mt(0, -8, 1), opacity: 0.95, offset: 0.5, easing: 'linear' },
        { transform: mt(-4, -4, 1.02), opacity: 0.9, offset: 0.75, easing: 'ease-in' },
        { transform: mt(-6, -2, 1.03), opacity: 0 },
      ], { duration: 600, delay: 20, easing: 'linear' });
      K.play(K.sprUnder('o2-gi3-moon', D), [
        { transform: mt(0, -8, 1), opacity: 0 },
        { transform: mt(-6, -2, 1.03), opacity: 1, offset: f1(640), easing: 'linear' },
        { transform: mt(-6, 8, 1.03), opacity: 1, offset: f1(end), easing: 'ease-in' },
        { transform: mt(-6, 12, 1.25), opacity: 0 },
      ], { duration: T1, easing: 'linear' });
      // её карта в чёрно-алом пламени
      [-1, 1].forEach((k) => pop('o2-gi3-flame', { x: a.x + k * a.w * 0.46, y: a.bottom - a.h * 0.38 }, a.w * 0.62, a.w * 1.03, { delay: 60 + (k > 0 ? 60 : 0), s: [0.3, 1.1, 1, 1.2], rot: [k * 8, k * 4, k * 2, 0], inMs: 120, settle: 60, hold: lead - 100, out: 240, flip: k > 0, under: true, life: { s: 0.06, r: 3, half: 130 } }));
      // коса появляется над картой, замахивается и рубит в сторону ряда
      const sh = Math.min(a.h * 1.3, A.h * 0.5), sw = sh * (343 / 800), sy = a.y + (S.up ? -1 : 1) * a.h * 0.2, T3 = lead + 120, f3 = (ms) => ms / T3;
      const sc = (deg, s) => K.pos(a.x, sy, `rotate(${deg}deg) scale(${s})`);
      K.play(K.spr('o2-gi3-scythe', 0, { w: sw, h: sh }), [
        { transform: sc(-dirx * 70, 0.4), opacity: 0, easing: 'cubic-bezier(.2,.9,.3,1.2)' },
        { transform: sc(-dirx * 36, 1), opacity: 1, offset: f3(200), easing: 'ease-in-out' },
        { transform: sc(-dirx * 54, 1.02), opacity: 1, offset: f3(lead - 260), easing: 'cubic-bezier(.6,0,.9,.4)' }, // замах
        { transform: sc(dirx * 70, 1.05), opacity: 1, offset: f3(lead - 140), easing: 'ease-out' },
        { transform: sc(dirx * 80, 1.1), opacity: 0 },
      ], { duration: T3, delay: 40, easing: 'linear' });
      // взмах проносится через весь ряд
      const ww = r.W * 1.3, wh = ww * (293 / 800);
      drawOn('o2-gi3-sweep', { x: r.x, y: r.y }, ww, wh, { dir: dirx > 0 ? 'r' : 'l', flip: dirx < 0, rot: dirx * -6, delay: lead - 170, dur: 130, hold: 60, out: 200, pass: true, ease: 'cubic-bezier(.3,0,.2,1)' });
      K.later(lead - 100, () => { if (K.layer) K.shake(5, 180); });
      // на каждой сопернице — клеймо долга: вспыхивает после взмаха, пульсирует и держит до финала; по низу карты — пламя
      r.bs.forEach((b, i) => {
        const t0 = lead - 90 + i * 40, T2 = end - t0 + 120, f2 = (ms) => ms / T2, s0 = b.w * 0.92;
        K.play(K.spr('o2-gi3-sigil', 0, { w: s0, h: s0 }), [
          { transform: P(b, 'rotate(-20deg) scale(1.6)'), opacity: 0, easing: 'cubic-bezier(.2,.9,.3,1.2)' },
          { transform: P(b, 'rotate(0deg) scale(1)'), opacity: 1, offset: f2(100) },
          ...osc(100, T2 - 200, 170, f2, (j) => P(b, j % 2 ? 'rotate(0deg) scale(1)' : 'rotate(3deg) scale(.94)')),
          { transform: P(b, 'rotate(0deg) scale(1)'), opacity: 1, offset: f2(T2 - 200), easing: 'ease-in' },
          { transform: P(b, 'rotate(0deg) scale(.8)'), opacity: 1, offset: f2(T2 - 120) },
          { transform: P(b, 'rotate(0deg) scale(1.3)'), opacity: 0 },
        ], { duration: T2, delay: t0, easing: 'linear' });
        pop('o2-gi3-flame', { x: b.x, y: b.y + b.h * 0.08 }, b.w * 1.6, b.w * 2.67, { delay: t0 + 40, s: [0.3, 1.05, 1, 1.15], inMs: 110, settle: 50, hold: Math.max(80, end - t0 - 200), out: 200, under: true, peak: 0.95, life: { s: 0.06, r: 2, half: 120 } });
      });
    },
    seize(S, d, o) {
      // клеймо врезается: карта вспыхивает алым, её дёргает
      const dy = S.a && S.a.y > d.y ? 6 : -6, q = o.n % 2 ? 1 : -1;
      ghost(d, '#ff3046', [{ transform: P(d), opacity: 0 }, { transform: P(d), opacity: 0.55, offset: 0.25 }, { transform: P(d), opacity: 0 }], { duration: 260, easing: 'linear' });
      K.move(o.to, [{ transform: 'none', easing: 'cubic-bezier(.2,.9,.3,1)' }, { transform: `translateY(${dy}px) rotate(${q * 3}deg)`, offset: 0.3 }, { transform: `translateY(${dy * 0.5}px) rotate(${q * 1.5}deg)`, offset: 0.8 }, { transform: 'none' }], { duration: 480, easing: 'linear' });
    },
    close(S) {
      const { r, A } = S, m = S.moon || { x: r.x, y: r.y, D: r.W }, item = (name) => ({ name, x: m.x, y: m.y, w: m.D, h: m.D });
      // главный кадр: алая луна на чёрном, карты — тёмными силуэтами; потом наоборот
      const t = strike(A, [
        { bg: '#0d0306', ms: 50, items: [item('o2-gi3-moon-w')], cards: r.bs, cardCol: '#3a0a12' },
        { bg: '#ff3046', ms: 50, items: [item('o2-gi3-moon-k')], cards: r.bs, cardCol: '#0d0306' },
      ]) || 0;
      K.later(t, () => {
        if (!K.layer) return;
        flashA(A, '#ff8a96', 0.45, 220);
        K.shake(10, 420);
        // клейма взрываются пламенем
        r.bs.forEach((b, i) => pop('o2-gi3-burst', b, b.w * 1.7, b.w * 1.7, { delay: i * 40, s: [0.4, 1.1, 1, 1.35], rot: [0, 10, 14, 22], inMs: 70, settle: 40, hold: 90, out: 260 }));
        r.bs.forEach((b) => K.debrisAt(b, ARLE.kind, Math.max(b.w, b.h) * 1.4, false, 0, true));
        K.shockAt({ x: r.x, y: r.y }, ARLE.kind, { from: 0.3, to: 1.3, size: r.W * 1.2, dur: 580, flat: 0.44 });
      });
    },
  });

  // ================================================================= Злодеи Испытаний и Бездны: свои удары (04.12.2026)
  // Тарталья, злодей верса «Геншин Импакт» (хозяин игры: «нарисуй нормальные атаки для тартальи и анимируй»). Способности с
  // приёмом Mythic у злодея нет, и его удар, навык Звезды и приём «Отлив» шли общими эффектами: воздушный поцелуй Дерзкой,
  // комета Звезды, кольца и полоса воды кодом. Теперь это сцены в манере приёмов версии 3: лук и стрела из воды, печать Гидро,
  // водоворот, корона брызг, водяной полумесяц, огромный росчерк и фон — тёмное море Бездны с созвездием нарвала (Nano Banana
  // Pro; заявки — tools/prompts/mythic-moves-v3.md, раздел «Тарталья»; раскладка — E:/uwu-trial/scenes/own3/tartaglia_batch.py).
  // Запись BOSS[карта][вид] — { time(o), run(o) }: o.att() и o.def() — карты (ищутся в момент начала: бой перерисовывается),
  // crit, adv, final, dmg, onImpact; time — через сколько мс бой идёт дальше (battle-abilities.js bossPlay). Виды: attack —
  // выстрел из лука; slash — удар по помеченной «Отливом»: два водяных клинка крест-накрест; skill и hit — навык Звезды: под
  // ним раскрывается водоворот, по цели — огромный росчерк и ударный кадр; riptide — приём: заряженная стрела, на помеченной
  // водоворот и печать; rip — брызги: водяной полумесяц от помеченной к соседке.
  const TG = { kind: 'o2-tg', dark: '#02101a', a: '#3fe6ee', b: '#ff4a5e', veil: 'rgba(2, 14, 22, .86)', soft: '#b4f6fa' };
  const tgArt = () => {
    const SEA = '#3fe6ee', SEA_L = '#c9fbff', RED = '#ff4a5e';
    // брызги: капли в туши и искры (алые — его цвет) — летят над ареной во время навыка и приёма
    const DROP = 'M0 -12C3 -6 8 -1 8 4C8 8.8 4.4 12 0 12C-4.4 12 -8 8.8 -8 4C-8 -1 -3 -6 0 -12Z';
    const spray = T.make(320, 240, (g) => {
      const rnd = T.rng(97);
      g.lineJoin = 'round';
      for (let k = 0; k < 20; k++) {
        const s = 9 + rnd() * 9, p = new Path2D(DROP);
        g.save(); g.translate(12 + rnd() * 296, 12 + rnd() * 216); g.rotate((rnd() - 0.5) * 0.9); g.scale(s / 24, s / 24);
        g.strokeStyle = INK; g.lineWidth = (2.6 * 24) / s; g.stroke(p);
        g.fillStyle = k % 4 ? SEA : SEA_L; g.fill(p);
        g.fillStyle = '#fff'; g.beginPath(); g.ellipse(-2.8, 3, 1.7, 3.2, 0.35, 0, TAU); g.fill();
        g.restore();
      }
      for (let k = 0; k < 9; k++) spark(g, rnd() * 320, rnd() * 240, 6 + rnd() * 7, k % 3 ? '#fff' : RED);
    });
    const out = { 'o2-tg-spray': spray };
    for (const n of ['bg', 'bow', 'arrow', 'mark', 'mark-w', 'mark-k', 'whirl', 'splash', 'wave', 'big', 'big-w', 'big-k']) out[`o2-tg-${n}`] = PIC('tartaglia', `o2-tg-${n}`);
    return { ...out, ...hitKit(TG.kind, SEA, ['drop', 'dot', 'spark'], 3311) };
  };
  // запись злодея: карты ищутся в момент начала; нет бьющей — только итог удара. S — его карта (c, a), цель (to, d), арена,
  // направление на цель (ux, uy, deg) и расстояние L
  const bossRun = (time, play) => ({
    time,
    run(o) {
      const c = o.att?.(), to = o.def?.();
      if (!K.layer || !live(c)) { o.onImpact?.(); return; }
      const a = K.box(c), d = live(to) ? K.box(to) : null, ang = d ? Math.atan2(d.y - a.y, d.x - a.x) : Math.PI / 2;
      play({ c, a, to: d ? to : null, d, A: arena(), ux: Math.cos(ang), uy: Math.sin(ang), deg: (ang * 180) / Math.PI, L: d ? Math.hypot(d.x - a.x, d.y - a.y) : 0 }, o);
    },
  });
  const tgOn = (to, o) => (live(to) ? to : o.def?.()); // цель сейчас: за время удара бой мог её перерисовать
  // попадание: «Ослепительно!» и удар, решивший бой, — полным попаданием (K.impact) с наклейками; остальное — облегчённым,
  // а наклейку стиля ставим сами (облегчённое её не ставит)
  const tgHit = (to, from, { dmg = '', crit = false, adv = 0, final = false, onImpact, power = 1 }) => {
    sfx('ab', 'boss@tartaglia:hit');
    if (crit || final) { K.impact(to, from, { kind: TG.kind, dmg, crit, adv, final, onImpact, power }); return; }
    hitLite(to, from, { kind: TG.kind, dmg, onImpact, power });
    if (adv && live(to)) K.label(to, adv > 0 ? $t('удачный стиль') : $t('неудачный стиль'), adv > 0 ? 'adv' : 'dis', K.HITSTOP + 40);
  };
  // корона брызг на карте: кольцо воды вокруг середины — арт карты виден
  const tgSplash = (dd, k, { hold = 70, under = false } = {}) => pop('o2-tg-splash', { x: dd.x, y: dd.y + dd.h * 0.14 }, dd.w * k, dd.w * k, { s: [0.35, 1.06, 1, 1.2], inMs: 70, settle: 50, hold, out: 230, under });
  // водоворот под картой: раскрывается, вращается (рукава закручены по часовой — крутится против) и уходит вниз
  const tgWhirl = (b, size, ms, delay = 0) => K.play(K.sprUnder('o2-tg-whirl', size), [
    { transform: P(b, 'rotate(0deg) scale(.3)'), opacity: 0, easing: 'cubic-bezier(.2,.8,.3,1)' },
    { transform: P(b, 'rotate(-110deg) scale(1)'), opacity: 1, offset: 0.3, easing: 'linear' },
    { transform: P(b, 'rotate(-290deg) scale(1.04)'), opacity: 1, offset: 0.8, easing: 'ease-in' },
    { transform: P(b, 'rotate(-360deg) scale(1.3)'), opacity: 0 },
  ], { duration: ms, delay, easing: 'linear' });
  // выстрел: лук из воды встаёт перед его картой и смотрит на цель (в картинке тетива слева, стрела летит вправо), стрела
  // ложится на тетиву, оттягивается и срывается. rel — когда выстрел, fly — полёт, k — размер, glow — стрела заряжается
  // (блики). Возвращает, когда стрела в цели
  const tgShoot = (S, { rel = 230, fly = 150, k = 1, glow = false } = {}) => {
    const { a, d, ux, uy, deg, L } = S;
    const bh = Math.min(a.h * 1.05 * k, Math.max(L * 0.75, a.h * 0.7)), bw = bh * (330 / 780);
    const bx = a.x + ux * a.h * 0.3, by = a.y + uy * a.h * 0.3;
    pop('o2-tg-bow', { x: bx, y: by }, bw, bh, { s: [0.5, 1.08, 1, 1.12], rot: [deg - 16, deg + 3, deg, deg], inMs: 110, settle: 60, hold: Math.max(60, rel - 110), out: 220 });
    K.flareAt({ x: bx, y: by }, 46 * k, 240, 30);
    // стрела: хвост на тетиве; на натяжении отходит назад, срывается и входит в цель остриём
    const aw = Math.min(a.w * 1.45 * k, L * 0.75), ah = aw / 4, sp = { x: bx - ux * bw * 0.32, y: by - uy * bw * 0.32 };
    const on = (off) => ({ x: sp.x + ux * (aw * 0.5 - off), y: sp.y + uy * (aw * 0.5 - off) });
    const n0 = on(0), n1 = on(bw * 0.55), end = { x: d.x + ux * (d.h * 0.06 - aw * 0.5), y: d.y + uy * (d.h * 0.06 - aw * 0.5) };
    const t0 = 40, all = rel + fly + 90 - t0, f = (ms) => (ms - t0) / all, tf = (p, sx, sy = sx) => K.pos(p.x, p.y, `rotate(${deg.toFixed(1)}deg) scale(${sx}, ${sy})`);
    K.play(K.spr('o2-tg-arrow', 0, { w: aw, h: ah }), [
      { transform: tf(n0, 0.6), opacity: 0, easing: 'ease-out' },
      { transform: tf(n0, 1), opacity: 1, offset: f(t0 + 90), easing: 'cubic-bezier(.3,0,.2,1)' },
      { transform: tf(n1, 1.02, 0.92), opacity: 1, offset: f(rel), easing: 'cubic-bezier(.55,0,.9,.55)' },
      { transform: tf(end, 1.06, 1), opacity: 1, offset: f(rel + fly), easing: 'ease-out' },
      { transform: tf({ x: end.x + ux * 10, y: end.y + uy * 10 }, 1.12, 1), opacity: 0 },
    ], { duration: all, delay: t0, easing: 'linear' });
    // шлейф: две бледные копии отстают на полёте
    if (!K.lite) for (const [lag, op] of [[30, 0.45], [60, 0.22]]) K.play(K.spr('o2-tg-arrow', 0, { w: aw, h: ah }), [
      { transform: tf(n1, 1.02, 0.92), opacity: 0, easing: 'cubic-bezier(.55,0,.9,.55)' },
      { transform: tf(end, 1.06, 1), opacity: op, offset: 0.8, easing: 'ease-out' },
      { transform: tf(end, 1.06, 1), opacity: 0 },
    ], { duration: fly + 40, delay: rel + lag, easing: 'linear' });
    if (glow) glints({ x: (n0.x + n1.x) / 2, y: (n0.y + n1.y) / 2, w: aw * 0.9, h: aw * 0.5 }, t0 + 100, rel, { every: 90, size: 20 });
    K.flareAt(sp, 40 * k, 200, rel); // тетива отпущена
    return rel + fly;
  };
  // обычный удар: выстрел из лука; на цели — корона брызг
  const tgAttack = bossRun((o) => 380 + (o.final ? 900 : o.crit ? 520 : 400), (S, o) => {
    if (!S.d) { o.onImpact?.(); return; }
    const { c, a, to, ux, uy } = S;
    sfx('ab', 'boss@tartaglia:shot');
    // поза: отклонился назад — натянул тетиву, на выстреле подался вперёд
    K.move(c, [
      { transform: 'none', easing: 'ease-out' },
      { transform: `translate(${(-ux * 7).toFixed(1)}px, ${(-uy * 7).toFixed(1)}px) scale(1.03, .97)`, offset: 0.36, easing: 'cubic-bezier(.1,.9,.2,1)' },
      { transform: `translate(${(ux * 12).toFixed(1)}px, ${(uy * 12).toFixed(1)}px) scale(.98, 1.03)`, offset: 0.5, easing: 'ease-out' },
      { transform: 'none' },
    ], { duration: 640, easing: 'linear' });
    const hit = tgShoot(S, { rel: 230, fly: 150 });
    K.later(hit, () => {
      if (!K.layer) return;
      const tt = tgOn(to, o);
      tgSplash(live(tt) ? K.box(tt) : S.d, 1.6);
      tgHit(tt, { x: a.x, y: a.y }, o);
    });
  });
  // удар по помеченной «Отливом»: рывок к ней и два водяных клинка крест-накрест, на ней вспыхивает печать
  const tgSlash = bossRun((o) => 330 + (o.final ? 900 : o.crit ? 520 : 420), (S, o) => {
    if (!S.d) { o.onImpact?.(); return; }
    const { c, a, to, d, ux, uy } = S;
    sfx('ab', 'boss@tartaglia:slash');
    K.move(c, [
      { transform: 'none', easing: 'cubic-bezier(.3,0,.5,1)' },
      { transform: `translate(${(-ux * 8).toFixed(1)}px, ${(-uy * 8).toFixed(1)}px) scale(1.04, .96)`, offset: 0.18, easing: 'cubic-bezier(.1,.9,.2,1)' },
      { transform: `translate(${(ux * 30).toFixed(1)}px, ${(uy * 30).toFixed(1)}px) scale(.97, 1.05)`, offset: 0.36, easing: 'ease-out' },
      { transform: `translate(${(ux * 24).toFixed(1)}px, ${(uy * 24).toFixed(1)}px)`, offset: 0.6, easing: 'cubic-bezier(.4,0,.3,1)' },
      { transform: 'none' },
    ], { duration: 720, easing: 'linear' });
    const bw = d.w * 1.9, bh = bw / 4;
    drawOn('o2-tg-big', d, bw, bh, { dir: 'r', rot: 34, delay: 140, dur: 80, hold: 120, out: 170, pass: true, ease: 'cubic-bezier(.3,0,.2,1)' });
    drawOn('o2-tg-big', d, bw, bh, { dir: 'l', flip: true, rot: -34, delay: 240, dur: 80, hold: 90, out: 170, pass: true, ease: 'cubic-bezier(.3,0,.2,1)' });
    K.later(330, () => {
      if (!K.layer) return;
      const tt = tgOn(to, o), dd = live(tt) ? K.box(tt) : d;
      pop('o2-tg-mark', dd, dd.w * 1.25, dd.w * 1.25, { s: [1.5, 0.92, 1, 1.25], rot: [-30, -4, 0, 10], inMs: 70, settle: 60, hold: 100, out: 200, peak: 0.92 });
      tgSplash(dd, 1.7, { hold: 60, under: true });
      K.shake(4, 160);
      tgHit(tt, { x: a.x, y: a.y }, { ...o, power: 1.2 });
    });
  });
  // навык Звезды, замах: арена темнеет, встаёт море Бездны, под его картой раскрывается водоворот; удар — tgBig
  const SK = 620, SK_ALL = SK + 1150; // замах · весь навык: мир держится до конца удара
  const tgSkill = bossRun(() => SK, (S) => {
    const { c, a, A } = S;
    sfx('ab', 'boss@tartaglia:skill');
    shade(TG.dark, 0.86, SK_ALL);
    world('o2-tg-bg', A, SK_ALL, { dx: 0, dy: 16 });
    fall('o2-tg-spray', A, SK_ALL - 60, { drift: 34 });
    charge(c, SK + 200);
    tgWhirl(a, Math.hypot(a.w, a.h) * 1.25, SK + 380);
    K.htAt(a, TG.kind, Math.hypot(a.w, a.h) * 1.3, { dur: 520, delay: 60, under: true });
    K.linesAt(a, TG.kind, Math.hypot(a.w, a.h) * 1.8, { dur: 340, delay: 140, inward: true });
    glints({ x: a.x, y: a.y, w: a.w * 1.5, h: a.h * 1.1 }, 160, SK, { every: 170, size: 20 });
  });
  // навык Звезды, удар: под целью водоворот, через неё — огромный росчерк воды и ударный кадр, корона брызг, капли сыплются
  const tgBig = bossRun((o) => 260 + (o.final ? 900 : o.crit ? 640 : 560), (S, o) => {
    if (!S.d) { o.onImpact?.(); return; }
    const { a, to, d, A } = S, dirx = d.x >= a.x ? 1 : -1;
    sfx('ab', 'boss@tartaglia:big');
    tgWhirl(d, Math.hypot(d.w, d.h) * 1.3, 900);
    // росчерк нарисован слева направо — в другую сторону зеркалом
    const bw = Math.min(A.w * 0.98, d.w * 3.6), bh = bw / 4, rot = -12 * dirx;
    // росчерк идёт через цель, но целиком в арене: у карты с краю он уходил наполовину за экран
    const half = bw * 0.515 + 4, at = { x: Math.min(Math.max(d.x, A.left + half), A.left + A.w - half), y: d.y };
    drawOn('o2-tg-big', at, bw, bh, { dir: dirx > 0 ? 'r' : 'l', flip: dirx < 0, rot, delay: 60, dur: 100, hold: 180, out: 220, ease: 'cubic-bezier(.3,0,.2,1)' });
    const item = (name) => ({ name, x: at.x, y: at.y, w: bw * 1.04, h: bh * 1.04, extra: `rotate(${rot}deg)${dirx < 0 ? ' scale(-1, 1)' : ''}` });
    const t = strike(A, [
      { bg: '#02101a', ms: 50, cards: [d], cardCol: '#0d4450', tops: [item('o2-tg-big-w')] }, // росчерк — поверх карты
      { bg: '#3fe6ee', ms: 50, cards: [d], cardCol: '#e4fdff', tops: [item('o2-tg-big-k')] }, // тёмный росчерк — на светлой карте
    ], 160) || 0;
    K.later(160 + t, () => {
      if (!K.layer) return;
      const tt = tgOn(to, o), dd = live(tt) ? K.box(tt) : d;
      flashA(A, '#d6fbff', 0.5, 230);
      K.shake(9, 380);
      tgSplash(dd, 1.95, { hold: 90 });
      fall('o2-tg-spray', A, 820, { drift: 50, under: false, peak: 0.85 });
      K.shockAt({ x: dd.x, y: dd.y }, TG.kind, { from: 0.3, to: 1.3, size: dd.w * 2.2, dur: 560, flat: 0.44 });
      tgHit(tt, { x: a.x, y: a.y }, { ...o, power: 1.5 });
    });
  });
  // приём «Отлив»: море Бездны, к помеченной летит заряженная стрела; под ней водоворот, на ней — печать Гидро: вспыхивает
  // крупно и садится на карту (метка встаёт в этот миг — onImpact)
  const RT = 1450;
  const tgRiptide = bossRun(() => RT, (S, o) => {
    const { c, to, d, A } = S;
    sfx('ab', 'boss@tartaglia:riptide');
    shade(TG.dark, 0.88, RT + 380);
    world('o2-tg-bg', A, RT + 320, { dx: 0, dy: 14 });
    fall('o2-tg-spray', A, RT + 260, { drift: 30 });
    charge(c, 600);
    if (!d) { K.later(500, () => o.onImpact?.()); return; }
    const hit = tgShoot(S, { rel: 560, fly: 140, k: 1.15, glow: true });
    K.later(hit, () => {
      if (!K.layer) return;
      o.onImpact?.();
      const tt = tgOn(to, o), dd = live(tt) ? K.box(tt) : d, D = Math.hypot(dd.w, dd.h);
      tgWhirl(dd, D * 1.3, RT - hit + 220);
      pop('o2-tg-mark', dd, dd.w * 1.3, dd.w * 1.3, { s: [2.2, 0.9, 1, 0.6], rot: [-60, -6, 0, 20], inMs: 110, settle: 90, hold: 300, out: 240, life: { s: 0.04, r: 3, half: 120 } });
      const item = (name) => ({ name, x: dd.x, y: dd.y, w: dd.w * 1.5, h: dd.w * 1.5 });
      const t = strike(A, [
        { bg: '#02101a', ms: 50, cards: [dd], cardCol: '#0d4450', tops: [item('o2-tg-mark-w')] },
        { bg: '#3fe6ee', ms: 40, cards: [dd], cardCol: '#e4fdff', tops: [item('o2-tg-mark-k')] }, // тёмная печать — на светлой карте
      ]) || 0;
      K.later(t, () => {
        if (!K.layer) return;
        flashA(A, '#d6fbff', 0.45, 220);
        K.shake(6, 260); K.haptic('medium');
        tgSplash(dd, 1.8, { hold: 80, under: true });
        K.shockAt(dd, TG.kind, { from: 0.4, to: 1.4, size: D, dur: 520 });
        const t2 = tgOn(to, o);
        if (live(t2)) {
          K.move(t2, [{ transform: 'none' }, { transform: 'translateY(3px) scale(.97)', offset: 0.3 }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
          K.number(t2, $t('отлив'), 'info');
        }
      });
    });
  });
  // брызги «Отлива»: от помеченной к соседке летит водяной полумесяц выпуклой стороной вперёд, у соседки — корона брызг
  const tgRip = bossRun((o) => 150 + (o.final ? 900 : 60), (S, o) => {
    if (!S.d) { o.onImpact?.(); return; }
    const { a, to, d, deg } = S, fly = 150, ww = d.w * 0.55, wh = ww * (720 / 300);
    sfx('ab', 'boss@tartaglia:rip');
    K.shockAt(a, TG.kind, { from: 0.3, to: 1.1, size: Math.max(a.w, a.h), dur: 380 });
    const wv = (k, s) => K.pos(a.x + (d.x - a.x) * k, a.y + (d.y - a.y) * k, `rotate(${deg.toFixed(1)}deg) scale(${s})`);
    K.play(K.spr('o2-tg-wave', 0, { w: ww, h: wh }), [
      { transform: wv(0, 0.4), opacity: 0 },
      { transform: wv(0.25, 0.9), opacity: 1, offset: 0.25 },
      { transform: wv(1, 1.1), opacity: 1, offset: 0.82 },
      { transform: wv(1.06, 1.25), opacity: 0 },
    ], { duration: fly + 40, easing: 'cubic-bezier(.4,0,.9,.6)' });
    K.later(fly, () => {
      if (!K.layer) return;
      const tt = tgOn(to, o);
      tgSplash(live(tt) ? K.box(tt) : d, 1.3, { hold: 50 });
      tgHit(tt, { x: a.x, y: a.y }, { ...o, power: 0.8 });
    });
  });
  // остальные девять злодеев — battle-bosses.js (04.12.2026, хозяин игры: «давай всем боссам также дорисуем недостающие
  // атаки»): он получает кирпичи этого модуля и отдаёт свои BOSS, LOOK и ART
  const VILL = createBosses({ hitLite, live, rowBox, P, shade, world, drawOn, glints, waveOn, strike, flashA, pop, charge, fall, rise, bossRun, hitKit, PIC, spark, petalAt, featherAt, INK, TAU, tools: () => T });
  // голос злодея в начале сцены (sound.js bossVoice; «сделай еще войсы для атак у боссов»): удар, навык, приём
  tgAttack.voice = 'atk'; tgSlash.voice = 'atk'; tgSkill.voice = 'skill'; tgRiptide.voice = 'move';
  // злодеи: свои удары, навык и приём (battle-abilities.js bossPlay; вставка — LOOK, картинки — ART)
  const BOSS = { tartaglia: { attack: tgAttack, slash: tgSlash, skill: tgSkill, hit: tgBig, riptide: tgRiptide, rip: tgRip }, ...VILL.BOSS };

  // ---------------------------------------------------------------- таблицы
  const OWN = {
    'ft-4': { starfall: lucy },
    'bleach-5': { riot: rukia },
    'jjk-4': { revive: shoko },
    'ft-1': { dome: erza },
    'onepiece-1': { starfall: hancock },
    'onepiece-3': { starfall: nami },
    'bleach-1': { starfall: yoru },
    'kny-1': { starfall: mitsu },
    'aot-1': { starfall: mikasa },
    'csm-5': { starfall: reze },
    'opm-1': { starfall: tatsu },
    'onepiece-2': { riot: robin },
    'jjk-2': { riot: mei },
    'kny-2': { riot: shinobu },
    'csm-1': { riot: makima },
    'opm-2': { riot: fubuki },
    'naruto-2': { revive: hinata },
    'aot-3': { revive: historia },
    'naruto-5': { dome: sakura },
    'genshin-1': { starfall: raiden },
    'genshin-2': { revive: tsaritsa },
    'genshin-3': { riot: arle },
    founder: { starfall: founder },
  };
  // вставка в цветах героини: два цвета энергии, тёмный цвет экрана, название приёма на табличке
  const LOOK = {
    'ft-4': { starfall: { ...LUCY, title: () => $t('Урано Метрия') } },
    'bleach-5': { riot: { ...RUKIA, title: () => $t('Белая луна') } },
    'jjk-4': { revive: { ...SHOKO, title: () => $t('Обратная техника') } },
    'ft-1': { dome: { ...ERZA, title: () => $t('Адамантовый доспех') } },
    'onepiece-1': { starfall: { ...HANCOCK, title: () => $t('Мэро Мэро Меллоу') } },
    'onepiece-3': { starfall: { ...NAMI, title: () => $t('Удар грома') } },
    'bleach-1': { starfall: { ...YORU, title: () => $t('Шунко') } },
    'kny-1': { starfall: { ...MITSU, title: () => $t('Трепет первой любви') } },
    'aot-1': { starfall: { ...MIKASA, title: () => $t('Привод и клинки') } },
    'csm-5': { starfall: { ...REZE, title: () => $t('Бомба') } },
    'opm-1': { starfall: { ...TATSU, title: () => $t('Психокинез') } },
    'onepiece-2': { riot: { ...ROBIN, title: () => $t('Клатч') } },
    'jjk-2': { riot: { ...MEI, title: () => $t('Птичий удар') } },
    'kny-2': { riot: { ...SHINOBU, title: () => $t('Танец бабочки') } },
    'csm-1': { riot: { ...MAKIMA, title: () => $t('Контроль') } },
    'opm-2': { riot: { ...FUBUKI, title: () => $t('Адская буря') } },
    'naruto-2': { revive: { ...HINATA, title: () => $t('Шестьдесят четыре ладони') } },
    'aot-3': { revive: { ...HISTORIA, title: () => $t('Воля королевы') } },
    'naruto-5': { dome: { ...SAKURA, title: () => $t('Печать Бьякуго') } },
    'genshin-1': { starfall: { ...RAIDEN, title: () => $t('Мусо Синсэцу') } },
    'genshin-2': { revive: { ...TSARITSA, title: () => $t('Объятия зимы') } },
    'genshin-3': { riot: { ...ARLE, title: () => $t('Кровавая луна') } },
    founder: { starfall: { ...FOUNDER, title: () => $t('Первая звезда') } },
    // злодеи: вставка навыка и приёма в их цветах; своего названия нет — на табличке имя и навык (приём), как было
    tartaglia: { skill: { ...TG, title: () => '' }, riptide: { ...TG, title: () => '' } },
    ...VILL.LOOK,
  };
  const ART = { 'ft-4': lucyArt, 'bleach-5': rukiaArt, 'jjk-4': shokoArt, 'ft-1': erzaArt, 'onepiece-1': hancockArt, 'onepiece-3': namiArt, 'bleach-1': yoruArt, 'kny-1': mitsuArt, 'aot-1': mikasaArt, 'csm-5': rezeArt, 'opm-1': tatsuArt, 'onepiece-2': robinArt, 'jjk-2': meiArt, 'kny-2': shinobuArt, 'csm-1': makimaArt, 'opm-2': fubukiArt, 'naruto-2': hinataArt, 'aot-3': historiaArt, 'naruto-5': sakuraArt, 'genshin-1': raidenArt, 'genshin-2': tsaritsaArt, 'genshin-3': arleArt, founder: founderArt, tartaglia: tgArt, ...VILL.ART };
  const look = (card, id) => { const L = LOOK[card]?.[id]; return L ? { a: L.a, b: L.b, veil: L.veil, soft: L.soft, title: L.title() } : null; };
  // героини вышли в бой: их картинки — в очередь рисования (заранее, не в ходу боя)
  const warmed = new Set();
  function warm(cards) {
    for (const card of cards || []) {
      if (!ART[card] || warmed.has(card)) continue;
      K.define({}); // набор боя должен быть спланирован: он отдаёт инструменты рисования
      if (!T) return;
      warmed.add(card);
      K.define(ART[card]());
      for (const id of Object.keys(LOOK[card] || {})) cutWarm(LOOK[card][id]);
    }
  }
  // описания картинок героини — стенду: лист картинок (рисует их сам)
  const defs = (card) => { K.define({}); return T && ART[card] ? ART[card]() : {}; };
  return { OWN, look, warm, defs, BOSS };
}
