// Новогодний ивент «12 огней» (14.12.2026) — клиент. Сервер — server/game/newyear.js, числа — NEWYEAR в server/config.js (в ростере —
// roster.ny), состояние игрока — me.ny (nyBrief), окно — api('ny') (nyView). Хозяин игры утвердил план и сказал: «все 18 сделаем,
// начинай строить все … оформи все красиво приятно лучше черновика х100».
// Окно — во весь экран (классы ny-wrap / ny-sheet ставит модуль), вкладки: «Гирлянда» (12 огней, огонь дня, открытки глав, Путь
// Основательницы), «Рулетка» (барабан подарков: снежинки или вращения за звёзды), «Рейд» (ледяной босс недели, общая шкала,
// десятка лучших), «Ёлка» (подарки согильдийцам). На арене — плитка ивента (plate), в итогах — плашка огня и снежинок (after).
// Постоянное движение только у видимой ёлки. Барабан крутится один раз на вращение. В .lite и при «меньше движения» — сразу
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
  function draw(first = false, giftFrom) {
    // Отложенный ответ магазина попадёт в итоговую отрисовку.
    if (nyRlActive && $('#overlay .ny-wheel.spin')) return;
    const keepTop = !first && $('#overlay .ny-body')?.scrollTop;
    trDetach?.();
    openSheet(html());
    const sheet = $('#overlay .sheet'), wrap = sheet?.closest('.sheet-wrap');
    sheet?.classList.add('ny-sheet');
    wrap?.classList.add('ny-wrap');
    const body = $('#overlay .ny-body');
    if (body && keepTop) body.scrollTop = keepTop;
    const track = body?.querySelector('.ny-ptrack');
    if (track) watchPath(track);
    if (body?.dataset.tab === 'tree') trWatch(body, giftFrom);
    const raidPanel = body?.querySelector('.ny-raid');
    if (raidPanel) {
      rdWatch(raidPanel, S.nyV.raid);
      if (!first) flView(S.nyV.raid);
    }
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
  // Ледяные сундуки. Задник, подвесы и подсветка остаются на месте после раскрытия.
  function chSky() {
    const lights = [2, 3, 1, 6, 1, 3, 2].map((k, i) => {
      const u = (i + .5) / 7;
      return `<i style="--c:${bulbC(k)};margin-top:${wireY(u) * 20 / 26 - 1}px">${bulbSvg(k + 1).replace(/<text.*?<\/text>/, '')}</i>`;
    }).join('');
    return `<div class="ny-ch-sky" aria-hidden="true">
      <svg class="ny-ch-dawn" viewBox="0 0 390 500" preserveAspectRatio="none">
        <defs>
          <linearGradient id="nyChAurora" x1=".25" x2=".1" y2="1"><stop stop-color="#40eaff" stop-opacity="0"/><stop offset="1" stop-color="#51ffd6"/></linearGradient>
          <linearGradient id="nyChViolet" x1=".8" x2="1" y2=".8"><stop stop-color="#cd65ff" stop-opacity="0"/><stop offset="1" stop-color="#b686ff"/></linearGradient>
        </defs>
        <path fill="url(#nyChAurora)" opacity=".51" d="M0 80 Q83 55 126 0 Q107 172 213 241 C168 198 70 248 0 400Z"/>
        <path fill="url(#nyChAurora)" opacity=".42" d="M0 50 Q77 30 98 0 Q79 174 148 196 Q58 182 0 310Z"/>
        <path fill="url(#nyChViolet)" opacity=".8" d="M390 12H242Q273 162 191 230C318 172 338 339 390 357Z"/>
        <path fill="url(#nyChAurora)" opacity=".38" d="M390 30H305Q303 130 214 155C307 128 351 248 390 283Z"/>
      </svg>
      <svg class="ny-ch-dust" viewBox="0 0 390 790" preserveAspectRatio="xMidYMid slice" fill="#fff">
        ${Array.from({ length: 90 }, (_, i) => `<circle cx="${i * 83 % 389}" cy="${i * i * 3 % 787}" r="${[.8,1.7,1][i % 3]}" opacity="${.32 + i % 7 * .1}"/>`).join('')}
        ${[[26,126],[348,202],[367,98],[55,304],[310,382],[27,474],[340,571],[54,720],[366,689]].map(([x,y]) => `<path transform="translate(${x} ${y})" d="M0 -8Q1 -1 6 0Q1 1 0 8Q-1 1 -6 0Q-1 -1 0 -8Z"/>`).join('')}
      </svg>
      ${rdSky}
      <svg class="ny-ch-firs" viewBox="0 0 390 192" preserveAspectRatio="none">
        <path fill="#141834" d="M0 50Q260 79 390 13V192H0Z"/>
        ${[0,1].map(i => `<g transform="translate(${390*i} 0) scale(${i?-1:1} 1)">${[1,.6,.33,.48].map((s,j) => `<g transform="translate(${4+j*24} ${110+j*10-i*12}) scale(${s})"><path fill="#0b0b28" d="M0 -90 -17 -51 -9 -54 -26 -26 -14 -30 -34 5H34L15 -28 25 -26 9 -54 17 -50Z"/><path fill="#83bfff" d="M0 -90 16 -52 7 -59 2 -57 -3 -64 -16 -52ZM10 -51 24 -28 9 -35 14 -35ZM13 -25 32 3 23 -3 8 -17 17 -14Z"/></g>`).join('')}</g>`).join('')}
        <path fill="#0c0926" d="M0 91Q174 148 390 86V192H0Z"/>
      </svg>
    </div><div class="ny-ch-cord" aria-hidden="true">${WIRE}${lights}</div>`;
  }

  // Две стороны крышки меняются в ребре. Витые скобы и льдинки зеркальны относительно замка.
  const chPair = paths => `<g>${paths}</g><g transform="translate(240 0) scale(-1 1)">${paths}</g>`;
  const chSvg = (cls, paths) => `<svg class="${cls}" viewBox="0 0 240 200" fill="none" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  function chArt() {
    const cracks = 'M111 110 93 93 87 98 63 73 50 74 43 56M87 98 79 76 87 68M94 94 88 109 72 106 65 115 45 109M126 108 148 91 144 82 166 78 181 55M147 91 165 99 172 93 190 104 216 83M172 93 177 80 191 76';
    const trim = chPair(`
      <path fill="#d9edff" stroke="#152555" stroke-width="3" d="M60 52 81 50 72 76 71 112 50 110 51 75Z"/>
      <path fill="#6f9ff7" d="M63 55 75 53 65 75 65 110 54 106 56 75Z"/>
      <path fill="#fff" d="M62 54 71 52 60 75 54 75ZM52 79 57 78 55 101Z"/>
      <path fill="#ffa449" stroke="#542150" stroke-width="2.5" d="M50 82 60 78 73 79 72 90 60 95 50 91Z"/>
      <path fill="#fff8b7" d="M51 83 60 80 71 80 60 85 59 91Z"/>`);
    return `<div class="ny-ch-art" aria-hidden="true">
      ${chSvg('ny-ch-back', `
        <path fill="#4397f8" stroke="#10092c" stroke-width="6" d="M32 93 38 39 53 22 120 15 187 22 202 39 208 93 120 111Z"/>
        <path fill="#12264e" stroke="#d4ffff" stroke-width="5" d="M40 87 47 42 59 30 120 24 181 30 193 42 200 87 120 99Z"/>
        <path fill="#4d47a9" d="M52 76 58 43 120 32 182 43 188 76 120 86Z"/>
        <path fill="#ff8337" stroke="#201440" stroke-width="4" d="M20 106 39 77 120 70 201 77 220 106 120 129Z"/>
        <path fill="#fff07d" d="M27 106 42 82 120 77 198 82 213 106 120 124Z"/>
        ${chPair('<path fill="#fff4af" d="M47 34 56 22 75 20 69 30 58 31 51 39ZM32 74 34 63 46 61 44 72Z"/>')}`)}
      <i class="ny-ch-shine"></i>
      ${chSvg('ny-ch-fire', `
        <path fill="#ffca48" d="M120 124 20 81 72 85 48 33 95 67 120 0 144 65 192 33 166 88 218 78Z"/>
        <path fill="#fffad2" d="M120 128 37 88 83 94 60 53 104 82 120 20 135 82 180 54 157 95 205 87Z"/>
        <path fill="white" d="M120 123 57 104 103 91 120 56 137 91 189 103Z"/>
        <path d="M30 45 33 54 44 57 33 60 30 70 27 60 16 57 27 54ZM197 4 200 14 211 17 200 20 197 30 194 20 183 17 194 14Z" fill="#fffde5"/>`)}
      ${chSvg('ny-ch-base', `
        <path fill="#4775d5" stroke="#0c0928" stroke-width="6" d="M23 104 120 117 217 104 207 177 120 195 33 177Z"/>
        ${chPair(`<path fill="#75dfff" d="M27 111 120 124V191L35 174Z"/>
          <path fill="#459dea" d="M28 120 58 162 90 145 120 188 42 173ZM87 133 120 171V129Z"/>
          <path fill="#c1fbff" d="M29 118 54 130 70 155 46 147 39 166ZM72 126 83 136 95 170 77 143ZM85 175 109 154 119 184Z"/>
          <path fill="#3967c5" d="M27 118 120 132V147L39 128 34 157Z"/>
          <path fill="#bdffff" stroke="#162552" stroke-width="3.5" d="M50 118 69 122 72 180 55 177Z"/>
          <path fill="#6499ec" d="M55 130 65 131 68 171 59 168Z"/>
          <path fill="#6785ec" stroke="#171342" stroke-width="3" d="M31 158 55 163 68 174 105 182 120 176 120 193 32 177Z"/>
          <path fill="#ecfdff" d="M34 161 54 165 61 172 53 169 40 169 36 175ZM72 177 107 185 119 179 108 189Z"/>
          <path fill="#ffb342" stroke="#291645" stroke-width="3" d="M32 169 51 172 60 184 45 187 34 181Z"/>
          <path fill="#fff3ae" d="M35 171 49 174 54 180 42 177 36 180Z"/>`)}
        <path fill="#322681" opacity=".28" d="M120 123 214 111 205 175 120 192Z"/>`)}
      ${chSvg('ny-ch-lid ny-ch-spent', `
        <path fill="#4e82e9" stroke="#100829" stroke-width="6" d="M19 111 20 78 42 53 120 42 198 53 220 78 221 111 120 125Z"/>
        <path fill="#b8fbff" d="M24 78 44 55 120 45 196 55 216 78 120 68Z"/>
        <path fill="#78d5ff" d="M23 83 120 72 217 83 216 101 120 113 24 101Z"/>
        ${chPair('<path fill="#fff" d="M26 79 48 54 108 48 54 64 42 69ZM72 73 110 51 95 68ZM30 87 82 79 53 90 46 103 39 91 31 95Z"/><path fill="#3981e3" d="M77 85 120 75 101 104 70 101Z"/>')}
        ${trim}`)}
      ${chSvg('ny-ch-split ny-ch-spent', `<path d="${cracks}" stroke="#292067" stroke-width="7"/><path d="${cracks}" stroke="#fff9b9" stroke-width="3"/>`)}
      ${chSvg('ny-ch-break ny-ch-spent', `<path fill="#fff9be" stroke="#201853" stroke-width="2.5" d="M106 110 115 83 98 77 125 45 117 69 136 74 124 107 121 91ZM31 102 45 89 45 80 55 92ZM166 92 183 68 196 72 202 61 199 79 186 77Z"/>`)}
      ${chSvg('ny-ch-lock', `
        <path fill="#ffb335" stroke="#160f32" stroke-width="5" d="M18 102 120 116 222 102 220 122 120 139 20 122Z"/>
        <path fill="#fffbb1" d="M21 105 120 118 219 105 217 111 120 127 22 111Z"/>
        ${chPair('<path fill="#fff0a0" stroke="#34183f" stroke-width="2" d="M42 105 60 107 77 116 60 133 44 124Z"/><path fill="#e68731" d="M45 109 59 112 71 117 59 129 59 118Z"/><path fill="#fff" d="M47 107 59 110 61 115 49 113Z"/>')}
        <path fill="#fd9c2d" stroke="#150b2c" stroke-width="5" d="M120 87 156 124 120 165 84 124Z"/>
        <path fill="#fff498" d="M120 90 153 124 120 154 88 124Z"/>
        <path fill="#155ab0" stroke="#361449" stroke-width="3" d="M120 97 146 124 120 155 94 124Z"/>
        <path fill="#48ddff" d="M120 101 143 124 120 135 97 124Z"/>
        <path fill="#fff" d="M120 103 125 118 140 124 125 129 120 146 115 129 100 124 115 118Z"/>`)}
    </div>`;
  }
  function chStage() {
    return `<div class="ny-ch-stage" aria-hidden="true">
      <i class="ny-ch-halo"></i>
      <svg class="ny-ch-dial" viewBox="-160 -160 320 320" fill="none" stroke="#fff2b6">
        <circle r="138" stroke-opacity=".55"/><circle r="130" stroke-width="5" stroke-dasharray="1 7.17"/>
        <circle r="120" stroke-opacity=".53"/>
        ${[0,45,90,135,225,270,315].map(a => `<path transform="rotate(${a})" d="M0 -150 3 -139 12 -137 3 -135 0 -124 -3 -135 -12 -137 -3 -139Z" fill="#fffbd3"/>`).join('')}
      </svg>
      <svg class="ny-ch-isle" viewBox="0 0 300 60">
        <path fill="#322880" stroke="#150d38" stroke-width="3" d="M4 21 43 8 158 2 259 9 296 21 275 40 208 49 167 46 117 54 40 42Z"/>
        <path fill="#68bcfc" d="M4 21 43 8 158 2 259 9 296 21 257 29 208 31 136 39 40 32Z"/>
        <path fill="#ceffff" d="M6 21 43 9 158 3 259 10 293 21 238 18 254 22 144 34 42 30 91 27Z"/>
        <path fill="#426ae4" d="M11 24 48 32 38 40ZM72 34 119 38 118 52 87 42ZM143 39 201 34 203 46ZM259 30 291 23 274 39Z"/>
        <ellipse cx="150" cy="20" rx="93" ry="9" fill="#3847ad" opacity=".55"/>
      </svg>
      ${chArt()}
      <div class="ny-ch-burst ny-ch-spent">${Array.from({ length: 10 }, (_, i) =>
        `<svg viewBox="0 0 30 34"><path fill="#b0ffff" stroke="#274295" stroke-width="1.5" d="M11 1 21 12 18 25 7 17Z"/>
          <path fill="#5188ff" d="M11 3 20 12 18 23Z"/><path fill="white" d="M11 3 12 13 8 16Z"/>
          <circle cx="4" cy="29" r="2.5" fill="white"/><circle cx="27" cy="14" r="1.4" fill="#daffff"/></svg>`).join('')}</div>
    </div>`;
  }
  function chRow(x) {
    return `<div class="ny-ch-row"><b class="ny-ch-pct">${rdStar}${Math.round(x.at * 100)}%</b>${badgeRow(x.got, 'ny-ch-loot')}</div>`;
  }

  // Все части живут один такт. Повторяем раскрытие на одном постаменте, строки остаются по очереди.
  function chPlay(scene, count, delay = 0) {
    const { root, play, sound } = scene;
    const stage = root.querySelector('.ny-ch-stage');
    const duration = count > 1 ? 1080 : 1520;
    // Все координаты — до движения. Из вспышки вылетают только значки, подписи читаются на тёмном фоне.
    const origin = stage.getBoundingClientRect();
    const bounds = new Map(Array.from(root.querySelectorAll('.ny-ch-loot > i'), el => [el, el.getBoundingClientRect()]));
    const sideways = !!root.querySelector('.ny-fl-prize');
    const part = (selector, frames) => play(stage.querySelector(selector), frames, duration, delay, count);
    part('.ny-ch-art', [
      [0, 'translateY(-22%) scale(.6)', 0], [.12, 'translateY(4%) scale(1.05,.9)', 1],
      [.19, 'scale(1)'], [.25, 'rotate(-3deg)'], [.29, 'rotate(2deg)'], [.33, 'rotate(-2deg)'],
      [.37, 'translateY(3%) scale(1.04,.94)'], [.46, 'translateY(-4%) scale(.98,1.06)'], [.61, 'none'], [1, 'none', 1]
    ]);
    part('.ny-ch-split', [[0, null, 0], [.22, null, 0], [.24, null, 1], [.3, null, .6], [.35, null, 1], [.4, null, 0], [1, null, 0]]);
    part('.ny-ch-break', [[0, null, 0], [.28, null, 0], [.3, null, 1], [.36, null, 1], [.39, null, 0], [1, null, 0]]);
    part('.ny-ch-lid', [[0, 'none', 1], [.36, 'none', 1], [.44, 'translateY(-8%) scale(.88,.08)', 1], [.45, null, 0], [1, null, 0]]);
    part('.ny-ch-back', [[0, 'scaleY(0)', 0], [.41, 'scaleY(.1)', 0], [.44, 'scaleY(.32)', 1], [.53, 'scaleY(1.13)'], [.64, 'none'], [1, 'none', 1]]);
    part('.ny-ch-shine', [[0,'scale(.1)',0], [.36,'scale(.2)',0], [.5,'scale(1.4)',1], [.76,'none',.7], [1,'none',.7]]);
    part('.ny-ch-fire', [[0,'scale(.1)',0], [.42,'scale(.1)',0], [.55,'scale(1.16)',1], [.69,'none',1], [1,'none',1]]);
    stage.querySelectorAll('.ny-ch-burst svg').forEach((piece, i) => {
      const dx = (i % 2 ? -1 : 1) * (180 + i * 54), dy = 370 - i * 22 + i % 3 * 39;
      const fly = (x, y, a) => `translate(${dx*x}%,${y}%) rotate(${a * (i%2 ? 1 : -1)}deg) scale(${.55 + i%4*.16})`;
      play(piece, [[0, null, 0], [.41,fly(0,0,0),0], [.48,fly(.19,-dy*.6,32),1],
        [.58,fly(.44,-dy*.96,80)], [.66,fly(.62,-dy,115),1], [.76,fly(.81,-dy*.71,162)],
        [.92,fly(1,78,217),0], [1,null,0]], duration, delay, count);
    });
    root.querySelectorAll('.ny-ch-row').forEach((row,i) => {
      const start = delay + i * duration;
      play(row, [[0, 'translateY(10px)', 0], [1, 'none', 1]], duration * .26, start + duration * .36);
      row.querySelectorAll('.ny-ch-loot > i').forEach((el,k) => {
        const dest = bounds.get(el);
        const x = origin.x + origin.width/2 - dest.x - dest.width/2, y = origin.y + origin.height*.44 - dest.y - dest.height/2;
        const arc = origin.width * (k ? .18 : -.16);
        // В финале путь идёт вправо под заголовком награды.
        const peak = sideways ? `translate(${x+arc}px,${y-8}px) scale(1.15)` : `translate(${x*.82+arc}px,${y-origin.height*.14}px) scale(1.4)`;
        const fall = sideways ? `translate(${x*.58}px,3px) scale(1.06)` : `translate(${x*.55+arc}px,${y*.78}px) scale(1.2)`;
        play(el, [[0, `translate(${x}px,${y}px) scale(.3)`, 0], [.26, peak, 1], [.5, fall, 1],
          [.84, 'translateY(4px) scale(.96)', 1], [1, 'none', 1]], duration * .44, start + duration * (.5 + k*.05));
      });
      row.querySelectorAll('.ny-ch-loot b, .ny-ch-loot small').forEach(label =>
        play(label, [[0,null,0], [1,null,1]], duration * .18, start + duration * .76));
      sound('nyChSnap', start + duration * .22);
      sound('nyChOpen', start + duration * .42, i);
    });
  }

  // Сцена живёт поверх текущего окна. Отмена затрагивает только её WAAPI и отложенные звуки.
  const chQueue = [];
  let chActive = false;
  function chNext() {
    if (chActive || !chQueue.length) return;
    chActive = true;
    // Загрузка и бой не должны съедать первый такт. Ждём снятия их слоя.
    if (document.hidden || $('#splash, #battle')) {
      const ready = () => {
        if (document.hidden || $('#splash, #battle')) return;
        watch.disconnect();
        document.removeEventListener('visibilitychange', ready);
        chActive = false;
        chNext();
      };
      const watch = new MutationObserver(ready);
      watch.observe(document.body, { childList: true });
      document.addEventListener('visibilitychange', ready);
      return;
    }
    const show = chQueue.shift();
    show(() => { chActive = false; chNext(); });
  }
  function chScene(title, html, run, close, auto = false) {
    const root = document.createElement('div');
    root.className = 'ny-ch-scene';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', title);
    root.innerHTML = `${chSky()}<div class="ny-ch-page">${html}</div>`;
    const previous = document.activeElement;
    document.body.append(root);
    const button = root.querySelector('.ny-ch-action');
    const list = root.querySelector('.ny-ch-list');
    const label = button.firstElementChild.textContent;
    button.focus({ preventScroll: true });
    const jobs = [], timers = [];
    let done = false, advance;
    function settle() {
      if (done) return;
      done = true;
      timers.forEach(clearTimeout);
      jobs.forEach(a => a.cancel());
      root.querySelectorAll('.ny-ch-spent').forEach(el => el.remove());
      if (list) button.firstElementChild.textContent = label;
      if (auto && !rdQuiet()) advance = setTimeout(dismiss, 1050);
    }
    function dismiss() {
      settle();
      clearTimeout(advance);
      document.removeEventListener('keydown', key, true);
      root.remove();
      if (previous?.isConnected) previous.focus({ preventScroll: true });
      close();
    }
    function key(e) {
      if (e.key === 'Tab') { e.preventDefault(); button.focus(); }
      if (e.key === 'Escape') { e.stopPropagation(); dismiss(); }
    }
    document.addEventListener('keydown', key, true);
    root.onclick = e => {
      e.stopPropagation();
      if (button.contains(e.target) && !list) dismiss();
      else if (!done) settle();
      else if (list) dismiss();
    };
    if (rdQuiet() || !root.animate) { settle(); return; }
    function play(el, frames, duration, delay = 0, iterations = 1) {
      const keys = frames.map(([offset, transform, opacity]) => {
        const key = { offset };
        if (transform != null) key.transform = transform;
        if (opacity != null) key.opacity = opacity;
        return key;
      });
      jobs.push(el.animate(keys, { duration, delay, iterations, fill: 'backwards' }));
    }
    function sound(name, at, arg) {
      timers.push(setTimeout(() => sfx?.(name, arg), at));
    }
    if (list) button.firstElementChild.textContent = $t('Пропустить');
    run({ root, play, sound });
    Promise.all(jobs.map(a => a.finished)).then(settle, settle);
  }
  function chShow(items, close, auto = false) {
    const title = items.length === 1 ? $t('Ледяной сундук') : $t('Ледяные сундуки');
    chScene(title, `<div class="ny-ch-list${items.length > 3 ? ' ny-ch-four' : ''}">
        <div class="ny-ch-head"><div class="ny-ch-kicker">${$t('12 огней')} · ${$t('Рейд')}</div>
          <h2 class="ny-ch-title">${title}</h2></div>
        ${chStage()}
        <div class="ny-ch-prizes">${items.map(chRow).join('')}</div>
        <button type="button" class="btn primary ux-slash ny-ch-action"><span>${auto ? $t('Продолжить') : $t('Закрыть')}</span></button>
      </div>`, scene => chPlay(scene, items.length), close, auto);
  }
  function chNews(items) {
    for (const wk of new Set(items.map(x => x.wk))) {
      const week = items.filter(x => x.wk === wk).sort((a,b) => a.at - b.at);
      const last = week[week.length - 1];
      const victory = last.at === 1 && last.fell && flOffer(last);
      if (victory) week.pop();
      if (week.length) chQueue.push(close => chShow(week, close, !!victory));
      if (victory) chQueue.push(victory);
    }
    setTimeout(chNext, 700);
  }

  // Общая победа. В ответе вкладки attacks — дневной лимит, счётчик всех атак есть только в новости.
  const flPending = new Set(), flSeen = new Map();
  const flKey = wk => `uwuNyFell:${S.me.id}:${R().weeks[wk] ?? wk}`;
  function flState(key) {
    try { return JSON.parse(localStorage.getItem(key)) || flSeen.get(key) || {}; }
    catch { return flSeen.get(key) || {}; }
  }
  function flRemember(key, state) {
    flSeen.set(key, state);
    try { localStorage.setItem(key, JSON.stringify(state)); } catch {}
  }
  function flView(v, replay = false) {
    if (!v?.done || !R() || v.wk !== N()?.wk) return;
    const prize = v.chests.find(x => x.at === 1);
    const show = flOffer({ wk: v.wk, got: prize?.reward, preview: !prize?.got,
      fell: { boss: v.boss.id, hp: v.pts, killer: v.killer, mine: v.mine } }, replay);
    if (show) chQueue.push(show);
    chNext();
  }
  function flOffer(x, replay = false) {
    const key = flKey(x.wk), state = flState(key);
    if (x.fell.n != null) flRemember(key, { ...state, n: x.fell.n });
    if (flPending.has(key) || (state.shown && !replay)) return false;
    flPending.add(key);
    return close => {
      flPending.delete(key);
      const saved = flState(key);
      if (!replay && saved.shown) { close(); return; }
      flShow(x, x.fell.n ?? saved.n, close);
      flRemember(key, { ...saved, shown: true });
    };
    return true;
  }

  // Ледяные перья, золотая филигрань и языки салюта — за картой. Саму карту делает игра.
  const flWing = `<svg viewBox="0 0 134 174" fill="none" stroke-linejoin="round" aria-hidden="true">
    <path fill="#6277e0" stroke="#171039" stroke-width="5" d="M130 65 55 36 6 5 24 61 49 76 10 65 35 108 64 116 27 120 69 151 126 158Z"/>
    <path fill="#bdffff" d="M12 13 48 58 110 99 70 48 49 38ZM17 71 58 101 108 120 57 82ZM36 122 66 138 108 139 67 119Z"/>
    <path fill="#4bd5ff" d="M13 16 32 58 108 99 43 55ZM17 72 40 103 109 121 55 97ZM34 122 71 147 117 143 65 135Z"/>
    <path fill="#fff" d="M7 6 59 38 84 46 41 43 76 72 42 53ZM15 69 53 81 83 105 49 91ZM29 120 75 116 70 122 92 134Z"/>
    <path fill="#e69335" stroke="#301240" stroke-width="3" d="M126 95 74 66 88 88 37 78 84 114 68 119 123 150Z"/>
    <path fill="#fff6ac" d="M80 72 121 100 117 113ZM46 82 94 92 110 117ZM73 119 95 114 118 141Z"/>
    <path fill="#fffde1" d="M17 40 20 55 32 57 20 60 17 73 14 60 2 57 14 55ZM47 102 49 110 57 112 49 114 47 123 45 114 36 112 45 110Z"/>
    <path fill="#fff3ae" stroke="#442546" stroke-width="2" d="M65 10 69 19 78 22 69 25 65 36 61 25 52 22 61 19Z"/>
  </svg>`;
  const flHalo = `<svg class="ny-fl-halo" viewBox="-120 -120 240 240" fill="none" aria-hidden="true">
    <circle r="104" stroke="#fff4aa"/><circle r="98" stroke="#ffeea3" stroke-width="5" stroke-dasharray="1 5.16"/>
    <circle r="88" stroke="#fffbc8" stroke-width="2"/>
    <path d="M0 -119 4 -106 16 -104 4 -102 0 -88 -4 -102 -16 -104 -4 -106Z" fill="#fffae3"/>
  </svg>`;
  function flShow(x, n, close) {
    const { boss, hp, mine, killer } = x.fell;
    const next = R().raid.bosses[x.wk + 1], from = R().weeks[x.wk + 1];
    const reward = x.got || R().raid.chests.find(c => c.at === 1)?.reward;
    const card = S.CARDS?.[boss] ? cardHtml(boss, { preview: true, noVerse: true }) : esc(R().raid.bosses[x.wk]?.name || boss);
    const salute = `<svg class="ny-fl-salute ny-ch-spent" viewBox="-60 -60 120 120" aria-hidden="true">
      ${Array.from({ length: 12 }, (_, i) => `<g transform="rotate(${i*30})"><path d="M0 -51 2 -40 0 -17 -2 -39Z" fill="${i%2 ? '#fff6b1' : '#90fff8'}"/><circle cx="4" cy="-54" r="2" fill="white"/></g>`).join('')}
    </svg>`;
    chScene($t('Босс повержен всеми вместе!'), `<div class="ny-fl-main">
      <h2 class="ny-fl-title">${$t('Босс повержен')} <span>${$t('всеми вместе!')}</span></h2>
      <div class="ny-fl-hero">
        ${flHalo}
        <div class="ny-fl-left"><div class="ny-fl-wing">${flWing}</div>${salute}</div>
        <div class="ny-fl-right"><div class="ny-fl-wing">${flWing}</div>${salute}</div>
        <div class="ny-boss-card ny-fl-card">${card}</div>
      </div>
      <div class="ny-fl-stats">
        <div class="ny-fl-total"><span>${$t('Харизмы снято')}</span><b>${fmt(hp)}</b></div>
        ${n != null ? `<div><span>${$t('Всего атак')}</span><b>${fmt(n)}</b></div>` : ''}
        <div class="ny-fl-who"><span>${$t('Босса добила')}</span><b>${esc(killer || '—')}</b></div>
        <div class="ny-fl-mine"><span>${$t('Твой вклад')}</span><b>${fmt(mine || 0)}</b></div>
      </div>
      <div class="ny-fl-prize">${chStage()}
        <div class="ny-ch-row"><strong>${x.preview ? $t('Награда участниц · 100%') : $t('Сундук рейда {0}%', 100)}</strong>${badgeRow(reward, 'ny-ch-loot')}</div>
      </div>
      <div class="ny-fl-next">${next && from ? `
        <span class="ny-nb-a">${S.CARDS?.[next.id] ? avatarHtml(next.id) : ''}</span>
        <div>${$t('Следующий босс')}<b>${$t('{0} · с {1}', esc(S.CARDS?.[next.id]?.name || next.name), dateOf(from))}</b></div>`
        : `${rdCrown}<b>${$t('Все боссы повержены')}</b>`}</div>
      <button class="btn primary ux-slash ny-ch-action" type="button"><span>${$t('Закрыть')}</span></button>
    </div>`, flMotion, close);
  }
  function flMotion(scene) {
    const { root, play, sound } = scene;
    const enter = [[0,'translateY(14px) scale(.96)',0], [.74,'translateY(-2px) scale(1.02)',1], [1,'none',1]];
    play(root.querySelector('.ny-fl-title'), enter, 440);
    play(root.querySelector('.ny-fl-card'), [[0,'translateY(38px) scale(.74) rotate(-9deg)',0],
      [.64,'translateY(-5px) scale(1.04) rotate(2deg)',1], [1,'none',1]], 640);
    play(root.querySelector('.ny-fl-halo'), [[0,'scale(.5)',0], [1,'none',.94]], 640);
    root.querySelectorAll('.ny-fl-wing').forEach(el =>
      play(el, [[0,'rotate(-45deg) scale(.45)',0], [.67,'rotate(6deg) scale(1.07)',1], [1,'none',1]], 640, 140));
    root.querySelectorAll('.ny-fl-salute').forEach((el,i) =>
      play(el, [[0,'scale(.1)',0], [.28,'scale(.58)',1], [.62,'scale(.95)',.9], [1,'scale(1.15)',0]], 780, 420 + i*260));
    play(root.querySelector('.ny-fl-stats'), enter, 440, 340);
    play(root.querySelector('.ny-fl-next'), enter, 440, 780);
    sound('nyFlChime', 160);
    chPlay(scene, 1, 640);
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
    const progress = $t('снято {0} из {1}', `<strong>${fmt(v.pts)}</strong>`, fmt(v.goal));
    const header = v.done
      ? `<button type="button" class="ny-card-h ny-fl-replay" data-a="nyFlReplay">
          <b>${$t('Босс повержен всеми вместе!')}${svg('<path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>')}</b>
          <small>${progress}</small></button>`
      : `<div class="ny-card-h"><b>${$t('Харизма босса — одна на всех')}</b><small>${progress}</small></div>`;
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
          ${header}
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
        ${v.killer ? `<div class="ny-me-row"><span>${$t('Босса добила')}</span><b class="ny-raid-killer">${esc(v.killer)}</b></div>` : `<div class="ny-me-row"><span>${$t('Удары босса')}</span><b class="ny-raid-blows">${$t('под силу твоей команды')}</b></div>`}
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
  // Один рисунок 360 × 324. В небе и на каждой полосе снега все точки одного
  // размера лежат в общем контуре. У звёзд и хлопьев нет своих узлов или часов.
  function trDots(count, width, height, radius, seed) {
    const roll = n => ((seed = seed * 16807 % 2147483647) % n);
    let d = '';
    for (let i = 0; i < count; i++) {
      d += `M${roll(width)} ${roll(height)}a${radius} ${radius} 0 1 0 ${2 * radius} 0a${radius} ${radius} 0 1 0 -${2 * radius} 0`;
    }
    return d;
  }
  function trGleams(points) {
    return points.map(([x,y,r]) => `M${x} ${y-r}q0 ${r} ${r*.78} ${r}q-${r*.78} 0 -${r*.78} ${r}q0 -${r} -${r*.78} -${r}q${r*.78} 0 ${r*.78} -${r}Z`).join('');
  }

  const trSky = `<defs>
    <linearGradient id="nyTrDusk" x2="0" y2="1">
      <stop stop-color="#100d38"/><stop offset=".31" stop-color="#332481"/>
      <stop offset=".56" stop-color="#8769d9"/><stop offset=".72" stop-color="#ffa8cb"/>
    </linearGradient>
    <linearGradient id="nyTrSilk" x1=".25" x2=".45" y2="1">
      <stop stop-color="#5e5bfd" stop-opacity="0"/><stop offset=".55" stop-color="#32caff" stop-opacity=".29"/>
      <stop offset=".9" stop-color="#65ffd6" stop-opacity=".77"/><stop offset="1" stop-color="#cefff7"/>
    </linearGradient>
    <linearGradient id="nyTrVeil" x1=".5" y1="0" x2=".45" y2="1">
      <stop stop-color="#8d47f6" stop-opacity="0"/><stop offset=".75" stop-color="#c484ff" stop-opacity=".42"/><stop offset="1" stop-color="#ffc6fc"/>
    </linearGradient>
    <radialGradient id="nyTrMoon"><stop stop-color="#fff6b2" stop-opacity=".49"/><stop offset=".52" stop-color="#ffbdc6" stop-opacity=".18"/><stop offset="1" stop-color="#e479e2" stop-opacity="0"/></radialGradient>
    <pattern id="nyTrPrint" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(25)">
      <circle cx="2" cy="2" r=".92" fill="#402461" opacity=".48"/>
    </pattern>
    <pattern id="nyTrLines" width="18" height="32" patternUnits="userSpaceOnUse" patternTransform="skewX(-14)">
      <path fill="#331472" opacity=".1" d="M0 0h3v32H0zM7 0h1v32H7zM12 0h5v32H12z"/>
    </pattern>
    <path id="nyTrPolar" d="M-2 14Q61 75 135 46C222 7 253 116 362 -22V64C287 158 197 43 104 110Q48 144-2 96Z"/>
    <path id="nyTrWood" d="M0 0 -5 16 -2 15 -10 28 -6 26 -14 40 -8 38 -18 52 -9 49 -21 65H19L10 50 17 52 8 37 13 40 5 26 9 28 3 15 5 16Z"/>
    <g id="nyTrHouse">
      <path d="M-14 0V-19L-3-30 15-16V0Z" fill="#2d205d"/>
      <path d="M-14-19L-3-30 6-16V0H-14Z" fill="#704380"/>
      <path d="M7-22V-32H11V-22" fill="#352051"/>
      <path d="M-19-16-5-33 11-30 22-15 5-17-5-27-14-15Z" fill="#bbb9ff" stroke="#352148" stroke-width="2"/>
      <path d="M-19-17-6-34 11-31 16-24 11-27-4-30-11-20Z" fill="#ffebff"/>
      <path d="M-6-19h4v5h-4zM-12-10h5v6h-5zM-3-10H2v6h-5zM9-10h3v6H9z" fill="#ffbb59"/>
      <path d="M-11-9h3v3h-3zM-2-9h3v3h-3z" fill="#fff5b9"/>
    </g>
  </defs>
  <path fill="url(#nyTrDusk)" d="M0 0H360V324H0Z"/>
  <use href="#nyTrPolar" fill="url(#nyTrSilk)"/><use href="#nyTrPolar" fill="url(#nyTrLines)"/>
  <path fill="url(#nyTrSilk)" d="M0 5C64 122 118 11 236 0C145 23 60 159 0 71Z" opacity=".55"/>
  <path fill="url(#nyTrVeil)" d="M3 138C100 142 164-18 276 43Q309 69 360 13V96C288 158 167 33 102 121Q59 162 3 138Z"/>
  <path d="M0 98Q56 145 107 109M231 78Q306 107 360 61M284 110Q329 125 360 99" stroke="#dbfffc" fill="none" opacity=".6"/>
  <path fill="#dbf8ff" d="${trDots(112,360,158,.65,358)}"/>
  <path fill="#fff" d="${trDots(28,360,132,1,41)}${trGleams([[14,52,3],[75,15,2],[109,77,5],[135,41,3],[159,8,3],[248,61,2],[315,27,4],[345,70,3],[288,118,4],[47,113,3]])}"/>
  <g transform="translate(53 53)">
    <circle r="60" fill="url(#nyTrMoon)"/>
    <circle r="31" stroke="#ffdaaa" opacity=".52" fill="none" stroke-dasharray="1 4"/>
    <path fill="#ffc66e" d="M4-24A25 25 0 1 0 24 6A21 21 0 0 1 4-24Z"/>
    <path fill="#fff6c4" d="M1-24A23.7 23.7 0 1 0 23 7C5 15-12-7 1-24Z"/>
    <path fill="white" d="M0-24Q-29-19-20 8Q-23-11 0-24ZM-11 14Q5 27 22 8Q5 20-11 14"/>
    <path fill="url(#nyTrPrint)" opacity=".42" d="M-20 4Q-9 25 15 16Q-7 35-20 4Z"/>
    <path fill="#fff6ae" d="${trGleams([[12,-8,10],[-17,16,5],[25,-15,3]])}"/>
    <path d="M0 25V46M-10 24V34" stroke="#ffdd91"/>
    <path fill="#fff9ce" d="M0 39 3.7 47 0 54-3.7 47ZM-10 31-8 35-10 39-12 35Z"/>
    <path fill="#ffb55a" d="M0 39V54L4 47Z"/>
  </g>
  <path fill="#fff7e0" d="M256 49 324 10 264 48 254 52ZM291 61 351 26 296 61 286 65Z" opacity=".86"/>
  <path fill="#f5dbff" d="M239 49 277 25 263 36ZM311 46 332 31 320 41ZM0 156Q33 141 77 149L113 139 86 151 35 154ZM261 140 321 128 302 135 360 127V133L318 137Z" opacity=".58"/>
  <path fill="#7866c6" d="M0 140 17 164 50 134 71 161 84 154 141 202H221L261 158 278 151 291 158 326 120 346 148 360 135V238H0Z"/>
  <path fill="#ffc9ec" d="M13 169 50 134 68 157 51 145 43 160 42 151ZM61 176 84 154 109 176 85 163 79 174 80 164ZM263 166 278 151 291 158 326 120 346 148 327 132 312 156 315 144 295 164 279 156Z"/>
  <path fill="#544699" d="M0 135 29 163 34 158 66 194 78 186 135 215 268 207 303 180 314 185 360 140V243H0Z"/>
  <path fill="#b8bcff" d="M0 135 29 163 34 158 66 194 34 169 32 178 10 155 11 163 0 156ZM301 194 360 140V165L349 159 321 195 323 181Z"/>
  <path fill="#423881" d="M0 162 44 212 99 193 207 215 316 203 360 166V250H0Z"/>
  <path fill="url(#nyTrPrint)" d="M0 137 68 212 137 235H0ZM360 152 292 218 360 222Z"/>
  <path fill="#aba4ee" d="M0 225Q51 191 121 206H204Q298 188 360 217V266H0Z"/>
  <g fill="#32296d">${[6,20,34,52,63,71,88,98,110,252,269,288,299,312,330,339,354].map((x,i) =>
    `<use href="#nyTrWood" transform="translate(${x} 214) scale(${.27 + (i * 17 % 8) * .05}) translate(0 -65)"/>`).join('')}</g>
  <use href="#nyTrHouse" transform="translate(58 221) scale(.64)"/><use href="#nyTrHouse" transform="translate(32 230) scale(1.05)"/>
  <use href="#nyTrHouse" transform="translate(301 218) scale(.73)"/><use href="#nyTrHouse" transform="translate(327 228) scale(.94)"/>
  <path d="M0 230Q20 230 81 211L182 236 305 212Q344 231 360 221V300H0Z" fill="#c8d6ff"/>
  <path d="M0 234Q45 225 87 210L30 235 54 233 6 247ZM360 224Q337 232 291 213L320 235 313 236 360 245Z" fill="#8183d7"/>
  <g fill="#20174e">${[[0,236,1.14],[12,247,.82],[67,236,.5],[287,236,.47],[345,239,.59],[360,241,1.32]].map(([x,y,s]) =>
    `<use href="#nyTrWood" transform="translate(${x} ${y}) scale(${s}) translate(0 -65)"/>`).join('')}</g>`;

  // Лапы нарисованы по отдельности снизу вверх. Тёмные просветы, плоскости
  // хвои, снег, рефлекс вдоль нижней кромки и белые грани на свету.
  function trBough(edge, needles, light, ice, snow, glint) {
    return `<path d="${edge}" fill="#253065" stroke="#160b2a" stroke-width="3.6"/>
      <path d="${needles}" fill="#097585"/>
      <path d="${light}" fill="#2bd4b0"/>
      <path d="${ice}" fill="#ab9cff"/>
      <path d="${snow}" fill="#ccf5ff"/>
      <path d="${glint}" fill="#fff"/>`;
  }
  const trPine = `<path d="M164 238 196 240Q193 268 201 284L156 285Q167 268 164 238Z" fill="#632453" stroke="#160b2a" stroke-width="4"/>
    <path d="M165 279 169 261 188 264 175 282 175 271ZM184 281 191 267 194 281Z" fill="#db6772"/>
    <path d="M169 277 171 265 175 265Z" fill="#ffba82"/>`
    + trBough(
      'M172 160C144 177 137 188 111 200L120 200Q95 221 77 219L86 226Q71 242 49 239Q61 258 88 257L77 264Q107 275 132 258L128 266Q148 265 161 257L178 272Q195 268 211 254L209 262Q233 267 247 259Q269 270 293 259L281 255Q305 250 312 231Q294 236 273 221L283 221Q244 204 228 181Z',
      'M180 179 114 208 124 207 88 225 99 225 57 242Q72 253 104 248L91 259Q120 258 146 237L140 250 161 243 182 263 188 248 197 251 220 234 219 248Q248 256 270 250L260 242Q286 250 304 236L268 221 273 221 216 193Z',
      'M137 207 93 228 104 225 66 245Q91 246 116 230L107 242 151 220 144 230 166 222 179 249 182 232 192 240 217 221 225 239 225 227 263 245 253 233 291 241 256 220 232 211 230 217 202 202Z',
      'M56 241Q71 251 98 247L89 253 107 251Q73 261 56 241ZM81 263Q109 266 129 251L124 259 140 252Q109 272 81 263ZM141 258 160 250 178 265 194 258 178 270 159 255ZM219 257 237 256 229 252 251 256 280 261 264 264 246 258 240 261ZM265 246 279 246 308 236 285 250 270 250Z',
      'M53 239Q79 237 87 223L102 221 124 208 138 209Q134 223 112 227L116 224Q98 240 83 239L89 235Q70 250 53 239ZM124 246 149 224 158 227 174 247 160 242 161 248 150 240Q138 250 124 246ZM205 229 220 222 243 238 234 237 238 242 225 238 219 231ZM243 215 267 219Q298 238 311 231Q302 244 282 239L287 243 263 237 267 234Z',
      'M55 239Q70 241 96 224L90 232 110 225 96 234 80 236Q63 247 55 239ZM132 245 148 226 155 229 150 232ZM256 220 268 221Q291 236 307 232Q296 244 276 233L279 237ZM160 248 177 260 169 252Z')
    + trBough(
      'M173 129Q157 144 133 157L137 159 103 182 108 183Q90 199 68 197Q74 211 99 216L91 220Q117 227 143 214L141 220Q166 219 186 231L204 215 209 221 228 214Q239 224 273 218L263 212Q284 212 294 194Q269 197 250 177L260 180Q210 138 201 130Z',
      'M167 149 119 176 123 177 80 201 105 208 129 203 110 216Q144 210 156 200L151 210 178 218 178 213 187 223 204 206 210 214 229 205 254 215 248 204 274 205 288 197 245 179 245 182 204 151Z',
      'M138 166 93 195 104 191 84 203Q111 202 128 191L121 204 153 184 148 195 165 189 180 211 185 202 189 209 204 189 207 200 221 193 240 207 235 197 263 202 245 184 227 177 219 184 199 168Z',
      'M74 200 114 207 101 213Q82 211 74 200ZM99 219 128 215 145 207 138 214Q116 223 99 219ZM150 216 167 210 186 226 200 215 187 230 169 219ZM228 208 245 214 268 216 249 218ZM255 204Q271 208 289 197Q277 212 255 204Z',
      'M70 197Q94 195 106 181L115 181 141 165 136 178Q130 187 104 195L107 192Q82 210 70 197ZM121 204Q136 197 153 179L166 184 177 202 161 194 163 198 151 195 144 190Q135 203 121 204ZM189 202 199 183 214 182 205 189ZM218 174 244 178 264 188 258 188Q281 196 292 194Q282 206 255 199L260 202 243 198 229 185 235 195 218 186Z',
      'M75 198Q98 194 108 183L119 180 101 194 92 198ZM140 194 152 179 162 185 149 186ZM247 181 273 194 289 195 279 199 262 196ZM176 212 184 217 182 212Z')
    + trBough(
      'M175 91 120 136 129 133Q115 152 87 153Q98 168 119 166L111 173Q140 181 154 170Q159 177 175 185L199 174 208 177 218 171Q236 182 255 174L248 169Q264 167 274 152Q252 156 236 135L243 136 201 101Z',
      'M176 105 130 132 136 131 94 155 117 161 140 154 126 170 151 164 158 155 162 167 176 178 196 161 204 170 218 162 243 171 235 158 252 163 269 154 229 136 195 107Z',
      'M147 123 127 141 130 136 103 157 137 150 129 162 158 142 158 154 163 152 174 170 181 156 186 162 201 144 209 156 216 150 234 163 230 153 259 159 226 136 189 125Z',
      'M93 155 132 159 119 163 103 162ZM116 172Q140 174 154 160Q141 179 116 172ZM160 168 175 180 194 171 175 183ZM217 164 230 169 249 174 232 174ZM245 162 268 155 261 162 251 165Z',
      'M88 153Q111 150 128 131L143 126Q141 139 118 147L122 145Q106 163 88 153ZM132 155 155 129 173 141 180 155 167 150 156 142 148 146 149 142ZM191 145 205 128 221 137 211 139 205 136ZM218 126 235 133Q252 155 272 152Q262 162 242 155L248 161Q232 158 226 143Z',
      'M93 153 112 146 131 131 125 140 129 139 112 150ZM145 143 156 130 168 139 156 136ZM233 134 252 151 264 154 255 156 242 151ZM160 158 172 168 169 160Z')
    + trBough(
      'M178 61Q168 75 139 94L145 94Q131 114 105 113Q111 126 137 128L130 134Q150 137 167 127L182 142 202 129Q212 138 233 135L226 129Q244 129 254 111Q230 112 211 89L219 90 193 63Z',
      'M179 72 148 94 152 95 113 116 135 121 156 112 144 128 170 118 182 135 199 119 211 129 220 130 214 118 230 123 248 114 219 103 193 84Z',
      'M175 79 132 109 120 118 147 113 144 120 168 102 163 114 173 111 182 129 186 114 193 118 199 105 221 120 215 110 238 118 203 92Z',
      'M112 117 148 120 134 125ZM136 133 166 121 158 129ZM170 124 183 136 199 125 182 140ZM205 125 228 133 213 132ZM223 122 247 115 232 125Z',
      'M107 113Q126 114 144 92L164 81 156 99 146 105 147 101Q131 121 107 113ZM149 115 172 95 183 114 172 107ZM199 88 215 92Q237 113 252 111Q247 120 232 117L212 105 218 112 205 106Z',
      'M111 114Q129 111 145 92L158 86 146 98 142 98Q128 115 111 114ZM164 106 172 96 176 104 171 101ZM217 96 237 110 249 113 234 114Z')
    + trBough(
      'M181 38Q170 58 152 71L159 70Q145 86 130 83Q136 95 155 95L150 100Q167 103 177 95L187 104 195 95Q210 103 222 98L214 93Q226 92 231 81Q218 86 201 66L208 68Q190 51 184 38Z',
      'M183 43 157 69 165 67 136 86 152 91 167 83 161 96 178 88 187 99 191 85 210 95 204 85 219 89 226 84 195 65Z',
      'M182 48 162 68 167 67 145 87 165 81 169 75 166 84 178 74 185 93 190 77 203 88 198 77 219 87 195 65Z',
      'M136 86 158 90 152 93ZM155 99 176 91 168 97ZM178 91 187 101 193 92 188 96ZM198 91 215 96 207 98Z',
      'M181 38Q171 58 153 71L163 69Q149 84 131 83Q142 94 164 79L162 82 179 66 181 76 186 62 197 74 195 68Q213 90 229 82Q215 83 197 63L205 67Q190 53 183 38Z',
      'M182 39Q168 62 153 71L170 62 168 68 179 56ZM138 84 157 77 166 67 161 78 149 84ZM185 49 196 64 191 62ZM202 71 225 83 215 84Z')
    + `<path fill="url(#nyTrPrint)" d="M93 251 128 238 108 252 123 252 98 261ZM178 266 196 240 216 232 211 243 231 244 213 249 202 243ZM163 207 179 217 184 208 212 187 201 206 184 224ZM125 168 159 145 146 164ZM187 96 206 82 199 92Z"/>
      <path fill="#a7ffeb" d="M105 241 121 227 116 237ZM138 239 150 229 147 236ZM185 249 194 231 196 239ZM239 230 258 240 246 240ZM96 204 115 192 109 202ZM141 200 152 190 149 198ZM186 207 197 193 192 205ZM236 197 237 191 248 200ZM137 155 150 143 144 153ZM181 159 191 149 184 162ZM143 113 160 101 152 112ZM189 112 194 101 195 108ZM170 81 177 71 175 78Z"/>`;

  function trParcel(x,y,s,angle,paper,shadow) {
    return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${s})" stroke="#160b2a" stroke-width="2.6">
      <path fill="${paper}" d="M-21-31H21V-5L-9 0-21-5Z"/>
      <path fill="${shadow}" stroke="none" d="M-20-26-9-22 20-26V-20L-9-15V-1L-20-6Z"/>
      <path fill="#ffcd51" stroke-width="1.4" d="M1-27 9-28V-4L1-2ZM-18-27-14-26V-3L-18-5Z"/>
      <path fill="${paper}" d="M-24-33 9-37 24-33V-24L-9-19-24-24Z"/>
      <path fill="${shadow}" stroke="none" d="M-23-32-9-28V-20L-23-25Z"/>
      <path fill="#ffdf71" stroke-width="1.5" d="M-24-33 9-38 24-33-9-28ZM0-29 9-31V-22L0-21Z"/>
      <path fill="#ff964a" d="M0-33Q-27-34-17-45Q-11-50 0-37Q10-53 17-46Q25-34 0-33Z"/>
      <path stroke="#ffe77d" fill="none" stroke-width="4" d="M-16-41Q-13-49 0-35Q12-51 16-42"/>
      <path fill="#ffda65" d="M-4-39H4V-32H-4Z"/>
      <path fill="white" stroke="none" d="M-8-27 0-28-8-24ZM11-30 22-32 18-29ZM-7-16-2-17-7-6ZM13-15 15-11 19-10 15-8 13-5 12-8 9-9 12-11Z"/>
    </g>`;
  }
  // Снежный кот со звёздочкой на шарфе.
  const trCat = `<g transform="translate(40 268)" stroke="#190f35" stroke-width="2.5">
    <path fill="#d5dbff" d="M-16 8Q-34-14-35 2Q-36 14-16 21Z"/>
    <path fill="white" d="M-14-4C-32 18-24 32 0 31S30 17 14-4Z"/>
    <path fill="#ada7f7" stroke="none" d="M-16-1 15 2Q23 9 19 21L12 25 15 21 2 25Q-20 25-17 7L-21 16Q-22 27-7 29L9 29Q34 25 14-4Z"/>
    <path fill="#f3579d" d="M-15-6Q-19 8-32 10L-27 15-29 21Q-10 15-10 0Z"/>
    <path fill="#dd307a" d="M-19-8Q-24-2-18 1Q-2 9 18 2Q23-2 18-7Z"/>
    <path fill="#fff" d="M-18-21-17-37-5-29Q3-31 9-28L20-35 19-18C28 5-26 3-18-21Z"/>
    <path fill="#b8bbff" stroke="none" d="M-17-21Q-15-3 11-8L19-16Q19-1 0-3Q-21-4-17-21Z"/>
    <path fill="#ff8bb7" stroke="none" d="M-15-32-9-28-15-25ZM17-30 17-24 13-27ZM-13-14h6v3h-6zM12-14h6v3h-6z"/>
    <path d="M-1-13Q1-10 3-14Q5-10 7-13M-7-18V-16M13-18V-16" fill="none" stroke-linecap="round"/>
    <path fill="#ffce46" stroke-width="1.6" d="M6-4 8 0 13 1 9 4 10 9 6 6 2 9 3 4-1 1 4 0Z"/>
    <path fill="#fff" stroke="none" d="M-21 0-17 1-21 8ZM-14 8-6 12-13 14ZM-33 1-30-2-27 0Z"/>
  </g>`;
  const trBanks = `<path fill="#b4c4ff" d="M0 237Q62 226 116 249H230Q308 227 360 239V324H0Z"/>
    <path fill="#f7fbff" d="M0 238Q58 226 123 249L16 244 35 242ZM360 238Q303 228 259 249L354 244 331 242Z"/>
    <path fill="#ebefff" d="M0 275Q168 236 360 272V324H0Z"/>
    <path fill="#8381df" d="M0 289Q164 246 360 288L288 310 64 307Z"/>
    <path fill="#5751a8" d="M28 292Q148 263 332 290L275 296 270 293 207 297 97 290 105 296Z"/>`;
  function trGround(n) {
    return `${trParcel(322,285,.98,6,'#ff629e','#ac2268')}
      ${trParcel(289,294,.76,-9,'#52ebff','#4062d2')}
      ${n >= 300 ? trParcel(80,289,.84,7,'#ffae41','#ee4864') + trParcel(336,294,.74,7,'#ac8cff','#6641c7') : ''}
      ${trCat}
      <path fill="#9aa9f4" d="M0 284Q36 307 101 290Q193 276 254 291T360 282V324H0Z"/>
      <path fill="#fff" d="M0 283Q21 294 57 294L49 297 117 287 100 301 75 300 84 303 16 301ZM360 281 360 303 306 308 314 303Q270 304 246 293L276 296 267 293Q310 303 360 281Z"/>
      <path fill="#665bc1" d="M0 295Q24 307 70 307L57 310 177 306 276 310 267 306Q312 316 360 293V324H0Z"/>
      <path fill="#392863" d="M0 306 72 316 122 314 209 316 332 311 360 302V324H0Z"/>
      <path fill="white" d="${trGleams([[78,280,6],[265,273,4],[284,307,4],[13,301,7],[347,307,7],[111,268,4]])}"/>`;
  }

  function trStars(points) {
    return `<div class="ny-tr-stars"><svg viewBox="0 0 360 144">
      <path fill="#fff5d5" d="${trGleams(points)}"/>
      <path fill="none" stroke="#c9faff" stroke-width="3" opacity=".21" d="${trGleams(points.filter(p => p[2] > 6))}"/>
    </svg></div>`;
  }
  // Повтор по вектору (-36, 162). Соседние копии выходят за боковые
  // границы кадра, поэтому при движении по диагонали нет пустых углов.
  function trSnow(near) {
    const id = near ? 'nyTrFlakes' : 'nyTrDust';
    return `<div class="ny-tr-snow ${near ? 'ny-tr-near' : 'ny-tr-far'}">
      <svg viewBox="0 0 396 486" fill="white">
        <defs><g id="${id}" transform="translate(-36 0)">
          <path opacity=".86" d="${trDots(near ? 11 : 36,468,162,near ? 2.1 : 1.1,near ? 640 : 375)}"/>
          <path opacity=".58" d="${trDots(near ? 15 : 38,468,162,near ? 1.4 : .75,near ? 202 : 423)}"/>
        </g></defs>
        <use href="#${id}" x="36"/><use href="#${id}" y="162"/><use href="#${id}" x="-36" y="324"/>
      </svg></div>`;
  }
  const trBackdrop = `<svg class="ny-tr-scene" viewBox="0 0 360 324">${trSky}${trBanks}</svg>
    ${trStars([[22,24,6],[94,41,8],[130,94,5],[158,23,3],[254,51,10],[276,99,6],[324,82,8],[347,16,4],[14,123,5]])}
    ${trStars([[18,84,8],[82,99,6],[116,19,5],[144,65,5],[212,18,5],[237,115,4],[287,64,7],[303,17,5],[348,109,6]])}
    ${trSnow(false)}`;
  const trFront = trSnow(true);

  // [порог, x, y, стекло, диаметр] в координатах сцены.
  const trSeats = [
    [1,178,121,0,21], [2,131,195,1,20], [3,236,197,2,22], [4,198,82,3,16],
    [5,104,241,0,19], [6,196,241,1,20], [7,146,148,2,18], [8,217,150,0,19],
    [9,168,80,2,15], [10,268,236,3,18], [11,156,238,4,21], [12,182,198,0,19],
    [13,208,115,1,15], [14,113,156,4,14], [15,249,157,1,14], [16,184,156,3,17],
    [25,146,111,3,14], [40,102,202,2,15], [60,261,201,0,15], [90,230,244,4,16],
    [125,156,191,3,15], [175,212,192,4,16], [220,131,236,3,14], [280,74,244,1,13],
    [350,285,241,2,13], [425,124,118,4,12], [500,228,117,2,13]
  ];
  const trGlass = [
    ['#ff679f','#cc1355','#ffb4e2'], ['#55dfef','#2663de','#bbffff'],
    ['#ffda47','#f5631a','#fff8a6'], ['#c992ff','#7532de','#ffd8ff'], ['#ff906b','#db2446','#ffecad']
  ];
  function trBall(i) {
    const type = trSeats[i][3], [lit,shade,rim] = trGlass[type];
    const cut = type === 1 || type === 3;
    return `<svg viewBox="-12 -12 24 24" aria-hidden="true" stroke-linejoin="round">
      <path d="M-3-6V-11H3V-6Z" fill="#ffda79" stroke="#160b2a" stroke-width="1.8"/>
      <path d="${cut ? 'M0-8 6-6 10 1 6 8 0 11-7 7-10 0-6-6Z' : 'M0-8a9.5 9.5 0 1 1-.01 0Z'}" fill="${shade}" stroke="#160b2a" stroke-width="2.5"/>
      <path fill="${lit}" d="${cut ? 'M0-7 5-5 8 0 0 8-9 0-6-5Z' : 'M-8 4A8.5 8.5 0 0 1 7-3Q6 5-8 4Z'}"/>
      <path fill="${rim}" d="${cut ? 'M-6-5 0-7-4 0-8 0ZM0 8 4 0H8Z' : 'M-8 5Q0 9 7 3Q4 10-3 9ZM-7-1Q-5-8 3-6Z'}"/>
      <path fill="white" d="M-7 0Q-6-5-1-5L-2-2-5 1ZM2-4H4V-2H2Z${type === 0 ? 'M4 0 5 3 8 4 5 5 4 8 3 5 0 4 3 3Z' : ''}"/>
    </svg>`;
  }

  // «Полярная»: витые жилы и латунные обоймы. Звёздочки гирлянды
  // и навершие — оттиски одной огранки в масштабе ветвей.
  const trPolar = `<defs>
    <radialGradient id="nyTrLumen">
      <stop stop-color="#fffbe0"/><stop offset=".36" stop-color="#ffde6e" stop-opacity=".68"/>
      <stop offset="1" stop-color="#ff8b2a" stop-opacity="0"/>
    </radialGradient>
    <g id="nyTrJewel">
      <path d="${STAR}" fill="#ffb532" stroke="#210d35" stroke-width="4"/>
      <path d="M20 11 20 32 7 19 14 22ZM0 32H20L7 46 9 37ZM20 32 33 19 32 27 40 32ZM20 32 26 43 20 58Z" fill="#fff7a9"/>
      <path d="M20 11 26 22 20 32ZM7 46 14 43 20 32 20 58ZM40 32 31 37 33 46 20 32Z" fill="#eb5a22"/>
      <path d="M20 18 23 27 31 32 24 36 20 48 16 36 7 32 17 28Z" fill="#fff"/>
    </g>
    <g id="nyTrLamp">
      <circle cx="20" cy="32" r="47" fill="url(#nyTrLumen)"/>
      <path d="M13 0H27V14H13Z" fill="#f8a535" stroke="#2e1242" stroke-width="4"/>
      <path d="M15 1V11" stroke="#fff7a2" stroke-width="5"/>
      <use href="#nyTrJewel"/>
    </g>
  </defs>`;
  const trCable = 'M140 88Q176 116 218 87M98 157Q145 186 177 163Q218 190 263 158M77 207Q110 232 149 208Q180 234 215 208Q252 233 285 207';
  const trLights = `<g fill="none">
    <path d="${trCable}" stroke="#190c39" stroke-width="4.6"/>
    <path d="${trCable}" stroke="#eb7d2c" stroke-width="2.55"/>
    <path d="${trCable}" stroke="#ffef91" stroke-width="2.55" stroke-dasharray="4 3"/>
    </g>${[[163,100],[192,100],[126,169],[157,170],[196,172],[236,172],[94,216],[123,218],[165,216],[202,216],[239,219],[271,216]].map(([x,y]) =>
      `<use href="#nyTrLamp" transform="translate(${x} ${y}) scale(.29) translate(-20 0)"/>`).join('')}
    <path fill="#fffad1" d="${trGleams([[137,88,6],[217,88,5],[176,102,4],[99,157,5],[178,163,7],[265,158,6],[78,208,5],[148,208,5],[215,209,5],[283,209,4]])}"/>`;

  const trCrown = `<g transform="translate(181 33)">
    <circle r="43" fill="url(#nyTrLumen)" opacity=".76"/>
    <circle r="19" fill="none" stroke="#ffe984" stroke-width="1.5"/>
    <path d="M-32 0H32M0-32V27M-23-22 21 21M-21 21 22-22" stroke="#fffbd2" stroke-width="1.5"/>
    <use href="#nyTrJewel" transform="scale(1.12) translate(-20 -32)"/>
    <path fill="#ff4e8f" stroke="#9f2149" stroke-width="2" d="M0-9 7 0 0 10-7 0Z"/>
    <path fill="#ffb1ec" d="M0-8V1L-6 0ZM6 0H0V8Z"/>
    <path fill="#fff" d="M0-6 1-2 5 0 1 1 0 6-1 1-5 0-1-2Z"/>
  </g>`;
  const trBow = `<g transform="translate(182 62)" stroke="#190a32" stroke-width="2.5">
    <path fill="#df236b" d="M0-4Q-14 6-34 4L-30 11-41 17Q-16 20 1 6Q16 21 36 20L30 12 42 8Q17 6 0-4Z"/>
    <path fill="#ffb24d" stroke="none" d="M-32 6-30 9-9 5ZM-36 16Q-20 17-5 7L-16 14ZM31 17 15 12 27 14ZM17 6 34 9 29 11Z"/>
    <path fill="#ff4e91" d="M0-2Q-32-27-27 2Q-26 14-2 4Q25 16 26 1Q28-24 0-2Z"/>
    <path stroke="none" fill="#ad185e" d="M-25 2Q-21-5-5 2L-21 7ZM7 3Q23-5 24 3L20 7Z"/>
    <path stroke="none" fill="#fff0fa" d="M-25-2Q-26-18-10-6L-21-9ZM9-5Q23-16 24-4L21-8ZM-19 0-7-1-17-3Z"/>
    <path fill="#ffcd56" d="M0-7 8 0 0 8-8 0Z"/><path stroke="none" fill="white" d="M0-5V0H-6Z"/>
  </g>`;

  const trWings = `<g transform="translate(181 32)">
    <path d="M-102 8-26-1-65-25-17-10-30-27-6-15 0-32 6-15 30-27 17-10 65-25 26-1 102 8 27 6 61 39 10 13 0 53-10 13-61 39-27 6Z" fill="#ffbb44" opacity=".36"/>
    ${[1,-1].map(dir => `<g transform="scale(${dir} 1)">
      <path d="M9-4C29-17 47 2 72-21Q72-5 57 2L64 2Q56 12 42 13L47 16Q31 23 12 8Z" stroke="#221033" stroke-width="3" fill="#ffd260"/>
      <path d="M16-4C35-12 53 2 70-17Q58 5 22 0L15 2ZM20 3Q40 9 58 3Q46 14 21 6ZM24 9 43 15Q26 17 24 9Z" fill="#fffce4"/>
      <path d="M41 2Q58 1 66-8Q55 2 41 2ZM24 7 40 11 31 12Z" fill="#8addff"/>
      <path d="M49 11V38" stroke="#ffd675" stroke-width="1.4"/>
      <path d="M49 26 55 36 49 49 43 36Z" fill="#70fcff" stroke="#341443" stroke-width="2"/>
      <path d="M49 26V36H44ZM49 36V48L54 36Z" fill="#fafbff"/>
    </g>`).join('')}
    <path fill="#fff6ae" d="${trGleams([[-63,-12,9],[63,-12,9],[-36,23,5],[36,23,5],[-80,2,5],[80,2,5]])}"/>
  </g>`;

  function trScene(n = 0) {
    const toys = trSeats.map(([at,x,y,,size],i) => n < at ? '' :
      `<i class="ny-tr-toy" style="left:${(x-40)/2.8}%;top:${y/2.88}%;width:${size/2.8}%">${trBall(i)}<b class="ny-tr-flare"></b></i>`).join('');
    return `<div aria-hidden="true"><div class="ny-tr-sky">${trBackdrop}</div>
      <div class="ny-tr-sway">
        <svg viewBox="40 0 280 288" stroke-linejoin="round">
          ${n >= 60 ? trPolar : ''}${n >= 500 ? trWings : ''}${trPine}
          ${n >= 60 ? trLights : ''}${n >= 150 ? trCrown : ''}${n >= 300 ? trBow : ''}
        </svg>${toys}<i class="ny-tr-bloom"></i>
      </div>
      <div class="ny-tr-ground"><svg viewBox="0 0 360 324" stroke-linejoin="round">${trGround(n)}</svg>
        ${trFront}</div></div>`;
  }
  function tree() {
    const C = R(), t = S.nyV?.tree;
    if (!t) return `<div class="ny-load">${$t('Загружаем ёлку…')}</div>`;
    if (!t.guild) {
      return `<section class="ny-sec ny-tree"><div class="ny-tree-art">${trScene()}</div>
        <div class="ny-card"><div class="ny-card-h"><b>${$t('Ёлка гильдии')}</b></div>
          <p>${$t('Дари подарки согильдийцам: тебе — снежинки, ей — ещё больше, а на общей ёлке появляется игрушка. Ступени ёлки дают награды всем, кто дарил.')}</p>
          <button class="btn primary ux-slash block" data-a="nyGo" data-t="guild"><span>${$t('Найти гильдию')}</span></button></div></section>`;
    }
    const steps = t.levels.map((l) => `<div class="ny-tl${l.got ? ' got' : l.reached ? ' on' : ''}" data-at="${l.at}">
      <i class="ny-tr-flare" aria-hidden="true"></i><i class="ny-tr-pin" aria-hidden="true">${l.got ? CHECK : l.reached ? bulbSvg() : LOCK}</i>
      <em>${fmt(l.at)}</em><div class="ny-tr-loot">${badgeRow(l.reward, 'sm')}</div>
    </div>`).join('');
    const sentAll = t.sent >= t.maxSent;
    const canFrom = t.canFrom > now();
    const mem = t.members.length ? t.members.map((m) => `<li><span class="ny-mav">${playerAva({ id: m.id, avatar: m.ava, photo: m.tgPhoto })}</span><b>${esc(m.nick)}</b>${m.given ? `<span class="ny-given">${CHECK}${$t('подарено')}</span>`
      : `<button class="btn${sentAll || canFrom ? '' : ' primary'} ny-giftb" data-a="nyGift" data-id="${m.id}"${sentAll || canFrom ? ' disabled' : ''}>${IC('gift')}<span>${$t('Подарить')}</span></button>`}</li>`).join('')
      : `<li class="empty"><span>${$t('В гильдии пока только ты')}</span></li>`;
    return `<section class="ny-sec ny-tree"><div class="ny-tr-content">
      <div class="ny-tree-art">${trScene(t.n)}
        <div class="ny-tree-cnt">${trBall(0)}<b>${fmt(t.n)}</b><small>${pl(t.n, 'игрушка', 'игрушки', 'игрушек')}</small></div></div>
      <div class="ny-card"><div class="ny-card-h"><b>${$t('Ступени ёлки')}</b><small>${t.mine >= t.minSent ? $t('ты подарила {0} — награды твои', t.mine) : $t('награды — тем, кто подарил хотя бы {0}: у тебя {1}', t.minSent, t.mine)}</small></div>
        <div class="ny-tls">${steps}</div>
        ${t.ready ? `<button class="btn primary ux-slash ux-hot block" data-a="nyTreeClaim"><span>${$t('Забрать награды ёлки')}</span></button>` : ''}</div>
      <div class="ny-card"><div class="ny-card-h"><b>${$t('Подарки сегодня: {0} из {1}', t.sent, t.maxSent)}</b><small>${canFrom ? $t('дарить можно со вторых суток в гильдии') : $t('тебе +{0}, ей +{1} снежинок', C.snow.giftSent, C.snow.giftGot)}</small></div>
        <ul class="ny-mems">${mem}</ul></div></div>
    </section>`;
  }
  // Пять часов WAAPI на HTML-обёртках. Камера, снег на земле, кот
  // и коробки стоят. На стыке цикла снега совпадают и рисунок, и скорость.
  let trDetach, trPhase = [];
  function trWatch(body, from) {
    const art = body.querySelector('.ny-tree-art');
    const t = S.nyV?.tree;
    if (!art) return;
    const prev = t?.guild ? trSeen(t.n) : 0;
    if (!art.animate || !window.IntersectionObserver) return;
    const overlay = body.closest('#overlay'), html = document.documentElement;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const stars = art.querySelectorAll('.ny-tr-stars');
    const snow = [{ transform: 'translate(0,-33.333333%)' }, { transform: 'translate(-9.090909%,0)' }];
    const loops = [
      [art.querySelector('.ny-tr-sway'), 'nyTrSway', 6800, [
        { transform: 'rotate(0deg)', easing: 'cubic-bezier(.32,.5,.64,1)' },
        { transform: 'rotate(1.38deg)', offset: .25, easing: 'ease-in-out' },
        { transform: 'rotate(-1.24deg)', offset: .75, easing: 'cubic-bezier(.36,0,.68,.5)' },
        { transform: 'rotate(0deg)' }
      ]],
      [stars[0], 'nyTrGleam', 3700, [{ opacity: .86, easing: 'ease-in-out' }, { opacity: .16, offset: .38, easing: 'ease-in-out' },
        { opacity: 1, offset: .83, easing: 'ease-in-out' }, { opacity: .86 }]],
      [stars[1], 'nyTrTwinkle', 5260, [{ opacity: .65, easing: 'ease-in-out' }, { opacity: 1, offset: .24, easing: 'ease-in-out' },
        { opacity: .22, offset: .69, easing: 'ease-in-out' }, { opacity: .65 }]],
      [art.querySelector('.ny-tr-far'), 'nyTrDrift', 9700, snow],
      [art.querySelector('.ny-tr-near'), 'nyTrFall', 4270, snow]
    ];
    let visible = false, waiting = false, closed = false, running = [];
    const still = () => reduced() || motion.matches;
    const asleep = () => document.hidden || html.classList.contains('tg-min') || still();
    let clear;
    // Снимаем целиком, чтобы пробуждение игры не запустило невидимую
    // сцену. Сохраняем и кадр для первого показа до ответа наблюдателя.
    function freeze() {
      if (!running.length) return;
      trPhase = running.map((job,i) => {
        const [el,,duration,frames] = loops[i];
        const prop = 'opacity' in frames[0] ? 'opacity' : 'transform';
        return { time: job.currentTime % duration, prop, value: getComputedStyle(el)[prop] };
      });
      running.forEach(job => job.cancel());
      running = [];
    }
    function pose() {
      trPhase.forEach(({prop, value},i) => { loops[i][0].style[prop] = still() ? '' : value; });
    }
    function sync() {
      if (closed) return;
      if (!overlay.contains(art)) return detach();
      if (!visible || asleep()) {
        if (asleep() || body.scrollTop) clear?.();
        freeze();
        pose();
        return;
      }
      if (running.length || waiting) return;
      // При повторном открытии сервер уже мог заменить sheet, пока
      // обёртка всё ещё въезжает. Учитываем и возврат от списка подарков.
      const entry = [];
      for (let el = art.parentElement; el && el !== overlay; el = el.parentElement) {
        for (const a of el.getAnimations()) {
          if (a.playState === 'running' && a.effect.getTiming().iterations !== Infinity) entry.push(a.finished);
        }
      }
      if (entry.length) {
        waiting = true;
        Promise.allSettled(entry).then(() => { waiting = false; sync(); });
        return;
      }
      running = loops.map(([el,id,duration,frames],i) => {
        const job = el.animate(frames, { id, duration, iterations: Infinity });
        if (trPhase[i]) job.currentTime = trPhase[i].time;
        return job;
      });
    }
    function detach() {
      closed = true;
      clear?.();
      watch.disconnect();
      view.disconnect();
      document.removeEventListener('visibilitychange', sync);
      motion.removeListener(sync);
      freeze();
      trDetach = null;
    }
    const view = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio > 0;
      sync();
    }, { threshold: [0, .001] });
    const watch = new MutationObserver(sync);
    for (let el = body; el; el = el.parentElement) {
      watch.observe(el, { childList: true });
      if (el === overlay) break;
    }
    watch.observe(html, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('visibilitychange', sync);
    motion.addListener(sync);
    trDetach = detach;
    pose();
    if (t?.guild && (from || t.n > prev) && !asleep()) clear = trReveal(body, from, prev, t.n);
    view.observe(art);
  }

  // Первый визит — сразу готовая ель. Даже при отключённых эффектах
  // запоминаем просмотр, чтобы не проиграть его при смене режима.
  function trSeen(n) {
    const key = `uwuNyTree:${S.me?.id || 0}`;
    try {
      const prev = Number(localStorage.getItem(key) ?? n);
      localStorage.setItem(key, String(n));
      if (Number.isSafeInteger(prev) && prev >= 0 && prev < n) return prev;
    } catch { /* хранилище может быть закрыто */ }
    return n;
  }

  // Новое место имеет приоритет. В промежутках и после 500 обходим
  // первые 16 веток вперемешку. Порядок не зависит от числа открытых мест.
  const trCycle = [12,6,9,13,7,5,10,3,1,2,0,14,8,11,15,4];
  const trLastGifts = [];
  function trTarget(n, gift) {
    const seat = trSeats.findIndex(([at]) => at === n);
    let turn = (n - 1) % trCycle.length;
    // За время между нажатиями могли подарить и другие согильдийцы.
    if (gift && seat < 0) {
      while (trLastGifts.includes(trCycle[turn])) turn = (turn + 1) % trCycle.length;
    }
    const i = seat < 0 ? trCycle[turn] : seat;
    if (gift) {
      trLastGifts.push(i);
      if (trLastGifts.length > 2) trLastGifts.shift();
    }
    return i;
  }

  function trReveal(body, from, prev, n) {
    const root = body.querySelector('.ny-tree'), sway = root.querySelector('.ny-tr-sway');
    const toys = root.querySelectorAll('.ny-tr-toy');
    const target = trTarget(n, !!from), seat = toys[target];
    if (!seat) return;
    const jobs = [];
    const play = (el, id, frames, duration, delay = 0) => {
      jobs.push(el.animate(frames, { id, duration, delay, fill: 'backwards' }));
    };
    const land = from ? 920 : 0;
    let flight;
    if (from) {
      // Шар живёт в точке подвеса: в конце пути локальное смещение
      // нулевое при любом угле качания. Возврат списка и первая половина
      // дуги идут с одной кривой, компенсируя начальный сдвиг списка.
      const top = body.scrollTop;
      body.scrollTop = 0;
      const end = seat.getBoundingClientRect();
      const dx = from.left + from.width / 2 - end.left - end.width / 2;
      const dy = from.top + from.height / 2 - end.top - end.height / 2;
      // Обратный поворот учитывает сохранённый наклон в момент старта.
      const tilt = getComputedStyle(sway).transform;
      const { a, b } = tilt === 'none' ? { a: 1, b: 0 } : new DOMMatrix(tilt);
      const startX = dx * a + (dy + top) * b, startY = (dy + top) * a - dx * b;
      const bend = Math.min(body.clientWidth * .21, 86);
      const easing = 'cubic-bezier(.28,.43,.55,.77)';
      const size = seat.offsetWidth / 44;
      flight = document.createElement('b');
      flight.className = 'ny-tr-flight';
      flight.innerHTML = `<svg class="ny-tr-trail" viewBox="0 0 96 96">
        <path fill="#ffdb62" d="M33 56Q48 84 87 84Q56 75 61 53ZM29 66Q32 77 51 82Z"/>
        <path fill="#fffacd" d="M45 58Q58 77 73 79Q61 71 60 58Z${trGleams([[21,34,7],[67,26,5],[44,84,5],[81,68,8],[61,90,3]])}"/>
      </svg>${trBall(target)}`;
      seat.append(flight);
      sway.classList.add('ny-tr-fly');
      seat.classList.add('ny-tr-fly');
      if (top) play(root.firstElementChild, 'nyTrRise', [
        { transform: `translateY(${-top}px)`, easing }, { transform: 'translateY(0)' }
      ], land / 2);
      play(flight, 'nyTrFlight', [
        { transform: `translate(${startX}px,${startY}px) rotate(28deg) scale(.48)`, opacity: .7, easing },
        { transform: `translate(${dx * .44 - bend}px,${dy * .48}px) rotate(-24deg) scale(1.14)`, opacity: 1, offset: .5 },
        { transform: `translate(${-.6 * bend}px,${dy * .09}px) rotate(-12deg) scale(.91)`, opacity: 1, offset: .74 },
        { transform: 'translate(-22px,-13px) rotate(5deg) scale(.74)', opacity: 1, offset: .87, easing: 'ease-in' },
        { transform: `translate(0,0) rotate(0deg) scale(${size})`, opacity: 1 }
      ], land);
    }

    // Все вновь открытые места и до трёх последних подарков между
    // отметками. Одновременный финиш для всей группы.
    const fresh = new Set([target]);
    for (let k = Math.max(prev + 1, n - 2); k < n; k++) fresh.add(trTarget(k, false));
    toys.forEach((toy,i) => {
      if (trSeats[i][0] <= prev && !fresh.has(i)) return;
      const caught = from && i === target;
      play(toy.firstElementChild, 'nyTrPop', [
        { transform: caught ? 'scale(1)' : 'translateY(-8px) scale(.16)', opacity: 0 },
        { transform: caught ? 'scale(1)' : 'translateY(-8px) scale(.16)', offset: .005, opacity: caught ? 1 : 0 },
        { transform: 'scale(1.38)', offset: .4, opacity: 1 },
        { transform: 'scale(.92)', offset: .73, opacity: 1 },
        { transform: 'scale(1)', opacity: 1 }
      ], 460, land);
    });
    const flash = [
      { transform: 'scale(.42)', opacity: 0 },
      { transform: 'scale(.97)', offset: .28, opacity: 1 },
      { transform: 'scale(1.12)', opacity: 0 }
    ];
    play(seat.querySelector('.ny-tr-flare'), 'nyTrFlare', flash, 680, land);
    const steps = [...root.querySelectorAll('.ny-tl')].filter(row => prev < +row.dataset.at && +row.dataset.at <= n);
    for (const row of steps) play(row.querySelector('.ny-tr-flare'), 'nyTrShine', flash, 680, land);
    if (steps.length) play(sway.querySelector('.ny-tr-bloom'), 'nyTrBloom', flash, 680, land);

    function clear() {
      jobs.forEach(job => job.cancel());
      jobs.length = 0;
      flight?.remove();
      sway.classList.remove('ny-tr-fly');
      seat.classList.remove('ny-tr-fly');
    }
    Promise.allSettled(jobs.map(job => job.finished)).then(clear);
    return clear;
  }

  async function gift(d) {
    const to = Number(d.id);
    if (!Number.isSafeInteger(to)) return;
    const from = $(`#overlay .ny-giftb[data-id="${to}"]`)?.getBoundingClientRect();
    let r;
    try { r = await api('ny/gift', { to }); } catch { return; }
    if (S.nyV) S.nyV.tree = r.tree;
    haptic('light');
    sfx?.('gift');
    toast($t('Подарок отправлен: +{0} снежинок, игрушка — на ёлку', r.snow));
    if (isOpen() && S.nyTab === 'tree') draw(false, from);
    if (r.path?.length) after({ path: r.path });
  }
  async function treeClaim() {
    let r;
    try { r = await api('ny/tree/claim', {}); } catch { return; }
    if (S.nyV) S.nyV.tree = r.tree;
    const all = r.got.reduce((acc, g) => { for (const k in g) if (typeof g[k] === 'number') acc[k] = (acc[k] || 0) + g[k]; return acc; }, {});
    rewardToast(badges(all).map((b) => `${b.n} ${b.t}`).join(' · '), $t('Награды ёлки'), 'gift');
    if (isOpen() && S.nyTab === 'tree') draw();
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
      const chests = n.news.filter(x => x.k === 'chest');
      if (chests.length) chNews(chests);
      const list = n.news.slice(-4);
      list.forEach((x, k) => setTimeout(() => {
        if (x.k === 'gift') rewardToast(x.snow ? $t('+{0} снежинок, игрушка — на ёлку гильдии', x.snow) : $t('Игрушка — на ёлку гильдии'), $t('Подарок от {0}', x.from || ''), 'gift', 'nyOpenTree');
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
    nyFlReplay: () => flView(S.nyV?.raid, true),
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
