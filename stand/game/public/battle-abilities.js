// Анимации способностей карт — вторая и третья ячейки (docs/sposobnosti-animacii.md: образ, раскадровка по фазам,
// след на карте и звук у каждой из сорока). Собраны из кирпичей battle-fx.js (kit): одна заранее нарисованная картинка —
// один элемент, двигаются только transform и opacity, вечных анимаций нет.
//
// Входы (их зовёт app.js из playEvents):
//   abCast(id, getEl, o, delay) — на событии ability: заявка и жест; возвращает, через сколько мс идти дальше
//                                 (к ударам abhit, лечению, щитам, сну — у них свои события);
//   abHit(id, fromEl, toEl, o)  — на событии abhit: полёт и удар в манере этой способности (таблица HIT);
//   abEvent(id, type, o)        — событие-следствие способности (heal, shield, stun, sleep, lifeswap, revive, swap,
//                                 guardbreak, selfhit) в её манере (таблица EV); null — играть обычный эффект;
//   след срабатывает: abTick (яд, регенерация), abReact (шипы), abReturn (похищенная вернулась), abWake, abMiss
//   (ослеплённая промахнулась), abOvation, abReflect и abReflectBack, abGuard, abMeteor (падение), abFlash, abEcho
//   («На бис»), abDomeEnd.
// has(id) — у способности своя анимация (иначе app.js играет общую: подготовка навыка роли).
// TRACE и TRACE_IN — следы на картах: неподвижные рисунки, пока состояние действует (app.js traceHtml). TRACE_IN лежит
// ВНУТРИ карты, под звёздами и именем (яд, росток, вуаль сна, блик — имя тянки остаётся читаемым), TRACE — поверх.
// DRAWS — какие следы анимация ставит на место сама: их app.js не проявляет заново.
//
// Раскадровка в мс — по настоящему времени: у play/move общая кривая по умолчанию — резкое замедление (OUT), она
// сжимает первые кадры втрое. Где важны паузы и такты, кривая всей анимации — 'linear', а разгон — у отдельных кадров.
// Спрайт с задержкой начинается с прозрачного кадра: до старта анимация держит первый кадр на экране.

import { sfx, bossVoice, bossVoicesLoad } from '/sound.js';
import { $t } from '/i18n.js';
import { kit as K, addSprites, COLOR, capture, finale } from '/battle-fx.js';
import { createOwn } from '/battle-own.js';

const POISON = '#74cf3c', POISON_D = '#3f9a1e', POISON_L = '#c4f58a';
const REBEL_D = '#7e45d6', REBEL_L = '#d9c2ff', ICON_D = '#3aa8e0', ICON_L = '#d2f3ff', STAR_D = '#f0a92e';
const BLOOD = '#ff3d6e', BLOOD_D = '#b01646', METEOR = '#f08a2e', METEOR_D = '#b85a12';
const INK = '#160b2a';

// Потёки яда у нижней кромки карты — одна форма и для анимации, и для следа. Полоса 100×26: карта 100×150, её нижние 26.
// Светлая волнистая кромка — между звёздами и именем, тёмный низ — под именем: белое имя на нём читается
const DRIP_H = 26;
const DRIP = 'M0 26V8C5 4.5 11 9 17 7C23 5 25 1.5 31 4C35 5.5 34.5 9.5 38 9.5C41.5 9.5 41 5.5 46 5C53 3.5 59 8.5 65 7C71 5.5 74 1.5 80 3.5C84 5 83.5 9 87 9C90.5 9 91 6 100 5V26Z';
const DRIP_BODY = 'M0 26V12C30 10 70 10.5 100 11.5V26Z';
const DRIP_SHINE = 'M6 10h7M52 8.5h8M78 7h5';

// Шипы по рамке карты 100×150 — по бокам и на верхних углах. Снизу карта стоит на подиуме (там полоса Харизмы), над
// серединой верха — корона капитана и запасные соперника: шипы туда не лезут. Основание шипа — на 3 единицы внутри
// рамки, остриё наружу и загнуто по часовой стрелке, крупные чередуются с мелкими. [x, y, куда смотрит — градусы по
// часовой стрелке от «вверх», крупный]. Левая сторона — правая, повёрнутая на 180°
const THORNS = {
  l: [[3, 126, 270, 1], [3, 94, 270, 0], [3, 62, 270, 1], [3, 30, 270, 0]],
  t: [[6, 6, 315, 1], [94, 6, 45, 1]],
  r: [[97, 24, 90, 1], [97, 56, 90, 0], [97, 88, 90, 1], [97, 120, 90, 0]],
};
const THORN_OUT = 16; // на столько единиц след шире карты с каждой стороны (так же стоит его элемент — skin.css)
const fmt = ([x, y]) => `${+x.toFixed(2)} ${+y.toFixed(2)}`;
function thorn(x, y, deg, big) {
  const b = big ? 7.5 : 5.5, h = big ? 17 : 12, l = big ? 5 : 3.5;
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const P = (px, py) => [x + px * c - py * s, y + px * s + py * c];
  const tip = fmt(P(l, -h)), edge = `Q${fmt(P(b * 0.75, -h * 0.4))} ${fmt(P(b, 0))}`;
  return {
    body: `M${fmt(P(-b, 0))}Q${fmt(P(-b * 0.2, -h * 0.45))} ${tip}${edge}Z`,
    dark: `M${tip}${edge}L${fmt(P(b * 0.15, 0))}Z`, // второй тон — теневая сторона
    dot: P(-b * 0.15, -h * 0.28),
  };
}
// фигуры в единицах карты 100×150 — общие у картинок анимации и у следов
const SPARK = 'M0 -12C1.6 -3 3 -1.6 12 0C3 1.6 1.6 3 0 12C-1.6 3 -3 1.6 -12 0C-3 -1.6 -1.6 -3 0 -12Z';
const STAR5 = 'M0 -12L3.5 -4.8L11.4 -3.7L5.7 1.8L7.1 9.7L0 6L-7.1 9.7L-5.7 1.8L-11.4 -3.7L-3.5 -4.8Z';
const MOON = 'M76.4 14.1A13 13 0 1 0 90.33 31.12A11 11 0 0 1 76.4 14.1Z'; // месяц в верхнем правом углу
const NIGHT_STARS = [[22, 32, 9], [42, 64, 6], [70, 90, 8], [24, 106, 5]]; // [x, y, размер]
const GLASS = 'M15 3H85L97 17V133L85 147H15L3 133V17Z'; // панель с шестигранным срезом углов
const GLARE_A = 'M24 9H42L16 66H7V40Z', GLARE_B = 'M52 9H60L22 100H16Z';

// ---------------------------------------------------------------- следы на картах
// viewBox следа — карта 100×150 (у шипов — с полями: остриё торчит за рамку). Запись — строка или функция от бойца
// (у следа со счётчиком: сколько ходов или ударов ещё осталось)
const svg = (body, box = '0 0 100 150') => `<svg viewBox="${box}" preserveAspectRatio="none" aria-hidden="true">${body}</svg>`;
const thornSvg = (list) => list.map(([x, y, d, big]) => {
  const t = thorn(x, y, d, big);
  return `<path d="${t.body}" fill="${COLOR.icon}"/><path d="${t.dark}" fill="${ICON_D}"/><path d="${t.body}" fill="none" stroke="${INK}" stroke-width="2.4"/><circle cx="${+t.dot[0].toFixed(2)}" cy="${+t.dot[1].toFixed(2)}" r="1.1" fill="${ICON_L}"/>`;
}).join('');
const star5 = (x, y) => `<path d="${STAR5}" transform="translate(${x} ${y}) scale(.62)" fill="${COLOR.star}" stroke="${INK}" stroke-width="5" stroke-linejoin="round" paint-order="stroke"/>`;
export const TRACE = {
  thorns: svg(`<g stroke-linejoin="round">${thornSvg([...THORNS.l, ...THORNS.t, ...THORNS.r])}</g>`, `${-THORN_OUT} ${-THORN_OUT} ${100 + THORN_OUT * 2} ${150 + THORN_OUT * 2}`),
  away: (u) => `${svg(`<rect x="3.5" y="3.5" width="93" height="143" rx="9" fill="none" stroke="${INK}" stroke-width="5" stroke-dasharray="9 7" stroke-linecap="round"/>
    <rect x="3.5" y="3.5" width="93" height="143" rx="9" fill="none" stroke="${REBEL_L}" stroke-width="2.4" stroke-dasharray="9 7" stroke-linecap="round"/>`)}<b>${u.away}</b>`,
  // наклейка-мишень у правой кромки карты (её место — skin.css), на бирке — сколько ходов ещё
  mark: (u) => `${svg(`<circle cx="48" cy="48" r="46" fill="${INK}"/><circle cx="48" cy="48" r="41" fill="#ee444d"/><circle cx="48" cy="48" r="29" fill="#fff"/><circle cx="48" cy="48" r="18" fill="#ee444d"/><circle cx="48" cy="48" r="7" fill="#fff"/>`, '0 0 96 96')}<b>${u.mark}</b>`,
  // овации: звёздочки на верхних углах рамки — сколько Вдохновения ещё дадут
  ovation: (u) => svg(`${star5(4, -1)}${u.ovationLeft > 1 ? star5(96, -1) : ''}`),
  // отражение: стеклянная панель перед картой, на бирке — сколько ударов ещё вернётся
  reflect: (u) => `${svg(`<path d="${GLASS}" fill="#bfeaff" fill-opacity=".3"/><path d="${GLARE_A}" fill="#fff" fill-opacity=".5"/><path d="${GLARE_B}" fill="#fff" fill-opacity=".34"/>
    <path d="${GLASS}" fill="none" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/><path d="${GLASS}" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="1.3"/>`)}<b>${u.reflect}</b>`,
  // «Звёздный час»: золотая кайма в два тона
  starhour: svg(`<rect x="-2.5" y="-2.5" width="105" height="155" rx="11" fill="none" stroke="${INK}" stroke-width="6.4"/><rect x="-2.5" y="-2.5" width="105" height="155" rx="11" fill="none" stroke="${STAR_D}" stroke-width="3.8"/>
    <rect x="-2.5" y="-2.5" width="105" height="155" rx="11" fill="none" stroke="${COLOR.star}" stroke-width="1.8"/>`),
  // метеор: пунктирный круг на подиуме под картой — сюда упадёт
  meteor: svg(`<ellipse cx="50" cy="158" rx="58" ry="11" fill="none" stroke="${INK}" stroke-width="4.6" stroke-dasharray="8 6" stroke-linecap="round"/>
    <ellipse cx="50" cy="158" rx="58" ry="11" fill="none" stroke="${METEOR}" stroke-width="2.2" stroke-dasharray="8 6" stroke-linecap="round"/>`),
  // купол: гранёная рамка на карте, пока держится его щит; у каноничного приёма (OWN) — свой рисунок: в отметке dome
  // сервер держит id карты, которая поставила щит (старый сервер шлёт true — тогда общая рамка)
  dome: (u) => (typeof u.dome === 'string' && ownOf(u.dome, 'dome')?.trace) || DOME_TRACE,
};
const DOME_TRACE = svg(`<path d="${GLASS}" fill="none" stroke="${INK}" stroke-width="4.4" stroke-linejoin="round"/><path d="${GLASS}" fill="none" stroke="${COLOR.icon}" stroke-width="2"/>
    <path d="M8 24L22 8M92 24L78 8M8 126L22 142M92 126L78 142" fill="none" stroke="${ICON_L}" stroke-width="1.6" stroke-linecap="round"/>`);
export const TRACE_IN = {
  poison: svg(`<g transform="translate(0 ${150 - DRIP_H})" stroke-linejoin="round">
    <path d="${DRIP}" fill="${POISON}"/><path d="${DRIP_BODY}" fill="${POISON_D}"/><path d="${DRIP_SHINE}" stroke="${POISON_L}" stroke-width="2.2" stroke-linecap="round" fill="none"/>
    <path d="${DRIP}" fill="none" stroke="${INK}" stroke-width="2.4"/></g>`),
  // регенерация: росток у нижней кромки, справа
  regen: svg(`<g stroke-linejoin="round" stroke-linecap="round"><path d="M84 150C84 142 83 136 84 128" fill="none" stroke="${INK}" stroke-width="5.4"/>
    <path d="M84 139C78 139 72 135 70 127C77 127 83 131 84 139Z" fill="${COLOR.muse}" stroke="${INK}" stroke-width="4.4" paint-order="stroke"/>
    <path d="M84 132C84 125 88 120 96 118C96 125 92 131 84 132Z" fill="${COLOR.muse}" stroke="${INK}" stroke-width="4.4" paint-order="stroke"/>
    <path d="M84 150C84 142 83 136 84 128" fill="none" stroke="#3fb98c" stroke-width="2.6"/></g>`),
  // сон: ночная вуаль, звёзды и месяц
  sleep: svg(`<rect x="0" y="0" width="100" height="150" fill="#222c80" fill-opacity=".58"/>${NIGHT_STARS.map(([x, y, s]) => `<path d="${SPARK}" transform="translate(${x} ${y}) scale(${(s / 24).toFixed(3)})" fill="#dfe6ff"/>`).join('')}
    <path d="${MOON}" fill="#ffe9a8" stroke="${INK}" stroke-width="4.4" stroke-linejoin="round" paint-order="stroke"/>`),
  // ослепление: косой блик поперёк карты
  blind: svg('<path d="M-5 118L62 -5H88L21 150H-5Z" fill="#fff" fill-opacity=".46"/><path d="M48 155L104 48V78L64 155Z" fill="#fff" fill-opacity=".28"/>'),
};
// какие следы ставит на место сама анимация способности (app.js не проявляет их заново, trKnown)
export const DRAWS = { poison: ['poison'], plague: ['poison'], thorns: ['thorns'], kidnap: ['away'], lullaby: ['sleep'], reflect: ['reflect'], mark: ['mark'] };

