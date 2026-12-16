// Свои сцены выпадения для отдельных карт. Карта без своей сцены играет общую сцену Mythic из fx.js.
//
// Правило для телефонов: двигаем только transform и opacity (их считает видеокарта, без перерисовки),
// без размытия, без canvas на каждый кадр, без сотен частиц. Canvas — один раз, для текстуры камня.
// Стили — public/scenes.css, подгружаются сами через пару секунд после старта игры.

import * as fx from '/fx.js';
import { sfx, duck } from '/sound.js';
import { $t } from '/i18n.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const haptic = (kind) => fx.haptic(kind); // обе слушаются настройки «Вибрация»
const notify = (kind) => fx.notifyHaptic(kind);
const rnd = (a, b) => a + Math.random() * (b - a);
const f1 = (n) => +n.toFixed(1);

let cssReady = null;
function loadCss() {
  cssReady ||= new Promise((resolve) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    // с той же общей версией, что у самого модуля (сервер дописывает ?v= ко всем адресам кода, server/index.js
    // assetVersion — в неё входит и scenes.css): такой адрес браузер держит в кэше насовсем, а без версии он
    // перепроверял файл при каждом запуске игры (20.11.2026, «Седьмая часть»). Без версии в адресе модуля — как было
    let v = null;
    try { v = new URL(import.meta.url).searchParams.get('v'); } catch {}
    link.href = v && /^[0-9a-f]+$/.test(v) ? `/scenes.css?v=${v}` : '/scenes.css';
    link.onload = link.onerror = () => resolve();
    document.head.append(link);
    // шрифт имён по бокам — заранее, чтобы не мелькнул запасной. Файл не скачался (плохая связь) — не сбой: без .catch
    // отказ (NetworkError «A network error occurred.») уходил в «Ошибки у игроков» (21.11.2026, test/client-fonts.test.js)
    try { document.fonts?.load('700 30px Cinzel').catch(() => {}); } catch {}
    setTimeout(resolve, 2500);
  });
  return cssReady;
}
setTimeout(loadCss, 2500);

// id карты → сцена. Id не меняется, пока не меняют порядок карт в data/roster.js.
const SCENES = {
  'onepiece-1': hancock,
  'onepiece-2': robin,
  'onepiece-3': nami,
};

// Сцены верса Геншина (30.11.2026) — отдельным модулем со своими стилями (scenes-genshin.js): у остальных игроков старт
// игры не тяжелее. Карты — в ростере (data/roster.js) под этими id и с именами из DRAFT; поменяли номер или имя —
// поменять здесь (test/scenes-genshin.test.js скажет). Тематических записей в TH у них нет: модуль не скачался — общая
// сцена Mythic (30.11.2026 при слиянии с версом записи TH Геншина убраны — сцену всё равно играл модуль).
const LAZY = { 'genshin-1': 'raiden', 'genshin-2': 'tsaritsa', 'genshin-3': 'arlecchino' };
const LAZY_WAIT = 3000; // связь висит — дольше не ждём: карта сыграет общую сцену Mythic, а модуль докачается к следующему разу
let lazyP = null;
function loadLazy() {
  lazyP ||= Promise.all([
    import('/scenes-genshin.js').then((m) => m.default({ W, H, rnd, f1, run, sceneRoot, kanjiCol, frontHtml, textHtml, shatter, seeded, blobUrl, oneByOne, roundRect, MOTIF })),
    loadCss().then(() => new Promise((resolve, reject) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      let v = null;
      try { v = new URL(import.meta.url).searchParams.get('v'); } catch {}
      link.href = v && /^[0-9a-f]+$/.test(v) ? `/scenes-genshin.css?v=${v}` : '/scenes-genshin.css';
      link.onload = () => resolve();
      link.onerror = () => { link.remove(); reject(new Error('scenes-genshin.css')); }; // без своих стилей сцена — голая разметка
      document.head.append(link);
    })),
  ]).then(([m]) => m).catch(() => { lazyP = null; return null; }); // не скачалось (плохая связь) — карта сыграет общую сцену Mythic
  return lazyP;
}
// карта для показа сцены там, где карты в ростере нет (?scene=genshin-1 — app.js); имена — как в ростере
// i18n:off — заглушка только для показа сцены, имя сверяет test/scenes-genshin.test.js с ростером
const DRAFT = { 'genshin-1': { name: 'Райдэн', style: 'elegant', role: 'star' }, 'genshin-2': { name: 'Царица', style: 'elegant', role: 'muse' }, 'genshin-3': { name: 'Арлекино', style: 'bold', role: 'rebel' } };
// i18n:on
export const draft = (id) => DRAFT[id] || null;

export const has = (id) => !!(SCENES[id] || LAZY[id]) && !reduced;

// opts — как у fx.mythicReveal: { cardHtml, label, name, sub }. Промис закрывается, когда игрок нажал «дальше».
// Картинки сцены (камень, бумага, тучи) рисуются в canvas — на слабом телефоне это ~¼ секунды.
// Рисуем заранее, только когда карта правда выпала (app.js зовёт prepare, пока открывается пак), а не у всех на старте.
// Если не успели — нарисуются в начале сцены, пока экран темнеет.
const ART = { 'onepiece-1': () => sceneArt(), 'onepiece-2': () => robinArt(), 'onepiece-3': () => namiArt() };
// Картинка из canvas — ссылкой blob:, а не data:. Кодирование toBlob не держит главный поток одной длинной задачей,
// а в стилях остаётся короткая строка: длинный data: в CSS-переменной браузер разбирал заново для каждого осколка —
// на старте сцены Робин это было ~170 мс пересчёта стилей на среднем телефоне, плюс ~60 мс на кодирование.
const blobUrl = (c, type = 'image/png', q) => new Promise((res) => {
  try { c.toBlob((b) => res(b ? URL.createObjectURL(b) : c.toDataURL(type, q)), type, q); } catch { res(c.toDataURL(type, q)); }
});
export function prepare(id) {
  if (has(id) && LAZY[id]) { setTimeout(() => loadLazy().then((m) => m?.art[LAZY[id]]()).catch(() => {}), 600); return; }
  if (!has(id) || !ART[id]) return;
  loadCss();
  // не сразу: набор в эти мгновения только появляется на экране — рисуем, когда он уже стоит и ждёт нажатия
  setTimeout(() => { try { ART[id]().catch(() => {}); } catch {} }, 600);
}
// Картинки одной сцены рисуются по одной за задачу, с паузой между ними. Все разом (Робин — четыре холста, Хэнкок и
// Нами — по три) держали главный поток 120–140 мс одной задачей, самой долгой за всё открытие набора, и приходилась
// она на его первые кадры (замер 12.11.2026 при ×4 CPU, docs/perf-2026-11-11.md; почти всё это время страница ждёт
// видеочип — холст рисуется им, а toBlob забирает картинку обратно).
// Сцена уже ждёт картинки (play без prepare или раньше, чем он успел) — оставшиеся рисуются разом, как раньше.
let hurry = false;
const breath = () => new Promise((r) => setTimeout(r, 48));
async function oneByOne(draws) {
  const out = [];
  for (const [k, draw] of draws.entries()) { if (k && !hurry) await breath(); out.push(draw()); }
  return Promise.all(out);
}

export async function play(id, opts) {
  duck(true); // музыка уступает сцене Mythic (sound.js duck), вернётся, когда сцену закроют
  try {
    if (!has(id)) return await fx.mythicReveal(opts);
    if (LAZY[id]) {
      const m = await Promise.race([loadLazy(), new Promise((r) => setTimeout(r, LAZY_WAIT, null))]);
      if (!m) return await fx.mythicReveal(opts);
      hurry = true;
      try { await m.art[LAZY[id]](); } catch {}
      hurry = false;
      return await m.scenes[LAZY[id]](opts);
    }
    await loadCss();
    // картинки сцены: обычно уже готовы — prepare() начал их, пока открывался набор
    hurry = true;
    try { await ART[id]?.(); } catch {}
    hurry = false;
    return await SCENES[id](opts);
  } finally { duck(false); }
}

// ================================================================ Хэнкок
// Императрица пиратов, фрукт Меро-Меро (окаменение), змея как у Саломеи, королевская воля.
// 0–0,9 с   два удара сердца в темноте
// 0,55 с    золотая змея обвивает место под карту, в 1,5 с поднимает голову
// 0,9 с     сбоку проступают имя и фамилия: Boa слева, Hancock справа
// 1,2 с     сверху падает окаменевшая карта — каменная плита с гравировкой
// 2,0 с     «Меро-Меро Мелоу»: в воздухе рисуется сердце и бьёт волнами
// 2,6 с     по камню бегут розовые трещины
// 2,95 с    королевская воля: чёрно-красные молнии, камень разлетается, под ним — карта
// дальше    подпись, цитата, золотые искры поднимаются, карта плавно покачивается
const W = 200, H = 300; // карта в своих единицах (2:3), SVG и осколки считаются в них
const SNAKE_BOX = '-70 -100 340 450'; // область змеи вокруг карты (в CSS — те же доли: −35%, −33.3%, 170%, 150%)

function hancock({ cardHtml, label = 'Mythic', name = '', sub = '' }) {
  const lite = fx.lite;
  const shards = shatter(lite ? 5 : 7);
  const snake = snakeGeometry();
  const id = 'hk' + Math.random().toString(36).slice(2, 8);
  // квадрат 130×130 единиц вокруг головы: язык перерисовывает только его, а не всю область змеи
  const hx = snake.end[0] - 65, hy = snake.end[1] - 65;
  const headBox = { view: `${hx} ${hy} 130 130`, style: `left:${f1(hx / W * 100)}%;top:${f1(hy / H * 100)}%;width:65%;height:43.333%` };

  const el = document.createElement('div');
  el.className = 'hk' + (lite ? ' lite' : '');
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', `${label}: ${name}`);
  const pics = art || {}; // готово: play дождался sceneArt()
  el.style.setProperty('--stone', `url(${pics.stone})`);
  el.style.setProperty('--hline', `url(${pics.heartLine})`);
  el.style.setProperty('--hfill', `url(${pics.heartFill})`);
  el.style.setProperty('--px', `${f1(shards.P[0] / W * 100)}%`);
  el.style.setProperty('--py', `${f1(shards.P[1] / H * 100)}%`);

  const kanji = (text, cls) => `<div class="hk-kanji ${cls}" aria-hidden="true">${[...text].map((ch, n) => `<span class="k pre" style="--n:${n}">${ch}</span>`).join('')}</div>`;
  const waves = Array.from({ length: lite ? 2 : 4 }, (_, k) => `<i class="hk-wave" style="--k:${k}" aria-hidden="true"></i>`).join('');
  const sparks = Array.from({ length: lite ? 8 : 16 }, (_, k) => `<i class="sp" style="--k:${k};--a:${f1(k / (lite ? 8 : 16) * 360 + rnd(-10, 10))}deg;--d:${Math.round(rnd(70, 150))}px"></i>`).join('');
  const motes = lite ? '' : Array.from({ length: 12 }, (_, k) => `<i class="mt" style="--x:${Math.round(rnd(6, 94))}%;--t:${f1(rnd(6, 10))}s;--d:${f1(rnd(0, 4))}s;--s:${f1(rnd(0.6, 1.3))}"></i>`).join('');

  el.innerHTML = `
    <div class="hk-bg pre"></div>
    <div class="hk-glow pre"></div>
    <svg class="hk-haki" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${hakiBolts(lite ? 3 : 5)}</svg>
    ${kanji('Boa', 'l latin')}${kanji('Hancock', 'r latin')}
    <div class="hk-stage"><div class="hk-shake pre">
      <svg class="hk-snake pre" viewBox="${SNAKE_BOX}" aria-hidden="true">
        <defs>
          <linearGradient id="${id}g" gradientUnits="userSpaceOnUse" x1="-40" y1="-60" x2="240" y2="330">
            <stop offset="0" stop-color="#7a4a10"/><stop offset=".28" stop-color="#f6d47c"/><stop offset=".5" stop-color="#a86d18"/>
            <stop offset=".72" stop-color="#ffe7a1"/><stop offset="1" stop-color="#6e3f0b"/>
          </linearGradient>
          <mask id="${id}m" maskUnits="userSpaceOnUse" x="-70" y="-100" width="340" height="450">
            <path class="hk-slither pre" d="${snake.center}" pathLength="1" fill="none" stroke="#fff" stroke-width="36" stroke-linecap="round"/>
          </mask>
        </defs>
        <g mask="url(#${id}m)">
          <path d="${snake.body}" fill="url(#${id}g)" stroke="#4a2a06" stroke-width="1"/>
          <path d="${snake.scales}" fill="#5a3307" opacity=".42"/>
          <path d="${snake.shine}" fill="none" stroke="#fff3c9" stroke-width="1.3" opacity=".7" stroke-linecap="round"/>
        </g>
      </svg>
      <div class="hk-card pre">
        <div class="hk-front">${cardHtml}<div class="hk-glintbox"><i class="hk-glint"></i></div></div>
        <div class="hk-stone">
          <i class="hk-whole"></i>
          ${shards.list.map((s) => `<i class="hk-shard" style="${s.style}"></i>`).join('')}
          <svg class="hk-cracks" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${shards.cracks}</svg>
        </div>
        <div class="hk-sparks" aria-hidden="true">${sparks}</div>
      </div>
      <svg class="hk-head-layer" viewBox="${headBox.view}" style="${headBox.style}" aria-hidden="true">
        <g transform="translate(${snake.end[0]} ${snake.end[1]}) rotate(${snake.angle}) scale(1.2)"><g class="hk-head pre">
          <path class="hk-tongue" d="M35 0h8m0 0l4.5-3.5m-4.5 3.5l4.5 3.5" fill="none" stroke="#ff3355" stroke-width="1.4" stroke-linecap="round"/>
          <path d="M-3 -5.2C3 -7.8 10 -10.6 18 -10.4C26 -10.2 32 -7 35.5 -2.6C36.6 -1.2 36.6 1.2 35.5 2.6C32 7 26 10.2 18 10.4C10 10.6 3 7.8 -3 5.2Z" fill="url(#${id}g)" stroke="#4a2a06" stroke-width="1"/>
          <path d="M9 0L16 -4.2L24 0L16 4.2Z" fill="#5a3307" opacity=".5"/>
          <path d="M6 -6.6C13 -8.8 22 -8.8 29 -5.6" fill="none" stroke="#fff3c9" stroke-width="1" opacity=".75"/>
          <ellipse cx="24.5" cy="-6.4" rx="2.6" ry="1.8" fill="#ff2448"/><ellipse cx="24.5" cy="6.4" rx="2.6" ry="1.8" fill="#ff2448"/>
          <path d="M24.5 -7.8v2.8M24.5 5v2.8" stroke="#1a0006" stroke-width=".9"/>
          <circle cx="33.4" cy="-1.5" r=".55" fill="#3a1f04"/><circle cx="33.4" cy="1.5" r=".55" fill="#3a1f04"/>
        </g></g>
      </svg>
      <svg class="hk-mero" viewBox="-4 -4 108 100" aria-hidden="true">
        <path class="h glow pre" d="${HEART}" pathLength="1"/><path class="h mid pre" d="${HEART}" pathLength="1"/><path class="h core pre" d="${HEART}" pathLength="1"/>
      </svg>
      <i class="hk-mero-fill pre" aria-hidden="true"></i>
      ${waves}
    </div></div>
    <div class="hk-flash"></div>
    <div class="hk-motes" aria-hidden="true">${motes}</div>
    <div class="hk-text">
      <div class="hk-label">${label}</div>
      <div class="hk-name">${name}</div>
      ${sub ? `<div class="hk-sub">${$t('Императрица пиратов · {0}', sub)}</div>` : ''}
      <div class="hk-quote">${$t('«Мне простят всё — ведь я прекрасна»')}</div>
    </div>
    <div class="hk-tap"><span class="blink">${$t('Нажми, чтобы продолжить')}</span></div>`;

  return run(el, {
    boomAt: 2950,
    cues: [
      [150, 'medium'],          // первый удар сердца
      [500, 'heavy'],           // второй
      [1500, 'soft'],           // змея подняла голову
      [1720, 'heavy', 'landed'], // плита упала
      [2000, 'light'],          // рисуется сердце
      [2450, 'medium'],         // волны
      [2600, 'rigid', 'crack'],
    ],
  });
}

