// Новогодний ивент «12 огней» (14.12.2026) — клиент. Сервер — server/game/newyear.js, числа — NEWYEAR в server/config.js (в ростере —
// roster.ny), состояние игрока — me.ny (nyBrief), окно — api('ny') (nyView). Хозяин игры утвердил план и сказал: «все 18 сделаем,
// начинай строить все … оформи все красиво приятно лучше черновика х100».
// Окно — во весь экран (классы ny-wrap / ny-sheet ставит модуль), вкладки: «Гирлянда» (12 огней, огонь дня, открытки глав, Путь
// Основательницы), «Рулетка» (барабан подарков: снежинки или вращения за звёзды), «Рейд» (ледяной босс недели, общая шкала,
// десятка лучших), «Ёлка» (подарки согильдийцам). На арене — плитка ивента (plate), в итогах — плашка огня и снежинок (after).
// Вечных анимаций нет: огни горят ровным светом; барабан крутится один раз на вращение; в .lite и при «меньше движения» — сразу
// итог. Обработчики — с приставкой ny, поля общего состояния — S.ny* (nyTab, nyV, nyRot, nySpinning, nyOdds, nyRes). Стили — блок
// NY14 в конце skin.css (классы ny-*).
import { $t, locale } from '/i18n.js';

const V = 1; // версия картинок ивента (visuals/ny, icons/ny-snow*, stars/ny-*): перерисовал — подними
const DAY = 864e5;
// снежинка — значок валюты ивента (Nano Banana 3, tools/prompts/newyear-2026.md)
const SNOW = (cls = '') => `<img class="ny-sn${cls ? ` ${cls}` : ''}" src="/visuals/icons/ny-snow-sm.webp?v=${V}" alt="" width="64" height="64" decoding="async">`;
const SNOW_IC = `<img class="rw-img ic-img" src="/visuals/icons/ny-snow.webp?v=${V}" alt="" width="160" height="160" decoding="async">`;
// цвета огней гирлянды по кругу (у 7-го и 12-го — золото: их награды крупнее)
const BULB = ['#ff5197', '#ff9846', '#45eaff', '#bc81ff', '#45f2ac', '#ff645e'];
const bulbC = (i) => (i === 6 || i === 11 ? '#ffce40' : BULB[i % BULB.length]);
// значок вращения рулетки — маленький барабан (рисуется здесь же: картинки под него нет)
const WHEEL_IC = `<svg class="ny-wic" viewBox="0 0 40 40" aria-hidden="true" stroke="#0b0516" stroke-width="2" stroke-linejoin="round">
  <circle cx="20" cy="20" r="19" fill="#b97dff"/>
  <circle cx="20" cy="20" r="15" fill="#33205a"/>
  <path d="M20 20 14 6Q20 4 26 6ZM20 20 34 14Q36 20 34 26ZM20 20 26 34Q20 36 14 34ZM20 20 6 26Q4 20 6 14Z" fill="#ff5aa5" stroke-width="1.4"/>
  <path d="M20 10 23 17 30 20 23 23 20 30 17 23 10 20 17 17Z" fill="#d3ffff"/>
  <path d="M13 1H27L20 10Z" fill="#ff88c2"/><path d="M16 3H24" stroke="white"/>
</svg>`;
const svg = (d, extra = '') => `<svg viewBox="0 0 24 24" aria-hidden="true"${extra}>${d}</svg>`;
// Модель гирлянды «Полярная» и её загорание (15.12.2026, хозяин игры: «попроси сам сделать модельку для гирлянды новую красивую
// у астры 6.3 на очень высоком», «и анимацию»; сделала Астра — GPT-6.3 Astra, лист вариантов, видео и замеры —
// E:/uwu-trial/ny-garland-astra/out, хозяин игры: «Да, переноси»). Было: ёлочные лампочки «капля с цоколем» (14.12.2026).
// Полярная звезда. Рёбра из двух цветов туши, фацет, верхняя скоба и подвес.
// У миниатюр свой силуэт с укрупнёнными лучами. Размер патрона не съедает стекло.
const STAR = 'M20 11 26 22 33 19 32 27 40 32 31 37 33 46 26 43 20 58 14 43 7 46 9 37 0 32 8 27 7 19 14 22Z';
const MINI = 'M20 8 26 22 35 19 32 28 40 33 31 38 33 46 26 43 20 57 14 43 7 46 9 38 0 33 8 28 5 19 14 22Z';
const bulbSvg = (n = '') => {
  if (!n) return `<svg class="nyb" viewBox="0 0 40 58" aria-hidden="true"><path d="M15 0h10l3 13H12Z" fill="#f2c674" stroke="#160b2a" stroke-width="3"/><path d="${MINI}" fill="currentColor" stroke="#140a28" stroke-width="4" stroke-linejoin="round"/><path d="M20 17 24 29 32 33 23 35 20 46 17 35 8 33 17 29Z" fill="#fffce0"/></svg>`;
  const big = n === 7 || n === 12;
  return `<svg class="nyb" viewBox="0 0 40 62" aria-hidden="true">
    <path class="ny-rim" d="${STAR}" stroke-linejoin="round"/>
    <path class="ny-glass" d="${STAR}" stroke="#100720" stroke-width="3.4" stroke-linejoin="round"/>
    <path class="ny-lens" d="${STAR}" fill="var(--c)"/>
    <path d="M20 11 26 22 20 26 14 22ZM0 32 12 29 8 27ZM7 46 12 35 14 43ZM26 43 29 36 33 46Z" fill="#fff" opacity=".44"/>
    <path d="M7 19 16 25 8 27ZM33 19 25 24 32 27ZM40 32 28 32 24 41 20 58 26 43 33 46 31 37ZM7 46 16 40 20 58 14 43Z" fill="#250942" opacity=".46"/>
    <path d="M20 19 24 26 29 27 35 32 28 36 25 40 20 50 15 40 12 36 5 32 12 28 16 26ZM4 12Q4 18 -2 18Q4 18 4 24Q4 18 10 18Q4 18 4 12M36 41 37 44 40 45 37 46 36 49 35 46 32 45 35 44Z" fill="#fffdeb" class="ny-core"/>
    <path d="M16 14 16 19 20 24 24 19 24 14M11 31 4 32 10 34M29 31 36 32 30 34M17 42 20 51 23 42" stroke="#fffbd3" fill="none" stroke-width="2.1" class="ny-wick"/>
    <path d="M8 20 14 23 19 15 16 26 5 31 10 27ZM34 32H39L29 37 31 42 27 37Z" fill="white" class="ny-sheen"/>
    <path d="M20 10V4M15 6Q15 -1 20 0Q25 -1 25 6L23 10H17Z" fill="#926039" stroke="#100a23" stroke-width="2.5"/>
    <path d="M17 6V2H20V6ZM23 6V2H24V6Z" fill="#fff4b6"/>
    <path d="M14 7H26L28 14 23 13 20 17 17 13 12 14Z" fill="#e79c46" stroke="#170d25" stroke-width="2" stroke-linejoin="round"/>
    <path d="M14 8H26L22 10 20 14 18 10 14 11Z" fill="#fff2ab"/>
    ${big ? '<path d="M9 16 4 7 13 11 20 5 27 11 36 7 31 16 24 15 20 19 16 15ZM20 52 23 57 20 62 17 57Z" fill="#ffc653" stroke="#2e1121" stroke-width="1.8"/><path d="M6 9 11 14 16 13 20 17 24 13 29 14 34 9 26 12 20 7 14 12Z" fill="#fff4bb"/><path d="M20 8 23 11 20 15 17 11Z" fill="#d73950"/>' : ''}
    <text class="b-n" x="20" y="38">${n}</text></svg>`;
};
// Две жилы меняются местами каждые 10 единиц. Одна и та же парабола для скоб и рисунка шнура.
const wireY = (u) => 4 + 68 * u * (1 - u);
const WIRE_Y = [0, 1, 2, 3, 4, 5].map(k => +(wireY((k + .5) / 6) * 20 / 26).toFixed(2));
const WIRE_ROT = [6, 3, 1, -1, -3, -6];
const wireSvg = (small = false) => {
  let a = 'M0 4', b = a;
  for (let x = 0; x < 600; x += 10) {
    const y = wireY((x + 5) / 600), s = x % 20 ? -3.5 : 3.5;
    const end = ` ${x + 10} ${wireY((x + 10) / 600).toFixed(1)}`;
    a += `Q${x + 5} ${(y + s).toFixed(1)}${end}`;
    b += `Q${x + 5} ${(y - s).toFixed(1)}${end}`;
  }
  return `<svg class="${small ? 'ny-pl-wire-l' : 'ny-wire-l'}" viewBox="0 0 600 26" preserveAspectRatio="none" fill="none" aria-hidden="true">
    <path d="M0 4Q300 38 600 4" stroke="#0a071e" stroke-width="7"/>
    <path d="${a}" stroke="#77b4cc" stroke-width="2.6"/><path d="${b}" stroke="#ab704e" stroke-width="2.4"/>
    <path d="${b}" stroke="#ffe2a1" stroke-width="1.6" stroke-dasharray="5 16"/></svg>`;
};
const WIRE = wireSvg(), PL_WIRE = wireSvg(true);

// ---------- ёлка в снежном шаре: рисунок (вкладка «Ёлка»; 15.12.2026, хозяин игры: «дай астре оформить елку чтоб свг нарисовала
// в стилистике бота»; этот вариант — Claude, для сравнения с Астрой и Dot) ----------
// Один SVG 300×322: стеклянный шар с ночью и сиянием, ёлка из четырёх ярусов (два тона с жёсткой границей, контур тушью, белые
// грани, тень яруса на нижнем), снег, латунная подставка — на её табличке HTML-счётчик (.ny-tr-cnt). Наряд: игрушка k — с TR_AT[k]
// игрушек гильдии (первые 20 — каждая), ступени — гирлянда «Полярная» (60), банты (150), Полярная звезда загорается (300), подарки
// под ёлкой (500); сердечки — твои подарки сегодня (до трёх). Рисунок неподвижен: разовые анимации — trAfter в createNewYear.
const TR_INK = '#160b2a';
const tr1 = (v) => Math.round(v * 10) / 10;
const TR_CX = 150;
const TR_TIERS = [[44, 96, 36, 3], [70, 134, 54, 4], [102, 174, 72, 5], [136, 216, 88, 6]]; // вершина, низ, полуширина низа, зубцы
const trHalf = (t, y) => t[2] * (y - t[0]) / (t[1] - t[0]);
function trZig(t) { // нижний край яруса слева направо: зубцы вниз, выемки вверх
  const [, b, hw, m] = t, pts = [];
  for (let i = 0; i <= m; i++) {
    const x = TR_CX - hw + i * 2 * hw / m;
    pts.push([x, b + 3 * Math.sin(Math.PI * i / m)]);
    if (i < m) pts.push([x + hw / m, b - 8 + 3 * Math.sin(Math.PI * (i + .5) / m)]);
  }
  return pts;
}
const trTierD = (t) => `M${TR_CX} ${t[0]}` + trZig(t).map(([x, y]) => `L${tr1(x)} ${tr1(y)}`).join('') + 'Z';
const trZigD = (t) => trZig(t).map(([x, y], i) => `${i ? 'L' : 'M'}${tr1(x)} ${tr1(y)}`).join('');
// провисы гирлянды по ярусам: левый конец, правый конец, провис
const TR_SWAGS = [[76, 79, 7], [109, 114, 11], [146, 152, 13], [184, 190, 15]].map(([yl, yr, sag], i) => {
  const t = TR_TIERS[i], xl = TR_CX - trHalf(t, yl) + 2, xr = TR_CX + trHalf(t, yr) - 2, yc = (yl + yr) / 2 + 2 * sag;
  return { d: `M${tr1(xl)} ${yl}Q${TR_CX} ${tr1(yc)} ${tr1(xr)} ${yr}`,
    at: (u) => [(1 - u) ** 2 * xl + 2 * u * (1 - u) * TR_CX + u * u * xr, (1 - u) ** 2 * yl + 2 * u * (1 - u) * yc + u * u * yr] };
});
const TR_BOWS = [[114, 98], [186, 98], [97, 136], [203, 136], [80, 176], [220, 176]];
const TR_HEARTS = [[125, 190], [150, 186], [175, 190]];
// места игрушек: густая сетка в видимой части ярусов мимо гирлянды, бантов и сердечек; каждое следующее — дальше всех от занятых,
// пока между шариками не меньше 12,6 (так шарики не налезают друг на друга; выходит 38 мест)
const TR_SEATS = (() => {
  const ok = [], near = (p, q, d) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 < d * d;
  const swag = TR_SWAGS.flatMap((s) => Array.from({ length: 21 }, (_, j) => s.at(j / 20)));
  TR_TIERS.forEach((t, i) => {
    for (let y = i ? TR_TIERS[i - 1][1] + 7 : t[0] + 19; y <= t[1] - 6; y += 3) {
      const w = trHalf(t, y) - 7;
      for (let x = TR_CX - w; x <= TR_CX + w; x += 3) {
        const p = [x, y];
        if (!swag.some((q) => near(p, q, 7.4)) && !TR_BOWS.some((q) => near(p, q, 11.5)) && !TR_HEARTS.some((q) => near(p, q, 11))) ok.push(p);
      }
    }
  });
  const first = ok.reduce((a, p) => (Math.hypot(p[0] - TR_CX, p[1] - 160) < Math.hypot(a[0] - TR_CX, a[1] - 160) ? p : a));
  const out = [first], gap = ok.map((p) => Math.hypot(p[0] - first[0], p[1] - first[1]));
  while (out.length < 40) {
    let bi = 0;
    for (let i = 1; i < ok.length; i++) if (gap[i] > gap[bi]) bi = i;
    if (gap[bi] < 12.6) break;
    const q = ok[bi];
    out.push(q);
    for (let i = 0; i < ok.length; i++) gap[i] = Math.min(gap[i], Math.hypot(ok[i][0] - q[0], ok[i][1] - q[1]));
  }
  return out.map(([x, y]) => [tr1(x), tr1(y)]);
})();
// первые 20 игрушек — по шарику на каждую, дальше пороги растут до 480
const TR_AT = TR_SEATS.map((_, k, all) => (k < 20 ? k + 1 : Math.round(24 * 20 ** ((k - 20) / Math.max(1, all.length - 21)))));
const trBalls = (n) => TR_AT.filter((a, k) => k < TR_SEATS.length && n >= a).length;
const TR_HEART = `<path d="M0 7C-4.6 3.8-7 1.2-7-2.2-7-5-4.9-6.8-2.6-6.8-1.3-6.8-.4-6.1 0-5.2.4-6.1 1.3-6.8 2.6-6.8 4.9-6.8 7-5 7-2.2 7 1.2 4.6 3.8 0 7Z"`;
const TR_DEFS = `<defs>
  <radialGradient id="nyTrSky" cx="50%" cy="34%" r="66%"><stop offset="0" stop-color="#43307f"/><stop offset=".62" stop-color="#21174f"/><stop offset="1" stop-color="#140c33"/></radialGradient>
  <radialGradient id="nyTrHalo"><stop offset="0" stop-color="#b98cff" stop-opacity=".34"/><stop offset="1" stop-color="#b98cff" stop-opacity="0"/></radialGradient>
  <radialGradient id="nyTrGlow"><stop offset="0" stop-color="#fff3b0" stop-opacity=".95"/><stop offset=".35" stop-color="#ffd35c" stop-opacity=".55"/><stop offset="1" stop-color="#ffd35c" stop-opacity="0"/></radialGradient>
  <clipPath id="nyTrIn"><circle cx="150" cy="140" r="122"/></clipPath>
  <clipPath id="nyTrBs"><path d="M52 252Q150 274 248 252L262 302Q150 324 38 302Z"/></clipPath>
  ${TR_TIERS.map((t, i) => `<clipPath id="nyTrC${i}"><path d="${trTierD(t)}"/></clipPath>`).join('')}
  <symbol id="nyTrBall" viewBox="-7 -9.5 14 16.5" overflow="visible">
    <path d="M-2.2-9h4.4l.8 3h-6z" fill="#f2c674" stroke="${TR_INK}" stroke-width="1.3" stroke-linejoin="round"/>
    <circle r="5.6" fill="currentColor" stroke="${TR_INK}" stroke-width="1.6"/>
    <path d="M-4.9-2.4A5.3 5.3 0 0 1 2.6-4.6L-.6.4Z" fill="#fff" opacity=".42"/>
    <path d="M4.3 1.6A5.2 5.2 0 0 1-1.4 5.2L1.2 1.2Z" fill="${TR_INK}" opacity=".28"/>
    <circle cx="-2.2" cy="-2.2" r="1.15" fill="#fff"/>
  </symbol>
  <symbol id="nyTrMs" viewBox="0 0 40 58">
    <path d="M15 0h10l3 13H12Z" fill="#f2c674" stroke="${TR_INK}" stroke-width="3"/>
    <path d="${MINI}" fill="currentColor" stroke="${TR_INK}" stroke-width="4" stroke-linejoin="round"/>
    <path d="M20 17 24 29 32 33 23 35 20 46 17 35 8 33 17 29Z" fill="#fffce0"/>
  </symbol>
  <symbol id="nyTrBow" viewBox="-13 -9 26 22" overflow="visible">
    <path d="M-1.5 2-6 11-2.6 10.2-1 12.6 1 3.2ZM1.5 2 6 11 2.6 10.2 1 12.6-1 3.2Z" fill="#e0438f" stroke="${TR_INK}" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M0 0C-4-6-12-8-12-2-12 3-6 3 0 0ZM0 0C4-6 12-8 12-2 12 3 6 3 0 0Z" fill="#ff86c6" stroke="${TR_INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M-11.3-.6C-9 1.6-4.4 1.6-.6.1L-1 1.1C-5 2.9-10.2 2.4-11.3-.6ZM11.3-.6C9 1.6 4.4 1.6.6.1L1 1.1C5 2.9 10.2 2.4 11.3-.6Z" fill="#c2306f"/>
    <path d="M-9.6-4C-8.2-5.6-5.6-4.9-3.6-3.2-6-3.6-8-3.8-9.6-4Z" fill="#fff" opacity=".7"/>
    <rect x="-2.6" y="-2.8" width="5.2" height="5.4" rx="1.6" fill="#ffd0ea" stroke="${TR_INK}" stroke-width="1.4"/>
  </symbol>
  <symbol id="nyTrHeart" viewBox="-8 -10 16 18" overflow="visible">
    <path d="M-2-9.6h4l.6 2.8h-5.2z" fill="#f2c674" stroke="${TR_INK}" stroke-width="1.2" stroke-linejoin="round"/>
    ${TR_HEART} fill="#ff5aa5" stroke="${TR_INK}" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M-6.1-2.6C-6.1-4.6-4.6-5.8-2.8-5.8-1.6-5.8-.8-5-.3-4.3L-2.3-.8C-3.9.4-5.2.4-6.1-2.6Z" fill="#ffb3dc"/>
    <circle cx="-3.6" cy="-3.6" r="1.1" fill="#fff"/>
  </symbol>
  <symbol id="nyTrSpk" viewBox="-5 -5 10 10"><path d="M0-5 1.1-1.1 5 0 1.1 1.1 0 5-1.1 1.1-5 0-1.1-1.1Z" fill="currentColor"/></symbol>
</defs>`;
function trTier(i) {
  const t = TR_TIERS[i], [a, b, hw, m] = t, up = TR_TIERS[i - 1], split = TR_CX + hw * .2;
  const lx = (s) => [TR_CX - hw * s, a + (b - a) * s];
  const [x1, y1] = lx(.2), [x2, y2] = lx(.62);
  return `<path d="${trTierD(t)}" fill="#a65fe0"/>
    <g clip-path="url(#nyTrC${i})">
      <path d="M${TR_CX} ${a - 4}L${TR_CX - hw - 30} ${b + 24}L${tr1(split)} ${b + 24}Z" fill="#e3c3ff"/>
      ${up ? `<path d="${trZigD(up)}" fill="none" stroke="#7134b2" stroke-width="13" stroke-linejoin="round"/>` : ''}
      <path d="M${tr1(x1)} ${tr1(y1)}L${tr1(x2)} ${tr1(y2)}L${tr1(x2 + 6)} ${tr1(y2 - 3)}Z" fill="#fff" opacity=".62"/>
      <path d="${trZigD(t)}" fill="none" stroke="#f6eaff" stroke-width="2.2" stroke-dasharray="0 ${tr1(hw / m * 1.1)} ${tr1(hw / m * .9)} 999" opacity=".55"/>
    </g>
    <path d="${trTierD(t)}" fill="none" stroke="${TR_INK}" stroke-width="3" stroke-linejoin="round"/>`;
}
const TR_STAR_AT = 'translate(150 37) scale(.62) translate(-20 -34)';
const TR_STAR_LIT = `<path d="${STAR}" fill="#ffc653" stroke="${TR_INK}" stroke-width="4.4" stroke-linejoin="round"/>
  <path d="M20 11 26 22 20 32 14 22ZM0 32 20 32 9 37ZM33 19 20 32 32 27ZM7 46 20 32 14 43Z" fill="#fff4bb"/>
  <path d="M20 58V32L26 43ZM7 19 20 32 8 27ZM20 32H40L31 37 33 46Z" fill="#e79c46"/>
  <path d="M20 19 23 29 33 32 23 35 20 47 17 35 7 32 17 29Z" fill="#fffdea"/><path d="M18.4 14 16.2 22 13 21Z" fill="#fff"/>`;