// ---------------------------------------------------------------- картинки (рисуются один раз, вместе с остальными)
addSprites((sp, { make, rng, pow, ht, shock, debris, bit }) => {
  sp['pow-poison'] = pow(POISON, 11, 97, false);
  sp['ht-poison'] = ht(POISON);
  sp['shock-poison'] = shock(POISON);
  sp['debris-glass-a'] = debris(['shard', 'diamond', 'dot'], '#d8f6ff', 33, 14);
  sp['debris-thorn-a'] = debris(['shard', 'diamond'], COLOR.icon, 57, 12);
  sp['pow-blood'] = pow(BLOOD, 11, 61, false);
  sp['shock-blood'] = shock(BLOOD);
  sp['debris-blood-a'] = debris(['drop', 'dot', 'shard'], BLOOD, 73, 12);
  sp['pow-icon'] = pow(COLOR.icon, 11, 67, false);
  // флакон духов с ядом
  sp['ab-vial'] = make(64, 88, (g) => {
    g.lineJoin = 'round'; g.lineCap = 'round';
    const body = new Path2D('M14 38C14 30 22 28 24 22H40C42 28 50 30 50 38V70C50 78 44 82 36 82H28C20 82 14 78 14 70Z');
    const neck = new Path2D('M25 22V14H39V22Z'), cap = new Path2D('M22 14C22 8 26 5 32 5C38 5 42 8 42 14Z');
    g.strokeStyle = INK; g.lineWidth = 7;
    for (const p of [body, neck, cap]) g.stroke(p);
    g.fillStyle = '#eafff0'; g.fill(body);
    g.save(); g.clip(body);
    g.fillStyle = POISON; g.fillRect(0, 46, 64, 50);
    g.fillStyle = POISON_D; g.fillRect(0, 66, 64, 30);
    g.fillStyle = POISON_L; g.beginPath(); g.ellipse(32, 46, 19, 3.5, 0, 0, 6.3); g.fill();
    g.restore();
    g.fillStyle = REBEL_L; g.fill(neck);
    g.fillStyle = COLOR.rebel; g.fill(cap);
    g.lineWidth = 2.6;
    for (const p of [body, neck, cap]) g.stroke(p);
    g.fillStyle = 'rgba(255,255,255,.92)'; g.beginPath(); g.ellipse(22, 44, 2.6, 8, 0.1, 0, 6.3); g.fill();
  });
  // пятно яда: клякса с растром
  sp['ab-blot'] = make(192, 160, (g) => {
    const rnd = rng(51), cx = 96, cy = 80, n = 12, pts = [];
    for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2, r = (k % 2 ? 74 : 52) + rnd() * 10; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.78]); }
    const p = new Path2D();
    pts.forEach(([x, y], k) => { const [nx, ny] = pts[(k + 1) % n], mx = (x + nx) / 2, my = (y + ny) / 2; if (!k) p.moveTo(mx, my); const [x2, y2] = pts[(k + 1) % n], [x3, y3] = pts[(k + 2) % n]; p.quadraticCurveTo(x2, y2, (x2 + x3) / 2, (y2 + y3) / 2); });
    p.closePath();
    g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 7; g.stroke(p);
    g.fillStyle = POISON; g.fill(p);
    g.save(); g.clip(p); g.fillStyle = POISON_L;
    for (let row = 0, y = 6; y < 160; y += 10, row++) for (let x = (row % 2 ? 6 : 0) + 4; x < 192; x += 12) { const d = Math.hypot(x - cx, (y - cy) * 1.2) / 80; if (d < 0.75) { g.beginPath(); g.arc(x, y, (1 - d) * 3.6 + 0.6, 0, 6.3); g.fill(); } }
    g.restore();
  });
  // потёки у нижней кромки карты (та же форма, что у следа; нижние углы скруглены, как у карты) и отдельная капля
  sp['ab-drips'] = make(300, DRIP_H * 3, (g) => {
    g.scale(3, 3);
    const clip = new Path2D(`M0 -4H100V${DRIP_H - 9}Q100 ${DRIP_H} 91 ${DRIP_H}H9Q0 ${DRIP_H} 0 ${DRIP_H - 9}Z`);
    g.save(); g.clip(clip);
    const p = new Path2D(DRIP);
    g.lineJoin = 'round';
    g.fillStyle = POISON; g.fill(p);
    g.fillStyle = POISON_D; g.fill(new Path2D(DRIP_BODY));
    g.strokeStyle = POISON_L; g.lineWidth = 2.2; g.lineCap = 'round'; g.stroke(new Path2D(DRIP_SHINE));
    g.strokeStyle = INK; g.lineWidth = 2.4; g.stroke(p);
    g.restore();
  });
  // две капли одним куском: тик яда идёт каждый ход у каждой отравленной, и две отдельные капли на карту — лишняя работа
  // (замер стенда: «Эпидемия» с тремя тиками). Правая сорвалась позже — нарисована выше. Между каплями — 0,49 ширины карты
  sp['ab-drop2'] = make(144, 60, (g) => {
    const p = new Path2D('M16 4C16 4 5 20 5 29C5 36 10 40 16 40C22 40 27 36 27 29C27 20 16 4 16 4Z');
    for (const [x, y] of [[0, 16], [112, 0]]) {
      g.save(); g.translate(x, y);
      g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 5; g.stroke(p);
      g.fillStyle = POISON; g.fill(p);
      g.fillStyle = POISON_L; g.beginPath(); g.ellipse(12, 28, 2.6, 5.5, -0.3, 0, 6.3); g.fill();
      g.restore();
    }
  });
  // шипы — полосами, в тех же местах, что у следа: правая сторона (левая — она же, повёрнутая на 180°) и пара на
  // верхних углах. Боковая полоса шириной 24 единицы: от 8 внутри рамки до 16 снаружи; угловая — 124×28, с полями по 12
  const thorns = (w, h, dx, dy, list) => make(w * 3, h * 3, (g) => {
    g.scale(3, 3); g.translate(dx, dy); g.lineJoin = 'round';
    for (const [x, y, d, big] of list) {
      const t = thorn(x, y, d, big), body = new Path2D(t.body);
      g.fillStyle = COLOR.icon; g.fill(body);
      g.fillStyle = ICON_D; g.fill(new Path2D(t.dark));
      g.strokeStyle = INK; g.lineWidth = 2.4; g.stroke(body);
      g.fillStyle = ICON_L; g.beginPath(); g.arc(t.dot[0], t.dot[1], 1.1, 0, 6.3); g.fill();
    }
  });
  sp['ab-thorn-r'] = thorns(24, 150, -92, 0, THORNS.r);
  sp['ab-thorn-t'] = thorns(124, 28, 12, 12, THORNS.t);
  // шип в ответ на удар: летит остриём вперёд (вправо)
  sp['ab-thorn-shot'] = make(144, 48, (g) => {
    g.scale(3, 3); g.lineJoin = 'round';
    const p = new Path2D('M2 8L30 2.5L46 8L30 13.5Z');
    g.fillStyle = COLOR.icon; g.fill(p);
    g.fillStyle = ICON_D; g.fill(new Path2D('M2 8L46 8L30 13.5Z'));
    g.strokeStyle = ICON_L; g.lineWidth = 1.6; g.lineCap = 'round'; g.beginPath(); g.moveTo(15, 7); g.lineTo(37, 7); g.stroke();
    g.strokeStyle = INK; g.lineWidth = 2.4; g.stroke(p);
  });
  // занавес
  sp['ab-curtain'] = make(240, 340, (g) => {
    g.lineJoin = 'round'; g.lineCap = 'round';
    const cloth = new Path2D('M16 22H224V288C210 306 196 306 182 290C168 308 152 308 138 290C124 308 108 308 94 290C80 308 64 308 50 290C38 306 26 304 16 288Z');
    g.strokeStyle = INK; g.lineWidth = 10; g.stroke(cloth);
    g.fillStyle = COLOR.rebel; g.fill(cloth);
    g.save(); g.clip(cloth);
    g.fillStyle = REBEL_D;
    for (const x of [38, 82, 126, 170, 214]) { g.beginPath(); g.moveTo(x, 22); g.quadraticCurveTo(x + 14, 160, x - 2, 312); g.lineTo(x + 18, 312); g.quadraticCurveTo(x + 30, 160, x + 16, 22); g.closePath(); g.fill(); }
    g.fillStyle = REBEL_L;
    for (const x of [24, 68, 112, 156, 200]) { g.beginPath(); g.moveTo(x, 30); g.quadraticCurveTo(x + 7, 150, x + 1, 280); g.lineTo(x + 5, 280); g.quadraticCurveTo(x + 12, 150, x + 5, 30); g.closePath(); g.fill(); }
    g.fillStyle = 'rgba(22,11,42,.3)';
    for (let row = 0, y = 206; y < 320; y += 9, row++) for (let x = (row % 2 ? 4.5 : 0) + 20; x < 224; x += 9) { g.beginPath(); g.arc(x, y, 0.8 + ((y - 206) / 114) * 2.3, 0, 6.3); g.fill(); }
    g.restore();
    g.strokeStyle = INK; g.lineWidth = 13; g.beginPath(); g.moveTo(8, 18); g.lineTo(232, 18); g.stroke();
    g.strokeStyle = COLOR.star; g.lineWidth = 6; g.beginPath(); g.moveTo(8, 18); g.lineTo(232, 18); g.stroke();
    g.strokeStyle = INK; g.lineWidth = 3; g.stroke(cloth);
  });
  // звездопад: поле мелких звёзд со штрихами (летит вправо-вниз) и крупная звезда-комета (головой вправо)
  sp['ab-starfield'] = make(360, 240, (g) => {
    const rnd = rng(29);
    g.lineCap = 'round';
    for (let k = 0; k < 11; k++) {
      const x = 46 + rnd() * 280, y = 40 + rnd() * 170, L = 30 + rnd() * 34, s = 13 + rnd() * 13;
      g.strokeStyle = INK; g.lineWidth = 6; g.beginPath(); g.moveTo(x - L, y - L * 0.6); g.lineTo(x - 5, y - 3); g.stroke();
      g.strokeStyle = k % 3 ? COLOR.star : '#fff'; g.lineWidth = 2.8; g.beginPath(); g.moveTo(x - L, y - L * 0.6); g.lineTo(x - 5, y - 3); g.stroke();
      bit(g, 'spark', x, y, s, 0.5, k % 3 ? '#fff' : COLOR.star, null);
    }
  });
  sp['ab-bigstar'] = make(240, 110, (g) => {
    g.lineJoin = 'round';
    const tail = new Path2D('M150 55C104 22 52 40 6 55C52 70 104 88 150 55Z');
    g.strokeStyle = INK; g.lineWidth = 8; g.stroke(tail);
    g.fillStyle = STAR_D; g.fill(tail);
    g.fillStyle = COLOR.star; g.fill(new Path2D('M146 55C108 34 62 46 22 55C62 60 108 72 146 55Z'));
    g.fillStyle = '#fff'; g.fill(new Path2D('M140 55C112 47 82 51 56 55C82 57 112 61 140 55Z'));
    g.save(); g.clip(tail); g.fillStyle = 'rgba(22,11,42,.22)';
    for (let row = 0, y = 26; y < 86; y += 8, row++) for (let x = (row % 2 ? 4 : 0) + 6; x < 86; x += 8) { g.beginPath(); g.arc(x, y, 0.7 + (1 - x / 86) * 2, 0, 6.3); g.fill(); }
    g.restore();
    // голова — пятиконечная звезда
    const star = new Path2D();
    for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2 - Math.PI / 2, r = k % 2 ? 19 : 46, x = 184 + Math.cos(a) * r, y = 55 + Math.sin(a) * r; if (k) star.lineTo(x, y); else star.moveTo(x, y); }
    star.closePath();
    g.strokeStyle = INK; g.lineWidth = 8; g.stroke(star);
    g.fillStyle = COLOR.star; g.fill(star);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(184, 55, 13, 0, 6.3); g.fill();
    g.strokeStyle = INK; g.lineWidth = 2.6; g.stroke(star);
  });
  // кристалл Вдохновения — как точка шкалы и сгусток
  sp['ab-gem'] = make(64, 64, (g) => {
    g.lineJoin = 'round';
    const gem = new Path2D('M32 4L60 32L32 60L4 32Z');
    g.strokeStyle = INK; g.lineWidth = 6; g.stroke(gem);
    g.fillStyle = COLOR.energy; g.fill(gem);
    g.fillStyle = '#ffd0e6'; g.fill(new Path2D('M32 4L60 32L32 32Z'));
    g.fillStyle = '#c42a76'; g.fill(new Path2D('M32 60L4 32L32 32Z'));
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(42, 21, 6, 2.8, 0.75, 0, 6.3); g.fill();
  });

  // ---- Муза
  // волна «Очищения»: белый гребень идёт вправо, за ним — растр мятой
  sp['ab-wave'] = make(200, 260, (g) => {
    g.fillStyle = COLOR.muse;
    for (let row = 0, y = 14; y < 250; y += 11, row++) for (let x = (row % 2 ? 6 : 0) + 6; x < 150; x += 12) {
      const k = x / (150 - Math.abs(y - 130) * 0.42); // гуще к гребню
      if (k > 0.25 && k < 1) { g.beginPath(); g.arc(x, y, 0.8 + k * 3.6, 0, 6.3); g.fill(); }
    }
    const crest = new Path2D('M128 6C196 66 196 194 128 254C158 190 158 70 128 6Z');
    g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 7; g.stroke(crest);
    g.fillStyle = '#fff'; g.fill(crest);
    g.fillStyle = COLOR.muse; g.fill(new Path2D('M128 6C170 70 170 190 128 254C158 190 158 70 128 6Z'));
    g.strokeStyle = INK; g.lineWidth = 2.6; g.stroke(crest);
  });
  // ночная вуаль «Колыбельной» — как у следа: синева, звёзды, месяц
  sp['ab-veil'] = make(200, 300, (g) => {
    g.scale(2, 2);
    g.fillStyle = 'rgba(34,44,128,.6)'; g.fill(new Path2D('M10 0H90Q100 0 100 10V140Q100 150 90 150H10Q0 150 0 140V10Q0 0 10 0Z'));
    g.fillStyle = '#dfe6ff';
    for (const [x, y, s] of NIGHT_STARS) { g.save(); g.translate(x, y); g.scale(s / 24, s / 24); g.fill(new Path2D(SPARK)); g.restore(); }
    const moon = new Path2D(MOON);
    g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 4.4; g.stroke(moon);
    g.fillStyle = '#ffe9a8'; g.fill(moon);
  });
  // облако «Эпидемии»: низкое, с растром по нижнему краю
  sp['ab-cloud'] = make(320, 170, (g) => {
    const p = new Path2D('M34 150C6 150 2 112 30 104C16 70 54 46 86 64C96 22 158 16 172 60C204 34 252 58 240 100C278 100 284 150 246 150Z');
    g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 7; g.stroke(p);
    g.fillStyle = POISON; g.fill(p);
    g.save(); g.clip(p);
    g.fillStyle = POISON_D;
    for (let row = 0, y = 96; y < 160; y += 9, row++) for (let x = (row % 2 ? 5 : 0) + 8; x < 300; x += 10) { g.beginPath(); g.arc(x, y, 0.8 + ((y - 96) / 64) * 2.6, 0, 6.3); g.fill(); }
    g.restore();
    g.strokeStyle = POISON_L; g.lineWidth = 4;
    g.stroke(new Path2D('M62 92C76 76 100 80 104 98')); g.stroke(new Path2D('M150 78C166 60 196 68 198 88')); g.stroke(new Path2D('M208 116C220 104 240 108 242 122'));
  });
  // лепесток-клинок «Вампиризма» (остриём вправо) и струйка капель — малиновая и мятная
  sp['ab-petal'] = make(128, 44, (g) => {
    const p = new Path2D('M4 22C40 2 92 4 124 22C92 40 40 42 4 22Z');
    g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 6; g.stroke(p);
    g.fillStyle = BLOOD; g.fill(p);
    g.fillStyle = BLOOD_D; g.fill(new Path2D('M4 22C40 30 92 32 124 22C92 40 40 42 4 22Z'));
    g.strokeStyle = '#ffd3de'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(30, 18); g.lineTo(98, 18); g.stroke();
  });
  const drops = (col) => make(160, 44, (g) => { for (let k = 0; k < 5; k++) bit(g, 'drop', 142 - k * 30, 22 + (k % 2 ? 5 : -5), 24 - k * 3, Math.PI / 2, col, '#fff'); });
  sp['ab-drops-r'] = drops(BLOOD);
  sp['ab-drops-m'] = drops(COLOR.muse);

  // ---- Звезда
  // малиновые трещины по рамке — «Ва-банк»
  sp['ab-crack-r'] = make(200, 300, (g) => {
    const rnd = rng(131), paths = [];
    for (const [x0, y0, a0] of [[10, 70, 0.3], [190, 120, 2.9], [70, 292, -1.3], [150, 8, 1.6]]) {
      let x = x0, y = y0, a = a0;
      const p = new Path2D(); p.moveTo(x, y);
      for (let i = 0; i < 4; i++) { a += (rnd() - 0.5) * 1.1; const L = 20 + rnd() * 26; x += Math.cos(a) * L; y += Math.sin(a) * L; p.lineTo(x, y); }
      paths.push(p);
    }
    g.lineJoin = 'round'; g.lineCap = 'round';
    for (const p of paths) { g.strokeStyle = INK; g.lineWidth = 8; g.stroke(p); }
    for (const p of paths) { g.strokeStyle = BLOOD; g.lineWidth = 3.6; g.stroke(p); }
  });
  // узкая четырёхлучевая звезда — попадание иглы и выстрела вместо круглого «ежа»
  sp['ab-star4'] = make(160, 160, (g) => { bit(g, 'spark', 80, 80, 150, 0, COLOR.star, null); bit(g, 'spark', 80, 80, 92, 0, '#fff', null); });
  // видоискатель: четыре уголка и перекрестие (белый — «Ослепление», красный — «Добивание», когда добивает)
  const finder = (col) => make(200, 300, (g) => {
    const p = new Path2D('M14 58V14H58M142 14H186V58M186 242V286H142M58 286H14V242M90 150H110M100 140V160');
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = INK; g.lineWidth = 13; g.stroke(p);
    g.strokeStyle = col; g.lineWidth = 6; g.stroke(p);
  });
  sp['ab-finder'] = finder('#fff');
  sp['ab-finder-r'] = finder('#ff4d5e');
  // веер: пять пластин на 120°
  sp['ab-fan'] = make(220, 150, (g) => {
    const cx = 110, cy = 140, r = 124, rad = (deg) => (deg * Math.PI) / 180;
    g.lineJoin = 'round';
    for (let k = 0; k < 5; k++) {
      const p = new Path2D(); p.moveTo(cx, cy); p.arc(cx, cy, r, rad(-150 + k * 24), rad(-126 + k * 24)); p.closePath();
      g.strokeStyle = INK; g.lineWidth = 6; g.stroke(p);
      g.fillStyle = k % 2 ? STAR_D : COLOR.star; g.fill(p);
    }
    g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.arc(cx, cy, r - 13, rad(-146), rad(-34)); g.stroke();
    g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, r, rad(-150), rad(-30)); g.stroke();
    g.fillStyle = INK; g.beginPath(); g.arc(cx, cy, 7, 0, 6.3); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(cx, cy, 3, 0, 6.3); g.fill();
  });
  // серп-волна веера (летит выпуклой стороной вперёд — вправо) и косой росчерк попадания
  sp['ab-crescent'] = make(120, 200, (g) => {
    const p = new Path2D('M40 8C128 60 128 140 40 192C78 140 78 60 40 8Z');
    g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 7; g.stroke(p);
    g.fillStyle = COLOR.star; g.fill(p);
    g.fillStyle = '#fff'; g.fill(new Path2D('M40 8C128 60 128 140 40 192C106 140 106 60 40 8Z'));
    g.strokeStyle = INK; g.lineWidth = 2.6; g.stroke(p);
  });
  const slashSpr = (col, cross) => make(200, 200, (g) => {
    const one = new Path2D('M22 178C66 118 126 66 180 20C150 88 96 142 22 178Z'), core = new Path2D('M40 160C80 116 130 70 168 36C140 86 98 128 40 160Z');
    g.lineJoin = 'round';
    const draw = () => { g.strokeStyle = INK; g.lineWidth = 8; g.stroke(one); g.fillStyle = col; g.fill(one); g.fillStyle = '#fff'; g.fill(core); };
    draw();
    if (cross) { g.translate(200, 0); g.scale(-1, 1); draw(); }
  });
  sp['ab-slash'] = slashSpr(COLOR.star, false);
  sp['ab-slash-x'] = slashSpr(COLOR.rebel, true);
  // затвор камеры: шесть лепестков вокруг шестигранного отверстия
  sp['ab-shutter'] = make(240, 240, (g) => {
    const c = 120, at = (k, r, turn = 0) => [c + Math.cos((k / 6) * Math.PI * 2 + turn) * r, c + Math.sin((k / 6) * Math.PI * 2 + turn) * r];
    g.fillStyle = '#2a1c44'; g.beginPath(); g.arc(c, c, 110, 0, 6.3); g.fill();
    g.strokeStyle = '#8f7cc0'; g.lineWidth = 4; g.lineCap = 'round';
    for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(...at(k, 30)); g.lineTo(...at(k, 108, 1.15)); g.stroke(); }
    g.globalCompositeOperation = 'destination-out';
    g.beginPath(); for (let k = 0; k < 6; k++) { if (k) g.lineTo(...at(k, 30)); else g.moveTo(...at(k, 30)); } g.closePath(); g.fill();
    g.globalCompositeOperation = 'source-over';
    g.strokeStyle = INK; g.lineWidth = 9; g.beginPath(); g.arc(c, c, 110, 0, 6.3); g.stroke();
    g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(c, c, 101, -2.4, -0.9); g.stroke();
  });
  // фотография: белая рамка, внутри — выцветший кадр
  sp['ab-photo'] = make(200, 300, (g) => {
    g.fillStyle = '#fff'; g.fillRect(4, 4, 192, 292);
    g.globalCompositeOperation = 'destination-out'; g.fillRect(18, 18, 164, 226); g.globalCompositeOperation = 'source-over';
    g.fillStyle = 'rgba(206,206,220,.55)'; g.fillRect(18, 18, 164, 226);
    g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 6; g.strokeRect(4, 4, 192, 292);
    g.lineWidth = 3; g.strokeRect(18, 18, 164, 226);
  });
  // кольцо прицела
  sp['ab-scope'] = make(200, 200, (g) => {
    const ring = (r, w, s) => { g.strokeStyle = s; g.lineWidth = w; g.beginPath(); g.arc(100, 100, r, 0, 6.3); g.stroke(); };
    g.lineCap = 'round';
    ring(78, 12, INK); ring(78, 6, COLOR.star); ring(44, 6, INK); ring(44, 2.4, '#fff');
    const ticks = new Path2D('M100 6V40M100 160V194M6 100H40M160 100H194');
    g.strokeStyle = INK; g.lineWidth = 11; g.stroke(ticks); g.strokeStyle = COLOR.star; g.lineWidth = 5; g.stroke(ticks);
    g.fillStyle = INK; g.beginPath(); g.arc(100, 100, 7, 0, 6.3); g.fill();
    g.fillStyle = '#ff4d5e'; g.beginPath(); g.arc(100, 100, 4, 0, 6.3); g.fill();
  });
  // метеор: раскалённый камень с растровым хвостом (головой вправо)
  sp['ab-meteor'] = make(320, 150, (g) => {
    g.lineJoin = 'round';
    const tail = new Path2D('M206 75C140 28 70 54 8 75C70 96 140 122 206 75Z');
    g.strokeStyle = INK; g.lineWidth = 9; g.stroke(tail);
    g.fillStyle = METEOR_D; g.fill(tail);
    g.fillStyle = METEOR; g.fill(new Path2D('M200 75C148 46 86 62 30 75C86 82 148 100 200 75Z'));
    g.fillStyle = '#ffe9a8'; g.fill(new Path2D('M192 75C154 64 112 69 76 75C112 78 154 84 192 75Z'));
    g.save(); g.clip(tail); g.fillStyle = 'rgba(22,11,42,.24)';
    for (let row = 0, y = 34; y < 118; y += 9, row++) for (let x = (row % 2 ? 4.5 : 0) + 8; x < 120; x += 9) { g.beginPath(); g.arc(x, y, 0.8 + (1 - x / 120) * 2.4, 0, 6.3); g.fill(); }
    g.restore();
    const rnd = rng(17), rock = new Path2D();
    for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2, r = 44 + rnd() * 10, x = 252 + Math.cos(a) * r, y = 75 + Math.sin(a) * r; if (k) rock.lineTo(x, y); else rock.moveTo(x, y); }
    rock.closePath();
    g.strokeStyle = INK; g.lineWidth = 9; g.stroke(rock);
    g.fillStyle = '#8a4a1e'; g.fill(rock);
    g.save(); g.clip(rock);
    g.fillStyle = METEOR; g.beginPath(); g.arc(274, 62, 34, 0, 6.3); g.fill();
    g.fillStyle = '#ffe9a8'; g.beginPath(); g.arc(286, 56, 16, 0, 6.3); g.fill();
    g.fillStyle = 'rgba(22,11,42,.4)'; for (const [x, y, r] of [[236, 88, 8], [252, 58, 5], [262, 100, 6]]) { g.beginPath(); g.arc(x, y, r, 0, 6.3); g.fill(); }
    g.restore();
    g.strokeStyle = INK; g.lineWidth = 3; g.stroke(rock);
  });

  // ---- Икона
  const hexPath = (cx, cy, r) => { const p = new Path2D(); for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2 + Math.PI / 6, x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r; if (k) p.lineTo(x, y); else p.moveTo(x, y); } p.closePath(); return p; };
  // три шестигранника в ряд — звено ленты «Заслона»
  sp['ab-hexrow'] = make(300, 116, (g) => {
    g.lineJoin = 'round'; g.lineCap = 'round';
    for (const cx of [56, 150, 244]) {
      const h = hexPath(cx, 58, 50);
      g.strokeStyle = INK; g.lineWidth = 8; g.stroke(h);
      g.fillStyle = 'rgba(111,216,255,.62)'; g.fill(h);
      g.strokeStyle = ICON_L; g.lineWidth = 3; g.stroke(hexPath(cx, 58, 39));
      g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.moveTo(cx - 22, 36); g.lineTo(cx - 8, 28); g.stroke();
    }
  });
  // купол из шестигранных граней
  sp['ab-dome'] = make(400, 230, (g) => {
    const shell = new Path2D('M8 224C8 70 104 8 200 8C296 8 392 70 392 224Z');
    g.lineJoin = 'round';
    g.fillStyle = 'rgba(111,216,255,.26)'; g.fill(shell);
    g.save(); g.clip(shell);
    g.strokeStyle = 'rgba(58,168,224,.85)'; g.lineWidth = 2.6;
    for (let row = 0, y = 20; y < 250; y += 39, row++) for (let x = row % 2 ? 22.5 : 0; x < 420; x += 45) g.stroke(hexPath(x, y, 26));
    g.fillStyle = 'rgba(255,255,255,.4)'; g.beginPath(); g.moveTo(70, 224); g.lineTo(150, 30); g.lineTo(184, 30); g.lineTo(104, 224); g.closePath(); g.fill();
    g.restore();
    g.strokeStyle = INK; g.lineWidth = 8; g.stroke(shell);
    g.strokeStyle = ICON_L; g.lineWidth = 3; g.stroke(new Path2D('M20 218C22 84 110 20 200 20C290 20 378 84 380 218'));
  });
  // лепестки оваций — столбиком, одной картинкой
  sp['ab-petals'] = make(200, 300, (g) => {
    const rnd = rng(47);
    for (let k = 0; k < 14; k++) bit(g, 'drop', 18 + rnd() * 164, 18 + ((k + rnd() * 0.8) / 14) * 262, 15 + rnd() * 14, rnd() * 6.3, k % 3 === 2 ? '#fff' : '#ff9ec4', '#ffe3ee');
  });
  // клин «Возмездия» (остриём вправо)
  sp['ab-wedge'] = make(200, 120, (g) => {
    const p = new Path2D('M6 60L138 8L194 60L138 112Z');
    g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 8; g.stroke(p);
    g.fillStyle = '#fff'; g.fill(p);
    g.fillStyle = COLOR.icon; g.fill(new Path2D('M6 60L194 60L138 112Z'));
    g.save(); g.clip(p); g.fillStyle = 'rgba(58,168,224,.6)';
    for (let row = 0, y = 12; y < 110; y += 9, row++) for (let x = (row % 2 ? 4.5 : 0) + 10; x < 96; x += 9) { g.beginPath(); g.arc(x, y, 0.8 + (1 - x / 96) * 2.4, 0, 6.3); g.fill(); }
    g.restore();
    g.strokeStyle = INK; g.lineWidth = 3; g.stroke(p);
  });
  // стеклянная панель «Отражения» — как у следа
  sp['ab-glass'] = make(200, 300, (g) => {
    g.scale(2, 2);
    const p = new Path2D(GLASS);
    g.lineJoin = 'round';
    g.fillStyle = 'rgba(191,234,255,.34)'; g.fill(p);
    g.fillStyle = 'rgba(255,255,255,.5)'; g.fill(new Path2D(GLARE_A));
    g.fillStyle = 'rgba(255,255,255,.34)'; g.fill(new Path2D(GLARE_B));
    g.strokeStyle = INK; g.lineWidth = 4; g.stroke(p);
    g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 1.3; g.stroke(p);
  });

  // ---- Бунтарка
  // нити кукловода: перекладина и две нити с узелками
  sp['ab-strings'] = make(120, 320, (g) => {
    g.lineCap = 'round';
    for (const x of [38, 82]) {
      g.strokeStyle = INK; g.lineWidth = 7; g.beginPath(); g.moveTo(x, 14); g.lineTo(x, 300); g.stroke();
      g.strokeStyle = COLOR.rebel; g.lineWidth = 3.4; g.beginPath(); g.moveTo(x, 14); g.lineTo(x, 300); g.stroke();
      g.fillStyle = INK; g.beginPath(); g.arc(x, 304, 9, 0, 6.3); g.fill();
      g.fillStyle = REBEL_L; g.beginPath(); g.arc(x, 304, 5, 0, 6.3); g.fill();
    }
    g.strokeStyle = INK; g.lineWidth = 14; g.beginPath(); g.moveTo(12, 12); g.lineTo(108, 12); g.stroke();
    g.strokeStyle = REBEL_L; g.lineWidth = 7; g.beginPath(); g.moveTo(12, 12); g.lineTo(108, 12); g.stroke();
  });
  // значок-спираль: растерянность
  sp['ab-spiral'] = make(64, 64, (g) => {
    const p = new Path2D();
    for (let k = 0; k <= 60; k++) { const a = (k / 60) * Math.PI * 4.5, r = 3 + (k / 60) * 22, x = 32 + Math.cos(a) * r, y = 32 + Math.sin(a) * r; if (k) p.lineTo(x, y); else p.moveTo(x, y); }
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = INK; g.lineWidth = 9; g.stroke(p);
    g.strokeStyle = REBEL_L; g.lineWidth = 4.4; g.stroke(p);
  });
  // наклейка-мишень — как у следа
  sp['ab-target'] = make(96, 96, (g) => {
    const disc = (r, c) => { g.fillStyle = c; g.beginPath(); g.arc(48, 48, r, 0, 6.3); g.fill(); };
    disc(46, INK); disc(41, '#ee444d'); disc(29, '#fff'); disc(18, '#ee444d'); disc(7, '#fff');
    g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.arc(48, 48, 35, -2.5, -1.7); g.stroke();
  });
  // отогнутый уголок карты — клапан потайного кармана (верхний правый угол)
  sp['ab-flap'] = make(80, 80, (g) => {
    const p = new Path2D('M8 8H72V72Z');
    g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = 7; g.stroke(p);
    g.fillStyle = COLOR.rebel; g.fill(p);
    g.fillStyle = REBEL_D; g.fill(new Path2D('M34 34L72 72V34Z'));
    g.strokeStyle = REBEL_L; g.lineWidth = 3; g.beginPath(); g.moveTo(22, 15); g.lineTo(60, 15); g.stroke();
  });
  // трость с крюком (крюк — справа)
  sp['ab-cane'] = make(320, 70, (g) => {
    const p = new Path2D('M10 40H262C296 40 304 14 282 10');
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = INK; g.lineWidth = 15; g.stroke(p);
    g.strokeStyle = COLOR.rebel; g.lineWidth = 8.5; g.stroke(p);
    g.strokeStyle = REBEL_L; g.lineWidth = 2.6; g.stroke(new Path2D('M16 37H258'));
    g.fillStyle = COLOR.star; g.beginPath(); g.arc(12, 40, 5, 0, 6.3); g.fill();
  });
  // хлыст-молния, зигзаг между двумя картами, полоса помех
  const zigzag = (w, h, d, wi, wc, ww) => make(w, h, (g) => {
    const p = new Path2D(d);
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = INK; g.lineWidth = wi; g.stroke(p);
    g.strokeStyle = COLOR.rebel; g.lineWidth = wc; g.stroke(p);
    g.strokeStyle = '#fff'; g.lineWidth = ww; g.stroke(p);
  });
  sp['ab-whip'] = zigzag(280, 100, 'M6 62L60 34L98 64L150 30L188 62L240 28L274 44', 15, 8.5, 2.8);
  sp['ab-zig'] = zigzag(220, 44, 'M4 22L34 8L64 34L94 10L124 36L154 8L184 34L216 22', 11, 6, 2.2);
  sp['ab-static'] = make(360, 110, (g) => {
    const rnd = rng(211);
    for (let y = 6; y < 104; y += 12) {
      let x = rnd() * 20;
      while (x < 350) {
        const w = Math.min(12 + rnd() * 54, 356 - x), c = rnd() < 0.34 ? '#fff' : rnd() < 0.5 ? REBEL_L : COLOR.rebel;
        g.fillStyle = INK; g.fillRect(x - 2, y - 2, w + 4, 9);
        g.fillStyle = c; g.fillRect(x, y, w, 5);
        x += w + 8 + rnd() * 26;
      }
    }
  });
  // снимок-компромат
  sp['ab-snap'] = make(80, 100, (g) => {
    g.lineJoin = 'round'; g.lineCap = 'round';
    const card = new Path2D('M12 6H68Q74 6 74 12V88Q74 94 68 94H12Q6 94 6 88V12Q6 6 12 6Z');
    g.strokeStyle = INK; g.lineWidth = 7; g.stroke(card);
    g.fillStyle = '#fff'; g.fill(card);
    g.fillStyle = REBEL_L; g.fillRect(14, 14, 52, 52);
    g.strokeStyle = COLOR.rebel; g.lineWidth = 5; g.stroke(new Path2D('M20 52L32 28L42 46L52 24L60 44'));
    g.strokeStyle = '#b9a4d6'; g.lineWidth = 4; g.beginPath(); g.moveTo(18, 80); g.lineTo(54, 80); g.stroke();
  });
});