// Вечные анимации, начавшиеся, пока вокруг доигрывало раскрытие (аура карты, блик, имена), браузер может оставить
// на процессоре: тогда каждый кадр пересчитываются стили всей сцены (замер x4 CPU: ~700 мс работы в секунду, пока
// игрок смотрит на карту; после перезапуска — единицы). Перезапуск (пауза и продолжение с того же места) — один раз,
// когда всё конечное доиграло. Слои с артом не трогаем — иначе моргнут (как в fx.js settle).
function unstick(el, tries = 0) {
  if (!el.isConnected) return;
  const mine = document.getAnimations().filter((a) => el.contains(a.effect?.target));
  if (mine.some((a) => a.playState === 'running' && a.effect.getTiming().iterations !== Infinity) && tries < 10) {
    setTimeout(() => unstick(el, tries + 1), 300);
    return;
  }
  for (const a of mine) {
    if (a.playState !== 'running' || a.effect.getTiming().iterations !== Infinity) continue;
    const t = a.effect.target;
    if (!a.effect.pseudoElement && (t.matches('img, video, canvas') || t.querySelector('img, video, canvas'))) continue;
    a.pause(); a.play();
  }
}

// Общий ход сцены: показать, отыграть отметки времени (вибрация и класс на корне), в boomAt — раскрытие.
// Классы корня: landed — карта на месте (лицевая сторона собирается под обложкой), crack — перед раскрытием,
// boom — раскрытие, after — через 120 мс (подписи, блик), settled — через секунду (анимации карты сняты, она чёткая),
// rest — через три (отыграло всё: то, чего уже не видно, сцена убирает).
// Нажатие до раскрытия сразу ведёт к нему (класс instant), после — закрывает сцену.
function run(el, { boomAt, cues }) {
  document.body.append(el);
  const app = document.querySelector('#app');
  if (app) app.inert = true;
  cover(true);
  el.querySelectorAll('.card img').forEach((im) => { im.loading = 'eager'; im.decode?.().catch(() => {}); });

  const timers = [];
  const at = (ms, fn) => timers.push(setTimeout(fn, ms));
  let boomed = false, closable = false;

  const boom = () => {
    if (boomed) return;
    boomed = true;
    timers.forEach(clearTimeout);
    el.classList.add('boom');
    // всё, что начинается позже (подписи, блик, покачивание), — следующим шагом: кадр удара легче
    setTimeout(() => el.classList.add('after'), 120);
    // всё приземлилось — снимаем анимации с заливкой, чтобы карта перерисовалась в полную чёткость
    setTimeout(() => { el.classList.add('settled'); unstick(el); }, 1000);
    setTimeout(() => el.classList.add('rest'), 3000); // всё отыграло, даже пепел: невидимое сцена может убрать (scenes-genshin.css)
    haptic('heavy');
    notify('success');
    sfx('reveal', 'mythic');
    setTimeout(() => haptic('heavy'), 150);
    setTimeout(() => haptic('soft'), 420);
    setTimeout(() => { closable = true; }, 1100);
  };

  haptic('light');
  // звук — имя или [имя, аргумент] (сила героини: ['power', 'frost:2'])
  for (const [ms, kind, cls, snd] of cues) at(ms, () => { haptic(kind); if (cls) el.classList.add(cls); if (snd) sfx(...[].concat(snd)); });
  at(boomAt, boom);
  el._scene = { timers, boom, boomAt, cues }; // для покадровой проверки: остановить таймеры и самому выставить время анимаций

  return new Promise((resolve) => {
    const close = () => {
      if (!boomed) { el.classList.add('instant'); boom(); return; } // нажали раньше — сразу к раскрытию
      if (!closable) return;
      el.removeEventListener('click', close);
      el.classList.add('out');
      setTimeout(() => { if (app) app.inert = false; cover(false); el.remove(); resolve(); }, 380);
    };
    setTimeout(() => el.addEventListener('click', close), 400);
  });
}

// Корень сцены — класс sc-<имя> (не короткий: «.nm» — это подпись карты, и стили сцены легли на все карты).
// Общие куски новых сцен (Робин, Нами): имя и фамилия по бокам (класс latin; kanjiCol — от прежних иероглифов), лицевая сторона карты с бликом, подписи.
const kanjiCol = (text, cls, delay) => `<div class="sc-kanji ${cls}" aria-hidden="true">${[...text].map((ch, n) => `<span class="k pre" style="--n:${n};--d0:${delay}s">${ch === ' ' ? '&nbsp;' : ch}</span>`).join('')}</div>`;
const frontHtml = (cardHtml) => `<div class="sc-front">${cardHtml}<div class="sc-glintbox"><i class="sc-glint"></i></div></div>`;
const textHtml = ({ label, name, sub, title, quote }) => `
    <div class="sc-text">
      <div class="sc-label">${label}</div>
      <div class="sc-name">${name}</div>
      ${sub ? `<div class="sc-sub">${title} · ${sub}</div>` : ''}
      <div class="sc-quote">«${quote}»</div>
    </div>
    <div class="sc-tap"><span class="blink">${$t('Нажми, чтобы продолжить')}</span></div>`;
function sceneRoot(cls, label, name) {
  const el = document.createElement('div');
  el.className = `sc ${cls}` + (fx.lite ? ' lite' : '');
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', `${label}: ${name}`);
  return el;
}

// ================================================================ Робин
// Археолог, фрукт Хана-Хана (цветёт где угодно), единственная, кто читает понеглифы.
// 0,3 с    вокруг места под карту проступает кольцо древних знаков (потом медленно вращается)
// 0,6 с    за ним раскрывается большой цветок
// 0,9 с    сбоку проступают имя и фамилия: Nico слева, Robin справа
// 1,15 с   снизу поднимается понеглиф — каменная плита с письменами, в 1,75 с встаёт на место
// 1,95 с   Робин читает: строки знаков загораются голубым одна за другой
// 2,5 с    на камне распускаются цветы
// 2,95 с   камень рассыпается лепестками, под ним — карта
// дальше   подпись, цитата, лепестки падают, кольцо знаков вращается
const RB_ROWS = { top: 46, h: 30, n: 7 }; // строки письмен на плите, в единицах карты 200×300

function robin({ cardHtml, label = 'Mythic', name = '', sub = '' }) {
  const lite = fx.lite;
  const pics = rbArt || {};
  const el = sceneRoot('sc-robin', label, name);
  el.style.setProperty('--slab', `url(${pics.slab})`);
  el.style.setProperty('--glyph', `url(${pics.glow})`);
  el.style.setProperty('--ring', `url(${pics.ring})`);
  el.style.setProperty('--flower', `url(${pics.flower})`);

  const bloom = Array.from({ length: 10 }, (_, k) => `<i style="--r:${k * 36}deg;--k:${k}"></i>`).join('');
  const { top, h, n } = RB_ROWS;
  const rows = Array.from({ length: n }, (_, k) => {
    const y = top + k * h;
    return `<i class="rb-row pre" style="--k:${k};top:${f1(y / H * 100)}%;height:${f1(h / H * 100)}%;background-size:100% ${f1(H / h * 100)}%;background-position:0 ${f1(y / (H - h) * 100)}%"></i>`;
  }).join('');
  const sprouts = (lite ? [[30, 22], [70, 52], [36, 80]] : [[28, 20], [74, 30], [50, 50], [24, 64], [72, 74], [44, 88]])
    .map(([x, y], k) => `<i class="rb-sp pre" style="--k:${k};left:${x}%;top:${y}%"></i>`).join('');
  const burst = Array.from({ length: lite ? 14 : 28 }, (_, k) => {
    const x = rnd(8, 92), y = rnd(6, 94);
    let dx = x - 50, dy = (y - 48) * 1.5;
    const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    const dist = rnd(110, 220);
    return `<i class="bp c${k % 3}" style="left:${f1(x)}%;top:${f1(y)}%;--tx:${Math.round(dx * dist)}px;--ty:${Math.round(dy * dist + rnd(30, 90))}px;--rot:${Math.round(rnd(-320, 320))}deg;--s:${f1(rnd(0.7, 1.35))};--t:${f1(rnd(0.85, 1.3))}s"></i>`;
  }).join('');
  const fall = Array.from({ length: lite ? 6 : 14 }, (_, k) => `<i class="c${k % 3}" style="--x:${Math.round(rnd(2, 96))}%;--t:${f1(rnd(7, 12))}s;--d:${f1(-rnd(0, 10))}s;--s:${f1(rnd(0.6, 1.2))};--w:${Math.round(rnd(18, 46))}px"></i>`).join('');

  el.innerHTML = `
    <div class="sc-bg rb-bg pre"></div>
    <div class="rb-glow pre"></div>
    <div class="rb-ring pre"><i></i></div>
    <div class="rb-fall" aria-hidden="true">${fall}</div>
    ${kanjiCol('Nico', 'l latin', 0.9)}${kanjiCol('Robin', 'r latin', 1.2)}
    <div class="sc-stage"><div class="sc-shake rb-shake pre">
      <div class="rb-bloom pre" aria-hidden="true"><b>${bloom}</b></div>
      <div class="sc-card rb-rise pre">
        ${frontHtml(cardHtml)}
        <div class="rb-slab">
          <i class="rb-stone"></i>
          ${rows}
          <i class="rb-read pre"></i>
          ${sprouts}
        </div>
        <div class="rb-burst" aria-hidden="true">${burst}</div>
      </div>
    </div></div>
    <div class="sc-flash rb-flash"></div>
    ${textHtml({ label, name, sub, title: $t('Дитя демона'), quote: $t('Я хочу жить!') })}`;

  return run(el, {
    boomAt: 2950,
    cues: [
      [350, 'soft'],             // кольцо знаков
      [650, 'light'],            // цветок раскрывается
      [1750, 'heavy', 'landed'], // плита встала
      [1960, 'light'],           // читает
      [2180, 'light'],
      [2400, 'light'],
      [2550, 'medium'],          // цветы на камне
      [2750, 'rigid'],
    ],
  });
}