function trGift(x, y, w, h, c1, c2, rib) {
  return `<g class="ny-tr-gift"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="${c2}" stroke="${TR_INK}" stroke-width="2.2"/>
    <path d="M${x + 1.1} ${y + 1.1}h${tr1(w * .56)}v${h - 2.2}h-${tr1(w * .56)}z" fill="${c1}"/>
    <path d="M${x + w / 2 - 2} ${y}v${h}h4v-${h}z" fill="${rib}" stroke="${TR_INK}" stroke-width="1.3"/>
    <rect x="${x - 1.5}" y="${y - 3.5}" width="${w + 3}" height="5" rx="1.5" fill="${c1}" stroke="${TR_INK}" stroke-width="2"/>
    <path d="M${x + w / 2} ${y - 3}c-5-6-10-4-7 0 2 2 5 1 7 0zM${x + w / 2} ${y - 3}c5-6 10-4 7 0-2 2-5 1-7 0z" fill="${rib}" stroke="${TR_INK}" stroke-width="1.3"/>
    <path d="M${x + 3} ${y + 3}v${tr1(h * .45)}" stroke="#fff" stroke-width="1.6" opacity=".6" stroke-linecap="round"/></g>`;
}
const TR_SKY = [[64, 84, 7], [92, 50, 5], [214, 46, 8], [238, 86, 5], [120, 32, 4], [186, 28, 5], [50, 128, 4], [254, 132, 6], [72, 172, 4], [232, 178, 4]]
  .map(([x, y, s]) => `<use href="#nyTrSpk" x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" color="#fff" opacity=".85"/>`).join('')
  + [[84, 110, 1.6], [104, 76, 1.2], [198, 70, 1.5], [222, 112, 1.3], [58, 156, 1.4], [246, 156, 1.6], [96, 200, 1.2], [210, 206, 1.4], [136, 26, 1.1], [168, 40, 1.3], [38, 190, 1.2], [262, 196, 1.1]]
    .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#eaf6ff" opacity=".75"/>`).join('');
const TR_TREE = [3, 2, 1, 0].map(trTier).join('');
// n — игрушек на ёлке, lv — ступеней достигнуто (0–4), mine — твоих подарков сегодня (0–3);
// hide — что спрятать до разовой анимации: игрушки с номера ball, ступени с номера lv, сердечко heart; plate — табличка счётчика
function trSvg({ n = 0, lv = 0, mine = 0 } = {}, hide = {}, plate = true) {
  const inn = (on) => (on ? ' ny-tr-in' : '');
  const balls = TR_SEATS.slice(0, trBalls(n)).map((p, k) => `<use class="ny-tr-b${inn(k >= (hide.ball ?? 99))}" data-k="${k}" href="#nyTrBall" x="${tr1(p[0] - 6)}" y="${tr1(p[1] - 8.2)}" width="12" height="14.2" color="${BULB[(k * 5) % BULB.length]}"/>`).join('');
  const hearts = TR_HEARTS.slice(0, mine).map(([x, y], k) => `<use class="ny-tr-h${inn(k === hide.heart)}" data-k="${k}" href="#nyTrHeart" x="${x - 7}" y="${y - 8.5}" width="14" height="15.8"/>`).join('');
  const lvIn = (i) => inn(i >= (hide.lv ?? 9));
  const garland = lv < 1 ? '' : `<g class="ny-tr-d${lvIn(0)}" data-lv="0">${TR_SWAGS.map((s, i) => `<path d="${s.d}" fill="none" stroke="${TR_INK}" stroke-width="4.2" stroke-linecap="round"/>
      <path d="${s.d}" fill="none" stroke="#77b4cc" stroke-width="1.9"/><path d="${s.d}" fill="none" stroke="#ffe2a1" stroke-width="1.3" stroke-dasharray="3 5"/>
      ${Array.from({ length: i + 3 }, (_, j) => { const [x, y] = s.at((j + .5) / (i + 3)); return `<use class="ny-tr-ms" href="#nyTrMs" x="${tr1(x - 4.4)}" y="${tr1(y - 2)}" width="8.8" height="12.8" color="${BULB[(i * 2 + j) % BULB.length]}"/>`; }).join('')}`).join('')}</g>`;
  const bows = lv < 2 ? '' : `<g class="ny-tr-d${lvIn(1)}" data-lv="1">${TR_BOWS.map(([x, y]) => `<use class="ny-tr-bow" href="#nyTrBow" x="${x - 9}" y="${y - 6}" width="18" height="15"/>`).join('')}</g>`;
  const gifts = lv < 4 ? '' : `<g class="ny-tr-d${lvIn(3)}" data-lv="3">${trGift(84, 214, 28, 21, '#ff86c6', '#d9468f', '#ffd35c')}${trGift(190, 216, 24, 19, '#7fe2ff', '#3a9fe0', '#ff5aa5')}${trGift(117, 228, 18, 14, '#ffe08a', '#e8a43c', '#7fd8ff')}</g>`;
  return `<svg class="ny-tr-svg" viewBox="0 0 300 322" aria-hidden="true">${TR_DEFS}
    <circle cx="150" cy="140" r="150" fill="url(#nyTrHalo)"/>
    <g clip-path="url(#nyTrIn)">
      <circle cx="150" cy="140" r="122" fill="url(#nyTrSky)"/>
      <path d="M24 98C88 46 170 118 280 54L280 74C170 136 88 66 24 118Z" fill="#45eaff" opacity=".14"/>
      <path d="M24 122C96 80 178 142 280 92L280 104C178 156 96 96 24 134Z" fill="#c58bff" opacity=".2"/>
      ${TR_SKY}
      <path d="M14 220Q84 198 150 208Q216 196 286 220V280H14Z" fill="#9dbcf0"/>
      <rect x="141" y="204" width="18" height="26" fill="#7a4126" stroke="${TR_INK}" stroke-width="2.4"/><path d="M142.2 205.2h7v23.6h-7z" fill="#a8623a"/>
      ${TR_TREE}${garland}${bows}${balls}${hearts}
      <path d="M14 232Q92 212 150 220Q210 210 286 232V280H14Z" fill="#eef7ff"/>
      <path d="M14 232Q92 212 150 220Q210 210 286 232" fill="none" stroke="${TR_INK}" stroke-width="2.4"/>
      <path d="M40 236q12-4 22-2M200 232q14-3 26 0" fill="none" stroke="#b5d3fb" stroke-width="2" stroke-linecap="round"/>
      ${gifts}
    </g>
    <g transform="${TR_STAR_AT}">
      ${lv >= 3 ? `<circle class="ny-tr-glow${lvIn(2)}" cx="20" cy="34" r="54" fill="url(#nyTrGlow)"/>` : ''}
      <path d="M20 4V12" stroke="${TR_INK}" stroke-width="4"/>
      <path d="${STAR}" fill="#4b3b8c" stroke="${TR_INK}" stroke-width="4.4" stroke-linejoin="round"/>
      <path d="M20 11 26 22 20 32 14 22ZM0 32 20 32 9 37Z" fill="#6f5fb4"/><path d="M20 58V32L26 43ZM20 32H40L31 37 33 46Z" fill="#2d2160"/>
      ${lv >= 3 ? `<g class="ny-tr-star${lvIn(2)}">${TR_STAR_LIT}</g>` : ''}
    </g>
    <circle cx="150" cy="140" r="124" fill="none" stroke="${TR_INK}" stroke-width="4.6"/>
    <circle cx="150" cy="140" r="120.6" fill="none" stroke="#bfe9ff" stroke-width="1.6" opacity=".45"/>
    <path d="M52 104A104 104 0 0 1 104 40" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".5"/>
    <path d="M44 128A104 104 0 0 1 46 118" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".5"/>
    <path d="M250 190A104 104 0 0 1 214 228" fill="none" stroke="#d8f3ff" stroke-width="3" stroke-linecap="round" opacity=".28"/>
    <use href="#nyTrSpk" x="58" y="50" width="13" height="13" color="#ff9ce8"/>
    <path d="M52 252Q150 274 248 252L262 302Q150 324 38 302Z" fill="#d48a3c"/>
    <g clip-path="url(#nyTrBs)"><path d="M40 250Q110 266 150 267.5V330H30Z" fill="#f6cf7e"/><path d="M30 295Q150 318 270 295V330H30Z" fill="#8a4a26"/></g>
    <path d="M52 252Q150 274 248 252L262 302Q150 324 38 302Z" fill="none" stroke="${TR_INK}" stroke-width="3.6" stroke-linejoin="round"/>
    <path d="M58 258Q150 278 242 258" fill="none" stroke="#fff3c4" stroke-width="2" opacity=".8"/>
    ${plate ? `<rect x="92" y="272" width="116" height="30" rx="9" fill="#1b1033" stroke="${TR_INK}" stroke-width="2.6"/>
    <rect x="95" y="275" width="110" height="24" rx="7" fill="none" stroke="#ffe9b0" stroke-width="1.1" opacity=".55"/>` : ''}
    <path transform="translate(70 281) scale(.32) translate(-20 -32)" d="${STAR}" fill="#fff4bb" stroke="${TR_INK}" stroke-width="5"/>
    <path transform="translate(230 281) scale(.32) translate(-20 -32)" d="${STAR}" fill="#fff4bb" stroke="${TR_INK}" stroke-width="5"/>
  </svg>`;
}
// значки ступеней (что появится на ёлке) и гирлянда над карточками — на символах шара (он всегда на вкладке выше карточек)
const TR_EMB = [
  `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M4 13Q20 30 36 13" fill="none" stroke="${TR_INK}" stroke-width="3.6" stroke-linecap="round"/><path d="M4 13Q20 30 36 13" fill="none" stroke="#77b4cc" stroke-width="1.6"/>${[[9.5, 17.6, 0], [20, 21.4, 2], [30.5, 17.6, 4]].map(([x, y, c]) => `<use href="#nyTrMs" x="${x - 5.5}" y="${y - 2.5}" width="11" height="16" color="${BULB[c]}"/>`).join('')}</svg>`,
  '<svg viewBox="0 0 40 40" aria-hidden="true"><use href="#nyTrBow" x="5" y="8" width="30" height="25"/></svg>',
  `<svg viewBox="0 0 40 40" aria-hidden="true"><g transform="translate(20 21) scale(.58) translate(-20 -34)">${TR_STAR_LIT}</g></svg>`,
  `<svg viewBox="0 0 40 40" aria-hidden="true"><g transform="translate(-75 -195) scale(1)">${trGift(86, 213, 28, 21, '#ff86c6', '#d9468f', '#ffd35c')}</g></svg>`,
];
const TR_TRIM = `<svg class="ny-tr-trim" viewBox="0 0 150 26" aria-hidden="true"><path d="M3 5Q75 26 147 5" fill="none" stroke="${TR_INK}" stroke-width="3.6" stroke-linecap="round"/>
  <path d="M3 5Q75 26 147 5" fill="none" stroke="#77b4cc" stroke-width="1.7"/><path d="M3 5Q75 26 147 5" fill="none" stroke="#ffe2a1" stroke-width="1.2" stroke-dasharray="3 5"/>
  ${[.12, .31, .5, .69, .88].map((u, j) => { const x = 3 + 144 * u, y = 5 + 42 * u * (1 - u); return `<use href="#nyTrMs" x="${tr1(x - 4.6)}" y="${tr1(y - 2)}" width="9.2" height="13.3" color="${BULB[(j * 2 + 1) % BULB.length]}"/>`; }).join('')}</svg>`;
const trHeartIc = (on) => `<svg viewBox="-8 -8 16 16" aria-hidden="true">${TR_HEART} fill="${on ? '#ff5aa5' : '#2b1d58'}" stroke="${TR_INK}" stroke-width="1.6" stroke-linejoin="round"/>${on ? '<path d="M-6.1-2.6C-6.1-4.6-4.6-5.8-2.8-5.8-1.6-5.8-.8-5-.3-4.3L-2.3-.8C-3.9.4-5.2.4-6.1-2.6Z" fill="#ffb3dc"/><circle cx="-3.6" cy="-3.6" r="1.1" fill="#fff"/>' : '<path d="M-4.5-2.4C-4.5-3.8-3.4-4.6-2.4-4.6" fill="none" stroke="#6b58a8" stroke-width="1.2" stroke-linecap="round"/>'}</svg>`;
// всплеск при посадке сердечка — нарисован заранее, у него меняются только прозрачность и масштаб
const TR_BURST = `<svg viewBox="-22 -22 44 44" aria-hidden="true"><path d="M0-21 2.6-6 13-15 6-3.5 21 0 6 3.5 13 15 2.6 6 0 21-2.6 6-13 15-6 3.5-21 0-6-3.5-13-15-2.6-6Z" fill="#ffe3f2"/><path d="M0-13 1.8-3.6 9-8.5 3.6-1.8 13 0 3.6 1.8 9 8.5 1.8 3.6 0 13-1.8 3.6-9 8.5-3.6 1.8-13 0-3.6-1.8-9-8.5-1.8-3.6Z" fill="#ff5aa5"/><circle r="3.4" fill="#fff"/></svg>`;
const CHECK = svg('<path fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l4.5 4.5L19 7.5"/>');
const LOCK = svg('<path fill="currentColor" d="M7 10V8a5 5 0 0 1 10 0v2h.5A1.5 1.5 0 0 1 19 11.5v8a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19.5v-8A1.5 1.5 0 0 1 6.5 10zm2 0h6V8a3 3 0 0 0-6 0z"/>');
const CLOSE = svg('<path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" d="M6 6l12 12M18 6 6 18"/>');
const TAB_IC = {
  garland: svg('<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" d="M2 5c6 5 14 5 20 0"/><path fill="currentColor" d="M6.2 8.3h2.6l.4 1.6c1.3 1 1.7 3 .9 4.6-.8 1.6-3.6 1.6-4.4 0-.8-1.6-.4-3.6.9-4.6zM15.2 8.3h2.6l.4 1.6c1.3 1 1.7 3 .9 4.6-.8 1.6-3.6 1.6-4.4 0-.8-1.6-.4-3.6.9-4.6z"/>'),
  roulette: svg('<circle cx="12" cy="13" r="8.5" fill="none" stroke="currentColor" stroke-width="2"/><path fill="currentColor" d="M12 13 12 4.5A8.5 8.5 0 0 1 20.1 10.4zM12 13 3.9 15.6A8.5 8.5 0 0 1 3.9 10.4z"/><path fill="currentColor" d="M9.5 1.5h5L12 5z"/><circle cx="12" cy="13" r="2" fill="currentColor"/>'),
  raid: svg('<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M12 2v20M3.3 7l17.4 10M20.7 7 3.3 17M9.5 3.8 12 6l2.5-2.2M9.5 20.2 12 18l2.5 2.2"/>'),
  tree: svg('<path fill="currentColor" d="M12 1.8l1.2 2.5 2.7.3-2 1.8.6 2.6L12 7.7 9.5 9l.6-2.6-2-1.8 2.7-.3zM12 8.6l5 5.4h-2.4l4.4 5.2H5l4.4-5.2H7z"/><rect x="10.6" y="19.2" width="2.8" height="3" rx=".6" fill="currentColor"/>'),
};

// Значки вкладок окна — в манга-стиле нижнего меню (NAV_ICONS в app.js): сиреневая заливка в два тона с жёсткой границей,
// контур тушью, белый блик, розовый огонёк (15.12.2026, хозяин игры: «давай эти значки сделаем в стиле этих»). Тонкие TAB_IC
// остались для строчных мест (рейд на плитке «12 огней»)
const TAB_ART = {
  garland: '<svg class="ny-tic" viewBox="0 0 24 24"><defs><linearGradient id="nyTg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e7c6ff"/><stop offset=".5" stop-color="#e7c6ff"/><stop offset=".5" stop-color="#b46ce4"/><stop offset="1" stop-color="#b46ce4"/></linearGradient></defs><path fill="none" stroke="#2a0c4c" stroke-width="3" stroke-linecap="round" d="M1.8 4.2c6.2 4.8 14.2 4.8 20.4 0"/><path fill="none" stroke="#ecc6ff" stroke-width="1.3" stroke-linecap="round" d="M1.8 4.2c6.2 4.8 14.2 4.8 20.4 0"/><g transform="rotate(16 6.2 7)"><rect x="5.3" y="6.84" width="1.8" height="1.64" rx=".5" fill="#843c9c" stroke="#160b2a" stroke-width="1.1"/><path fill="url(#nyTg)" stroke="#160b2a" stroke-width="1.4" stroke-linejoin="round" d="M5.22 8.4h1.97c1.23 0.82 2.05 1.97 2.05 3.12c0 1.56-1.23 2.71-2.71 3.77c-1.64 -1.07-2.71 -2.21-2.71 -3.77c0-1.15 0.9 -2.3 2.05 -3.12z"/><path fill="#fff" fill-opacity=".45" d="M4.4 11.35c.1-0.74 0.49-1.31 1.07-1.72.1.0.66-.2 1.31-.8z"/></g><g transform="rotate(-16 17.8 7)"><rect x="16.9" y="6.84" width="1.8" height="1.64" rx=".5" fill="#843c9c" stroke="#160b2a" stroke-width="1.1"/><path fill="url(#nyTg)" stroke="#160b2a" stroke-width="1.4" stroke-linejoin="round" d="M16.82 8.4h1.97c1.23 0.82 2.05 1.97 2.05 3.12c0 1.56-1.23 2.71-2.71 3.77c-1.64 -1.07-2.71 -2.21-2.71 -3.77c0-1.15 0.9 -2.3 2.05 -3.12z"/><path fill="#fff" fill-opacity=".45" d="M16 11.35c.1-0.74 0.49-1.31 1.07-1.72.1.0.66-.2 1.31-.8z"/></g><rect x="10.9" y="8" width="2.2" height="2" rx=".5" fill="#843c9c" stroke="#160b2a" stroke-width="1.1"/><path fill="#ff9ce8" stroke="#160b2a" stroke-width="1.4" stroke-linejoin="round" d="M10.8 9.9h2.4c1.5 1 2.5 2.4 2.5 3.8c0 1.9-1.5 3.3-3.3 4.6c-2 -1.3-3.3 -2.7-3.3 -4.6c0-1.4 1.1 -2.8 2.5 -3.8z"/><path fill="#fff" fill-opacity=".55" d="M9.8 13.5c.1-0.9 0.6-1.6 1.3-2.1.1.0.8-.2 1.6-.8z"/></svg>',
  roulette: '<svg class="ny-tic" viewBox="0 0 24 24"><defs><linearGradient id="nyTr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e7c6ff"/><stop offset=".5" stop-color="#e7c6ff"/><stop offset=".5" stop-color="#b46ce4"/><stop offset="1" stop-color="#b46ce4"/></linearGradient></defs><circle cx="12" cy="13.2" r="8.6" fill="url(#nyTr)"/><path fill="#ff9ce8" d="M12 13.2 16.3 5.75A8.6 8.6 0 0 1 20.6 13.2z"/><path fill="#843c9c" d="M12 13.2 7.7 20.65A8.6 8.6 0 0 1 3.4 13.2z"/><path fill="none" stroke="#160b2a" stroke-width="1.1" d="M3.4 13.2h17.2M7.7 5.75l8.6 14.9M16.3 5.75l-8.6 14.9"/><circle cx="12" cy="13.2" r="8.6" fill="none" stroke="#160b2a" stroke-width="1.6"/><path fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="1.2" stroke-linecap="round" d="M6 9.4a7.2 7.2 0 0 1 3.4-3.2"/><circle cx="12" cy="13.2" r="2.3" fill="#fce4fc" stroke="#2a0c4c" stroke-width=".9"/><path fill="#ff9ce8" stroke="#160b2a" stroke-width="1.1" stroke-linejoin="round" d="M9.5 1.4h5L12 5.6z"/></svg>',
  raid: '<svg class="ny-tic" viewBox="0 0 24 24"><defs><linearGradient id="nyTd" gradientUnits="userSpaceOnUse" x1="0" y1="2" x2="0" y2="22"><stop offset="0" stop-color="#e7c6ff"/><stop offset=".5" stop-color="#e7c6ff"/><stop offset=".5" stop-color="#b46ce4"/><stop offset="1" stop-color="#b46ce4"/></linearGradient></defs><path fill="none" stroke="#160b2a" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" d="M12 2.4L12 21.6M20.31 7.2L3.69 16.8M20.31 16.8L3.69 7.2M9.5 4.7L12 7.1L14.5 4.7M17.07 6.18L16.24 9.55L19.57 10.52M19.57 13.48L16.24 14.45L17.07 17.82M14.5 19.3L12 16.9L9.5 19.3M6.93 17.82L7.76 14.45L4.43 13.48M4.43 10.52L7.76 9.55L6.93 6.18"/><path fill="none" stroke="url(#nyTd)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M12 2.4L12 21.6M20.31 7.2L3.69 16.8M20.31 16.8L3.69 7.2M9.5 4.7L12 7.1L14.5 4.7M17.07 6.18L16.24 9.55L19.57 10.52M19.57 13.48L16.24 14.45L17.07 17.82M14.5 19.3L12 16.9L9.5 19.3M6.93 17.82L7.76 14.45L4.43 13.48M4.43 10.52L7.76 9.55L6.93 6.18"/><path fill="none" stroke="#fff" stroke-opacity=".6" stroke-width=".8" stroke-linecap="round" d="M11.6 3.6v5"/><path fill="#ff9ce8" stroke="#160b2a" stroke-width="1.1" stroke-linejoin="round" d="M12 8.9l2.7 1.55v3.1L12 15.1l-2.7-1.55v-3.1z"/><path fill="#fff" fill-opacity=".55" d="M12 9.9l1.5.86L12 12.1z"/></svg>',
  tree: '<svg class="ny-tic" viewBox="0 0 24 24"><defs><linearGradient id="nyTt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e7c6ff"/><stop offset=".5" stop-color="#e7c6ff"/><stop offset=".5" stop-color="#b46ce4"/><stop offset="1" stop-color="#b46ce4"/></linearGradient></defs><rect x="10.3" y="18.6" width="3.4" height="3.6" rx=".7" fill="#843c9c" stroke="#160b2a" stroke-width="1.3"/><path fill="url(#nyTt)" stroke="#160b2a" stroke-width="1.6" stroke-linejoin="round" d="M12 4.6 16.4 9.6h-1.9l4.4 4.8h-2l4.3 4.8H2.8l4.3-4.8h-2l4.4-4.8H7.6z"/><path fill="#fff" fill-opacity=".42" d="M11.9 5.8 8.9 9h1.2zM9.3 10.6 6.5 13.8h1.2zM6.9 15.4 4.2 18.6h1.2z"/><circle cx="10.4" cy="12.3" r="1" fill="#ff9ce8" stroke="#2a0c4c" stroke-width=".7"/><circle cx="14.7" cy="16.5" r="1" fill="#ff9ce8" stroke="#2a0c4c" stroke-width=".7"/><circle cx="13.3" cy="8.9" r=".75" fill="#fce4fc" stroke="#2a0c4c" stroke-width=".6"/><path fill="#ff9ce8" stroke="#160b2a" stroke-width="1" stroke-linejoin="round" d="M12 .9l.85 1.75 1.95.25-1.42 1.35.36 1.92L12 5.25l-1.74.92.36-1.92L9.2 2.9l1.95-.25z"/></svg>',
};