// ---------------------------------------------------------------- общее
// ?plain=1 в адресе просмотра — без своих анимаций (общая подготовка навыка роли, обычные удары, урон числом): так стенд
// меряет, насколько способности тяжелее прежнего показа
const PLAIN = new URLSearchParams(location.search).get('plain') === '1';
const el = (cls, under = false) => { const e = document.createElement('i'); e.className = cls; (under ? K.root?.querySelector('.b-scene') : K.layer)?.append(e); return e; };
// арена темнеет (только у больших способностей Mythic): один слой за картами, только прозрачность
function dim(peak, ms) {
  if (K.lite || !K.root) return;
  K.play(el('bfx-dim', true), [{ opacity: 0 }, { opacity: peak, offset: Math.min(0.35, 180 / ms) }, { opacity: peak, offset: 1 - Math.min(0.35, 300 / ms) }, { opacity: 0 }], { duration: ms, easing: 'linear' });
}
// дуга, выгнутая к середине экрана: летящее не уходит за край у крайних карт
const bow = (a, b, h, n = 9) => {
  const toCentre = innerWidth / 2 - (a.x + b.x) / 2 >= 0 ? 1 : -1, up = b.y < a.y ? 1 : -1;
  return K.arc(a, b, h * toCentre * up, n);
};
const live = (e) => !!e && e.isConnected;
// откуда пришёл удар, если бьющей на экране уже нет: со стороны середины арены
const boxOr = (from, d) => (live(from) ? K.box(from) : { x: d.x, y: d.y + (d.y < innerHeight / 2 ? 1 : -1) * d.h * 1.3, w: d.w, h: d.h });
const SHIVER = [{ transform: 'none' }, { transform: 'translateX(-3px) rotate(-1.2deg)', offset: 0.25 }, { transform: 'translateX(3px) rotate(1.2deg)', offset: 0.6 }, { transform: 'none' }];
const HOP = [{ transform: 'none' }, { transform: 'translateY(-5px) scale(1.05)', offset: 0.4 }, { transform: 'translateY(1px) scale(.99)', offset: 0.75 }, { transform: 'none' }];
// на сколько крупным показать удар заданной величины: доля Харизмы цели, которую он снял
const tier = (ratio) => (ratio < 0.1 ? 0.8 : ratio < 0.22 ? 1.1 : 1.45);

// Короткая подпись на косой плашке («−1 Вдохновение», «ещё ход»): встаёт штампом, стоит и уходит. Плашка скошена,
// надпись в ней прямая (skin.css .ux-ab-tag); у края экрана не уезжает за него — ширина оценкой по числу букв
// плашка-подпись ставится на саму карту, под числом Красоты: над картой — запасные соперника, корона капитана и
// строка с подписью хода
const onCard = (b) => b.top + Math.max(b.h * 0.24, 26);
function tag(x, y, text, tone, { dur = 1050, delay = 0, rise = -8 } = {}) {
  if (!K.layer) return;
  const e = document.createElement('div'), s = document.createElement('span');
  e.className = `ux-ab-tag ${tone}`;
  s.textContent = text;
  e.append(s);
  K.layer.append(e);
  const half = Math.min(innerWidth / 2 - 6, String(text).length * 4.3 + 16);
  const px = Math.max(half, Math.min(innerWidth - half, x));
  const tr = (py, k) => K.pos(px, py, `translate(-50%, -50%) skewX(-9deg) scale(${k})`);
  K.play(e, [
    { transform: tr(y + 3, 1.7), opacity: 0, easing: 'cubic-bezier(.2,.9,.3,1)' },
    { transform: tr(y, 0.94), opacity: 1, offset: 0.12, easing: 'ease-out' },
    { transform: tr(y, 1), opacity: 1, offset: 0.2 },
    { transform: tr(y + rise * 0.4, 1), opacity: 1, offset: 0.8, easing: 'ease-in' },
    { transform: tr(y + rise, 0.94), opacity: 0 },
  ], { duration: dur, delay, easing: 'linear' });
}
// бирка, которая повисает над картой и ждёт: через until мс падает в карту (drop — на сколько px) или рассыпается
function hang(x, y, text, tone, { delay = 0, until = 500, drop = 0 } = {}) {
  if (!K.layer) return;
  const e = document.createElement('div'), s = document.createElement('span');
  e.className = `ux-ab-tag ${tone}`;
  s.textContent = text;
  e.append(s);
  K.layer.append(e);
  const T = until + 130, tr = (py, k, r = 0) => K.pos(x, py, `translate(-50%, -50%) skewX(-9deg) rotate(${r}deg) scale(${k})`);
  K.play(e, [
    { transform: tr(y - 10, 1.5), opacity: 0, easing: 'cubic-bezier(.2,.9,.3,1)' },
    { transform: tr(y, 1), opacity: 1, offset: 110 / T },
    { transform: tr(y, 1), opacity: 1, offset: until / T, easing: 'cubic-bezier(.5,0,.9,.5)' },
    drop ? { transform: tr(y + drop, 0.5), opacity: 0 } : { transform: tr(y + 6, 0.9, 14), opacity: 0 },
  ], { duration: T, delay, easing: 'linear' });
}
// число, которое падает вниз, тускло-малиновое: своя Харизма, отданная за удар (урон по сопернице летит вверх)
function numberDown(unitEl, text) {
  if (!K.layer || !live(unitEl)) return;
  const b = K.box(unitEl), e = document.createElement('div');
  e.className = 'bfx-num ux-ab-self';
  e.textContent = text;
  K.layer.append(e);
  const tr = (py, k) => K.pos(b.x, py, `translate(-50%, -50%) scale(${k})`);
  K.play(e, [
    { transform: tr(b.y - 6, 0.3), opacity: 0, easing: 'cubic-bezier(.15,.9,.3,1)' },
    { transform: tr(b.y + 8, 1.25), opacity: 1, offset: 0.14 },
    { transform: tr(b.y + 14, 1), opacity: 1, offset: 0.28 },
    { transform: tr(b.y + 40, 1), opacity: 1, offset: 0.78, easing: 'ease-in' },
    { transform: tr(b.y + 60, 0.88), opacity: 0 },
  ], { duration: 950, easing: 'linear' });
}
// белый кадр по месту карты
function veilOn(b, peak = 0.9, ms = 150) {
  const v = el('bfx-veil');
  v.style.cssText = `width:${b.w}px;height:${b.h}px;margin:${-b.h / 2}px 0 0 ${-b.w / 2}px`;
  K.play(v, [{ transform: K.pos(b.x, b.y), opacity: peak }, { transform: K.pos(b.x, b.y), opacity: peak, offset: 0.4 }, { transform: K.pos(b.x, b.y), opacity: 0 }], { duration: ms, easing: 'linear' });
}
// Спрайт летит по точкам. face — картинка «головой вправо» поворачивается по касательной (back — сдвиг вдоль себя: голова
// в точке пути); spin — градусов за полёт; s0 → s1 — размер; offs — свои доли времени у точек; op(u) — своя прозрачность.
// Первый кадр прозрачный: спрайт с задержкой не висит на старте
function fly(name, w, h, pts, { dur, delay = 0, easing = 'cubic-bezier(.4,0,.8,.7)', face = false, back = 0, spin = 0, s0 = 0.6, s1 = 1, fade = false, offs = null, op = null } = {}) {
  if (!K.layer) return;
  const n = pts.length - 1;
  let prev = null;
  const frames = pts.map((p, i) => {
    let extra = spin ? `rotate(${Math.round((spin * i) / n)}deg) ` : '';
    if (face) {
      const q = pts[Math.min(i + 1, n)], o = pts[Math.max(i - 1, 0)];
      let a = Math.atan2(q.y - o.y, q.x - o.x);
      if (prev !== null) { while (a - prev > Math.PI) a -= 2 * Math.PI; while (prev - a > Math.PI) a += 2 * Math.PI; }
      prev = a;
      extra = `rotate(${a.toFixed(3)}rad) ${back ? `translateX(${back.toFixed(1)}px) ` : ''}`;
    }
    const f = { transform: K.pos(p.x, p.y, `${extra}scale(${(s0 + ((s1 - s0) * i) / n).toFixed(3)})`), opacity: op ? op(i / n) : i === 0 || (fade && i === n) ? 0 : 1 };
    if (offs) f.offset = offs[i];
    return f;
  });
  K.play(K.spr(name, 0, { w, h }), frames, { duration: dur, delay, easing });
}
// карта делает выпад к точке и возвращается: k — на сколько px, at — когда доходит, T — вся длина (мс)
function lunge(c, to, k = 22, at = 160, T = 520) {
  if (!live(c)) return;
  const a = K.box(c), L = Math.hypot(to.x - a.x, to.y - a.y) || 1, nx = (to.x - a.x) / L, ny = (to.y - a.y) / L;
  const tf = (d, s = 1) => `translate(${(nx * d).toFixed(1)}px, ${(ny * d).toFixed(1)}px) scale(${s})`;
  K.move(c, [
    { transform: 'none', easing: 'cubic-bezier(.3,0,.5,1)' },
    { transform: tf(-7, 0.97), offset: Math.max(0.05, (at - 60) / T) * 0.6, easing: 'cubic-bezier(.1,.9,.2,1)' },
    { transform: tf(k, 1.04), offset: at / T, easing: 'ease-out' },
    { transform: tf(k * 0.7, 1.02), offset: Math.min(0.9, (at + 120) / T), easing: 'cubic-bezier(.4,0,.3,1)' },
    { transform: 'none' },
  ], { duration: T, easing: 'linear' });
}
// узкая звезда на точке попадания: выскакивает, стоит паузу удара и вытягивается
function star4(at, size, rot = 0) {
  const dur = K.HITSTOP + 260;
  K.play(K.spr('ab-star4', size), [
    { transform: K.pos(at.x, at.y, `rotate(${rot}deg) scale(.3)`), opacity: 1, easing: 'cubic-bezier(.1,.9,.2,1)' },
    { transform: K.pos(at.x, at.y, `rotate(${rot + 6}deg) scale(1)`), opacity: 1, offset: 55 / dur, easing: 'linear' },
    { transform: K.pos(at.x, at.y, `rotate(${rot + 8}deg) scale(1.05, .9)`), opacity: 1, offset: (K.HITSTOP + 45) / dur, easing: 'ease-in' },
    { transform: K.pos(at.x, at.y, `rotate(${rot + 14}deg) scale(1.5, .5)`), opacity: 0 },
  ], { duration: dur, easing: 'linear' });
}
// росчерк на точке попадания (dir — зеркально)
function slash(at, name, size, dir = 1) {
  K.play(K.spr(name, size), [
    { transform: K.pos(at.x, at.y, `scale(${dir * 0.4}, .4)`), opacity: 1, easing: 'cubic-bezier(.1,.9,.2,1)' },
    { transform: K.pos(at.x, at.y, `scale(${dir}, 1)`), opacity: 1, offset: 0.2 },
    { transform: K.pos(at.x, at.y, `scale(${dir * 1.04}, 1.04)`), opacity: 1, offset: 0.5, easing: 'ease-in' },
    { transform: K.pos(at.x, at.y, `scale(${dir * 1.3}, 1.3)`), opacity: 0 },
  ], { duration: 360, easing: 'linear' });
}
// значок-спираль над картой: растерянность
function spiral(b) {
  const x = b.x + b.w * 0.25;
  K.play(K.spr('ab-spiral', 26), [
    { transform: K.pos(x, b.top - 4, 'scale(.3) rotate(0deg)'), opacity: 0 },
    { transform: K.pos(x, b.top - 12, 'scale(1) rotate(120deg)'), opacity: 1, offset: 0.25 },
    { transform: K.pos(x, b.top - 14, 'scale(1) rotate(300deg)'), opacity: 1, offset: 0.75 },
    { transform: K.pos(x, b.top - 18, 'scale(.8) rotate(380deg)'), opacity: 0 },
  ], { duration: 760, easing: 'linear' });
}
// зигзаг между двумя точками
function zig(a, b, dur) {
  const L = Math.hypot(b.x - a.x, b.y - a.y), mid = K.pos((a.x + b.x) / 2, (a.y + b.y) / 2, `rotate(${Math.atan2(b.y - a.y, b.x - a.x).toFixed(3)}rad)`);
  K.play(K.spr('ab-zig', 0, { w: L, h: Math.max(14, L * 0.14) }), [
    { transform: `${mid} scale(.2, 1)`, opacity: 0 },
    { transform: `${mid} scale(1, 1)`, opacity: 1, offset: 0.3 },
    { transform: `${mid} scale(1, -1)`, opacity: 1, offset: 0.62 },
    { transform: `${mid} scale(1.04, 1)`, opacity: 0 },
  ], { duration: dur, easing: 'linear' });
}
// полоса цвета роли от a к d: удар навыком или способностью, который отражают
function streak(role, a, d, delay = 0) {
  fly(role === 'star' ? 'ink-star' : role === 'rebel' ? 'ink-rebel' : 'ink-icon', 90, 13, K.arc(a, d, 0, 4), { dur: 170, delay, face: true, s0: 0.4 });
  return 170;
}
// прожектор: световой конус сверху, который поворачивается вокруг точки у подиума (deg — наклон)
const coneAt = (b, H, deg) => { const r = (deg * Math.PI) / 180; return K.pos(b.x + (H / 2) * Math.sin(r), b.bottom + 10 - (H / 2) * Math.cos(r), `rotate(${deg}deg)`); };

// Облегчённое попадание — для способностей, которые бьют несколько карт подряд или бьют часто. У полного (kit.impact)
// около тринадцати частей на карту: три удара внахлёст — сорок частей в кадре (замер стенда, «Звездопад»). Здесь
// четыре: белый кадр, «ёж», осколки, число; кольцо и тряску способность даёт сама. «Ослепительно» и последний удар
// боя — всегда полным. kind — цвет: star, rebel, icon, blood, white
function hitLite(to, from, { kind = 'star', dmg = '', crit = false, final = false, onImpact, power = 1 } = {}) {
  if (crit || final) { K.impact(to, from, { kind, dmg, crit, final, onImpact, power }); return; }
  if (!live(to)) { onImpact?.(); return; }
  const d = K.box(to), m = Math.max(d.w, d.h);
  onImpact?.();
  K.recoil(to, from, power);
  K.powAt({ x: d.x, y: d.y - d.h * 0.04 }, kind, m * (0.8 + power * 0.14));
  K.haptic('medium');
  K.later(K.HITSTOP, () => {
    if (!K.layer) return;
    if (!K.lite) K.debrisAt(d, kind, m * 1.5, false, 0, true);
    if (dmg && live(to)) K.number(to, dmg, 'dmg');
  });
}
// лечение пришло: светлое кольцо проходит по карте снизу вверх, карта подпрыгивает, «+N»
function mend(to, amt, onImpact) {
  onImpact?.();
  if (!K.layer || !live(to)) return;
  const d = K.box(to);
  K.play(K.spr('shock-muse', d.w * 1.5), [
    { transform: K.pos(d.x, d.bottom, 'scale(.5, .16)'), opacity: 0 },
    { transform: K.pos(d.x, d.bottom - d.h * 0.2, 'scale(1, .3)'), opacity: 1, offset: 0.25 },
    { transform: K.pos(d.x, d.top + d.h * 0.1, 'scale(.9, .26)'), opacity: 0.9, offset: 0.8 },
    { transform: K.pos(d.x, d.top - d.h * 0.05, 'scale(.7, .2)'), opacity: 0 },
  ], { duration: 440, easing: 'ease-out' });
  K.move(to, HOP, { duration: 340, easing: 'ease-out' });
  if (amt) K.number(to, amt, 'heal');
  K.haptic('light');
}
// щит лёг на карту: шестигранник опускается на неё и встаёт, «щит +N»
function shielded(to, text, onImpact) {
  if (!K.layer || !live(to)) { onImpact?.(); return; }
  const d = K.box(to), art = K.hasArt('skill-icon-shield'), W = d.w * 1.5, H = art ? W / 0.75 : W * 1.1;
  K.play(K.spr(art ? 'skill-icon-shield' : 'hex', 0, { w: W, h: H }), [
    { transform: K.pos(d.x, d.y - 16, 'scale(1.25)'), opacity: 0, easing: 'cubic-bezier(.2,.8,.3,1)' },
    { transform: K.pos(d.x, d.y, 'scale(.96)'), opacity: 1, offset: 0.32 },
    { transform: K.pos(d.x, d.y, 'scale(1)'), opacity: 0.85, offset: 0.7, easing: 'ease-in' },
    { transform: K.pos(d.x, d.y, 'scale(1.04)'), opacity: 0 },
  ], { duration: 520, easing: 'linear' });
  K.later(150, () => { onImpact?.(); if (K.layer && live(to) && text) K.number(to, text, 'shield'); });
}