// ================================================================ Нами
// Штурман и кошка-воровка: рисует карты морей и управляет погодой (Клима-Такт, «Удар молнии»).
// 0–0,7 с  ночной шторм: дождь, вспышки молний за облаками
// 0,45 с   на месте под карту рисуется роза ветров, стрелка крутится и встаёт на север
// 0,9 с    сбоку проступают Nami и её прозвище Cat Burglar (фамилии у неё нет)
// 1,15 с   сверху, покачиваясь, падает морская карта (1,77 — легла)
// 1,95 с   по ней пунктиром идёт маршрут к крестику
// 2,05 с   три шара Клима-Такта слетаются над картой — собирается грозовая туча
// 2,72 с   из тучи в крестик бьёт молния, 2,9 с — бумага разлетается клочьями, под ней — карта
// дальше   подпись, цитата, монеты и мандарины поднимаются, дождь стихает, роза ветров вращается
function nami({ cardHtml, label = 'Mythic', name = '', sub = '' }) {
  const lite = fx.lite;
  const pics = nmArt || {};
  const X = [122 + rnd(-6, 6), 118 + rnd(-6, 6)]; // крестик на карте — туда бьёт молния, оттуда рвётся бумага
  const shards = shatter(lite ? 4 : 5, X);
  const id = 'nm' + Math.random().toString(36).slice(2, 8);
  const el = sceneRoot('sc-nami', label, name);
  el.style.setProperty('--slab', `url(${pics.chart})`);
  el.style.setProperty('--cloud', `url(${pics.cloud})`);
  el.style.setProperty('--cloudlit', `url(${pics.cloudLit})`);
  el.style.setProperty('--px', `${f1(X[0] / W * 100)}%`);
  el.style.setProperty('--py', `${f1(X[1] / H * 100)}%`);

  const route = `M44 226C70 212 58 176 84 164S${f1(X[0] - 30)} ${f1(X[1] + 34)} ${f1(X[0])} ${f1(X[1])}`;
  // молния: из-под тучи (над картой) к крестику, ломаная с отростком
  let bx = 104 + rnd(-6, 6), by = -36, bolt = `M${bx} ${by}`;
  const steps = 6;
  for (let s = 1; s <= steps; s++) {
    const u = s / steps;
    bx = s === steps ? X[0] : 104 + (X[0] - 104) * u + rnd(-13, 13);
    by = s === steps ? X[1] : -36 + (X[1] + 36) * u;
    bolt += `L${f1(bx)} ${f1(by)}`;
    if (s === 2) bolt += `L${f1(bx + rnd(18, 30))} ${f1(by + rnd(14, 22))}M${f1(bx)} ${f1(by)}`;
  }
  const rain = Array.from({ length: lite ? 10 : 26 }, () => `<i style="--x:${Math.round(rnd(-5, 125))}%;--t:${f1(rnd(0.55, 0.9))}s;--d:${f1(-rnd(0, 1))}s;--h:${Math.round(rnd(36, 70))}px;--o:${f1(rnd(0.3, 0.7))}"></i>`).join('');
  const sparks = Array.from({ length: lite ? 8 : 14 }, (_, k) => `<i class="sp" style="--k:${k};--a:${f1(k / (lite ? 8 : 14) * 360 + rnd(-10, 10))}deg;--d:${Math.round(rnd(70, 150))}px"></i>`).join('');
  const coins = lite ? '' : Array.from({ length: 12 }, (_, k) => `<i class="${k % 3 === 2 ? 'tg' : 'cn'}" style="--x:${Math.round(rnd(6, 94))}%;--t:${f1(rnd(6, 10))}s;--d:${f1(rnd(0, 4))}s;--s:${f1(rnd(0.7, 1.2))};--rot:${Math.round(rnd(-200, 200))}deg">${k % 3 === 2 ? '' : '฿'}</i>`).join('');

  el.innerHTML = `
    <div class="sc-bg nm-bg pre"></div>
    <div class="nm-clouds pre"><i></i></div>
    <div class="nm-flick"></div>
    <div class="nm-rain" aria-hidden="true">${rain}</div>
    ${kanjiCol('Nami', 'l latin', 0.9)}${kanjiCol('Cat Burglar', 'r latin', 1.2)}
    <div class="sc-stage"><div class="sc-shake nm-shake pre">
      <svg class="nm-compass pre" viewBox="-100 -100 200 200" aria-hidden="true">${compassSvg()}</svg>
      <div class="sc-card nm-drop pre">
        ${frontHtml(cardHtml)}
        <div class="nm-chart">
          <i class="sc-whole"></i>
          ${shards.list.map((s) => `<i class="sc-shard" style="${s.style}"></i>`).join('')}
          <svg class="nm-route" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
            <defs><mask id="${id}r" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}">
              <path class="nm-draw pre" d="${route}" pathLength="1" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round"/>
            </mask></defs>
            <path d="${route}" mask="url(#${id}r)" fill="none" stroke="#a1281b" stroke-width="2.4" stroke-dasharray="5 4" stroke-linecap="round"/>
            <g transform="translate(${f1(X[0])} ${f1(X[1])})"><g class="nm-x pre"><path d="M-7 -7L7 7M7 -7L-7 7" stroke="#b3241a" stroke-width="3.4" stroke-linecap="round"/></g></g>
          </svg>
        </div>
        <div class="nm-sparks" aria-hidden="true">${sparks}</div>
      </div>
      <i class="nm-orb pre o0"></i><i class="nm-orb pre o1"></i><i class="nm-orb pre o2"></i>
      <div class="nm-cloud pre"><i class="nm-cloud-lit pre"></i></div>
      <svg class="nm-bolt pre skip" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
        <path class="g nb" d="${bolt}" pathLength="1"/><path class="m nb" d="${bolt}" pathLength="1"/><path class="c nb" d="${bolt}" pathLength="1"/>
      </svg>
    </div></div>
    <div class="sc-flash nm-flash"></div>
    <div class="nm-coins" aria-hidden="true">${coins}</div>
    ${textHtml({ label, name, sub, title: $t('Кошка-воровка'), quote: $t('Я нарисую карту всего мира') })}`;

  return run(el, {
    boomAt: 2900,
    cues: [
      [140, 'rigid'],             // молния за облаками
      [600, 'medium'],            // ещё одна
      [1350, 'soft'],             // стрелка встала на север
      [1770, 'medium', 'landed'], // карта легла
      [1960, 'light'],            // маршрут
      [2200, 'light'],
      [2350, 'soft'],             // шары слетелись — туча
      [2500, 'light'],
      [2640, 'light'],
      [2720, 'rigid', 'crack'],   // удар молнии
    ],
  });
}

// Роза ветров в рамке −100…100: два кольца, деления, восьмиконечная звезда, стрелка (крутится отдельно).
function compassSvg() {
  let ticks = '';
  for (let k = 0; k < 32; k++) {
    const a = k / 32 * Math.PI * 2, r0 = k % 4 === 0 ? 76 : 82;
    ticks += `M${f1(Math.sin(a) * r0)} ${f1(-Math.cos(a) * r0)}L${f1(Math.sin(a) * 88)} ${f1(-Math.cos(a) * 88)}`;
  }
  const star = (len, w) => `M0 ${-len}L${w} ${-w}L${len} 0L${w} ${w}L0 ${len}L${-w} ${w}L${-len} 0L${-w} ${-w}Z`;
  return `
    <circle class="ln" cx="0" cy="0" r="94" pathLength="1"/>
    <circle class="ln thin" cx="0" cy="0" r="88" pathLength="1"/>
    <path class="ln thin" d="${ticks}" pathLength="1"/>
    <path class="ln" d="${star(70, 10)}" pathLength="1"/>
    <path class="ln thin" d="${star(44, 7)}" transform="rotate(45)" pathLength="1"/>
    <g class="nm-needle pre"><path d="M0 -60L7 0H-7Z" fill="#d9402f"/><path d="M0 60L7 0H-7Z" fill="#f3e2bd"/><circle r="3.2" fill="#3a2410"/></g>`;
}

// ---------------------------------------------------------------- картинки Робин и Нами
// Рисуются один раз в фоне вскоре после старта (как камень Хэнкок), в сцене только двигаются.
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Древний знак в квадрате s с центром x, y: 2–4 черты из набора (линии, кружки, арки) и иногда точка.
function glyph(g, x, y, s, r) {
  const n = 2 + Math.floor(r() * 3);
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const kind = Math.floor(r() * 5);
    const px = x + (r() - 0.5) * s * 0.6, py = y + (r() - 0.5) * s * 0.6;
    if (kind === 0) { g.moveTo(x - s / 2 + r() * s * 0.2, py); g.lineTo(x + s / 2 - r() * s * 0.2, py); }
    else if (kind === 1) { g.moveTo(px, y - s / 2 + r() * s * 0.2); g.lineTo(px, y + s / 2 - r() * s * 0.2); }
    else if (kind === 2) { const rr = s * (0.12 + r() * 0.1); g.moveTo(px + rr, py); g.arc(px, py, rr, 0, Math.PI * 2); }
    else if (kind === 3) { g.moveTo(px - s * 0.3, py + s * 0.25); g.quadraticCurveTo(px, py - s * 0.45, px + s * 0.3, py + s * 0.25); }
    else { g.moveTo(px - s * 0.25, py - s * 0.25); g.lineTo(px + s * 0.25, py + s * 0.25); }
  }
  g.stroke();
  if (r() < 0.5) { g.beginPath(); g.arc(x + (r() - 0.5) * s * 0.5, y + (r() - 0.5) * s * 0.5, s * 0.06, 0, 7); g.fill(); }
}

// зерно камня/бумаги: шум в половинном размере, растянутый на всю картинку
function grain(g, w, h, alpha, tint = 1) {
  const n = document.createElement('canvas');
  n.width = w / 2; n.height = h / 2;
  const ng = n.getContext('2d');
  const img = ng.createImageData(n.width, n.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const v = 128 + (Math.random() - 0.5) * 70; d[i] = v; d[i + 1] = v; d[i + 2] = v * tint; d[i + 3] = alpha; }
  ng.putImageData(img, 0, 0);
  g.drawImage(n, 0, 0, w, h);
}
const roundRect = (g, x, y, rw, rh, r) => { // свой roundRect: у старых WebView (iOS 15) его нет
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + rw, y, x + rw, y + rh, r); g.arcTo(x + rw, y + rh, x, y + rh, r);
  g.arcTo(x, y + rh, x, y, r); g.arcTo(x, y, x + rw, y, r); g.closePath();
};

let rbArt = null;
let rbP = null;
function robinArt() {
  return (rbP ||= oneByOne([() => poneglyph('stone'), () => poneglyph('glow'), glyphRing, flowerBitmap])
    .then(([slab, glow, ring, flower]) => (rbArt = { slab, glow, ring, flower })));
}

// Понеглиф 460×690 (карта ×2,3): тёмно-красный камень, рамка, строки знаков. glow — те же знаки голубым светом на прозрачном.
function poneglyph(kind) {
  const K = 2.3, w = 200 * K, h = 300 * K;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (kind === 'stone') {
    const grd = g.createLinearGradient(0, 0, w, h);
    grd.addColorStop(0, '#6a2f2c'); grd.addColorStop(0.5, '#4a1e20'); grd.addColorStop(1, '#2c1016');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    grain(g, w, h, 50, 0.92);
    for (let k = 0; k < 140; k++) {
      g.fillStyle = Math.random() < 0.6 ? `rgba(20,6,8,${rnd(0.1, 0.32)})` : `rgba(255,210,200,${rnd(0.05, 0.14)})`;
      g.beginPath(); g.arc(rnd(0, w), rnd(0, h), rnd(0.6, 3.4), 0, 7); g.fill();
    }
    const vig = g.createRadialGradient(w / 2, h * 0.42, 0, w / 2, h * 0.42, h * 0.62);
    vig.addColorStop(0, 'rgba(255,220,210,.1)'); vig.addColorStop(0.5, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,.5)');
    g.fillStyle = vig; g.fillRect(0, 0, w, h);
  }
  const { top, h: rh, n } = RB_ROWS;
  const draw = (color, dx, lw) => {
    const r = seeded(7331);
    g.save();
    g.setTransform(K, 0, 0, K, dx * K, dx * K);
    g.strokeStyle = color; g.fillStyle = color; g.lineCap = 'round'; g.lineJoin = 'round';
    if (kind === 'stone') { g.lineWidth = 1.8; roundRect(g, 10, 10, 180, 280, 6); g.stroke(); g.lineWidth = 0.8; roundRect(g, 16, 16, 168, 268, 4); g.stroke(); }
    g.lineWidth = lw;
    for (let row = 0; row < n; row++) {
      for (let col = 0; col < 6; col++) glyph(g, 38 + col * 24.8, top + rh * (row + 0.5), 17, r);
    }
    g.restore();
  };
  if (kind === 'stone') {
    // высеченные знаки: светлый край сверху-слева, тёмный снизу-справа
    draw('rgba(255,215,205,.2)', -0.6, 1.6);
    draw('rgba(12,3,5,.6)', 0.7, 1.6);
    draw('rgba(40,12,14,.95)', 0, 1.5);
    return blobUrl(c, 'image/jpeg', 0.86);
  }
  g.shadowColor = '#38d6ff'; g.shadowBlur = 9;
  draw('#8ff0ff', 0, 1.9);
  g.shadowBlur = 0;
  draw('rgba(240,255,255,.9)', 0, 0.7);
  return blobUrl(c, 'image/png');
}