export function createNewYear(ctx) {
  const { S, api, esc, fmt, pl, IC, RWS, ICON, cardHtml, avatarHtml, playerAva, openSheet, closeSheet, render, toast, rewardToast,
    haptic, fmtLeft, now, openBattle, rewardBadges, priceBtn, goTab, fx, sfx, stageLoad } = ctx;
  const R = () => S.roster?.ny || null;
  const N = () => S.me?.ny || null;
  // открытка k (с нуля) пришла — горит её огонь (3-й, 6-й, 9-й, 12-й); подарок в ней взят — бит k в me.ny.posts
  const postOpened = (n, k) => !!((n?.posts || 0) & (1 << k));
  const postGifts = (n) => (R()?.cards || []).filter((_, k) => n && n.lit >= (k + 1) * R().garland.perWeek && !postOpened(n, k)).length;
  const $ = (q) => document.querySelector(q);
  const reduced = () => !!(fx.reduced || fx.lite || document.documentElement.classList.contains('lite'));
  const quoted = (s) => (locale() === 'ru-RU' ? `«${s}»` : `“${s}”`);
  const dateOf = (ts) => new Date(ts).toLocaleDateString(locale(), { day: 'numeric', month: 'long', timeZone: 'Europe/Moscow' });
  const dateShort = (ts) => new Date(ts).toLocaleDateString(locale(), { day: 'numeric', month: 'short', timeZone: 'Europe/Moscow' }).replace(/\.$/, '');
  const daysLeft = (ts) => { const ms = ts - now(); const d = Math.ceil(ms / DAY); return ms <= 0 ? '' : d >= 2 ? `${d} ${pl(d, 'день', 'дня', 'дней')}` : fmtLeft(ms); };

  // ---------- награды ивента значками (поверх общих rewardBadges: снежинки, вращения, рамка, титул, фон, тянка, жетоны) ----------
  const frameIc = (k) => `<img class="rw-img" src="/visuals/frames/sm/${esc(k)}.webp?v=${V}" alt="" width="158" height="237" decoding="async">`;
  const cardIc = (id) => { const c = S.CARDS?.[id]; const src = c?.art?.sm || c?.art?.img; return src ? `<img class="rw-img ny-cic" src="${src}" alt="" decoding="async">` : IC('mythic-heart'); };
  function badges(r = {}) {
    const out = [];
    if (r.card) out.push({ ic: cardIc(r.card), n: $t('Основательница'), t: $t('новогодняя'), cls: 'top' });
    if (r.title) out.push({ ic: IC('medal'), n: $t('Титул'), t: quoted(esc(S.roster.titles?.[r.title] || '')), cls: 'top' });
    if (r.frame) out.push({ ic: frameIc(r.frame), n: $t('Рамка'), t: quoted($t('Полночь')), cls: 'top' });
    if (r.bg) out.push({ ic: IC('picture'), n: $t('Фон'), t: quoted($t('Новогодняя ночь')), cls: 'top' });
    // открытка главы (3-й, 6-й, 9-й и 12-й огонь): тянка нового баннера недели
    if (r.post !== undefined && R()?.cards?.[r.post]) out.push({ ic: cardIc(R().cards[r.post]), n: $t('Открытка'), t: esc(S.CARDS?.[R().cards[r.post]]?.name || '') });
    if (r.nyTickets) out.push({ ic: WHEEL_IC, n: `×${r.nyTickets}`, t: pl(r.nyTickets, 'вращение', 'вращения', 'вращений') });
    if (r.nySnow) out.push({ ic: SNOW_IC, n: fmt(r.nySnow), t: pl(r.nySnow, 'снежинка', 'снежинки', 'снежинок') });
    if (r.gtok) out.push({ ic: IC('gtoken'), n: fmt(r.gtok), t: $t('жетонов гильдии') });
    if (r.pick || r.iskry || r.ticketsVerse || r.ticketsStd || r.essence) out.push(...rewardBadges(r));
    return out;
  }
  const badgeRow = (r, cls = '') => badges(r).map((b) => `<span class="ny-rw${b.cls ? ` ${b.cls}` : ''}${cls ? ` ${cls}` : ''}"><i>${b.ic}</i><b>${b.n}</b><small>${b.t}</small></span>`).join('');
  // коротко для фишки под огнём: значок и число
  function chip(r = {}) {
    if (r.title) return { ic: IC('medal'), n: $t('титул') };
    if (r.frame) return { ic: frameIc(r.frame), n: $t('рамка') };
    const b = badges({ ...r, post: undefined })[0]; // открытка — в ряду «Открытки», под огнём — главная награда
    return b ? { ic: b.ic, n: b.n } : { ic: '', n: '' };
  }

  // ---------- плитка на арене ----------
  function plate(m) {
    const n = m?.ny, C = R();
    if (!n || !C) return '';
    if (!n.on && now() < C.from) { // анонс за три дня до начала
      return `<div class="panel ny-plate soon" data-a="nyOpen" role="button" aria-label="${$t('Новогодний ивент')}">
        <img class="ny-pl-art" src="/visuals/ny/hero.webp?v=${V}" alt="" width="1200" height="675" decoding="async">
        <div class="ny-pl-body"><b class="ny-pl-t">${$t('12 огней')}</b>
          <small class="ny-pl-s">${$t('Новогодний ивент — с {0}', dateOf(C.from))}</small>
          <span class="ny-pl-cd">${$t('через {0}', daysLeft(C.from))}</span></div>
      </div>`;
    }
    if (!n.on) return '';
    const L = C.garland.lights;
    const bulbs = Array.from({ length: L }, (_, i) => { const u = (i + 0.5) / L, y = wireY(u) / 2;
      return `<i class="nyp ${i < n.lit ? 'on' : i < n.open ? 'op' : 'lock'}" style="--c:${bulbC(i)};--wy:${y.toFixed(1)}px;--rot:${((0.5 - u) * 24).toFixed(1)}deg">${bulbSvg()}</i>`; }).join('');
    const today = n.today ? `<span class="ok">${CHECK}${$t('огонь дня горит')}</span>`
      : n.lit >= n.open ? $t('новые огни — в пятницу')
      : !n.cond.box ? $t('огонь дня: сундук дня и бой')
      : $t('огонь дня: победа, 3 боя или звезда Бездны');
    return `<div class="panel ny-plate" data-a="nyOpen" role="button" aria-label="${$t('Новогодний ивент «12 огней»')}">
      <img class="ny-pl-art" src="/visuals/ny/hero.webp?v=${V}" alt="" width="1200" height="675" decoding="async">
      <div class="ny-pl-body">
        <div class="ny-pl-top"><b class="ny-pl-t">${$t('12 огней')}</b><span class="ny-chip">${SNOW()}<b>${fmt(n.snow)}</b></span></div>
        <div class="ny-pl-wire" aria-label="${$t('Огней горит: {0} из {1}', n.lit, C.garland.lights)}">${PL_WIRE}${bulbs}</div>
        <div class="ny-pl-row"><small class="ny-pl-s">${today}</small><span class="ny-pl-raid">${TAB_IC.raid}${$t('рейд {0}/{1}', n.raidLeft, C.raid.attacks)}</span></div>
      </div>
    </div>`;
  }

  // ---------- окно ----------
  const TABS = [['garland', $t('Гирлянда')], ['roulette', $t('Рулетка')], ['raid', $t('Рейд')], ['tree', $t('Ёлка')]];
  async function open(tab) {
    if (!R() || !N()) return;
    trOpenAt = Date.now();
    if (tab) S.nyTab = tab;
    S.nyTab ||= 'garland';
    S.nyRes = null;
    // огни, зажжённые с прошлого открытия окна, загораются у игрока на глазах (не больше трёх последних); что видел — localStorage
    const n = N(), seen = litSeen(), fresh = S.nyTab === 'garland' && n.on && !reduced() ? Math.min(3, Math.max(0, n.lit - seen)) : 0;
    S.nyShowLit = fresh ? n.lit - fresh : null;
    if (!fresh) litSave(n.lit);
    draw(true);
    // Дать окну завершить въезд и остановить арену под ним (sheetUnder) до первого разряда.
    if (fresh) playLights(n.lit - fresh, n.lit, 1000);
    try { S.nyV = await api('ny', {}, { silent: true }); } catch {}
    draw();
    warm();
  }
  // какой огонь игрок уже видел зажжённым (uwuNyLit:<id игрока>); не открывал окно — все, кроме последнего
  const litKey = () => `uwuNyLit:${S.me?.id || 0}`;
  function litSeen() {
    const v = localStorage.getItem(litKey());
    return v !== null && Number.isFinite(Number(v)) ? Number(v) : Math.max(0, (N()?.lit || 0) - 1);
  }
  const litSave = (k) => { try { localStorage.setItem(litKey(), String(k)); } catch {} };
  // огни from…to-1 загораются по очереди (окно открыто на гирлянде); пока идут — S.nyShowLit держит их «ещё не горящими» в разметке
  let litT = [];
  function playLights(from, to, delay = 500, gap = 1500) {
    litT.forEach(clearTimeout);
    litT = [];
    for (let i = from; i < to; i++) {
      litT.push(setTimeout(() => {
        if (!isOpen() || S.nyTab !== 'garland') return;
        S.nyShowLit = i + 1;
        lightUp(i);
      }, delay + (i - from) * gap));
    }
    litT.push(setTimeout(() => { S.nyShowLit = null; if (!S.nyDemo) litSave(N()?.lit || to); }, delay + (to - from) * gap + 400));
  }
  // Подготовить слои только у ожидающих зажигания звёзд. Добавление элементов в
  // момент искры запускает повторную проверку анимаций всей страницы (fx.settle).
  function lightLayers(i) {
    const k = i % 6, mid = (k + .5) / 6;
    const dy = (k ? WIRE_Y[k - 1] : wireY(0) * 20 / 26) - WIRE_Y[k];
    const y = u => wireY(u).toFixed(2);
    // Контрольная точка сегмента квадратичной кривой ниже середины дуги на 68·(1/6)².
    const arc = `M0 ${y(mid - 1 / 6)} Q100 ${(wireY(mid) + 68 / 36).toFixed(2)} 200 ${y(mid + 1 / 6)}`;
    const echo = side => {
      const j = k + side;
      if (j < 0 || j > 5) return '';
      const x = side < 0 ? 'calc(-50% + 9px)' : 'calc(150% - 9px)';
      return `<i class="ny-echo" aria-hidden="true" style="left:${x};top:${WIRE_Y[j] + 22}px"></i>`;
    };
    return `${echo(-1)}${echo(1)}<i class="ny-comet" aria-hidden="true" style="--dx:${k ? -100 : -50}%;--dy:${dy.toFixed(2)}px"></i>
      <svg class="ny-reflect" viewBox="0 0 200 26" preserveAspectRatio="none" aria-hidden="true" fill="none">
        <path d="${arc}" stroke="var(--c)" stroke-width="6"/><path d="${arc}" stroke="#fffcdc" stroke-width="2"/>
      </svg>
      <i class="ny-flare" aria-hidden="true"><i class="ny-nova"></i><i class="ny-wave"></i>${'<i class="ny-shard"></i>'.repeat(4)}</i>`;
  }
  // Один запуск на 1,8 с. Рисунок провода неподвижен. Искра пересекает ровно одну
  // ячейку (от края — половину), высоты и отражение берём с той же параболы.
  function lightUp(i) {
    const el = $(`#overlay .ny-bulb[data-i="${i}"]`);
    if (!el) return;
    el.classList.remove('op', 'next', 'lock');
    el.classList.add('on');
    if (reduced()) return;

    el.classList.add('ny-ignite');
    setTimeout(() => { if (el.isConnected) { sfx?.('reward'); haptic('light'); } }, 900);
    setTimeout(() => {
      el.classList.remove('ny-ignite');
      el.querySelectorAll('.ny-comet,.ny-reflect,.ny-flare,.ny-echo').forEach(node => node.remove());
    }, 1860);
  }
  // Стенд и показ: ?scene=ny-lights — окно на гирлянде, все 12 огней открыты и загораются по очереди
  function demoLights() {
    if (!R() || !N()) return;
    S.nyTab = 'garland';
    S.nyDemo = true;
    const instant = reduced();
    S.nyShowLit = instant ? 12 : 0;
    draw(true);
    if (!instant) playLights(0, 12, 900, 1500);
    setTimeout(() => { S.nyDemo = false; S.nyShowLit = null; }, 900 + 12 * 1500 + 600);
  }
  // заранее: картинки окна и барабана, арена рейда, наборы магазина (цены вращений)
  function warm() {
    if (S.nyTab === 'raid') stageLoad?.('ice');
    if ((S.nyTab === 'roulette') && !S.shop) api('shop', {}, { silent: true }).then((sh) => { if (sh) { S.shop = sh; if (isOpen()) draw(); } }).catch(() => {});
  }
  const isOpen = () => !!$('#overlay .sheet.ny-sheet');
  let nyRlActive = false;
  function draw(first = false) {
    // Отложенный ответ магазина попадёт в итоговую отрисовку.
    if (nyRlActive && $('#overlay .ny-wheel.spin')) return;
    trStop();
    const keepTop = !first && $('#overlay .ny-body')?.scrollTop;
    openSheet(html());
    const sheet = $('#overlay .sheet'), wrap = sheet?.closest('.sheet-wrap');
    sheet?.classList.add('ny-sheet');
    wrap?.classList.add('ny-wrap');
    const body = $('#overlay .ny-body');
    if (body && keepTop) body.scrollTop = keepTop;
    const track = body?.querySelector('.ny-ptrack');
    if (track) watchPath(track);
    const raidPanel = body?.querySelector('.ny-raid');
    if (raidPanel) rdWatch(raidPanel, S.nyV.raid);
    if (body?.querySelector('.ny-tr')) trAfter(body);
  }
  function html() {
    const C = R(), n = N(), v = S.nyV || {};
    const tab = S.nyTab || 'garland';
    // шапка окна — своя на каждой вкладке, visuals/ny/head-<вкладка>.webp (15.12.2026, хозяин игры: «также гирлянду нарисуем красивую в
    // банане, рулетку тоже, рейд и для елки красиво не иишно в стиле арен и баннеров версов»; Nano Banana 3, newyear-art/jobs.md)
    const dot = (k) => (k === 'garland' ? postGifts(n) > 0 : k === 'roulette' ? (n.tickets > 0 || n.snow >= C.roulette.snow) : k === 'tree' ? !!v.tree?.ready : k === 'raid' ? n.on && n.raidLeft > 0 : false);
    const ends = n.on ? $t('до {0} · ещё {1}', dateOf(C.to - 1), daysLeft(C.to)) : now() < C.from ? $t('старт {0}', dateOf(C.from)) : $t('ивент завершён');
    return `<div class="ny${tab === 'roulette' ? ' ny-rl-open' : ''}">
      <div class="ny-head">
        <img class="ny-head-art" src="/visuals/ny/head-${tab}.webp?v=${V}" alt="" width="1200" height="675" decoding="async">
        <button class="ny-x" data-a="closeSheet" aria-label="${$t('Закрыть')}">${CLOSE}</button>
        <div class="ny-head-c">
          <h2 class="ny-h">${$t('12 огней')}</h2>
          <div class="ny-sub">${$t('Новогодний ивент')} · ${ends}</div>
        </div>
        <div class="ny-wallet"><span class="ny-chip big" title="${$t('Снежинки')}">${SNOW()}<b>${fmt(n.snow)}</b></span>${n.tickets ? `<span class="ny-chip big" title="${$t('Вращения рулетки')}">${WHEEL_IC}<b>${fmt(n.tickets)}</b></span>` : ''}</div>
      </div>
      <nav class="ny-tabs" role="tablist">${TABS.map(([k, t]) => `<button role="tab" class="${k === tab ? 'on' : ''}" aria-selected="${k === tab}" data-a="nyTab" data-t="${k}">${TAB_ART[k]}<span>${t}</span>${dot(k) && k !== tab ? '<i class="ny-dot" aria-hidden="true"></i>' : ''}</button>`).join('')}</nav>
      <div class="ny-body" data-tab="${tab}">${tab === 'roulette' ? roulette() : tab === 'raid' ? raid() : tab === 'tree' ? tree() : garland()}</div>
    </div>`;
  }

  // ---------- гирлянда ----------
  function garland() {
    const C = R(), n = N();
    const G = C.garland;
    const weekOf = (i) => Math.floor(i / G.perWeek); // огонь i (с нуля) открывается в главу weekOf(i)
    // во время загорания (playLights) и на показе (?scene=ny-lights, S.nyDemo — открыты все 12) — свои числа
    const shown = S.nyShowLit ?? n.lit, opened = S.nyDemo ? G.lights : n.open, litToday = S.nyDemo ? false : n.today;
    const cell = (i) => {
      const lit = i < shown, open = i < opened, next = !lit && i === shown && open && !litToday;
      const st = lit ? 'on' : next ? 'next' : open ? 'op' : 'lock';
      const big = i === 6 || i === 11;
      const c = chip(G.rewards[i]);
      const when = st === 'lock' ? dateShort(C.weeks[weekOf(i)]) : '';
      const k = i % 6;
      return `<div class="ny-bulb ${st}${big ? ' big' : ''}" data-i="${i}" style="--c:${bulbC(i)};--wy:${WIRE_Y[k]}px;--rot:${WIRE_ROT[k]}deg" aria-label="${$t('Огонь {0}', i + 1)}: ${lit ? $t('горит') : next ? $t('следующий') : open ? $t('ждёт') : $t('откроется {0}', when)}">
        ${!lit && (S.nyDemo || i < n.lit) ? lightLayers(i) : ''}
        <span class="ny-bulb-h"><i class="ny-bloom" aria-hidden="true"></i>${bulbSvg(i + 1)}</span>
        <span class="ny-bulb-r">${st === 'lock' ? `<em class="lk">${LOCK}${esc(when)}</em>` : `<i>${c.ic}</i><em>${c.n}</em>`}</span>
      </div>`;
    };
    const row = (a, b) => `<div class="ny-wire">${WIRE}
      ${Array.from({ length: b - a }, (_, k) => cell(a + k)).join('')}</div>`;
    // огонь дня: сундук дня и одно из трёх. Оформление (15.12.2026, хозяин игры: «вот этот раздел оформи покрасивее тоже»): в шапке —
    // звезда того огня, что зажжётся (горит — когда на сегодня всё сделано), и его награда; условия — плашками со значками игры,
    // отметка — ромб-грань «Полярной» справа, бои — звёздочками. Всё неподвижно
    const d = n.cond;
    const step = (ok, ic, t, extra = '') => `<li class="${ok ? 'ok' : ''}"><i class="ny-td-ic" aria-hidden="true">${ic}</i><span>${t}</span>${extra}<i class="ny-ck" aria-hidden="true">${ok ? CHECK : ''}</i></li>`;
    const fought = Math.min(d.battles, G.battles);
    const pips = `<em class="ny-pips" role="img" aria-label="${fought}/${G.battles}">${Array.from({ length: G.battles }, (_, k) => `<i${k < fought ? ' class="on"' : ''}></i>`).join('')}</em>`;
    const allLit = n.lit >= G.lights && !S.nyDemo;
    const waitNew = !allLit && n.lit >= n.open;
    // следующая глава — по часам сервера (n.wk): на стенде ивент «уже идёт» раньше настоящих дат, и по часам телефона выходило
    // «новые три откроются 18 декабря» (15.12.2026)
    const nextWeek = C.weeks[(n.wk ?? -1) + 1];
    // зажёг сегодня последний открытый огонь — следующий не завтра, а в пятницу: сначала «все открытые горят» (15.12.2026)
    const state = allLit ? $t('Вся гирлянда горит — ты прошла все 12 огней!')
      : waitNew ? $t('Все открытые огни горят — новые три откроются {0}', nextWeek ? dateOf(nextWeek) : '')
      : n.today ? $t('Сегодня огонь уже зажжён — следующий завтра')
      : $t('Огонь {0} зажжётся сам, когда выполнишь условие', n.lit + 1);
    const pending = !(n.today || allLit || waitNew);
    const si = pending ? Math.min(G.lights, n.lit + 1) : Math.max(1, Math.min(G.lights, n.lit)); // огонь в шапке, с единицы
    const rw = pending ? chip(G.rewards[si - 1]) : null;
    const today = `<div class="ny-card ny-today${n.today || allLit ? ' done' : ''}">
      <div class="ny-td-h">
        <span class="ny-td-star ${!pending && n.lit >= si ? 'on' : 'next'}${si === 7 || si === 12 ? ' big' : ''}" style="--c:${bulbC(si - 1)}" role="img" aria-label="${$t('Огонь {0}', si)}"><i class="ny-bloom" aria-hidden="true"></i>${bulbSvg(si)}</span>
        <div class="ny-td-t"><b>${$t('Огонь дня')}</b><small>${state}</small></div>
        ${rw?.ic ? `<span class="ny-td-rw"><i>${rw.ic}</i><em>${rw.n}</em></span>` : ''}
      </div>
      ${!pending ? '' : `<ul class="ny-cond">
        ${step(d.box, IC('chest'), $t('Открой сундук дня'))}
        <li class="or"><span>${$t('и сделай одно из трёх:').replace(/[:：]\s*$/, '')}</span></li>
        ${step(d.win, IC('swords'), $t('Победи на арене'))}
        ${step(d.battles >= G.battles, IC('task-battles'), $t('Сыграй {0} боя на арене, не сдаваясь', G.battles), pips)}
        ${step(d.star, IC('star-gold'), $t('Возьми новую звезду Бездны'))}
      </ul>
      <div class="ny-go">${!d.box ? `<button class="btn primary ux-slash" data-a="nyGo" data-t="box"><span>${$t('К сундуку дня')}</span></button>` : ''}<button class="btn${d.box ? ' primary ux-slash' : ''}" data-a="nyGo" data-t="arena"><span>${$t('На арену')}</span></button><button class="btn" data-a="nyGo" data-t="abyss"><span>${$t('В Бездну')}</span></button></div>`}
    </div>`;
    // открытки глав: тянка нового баннера недели — за 3-й, 6-й, 9-й и 12-й огонь
    // подарок в открытке (15.12.2026, хозяин игры: «2 давай 10 круток баннера»): пока не открыта — подарок в углу плитки и точка на вкладке «Гирлянда»
    const posts = C.cards.map((id, k) => {
      const at = (k + 1) * G.perWeek, got = n.lit >= at, c = S.CARDS?.[id], gift = got && !postOpened(n, k);
      return `<button class="ny-post${got ? ' got' : ''}${gift ? ' gift' : ''}" ${got ? `data-a="nyPost" data-k="${k}"` : 'disabled'} aria-label="${got ? (gift ? $t('Открытка: {0} — внутри подарок', esc(c?.name || '')) : $t('Открытка: {0}', esc(c?.name || ''))) : $t('Открытка за {0}-й огонь', at)}">
        <span class="ny-post-art">${got && c ? cardHtml(id, { preview: true, noVerse: true }) : `<i class="ny-post-q">${LOCK}</i>`}</span>${gift ? `<i class="ny-post-gift" aria-hidden="true">${IC('gift')}</i>` : ''}
        <small>${got ? esc(c?.name || '') : $t('{0}-й огонь', at)}</small></button>`;
    }).join('');
    return `<section class="ny-sec">
        <div class="ny-garland">${row(0, 6)}${row(6, 12)}</div>
        <p class="ny-note">${$t('По пятницам открываются три новых огня — зажигай их по одному в день. Пропустил день — огонь подождёт.')}</p>
      </section>
      ${today}
      <section class="ny-sec"><h3 class="ny-h3">${$t('Открытки')}</h3>${C.postGift?.ticketsVerse ? `<p class="ny-note ny-posts-note">${$t('За 3-й, 6-й, 9-й и 12-й огонь — открытка от тянки нового баннера недели, а в ней подарок: {0} круток баннера', fmt(C.postGift.ticketsVerse))}</p>` : ''}<div class="ny-posts">${posts}</div></section>
      ${path()}`;
  }

  // ---------- Путь Основательницы ----------
  // Оформление и анимация (15.12.2026, хозяин игры: «путь основательнцы пусть оформит и анимирует астра» — сделала Астра, GPT-6.3 Astra,
  // E:/uwu-trial/ny-path-astra/out): витой провод «Полярной», звёзды-вехи, корона Основательницы, горы. Анимация разовая: когда дорожка
  // видна на 45%, полоса доезжает от прошлого увиденного числа (localStorage uwuNyPath:<игрок>) до нынешнего, пройденные вехи вспыхивают;
  // в .lite и при «меньше движения» — сразу итог. Наблюдатель прошлой отрисовки снимается при новой (pathObs)
  let pathObs = null;
  function watchPath(track) {
    pathObs?.disconnect();
    const key = `uwuNyPath:${S.me?.id || 0}`, { earned } = N();
    const steps = R().path, max = steps[steps.length - 1].at;
    let seen = 0;
    try { seen = Number(localStorage.getItem(key)) || 0; } catch {}
    const from = Math.max(0, seen) / max, to = Math.min(1, earned / max);
    const quiet = () => reduced() || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const move = from < to && track.animate && !quiet();
    const crossed = [];
    if (move) {
      track.style.setProperty('--p', from);
      track.querySelectorAll('.ny-pn').forEach((node, i) => {
        const at = steps[i].at;
        if (!node.classList.contains('got') || at <= seen || at > earned) return;
        node.classList.add('ny-pth-dim');
        crossed.push({ node, at });
      });
    }
    const observer = new IntersectionObserver(entries => {
      if (!track.isConnected || !entries.some(e => e.intersectionRatio >= .45)) return;
      observer.disconnect();
      try { localStorage.setItem(key, String(earned)); } catch {}
      if (!move) return;
      track.style.setProperty('--p', to);
      for (const { node } of crossed) node.classList.remove('ny-pth-dim');
      if (quiet()) return;

      // Обе шкалы линейные: задержка вспышки совпадает с пересечением порога.
      const duration = Math.round(550 + 1050 * (to - from));
      const jobs = [];
      const play = (el, frames, ms, delay = 0) => jobs.push(el.animate(frames, { duration: ms, delay, fill: 'backwards' }));
      play(track.querySelector('.ny-pbar i'), [from, to].map(p => ({ transform: `scaleX(${p})` })), duration);
      for (const marker of track.querySelectorAll('.ny-pth-marker, .ny-pth-tip')) {
        play(marker, [from, to].map(p => ({ transform: `translateX(${100 * p}%)` })), duration);
      }
      for (const { node, at } of crossed) {
        const delay = duration * (at / max - from) / (to - from);
        play(node.querySelector('.ny-pn-d'), [
          { opacity: .42, transform: 'scale(.9)' }, { opacity: 1, transform: 'scale(1.22)', offset: .32 },
          { opacity: 1, transform: 'scale(1)' }
        ], 460, delay);
        play(node.querySelector('.ny-pth-check'), [{ opacity: 0 }, { opacity: 1 }], 180, delay);
        play(node.querySelector('.ny-pth-flash'), [
          { opacity: 0, transform: 'scale(.35)' }, { opacity: 1, transform: 'scale(.86)', offset: .24 },
          { opacity: 0, transform: 'scale(1.3)' }
        ], 520, delay);
      }
      // При закрытии или перерисовке окна сразу снять WAAPI с отсоединённой дорожки.
      const removed = new MutationObserver(() => {
        if (!track.isConnected) for (const job of jobs) job.cancel();
      });
      for (let el = track.parentElement; el; el = el.parentElement) {
        removed.observe(el, { childList: true });
        if (el.id === 'overlay') break;
      }
      Promise.allSettled(jobs.map(job => job.finished)).then(() => removed.disconnect());
    }, { threshold: .45 });
    observer.observe(track);
    pathObs = observer;
  }

  const pathGem = (last) => `<svg class="ny-pth-gem" viewBox="-4 0 48 62" aria-hidden="true">
    <path d="M14 9H26L28 16 20 20 12 16Z" fill="#df9852" stroke="#130a27" stroke-width="2"/>
    <path d="M15 10H25L20 14Z" fill="#fff4bf"/>
    <path d="${STAR}" fill="var(--facet)" stroke="#0a0624" stroke-width="5" stroke-linejoin="round"/>
    <path d="${STAR}" fill="none" stroke="var(--rim)" stroke-width="1.7" stroke-linejoin="round"/>
    <path d="M20 11 20 32 14 22ZM0 32H20L8 27ZM33 19 20 32 26 22ZM7 46 20 32 14 43ZM20 58V32L26 43ZM40 32H20L31 37Z" fill="white" opacity=".6"/>
    <path d="M7 19 20 32 8 27ZM32 27 20 32 40 32ZM33 46 20 32 31 37ZM20 58V32L14 43Z" fill="#291349" opacity=".42"/>
    <path d="M20 19 24 28 34 32 24 36 20 48 16 36 6 32 16 28Z" fill="var(--core)"/>
    <path d="M20 24 22 30 28 32 22 34 20 41 18 34 12 32 18 30Z" fill="var(--rim)"/>
    ${last ? `<path d="M8 16 4 4 14 9 20 1 26 9 36 4 32 16 25 15 20 19 15 15Z" fill="#ef9342" stroke="#160929" stroke-width="2.8" stroke-linejoin="round"/>
      <path d="M6 6 11 13 16 12 20 16 24 12 29 13 34 6 26 10 20 3 14 10Z" fill="#fff1a5"/>
      <path d="M20 6 23 10 20 14 17 10Z" fill="#df245d"/>
      <path d="M0 7 1 11 5 12 1 13 0 17 -1 13 -5 12 -1 11ZM40 38 42 44 47 45 42 46 40 52 39 46 34 45 39 44Z" fill="#fffbd8"/>` : ''}
  </svg>`;

  function path() {
    const C = R(), n = N();
    const P = C.path, max = P[P.length - 1].at;
    const fill = Math.min(1, n.earned / max);
    const nodes = P.map((s, k) => {
      const got = k < n.path, last = k === P.length - 1;
      return `<div class="ny-pn${got ? ' got' : ''}${last ? ' last' : ''}${k === n.path ? ' ny-pth-next' : ''}" style="--x:${s.at / max}">
        <i class="ny-pn-d" aria-hidden="true">${pathGem(last)}</i>
        ${got ? `<svg class="ny-pth-flash" viewBox="-50 -50 100 100" aria-hidden="true">
          <circle r="50" fill="url(#ny-pth-bloom)"/>
          <path fill="#fffde5" d="M0-41 4-6 29-24 8-3 49 0 8 3 26 23 3 7 0 39 -3 7 -26 23 -8 3 -49 0 -8-3 -29-24 -4-6Z"/>
          <path fill="#ffdb6c" d="M-29-12l2 6 5 1-5 1-2 6-2-6-5-1 5-1ZM23 9l2 6 6 2-6 2-2 7-2-7-6-2 6-2Z"/>
        </svg>` : ''}
        <span class="ny-pn-r"><i>${last ? cardIc(C.captain.card) : chip(s.reward).ic}</i><b>${fmt(s.at)}</b>
          ${got ? `<span class="ny-pth-check">${CHECK}</span>` : ''}</span></div>`;
    }).join('');
    const nextStep = P[n.path];
    const cap = C.captain;
    const H = C.snow;
    const how = [
      [$t('Огонь гирлянды'), `+${C.garland.snow[0]}`, $t('7-й и 12-й — +{0}', C.garland.snow[6])],
      [$t('Победа на арене с наградой'), `+${H.arenaWin}`, $t('до {0} в день', H.arenaWins)],
      [$t('Задание дня'), `+${H.task}`, ''],
      [$t('Новая звезда Бездны'), `+${H.abyssStar}`, $t('за каждую')],
      [$t('Атака рейда'), `+${H.raid}`, $t('сданный бой — без них')],
      [$t('Подарок согильдийке'), `+${H.giftSent}`, $t('ей — +{0}', H.giftGot)],
    ].map(([t, k, s]) => `<li><span>${t}${s ? `<small>${s}</small>` : ''}</span><b>${SNOW()}${k}</b></li>`).join('');
    return `<section class="ny-sec ny-path">
      <div class="ny-path-top">
        <div class="ny-path-card">${cardHtml(cap.card, { preview: true, anim: true, noVerse: true })}</div>
        <div class="ny-path-txt">
          <h3 class="ny-h3">${$t('Путь Основательницы')}</h3>
          <p>${$t('Снежинки, заработанные игрой за весь ивент, ведут к новогодней Основательнице: Mythic с силой ×1,15 и голубым сиянием.')}</p>
        </div>
      </div>
      <p class="ny-cap"><b>${$t('Капитан: «{0}»', esc(cap.name))}</b> — ${esc(cap.text)}</p>
      <div class="ny-pth-sky">
      <svg class="ny-pth-range" viewBox="0 0 360 126" preserveAspectRatio="none" aria-hidden="true">
        <path fill="#344482" d="M0 13 43 52 84 30 121 59 171 37 214 59 249 25 270 36 302 16 327 34 360 7V126H0Z"/>
        <path fill="#82bcff" d="M0 13 43 52 5 30 0 36ZM58 44 84 30 106 47 84 37 80 45 76 39ZM228 45 249 25 270 36 249 33 251 42 244 36ZM270 36 302 16 327 34 300 24 297 33 290 28ZM327 34 360 7V23L354 20 345 35 343 28Z"/>
        <path fill="#1a2256" d="M0 31 52 64 99 42 150 74 203 48 243 70 293 38 318 49 360 31V126H0Z"/>
        <path fill="#0f1037" d="M0 48Q76 86 170 73T360 42V126H0Z"/>
        <path fill="#bdf5ff" d="M54 8l1.5 6L61 16 55.5 18 54 24 52.5 18 47 16 52.5 14ZM211 4l1 4 4 1-4 1-1 4-1-4-4-1 4-1ZM134 21l1 4 4 1-4 1-1 4-1-4-4-1 4-1Z"/>
        <path stroke="#ffea9f" stroke-linecap="round" stroke-width="2.4" d="M22 7h.1M100 13h.1M155 7h.1M185 21h.1M238 14h.1M272 7h.1M322 14h.1"/>
      </svg>
      <div class="ny-ptrack" style="--p:${fill}">
        <div class="ny-pbar"><i></i></div>
        <svg class="ny-pth-wire" width="100%" height="10" aria-hidden="true">
          <radialGradient id="ny-pth-bloom">
            <stop stop-color="#fff"/><stop offset=".29" stop-color="#fff8a4" stop-opacity=".9"/>
            <stop offset="1" stop-color="#ff9a2d" stop-opacity="0"/>
          </radialGradient>
          <pattern id="ny-pth-twist" patternUnits="userSpaceOnUse" width="16" height="10" fill="none">
            <path d="M0 5Q4 -1 8 5T16 5" stroke="#152049" stroke-width="3"/>
            <path d="M0 5Q4 -1 8 5T16 5" stroke="#c49159" stroke-width="1.8"/>
            <path d="M0 5Q4 -1 8 5" stroke="#ffe6a4" stroke-width="1.5"/>
            <path d="M0 5Q4 11 8 5T16 5" stroke="#daf8ff" stroke-width="1.2"/>
          </pattern>
          <rect width="100%" height="10" fill="url(#ny-pth-twist)"/>
        </svg>
        <div class="ny-pth-tip" aria-hidden="true"></div>
        ${nodes}
        <div class="ny-pth-marker" aria-hidden="true">
          <svg viewBox="0 0 22 20"><path d="M1 3H21L11 19Z" fill="#ffbd46" stroke="#100521" stroke-width="2" stroke-linejoin="round"/>
            <path d="M2 3H20L11 9Z" fill="#fff9cf"/><path d="M11 4 16 6 11 14 6 6Z" fill="#fa3768"/></svg>
        </div>
      </div>
      </div>
      <div class="ny-path-cnt"><span>${$t('Заработано {0} из {1}', `<b>${fmt(n.earned)}</b>`, fmt(max))} ${SNOW()}</span>${nextStep ? ` · ${$t('дальше: {0}', badgeRow(nextStep.reward, 'sm'))}` : ` · <b class="ok">${$t('путь пройден!')}</b>`}</div>
      <details class="ny-how"><summary>${SNOW()}${$t('Как получать снежинки')}</summary><ul>${how}</ul>
        <p class="ny-note">${$t('Снежинки тратятся на рулетку, Путь от этого не убывает. Снежинки из сундуков рейда, ёлки и акций идут только на рулетку. После ивента остаток станет искрами: 2 снежинки — 1 искра.')}</p></details>
    </section>`;
  }

  // ---------- рулетка ----------
  const PRIZE_IC = (p) => {
    const r = p.reward;
    if (r.card) return cardIc(r.card);
    if (r.pick) return r.pick.full ? (r.pick.rarity === 'mythic' ? IC('mythic-heart') : IC('chest-legendary')) : IC(`shard-${r.pick.rarity}`);
    if (r.ticketsVerse) return IC('ticket-verse');
    if (r.essence) return ICON.essence;
    if (r.iskry) return RWS(r.iskry);
    return '';
  };
  const PRIZE_N = (p) => {
    const r = p.reward;
    if (r.card) return $t('Основательница');
    if (r.pick) return r.pick.full ? (r.pick.rarity === 'mythic' ? $t('Mythic') : $t('Legendary')) : $t('осколок Mythic');
    if (r.ticketsVerse) return `×${r.ticketsVerse}`;
    if (r.essence) return `${r.essence}`;
    if (r.iskry) return fmt(r.iskry);
    return '';
  };
  const PRIZE_T = (p) => {
    const r = p.reward;
    if (r.card) return $t('новогодняя, Mythic ×1,15');
    if (r.pick) return r.pick.full ? $t('на выбор, целиком') : $t('на выбор');
    if (r.ticketsVerse) return $t('круток баннера');
    if (r.essence) return $t('эссенции');
    if (r.iskry) return pl(r.iskry, 'искра', 'искры', 'искр');
    return '';
  };
  // Полярная. Корпус и огни неподвижны, колышки вращаются вместе с диском.
  const nyRlRound = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
  // Барабан в стиле бота (15.12.2026, хозяин игры: «эти золотые цвета с красными камнями это не стиль бота» — перерисовала Астра,
  // E:/uwu-trial/ny-roulette2-astra/out): фиолетовый и розовый cel, контур тушью, скринтон, ледяные огни, ступица — звезда «Полярной»;
  // механика вращения прежняя
  const nyRlFrame = `<svg class="ny-rl-face" viewBox="-180 -180 360 360" aria-hidden="true" stroke-linejoin="round">
    <defs>
      <radialGradient id="nyRlLight"><stop stop-color="#fff"/><stop offset=".32" stop-color="#bffaff" stop-opacity=".83"/><stop offset="1" stop-color="#59dfff" stop-opacity="0"/></radialGradient>
      <g id="nyRlGlass">
        <circle r="18" fill="url(#nyRlLight)" opacity=".52"/>
        <g transform="scale(.51) translate(-20 -33)">
          <path d="${STAR}" fill="currentColor" stroke="var(--sk-ink)" stroke-width="4.5"/>
          <path d="M7 19 20 32 20 11 26 22 33 19 20 32 0 32 8 27Z" fill="#fff" opacity=".7"/>
          <path d="M40 32H20V58L26 43 33 46 31 37ZM7 46 20 32 0 32 9 37Z" fill="#451180" opacity=".5"/>
          <path d="M20 16 24 28 35 32 24 36 20 49 16 36 5 32 16 28Z" fill="white"/>
        </g>
      </g>
      <g id="nyRlPanel">
        <path d="M-29 -169Q0 -175 30 -169L22 -154Q0 -158 -31 -153Z" fill="currentColor" stroke="var(--sk-ink)" stroke-width="2.6"/>
        <path d="M-28 -167Q0 -173 28 -168L25 -163Q0 -168 -28 -163Z" fill="white" opacity=".46"/>
        <path d="M-29 -159Q0 -164 24 -159L21 -155Q0 -159 -30 -154Z" fill="#340855" opacity=".54"/>
        <path d="M-20 -168L-15 -169 -21 -157 -26 -156ZM-12 -169L-10 -169 -15 -158 -17 -158Z" fill="#fff" opacity=".68"/>
      </g>
    </defs>
    <circle cx="3" cy="4" r="174" fill="var(--sk-ink)"/>
    <circle r="173" fill="#47207e" stroke="var(--sk-ink)" stroke-width="4"/>
    <circle r="172" fill="none" stroke="#e2bdff" stroke-width="2"/>
    ${nyRlRound(20, i => `<g transform="rotate(${i*18+9})">
      <use href="#nyRlPanel" color="${i%2 ? 'var(--sk-vio2)' : 'var(--sk-hot)'}"/>
      <use href="#nyRlGlass" y="-165" color="${i%2 ? '#87eaff' : '#ffc5f1'}"/>
    </g>`)}
    <circle r="153" fill="var(--sk-bg)" stroke="var(--sk-ink)" stroke-width="4"/>
  </svg>`;
  const nyRlHub = `<svg class="ny-wheel-hub" viewBox="-50 -50 100 100" aria-hidden="true" stroke-linejoin="round">
    <circle cx="2" cy="3" r="38" fill="var(--sk-ink)"/>
    <circle r="36" fill="#a71e70" stroke="var(--sk-ink)" stroke-width="4"/>
    <path d="M-34 0A34 34 0 0 1 34 0Q27 30 0 29Q-28 29 -34 0" fill="var(--sk-hot)"/>
    <path d="M-33 -7A34 34 0 0 1 33 -7Q3 -18 -33 -7" fill="#ffafd9"/>
    <path d="M-26 -18Q-21 -26 -12 -29M-6 -31H-4" fill="none" stroke="white" stroke-width="3" stroke-linecap="round"/>
    <circle r="26" fill="#512697" stroke="var(--sk-ink)" stroke-width="3"/>
    <g transform="scale(1.94) translate(-20 -34)">
      <path d="${STAR}" fill="var(--ny-ice)" stroke="var(--sk-ink)" stroke-width="2"/>
      <path d="M20 11 20 32 14 22ZM0 32H20L8 27ZM7 46 20 32 9 37ZM33 19 20 32 26 22Z" fill="#edffff"/>
      <path d="M20 32 40 32 31 37 33 46 26 43 20 58ZM7 19 20 32 8 27ZM7 46 20 32 14 43Z" fill="#357deb"/>
      <path d="M20 18 24 28 34 32 24 36 20 49 16 36 6 32 16 28Z" fill="white"/>
    </g>
  </svg>`;
  const nyRlPin = `<svg class="ny-wheel-ptr" viewBox="0 0 74 50" aria-hidden="true" stroke-linejoin="round">
    <path d="M12 6H62L54 23H49L37 48 25 23H20Z" fill="#a0196d" stroke="var(--sk-ink)" stroke-width="4"/>
    <path d="M15 7H59L51 20H47L37 41 27 20H23Z" fill="var(--sk-hot)"/>
    <path d="M15 7H59L54 14 24 19Z" fill="#ffabd9"/>
    <path d="M13 11Q9 3 21 4Q28 -1 35 3Q44 -1 50 4Q64 2 61 11L54 10Q52 19 47 10L29 11Q24 22 21 11Z" fill="#b4efff" stroke="var(--sk-ink)" stroke-width="2.5"/>
    <path d="M14 8Q16 5 22 6Q28 1 35 5Q44 1 50 6Q57 4 60 8Z" fill="white"/>
    <path d="M37 5 41 15 49 18 41 21 37 33 33 21 25 18 33 15Z" fill="white" stroke="var(--sk-ink)" stroke-width="2.5"/>
    <path d="M5 10 13 21M69 10 61 21" stroke="var(--sk-ink)" stroke-width="7" stroke-linecap="round"/>
    <path d="M5 10 13 21M69 10 61 21" stroke="var(--sk-vio)" stroke-width="3" stroke-linecap="round"/>
  </svg>`;

  function wheel() {
    const P = R().roulette.prizes, a = 360 / P.length;
    // Подсветка следует за центром сектора, в том числе при разбросе остановки.
    const win = S.nyRes || S.nySpinning ? -Math.round((S.nyRot || 0) / a)*a : null;
    const disk = P.map((p, i) => `<g transform="rotate(${i*a})">
      <path d="M0 0 -46.35 -142.66A150 150 0 0 1 46.35 -142.66Z" fill="url(#nyRl${p.top ? 'Ice' : i%2 ? 'Sea' : 'Sky'})"/>
      <path d="M-45 -140Q0 -125 45 -140L0 -2Z" fill="url(#nyRlDots)"/>
      ${p.top ? `<path d="M-45 -141 -33 -103 -29 -125 -16 -139 0 -132 16 -139 29 -125 33 -103 45 -141Q0 -155 -45 -141M-26 -86 0 -45 26 -86 0 -69Z" fill="#e4ffff"/>
        <path d="M-44 -139 -22 -75 0 -52 22 -75 44 -139" fill="none" stroke="white" stroke-width="4"/>
        <path d="M-23 -83 0 -43 23 -83 0 -62Z" fill="#a5fcff"/>` :
        `<path d="M-45 -141Q0 -155 45 -141L39 -132 19 -133 10 -136 -19 -134 -37 -124Z M-19 -60 0 -72 19 -60 0 -28Z" fill="${i%2 ? '#e694ff' : '#ff76bc'}" opacity=".32"/>
        <path d="M-16 -51 0 -63 16 -51 0 -56Z M-33 -129 -24 -134 -31 -121Z" fill="#eedbff" opacity=".42"/>`}
    </g>`).join('');
    const items = P.map((p, i) => {
      const n = p.reward.card || p.reward.pick ? '' : PRIZE_N(p);
      const r = i*a*Math.PI/180;
      // Не поворачивать блок приза во весь диск: два и больше таких наложенных повёрнутых блока сбрасывали вращение
      // диска с видеочипа на главный поток (15.12.2026, Claude: ×4 CPU — кадр страницы на каждый кадр вращения).
      // Блок приза стоит в центре своего сектора (на 29% диска от середины), сам не повёрнут.
      return `<div class="ny-seg" style="--x:${(29*Math.sin(r)).toFixed(3)}%;--y:${(-29*Math.cos(r)).toFixed(3)}%"><div class="ny-rl-prize${p.top ? ' ny-rl-ice' : ''}"><i>${PRIZE_IC(p)}</i>${n ? `<b>${n}</b>` : ''}</div></div>`;
    }).join('');
    return `<div class="ny-wheel${S.nySpinning ? ' spin' : ''}">
      ${nyRlFrame}
      ${S.nySpinning ? `<svg class="ny-rl-face ny-rl-chase" viewBox="-180 -180 360 360" aria-hidden="true">
        ${nyRlRound(2, i => nyRlRound(4, j => `<g transform="rotate(${180*i - 18*j}) translate(0 -165)" opacity="${1 - .24*j}">
          <circle r="${33 - 3*j}" fill="url(#nyRlLight)"/><path d="M0 -19 4 -4 16 0 4 4 0 19 -4 4 -16 0 -4 -4Z" fill="white"/>
        </g>`))}
      </svg>` : ''}
      <div class="ny-wheel-rot" style="--rot:${S.nyRot || 0}deg">
        <svg class="ny-rl-face" viewBox="-180 -180 360 360" aria-hidden="true">
          <defs>
            ${[['Ice','#d8ffff','#149fff'],['Sea','#7042bd','#2d195c'],['Sky','#482574','#211237']].map(([id,c,d]) => `<linearGradient id="nyRl${id}" x2="0" y2="1"><stop stop-color="${c}"/><stop offset=".87" stop-color="${d}"/></linearGradient>`).join('')}
            <pattern id="nyRlDots" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><circle cx="2" cy="2" r=".88" fill="#e3ecff" opacity=".16"/></pattern>
          </defs>
          <circle r="150" fill="var(--sk-s1)" stroke="var(--sk-vio)" stroke-width="5"/>
          ${disk}
          <circle r="149" fill="none" stroke="var(--sk-ink)" stroke-width="3"/>
          ${nyRlRound(P.length, i => `<g transform="rotate(${(i+.5)*a})">
            <path d="M0 -149V-28" stroke="var(--sk-ink)" stroke-width="4"/>
            <path d="M0 -147 -2 -125 0 -41 2 -125Z" fill="var(--sk-vio)"/>
            <path d="M0 -142 -4 -132 0 -119 4 -132Z" fill="#ffc4ed" stroke="var(--sk-ink)" stroke-width="2"/>
            <circle cy="-149" r="6" fill="var(--sk-hot2)" stroke="var(--sk-ink)" stroke-width="2.5"/>
            <circle cy="-150" r="4.5" fill="var(--sk-hot)"/><circle cx="-1" cy="-151" r="2" fill="white"/>
          </g>`)}
        </svg>
        ${win == null ? '' : `<svg class="ny-rl-face ny-rl-flare" viewBox="-180 -180 360 360" aria-hidden="true">
          <g transform="rotate(${win})">
            <circle cy="-106" r="73" fill="url(#nyRlLight)" opacity=".85"/>
            <path d="M0 -36 -45 -140Q0 -155 45 -140Z" fill="#bdedff" fill-opacity=".28" stroke="#f3ffff" stroke-width="4" stroke-linejoin="round"/>
            <path d="M-32 -112 -29 -102 -21 -99 -29 -96 -32 -86 -35 -96 -43 -99 -35 -102Z M27 -136 30 -127 38 -124 30 -121 27 -112 24 -121 16 -124 24 -127Z" fill="#fff"/>
          </g>
        </svg>`}${items}
      </div>
      ${nyRlHub}${nyRlPin}
    </div>`;
  }
  function roulette() {
    const C = R(), n = N(), v = S.nyV || {};
    const cost = C.roulette.snow, pity = v.pityMax || C.roulette.pity;
    const left = Math.max(1, pity - (n.pity || 0));
    const busy = S.nySpinning ? ' disabled' : '';
    const can1 = n.snow >= cost, can10 = n.snow >= cost * 10;
    const pack = (id) => S.shop?.packs?.find((p) => p.id === id);
    const buy = ['ny-spin1', 'ny-spin10'].map((id) => { const p = pack(id); return p ? `<div class="ny-buy"><span>${WHEEL_IC}<b>${p.nyTickets === 10 ? $t('10 вращений') : $t('1 вращение')}</b></span>${priceBtn(p)}</div>` : ''; }).join('');
    const odds = C.roulette.prizes.map((p) => `<li class="${p.top ? 'ny-rl-ice' : ''}"><i>${PRIZE_IC(p)}</i><span><b>${PRIZE_N(p)}</b><small>${PRIZE_T(p)}</small></span><em>${String(p.w).replace('.', locale() === 'ru-RU' ? ',' : '.')}%</em></li>`).join('');
    return `<section class="ny-sec ny-rl">
      <p class="ny-rl-lead">${$t('Барабан подарков: главный приз — новогодняя Основательница.')}</p>
      ${wheel()}
      <div class="ny-pity"><b>${$t('Основательница — наверняка через {0} {1}', left, pl(left, 'вращение', 'вращения', 'вращений'))}</b><i style="--p:${((n.pity || 0) / pity).toFixed(3)}"></i></div>
      ${S.nyRes ? spinResult(S.nyRes) : ''}
      <div class="ny-spin-btns">
        ${n.tickets > 0 ? `<button class="btn ny-spinb" data-a="nySpin" data-n="1" data-pay="tickets"${busy}><span>${WHEEL_IC}${$t('Крутить')}<small>${$t('вращений: {0}', n.tickets)}</small></span></button>` : ''}
        ${n.tickets >= 10 ? `<button class="btn ny-spinb" data-a="nySpin" data-n="10" data-pay="tickets"${busy}><span>${$t('×10 вращений')}</span></button>` : ''}
        <button class="btn ny-spinb${can1 ? '' : ' short'}" data-a="nySpin" data-n="1" data-pay="snow"${busy}${can1 ? '' : ' aria-disabled="true"'}><span>${$t('Крутить')} · ${SNOW()}${fmt(cost)}</span></button>
        <button class="btn ny-spinb${can10 ? '' : ' short'}" data-a="nySpin" data-n="10" data-pay="snow"${busy}${can10 ? '' : ' aria-disabled="true"'}><span>×10 · ${SNOW()}${fmt(cost * 10)}</span></button>
      </div>
      ${buy ? `<div class="ny-card ny-buys"><div class="ny-card-h"><b>${$t('Вращения за звёзды')}</b><small>${$t('копятся и не сгорают до конца ивента')}</small></div>${buy}</div>` : ''}
      <details class="ny-how ny-odds"><summary>${$t('Шансы призов')}</summary><ul>${odds}</ul>
        <p class="ny-note">${$t('Основательница выпала повторно — она идёт в её звёзды. Гарант считается вместе для снежинок и звёзд.')}</p></details>
    </section>`;
  }
  function nyRlBest(list, prizes) {
    const rank = x => prizes.findIndex(p => p.id === x.id);
    return list.reduce((best, x) => rank(x) < rank(best) ? x : best);
  }
  function spinResult(res) {
    const P = R().roulette.prizes, list = res.results;
    const best = nyRlBest(list, P);
    const prize = P.find(p => p.id === best.id);
    const one = list.length === 1, founder = prize.top;
    const got = (x, i) => {
      const p = P.find(q => q.id === x.id);
      const name = PRIZE_N(p), note = PRIZE_T(p);
      const short = p.reward.card || p.reward.pick;
      return `<div class="ny-got${x === best ? ' ny-rl-best' : ''}" style="--ny-rl-order:${i}" title="${name} · ${note}">
        <i>${PRIZE_IC(p)}</i><b${!one && short ? ' class="ny-rl-hidden"' : ''}>${name}</b><small>${note}</small>
      </div>`;
    };
    return `<div class="ny-card ny-res${founder ? ' founder' : ''}" role="status">
      <div class="ny-card-h"><b>${founder ? $t('Новогодняя Основательница — твоя!') : one ? $t('Выпало') : $t('10 вращений')}</b>
        ${founder ? `<small>${$t('Она уже в коллекции. Поставь её капитаном — «{0}»', esc(R().captain.name))}</small>`
          : one ? '' : `<small>${PRIZE_N(prize)} · ${PRIZE_T(prize)}</small>`}
      </div>
      ${founder ? `<div class="ny-rl-stage"><div class="ny-res-card">${cardHtml(R().captain.card, { preview: true, anim: true, noVerse: true })}</div></div>` : ''}
      ${founder && one ? '' : `<div class="ny-res-grid${one ? ' one' : ''}">${list.map(got).join('')}</div>`}
      ${list.some(x => x.got?.picks?.length) ? `<button class="btn primary" data-a="claims"><span>${$t('Выбрать тянок')}</span></button>` : ''}
    </div>`;
  }
  // У каждого отрезка Безье x(u) = u. По той же кубике ищем время контакта
  // с колышком при любом начальном угле и разбросе внутри конечного сектора.
  function nyRlMotion(wheel, cur, end, step, done) {
    const duration = 4660, speed = (end - 108 - cur + 6) / 1560;
    // мс, угол, угловая скорость в градусах/мс
    const path = [
      [0, cur, 0], [210, cur - 6, 0], [850, cur - 6 + 320*speed, speed],
      [1550, cur - 6 + 1020*speed, speed], [3000, end - 108, .19],
      [3680, end - 20, .072], [4050, end + 2, 0], [4210, end, 0], [duration, end, 0],
    ];
    const hits = [];
    let peg = (Math.floor(cur / step + .5) + .5) * step;
    const frames = path.map(([t, angle, v], i) => {
      const frame = { offset: t/duration, angle };
      if (i >= path.length - 2) return frame;
      const [next, to, w] = path[i+1], dt = next - t, da = to - angle;
      const b = v*dt/3, c = da - w*dt/3;
      frame.easing = `cubic-bezier(.333333,${b/da},.666667,${c/da})`;
      while (peg <= to) {
        let lo = 0, hi = 1;
        for (let j = 0; j < 14; j++) {
          const u = (lo + hi)/2, q = 1 - u;
          if (angle + u*(3*q*q*b + u*(3*q*c + u*da)) < peg) lo = u;
          else hi = u;
        }
        hits.push(t + hi*dt);
        peg += step;
      }
      return frame;
    });
    const animations = [], sounds = [];
    const play = (el, keys) => animations.push(el.animate(keys, duration));
    const turn = (sign, shift) => frames.map(({offset, angle, easing}) =>
      ({ offset, easing, transform: `rotate(${sign*angle + shift}deg)` }));
    play(wheel.querySelector('.ny-wheel-rot'), turn(1, 0));
    wheel.querySelectorAll('.ny-rl-prize').forEach((el) => play(el, turn(-1, 0)));

    const pin = [], trail = [];
    let last = -100, lastSound = -100;
    hits.forEach((t, i) => {
      const gap = (hits[i+1] || 4210) - t;
      const back = Math.min(143, gap*.79);
      const kick = Math.min(32, 12 + gap*.14);
      for (const [time, angle] of [[t - Math.min(19, (t - (hits[i-1] || 0))*.19), 0],
        [t, -kick], [t + back*.68, kick*.16], [t + back, 0]]) {
        pin.push({ offset: time/duration, transform: `rotate(${angle}deg)` });
      }
      const light = 9 + 18*i;
      trail.push({ offset: t/duration, transform: `rotate(${light}deg)`, opacity: 1 },
        { offset: (t + gap*.71)/duration, transform: `rotate(${light}deg)`, opacity: .68 });
      if (t - last >= 85) {
        last = t;
        sounds.push(setTimeout(() => {
          // На занятой странице несколько таймеров могут проснуться вместе.
          const now = performance.now();
          if (now - lastSound < 84) return;
          lastSound = now;
          sfx?.('nyRlTick', gap > 95);
        }, t));
      }
    });
    trail.unshift({ offset: 0, transform: 'rotate(-9deg)', opacity: 0 });
    trail.push({ offset: 4210/duration, transform: `rotate(${9 + 18*hits.length}deg)`, opacity: 0 });
    play(wheel.querySelector('.ny-wheel-ptr'), pin);
    play(wheel.querySelector('.ny-rl-chase'), trail);
    play(wheel.querySelector('.ny-rl-flare'), [
      { offset: 0, opacity: 0, transform: 'scale(.7)' },
      { offset: 4020/duration, opacity: 0, transform: 'scale(.7)' },
      { offset: 4210/duration, opacity: 1, transform: 'scale(1.03)' },
      { offset: 4430/duration, opacity: .63, transform: 'scale(1)' },
      { offset: 1, opacity: 1, transform: 'scale(1)' },
    ]);

    // При закрытии окна не оставляем WAAPI на отсоединённых узлах.
    const observer = new MutationObserver(() => { if (!wheel.isConnected) finish(); });
    function finish() {
      observer.disconnect();
      clearTimeout(timer);
      sounds.forEach(clearTimeout);
      animations.forEach(a => { a.onfinish = null; a.cancel(); });
      if (nyRlActive) { nyRlActive = false; done(); }
    }
    const timer = setTimeout(finish, duration + 350);
    observer.observe($('#overlay'), { childList: true, subtree: true });
    animations[0].onfinish = finish;
    nyRlActive = true;
  }

  async function spin(d) {
    if (S.nySpinning) return;
    const C = R(), n = N();
    const count = Number(d.n) === 10 ? 10 : 1, pay = d.pay === 'tickets' ? 'tickets' : 'snow';
    if (pay === 'snow' && n.snow < C.roulette.snow * count) { toast($t('Не хватает снежинок: нужно {0}', fmt(C.roulette.snow * count)), true); return; }
    if (pay === 'tickets' && n.tickets < count) { toast($t('Не хватает вращений'), true); return; }
    S.nySpinning = true;
    S.nyRes = null;
    let res;
    try { res = await api('ny/spin', { n: count, pay }); } catch { S.nySpinning = false; draw(); return; }
    // куда крутить: лучший из выпавших (у ×10 — он и подсвечивается), сектор — по порядку призов в ростере
    const P = C.roulette.prizes, a = 360 / P.length;
    const best = nyRlBest(res.results, P);
    const i = Math.max(0, P.findIndex((p) => p.id === best.id));
    const jitter = (Math.random() - 0.5) * a * 0.6;
    const cur = S.nyRot || 0;
    const target = -(i * a) + jitter;
    const base = cur - (((cur % 360) + 360) % 360);
    S.nyRot = base + 360 * (reduced() ? 0 : 6) + ((((target % 360) + 360) % 360));
    if (S.nyRot <= cur && !reduced()) S.nyRot += 360;
    sfx?.('coin');
    haptic('medium');
    if (S.nyV) S.nyV.pity = res.ny?.pity ?? S.nyV.pity;
    if (!isOpen()) { S.nyRes = res; S.nySpinning = false; return; }
    draw();
    const drum = $('#overlay .ny-wheel');
    const done = () => {
      S.nySpinning = false;
      S.nyRes = res;
      if (!isOpen()) return;
      draw();
      const founder = res.results.some((x) => x.id === P.find((p) => p.top)?.id);
      haptic(founder ? 'heavy' : 'light');
      sfx?.(founder ? 'win' : 'reward');
      if (founder) fx.celebrate?.('#7fd8ff');
      const result = $('#overlay .ny-res');
      if (result && !reduced()) {
        result.classList.add('ny-rl-show');
        if (founder) {
          result.classList.add('ny-rl-flash');
          setTimeout(() => result.classList.remove('ny-rl-flash'), 800);
        }
      }
      result?.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'instant' : 'smooth' });
    };
    if (!drum?.animate || reduced()) { done(); return; }
    drum.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    nyRlMotion(drum, cur, S.nyRot, a, done);
  }

  // ---------- рейд ----------
  const ROMAN = ['I', 'II', 'III', 'IV', 'V'];
  // Декорации рейда. Те же грани Полярной, что у огней, но без номера.
  const rdSky = `<svg class="ny-rd-sky" viewBox="0 0 360 100" preserveAspectRatio="none" aria-hidden="true">
    <path fill="#354983" d="M0 28 39 60 66 39 115 71 159 59 187 78 241 48 266 60 329 16 360 47V100H0Z"/>
    <path fill="#7099dc" d="M0 28 39 60 66 39 88 58 64 51 55 62 42 65 22 56 29 69 0 47ZM222 59 241 48 266 60 329 16 360 47 345 42 327 27 304 64 302 46 272 69Z"/>
    <path fill="#c4faff" d="M0 28 26 50 12 44 0 42ZM295 40 329 16 350 37 332 29 328 35 325 25 317 35 315 32Z"/>
    <path fill="#141834" d="M0 61 21 72 41 63 70 82 105 69 166 87 211 70 252 82 283 65 298 72 341 43 360 56V100H0Z"/>
    <path fill="#213366" d="M0 61 21 72 41 63 29 82 0 70ZM283 65 298 72 341 43 321 71 326 59 303 78Z"/>
  </svg>`;
  const rdSpark = `<svg class="ny-rd-spark" viewBox="0 0 340 100" preserveAspectRatio="none" aria-hidden="true" fill="#d6fbff">
    <path d="m15 48 1.4 6L22 55l-5.6 1-1.4 6-1-6-6-1 6-1ZM98 4l1 4 4 1-4 1-1 5-1-5-4-1 4-1ZM317 12l1.5 7 6 1-6 1-1.5 7-1-7-6-1 6-1ZM254 64l1 4 4 1-4 1-1 5-1-5-4-1 4-1Z"/>
    <path stroke="#fff2bd" stroke-width="2" stroke-linecap="round" d="M8 16h.2M36 32h.2M125 62h.2M182 10h.2M288 35h.2M332 65h.2M75 83h.2"/>
  </svg>`;
  const rdStar = `<svg class="ny-rd-star" viewBox="-4 7 48 55" aria-hidden="true">
    <path d="${STAR}" fill="currentColor" stroke="#0b0516" stroke-width="6" stroke-linejoin="round"/>
    <path d="${STAR}" fill="currentColor" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/>
    <path fill="#220c51" opacity=".52" d="M20 32V11l6 11 7-3ZM20 32 40 32 31 37 33 46ZM20 32V58L14 43 7 46ZM20 32H0L8 27 7 19Z"/>
    <path fill="#fff" d="m20 19 4 9 10 4-10 4-4 13-4-13-10-4 10-4Z"/>
  </svg>`;
  const rdCrown = `<svg class="ny-rd-crown" viewBox="0 0 42 32" aria-hidden="true">
    <path d="M2 6 14 13 21 2 28 13 40 6 34 26 21 30 8 26Z" fill="#ffad40" stroke="#0b0516" stroke-width="3" stroke-linejoin="round"/>
    <path d="M4 8 14 14 21 3 28 14 38 8 31 19 25 16 21 25 17 16 11 19Z" fill="#fff6b3"/>
    <path d="M9 24 21 27 33 24" stroke="#fff2ab" stroke-width="2.5" fill="none"/>
    <path d="M21 10 25 16 21 22 17 16Z" stroke="#470e38" stroke-width="1.5" fill="#ff4971"/>
  </svg>`;
  const rdLotus = `<svg class="ny-rd-lotus" viewBox="0 0 56 54" aria-hidden="true" stroke="#0a1137" stroke-width="2.3" stroke-linejoin="round">
    <path fill="#548dff" d="M28 46Q7 43 7 13L28 26 49 13Q49 43 28 46Z"/>
    <path fill="#7feaff" d="M28 46Q7 29 28 3Q49 29 28 46Z"/>
    <path fill="#c2f6ff" d="M28 47Q6 50 2 26Q19 25 28 41Q37 25 54 26Q50 50 28 47Z"/>
    <path stroke="none" fill="#4176dd" d="M28 44V8L20 28ZM28 46 6 29 16 41ZM28 46 50 29 40 41Z"/>
    <path stroke="none" fill="white" d="M28 11 30 23 36 26 30 28 28 39 26 28 20 26 26 23ZM11 0l1 5 5 1-5 1-1 5-1-5-5-1 5-1Z"/>
  </svg>`;
  function rdChest(open) {
    return `<svg class="ny-rd-chest" viewBox="0 0 64 58" aria-hidden="true" stroke="#0c0928" stroke-width="3" stroke-linejoin="round">
      <path d="M8 29H56L53 50 32 55 11 50Z" fill="#4972d9"/>
      <path d="M8 29 32 32V54L11 50" fill="#76cfff" stroke="none"/>
      <path d="M13 34 21 35 27 45 17 42 13 47ZM37 37 51 33 48 41 42 43 38 49Z" fill="#cefaff" stroke="none"/>
      <g transform="${open ? 'translate(0 -10)' : 'translate(0 0)'}">
        <path d="M5 32V23L12 15 32 12 52 15 59 23V32L32 36Z" fill="#6699f4"/>
        <path fill="#b9f2ff" stroke="none" d="M7 24 13 16 32 14 51 16 57 24 32 21Z"/>
        <path d="M8 25 32 22 56 25M13 17 19 17 16 24V32M51 17 45 17 48 24V32" fill="none" stroke="white" stroke-width="3"/>
      </g>
      ${open ? '<path d="M6 22Q32 16 58 22L56 33 32 37 8 33Z" fill="#fc932e"/><path stroke="none" fill="#fffbaf" d="M5 28 17 25 13 14 26 22 32 5 38 22 50 14 47 26 59 28 32 36Z"/><path stroke="none" fill="#fff" d="M8 11 10 5 12 11 18 13 12 15 10 21 8 15 2 13ZM47 6l5-1 1-5 2 5 5 1-5 2-2 5-1-5Z"/>' : ''}
      <path d="M6 29 32 33 58 29V36L32 40 6 36Z" fill="${open ? '#ffca50' : '#caf4ff'}" stroke-width="2.5"/>
      <path d="M32 25 41 35 32 47 23 35Z" fill="${open ? '#ffe672' : '#54aaff'}" stroke-width="2.5"/>
      <path d="M32 29 35 35 32 41 29 35Z" stroke="none" fill="white"/>
    </svg>`;
  }
  function rdTrack(p, steps, was = 0) {
    const marks = steps.map(x => `<span class="ny-rd-mark${x.reached || x.got ? ' ny-rd-lit' : ''}" style="left:${x.at * 100}%" data-at="${x.at}">
      <span class="ny-rd-flare"></span>${rdStar}<em>${Math.round(x.at * 100)}%</em></span>`).join('');
    return `<div class="ny-rd-track" style="--p:${p}">
      <div class="ny-rd-line"><i class="ny-rd-fill"></i>${was ? `<i class="ny-rd-old" style="--was:${was}"></i>` : ''}</div>
      <i class="ny-rd-tip"></i>${marks}</div>`;
  }
  function rdRewards(chests) {
    return chests.map(x => `<div class="ny-rd-prize${x.got || x.reached ? ' ny-rd-lit' : ''}">
      <div class="ny-rd-lid"><span class="ny-rd-flare"></span>${rdChest(x.got || x.reached)}<em>${Math.round(x.at * 100)}%</em>${x.got ? `<i>${CHECK}</i>` : ''}</div>
      <div class="ny-rd-loot">${badgeRow(x.reward, 'sm')}</div></div>`).join('');
  }
  // Вкладка «Рейд» в наряде ивента и её разовые анимации (15.12.2026, хозяин игры: «вкладку рейд дай астре на оформление под стиль ивента
  // и анимации там где требуются» — сделала Астра, E:/uwu-trial/ny-raid-astra/out): шкала недели доезжает от увиденного (localStorage
  // uwuNyRaid:<игрок>, на неделю), пройденный сундук вспыхивает, в итоге боя — урон и вклад атаки; в .lite и при «меньше движения» — сразу итог
  const rdQuiet = () => reduced() || matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Снимаем наблюдение и WAAPI при закрытии, в том числе до первого показа шкалы.
  function rdMotion(root, run, waitFor = null) {
    if (!root) return;
    const jobs = [];
    let visible;
    const cleanup = () => {
      visible?.disconnect();
      removed.disconnect();
      for (const job of jobs) job.cancel();
    };
    const removed = new MutationObserver(() => { if (!root.isConnected) cleanup(); });
    for (let el = root.parentElement; el; el = el.parentElement) {
      removed.observe(el, { childList: true });
      if (el.id === 'overlay') break;
    }
    const start = () => {
      visible?.disconnect();
      if (!root.isConnected) return cleanup();
      run((el, frames, duration, delay = 0) => {
        jobs.push(el.animate(frames, { duration, delay, fill: 'backwards' }));
      });
      Promise.allSettled(jobs.map(job => job.finished)).then(() => removed.disconnect());
    };
    if (!waitFor || !window.IntersectionObserver) return start();
    visible = new IntersectionObserver(entries => {
      if (entries.some(e => e.intersectionRatio >= .65)) start();
    }, { threshold: .65 });
    visible.observe(waitFor);
  }

  const rdPop = [
    { opacity: 0, transform: 'translateY(7px) scale(.75)' },
    { opacity: 1, transform: 'translateY(0) scale(1.09)', offset: .56 },
    { opacity: 1, transform: 'translateY(0) scale(1)' }
  ];
  function rdSweep(root, play, from, to, delay = 0) {
    if (to <= from) return;
    const ms = Math.round(480 + 920 * (to - from));
    const positions = [from, to];
    play(root.querySelector('.ny-rd-fill'), positions.map(p => ({ transform: `scaleX(${p})` })), ms, delay);
    play(root.querySelector('.ny-rd-tip'), positions.map(p => ({ transform: `translateX(${100 * p}%)` })), ms, delay);
    const lids = root.querySelectorAll('.ny-rd-lid');
    root.querySelectorAll('.ny-rd-mark').forEach((mark, i) => {
      const at = Number(mark.dataset.at);
      if (at <= from || at > to) return;
      const when = delay + ms * (at - from) / (to - from);
      for (const node of [mark, lids[i]]) {
        if (!node) continue;
        play(node.querySelector('.ny-rd-flare'), [
          { opacity: 0, transform: 'scale(.35)' },
          { opacity: 1, transform: 'scale(.9)', offset: .32 },
          { opacity: 0, transform: 'scale(1.25)' }
        ], 480, when);
        play(node.querySelector('svg'), [
          { opacity: .45, transform: 'scale(.88)' },
          { opacity: 1, transform: 'scale(1.19)', offset: .4 },
          { opacity: 1, transform: 'scale(1)' }
        ], 400, when);
      }
      const check = lids[i]?.querySelector('i');
      if (check) play(check, rdPop, 320, when);
    });
  }

  function rdWatch(root, v) {
    const key = `uwuNyRaid:${S.me.id}`;
    let seen;
    try { seen = JSON.parse(localStorage.getItem(key)); } catch {}
    const to = Math.min(1, v.pts / v.goal);
    const from = seen && seen.ends === v.ends && seen.pts >= 0 && seen.pts < v.pts
      ? Math.min(1, seen.pts / v.goal) : to;
    const track = root.querySelector('.ny-rd-track');
    const move = from < to && track.animate && !rdQuiet();
    if (move) {
      track.style.setProperty('--p', from);
      const prizes = root.querySelectorAll('.ny-rd-prize');
      track.querySelectorAll('.ny-rd-mark').forEach((mark, i) => {
        if (+mark.dataset.at > from && +mark.dataset.at <= to) {
          mark.classList.add('ny-rd-wait');
          prizes[i]?.classList.add('ny-rd-wait');
        }
      });
    }
    rdMotion(root, play => {
      try { localStorage.setItem(key, JSON.stringify({ ends: v.ends, pts: v.pts })); } catch {}
      if (!move) return;
      track.style.setProperty('--p', to);
      root.querySelectorAll('.ny-rd-wait').forEach(el => el.classList.remove('ny-rd-wait'));
      if (!rdQuiet()) rdSweep(root, play, from, to);
    }, track);
  }

  function rdResultMotion(root, pts, from, to) {
    if (!root?.animate || !pts || rdQuiet()) return;
    rdMotion(root, play => {
      play(root.querySelector('.ny-rres-n'), rdPop, 430, 110);
      rdSweep(root, play, from, to, 230);
      root.querySelectorAll('.ny-rres-ch').forEach((ch, i) => play(ch, rdPop, 400, 440 + i * 90));
    });
  }

  function raid() {
    const C = R(), v = S.nyV?.raid;
    if (!v) return `<div class="ny-load">${$t('Загружаем рейд…')}</div>`;
    const b = v.boss, c = S.CARDS?.[b.id];
    const vs = S.VERSES?.[b.verse];
    const p = Math.min(1, v.pts / v.goal);
    const top = v.top.length ? v.top.map((x, k) => `<li class="${x.id === S.me.id ? 'me' : ''}"><em>${k < 3 ? `<img src="/visuals/icons/medal-${k + 1}.webp?v=1" alt="${k + 1}" width="160" height="160">` : k + 1}</em><span>${esc(x.nick || '')}</span><b>${fmt(x.pts)}</b></li>`).join('')
      : `<li class="empty"><span>${$t('Пока никто не бил — стань первой!')}</span></li>`;
    const next = v.next.map((x) => { const cc = S.CARDS?.[x.id]; return `<div class="ny-nb"><span class="ny-nb-a">${cc ? avatarHtml(x.id) : ''}</span>${rdStar}<b>${esc(cc?.name || x.name)}</b><small>${$t('с {0}', dateOf(x.from))}</small></div>`; }).join('');
    const can = v.on && v.left > 0 && !v.done; // Харизма босса кончилась — до пятницы рейда нет
    return `<section class="ny-sec ny-raid">
      <div class="ny-boss">${rdSky}
        <div class="ny-boss-card">${c ? cardHtml(b.id, { preview: true, noVerse: true }) : ''}</div>
        <div class="ny-boss-txt">
          <small class="ny-boss-wk">${rdCrown}${$t('Босс недели · ещё {0}', daysLeft(v.ends))}</small>
          <h3 class="ny-boss-n">${esc(c?.name || b.name)}</h3>
          <span class="ny-boss-v">${esc(vs?.name || '')} · ${$t('тянки его верса бьют +{0}%', Math.round((b.verseBonus || 0.25) * 100))}</span>
          <div class="ny-boss-rule">${esc(b.rule?.text || '')}</div>
        </div>
        <div class="ny-boss-mv">${rdLotus}<b>${esc(b.move?.name || '')}</b><small>${esc(b.move?.text || '')}</small></div>
      </div>
      <div class="ny-card ny-gbar">
        <div class="ny-rd-night">${rdSky}${rdSpark}
          <div class="ny-card-h"><b>${v.done ? $t('Босс повержен всеми вместе!') : $t('Харизма босса — одна на всех')}</b><small>${$t('снято {0} из {1}', `<strong>${fmt(v.pts)}</strong>`, fmt(v.goal))}</small></div>
          ${rdTrack(p, v.chests)}
        </div>
        <div class="ny-gch">${rdRewards(v.chests)}</div>
        <p class="ny-note">${$t('Сундуки — каждому, кто бил босса на этой неделе: приходят сами по мере того, как падает его Харизма.')}</p>
      </div>
      <div class="ny-card ny-me">
        <div class="ny-rd-stats">
        <div class="ny-me-row"><span>${$t('Твой урон за неделю')}</span><b>${fmt(v.mine)}</b></div>
        <div class="ny-me-row"><span>${$t('За весь ивент')}</span><b>${fmt(v.total)}${v.rank ? ` · №${v.rank}` : ''}</b></div>
        </div>
        ${v.killer ? `<div class="ny-me-row"><span>${$t('Босса добила')}</span><b>${esc(v.killer)}</b></div>` : `<div class="ny-me-row"><span>${$t('Удары босса')}</span><b>${$t('под силу твоей команды')}</b></div>`}
        <button class="btn ${can ? 'primary ux-slash ux-hot' : ''} block ny-raid-go" data-a="nyRaidGo"${can ? '' : ' disabled'}><span>${can ? $t('В бой · атак {0} из {1}', v.left, v.attacks) : v.on && v.done ? (v.next.length ? $t('Босс повержен — новый с {0}', dateOf(v.next[0].from)) : $t('Все боссы повержены')) : v.on ? $t('Атаки на сегодня кончились — новые в 00:00') : $t('Рейд закончился')}</span></button>
        <p class="ny-note">${$t('Бой — основной командой. Харизма босса одна на всю игру: сколько ты сняла, столько и убыло у всех. Удары босса — под силу твоей команды. Каждая атака — +{0} снежинок.', C.snow.raid)}</p>
      </div>
      <div class="ny-card ny-top"><div class="ny-card-h"><b>${rdCrown}${$t('Десятка лучших')}</b><small>${$t('титул «{0}» после ивента', esc(R().titles?.ice || ''))}</small></div><ol>${top}</ol></div>
      ${next ? `<div class="ny-card ny-rd-soon">${rdSky}${rdSpark}<div class="ny-card-h"><b>${$t('Следующие боссы')}</b></div><div class="ny-next">${next}</div></div>` : ''}
    </section>`;
  }
  async function raidGo() {
    let b;
    try { b = await api('ny/raid/start', {}); } catch { return; }
    closeSheet();
    render();
    openBattle(b, true);
  }
  // итог рейда — своё окно (боя «победа / поражение» у рейда нет: Харизма босса общая, и падает он, только когда её добивают)
  function raidResult(r) {
    const x = r.raid, C = R();
    const c = S.CARDS?.[x.boss];
    sfx?.('win');
    const p0 = Math.min(1, (x.all - x.pts) / x.goal), p1 = Math.min(1, x.all / x.goal);
    const steps = [0.25, 0.5, 0.75, 1].map(at => ({ at, reached: at <= p1 }));
    const digits = Math.max(5, String(x.pts).length + 1);
    const chests = (x.chests || []).map((ch) => `<div class="ny-rres-ch">${rdChest(true)}<b>${$t('Сундук шкалы {0}%', Math.round(ch.at * 100))}</b>${badgeRow(ch.got, 'sm')}</div>`).join('');
    openSheet(`<div class="result ny-rres">
      <div class="ny-rres-hero"><img src="/visuals/ny/head-raid.webp?v=${V}" alt="" width="1200" height="675" decoding="async">
        <div class="ny-rres-card">${c ? cardHtml(x.boss, { preview: true, noVerse: true }) : ''}</div>
        <div class="ny-rres-c">${rdStar}<small>${$t('Урон по боссу')}</small><b class="ny-rres-n" style="--digits:${51 / digits}vw">+${fmt(x.pts)}</b><span>${$t('Харизмы снято')}</span></div></div>
      ${x.fell ? `<div class="ny-card ny-fell"><b>${$t('Ты добила босса! Его Харизма кончилась.')}</b></div>` : ''}
      <div class="ny-card ny-gbar"><div class="ny-rd-night">${rdSky}${rdSpark}<div class="ny-card-h"><b>${$t('Харизма босса — одна на всех')}</b><small>${$t('снято {0} из {1}', `<strong>${fmt(x.all)}</strong>`, fmt(x.goal))}</small></div>
        ${rdTrack(p1, steps, p0)}</div>
      <div class="ny-rres-row"><span>${$t('Твой урон за неделю')}</span><b>${fmt(x.mine)}</b></div>
      <div class="ny-rres-row"><span>${$t('За весь ивент')}</span><b>${fmt(x.total)}</b></div>
      ${r.ny?.snow ? `<div class="ny-rres-row snow"><span>${$t('Снежинки')}</span><b>+${fmt(r.ny.snow)}${SNOW()}</b></div>` : r.noReward ? `<div class="small muted">${$t('Сданный бой — без снежинок и опыта, очки урона засчитаны.')}</div>` : ''}
      </div>
      ${chests}
      <div class="btns" style="margin-top:12px"><button class="btn" data-a="battleClose">${$t('Закрыть')}</button>${x.left > 0 ? `<button class="btn primary ux-slash ux-hot" data-a="nyRaidAgain"><span>${$t('Ещё атака · {0}', x.left)}</span></button>` : `<button class="btn primary ux-slash" data-a="nyRaidBack"><span>${$t('К рейду')}</span></button>`}</div>
    </div>`);
    rdResultMotion($('#overlay .ny-rres'), x.pts, p0, p1);
    if (r.ny?.path?.length) setTimeout(() => after({ path: r.ny.path }), 600);
    if (C && x.fell) fx.celebrate?.('#7fd8ff');
  }

  // ---------- ёлка гильдии ----------
  // Шар с ёлкой (trSvg) и табличка счётчика; «Подарки сегодня» — сразу под шаром (сердечко с «Подарить» летит на ёлку и видно,
  // куда), ниже «Ступени ёлки» на перилах-гирлянде (заливка — сколько пройдено до следующей ступени). Что игрок уже видел —
  // localStorage uwuNyTr:<id> ({ n, lv }): игрушки и ступени новее — разовые анимации trAfter; первый заход и .lite /
  // «меньше движения» — сразу итог.
  let trPlan = null, trFly = null, trOpenAt = 0, trAnims = [], trTimers = [], trIO = null;
  const trKey = () => `uwuNyTr:${S.me?.id || 0}`;
  function trSeen() {
    try { const v = JSON.parse(localStorage.getItem(trKey()) || 'null'); return v && Number.isFinite(v.n) && Number.isFinite(v.lv) ? v : null; } catch { return null; }
  }
  const trSave = (n, lv) => { try { localStorage.setItem(trKey(), JSON.stringify({ n, lv })); } catch {} };
  function tree() {
    const C = R(), t = S.nyV?.tree;
    trPlan = null;
    if (!t) return `<div class="ny-load">${$t('Загружаем ёлку…')}</div>`;
    if (!t.guild) {
      return `<section class="ny-sec ny-tree ny-tr"><div class="ny-tr-scene">${trSvg({}, {}, false)}</div>
        <div class="ny-card ny-tr-card">${TR_TRIM}<div class="ny-card-h"><b>${$t('Ёлка гильдии')}</b></div>
          <p>${$t('Дари подарки согильдийцам: тебе — снежинки, ей — ещё больше, а на общей ёлке появляется игрушка. Ступени ёлки дают награды всем, кто дарил.')}</p>
          <button class="btn primary ux-slash block" data-a="nyGo" data-t="guild"><span>${$t('Найти гильдию')}</span></button></div></section>`;
    }
    const lv = t.levels.filter((l) => l.reached).length, mine = Math.min(t.sent, TR_HEARTS.length);
    const seen = trSeen(), move = !reduced(), hide = {};
    if (move && seen) {
      if (trBalls(t.n) > trBalls(seen.n)) hide.ball = trBalls(seen.n);
      if (lv > seen.lv) hide.lv = seen.lv;
    }
    if (move && trFly && mine > 0) hide.heart = mine - 1;
    trPlan = { ball: hide.ball, lv0: hide.lv, heart: hide.heart, lv, move, grew: !!seen && t.n > seen.n };
    const cap = [$t('Гирлянда'), $t('Банты'), $t('Звезда'), $t('Подарки')];
    const next = t.levels.findIndex((l) => !l.reached);
    const steps = t.levels.map((l, i) => {
      const nx = t.levels[i + 1], p = nx ? Math.max(0, Math.min(1, (t.n - l.at) / (nx.at - l.at))) : 0;
      return `<li class="ny-tr-l${l.got ? ' got' : l.reached ? ' on' : ''}" data-i="${i}" style="--p:${p.toFixed(3)}"><span class="ny-tr-em">${TR_EMB[i]}</span>
        <div class="ny-tr-lb"><div class="ny-tr-lt"><em>${fmt(l.at)}</em><span>${cap[i]}</span>${i === next ? `<small>${$t('ещё {0}', fmt(l.at - t.n))}</small>` : ''}${l.got ? `<i class="ny-ck">${CHECK}</i>` : ''}</div>
          <div class="ny-tr-rws">${badgeRow(l.reward, 'sm')}</div></div></li>`;
    }).join('');
    const sentAll = t.sent >= t.maxSent;
    const canFrom = t.canFrom > now();
    const mem = t.members.length ? t.members.map((m) => `<li><span class="ny-mav">${playerAva({ id: m.id, avatar: m.ava, photo: m.tgPhoto })}</span><b>${esc(m.nick)}</b>${m.given ? `<span class="ny-given">${trHeartIc(true)}${$t('подарено')}</span>`
      : `<button class="btn${sentAll || canFrom ? '' : ' primary'} ny-giftb" data-a="nyGift" data-id="${m.id}"${sentAll || canFrom ? ' disabled' : ''}>${IC('gift')}<span>${$t('Подарить')}</span></button>`}</li>`).join('')
      : `<li class="empty"><span>${$t('В гильдии пока только ты')}</span></li>`;
    return `<section class="ny-sec ny-tree ny-tr">
      <div class="ny-tr-scene">${trSvg({ n: t.n, lv, mine }, hide)}<div class="ny-tr-cnt"><b>${fmt(t.n)}</b><small>${pl(t.n, 'игрушка', 'игрушки', 'игрушек')}</small></div></div>
      <div class="ny-card ny-tr-card">${TR_TRIM}<div class="ny-card-h"><b>${$t('Подарки сегодня: {0} из {1}', t.sent, t.maxSent)}</b><small>${canFrom ? $t('дарить можно со вторых суток в гильдии') : $t('тебе +{0}, ей +{1} снежинок', C.snow.giftSent, C.snow.giftGot)}</small></div>
        <div class="ny-tr-hm" aria-hidden="true">${Array.from({ length: t.maxSent }, (_, k) => trHeartIc(k < t.sent)).join('')}</div>
        <ul class="ny-mems">${mem}</ul></div>
      <div class="ny-card ny-tr-card">${TR_TRIM}<div class="ny-card-h"><b>${$t('Ступени ёлки')}</b><small>${t.mine >= t.minSent ? $t('ты подарила {0} — награды твои', t.mine) : $t('награды — тем, кто подарил хотя бы {0}: у тебя {1}', t.minSent, t.mine)}</small></div>
        <ol class="ny-tr-ls">${steps}</ol>
        ${t.ready ? `<button class="btn primary ux-slash ux-hot block" data-a="nyTreeClaim"><span>${$t('Забрать награды ёлки')}</span></button>` : ''}</div>
    </section>`;
  }
  // разовые анимации вкладки: WAAPI, только transform и opacity; fill: backwards держит начало на время задержки, после конца
  // анимаций нет (getAnimations пуст); перерисовка окна или уход с вкладки — trStop
  function trAnim(el, frames, o) {
    if (!el?.animate) return null;
    const a = el.animate(frames, { fill: 'backwards', ...o });
    trAnims.push(a);
    const drop = () => { trAnims = trAnims.filter((x) => x !== a); };
    a.finished.then(drop, drop);
    return a;
  }
  const trLater = (ms, f) => { trTimers.push(setTimeout(f, ms)); };
  function trStop() {
    trTimers.forEach(clearTimeout);
    trTimers = [];
    trAnims.slice().forEach((a) => a.cancel());
    trAnims = [];
    trIO?.disconnect();
    trIO = null;
    document.querySelectorAll('.ny-tr-fly').forEach((e) => e.remove());
  }
  const TR_POP = [{ opacity: 0, transform: 'translateY(-5px) scale(.2)' }, { opacity: 1, transform: 'translateY(0) scale(1.22)', offset: .55 },
    { opacity: 1, transform: 'scale(.94)', offset: .8 }, { opacity: 1, transform: 'scale(1)' }];
  function trBurst(root, at) { // всплеск, нарисованный заранее: прозрачность и масштаб
    const sc = root.querySelector('.ny-tr-scene');
    if (!sc || !at) return;
    const s = sc.getBoundingClientRect(), r = at.getBoundingClientRect(), el = document.createElement('i');
    el.className = 'ny-tr-pop';
    el.innerHTML = TR_BURST;
    el.style.left = `${(r.left + r.width / 2 - s.left).toFixed(1)}px`;
    el.style.top = `${(r.top + r.height / 2 - s.top).toFixed(1)}px`;
    sc.append(el);
    const a = trAnim(el, [{ opacity: 0, transform: 'scale(.3)' }, { opacity: 1, transform: 'scale(1) rotate(18deg)', offset: .35 }, { opacity: 0, transform: 'scale(1.5) rotate(36deg)' }], { duration: 560, easing: 'ease-out' });
    const rm = () => el.remove();
    if (a) a.finished.then(rm, rm); else rm();
  }
  function trFlash(row) { // ступень, достигнутая с прошлого раза: блик по строке и значок подпрыгивает
    const box = row.querySelector('.ny-tr-lb');
    if (!box) return;
    const sh = document.createElement('i');
    sh.className = 'ny-tr-sheen';
    box.append(sh);
    const a = trAnim(sh, [{ opacity: 0, transform: 'translateX(-110%)' }, { opacity: 1, offset: .3 }, { opacity: 0, transform: 'translateX(240%)' }], { duration: 950, easing: 'ease-in-out' });
    const rm = () => sh.remove();
    if (a) a.finished.then(rm, rm); else rm();
    trAnim(row.querySelector('.ny-tr-em'), [{ transform: 'scale(1)' }, { transform: 'scale(1.24) rotate(-7deg)', offset: .4 }, { transform: 'scale(1)' }], { duration: 600, easing: 'ease-out' });
  }
  // новые игрушки и украшения ступеней — с задержки at
  function trGrow(root, plan, at) {
    const balls = [...root.querySelectorAll('.ny-tr-b.ny-tr-in')];
    balls.slice(0, 14).forEach((e, i) => trAnim(e, TR_POP, { duration: 460, delay: at + i * 55, easing: 'ease-out' }));
    let d = at + Math.min(balls.length, 14) * 55 + 80;
    for (let i = plan.lv0 ?? 9; i < plan.lv; i++) {
      const g = root.querySelector(`.ny-tr-d[data-lv="${i}"]`);
      if (i === 0 && g) {
        trAnim(g, [{ opacity: 0, transform: 'translateY(-7px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: d, easing: 'ease-out' });
        g.querySelectorAll('.ny-tr-ms').forEach((e, j) => trAnim(e, TR_POP, { duration: 420, delay: d + 200 + j * 40, easing: 'ease-out' }));
        d += 900;
      } else if (i === 1 && g) {
        g.querySelectorAll('.ny-tr-bow').forEach((e, j) => trAnim(e, [{ opacity: 0, transform: 'scale(.2) rotate(-28deg)' }, { opacity: 1, transform: 'scale(1.2) rotate(9deg)', offset: .6 }, { opacity: 1, transform: 'scale(1)' }], { duration: 520, delay: d + j * 70, easing: 'ease-out' }));
        d += 820;
      } else if (i === 2) {
        const star = root.querySelector('.ny-tr-star'), glow = root.querySelector('.ny-tr-glow');
        trAnim(glow, [{ opacity: 0, transform: 'scale(.3)' }, { opacity: 1, transform: 'scale(1.35)', offset: .5 }, { opacity: 1, transform: 'scale(1)' }], { duration: 900, delay: d, easing: 'ease-out' });
        trAnim(star, [{ opacity: 0, transform: 'scale(.5) rotate(-30deg)' }, { opacity: 1, transform: 'scale(1.28) rotate(6deg)', offset: .55 }, { opacity: 1, transform: 'scale(1)' }], { duration: 700, delay: d, easing: 'ease-out' });
        trLater(d + 260, () => { if (star?.isConnected) { trBurst(root, star); sfx?.('reward'); } });
        d += 900;
      } else if (i === 3 && g) {
        g.querySelectorAll('.ny-tr-gift').forEach((e, j) => trAnim(e, [{ opacity: 0, transform: 'translateY(-26px)' }, { opacity: 1, transform: 'translateY(0) scaleY(.8)', offset: .7 }, { opacity: 1, transform: 'scaleY(1.07)', offset: .86 }, { opacity: 1, transform: 'none' }], { duration: 560, delay: d + j * 110, easing: 'ease-in' }));
        d += 700;
      }
    }
    root.querySelectorAll('.ny-tr-b.ny-tr-in, .ny-tr-d.ny-tr-in, .ny-tr-star.ny-tr-in, .ny-tr-glow.ny-tr-in').forEach((e) => e.classList.remove('ny-tr-in'));
    if (plan.grew) trAnim(root.querySelector('.ny-tr-cnt'), [{ transform: 'scale(1)' }, { transform: 'scale(1.16)', offset: .4 }, { transform: 'scale(1)' }], { duration: 460, delay: at, easing: 'ease-out' });
    if (plan.lv0 == null || !('IntersectionObserver' in window)) return;
    // вспышка ступени — когда её строка на экране (карточка ниже шара), один раз
    const rows = [...root.querySelectorAll('.ny-tr-l')].filter((r) => +r.dataset.i >= plan.lv0 && +r.dataset.i < plan.lv);
    trLater(Math.max(at, d - 300), () => {
      if (!root.isConnected) return;
      trIO = new IntersectionObserver((es) => es.forEach((e) => {
        if (!e.isIntersecting) return;
        trIO?.unobserve(e.target);
        trFlash(e.target);
      }), { threshold: .6 });
      rows.forEach((r) => trIO.observe(r));
    });
  }
  // «Подарить»: сердечко летит с кнопки на своё место на ёлке; шар за краем — окно сначала доезжает до него
  function trFlight(root, plan, fly) {
    const heart = root.querySelector(`.ny-tr-h[data-k="${plan.heart}"]`), body = root.closest('.ny-body');
    if (!heart || !body) { heart?.classList.remove('ny-tr-in'); trGrow(root, plan, 120); return; }
    const el = document.createElement('div');
    el.className = 'ny-tr-fly';
    el.innerHTML = '<svg viewBox="-8 -10 16 18" aria-hidden="true"><use href="#nyTrHeart" x="-8" y="-10" width="16" height="18"/></svg>';
    el.style.left = `${fly.x.toFixed(1)}px`;
    el.style.top = `${fly.y.toFixed(1)}px`;
    document.body.append(el);
    trAnim(el, [{ opacity: 0, transform: 'scale(.3)' }, { opacity: 1, transform: 'scale(1.15)', offset: .7 }, { opacity: 1, transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' });
    const br = body.getBoundingClientRect(), hr = heart.getBoundingClientRect();
    let lag = 230;
    if (hr.top < br.top + 12 || hr.bottom > br.bottom - 12) {
      body.scrollBy({ top: hr.top - br.top - br.height * .38, behavior: 'smooth' });
      lag = 560;
    }
    trLater(lag, () => {
      if (!heart.isConnected) { el.remove(); return; }
      const to = heart.getBoundingClientRect();
      const dx = to.left + to.width / 2 - fly.x, dy = to.top + to.height / 2 - fly.y;
      const end = Math.max(.35, to.width / 30), lift = Math.min(150, 50 + Math.abs(dx) * .3);
      const kf = [0, .2, .4, .6, .8, 1].map((u) => ({ offset: u, transform: `translate(${(dx * u).toFixed(1)}px, ${(dy * u - lift * 4 * u * (1 - u)).toFixed(1)}px) rotate(${(-26 * Math.sin(Math.PI * u)).toFixed(1)}deg) scale(${(1 + (end - 1) * u + .2 * Math.sin(Math.PI * u)).toFixed(3)})` }));
      const a = trAnim(el, kf, { duration: 680, easing: 'cubic-bezier(.4,0,.5,1)', fill: 'forwards' });
      const land = () => {
        el.remove();
        if (!heart.isConnected) return;
        heart.classList.remove('ny-tr-in');
        trAnim(heart, TR_POP, { duration: 420, easing: 'ease-out' });
        trBurst(root, heart);
        haptic('light');
        trGrow(root, plan, 160);
      };
      if (a) a.finished.then(land, () => el.remove()); else land();
    });
  }
  function trAfter(body) {
    const t = S.nyV?.tree, root = body?.querySelector('.ny-tr'), plan = trPlan, fly = trFly;
    trPlan = null;
    if (!t?.guild || !root || !plan) return;
    trSave(t.n, plan.lv);
    if (!plan.move) return;
    if (plan.heart != null && fly) trFlight(root, plan, fly);
    else trGrow(root, plan, Math.max(160, trOpenAt + 700 - Date.now()));
  }
  async function gift(d) {
    const to = Number(d.id);
    if (!Number.isSafeInteger(to)) return;
    const b = $(`#overlay .ny-giftb[data-id="${to}"]`)?.getBoundingClientRect();
    let r;
    try { r = await api('ny/gift', { to }); } catch { return; }
    if (S.nyV) S.nyV.tree = r.tree;
    haptic('light');
    sfx?.('gift');
    toast($t('Подарок отправлен: +{0} снежинок, игрушка — на ёлку', r.snow));
    trFly = b ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null;
    draw();
    trFly = null;
    if (r.path?.length) after({ path: r.path });
  }
  async function treeClaim() {
    let r;
    try { r = await api('ny/tree/claim', {}); } catch { return; }
    if (S.nyV) S.nyV.tree = r.tree;
    const all = r.got.reduce((acc, g) => { for (const k in g) if (typeof g[k] === 'number') acc[k] = (acc[k] || 0) + g[k]; return acc; }, {});
    rewardToast(badges(all).map((b) => `${b.n} ${b.t}`).join(' · '), $t('Награды ёлки'), 'gift');
    draw();
  }

  // ---------- открытка ----------
  // Открывание открытки (15.12.2026, хозяин игры: «4 астра сделает» — сделала Астра, GPT-6.3 Astra): первое открытие — сцена 3,35 с
  // (конверт, карта выезжает, снег, строки, подарок с блеском), повтор — 0,49 с, нажатие — сразу итог, в .lite и при «меньше движения» —
  // без сцены. Только transform и opacity, разово; после сцены временная графика удаляется (nyPcScene → finish).
  // Две половины конверта лежат по разные стороны обёртки настоящей карты.
  function nyPcEnvelope() {
    const gem = `<path d="${STAR}" stroke="#161034" stroke-width="4" stroke-linejoin="round" fill="var(--ny-ice)"/>
      <path d="M20 11 26 22 20 32 14 22ZM0 32 20 32 9 37ZM33 19 20 32 32 27ZM7 46 20 32 14 43Z" fill="white"/>
      <path d="M20 58V32L26 43ZM7 19 20 32 8 27ZM20 32H40L31 37 33 46Z" fill="#4678da"/>
      <path d="M20 19 23 29 33 32 23 35 20 47 17 35 7 32 17 29Z" fill="#fffdea"/>`;
    const fold = 'M3 5H317L171 104Q160 112 149 104Z';
    const wing = `<path d="M7 8 151 96 7 182Z" fill="#337abb"/>
      <path d="M7 8 151 96 7 182Z" fill="url(#nyPcDots)"/>
      <path d="M16 32V155L108 96Z" stroke="#81dffc" stroke-width="2" fill="none"/>
      <path d="m16 76 7 17-7 18-7-18Z" fill="#ffe092"/>
      <path d="M14 172 119 107M14 180 119 115" stroke="#160e36" stroke-width="3"/>`;
    const trim = `<path d="M14 135V173H79M21 146V166H56M32 154H46L105 116" fill="none" stroke="#ffdf86" stroke-width="2"/>
      <path d="M33 141 37 152 48 155 37 158 33 169 30 158 19 155 30 152ZM66 156l4 6-4 6-4-6ZM84 169l5 4-5 4-5-4Z" fill="#fff3c4"/>
      <path d="M87 155 119 134M95 158 122 140" stroke="#67bfff" stroke-width="2"/>`;
    return `<div class="ny-pc-stage" aria-hidden="true">
      <div class="ny-pc-mail">
        <svg class="ny-pc-halo" viewBox="-200 -200 400 400">
          <defs><radialGradient id="nyPcLight"><stop stop-color="#fffede"/><stop offset=".53" stop-color="#70e5ff" stop-opacity=".55"/><stop offset="1" stop-color="#846cff" stop-opacity="0"/></radialGradient></defs>
          <circle r="200" fill="url(#nyPcLight)"/>
          <g fill="#b4ecff" opacity=".32">${Array.from({ length: 36 }, (_, i) => `<path transform="rotate(${i * 10})" d="M-6 -68 0 -${i % 3 ? 142 : 179} 6 -68Z"/>`).join('')}</g>
          <circle r="146" fill="none" stroke="#ffe193" stroke-dasharray="1 7" stroke-width="2"/>
          ${[-62,-32,0,40,118,151,190,228].map((a,i) => `<g transform="rotate(${a}) translate(0 -146) scale(${i%3 ? .29 : .48}) translate(-20 -32)">${gem}</g>`).join('')}
        </svg>
        <svg viewBox="0 0 320 190">
          <rect x="3" y="4" width="314" height="182" rx="8" fill="#211542" stroke="#100923" stroke-width="6"/>
          <g class="ny-pc-lining">
            <path d="${fold}" fill="#523381" stroke="#130c30" stroke-width="5" stroke-linejoin="round"/>
            <path d="M21 7 160 99 299 7Z" fill="url(#nyPcDots)" stroke="#ffc961" stroke-width="2"/>
          </g>
        </svg>
      </div></div>
      <div class="ny-pc-stage ny-pc-front" aria-hidden="true">
      <div class="ny-pc-mail">
        <svg viewBox="0 0 320 190" stroke-linejoin="round">
          <defs>
            <pattern id="nyPcDots" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.15" fill="#181349" opacity=".45"/></pattern>
            <linearGradient id="nyPcPocket" x2="0" y2="1"><stop stop-color="#388acb"/><stop offset="1" stop-color="#222361"/></linearGradient>
            <linearGradient id="nyPcIce" x2=".2" y2="1"><stop stop-color="#fffcf2"/><stop offset=".45" stop-color="#bcf4ff"/><stop offset="1" stop-color="#61b8eb"/></linearGradient>
            <linearGradient id="nyPcBrass" x2=".45" y2="1"><stop stop-color="#fff6bd"/><stop offset=".35" stop-color="#ffce56"/><stop offset=".55" stop-color="#af541e"/><stop offset=".78" stop-color="#fff39a"/><stop offset="1" stop-color="#db782d"/></linearGradient>
          </defs>
          ${wing}<g transform="translate(320) scale(-1 1)">${wing}</g>
          <path d="M5 180 146 82Q160 73 174 82L315 180Q315 186 307 186H13Q5 186 5 180Z" fill="url(#nyPcPocket)" stroke="#130d32" stroke-width="4"/>
          <path d="M6 179 158 80 314 179" fill="none" stroke="#8de5ff" stroke-width="3"/>
          ${trim}<g transform="translate(320) scale(-1 1)">${trim}</g>
          <path d="M3 6V177Q3 187 13 187H307Q317 187 317 177V6" stroke="#100923" stroke-width="6" fill="none"/>
          <path d="M7 10V175Q7 182 14 182H305Q313 182 313 175V10" stroke="#78d5ff" stroke-width="2" fill="none"/>
        </svg>
        <svg class="ny-pc-flap" viewBox="0 0 320 190" stroke-linejoin="round">
          <path d="${fold}" transform="translate(0 7)" opacity=".55" fill="#100923"/>
          <path d="${fold}" fill="url(#nyPcIce)" stroke="#100923" stroke-width="6"/>
          <path d="M15 9H305L160 101Z" fill="none" stroke="#2775aa" stroke-width="4"/>
          <path d="M16 9H304L160 101Z" fill="none" stroke="#ffe480" stroke-width="2"/>
          <path d="M37 15H173L130 69ZM196 15H218L159 89 144 79Z" fill="white" opacity=".42"/>
          <path d="M48 19H272L160 87Z" fill="none" stroke="#428bc3" stroke-width="2" stroke-dasharray="3 4"/>
          <path d="M71 26H249L160 79Z" fill="#327db1"/>
          <path d="M82 28H238L160 75Z" fill="#263368"/>
          <path d="M109 33H211L160 63Z" fill="url(#nyPcDots)"/>
          <path d="M160 17 164 28 176 31 164 34 160 46 156 34 144 31 156 28ZM124 27l5 5-5 5-5-5ZM196 27l5 5-5 5-5-5Z" stroke="#23204e" stroke-width="2" fill="#ffdd73"/>
          <g transform="translate(160 92)" stroke="#170b2e">
            <path d="M-16 9 -47 68 -26 60 -15 76 0 32 15 76 26 60 47 68 16 9Z" fill="#be214d" stroke-width="4"/>
            <path d="M-12 19 -36 61M-1 22 -15 65M12 19 36 61M1 22 15 65" stroke="#ffba64" stroke-width="3"/>
            <circle cy="4" r="40" stroke-width="4" fill="#803351"/>
            <circle r="40" stroke-width="4" fill="url(#nyPcBrass)"/>
            <circle r="33" fill="#912446" stroke-width="2.5"/>
            <circle r="29" fill="#e33c55" stroke="#ffb664" stroke-width="3" stroke-dasharray="2 4"/>
            <circle r="25" fill="#252254" stroke="#ffe396" stroke-width="2"/>
            <g transform="scale(1.17) translate(-20 -33)" stroke="none">${gem}</g>
            <path d="M23 -40Q24 -26 37 -25Q24 -24 23 -10Q21 -24 9 -25Q21 -26 23 -40" fill="white" stroke="none"/>
          </g>
        </svg>
      </div></div>`;
  }
  function nyPcScene(root, fresh) {
    if (!root || reduced() || matchMedia('(prefers-reduced-motion: reduce)').matches || !root.animate) return;
    const find = s => root.querySelector(s);
    const card = find('.ny-pc-card'), paper = find('.ny-pc-txt'), gift = find('.ny-pc-gift');
    const jobs = [];
    function play(el, frames, duration, delay = 0, easing = 'linear') {
      const job = el.animate(frames, { duration, delay, easing, fill: 'backwards' });
      jobs.push(job);
      return job;
    }
    const rise = [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }];
    // Перехватываем и нажатие на крестик, и нажатие на фон за окном.
    const overlay = $('#overlay');
    const observer = new MutationObserver(() => {
      if (!overlay.contains(root)) finish();
    });
    function finish() {
      observer.disconnect();
      window.removeEventListener('click', skip, true);
      for (const job of jobs) job.cancel();
      root.querySelectorAll('.ny-pc-stage, .ny-pc-line, .ny-pc-glint').forEach(el => el.remove());
    }
    function skip(event) {
      if (overlay.contains(root)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      finish();
    }
    observer.observe(overlay, { childList: true });
    window.addEventListener('click', skip, true);
    if (!fresh || !gift) {
      play(card, rise, 360, 0, 'ease-out');
      const last = play(paper, rise, 360, 70, 'ease-out');
      (gift ? play(gift, rise, 360, 130, 'ease-out') : last).onfinish = finish;
      return;
    }
    // Считаем уже свёрстанные строки. Шрифт, переносы и текст остаются у исходного абзаца.
    const p = find('.ny-pc-txt p');
    const lines = Math.round(p.offsetHeight / parseFloat(getComputedStyle(p).lineHeight));
    card.insertAdjacentHTML('beforebegin', nyPcEnvelope());
    const mail = find('.ny-pc-mail');
    const start = mail.offsetTop - card.offsetTop + 8;
    const scale = Math.min(.58, (mail.offsetHeight - 22) / card.offsetHeight);
    for (const el of root.querySelectorAll('.ny-pc-mail')) {
      play(el, [
        { opacity: 0, transform: 'translateY(20px) scale(.83) rotate(-6deg)', easing: 'ease-out' },
        { offset: .22, opacity: 1, transform: 'scale(1.025) rotate(1deg)', easing: 'ease-in-out' },
        { offset: .34, transform: 'none' },
        { offset: .65, opacity: 1, transform: 'none', easing: 'ease-in' },
        { offset: .84, opacity: 1, transform: 'translateY(46px) scale(.97)', easing: 'ease-in' },
        { opacity: 0, transform: 'translateY(156px) scale(.87)' },
      ], 1740);
    }
    play(find('.ny-pc-flap'), [
      { transform: 'scaleY(1)', opacity: 1 }, { transform: 'scaleY(0)', opacity: 1 },
    ], 240, 570, 'ease-in');
    play(find('.ny-pc-lining'), [{ transform: 'scaleY(0)' }, { transform: 'scaleY(-1)' }], 240, 810, 'ease-out');
    play(card, [
      { opacity: .0015, transform: `translateY(${start}px) scale(${scale})`, easing: 'ease-in' },
      { offset: .14, opacity: 1, transform: `translateY(${start - 10}px) scale(${scale})`, easing: 'cubic-bezier(.22,.65,.32,1)' },
      { offset: .82, transform: 'translateY(-6px) scale(1.012)', easing: 'ease-in-out' },
      { opacity: 1, transform: 'none' },
    ], 900, 900);

    const snow = document.createElement('div');
    snow.className = 'ny-pc-stage ny-pc-snow';
    snow.setAttribute('aria-hidden', 'true');
    root.append(snow);
    [9, 26, 52, 74, 92, 15, 38, 67, 84, 5, 95, 58].forEach((x, i) => {
      const size = [16, 7, 5, 10, 6][i % 5];
      snow.insertAdjacentHTML('beforeend', `<svg style="left:${x}%;top:${10 + (i * 13) % 34}%;width:${size}px" viewBox="0 0 32 32">
        ${size < 9 ? '<circle cx="16" cy="16" r="11" fill="white"/>' :
          `<path stroke="#efffff" stroke-width="2.8" stroke-linecap="round" fill="none" d="M16 2V30M4 9 28 23M4 23 28 9M12 5 16 9 20 5M12 27 16 23 20 27M4 14 10 12 9 6M23 26 22 20 28 18M4 18 10 20 9 26M23 6 22 12 28 14"/>`}
      </svg>`);
      const drift = (i % 2 ? 1 : -1) * (10 + (i * 7) % 15);
      play(snow.lastElementChild, [
        { opacity: 0, transform: 'none' },
        { offset: .18, opacity: .96 },
        { offset: .52, transform: `translate(${drift}px, ${78 + i * 3}px) rotate(60deg)` },
        { offset: .68, opacity: .8 },
        { opacity: 0, transform: `translate(0, ${150 + i * 6}px) rotate(132deg)` },
      ], 1550, 710);
    });

    play(paper, rise, 290, 1610, 'ease-out');
    for (let i = 0; i < lines; i++) {
      const mask = document.createElement('span');
      mask.className = 'ny-pc-line';
      mask.style.top = `${100 * i / lines}%`;
      mask.style.height = `${100 / lines}%`;
      p.append(mask);
      play(mask, [{ opacity: 1 }, { opacity: 0 }], 230, 1820 + 550 * i / lines);
    }
    const sign = play(find('.ny-pc-txt b'), rise, 240, 2400, 'ease-out');
    play(gift, [
      { opacity: 0, transform: 'translateY(16px) scale(.86)', easing: 'ease-out' },
      { offset: .63, opacity: 1, transform: 'scale(1.035)', easing: 'ease-in-out' },
      { opacity: 1, transform: 'none' },
    ], 420, 2640);
    gift.insertAdjacentHTML('beforeend', `<svg class="ny-pc-glint" aria-hidden="true" viewBox="0 0 100 100">
      <circle cx="50" cy="50" r="50" fill="url(#nyPcLight)"/>
      <path fill="#fff5a6" d="M26 4Q28 23 45 24Q28 26 26 45Q24 26 7 24Q24 23 26 4M79 44 83 58 96 62 83 65 79 81 76 65 62 62 76 58Z"/>
      <path fill="white" d="M68 7 71 16 80 19 71 22 68 31 65 22 56 19 65 16Z"/>
    </svg>`);
    const end = play(find('.ny-pc-glint'), [
      { opacity: 0, transform: 'scale(.4)' },
      { offset: .35, opacity: 1, transform: 'scale(1)' },
      { opacity: 0, transform: 'scale(1.18)' },
    ], 640, 2710);
    end.onfinish = finish;
    // cancel() при пропуске тоже открывает подарок, отменять запрос не нужно.
    return sign.finished.catch(() => {});
  }

  const POST_TEXT = [
    $t('С Новым годом! Пусть каждый твой поход в новом году будет без потерь, а рядом всегда будут те, кто прикроет спину.'),
    $t('Загадай желание посмелее — я прослежу, чтобы оно сбылось. И не опаздывай на праздник: самое вкусное разбирают первым.'),
    $t('Новый год — новые вершины. Держись рядом: с моей группой тебе не страшна никакая метель.'),
    $t('С праздником! Я испекла торт на всю гильдию — приходи греться, у нас всегда тепло и весело.'),
  ];
  // подарок под поздравлением (15.12.2026, хозяин игры: «2 давай 10 круток баннера»): берётся при первом открытии (ny/post), открыть снова — «Подарок
  // получен». Ответ меняет me (api), плитка и точка вкладки гаснут при возврате в окно
  const nyPcPending = new Set();
  async function post(d) {
    const k = Math.max(0, Math.min(3, Number(d.k) || 0));
    const id = R().cards[k], c = S.CARDS?.[id], g = R().postGift || {};
    const fresh = !postOpened(N(), k);
    const gift = g.ticketsVerse ? `<div class="ny-pc-gift${fresh ? '' : ' taken'}"><i>${IC('ticket-verse')}</i><span><small>${fresh ? $t('Подарок от {0}', esc(c?.name || '')) : $t('Подарок получен')}</small><b>${$t('{0} круток баннера', fmt(g.ticketsVerse))}</b></span></div>` : '';
    openSheet(`<div class="ny-postcard">
      <button class="ny-x" data-a="nyOpenBack" aria-label="${$t('Назад')}">${CLOSE}</button>
      <h2 class="ny-pc-h">${$t('Открытка')}</h2>
      <div class="ny-pc-card">${c ? cardHtml(id, { big: true, preview: true, noVerse: true }) : ''}</div>
      <div class="ny-pc-txt"><p>${POST_TEXT[k]}</p><b>— ${esc(c?.name || '')}</b></div>
      ${gift}
    </div>`);
    const sheet = $('#overlay .sheet');
    sheet?.classList.add('ny-pc-sheet');
    const root = sheet?.querySelector('.ny-postcard');
    const shown = nyPcScene(root, fresh && !nyPcPending.has(k));
    if (!fresh || !g.ticketsVerse || nyPcPending.has(k)) return;
    nyPcPending.add(k);
    let r;
    try { r = await api('ny/post', { k }); } catch { return; }
    finally { nyPcPending.delete(k); }
    await shown;
    if (r?.got && root?.isConnected) { sfx?.('reward'); haptic('medium'); }
  }

  // ---------- итоги действий: огонь, снежинки, Путь ----------
  // ny — r.ny из ответа (arena.js finishBattle, abyss, daily/box, task/claim): { snow, light?, path? }
  function after(ny) {
    if (!ny) return;
    if (ny.light) {
      const l = ny.light;
      sfx?.('reward');
      rewardToast(badges(l.reward).map((b) => `${b.n} ${b.t}`).join(' · ') + ` · +${l.snow} ❄`, $t('Огонь {0} гирлянды зажёгся!', l.n), 'gift', 'nyOpen');
    } else if (ny.snow && !ny.quiet) {
      toast($t('+{0} снежинок', ny.snow), false, 'star-toast');
    }
    for (const p of ny.path || []) {
      setTimeout(() => rewardToast(badges(p.reward).map((b) => `${b.n} ${b.t}`).join(' · '), $t('Путь Основательницы: {0} снежинок', fmt(p.at)), 'gift', 'nyOpen'), 900);
    }
  }
  // Слой света — псевдоэлементы. После render не нужно восстанавливать узлы или догонять вспышку.
  function nyDcStart() {
    const root = document.documentElement, app = $('#app'), overlay = $('#overlay');
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const allowed = () => root.classList.contains('ny-decor') && !document.hidden &&
      !root.classList.contains('idle') && !reduced() && !motion.matches &&
      !$('#battle') && !overlay.firstElementChild && !app.hidden && app.style.display !== 'none';
    let timer = 0, lights, snow;
    const visible = new IntersectionObserver(entries => {
      for (const e of entries) {
        if (!e.isIntersecting) e.target.classList.remove('ny-dc-flash');
      }
    });
    function clear() {
      visible.disconnect();
      lights?.classList.remove('ny-dc-flash');
      snow?.classList.remove('ny-dc-flash');
      lights = snow = null;
    }
    function flash() {
      timer = 0;
      if (!allowed()) return;
      lights = app.querySelector(':scope > .nav');
      snow = S.tab === 'arena' ? $('#content .fb-wrap') : null;
      const box = snow?.getBoundingClientRect();
      if (box && box.bottom > 0 && box.top < innerHeight) {
        visible.observe(snow);
        snow.classList.add('ny-dc-flash');
      }
      lights?.classList.add('ny-dc-flash');
      timer = setTimeout(() => {
        clear();
        timer = setTimeout(flash, 6750);
      }, 1250);
    }
    function gate() {
      if (allowed()) {
        if (!timer) timer = setTimeout(flash, 8000);
      } else if (timer) {
        clearTimeout(timer);
        timer = 0;
        clear();
      }
    }
    // Только прямые дети: появление боя и окон, без наблюдения за содержимым страниц.
    const observer = new MutationObserver(gate);
    observer.observe(document.body, { childList: true });
    observer.observe(overlay, { childList: true });
    observer.observe(root, { attributeFilter: ['class'] });
    observer.observe(app, { attributeFilter: ['style', 'hidden'] });
    document.addEventListener('visibilitychange', gate);
    motion.addEventListener('change', gate);
    gate();
  }
  let nyDcStarted = false;
  // каждый ответ с me: новости (подарок от согильдийки, сундук рейда) и итог ивента — один раз
  let newsBusy = false;
  function sync() {
    const C = R();
    document.documentElement.classList.toggle('ny-decor', !!C && now() < C.to); // новогоднее оформление бота (блок NY14 в skin.css)
    if (!nyDcStarted && document.documentElement.classList.contains('ny-decor')) {
      nyDcStart();
      nyDcStarted = true;
    }
    const n = N();
    if (!n || newsBusy) return;
    if (n.news?.length) {
      newsBusy = true;
      const list = n.news.slice(-4);
      list.forEach((x, k) => setTimeout(() => {
        if (x.k === 'gift') rewardToast(x.snow ? $t('+{0} снежинок, игрушка — на ёлку гильдии', x.snow) : $t('Игрушка — на ёлку гильдии'), $t('Подарок от {0}', x.from || ''), 'gift', 'nyOpenTree');
        else if (x.k === 'chest') rewardToast(badges(x.got || {}).map((b) => `${b.n} ${b.t}`).join(' · '), $t('Сундук рейда {0}%', Math.round((x.at || 0) * 100)), 'chest', 'nyOpenRaid');
      }, 700 + k * 1300));
      api('ny/seen', { news: true }, { silent: true }).catch(() => {}).finally(() => { newsBusy = false; });
    }
    if (n.closed && !S.nyClosedShown) {
      S.nyClosedShown = true;
      setTimeout(() => {
        openSheet(`<div class="ny-closed">
          <img src="/visuals/ny/hero.webp?v=${V}" alt="" width="1200" height="675" decoding="async">
          <h2 class="ny-h">${$t('Ивент завершён')}</h2>
          <p>${$t('Спасибо, что встречала Новый год с нами! Оставшиеся снежинки стали искрами.')}</p>
          <div class="ny-closed-row">${SNOW()}<b>${fmt(n.closed.snow)}</b><span>→</span>${RWS(n.closed.iskry)}<b>${fmt(n.closed.iskry)}</b></div>
          ${n.closed.title ? `<p class="ok">${$t('Ты в десятке лучших рейда — титул «{0}» твой!', esc(n.closed.title))}</p>` : ''}
          <button class="btn primary ux-slash block" data-a="nyClosedOk"><span>${$t('Здорово!')}</span></button></div>`);
      }, 1500);
    }
  }

  // ---------- карточка тянки: способность капитана новогодней Основательницы (наряды — public/skins.js, cardRow) ----------
  function cardExtra(id) {
    const C = R();
    if (!C || id !== C.captain.card) return '';
    const on = !!N()?.on;
    return `<div class="ny-capline${on ? '' : ' off'}"><b>${$t('Способность капитана «{0}»', esc(C.captain.name))}</b><span>${esc(C.captain.text)}</span>${on ? '' : `<small>${$t('работает только во время новогоднего ивента')}</small>`}</div>`;
  }

  // ---------- магазин: новогодняя ярмарка ----------
  // list — товары витрины (свои или «в подарок»); dealCard — общая карточка акции из app.js (крупные акции недели); price — цена
  function shopHtml({ list, gm, price, dealCard }) {
    const C = R();
    if (!C || !list) return '';
    const big = list.filter((p) => p.deal && p.id.startsWith('ny-') && /^ny-(fairy|xmas|night|last)$/.test(p.id) && p.deal.to > now());
    const small = list.filter((p) => p.deal && /^ny-(bag|tree|set)/.test(p.id) && p.deal.to > now());
    const spins = list.filter((p) => p.nyTickets);
    if (!big.length && !small.length && !spins.length) return ''; // наряды — свой раздел под Лавкой (public/skins.js)
    const mini = (p) => {
      const parts = [
        p.pick ? `${p.picks > 1 ? `${p.picks}× ` : ''}${S.roster.rarity[p.pick.rarity]?.label || ''}` : '',
        p.iskry ? `${RWS(p.iskry)}${fmt(p.iskry)}` : '',
        p.ticketsVerse ? `${IC('ticket-verse')}${fmt(p.ticketsVerse)}` : '',
        p.essence ? `${ICON.essence}${fmt(p.essence)}` : '',
      ].filter(Boolean).map((x) => `<span>${x}</span>`).join('');
      return `<div class="ny-mini pack-row" data-deal="${esc(p.id)}">
        <img class="ny-mini-ic" src="/visuals/stars/${esc(p.art || p.id)}.webp?v=${V}" alt="" width="256" height="256" decoding="async">
        <div class="ny-mini-b"><b>${esc(p.name || '')}</b><div class="ny-mini-p">${parts}</div>
          <em class="ny-mini-spin">${WHEEL_IC}+${p.nySpins} ${pl(p.nySpins, 'вращение', 'вращения', 'вращений')}</em></div>
        <div class="ny-mini-r">${p.value ? `<span class="ny-x2">×${Math.max(2, Math.round(p.value / p.stars / bestRate(list)))}</span>` : ''}${price(p)}</div>
      </div>`;
    };
    const spinRow = spins.length ? `<div class="ny-card ny-buys"><div class="ny-card-h"><b>${$t('Вращения рулетки подарков')}</b><small>${$t('главный приз — новогодняя Основательница')}</small></div>
      ${spins.map((p) => `<div class="ny-buy"><span>${WHEEL_IC}<b>${p.nyTickets === 10 ? $t('10 вращений') : $t('1 вращение')}</b>${p.nyTickets === 10 ? `<em class="ny-save">${$t('выгоднее')}</em>` : ''}</span>${price(p)}</div>`).join('')}
      ${gm ? '' : `<button class="btn block" data-a="nyOpenRoulette"><span>${$t('К рулетке')}</span></button>`}</div>` : '';
    return `<div class="ny-shop" id="sh-ny">
      <div class="ny-shop-h"><img src="/visuals/ny/fir.webp?v=${V}" alt="" width="720" height="525" decoding="async"><div><h3>${$t('Новогодняя ярмарка')}</h3><small>${$t('к каждой акции — вращения рулетки подарков сверху · до {0}', dateOf(C.to - 1))}</small></div></div>
      ${big.map(dealCard).join('')}
      ${small.length ? `<div class="ny-minis">${small.map(mini).join('')}</div>` : ''}
      ${spinRow}
    </div>`;
  }
  const bestRate = (list) => Math.max(1e-9, ...list.filter((p) => p.iskry && !p.starter && !p.sub && !p.pass && !p.deal && !p.nyTickets && !p.skin).map((p) => p.iskry / p.stars));

  // ---------- обработчики ----------
  const handlers = {
    nyOpen: (d) => open(d?.t || d?.tab),
    nyOpenTree: () => open('tree'),
    nyOpenRaid: () => open('raid'),
    nyOpenRoulette: () => open('roulette'),
    nyOpenBack: () => open(),
    nyTab: (d) => {
      if (S.nySpinning) return;
      if (S.nyShowLit != null) { litT.forEach(clearTimeout); litT = []; S.nyShowLit = null; S.nyDemo = false; litSave(N()?.lit || 0); }
      S.nyTab = d.t;
      S.nyRes = null;
      draw();
      const body = $('#overlay .ny-body');
      if (body) body.scrollTop = 0;
      warm();
    },
    nySpin: (d) => spin(d),
    nyRaidGo: () => raidGo(),
    nyRaidAgain: () => raidGo(),
    nyRaidBack: () => { ctx.closeBattle?.(); open('raid'); },
    nyGift: (d) => gift(d),
    nyTreeClaim: () => treeClaim(),
    nyPost: (d) => post(d),
    nyGo: (d) => { closeSheet(); goTab(d.t); },
    nyClosedOk: () => { closeSheet(); api('ny/seen', { closed: true }, { silent: true }).catch(() => {}); },
  };

  return { plate, open, after, sync, raidResult, cardExtra, shopHtml, handlers, demoLights, isNyPack: (p) => !!(p?.id?.startsWith('ny-') || p?.skin), WHEEL_IC, SNOW };
}