// ---------------------------------------------------------------- применение (событие ability)
// У каждой: time(o) — через сколько мс событие отдаёт ход следующему (удару, сну, щиту…), run(el, o) — сама анимация.
// o — что нужно анимации; элементы приходят функциями и ищутся в момент начала (бой мог перерисовать поле):
// target, foes, allies, grab, drop, plate; next — события, которые идут следом за способностью (по ним видно вторую
// цель, величину удара, место упавшей); el(side, i) и slot(side, k) — карта бойца и место на подиуме; unit(side, i) —
// сам боец; side — чья способность. onImpact — способность повесила своё (яд, шипы, след): время time не раньше него.
const CAST = {
  // =================================================================== Муза
  // 5.1. Регенерация — росток. 0–150 у карты Музы зажигается нота, 150–450 летит к союзнице с лентой, 450 мягкая
  // вспышка; дальше событие лечения: кольцо снизу вверх и «+N», у нижнего края — росток
  regen: {
    time: () => 470,
    run(c, { target, onImpact }) {
      const t = target?.();
      if (!t) { onImpact?.(); return; }
      const a = K.box(c), d = K.box(t), from = { x: a.x + a.w * 0.3, y: a.top + a.h * 0.16 }, h = (a.x <= d.x ? -1 : 1) * 34, pts = K.arc(from, d, h, 8);
      lunge(c, d, 5, 150, 420);
      K.play(K.spr('inote-muse', 0, { w: 22, h: 26 }), [
        { transform: K.pos(from.x, from.y + 6, 'scale(.2)'), opacity: 0, easing: 'cubic-bezier(.2,.9,.3,1)' },
        { transform: K.pos(from.x, from.y, 'scale(1.15)'), opacity: 1, offset: 0.3, easing: 'cubic-bezier(.45,.05,.55,.95)' },
        ...pts.slice(1).map((p, i) => ({ transform: K.pos(p.x, p.y, `rotate(${Math.round(Math.sin(i * 1.3) * 18)}deg) scale(1)`), opacity: 1, offset: 0.33 + ((i + 1) / (pts.length - 1)) * 0.67 })),
      ], { duration: 450, easing: 'linear' });
      K.ribbon(from, d, h, COLOR.muse, 280, 150, true);
      K.later(450, () => {
        if (K.layer) K.htAt(d, 'muse', Math.hypot(d.w, d.h) * 1.3, { dur: 520, under: true });
        onImpact?.(); // росток у нижнего края — след
      });
    },
  },

  // 5.2. Очищение — волна чистой воды. 0–200 Муза разворачивается, 200–620 волна идёт по своему ряду слева направо и
  // смывает всё лишнее, на каждой карте блик; дальше события лечения: карты подпрыгивают одна за другой
  cleanse: {
    time: () => 620,
    run(c, { allies, onImpact }) {
      const bs = (allies?.() || []).filter(live).map(K.box).sort((p, q) => p.x - q.x);
      if (!bs.length) { onImpact?.(); return; }
      const x0 = bs[0].left, x1 = bs[bs.length - 1].right, y = bs[0].y, h = bs[0].h * 1.5, w = h * (200 / 260);
      K.move(c, [{ transform: 'none' }, { transform: 'rotate(-8deg) scale(1.04)', offset: 0.35 }, { transform: 'rotate(3deg)', offset: 0.7 }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
      K.play(K.spr('ab-wave', 0, { w, h }), [
        { transform: K.pos(x0 - w * 0.6, y, 'scale(.8)'), opacity: 0 },
        { transform: K.pos(x0 - w * 0.2, y, 'scale(1)'), opacity: 1, offset: 0.12 },
        { transform: K.pos(x1 + w * 0.1, y, 'scale(1)'), opacity: 1, offset: 0.88 },
        { transform: K.pos(x1 + w * 0.5, y, 'scale(.9)'), opacity: 0 },
      ], { duration: 440, delay: 190, easing: 'linear' });
      for (const b of bs) K.flareAt({ x: b.x + b.w * 0.3, y: b.top + b.h * 0.22 }, 36, 260, 250 + ((b.x - x0) / Math.max(1, x1 - x0)) * 340);
      K.later(420, () => onImpact?.()); // волна прошла середину ряда — яд, мишень и Смущение смыты
    },
  },

  // 5.3. Колыбельная — луна и три ноты. 150–650 ноты плывут к цели пологой волной, медленно; дальше событие сна:
  // по карте сверху вниз съезжает ночная вуаль
  lullaby: {
    time: () => 650,
    run(c, { target, onImpact }) {
      onImpact?.();
      const t = target?.();
      if (!t) return;
      const a = K.box(c), d = K.box(t), L = Math.hypot(d.x - a.x, d.y - a.y) || 1, nx = -(d.y - a.y) / L, ny = (d.x - a.x) / L;
      K.move(c, [{ transform: 'none' }, { transform: 'rotate(-4deg) translateY(3px)', offset: 0.4 }, { transform: 'none' }], { duration: 600, easing: 'ease-in-out' });
      for (let k = 0; k < 3; k++) {
        const pts = Array.from({ length: 9 }, (_, i) => { const u = i / 8, w = Math.sin(u * Math.PI * 2 + k * 1.2) * 12; return { x: a.x + (d.x - a.x) * u + nx * w, y: a.y - a.h * 0.3 * (1 - u) + (d.y - a.y) * u + ny * w }; });
        K.play(K.spr('inote-muse', 0, { w: 20, h: 24 }), pts.map((p, i) => ({ transform: K.pos(p.x, p.y, `rotate(${Math.round(Math.sin(i + k) * 14)}deg) scale(${i === 8 ? 0.6 : 1})`), opacity: i === 0 || i === 8 ? 0 : 1 })),
          { duration: 500, delay: 150 + k * 70, easing: 'cubic-bezier(.45,.05,.55,.95)' });
      }
    },
  },

  // 5.4. На бис — прожектор и выход на бис. 0–160 две искры у Музы, 160–340 прожектор поворачивается на союзницу,
  // 340–500 поклон-подскок; дальше она повторяет своё действие (за ней расходится двойник — abEcho)
  encore: {
    time: () => 480,
    run(c, { target, onImpact }) {
      onImpact?.();
      const t = target?.();
      if (!t) return;
      const a = K.box(c), d = K.box(t), H = d.bottom + 10, th = (a.x <= d.x ? -1 : 1) * 38;
      K.flareAt({ x: a.x - a.w * 0.3, y: a.top + a.h * 0.2 }, 40, 220);
      K.flareAt({ x: a.x + a.w * 0.3, y: a.top + a.h * 0.3 }, 40, 220, 90);
      K.play(K.spr('cone', 0, { w: d.w * 1.8, h: H }), [
        { transform: coneAt(d, H, th), opacity: 0, easing: 'cubic-bezier(.2,.8,.3,1)' },
        { transform: coneAt(d, H, 0), opacity: 0.62, offset: 0.24 },
        { transform: coneAt(d, H, 0), opacity: 0.55, offset: 0.7, easing: 'ease-in' },
        { transform: coneAt(d, H, 0), opacity: 0 },
      ], { duration: 760, delay: 150, easing: 'linear' });
      K.htAt(d, 'muse', Math.hypot(d.w, d.h) * 1.3, { dur: 520, delay: 300, under: true });
      K.later(330, () => { if (live(t)) K.move(t, HOP, { duration: 320, easing: 'ease-out' }); });
    },
  },

  // 5.5. Отравление — флакон духов с ядом. 0–140 заявка: флакон в руке, 140–440 летит по высокой дуге, 440–510
  // разбивается, 510–900 пятно расползается и уходит в потёки
  poison: {
    time: () => 900,
    run(c, { target, onImpact }) {
      const t = target?.();
      if (!t) { onImpact?.(); return; }
      const a = K.box(c), d = K.box(t), dir = d.y < a.y ? -1 : 1;
      K.move(c, [{ transform: 'none' }, { transform: `translateY(${-dir * 7}px) rotate(-4deg) scale(.97)`, offset: 0.27 }, { transform: `translateY(${dir * 9}px) rotate(3deg)`, offset: 0.46 }, { transform: 'none' }], { duration: 520, easing: 'ease-out' });
      const from = { x: a.x + a.w * 0.26, y: a.y - dir * a.h * 0.12 }, to = { x: d.x, y: d.y + d.h * 0.1 };
      const pts = bow(from, to, 62), T = 440, at = (ms) => ms / T;
      K.play(K.spr('ab-vial', 0, { w: 32, h: 44 }), [
        { transform: K.pos(from.x, from.y + dir * 8, 'rotate(-20deg) scale(.2)'), opacity: 0, easing: 'cubic-bezier(.2,.9,.3,1)' },
        { transform: K.pos(from.x, from.y - dir * 3, 'rotate(-26deg) scale(1.12)'), opacity: 1, offset: at(90), easing: 'ease-in-out' },
        { transform: K.pos(from.x, from.y, 'rotate(-20deg) scale(1)'), opacity: 1, offset: at(140), easing: 'cubic-bezier(.35,0,.8,.75)' },
        ...pts.slice(1).map((p, i) => ({ transform: K.pos(p.x, p.y, `rotate(${Math.round(((i + 1) / (pts.length - 1)) * 500 - 20)}deg) scale(1)`), opacity: 1, offset: at(140 + ((i + 1) / (pts.length - 1)) * 300), easing: 'linear' })),
      ], { duration: T, easing: 'linear' });
      K.later(440, () => {
        if (!K.layer) return;
        const m = Math.max(d.w, d.h), v = d.h / 150;
        if (live(t)) K.recoil(t, from, 0.7);
        K.powAt(to, 'poison', m * 0.82);
        K.haptic('medium');
        K.later(K.HITSTOP, () => {
          if (!K.layer) return;
          if (!K.lite) K.debrisAt(to, 'glass', m * 1.3);
          K.shockAt(to, 'poison', { size: m * 0.95, dur: 420 });
          // пятно расползается по нижней трети карты…
          K.play(K.spr('ab-blot', 0, { w: d.w * 0.98, h: d.w * 0.82 }), [
            { transform: K.pos(to.x, to.y, 'scale(.25)'), opacity: 0.96 },
            { transform: K.pos(to.x, d.bottom - d.h * 0.22, 'scale(1)'), opacity: 0.96, offset: 0.5, easing: 'ease-in' },
            { transform: K.pos(to.x, d.bottom - d.h * 0.1, 'scale(1.06, .5)'), opacity: 0 },
          ], { duration: 420, easing: 'cubic-bezier(.2,.7,.3,1)' });
          // …и стекает в потёки у нижней кромки: они дорастают ровно до места, где дальше лежит след
          const bh = DRIP_H * v;
          K.play(K.spr('ab-drips', 0, { w: d.w, h: bh }), [
            { transform: K.pos(d.x, d.bottom - bh * 0.075, 'scaleY(.15)'), opacity: 0 },
            { transform: K.pos(d.x, d.bottom - bh * 0.075, 'scaleY(.15)'), opacity: 1, offset: 0.3, easing: 'cubic-bezier(.3,.6,.3,1)' },
            { transform: K.pos(d.x, d.bottom - bh * 0.56, 'scaleY(1.12)'), opacity: 1, offset: 0.72, easing: 'ease-in-out' },
            { transform: K.pos(d.x, d.bottom - bh * 0.5, 'scaleY(1)'), opacity: 1, offset: 0.86 },
            { transform: K.pos(d.x, d.bottom - bh * 0.5, 'scaleY(1)'), opacity: 1 },
          ], { duration: 420, easing: 'linear' });
        });
      });
      K.later(880, () => onImpact?.()); // след встаёт туда, где только что были потёки (потёки уходят в 930)
    },
  },

  // 5.6. Эпидемия — ядовитый туман по подиуму. 180–900 низкое облако катится вдоль ряда соперниц; карта, которую оно
  // накрыло, вздрагивает, на ней остаются потёки; 900–1100 облако редеет и уходит вверх
  plague: {
    time: () => 900,
    run(c, { foes, onImpact }) {
      const row = (foes?.() || []).filter((e) => live(e) && !e.classList.contains('ux-away')).map((e) => [e, K.box(e)]).sort((p, q) => p[1].x - q[1].x);
      if (!row.length) { onImpact?.(); return; }
      const a = K.box(c), b0 = row[0][1], x0 = b0.left, x1 = row[row.length - 1][1].right, y = b0.y + b0.h * 0.16, cw = b0.w * 1.7, ch = cw * (170 / 320);
      K.move(c, [{ transform: 'none' }, { transform: 'rotate(5deg) scale(1.05)', offset: 0.3 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
      if (!K.lite) K.puffAt({ x: a.x, y: a.top + a.h * 0.2 }, a.x < innerWidth / 2 ? 1 : -1, 40);
      K.play(K.spr('ab-cloud', 0, { w: cw, h: ch }), [
        { transform: K.pos(x0 - cw * 0.6, y, 'scale(.7)'), opacity: 0 },
        { transform: K.pos(x0 - cw * 0.15, y, 'scale(1)'), opacity: 0.95, offset: 0.14 },
        { transform: K.pos(x1 + cw * 0.05, y, 'scale(1.05)'), opacity: 0.95, offset: 0.76, easing: 'ease-out' },
        { transform: K.pos(x1 + cw * 0.2, y - 22, 'scale(1.25)'), opacity: 0 },
      ], { duration: 940, delay: 180, easing: 'linear' });
      for (const [e, d] of row) {
        const at = 320 + ((d.x - b0.x) / Math.max(1, x1 - x0)) * 400, bh = (DRIP_H * d.h) / 150, dur = 930 - at;
        K.later(at, () => { if (live(e)) K.move(e, SHIVER, { duration: 280, easing: 'ease-out' }); });
        K.play(K.spr('ab-drips', 0, { w: d.w, h: bh }), [
          { transform: K.pos(d.x, d.bottom - bh * 0.075, 'scaleY(.15)'), opacity: 0 },
          { transform: K.pos(d.x, d.bottom - bh * 0.075, 'scaleY(.15)'), opacity: 1, offset: 60 / dur, easing: 'cubic-bezier(.3,.6,.3,1)' },
          { transform: K.pos(d.x, d.bottom - bh * 0.5, 'scaleY(1)'), opacity: 1, offset: 260 / dur },
          { transform: K.pos(d.x, d.bottom - bh * 0.5, 'scaleY(1)'), opacity: 1 },
        ], { duration: dur, delay: at, easing: 'linear' });
      }
      K.later(880, () => onImpact?.());
    },
  },

  // 5.7. Двойное исцеление — дуэт. 0–150 над Музой две ноты, 150–480 две ленты расходятся буквой V к двум раненым,
  // 480 обе карты вспыхивают, между ними — нить «в унисон»; дальше два события лечения разом
  heal2: {
    time: () => 480,
    run(c, { next, el: at, side, onImpact }) {
      onImpact?.();
      const bs = next.filter((x) => x.t === 'heal').slice(0, 2).map((x) => at(side, x.ti)).filter(live).map(K.box);
      if (!bs.length) return;
      const a = K.box(c);
      K.move(c, [{ transform: 'none' }, { transform: 'translateY(-4px) scale(1.04)', offset: 0.3 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
      bs.forEach((d, k) => {
        const from = { x: a.x + (k ? 9 : -9), y: a.top + a.h * 0.1 }, h = (k ? 1 : -1) * 30, pts = K.arc(from, d, h, 7);
        K.ribbon(from, d, h, COLOR.muse, 300, 150, true);
        K.play(K.spr('inote-muse', 0, { w: 20, h: 24 }), [
          { transform: K.pos(from.x, from.y + 6, 'scale(.2)'), opacity: 0, easing: 'cubic-bezier(.2,.9,.3,1)' },
          { transform: K.pos(from.x, from.y, 'scale(1.1)'), opacity: 1, offset: 0.3, easing: 'cubic-bezier(.45,.05,.55,.95)' },
          ...pts.slice(1).map((p, i) => ({ transform: K.pos(p.x, p.y, 'scale(1)'), opacity: 1, offset: 0.33 + ((i + 1) / (pts.length - 1)) * 0.67 })),
        ], { duration: 480, easing: 'linear' });
      });
      K.later(480, () => {
        if (!K.layer) return;
        for (const d of bs) K.htAt(d, 'muse', Math.hypot(d.w, d.h) * 1.2, { dur: 480, under: true });
        if (bs.length > 1) K.ribbon(bs[0], bs[1], 14, COLOR.muse, 110, 0, true);
      });
    },
  },

  // 5.8. Вампиризм — забрала чужое, отдала своим. 0–140 заявка, 140–320 малиновый лепесток-клинок бьёт по прямой;
  // дальше удар (HIT) и лечение: струйка капель летит к раненой союзнице и на полпути из малиновой становится мятной
  vampire: {
    time: () => 320,
    run(c, { target, onImpact }) {
      onImpact?.();
      const t = target?.();
      if (!t) return;
      const a = K.box(c), d = K.box(t);
      lunge(c, d, 14, 250, 520);
      fly('ab-petal', 74, 26, K.arc(a, d, 0, 4), { dur: 180, delay: 140, face: true, s0: 0.5 });
    },
  },

  // 5.9. Обмен жизнью — две нити жизни скрестились. После вставки арена темнеет; 0–420 от своей раненой тянется мятная
  // нить, от соперницы — сиреневая, 560 вспышка в точке встречи; дальше событие обмена: обе карты переворачиваются
  lifeswap: {
    time: () => 600,
    run(c, { target, next, el: at, onImpact }) {
      onImpact?.();
      const ev = next.find((x) => x.t === 'lifeswap'), t = target?.(), m = ev ? at(ev.s, ev.u) : null;
      if (!live(t) || !live(m)) return;
      const A = K.box(m), B = K.box(t), mid = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
      dim(0.62, 1500);
      K.haloAt(K.box(c), 'muse', 1300);
      K.ribbon(A, mid, 26, COLOR.muse, 420, 0, true);
      K.ribbon(B, mid, 26, COLOR.rebel, 420, 0, true);
      K.later(560, () => { if (K.layer) { K.flareAt(mid, 84, 320); K.shockAt(mid, 'muse', { size: 110, dur: 420 }); } });
    },
  },

  // 5.10. Воскрешение — свет рампы возвращает её на подиум. После вставки арена темнеет; 0–300 на её место падает
  // столб света, 300–800 в нём снизу поднимается белый силуэт; дальше событие возвращения: цвет заливает силуэт
  revive: {
    time: () => 800,
    run(c, { next, slot, allies, onImpact }) {
      onImpact?.();
      const ev = next.find((x) => x.t === 'revive'), place = ev && ev.slot >= 0 ? slot(ev.s, ev.slot) : null, sib = (allies?.() || []).filter(live)[0];
      if (!place || !sib) return;
      const r = place.getBoundingClientRect(), s = K.box(sib), d = { x: r.left + r.width / 2, y: s.y, w: s.w, h: s.h, top: s.top, bottom: s.bottom };
      const H = d.bottom + 10;
      dim(0.62, 1700);
      K.haloAt(K.box(c), 'muse', 1400);
      K.play(K.spr('cone', 0, { w: d.w * 1.9, h: H }), [
        { transform: K.pos(d.x, H / 2, 'scaleY(.05)'), opacity: 0, easing: 'cubic-bezier(.2,.8,.3,1)' },
        { transform: K.pos(d.x, H / 2, 'scaleY(1)'), opacity: 0.8, offset: 0.2 },
        { transform: K.pos(d.x, H / 2, 'scaleY(1)'), opacity: 0.7, offset: 0.82, easing: 'ease-in' },
        { transform: K.pos(d.x, H / 2, 'scaleY(1)'), opacity: 0 },
      ], { duration: 1500, easing: 'linear' });
      K.htAt(d, 'muse', Math.hypot(d.w, d.h) * 1.5, { dur: 900, delay: 200, under: true });
      K.riseAt(d, 'muse', { dur: 1000, delay: 300 });
      const v = el('bfx-veil');
      v.style.cssText = `width:${d.w}px;height:${d.h}px;margin:${-d.h / 2}px 0 0 ${-d.w / 2}px`;
      K.play(v, [
        { transform: K.pos(d.x, d.y + d.h * 0.45, 'scale(.9, .3)'), opacity: 0 },
        { transform: K.pos(d.x, d.y + d.h * 0.12, 'scale(.96, .8)'), opacity: 0.75, offset: 0.6, easing: 'ease-out' },
        { transform: K.pos(d.x, d.y, 'scale(1)'), opacity: 0.92 },
      ], { duration: 520, delay: 300, easing: 'linear' });
    },
  },

  // =================================================================== Звезда
  // 6.1. Двойной удар — раз-два. 0–140 замах; дальше два удара (HIT): малая комета по одной дуге, большая — по другой
  double: {
    time: () => 140,
    run(c, { target, onImpact }) {
      onImpact?.();
      const t = target?.();
      if (t) lunge(c, K.box(t), 12, 200, 760);
    },
  },

  // 6.2. Ва-банк — сжигает себя ради удара. 0–220 карта вспыхивает золотом, по рамке пробегает малиновая трещина;
  // дальше удар (HIT) тяжёлой кометой и плата своей Харизмой: число падает вниз
  allin: {
    time: () => 220,
    run(c, { target, onImpact }) {
      onImpact?.();
      const a = K.box(c), t = target?.();
      K.htAt(a, 'star', Math.hypot(a.w, a.h) * 1.4, { dur: 520, under: true });
      K.play(K.spr('ab-crack-r', 0, { w: a.w * 1.06, h: a.h * 1.04 }), [
        { transform: K.pos(a.x, a.y, 'scale(1.1)'), opacity: 0 },
        { transform: K.pos(a.x, a.y, 'scale(1)'), opacity: 1, offset: 0.2 },
        { transform: K.pos(a.x, a.y, 'scale(1)'), opacity: 1, offset: 0.75, easing: 'ease-in' },
        { transform: K.pos(a.x, a.y, 'scale(1.03)'), opacity: 0 },
      ], { duration: 620, easing: 'linear' });
      if (t) lunge(c, K.box(t), 16, 300, 640);
    },
  },

  // 6.3. Пробивной удар — шпилька насквозь. 0–160 тонкая золотая линия-прицел; дальше удар (HIT): игла по прямой
  pierce: {
    time: () => 160,
    run(c, { target, onImpact }) {
      onImpact?.();
      const t = target?.();
      if (!t) return;
      const a = K.box(c), d = K.box(t), mid = K.pos((a.x + d.x) / 2, (a.y + d.y) / 2, `rotate(${Math.atan2(d.y - a.y, d.x - a.x).toFixed(3)}rad)`);
      K.play(K.spr('ink-star', 0, { w: Math.hypot(d.x - a.x, d.y - a.y), h: 5 }), [
        { transform: `${mid} scaleX(.05)`, opacity: 0 },
        { transform: `${mid} scaleX(1)`, opacity: 0.9, offset: 0.4 },
        { transform: `${mid} scaleX(1)`, opacity: 0.7, offset: 0.75 },
        { transform: `${mid} scaleX(1)`, opacity: 0 },
      ], { duration: 420, easing: 'ease-out' });
      lunge(c, d, 12, 190, 520);
    },
  },

  // 6.4. Ослепление — вспышка камеры в лицо. 0–150 у карты Звезды четыре уголка видоискателя, 150–240 рамка прыгает
  // на цель; дальше удар (HIT): белый кадр дольше обычного; на карте остаётся косой блик
  blind: {
    time: () => 240,
    run(c, { target, onImpact }) {
      const t = target?.();
      if (!t) { onImpact?.(); return; }
      const a = K.box(c), d = K.box(t), T = 620;
      K.play(K.spr('ab-finder', 0, { w: a.w * 1.1, h: a.h * 1.08 }), [
        { transform: K.pos(a.x, a.y, 'scale(1.3)'), opacity: 0, easing: 'cubic-bezier(.2,.9,.3,1)' },
        { transform: K.pos(a.x, a.y, 'scale(1)'), opacity: 1, offset: 110 / T },
        { transform: K.pos(a.x, a.y, 'scale(1)'), opacity: 1, offset: 150 / T, easing: 'cubic-bezier(.5,0,.2,1)' },
        { transform: K.pos(d.x, d.y, 'scale(1.06)'), opacity: 1, offset: 240 / T },
        { transform: K.pos(d.x, d.y, 'scale(1)'), opacity: 1, offset: 480 / T, easing: 'ease-in' },
        { transform: K.pos(d.x, d.y, 'scale(1.12)'), opacity: 0 },
      ], { duration: T, easing: 'linear' });
      K.later(240, () => onImpact?.()); // блик — след на карте
    },
  },

  // 6.5. Взмах веера — веер режет дугой. 0–140 у карты раскрывается веер, 140–480 серп-волна идёт по дуге через обе
  // цели; удары (HIT) — когда серп проходит карту; в конце веер щёлкает и складывается
  fan: {
    time: () => 310,
    run(c, { target, next, el: at, onImpact }) {
      onImpact?.();
      const t = target?.();
      if (!t) return;
      const hits = next.filter((x) => x.t === 'abhit'), t2 = hits[1] ? at(hits[1].d, hits[1].ti) : null;
      const a = K.box(c), d1 = K.box(t), d2 = live(t2) ? K.box(t2) : null, up = d1.y < a.y ? -1 : 1;
      const fy = a.y + up * a.h * 0.42, fw = a.w * 1.5, fh = fw * (150 / 220), turn = up < 0 ? 0 : 180;
      K.play(K.spr('ab-fan', 0, { w: fw, h: fh }), [
        { transform: K.pos(a.x, fy, `rotate(${turn}deg) scale(.15, .6)`), opacity: 0, easing: 'cubic-bezier(.2,.9,.3,1)' },
        { transform: K.pos(a.x, fy, `rotate(${turn}deg) scale(1.06, 1)`), opacity: 1, offset: 0.2 },
        { transform: K.pos(a.x, fy, `rotate(${turn}deg) scale(1)`), opacity: 1, offset: 0.68, easing: 'cubic-bezier(.6,0,.9,.4)' },
        { transform: K.pos(a.x, fy, `rotate(${turn}deg) scale(.12, .8)`), opacity: 1, offset: 0.86 },
        { transform: K.pos(a.x, fy, `rotate(${turn}deg) scale(.1, .7)`), opacity: 0 },
      ], { duration: 700, easing: 'linear' });
      // серп: от веера к выбранной цели (к 310-й мс), от неё — ко второй (к 480-й) и чуть дальше
      const p1 = K.arc({ x: a.x, y: fy }, d1, 26, 6), end = d2 || { x: d1.x - up * 0, y: d1.y + up * d1.h * 0.5 };
      const p2 = K.arc(d1, end, d2 ? (d2.x > d1.x ? 1 : -1) * up * 22 : 0, 6).slice(1), T = 400;
      const offs = [...p1.map((_, i) => ((i / 5) * 170) / T), ...p2.map((_, i) => (170 + ((i + 1) / 5) * (d2 ? 170 : 90)) / T)];
      const pts = [...p1, ...p2];
      if (!d2) { pts.push(end); offs.push(1); } else { pts.push({ x: d2.x + (d2.x - d1.x) * 0.25, y: d2.y + (d2.y - d1.y) * 0.25 + up * 20 }); offs.push(1); }
      fly('ab-crescent', d1.w * 0.6, d1.w, pts, { dur: T, delay: 140, face: true, s0: 0.6, s1: 1.1, fade: true, offs, easing: 'linear' });
    },
  },

  // 6.6. Добивание — затвор, последний кадр. 0–160 видоискатель на цели (красный, если добивает), 160–280 шесть
  // лепестков затвора смыкаются на карте; дальше удар (HIT): добила — карта застывает фотографией, и Звезда ходит ещё
  execute: {
    time: () => 280,
    run(c, { target, next, onImpact }) {
      onImpact?.();
      const t = target?.();
      if (!t) return;
      const kill = !!next.find((x) => x.t === 'abhit')?.exec, d = K.box(t), m = Math.max(d.w, d.h);
      K.play(K.spr(kill ? 'ab-finder-r' : 'ab-finder', 0, { w: d.w * 1.1, h: d.h * 1.08 }), [
        { transform: K.pos(d.x, d.y, 'scale(1.5)'), opacity: 0, easing: 'cubic-bezier(.2,.9,.3,1)' },
        { transform: K.pos(d.x, d.y, 'scale(1)'), opacity: 1, offset: 0.26 },
        { transform: K.pos(d.x, d.y, 'scale(1)'), opacity: 1, offset: 0.72 },
        { transform: K.pos(d.x, d.y, 'scale(.94)'), opacity: 0 },
      ], { duration: 520, easing: 'linear' });
      // не добивает — затвор смыкается наполовину и раскрывается
      K.play(K.spr('ab-shutter', m * 1.25), [
        { transform: K.pos(d.x, d.y, 'scale(1.9) rotate(-70deg)'), opacity: 0, easing: 'cubic-bezier(.5,0,.3,1)' },
        { transform: K.pos(d.x, d.y, `scale(${kill ? 1 : 1.35}) rotate(0deg)`), opacity: kill ? 0.96 : 0.8, offset: 0.4 },
        { transform: K.pos(d.x, d.y, `scale(${kill ? 1 : 1.35}) rotate(0deg)`), opacity: kill ? 0.96 : 0.8, offset: 0.62, easing: 'ease-in' },
        { transform: K.pos(d.x, d.y, 'scale(2) rotate(40deg)'), opacity: 0 },
      ], { duration: 300, delay: 160, easing: 'linear' });
      lunge(c, d, 10, 240, 560);
    },
  },

  // 6.7. Снайпер — прицел и один выстрел. 0–220 от Звезды к цели тянется линия (цель бывает и в запасе), 220–420
  // кольцо прицела сжимается и поворачивается, 420–540 пауза; дальше выстрел (HIT), прицел разлетается
  sniper: {
    time: () => 540,
    run(c, { target, onImpact }) {
      onImpact?.();
      const t = target?.();
      if (!t) return;
      const a = K.box(c), d = K.box(t), mid = K.pos((a.x + d.x) / 2, (a.y + d.y) / 2, `rotate(${Math.atan2(d.y - a.y, d.x - a.x).toFixed(3)}rad)`);
      K.play(K.spr('ink-star', 0, { w: Math.hypot(d.x - a.x, d.y - a.y), h: 4 }), [
        { transform: `${mid} scaleX(.05)`, opacity: 0, easing: 'ease-out' },
        { transform: `${mid} scaleX(1)`, opacity: 0.85, offset: 0.3 },
        { transform: `${mid} scaleX(1)`, opacity: 0.85, offset: 0.82 },
        { transform: `${mid} scaleX(1)`, opacity: 0 },
      ], { duration: 720, easing: 'linear' });
      K.play(K.spr('ab-scope', Math.max(46, Math.max(d.w, d.h) * 0.95)), [
        { transform: K.pos(d.x, d.y, 'scale(1.6) rotate(-90deg)'), opacity: 0, easing: 'cubic-bezier(.3,0,.2,1)' },
        { transform: K.pos(d.x, d.y, 'scale(1) rotate(0deg)'), opacity: 1, offset: 200 / 520 },
        { transform: K.pos(d.x, d.y, 'scale(1) rotate(0deg)'), opacity: 1, offset: 390 / 520, easing: 'ease-out' },
        { transform: K.pos(d.x, d.y, 'scale(1.7) rotate(20deg)'), opacity: 0 },
      ], { duration: 520, delay: 220, easing: 'linear' });
      K.move(c, [{ transform: 'none' }, { transform: 'scale(.97) translateY(2px)', offset: 0.3 }, { transform: 'scale(.97) translateY(2px)', offset: 0.75 }, { transform: 'scale(1.04)', offset: 0.85 }, { transform: 'none' }], { duration: 720, easing: 'linear' });
    },
  },

  // 6.8. Метеор, часть первая — обещание. Звезда указывает вверх, золотая искра улетает за верхний край; на подиуме
  // под целью появляется пунктирный круг. Падение — abMeteor, в начале её следующего хода
  meteor: {
    time: () => 520,
    run(c, { target, onImpact }) {
      const a = K.box(c), side = a.x < innerWidth / 2 ? 1 : -1, from = { x: a.x, y: a.top }, up = { x: a.x + side * 46, y: -40 };
      K.move(c, [{ transform: 'none' }, { transform: 'translateY(-8px) scale(1.06)', offset: 0.35 }, { transform: 'none' }], { duration: 480, easing: 'ease-out' });
      fly('star-star', 30, 30, K.arc(from, up, side * 30, 6), { dur: 340, delay: 60, spin: 240, s0: 0.5 });
      K.ribbon(from, up, side * 30, COLOR.star, 300, 60, true);
      const t = target?.();
      K.later(420, () => {
        onImpact?.(); // круг на подиуме — след
        if (K.layer && live(t)) { const d = K.box(t); K.shockAt({ x: d.x, y: d.bottom + 6 }, 'star', { from: 0.3, to: 1, size: d.w * 1.3, dur: 420, flat: 0.25 }); }
      });
    },
  },

  // 6.9. Звёздный час — все прожекторы на неё. 150–600 три луча один за другим сходятся на карте Звезды, 600 вокруг
  // карты встаёт золотая кайма (след до конца хода)
  starhour: {
    time: () => 640,
    run(c, { onImpact }) {
      const a = K.box(c), H = a.bottom + 10;
      [-24, 24, 0].forEach((th, k) => {
        K.play(K.spr('cone', 0, { w: a.w * 1.5, h: H }), [
          { transform: coneAt(a, H, th * 2.2), opacity: 0, easing: 'cubic-bezier(.2,.8,.3,1)' },
          { transform: coneAt(a, H, th), opacity: 0.5, offset: 0.3 },
          { transform: coneAt(a, H, th), opacity: 0.45, offset: 0.75, easing: 'ease-in' },
          { transform: coneAt(a, H, th * 0.6), opacity: 0 },
        ], { duration: 640, delay: 150 + k * 140, easing: 'linear' });
      });
      K.move(c, [{ transform: 'none' }, { transform: 'translateY(-6px) scale(1.07)', offset: 0.55 }, { transform: 'none' }], { duration: 700, easing: 'ease-out' });
      K.later(600, () => {
        onImpact?.();
        if (!K.layer) return;
        K.shockAt(a, 'star', { from: 0.6, to: 1.35, size: Math.max(a.w, a.h), dur: 460 });
        K.flareAt({ x: a.x + a.w * 0.4, y: a.top + a.h * 0.1 }, 56, 280);
        K.haptic('medium');
      });
    },
  },

  // 6.10. Звездопад — небо падает на подиум. После вставки арена темнеет; поле мелких звёзд проносится по диагонали
  // через ряд соперниц; с 220-й мс — удары (abhit): по комете на карту, шаг — её полёт; в конце общее кольцо на весь
  // ряд и тряска
  starfall: {
    time: () => 220,
    run(c, { foes, next, onImpact }) {
      const row = (foes?.() || []).filter(live);
      onImpact?.();
      if (!row.length) return;
      const bs = row.map(K.box), x0 = Math.min(...bs.map((b) => b.left)), x1 = Math.max(...bs.map((b) => b.right)), y = bs[0].y, W = x1 - x0, cx = (x0 + x1) / 2;
      const hits = HIT.starfall.gap() * (next.filter((x) => x.t === 'abhit').length || row.length), all = 220 + hits;
      dim(0.68, all + 560);
      const a = K.box(c);
      K.move(c, [
        { transform: 'none', easing: 'cubic-bezier(.2,.8,.3,1)' },
        { transform: 'translateY(-10px) scale(1.08)', offset: 180 / (all + 300), easing: 'linear' },
        { transform: 'translateY(-6px) scale(1.05)', offset: all / (all + 300), easing: 'ease-in-out' },
        { transform: 'none' },
      ], { duration: all + 300, easing: 'linear' });
      K.haloAt(a, 'star', all + 400);
      // поле мелких звёзд: проходит над рядом соперниц и гаснет, не доходя до своих карт
      const fw = W * 1.3, fh = fw * 0.66;
      K.play(K.spr('ab-starfield', 0, { w: fw, h: fh }), [
        { transform: K.pos(cx - fw * 0.42, y - fh * 0.62), opacity: 0 },
        { transform: K.pos(cx - fw * 0.12, y - fh * 0.2), opacity: 1, offset: 0.45 },
        { transform: K.pos(cx + fw * 0.16, y + fh * 0.2), opacity: 0 },
      ], { duration: 440, easing: 'linear' });
      K.later(all + 40, () => {
        if (!K.layer) return;
        K.shockAt({ x: cx, y }, 'star', { from: 0.3, to: 1.25, size: W * 1.15, dur: 560, flat: 0.42 });
        K.shake(8, 380);
        K.haptic('heavy');
      });
    },
  },

  // =================================================================== Икона
  // 7.1. Удар щитом — таран. 0–140 перед картой выскакивает шестигранный щит, 140–360 карта вместе со щитом идёт на
  // соперницу — тяжело, с разгоном; удар (HIT) — широкий плоский «ёж»; щит возвращается и ложится на карту Иконы
  bash: {
    time: () => 360,
    run(c, { target, onImpact }) {
      onImpact?.();
      const t = target?.();
      if (!t) return;
      const a = K.box(c), d = K.box(t), L = Math.hypot(d.x - a.x, d.y - a.y) || 1, nx = (d.x - a.x) / L, ny = (d.y - a.y) / L;
      const reach = Math.max(16, L - d.h), T = 760, art = K.hasArt('skill-icon-shield'), W = a.w * 1.5, H = art ? W / 0.75 : W * 1.1;
      const P = (k, extra) => K.pos(a.x + nx * k, a.y + ny * k, extra), tf = (k, s = 1) => `translate(${(nx * k).toFixed(1)}px, ${(ny * k).toFixed(1)}px) scale(${s})`;
      K.play(K.spr(art ? 'skill-icon-shield' : 'hex', 0, { w: W, h: H }), [
        { transform: P(0, 'scale(.5)'), opacity: 0, easing: K.SPRING },
        { transform: P(10, 'scale(1)'), opacity: 1, offset: 140 / T, easing: 'cubic-bezier(.6,0,.9,.5)' },
        { transform: P(reach + 14, 'scale(1.04)'), opacity: 1, offset: 360 / T, easing: 'linear' },
        { transform: P(reach + 8, 'scale(1)'), opacity: 1, offset: 440 / T, easing: 'cubic-bezier(.3,0,.3,1)' },
        { transform: P(0, 'scale(.92)'), opacity: 0.9, offset: 700 / T, easing: 'ease-in' },
        { transform: P(0, 'scale(.8)'), opacity: 0 },
      ], { duration: T, easing: 'linear' });
      K.move(c, [
        { transform: 'none', easing: 'ease-out' },
        { transform: tf(-8, 0.97), offset: 140 / T, easing: 'cubic-bezier(.6,0,.9,.5)' },
        { transform: tf(reach, 1.03), offset: 360 / T, easing: 'linear' },
        { transform: tf(reach - 6), offset: 440 / T, easing: 'cubic-bezier(.3,0,.3,1)' },
        { transform: 'none', offset: 700 / T },
        { transform: 'none' },
      ], { duration: T, easing: 'linear' });
    },
  },

  // 7.2. Шипы — рамка в шипах. 0–140 щит перед картой, 140–480 шипы выстреливают по рамке по часовой стрелке: левая
  // сторона, верхние углы, правая; дальше событие провокации: «взгляды» и «щит +N» (сам щит уже стоит — battle-fx taunt с bare)
  thorns: {
    time: () => 480,
    run(c, { onImpact }) {
      const b = K.box(c), W = b.w * 1.7, H = W / 0.75, art = K.hasArt('skill-icon-shield');
      K.play(K.spr(art ? 'skill-icon-shield' : 'hex', W, { w: art ? W : Math.max(b.w, b.h * 0.9) * 1.25, h: art ? H : Math.max(b.w, b.h * 0.9) * 1.37 }), [
        { transform: K.pos(b.x, b.y, 'scale(.5)'), opacity: 0, easing: K.SPRING },
        { transform: K.pos(b.x, b.y, 'scale(1)'), opacity: 1, offset: 0.16 },
        { transform: K.pos(b.x, b.y, 'scale(1)'), opacity: 0.9, offset: 0.78, easing: 'ease-in' },
        { transform: K.pos(b.x, b.y, 'scale(1.05)'), opacity: 0 },
      ], { duration: 900, easing: 'linear' });
      K.move(c, [{ transform: 'none' }, { transform: 'scale(.95, .97)', offset: 0.18 }, { transform: 'scale(1.05)', offset: 0.5 }, { transform: 'none' }], { duration: 520, easing: 'ease-out' });
      // три полосы шипов — в тех же местах, что у следа: выстреливают изнутри наружу и стоят, пока их не сменит след
      const u = b.w / 100, v = b.h / 150, END = 500;
      const sides = [
        ['ab-thorn-r', b.left - 4 * u, b.y, 24 * u, 150 * v, 9, 0, 'rotate(180deg)'], // левая: правая, повёрнутая на 180°
        ['ab-thorn-t', b.x, b.top + 2 * v, 124 * u, 28 * v, 0, 9, ''], // пара на верхних углах
        ['ab-thorn-r', b.left + 104 * u, b.y, 24 * u, 150 * v, -9, 0, ''],
      ];
      sides.forEach(([name, x, y, w, h, dx, dy, turn], k) => {
        const start = 140 + k * 60, dur = END - start;
        K.play(K.spr(name, 0, { w, h }), [
          { transform: K.pos(x + dx, y + dy, `${turn} scale(.7)`), opacity: 0, easing: 'cubic-bezier(.1,.9,.2,1)' },
          { transform: K.pos(x - dx * 0.4, y - dy * 0.4, `${turn} scale(1.12)`), opacity: 1, offset: 70 / dur, easing: 'ease-out' },
          { transform: K.pos(x, y, `${turn} scale(1)`), opacity: 1, offset: 150 / dur },
          { transform: K.pos(x, y, `${turn} scale(1)`), opacity: 1 },
        ], { duration: dur, delay: start, easing: 'linear' });
      });
      K.later(200, () => K.haptic('light'));
      K.later(470, () => onImpact?.()); // шипы — на своих местах: дальше их держит след
    },
  },

  // 7.3. Прикрытие — ударила и раскрыла зонт над подругой. 0–140 замах, 140–320 быстрый тычок; удар (HIT); 390–700
  // от точки удара голубая лента возвращается к раненой союзнице; дальше событие щита: над ней раскрывается купол
  cover: {
    time: () => 320,
    run(c, { target, next, el: at, side, onImpact }) {
      onImpact?.();
      const t = target?.();
      if (!t) return;
      const a = K.box(c), d = K.box(t), sh = next.find((x) => x.t === 'shield'), ally = sh ? at(side, sh.u) : null;
      lunge(c, d, 24, 300, 560);
      fly('ink-icon', 84, 12, K.arc(a, d, 0, 4), { dur: 170, delay: 150, face: true, s0: 0.4 });
      if (live(ally)) { const b = K.box(ally); K.ribbon(d, b, (d.x < b.x ? -1 : 1) * 44, COLOR.icon, 300, 400, true); }
    },
  },

  // 7.4. Овации — ей бросают цветы. 0–150 на Икону падает узкий луч, 150–500 вокруг карты вверх взлетают лепестки,
  // на рамке зажигаются две звёздочки (след); дальше событие провокации: «взгляды» и «щит +N»
  ovation: {
    time: () => 500,
    run(c, { onImpact }) {
      const a = K.box(c), H = a.bottom + 10, pw = a.w * 1.5;
      K.play(K.spr('cone', 0, { w: a.w * 1.25, h: H }), [
        { transform: K.pos(a.x, H / 2, 'scaleY(.05)'), opacity: 0, easing: 'cubic-bezier(.2,.8,.3,1)' },
        { transform: K.pos(a.x, H / 2, 'scaleY(1)'), opacity: 0.66, offset: 0.2 },
        { transform: K.pos(a.x, H / 2, 'scaleY(1)'), opacity: 0.55, offset: 0.75, easing: 'ease-in' },
        { transform: K.pos(a.x, H / 2, 'scaleY(1)'), opacity: 0 },
      ], { duration: 760, easing: 'linear' });
      K.play(K.spr('ab-petals', 0, { w: pw, h: pw * 1.5 }), [
        { transform: K.pos(a.x, a.y + a.h * 0.35, 'scale(.8)'), opacity: 0 },
        { transform: K.pos(a.x, a.y, 'scale(1)'), opacity: 1, offset: 0.35 },
        { transform: K.pos(a.x, a.y - a.h * 0.45, 'scale(1.08)'), opacity: 0 },
      ], { duration: 760, delay: 150, easing: 'cubic-bezier(.2,.6,.4,1)' });
      K.move(c, [{ transform: 'none' }, { transform: 'scale(1.05) translateY(-3px)', offset: 0.4 }, { transform: 'none' }], { duration: 520, easing: 'ease-out' });
      K.later(480, () => onImpact?.());
    },
  },

  // 7.5. Заслон — стена из сот. 0–140 Икона упирается, 140–500 перед своим рядом слева направо выщёлкиваются тройки
  // шестигранников — лента из девяти; дальше события щита: на каждую карту опускается свой щит
  wall: {
    time: () => 520,
    run(c, { allies, onImpact }) {
      onImpact?.();
      const row = (allies?.() || []).filter(live).map(K.box).sort((p, q) => p.x - q.x);
      K.move(c, [{ transform: 'none' }, { transform: 'scale(1.05, .94) translateY(4px)', offset: 0.25 }, { transform: 'scale(1.05, .94) translateY(4px)', offset: 0.7 }, { transform: 'none' }], { duration: 560, easing: 'linear' });
      row.forEach((b, k) => {
        const w = b.w * 1.16, h = w * (116 / 300), start = 140 + k * 110, dur = 720 - start;
        K.play(K.spr('ab-hexrow', 0, { w, h }), [
          { transform: K.pos(b.x, b.y, 'scale(.3)'), opacity: 0, easing: 'cubic-bezier(.2,.9,.3,1)' },
          { transform: K.pos(b.x, b.y, 'scale(1.1)'), opacity: 1, offset: 90 / dur },
          { transform: K.pos(b.x, b.y, 'scale(1)'), opacity: 1, offset: 150 / dur },
          { transform: K.pos(b.x, b.y, 'scale(1)'), opacity: 1, offset: 0.86, easing: 'ease-in' },
          { transform: K.pos(b.x, b.y + 8, 'scale(1.05, .7)'), opacity: 0 },
        ], { duration: dur, delay: start, easing: 'linear' });
      });
    },
  },

  // 7.6. Возмездие — накопила и вернула. 0–260 на карте Иконы светятся трещины от принятых ударов, карта сжимается;
  // 260–420 широкий клин вылетает к цели — тем крупнее, чем больше вернёт; дальше удар (HIT)
  revenge: {
    time: () => 420,
    run(c, { target, next, unit, onImpact }) {
      onImpact?.();
      const t = target?.();
      if (!t) return;
      const hit = next.find((x) => x.t === 'abhit'), tu = hit ? unit(hit.d, hit.ti) : null, k = tier(hit && tu ? hit.dmg / tu.maxHp : 0.1);
      const a = K.box(c), d = K.box(t);
      K.play(K.spr('crack', 0, { w: a.w, h: a.h }), [
        { transform: K.pos(a.x, a.y, 'scale(1)'), opacity: 0 },
        { transform: K.pos(a.x, a.y, 'scale(1)'), opacity: 1, offset: 0.22 },
        { transform: K.pos(a.x, a.y, 'scale(.94)'), opacity: 1, offset: 0.42 },
        { transform: K.pos(a.x, a.y, 'scale(1)'), opacity: 0.9, offset: 0.7, easing: 'ease-in' },
        { transform: K.pos(a.x, a.y, 'scale(1.04)'), opacity: 0 },
      ], { duration: 620, easing: 'linear' });
      K.htAt(a, 'icon', Math.hypot(a.w, a.h) * (1 + k * 0.3), { dur: 420, under: true });
      K.move(c, [{ transform: 'none', easing: 'ease-in' }, { transform: 'scale(.94)', offset: 0.42, easing: 'cubic-bezier(.1,.9,.2,1)' }, { transform: 'scale(1.06)', offset: 0.62 }, { transform: 'none' }], { duration: 620, easing: 'linear' });
      fly('ab-wedge', 100 * k, 60 * k, K.arc(a, d, 0, 4), { dur: 160, delay: 260, face: true, s0: 0.5 });
    },
  },

  // 7.7. Отражение — зеркало. 0–160 перед картой снизу вверх выезжает стеклянная панель, 170–430 по стеклу проходит
  // косой блик; панель и счётчик остаются следом; дальше событие провокации: «взгляды»
  reflect: {
    time: () => 440,
    run(c, { onImpact }) {
      const a = K.box(c), g = (k) => K.pos(a.x + k * a.w * 0.5, a.y - k * a.h * 0.25, 'rotate(-58deg)');
      K.play(K.spr('ab-glass', 0, { w: a.w, h: a.h }), [
        { transform: K.pos(a.x, a.bottom - a.h * 0.04, 'scaleY(.08)'), opacity: 0, easing: 'cubic-bezier(.2,.8,.3,1)' },
        { transform: K.pos(a.x, a.y, 'scaleY(1)'), opacity: 1, offset: 160 / 480 },
        { transform: K.pos(a.x, a.y, 'scaleY(1)'), opacity: 1 },
      ], { duration: 480, easing: 'linear' });
      K.play(K.spr('ink-icon', 0, { w: a.h * 1.1, h: 12 }), [
        { transform: g(-1.2), opacity: 0 },
        { transform: g(-0.5), opacity: 0.9, offset: 0.25 },
        { transform: g(0.5), opacity: 0.9, offset: 0.75 },
        { transform: g(1.2), opacity: 0 },
      ], { duration: 260, delay: 170, easing: 'linear' });
      K.move(c, [{ transform: 'none' }, { transform: 'scale(1.04, .96)', offset: 0.3 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
      K.later(430, () => onImpact?.());
    },
  },

  // 7.8. Страж — вышла вперёд и встала перед своими. 0–160 по карте пробегает голубая полоска-«взгляд», 160 карта
  // делает шаг вперёд и остаётся там (skin.css), 420 короткое кольцо по полу
  guard: {
    time: () => 460,
    run(c, { onImpact }) {
      const a = K.box(c), y = a.y - a.h * 0.18;
      K.play(K.spr('ink-icon', 0, { w: a.w * 1.3, h: 12 }), [
        { transform: K.pos(a.left - a.w * 0.3, y, 'scaleX(.3)'), opacity: 0 },
        { transform: K.pos(a.x, y, 'scaleX(1)'), opacity: 1, offset: 0.5 },
        { transform: K.pos(a.right + a.w * 0.3, y, 'scaleX(.3)'), opacity: 0 },
      ], { duration: 180, easing: 'linear' });
      K.later(160, () => { onImpact?.(); K.haptic('light'); });
      K.later(420, () => {
        if (!K.layer || !live(c)) return;
        const b = K.box(c);
        K.shockAt({ x: b.x, y: b.bottom - 4 }, 'icon', { from: 0.3, to: 1.1, size: b.w * 1.3, dur: 440, flat: 0.3 });
        K.flareAt({ x: b.x + b.w * 0.36, y: b.top + b.h * 0.14 }, 44, 260);
      });
    },
  },

  // 7.9. Суд — приговор, каждой по делам. После вставки арена темнеет; 0–450 над каждой соперницей по очереди
  // повисает бирка — сколько она нанесла за прошлый ход; 450–700 по ряду проходит черта; 700 бирки разом падают в карты
  // (удары HIT), тряска
  judgment: {
    time: () => 700,
    run(c, { foes, next, onImpact }) {
      onImpact?.();
      const row = (foes?.() || []).filter((e) => live(e) && !e.classList.contains('ux-away')).map((e) => [e, K.box(e)]).sort((p, q) => p[1].x - q[1].x);
      if (!row.length) return;
      const hits = next.filter((x) => x.t === 'abhit');
      dim(0.62, 1400);
      K.haloAt(K.box(c), 'icon', 1300);
      row.forEach(([e, d], k) => {
        const h = hits.find((x) => String(x.ti) === e.dataset.u), start = k * 150;
        hang(d.x, onCard(d), h ? String(h.dmg) : '—', 'ux-t-icon', { delay: start, until: 700 - start, drop: h ? d.h * 0.3 : 0 });
      });
      const x0 = row[0][1].left, x1 = row[row.length - 1][1].right, y = row[0][1].y;
      K.play(K.spr('ink-icon', 0, { w: (x1 - x0) * 1.15, h: 16 }), [
        { transform: K.pos(x0, y, 'scaleX(.05)'), opacity: 0 },
        { transform: K.pos((x0 + x1) / 2, y, 'scaleX(1)'), opacity: 1, offset: 0.5 },
        { transform: K.pos(x1, y, 'scaleX(.05)'), opacity: 0 },
      ], { duration: 250, delay: 450, easing: 'linear' });
      K.later(760, () => { if (K.layer && hits.length) { K.shake(8, 380); K.haptic('heavy'); } });
    },
  },

  // 7.10. Купол — хрустальный купол над подиумом. 0–300 от Иконы по полу расходится кольцо и охватывает ряд, 300–800
  // тремя ярусами поднимаются грани и смыкаются в купол, 820–1040 по нему проходит блик; купол истончается, на картах
  // остаются гранёные рамки (след) и полные щиты
  dome: {
    time: () => 800,
    run(c, { allies, onImpact }) {
      const row = (allies?.() || []).filter(live).map(K.box).sort((p, q) => p.x - q.x);
      if (!row.length) { onImpact?.(); return; }
      const x0 = row[0].left, x1 = row[row.length - 1].right, cx = (x0 + x1) / 2, W = (x1 - x0) * 1.2, base = row[0].bottom + 8, H = row[0].h * 1.45;
      const P = (s) => K.pos(cx, base - (H * s) / 2, `scale(1, ${s})`), T = 1500;
      K.haloAt(K.box(c), 'icon', 1500);
      K.shockAt({ x: cx, y: base - 6 }, 'icon', { from: 0.2, to: 1.05, size: W * 1.1, dur: 520, flat: 0.22 });
      K.play(K.spr('ab-dome', 0, { w: W, h: H }), [
        { transform: P(0.06), opacity: 0 },
        { transform: P(0.06), opacity: 0.9, offset: 280 / T },
        { transform: P(0.4), opacity: 0.95, offset: 420 / T },
        { transform: P(0.4), opacity: 0.95, offset: 480 / T },
        { transform: P(0.74), opacity: 0.95, offset: 610 / T },
        { transform: P(0.74), opacity: 0.95, offset: 670 / T },
        { transform: P(1), opacity: 1, offset: 800 / T },
        { transform: P(1), opacity: 1, offset: 1050 / T, easing: 'ease-in' },
        { transform: P(1.05), opacity: 0 },
      ], { duration: T, easing: 'linear' });
      K.play(K.spr('ink-icon', 0, { w: H * 0.9, h: 14 }), [
        { transform: K.pos(x0, base - H * 0.5, 'rotate(-58deg)'), opacity: 0 },
        { transform: K.pos(cx, base - H * 0.55, 'rotate(-58deg)'), opacity: 0.9, offset: 0.5 },
        { transform: K.pos(x1, base - H * 0.5, 'rotate(-58deg)'), opacity: 0 },
      ], { duration: 220, delay: 820, easing: 'linear' });
      K.later(790, () => onImpact?.());
    },
  },

  // =================================================================== Бунтарка
  // 8.1. Кража — ловкая рука. 0–120 заявка, 120–330 линия-крюк к добыче, 330–400 захват: кристалл Вдохновения и
  // плашка «−1 Вдохновение», 400–800 кристалл рывком возвращается к тому, кто украл
  steal: {
    time: () => 400,
    run(c, { grab, drop, plate, onImpact }) {
      const a = K.box(c), g = grab?.(), dr = drop?.();
      if (!g) { onImpact?.(); return; }
      const from = K.box(g), to = dr ? K.box(dr) : a;
      K.move(c, [{ transform: 'none' }, { transform: 'scale(1.05, .93) translateY(4px)', offset: 0.28 }, { transform: 'scale(.98, 1.04)', offset: 0.6 }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
      K.ribbon(a, from, (a.x < from.x ? 1 : -1) * 34, COLOR.rebel, 210, 120, true);
      K.later(330, () => {
        if (!K.layer) return;
        K.flareAt(from, 46, 240);
        // плашка — у того, у кого украли: под его именем вверху или над шкалой внизу
        const p = plate?.(), pb = p ? K.box(p) : null;
        if (pb) tag(pb.x, pb.y < innerHeight / 2 ? pb.bottom + 15 : pb.top - 15, $t('−{0} Вдохновение', 1), 'ux-t-energy', { rise: pb.y < innerHeight / 2 ? 8 : -8 });
        K.haptic('light');
      });
      // кристалл: выскакивает на месте добычи и по дуге улетает к вору
      const pts = K.arc(from, to, (from.x < to.x ? -1 : 1) * 46, 8), last = pts.length - 2;
      K.play(K.spr('ab-gem', 28), [
        { transform: K.pos(from.x, from.y, 'scale(.2) rotate(-30deg)'), opacity: 0, offset: 0 },
        { transform: K.pos(from.x, from.y - 6, 'scale(1.3) rotate(8deg)'), opacity: 1, offset: 0.14, easing: 'cubic-bezier(.6,0,.3,1)' },
        ...pts.slice(1).map((q, i) => ({ transform: K.pos(q.x, q.y, `scale(${i === last ? 0.7 : 1}) rotate(${(i + 1) * 40}deg)`), opacity: i === last ? 0.2 : 1, offset: 0.18 + ((i + 1) / (pts.length - 1)) * 0.82 })),
      ], { duration: 470, delay: 330, easing: 'linear' });
      K.later(400, () => onImpact?.());
    },
  },

  // 8.2. Подстава — дёрнула за ниточки. 0–200 сверху к карте соседки опускаются две нити, 200–330 натягиваются,
  // соседка дважды мигает помехой и вздёргивается; дальше удар (HIT): она делает выпад вбок, вдоль своего ряда
  frame: {
    time: () => 330,
    run(c, { next, el: at, onImpact }) {
      onImpact?.();
      const hit = next.find((x) => x.t === 'abhit' && x.ff), p = hit ? at(hit.d, hit.a) : null;
      K.move(c, [{ transform: 'none' }, { transform: 'rotate(-6deg) translateY(-3px)', offset: 0.3 }, { transform: 'rotate(4deg)', offset: 0.6 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
      if (!live(p)) return;
      const d = K.box(p), w = d.w * 0.8, h = w * (320 / 120), y = d.top - h * 0.5 + d.h * 0.2, T = 760;
      K.play(K.spr('ab-strings', 0, { w, h }), [
        { transform: K.pos(d.x, y - 46, 'scaleY(.9)'), opacity: 0, easing: 'ease-out' },
        { transform: K.pos(d.x, y, 'scaleY(1)'), opacity: 1, offset: 200 / T },
        { transform: K.pos(d.x, y - 5, 'scaleY(1.05)'), opacity: 1, offset: 330 / T },
        { transform: K.pos(d.x, y - 5, 'scaleY(1.05)'), opacity: 1, offset: 600 / T, easing: 'ease-in' },
        { transform: K.pos(d.x, y - 40, 'scaleY(.6)'), opacity: 0 },
      ], { duration: T, easing: 'linear' });
      K.later(200, () => {
        if (live(p)) K.move(p, [{ opacity: 1, transform: 'none' }, { opacity: 0.35, transform: 'translateX(-3px)', offset: 0.2 }, { opacity: 1, transform: 'translateX(2px)', offset: 0.4 },
          { opacity: 0.35, transform: 'translateX(-2px)', offset: 0.6 }, { opacity: 1, transform: 'translateY(-6px)', offset: 0.85 }, { opacity: 1, transform: 'none' }], { duration: 150, easing: 'linear' });
      });
    },
  },

  // 8.3. Мишень — наклейка-мишень. 0–120 наклейка в руке, 120–360 летит, вращаясь диском, 360–430 шлёпается на карту,
  // 430–680 съезжает в угол — там её дальше держит след
  mark: {
    time: () => 700,
    run(c, { target, onImpact }) {
      const t = target?.();
      if (!t) { onImpact?.(); return; }
      const a = K.box(c), d = K.box(t), T = 720, S = d.w * 0.5, from = { x: a.x + a.w * 0.28, y: a.y - a.h * 0.1 }, pts = bow(from, d, 38, 7);
      const corner = { x: d.right - d.w * 0.06, y: d.top + d.h * 0.44 }, cs = ((d.w * 0.3) / S).toFixed(3); // где лежит след (skin.css)
      K.move(c, [{ transform: 'none' }, { transform: 'rotate(-5deg) scale(1.04)', offset: 0.25 }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
      K.play(K.spr('ab-target', S), [
        { transform: K.pos(from.x, from.y, 'scale(.2)'), opacity: 0, easing: 'cubic-bezier(.2,.9,.3,1)' },
        { transform: K.pos(from.x, from.y, 'scale(.7)'), opacity: 1, offset: 120 / T, easing: 'cubic-bezier(.4,0,.8,.7)' },
        ...pts.slice(1).map((p, i) => { const s = 0.7 + ((i + 1) / 6) * 0.6; return { transform: K.pos(p.x, p.y, `rotate(${(i + 1) * 60}deg) scale(${s.toFixed(2)}, ${(s * (i % 2 || i === 5 ? 1 : 0.55)).toFixed(2)})`), opacity: 1, offset: (120 + ((i + 1) / 6) * 240) / T, easing: 'linear' }; }),
        { transform: K.pos(d.x, d.y, 'rotate(360deg) scale(.9)'), opacity: 1, offset: 400 / T },
        { transform: K.pos(d.x, d.y, 'rotate(360deg) scale(1)'), opacity: 1, offset: 440 / T, easing: 'cubic-bezier(.4,0,.2,1)' },
        { transform: K.pos(corner.x, corner.y, `rotate(360deg) scale(${cs})`), opacity: 1, offset: 680 / T },
        { transform: K.pos(corner.x, corner.y, `rotate(360deg) scale(${cs})`), opacity: 1 },
      ], { duration: T, easing: 'linear' });
      K.later(360, () => {
        if (!K.layer) return;
        if (live(t)) K.move(t, [{ transform: 'none' }, { transform: 'scale(.96) rotate(-2deg)', offset: 0.3 }, { transform: 'none' }], { duration: 300, easing: 'ease-out' });
        K.haptic('light');
      });
      K.later(690, () => onImpact?.());
    },
  },

  // 8.4. Заначка — достала из потайного кармана. 0–150 уголок её карты отгибается, как клапан кармана, 150–350
  // оттуда выпрыгивает кристалл и подскакивает на кромке карты, 350–600 улетает в шкалу, уголок защёлкивается
  stash: {
    time: () => 560,
    run(c, { drop, onImpact }) {
      onImpact?.();
      const a = K.box(c), dr = drop?.(), to = dr ? K.box(dr) : { x: a.x, y: a.y - 80 };
      const corner = { x: a.right - a.w * 0.16, y: a.top + a.w * 0.16 }, top = { x: corner.x - 6, y: a.top - 4 }, pts = K.arc(top, to, (top.x < to.x ? -1 : 1) * 40, 7), last = pts.length - 2;
      K.play(K.spr('ab-flap', a.w * 0.42), [
        { transform: K.pos(corner.x, corner.y, 'scale(.3)'), opacity: 0, easing: 'cubic-bezier(.2,.9,.3,1)' },
        { transform: K.pos(corner.x, corner.y, 'scale(1.1)'), opacity: 1, offset: 0.22 },
        { transform: K.pos(corner.x, corner.y, 'scale(1)'), opacity: 1, offset: 0.62, easing: 'ease-in' },
        { transform: K.pos(corner.x, corner.y, 'scale(.3)'), opacity: 0 },
      ], { duration: 560, easing: 'linear' });
      K.play(K.spr('ab-gem', 26), [
        { transform: K.pos(corner.x, corner.y, 'scale(.2)'), opacity: 0, easing: 'cubic-bezier(.2,.8,.3,1)' },
        { transform: K.pos(top.x, top.y - 20, 'scale(1.2) rotate(20deg)'), opacity: 1, offset: 0.18, easing: 'ease-in' },
        { transform: K.pos(top.x, top.y, 'scale(1.1, .85) rotate(0deg)'), opacity: 1, offset: 0.34, easing: 'ease-out' },
        { transform: K.pos(top.x, top.y - 10, 'scale(1) rotate(-10deg)'), opacity: 1, offset: 0.46, easing: 'cubic-bezier(.5,0,.6,1)' },
        ...pts.slice(1).map((q, i) => ({ transform: K.pos(q.x, q.y, `scale(${i === last ? 0.7 : 1}) rotate(${(i + 1) * 40}deg)`), opacity: i === last ? 0.2 : 1, offset: 0.5 + ((i + 1) / (pts.length - 1)) * 0.5 })),
      ], { duration: 470, delay: 130, easing: 'linear' });
      K.move(c, [{ transform: 'none' }, { transform: 'rotate(4deg) scale(1.03)', offset: 0.3 }, { transform: 'none' }], { duration: 360, easing: 'ease-out' });
    },
  },

  // 8.5. Долой с подиума — крюк из-за кулис. 0–200 с ближнего края экрана выезжает трость с крюком, 200–380 крюк
  // цепляет карту — она наклоняется; дальше событие замены: карту утаскивают в запас, запасную выталкивает на подиум
  kick: {
    time: () => 380,
    run(c, { target, onImpact }) {
      onImpact?.();
      const t = target?.();
      if (!t) return;
      const d = K.box(t), side = d.x < innerWidth / 2 ? -1 : 1, W = innerWidth * 0.62, H = W * (70 / 320), flip = side > 0 ? 'scaleX(-1)' : '';
      const cx = d.x + side * d.w * 0.2 + side * W * 0.4, y = d.y - d.h * 0.1; // крюк — у ближнего края карты
      K.move(c, [{ transform: 'none' }, { transform: 'rotate(5deg) scale(1.04)', offset: 0.3 }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
      K.play(K.spr('ab-cane', 0, { w: W, h: H }), [
        { transform: K.pos(cx + side * W, y, flip), opacity: 1, easing: 'cubic-bezier(.2,.8,.3,1)' },
        { transform: K.pos(cx, y, flip), opacity: 1, offset: 200 / 420 },
        { transform: K.pos(cx + side * 6, y, flip), opacity: 1 },
      ], { duration: 420, easing: 'linear' });
      K.later(200, () => {
        if (!live(t)) return;
        K.move(t, [{ transform: 'none', easing: 'ease-out' }, { transform: `rotate(${side * 12}deg) translateX(${side * 4}px)`, offset: 0.6 }, { transform: `rotate(${side * 12}deg) translateX(${side * 4}px)` }], { duration: 260, easing: 'linear' });
        K.haptic('light');
      });
    },
  },

  // 8.6. Разоружение — сорвала всё напускное. 0–140 замах, 140–320 сиреневый хлыст проходит поперёк цели; дальше
  // событие «щит сорван» (осколки, плашка), пауза — и прямой удар (HIT)
  disarm: {
    time: () => 320,
    run(c, { target, onImpact }) {
      onImpact?.();
      const t = target?.();
      if (!t) return;
      const a = K.box(c), d = K.box(t), side = a.x <= d.x ? 1 : -1, w = d.w * 2.1;
      K.move(c, [{ transform: 'none' }, { transform: `rotate(${-side * 7}deg) translateX(${-side * 5}px)`, offset: 0.3 }, { transform: `rotate(${side * 5}deg)`, offset: 0.6 }, { transform: 'none' }], { duration: 440, easing: 'ease-out' });
      K.play(K.spr('ab-whip', 0, { w, h: w * (100 / 280) }), [
        { transform: K.pos(d.x - side * d.w * 0.9, d.y, `scale(${side * 0.15}, 1) rotate(-10deg)`), opacity: 0 },
        { transform: K.pos(d.x, d.y, `scale(${side}, 1) rotate(-8deg)`), opacity: 1, offset: 0.45 },
        { transform: K.pos(d.x + side * d.w * 0.2, d.y, `scale(${side}, 1) rotate(-6deg)`), opacity: 1, offset: 0.7 },
        { transform: K.pos(d.x + side * d.w * 0.5, d.y, `scale(${side * 1.05}, .7) rotate(-5deg)`), opacity: 0 },
      ], { duration: 260, delay: 130, easing: 'linear' });
    },
  },

  // 8.7. Скандал — компромат. 0–150 в руке веером два снимка, 150–420 разлетаются к двум целям, 420–500 прилипают к
  // картам; дальше события Смущения (румянец и штамп), между целями проскакивает зигзаг; 850–1100 снимки отпадают
  scandal: {
    time: () => 420,
    run(c, { next, el: at, onImpact }) {
      onImpact?.();
      const bs = next.filter((x) => x.t === 'stun').slice(0, 2).map((x) => at(x.d, x.ti)).filter(live).map(K.box), a = K.box(c), T = 1100;
      K.move(c, [{ transform: 'none' }, { transform: 'rotate(-6deg) scale(1.04)', offset: 0.25 }, { transform: 'rotate(4deg)', offset: 0.5 }, { transform: 'none' }], { duration: 440, easing: 'ease-out' });
      bs.forEach((d, k) => {
        const from = { x: a.x + (k ? 10 : -10), y: a.y - a.h * 0.25 }, to = { x: d.x, y: d.y - d.h * 0.08 }, pts = K.arc(from, to, (k ? 1 : -1) * 26, 6), r0 = k ? 14 : -14, r1 = (k ? 8 : -9) + 360;
        K.play(K.spr('ab-snap', 0, { w: d.w * 0.62, h: d.w * 0.775 }), [
          { transform: K.pos(from.x, from.y + 8, `rotate(${r0}deg) scale(.3)`), opacity: 0, easing: 'cubic-bezier(.2,.9,.3,1)' },
          { transform: K.pos(from.x, from.y, `rotate(${r0}deg) scale(.8)`), opacity: 1, offset: 120 / T, easing: 'cubic-bezier(.4,0,.8,.7)' },
          ...pts.slice(1).map((p, i) => ({ transform: K.pos(p.x, p.y, `rotate(${Math.round(r0 + ((i + 1) / 5) * (r1 - r0))}deg) scale(${(0.8 + (i + 1) * 0.05).toFixed(2)})`), opacity: 1, offset: (150 + ((i + 1) / 5) * 270) / T, easing: 'linear' })),
          { transform: K.pos(to.x, to.y, `rotate(${r1}deg) scale(1.12)`), opacity: 1, offset: 450 / T },
          { transform: K.pos(to.x, to.y, `rotate(${r1}deg) scale(1)`), opacity: 1, offset: 500 / T },
          { transform: K.pos(to.x, to.y, `rotate(${r1}deg) scale(1)`), opacity: 1, offset: 850 / T, easing: 'ease-in' },
          { transform: K.pos(to.x + (k ? 12 : -12), d.y + d.h * 0.4, `rotate(${r1 + (k ? 30 : -30)}deg) scale(.9)`), opacity: 0 },
        ], { duration: T, easing: 'linear' });
      });
      if (bs.length > 1) K.later(520, () => { if (K.layer) zig(bs[0], bs[1], 170); }); // скандал общий
    },
  },

  // 8.8. Похищение — накрыли занавесом, и её нет. 0–150 занавес повис свёртком над картой, 150–330 упал на неё,
  // 330–450 пауза, 450 — её уже нет (событие away), 450–700 занавес сдёргивают за край экрана
  kidnap: {
    time: () => 450,
    run(c, { target, onImpact }) {
      const t = target?.();
      if (!t) { onImpact?.(); return; }
      const d = K.box(t), cw = d.w * 1.34, ch = cw * (340 / 240), T = 720;
      const side = d.x < innerWidth / 2 ? -1 : 1; // сдёргивают к ближнему краю экрана
      K.move(c, [{ transform: 'none' }, { transform: 'rotate(-5deg) scale(1.04)', offset: 0.3 }, { transform: 'rotate(3deg)', offset: 0.6 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
      // карниз висит чуть выше карты; ткань разворачивается от него вниз (у картинки карниз — у верхнего края)
      const rod = d.top - d.h * 0.1, cy = (s) => rod + ch * s * 0.45, rest = cy(1);
      K.play(K.spr('ab-curtain', 0, { w: cw, h: ch }), [
        { transform: K.pos(d.x, cy(0.16) - 12, 'scale(1, .16)'), opacity: 0, offset: 0, easing: 'ease-out' },
        { transform: K.pos(d.x, cy(0.2), 'scale(1, .2)'), opacity: 1, offset: 150 / T, easing: 'cubic-bezier(.6,0,.9,.5)' },
        { transform: K.pos(d.x, cy(1.07) + 3, 'scale(1.05, 1.07)'), opacity: 1, offset: 310 / T, easing: 'ease-out' },
        { transform: K.pos(d.x, rest, 'scale(1)'), opacity: 1, offset: 350 / T, easing: 'linear' },
        { transform: K.pos(d.x, rest, 'scale(1)'), opacity: 1, offset: 450 / T, easing: 'cubic-bezier(.5,0,.9,.4)' },
        { transform: K.pos(d.x - side * 10, rest - 4, `scale(.94, 1.02) rotate(${-side * 5}deg)`), opacity: 1, offset: 520 / T, easing: 'cubic-bezier(.4,0,.7,.2)' },
        { transform: K.pos(d.x + side * innerWidth * 0.95, rest - 34, `scale(.72, 1.06) rotate(${side * 20}deg)`), opacity: 1 },
      ], { duration: T, easing: 'linear' });
      K.later(310, () => {
        if (!K.layer) return;
        if (live(t)) K.move(t, [{ transform: 'none' }, { transform: 'scale(1.04, .93) translateY(5px)', offset: 0.3 }, { transform: 'none' }], { duration: 300, easing: 'ease-out' });
        if (!K.lite) { K.puffAt({ x: d.x - d.w * 0.4, y: d.bottom - 4 }, -1, 44); K.puffAt({ x: d.x + d.w * 0.4, y: d.bottom - 4 }, 1, 44, 30); }
        K.haptic('medium');
      });
      K.later(450, () => onImpact?.());
      K.later(700, () => { if (K.layer && !K.lite) K.linesAt({ x: d.x, y: d.y }, 'rebel', Math.max(d.w, d.h) * 1.5, { dur: 300 }); });
    },
  },

  // 8.9. Раздор — искра между ними, и они сцепились. 0–160 Бунтарка щёлкает пальцами, 160–380 между двумя соперницами
  // проскакивает зигзаг, обе наклоняются друг к другу; дальше удары (HIT): выпад навстречу и общий «ёж» посередине
  discord: {
    time: () => 380,
    run(c, { target, next, el: at, onImpact }) {
      onImpact?.();
      const t = target?.(), hit = next.find((x) => x.t === 'abhit' && x.ff), x = hit ? at(hit.d, hit.ti) : null, a = K.box(c);
      K.flareAt({ x: a.x + a.w * 0.3, y: a.top + a.h * 0.2 }, 46, 240);
      K.move(c, [{ transform: 'none' }, { transform: 'rotate(5deg) scale(1.04)', offset: 0.3 }, { transform: 'none' }], { duration: 320, easing: 'ease-out' });
      if (!live(t) || !live(x)) return;
      const A = K.box(t), B = K.box(x), lean = A.x < B.x ? 1 : -1;
      K.later(160, () => {
        if (!K.layer) return;
        zig(A, B, 220);
        for (const [e, k] of [[t, lean], [x, -lean]]) if (live(e)) K.move(e, [{ transform: 'none' }, { transform: `rotate(${k * 7}deg)`, offset: 0.5 }, { transform: `rotate(${k * 7}deg)` }], { duration: 230, easing: 'ease-out' });
      });
    },
  },

  // 8.10. Бунт — свет вырубили, на подиуме помехи. После вставки свет арены гаснет рывком; 80–600 по ряду соперниц
  // сверху вниз проходит полоса помех; события Смущения — карта трижды дёргается вбок; тряска; свет возвращается с
  // двумя миганиями
  riot: {
    time: () => 260,
    run(c, { foes, next, onImpact }) {
      onImpact?.();
      const row = (foes?.() || []).filter((e) => live(e) && !e.classList.contains('ux-away')).map(K.box).sort((p, q) => p.x - q.x);
      if (!row.length) return;
      const x0 = row[0].left, x1 = row[row.length - 1].right, cx = (x0 + x1) / 2, top = row[0].top, bot = row[0].bottom, sw = (x1 - x0) * 1.25, sh = sw * (110 / 360);
      if (!K.lite && K.root) K.play(el('bfx-dim', true), [
        { opacity: 0 }, { opacity: 0.72, offset: 0.06 }, { opacity: 0.72, offset: 0.62 }, { opacity: 0.2, offset: 0.7 }, { opacity: 0.6, offset: 0.78 }, { opacity: 0.1, offset: 0.88 }, { opacity: 0.4, offset: 0.93 }, { opacity: 0 },
      ], { duration: 1300, easing: 'linear' });
      K.haloAt(K.box(c), 'rebel', 1200);
      K.play(K.spr('ab-static', 0, { w: sw, h: sh }), [
        { transform: K.pos(cx, top - sh, 'scale(1)'), opacity: 0 },
        { transform: K.pos(cx + 6, top, 'scale(1.02, 1)'), opacity: 1, offset: 0.15 },
        { transform: K.pos(cx - 6, (top + bot) / 2, 'scale(1, 1.1)'), opacity: 0.9, offset: 0.5 },
        { transform: K.pos(cx + 4, bot, 'scale(1.03, 1)'), opacity: 1, offset: 0.85 },
        { transform: K.pos(cx, bot + sh * 0.6, 'scale(1)'), opacity: 0 },
      ], { duration: 520, delay: 80, easing: 'steps(9, end)' });
      K.later(260 + next.filter((x) => x.t === 'stun').length * 80 + 60, () => { if (K.layer) { K.shake(7, 300); K.haptic('heavy'); } });
    },
  },
};

// ---------------------------------------------------------------- удары способностей (событие abhit)
// gap(n, more) — через сколько мс идёт следующее событие (n — который удар способности, more — будет ли ещё);
// run возвращает, когда удар дошёл: событие ждёт не меньше и потом само применяет урон.
// o: dmg, crit, final, exec, n, more, ratio (доля Харизмы цели, которую снял удар), shielded (у цели есть щит), onImpact
const HIT = {
  // крупная звезда-комета падает на карту: удары идут слева направо, шаг — время её полёта
  starfall: {
    gap: () => 140,
    run(from, to, { dmg, crit, final, onImpact }) {
      const d = K.box(to), start = { x: d.x - d.w * 0.62, y: d.y - d.h * 0.95 };
      // у верхнего ряда комета стартует под верхней панелью боя, а не поверх неё
      const roof = (K.root?.querySelector('.b-top')?.getBoundingClientRect().bottom ?? 0) + 14;
      start.y = Math.max(start.y, Math.min(roof, d.top - 10));
      const ang = Math.atan2(d.y - start.y, d.x - start.x).toFixed(3), w = d.w * 1.45, h = w * (110 / 240), back = (-w * 0.26).toFixed(1);
      K.play(K.spr('ab-bigstar', 0, { w, h }), [
        { transform: K.pos(start.x, start.y, `rotate(${ang}rad) translateX(${back}px) scale(.6)`), opacity: 0, easing: 'cubic-bezier(.4,0,.8,.7)' },
        { transform: K.pos(start.x + (d.x - start.x) * 0.12, start.y + (d.y - start.y) * 0.12, `rotate(${ang}rad) translateX(${back}px) scale(.9)`), opacity: 1, offset: 0.14, easing: 'cubic-bezier(.4,0,.8,.7)' },
        { transform: K.pos(d.x, d.y, `rotate(${ang}rad) translateX(${back}px) scale(1.08)`), opacity: 1, offset: 0.76, easing: 'ease-out' },
        { transform: K.pos(d.x, d.y, `rotate(${ang}rad) translateX(${(-w * 0.18).toFixed(1)}px) scale(.8)`), opacity: 0 },
      ], { duration: 184, easing: 'linear' });
      K.later(140, () => { sfx('ab', 'starfall:hit'); hitLite(to, start, { kind: 'star', dmg, crit, final, onImpact, power: 1.25 }); });
      return 140;
    },
  },
  // малиновый «ёж»: лепесток-клинок дошёл
  vampire: {
    gap: () => 90,
    run(from, to, { dmg, crit, final, onImpact }) {
      sfx('ab', 'vampire:hit');
      hitLite(to, boxOr(from, K.box(to)), { kind: 'blood', dmg, crit, final, onImpact });
      return 90;
    },
  },
  // раз-два: малая комета по одной дуге — лёгкий удар без «ежа»; большая по другой — с «ежом»
  double: {
    gap: (n, more) => (more ? 330 : 520),
    run(from, to, { n, dmg, crit, final, onImpact }) {
      const d = K.box(to), a = boxOr(from, d), big = n > 0, dur = big ? 230 : 190, w = d.w * (big ? 1.25 : 0.85);
      fly('ab-bigstar', w, w * (110 / 240), K.arc(a, d, (big ? 1 : -1) * (a.y > d.y ? 1 : -1) * 42, 8), { dur, face: true, back: -w * 0.26, s0: 0.6 });
      sfx('ab', big ? 'double:2' : 'double:1');
      K.later(dur, () => {
        if (big || crit || final) { K.impact(to, a, { kind: 'star', dmg, crit, final, onImpact, power: 1.15 }); return; }
        onImpact?.();
        if (!K.layer || !live(to)) return;
        K.recoil(to, a, 0.7);
        K.flareAt({ x: d.x, y: d.y }, 54, 220);
        K.haptic('light');
        K.later(K.HITSTOP, () => { if (K.layer && live(to) && dmg) K.number(to, dmg, 'dmg'); });
      });
      return dur;
    },
  },
  // тяжёлая комета с толстым хвостом, крупный «ёж» и второе кольцо
  allin: {
    gap: () => 520,
    run(from, to, { dmg, crit, final, onImpact }) {
      const d = K.box(to), a = boxOr(from, d), w = d.w * 1.6, m = Math.max(d.w, d.h);
      fly('ab-bigstar', w, w * (110 / 240), K.arc(a, d, (a.x < d.x ? -1 : 1) * 30, 8), { dur: 230, face: true, back: -w * 0.26, s0: 0.7, s1: 1.1 });
      sfx('ab', 'allin:hit');
      K.later(230, () => {
        K.impact(to, a, { kind: 'star', dmg, crit, final, onImpact, power: 1.5 });
        if (K.layer && !crit && !final) K.shockAt(d, 'star', { size: m * 1.45, dur: 560, to: 1.5, delay: 60 });
      });
      return 230;
    },
  },
  // игла строго по прямой: проходит карту насквозь и гаснет за ней; вместо «ежа» — узкая звезда; щит трескается кольцом
  pierce: {
    gap: () => 460,
    run(from, to, { dmg, crit, final, shielded: sh, onImpact }) {
      const d = K.box(to), a = boxOr(from, d), m = Math.max(d.w, d.h), ang = Math.atan2(d.y - a.y, d.x - a.x), rot = `rotate(${ang.toFixed(3)}rad)`;
      const out = { x: d.x + Math.cos(ang) * (d.h * 0.5 + 30), y: d.y + Math.sin(ang) * (d.h * 0.5 + 30) };
      K.play(K.spr('ink-star', 0, { w: 96, h: 9 }), [
        { transform: K.pos(a.x, a.y, `${rot} scaleX(.4)`), opacity: 0 },
        { transform: K.pos(a.x + (d.x - a.x) * 0.2, a.y + (d.y - a.y) * 0.2, rot), opacity: 1, offset: 0.14 },
        { transform: K.pos(d.x, d.y, rot), opacity: 1, offset: 0.7 },
        { transform: K.pos(out.x, out.y, `${rot} scaleX(.6)`), opacity: 0 },
      ], { duration: 200, easing: 'linear' });
      sfx('ab', 'pierce:hit');
      K.later(140, () => {
        if (crit || final) { K.impact(to, a, { kind: 'star', dmg, crit, final, onImpact }); return; }
        onImpact?.();
        if (!K.layer || !live(to)) return;
        K.recoil(to, a, 0.9);
        star4(d, m * 1.1);
        if (sh) K.shockAt(d, 'icon', { from: 0.5, to: 1.1, size: m * 0.9, dur: 380 });
        K.haptic('medium');
        K.later(K.HITSTOP, () => { if (!K.layer) return; if (!K.lite) K.debrisAt(d, 'star', m * 1.3, false, 0, true); if (dmg && live(to)) K.number(to, dmg, 'dmg'); });
      });
      return 140;
    },
  },
  // вспышка в лицо: белый кадр на карте дольше обычного
  blind: {
    gap: () => 460,
    run(from, to, { dmg, crit, final, onImpact }) {
      const d = K.box(to), a = boxOr(from, d);
      sfx('ab', 'blind:hit');
      if (crit || final) { K.impact(to, a, { kind: 'star', dmg, crit, final, onImpact }); return 90; }
      onImpact?.();
      if (!live(to)) return 0;
      K.recoil(to, a, 0.8, true);
      K.flareAt({ x: d.x, y: d.y - d.h * 0.1 }, 96, 300);
      K.haptic('medium');
      K.later(90, () => { if (K.layer && live(to) && dmg) K.number(to, dmg, 'dmg'); });
      return 90;
    },
  },
  // серп прошёл карту: косой росчерк и число; у второй цели удар меньше
  fan: {
    gap: (n, more) => (more ? 170 : 460),
    run(from, to, { n, dmg, crit, final, onImpact }) {
      const d = K.box(to), a = boxOr(from, d), m = Math.max(d.w, d.h);
      sfx('ab', 'fan:hit');
      if (crit || final) { K.impact(to, a, { kind: 'star', dmg, crit, final, onImpact }); return 70; }
      onImpact?.();
      if (!live(to)) return 0;
      K.recoil(to, a, n ? 0.7 : 0.95);
      slash(d, 'ab-slash', m * 0.95, n ? -1 : 1);
      K.haptic('medium');
      K.later(K.HITSTOP, () => { if (!K.layer) return; if (!K.lite) K.debrisAt(d, 'star', m * 1.3, false, 0, true); if (dmg && live(to)) K.number(to, dmg, 'dmg'); });
      return 70;
    },
  },
  // добила: белая вспышка, карта на миг застывает фотографией, тряска — и Звезда ходит ещё; не добила — сильный удар
  execute: {
    gap: () => 460,
    run(from, to, { dmg, crit, final, exec, onImpact }) {
      const d = K.box(to), a = boxOr(from, d);
      if (!exec) { sfx('ab', 'execute:hit'); K.impact(to, a, { kind: 'star', dmg, crit, final, onImpact, power: 1.25 }); return 70; }
      sfx('ab', 'execute:kill');
      onImpact?.();
      K.screenFlash(0.5, 240);
      K.play(K.spr('ab-photo', 0, { w: d.w * 1.1, h: d.h * 1.08 }), [
        { transform: K.pos(d.x, d.y, 'scale(1.25) rotate(-6deg)'), opacity: 0, easing: 'cubic-bezier(.2,.9,.3,1)' },
        { transform: K.pos(d.x, d.y, 'scale(1) rotate(-3deg)'), opacity: 1, offset: 0.2 },
        { transform: K.pos(d.x, d.y, 'scale(1) rotate(-3deg)'), opacity: 1, offset: 0.7, easing: 'ease-in' },
        { transform: K.pos(d.x, d.y + 10, 'scale(.96) rotate(-7deg)'), opacity: 0 },
      ], { duration: 330, easing: 'linear' });
      if (live(to)) K.recoil(to, a, 1.1, true);
      K.shake(8, 380);
      K.haptic('heavy');
      if (dmg && live(to)) K.number(to, dmg, 'dmg', { big: true });
      const c = live(from) ? K.box(from) : null; // к этому времени поле могло перерисоваться (соперница ушла) — место Звезды запомнено
      K.later(620, () => {
        if (!K.layer || !c) return;
        K.shockAt(c, 'star', { from: 0.5, to: 1.3, size: Math.max(c.w, c.h), dur: 460 });
        K.riseAt(c, 'star', { dur: 800 });
        tag(c.x, onCard(c), $t('ещё ход'), 'ux-t-star');
      });
      return 260;
    },
  },
  // выстрел: короткий яркий штрих за 60 мс, узкая звезда, число (цель бывает маленькой картой в запасе)
  sniper: {
    gap: () => 500,
    run(from, to, { dmg, crit, final, onImpact }) {
      const d = K.box(to), a = boxOr(from, d), m = Math.max(d.w, d.h);
      sfx('ab', 'sniper:hit');
      fly('ink-star', 70, 11, K.arc(a, d, 0, 3), { dur: 80, face: true, s0: 0.5, fade: true, easing: 'linear' });
      K.later(60, () => {
        if (crit || final) { K.impact(to, a, { kind: 'star', dmg, crit, final, onImpact }); return; }
        onImpact?.();
        if (!K.layer || !live(to)) return;
        K.recoil(to, a, 1.1);
        star4(d, Math.max(60, m * 1.1), 45);
        K.haptic('heavy');
        K.later(K.HITSTOP, () => { if (!K.layer) return; if (!K.lite) K.debrisAt(d, 'star', Math.max(70, m * 1.3), false, 0, true); if (dmg && live(to)) K.number(to, dmg, 'dmg'); });
      });
      return 60;
    },
  },
  // метеор упал: большой «ёж», ударное кольцо по полу, тряска, крупное число
  meteor: {
    gap: () => 560,
    run(from, to, { dmg, crit, final, onImpact }) {
      const d = K.box(to), m = Math.max(d.w, d.h), a = { x: d.x - (d.x < innerWidth / 2 ? 1 : -1) * 120, y: d.y - 200 };
      sfx('ab', 'meteor:hit');
      K.impact(to, a, { kind: 'star', dmg, crit, final, onImpact, power: 1.7 });
      K.shockAt({ x: d.x, y: d.bottom - 4 }, 'star', { from: 0.3, to: 1.4, size: m * 1.5, dur: 560, flat: 0.3 });
      if (!crit && !final) K.shake(9, 420);
      return 70;
    },
  },
  // таран дошёл: широкий плоский «ёж»
  bash: {
    gap: () => 380,
    run(from, to, { dmg, crit, final, onImpact }) {
      const d = K.box(to), a = boxOr(from, d), m = Math.max(d.w, d.h), dur = K.HITSTOP + 250;
      sfx('ab', 'bash:hit');
      if (crit || final) { K.impact(to, a, { kind: 'white', dmg, crit, final, onImpact, power: 1.2 }); return 70; }
      onImpact?.();
      if (!live(to)) return 0;
      K.recoil(to, a, 1.25);
      K.play(K.spr('pow-icon', m * 0.95), [
        { transform: K.pos(d.x, d.y, 'scale(.4, .25)'), opacity: 1, easing: 'cubic-bezier(.1,.9,.2,1)' },
        { transform: K.pos(d.x, d.y, 'scale(1.5, .8)'), opacity: 1, offset: 55 / dur },
        { transform: K.pos(d.x, d.y, 'scale(1.56, .84)'), opacity: 1, offset: (K.HITSTOP + 45) / dur, easing: 'ease-in' },
        { transform: K.pos(d.x, d.y, 'scale(1.9, 1)'), opacity: 0 },
      ], { duration: dur, easing: 'linear' });
      K.haptic('heavy');
      K.later(K.HITSTOP, () => {
        if (!K.layer) return;
        K.shockAt(d, 'icon', { size: m * 1.1, dur: 420, flat: 0.6 });
        if (!K.lite) K.debrisAt(d, 'icon', m * 1.4, false, 0, true);
        if (dmg && live(to)) K.number(to, dmg, 'dmg');
      });
      return 70;
    },
  },
  // быстрый тычок: средний «ёж»
  cover: {
    gap: () => 400,
    run(from, to, { dmg, crit, final, onImpact }) {
      sfx('ab', 'cover:hit');
      hitLite(to, boxOr(from, K.box(to)), { kind: 'icon', dmg, crit, final, onImpact });
      return 70;
    },
  },
  // «ёж» под размер клина: сколько накопила — столько и вернула
  revenge: {
    gap: () => 520,
    run(from, to, { dmg, crit, final, ratio, onImpact }) {
      const d = K.box(to), a = boxOr(from, d), k = tier(ratio);
      sfx('ab', 'revenge:hit');
      K.impact(to, a, { kind: 'white', dmg, crit, final, onImpact, power: k });
      if (K.layer && k > 1.2 && !crit && !final) K.shockAt(d, 'icon', { size: Math.max(d.w, d.h) * 1.4, dur: 560, to: 1.5, delay: 60 });
      return 70;
    },
  },
  // бирка упала в карту: «ёж» под размер числа; все разом
  judgment: {
    gap: (n, more) => (more ? 0 : 480),
    run(from, to, { dmg, crit, final, ratio, onImpact }) {
      const d = K.box(to);
      hitLite(to, { x: d.x, y: d.top - 40 }, { kind: 'icon', dmg, crit, final, onImpact, power: tier(ratio) });
      return 0;
    },
  },
  // соседка делает выпад вбок, вдоль своего ряда; после удара над ней на миг значок-спираль
  frame: {
    gap: () => 520,
    run(from, to, { dmg, crit, final, onImpact }) {
      const d = K.box(to);
      if (!live(from)) { hitLite(to, { x: d.x, y: d.y - 60 }, { kind: 'rebel', dmg, crit, final, onImpact }); return 70; }
      const a = K.box(from);
      sfx('ab', 'frame:hit');
      lunge(from, d, Math.min(46, Math.hypot(d.x - a.x, d.y - a.y) * 0.5), 230, 620);
      K.later(230, () => hitLite(to, a, { kind: 'rebel', dmg, crit, final, onImpact, power: 1.1 }));
      K.later(430, () => { if (K.layer && live(from)) spiral(K.box(from)); });
      return 230;
    },
  },
  // второй такт «Разоружения»: прямой тычок
  disarm: {
    gap: () => 520,
    run(from, to, { dmg, crit, final, onImpact }) {
      const d = K.box(to), a = boxOr(from, d);
      sfx('ab', 'disarm:hit');
      lunge(from, d, 20, 130, 460);
      fly('ink-rebel', 90, 13, K.arc(a, d, 0, 4), { dur: 150, face: true, s0: 0.4 });
      K.later(150, () => K.impact(to, a, { kind: 'rebel', dmg, crit, final, onImpact, power: 1.1 }));
      return 150;
    },
  },
  // сшибка: обе делают выпад навстречу и сталкиваются посередине — общий «ёж», два скрещённых росчерка, два числа
  discord: {
    gap: (n, more) => (more ? 260 : 520),
    run(from, to, { n, dmg, crit, final, onImpact }) {
      const d = K.box(to);
      if (n > 0 || !live(from)) { // второй удар — то же столкновение: число у второй и спирали над обеими
        onImpact?.();
        if (!K.layer) return 0;
        if (live(to)) {
          const a = boxOr(from, d);
          if (crit || final) K.impact(to, a, { kind: 'rebel', dmg, crit, final }); else { K.recoil(to, a, 0.9); if (dmg) K.number(to, dmg, 'dmg'); }
          spiral(d);
        }
        if (live(from)) spiral(K.box(from));
        return 0;
      }
      const a = K.box(from), mid = { x: (a.x + d.x) / 2, y: (a.y + d.y) / 2 }, m = Math.max(d.w, d.h), reach = Math.max(10, Math.hypot(d.x - a.x, d.y - a.y) / 2 - d.w * 0.48);
      sfx('ab', 'discord:hit');
      lunge(from, d, reach, 220, 640);
      lunge(to, a, reach, 220, 640);
      K.later(220, () => {
        onImpact?.();
        if (!K.layer) return;
        K.powAt(mid, 'rebel', m * 0.9);
        slash(mid, 'ab-slash-x', m * 0.9);
        K.haptic('heavy');
        K.later(K.HITSTOP, () => { if (!K.layer) return; K.shockAt(mid, 'rebel', { size: m, dur: 420 }); if (!K.lite) K.debrisAt(mid, 'rebel', m * 1.4, false, 0, true); if (dmg && live(to)) K.number(to, dmg, 'dmg'); });
      });
      return 220;
    },
  },
};

// ---------------------------------------------------------------- события-следствия способности
// Лечение, щит, Смущение, сон и прочее, что идёт за способностью своим событием, — в её манере. Возвращает, сколько ждать
// до следующего события; null — играть обычный эффект. o: to — карта, на которой это происходит; amt / text — подпись;
// val — число; n — которое по счёту такое событие у способности, more — будет ли ещё; last — карта, по которой
// способность только что ударила; onImpact — применить итог
const EV = {
  regen: { heal: (o) => { mend(o.to, o.amt, o.onImpact); return 400; } },
  cleanse: { heal(o) { o.onImpact?.(); K.move(o.to, HOP, { duration: 320, easing: 'ease-out' }); if (o.val > 0) K.number(o.to, o.amt, 'heal'); return o.more ? 90 : 400; } },
  heal2: { heal: (o) => { mend(o.to, o.amt, o.onImpact); return o.more ? 0 : 420; } },
  // капли вытягиваются из цели и летят S-образной дугой к раненой союзнице; на полпути из малиновых становятся мятными
  vampire: {
    heal(o) {
      if (!live(o.last)) { mend(o.to, o.amt, o.onImpact); return 400; }
      const s = K.box(o.last), d = K.box(o.to), L = Math.hypot(d.x - s.x, d.y - s.y) || 1, nx = -(d.y - s.y) / L, ny = (d.x - s.x) / L;
      const pts = Array.from({ length: 9 }, (_, i) => { const u = i / 8, w = Math.sin(u * Math.PI * 2) * 22; return { x: s.x + (d.x - s.x) * u + nx * w, y: s.y + (d.y - s.y) * u + ny * w }; });
      const set = { dur: 410, face: true, s0: 1, easing: 'cubic-bezier(.45,.05,.55,.95)' };
      fly('ab-drops-r', 64, 18, pts, { ...set, op: (u) => (u === 0 ? 0 : u < 0.45 ? 1 : u > 0.6 ? 0 : 1 - (u - 0.45) / 0.15) });
      fly('ab-drops-m', 64, 18, pts, { ...set, op: (u) => (u < 0.45 ? 0 : u > 0.6 ? 1 : (u - 0.45) / 0.15) });
      K.later(400, () => mend(o.to, o.amt, o.onImpact));
      return 800;
    },
  },
  // обе карты разом «переворачиваются»: сжались по ширине в ноль и раскрылись — уже с чужим запасом Харизмы
  lifeswap: {
    lifeswap(o) {
      for (const e of [o.a, o.to]) if (live(e)) K.move(e, [{ transform: 'none', easing: 'ease-in' }, { transform: 'scaleX(.02)', offset: 0.5, easing: 'ease-out' }, { transform: 'none' }], { duration: 300, easing: 'linear' });
      K.later(150, () => {
        o.onImpact?.();
        if (!K.layer) return;
        if (live(o.a)) { const b = K.box(o.a); K.number(o.a, o.up, 'heal'); K.shockAt(b, 'muse', { from: 0.5, to: 1.3, size: Math.max(b.w, b.h), dur: 460 }); }
        if (live(o.to)) { const b = K.box(o.to); K.number(o.to, o.down, 'dmg'); K.shockAt(b, 'rebel', { from: 0.5, to: 1.3, size: Math.max(b.w, b.h), dur: 460 }); }
        K.haptic('medium');
      });
      return 700;
    },
  },
  // она снова на подиуме: белый силуэт заливает цветом сверху вниз, карта мягко встаёт, пыль
  revive: {
    revive(o) {
      const d = K.box(o.to), v = el('bfx-veil');
      v.style.cssText = `width:${d.w}px;height:${d.h}px;margin:${-d.h / 2}px 0 0 ${-d.w / 2}px`;
      K.play(v, [
        { transform: K.pos(d.x, d.y, 'scale(1)'), opacity: 0.95, easing: 'ease-in' },
        { transform: K.pos(d.x, d.y + d.h * 0.3, 'scale(1, .4)'), opacity: 0.85, offset: 0.6 },
        { transform: K.pos(d.x, d.bottom - 2, 'scale(1, .03)'), opacity: 0 },
      ], { duration: 240, easing: 'linear' });
      K.move(o.to, [{ transform: 'translateY(-7px) scale(1.04)' }, { transform: 'translateY(0) scale(1.05, .95)', offset: 0.5, easing: 'ease-out' }, { transform: 'none' }], { duration: 420, easing: 'ease-in' });
      K.later(200, () => {
        if (!K.layer) return;
        if (!K.lite) { K.puffAt({ x: d.x - d.w * 0.4, y: d.bottom - 4 }, -1, 42); K.puffAt({ x: d.x + d.w * 0.4, y: d.bottom - 4 }, 1, 42, 30); }
        if (live(o.to) && o.amt) K.number(o.to, o.amt, 'heal');
        K.haptic('medium');
      });
      return 620;
    },
  },
  // плата своей Харизмой: карта вздрагивает, число тускло-малиновым падает вниз
  allin: {
    selfhit(o) {
      const b = K.box(o.to);
      o.onImpact?.();
      sfx('ab', 'allin:self');
      K.move(o.to, SHIVER, { duration: 300, easing: 'ease-out' });
      K.shockAt(b, 'blood', { from: 0.5, to: 1.15, size: Math.max(b.w, b.h) * 0.9, dur: 380 });
      numberDown(o.to, o.amt);
      return 420;
    },
  },
  // щит вернулся с тараном и лёг на карту Иконы
  bash: { shield(o) { const b = K.box(o.to); o.onImpact?.(); K.htAt(b, 'icon', Math.hypot(b.w, b.h) * 1.2, { dur: 420, under: true }); K.number(o.to, o.text, 'shield'); return 260; } },
  // над раненой союзницей лента раскрывается в шестигранный купол-зонт и опускается на карту
  cover: { shield: (o) => { shielded(o.to, o.text, o.onImpact); return 420; } },
  // лента распадается на щиты: каждый опускается на свою карту
  wall: { shield: (o) => { shielded(o.to, o.amt || o.text, o.onImpact); return o.more ? 90 : 420; } },
  dome: { shield(o) { o.onImpact?.(); K.number(o.to, o.amt || o.text, 'shield'); return o.more ? 70 : 320; } },
  // ночная вуаль съезжает по карте сверху вниз, как опускающееся веко; дальше её держит след
  lullaby: {
    sleep(o) {
      const d = K.box(o.to);
      K.play(K.spr('ab-veil', 0, { w: d.w, h: d.h }), [
        { transform: K.pos(d.x, d.top + d.h * 0.03, 'scaleY(.06)'), opacity: 0.4, easing: 'cubic-bezier(.4,0,.3,1)' },
        { transform: K.pos(d.x, d.y, 'scaleY(1)'), opacity: 1, offset: 0.78 },
        { transform: K.pos(d.x, d.y, 'scaleY(1)'), opacity: 1 },
      ], { duration: 320, easing: 'linear' });
      K.later(250, () => { o.onImpact?.(); K.haptic('light'); });
      return 420;
    },
  },
  // крюк утаскивает карту в запас — она уменьшается до маленькой; запасную выталкивает на подиум: встаёт криво и
  // выпрямляется. shot — снимок уведённой карты (battle-fx capture), mini — её место в запасе
  kick: {
    swap(o) {
      const { shot, to, mini } = o;
      if (!shot) return null;
      sfx('ab', 'kick:out');
      const side = shot.x < innerWidth / 2 ? -1 : 1, W = innerWidth * 0.62, H = W * (70 / 320), flip = side > 0 ? 'scaleX(-1)' : '';
      const cx = shot.x + side * shot.w * 0.2 + side * W * 0.4, y = shot.y - shot.h * 0.1;
      const m = live(mini) ? K.box(mini) : { x: shot.x + side * innerWidth * 0.6, y: shot.y, w: shot.w * 0.4 }, k = (m.w / shot.w).toFixed(3);
      K.layer.append(shot.clone);
      K.play(shot.clone, [
        { transform: K.pos(shot.x, shot.y, `rotate(${side * 12}deg)`), opacity: 1, easing: 'cubic-bezier(.5,0,.8,.5)' },
        { transform: K.pos(m.x, m.y, `rotate(0deg) scale(${k})`), opacity: 1, offset: 0.85 },
        { transform: K.pos(m.x, m.y, `rotate(0deg) scale(${k})`), opacity: 0 },
      ], { duration: 340, easing: 'linear' });
      K.play(K.spr('ab-cane', 0, { w: W, h: H }), [
        { transform: K.pos(cx + side * 6, y, flip), opacity: 1, easing: 'cubic-bezier(.5,0,.8,.5)' },
        { transform: K.pos(cx + side * W * 1.1, y, flip), opacity: 1 },
      ], { duration: 320, easing: 'linear' });
      if (live(mini)) K.move(mini, [{ opacity: 0 }, { opacity: 0, offset: 0.85 }, { opacity: 1 }], { duration: 340, easing: 'linear' });
      K.move(to, [
        { transform: 'translateY(34px) rotate(-10deg) scale(.86)', opacity: 0, easing: 'cubic-bezier(.2,.8,.3,1)' },
        { transform: 'translateY(-5px) rotate(6deg) scale(1.03)', opacity: 1, offset: 0.5, easing: 'ease-in-out' },
        { transform: 'rotate(-2.5deg)', opacity: 1, offset: 0.78, easing: 'ease-out' },
        { transform: 'none', opacity: 1 },
      ], { duration: 460, delay: 300, easing: 'linear', fill: 'backwards' });
      K.later(560, () => {
        if (!K.layer || K.lite || !live(to)) return;
        const b = K.box(to);
        K.puffAt({ x: b.x - b.w * 0.36, y: b.bottom - 4 }, -1, 42); K.puffAt({ x: b.x + b.w * 0.36, y: b.bottom - 4 }, 1, 42, 30);
      });
      return 780;
    },
  },
  // первый такт: щит разлетается осколками, плашка «щит сорван»; карта остаётся «голой»
  disarm: {
    guardbreak(o) {
      const d = K.box(o.to), m = Math.max(d.w, d.h);
      o.onImpact?.();
      sfx('ab', 'disarm:strip');
      if (!K.lite) K.debrisAt(d, 'glass', m * 1.5);
      K.shockAt(d, 'rebel', { from: 0.5, to: 1.2, size: m * 0.9, dur: 380 });
      K.move(o.to, SHIVER, { duration: 280, easing: 'ease-out' });
      tag(d.x, onCard(d), $t('щит сорван'), 'ux-t-rebel');
      K.haptic('medium');
      return 200;
    },
  },
  // снимок прилип: карту заливает румянец, ставится штамп Смущения (плашка на карте — app.js)
  scandal: {
    stun(o) {
      const d = K.box(o.to);
      o.onImpact?.();
      K.htAt(d, 'energy', Math.hypot(d.w, d.h) * 1.2, { dur: 520 });
      K.move(o.to, [{ transform: 'none' }, { transform: 'scale(.94, .97) translateY(3px)', offset: 0.3 }, { transform: 'rotate(-2deg)', offset: 0.6 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
      K.number(o.to, $t('Смущение'), 'stun', { delay: 60, dy: o.n % 2 ? -22 : 0 }); // у соседних карт подписи на разной высоте
      K.haptic('light');
      return o.more ? 90 : 420;
    },
  },
  // полоса помех дошла до карты: она трижды дёргается вбок и получает штамп Смущения
  riot: {
    stun(o) {
      o.onImpact?.();
      K.move(o.to, [{ transform: 'none' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(-3px)' }, { transform: 'none' }], { duration: 240, easing: 'steps(6, end)' });
      K.number(o.to, $t('Смущение'), 'stun', { delay: 60, dy: o.n % 2 ? -22 : 0 });
      return o.more ? 90 : 420;
    },
  },
};

// ---------------------------------------------------------------- каноничные приёмы Mythic: свой вид у отдельных карт
// У способности 50-го уровня каждой Mythic — приём её героини вместо общего вида (docs/mifiki-priyomy-brif.md; хозяин игры
// 18.11.2026: «способность у них будет одна, а анимация у каждой кастомная… каноничная способность у каждой»). Правила
// боя те же: меняются только картинки, движение и звук. Сами приёмы — battle-own.js (версия 2: сцена в четыре такта;
// первая версия, значки поверх поля, снята в тот же день — «вообще не уровень»): он получает кирпичи этого модуля и
// отдаёт OWN[id карты][id способности] — запись того же вида, что в общих таблицах: time и run (применение),
// hit: { gap, run } (свой удар), ev: { вид: fn } (событие-следствие), trace (рисунок следа на карте вместо общего) и
// end (след сошёл). Чего у записи нет — играет общее. Какая карта применяет, говорит app.js (o.card). Звук —
// sfx('ab', '<способность>@<карта>'), варианты — через двоеточие (sound.js).
const OWNKIT = createOwn({ el, hitLite, live, mend, tag, svg });
const OWN = OWNKIT.OWN;
// выключатель приёмов — только для стенда (просмотр ?scene=abilities ставит window.__abOwn): та же карта под той же
// вставкой показывает общую анимацию, и нагрузку можно сравнить честно
let OWN_ON = true;
export const ownSwitch = (on) => { OWN_ON = !!on; };
const ownOf = (card, id) => (!PLAIN && OWN_ON && card && OWN[card]?.[id]) || null;
// у каких карт есть свой вид способности (просмотр: ?scene=abilities&card=<id>)
export const ownCards = (id) => Object.keys(OWN).filter((card) => OWN[card][id]);
// вставка во весь экран перед приёмом — в цветах героини и с названием приёма (battle-fx.js cutIn, look); нет приёма — null
export const ownLook = (card, id) => (ownOf(card, id) && !K.lite ? (OWNKIT.warm([card]), OWNKIT.look(card, id)) : null);
// героини вышли в бой: их картинки рисуются заранее, а не в ходу боя. units — бойцы обеих команд; берутся только те, у
// кого способность с приёмом открыта и работает в этом бою (боец.ab), — остальным картинки не нужны
// Злодею — ещё и его голоса (sound.js bossVoicesLoad): файлы грузятся заранее, как картинки
export const ownWarm = (units) => {
  if (PLAIN || K.reduced) return;
  const list = (units || []).filter((x) => x && ((x.ab || []).some((id) => OWN[x.id]?.[id]) || OWNKIT.BOSS[x.id]));
  OWNKIT.warm(list.map((x) => x.id));
  for (const x of list) if (OWNKIT.BOSS[x.id]) bossVoicesLoad(x.id);
};
// Злодеи Испытаний и Бездны со своими ударами (04.12.2026: Тарталья — battle-own.js BOSS, остальные девять —
// battle-bosses.js): удар, навык, приём и его следствия — своей сценой вместо общих (воздушный поцелуй Дерзкой, комета
// Звезды, щит Иконы, приём кодом). kind — attack (удар), slash (удар Тартальи по помеченной «Отливом»), skill (замах
// навыка), hit (удар навыка Звезды и Бунтарки), stun (Смущение от навыка Бунтарки), taunt (щит и провокация Иконы), приём
// (riptide, cage, tsukuyomi, mirage, shrine, regen, rumbling, gun, adapt, death), rip (брызги «Отлива»), qhit (удар приёма
// по тянке), shatter (удар по мороку Айзена); чего у злодея нет — играет общее. app.js спрашивает bossHas, вставку берёт
// из bossLook и играет bossPlay. voice у записи — его фраза в начале сцены (sound.js bossVoice)
export const bossHas = (card, kind) => !PLAIN && !K.reduced && !!OWNKIT.BOSS[card]?.[kind];
export const bossLook = (card, kind) => (bossHas(card, kind) && !K.lite ? (OWNKIT.warm([card]), OWNKIT.look(card, kind)) : null);
// o.att() / o.def() — карты (ищутся в момент начала), crit, adv, final, dmg, onImpact; delay — когда начать. Возвращает,
// через сколько мс бой идёт дальше
export function bossPlay(card, kind, o = {}) {
  const B = OWNKIT.BOSS[card]?.[kind], delay = o.delay || 0;
  if (!B || !K.layer || K.reduced || PLAIN) { o.onImpact?.(); return delay; }
  OWNKIT.warm([card]);
  K.later(delay, () => {
    if (!K.layer) return;
    if (o.final) { const d = o.def?.(); if (live(d)) finale(d); }
    if (B.voice) bossVoice(card, B.voice);
    B.run(o);
  });
  return delay + B.time(o);
}
// описания картинок приёма — стенду, для листа картинок
export const ownDefs = (card) => OWNKIT.defs(card);

// ---------------------------------------------------------------- входы
// card — id карты, которая применила способность: у каноничных приёмов Mythic (OWN) своё вместо общего
export const has = (id) => !PLAIN && !!CAST[id];
export const hasHit = (id, card) => !PLAIN && !!(ownOf(card, id)?.hit || HIT[id]);
export const hitGap = (id, n = 0, more = false, card) => (ownOf(card, id)?.hit || HIT[id])?.gap(n, more) ?? 0;
export const hasEv = (id, type, card) => !PLAIN && !!(ownOf(card, id)?.ev?.[type] || EV[id]?.[type]);
// getEl — карта, которая применяет; delay — когда начать (после полёта Вдохновения и вставки)
export function abCast(id, getEl, o = {}, delay = 0) {
  const own = ownOf(o.card, id), A = own?.run ? own : CAST[id];
  if (!A || !K.layer || K.reduced) { o.onImpact?.(); return delay; }
  if (own) OWNKIT.warm([o.card]); // картинки приёма: обычно уже нарисованы (ownWarm при открытии боя)
  o.next ||= [];
  K.later(delay, () => {
    const c = getEl();
    if (!K.layer || !live(c)) { o.onImpact?.(); return; }
    sfx('ab', A === own ? `${id}@${o.card}` : id);
    A.run(c, o);
  });
  return delay + A.time(o);
}
export function abHit(id, fromEl, toEl, o = {}) {
  const A = ownOf(o.card, id)?.hit || HIT[id];
  if (!A || !K.layer || !live(toEl) || K.reduced) { o.onImpact?.(); return 0; }
  if (o.final) finale(toEl);
  return A.run(fromEl, toEl, o);
}
export function abEvent(id, type, o = {}) {
  const f = ownOf(o.card, id)?.ev?.[type] || EV[id]?.[type];
  if (PLAIN || !f || !K.layer || K.reduced || !live(o.to)) return null;
  return f(o);
}

// ---------------------------------------------------------------- след срабатывает
// яд в начале хода: две капли срываются с нижней кромки, карта вздрагивает, «−N» зелёным;
// регенерация: росток качается, по карте снова проходит кольцо, «+N»
export function abTick(kind, unitEl, { dmg = '', onImpact } = {}) {
  if (!K.layer || !live(unitEl)) { onImpact?.(); return 0; }
  if (kind === 'regen' && !PLAIN && !K.reduced) {
    sfx('ab', 'regen:tick');
    const tr = unitEl.querySelector('.ux-tr.regen');
    if (tr) K.move(tr, [{ transform: 'none' }, { transform: 'rotate(-9deg)', offset: 0.3 }, { transform: 'rotate(7deg)', offset: 0.65 }, { transform: 'none' }], { duration: 420, easing: 'ease-in-out' });
    mend(unitEl, dmg, onImpact);
    return 420;
  }
  onImpact?.();
  if (PLAIN || kind !== 'poison') { K.number(unitEl, dmg, kind === 'regen' ? 'heal' : 'dmg'); return 380; }
  sfx('ab', 'poison:tick');
  const d = K.box(unitEl);
  if (!K.reduced) {
    const w = d.w * 0.63, x = d.left + d.w * 0.625; // капли — под потёками на 0,38 и 0,87 ширины карты
    K.play(K.spr('ab-drop2', 0, { w, h: w * (60 / 144) }), [
      { transform: K.pos(x, d.bottom - 7, 'scale(1, .6)'), opacity: 0 },
      { transform: K.pos(x, d.bottom - 1, 'scale(1)'), opacity: 1, offset: 0.25, easing: 'ease-in' },
      { transform: K.pos(x, d.bottom + 19, 'scale(1, 1.15)'), opacity: 0 },
    ], { duration: 460, easing: 'linear' });
    K.move(unitEl, [{ transform: 'none' }, { transform: 'translateX(-2px) rotate(-.8deg)', offset: 0.25 }, { transform: 'translateX(2px) rotate(.8deg)', offset: 0.6 }, { transform: 'none' }], { duration: 300, easing: 'ease-out' });
  }
  K.number(unitEl, dmg, 'poison');
  return 420;
}
// шипы в ответ на удар: рамка делает выпад, шип летит обратно в ударившую, у неё «−N»
export function abReact(kind, ownerEl, hitterEl, { dmg = '', onImpact } = {}) {
  if (!K.layer || !live(hitterEl)) { onImpact?.(); return 0; }
  if (PLAIN || kind !== 'thorns' || !live(ownerEl) || K.reduced) { onImpact?.(); K.number(hitterEl, dmg, 'dmg'); return 380; }
  sfx('ab', 'thorns:back');
  const a = K.box(ownerEl), d = K.box(hitterEl);
  const tr = ownerEl.querySelector('.ux-tr.thorns');
  if (tr) K.move(tr, [{ transform: 'none', easing: 'cubic-bezier(.1,.9,.2,1)' }, { transform: 'scale(1.16, 1.1)', offset: 0.3, easing: 'ease-in-out' }, { transform: 'scale(.98)', offset: 0.65 }, { transform: 'none' }], { duration: 300, easing: 'linear' });
  // шип срывается с рамки с той стороны, что ближе к ударившей
  const ang = Math.atan2(d.y - a.y, d.x - a.x), s = { x: a.x + Math.cos(ang) * a.w * 0.5, y: a.y + Math.sin(ang) * a.h * 0.5 };
  const pts = K.arc(s, d, 0, 5), rot = `rotate(${ang.toFixed(3)}rad)`;
  K.play(K.spr('ab-thorn-shot', 0, { w: 48, h: 16 }), pts.map((p, i) => ({ transform: K.pos(p.x, p.y, `${rot} scale(${i === 0 ? 0.4 : 1})`), opacity: i === pts.length - 1 ? 0.5 : 1 })),
    { duration: 170, delay: 50, easing: 'cubic-bezier(.4,0,.8,.6)' });
  K.later(220, () => {
    onImpact?.();
    if (!K.layer || !live(hitterEl)) return;
    const m = Math.max(d.w, d.h);
    K.recoil(hitterEl, a, 0.6);
    K.shockAt(d, 'icon', { size: m * 0.8, dur: 360 });
    if (!K.lite) K.debrisAt(d, 'thorn', m * 1.1);
    K.number(hitterEl, dmg, 'dmg');
  });
  return 520;
}
// похищенная вернулась: занавес прилетает на её место, под ним — снова она. Пока занавес летит, на подиуме стоит
// прежний силуэт; onImpact (она снова на месте — состояние боя меняет app.js) — когда занавес его накрыл
export function abReturn(unitEl, { onImpact } = {}) {
  if (PLAIN || !K.layer || !live(unitEl) || K.reduced) { onImpact?.(); return 0; }
  sfx('ab', 'kidnap:back');
  const d = K.box(unitEl), cw = d.w * 1.34, ch = cw * (340 / 240), side = d.x < innerWidth / 2 ? -1 : 1, y = d.top - d.h * 0.1 + ch * 0.45;
  K.play(K.spr('ab-curtain', 0, { w: cw, h: ch }), [
    { transform: K.pos(d.x + side * innerWidth * 0.9, y - 30, `scale(.75, 1.05) rotate(${side * 18}deg)`), opacity: 1, easing: 'cubic-bezier(.2,.7,.3,1)' },
    { transform: K.pos(d.x, y, 'scale(1)'), opacity: 1, offset: 0.42 },
    { transform: K.pos(d.x, y, 'scale(1)'), opacity: 1, offset: 0.54, easing: 'ease-in' },
    { transform: K.pos(d.x, y + d.h * 0.7, 'scale(1.02, .25)'), opacity: 0 },
  ], { duration: 560, easing: 'linear' });
  K.later(250, () => {
    onImpact?.();
    if (!K.layer) return;
    if (live(unitEl)) K.move(unitEl, [{ transform: 'scale(.92)' }, { transform: 'scale(1.06)', offset: 0.55, easing: 'ease-out' }, { transform: 'none' }], { duration: 300, easing: 'ease-out' });
    K.haptic('light');
  });
  K.later(360, () => { if (K.layer && !K.lite) { K.puffAt({ x: d.x - d.w * 0.4, y: d.bottom - 4 }, -1, 40); K.puffAt({ x: d.x + d.w * 0.4, y: d.bottom - 4 }, 1, 40, 30); } });
  return 560;
}
// проснулась: вуаль рывком уходит вверх, у месяца вспышка, карта встаёт ровно (наклон снимает skin.css)
export function abWake(unitEl) {
  if (PLAIN || !K.layer || !live(unitEl) || K.reduced) return 0;
  sfx('ab', 'lullaby:wake');
  const d = K.box(unitEl);
  K.play(K.spr('ab-veil', 0, { w: d.w, h: d.h }), [
    { transform: K.pos(d.x, d.y, 'scaleY(1)'), opacity: 0.9 },
    { transform: K.pos(d.x, d.top - d.h * 0.1, 'scaleY(.12)'), opacity: 0 },
  ], { duration: 140, easing: 'cubic-bezier(.5,0,.9,.5)' });
  K.flareAt({ x: d.x + d.w * 0.3, y: d.top + d.h * 0.18 }, 40, 240, 60);
  K.move(unitEl, [{ transform: 'none' }, { transform: 'translateY(-4px) scale(1.03)', offset: 0.4 }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
  return 200;
}
// ослеплённая бьёт мимо: её выпад уходит в сторону от цели, у цели — плашка «мимо» (блик на карте гаснет — app.js)
export function abMiss(attEl, defEl) {
  if (!K.layer || !live(defEl)) return 0;
  const d = K.box(defEl);
  if (PLAIN || K.reduced || !live(attEl)) { K.number(defEl, $t('мимо'), 'info'); return 420; }
  const a = K.box(attEl), L = Math.hypot(d.x - a.x, d.y - a.y) || 1, nx = (d.x - a.x) / L, ny = (d.y - a.y) / L, side = a.x <= d.x ? -1 : 1;
  K.move(attEl, [
    { transform: 'none', easing: 'cubic-bezier(.3,0,.5,1)' },
    { transform: `translate(${(nx * 22 + side * 26).toFixed(1)}px, ${(ny * 22).toFixed(1)}px) rotate(${side * 9}deg)`, offset: 0.36, easing: 'ease-out' },
    { transform: `translate(${(nx * 10 + side * 14).toFixed(1)}px, ${(ny * 10).toFixed(1)}px) rotate(${side * 4}deg)`, offset: 0.62, easing: 'cubic-bezier(.4,0,.3,1)' },
    { transform: 'none' },
  ], { duration: 480, easing: 'linear' });
  K.later(170, () => { if (K.layer) tag(d.x + side * d.w * 0.5, d.top + d.h * 0.2, $t('мимо'), 'ux-t-star'); });
  return 440;
}
// овации: по Иконе ударили — из неё вылетает кристалл Вдохновения и летит в шкалу (toEl); onImpact — звёздочка на
// рамке гаснет
export function abOvation(unitEl, toEl, { onImpact } = {}) {
  onImpact?.();
  if (PLAIN || !K.layer || !live(unitEl) || !toEl || K.reduced) return 0;
  sfx('ab', 'ovation:gain');
  const a = K.box(unitEl), d = K.box(toEl), from = { x: a.x, y: a.y - a.h * 0.2 }, pts = K.arc(from, d, (a.x < d.x ? -1 : 1) * 40, 8), last = pts.length - 2;
  K.play(K.spr('ab-gem', 26), [
    { transform: K.pos(from.x, from.y, 'scale(.2) rotate(-30deg)'), opacity: 0 },
    { transform: K.pos(from.x, from.y - 8, 'scale(1.3) rotate(8deg)'), opacity: 1, offset: 0.16, easing: 'cubic-bezier(.6,0,.3,1)' },
    ...pts.slice(1).map((q, i) => ({ transform: K.pos(q.x, q.y, `scale(${i === last ? 0.7 : 1}) rotate(${(i + 1) * 40}deg)`), opacity: i === last ? 0.2 : 1, offset: 0.2 + ((i + 1) / (pts.length - 1)) * 0.8 })),
  ], { duration: 420, easing: 'linear' });
  return 400;
}
// «Отражение» срабатывает: чужой удар долетает до стекла, стекло белеет — и тот же удар летит обратно (abReflectBack —
// на событии abhit следом). via — чем били: attack (волна стиля), hit (навык роли), abhit (способность); last — это
// последнее отражение: панель рассыпается. Старый сервер не говорит, чем били, — тогда без полёта
export function abReflect(ownerEl, attEl, { via, style, role, last = false, onImpact, delay = 0 } = {}) {
  if (!K.layer || !live(ownerEl)) { onImpact?.(); return 0; }
  if (PLAIN || K.reduced) { onImpact?.(); K.number(ownerEl, $t('отражено'), 'shield'); return 260; }
  const c = K.box(ownerEl);
  let travel = 0;
  if (via && live(attEl)) {
    const a = K.box(attEl);
    K.later(delay, () => { if (K.layer && live(attEl)) lunge(attEl, c, 16, 120, 420); });
    travel = via === 'attack' ? K.wave(style, a, c, delay) : streak(role, a, c, delay);
  }
  K.later(delay + travel, () => {
    onImpact?.(); // счётчик на панели — на один меньше
    if (!K.layer) return;
    sfx('ab', 'reflect:back');
    veilOn(c, 0.9, 150);
    K.shockAt(c, 'icon', { from: 0.6, to: 1.25, size: Math.max(c.w, c.h), dur: 380 });
    tag(c.x, onCard(c), $t('отражено'), 'ux-t-icon');
    if (last && !K.lite) K.debrisAt(c, 'glass', Math.max(c.w, c.h) * 1.5, false, 120);
    K.haptic('medium');
  });
  return delay + travel + 150;
}
export function abReflectBack(ownerEl, attEl, { via, style, role, dmg = '', crit = false, final = false, onImpact } = {}) {
  if (!K.layer || !live(attEl)) { onImpact?.(); return 0; }
  if (PLAIN || K.reduced || !live(ownerEl)) { onImpact?.(); K.number(attEl, dmg, 'dmg'); return 380; }
  const c = K.box(ownerEl), a = K.box(attEl);
  const travel = via === 'attack' ? K.wave(style, c, a, 0) : streak(role, c, a, 0);
  K.later(travel, () => K.impact(attEl, c, { kind: via === 'attack' ? style : role === 'star' || role === 'rebel' ? role : 'white', dmg, crit, final, onImpact, mini: via === 'attack' }));
  return travel + 420;
}
// «Страж» отвечает на удар по своим: смазанным рывком долетает до ударившей, короткий тычок, возврат — за полсекунды
export function abGuard(guardEl, toEl, { dmg = '', crit = false, final = false, onImpact } = {}) {
  if (!K.layer || !live(toEl)) { onImpact?.(); return 0; }
  if (PLAIN || K.reduced || !live(guardEl)) { onImpact?.(); K.number(toEl, dmg, 'dmg'); return 380; }
  sfx('ab', 'guard:hit');
  const g = K.box(guardEl), d = K.box(toEl), L = Math.hypot(d.x - g.x, d.y - g.y) || 1, k = Math.max(20, L - d.h * 0.9);
  const tf = (q) => `translate(${(((d.x - g.x) / L) * q).toFixed(1)}px, ${(((d.y - g.y) / L) * q).toFixed(1)}px)`;
  K.move(guardEl, [
    { transform: 'none', easing: 'cubic-bezier(.5,0,.9,.5)' },
    { transform: `${tf(k)} scale(1.04)`, offset: 0.32, easing: 'linear' },
    { transform: tf(k - 8), offset: 0.46, easing: 'cubic-bezier(.3,0,.3,1)' },
    { transform: 'none' },
  ], { duration: 500, easing: 'linear' });
  fly('ink-icon', L * 0.7, 14, K.arc(g, d, 0, 3), { dur: 160, face: true, s0: 0.5, fade: true });
  K.later(160, () => hitLite(toEl, g, { kind: 'icon', dmg, crit, final, onImpact, power: 0.8 }));
  return 500;
}
// Метеор падает (начало хода той, кто его вызвал): круг на подиуме растёт, комета входит из верхнего угла по диагонали.
// Дальше — удар (HIT.meteor); empty — место пустое: метеор бьёт в подиум — пыль, без числа
export function abMeteor(placeEl, { empty = false, onImpact } = {}) {
  if (PLAIN || !K.layer || !placeEl || !placeEl.isConnected || K.reduced) { onImpact?.(); return empty ? 300 : 0; }
  sfx('ab', 'meteor:fall');
  const r = placeEl.getBoundingClientRect(), card = placeEl.querySelector('.card');
  const d = card ? K.box(placeEl) : { x: r.left + r.width / 2, y: r.top + r.width * 0.75, w: r.width, h: r.width * 1.5, bottom: r.top + r.width * 1.5 };
  const tr = placeEl.querySelector('.ux-tr.meteor');
  if (tr) K.move(tr, [{ transform: 'none' }, { transform: 'scale(1.3)', offset: 0.6 }, { transform: 'scale(1.18)' }], { duration: 380, easing: 'ease-out' });
  const side = d.x < innerWidth / 2 ? 1 : -1, start = { x: d.x - side * innerWidth * 0.55, y: Math.max(-60, d.y - innerHeight * 0.5) }, w = d.w * 2.1;
  fly('ab-meteor', w, w * (150 / 320), K.arc(start, d, 0, 4), { dur: 200, delay: 180, face: true, back: -w * 0.28, s0: 0.7, s1: 1.05, easing: 'cubic-bezier(.5,0,.9,.6)' });
  K.later(380, () => {
    onImpact?.();
    if (!empty || !K.layer) return;
    K.shockAt({ x: d.x, y: d.bottom - 4 }, 'star', { from: 0.3, to: 1.3, size: d.w * 1.5, dur: 520, flat: 0.3 });
    K.puffAt({ x: d.x - d.w * 0.3, y: d.bottom - 6 }, -1, 54); K.puffAt({ x: d.x + d.w * 0.3, y: d.bottom - 6 }, 1, 54, 30);
    if (!K.lite) K.debrisAt({ x: d.x, y: d.bottom - 10 }, 'grey', d.w * 1.6);
    K.shake(6, 300);
    K.haptic('heavy');
  });
  return empty ? 760 : 380;
}
// след один раз вспыхивает: мишень — когда по отмеченной бьют; золотая кайма — перед каждым действием «Звёздного часа»
export function abFlash(kind, unitEl) {
  if (PLAIN || !K.layer || !live(unitEl) || K.reduced) return;
  const tr = unitEl.querySelector(`.ux-tr.${kind}`);
  if (!tr) return;
  const k = kind === 'mark' ? 1.4 : 1.08;
  K.move(tr, [{ transform: 'none' }, { transform: `scale(${k})`, offset: 0.3, easing: 'ease-out' }, { transform: 'none' }], { duration: 300, easing: 'ease-out' });
  if (kind === 'starhour') { const b = K.box(unitEl); K.flareAt({ x: b.x + b.w * 0.42, y: b.top + b.h * 0.08 }, 50, 260); }
}
// «На бис»: союзница повторяет действие — от её карты расходится полупрозрачный двойник
export function abEcho(unitEl) {
  if (PLAIN || !K.layer || !live(unitEl) || K.reduced || K.lite) return;
  const shot = capture(unitEl);
  if (!shot) return;
  K.layer.append(shot.clone);
  K.play(shot.clone, [{ transform: K.pos(shot.x, shot.y, 'scale(1)'), opacity: 0.5 }, { transform: K.pos(shot.x, shot.y, 'scale(1.24)'), opacity: 0 }], { duration: 420, easing: 'ease-out' });
}
// срок «Купола» вышел: грани тихо осыпаются (card — чей был купол: у каноничного приёма своя концовка)
export function abDomeEnd(els = [], card = '') {
  if (PLAIN || !K.layer || K.reduced || K.lite) return 0;
  const list = els.filter(live);
  if (!list.length) return 0;
  const own = ownOf(card, 'dome');
  if (own?.end) return own.end(list);
  sfx('ab', 'dome:end');
  for (const e of list) { const b = K.box(e); K.debrisAt(b, 'glass', Math.max(b.w, b.h) * 1.3, false, 0, true); }
  return 260;
}