// Кольцо знаков 640×640: два тонких круга, между ними — знаки по кругу, свет фиолетово-голубой.
function glyphRing() {
  const S = 640, cx = S / 2;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const g = c.getContext('2d');
  const r = seeded(4242);
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.shadowColor = '#8a6bff'; g.shadowBlur = 10;
  g.strokeStyle = 'rgba(190,170,255,.75)'; g.lineWidth = 2;
  g.beginPath(); g.arc(cx, cx, 304, 0, 7); g.stroke();
  g.beginPath(); g.arc(cx, cx, 252, 0, 7); g.stroke();
  g.setLineDash([3, 9]); g.beginPath(); g.arc(cx, cx, 238, 0, 7); g.stroke(); g.setLineDash([]);
  g.strokeStyle = 'rgba(170,235,255,.9)'; g.fillStyle = 'rgba(170,235,255,.9)'; g.lineWidth = 2.2;
  const N = 30;
  for (let k = 0; k < N; k++) {
    const a = k / N * Math.PI * 2;
    g.save(); g.translate(cx + Math.cos(a) * 278, cx + Math.sin(a) * 278); g.rotate(a + Math.PI / 2);
    glyph(g, 0, 0, 30, r);
    g.restore();
  }
  return blobUrl(c, 'image/png');
}

// Цветок 96×96: пять розово-сиреневых лепестков и жёлтая серединка.
function flowerBitmap() {
  const c = document.createElement('canvas');
  c.width = 96; c.height = 96;
  const g = c.getContext('2d');
  g.translate(48, 48);
  for (let k = 0; k < 5; k++) {
    g.save(); g.rotate(k / 5 * Math.PI * 2);
    const grd = g.createLinearGradient(0, -6, 0, -44);
    grd.addColorStop(0, '#c48cff'); grd.addColorStop(1, '#ffc4e1');
    g.fillStyle = grd;
    g.beginPath(); g.ellipse(0, -24, 13, 21, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(120,60,170,.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -8); g.lineTo(0, -38); g.stroke();
    g.restore();
  }
  const mid = g.createRadialGradient(0, 0, 0, 0, 0, 10);
  mid.addColorStop(0, '#fff6c4'); mid.addColorStop(1, '#ffb84a');
  g.fillStyle = mid; g.beginPath(); g.arc(0, 0, 9, 0, 7); g.fill();
  return blobUrl(c, 'image/png');
}

let nmArt = null;
let nmP = null;
function namiArt() {
  return (nmP ||= oneByOne([seaChart, () => stormCloud(false), () => stormCloud(true)]).then(([chart, cloud, cloudLit]) => (nmArt = { chart, cloud, cloudLit })));
}

// Морская карта 460×690 (карта ×2,3): старая бумага, сетка, острова с береговыми линиями, роза ветров, подпись UWU.
// Крестик и маршрут — не здесь, а поверх, в SVG сцены (их место каждый раз своё).
function seaChart() {
  const K = 2.3, w = 200 * K, h = 300 * K;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, w, h);
  grd.addColorStop(0, '#efdfb6'); grd.addColorStop(0.55, '#dcc290'); grd.addColorStop(1, '#c7a368');
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
  grain(g, w, h, 34, 0.8);
  for (let k = 0; k < 10; k++) { // пятна
    const x = rnd(0, w), y = rnd(0, h), r = rnd(20, 70);
    const st = g.createRadialGradient(x, y, 0, x, y, r);
    st.addColorStop(0, `rgba(140,90,40,${rnd(0.05, 0.12)})`); st.addColorStop(1, 'rgba(140,90,40,0)');
    g.fillStyle = st; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.save();
  g.setTransform(K, 0, 0, K, 0, 0);
  g.strokeStyle = 'rgba(110,70,30,.18)'; g.lineWidth = 0.6;
  for (let x = 25; x < 200; x += 25) { g.beginPath(); g.moveTo(x, 12); g.lineTo(x, 288); g.stroke(); }
  for (let y = 25; y < 300; y += 25) { g.beginPath(); g.moveTo(12, y); g.lineTo(188, y); g.stroke(); }
  const r = seeded(1717);
  const island = (cx, cy, rx, ry) => {
    const pts = Array.from({ length: 14 }, (_, k) => {
      const a = k / 14 * Math.PI * 2, f = 0.75 + r() * 0.4;
      return [cx + Math.cos(a) * rx * f, cy + Math.sin(a) * ry * f];
    });
    const path = () => {
      g.beginPath();
      const m = (i) => [(pts[i][0] + pts[(i + 1) % 14][0]) / 2, (pts[i][1] + pts[(i + 1) % 14][1]) / 2];
      g.moveTo(...m(13));
      for (let i = 0; i < 14; i++) g.quadraticCurveTo(pts[i][0], pts[i][1], ...m(i));
      g.closePath();
    };
    for (const [sc, a] of [[1.32, 0.12], [1.16, 0.22]]) { // линии воды вокруг берега
      g.save(); g.translate(cx, cy); g.scale(sc, sc); g.translate(-cx, -cy);
      g.strokeStyle = `rgba(70,90,110,${a})`; g.lineWidth = 0.8 / sc; path(); g.stroke(); g.restore();
    }
    path(); g.fillStyle = 'rgba(150,160,100,.55)'; g.fill();
    g.strokeStyle = '#6b4520'; g.lineWidth = 1.2; g.stroke();
  };
  island(44, 226, 26, 18);
  island(156, 206, 17, 25);
  island(66, 104, 15, 10);
  island(150, 262, 10, 7);
  // роза ветров в углу
  g.translate(160, 50);
  for (let k = 0; k < 8; k++) {
    g.save(); g.rotate(k * Math.PI / 4);
    const len = k % 2 ? 11 : 19;
    g.beginPath(); g.moveTo(0, -len); g.lineTo(3.2, 0); g.lineTo(0, 0); g.closePath(); g.fillStyle = '#7a2a1a'; g.fill();
    g.beginPath(); g.moveTo(0, -len); g.lineTo(-3.2, 0); g.lineTo(0, 0); g.closePath(); g.fillStyle = '#ead6a8'; g.fill();
    g.strokeStyle = '#5a3418'; g.lineWidth = 0.5; g.beginPath(); g.moveTo(0, -len); g.lineTo(3.2, 0); g.lineTo(-3.2, 0); g.closePath(); g.stroke();
    g.restore();
  }
  g.strokeStyle = '#5a3418'; g.lineWidth = 0.7; g.beginPath(); g.arc(0, 0, 14, 0, 7); g.stroke();
  g.setTransform(K, 0, 0, K, 0, 0);
  // рамка и подпись
  g.strokeStyle = '#6b4520'; g.lineWidth = 1.6; roundRect(g, 8, 8, 184, 284, 3); g.stroke();
  g.lineWidth = 0.6; roundRect(g, 12, 12, 176, 276, 2); g.stroke();
  g.fillStyle = '#6b3a1a'; g.font = 'italic 700 15px Georgia, serif'; g.textAlign = 'center';
  if ('letterSpacing' in g) g.letterSpacing = '5px';
  g.fillText('UWU', 102, 281);
  g.restore();
  // обгоревшие края
  const vig = g.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, h * 0.66);
  vig.addColorStop(0, 'rgba(90,50,15,0)'); vig.addColorStop(1, 'rgba(90,50,15,.5)');
  g.fillStyle = vig; g.fillRect(0, 0, w, h);
  return blobUrl(c, 'image/jpeg', 0.86);
}

// Грозовая туча 420×210: клубы из кругов, сверху светлее. lit — та же туча, подсвеченная молнией изнутри.
function stormCloud(lit) {
  const c = document.createElement('canvas');
  c.width = 420; c.height = 210;
  const g = c.getContext('2d');
  const r = seeded(99);
  const puffs = Array.from({ length: 17 }, (_, k) => {
    const u = k / 16, x = 70 + u * 280 + (r() - 0.5) * 24;
    const mid = 1 - Math.abs(u - 0.5) * 1.5;
    // клуб целиком внутри картинки, иначе край тучи срезан ровной линией
    return [x, 128 - mid * 40 + (r() - 0.5) * 22, Math.min(26 + mid * 34 + r() * 14, x - 4, 416 - x)];
  });
  const body = g.createLinearGradient(0, 40, 0, 190);
  body.addColorStop(0, lit ? '#9fb2dd' : '#3f4c6c'); body.addColorStop(1, lit ? '#3e4d78' : '#121a2c');
  g.fillStyle = body;
  for (const [x, y, rr] of puffs) { g.beginPath(); g.arc(x, y, rr, 0, 7); g.fill(); }
  g.beginPath(); g.ellipse(210, 152, 150, 22, 0, 0, Math.PI * 2); g.fill(); // дно тучи — сплющенный овал: края круглые, без среза
  g.globalCompositeOperation = 'source-atop';
  if (lit) {
    const glow = g.createRadialGradient(210, 150, 0, 210, 150, 170);
    glow.addColorStop(0, 'rgba(255,248,200,.95)'); glow.addColorStop(0.5, 'rgba(200,220,255,.4)'); glow.addColorStop(1, 'rgba(160,190,255,0)');
    g.fillStyle = glow; g.fillRect(0, 0, 420, 210);
  } else {
    for (const [x, y, rr] of puffs) { // светлый верх у каждого клуба
      const hi = g.createRadialGradient(x - rr * 0.3, y - rr * 0.5, 0, x, y, rr);
      hi.addColorStop(0, 'rgba(150,165,200,.35)'); hi.addColorStop(1, 'rgba(150,165,200,0)');
      g.fillStyle = hi; g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
  }
  return blobUrl(c, 'image/png');
}

// Сцена непрозрачная: интерфейс и живой фон под ней не рисуем, пока она открыта (это самое дорогое на слабых телефонах).
// общий счётчик с fx: сцена может играть внутри открытия пака, страница вернётся, когда закроется последняя
function cover(on) { fx.sceneCover(on); }

// Сердце в рамке 100×92 (как у SVG viewBox -4 -4 108 100).
const HEART = 'M50 88C22 68 2 50 2 28C2 12 14 2 28 2C38 2 46 8 50 16C54 8 62 2 72 2C86 2 98 12 98 28C98 50 78 68 50 88Z';

// Змея: хвост под картой справа, тело идёт вокруг карты (снизу, слева, сверху) волнами,
// у правого верхнего угла шея поднимается, голова поворачивается и смотрит на карту сверху.
function snakeGeometry() {
  const cx = 100, cy = 150, rx = 124, ry = 168;
  let pts = [];
  const A = 0.42 * Math.PI, B = 1.62 * Math.PI;
  for (let i = 0; i <= 120; i++) { const a = A + (B - A) * i / 120; pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]); }
  const bez = (p0, p1, p2, p3, n) => {
    for (let i = 1; i <= n; i++) {
      const u = i / n, v = 1 - u, k0 = v * v * v, k1 = 3 * v * v * u, k2 = 3 * v * u * u, k3 = u * u * u;
      pts.push([k0 * p0[0] + k1 * p1[0] + k2 * p2[0] + k3 * p3[0], k0 * p0[1] + k1 * p1[1] + k2 * p2[1] + k3 * p3[1]]);
    }
  };
  const E = pts.at(-1);
  const N2 = [E[0] + 80, E[1] - 42];
  bez(E, [E[0] + 40, E[1] + 18], [E[0] + 86, E[1] + 6], N2, 30);           // шея поднимается справа от карты
  bez(N2, [N2[0] - 2, N2[1] - 24], [N2[0] - 18, N2[1] - 33], [N2[0] - 38, N2[1] - 30], 16); // и загибается к карте

  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const arc = (ps) => { const s = [0]; for (let i = 1; i < ps.length; i++) s.push(s[i - 1] + Math.hypot(ps[i][0] - ps[i - 1][0], ps[i][1] - ps[i - 1][1])); return s; };
  const normals = (ps) => ps.map((_, i) => {
    const a = ps[Math.max(0, i - 1)], b = ps[Math.min(ps.length - 1, i + 1)];
    let nx = -(b[1] - a[1]), ny = b[0] - a[0];
    const l = Math.hypot(nx, ny) || 1; return [nx / l, ny / l];
  });
  // волны по телу: змея ползёт, а не лежит кольцом; к хвосту и к шее волны гаснут
  let s = arc(pts), total = s.at(-1), nn = normals(pts);
  pts = pts.map(([x, y], i) => {
    const t = s[i] / total;
    const amp = 6.5 * smooth(0.03, 0.2, t) * (1 - smooth(0.62, 0.74, t));
    const o = amp * Math.sin(t * Math.PI * 2 * 5.5);
    return [x + nn[i][0] * o, y + nn[i][1] * o];
  });
  s = arc(pts); total = s.at(-1); nn = normals(pts);
  const width = (t) => 1.4 + 12.6 * smooth(0, 0.38, t) - 2.6 * smooth(0.78, 1, t);
  const L = [], R = [], S = [];
  pts.forEach(([x, y], i) => {
    const w = width(s[i] / total) / 2, [nx, ny] = nn[i];
    L.push([x + nx * w, y + ny * w]); R.push([x - nx * w, y - ny * w]); S.push([x + nx * w * 0.5, y + ny * w * 0.5]);
  });
  // чешуя: ромбики по хребту, через каждые ~7 единиц длины
  let scales = '';
  for (let d = 10, i = 0; d < total - 4; d += 7) {
    while (s[i + 1] < d) i++;
    const t = d / total, w = width(t);
    if (w < 4.5) continue;
    const [x, y] = pts[i], [nx, ny] = nn[i], tx = ny, ty = -nx; // вдоль тела
    const l = 3.1, h = w * 0.24;
    scales += `M${f1(x - tx * l)} ${f1(y - ty * l)}L${f1(x + nx * h)} ${f1(y + ny * h)}L${f1(x + tx * l)} ${f1(y + ty * l)}L${f1(x - nx * h)} ${f1(y - ny * h)}Z`;
  }
  const line = (ps) => 'M' + ps.map(([x, y]) => `${f1(x)} ${f1(y)}`).join('L');
  const end = pts.at(-1), prev = pts.at(-4);
  return {
    center: line(pts),
    body: line(L) + 'L' + R.reverse().map(([x, y]) => `${f1(x)} ${f1(y)}`).join('L') + 'Z',
    shine: line(S.slice(8)),
    scales,
    end: [f1(end[0]), f1(end[1])],
    angle: f1(Math.atan2(end[1] - prev[1], end[0] - prev[0]) * 180 / Math.PI),
  };
}

// Осколки: K лучей из точки удара + кольцо → K треугольников у центра и K кусков до краёв.
// Каждый осколок — элемент размером со свой кусок (а не с всю карту), чтобы видеокарте было легко.
function shatter(K, P = [100 + rnd(-8, 8), 140 + rnd(-8, 8)]) {
  const base = rnd(0, Math.PI * 2);
  const ang = Array.from({ length: K }, (_, k) => base + (k + rnd(-0.27, 0.27)) * (Math.PI * 2 / K));
  const ring = ang.map((a) => { const r = rnd(44, 70); return [P[0] + Math.cos(a) * r, P[1] + Math.sin(a) * r]; });
  const far = ang.map((a) => [P[0] + Math.cos(a) * 420, P[1] + Math.sin(a) * 420]);
  const edge = ang.map((a) => {
    const c = Math.cos(a), s = Math.sin(a);
    const t = Math.min(c > 0 ? (W - P[0]) / c : c < 0 ? -P[0] / c : 1e9, s > 0 ? (H - P[1]) / s : s < 0 ? -P[1] / s : 1e9);
    return [P[0] + c * t, P[1] + s * t];
  });
  const list = [];
  const add = (poly, inner) => {
    const pts = clipRect(poly);
    if (pts.length < 3) return;
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = Math.max(0, Math.min(...xs) - 0.5), x1 = Math.min(W, Math.max(...xs) + 0.5);
    const y0 = Math.max(0, Math.min(...ys) - 0.5), y1 = Math.min(H, Math.max(...ys) + 0.5);
    const w = x1 - x0, h = y1 - y0;
    const cx = xs.reduce((a, b) => a + b, 0) / xs.length, cy = ys.reduce((a, b) => a + b, 0) / ys.length;
    let dx = cx - P[0], dy = cy - P[1];
    const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    const dist = inner ? rnd(150, 230) : rnd(70, 130);
    const style = [
      `left:${f1(x0 / W * 100)}%`, `top:${f1(y0 / H * 100)}%`, `width:${f1(w / W * 100)}%`, `height:${f1(h / H * 100)}%`,
      `--bs:${f1(W / w * 100)}% ${f1(H / h * 100)}%`,
      `--bp:${w < W - 0.1 ? f1(x0 / (W - w) * 100) : 0}% ${h < H - 0.1 ? f1(y0 / (H - h) * 100) : 0}%`,
      `--cp:polygon(${pts.map(([x, y]) => `${f1((x - x0) / w * 100)}% ${f1((y - y0) / h * 100)}%`).join(',')})`,
      `--tx:${Math.round(dx * dist)}px`, `--ty:${Math.round(dy * dist + (inner ? 30 : rnd(120, 190)))}px`,
      `--rot:${Math.round(rnd(25, 95) * (Math.random() < 0.5 ? -1 : 1))}deg`,
      `--s:${inner ? 1.3 : f1(rnd(0.75, 0.95))}`, `--t:${inner ? f1(rnd(0.5, 0.65)) : f1(rnd(0.8, 1.05))}s`,
    ];
    list.push({ style: style.join(';'), x: cx, y: cy }); // x, y — середина куска в единицах карты
  };
  for (let k = 0; k < K; k++) {
    const n = (k + 1) % K;
    add([P, ring[k], ring[n]], true);
    add([ring[k], far[k], far[n], ring[n]], false);
  }
  // трещины: сначала лучи из точки удара, потом кольцо
  // трещина — ломаная: середины отрезков чуть сдвинуты поперёк
  const jag = (a, b, n, amp) => {
    let d = '';
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    for (let i = 1; i <= n; i++) {
      const u = i / n, o = i < n ? rnd(-amp, amp) : 0;
      d += `L${f1(a[0] + (b[0] - a[0]) * u + nx * o)} ${f1(a[1] + (b[1] - a[1]) * u + ny * o)}`;
    }
    return d;
  };
  const M = (p) => `M${f1(p[0])} ${f1(p[1])}`;
  const spokes = ang.map((_, k) => M(P) + jag(P, ring[k], 3, 3.5) + jag(ring[k], edge[k], 5, 5));
  const rim = ring.map((p, k) => M(p) + jag(p, ring[(k + 1) % K], 3, 3));
  const path = (d, delay) => `<path class="g ck" d="${d}" pathLength="1" style="--d:${delay}s"/><path class="c ck" d="${d}" pathLength="1" style="--d:${delay}s"/>`;
  const cracks = spokes.map((d, k) => path(d, f1(k * 0.015))).join('') + rim.map((d, k) => path(d, f1(0.1 + k * 0.02))).join('');
  return { P, list, cracks };
}

// Обрезка многоугольника прямоугольником карты (Сазерленд — Ходжман).
function clipRect(poly) {
  const edges = [
    (p) => p[0] >= 0, (p) => p[0] <= W, (p) => p[1] >= 0, (p) => p[1] <= H,
  ];
  const cut = [
    (a, b) => { const t = (0 - a[0]) / (b[0] - a[0]); return [0, a[1] + (b[1] - a[1]) * t]; },
    (a, b) => { const t = (W - a[0]) / (b[0] - a[0]); return [W, a[1] + (b[1] - a[1]) * t]; },
    (a, b) => { const t = (0 - a[1]) / (b[1] - a[1]); return [a[0] + (b[0] - a[0]) * t, 0]; },
    (a, b) => { const t = (H - a[1]) / (b[1] - a[1]); return [a[0] + (b[0] - a[0]) * t, H]; },
  ];
  let out = poly;
  for (let e = 0; e < 4; e++) {
    const inp = out; out = [];
    for (let i = 0; i < inp.length; i++) {
      const a = inp[i], b = inp[(i + 1) % inp.length];
      const ia = edges[e](a), ib = edges[e](b);
      if (ia) out.push(a);
      if (ia !== ib) out.push(cut[e](a, b));
    }
  }
  return out;
}

// Молнии королевской воли: от карты к краям экрана, ломаные. Экран — 0..100 по обеим осям.
function hakiBolts(n) {
  let out = '';
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + rnd(-0.4, 0.4);
    let x = 50, y = 44, d = `M${x} ${y}`;
    const steps = 14;
    for (let s = 1; s <= steps; s++) {
      const r = 4 + (s / steps) * 80;
      x = 50 + Math.cos(a) * r + rnd(-3.5, 3.5);
      y = 44 + Math.sin(a) * r * 1.15 + rnd(-3.5, 3.5);
      d += `L${f1(x)} ${f1(y)}`;
      if ((s === 4 || s === 8) && Math.random() < 0.75) { // ответвление
        const b = a + rnd(-0.9, 0.9);
        d += `M${f1(x)} ${f1(y)}L${f1(x + Math.cos(b) * 12 + rnd(-3, 3))} ${f1(y + Math.sin(b) * 14 + rnd(-3, 3))}M${f1(x)} ${f1(y)}`;
      }
    }
    out += `<path class="r" d="${d}"/><path class="k" d="${d}"/>`;
  }
  return out;
}

// Готовые картинки для сцены: камень с гравировкой и два сердца. Рисуются один раз (в фоне, вскоре после старта игры),
// потом в сцене только двигаются — видеокарте не нужно ничего рисовать в момент удара.
let art = null;
let artP = null;
function sceneArt() {
  return (artP ||= oneByOne([stoneBitmap, () => heartBitmap('line'), () => heartBitmap('fill')]).then(([stone, heartLine, heartFill]) => (art = { stone, heartLine, heartFill })));
}

// Камень 460×690 (карта ×2,3): серый шум, крапины, прожилки, свет к центру, гравировка (рамка, змея-кольцо, сердце, UWU).
function stoneBitmap() {
  const K = 2.3, w = 200 * K, h = 300 * K;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, w, h);
  grd.addColorStop(0, '#9a929c'); grd.addColorStop(0.55, '#77707b'); grd.addColorStop(1, '#58525e');
  g.fillStyle = grd; g.fillRect(0, 0, w, h);
  // зерно — в половинном размере и растянуть: крупнее и мягче, как у камня
  const n = document.createElement('canvas');
  n.width = w / 2; n.height = h / 2;
  const ng = n.getContext('2d');
  const img = ng.createImageData(n.width, n.height), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const v = 128 + (Math.random() - 0.5) * 70; d[i] = d[i + 1] = v; d[i + 2] = v * 1.04; d[i + 3] = 46; }
  ng.putImageData(img, 0, 0);
  g.drawImage(n, 0, 0, w, h);
  for (let k = 0; k < 160; k++) {
    g.fillStyle = Math.random() < 0.55 ? `rgba(28,24,32,${rnd(0.08, 0.3)})` : `rgba(225,220,230,${rnd(0.06, 0.2)})`;
    g.beginPath(); g.arc(rnd(0, w), rnd(0, h), rnd(0.6, 3.6), 0, 7); g.fill();
  }
  g.lineWidth = 1.4;
  for (let k = 0; k < 7; k++) { // прожилки
    g.strokeStyle = `rgba(40,36,46,${rnd(0.14, 0.28)})`;
    let x = rnd(0, w), y = rnd(0, h);
    g.beginPath(); g.moveTo(x, y);
    for (let s = 0; s < 8; s++) { x += rnd(-50, 50); y += rnd(-50, 50); g.lineTo(x, y); }
    g.stroke();
  }
  const vig = g.createRadialGradient(w / 2, h * 0.42, 0, w / 2, h * 0.42, h * 0.62);
  vig.addColorStop(0, 'rgba(255,255,255,.12)'); vig.addColorStop(0.5, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,.45)');
  g.fillStyle = vig; g.fillRect(0, 0, w, h);
  // гравировка: светлый край сверху-слева, тёмный снизу-справа, сам рисунок — тёмно-серый
  const heart = new Path2D('M100 168C78 152 66 140 66 125C66 114 74 107 83 107C90 107 96 111 100 117C104 111 110 107 117 107C126 107 134 114 134 125C134 140 122 152 100 168Z');
  const head = new Path2D('M88 74c5-6 16-7 23-1c-6 7-17 7-23 1z');
  const motif = (color, dx) => {
    g.save();
    g.setTransform(K, 0, 0, K, dx * K, dx * K);
    g.strokeStyle = color; g.fillStyle = color;
    const rr = (x, y, rw, rh, r, lw) => { // свой roundRect: у старых WebView (iOS 15) его нет
      g.lineWidth = lw; g.beginPath();
      g.moveTo(x + r, y); g.arcTo(x + rw, y, x + rw, y + rh, r); g.arcTo(x + rw, y + rh, x, y + rh, r);
      g.arcTo(x, y + rh, x, y, r); g.arcTo(x, y, x + rw, y, r); g.closePath(); g.stroke();
    };
    rr(9, 9, 182, 282, 12, 2.2);
    rr(17, 17, 166, 266, 8, 1);
    g.lineWidth = 5; g.beginPath(); g.arc(100, 134, 60, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 1.6; g.fill(head); g.stroke(head);
    g.lineWidth = 3; g.stroke(heart);
    g.font = '700 22px Georgia, serif'; g.textAlign = 'center';
    if ('letterSpacing' in g) g.letterSpacing = '7px';
    g.fillText('UWU', 103, 254);
    g.restore();
  };
  motif('rgba(255,255,255,.26)', -0.8);
  motif('rgba(18,14,22,.55)', 0.9);
  motif('rgba(78,72,84,.95)', 0);
  return blobUrl(c, 'image/jpeg', 0.86);
}

// Сердце 216×200 (рамка HEART ×2): контур со свечением для волн или заливка со светом изнутри.
function heartBitmap(kind) {
  const c = document.createElement('canvas');
  c.width = 216; c.height = 200;
  const g = c.getContext('2d');
  g.setTransform(2, 0, 0, 2, 8, 8);
  const p = new Path2D(HEART);
  if (kind === 'line') {
    g.strokeStyle = '#ff7ab5'; g.lineWidth = 3.2; g.lineJoin = 'round';
    g.shadowColor = '#ff3d8f'; g.shadowBlur = 10;
    g.stroke(p); g.shadowBlur = 0; g.strokeStyle = 'rgba(255,240,248,.9)'; g.lineWidth = 1.1; g.stroke(p);
  } else {
    const r = g.createRadialGradient(50, 38, 0, 50, 42, 62);
    r.addColorStop(0, '#fff'); r.addColorStop(0.35, '#ffc2dc'); r.addColorStop(0.75, '#ff5fa2'); r.addColorStop(1, '#e8247a');
    g.fillStyle = r; g.fill(p);
  }
  return blobUrl(c, 'image/png');
}

// ================================================================ остальные Mythic: тематические сцены
// Ход как у Робин и Нами: темнота, по бокам проступает имя, сверху падает покров со своей текстурой и знаком
// героини и встаёт на место карты; вокруг собирается её рой (снежинки, бабочки, лепестки, звёзды…), знак
// разгорается, по покрову бегут трещины — раскрытие: покров разлетается кусками, рой — врассыпную, вспышка,
// под ним карта; подпись и реплика. Тема — данные: палитра, текстура покрова, знак, рой, акцент, имя, титул.
// Текстура рисуется в canvas один раз (prepare — пока открывается пак). Двигаются только transform и opacity.
// pal: [центр фона, край фона, акцент (подпись, свечение), имя слева, имя справа]
// У «световых» (Хистория, Люси, Основательница) в круге нет звезды: её лучи торчали из-за карты как кривые рамки рядом со столпом света.
// Хината, Сакура, Микаса, Хистория, Люси, Тацумаки в каноне несовершеннолетние или нарисованы детьми: их сцены — про
// способности, а арты этих карт — только без обнажёнки и откровенных поз (прежние откровенные удалены 08.11).
const TH = {
  'bleach-1': { names: ['Yoruichi', 'Shihoin'], title: $t('Богиня скорости'), quote: $t('Догонишь — тогда и поговорим'),
    pal: ['#2c1a45', '#0a0612', '#ffcf6b', '#ffe4a8', '#cfaaff'], tex: ['veins', '#120c1a', '#ffcf6b'], sigil: 'cateye', swarm: 'bolt', sw: '#ffe29a' , accent: 'bolt', poly: 4 },
  'bleach-5': { names: ['Rukia', 'Kuchiki'], title: $t('Тринадцатый отряд Готэя'), quote: $t('Танцуй, Содэ-но Сираюки'),
    pal: ['#13294a', '#040912', '#a9e4ff', '#e6f7ff', '#a7c8ff'], tex: ['ice', '#eef9ff', '#7fb3e0'], sigil: 'snowflake', swarm: 'snow', sw: '#eaf8ff' , accent: 'frost', poly: 6 },
  'jjk-2': { names: ['Mei Mei', 'Grade 1'], title: $t('Маг первого ранга'), quote: $t('У всего есть своя цена'),
    pal: ['#221f2c', '#060508', '#e8d29a', '#f2ead2', '#b3abc9'], tex: ['veins', '#100e16', '#bfa8ff'], sigil: 'crow', swarm: 'crow', sw: '#ece2c0' , accent: 'jabs', poly: 0 },
  'jjk-4': { names: ['Shoko', 'Ieiri'], title: $t('Целительница колледжа'), quote: $t('Лечить — моя работа'),
    pal: ['#0f3034', '#040c0e', '#8ff0dc', '#dafff7', '#a6dcff'], tex: ['glass', '#6fd8c8', '#0f3f45'], sigil: 'cross', swarm: 'mote', sw: '#a6f6e6' , accent: 'pulse', poly: 4 },
  'kny-1': { names: ['Mitsuri', 'Kanroji'], title: $t('Столп любви'), quote: $t('Сердце сильнее любого клинка'),
    pal: ['#45173a', '#11050e', '#ff9fd0', '#ffd8ec', '#bff59e'], tex: ['silk', '#ffc6e2', '#d95f9f'], sigil: 'swirl', swarm: 'petal', sw: '#ffbfdf' , accent: 'slash', poly: 5 },
  'kny-2': { names: ['Shinobu', 'Kocho'], title: $t('Столп насекомых'), quote: $t('Давай дружить'),
    pal: ['#2a1442', '#08040f', '#c9a6ff', '#ecdcff', '#93ece4'], tex: ['silk', '#cdb0ff', '#5e358f'], sigil: 'butterfly', swarm: 'butterfly', sw: '#c4a2ff' , accent: 'sting', poly: 6 },
  'csm-1': { names: ['Makima', 'Control'], title: $t('Демон контроля'), quote: $t('Всё идёт по моему плану'),
    pal: ['#3e0e14', '#0c0204', '#ff4d5a', '#ffd2d6', '#ffb974'], tex: ['veins', '#170507', '#ff4d5a'], sigil: 'rings', swarm: 'link', sw: '#ff7680' , accent: 'chains', poly: 0 },
  'csm-5': { names: ['Reze', 'Bomb'], title: $t('Девушка-бомба'), quote: $t('Может, сбежим вместе?'),
    pal: ['#33200f', '#0b0603', '#ff9a3c', '#ffe2c4', '#93e9e2'], tex: ['veins', '#19110c', '#ff9a3c'], sigil: 'pin', swarm: 'ember', sw: '#ffb860' , accent: 'blast', poly: 3 },
  'opm-2': { names: ['Fubuki', 'Blizzard'], title: $t('Адская метель'), quote: $t('Сила — в тех, кто рядом'),
    pal: ['#0f2823', '#030a08', '#6ff0c0', '#e0fff3', '#cdbcff'], tex: ['glass', '#5fe0b4', '#0d3a30'], sigil: 'spiral', swarm: 'snow', sw: '#b0ffdc' , accent: 'crush', poly: 0 },
  'ft-1': { names: ['Erza', 'Scarlet'], title: $t('Титания'), quote: $t('Упала — встань и иди дальше'),
    pal: ['#3d1515', '#0d0404', '#ff6b6b', '#ffdcdc', '#e8eef6'], tex: ['steel', '#d4dbe4', '#606a77'], sigil: 'swords', swarm: 'blade', sw: '#eef2f8' , accent: 'swords', poly: 8 },
  'naruto-2': { names: ['Hinata', 'Hyuga'], title: $t('Наследница клана Хьюга'), quote: $t('Я не отступлю от своих слов'),
    pal: ['#2a1f55', '#0a0716', '#c3b4ff', '#e9e0ff', '#a9d8ff'], tex: ['silk', '#ded4ff', '#7f6cd0'], sigil: 'eye', swarm: 'mote', sw: '#cdbfff' , accent: 'jabs', poly: 8 },
  'naruto-5': { names: ['Sakura', 'Haruno'], title: $t('Ученица Пятой Хокаге'), quote: $t('Я больше не та, кого надо защищать'),
    pal: ['#43172f', '#12060e', '#ff9cc8', '#ffd6e8', '#a8f0c4'], tex: ['stone', '#e7c2cf', '#8d6876'], sigil: 'diamond', swarm: 'rock', sw: '#f2a9c6' , accent: 'blast', poly: 4 },
  'aot-1': { names: ['Mikasa', 'Ackerman'], title: $t('Разведкорпус'), quote: $t('Этот мир жесток — и всё же прекрасен'),
    pal: ['#20262d', '#06080a', '#ff5f5f', '#e9eef4', '#ff9a9a'], tex: ['steel', '#c9d1db', '#5b6470'], sigil: 'wings', swarm: 'blade', sw: '#e3e9f0' , accent: 'slash', poly: 0 },
  'aot-3': { names: ['Historia', 'Reiss'], title: $t('Королева стен'), quote: $t('Я буду жить так, как решу сама'),
    pal: ['#3d3012', '#0d0904', '#ffd27a', '#fff2c9', '#d3e4ff'], tex: ['gold', '#fff1c0', '#a8721a'], sigil: 'sun', swarm: 'feather', sw: '#fff0c4' , accent: 'beam', poly: 0 },
  'ft-4': { names: ['Lucy', 'Heartfilia'], title: $t('Заклинательница звёзд'), quote: $t('Звёзды всегда со мной'),
    pal: ['#141c4a', '#04061a', '#ffd67a', '#fff2cc', '#bccbff'], tex: ['night', '#1c2b6e', '#0a1238'], sigil: 'constellation', swarm: 'key', sw: '#ffe08a' , accent: 'beam', poly: 0 },
  'opm-1': { names: ['Tatsumaki', 'Tornado'], title: $t('Ужасный торнадо'), quote: $t('Я справлюсь и одна'),
    pal: ['#0f2d1e', '#030b07', '#63f5a0', '#dbffea', '#93ffcb'], tex: ['stone', '#a9b8ae', '#46534a'], sigil: 'spiral', swarm: 'rock', sw: '#8fe8b4' , accent: 'crush', poly: 0 },
  // Mythic «Геншин Импакт» — свои сцены в scenes-genshin.js (LAZY выше), здесь их нет
  founder: { names: ['UWU', 'Founder'], title: $t('Первая в UWU'), quote: $t('Всё начинается с тебя'),
    pal: ['#3d1031', '#0b0410', '#ff6fb0', '#ffd3e8', '#7fe8ff'], tex: ['silk', '#ffb8d8', '#6b2f9a'], sigil: 'uwu', swarm: 'star', sw: '#ff9fd0' , accent: 'beam', poly: 0 },
};

// знак героини на покрове: SVG в единицах карты 200×300 (середина 100, 150), рисуется линиями
const SIGILS = {
  eye: '<path d="M38 150Q100 96 162 150Q100 204 38 150Z"/><circle cx="100" cy="150" r="21"/><circle cx="100" cy="150" r="7"/><path d="M38 150L16 138M38 150L14 158M162 150L184 138M162 150L186 158M66 126L54 102M134 126L146 102M66 174L56 196M134 174L144 196"/>',
  cateye: '<path d="M30 150Q64 124 98 150Q64 176 30 150Z"/><path d="M102 150Q136 124 170 150Q136 176 102 150Z"/><path class="f" d="M64 134Q71 150 64 166Q57 150 64 134Z"/><path class="f" d="M136 134Q143 150 136 166Q129 150 136 134Z"/>',
  blossom: [0, 1, 2, 3, 4].map((k) => `<path transform="rotate(${k * 72} 100 150)" d="M100 150C82 128 86 98 96 92L100 100L104 92C114 98 118 128 100 150Z"/>`).join('') + '<circle cx="100" cy="150" r="9"/>',
  snowflake: [0, 1, 2, 3, 4, 5].map((k) => `<path transform="rotate(${k * 60} 100 150)" d="M100 150V86M100 108L86 94M100 108L114 94M100 128L90 118M100 128L110 118"/>`).join(''),
  crow: '<path class="f" d="M34 140C60 116 82 120 100 134C118 120 140 116 166 140C144 134 128 138 116 150L104 178L96 178L84 150C72 138 56 134 34 140Z"/><path d="M100 134L108 124"/>',
  cross: '<path d="M86 100H114V136H150V164H114V200H86V164H50V136H86Z"/>',
  swirl: '<path d="' + (() => { let d = ''; for (let i = 0; i <= 120; i++) { const a = i / 120 * Math.PI * 6, r = 4 + i * 0.5; d += `${i ? 'L' : 'M'}${f1(100 + Math.cos(a) * r)} ${f1(150 + Math.sin(a) * r * 1.2)}`; } return d; })() + '"/>',
  butterfly: '<path d="M100 150C80 106 36 104 40 134C42 152 66 158 100 150Z"/><path d="M100 150C120 106 164 104 160 134C158 152 134 158 100 150Z"/><path d="M100 150C82 162 60 178 70 194C82 200 94 178 100 150Z"/><path d="M100 150C118 162 140 178 130 194C118 200 106 178 100 150Z"/><path d="M100 126V182M100 126L92 110M100 126L108 110"/>',
  wings: '<path d="M98 150C80 118 56 104 30 104C44 112 50 120 52 128C40 126 32 130 26 136C40 136 48 140 52 146C42 148 36 154 34 162C52 156 74 158 98 166Z"/><path class="f" d="M102 150C120 118 144 104 170 104C156 112 150 120 148 128C160 126 168 130 174 136C160 136 152 140 148 146C158 148 164 154 166 162C148 156 126 158 102 166Z"/>',
  sun: '<circle cx="100" cy="150" r="26"/>' + Array.from({ length: 12 }, (_, k) => `<path transform="rotate(${k * 30} 100 150)" d="M100 112V84"/>`).join(''),
  rings: '<circle cx="100" cy="150" r="48"/><circle cx="100" cy="150" r="36"/><circle cx="100" cy="150" r="24"/><circle cx="100" cy="150" r="12"/><circle class="f" cx="100" cy="150" r="4"/>',
  pin: '<circle cx="100" cy="128" r="28"/><path d="M100 156V196M86 196H114M100 156L126 176"/>',
  spiral: '<path d="M52 108H148M62 126H138M72 144H128M82 162H118M90 180H110M96 198H104"/>',
  diamond: '<path d="M100 98L136 150L100 202L64 150Z"/><path d="M100 122L118 150L100 178L82 150Z"/>',
  swords: '<path d="M58 92L142 208M142 92L58 208"/><path d="M70 120L86 108M130 120L114 108M76 196L64 210M124 196L136 210"/>',
  constellation: '<path d="M54 116L82 104L108 128L140 118L152 152L120 176L92 196"/>' + [[54, 116], [82, 104], [108, 128], [140, 118], [152, 152], [120, 176], [92, 196]].map(([x, y]) => `<circle class="f" cx="${x}" cy="${y}" r="4.5"/>`).join(''),
};
// рой: значки 24×24 цвета --sw
const MOTIF = {
  petal: '<path d="M12 3L13.6 6C18.5 8.4 18.2 15.5 12 22C5.8 15.5 5.5 8.4 10.4 6Z"/>',
  snow: '<path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M12 2V22M3.3 7L20.7 17M3.3 17L20.7 7M12 6L9.5 4M12 6L14.5 4M12 18L9.5 20M12 18L14.5 20"/>',
  butterfly: '<path d="M12 12C9 4 2 4 3 9C3.5 12 7 13 12 12ZM12 12C15 4 22 4 21 9C20.5 12 17 13 12 12ZM12 12C9 14 5 17 7 20C9 21 11 17 12 12ZM12 12C15 14 19 17 17 20C15 21 13 17 12 12Z"/>',
  crow: '<path d="M1 11C5 7 9 8 12 10.5C15 8 19 7 23 11C19 10.5 16.5 11.5 14.5 13.5L12 20L9.5 13.5C7.5 11.5 5 10.5 1 11Z"/>',
  star: '<path d="M12 2L14.6 9.1L22 9.3L16.1 13.9L18.3 21L12 16.8L5.7 21L7.9 13.9L2 9.3L9.4 9.1Z"/>',
  bolt: '<path d="M13.5 1L4.5 13.5H11L9 23L19.5 9.5H13L15.5 1Z"/>',
  feather: '<path d="M21 2C11 3 5 9 3.5 19.5L6 17.5C8.5 13.5 13 9.5 21 2ZM3.5 19.5L1.5 22.5"/>',
  blade: '<path d="M12 .5L13.6 15H10.4ZM7.5 15H16.5V16.8H7.5ZM11.1 16.8H12.9V23H11.1Z"/>',
  link: '<rect x="3.5" y="7.5" width="17" height="9" rx="4.5" fill="none" stroke="currentColor" stroke-width="2.8"/>',
  rock: '<path d="M5 8L11 3L19 6L21.5 14L14 21.5L4.5 18Z"/><path fill="#000" fill-opacity=".25" d="M11 3L19 6L21.5 14L13 12Z"/>',
  ember: '<path d="M12 2L15 12L12 22L9 12Z"/>',
  key: '<path fill-rule="evenodd" d="M8 2.5a5 5 0 1 0 0 10a5 5 0 1 0 0-10Zm0 2.8a2.2 2.2 0 1 1 0 4.4a2.2 2.2 0 1 1 0-4.4Z"/><path d="M11 10.6L21.5 21.1L19.6 23L18 21.4L16.4 23L14.8 21.4L16.4 19.8L9.4 12.8Z"/>',
  mote: '',
  drop: '<path d="M12 2.5C9.4 7.2 5.8 10.7 5.8 14.8a6.2 6.2 0 0 0 12.4 0C18.2 10.7 14.6 7.2 12 2.5Z"/>',
  leaf: '<path d="M20.5 3.5C11.5 3.6 4.5 8.6 4.5 16.3c0 1.5.3 2.8.9 3.9C6.6 14.8 10.4 10.5 15.6 8C11 11.2 8 15.3 6.9 20.9c1 .4 2.1.6 3.3.6C17.6 21.5 20.4 12 20.5 3.5Z"/>',
};
// покровы: текстуры в canvas 400×600, один раз на сочетание цветов
const TEXCACHE = new Map(), TEXURL = new Map(); // обещания картинок и готовые ссылки
function themeTexture([kind, c1, c2]) {
  const key = `${kind}|${c1}|${c2}`;
  if (TEXCACHE.has(key)) return TEXCACHE.get(key);
  const w = 400, h = 600, c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const rand = seeded(key.length * 977 + kind.charCodeAt(0));
  const noise = (n, a, col = '#fff') => { g.fillStyle = col; for (let i = 0; i < n; i++) { g.globalAlpha = rand() * a; g.fillRect(rand() * w, rand() * h, 1.6, 1.6); } g.globalAlpha = 1; };
  const grad = (stops, x0 = 0, y0 = 0, x1 = w, y1 = h) => { const gr = g.createLinearGradient(x0, y0, x1, y1); stops.forEach(([o, col]) => gr.addColorStop(o, col)); g.fillStyle = gr; g.fillRect(0, 0, w, h); };
  if (kind === 'silk') {
    grad([[0, c1], [1, c2]]);
    for (let i = 0; i < 16; i++) {
      const y = rand() * h * 1.2 - h * 0.1, amp = 20 + rand() * 60;
      g.beginPath(); g.moveTo(-20, y);
      g.bezierCurveTo(w * 0.3, y - amp, w * 0.6, y + amp, w + 20, y - amp * 0.4);
      g.lineWidth = 6 + rand() * 26; g.strokeStyle = rand() < 0.5 ? 'rgba(255,255,255,.13)' : 'rgba(40,10,60,.12)'; g.stroke();
    }
    noise(1800, 0.12);
  } else if (kind === 'ice') {
    grad([[0, c1], [0.55, '#bfe0f6'], [1, c2]]);
    for (let i = 0; i < 80; i++) {
      const x = rand() * w, y = rand() * h, r = 30 + rand() * 90;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rand() - 0.5) * r * 2, y + (rand() - 0.5) * r * 2); g.lineTo(x + (rand() - 0.5) * r * 2, y + (rand() - 0.5) * r * 2); g.closePath();
      g.fillStyle = rand() < 0.6 ? `rgba(255,255,255,${0.05 + rand() * 0.16})` : `rgba(70,130,190,${0.04 + rand() * 0.1})`; g.fill();
      if (rand() < 0.4) { g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1; g.stroke(); }
    }
    noise(2600, 0.5);
  } else if (kind === 'steel') {
    grad([[0, c1], [0.5, '#9aa4b1'], [1, c2]]);
    for (let y = 0; y < h; y += 1.5) { g.globalAlpha = 0.03 + rand() * 0.07; g.fillStyle = rand() < 0.5 ? '#fff' : '#000'; g.fillRect(0, y, w, 1); }
    g.globalAlpha = 1;
    for (let i = 0; i < 40; i++) { const x = rand() * w, y = rand() * h; g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 20 + rand() * 60, y + (rand() - 0.5) * 12); g.stroke(); }
    g.strokeStyle = 'rgba(20,24,30,.55)'; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10);
    g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 2; g.strokeRect(14, 14, w - 28, h - 28);
    for (const [x, y] of [[30, 30], [w - 30, 30], [30, h - 30], [w - 30, h - 30]]) { const r = g.createRadialGradient(x - 3, y - 3, 1, x, y, 9); r.addColorStop(0, '#fff'); r.addColorStop(1, '#4b535e'); g.fillStyle = r; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); }
  } else if (kind === 'gold') {
    grad([[0, c1], [0.35, '#f0c45e'], [0.7, c2], [1, '#f5d68a']]);
    for (let i = 0; i < 9; i++) { g.globalAlpha = 0.12 + rand() * 0.14; g.fillStyle = '#fffbe8'; g.save(); g.translate(rand() * w, 0); g.rotate(0.5); g.fillRect(0, -100, 14 + rand() * 40, h * 2); g.restore(); }
    g.globalAlpha = 1;
    g.strokeStyle = 'rgba(110,70,10,.6)'; g.lineWidth = 6; g.strokeRect(14, 14, w - 28, h - 28);
    g.strokeStyle = 'rgba(255,245,210,.7)'; g.lineWidth = 2; g.strokeRect(26, 26, w - 52, h - 52);
    noise(1400, 0.25);
  } else if (kind === 'veins') {
    g.fillStyle = c1; g.fillRect(0, 0, w, h);
    noise(2200, 0.06);
    g.shadowColor = c2; g.shadowBlur = 10; g.lineCap = 'round';
    for (let i = 0; i < 16; i++) {
      let x = rand() * w, y = rand() * h, a = rand() * 7;
      g.beginPath(); g.moveTo(x, y);
      for (let s = 0; s < 14; s++) { a += (rand() - 0.5) * 1.1; x += Math.cos(a) * 26; y += Math.sin(a) * 26; g.lineTo(x, y); }
      g.strokeStyle = c2; g.globalAlpha = 0.35 + rand() * 0.55; g.lineWidth = 0.8 + rand() * 2.4; g.stroke();
    }
    g.shadowBlur = 0; g.globalAlpha = 1;
    const sheen = g.createLinearGradient(0, 0, 0, h); sheen.addColorStop(0, 'rgba(255,255,255,.1)'); sheen.addColorStop(0.4, 'rgba(255,255,255,0)'); g.fillStyle = sheen; g.fillRect(0, 0, w, h);
  } else if (kind === 'glass') {
    grad([[0, c1], [1, c2]]);
    for (let i = 0; i < 14; i++) { g.globalAlpha = 0.05 + rand() * 0.14; g.fillStyle = '#fff'; g.save(); g.translate(rand() * w, rand() * h); g.rotate(-0.7); g.fillRect(-200, 0, 400, 2 + rand() * 16); g.restore(); }
    g.globalAlpha = 1;
    noise(2000, 0.18);
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 3; g.strokeRect(10, 10, w - 20, h - 20);
  } else if (kind === 'night') {
    grad([[0, c1], [1, c2]]);
    for (let i = 0; i < 5; i++) { const x = rand() * w, y = rand() * h, r = 80 + rand() * 140, n = g.createRadialGradient(x, y, 0, x, y, r); n.addColorStop(0, rand() < 0.5 ? 'rgba(160,110,255,.22)' : 'rgba(90,170,255,.2)'); n.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = n; g.fillRect(0, 0, w, h); }
    for (let i = 0; i < 220; i++) { const r = rand() * 1.6 + 0.3; g.globalAlpha = 0.35 + rand() * 0.65; g.fillStyle = '#fff'; g.beginPath(); g.arc(rand() * w, rand() * h, r, 0, 7); g.fill(); }
    g.globalAlpha = 1;
  } else { // stone
    grad([[0, c1], [0.6, '#8f8a92'], [1, c2]]);
    noise(5200, 0.22, '#000'); noise(2600, 0.2);
    g.strokeStyle = 'rgba(30,24,30,.35)'; g.lineWidth = 1.2;
    for (let i = 0; i < 12; i++) { let x = rand() * w, y = rand() * h; g.beginPath(); g.moveTo(x, y); for (let s = 0; s < 6; s++) { x += (rand() - 0.5) * 50; y += rand() * 40; g.lineTo(x, y); } g.stroke(); }
  }
  const url = blobUrl(c, 'image/jpeg', 0.86).then((u) => { TEXURL.set(key, u); return u; });
  TEXCACHE.set(key, url);
  return url;
}

// Ход сцены (~4 с до раскрытия, как у Ван-Пис):
// 0,3 с        — фон; вдали медленно идёт её «погода» (снежинки, лепестки, искры, перья, ключи…)
// 0,4–1,8 с    — на месте карты чертится магический круг: кольца, деления, многоугольник, её знаки по кругу; дальше он вращается
// 1,35–1,9 с   — сверху падает покров со своей текстурой и встаёт в круг; на нём линия за линией чертится её знак
// 2,3 с        — рой поднимается и кружит вокруг карты
// 2,55 / 3,2 / 3,75 с — три удара её силы (молнии, лёд, клинки, удары ладонью, уколы, цепи, мечи, давление, взрыв, свет, волны
//                исцеления), каждый сильнее прежнего: карта вздрагивает, на втором бегут трещины
// 3,45 с       — рой стягивается к карте, знак вспыхивает
// 4,1 с        — раскрытие: покров разлетается, круг вспыхивает и расходится, рой — врассыпную, вспышка, под ним карта
// дальше       — только теперь проступает имя по бокам; подпись и реплика; погода идёт дальше
const drawable = (svg) => svg.replace(/<(path|circle|rect)\b(?![^>]*class="f")/g, '<$1 class="dw" pathLength="1"');
const motifSvg = (kind, cls = '') => (kind === 'mote' ? `<i class="th-dot ${cls}"></i>` : `<svg class="${cls}" viewBox="0 0 24 24" fill="currentColor">${MOTIF[kind]}</svg>`);

// магический круг в рамке −100…100: внешние кольца, 48 делений, звёздный многоугольник, внутреннее кольцо, её знаки по кругу
function magicCircle(T) {
  const n = T.poly || 0, glyphs = n || 8;
  let ticks = '';
  for (let k = 0; k < 48; k++) { const a = (k / 48) * Math.PI * 2, r0 = k % 4 ? 88 : 84; ticks += `M${f1(Math.cos(a) * r0)} ${f1(Math.sin(a) * r0)}L${f1(Math.cos(a) * 92)} ${f1(Math.sin(a) * 92)}`; }
  let star = '';
  if (n >= 3) {
    // звезда {n/step}: если n и шаг не взаимно просты (6/2, 12/3), это несколько отдельных фигур — каждая своим контуром
    // шаг звезды: 12 → {12/5} (цельная двенадцатиконечная, не три квадрата-«рамки»), 8 → {8/3}, 6 → два треугольника, 5 → пентаграмма
    const step = n >= 11 ? 5 : n >= 7 ? 3 : n >= 5 ? 2 : 1, pts = Array.from({ length: n }, (_, k) => { const a = (k / n) * Math.PI * 2 - Math.PI / 2; return [Math.cos(a) * 74, Math.sin(a) * 74]; });
    const gcd = (a, b) => (b ? gcd(b, a % b) : a), parts = gcd(n, step), len = n / parts;
    let d = '';
    for (let q = 0; q < parts; q++) for (let s = 0; s <= len; s++) { const p = pts[(q + s * step) % n]; d += `${s ? 'L' : 'M'}${f1(p[0])} ${f1(p[1])}`; }
    star = `<path class="ln" d="${d}" pathLength="1" style="--o:.5s"/>`;
  } else {
    star = `<circle class="ln" r="66" pathLength="1" style="--o:.5s"/><circle class="ln thin" r="46" pathLength="1" style="--o:.62s"/>`;
  }
  const marks = Array.from({ length: glyphs }, (_, k) => {
    const a = (k / glyphs) * 360;
    return `<g class="gl" style="--k:${k}" transform="rotate(${f1(a)}) translate(0 -100) rotate(${f1(-a)}) translate(-7 -7) scale(.58)">${T.swarm === 'mote' ? '<circle cx="12" cy="12" r="5" fill="currentColor"/>' : MOTIF[T.swarm]}</g>`;
  }).join('');
  return `<div class="th-circle" aria-hidden="true"><svg viewBox="-112 -112 224 224">
    <g class="rot">
      <circle class="ln" r="96" pathLength="1" style="--o:0s"/><circle class="ln thin" r="92" pathLength="1" style="--o:.1s"/>
      <path class="ln thin" d="${ticks}" pathLength="1" style="--o:.25s"/>
      ${star}
      <circle class="ln thin" r="34" pathLength="1" style="--o:.75s"/>
      <g class="gls" fill="currentColor">${marks}</g>
    </g></svg></div>`;
}

// три удара силы: разметка в рамке карты (0…200 × 0…300) с запасом вокруг (−200…400 × −300…600); группы h1/h2/h3
function strikes(T, P) {
  const kind = T.accent, g = [[], [], []];
  const line = (h, d, cls = '') => g[h].push(`<path class="g ${cls}" d="${d}" pathLength="1"/><path class="c ${cls}" d="${d}" pathLength="1"/>`);
  const ring = (h, cx, cy, r, cls = '') => g[h].push(`<circle class="rg ${cls}" cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(r)}"/>`);
  const jag = (x0, y0, x1, y1, n, amp) => { let d = `M${f1(x0)} ${f1(y0)}`; for (let i = 1; i <= n; i++) { const u = i / n, o = i < n ? rnd(-amp, amp) : 0; d += `L${f1(x0 + (x1 - x0) * u + o)} ${f1(y0 + (y1 - y0) * u + o * 0.4)}`; } return d; };
  const radial = (h, count, r0, r1, spread = 0.25) => { for (let i = 0; i < count; i++) { const a = (i / count) * Math.PI * 2 + rnd(-spread, spread), c = Math.cos(a), s = Math.sin(a); line(h, `M${f1(100 + c * r0)} ${f1(150 + s * r0 * 1.3)}L${f1(100 + c * r1)} ${f1(150 + s * r1 * 1.3)}`); } };
  if (kind === 'bolt') {
    line(0, jag(-140 + rnd(0, 60), -280, 30, 60, 8, 22));
    line(1, jag(340 - rnd(0, 60), -280, 175, 90, 8, 22));
    line(2, jag(100 + rnd(-30, 30), -300, P[0], P[1], 10, 26), 'big');
  } else if (kind === 'slash') {
    line(0, 'M-70 30L270 230'); line(1, 'M270 40L-70 250');
    line(2, 'M-90 110L290 150', 'big'); line(2, 'M-90 175L290 200', 'big');
  } else if (kind === 'jabs') {
    radial(0, 4, 190, 75); radial(1, 8, 175, 70); radial(2, 16, 150, 62, 0.12);
  } else if (kind === 'sting') {
    line(0, `M330 -120L${f1(P[0] + 20)} ${f1(P[1] - 20)}`, 'thin');
    line(1, `M-140 360L${f1(P[0] - 18)} ${f1(P[1] + 16)}`, 'thin');
    for (const [x, y] of [[320, 420], [-120, -60], [100, -260]]) line(2, `M${x} ${y}L${f1(P[0])} ${f1(P[1])}`, 'thin');
  } else if (kind === 'chains') {
    line(0, 'M-120 -40L320 330', 'chain'); line(1, 'M320 -40L-120 330', 'chain');
    line(2, 'M-140 150L340 150', 'chain big'); ring(2, 100, 150, 170, 'chainring');
  } else if (kind === 'frost') {
    const spike = (h, a, len) => { const c = Math.cos(a), s = Math.sin(a), bx = 100 + c * 230, by = 150 + s * 300, tx = 100 + c * 95, ty = 150 + s * 120, nx = -s * 16, ny = c * 16;
      g[h].push(`<path class="sp" style="transform-origin:${f1(bx)}px ${f1(by)}px" d="M${f1(bx + nx)} ${f1(by + ny)}L${f1(tx + (bx - tx) * (1 - len))} ${f1(ty + (by - ty) * (1 - len))}L${f1(bx - nx)} ${f1(by - ny)}Z"/>`); };
    spike(0, -2.3, 1); spike(0, 0.7, 1);
    for (const a of [-0.8, 2.5, 1.7, -1.6]) spike(1, a + rnd(-0.2, 0.2), 1);
    for (let i = 0; i < 8; i++) spike(2, (i / 8) * Math.PI * 2 + 0.3, 1);
  } else if (kind === 'blast' || kind === 'pulse') {
    const soft = kind === 'pulse' ? ' soft' : '';
    ring(0, P[0], P[1], 60, 'out' + soft); ring(1, P[0], P[1], 90, 'out' + soft); ring(1, P[0], P[1], 60, 'out late' + soft);
    ring(2, P[0], P[1], 120, 'out big' + soft); ring(2, P[0], P[1], 80, 'out late' + soft);
    if (kind === 'blast') for (let i = 0; i < 5; i++) line(2, jag(P[0], P[1], P[0] + rnd(-160, 160), 520, 6, 14), 'ground');
  } else if (kind === 'crush') {
    ring(0, 100, 150, 230, 'in'); ring(1, 100, 150, 230, 'in'); ring(1, 100, 150, 290, 'in late');
    ring(2, 100, 150, 230, 'in big'); ring(2, 100, 150, 300, 'in late'); ring(2, 100, 150, 360, 'in later');
  }
  const svg = g.map((list, h) => (list.length ? `<g class="hh h${h + 1}">${list.join('')}</g>` : '')).join('');
  let dom = '';
  if (kind === 'swords') { // мечи кольцом летят к карте: 4, ещё 4, и все 8 разом
    let k = 0;
    for (const [h, count, off] of [[1, 4, 0.4], [2, 4, 1.18], [3, 8, 0]]) for (let i = 0; i < count; i++, k++) {
      const a = (i / count) * 360 + off * 57.3 + rnd(-6, 6);
      dom += `<i class="th-sw h${h}" style="--a:${f1(a)}deg;--k:${i}">${motifSvg('blade')}</i>`;
    }
  }
  if (kind === 'beam') dom += '<i class="th-beam h1"></i><i class="th-beam h2"></i><i class="th-beam h3"></i>';
  return `${svg ? `<svg class="th-fx th-${kind}" viewBox="-200 -300 600 900" preserveAspectRatio="none" aria-hidden="true">${svg}</svg>` : ''}${dom}`;
}

function themed(id, { cardHtml, label = 'Mythic', name = '', sub = '' }) {
  const T = TH[id];
  const lite = fx.lite;
  const shards = shatter(lite ? 5 : 7);
  const el = sceneRoot(`sc-th sw-${T.swarm} ac-${T.accent}`, label, name); // sw-/ac-: классы роя и удара (не th- — так называются части сцены)
  const [bg0, bg1, acc, k1, k2] = T.pal;
  el.style.cssText = `--bg0:${bg0};--bg1:${bg1};--acc:${acc};--k1:${k1};--k2:${k2};--sw:${T.sw};--slab:url(${TEXURL.get(T.tex.join('|')) || ''})`;
  // рой: стоит кольцом вдали → кружит → стягивается к краям карты → разлетается врассыпную
  const n = lite ? 9 : 18;
  const swarm = Array.from({ length: n }, (_, k) => {
    const a = (k / n) * Math.PI * 2 + rnd(-0.25, 0.25), cs = Math.cos(a), sn = Math.sin(a);
    const r0 = rnd(1.15, 1.9), r1 = rnd(0.62, 0.86), r2 = rnd(2.6, 3.6), s = rnd(0.7, 1.35);
    const f2 = (v) => v.toFixed(2); // смещения — в ширинах карты (CSS: calc(var(--cw) * …)), по высоте карта в 1,5 раза больше
    return `<i class="th-m" style="--x0:${f2(cs * r0)};--y0:${f2(sn * r0 * 1.5)};--x1:${f2(cs * r1)};--y1:${f2(sn * r1 * 1.5)};--x2:${f2(cs * r2)};--y2:${f2(sn * r2 * 1.5)};`
      + `--r0:${Math.round(rnd(-180, 180))}deg;--r1:${Math.round(rnd(-40, 40))}deg;--s:${f1(s)};--d:${f1(rnd(0, 0.5))}s;--t:${f1(rnd(0.9, 1.3))}s">${motifSvg(T.swarm)}</i>`;
  }).join('');
  // «погода» вдали: медленно падают её значки
  const wx = Array.from({ length: lite ? 6 : 14 }, () => `<i style="left:${f1(rnd(2, 96))}%;--t:${f1(rnd(7, 12))}s;--d:${f1(-rnd(0, 10))}s;--s:${f1(rnd(0.45, 0.95))};--r:${Math.round(rnd(-240, 240))}deg">${motifSvg(T.swarm)}</i>`).join('');
  const sigil = T.sigil === 'uwu' ? '<img class="th-logo" src="/visuals/logo-mark.webp" alt="" width="800" height="228">'
    : `<svg class="th-sigil-svg" viewBox="0 0 200 300" aria-hidden="true"><g class="glow">${SIGILS[T.sigil]}</g><g class="core">${drawable(SIGILS[T.sigil])}</g></svg>`;
  el.innerHTML = `
    <div class="sc-bg th-bg pre"></div>
    <div class="th-glow pre"></div>
    <div class="th-wx" aria-hidden="true">${wx}</div>
    ${kanjiCol(T.names[0], 'l latin', 0.9)}${kanjiCol(T.names[1], 'r latin', 1.2)}
    <div class="sc-stage">
      ${magicCircle(T)}
      <div class="th-swarm" aria-hidden="true">${swarm}</div>
      <div class="sc-shake th-shake pre">
        <div class="sc-card th-drop pre">
          ${frontHtml(cardHtml)}
          <div class="th-cover">
            <i class="sc-whole"></i>
            ${shards.list.map((s) => `<i class="sc-shard" style="${s.style}"></i>`).join('')}
            <div class="th-sigil">${sigil}</div>
            <svg class="th-cracks" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${shards.cracks}</svg>
          </div>
        </div>
        ${strikes(T, shards.P)}
      </div>
    </div>
    <div class="sc-flash"></div>
    ${textHtml({ label, name, sub, title: T.title, quote: T.quote })}`;
  return run(el, {
    boomAt: 4100,
    cues: [
      [300, 'soft', null, ['power', `${T.accent}:0`]],  // погода, круг начинает чертиться — вступление её силы
      [1000, 'light'],
      [1900, 'heavy', 'landed', 'slam'],                // покров встал в круг, знак чертится
      [2300, 'light', 'orbit'],                         // рой кружит
      [2550, 'medium', 'h1', ['power', `${T.accent}:1`]], // первый удар — звук её силы: лёд, молния, цепи…
      [3200, 'heavy', 'h2', ['power', `${T.accent}:2`]],  // второй — бегут трещины
      [3220, 'rigid', 'crack', 'crack'],
      [3450, 'light', 'gather'],                        // рой стягивается
      [3600, 'medium', 'charge', 'charge'],             // знак вспыхивает
      [3750, 'heavy', 'h3', ['power', `${T.accent}:3`]],  // третий, самый сильный
    ],
  });
}
// Сцена Legendary (fx.legendReveal) в цвете её аниме: фон после разрыва страницы (bg — середина и даль),
// второй цвет лучей (ray) и «погода» — значки её мира медленно падают, покачиваясь (wx, цвет c).
// Золото Legendary (вспышка, облачко, корона, табличка, искры) остаётся.
const LG_LOOK = {
  onepiece: { bg: ['#7c2a1a', '#2a0d12'], ray: '#ffb199', wx: 'drop', c: '#a8e6ff' }, // морские брызги
  naruto: { bg: ['#7d3c0e', '#2a1206'], ray: '#ffc27a', wx: 'leaf', c: '#9fe07a' }, // листья Конохи
  bleach: { bg: ['#25365f', '#0a0f22'], ray: '#bcd0ff', wx: 'butterfly', c: '#d6deff' }, // бабочки-проводники
  jjk: { bg: ['#34277c', '#0e0a28'], ray: '#b9adff', wx: 'ember', c: '#b7a8ff' }, // проклятая энергия
  kny: { bg: ['#155e57', '#05201d'], ray: '#9ff0e2', wx: 'petal', c: '#d4b3ff' }, // глициния
  aot: { bg: ['#4c3c25', '#16100a'], ray: '#f2dfb8', wx: 'feather', c: '#f4eddc' }, // крылья свободы
  csm: { bg: ['#701b1b', '#220707'], ray: '#ffab8f', wx: 'ember', c: '#ff9a6b' }, // искры
  opm: { bg: ['#6e5410', '#211806'], ray: '#ffe08a', wx: 'rock', c: '#e3d6bb' }, // обломки после боя
  ft: { bg: ['#6c2037', '#200a12'], ray: '#ffb3c9', wx: 'star', c: '#ffc7dc' }, // искры магии
  genshin: { bg: ['#1d4f7c', '#08182b'], ray: '#bfe6ff', wx: 'star', c: '#ffe9a8' }, // звёзды молитвы
  special: { bg: ['#6f2a5c', '#22091c'], ray: '#ffb3de', wx: 'star', c: '#ffc1e3' },
};
export function legendLook(verse) {
  const L = LG_LOOK[verse];
  return L ? { ...L, svg: motifSvg(L.wx) } : null;
}

for (const id of Object.keys(TH)) {
  SCENES[id] = (opts) => themed(id, opts);
  ART[id] = () => themeTexture(TH[id].tex);
}
