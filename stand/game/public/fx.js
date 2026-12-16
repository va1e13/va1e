// Визуальные эффекты: живой фон, появление текста и чисел, открытие наборов, большой ревил редких карт.
// Ничего не знает об игре: app.js передаёт готовый HTML и цвета.

import { sfx, duck } from '/sound.js';
import { $t, locale } from '/i18n.js';
import { createBackdrop, burstRun, hexes } from '/bg-draw.js';
import { alignTiming, pickEnds, canAlign, keyEnds } from '/anim-align.js';

export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Вибрация: игрок выключает её в настройках (хранится в телефоне).
export let vibro = (() => { try { return localStorage.getItem('uwuVibro') !== 'off'; } catch { return true; } })();
export function setVibro(on) { vibro = !!on; try { localStorage.setItem('uwuVibro', on ? 'on' : 'off'); } catch {} }
// Все вибрации игры — только через эти две функции: они слушаются переключателя «Вибрация» в настройках
// (бой и сцены Mythic раньше звали Telegram напрямую и вибрировали при выключенной).
export const haptic = (kind) => { if (!vibro) return; try { window.Telegram?.WebApp?.HapticFeedback?.impactOccurred(kind); } catch {} };
export function notifyHaptic(type) { if (!vibro) return; try { window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred(type); } catch {} }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Частота кадров экрана (26.11.2026). Быстрое движение рассчитано на глаз по экрану ПК (165 кадров в секунду), а на
// телефоне кадров 60: то, что за кадр проходит втрое больший путь, выглядит рывками, даже когда ни один кадр не потерян
// (вылет карты из пака с вращением, сжатие карты в ребро). Такие движения берут спокойный вариант, пока экран не
// показал себя быстрым: calmMotion(). Мерим один раз после запуска по самым коротким промежуткам между кадрами — так
// подтормаживание загрузки не делает быстрый экран «медленным». В Telegram на iPhone страница получает 60 кадров и на
// экранах 120 Гц.
let screenHz = 60;
setTimeout(() => {
  const dts = [];
  let last = 0;
  const tick = (t) => {
    if (last) dts.push(t - last);
    last = t;
    if (dts.length < 40) requestAnimationFrame(tick);
    else { dts.sort((a, b) => a - b); if (dts[8] > 2) screenHz = 1000 / dts[8]; }
  };
  requestAnimationFrame(tick);
}, 1500);
export const calmMotion = () => screenHz < 100;

// Эффект остаётся видимым, даже если обработчик сразу заменил кнопку или экран.
export function pressFeedback(event) {
  if (reduced || event.defaultPrevented || !event.isTrusted) return;
  const target = event.target.closest?.('button, a[href], [data-a], .rv-wrap');
  if (!target || target.matches(':disabled, [aria-disabled="true"], [aria-busy="true"], [data-a="sheetBg"]') || target.closest('[inert]')) return;
  const bounds = target.getBoundingClientRect();
  const x = event.detail ? event.clientX : bounds.left + bounds.width / 2;
  const y = event.detail ? event.clientY : bounds.top + bounds.height / 2;
  const cue = document.createElement('i');
  cue.className = 'press-cue';
  cue.setAttribute('aria-hidden', 'true');
  cue.style.left = `${x}px`;
  cue.style.top = `${y}px`;
  document.body.append(cue);
  setTimeout(() => cue.remove(), 420);
}

export function upgradeFeedback(sheet, kind, previousStats) {
  const detail = sheet.querySelector('.detail');
  if (!detail) return;
  detail.classList.add('upgrade-pulse', kind === 'star' ? 'star-up' : 'level-up');
  if (!reduced) {
    const flash = document.createElement('i');
    flash.className = 'upgrade-flash';
    flash.setAttribute('aria-hidden', 'true');
    detail.querySelector('.card')?.append(flash);
    setTimeout(() => flash.remove(), 850);
  }
  const beautyBadge = detail.querySelector('.bt .card-number');
  if (beautyBadge) rollNumber(beautyBadge, Number(beautyBadge.dataset.value), { from: previousStats.beauty });
  for (const stat of detail.querySelectorAll('[data-card-stat]')) {
    const number = stat.querySelector('.card-number');
    const from = previousStats[stat.dataset.cardStat];
    const to = Number(number.dataset.value);
    const delta = to - from;
    if (!(delta > 0)) continue;
    animateNumber(number, from, to, 530);
    stat.classList.add('stat-improved');
    const row = stat.closest('.st-row');
    if (row) { row.style.setProperty('--p0', Math.min(1, from / 900).toFixed(3)); row.classList.remove('grow'); void row.offsetWidth; row.classList.add('grow'); }
    const gain = document.createElement('small');
    gain.className = 'stat-gain';
    gain.setAttribute('aria-hidden', 'true');
    gain.textContent = `+${delta}`;
    stat.append(gain);
    setTimeout(() => { gain.remove(); stat.classList.remove('stat-improved'); }, 1550);
  }
  setTimeout(() => detail.classList.remove('upgrade-pulse', 'star-up', 'level-up'), 1550);
}

export const RARITY_COLOR = {
  common: '#b9c1cc', rare: '#4a9eff', epic: '#a463f2', legendary: '#f5b938', mythic: '#ff4f6d',
};

// Порядок совпадает с ISLANDS на сервере.
const ISLAND_SCENES = [
  { id: 'rookie', light: '#ffd6a8' },
  { id: 'beach', light: '#ffe0bc' },
  { id: 'neon', light: '#9fdcff' },
  { id: 'sakura', light: '#ffadcf' },
  { id: 'ice', light: '#bfe8ff' },
  { id: 'oasis', light: '#ffc688' },
  { id: 'sky', light: '#d2ecff' },
  { id: 'olympus', light: '#ffe7a4' },
  { id: 'inferno', light: '#ff9d6b' }, // девятый остров (25.11.2026): роликов-петель и перелёта у него пока нет
  // острова 10–13 (26.11.2026): картинки, арены и подиумы нарисованы заново (islands-2026-11-26.md), роликов и перелёта нет
  { id: 'atlantis', light: '#8fe9ff' },
  { id: 'dragon', light: '#ffb07a' },
  { id: 'mirror', light: '#d9b8ff' },
  { id: 'throne', light: '#c4b4ff' },
];
export const islandScene = (i) => ISLAND_SCENES[i] ?? ISLAND_SCENES[0];
// Картинки островов (islands/<id>.webp и islands/sm) кэшируются у игроков навсегда по ?v=: остров, нарисованный заново, —
// со своей версией, остальные не перекачиваются (26.11.2026: 9–13 нарисованы в рисовке игры вместо временных,
// tools/prompts/islands-2026-11-26.md)
const ISLAND_V = { inferno: 4, atlantis: 4, dragon: 6, mirror: 7, throne: 4 }; // дракон и Зазеркалье — по замечаниям хозяина игры (ещё раз)
export const islandV = (id) => ISLAND_V[id] || 3;
const tintFor = (i) => hexes(['#f366a3', '#a572ca', islandScene(i).light]);

// ---------------------------------------------------------------- фон
// Ночное небо (луна, ленты света, лепестки, звёзды, кометы) рисует bg-draw.js. Где можно — в отдельном потоке:
// холсты отдаются Worker (transferControlToOffscreen), и главный поток ради фона кадров не делает. Каждый такой
// кадр заставлял браузер заодно пересчитывать все анимации интерфейса: в простое (×4 CPU, замер 08.11) арена
// держала 138 мс работы в секунду, лавка 214, профиль 238 — почти всё из-за фона. Нет Worker с холстом (iOS до 16.4)
// или поток не завёлся — тот же код рисует здесь, как раньше. Здесь — только решения, когда фону жить.
const BG = {
  call: null, worker: false, drawing: false, hold: false, idle: false, battle: false, fps: 30, liveUntil: 0,
  w: 0, h: 0, dpr: 0, target: tintFor(0), island: 0, gate: '',
};

// Полноэкранная сцена закрыла фон — не рисуем его зря (holdBackdrop(true) на время сцены, потом false).
let sceneEnd = -1e9; // когда закрылась последняя полноэкранная сцена (performance.now)
export function holdBackdrop(on) {
  if (BG.hold && !on) { sceneEnd = performance.now(); if (sceneWaiters.length) { clearTimeout(sceneWaitT); sceneWaitT = setTimeout(sceneFlush, SCENE_TAIL_MS + 50); } }
  BG.hold = !!on; syncGate();
}
// Идёт ли полноэкранная сцена (открытие набора, выпадение карты, сундук…) — или закончилась меньше 2 с назад: страница
// под ней только вернулась, карты летят в окно итога. На это время фоновые заготовки картинок (спрайты боя, стекло
// осколков) откладываются: см. prepareSprites в battle-fx.js.
const SCENE_TAIL_MS = 2000;
export const sceneOn = () => !!BG.hold || performance.now() - sceneEnd < SCENE_TAIL_MS;
// Позвать fn, когда сцена кончилась (sceneOn() стало ложью): сразу, если её нет. Вместо опроса таймером (battle-fx.js,
// prepareSprites — бой тоже держит «сцену», и опрос шёл весь бой)
const sceneWaiters = [];
let sceneWaitT = 0;
function sceneFlush() {
  if (sceneOn()) { if (!BG.hold) sceneWaitT = setTimeout(sceneFlush, 200); return; } // сцена началась снова — ждём её конца
  for (const fn of sceneWaiters.splice(0)) { try { fn(); } catch {} }
}
export function onSceneEnd(fn) { if (!sceneOn()) { fn(); return; } sceneWaiters.push(fn); if (!BG.hold) { clearTimeout(sceneWaitT); sceneWaitT = setTimeout(sceneFlush, SCENE_TAIL_MS + 50); } }
// Сколько кадров в секунду рисовать фон (по умолчанию 30). На экранах, где он почти весь закрыт картами
// (коллекция), хватает 15.
export function backdropFps(n) { if (BG.fps === n) return; BG.fps = n; BG.call?.('fps', n); }

// Телефон не должен греться, пока на экране ничего не происходит. Фон рисуется, только когда нужен:
// не под сценой, не в бою, не в свёрнутом приложении, не в покое (см. ниже); в лёгком режиме он вообще
// стоит и оживает на ~1,5 с при смене острова или вкладки. Сами кадры считает bg-draw.js — ему уходят флаги.
const gateNow = () => ({ hold: BG.hold || !!BG.full, idle: !!BG.idle, battle: BG.battle, hidden: document.hidden });
const gateKey = (g) => `${+g.hold}${+g.idle}${+g.battle}${+g.hidden}`;
function syncGate() {
  const g = gateNow();
  const key = gateKey(g);
  if (key === BG.gate) return;
  BG.gate = key;
  BG.call?.('gate', g);
}
function kickBackdrop(ms = 1500) { BG.liveUntil = Math.max(BG.liveUntil, performance.now() + ms); BG.call?.('kick', ms); }

// Тяжёлая работа с картинками — в поток фона (задачи JOBS в bg-draw.js). Ответ — результат или null:
// потока нет, он не завёлся или задача не вышла — тогда вызывающий делает то же сам.
export function offThread(name, ...a) { return BG.job ? BG.job(name, a) : Promise.resolve(null); }

// Покой: 20 с без касаний — бесконечные анимации и видео карт на паузе, фон замирает. Любое касание будит.
// Бой не трогаем: там анимации идут сами (автобой), а пока игрок думает, и так ничего не движется.
const IDLE_MS = 20000;
let idleTimer = 0, idleAt = 0, idlePaused = [];
// Продолжить вечную анимацию, которую сами остановили (покой, окно во весь экран). Только если она всё ещё стоит, а её элемент
// на странице: пока игра спала, экран мог собраться заново (закрылось окно, пришёл вызов или ход соперника, игру свернули
// посреди запроса), и play() у анимации убранного элемента запускал её снова — без элемента браузер ведёт её на главном потоке
// каждый кадр и заодно пересчитывает все остальные, на любом экране и до перезапуска игры (замер 30.11.2026, ×4 CPU: 13 →
// 240–800 мс работы в секунду). Снятая стилями анимация живого элемента («idle») тоже не оживает.
function animResume(a) { try { if (a.playState === 'paused' && a.effect?.target?.isConnected) a.play(); } catch {} }
function setIdle(on) {
  if (!!BG.idle === on) return;
  BG.idle = on;
  syncGate();
  document.documentElement.classList.toggle('idle', on);
  loopSync();
  if (on) {
    stopGyro();
    idlePaused = document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations === Infinity);
    for (const a of idlePaused) a.pause();
    for (const v of document.querySelectorAll('video[autoplay]')) v.pause();
  } else {
    idlePaused.forEach(animResume);
    idlePaused = [];
    if (settleMissed) settleSoon(); // экран собран во сне: его вечные анимации могли застрять на главном потоке (settle ниже)
    for (const v of document.querySelectorAll('video[autoplay]')) if (v._inView !== false && !underSheet(v)) v.play?.().catch(() => {});
    startGyro();
  }
}
// При прокрутке сразу несколько событий за кадр продлевают жизнь фона.
// Двигаем только срок. Один таймер при срабатывании проверит, сколько осталось.
function poke() {
  if (BG.idle) setIdle(false);
  idleAt = performance.now() + IDLE_MS;
  if (!idleTimer) idleTimer = setTimeout(checkIdle, IDLE_MS);
}
function checkIdle() {
  idleTimer = 0;
  const left = idleAt - performance.now();
  if (left > 0) idleTimer = setTimeout(checkIdle, Math.ceil(left));
  else if (BG.battle || document.hidden) poke();
  else setIdle(true);
}
export const isIdle = () => !!BG.idle;
// вечные анимации, которые листание вкладок держало на паузе у спрятанной страницы (app.js pvFreeze / pvThaw) — через animResume
export function resumeAnims(list) { list.forEach(animResume); }

// Под открытым окном (30.11.2026, хозяин игры: «не изменяя вида пофикси то что нагревает телефон в новых функциях»). Страница
// под окном обрезана (app.js, sheetUnder) и не видна, но её вечные анимации шли: под карточкой тянки — все украшения
// коллекции (139 анимаций), под путём наград — вся арена и живой фон. На iPhone ещё и ролики: наблюдатель видимости в движке
// Safari обрезку clip-path не учитывает (hq/tools/webkit/wk-io.mjs) — ролик острова или обложки под окном играл. Всё, чего за
// окном не видно, стоит, а когда окно уходит, продолжается с того места, где было бы без остановки: currentTime + сколько
// стояло, потом play() — тот же ход, что после сна (прежний startTime был бы точнее на кадр, но на iPhone этот путь не проверен).
// parts — корни страницы и край окна: ниже line этого корня не видно (line < 0 — не видно вовсе); full — окно закрыло
// экран целиком: живой фон стоит и не собирается; bgLine — край обычного окна во всю ширину: фон под ним обрезан.
// Частицы поднимаются выше своего места (auraSpark −120 px), свечение выходит за край — запас UNDER_PASS; частицы блоков из
// UNDER_FAR летают через весь блок: они стоят, только если ниже края весь блок.
const UNDER_PASS = 140, UNDER_FAR = '.island, .gacha-cover, .shop-fx, .verse-bg, .tm-stage';
const under = new Map(); // анимация → когда остановлена (performance.now)
let underParts = [];
// этот элемент страницы закрыт окном (ролики, карусель баннера)
export const underSheet = (el) => underParts.some(({ root, line }) => root.contains(el) && (line < 0 || el.getBoundingClientRect().top >= line));
export function pauseUnder(parts, full = false, bgLine = 0) {
  backdropUnder(full, bgLine);
  underParts = parts.filter((p) => p.root);
  if (reduced) return;
  const t = performance.now(), boxes = new Map();
  const box = (el) => { let b = boxes.get(el); if (!b) boxes.set(el, b = el.getBoundingClientRect()); return b; };
  const hidden = (el) => underParts.some(({ root, line }) => {
    if (!root.contains(el)) return false;
    if (line < 0) return true;
    const far = el.closest(UNDER_FAR), b = box(far || el), pass = far ? 0 : UNDER_PASS;
    return b.top - pass >= line || b.bottom + pass <= 0; // ниже края окна или прокручено выше экрана
  });
  for (const [a, t0] of under) if (!a.effect?.target?.isConnected || !hidden(a.effect.target)) underBack(a, t0, t); // край сдвинулся — что-то открылось
  // во сне всё и так стоит: закрытое окном просто не проснётся вместе с остальным
  if (BG.idle) idlePaused = idlePaused.filter((a) => { const el = a.effect?.target; if (!el?.isConnected || !hidden(el)) return true; under.set(a, t); return false; });
  for (const { root } of underParts) for (const a of root.getAnimations({ subtree: true })) {
    if (a.playState !== 'running' || under.has(a) || a.effect?.getTiming().iterations !== Infinity || !hidden(a.effect.target)) continue;
    under.set(a, t);
    a.pause();
  }
  underVideos();
}
export function resumeUnder() {
  backdropUnder(false, 0);
  if (!underParts.length && !under.size) return;
  underParts = [];
  const t = performance.now();
  for (const [a, t0] of under) underBack(a, t0, t);
  underVideos();
}
function underBack(a, t0, t) {
  under.delete(a);
  if (a.playState !== 'paused' || !a.effect?.target?.isConnected) return;
  try { if (a.currentTime !== null) a.currentTime += (t - t0) * a.playbackRate; } catch {}
  if (BG.idle) idlePaused.push(a); else animResume(a); // окно ушло во сне — пойдёт вместе со всеми, когда игра проснётся
}
function underVideos() {
  loopSync();
  for (const v of document.querySelectorAll('#app video[autoplay], #overlay .sheet-under video[autoplay]')) {
    if (underSheet(v)) v.pause();
    else if (v.paused && v._inView !== false && !BG.idle && !document.hidden) v.play().catch(() => {});
  }
}
function backdropUnder(full, line) {
  const w = BG.wrap;
  if (!w) return;
  if (!!BG.full !== full) { BG.full = full; w.classList.toggle('under', full); syncGate(); }
  const key = !full && line > 0 ? `${Math.ceil(line)} ${innerWidth} ${innerHeight}` : '';
  if ((BG.cut || '') === key) return;
  BG.cut = key;
  w.style.height = w.style.overflow = '';
  const h = key ? w.offsetHeight : 0; // холсты остаются в полный рост — меняется только обрезка
  for (const c of w.children) c.style.height = h ? `${h}px` : '';
  if (h) { w.style.height = `${Math.ceil(line)}px`; w.style.overflow = 'hidden'; }
}

// Игру свернули в Telegram (плашка внизу) — страница при этом считается видимой, поэтому усыпляем сами,
// как в покое. Развернули — будим.
// Свёрнутой игре голограмма карт не рисуется (07.12.2026, хозяин игры: «карта после того как разворачиваю какого то радужного
// цвета»). Telegram на iPhone через ~0,45 с после сворачивания снимает страницу картинкой, а при развороте ~0,7 с держит этот
// снимок поверх игры и растворяет за ~0,2 с. В снимке наложение color-dodge у .holo выжжено в разы сильнее экрана: косая полоса
// фиолетовая, розовая, жёлтая (запись 07.12: живая страница до сворачивания и после разворота чистая, радуга — только в
// застывшей картинке). Свернули — класс tg-min на <html> (fx.css: visibility: hidden; анимации голограммы те же — стоят и идут
// дальше вместе со всеми). Возвращают её «activated», касание и снова видимая страница (если Telegram «activated» не прислал);
// прокрутка только будит — она бывает и без человека, пока снимок ещё не снят. В setIdle не переносить: в покое экран на глазах.
let tgMin = false;
export function sleepNow() { clearTimeout(idleTimer); idleTimer = 0; tgMin = true; document.documentElement.classList.add('tg-min'); setIdle(true); }
export function wakeNow() {
  if (tgMin) { tgMin = false; document.documentElement.classList.remove('tg-min'); }
  poke();
}

// Смена вкладки — «нарезка кадра», как в манге: по экрану проходит косая полоса тушью. Только transform.
export function tabCut(dir = 1) {
  if (reduced || lite) return;
  const el = document.createElement('i'); // в body: страница после загрузки данных перерисовывает #app — полоса пропала бы
  el.className = 'tab-cut';
  el.setAttribute('aria-hidden', 'true');
  document.body.append(el);
  const from = dir > 0 ? 110 : -110;
  const a = el.animate([{ transform: `translateX(${from}vw) skewX(-14deg)` }, { transform: `translateX(${-from}vw) skewX(-14deg)` }],
    { duration: 360, easing: 'cubic-bezier(.4, 0, .3, 1)' });
  a.finished.then(() => el.remove(), () => el.remove());
}

// «На сцену!» → бой (16.11.2026, хозяин игры: «эффект нажатия: кнопка сжимается до 96%, свечение усиливается, затем плавный
// переход на арену»). Сжатие и свечение — стили (:active, а после нажатия — класс go у обёртки .fb-wrap: кнопка так и стоит
// нажатой). Здесь — переход: от кнопки расходится фиолетовая вспышка, экран темнеет, пока сервер собирает бой; covered —
// экран закрыт, out() — бой (заставка «vs» или босса — поверх, у них z-index выше) проступает из затемнения, cancel() — убрать
// сразу. Только transform и opacity; анимации снимаются до удаления элемента. «Меньше движения» — без перехода (null).
export function stageGo(btn) {
  if (reduced || !btn?.isConnected) return null;
  const wrap = btn.closest('.fb-wrap');
  wrap?.classList.add('go');
  const r = btn.getBoundingClientRect();
  const el = document.createElement('div'); // в body: render() после ответа сервера перерисует #app
  el.className = 'go-veil';
  el.setAttribute('aria-hidden', 'true');
  el.style.setProperty('--x', `${(r.left + r.width / 2).toFixed(1)}px`);
  el.style.setProperty('--y', `${(r.top + r.height / 2).toFixed(1)}px`);
  el.innerHTML = '<i class="go-dark"></i><i class="go-burst"></i>';
  document.body.append(el);
  const [dark, burst] = el.children, anims = [];
  const play = (node, frames, opts) => { const a = node.animate(frames, { fill: 'forwards', ...opts }); anims.push(a); return a; };
  const cover = play(dark, [{ opacity: 0 }, { opacity: 1 }], { duration: lite ? 200 : 300, delay: 60, easing: 'cubic-bezier(.45, 0, .55, 1)' });
  if (!lite) play(burst, [{ transform: 'scale(.2)', opacity: 0 }, { transform: 'scale(1.1)', opacity: 1, offset: .3 }, { transform: 'scale(5)', opacity: 0 }],
    { duration: 560, easing: 'cubic-bezier(.2, .6, .3, 1)' });
  let gone = false, leaving = false;
  const drop = () => { if (gone) return; gone = true; clearTimeout(guard); for (const a of anims) a.cancel(); el.remove(); wrap?.classList.remove('go'); };
  const h = {
    covered: cover.finished.then(() => {}, () => {}),
    out() { // с того места, где затемнение сейчас: при ошибке сервера оно могло не успеть закрыть экран
      if (gone || leaving) return;
      leaving = true;
      const from = +getComputedStyle(dark).opacity || 0;
      play(dark, [{ opacity: from }, { opacity: 0 }], { duration: lite ? 240 : 420, easing: 'ease-out' }).finished.then(drop, drop);
    },
    cancel: drop,
  };
  const guard = setTimeout(() => h.out(), 8000); // сервер молчит — экран не держим тёмным: бой откроется сам, когда придёт ответ
  return h;
}

// Вечная анимация, начавшаяся, пока вокруг доигрывали анимации появления (выезд страницы, раздача карт) или внутри
// раздела, который браузер ещё не рисовал (content-visibility в коллекции), остаётся на процессоре: стили пересчитываются
// каждый кадр, хотя анимация — только transform/opacity (замер в коллекции: 300 мс работы в секунду вместо 30).
// Лечится одним перезапуском (пауза и продолжение с того же места), когда страница доиграла появление.
// Перезапускаем только украшения без арта — псевдоэлементы, звёзды, значки: слой с картинкой при этом не пересобирается
// и не моргает. Каждую анимацию — не больше одного раза, в бою — никогда (там всё устроено без застревания).
let settleTimer = 0, settleTries = 0, settleMissed = false;
export function settleSoon() { clearTimeout(settleTimer); settleTries = 0; settleMissed = false; settleTimer = setTimeout(settle, 1200); }
function settle() {
  settleTimer = 0;
  if (reduced) return;
  if (BG.idle || document.hidden) { settleMissed = true; return; } // во сне не трогаем: проверим, когда игра проснётся
  // поверх — полноэкранная сцена: интерфейс под ней скрыт, свои анимации сцена перезапускает сама (scenes.js unstick).
  // Ждём, пока закроется: каждый getAnimations() — пересчёт стилей, посреди сцены это рывок
  if (coverN > 0) { settleTimer = setTimeout(settle, 800); return; }
  const all = document.getAnimations();
  // что-то конечное ещё доигрывает (кроме плавных переходов) — подождём, иначе перезапущенная снова застрянет
  if (all.some((a) => a.playState === 'running' && !(a instanceof CSSTransition) && a.effect?.getTiming().iterations !== Infinity) && ++settleTries < 8) {
    settleTimer = setTimeout(settle, 400);
    return;
  }
  for (const a of all) {
    if (a._settled || a.playState !== 'running' || a.effect?.getTiming().iterations !== Infinity) continue;
    const el = a.effect.target;
    if (!el || el.closest?.('#battle')) continue;
    if (!a.effect.pseudoElement && (el.matches('img, video, canvas') || el.querySelector('img, video, canvas'))) continue;
    a._settled = 1;
    a.pause(); a.play();
  }
}
// раздел коллекции показался на экране — его анимации только что начались
document.addEventListener('contentvisibilityautostatechange', (e) => { if (!e.skipped) settleSoon(); }, true);

// ---------------------------------------------------------------- живые картинки
// Картинка оживает роликом-петлёй поверх себя: остров на арене (islands/<id>.mp4 — волны, лепестки, огни), обложка
// баннера (banners/<id>.mp4 — дождь, лепестки, блики) и итог боя (visuals/result-*.mp4 — проводница моргает и машет).
// В ролике обложки и итога боя неподвижно всё, кроме настоящего движения: сама картинка стоит (иначе «дышащие» дома и
// ветки на телефоне читаются как тряска), поэтому включение ролика поверх неё не заметно. Остров на арене с 15.11.2026 —
// исходный ролик генератора целиком (ниже, у LOOP_ISLANDS). Как сняты и собраны — tools/prompts/motion.md.
// Разметка только называет ролик: <img data-loop="/…mp4" data-loop-class="…">. liveLoops() после каждой перерисовки
// (app.js: render, openSheet) берёт такие картинки под наблюдение; ролик создаётся, когда картинка показалась на экране,
// и кладётся сразу за ней. Роликов держим не больше LOOP_KEEP: тот же ролик переезжает в новую разметку как есть — без
// повторной загрузки и скачка (render() собирает страницу заново). Играет, только когда его видно: не в покое, не под
// сценой, не в свёрнутом приложении; на странице под боем — не играет, в окне поверх боя (итог) — играет.
// В лёгком режиме, при экономии трафика и «меньше движения» роликов нет — остаётся картинка.
// 14.11.2026: острова перерисованы, ролики сняты заново — Kling 4.0 по новым картинкам (tools/prompts/kling-loops.md).
// 15.11.2026 (хозяин игры: «поставь на острова исходные видосы килинга, а не твои обрезки»): ролик острова — исходный
// ролик Kling целиком, как у арен боя (сборка tools/motion-raw.py): движется всё, что двигал генератор; ролик только
// поставлен на место картинки, подогнан к ней по тону и замкнут наплывом. В первой сборке (tools/motion-live.py) из
// ролика бралось только движение — вода, кроны, ткань, огни, — а постройки и камни стояли картинкой.
// Сменил картинку острова — убери его id отсюда, пока не пересобран ролик: ролик снят по прежней картинке.
// Острова 9–13 (26.11.2026, хозяин игры: «и анимацию для островов сделай и переходы между островами которых не хватает»):
// ролики сняты Kling 4.0 по картинкам, нарисованным в тот же день (ISLAND_V), так же собраны; tools/prompts/kling-loops.md.
// Четыре из пяти (кроме Атлантиды) сняты с картинкой первым и последним кадром: облака, знамёна, осколки и дракон иначе
// уплывали за ролик, и на стыке петли двоились.
export const LOOP_ISLANDS = new Set(['rookie', 'beach', 'sakura', 'neon', 'oasis', 'ice', 'sky', 'olympus', 'inferno', 'atlantis', 'dragon', 'mirror', 'throne']);
// 15.11.2026: обложки баннеров нарисованы заново (tools/prompts/verse-kit.md), ролики сняты по новым картинкам - Kling 4.0,
// сборка tools/motion-live.py. Сменил обложку - убери верс отсюда, пока не пересобран ролик: в ролике стоит прежняя картинка.
// sxf - убранный верс: картинка и ролик прежние.
export const LOOP_BANNERS = new Set(['onepiece', 'naruto', 'bleach', 'jjk', 'kny', 'aot', 'csm', 'opm', 'ft', 'genshin', 'std', 'sxf']);
const LOOP_WAIT = 1600, LOOP_KEEP = 3; // первый ролик грузим не сразу: сначала игра
const loops = new Map(); // адрес ролика → { v, img, used }
let loopsReady = false, loopTimer = 0, loopTick = 0;
export const loopOff = () => lite || reduced || !!navigator.connection?.saveData;
const loopIO = 'IntersectionObserver' in window ? new IntersectionObserver((ents) => {
  for (const e of ents) {
    const img = e.target;
    if (!img.isConnected) { loopIO.unobserve(img); continue; }
    img._loopIn = e.isIntersecting && !offPage(img); // на спрятанной странице листания вкладок ролик не нужен (pageOff ниже)
    if (img._loopIn) loopAttach(img);
  }
  loopSync();
}) : null;
function loopAttach(img) {
  const src = img.dataset.loop;
  if (!src || loopOff()) return;
  let L = loops.get(src);
  if (!L) {
    const v = document.createElement('video');
    v.muted = true; v.defaultMuted = true; v.loop = true; v.playsInline = true; v.preload = 'auto'; v.disablePictureInPicture = true;
    for (const at of ['muted', 'playsinline', 'webkit-playsinline']) v.setAttribute(at, '');
    v.setAttribute('aria-hidden', 'true'); v.tabIndex = -1;
    v.addEventListener('playing', () => v.classList.add('on'), { once: true });
    v.addEventListener('error', () => { if (loops.get(src)?.v === v) loopDrop(src); }, { once: true }); // не загрузился — остаётся картинка
    // Браузер сам остановил ролик (наша пауза помечена v._hold): движок Safari в Playwright на конце петли перематывает
    // в начало и встаёт, iOS может остановить видео при прерывании звука. Если ролик должен играть — запускаем снова,
    // но не чаще трёх раз за 10 с (в режиме энергосбережения iOS запуск отклоняется — тогда остаётся картинка).
    const restart = () => {
      if (v._hold || !v.isConnected) return;
      const now = performance.now();
      v._kicks = (v._kicks || []).filter((t) => now - t < 10000);
      if (v._kicks.length >= 6) return;
      v._kicks.push(now);
      setTimeout(loopSync, 0);
    };
    v.addEventListener('pause', restart);
    v.addEventListener('ended', () => { v.currentTime = 0; restart(); });
    v.src = src;
    L = { v, img: null, used: 0 };
    loops.set(src, L);
    // лишние ролики (давно не показывались) — прочь: каждый держит декодер
    if (loops.size > LOOP_KEEP) [...loops.entries()].filter(([k, x]) => k !== src && !x.img?._loopIn).sort((x, y) => x[1].used - y[1].used).slice(0, loops.size - LOOP_KEEP).forEach(([k]) => loopDrop(k));
  }
  L.used = ++loopTick;
  // Окно поверх страницы держит ролик у себя (путь наград, 27.11.2026: живой текущий остров — тот же ролик, что на арене):
  // тихая перерисовка страницы под окном не забирает его обратно, пока картинка окна на экране. Окно закрылось — ролик
  // возвращается к картинке страницы (loopSync ниже, его зовёт closeSheet через liveLoops).
  if (L.img && L.img !== img && L.img.isConnected && L.img._loopIn && L.img.closest('#overlay') && !img.closest('#overlay')) return;
  L.img = img;
  L.v.className = `loop-video ${img.dataset.loopClass || ''}${L.v.classList.contains('on') ? ' on' : ''}`;
  if (L.v.previousElementSibling !== img) img.after(L.v);
}
function loopDrop(src) {
  const L = loops.get(src);
  if (!L) return;
  L.v._hold = true; L.v.pause(); L.v.removeAttribute('src'); L.v.load(); L.v.remove();
  loops.delete(src);
}
function loopSync() {
  stageSync();
  // картинка ролика ушла (закрыли окно, где он стоял), а та же картинка есть на экране — ролик переходит к ней; пока окно
  // открыто, к картинке страницы под ним не уходит (картинку окна просто пролистали — ролик стоит на паузе)
  const over = !!document.querySelector('#overlay .sheet');
  for (const [src, L] of loops) {
    if (L.img?.isConnected && L.img._loopIn) continue;
    const alt = [...document.querySelectorAll('img[data-loop]')].find((x) => x !== L.img && x.dataset.loop === src && x._loopIn && (!over || x.closest('#overlay')));
    if (alt) loopAttach(alt);
  }
  for (const L of loops.values()) {
    const v = L.v, shown = v.isConnected && L.img?.isConnected && L.img._loopIn;
    // страница под боем или сценой не видна; окно поверх них (итог боя) — видно
    const covered = (BG.battle || coverN > 0) && !v.closest('#overlay');
    if (shown && !covered && !BG.idle && !document.hidden && !underSheet(L.img)) { v._hold = false; if (v.paused) v.play().catch(() => {}); }
    else { v._hold = true; v.pause(); }
  }
}
// Живая арена боя (14.11.2026, хозяин игры: «сделай анимацию для всех островов и с меню и с боя»): ролик-петля той же
// сцены, что на картинке арены (battle/<id>.webp), — в нём движется только живое: вода, кроны, огни, цветы по краям;
// пол под картами стоит. Ролик — первый ребёнок #battle: рисуется поверх картинки сцены (#battle::before) и под
// затемнением (#battle::after), кадрирование то же — на всю площадь, от верхнего края (battle.css). Играет, пока бой
// на экране: под заставкой («vs», сцены) и в свёрнутой игре стоит. В лёгком режиме, при экономии трафика и «меньше
// движения» ролика нет — остаётся картинка. Не загрузился или не декодируется — тоже остаётся картинка.
// Это отступление от правила «пока игрок думает, в бою ничего не движется» — по слову хозяина игры; замер нагрузки —
// tools/prompts/kling-loops.md, «Нагрузка».
// арены боссов (Испытания): battle/boss-<id>.webp, -base.webp, .mp4 — app.js ставит их вместо арены острова
export const BOSS_STAGES = new Set(['doflamingo', 'itachi', 'aizen', 'sukuna', 'muzan', 'eren', 'aki', 'garou', 'zeref', 'tartaglia'].map((id) => 'boss-' + id));
// арены без ролика — только картинка (Тарталья, 04.12.2026: ролик Kling — за кредиты, по слову хозяина игры); снят ролик — убери id
const STILL_STAGES = new Set(['boss-tartaglia']);
// Арены 9–13 (26.11.2026) — ролик на весь кадр арены, как у Гароу, Сукуны, Дофламинго и Аки (вход Kling — арена 2:3 в
// кадре 9:16 с чёрными полосами): эти арены и стоят во весь кадр (блок ARENA27 в battle.css). Сменил картинку — убери id.
// Арены Бездны (04.12.2026, разбор Бездны, пункт 15): ролики Kling на весь кадр, как у арен 9–13; свой счёт ?v= — пересобрал
// ролик (или перерисовал арену и пересобрал) — подними номер
const ABYSS_LOOP_V = { 'abyss-isle': 1, 'abyss-pit': 1 };
// арена рейда новогоднего ивента (15.12.2026, хозяин игры: «анимируй эту арену в килинг 4.5 как все наши арены»): ролик
// Kling 4.5 на весь кадр, как у арен Бездны (tools/prompts/kling-loops.md, «Арена рейда»); свой счёт ?v= — пересобрал, подними
const NY_LOOP_V = { raid: 1 };
export const LOOP_STAGES = new Set(['rookie', 'beach', 'sakura', 'neon', 'oasis', 'ice', 'sky', 'olympus', 'inferno', 'atlantis', 'dragon', 'mirror', 'throne', ...[...BOSS_STAGES].filter((id) => !STILL_STAGES.has(id)), ...Object.keys(ABYSS_LOOP_V), ...Object.keys(NY_LOOP_V)]);
let stageV = null;
function stageSync() {
  const v = stageV;
  if (!v) return;
  if (v.isConnected && coverN === 0 && !document.hidden) { v._hold = false; if (v.paused) v.play().catch(() => {}); }
  else { v._hold = true; v.pause(); }
}
function stageDrop() {
  const v = stageV;
  if (!v) return;
  stageV = null;
  v._hold = true; v.pause(); v.removeAttribute('src'); v.load(); v.remove();
}
// root — #battle, id — остров; без аргументов — убрать ролик (бой закрыт)
export function stageLoop(root, id) {
  // арены боссов — свой счёт: первые их ролики (15.11.2026, забракованы) успели лечь в кэш под ?v=2
  const src = root && LOOP_STAGES.has(id) && !loopOff() ? `/battle/${id}.mp4?v=${ABYSS_LOOP_V[id] || NY_LOOP_V[id] || (id.startsWith('boss-') ? 4 : 2)}` : '';
  if (stageV && (stageV._src !== src || stageV.parentNode !== root)) stageDrop();
  if (!src || stageV) return;
  const v = document.createElement('video');
  v.muted = true; v.defaultMuted = true; v.loop = true; v.playsInline = true; v.preload = 'auto'; v.disablePictureInPicture = true;
  for (const at of ['muted', 'playsinline', 'webkit-playsinline']) v.setAttribute(at, '');
  v.setAttribute('aria-hidden', 'true'); v.tabIndex = -1;
  v.className = 'loop-video stage-video'; v._src = src;
  v.addEventListener('playing', () => v.classList.add('on'), { once: true });
  v.addEventListener('error', () => { if (stageV === v) stageDrop(); }, { once: true });
  const restart = () => { // браузер сам остановил ролик — как у роликов страницы (loopAttach)
    if (v._hold || !v.isConnected) return;
    const now = performance.now();
    v._kicks = (v._kicks || []).filter((t) => now - t < 10000);
    if (v._kicks.length >= 6) return;
    v._kicks.push(now);
    setTimeout(stageSync, 0);
  };
  v.addEventListener('pause', restart);
  v.addEventListener('ended', () => { v.currentTime = 0; restart(); });
  v.src = src;
  root.prepend(v);
  stageV = v;
  stageSync();
}
// вызывается после каждой перерисовки страницы и открытия окна (app.js)
export function liveLoops() {
  // сакура над шапкой поражения — картинки, которые пускает код (petalFall), а не ролик: идёт и без роликов (лёгкий режим, трафик)
  for (const h of document.querySelectorAll('[data-petals]')) if (!h._petals) { h._petals = 1; petalFall(h); }
  if (loopOff()) { for (const k of [...loops.keys()]) loopDrop(k); stageDrop(); return; }
  if (!loopsReady) {
    clearTimeout(loopTimer);
    loopTimer = setTimeout(() => { loopsReady = true; liveLoops(); }, LOOP_WAIT);
    return;
  }
  for (const img of document.querySelectorAll('img[data-loop]')) {
    if (img._loopSeen) continue;
    img._loopSeen = true;
    if (loopIO) loopIO.observe(img); else { img._loopIn = true; loopAttach(img); }
  }
  loopSync();
}

// Видео карт играет, только пока оно на экране (и не в покое). Новые ролики ловим наблюдателем за DOM.
const vio = 'IntersectionObserver' in window ? new IntersectionObserver((ents) => {
  for (const e of ents) {
    const v = e.target;
    if (!v.isConnected) { vio.unobserve(v); continue; }
    v._inView = e.isIntersecting && !offPage(v); // спрятанная страница листания вкладок лежит «на экране» (pageOff ниже)
    if (v._inView && !BG.idle && !underSheet(v)) v.play?.().catch(() => {});
    else v.pause();
  }
}) : null;
function watchVideo(v) { if (vio && !v._watched && v.autoplay) { v._watched = 1; vio.observe(v); } }
if (vio) {
  new MutationObserver((ms) => {
    for (const m of ms) {
      if ([...m.addedNodes].some((n) => n.nodeType === 1)) settleSoon(); // новые элементы, не текст счётчиков
      for (const n of m.addedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.tagName === 'VIDEO') watchVideo(n);
        else if (n.firstElementChild) for (const v of n.getElementsByTagName('video')) watchVideo(v);
      }
      // ушедшие со страницы — больше не наблюдаем (иначе наблюдатель держит их в памяти после каждой перерисовки)
      for (const n of m.removedNodes) {
        if (n.nodeType !== 1) continue;
        if (n.tagName === 'VIDEO') { vio.unobserve(n); n._watched = 0; }
        else if (n.firstElementChild) for (const v of n.getElementsByTagName('video')) { vio.unobserve(v); v._watched = 0; }
      }
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
}

// Страница листания вкладок, спрятанная нарисованной (10.12.2026; app.js pvHide, style.css [data-pv]): она лежит под главной
// на её месте, и наблюдатели видимости считают её ролики и картинки-петли «на экране». Пока страница спрятана или едет за
// пальцем, на ней ничего не играет (offPage в наблюдателях выше). Наблюдатель сам ничего не сообщит, когда страницу прячут
// или делают главной, — место её элементов не меняется; поэтому app.js зовёт pageOff (спрятали: ролики карт на паузу,
// петли отпускают картинки) и pageOn (стала главной: наблюдатели спрашиваются заново и сообщают, что на экране)
function offPage(el) { return !!el.closest?.('[data-pv]'); }
export function pageOff(root) {
  if (!root) return;
  for (const v of root.querySelectorAll('video')) if (v._watched) { v._inView = false; v.pause(); }
  for (const img of root.querySelectorAll('img[data-loop]')) img._loopIn = false;
  loopSync(); // ролики-петли этой страницы — на паузу (их ведёт loopSync: своя пауза помечена _hold)
}
export function pageOn(root) {
  if (!root) return;
  if (vio) for (const v of root.querySelectorAll('video')) if (v._watched) { vio.unobserve(v); vio.observe(v); }
  if (loopIO) for (const img of root.querySelectorAll('img[data-loop]')) if (img._loopSeen) { loopIO.unobserve(img); loopIO.observe(img); }
}

// Счётчик для проверки на телефоне (?perf=1, startapp=perf или 5 нажатий на проводницу в настройках):
// кадры в секунду, сколько бесконечных анимаций крутится, сколько видео играет, рисуется ли фон, покой.
let hud = null;
export function perfHud(on = !hud) {
  try { localStorage.setItem('uwuPerfHud', on ? '1' : ''); } catch {}
  if (!on) { hud?.el.remove(); clearInterval(hud?.timer); hud && (hud.stop = true); hud = null; return false; }
  if (hud) return true;
  const el = document.createElement('div');
  el.className = 'perf-hud';
  document.body.append(el);
  hud = { el, n: 0, stop: false };
  const count = () => { if (hud && !hud.stop) { hud.n++; requestAnimationFrame(count); } };
  requestAnimationFrame(count);
  hud.timer = setInterval(() => {
    const an = document.getAnimations().filter((a) => a.playState === 'running');
    const inf = an.filter((a) => a.effect?.getTiming().iterations === Infinity).length;
    const vids = [...document.querySelectorAll('video')].filter((v) => !v.paused).length;
    el.textContent = `${$t('{0} к/с · анимаций {1} (вечных {2}) · видео {3} · фон {4}{5}{6}', hud.n, an.length, inf, vids, BG.drawing ? (BG.worker ? $t('рисуется в потоке') : $t('рисуется')) : $t('стоит'), BG.idle ? $t(' · покой') : '', lite ? $t(' · лёгкие') : '')}`;
    hud.n = 0;
  }, 1000);
  return true;
}

// Размер фона: плотность пикселей не выше 1,5 (в лёгком режиме 1 — фон мягкий и так, без лишних пикселей).
function measureBackdrop() {
  const dpr = Math.min(window.devicePixelRatio || 1, lite ? 1 : 1.5);
  if (BG.dpr === dpr && BG.w === innerWidth && BG.h === innerHeight) return false;
  BG.dpr = dpr; BG.w = innerWidth; BG.h = innerHeight;
  return true;
}
function resizeBackdrop() { if (measureBackdrop()) BG.call?.('resize', BG.w, BG.h, BG.dpr); }

export function initBackdrop() {
  if (BG.wrap) return;
  // #bg — обёртка из двух холстов: снизу мягкий слой (пятна света, ореол луны, ленты, боке) в четверть разрешения,
  // его растягивает на экран видеочип при сборке кадра; сверху — звёзды, луна, кометы и лепестки на прозрачном.
  const wrap = BG.wrap = document.createElement('div');
  wrap.id = 'bg';
  wrap.setAttribute('aria-hidden', 'true');
  document.body.prepend(wrap);
  measureBackdrop();
  const canvases = () => {
    const soft = document.createElement('canvas');
    soft.className = 'bg-soft';
    const main = document.createElement('canvas');
    main.className = 'bg-main';
    wrap.replaceChildren(soft, main);
    return [soft, main];
  };
  const opts = () => ({
    w: BG.w, h: BG.h, dpr: BG.dpr, lite, reduced, fps: BG.fps, tint: BG.target,
    live: Math.max(0, BG.liveUntil - performance.now()), gate: gateNow(),
  });
  const onRun = (on) => { BG.drawing = on; };
  const here = (soft, main) => { // рисуем в главном потоке
    BG.worker = false;
    BG.gate = gateKey(gateNow());
    const bd = createBackdrop({ soft, main, ...opts(), onRun });
    BG.call = bd ? (m, ...a) => bd[m](...a) : null;
  };
  const [soft, main] = canvases();
  let worker = null;
  if (!reduced && typeof Worker === 'function' && soft.transferControlToOffscreen) {
    try {
      const os = soft.transferControlToOffscreen(), om = main.transferControlToOffscreen();
      worker = new Worker('/bg-draw.js', { type: 'module' });
      BG.gate = gateKey(gateNow());
      worker.postMessage(['init', { soft: os, main: om, ...opts() }], [os, om]);
    } catch { worker?.terminate(); worker = null; }
  }
  if (worker) {
    BG.worker = true;
    let state = 'wait', jobId = 0;
    const jobs = new Map();
    BG.job = (name, a = [], transfer = []) => new Promise((resolve) => {
      const id = ++jobId;
      jobs.set(id, resolve);
      setTimeout(() => { if (jobs.delete(id)) resolve(null); }, 10000); // поток завис — сделают без него
      worker.postMessage(['job', id, name, ...a], transfer);
    });
    // поток не завёлся (нет модулей в Worker, холст в потоке не рисует) — фон в главном потоке на новых холстах:
    // отданные потоку здесь уже не нарисовать
    const fail = () => {
      if (state === 'fail') return;
      state = 'fail';
      worker.terminate();
      BG.drawing = false;
      BG.job = null;
      for (const resolve of jobs.values()) resolve(null);
      jobs.clear();
      here(...canvases());
    };
    worker.onmessage = (e) => {
      const [m, v, r] = e.data;
      if (m === 'job') { const resolve = jobs.get(v); if (jobs.delete(v)) resolve(r); }
      else if (m === 'run') { if (state !== 'fail') BG.drawing = v; }
      else if (m === 'ready') state = 'ok';
      else if (m === 'fail') fail();
    };
    worker.onerror = (e) => { if (state === 'wait') { e.preventDefault?.(); fail(); } };
    BG.call = (m, ...a) => worker.postMessage([m, ...a]);
  } else {
    here(soft, main);
  }
  addEventListener('resize', () => { resizeBackdrop(); kickBackdrop(300); });
  addEventListener('pointermove', (e) => BG.call?.('pointer', e.clientX / (BG.w || 1), e.clientY / (BG.h || 1)), { passive: true });
  if (reduced) return;
  document.addEventListener('visibilitychange', () => { syncGate(); loopSync(); if (!document.hidden) { wakeNow(); if (settleMissed) settleSoon(); } });
  // касание и снова видимая страница возвращают и голограмму свёрнутой игры (wakeNow), если Telegram не прислал «activated»;
  // прокрутка только будит (см. sleepNow); прокрутка спрятанной соседней страницы листания вкладок (app.js pvWarm ставит её на
  // прежнее место) — не игрок: иначе её пересборка раз в 30 с не давала бы игре уснуть
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(ev, wakeNow, { passive: true, capture: true });
  addEventListener('scroll', (e) => { if (!e.target?.closest?.('[data-pv]')) poke(); }, { passive: true, capture: true });
  poke();
}

// Порыв ветра в сторону перехода и короткая вспышка света (смена вкладки, награда).
export function gust(dir = 1, glow = 0.6) {
  if (reduced) return;
  BG.liveUntil = Math.max(BG.liveUntil, performance.now() + 1500);
  BG.call?.('gust', dir, glow);
}

export function setBackdrop({ island, battle } = {}) {
  if (island !== undefined && island !== BG.island) {
    BG.island = island;
    BG.target = tintFor(island);
    BG.call?.('tint', BG.target, reduced);
  }
  if (battle !== undefined) {
    BG.battle = !!battle;
    document.body.classList.toggle('in-battle', BG.battle);
    loopSync();
    syncGate();
    poke(); // в бой и из боя — всегда бодрыми: покой с арены не должен остановить анимации боя
  }
  if (reduced) BG.call?.('drawOnce');
  else kickBackdrop(lite ? 2500 : 0);
}

// ---------------------------------------------------------------- текст и числа
// Разбивает текст элемента на слова (или буквы), не трогая вложенные значки и кнопки.
export function split(el, mode = 'words') {
  if (!el || el.dataset.split) return;
  el.dataset.split = '1';
  let n = 0;
  const walk = (node) => {
    for (const ch of [...node.childNodes]) {
      if (ch.nodeType === 3) {
        const parts = ch.textContent.split(/(\s+)/);
        // слова кладём в общую обёртку: иначе во flex-заголовке каждое станет отдельным элементом
        const frag = document.createElement('span');
        frag.className = 'ws';
        for (const p of parts) {
          if (!p) continue;
          if (/^\s+$/.test(p)) { frag.append(p); continue; }
          const s = document.createElement('span');
          s.className = 'w';
          if (mode === 'chars') { // буквы внутри слова, чтобы слово не переносилось посередине
            for (const L of p) {
              const c = document.createElement('span');
              c.className = 'ch';
              c.style.setProperty('--n', n++);
              c.textContent = L;
              s.append(c);
            }
          } else {
            s.style.setProperty('--n', n++);
            s.textContent = p;
          }
          frag.append(s);
        }
        if (ch.textContent.trim()) ch.replaceWith(frag);
      } else if (ch.nodeType === 1 && !/^(svg|button|input|img|video)$/i.test(ch.tagName)) {
        walk(ch);
      }
    }
  };
  walk(el);
}

// Плавно доводит число от старого значения до нового. Ключ — data-k, значение — data-v.
const shown = {};
function animateNumber(el, from, to, duration) {
  if (reduced || from === to) return;
  const start = performance.now();
  el.textContent = Math.round(from).toLocaleString(locale());
  const tick = (now) => {
    if (!el.isConnected) return;
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - (1 - progress) ** 3;
    el.textContent = Math.round(from + (to - from) * eased).toLocaleString(locale());
    if (progress < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// Число на карте прокручивается барабанами, как счётчик: каждая цифра останавливается чуть позже соседней справа.
// Без from катится от нуля. Неизменившиеся цифры стоят на месте.
const odoRun = new WeakMap(); // последний запуск барабанов на элементе: таймеры прежнего запуска новый не трогают
// Полоса цифр — от прежней цифры до новой, новая — последняя строка; полоса прижата к низу окошка (fx.css .odo-d) и едет
// вверх до сдвига 0. Вставшая цифра стоит без всякого сдвига, как обычный текст, и у всех цифр одинаково — поэтому они
// ровные сразу и при любом масштабе карты. До 26.11.2026 полоса была '01234567890123456789' и вставала сдвинутой на n
// строк: доля пикселя у каждой цифры своя, и одна стояла на пиксель выше или ниже соседних, пока её не подменяли
// неподвижной (хозяин игры: «8 навверху все равно», «а тут 1», «0 вниз уехал», «он сначала опущен потом встает на место»,
// «надо чтоб сразу ровно было»).
export function rollNumber(el, to, { from = 0, delay = 0 } = {}) {
  if (!el) return;
  if (to === undefined) to = Number(el.textContent.replace(/\D/g, '')) || 0;
  const text = Math.round(to).toLocaleString(locale());
  if (reduced) { el.textContent = text; return; }
  const run = (odoRun.get(el) || 0) + 1;
  odoRun.set(el, run);
  const digits = [...text].filter((ch) => /\d/.test(ch)).length;
  const was = String(Math.max(0, Math.round(from))).padStart(digits, '0').slice(-digits);
  let d = 0;
  const badge = el.closest('.bt');
  const ring = el.querySelector(':scope > .bt-ring'); // огонёк вокруг числа (крупные карты Epic+) переживает барабаны
  el.classList.remove('roll', 'odo-done');
  badge?.classList.remove('bt-land');
  el.classList.add('odo');
  el.setAttribute('aria-label', text);
  el.innerHTML = (ring ? ring.outerHTML : '') + [...text].map((ch) => {
    if (!/\d/.test(ch)) return `<span class="odo-sep" aria-hidden="true">${ch}</span>`;
    const start = Number(was[d]);
    const end = Number(ch) === start && from ? start : Number(ch) + 10;
    const order = digits - 1 - d++;
    const strip = Array.from({ length: end - start + 1 }, (_, i) => `<i>${(start + i) % 10}</i>`).join('');
    return `<span class="odo-d" aria-hidden="true"><span class="odo-s" style="--m:${end - start};--o:${order}">${strip}</span></span>`;
  }).join('');
  setTimeout(() => requestAnimationFrame(() => el.isConnected && odoRun.get(el) === run && el.classList.add('roll')), delay);
  // число встало — по окну таблички пробегает блик (bt-land). Свой класс, не landed и без :has(): landed ставят сцены на
  // свой корень, и правило «.bt:has(.landed)» на каждом таком классе перепроверяло все карты страницы (150 мс на среднем
  // телефоне)
  setTimeout(() => {
    if (!el.isConnected || odoRun.get(el) !== run) return;
    el.classList.add('odo-done');
    badge?.classList.add('bt-land');
  }, delay + 650 + digits * 120);
}

export function countUps(root = document) {
  root.querySelectorAll('[data-k][data-v]').forEach((el) => {
    if (el.closest('[data-pv]')) return; // спрятанная страница листания вкладок (app.js pvKeep): её числа не видны — докрутит pvAfter
    const k = el.dataset.k;
    const to = Number(el.dataset.v);
    const from = shown[k];
    shown[k] = to;
    if (from === undefined || from === to || reduced) return;
    el.classList.remove('up', 'down');
    void el.offsetWidth;
    el.classList.add(to > from ? 'up' : 'down');
    animateNumber(el, from, to, Math.min(1100, 350 + Math.abs(to - from) * 2));
  });
}

// Появление страницы: блоки выезжают по очереди, заголовки — по словам.
// dir: 1 — вкладка правее прошлой, -1 — левее, 0 — первый показ.
// elapsed — та же страница перерисована посреди своего входа (app.js render, ENTER): вход продолжается с того же места —
// анимации входа (по именам из правил с .enter) и полоски меню (nav) ставятся на elapsed мс, без толчка и ветерка.
export function enterPage(root, dir = 0, elapsed = 0, nav = null) {
  if (!root || reduced) return;
  if (dir) {
    root.classList.add(dir > 0 ? 'dir-r' : 'dir-l');
    if (!elapsed) { haptic('soft'); gust(dir, 0.35); }
  }
  [...root.children].forEach((el, i) => el.style.setProperty('--i', Math.min(i, 5)));
  root.querySelectorAll('h3, .island .name, .hero-title').forEach((h) => split(h));
  root.classList.add('enter');
  setTimeout(() => root.classList.remove('enter', 'dir-r', 'dir-l'), Math.max(0, 900 - elapsed));
  if (elapsed > 0) enterCatchUp(root, elapsed, nav);
}
// Вход идёт уже elapsed мс, а под root только что появились новые элементы: их анимации входа (имена — из правил с .enter)
// и конечные анимации полоски меню (nav) — на то же место, где сейчас вход
export function enterCatchUp(root, elapsed, nav = null) {
  if (!root || reduced) return;
  const names = enterNames();
  for (const a of root.getAnimations({ subtree: true })) if (a instanceof CSSAnimation && names.has(a.animationName)) a.currentTime = elapsed;
  for (const a of nav?.getAnimations({ subtree: true }) || []) if (a instanceof CSSAnimation && a.effect?.getTiming().iterations !== Infinity) a.currentTime = elapsed;
}
// имена анимаций входа — из правил стилей, где в селекторе есть .enter (pageIn2, wordIn, cardDeal, rise, …); один раз
let enterSet = null;
function enterNames() {
  if (enterSet) return enterSet;
  enterSet = new Set();
  const walk = (rules) => {
    for (const r of rules) {
      if (!r.selectorText) { if (r.cssRules) walk(r.cssRules); continue; }
      if (!/\.enter(?![\w-])/.test(r.selectorText)) continue;
      for (const n of (r.style?.animationName || '').split(',')) { const k = n.trim(); if (k && k !== 'none') enterSet.add(k); }
    }
  };
  for (const sh of document.styleSheets) { try { walk(sh.cssRules); } catch {} }
  return enterSet;
}

// «10 круток» при входе на страницу круток (16.11.2026, разбор: «добавить визуальное ощущение ценности круток — золотые частицы
// или мягкий блик при первом появлении»): по кнопке проходит золотой блик, вокруг вспыхивают четыре искры, наклейка «Выгоднее
// на N%» впрыгивает на угол. Один раз на вход, не по кругу: класс ten-in на 1,7 с, всё в CSS (skin.css), только transform и opacity
export function pullTenIn(btn) {
  if (!btn || reduced) return;
  btn.classList.add('ten-in');
  setTimeout(() => btn.classList.remove('ten-in'), 1700);
}

// Начала и концы анимаций появления — пачками (20.11.2026, docs/perf-2026-11-20.md, «Пятая часть»; хозяин игры:
// «сделай, если вид останется точно таким же, мне главное, чтобы телефон не нагревался»). Вход на страницу — десятки
// конечных анимаций (блоки, слова заголовков, плитки, карты, меню), и у каждой свои начало и конец: у «Круток» 26 разных
// концов и 17 начал, у «Коллекции» 35 и 28. Каждый такой момент — несколько кадров главного потока, и в каждом браузер
// пересчитывает стили всех бегущих анимаций экрана. Здесь у анимации меняется только время (расчёт — anim-align.js):
// задержка становится частью анимации (стоим на первом ключе, пока шла задержка), конец переносится к соседнему концу
// (стоим на последнем ключе), а общая кривая linear(0, 0 S%, 1 E%, 1) ведёт ход от прежнего начала до прежнего конца ровно
// так же, как раньше. Начало переносится, только если в задержку анимация и так стояла на первом ключе (заливка
// backwards/both) или у ключа 0% в @keyframes ничего не задано; конец — если после конца она и так показывала последний
// ключ (заливка forwards/both) или у ключа 100% ничего не задано: там «то, что под низом», и браузер считает его сам,
// вживую (нажатие, смена класса — как раньше). Конец переносится к уже существующему концу любой конечной анимации
// страницы не дальше END_SPAN мс, а нет такого — на самый дальний конец переносимых в пределах END_SPAN: последний конец
// страницы не сдвигается. Трогаем только анимации стилей под root; остальные (переходы, анимации из скрипта, окна,
// сцены) — только концы, к которым можно подтянуться. Подсказки обучения подстраиваются по концам анимаций (tutorial.js,
// animationend) — им прежние концы досылаются (onEnd). Браузер без linear() (iPhone до iOS 17.2) — всё как было.
// Новая анимация появления с явным ключом 100% (или 0% при задержке) и заливкой none — её конец (начало) не переносится.
const END_SPAN = 250;
// Только движок Chromium (Telegram на Android и на компьютере): там проверено, что анимация с такой кривой остаётся на
// видеочипе. На iPhone (WebKit) ускоренные анимации идут через Core Animation, и составную кривую linear() поверх
// кривых ключей он может не взять на видеочип — тогда вход стал бы тяжелее; проверить это на стенде нельзя — там всё как было
const LINEAR_OK = /Chrome\/\d/.test(navigator.userAgent) && (() => { try { return CSS.supports('animation-timing-function', 'linear(0, 1)'); } catch { return false; } })();
let kfIdx = null; // имя @keyframes → { s, e } (заданы ли свойства у ключей 0% и 100%) или null — не трогать
function kfOf(name) {
  if (!kfIdx) {
    kfIdx = new Map();
    // действует последнее описание в порядке документа (слоёв @layer в игре нет); описание внутри @media / @supports
    // условное — такое имя не трогаем вовсе
    const walk = (rules, nested) => {
      for (const r of rules) {
        if (r instanceof CSSKeyframesRule) {
          if (nested) { kfIdx.set(r.name, null); continue; }
          if (kfIdx.get(r.name) === null) continue;
          kfIdx.set(r.name, keyEnds([...r.cssRules].map((k) => [k.keyText, k.style.length])));
        } else if (r instanceof CSSImportRule) { if (r.styleSheet) walk(r.styleSheet.cssRules, nested); }
        else if (r.cssRules) walk(r.cssRules, true);
      }
    };
    for (const sh of document.styleSheets) { try { walk(sh.cssRules, false); } catch { kfIdx.set('', null); } }
  }
  return kfIdx.has('') ? null : kfIdx.get(name) || null;
}
const aligned = new WeakSet(); // уже рассмотренные — второй проход их не трогает, а их концы берёт как готовые
function alignEnds(root, onEnd, fresh) {
  if (!root.isConnected) return;
  let list;
  try { list = document.getAnimations(); } catch { return; }
  const fixed = [], items = [];
  for (const a of list) {
    const ef = a.effect;
    if (!ef || a.playState !== 'running') continue;
    const t = ef.getComputedTiming();
    if (!(t.endTime < Infinity)) continue; // вечные не трогаем и концом не считаем
    const cur = a.currentTime ?? 0, left = t.endTime - cur;
    if (!(left > 0)) continue;
    let x = null;
    if (!aligned.has(a) && (fresh || !a.pending) && a instanceof CSSAnimation && root.contains(ef.target) && a.playbackRate === 1 && t.iterations === 1 && t.direction === 'normal'
      && t.duration > 0 && !t.endDelay && !t.iterationStart && t.delay >= 0 && ef.getTiming().easing === 'linear') {
      const kf = kfOf(a.animationName);
      const ok = kf && canAlign({ delay: t.delay, fill: t.fill, cur }, kf);
      if (ok && (ok.start || ok.end)) x = { ef, d: t.delay, D: t.duration, left, ...ok };
    }
    aligned.add(a);
    if (x) items.push(x); else fixed.push(left);
  }
  if (!items.length) return;
  const movers = items.filter((x) => x.end);
  const to = pickEnds(fixed, movers.map((x) => x.left), END_SPAN);
  movers.forEach((x, i) => { x.ext = to[i] - x.left; });
  const ends = new Set();
  for (const x of items) {
    const tm = alignTiming({ d: x.d, D: x.D, fold: x.start, ext: x.ext || 0 });
    if (!tm) continue;
    try { x.ef.updateTiming({ delay: tm.delay, duration: tm.duration, easing: tm.easing }); } catch { return; } // кривую не принял — дальше не пробуем
    if (x.ext >= 1) ends.add(Math.round(x.left / 16) * 16);
  }
  if (onEnd) for (const ms of ends) setTimeout(onEnd, ms);
}
// root — что собрали (#app). Время анимации можно менять, пока она ещё не ушла на видеочип или когда уже точно стартовала.
// Анимацию «в пути» (запущена, а подтверждение старта ещё не вернулось — a.pending) браузер от правки перезапускает, и она
// отстаёт на кадр: на тяжёлой странице (коллекция) покадровая сверка 20.11.2026 поймала это у сотни плиток. Поэтому два
// прохода: сразу после сборки (микрозадача — анимации только что заведены и никуда не ушли) и через два кадра — для
// плиток в разделах с content-visibility, которые заводятся кадром позже: этот ждёт подтверждения старта у всех (ready)
// и трогает только стартовавшие
export function alignEntry(root, onEnd) {
  if (!root || reduced || !LINEAR_OK || typeof document.getAnimations !== 'function' || typeof CSSAnimation === 'undefined') return;
  queueMicrotask(() => alignEnds(root, onEnd, true));
  requestAnimationFrame(() => requestAnimationFrame(() => {
    let wait = [];
    try { wait = document.getAnimations().filter((a) => a.pending).map((a) => a.ready.catch(() => {})); } catch {}
    Promise.all(wait).then(() => alignEnds(root, onEnd, false));
  }));
}

export function revealText(root) {
  if (!root || reduced) return;
  root.querySelectorAll('h2, .result .big').forEach((h) => split(h, h.classList.contains('big') ? 'chars' : 'words'));
}

// ---------------------------------------------------------------- частицы поверх экрана
// Рисует bg-draw.js (burstRun) — в потоке фона, если он есть: холст отдаётся ему один раз, дальше вспышки на этом
// холсте идут по номеру. Нет потока — здесь, тем же кодом. Отданный холст в главном потоке уже не нарисовать:
// поток пропал — вспышки на нём просто не будет.
// Только в движках на Chromium (Android, Telegram Desktop, Chrome): холст сцены отдаётся потоку, а потом удаляется
// посреди вспышки, если игрок закрыл сцену, — в Chrome это проверено. На iPhone (WebKit, рисование в потоке — с iOS 16.4)
// игра перезагрузилась сразу после «Новой звезды» Legendary (09.11.2026), поэтому в WebKit вспышки — в главном потоке,
// как раньше. Живой фон в потоке остаётся и там: его холсты живут весь сеанс и не удаляются.
const BURST_IN_WORKER = /Chrome\/\d/.test(navigator.userAgent); // «Chrome/» — только у Chromium (Chrome на iOS — «CriOS/»)
let burstKey = 0;
function burst(cv, { x, y, color, count = 70, power = 1, gold = false, petals = false }) {
  if (lite) count = Math.round(count * 0.5);
  const o = { x, y, color, count, power, gold, petals, w: innerWidth, h: innerHeight, dpr: Math.min(window.devicePixelRatio || 1, 2) };
  if (BG.job && BURST_IN_WORKER && (cv._burst || cv.transferControlToOffscreen)) {
    try {
      if (cv._burst) return BG.job('burst', [cv._burst, null, o]).then(() => {});
      const off = cv.transferControlToOffscreen();
      cv._burst = ++burstKey;
      return BG.job('burst', [cv._burst, off, o], [off]).then(() => {});
    } catch {}
  }
  if (cv._burst) return Promise.resolve();
  return burstRun(cv, o, requestAnimationFrame);
}

// Холст искр виден, только пока искры летят (сцена пака и показ карт): пустой холст во весь экран видеочип всё равно
// смешивает с картинкой на каждый кадр. Скрыт он стилем (fx.css: .op-wrap > .fx-layer, .sq-fx), здесь — показ на время вспышки.
function burstOn(cv, o) {
  if (!cv) return Promise.resolve();
  cv._lit = (cv._lit || 0) + 1;
  cv.style.visibility = 'visible';
  return burst(cv, o).then(() => { if (--cv._lit <= 0) cv.style.visibility = ''; });
}

// Тень пакета-картинки — нарисованная заранее, а не фильтром (26.11.2026, хозяин игры: «когда открываешь 1 карту анимация
// поворота карты лагает»). Фильтр drop-shadow на .op-pack (тёмная тень и свечение цвета редкости) видеочип считал заново на
// каждый кадр: пакет качается, по нему бежит блик, обжим срывается, сам пакет падает. Пока пакет на экране — а это и весь
// вылет карты с вращением — кадр стоил вдвое дороже остального показа (замер: 19 мс против 8 даже на видеокарте ноутбука).
// Теперь то же самое рисуется один раз в два маленьких холста под пакетом: тень тела — под .op-body, тень обжима — в
// обёртке .op-strip-sh, которая движется вместе с обжимом (те же правила, что у .op-strip). Слои как у фильтра:
// [свечение от (рисунок + тёмная тень)] под [тёмной тенью]; сам рисунок — сверху, как был. Тень размыта, поэтому холст —
// в одну точку на CSS-пиксель, растягивает его видеочип. Холсты готовы — класс sh-on на сцене снимает фильтр
// (visuals.css); картинка не загрузилась — остаётся фильтр, как раньше. Свечение перекрашивается на каждой ступени
// разгорания (tint). Числа — те же, что были в фильтре: drop-shadow(0 14px 22px #000a) drop-shadow(0 0 18px <цвет 50%>);
// у холста shadowBlur — это два отклонения размытия, у фильтра — одно, отсюда «× 2».
const PACK_SH = { m: 120, dy: 14, dark: 22, darkColor: 'rgba(0, 0, 0, .667)', glow: 18 };
// «Одна тень без рисунка»: рисунок ставится за край холста, а тень сдвигом возвращается в кадр — на этом стоят холсты
// тени пакета. Умеет ли так этот браузер, проверяется один раз на крошечном холсте; не умеет — тени остаются фильтром.
let shadowOnlyOk = null;
function canShadowOnly() {
  if (shadowOnlyOk !== null) return shadowOnlyOk;
  shadowOnlyOk = false;
  try {
    const src = document.createElement('canvas');
    src.width = 4; src.height = 4;
    const sx = src.getContext('2d');
    sx.fillStyle = '#000'; sx.fillRect(0, 0, 4, 4);
    const c = document.createElement('canvas');
    c.width = 8; c.height = 8;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.beginPath(); x.rect(0, 0, 8, 8); x.clip();
    x.shadowColor = 'rgba(0, 0, 0, 1)'; x.shadowBlur = 1; x.shadowOffsetX = 32;
    x.drawImage(src, -30, 2); // рисунок — на x от −30 до −26, его тень — на 2…6
    shadowOnlyOk = x.getImageData(4, 4, 1, 1).data[3] > 128 && x.getImageData(4, 0, 1, 1).data[3] < 128;
  } catch {}
  return shadowOnlyOk;
}
function packShadow(wrap, cut, tone = '#f2b3ff') {
  const pack = wrap.querySelector('.op-pack'), img = wrap.querySelector('.op-cover');
  const cvs = [...wrap.querySelectorAll('canvas.op-sh')];
  if (!pack || !img || cvs.length !== 2) return null;
  let parts = null, atlas = null, size = '', ro = null, dead = false, loaded = false, timer = 0;
  const half = (hex) => {
    const h = String(hex).trim().replace('#', '');
    const f = h.length === 3 ? [...h].map((x) => x + x).join('') : h.slice(0, 6);
    const n = parseInt(f, 16);
    return Number.isNaN(n) || f.length !== 6 ? 'rgba(242, 179, 255, .5)' : `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, .5)`;
  };
  let color = half(tone);
  const build = () => {
    const W = pack.offsetWidth, H = pack.offsetHeight, iw = img.naturalWidth, ih = img.naturalHeight;
    if (!W || !H || !iw || !ih || !canShadowOnly()) return false;
    size = `${W}x${H}`;
    const m = PACK_SH.m, cw = W + m * 2, ch = H + m * 2, off = cw * 4;
    // Один запасной холст на четыре заготовки в ряд (каждый новый холст — заметная работа на телефоне): у тела и у обжима
    // по две — рисунок вместе с тёмной тенью (с него потом берётся свечение) и одна тёмная тень. «Одна тень» — сам рисунок
    // уезжает за край, а тень сдвигом возвращается на место. Тело — рисунок ниже линии обжима, обжим — выше неё (как
    // clip-path у .op-cover и .op-strip).
    atlas ||= document.createElement('canvas');
    atlas.width = cw * 4; atlas.height = ch;
    const a = atlas.getContext('2d');
    parts = [[cut, 1], [0, cut]].map(([y0, y1], k) => {
      for (const alone of [0, 1]) {
        const x = (k * 2 + alone) * cw;
        a.save();
        a.beginPath(); a.rect(x, 0, cw, ch); a.clip();
        a.shadowColor = PACK_SH.darkColor; a.shadowBlur = PACK_SH.dark * 2; a.shadowOffsetY = PACK_SH.dy; a.shadowOffsetX = alone ? off : 0;
        a.drawImage(img, 0, y0 * ih, iw, (y1 - y0) * ih, x + m - (alone ? off : 0), m + y0 * H, W, (y1 - y0) * H);
        a.restore();
      }
      cvs[k].width = cw; cvs[k].height = ch;
      return { cv: cvs[k], x: k * 2 * cw, cw, ch };
    });
    return true;
  };
  const paint = () => {
    if (!parts) return;
    for (const p of parts) {
      const c = p.cv.getContext('2d'), off = p.cw * 2;
      c.clearRect(0, 0, p.cw, p.ch);
      c.save();
      c.shadowColor = color; c.shadowBlur = PACK_SH.glow * 2; c.shadowOffsetX = off; // одно свечение: рисунок — за краем
      c.drawImage(atlas, p.x, 0, p.cw, p.ch, -off, 0, p.cw, p.ch);
      c.restore();
      c.drawImage(atlas, p.x + p.cw, 0, p.cw, p.ch, 0, 0, p.cw, p.ch);
    }
  };
  const ready = () => {
    clearTimeout(timer);
    if (dead || parts || !loaded || !wrap.isConnected || !wrap.classList.contains('has-cover')) return;
    try {
      if (!build()) return;
      paint();
      wrap.classList.add('sh-on');
      // размер пакета считается от окна: окно изменилось — тени рисуются заново
      if (!ro && typeof ResizeObserver === 'function') {
        ro = new ResizeObserver(() => { if (!dead && `${pack.offsetWidth}x${pack.offsetHeight}` !== size) { try { if (build()) paint(); } catch {} } });
        ro.observe(pack);
      }
    } catch { parts = null; wrap.classList.remove('sh-on'); }
  };
  // Не в первых кадрах сцены: там браузер и так раскладывает и рисует её целиком, и холсты удлиняли этот кадр (замер ×4
  // CPU: 130 → 229 мс). Пакет влетает 0,75 с — тени рисуются посреди влёта (движение идёт на видеочипе и не сбивается),
  // до этого стоит фильтр — вид тот же. Игрок нажал раньше — now() рисует их сразу, до срыва.
  (img.decode ? img.decode() : new Promise((ok, no) => { if (img.complete && img.naturalWidth) ok(); else { img.addEventListener('load', ok, { once: true }); img.addEventListener('error', no, { once: true }); } }))
    .then(() => { loaded = true; if (!dead && !parts) timer = setTimeout(ready, 320); }, () => {});
  return {
    tint(hex) { color = half(hex); try { paint(); } catch {} },
    now: ready,
    stop() { dead = true; clearTimeout(timer); ro?.disconnect(); },
  };
}

// Конфетти-искры (победа в бою и т. п.)
export function celebrate(color = '#f5c04a') {
  if (reduced) return;
  const cv = document.createElement('canvas');
  cv.className = 'fx-layer';
  document.body.append(cv);
  burst(cv, { x: innerWidth / 2, y: innerHeight * 0.32, color, count: 110, power: 1.25, gold: true }).then(() => cv.remove());
}

// ---------------------------------------------------------------- открытие набора
// Набор падает на экран. Тап или жест вверх — и он начинает разгораться: свет по шву
// поднимается по редкостям (Rare → Epic → Legendary → Mythic) и останавливается на лучшей,
// поэтому чем дольше разгорается, тем лучше карта. Потом крышка слетает, бьёт луч и веер карт.
// Возвращает обещание: оно выполняется, когда пора показывать карты.
const TIERS = ['common', 'rare', 'epic', 'legendary', 'mythic'];
// Открытие набора. Набор с артом баннера падает на сцену; тянешь вверх или жмёшь — свет по шву
// разгорается по редкостям до лучшей, полоска срывается, из набора вылетают карты рубашкой вверх:
// десятка — дугой, одна — крупно и с вращением. Каёмка рубашки — цвет редкости карты.
// cover — картинка пакета (своя у каждого верса), cut — где кончается верхний обжим (доля высоты);
// картинка не загрузилась — рисуется прежний набор с лентой и печатью.
// Конец открытия пака: карты летят из сцены на свои места в окне результатов, сцена растворяется.
// targets — элементы мест в окне (по порядку карт). Пока карта летит, её место в окне скрыто, по прилёту — показано.
async function flyToTargets(wrap, targets) {
  const cards = [...wrap.querySelectorAll('.op-card')];
  // фон сцены — отдельным слоем, чтобы он плавно погас и открыл окно под ним
  const bg = document.createElement('div');
  bg.className = 'op-fadebg';
  bg.style.backgroundImage = getComputedStyle(wrap).backgroundImage;
  wrap.prepend(bg);
  wrap.style.background = 'none';
  wrap.classList.add('handoff');
  // гасим всё, кроме карт, поверх их собственных анимаций (у части прозрачность задаёт CSS-анимация)
  for (const el of wrap.children) {
    if (el.classList.contains('op-cards')) continue;
    el.animate([{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }], { duration: 420, easing: 'ease-out', fill: 'forwards' });
  }
  const flights = cards.map((c, k) => {
    const t = targets[k];
    if (!t) { c.style.opacity = '0'; return null; }
    const cur = getComputedStyle(c).transform;
    const b = t.getBoundingClientRect();
    c.style.animation = 'none'; c.style.opacity = '1'; c.style.transform = cur;
    t.style.visibility = 'hidden';
    // конечный transform — от центра карты без transform (место в .op-cards), а не от места в веере (--x, --y):
    // карта может лететь и из сетки волны (packSeq: spread)
    const o = c.offsetParent?.getBoundingClientRect() || { left: 0, top: 0 };
    const ox = o.left + c.offsetLeft + c.offsetWidth / 2, oy = o.top + c.offsetTop + c.offsetHeight / 2;
    const s = b.width / (c.offsetWidth || b.width);
    const to = `translate(${(b.left + b.width / 2 - ox).toFixed(1)}px, ${(b.top + b.height / 2 - oy).toFixed(1)}px) scale(${s.toFixed(3)})`;
    const anim = c.animate([{ transform: cur }, { transform: to }], { duration: 560, delay: k * 28, easing: 'cubic-bezier(.3, .7, .25, 1)', fill: 'forwards' });
    return anim.finished.then(() => { t.style.visibility = ''; c.style.opacity = '0'; }, () => { t.style.visibility = ''; });
  });
  await Promise.all([...flights.filter(Boolean), wait(480)]);
  for (const t of targets) if (t) t.style.visibility = '';
}

// Карты из набора — по одной на весь экран. После веера карты по очереди выходят крупно: рубашка поднимается
// со своего места, переворачивается, под картой — редкость, имя и что она дала. Нажатие — карта лицом вверх
// ложится обратно в веер (он опущен вниз, как карты в руке), выходит следующая; нажатие во время анимации —
// сразу к открытой карте. Legendary, Mythic и собранные из осколков играют свои сцены: lift() поднимает рубашку,
// она дрожит и вспыхивает белым, сцену запускает app.js, back() гасит вспышку — карта уже лежит в веере.
// «Пропустить» — обычные карты ложатся в веер лицом вверх разом, сцены редких всё равно играют.
// Очередь ведёт app.js (знает карты и сцены): show / lift / back / land, в конце end(). Только transform и opacity.
// Рубашка карты: общая по редкости или своя у верса. С 12.11.2026 своя — у Ван-Писа (корабль в море, пять цветов по
// редкостям): visuals/back-onepiece-<редкость>.webp и копии -96 / -160 / -240, как у общих; с 20.11.2026 — у всех девяти
// версов (сцена верса, своя обводка; сборка — E:/uwu-trial/scenes/verse-backs, install.py и wire.py). Новый верс — добавить
// сюда и положить такие же двадцать файлов (и правила в начале visuals.css для сетки десятки).
const VERSE_BACKS = new Set(['onepiece', 'naruto', 'bleach', 'jjk', 'kny', 'aot', 'opm', 'ft', 'csm', 'genshin']);
export const backSrc = (rarity, verse = '', size = 0) => `/visuals/back-${VERSE_BACKS.has(verse) ? `${verse}-` : ''}${rarity}${size ? `-${size}` : ''}.webp`;

// Переворот крупной карты — одна анимация на весь ход (26.11.2026, хозяин игры после первой правки: «все лагает поворот»).
// Раньше это были две анимации подряд: сжатие в ребро (0,15 с), потом код менял рубашку на лицо и заказывал разворот
// (0,3 с). Между ними карта стояла ребром, пока страница не освободится и движок не начнёт вторую анимацию: в Chromium
// при замедлении ×4 — 40–50 мс, на движке iPhone (WebKit) каждое начало анимации ждёт ещё и отрисовку страницы — на
// стенде с ним выходило 0,18 с и весь переворот 0,6 с вместо 0,45. Теперь весь ход заказан разом и идёт на видеочипе:
// сжатие и разворот — одной анимацией масштаба с прежними кривыми на своих отрезках, рубашка и лицо меняются
// прозрачностью в тот же миг (лицо нарисовано заранее под почти нулевой прозрачностью — rise), а звук, отдача и
// подпись приходят по таймеру и на движение не влияют.
// Вторая половина шла ключами [.02 → 1.06 (70%) → 1] под общей кривой ease-out. В одной анимации та же кривая разрезана
// там, где она проходит 70% пути: оба куска — тоже кривые Безье, движение совпадает с прежним (test/perf-pack.test.js).
// ease-out = cubic-bezier(0, 0, .58, 1): x(u) = 1.74u² − 0.74u³, y(u) = 3u² − 2u³.
const FLIP = (() => {
  let lo = 0, hi = 1;
  for (let i = 0; i < 48; i++) { const u = (lo + hi) / 2; if (3 * u * u - 2 * u * u * u < 0.7) lo = u; else hi = u; }
  const u = (lo + hi) / 2, x = 1.74 * u * u - 0.74 * u * u * u, f = (v) => +v.toFixed(5);
  return { squeeze: 150, turn: 300, peak: x, // peak — доля разворота, на которой карта шире всего (1.06)
    hid: '0.0015', // лицо до разворота: нарисовано, но не видно (меньше половины ступени яркости даже у белого по чёрному)
    in: 'cubic-bezier(.55, 0, .9, .5)',
    // На 60 кадрах в секунду эта кривая кончается рывком: ширина карты по кадрам … 0,56 → 0,36 → 0,02 (треть ширины за
    // кадр). Спокойный вариант — как у настоящего поворота с ровной скоростью (ширина = косинус угла, easeInSine):
    // … 0,50 → 0,34 → 0,17 → 0,02, не больше шестой части за кадр. Берётся по calmMotion()
    inCalm: 'cubic-bezier(.12, 0, .39, 0)',
    out1: `cubic-bezier(0, 0, ${f(0.58 / (1.74 - 0.74 * u))}, ${f(1 / (3 - 2 * u))})`,
    out2: `cubic-bezier(${f((1.16 * u - 0.16 * u * u - x) / (1 - x))}, ${f((2 * u - u * u - 0.7) / 0.3)}, ${f((0.58 + 0.42 * u - x) / (1 - x))}, 1)` };
})();
function packSeq(wrap, one, verses = []) {
  const fan = [...wrap.querySelectorAll('.op-card')];
  const box = wrap.querySelector('.op-cards');
  const n = fan.length;
  wrap.classList.add('seq');
  wrap.insertAdjacentHTML('beforeend', `
    <div class="sq-shade" aria-hidden="true"></div>
    <div class="sq-rays" aria-hidden="true"><i class="sq-rays-in"></i></div>
    <div class="sq-card" aria-hidden="true"><div class="sq-in"><img class="sq-back" alt="" width="400" height="600" decoding="sync"><div class="sq-front"></div></div></div>
    <div class="sq-cap" aria-live="polite"></div>
    <div class="sq-top">${n > 1 ? $t('<span class="sq-count"></span><button class="btn sq-skip" type="button">Пропустить</button>') : ''}</div>
    <i class="sq-flash" aria-hidden="true"></i>
    <canvas class="sq-fx" aria-hidden="true"></canvas>`);
  const q = (s) => wrap.querySelector(s);
  const card = q('.sq-card'), inner = q('.sq-in'), backImg = q('.sq-back'), front = q('.sq-front'), cap = q('.sq-cap');
  const shade = q('.sq-shade'), rays = q('.sq-rays'), top = q('.sq-top'), flash = q('.sq-flash'), fxCv = q('.sq-fx'), count = q('.sq-count'), skipBtn = q('.sq-skip');
  // раскладка: веер-«рука» внизу, крупная карта с подписью — по центру свободного места над ним
  const H = wrap.clientHeight, W = wrap.clientWidth;
  const handY = H < 700 ? H - 40 : H - 64; // линия центров «руки»; на низком экране она ниже — карты уходят за край
  const handTop = one ? H - 24 : handY - 132;
  // у одной крутки под подписью ещё итог — шкала осколков и кнопки (seq.final): место под него — сразу, карта чуть меньше
  const capH = (H < 700 ? 116 : 128) + (one ? 118 : 0), topBar = 56;
  const sqw = Math.max(110, Math.min(W * 0.58, 240, (handTop - topBar - capH - 24) / 1.5));
  const sqt = topBar + Math.max(4, (handTop - topBar - (sqw * 1.5 + 16 + capH)) / 2);
  wrap.style.setProperty('--sqw', `${sqw.toFixed(1)}px`);
  wrap.style.setProperty('--sqt', `${sqt.toFixed(1)}px`);
  const live = new Set();
  let ff = false;      // перемотка: оставшиеся анимации этой карты — сразу в конец
  let busy = false;    // карта летит или переворачивается
  let tapRes = null;   // ждём нажатия на открытой карте
  let finalRes = null; // одна крутка: ждём «Ещё 1» / «Готово» (seq.final)
  let seen = 0;        // сколько карт уже открыто — счётчик «7 / 10» (показ идёт не по порядку веера, а по редкости)
  // конечное состояние ставим в style заранее: анимация не держит «застывший» последний кадр
  const play = (el, frames, opt = {}) => {
    const last = frames[frames.length - 1];
    for (const [k, v] of Object.entries(last)) if (k !== 'offset' && k !== 'easing') el.style[k] = v;
    if (ff || reduced) return Promise.resolve();
    const a = el.animate(frames, opt);
    live.add(a);
    return a.finished.then(() => live.delete(a), () => live.delete(a));
  };
  const rush = () => { ff = true; for (const a of [...live]) { try { a.finish(); } catch {} } };
  const setCount = () => { if (count) count.textContent = `${Math.min(seen, n)} / ${n}`; };
  // Волна Common и Rare идёт сеткой по центру (seq.wave): веер на это время раскладывается по пять в ряд без нахлёста
  // (16.11.2026: «они же наслаиваются» — в веере десятки у каждой карты видна полоска), карты уменьшены под ширину экрана.
  // Перед первой крупной картой сетка собирается обратно в веер (gather) и веер уходит вниз «рукой» (lower). Transform
  // карт перенимаем у CSS-анимации вылета (fill: both) — иначе она перебивала бы и стиль, и сетку.
  let fanAt = null, spreadOn = false;
  const take = () => {
    if (fanAt) return;
    fanAt = fan.map((f) => { const t = getComputedStyle(f).transform; f.style.animation = 'none'; f.style.opacity = '1'; f.style.transform = t; return t; });
  };
  const spread = () => {
    take();
    const cw = fan[0].offsetWidth, cols = Math.min(n, 5), rows = Math.ceil(n / cols), gap = 8, rowGap = 20;
    const s = Math.min(1, (W - 24 - (cols - 1) * gap) / (cols * cw)), w = cw * s, h = cw * 1.5 * s;
    const at = fan.map((_, i) => {
      const r = Math.floor(i / cols), c = i % cols, inRow = Math.min(cols, n - r * cols);
      return [(c - (inRow - 1) / 2) * (w + gap), (r - (rows - 1) / 2) * (h + rowGap)];
    });
    // сводка волны — под сеткой, а не на месте подписи крупной карты (та попадала бы на нижний ряд)
    cap.style.top = `${(box.getBoundingClientRect().top + Math.max(...at.map(([, y]) => y)) + h / 2 + 18).toFixed(1)}px`;
    spreadOn = true;
    return Promise.all(fan.map((f, i) => play(f, [{ transform: f.style.transform }, { transform: `translate(calc(-50% + ${at[i][0].toFixed(1)}px), calc(-50% + ${at[i][1].toFixed(1)}px)) scale(${s.toFixed(3)})` }],
      // мягкий старт и лесенка: карты «раздаются» из веера, пока гаснет фон (16.11.2026: «резкий переход … очень» — было 0,42 с)
      // fill: backwards — play() сразу пишет конечное место в стиль, и без него карта на время задержки прыгала в сетку
      { duration: 720, delay: 140 + i * 30, easing: 'cubic-bezier(.45, .05, .25, 1)', fill: 'backwards' })));
  };
  const gather = () => {
    spreadOn = false;
    cap.style.top = '';
    return Promise.all(fan.map((f, i) => play(f, [{ transform: f.style.transform }, { transform: fanAt[i] }], { duration: 560, delay: i * 20, easing: 'cubic-bezier(.45, .05, .25, 1)', fill: 'backwards' })));
  };
  let lowered = null;
  const lower = () => lowered || (lowered = one ? Promise.resolve() : (async () => {
    if (spreadOn) await gather();
    await play(box, [{ transform: 'none' }, { transform: `translateY(${(handY - box.getBoundingClientRect().top).toFixed(1)}px)` }], { duration: 480, easing: 'cubic-bezier(.3, .8, .3, 1)' });
  })());
  // где карта стоит в веере — как сдвиг крупной карты (центр к центру, поворот, масштаб)
  const slot = (k) => {
    const f = fan[k], a = f.getBoundingClientRect(), b = card.getBoundingClientRect();
    const rot = parseFloat(getComputedStyle(f).getPropertyValue('--r')) || 0;
    return `translate(${(a.left + a.width / 2 - b.left - b.width / 2).toFixed(1)}px, ${(a.top + a.height / 2 - b.top - b.height / 2).toFixed(1)}px) rotate(${rot}deg) scale(${(f.offsetWidth / card.offsetWidth).toFixed(3)})`;
  };
  // лицо уже лежит в карте веера (openPack: faces) — только показать; нет — вставить, как раньше
  const setFace = (k, html) => {
    const f = fan[k];
    if (html) { if (!f.querySelector('.op-face')) f.insertAdjacentHTML('beforeend', `<span class="op-face">${String(html).replace(/ loading="lazy"/g, '')}</span>`); f.classList.add('faced'); }
    f.style.visibility = '';
  };
  // Рубашка крупной карты. Полноразмерная могла ещё не скачаться (живой сервер, медленная сеть): до её расшифровки стоит та
  // же картинка, что уже видна в веере (версия поменьше из srcset), и только потом она меняется на полную. Иначе на подъёме
  // и развороте была пустая рамка (21.11.2026, хозяин игры: «когда скейл крутки идет обложка пропадает»; на стенде картинки
  // с диска, там этого не видно). backTok — чтобы поздняя расшифровка не поменяла рубашку следующей карте или после upgrade
  let backTok = 0;
  const setBack = (k, rarity) => {
    const full = backSrc(rarity, verses[k]);
    const tok = ++backTok;
    const im = new Image();
    im.src = full;
    if (im.complete && im.naturalWidth) { backImg.src = full; return; }
    const small = fan[k]?.querySelector('.back-art');
    if (small?.complete && small.naturalWidth && small.currentSrc) backImg.src = small.currentSrc;
    else { backImg.src = full; return; } // в веере её нет — как раньше: полная сразу (иначе осталась бы рубашка прошлой карты)
    (im.decode ? im.decode() : new Promise((ok, no) => { im.onload = ok; im.onerror = no; })).then(() => { if (tok === backTok) backImg.src = full; }, () => {});
  };
  // крупная карта встаёт на место k-й карты веера (рубашкой; faceUp — уже лицом, после своей сцены), карта в веере прячется
  // pre — карта дальше перевернётся (show): лицо видно движку уже на подъёме (нарисовано под почти нулевой прозрачностью),
  // чтобы на развороте менялась только прозрачность слоёв, без первой отрисовки лица посреди движения
  const rise = async (k, rarity, faceUp = false, pre = false) => {
    await lower();
    ff = false;
    seen += faceUp ? 0 : 1;
    setCount();
    wrap.style.setProperty('--sc', RARITY_COLOR[rarity] || RARITY_COLOR.common);
    setBack(k, rarity);
    backImg.style.visibility = faceUp ? 'hidden' : '';
    backImg.style.opacity = '';
    front.style.visibility = faceUp || pre ? '' : 'hidden';
    front.style.opacity = pre && !faceUp ? FLIP.hid : '';
    inner.style.transform = 'none';
    cap.innerHTML = '';
    cap.style.opacity = '1';
    card.style.transform = 'none';
    card.classList.add('on');
    const from = slot(k);
    fan[k].style.visibility = 'hidden';
    play(rays, [{ opacity: 0 }, { opacity: 1 }], { duration: 320 });
    return play(card, [{ transform: from }, { transform: 'none' }], { duration: 430, easing: 'cubic-bezier(.2, .9, .3, 1.08)' });
  };
  // частицы цвета редкости (у Rare и выше; у собранной из осколков — у любой)
  const pop = (rarity, assembled = false) => {
    const t = TIERS.indexOf(rarity);
    if (t < 1 && !assembled) return;
    const r = card.getBoundingClientRect();
    burstOn(fxCv, { x: r.left + r.width / 2, y: r.top + r.height / 2, color: RARITY_COLOR[rarity], count: t >= 2 ? 70 : assembled ? 46 : 34, power: t >= 2 ? 1.1 : 0.8 });
  };
  // карта встала: кольцо цвета редкости расходится от неё, по карте пробегает блик (собранная из осколков, Epic, «повышение»)
  const shine = () => {
    const ring = document.createElement('i');
    ring.className = 'sq-ringw';
    card.append(ring);
    play(ring, [{ opacity: 0.95, transform: 'scale(.45)' }, { opacity: 0, transform: 'scale(2.3)' }], { duration: 560, easing: 'cubic-bezier(.2, .7, .3, 1)' }).then(() => ring.remove());
    inner.insertAdjacentHTML('beforeend', '<span class="sq-gl" aria-hidden="true"><i></i></span>');
    const gl = inner.lastElementChild;
    play(gl.firstChild, [{ transform: 'translateX(-150%) skewX(-18deg)' }, { transform: 'translateX(340%) skewX(-18deg)' }], { duration: 560, delay: 120, easing: 'cubic-bezier(.4, 0, .3, 1)', fill: 'backwards' }).then(() => gl.remove());
  };
  const jolt = (d) => play(card, [{ transform: 'none' }, { transform: `translate(${d}px, ${-d / 2}px) rotate(${d / 3}deg)` }, { transform: `translate(${-d * 0.6}px, ${d / 3}px)` }, { transform: 'none' }], { duration: 120 });
  // Epic — свой момент (разбор 16.11.2026: между Rare и Legendary не было ступени): перед переворотом рубашка разгорается
  // кольцом цвета редкости и вздрагивает — короче и тише, чем заряд Legendary (lift). Класс charge снимает show() на развороте.
  const charge = async () => {
    card.classList.add('charge');
    sfx('charge', 1);
    haptic('medium');
    await play(card, [{ transform: 'none' }, { transform: 'translate(-2px, 1px) rotate(-1deg)' }, { transform: 'translate(2px, -1px) rotate(1deg)' },
      { transform: 'translate(-1.5px, 1px) rotate(-.6deg) scale(1.02)' }, { transform: 'scale(1.045)' }, { transform: 'none' }], { duration: 460, easing: 'linear' });
  };
  // «Повышение» (разбор 16.11.2026): у лучшей карты десятки рубашка была на редкость ниже (app.js showPullResults, примерно
  // каждая пятая десятка с Epic и выше) — поднятая, она дважды вздрагивает, светится изнутри и под полным светом меняется
  // на настоящую: вспышка, кольцо и искры нового цвета. Только показ — карта та же, что дал сервер.
  const upgrade = async (k, rarity) => {
    const src = backSrc(rarity, verses[k]);
    const im = new Image();
    im.src = src;
    const ready = Promise.race([(im.decode ? im.decode() : Promise.resolve()).catch(() => {}), wait(700)]);
    inner.insertAdjacentHTML('beforeend', '<i class="sq-glow" style="--px:50%;--py:46%"></i>');
    const glow = inner.lastElementChild;
    haptic('medium');
    sfx('crack');
    play(glow, [{ opacity: 0 }, { opacity: 0.4 }], { duration: 200 });
    await jolt(3);
    await wait(ff || reduced ? 0 : 150);
    haptic('heavy');
    sfx('crack');
    await Promise.all([jolt(4), play(glow, [{ opacity: 0.4 }, { opacity: 1 }], { duration: 170, easing: 'ease-in' }), ready]);
    backTok++; // поздняя расшифровка рубашки подъёма (setBack) не должна вернуть прежнюю редкость
    backImg.src = src;
    wrap.style.setProperty('--sc', RARITY_COLOR[rarity]);
    haptic('heavy');
    sfx('upgrade', rarity);
    play(flash, [{ opacity: 0.5 }, { opacity: 0 }], { duration: 300, easing: 'ease-out' });
    play(glow, [{ opacity: 1 }, { opacity: 0 }], { duration: 420, easing: 'ease-out' }).then(() => glow.remove());
    shine();
    if (!ff) pop(rarity);
    await play(card, [{ transform: 'scale(1.1)' }, { transform: 'scale(.97)', offset: 0.6 }, { transform: 'none' }], { duration: 340, easing: 'ease-out' });
    await wait(ff || reduced ? 0 : 260);
  };
  // карта собрана из осколков: от точки удара по рубашке в два толчка бегут трещины света, рубашка разгорается
  // изнутри и разлетается крупными кусками — под ней уже лежит карта: вспышка, кольцо цвета редкости, блик по карте.
  // Куски — та же картинка рубашки, каждый размером со свой многоугольник (слои маленькие); трещины — SVG.
  // Двигаются только transform и opacity. Возвращает { hop } — промис «карта встала»; подпись выходит сразу после разлома.
  const crackOpen = async () => {
    const w = inner.offsetWidth, h = inner.offsetHeight, s = w / 200; // рубашка в своих единицах 200×300
    const rn = (a, b) => a + Math.random() * (b - a);
    const P = [100 + rn(-16, 16), 140 + rn(-20, 20)];
    const N = lite ? 6 : 8;
    const step = (Math.PI * 2) / N, a0 = Math.random() * step;
    const ang = Array.from({ length: N }, (_, i) => a0 + i * step + rn(-0.22, 0.22) * step);
    const edge = (a) => {
      const dx = Math.cos(a), dy = Math.sin(a);
      let t = Infinity;
      if (dx > 1e-6) t = Math.min(t, (200 - P[0]) / dx); else if (dx < -1e-6) t = Math.min(t, -P[0] / dx);
      if (dy > 1e-6) t = Math.min(t, (300 - P[1]) / dy); else if (dy < -1e-6) t = Math.min(t, -P[1] / dy);
      return [P[0] + dx * t, P[1] + dy * t];
    };
    const E = ang.map(edge);
    // излом на каждом луче — там внутренний кусок отделяется от внешнего
    const M = ang.map((a, i) => { const f = rn(0.38, 0.55), j = rn(-7, 7); return [P[0] + (E[i][0] - P[0]) * f - Math.sin(a) * j, P[1] + (E[i][1] - P[1]) * f + Math.cos(a) * j]; });
    const corners = [[0, 0], [200, 0], [200, 300], [0, 300]].map((c) => ({ c, a: Math.atan2(c[1] - P[1], c[0] - P[0]) }));
    const norm = (x) => ((x % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const pieces = [];
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, from = norm(ang[i]), span = norm(ang[j] - ang[i]);
      const cs = corners.filter((x) => norm(x.a - from) > 0 && norm(x.a - from) < span).sort((x, y) => norm(x.a - from) - norm(y.a - from)).map((x) => x.c);
      pieces.push({ pts: [P, M[i], M[j]], inn: true });
      pieces.push({ pts: [M[i], E[i], ...cs, E[j], M[j]], inn: false });
    }
    const f1 = (v) => v.toFixed(1);
    const segs = (list) => list.map(([x, y]) => `M${f1(x[0])} ${f1(x[1])}L${f1(y[0])} ${f1(y[1])}`).join('');
    const near = segs(M.map((m) => [P, m])), far = segs(M.map((m, i) => [m, E[i]])) + segs(M.map((m, i) => [m, M[(i + 1) % N]]));
    inner.insertAdjacentHTML('beforeend', `<i class="sq-glow" style="--px:${f1(P[0] / 2)}%;--py:${f1(P[1] / 3)}%"></i>
      <svg class="sq-cracks" viewBox="0 0 200 300" preserveAspectRatio="none" aria-hidden="true">
        <g class="s1"><path class="g" d="${near}"/><path class="c" d="${near}"/></g><g class="s2"><path class="g" d="${far}"/><path class="c" d="${far}"/></g>
      </svg>`);
    const glow = inner.querySelector('.sq-glow'), cracks = inner.querySelector('.sq-cracks');
    // куски рубашки — заранее, пока бегут трещины (скрыты): в миг разлома только показываем их, без постройки и раскладки
    const bg = `url("${backImg.src}")`;
    const els = pieces.map(({ pts, inn }) => {
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      const x0 = Math.min(...xs), y0 = Math.min(...ys), bw = Math.max(...xs) - x0, bh = Math.max(...ys) - y0;
      const cx = xs.reduce((u, v) => u + v, 0) / pts.length, cy = ys.reduce((u, v) => u + v, 0) / pts.length;
      const el = document.createElement('i');
      el.className = 'sq-piece';
      el.style.visibility = 'hidden';
      el.style.cssText = `left:${f1(x0 * s)}px;top:${f1(y0 * s)}px;width:${f1(bw * s)}px;height:${f1(bh * s)}px;background-image:${bg};background-size:${f1(w)}px ${f1(h)}px;`
        + `background-position:${f1(-x0 * s)}px ${f1(-y0 * s)}px;clip-path:polygon(${pts.map((p) => `${f1((p[0] - x0) * s)}px ${f1((p[1] - y0) * s)}px`).join(',')});`
        + `transform-origin:${f1((cx - x0) * s)}px ${f1((cy - y0) * s)}px`;
      el.style.visibility = 'hidden';
      inner.append(el);
      return { el, cx, cy, inn };
    });
    // два толчка — трещины от середины к краям, рубашка разгорается
    haptic('medium');
    sfx('crack');
    play(cracks.querySelector('.s1'), [{ opacity: 0 }, { opacity: 1 }], { duration: 70 });
    await jolt(3);
    await wait(ff || reduced ? 0 : 110);
    haptic('heavy');
    sfx('crack');
    play(cracks.querySelector('.s2'), [{ opacity: 0 }, { opacity: 1 }], { duration: 70 });
    play(glow, [{ opacity: 0 }, { opacity: 0.55 }], { duration: 160 });
    await jolt(4);
    await play(glow, [{ opacity: 0.55 }, { opacity: 1 }], { duration: 150, easing: 'ease-in' });
    for (const { el } of els) el.style.visibility = '';
    backImg.style.visibility = 'hidden';
    front.style.visibility = '';
    glow.remove(); cracks.remove();
    haptic('heavy');
    sfx('shatter');
    for (const { el, cx, cy, inn } of els) {
      const dx = cx - P[0], dy = cy - P[1], d = Math.hypot(dx, dy) || 1;
      const dist = (inn ? rn(70, 130) : rn(150, 260)) * (w / 220);
      const tx = (dx / d) * dist, ty = (dy / d) * dist + rn(30, 70);
      play(el, [{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.55 }, { transform: `translate(${f1(tx)}px, ${f1(ty)}px) rotate(${f1(rn(-140, 140))}deg) scale(${f1(rn(1.05, 1.25))})`, opacity: 0 }],
        { duration: rn(560, 720), delay: inn ? 0 : 30, easing: 'cubic-bezier(.15, .6, .3, 1)', fill: 'backwards' }).then(() => el.remove());
    }
    play(flash, [{ opacity: 0.75 }, { opacity: 0 }], { duration: 280, easing: 'ease-out' });
    shine();
    // в обёртке: промис из async-функции иначе «склеится» с ней, и подпись ждала бы, пока карта встанет
    return { hop: play(card, [{ transform: 'scale(1.06)' }, { transform: 'scale(.98)', offset: 0.6 }, { transform: 'none' }], { duration: 300, easing: 'ease-out' }) };
  };
  const waitTap = () => (seq.skipped ? Promise.resolve() : new Promise((res) => { tapRes = res; }));
  wrap.addEventListener('click', (e) => {
    if (e.target.closest('.sq-skip')) return;
    const pick = e.target.closest('[data-sq]');
    if (pick) { finalRes?.(pick.dataset.sq); return; }
    if (finalRes) return; // итог одной крутки ждёт кнопку; «Похвастаться» и прочее — своими обработчиками
    if (busy) { rush(); return; }
    if (tapRes) { const r = tapRes; tapRes = null; r(); }
  });
  skipBtn?.addEventListener('click', (e) => { e.stopPropagation(); seq.skip(); });
  const seq = {
    skipped: false,
    // обычная карта: подъём, переворот, подпись, ждём нажатия, обратно в веер лицом вверх.
    // assemble — карта собрана из осколков: вместо переворота рубашка трескается и разлетается (crackOpen).
    // auto — через столько мс карта уходит сама (Common и Rare), нажатие — сразу; 0 — ждём нажатия.
    // faceUp — карта уже открыта своей сценой (Legendary, Mythic): поднимается лицом, без переворота.
    // stay — одна крутка: карта остаётся на экране с подписью, дальше seq.final (итог прямо здесь, без окна).
    // from — «повышение»: рубашка была этой редкостью, поднятая — меняется на настоящую (upgrade), потом переворот.
    async show(k, { html, rarity, label, name, tag = '', face, assemble = false, auto = 0, faceUp = false, stay = false, from = '' }) {
      if (seq.skipped && !stay) { seq.land(k, face); return; }
      busy = true;
      // Лицо карты: арт в разметке карты — loading="lazy", а лицо до разворота скрыто. На iPhone (WebKit) такая картинка
      // начинала грузиться и расшифровываться только на развороте — на растяжке после переворота была пустая рамка
      // (21.11.2026, хозяин игры: «когда скейл крутки идет обложка пропадает»; в Chromium она грузится сразу — стенд этого не
      // показывал). Грузим сразу и до переворота ждём расшифровки — не дольше 0,6 с (подъём и так идёт 0,43 с)
      front.innerHTML = String(html).replace(/ loading="lazy"/g, '');
      const faceReady = Promise.race([Promise.all([...front.querySelectorAll('img')].map((im) => (im.decode ? im.decode() : Promise.resolve()).catch(() => {}))), wait(600)]);
      haptic('light');
      const up = from && !faceUp;
      await rise(k, up ? from : rarity, faceUp, !assemble);
      if (up) await upgrade(k, rarity);
      if (!ff) await faceReady;
      let hop;
      if (faceUp) hop = Promise.resolve();
      else if (assemble) ({ hop } = await crackOpen());
      else {
        const epic = TIERS.indexOf(rarity) === 2;
        if (epic) await charge();
        // переворот: рубашка сжимается в ребро, на развороте — лицо. Весь ход — одним заказом (FLIP выше): масштаб —
        // одна анимация с прежними кривыми по отрезкам, смена рубашки на лицо — прозрачностью в миг ребра
        const T = FLIP.squeeze + FLIP.turn, edge = FLIP.squeeze / T, snap = edge + 0.002;
        hop = play(inner, [{ transform: 'scaleX(1)', easing: calmMotion() ? FLIP.inCalm : FLIP.in }, { transform: 'scaleX(.02)', offset: edge, easing: FLIP.out1 },
          { transform: 'scaleX(1.06)', offset: edge + (1 - edge) * FLIP.peak, easing: FLIP.out2 }, { transform: 'none' }], { duration: T });
        play(backImg, [{ opacity: 1 }, { opacity: 1, offset: edge }, { opacity: 0, offset: snap }, { opacity: 0 }], { duration: T });
        play(front, [{ opacity: FLIP.hid }, { opacity: FLIP.hid, offset: edge }, { opacity: 1, offset: snap }, { opacity: 1 }], { duration: T });
        // миг ребра — по таймеру (перемотка нажатием кончает анимации сразу — тогда не ждём): звук, отдача и вспышка
        // могут прийти на кадр-другой позже, движение карты от этого не зависит
        await Promise.race([wait(ff || reduced ? 0 : FLIP.squeeze), hop]);
        backImg.style.visibility = 'hidden';
        card.classList.remove('charge');
        haptic(TIERS.indexOf(rarity) >= 2 ? 'heavy' : 'medium');
        sfx('flip');
        // у Epic на развороте — мягкая вспышка, кольцо и блик (как у собранной из осколков, без трещин)
        if (epic) { play(flash, [{ opacity: 0.45 }, { opacity: 0 }], { duration: 260, easing: 'ease-out' }); shine(); }
      }
      if (!faceUp) { sfx('reveal', rarity); if (!ff) pop(rarity, assemble); }
      const last = seen >= n;
      const hint = stay ? '' : auto ? '<i class="sq-auto"><i></i></i>' : `<small class="sq-hint"><span>${last ? $t('Нажми — итог') : $t('Нажми — дальше')}</span></small>`;
      cap.innerHTML = `<span class="sq-rar">${label}</span><b class="sq-name">${name}</b>${tag ? `<span class="sq-tag">${tag}</span>` : ''}${hint}`;
      [...cap.children].forEach((c, i) => play(c, [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: 60 + i * 70, easing: 'cubic-bezier(.2, .8, .3, 1)', fill: 'backwards' }));
      await hop;
      busy = false;
      ff = false;
      if (stay) return;
      if (auto && !seq.skipped) {
        // полоска под подписью заполняется, пока карта стоит; нажатие — дальше сразу
        const bar = cap.querySelector('.sq-auto > i');
        if (bar && !reduced) bar.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: auto, easing: 'linear', fill: 'forwards' });
        await Promise.race([waitTap(), wait(auto)]);
        tapRes = null;
      } else await waitTap();
      busy = true;
      play(cap, [{ opacity: 1 }, { opacity: 0 }], { duration: 160 });
      play(rays, [{ opacity: 1 }, { opacity: 0 }], { duration: 260 });
      await play(card, [{ transform: 'none' }, { transform: slot(k) }], { duration: 330, easing: 'cubic-bezier(.5, 0, .75, 1)' });
      setFace(k, face);
      card.classList.remove('on');
      front.innerHTML = '';
      busy = false;
    },
    // редкая: рубашка поднимается, дрожит, разгорается — и белая вспышка; дальше своя сцена карты.
    // from — «повышение»: поднимается рубашка этой редкости и сначала меняется на настоящую (upgrade).
    async lift(k, rarity, from = '') {
      busy = true;
      front.innerHTML = '';
      haptic('medium');
      const up = from && !seq.skipped;
      await rise(k, up ? from : rarity);
      if (up) await upgrade(k, rarity);
      card.classList.add('charge');
      sfx('charge');
      haptic('heavy');
      await play(card, [{ transform: 'none' }, { transform: 'translate(-3px, 1px) rotate(-1.4deg)' }, { transform: 'translate(3px, -2px) rotate(1.4deg)' },
        { transform: 'translate(-2px, 2px) rotate(-1deg) scale(1.03)' }, { transform: 'translate(2px, -1px) rotate(1deg) scale(1.05)' }, { transform: 'scale(1.08)' }], { duration: 560, easing: 'linear' });
      await play(flash, [{ opacity: 0 }, { opacity: 1 }], { duration: 170, easing: 'ease-in' });
      card.classList.remove('on', 'charge');
      rays.style.opacity = '0';
      busy = false;
    },
    // сцена сыграла: карта уже лежит в веере лицом вверх, вспышка гаснет
    async back(k, face) {
      const app = document.querySelector('#app');
      if (app) app.inert = true; // сцена карты, закрываясь, вернула интерфейсу нажатия — веер ещё на экране
      setFace(k, face);
      ff = false;
      await play(flash, [{ opacity: 1 }, { opacity: 0 }], { duration: 320, easing: 'ease-out' });
    },
    // Common и Rare десятки — разом, волной прямо в веере, пока он по центру (16.11.2026, разбор круток: по одной они
    // тянули десятку на 20–25 с, а интересного в ней одна-две карты). Рубашка сжимается в ребро, на её месте
    // разворачивается лицо, соседняя — через 90 мс; новые и собранные из осколков — с меткой (fresh). Каждая звучит нотой
    // выше прежней — арпеджио по ладу интерфейса, новая — ярче (sfx 'wave'). Потом — подпись со сводкой (note) и пауза
    // с полоской; нажатие — дальше сразу. Крупно по одной после неё — только Epic и выше.
    async wave(items, note = '') {
      if (!items.length) return;
      busy = true;
      haptic('light');
      await spread();
      await wait(ff || reduced ? 0 : 160); // сетка встала — короткая пауза, потом волна
      const flips = items.map(({ k, face, fresh }, i) => {
        const f = fan[k], back = f.querySelector('.back-art');
        const turn = () => {
          setFace(k, face);
          if (fresh) f.insertAdjacentHTML('beforeend', `<b class="op-fresh">${fresh}</b>`); // в сетке нахлёста нет — метку видно
          const el = f.querySelector('.op-face');
          sfx('wave', `${i}:${fresh ? 1 : 0}:${k % 5}`); // арпеджио: каждая следующая — нота выше, новая — ярче
          return el ? play(el, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1.06)', offset: 0.7 }, { transform: 'none' }], { duration: 280, easing: 'ease-out' }) : null;
        };
        return back ? play(back, [{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: 150, delay: i * 90, easing: 'ease-in', fill: 'backwards' }).then(turn) : turn();
      });
      await Promise.all(flips);
      seen += items.length;
      setCount();
      haptic('medium');
      cap.innerHTML = `${note}<i class="sq-auto"><i></i></i>`;
      [...cap.children].forEach((c, i) => play(c, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: i * 60, easing: 'cubic-bezier(.2, .8, .3, 1)', fill: 'backwards' }));
      busy = false;
      ff = false;
      if (!seq.skipped) {
        const hold = seen >= n ? 1400 : 1100;
        const bar = cap.querySelector('.sq-auto > i');
        if (bar && !reduced) bar.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: hold, easing: 'linear', fill: 'forwards' });
        await Promise.race([waitTap(), wait(hold)]);
        tapRes = null;
      }
      play(cap, [{ opacity: 1 }, { opacity: 0 }], { duration: 160 });
    },
    // одна крутка: итог прямо на экране показа (16.11.2026, разбор: карта показывалась дважды — во весь экран и потом
    // в окне «Твоя карта» почти без сведений) — под подписью что дала карта (шкала) и кнопки. Ответ — 'again' | 'done'.
    final(html) {
      const res = document.createElement('div');
      res.className = 'sq-res';
      res.innerHTML = html;
      cap.append(res);
      cap.classList.add('final');
      play(res, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: 120, easing: 'cubic-bezier(.2, .8, .3, 1)', fill: 'backwards' });
      res.querySelector('[data-sq="done"]')?.focus({ preventScroll: true });
      return new Promise((resolve) => { finalRes = (v) => { finalRes = null; seq.closed = true; resolve(v); }; });
    },
    // без показа (после «Пропустить»): карта в веере переворачивается на месте
    land(k, face) {
      seen += 1;
      setCount();
      setFace(k, face);
      const el = fan[k].querySelector('.op-face');
      if (el && !reduced) el.animate([{ transform: 'scale(.3)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, delay: (k % 10) * 45, easing: 'cubic-bezier(.3, 1.5, .5, 1)', fill: 'backwards' });
    },
    skip() {
      if (finalRes) { finalRes('done'); return; } // Esc на итоге одной крутки — «Готово»
      if (seq.skipped) return;
      seq.skipped = true;
      if (skipBtn) skipBtn.disabled = true;
      rush();
      if (tapRes) { const r = tapRes; tapRes = null; r(); }
    },
    // все открыты: подпись и затемнение уходят, веер поднимается — видно всё, что выпало
    async end() {
      ff = false;
      play(top, [{ opacity: 1 }, { opacity: 0 }], { duration: 220 });
      play(rays, [{ opacity: getComputedStyle(rays).opacity }, { opacity: 0 }], { duration: 220 });
      play(shade, [{ opacity: 1 }, { opacity: 0.55 }], { duration: 380 });
      if (!one && lowered) await play(box, [{ transform: box.style.transform || 'none' }, { transform: 'none' }], { duration: 460, easing: 'cubic-bezier(.3, .8, .3, 1)' });
      await wait(reduced ? 0 : 520);
    },
  };
  // затемнение — поверх фона сцены, но под веером; вниз «рукой» веер уходит перед первой крупной картой (lower).
  // Фон пакета (лучи, лепестки, кольцо) прячется, только когда затемнение его закрыло: раньше он пропадал в тот же кадр,
  // и переход веер → сетка дёргался (16.11.2026)
  play(shade, [{ opacity: 0 }, { opacity: 1 }], { duration: 720, easing: 'ease-in-out' }).then(() => wrap.classList.add('seq-hide'));
  return seq;
}

// Картинки заранее: начать загрузку и расшифровку, пока идёт запрос к серверу, — экран пака появится без рывка.
const warmKeep = new Set();
export function warmImages(srcs) {
  for (const src of srcs) {
    if (!src) continue;
    const im = new Image();
    im.decoding = 'async';
    im.src = src;
    warmKeep.add(im);
    (im.decode ? im.decode() : Promise.resolve()).catch(() => {}).finally(() => setTimeout(() => warmKeep.delete(im), 30000));
  }
}

// ---------------------------------------------------------------- вылет одной карты из пака: покадрово (iPhone)
// 26.11.2026, хозяин игры: «в основном боте когда открываешь 1 карту анимация поворота карты лагает», после двух правок
// скорости — «все лагает поворот», потом запись экрана с iPhone (iOS 18.7). По кадрам записи: всё вокруг идёт ровно
// (лучи, пакет, искры — искры на iPhone рисует сама страница, и они сдвигаются каждый кадр), карта проявляется плавно,
// а её движение стоит: после вскрытия она 0,3–0,5 с висит маленькой полоской «ребром» — в позе, где её застал второй
// кадр, — и одним кадром оказывается на месте. Ни полёта, ни вращения. Анимацию opCardOne (fx.css) движок iPhone считает
// отданной видеочипу и сам больше не считает, а видеочип ведёт из неё только прозрачность; поза обновляется, лишь когда
// страница пересчитывает стили по другой причине (в записи — через 0,47 и 0,65 с после вскрытия) и на ключе 70%.
// Поэтому в движках не на Chromium вылет ведёт этот код: поза — на каждый кадр страницы, обычными стилями, без анимации
// браузера (тем же путём до экрана доходят искры). Движение то же: ключи и кривая — как у opCardOne, менять вместе
// (сверяет test/perf-pack.test.js). В Chromium (Android, Telegram на компьютере) остаётся анимация из fx.css — там она
// идёт на видеочипе и проверена покадрово.
const FLY_JS = !/Chrome\/\d/.test(navigator.userAgent); // «Chrome/» — только у Chromium (как BURST_IN_WORKER)
const FLY = (() => {
  const bez = (x1, y1, x2, y2) => (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0, hi = 1;
    for (let i = 0; i < 32; i++) { const u = (lo + hi) / 2; if (3 * (1 - u) * (1 - u) * u * x1 + 3 * (1 - u) * u * u * x2 + u * u * u < x) lo = u; else hi = u; }
    const u = (lo + hi) / 2;
    return 3 * (1 - u) * (1 - u) * u * y1 + 3 * (1 - u) * u * u * y2 + u * u * u;
  };
  const E = bez(0.2, 1.15, 0.35, 1); // кривая вылета — своя на каждом отрезке между ключами, как animation-timing-function
  // t — мс от начала движения (после задержки), turn — с какого поворота карта выходит, градусы (--op-turn).
  // o — прозрачность; y — доля пути «в центр» (−50% + --y); lift — ещё вверх, px; s — масштаб; a — поворот, градусы
  const pose = (t, turn) => {
    const o = t < 300 ? Math.min(1, Math.max(0, E(t / 300))) : 1;
    if (t < 700) { const p = E(t / 700); return { o, y: p, lift: 14 * p, s: 0.2 + 0.88 * p, a: turn + (-14 - turn) * p }; }
    const q = E((t - 700) / 300);
    return { o, y: 1, lift: 14 * (1 - q), s: 1.08 - 0.08 * q, a: -14 + 14 * q };
  };
  return { delay: 150, dur: 1000, hid: '0.0015', pose }; // hid — «нарисована, но не видна» (как лицо перед разворотом, FLIP.hid)
})();
function flyOne(wrap, card, turn) {
  let t0 = 0, raf = 0, done = false;
  const put = (t) => {
    const p = FLY.pose(Math.max(0, t), turn);
    // на время задержки карта уже нарисована под почти нулевой прозрачностью: первый видимый кадр — без первой отрисовки
    card.style.opacity = t < 0 ? FLY.hid : String(Math.max(+FLY.hid, +p.o.toFixed(4)));
    card.style.transform = `translate(-50%, calc(${p.y.toFixed(5)} * (-50% + var(--y)) - ${p.lift.toFixed(2)}px)) scale(${p.s.toFixed(4)}) rotateY(${p.a.toFixed(2)}deg)`;
  };
  const end = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    card.style.opacity = '1';
    card.style.transform = 'translate(-50%, calc(-50% + var(--y)))'; // как последний ключ opCardOne
  };
  const step = (ts) => {
    if (done || !wrap.isConnected) return;
    if (!t0) t0 = ts;
    const t = ts - t0 - FLY.delay;
    if (t >= FLY.dur) { end(); return; }
    put(t);
    raf = requestAnimationFrame(step);
  };
  put(-1);
  raf = requestAnimationFrame(step);
  return { stop: end };
}

// faces — лица карт (разметка из app.js): кладутся в карты веера сразу, скрытыми, пока пакет лежит на экране, — на волне и
// при показе карта только переворачивается, без новой разметки посреди анимации (16.11.2026: «пролагивает анимация»)
export function openPack({ best = 'common', count = 1, title = $t('Стандартный пак'), art = '', cover = '', cut = 0.07, rarities = [], verses = [], kind = 'std', handoff = null, sequence = null, faces = [] } = {}) {
  if (reduced) return Promise.resolve();
  const color = RARITY_COLOR[best] || RARITY_COLOR.common;
  const big = best === 'legendary' || best === 'mythic';
  const one = count === 1;
  const n = one ? 1 : Math.min(count, 10);
  const cards = Array.from({ length: n }, (_, k) => {
    const r = rarities[k] || 'common';
    const off = k - (n - 1) / 2;
    const x = one ? 0 : off * 37;
    const y = one ? -18 : Math.round(-20 - (((n - 1) / 2) ** 2 - off * off) * 2.6);
    const rot = one ? 0 : off * 5.5;
    const tier = TIERS.indexOf(r);
    return `<i class="op-card ${tier >= 2 ? 'glow' : ''} ${tier >= 3 ? 'hot' : ''}" style="--x:${x}%;--y:${y}px;--r:${rot}deg;--k:${k};--cc:${RARITY_COLOR[r]}"><img class="back-art" src="${backSrc(r, verses[k])}" srcset="${backSrc(r, verses[k], 96)} 96w, ${backSrc(r, verses[k], 160)} 160w, ${backSrc(r, verses[k], 240)} 240w, ${backSrc(r, verses[k])} 400w" sizes="${one ? '150px' : '76px'}" alt="" width="400" height="600">${faces[k] ? `<span class="op-face">${String(faces[k]).replace(/ loading="lazy"/g, '')}</span>` : ''}</i>`; // лицо скрыто до переворота — без lazy (см. show в packSeq)
  }).join('');
  const wrap = document.createElement('div');
  wrap.className = `op-wrap pk-wrap op-${best} op-k-${kind === 'verse' ? 'verse' : 'std'} ${big ? 'op-big' : ''} ${one ? 'op-one' : 'op-ten'} ${cover ? 'has-cover' : ''} ${one && FLY_JS ? 'fly-js' : ''}`;
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  wrap.setAttribute('aria-label', $t('Открытие набора'));
  wrap.style.setProperty('--rc', color);
  wrap.style.setProperty('--tc', '#f2b3ff');
  const turn = calmMotion() ? 180 : 540; // с какого поворота выходит одна карта: fx.css opCardOne, на iPhone — flyOne
  wrap.style.setProperty('--op-turn', `${turn}deg`);
  if (cover) { wrap.style.setProperty('--cover', `url('${cover}')`); wrap.style.setProperty('--cut', String(cut)); }
  wrap.innerHTML = `
    ${art ? `<div class="op-bg" aria-hidden="true"><i class="op-bg-in" style="background-image:url('${art}')"></i></div>` : ''}
    <div class="op-rays" aria-hidden="true"><i class="op-rays-in"></i></div>
    <div class="op-petals" aria-hidden="true">${'<i></i>'.repeat(10)}</div>
    <div class="op-ring" aria-hidden="true"></div>
    <div class="op-beam" aria-hidden="true"><i class="op-beam-in"></i></div>
    <div class="op-stage" aria-hidden="true">
      <div class="op-pack">
        ${cover ? '<canvas class="op-sh" aria-hidden="true"></canvas><i class="op-strip-sh" aria-hidden="true"><canvas class="op-sh"></canvas></i>' : ''}
        <div class="op-body">
          ${cover ? `<img class="op-cover" src="${cover}" alt="" width="660" height="1020" decoding="async"><i class="op-glow"></i>` : ''}
          <div class="op-foil"></div>
          <div class="op-logo"><img src="/visuals/logo-mark.webp" alt="UWU" width="800" height="228"></div>
          <div class="op-band"><i class="op-seal"><svg viewBox="0 0 24 24"><path d="M12 3.2c1.6 1.6 1.9 3.6.9 5.4 1.9-1 4-.5 5.4 1.1-1.1 2-3 2.9-5 2.6 1.6 1.4 2 3.4 1.2 5.4-2.1-.3-3.6-1.7-3.9-3.7-.6 2-2.3 3.4-4.4 3.5-.6-2.1.1-4.1 1.9-5.3-2 .1-3.7-1-4.6-3 1.6-1.4 3.7-1.7 5.5-.6-.9-1.9-.4-3.9 1.1-5.4z"/><circle cx="12" cy="11.8" r="1.6"/></svg></i></div>
          <div class="op-title">${title}</div>
          <div class="op-count">${one ? $t('1 крутка') : `${$t('{0} круток', count)}`}</div>
        </div>
        <div class="op-strip"><span>▲</span></div>
        <div class="op-seam"></div>
      </div>
    </div>
    <div class="op-cards" aria-hidden="true">${cards}</div>
    <div class="op-hint" aria-hidden="true"><span><i class="op-up"></i>${$t('Потяни вверх или нажми')}</span></div>
    <div class="op-actions"><button class="btn primary" data-pack="open">${$t('Открыть')}</button><button class="btn" data-pack="skip">${$t('Пропустить')}</button></div>
    <div class="op-flash"></div>
    <canvas class="fx-layer"></canvas>`;
  document.body.append(wrap);
  wrap.querySelector('.op-cover')?.addEventListener('error', () => wrap.classList.remove('has-cover'));
  if (one && FLY_JS) wrap.querySelector('.op-card .back-art')?.decode?.().catch(() => {}); // рубашка расшифрована до вылета (flyOne)
  const shadow = cover ? packShadow(wrap, cut, '#f2b3ff') : null; // тень пакета — заранее, фильтр снимается (packShadow); цвет — начальный --tc
  wrap._shadow = shadow; // как wrap._seq: стенд сверки перекрашивает свечение без разгорания
  const app = document.querySelector('#app');
  const previousFocus = document.activeElement;
  const open = wrap.querySelector('[data-pack="open"]');
  const skip = wrap.querySelector('[data-pack="skip"]');
  const stage = wrap.querySelector('.op-stage');
  // интерфейс под сценой выключаем и ставим фокус кадром позже: и то и другое пересчитывает стили всей страницы,
  // а в первом кадре браузер и так рисует сцену целиком (было ~50 мс на среднем телефоне — рывок при появлении)
  haptic('light');
  duck(true); // музыка уступает пакету и его сценам — до конца показа (finish)
  return new Promise((resolve) => {
    let opening = false;
    let finished = false;
    let covered = false;
    const cover = (on) => { if (covered === on) return; covered = on; sceneCover(on); };
    requestAnimationFrame(() => requestAnimationFrame(() => { if (!finished) { app.inert = true; open.focus({ preventScroll: true }); } }));
    const finish = () => {
      if (finished) return;
      finished = true;
      shadow?.stop();
      duck(false);
      cover(false);
      app.inert = false;
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
      wrap.remove();
      resolve();
    };
    const go = async () => {
      if (opening || finished) return;
      opening = true;
      shadow?.now(); // тени пакета ещё не нарисованы (нажали сразу) — рисуем до разгорания и срыва
      cover(true); // экран пака уже непрозрачный — страница под ним не рисуется до полёта карт в итог
      open.disabled = true;
      skip.focus({ preventScroll: true });
      wrap.style.setProperty('--pull', 0);
      wrap.classList.add('charge');
      // свет разгорается по редкостям до лучшей
      const top = TIERS.indexOf(best);
      const steps = TIERS.slice(Math.min(1, top), top + 1);
      for (const [k, tier] of steps.entries()) {
        if (finished) return;
        wrap.style.setProperty('--tc', RARITY_COLOR[tier]);
        shadow?.tint(RARITY_COLOR[tier]);
        wrap.style.setProperty('--heat', ((k + 1) / steps.length).toFixed(2));
        wrap.dataset.tier = tier;
        wrap.classList.remove('beat');
        void wrap.offsetWidth;
        wrap.classList.add('beat');
        haptic(k >= 2 ? 'heavy' : k ? 'medium' : 'light');
        sfx('beat', k);
        await wait(k === steps.length - 1 ? (big ? 560 : 380) : 330);
      }
      if (finished) return;
      wrap.classList.add('tear');
      // iPhone: вылет одной карты — покадрово из кода; анимация opCardOne там выключена стилем (.fly-js в fx.css)
      const fly = one && FLY_JS ? flyOne(wrap, wrap.querySelector('.op-card'), turn) : null;
      haptic(big ? 'heavy' : 'medium');
      sfx('tear', big);
      if (big) notifyHaptic('success');
      const r = wrap.querySelector('.op-pack').getBoundingClientRect();
      const layer = wrap.querySelector('canvas.fx-layer');
      burstOn(layer, { x: r.left + r.width / 2, y: r.top + r.height * 0.12, color, count: big ? 120 : 70, power: big ? 1.5 : 1.1, gold: best === 'legendary' || best === 'mythic', petals: true });
      // карты вылетают одна за другой — лёгкая отдача на каждую
      if (!one) for (let k = 0; k < n; k += 3) setTimeout(() => { if (!finished) { haptic('soft'); sfx('deal'); } }, 260 + k * 55);
      await wait(one ? 1250 : 1150 + n * 55);
      if (finished) return;
      fly?.stop(); // вылет к этому времени окончен (1,15 с); кадры страницы придержали — карта всё равно встаёт на место
      let closed = false;
      if (sequence) {
        // карты по одной на весь экран (очередь и сцены редких ведёт app.js), потом — в окно итога
        const seq = packSeq(wrap, one, verses);
        wrap._seq = seq;
        try { await sequence(seq); } catch (e) { console.error(e); }
        closed = !!seq.closed; // одна крутка: итог показан прямо здесь (seq.final) — окна с картами не будет
        cover(false); // страница возвращается, пока веер поднимается, — к полёту карт она уже разложена
        if (!closed) await seq.end();
        wrap._seq = null;
        if (finished) return;
      }
      cover(false);
      if (handoff && !closed) {
        // Передача в окно с картами: оно уже открыто под сценой (handoff вернул места карт в нём),
        // карты перелетают каждая на своё место, фон сцены растворяется. Только transform и opacity.
        let targets = [];
        try { targets = handoff() || []; } catch {}
        await flyToTargets(wrap, targets);
      } else {
        wrap.classList.add('out');
        await wait(320);
      }
      finish();
    };
    // Сам пакет не открывается (16.11.2026, разбор круток: через 5 с он рвался без игрока — разрыв и есть ритуал).
    open.addEventListener('click', go);
    skip.addEventListener('click', finish);
    // жест: тянешь набор вверх — полоска приподнимается, дотянул — набор рвётся
    let y0 = null;
    stage.addEventListener('dragstart', (e) => e.preventDefault()); // мышью картинку пакета не «вытаскивать»: это обрывало протяжку
    stage.addEventListener('pointerdown', (e) => { if (!opening) { y0 = e.clientY; stage.setPointerCapture?.(e.pointerId); } });
    stage.addEventListener('pointermove', (e) => {
      if (y0 === null || opening) return;
      const pull = Math.max(0, Math.min(1, (y0 - e.clientY) / 90));
      wrap.style.setProperty('--pull', pull.toFixed(3));
      if (pull >= 1) { y0 = null; go(); }
    });
    const release = (e) => {
      if (y0 === null) return;
      const moved = Math.abs(y0 - e.clientY);
      y0 = null;
      wrap.style.setProperty('--pull', 0);
      if (moved < 8) go(); // простое нажатие
    };
    stage.addEventListener('pointerup', release);
    stage.addEventListener('pointercancel', () => { y0 = null; wrap.style.setProperty('--pull', 0); });
    wrap.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { if (wrap._seq) wrap._seq.skip(); else finish(); }
      if (event.key === 'Tab') {
        event.preventDefault();
        (document.activeElement === skip && !open.disabled ? open : skip).focus();
      }
    });
  });
}

// Большой ревил: Legendary и Mythic выходят на весь экран с лучами и искрами.
export function bigReveal({ cardHtml, rarity, label, name, sub }) {
  const color = RARITY_COLOR[rarity] || RARITY_COLOR.legendary;
  const el = document.createElement('div');
  el.className = `rv-wrap rv-${rarity}`;
  el.style.setProperty('--rc', color);
  el.innerHTML = `
    <div class="rv-rays"></div>
    <div class="rv-beams" aria-hidden="true"></div>
    <i class="rv-ring" aria-hidden="true"></i><i class="rv-ring two" aria-hidden="true"></i>
    <div class="rv-card">${cardHtml}</div>
    <div class="rv-label">${label}</div>
    <div class="rv-name">${name}</div>
    ${sub ? `<div class="rv-sub">${sub}</div>` : ''}
    <div class="rv-tap"><span class="blink">${$t('Нажми, чтобы продолжить')}</span></div>
    <canvas class="fx-layer"></canvas>`;
  document.body.append(el);
  split(el.querySelector('.rv-label'), 'chars');
  split(el.querySelector('.rv-name'));
  rollNumber(el.querySelector('.rv-card .bt'), undefined, { delay: 700 });
  notifyHaptic('success');
  if (!reduced) {
    setTimeout(() => {
      const r = el.querySelector('.rv-card').getBoundingClientRect();
      burst(el.querySelector('canvas'), { x: r.left + r.width / 2, y: r.top + r.height / 2, color, count: 160, power: 1.5, gold: true });
    }, 420);
  }
  return new Promise((resolve) => {
    let done = false;
    const close = () => {
      if (done) return;
      done = true;
      el.classList.add('out');
      setTimeout(() => { el.remove(); resolve(); }, 320);
    };
    setTimeout(() => el.addEventListener('click', close), 700);
  });
}

// ---------------------------------------------------------------- бой
// Заставка: капитаны встречаются на иллюстрированном подиуме, в центре — медальон «vs».
// Соперник сверху, ты снизу — как потом в самом бою; у каждого карта и плашка рядом, по диагонали друг от друга.
// Заголовок, обе стороны, медальон и проводница стоят в одной сетке и делят высоту экрана (theme.css, «.vs-duo»):
// раньше карта и плашка шли столбиком, и на невысоком экране нижняя плашка уезжала за край.
// 16.11.2026, разбор экрана: «Убрать гигантскую пустоту», «Сделать кинематографичный переход», «Добавить противостояние
// цветом», «Пол нужно задействовать». На широком экране заголовок с подзаголовком, карты с медальоном, черта и строка
// «Начало битвы» стоят одной группой по центру (skin.css, «заставка vs»). Ход по времени: 0–0,4 с карты влетают с поворотом
// и плавным торможением; 0,4 с — удар: вспышка между ними, медальон 70% → 110% → 100%, искры двух цветов; 0,8–1,5 с —
// по контуру карт пробегает свет, выходят плашки с именами и силой; 1,5–2,05 с — камера подъезжает, медальон вспыхивает;
// 2,05 с — уход «сквозь» сцену в бой. Твоя сторона розовая (поток, огоньки плавно поднимаются), соперника — голубая (поток,
// искры летят быстро и прямо к медальону); под картами — пятно света своего цвета, тень, на широком экране — отражение.
// Только transform и opacity, всё один раз; вспышки — в потоке фона (burst).
export const VS_OUT = 2050;
// Переход в бой (16.11.2026, «сделай с этого экрана плавный переход на остров с боем»): в VS_OUT карта капитана с заставки
// перелетает на своё место на подиуме — летит сама карта заставки, в своём слое над всем (.vs-fly); настоящая карта на
// подиуме спрятана до посадки, после посадки карта заставки за 0,16 с гаснет поверх неё. land(side) — карта капитана в бою
// (или null: капитана нет на подиуме — тогда карта уходит вместе с заставкой), onOut — сигнал бою «камера пошла» (app.js
// ставит #battle.b-arrive: арена наезжает, панели выезжают, бойцы встают на подиумы).
export const VS_LAND = 560;
// Нарисованные прожекторы фона (versus-stage-wide/tall.webp, замер по яркости 16.11.2026): вершина конуса левого луча — доля
// картинки (x, y; выше верхнего края — y < 0), угол оси от вертикали, раствор конуса и длина до пола — в высотах картинки.
// Правый луч — зеркально. Перерисовал фон — перемерь (tools/prompts/versus-stage.md)
const VS_BEAMS = {
  wide: { w: 1600, h: 893, x: 0.16, y: -0.4, a: 23.5, spread: 21, len: 1.45 },
  tall: { w: 900, h: 1612, x: 0.053, y: -0.169, a: 18, spread: 22, len: 1.2 },
};
let vsFlyLayer = null;
const vsFly = (wrap, side, land) => flyCard(wrap, wrap.querySelector(side === 'A' ? '.vs-a .vs-card' : '.vs-b .vs-card'), land?.(side));
// Перелёт карты с заставки на место её бойца в бою: общий для «vs» (карты капитанов) и заставки босса (его карта; 16.11.2026,
// «с экрана босса на экран боя переход как в арене»). Карта ещё не проявилась (нажали до её влёта) — не летит
function flyCard(wrap, card, target) {
  if (!target || !card) return null;
  const r0 = card.getBoundingClientRect(), r1 = target.getBoundingClientRect();
  if (!r0.width || !r1.width || Number(getComputedStyle(card).opacity) < 0.3) return null;
  const w = card.offsetWidth, h = card.offsetHeight;
  const mat = (el) => { const m = getComputedStyle(el).transform; return m && m.startsWith('matrix(') ? m.slice(7, -1).split(',').map(Number) : [1, 0]; };
  const [ca, cb] = mat(card), [wa, wb] = mat(wrap);
  // поворот и масштаб карты (заставку босса могут нажать, пока его карта ещё падает крупной) и наезд камеры заставки
  const rot = (Math.atan2(cb, ca) * 180) / Math.PI, k0 = (Math.hypot(ca, cb) || 1) * (Math.hypot(wa, wb) || 1);
  const cx = r0.left + r0.width / 2, cy = r0.top + r0.height / 2, tx = r1.left + r1.width / 2, ty = r1.top + r1.height / 2;
  card.querySelectorAll('.vs-glow, .vs-floor').forEach((x) => x.remove());
  // на месте карты — пустое место того же размера: иначе плашка рядом прыгает на освободившееся место
  const ph = document.createElement('i'); ph.setAttribute('aria-hidden', 'true');
  ph.style.cssText = `flex:none;display:block;width:${w}px;height:${h}px;visibility:hidden`;
  card.replaceWith(ph);
  if (!vsFlyLayer || !vsFlyLayer.isConnected) { vsFlyLayer = document.createElement('div'); vsFlyLayer.className = 'vs-fly'; vsFlyLayer.setAttribute('aria-hidden', 'true'); document.body.append(vsFlyLayer); }
  card.style.cssText = `position:absolute;left:${(cx - w / 2).toFixed(1)}px;top:${(cy - h / 2).toFixed(1)}px;width:${w}px;height:${h}px;margin:0;animation:none;transform:none`;
  vsFlyLayer.append(card);
  target.style.visibility = 'hidden';
  const a = card.animate([{ transform: `scale(${k0.toFixed(4)}) rotate(${rot.toFixed(2)}deg)` }, { transform: `translate(${(tx - cx).toFixed(1)}px, ${(ty - cy).toFixed(1)}px) scale(${(r1.width / w).toFixed(4)})` }],
    { duration: VS_LAND, easing: 'cubic-bezier(.55, 0, .25, 1)', fill: 'forwards' });
  const done = () => { card.remove(); if (vsFlyLayer && !vsFlyLayer.children.length) { vsFlyLayer.remove(); vsFlyLayer = null; } };
  a.finished.then(() => {
    target.style.visibility = '';
    card.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }).finished.then(done, done);
  }, () => { target.style.visibility = ''; done(); });
  return a;
}
// Разбор экрана «vs» 16.11.2026, хозяин игры выбрал все девять пунктов: подписи на карте растут вместе с картой, у крупной
// карты — полный арт (сначала уменьшенная копия, полный — когда загрузился); кольцо удара — только на ударе; вспышка —
// вокруг медальона и короткая, карты в ударе вздрагивают; звук влёта, удара и ухода в бой (sound.js: vsIn, vsHit, vsGo);
// нажатие — сразу в бой; силы — у медальона с полоской перевеса (на плашках — кубки); свечение капитана по редкости;
// камера подъезжает к медальону, на телефоне слабее. Возвращает обещание: исполняется, когда капитаны сели на подиум.
// Второй разбор того же дня («что ещё можно сделать с новым экраном», выбраны 1–6, 8, 9): до удара зал тёмный, прожекторы
// ведут влетающие карты и к удару садятся на нарисованные лучи фона (VS_BEAMS; на телефоне — на карты), на ударе зал
// зажигается за 0,3 с; фон при наезде камеры приближается вдвое слабее карт (глубина); под подзаголовком — тема дня (chip,
// HTML из app.js); на твоей плашке — серия побед (meStreak, от двух; streakHot — серия уже приносит кубки). Штамп редкости
// у капитана был и снят (хозяин игры: «наклейку мифик и легендарная лучше убрать»): редкость и так видна по кайме.
export function vsIntro(me, opp, { meCard = '', oppCard = '', meAva = '', oppAva = '', meTitle = '', oppTitle = '', mePower = '', oppPower = '', cheer = '', sub = '', land = null, onOut = null,
  meArt = '', oppArt = '', meRarity = '', oppRarity = '', mePowerN = 0, oppPowerN = 0, meTro = '', oppTro = '',
  chip = '', meStreak = 0, streakHot = false, meChamp = false, oppChamp = false } = {}) {
  if (reduced) return Promise.resolve();
  const el = document.createElement('div');
  el.className = 'vs-wrap vs-illustrated vs-duo vs-hold';
  el.setAttribute('role', 'status');
  const streak = meStreak >= 2 ? `<b class="vs-pow vs-streak${streakHot ? ' hot' : ''}"><img src="/visuals/icons/flame.webp?v=2" alt="">${$t('серия {0}', meStreak)}</b>` : '';
  // «#1 сезона» (27.11.2026): метка первого по кубкам в прошлом сезоне — рядом с титулом (стили — CHAMP27 в skin.css; внутри
  // плашки нельзя span и small: у них здесь свои правила с !important)
  const plate = (label, name, ava, title, tro, extra = '', champ = false) => `<div class="vs-player vs-plate">${ava ? `<div class="vs-ava">${ava}</div>` : ''}<div class="vs-pi"><small>${label}</small><span>${name}</span>${champ ? `<div class="vs-trow">${title ? `<em class="vs-title">${title}</em>` : ''}<b class="champ-tag"><i>${$t('#1 сезона')}</i></b></div>` : title ? `<em class="vs-title">${title}</em>` : ''}${tro || extra ? `<span class="vs-meta">${tro ? `<b class="vs-pow vs-tro"><img src="/visuals/icons/trophy.webp?v=2" alt="">${tro}</b>` : ''}${extra}</span>` : ''}</div></div>`;
  // силы — у медальона: твоя слева розовым, соперника справа голубым; под медальоном — полоска перевеса (доля твоей силы)
  const share = mePowerN > 0 && oppPowerN > 0 ? mePowerN / (mePowerN + oppPowerN) : 0;
  const cmp = mePower || oppPower ? `<div class="vs-cmp" aria-hidden="true">${mePower ? `<b class="vs-pw a"><img src="/visuals/icons/beauty.webp?v=1" alt="">${mePower}</b>` : ''}${oppPower ? `<b class="vs-pw b"><img src="/visuals/icons/beauty.webp?v=1" alt="">${oppPower}</b>` : ''}${share ? `<i class="vs-bal"><b style="--p:${share.toFixed(3)}"></b></i>` : ''}</div>` : '';
  const rar = (r) => (r === 'legendary' || r === 'mythic' ? ` r-${r}` : '');
  // частицы сторон — место, путь и размер у каждой свои (псевдослучайно, но одинаково от раза к разу); старт и длина у всех
  // в группе общие: концы конечных анимаций — работа главного потока, пусть она будет одна на группу
  const rnd = (i, k) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
  const motes = (side) => Array.from({ length: 7 }, (_, i) => (side === 'a'
    ? `<i style="--x:${Math.round(-80 + rnd(i, 1) * 160)}px;--y:${Math.round(-30 + rnd(i, 2) * 110)}px;--dx:${Math.round(-26 + rnd(i, 3) * 52)}px;--dy:${Math.round(-90 - rnd(i, 4) * 120)}px;--s:${(0.6 + rnd(i, 5) * 0.7).toFixed(2)}"></i>`
    : `<i style="--x:${Math.round(-50 + rnd(i, 6) * 100)}px;--y:${Math.round(-90 + rnd(i, 7) * 180)}px;--d:${Math.round(90 + rnd(i, 8) * 140)}px;--s:${(0.7 + rnd(i, 9) * 0.8).toFixed(2)}"></i>`)).join('');
  const deco = '<i class="vs-glow" aria-hidden="true"><b></b></i><i class="vs-floor" aria-hidden="true"></i>';
  // фон — свой слой: при наезде камеры он приближается слабее карт. Прожекторы — над затемнением краёв (под ним их почти
  // не видно), гаснут до наезда
  el.innerHTML = `
    <div class="vs-scene" aria-hidden="true">
      <picture>
        <source media="(min-aspect-ratio: 1/1)" srcset="/visuals/versus-stage-wide.webp?v=2">
        <img src="/visuals/versus-stage-tall.webp?v=2" alt="" width="900" height="1612">
      </picture>
    </div>
    <i class="vs-beam l" aria-hidden="true"></i><i class="vs-beam r" aria-hidden="true"></i>
    <i class="vs-flow a" aria-hidden="true"></i><i class="vs-flow b" aria-hidden="true"></i>
    <div class="vs-petals" aria-hidden="true">${'<i></i>'.repeat(8)}</div>
    <div class="vs-motes a" aria-hidden="true">${motes('a')}</div><div class="vs-motes b" aria-hidden="true">${motes('b')}</div>
    <div class="vs-duel">
      <div class="vs-kicker">${$t('Поединок красоты')}${sub ? `<small class="vs-sub">${sub}</small>` : ''}${chip ? `<span class="vs-chip">${chip}</span>` : ''}</div>
      <div class="vs-half vs-b">${plate($t('Соперник'), opp, oppAva, oppTitle, oppTro, '', oppChamp)}<div class="vs-card${rar(oppRarity)}">${oppCard}${deco}</div></div>
      <div class="vs-mid"><img src="/visuals/versus-emblem.webp?v=2" alt="vs" width="512" height="512"><i class="vs-shine" aria-hidden="true"><b></b></i></div>
      <div class="vs-half vs-a"><div class="vs-card${rar(meRarity)}">${meCard}${deco}</div>${plate($t('Твоя команда'), me, meAva, meTitle, meTro, streak, meChamp)}</div>
      ${cheer ? `<div class="vs-guide"><img src="/visuals/mascot-happy.webp?v=2" alt="" width="512" height="468"><span>${cheer}</span></div>` : ''}
      <i class="vs-rule" aria-hidden="true"></i>
      <div class="vs-go"><b>${$t('Начало битвы')}</b><small>${$t('нажми — сразу в бой')}</small><i class="vs-go-bar" aria-hidden="true"><em></em></i></div>
    </div>
    ${cmp}
    <i class="vs-slash" aria-hidden="true"></i><i class="vs-ring" aria-hidden="true"></i><i class="vs-flash" aria-hidden="true"></i>
    <canvas class="fx-layer"></canvas>`;
  document.body.append(el);
  // Сначала все замеры, потом все записи (20.11.2026, нагрев): запись переменной на корень заставки делает устаревшими стили
  // всех её 170 элементов, и следующий же замер пересчитывал их заново — два лишних пересчёта и раскладки прямо в задаче
  // открытия боя (77 мс при ×4 CPU). Ни один замер от записей не зависит: переменные двигают только то, что стоит абсолютно
  // (потоки, частицы, силы, вспышка), а карты и медальон — в сетке .vs-duel; кегль одной карты не меняет ширину другой.
  // удар, кольцо и вспышка — по центру медальона (он теперь не точно посередине экрана: сверху заголовок, снизу проводница)
  const midEl = el.querySelector('.vs-mid');
  const mid = midEl.getBoundingClientRect();
  const cy = mid.top + mid.height / 2;
  // полширины медальона: силы встают по бокам от него. Ширина — без трансформации (offsetWidth): в первый кадр медальон
  // уменьшен своим появлением до 70%, и по прямоугольнику на экране силы залезали на него
  const midW = midEl.offsetWidth;
  // прожекторы: вершина, длина и углы — от прямоугольника картинки на экране (object-fit: cover — та же арифметика). Широкая
  // картинка — при тех же условиях, что и <source> (ширина ≥ высоты)
  const wideBg = matchMedia('(min-aspect-ratio: 1/1)').matches, g = wideBg ? VS_BEAMS.wide : VS_BEAMS.tall;
  const sw = el.clientWidth || innerWidth, sh = el.clientHeight || innerHeight, k = Math.max(sw / g.w, sh / g.h);
  // середина элемента в заставке без трансформаций (стороны в этот момент ещё влетают) — по offset* до самой заставки
  const boxIn = (n) => { let x = n.offsetWidth / 2, y = n.offsetHeight / 2; for (let p = n; p && p !== el; p = p.offsetParent) { x += p.offsetLeft; y += p.offsetTop; } return { x, y, w: n.offsetWidth, h: n.offsetHeight }; };
  // телефон (16.11.2026, хозяин игры: «на телефоне лучи не попадают на карту»): нарисованные лучи высокого фона сходятся
  // над аркой, мимо карт, — здесь луч ведёт карту своей стороны (левый — твою, правый — соперника), садится на неё и
  // остаётся на ней приглушённым (.on-card в skin.css)
  const beamCards = [0, 1].map((i) => { const card = !wideBg && el.querySelector(i ? '.vs-b .vs-card' : '.vs-a .vs-card'); return { card, box: card?.offsetWidth ? boxIn(card) : null }; });
  // подписи на карте растут вместе с картой: кегль карты — доля её ширины, как у большой карты в карточке тянки (15 px при
  // 236 px); было 9 px при любой ширине — на широком экране карта 357 px, а имя 7,4 px. Крупной карте — полный арт
  const faces = [[meArt, '.vs-a'], [oppArt, '.vs-b']].map(([art, sel]) => { const c = el.querySelector(`${sel} .vs-card > .card`); return { art, c, w: c?.offsetWidth || 0 }; });
  // записи
  el.style.setProperty('--vs-y', `${cy.toFixed(1)}px`);
  el.style.setProperty('--vs-mw', `${(midW / 2).toFixed(1)}px`);
  el.querySelectorAll('.vs-beam').forEach((b, i) => {
    const s = i ? 1 : -1; // левый смотрит вниз-вправо (угол отрицательный), правый — зеркально
    const x = (sw - g.w * k) / 2 + (i ? 1 - g.x : g.x) * g.w * k, y = (sh - g.h * k) / 2 + g.y * g.h * k;
    let ba = s * g.a, spread = g.spread, len = g.len * g.h * k;
    const { card, box: c } = beamCards[i] || {};
    if (c) {
      const dx = c.x - x, dy = c.y - y, d = Math.hypot(dx, dy);
      ba = (Math.atan2(-dx, dy) * 180) / Math.PI;
      spread = Math.min(34, Math.max(12, (2 * Math.atan((c.w / 2 + 16) / d) * 180) / Math.PI));
      len = d + c.h / 2;
      b.classList.add('on-card');
    }
    const bw = 2 * len * Math.tan((spread * Math.PI) / 360) + 24;
    b.style.cssText = `left:${(x - bw / 2).toFixed(1)}px;top:${y.toFixed(1)}px;width:${bw.toFixed(0)}px;height:${len.toFixed(0)}px;`
      + `--bs:${spread.toFixed(1)}deg;--ba:${ba.toFixed(1)}deg;--a0:${(ba - s * (card ? 26 : g.a + 14)).toFixed(1)}deg;--a2:${(ba + s * 6).toFixed(1)}deg`;
  });
  faces.forEach(({ art, c, w }) => {
    if (!w) return;
    c.style.fontSize = `${(w * 0.0636).toFixed(1)}px`;
    if (!art || w * (devicePixelRatio || 1) <= 420) return;
    const pre = new Image();
    pre.src = art;
    pre.decode().then(() => { const im = c.querySelector('.media img'); if (im && el.isConnected) im.src = art; }, () => {});
  });
  let gone = false, started = false, resolveDone, tHit = 0, tOut = 0, tSafe = 0;
  const done = new Promise((r) => { resolveDone = r; });
  // 0,4 с — карты встали: удар между ними, искры двух цветов — твои розовые лепестки слева, голубые искры соперника справа
  const hit = () => {
    if (gone) return;
    haptic('heavy');
    sfx('vsHit');
    const cv = el.querySelector('canvas');
    burst(cv, { x: innerWidth / 2 - 16, y: cy, color: '#ec8fff', count: lite ? 22 : 44, power: 1.15, petals: true });
    burst(cv, { x: innerWidth / 2 + 16, y: cy, color: '#8ec5ff', count: lite ? 18 : 36, power: 1.3 });
  };
  // камера подъезжает с 1,5 с (CSS); в VS_OUT — быстрый уход «сквозь» сцену, карты капитанов летят на подиум, бой «приезжает».
  // Нажатие — то же сразу (с 0,25 с, чтобы не сработало касание, которым открыли бой)
  const out = () => {
    if (gone) return;
    gone = true;
    clearTimeout(tOut); clearTimeout(tHit); clearTimeout(tSafe);
    if (!el.isConnected) { resolveDone(); return; }
    sfx('vsGo');
    for (const side of ['A', 'B']) { try { vsFly(el, side, land); } catch {} }
    try { onOut?.(); } catch {}
    el.classList.add('out');
    setTimeout(() => el.remove(), 340);
    setTimeout(resolveDone, VS_LAND + 80);
  };
  // Ход заставки (влёт карт, удар со звуком, уход) — от её первого кадра на экране, а не от вставки в страницу: этот кадр
  // браузер может рисовать долго (растр картинок; на компьютере до 0,7 с), и раньше влёт и удар проходили в темноте — заставка
  // появлялась сразу на ударе (19.11.2026, хозяин игры: «переход с кнопки в бой на экран vs сломался»). До старта анимации
  // внутри заставки стоят на нуле (vs-hold в skin.css): пустой тёмный зал. Старт — когда картинки заставки раскодированы
  // (decode: тогда кадр с ними рисуется сразу) и прошло два кадра; не дождались — через 1,5 с
  const begin = () => {
    if (started || gone) return;
    started = true;
    clearTimeout(tSafe);
    el.classList.remove('vs-hold');
    haptic('medium');
    sfx('vsIn');
    tHit = setTimeout(hit, 400);
    tOut = setTimeout(out, VS_OUT);
    setTimeout(() => { if (!gone) el.addEventListener('pointerdown', out, { once: true }); }, 250);
  };
  Promise.all([...el.querySelectorAll('img')].map((im) => im.decode().catch(() => {})))
    .then(() => requestAnimationFrame(() => requestAnimationFrame(begin)));
  tSafe = setTimeout(begin, 1500);
  return done;
}

// Заставка перед боем с боссом (Испытания, 15.11.2026, хозяин игры: «Заставка перед боем с боссом»). Вместо общей «vs» —
// владения босса во весь экран: картинка visuals/bosses/intro/<id>.webp (Nano Banana Pro, в рисовке островов, без людей,
// с узнаваемыми вещами его аниме — птичья клетка над Дресс-Розой, красная луна Цукуёми, костяной храм…), поверх неё —
// ролик <id>.mp4 (Kling 4.0 по этой картинке, 9:16), он идёт один раз. На владения падает карта босса — его прежний арт:
// он не перерисован и не оживлён, — выходят ступень, имя, приём и правило дня. Двигаются только transform и opacity,
// вечных анимаций нет. Нажатие — сразу в бой. В лёгком режиме, при экономии трафика, или если ролик не успел
// загрузиться, стоит картинка. Возвращает обещание — оно исполняется, когда карта босса села на подиум (дальше идут
// ауры и первые события боя); null — заставки нет («меньше движения», босс без владений): тогда идёт общая «vs».
// Новый босс: картинка и ролик — tools/prompts/boss-intro.md, id — сюда. Ролик — после SVFI, 60 к/с, CRF 20 (хозяин игры:
// «фон у боссов в плохом качестве и не плавный, не сжимай так сильно и прогони через свфи»; было CRF 28, 24 к/с); пересобрал —
// подними ?v= у ролика и постера (сейчас 2).
export const BOSS_INTROS = new Set(['doflamingo', 'itachi', 'aizen', 'sukuna', 'muzan', 'eren', 'aki', 'garou', 'zeref', 'tartaglia']);
// владения без ролика — стоит одна картинка (Тарталья, 04.12.2026: ролик Kling — за кредиты, по слову хозяина игры); снят — убери id
const BOSS_INTRO_STILL = new Set(['tartaglia']);
const BOSS_INTRO_MS = 3300;
let bossV = null; // { id, v } — ролик, взятый заранее: лист Испытаний уже знает босса дня
export function bossIntroWarm(id) {
  if (!BOSS_INTROS.has(id) || reduced) return null;
  new Image().src = `/visuals/bosses/intro/${id}.webp?v=2`;
  if (loopOff() || BOSS_INTRO_STILL.has(id)) return null;
  if (bossV?.id === id) return bossV.v;
  const v = document.createElement('video');
  v.muted = true; v.defaultMuted = true; v.playsInline = true; v.preload = 'auto'; v.disablePictureInPicture = true;
  for (const at of ['muted', 'playsinline', 'webkit-playsinline']) v.setAttribute(at, '');
  v.setAttribute('aria-hidden', 'true'); v.tabIndex = -1;
  v.src = `/visuals/bosses/intro/${id}.mp4?v=2`; v.load();
  bossV = { id, v };
  return v;
}
// Уход в бой — как на арене (16.11.2026, «с экрана босса на экран боя переход как в арене»): карта босса перелетает на его
// подиум (flyCard, land() — его карта в бою), заставка уходит «сквозь» камеру, бой под ней «приезжает» (onOut(летит ли
// карта) — app.js ставит #battle.b-arrive). Обещание тогда исполняется, когда карта села, а не когда заставка начала уходить.
export function bossIntro({ id = '', name = '', card = '', step = '', move = '', moveText = '', rule = '', land = null, onOut = null } = {}) {
  if (reduced || !BOSS_INTROS.has(id)) return null;
  const v = bossIntroWarm(id);
  const el = document.createElement('div');
  el.className = 'bi-wrap';
  el.dataset.boss = id;
  el.setAttribute('role', 'status');
  el.innerHTML = `
    <div class="bi-bg" aria-hidden="true"><img src="/visuals/bosses/intro/${id}.webp?v=2" alt="" width="720" height="1280" decoding="async"></div>
    <i class="bi-shade" aria-hidden="true"></i>
    <div class="bi-body">
      <div class="bi-head">${step ? `<span class="bi-step">${step}</span>` : ''}${rule ? `<span class="bi-rule">${rule}</span>` : ''}</div>
      <div class="bi-card">${card}</div>
      <div class="bi-name">${name}</div>
      ${move ? `<div class="bi-move"><small>${$t('Приём босса')}</small><b>${move}</b>${moveText ? `<p>${moveText}</p>` : ''}</div>` : ''}
    </div>
    <i class="bi-flash" aria-hidden="true"></i>
    <canvas class="fx-layer"></canvas>`;
  if (v) { // ролик проявляется поверх картинки, когда пошёл; не пошёл — остаётся картинка
    v.className = 'bi-video';
    v.addEventListener('playing', () => v.classList.add('on'), { once: true });
    el.querySelector('.bi-bg').append(v);
    try { v.currentTime = 0; } catch {}
    v.play().catch(() => {});
  }
  document.body.append(el);
  split(el.querySelector('.bi-name'), 'chars');
  haptic('medium');
  const tLand = setTimeout(() => { // карта встала
    if (!el.isConnected) return;
    haptic('heavy');
    sfx('cutin', 'mythic');
    const r = el.querySelector('.bi-card').getBoundingClientRect();
    burst(el.querySelector('canvas'), { x: r.left + r.width / 2, y: r.top + r.height / 2, color: '#ff5a6e', count: lite ? 36 : 70, power: 1.3 });
  }, 800);
  return new Promise((resolve) => {
    let done = false;
    const leave = () => {
      if (done) return;
      done = true;
      clearTimeout(tLand); clearTimeout(auto);
      let fly = null;
      if (el.isConnected) {
        sfx('vsGo');
        try { fly = flyCard(el, el.querySelector('.bi-card'), land?.()); } catch {}
        try { onOut?.(!!fly); } catch {}
      }
      if (v) v.pause(); // камера уходит стилями — ролик стоит: ролик, который двигают стилями, идёт рывками
      el.classList.add('out');
      if (fly) setTimeout(resolve, VS_LAND + 80); else resolve();
      setTimeout(() => {
        el.remove();
        if (v) { v.pause(); v.removeAttribute('src'); v.load(); if (bossV?.v === v) bossV = null; } // ролик держит декодер
      }, 420);
    };
    const auto = setTimeout(leave, BOSS_INTRO_MS);
    setTimeout(() => el.addEventListener('click', leave), 450);
  });
}

const COMBAT_FX = {
  elegant: ['#e5c5ff', 'M11 70Q44 18 90 31M16 76Q62 26 94 39'],
  bold: ['#ffbe8b', 'M12 73Q42 32 91 26M26 77Q51 40 86 37'],
  cute: ['#eb9fff', 'M8 61Q34 19 82 33Q96 38 86 52M14 72Q48 26 91 42'],
  star: ['#ffe4a8', 'M10 79Q43 21 91 25M20 81Q63 26 95 34M42 75L79 45'],
  rebel: ['#d6a4ff', 'M9 65L37 43L48 60L76 31L93 35M13 77L43 58'],
  muse: ['#b6f5da', 'M50 21V73M25 47H75M19 64Q48 88 81 64'],
  icon: ['#ffacee', 'M50 17L75 29V52Q72 72 50 83Q27 72 25 52V29ZM50 30V68'],
};
export const combatColor = (kind) => (COMBAT_FX[kind] || COMBAT_FX.elegant)[0];

export function battleImpact(unit, kind, crit, casting = false) {
  if (!unit || reduced) return;
  const [color, path] = COMBAT_FX[kind] || COMBAT_FX.elegant;
  const effect = document.createElement('span');
  effect.className = `combat-fx ${casting ? 'cast' : ''} ${crit ? 'critical' : ''}`;
  effect.style.setProperty('--impact', crit ? '#ffe1a1' : color);
  effect.setAttribute('aria-hidden', 'true');
  effect.innerHTML = `<i></i><b></b><svg viewBox="0 0 100 100" fill="none"><path class="combat-trail" d="${path}"/><path class="combat-sparks" d="M78 9v14m-7-7h14M18 36v9m-4.5-4.5h9M81 70v13m-6.5-6.5h13M30 84v10m-5-5h10"/></svg>`;
  unit.append(effect);
  setTimeout(() => effect.remove(), 700);
  if (crit) haptic('heavy');
}

const center = (el) => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };

// Удар: от атакующей к цели летит комета с хвостом из лепестков, на попадании — вспышка, стоп-кадр и тряска.
// onHit вызывается в момент попадания (там app.js ставит цифру урона).
export function strike(from, to, { kind = 'elegant', crit = false, slow = false } = {}, onHit = () => {}) {
  if (!to) return;
  if (reduced || !from) { onHit(); return; }
  if (kind === 'rebel') { lightning(from, to, () => { onHit(); if (crit) critFx(to); }); return; }
  const color = crit ? '#ffe1a1' : combatColor(kind);
  const [x1, y1] = center(from);
  const [x2, y2] = center(to);
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const bolt = document.createElement('i');
  bolt.className = `bolt ${crit ? 'crit' : ''} ${kind === 'star' ? 'beam' : ''}`;
  bolt.setAttribute('aria-hidden', 'true');
  bolt.style.setProperty('--impact', color);
  document.body.append(bolt);
  const travel = slow ? 640 : crit ? 260 : 210;
  bolt.animate([
    { transform: `translate(${x1}px, ${y1}px) rotate(${ang}rad) scale(.4, .6)`, opacity: 0 },
    { transform: `translate(${x1 + (x2 - x1) * 0.15}px, ${y1 + (y2 - y1) * 0.15}px) rotate(${ang}rad) scale(1.4, 1)`, opacity: 1, offset: 0.2 },
    { transform: `translate(${x2}px, ${y2}px) rotate(${ang}rad) scale(1, 1)`, opacity: 1 },
  ], { duration: travel, easing: 'cubic-bezier(.5,0,.9,.6)' }).finished.then(() => bolt.remove(), () => bolt.remove());
  setTimeout(() => {
    if (!to.isConnected) return;
    onHit();
    to.classList.add('hit');
    sceneHit(crit);
    if (crit) critFx(to);
    setTimeout(() => to.classList.remove('hit'), 420);
  }, travel - 10);
}

// Фон боя (картинка острова) вздрагивает от каждого попадания, на крите ещё и вспыхивает.
export function sceneHit(strong = false) {
  const root = document.getElementById('battle');
  if (!root || reduced) return;
  for (const c of strong ? ['thud', 'flash'] : ['thud']) {
    root.classList.remove(c);
    void root.offsetWidth;
    root.classList.add(c);
  }
  clearTimeout(root._hitT);
  root._hitT = setTimeout(() => root.classList.remove('thud', 'flash'), 480);
}

// Крит: экран вздрагивает со сдвигом каналов, у цели — лучи, по центру — надпись.
function critFx(unit) {
  const battle = unit.closest('.battle');
  if (battle) {
    battle.classList.remove('quake');
    void battle.offsetWidth;
    battle.classList.add('quake');
    setTimeout(() => battle.classList.remove('quake'), 520);
  }
  const lines = document.createElement('i');
  lines.className = 'speedlines';
  lines.setAttribute('aria-hidden', 'true');
  unit.append(lines);
  setTimeout(() => lines.remove(), 560);
  const stamp = document.createElement('div');
  stamp.className = 'crit-stamp';
  stamp.setAttribute('aria-hidden', 'true');
  stamp.textContent = $t('Ослепительно!');
  document.body.append(stamp);
  setTimeout(() => stamp.remove(), 950);
}

// Лечение — розово-зелёные искры вверх, щит — голубой шестиугольник.
export function supportFx(unit, type) {
  if (!unit || reduced) return;
  const el = document.createElement('span');
  el.className = `support-fx ${type}`;
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = type === 'shield'
    ? '<svg viewBox="0 0 100 100" fill="none"><path d="M50 6L88 28V72L50 94L12 72V28Z"/><path d="M50 20L76 35V65L50 80L24 65V35Z"/></svg>'
    : '<b></b><b></b><b></b><b></b><b></b><b></b>';
  unit.append(el);
  setTimeout(() => el.remove(), 900);
}

// Карта уходит с подиума: снимок её места до перерисовки, потом копия трескается и осыпается лепестками.
export function captureUnit(unit) {
  if (!unit || reduced) return null;
  const card = unit.querySelector('.card');
  if (!card) return null;
  return { rect: card.getBoundingClientRect(), html: card.outerHTML };
}
export function koFx(shot) {
  if (!shot || reduced) return;
  sceneHit(true);
  const { rect, html } = shot;
  const el = document.createElement('div');
  el.className = 'ko-ghost';
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText = `left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;font-size:${getComputedStyle(document.querySelector('#battle .unit .card') || document.body).fontSize}`;
  // две половины по диагонали разъезжаются
  el.innerHTML = `<div class="ko-half a">${html}</div><div class="ko-half b">${html}</div><i class="ko-crack"></i>`;
  const cv = document.createElement('canvas');
  cv.className = 'fx-layer';
  document.body.append(el, cv);
  haptic('heavy');
  burst(cv, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, color: '#bca3c9', count: 40, power: 0.8, petals: true }).then(() => cv.remove());
  setTimeout(() => el.remove(), 1000);
}

// Лента «Твой ход» / «Ход соперника» проносится через середину поля.
export function turnBanner(text, mine) {
  if (reduced) return;
  const mid = document.querySelector('#battle .b-mid');
  if (!mid) return;
  const el = document.createElement('div');
  el.className = `turn-banner ${mine ? 'mine' : 'theirs'}`;
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<span>${text}</span>`;
  const r = mid.getBoundingClientRect();
  el.style.top = `${r.top + r.height / 2}px`;
  document.body.append(el);
  if (mine) haptic('light');
  setTimeout(() => el.remove(), 1100);
}

// ---------------------------------------------------------------- наклон карты пальцем
// Листают вкладки пальцем (app.js, «листание вкладок»): карта под пальцем не наклоняется и обложка не едет — палец ведёт страницу
let swiping = false;
export const setSwiping = (on) => { swiping = !!on; };
export function tilt(el) {
  if (!el || reduced) return;
  const card = el.querySelector('.card') || el;
  card.classList.add('tilt');
  if (!card.querySelector('.holo')) card.insertAdjacentHTML('beforeend', '<i class="holo"></i>');
  const set = (x, y) => {
    card.style.setProperty('--rx', `${(0.5 - y) * 14}deg`);
    card.style.setProperty('--ry', `${(x - 0.5) * 18}deg`);
    card.style.setProperty('--mx', `${x * 100}%`);
    card.style.setProperty('--my', `${y * 100}%`);
  };
  const move = (e) => {
    if (swiping) return;
    const r = card.getBoundingClientRect();
    set(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)));
  };
  card.addEventListener('pointermove', move);
  card.addEventListener('pointerdown', () => { card.dataset.touch = '1'; });
  card.addEventListener('pointerleave', () => {
    delete card.dataset.touch;
    GYRO.base = null; // после пальца гироскоп начинает с текущего положения телефона
    card.classList.add('settle'); set(0.5, 0.5); setTimeout(() => card.classList.remove('settle'), 500);
  });
  // без касания карта сама слегка покачивается, а если есть гироскоп — следует за телефоном.
  // Качается обёртка, а не сама карта: у карты обрезка со скруглением, голограмма с наложением и наклон от пальца —
  // такую анимацию браузер считал на процессоре каждый кадр (главный источник нагрева на «Крутках» и в лавке).
  const sway = el !== card ? el : card;
  card.classList.add('idle');
  sway.classList.add('tilt-sway');
  card.addEventListener('pointerdown', () => { card.classList.remove('idle'); sway.classList.remove('tilt-sway'); }, { once: true });
  GYRO.card = card; GYRO.set = set; GYRO.base = null; GYRO.last = null;
  startGyro();
}

// ---------------------------------------------------------------- награды
function bump(el) {
  if (!el) return;
  el.classList.remove('bump');
  void el.offsetWidth;
  el.classList.add('bump');
}

// Значки награды вылетают из кнопки и по дуге летят в кошелёк (или на вкладку круток).
// sound — звук на каждую долетевшую: 'coin' (искры, набегающая гамма) или 'ticket' (крутки)
export function flyTo(from, toEl, iconHtml, n = 6, sound = 'coin') {
  if (!from || !toEl || reduced) return;
  const tr = toEl.getBoundingClientRect();
  const x1 = from.left + from.width / 2, y1 = from.top + from.height / 2;
  const x2 = tr.left + tr.width / 2, y2 = tr.top + tr.height / 2;
  for (let i = 0; i < n; i++) {
    const el = document.createElement('i');
    el.className = 'fly-icon';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = iconHtml;
    document.body.append(el);
    const sx = x1 + (Math.random() - 0.5) * 70, sy = y1 + (Math.random() - 0.5) * 30 - 18;
    const mx = (sx + x2) / 2 + (Math.random() - 0.5) * 110, my = Math.min(sy, y2) - 30 - Math.random() * 70;
    el.animate([
      { transform: `translate(${x1}px, ${y1}px) scale(.2) rotate(0deg)`, opacity: 0 },
      { transform: `translate(${sx}px, ${sy}px) scale(1.2) rotate(40deg)`, opacity: 1, offset: 0.22 },
      { transform: `translate(${mx}px, ${my}px) scale(1) rotate(120deg)`, opacity: 1, offset: 0.62 },
      { transform: `translate(${x2}px, ${y2}px) scale(.45) rotate(200deg)`, opacity: 0.9 },
    ], { duration: 760 + i * 25, delay: i * 55, easing: 'cubic-bezier(.45,0,.3,1)', fill: 'both' }).finished.then(() => {
      el.remove();
      bump(toEl.isConnected ? toEl : null);
      if (i % 2 === 0) haptic('soft');
      if (sound) sfx(sound, i);
    }, () => el.remove());
  }
}

// Карты из итога круток улетают во вкладку «Коллекция» (16.11.2026, разбор круток, пункт 11: крутка и коллекция — одно
// действие): копии карт по дуге уменьшаются до значка вкладки, на каждой долетевшей он подпрыгивает (ux-got), над ним —
// метка label («+3» новых или осколки; пустая — без метки). Летят все карты крутки, а не только новые (хозяин игры: «не
// улетает чото после готово» — в его десятках новых не было): осколки тоже уходят в коллекцию; в лёгком режиме — до пяти.
// items — [{ node, rect }]: копия карты и где она стояла; target() — значок вкладки, ищется заново на каждом прилёте:
// меню перерисовывается, пока карты летят. Только transform и opacity; копии снимаются, когда их анимация закончилась.
export function cardsTo(items, target, label = '') {
  const goal = () => { const el = target(); const r = el?.getBoundingClientRect(); return r?.width ? { el, r } : null; };
  const g0 = goal();
  if (reduced || !g0 || !items.length) return;
  const list = items.slice(0, lite ? 5 : 10);
  const x2 = g0.r.left + g0.r.width / 2, y2 = g0.r.top + g0.r.height / 2;
  list.forEach(({ node, rect }, i) => {
    const el = document.createElement('div');
    el.className = 'ux-fly-card';
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = `left:${rect.left.toFixed(1)}px;top:${rect.top.toFixed(1)}px;width:${rect.width.toFixed(1)}px`;
    el.append(node);
    document.body.append(el);
    const tx = x2 - (rect.left + rect.width / 2), ty = y2 - (rect.top + rect.height / 2);
    const s2 = Math.min(1, 24 / rect.width), side = i % 2 ? 1 : -1;
    // дуга: сначала чуть вверх и вбок, потом вниз к вкладке
    const mx = tx * 0.4 + side * (26 + (i % 5) * 8), my = Math.min(0, ty) * 0.3 - 60 - (i % 5) * 8;
    el.animate([
      { transform: 'none', opacity: 1 },
      { transform: `translate(${mx.toFixed(1)}px, ${my.toFixed(1)}px) scale(${(0.62 + s2 * 0.4).toFixed(3)}) rotate(${side * 8}deg)`, opacity: 1, offset: 0.42 },
      { transform: `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${s2.toFixed(3)}) rotate(${side * 16}deg)`, opacity: 0.85 },
    ], { duration: 700 + i * 25, delay: 60 + i * 50, easing: 'cubic-bezier(.45, 0, .3, 1)', fill: 'both' }).finished.then(() => {
      el.remove();
      const g = goal();
      if (g) { g.el.classList.remove('ux-got'); void g.el.offsetWidth; g.el.classList.add('ux-got'); }
      if (i % 2 === 0) haptic('soft');
      sfx('ticket', i);
      if (i === list.length - 1 && g && label) navPlus(g.r, label);
    }, () => el.remove());
  });
}
// метка над значком вкладки («+3», осколки): всплывает, держится и уходит вверх — отдельным слоем поверх меню (оно может
// перерисоваться); label — разметка из app.js (число и значок осколка)
function navPlus(r, label) {
  const b = document.createElement('b');
  b.className = 'ux-nav-plus';
  b.setAttribute('aria-hidden', 'true');
  b.innerHTML = label;
  b.style.cssText = `left:${(r.left + r.width * 0.8).toFixed(1)}px;top:${(r.top - 6).toFixed(1)}px`;
  document.body.append(b);
  b.animate([{ opacity: 0, transform: 'translate(-50%, 6px) scale(.4)' }, { opacity: 1, transform: 'translate(-50%, -4px) scale(1.15)', offset: 0.16 },
    { opacity: 1, transform: 'translate(-50%, -4px)', offset: 0.24 }, { opacity: 1, transform: 'translate(-50%, -4px)', offset: 0.78 }, { opacity: 0, transform: 'translate(-50%, -14px)' }],
  { duration: 1800, easing: 'ease-out', fill: 'both' }).finished.then(() => b.remove(), () => b.remove());
}

// Кнопка награды лопается кольцом и лепестками.
export function claimBurst(rect, color = '#f2b3ff') {
  if (!rect || reduced) return;
  const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
  const ring = document.createElement('i');
  ring.className = 'claim-ring';
  ring.setAttribute('aria-hidden', 'true');
  ring.style.cssText = `left:${x}px;top:${y}px;width:${rect.width}px;height:${rect.height}px;--c:${color}`;
  const cv = document.createElement('canvas');
  cv.className = 'fx-layer';
  document.body.append(ring, cv);
  haptic('medium');
  gust(0, 0.5);
  setTimeout(() => ring.remove(), 700);
  burst(cv, { x, y, color, count: 36, power: 0.75, gold: true, petals: true }).then(() => cv.remove());
}

// Карта из набора перевернулась: кольцо цвета редкости, у Epic+ — искры, число на карте прокручивается.
export function flipFx(flip, rarity) {
  if (!flip || reduced) return;
  flip.classList.add('pop');
  rollNumber(flip.querySelector('.front .bt'), undefined, { delay: 260 });
  if (TIERS.indexOf(rarity) < 2) return;
  const r = flip.getBoundingClientRect();
  const cv = document.createElement('canvas');
  cv.className = 'fx-layer';
  document.body.append(cv);
  setTimeout(() => burst(cv, { x: r.left + r.width / 2, y: r.top + r.height / 2, color: RARITY_COLOR[rarity], count: rarity === 'epic' ? 22 : 40, power: 0.6, gold: rarity === 'legendary' }).then(() => cv.remove()), 200);
}

// ---------------------------------------------------------------- параллакс сцены
// Картинка обложки баннера чуть смещается за пальцем, частицы — в другую сторону: появляется глубина.
// У острова на арене параллакса нет с 15.11.2026 (хозяин игры: «убери движение камеры на островах, когда касаешься»):
// поверх картинки идёт ролик, и сдвиг всей сцены за пальцем читался как дёрнувшаяся камера.
export function parallax(el) {
  if (!el || reduced || el.dataset.px) return;
  el.dataset.px = '1';
  const set = (x, y) => { el.style.setProperty('--px', x.toFixed(3)); el.style.setProperty('--py', y.toFixed(3)); };
  el.addEventListener('pointermove', (e) => {
    if (swiping) return;
    const r = el.getBoundingClientRect();
    set((e.clientX - r.left) / r.width - 0.5, (e.clientY - r.top) / r.height - 0.5);
  });
  el.addEventListener('pointerleave', () => set(0, 0));
}

// ---------------------------------------------------------------- новая звезда
// Звезда вылетает из кнопки, по дуге с искрящимся хвостом летит на карту и встаёт в ряд:
// кольцо, золотые искры, остальные звёзды подпрыгивают волной, а карта вспыхивает.
export function starFly(from, root) {
  const target = root?.querySelector('.detail .card .stars svg:last-child');
  if (!target || reduced || !from) return;
  const row = target.parentElement;
  const card = target.closest('.card');
  target.classList.add('star-incoming');
  const launch = () => {
    const tr = target.getBoundingClientRect();
    const x1 = from.left + from.width / 2, y1 = from.top + from.height / 2;
    const x2 = tr.left + tr.width / 2, y2 = tr.top + tr.height / 2;
    const mx = (x1 + x2) / 2 + Math.min(90, innerWidth * 0.2), my = Math.min(y1, y2) - 110;
    const end = Math.max(0.25, tr.width / 40);
    const el = document.createElement('i');
    el.className = 'star-fly';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = target.outerHTML.replace('star-incoming', '');
    document.body.append(el);
    haptic('medium');
    const anim = el.animate([
      { transform: `translate(${x1}px, ${y1}px) scale(.2) rotate(0deg)`, opacity: 0 },
      { transform: `translate(${x1}px, ${y1 - 46}px) scale(1.5) rotate(120deg)`, opacity: 1, offset: 0.22 },
      { transform: `translate(${mx}px, ${my}px) scale(1.15) rotate(420deg)`, opacity: 1, offset: 0.6 },
      { transform: `translate(${x2}px, ${y2}px) scale(${end}) rotate(720deg)`, opacity: 1 },
    ], { duration: 1000, easing: 'cubic-bezier(.4,0,.25,1)', fill: 'both' });
    // хвост из искр
    const trail = setInterval(() => {
      const r = el.getBoundingClientRect();
      const dot = document.createElement('i');
      dot.className = 'star-trail';
      dot.setAttribute('aria-hidden', 'true');
      dot.style.left = `${r.left + r.width / 2 + (Math.random() - 0.5) * 10}px`;
      dot.style.top = `${r.top + r.height / 2 + (Math.random() - 0.5) * 10}px`;
      document.body.append(dot);
      setTimeout(() => dot.remove(), 650);
    }, 32);
    const land = () => {
      clearInterval(trail);
      el.remove();
      if (!target.isConnected) return;
      target.classList.remove('star-incoming');
      target.classList.add('star-landed');
      row.classList.add('star-wave');
      card?.classList.add('star-card-flash');
      const r = target.getBoundingClientRect();
      const ring = document.createElement('i');
      ring.className = 'star-ring';
      ring.setAttribute('aria-hidden', 'true');
      ring.style.left = `${r.left + r.width / 2}px`;
      ring.style.top = `${r.top + r.height / 2}px`;
      const cv = document.createElement('canvas');
      cv.className = 'fx-layer';
      document.body.append(ring, cv);
      burst(cv, { x: r.left + r.width / 2, y: r.top + r.height / 2, color: '#ffd27a', count: 46, power: 0.8, gold: true }).then(() => cv.remove());
      haptic('heavy');
      notifyHaptic('success');
      setTimeout(() => ring.remove(), 800);
      setTimeout(() => { row.classList.remove('star-wave'); card?.classList.remove('star-card-flash'); target.classList.remove('star-landed'); }, 1300);
    };
    anim.finished.then(land, land);
  };
  // если ряд звёзд уехал за край прокрутки — сначала подкручиваем карточку наверх
  const sheet = root.closest('.sheet') || root;
  if (target.getBoundingClientRect().top < sheet.getBoundingClientRect().top + 8) {
    sheet.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(launch, 320);
  } else launch();
}

// ---------------------------------------------------------------- новая звезда карте (полноэкранно)
// Карта по центру, под ней ряд звёзд; сверху в пустую ячейку влетает большая кристальная звезда,
// вспышка, ряд вздрагивает, Красота пересчитывается «было → стало», ниже — новый макс. уровень.
// Звёзды-кристаллы: золотая и красно-чёрная (та же рисовка, перекрашена — tools/red-star.py).
// звёзды — из набора значков (16.11.2026, «все это перерисуй в нашем стиле в нано банано»: были гранёные объёмные)
export const STAR_IMG = { gold: '/visuals/icons/star-gold.webp?v=1', red: '/visuals/icons/star-red.webp?v=1' };
// red — звезда Преображения: stars — номер красно-чёрной (2–5), красно-чёрные стоят слева, остальные ячейки золотые.
export function starUpScene({ cardHtml = '', name = '', stars = 1, max = 5, beautyFrom = 0, beautyTo = 0, cap = 0, cheer = $t('Она стала ещё краше!'), red = false }) {
  if (reduced) return Promise.resolve(false);
  const el = document.createElement('div');
  el.className = `su-wrap lb-wrap${red ? ' su-red' : ''}`;
  const img = (r) => `<img src="${r ? STAR_IMG.red : STAR_IMG.gold}" alt="">`;
  const slots = Array.from({ length: max }, (_, k) => (red
    ? `<i class="su-slot ${k < stars - 1 ? 'on r' : k === stars - 1 ? 'new r' : 'on'}">${img(k < stars)}</i>`
    : `<i class="su-slot ${k < stars - 1 ? 'on' : k === stars - 1 ? 'new' : ''}">${img(false)}</i>`)).join('');
  const gain = Math.max(0, beautyTo - beautyFrom);
  el.innerHTML = `
    ${liveBg({ cheer })}
    <div class="su-card">${cardHtml}</div>
    <div class="su-row">${slots}</div>
    <div class="su-label">${red ? $t('Звезда Преображения') : $t('Новая звезда')}</div>
    <div class="su-name">${$t('{0} · {1} из {2}', name, stars, max)}</div>
    <div class="su-gain"><img src="/visuals/icons/beauty.webp?v=1" alt=""><span>${$t('Красота')}</span><b class="su-num">${beautyFrom.toLocaleString(locale())}</b>${gain ? `<em>+${gain.toLocaleString(locale())}</em>` : ''}</div>
    ${cap ? `<div class="su-cap">${$t('Макс. уровень — {0}', cap)}</div>` : ''}
    <div class="rv-tap"><span class="blink">${$t('Нажми, чтобы продолжить')}</span></div>
    <canvas class="fx-layer"></canvas>`;
  document.body.append(el);
  const app = document.querySelector('#app');
  app.inert = true;
  holdBackdrop(true);
  haptic('medium');
  // большая звезда падает сверху в новую ячейку
  const slot = el.querySelector('.su-slot.new');
  const fly = document.createElement('img');
  fly.className = red ? 'su-fly r' : 'su-fly'; fly.src = red ? STAR_IMG.red : STAR_IMG.gold; fly.alt = '';
  el.append(fly);
  const r = slot.getBoundingClientRect();
  const x2 = r.left + r.width / 2, y2 = r.top + r.height / 2;
  const x1 = innerWidth / 2, y1 = innerHeight * 0.12;
  fly.animate([
    { transform: `translate(${x1}px, ${y1 - 120}px) translate(-50%, -50%) scale(.4) rotate(-180deg)`, opacity: 0 },
    { transform: `translate(${x1}px, ${y1 + 40}px) translate(-50%, -50%) scale(1.6) rotate(-30deg)`, opacity: 1, offset: 0.45 },
    { transform: `translate(${x2}px, ${y2}px) translate(-50%, -50%) scale(${r.width / 120}) rotate(0deg)`, opacity: 1 },
  ], { duration: 1050, delay: 350, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'both' }).finished.then(() => {
    if (!el.isConnected) return;
    fly.remove();
    el.classList.add('done');
    haptic('heavy');
    notifyHaptic('success');
    burst(el.querySelector('canvas'), { x: x2, y: y2, color: red ? '#ff4a5c' : '#ffd27a', count: lite ? 50 : 110, power: 1.2, gold: !red, petals: true });
    if (red) sfx('tf', 'star');
    const num = el.querySelector('.su-num');
    if (num && gain) rollNumber(num, beautyTo, { from: beautyFrom, delay: 350 });
  }, () => {});
  return new Promise((resolve) => {
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      el.classList.add('out');
      holdBackdrop(false);
      setTimeout(() => { app.inert = false; el.remove(); resolve(true); }, 300);
    };
    setTimeout(() => el.addEventListener('click', close), 1600);
  });
}

// ---------------------------------------------------------------- Преображение (полноэкранно, ~3 с)
// Экран темнеет, карта выходит в центр (гул), по ней бегут красно-чёрные трещины и она дрожит; вспышка от белого
// к красному; карта переворачивается — с обратной стороны уже второй арт; первая звезда ряда вспыхивает и становится
// красно-чёрной; табличка «Преображена» с новым потолком и приростом Красоты. Нажатие до конца — сразу к табличке.
// Двигаются только transform и opacity: трещины, вспышка и свечение — готовые слои, проявляются прозрачностью.
// before / after — карта до и после (HTML из app.js); звёзды — те же кристаллы, что в «Новой звезде». Титул «Сияющая» за первое
// Преображение показывает следом обычная сцена «Новый титул» (app.js showTitleUp ждёт, пока эта закроется).
const TF_CRACKS = [
  'M50 72l-9-16-4-22-7-12', 'M50 72l12-12 6-24 9-9', 'M50 72l-15 9-20 3-11 9', 'M50 72l9 16 4 24 9 13', 'M50 72l19 4 21-6 6 9',
];
export function transformScene({ before = '', after = '', name = '', cap = 60, beautyFrom = 0, beautyTo = 0 }) {
  if (reduced) return Promise.resolve(false);
  const el = document.createElement('div');
  el.className = 'tf-wrap';
  const gain = Math.max(0, beautyTo - beautyFrom);
  const crack = (d, k) => `<g class="tf-crack" style="--k:${k}"><path d="${d}" stroke="#160006" stroke-width="3.4"/><path d="${d}" stroke="#ff4a5c" stroke-width="1.8"/><path d="${d}" stroke="#ffd0d6" stroke-width=".6"/></g>`;
  el.innerHTML = `
    <i class="tf-glow" aria-hidden="true"></i>
    <div class="tf-stage">
      <div class="tf-flip">
        <div class="tf-face front">${before}<svg class="tf-cracks" viewBox="0 0 100 150" preserveAspectRatio="none" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TF_CRACKS.map(crack).join('')}</svg></div>
        <div class="tf-face back">${after}</div>
      </div>
    </div>
    <div class="tf-row">${Array.from({ length: 5 }, (_, k) => `<i class="tf-s${k ? '' : ' first'}"><img src="${STAR_IMG.gold}" alt="">${k ? '' : `<b class="tf-red"><img src="${STAR_IMG.red}" alt=""></b>`}</i>`).join('')}</div>
    <div class="tf-plate">
      <div class="tf-label">${$t('Преображена')}</div>
      <div class="tf-name">${$t('{0} · макс. уровень {1}', name, cap)}</div>
      ${gain ? `<div class="su-gain"><img src="/visuals/icons/beauty.webp?v=1" alt=""><span>${$t('Красота')}</span><b class="tf-num">${beautyFrom.toLocaleString(locale())}</b><em>+${gain.toLocaleString(locale())}</em></div>` : ''}
    </div>
    <i class="tf-flash" aria-hidden="true"></i>
    <div class="rv-tap"><span class="blink">${$t('Нажми, чтобы продолжить')}</span></div>
    <canvas class="fx-layer"></canvas>`;
  document.body.append(el);
  const app = document.querySelector('#app');
  app.inert = true;
  holdBackdrop(true);
  const q = (s) => el.querySelector(s);
  const anims = [], timers = [];
  const A = (node, kf, opt) => { if (!node) return null; const a = node.animate(kf, { fill: 'both', ...opt }); anims.push(a); return a; };
  const at = (ms, fn) => timers.push(setTimeout(fn, ms));
  const stage = q('.tf-stage'), flip = q('.tf-flip');
  // 0,0 с — темнота, карта выходит в центр, гул
  A(stage, [{ transform: 'scale(.72)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 520, easing: 'cubic-bezier(.2,1.2,.4,1)' });
  sfx('tf', 'hum');
  haptic('light');
  // 0,6 с — трещины одна за другой, карта дрожит
  el.querySelectorAll('.tf-crack').forEach((g, k) => A(g, [{ opacity: 0 }, { opacity: 1 }], { duration: 120, delay: 600 + k * 140 }));
  A(stage, [{ transform: 'none' }, { transform: 'translate(-3px,1px) rotate(-.8deg)' }, { transform: 'translate(3px,-1px) rotate(.8deg)' },
    { transform: 'translate(-2px,-1px) rotate(-.5deg)' }, { transform: 'translate(2px,1px) rotate(.5deg)' }, { transform: 'none' }],
  { duration: 700, delay: 640, composite: 'add', fill: 'none' });
  [600, 880, 1160].forEach((ms) => at(ms, () => { sfx('tf', 'crack'); haptic('light'); }));
  // 1,4 с — вспышка от белого к красному, сильная вибрация
  A(q('.tf-flash'), [{ opacity: 0 }, { opacity: 1, offset: 0.35 }, { opacity: 0 }], { duration: 560, delay: 1380, easing: 'ease-out' });
  A(q('.tf-cracks'), [{ opacity: 1 }, { opacity: 0 }], { duration: 160, delay: 1500 });
  at(1400, () => { sfx('tf', 'boom'); haptic('heavy'); notifyHaptic('warning'); });
  // 1,6 с — карта переворачивается: с обратной стороны второй арт; за ней проступает красное свечение
  A(flip, [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(180deg)' }], { duration: 620, delay: 1600, easing: 'cubic-bezier(.5,0,.25,1)' });
  A(q('.tf-glow'), [{ opacity: 0 }, { opacity: 1 }], { duration: 700, delay: 1700 });
  // 1,9 с — ряд звёзд, первая вспыхивает и становится красно-чёрной
  A(q('.tf-row'), [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: 1900 });
  const first = q('.tf-s.first');
  A(first.firstElementChild, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(1.7)' }], { duration: 260, delay: 2250 });
  A(q('.tf-red'), [{ opacity: 0, transform: 'scale(2.6) rotate(-40deg)' }, { opacity: 1, transform: 'scale(.86) rotate(6deg)', offset: 0.6 }, { opacity: 1, transform: 'none' }],
    { duration: 620, delay: 2250, easing: 'cubic-bezier(.2,1,.4,1)' });
  const land = () => {
    const r = first.getBoundingClientRect();
    burst(el.querySelector('canvas'), { x: r.left + r.width / 2, y: r.top + r.height / 2, color: '#ff4a5c', count: lite ? 40 : 90, power: 1, petals: true });
    sfx('tf', 'star');
    haptic('medium');
  };
  at(2300, land);
  // 2,7 с — табличка «Преображена», Красота пересчитывается
  A(q('.tf-plate'), [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 2700, easing: 'cubic-bezier(.2,1,.4,1)' });
  const plate = () => {
    el.classList.add('done');
    notifyHaptic('success');
    sfx('tf', 'plate');
    const num = q('.tf-num');
    if (num && gain) rollNumber(num, beautyTo, { from: beautyFrom, delay: 200 });
  };
  at(2700, plate);
  return new Promise((resolve) => {
    let closed = false, ready = false;
    at(3100, () => { ready = true; });
    const close = () => {
      if (closed) return;
      if (!ready) { // нажатие до конца — сразу к табличке
        ready = true;
        timers.forEach(clearTimeout);
        for (const a of anims) { try { a.finish(); } catch {} }
        if (!el.classList.contains('done')) plate();
        return;
      }
      closed = true;
      el.classList.add('out');
      holdBackdrop(false);
      setTimeout(() => { app.inert = false; el.remove(); resolve(true); }, 300);
    };
    at(500, () => el.addEventListener('click', close));
  });
}

// ---------------------------------------------------------------- заставка загрузки
// Заставка (#splash в index.html, живой арт — splash.js) рисуется ещё до загрузки игры; здесь она уходит.
export function hideSplash() {
  const el = document.getElementById('splash');
  if (!el || el.classList.contains('gone')) return;
  // полоса загрузки добегает до конца, и заставка уходит (не раньше ~1.8 с, чтобы арт успел ожить)
  const left = reduced ? 0 : Math.max(0, 1800 - performance.now());
  setTimeout(() => {
    // полоса плавно добегает с того места, где сейчас
    const bar = el.querySelector('.sp-bar i');
    if (!bar) return;
    const from = getComputedStyle(bar).transform;
    bar.style.animation = 'none';
    bar.style.transform = from;
    bar.getBoundingClientRect();
    bar.style.transition = 'transform .35s ease-out';
    bar.style.transform = 'scaleX(1)';
  }, left);
  setTimeout(() => {
    el.classList.add('gone');
    gust(1, 0.8);
    setTimeout(() => el.remove(), 650);
  }, left + 380);
}

// ---------------------------------------------------------------- навыки по ролям
// Звезда — луч прожектора сверху, Муза — розовые ленты и сердечки, Бунтарка — фиолетовая молния,
// Икона — щит-витраж. Над картой всплывает название навыка.
const HEART = '<b><svg viewBox="0 0 24 24"><path d="M12 21s-7-4.4-9.3-8.6C1 9 3 5 6.8 5c2 0 3.6 1.1 5.2 3 1.6-1.9 3.2-3 5.2-3C21 5 23 9 21.3 12.4 19 16.6 12 21 12 21z"/></svg></b>';
export function skillCast(unit, role, name = '') {
  if (!unit || reduced) return;
  const fxEl = document.createElement('span');
  fxEl.className = `skill-fx sk-${role}`;
  fxEl.setAttribute('aria-hidden', 'true');
  if (role === 'muse') {
    fxEl.innerHTML = `<svg viewBox="0 0 100 100" fill="none"><ellipse cx="50" cy="50" rx="46" ry="20"/><ellipse cx="50" cy="50" rx="20" ry="46"/></svg>${HEART.repeat(4)}`;
  } else if (role === 'rebel') {
    fxEl.innerHTML = '<svg viewBox="0 0 100 100" fill="none"><path d="M58 4L36 46h18L38 96l30-56H50z"/></svg>';
  } else if (role === 'icon') {
    fxEl.innerHTML = '<svg viewBox="0 0 100 100"><g><path d="M50 50L50 6L88 28Z"/><path d="M50 50L88 28L88 72Z"/><path d="M50 50L88 72L50 94Z"/><path d="M50 50L50 94L12 72Z"/><path d="M50 50L12 72L12 28Z"/><path d="M50 50L12 28L50 6Z"/></g></svg>';
  } else {
    fxEl.innerHTML = '<i></i>';
    const r = unit.getBoundingClientRect();
    const spot = document.createElement('i');
    spot.className = 'spotlight';
    spot.setAttribute('aria-hidden', 'true');
    spot.style.left = `${r.left + r.width / 2}px`;
    spot.style.height = `${r.top + r.height * 0.7}px`;
    spot.style.setProperty('--w', `${r.width * 1.3}px`);
    document.body.append(spot);
    setTimeout(() => spot.remove(), 1000);
  }
  unit.append(fxEl);
  if (name) {
    const tag = document.createElement('span');
    tag.className = `skill-name sk-${role}`;
    tag.setAttribute('aria-hidden', 'true');
    tag.textContent = name;
    unit.append(tag);
    setTimeout(() => tag.remove(), 1100);
  }
  haptic(role === 'star' ? 'heavy' : 'medium');
  setTimeout(() => fxEl.remove(), 1000);
}

// Удар Бунтарки — не комета, а молния от неё к цели.
export function lightning(from, to, onHit = () => {}) {
  if (!to) return;
  if (reduced || !from) { onHit(); return; }
  const [x1, y1] = center(from);
  const [x2, y2] = center(to);
  const nx = -(y2 - y1), ny = x2 - x1, len = Math.hypot(nx, ny) || 1;
  const pts = [[x1, y1]];
  for (let k = 1; k < 7; k++) {
    const t = k / 7;
    const off = (Math.random() - 0.5) * 46;
    pts.push([x1 + (x2 - x1) * t + (nx / len) * off, y1 + (y2 - y1) * t + (ny / len) * off]);
  }
  pts.push([x2, y2]);
  const line = pts.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'zap');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `<polyline points="${line}"/><polyline class="core" points="${line}"/>`;
  document.body.append(svg);
  haptic('heavy');
  setTimeout(() => {
    if (!to.isConnected) return;
    onHit();
    to.classList.add('hit');
    sceneHit(true);
    setTimeout(() => to.classList.remove('hit'), 420);
  }, 90);
  setTimeout(() => svg.remove(), 380);
}

// ---------------------------------------------------------------- карта собрана
// Шесть кусочков пазла слетаются со всех сторон и собираются в карту, вспышка, подпись.
export function unlockReveal({ cardHtml, name, rarity = 'common', sub = '' }) {
  if (reduced) return Promise.resolve();
  const color = RARITY_COLOR[rarity] || RARITY_COLOR.common;
  const el = document.createElement('div');
  el.className = 'ul-wrap';
  el.style.setProperty('--rc', color);
  const cells = [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 2]];
  const pieces = cells.map(([cx, cy], k) => {
    const a = (k / 6) * Math.PI * 2 + Math.random();
    return `<div class="ul-piece" style="--cx:${cx};--cy:${cy};--fx:${Math.round(Math.cos(a) * 190)}px;--fy:${Math.round(Math.sin(a) * 260)}px;--fr:${Math.round((Math.random() - 0.5) * 140)}deg;--k:${k}">${cardHtml}</div>`;
  }).join('');
  el.innerHTML = `
    <div class="ul-rays" aria-hidden="true"></div>
    <div class="ul-card">${pieces}<div class="ul-whole">${cardHtml}</div><i class="ul-flash"></i></div>
    <div class="ul-label">${$t('Карта открыта!')}</div>
    <div class="ul-name">${name}</div>
    ${sub ? `<div class="ul-sub">${sub}</div>` : ''}
    <div class="rv-tap"><span class="blink">${$t('Нажми, чтобы продолжить')}</span></div>
    <canvas class="fx-layer"></canvas>`;
  document.body.append(el);
  split(el.querySelector('.ul-label'), 'chars');
  haptic('medium');
  setTimeout(() => {
    if (!el.isConnected) return;
    haptic('heavy');
    notifyHaptic('success');
    sfx('reveal', rarity);
    const r = el.querySelector('.ul-card').getBoundingClientRect();
    burst(el.querySelector('canvas'), { x: r.left + r.width / 2, y: r.top + r.height / 2, color, count: 90, power: 1.2, petals: true, gold: rarity === 'legendary' });
    rollNumber(el.querySelector('.ul-whole .bt'), undefined, { delay: 150 });
  }, 1050);
  return tapToClose(el);
}

function tapToClose(el, beforeRemove) {
  return new Promise((resolve) => {
    let done = false;
    const close = () => {
      if (done) return;
      done = true;
      el.classList.add('out');
      setTimeout(() => { beforeRemove?.(); el.remove(); resolve(); }, 320);
    };
    setTimeout(() => el.addEventListener('click', close), 900);
  });
}

// ---------------------------------------------------------------- новый уровень игрока
// Медаль нового уровня: всё симметричное считается, а не рисуется руками.
function starPath(n, R, r, cx, cy) {
  let d = '';
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / n;
    const rad = i % 2 ? r : R;
    d += `${i ? 'L' : 'M'}${(cx + rad * Math.cos(a)).toFixed(2)} ${(cy + rad * Math.sin(a)).toFixed(2)}`;
  }
  return d + 'Z';
}
const LV_MEDAL = (() => {
  const studs = Array.from({ length: 8 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 4;
    return `<circle cx="${(80 + 47 * Math.cos(a)).toFixed(2)}" cy="${(78 + 47 * Math.sin(a)).toFixed(2)}" r="2.2"/>`;
  }).join('');
  return `<svg class="lv-medal" viewBox="0 0 160 180" aria-hidden="true">
    <defs>
      <linearGradient id="lvGold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff4cc"/><stop offset=".45" stop-color="#ffcf6b"/><stop offset="1" stop-color="#b06a18"/></linearGradient>
      <linearGradient id="lvGoldR" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe9a8"/><stop offset="1" stop-color="#c47a1c"/></linearGradient>
      <radialGradient id="lvPlum" cx=".5" cy=".35" r=".7"><stop offset="0" stop-color="#553270"/><stop offset=".7" stop-color="#2e1840"/><stop offset="1" stop-color="#1f102c"/></radialGradient>
      <linearGradient id="lvRib" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ec8fff"/><stop offset="1" stop-color="#aa18c2"/></linearGradient>
    </defs>
    <g class="lv-ribbons">
      <path d="M62 104L42 168L55 158L65 172L80 112Z" fill="url(#lvRib)"/>
      <path d="M98 104L118 168L105 158L95 172L80 112Z" fill="url(#lvRib)"/>
      <path d="M62 104L55 158M98 104L105 158" stroke="#4b0f7a" stroke-opacity=".45" stroke-width="1.5" fill="none"/>
    </g>
    <path class="lv-burst" d="${starPath(16, 70, 56, 80, 78)}" fill="url(#lvGold)" stroke="#8a4f10" stroke-opacity=".5" stroke-width="1"/>
    <circle cx="80" cy="78" r="54" fill="url(#lvGoldR)" stroke="#8a4f10" stroke-opacity=".6" stroke-width="1"/>
    <circle cx="80" cy="78" r="44" fill="url(#lvPlum)" stroke="#fff4cc" stroke-opacity=".5" stroke-width="1"/>
    <circle class="lv-dash" cx="80" cy="78" r="39" fill="none" stroke="#ffd27a" stroke-opacity=".45" stroke-width="1.4" stroke-dasharray="1.5 4.6" stroke-linecap="round"/>
    <g fill="#fff4cc" opacity=".9">${studs}</g>
    <ellipse cx="72" cy="52" rx="26" ry="9" fill="#fff" opacity=".1"/>
  </svg>`;
})();

// Сцена нового уровня. С 15.11.2026 (хозяин игры: «привести к новому стилю, оформить лучше и красивее, анимацию с фона сделать
// лучше, приятнее») вместо вращающихся лучей и ореола за звездой — живой фон: праздничный вечер над островами, салют и небесные
// фонарики (visuals/levelup/bg.webp — Nano Banana Pro в рисовке островов; tools/prompts/result-levelup.md). Надписи — с контуром
// тушью, без свечения.
// 16.11.2026 ролик Kling (bg.mp4) снят: «салюты зацикленны иишно выглядят я бы поменял» — салюты в нём замирали, а на стыке
// петли у фонариков проступали полупрозрачные двойники. Фон — та же картинка без салютов и фонариков (правка Nano Banana), а
// салюты и фонарики — отдельные картинки в той же рисовке (visuals/levelup/fw-*.webp, lantern-*.webp), их пускает lvSky: у
// каждого салюта своё место, размер, наклон и момент, фонарики летят вверх на разной глубине — повторов нет. Один элемент на
// салют или фонарик, двигаются только transform и opacity; доигравший элемент убирается, в покое (isIdle) новые не идут,
// в лёгком режиме их вдвое меньше; при закрытии бегущие анимации отменяются до удаления сцены.
const LV_BG_V = 3, LV_SKY_V = 2, LV_FW = 4, LV_LAN = 3; // LV_SKY_V 2 — салют без зелёной каймы (20.11.2026)
function lvSky(host) {
  const R = (a, b) => a + Math.random() * (b - a);
  const timers = new Set();
  let alive = true;
  const later = (ms, fn) => { const t = setTimeout(() => { timers.delete(t); if (alive) fn(); }, ms); timers.add(t); };
  const layer = (cls) => { const d = document.createElement('div'); d.className = cls; host.append(d); return d; };
  const fwL = layer('lv-fw'), lanL = layer('lv-lan');
  const fwSrc = (n) => `/visuals/levelup/fw-${n}.webp?v=${LV_SKY_V}`, lanSrc = (n) => `/visuals/levelup/lantern-${n}.webp?v=${LV_SKY_V}`;
  for (let n = 1; n <= LV_FW; n++) new Image().src = fwSrc(n); // пока идёт вступление сцены — уже грузятся
  for (let n = 1; n <= LV_LAN; n++) new Image().src = lanSrc(n);
  const sprite = (into, src, w, h, frames, opt) => {
    const im = new Image(Math.round(w), Math.round(h));
    im.src = src; im.alt = ''; im.decoding = 'async'; im.className = 'lv-spr';
    into.append(im);
    im.animate(frames, { fill: 'backwards', ...opt }).finished.then(() => im.remove(), () => im.remove());
  };
  const firework = () => {
    const W = host.clientWidth, H = host.clientHeight, s = Math.min(W, 620) * R(0.36, 0.6);
    const x = W * R(0.08, 0.92) - s / 2, y = H * R(0.05, 0.4) - s / 2, tilt = R(-25, 25).toFixed(1);
    const at = (k, dy, op) => ({ transform: `translate(${x.toFixed(1)}px, ${(y + dy).toFixed(1)}px) rotate(${tilt}deg) scale(${k})`, opacity: op });
    sprite(fwL, fwSrc(1 + ((Math.random() * LV_FW) | 0)), s, s,
      [at(0.1, 0, 0), { ...at(0.82, 2, 1), offset: 0.16 }, { ...at(1, 12, 0.9), offset: 0.55 }, at(1.05, 30, 0)],
      { duration: R(1600, 2200), easing: 'cubic-bezier(.12,.7,.3,1)' });
  };
  const lantern = (start) => {
    const W = host.clientWidth, H = host.clientHeight, k = R(0.5, 1), w = Math.min(W, 620) * 0.13 * k, h = (w * 4) / 3;
    const x = W * R(0.03, 0.97) - w / 2, sway = R(18, 46) * (Math.random() < 0.5 ? -1 : 1), op = +(0.55 + 0.45 * k).toFixed(2);
    const y0 = start ? H * R(0.3, 1) : H + h * 0.2, y1 = -h * 1.4;
    const dur = (R(9000, 13000) * (y0 - y1)) / (H + h * 1.6) / (0.6 + 0.4 * k); // дальние — медленнее
    const at = (t, dx, rot, o) => ({ transform: `translate(${(x + dx).toFixed(1)}px, ${(y0 + (y1 - y0) * t).toFixed(1)}px) rotate(${rot}deg)`, opacity: o });
    sprite(lanL, lanSrc(1 + ((Math.random() * LV_LAN) | 0)), w, h,
      [at(0, 0, -2, 0), { ...at(0.1, sway * 0.3, 1, op), offset: 0.1 }, { ...at(0.5, sway, 3, op), offset: 0.5 }, { ...at(0.85, sway * 0.4, -1, op), offset: 0.85 }, at(1, 0, -3, 0)],
      { duration: dur, easing: 'linear' });
  };
  const fwLoop = () => { if (!isIdle()) firework(); later(R(lite ? 1200 : 600, lite ? 2200 : 1400), fwLoop); };
  const lanLoop = () => { if (!isIdle()) lantern(false); later(R(lite ? 3000 : 1600, lite ? 4200 : 2500), lanLoop); };
  for (let k = 0; k < (lite ? 3 : 5); k++) lantern(true);
  later(380, fwLoop); later(900, lanLoop);
  return () => {
    alive = false; timers.forEach(clearTimeout); timers.clear();
    host.querySelectorAll('.lv-spr').forEach((im) => im.getAnimations().forEach((a) => a.cancel()));
  };
}
// Сакура над шапкой поражения (итог боя, 16.11.2026). Хозяин игры: «почему из нее сакура спавнится и вылетает» — в ролике Kling
// лепестки рождались у её силуэта и разлетались: петля «последний кадр = первый» требовала вернуть нарисованные в воздухе лепестки
// на место, и генератор выпускал новые оттуда же. Теперь лепестки с картинки сняты, ролик снят без них, а падают они здесь, как
// салюты у lvSky: вырезаны из той же картинки (visuals/petals/petal-*.webp, scenes/result/petals.py), летят сверху из-за кадра
// по ветру справа налево, качаются и кувыркаются (scaleX — лепесток поворачивается ребром), уходят за нижний край — ниоткуда не
// появляются. Один элемент на лепесток, двигаются только transform; в покое и вне экрана новые не идут, в лёгком режиме их вдвое
// реже, при «меньше движения» их нет; шапка ушла со страницы — таймер встаёт, бегущие анимации отменяются.
const PETAL_V = 1, PETAL_N = 5;
function petalFall(host) {
  if (reduced) return;
  const R = (a, b) => a + Math.random() * (b - a);
  const layer = document.createElement('div');
  layer.className = 'res-petals';
  layer.setAttribute('aria-hidden', 'true');
  host.append(layer);
  const src = (n) => `/visuals/petals/petal-${n}.webp?v=${PETAL_V}`;
  const petal = (pre) => {
    const W = host.clientWidth, H = host.clientHeight;
    if (!W || !H || layer.childElementCount >= (lite ? 5 : 9)) return;
    const k = R(0.55, 1), s = H * 0.13 * k; // дальние — мельче, бледнее и медленнее; ближние крупнее нарисованных — читаются на телефоне
    const x0 = W * R(0.38, 1.04), drift = -W * R(0.06, 0.22), sway = H * R(0.04, 0.1), ph = R(0, 6.28);
    const y0 = -s * 1.5, y1 = H + s * 0.5, r0 = R(0, 360), spin = R(120, 300) * (Math.random() < 0.5 ? -1 : 1), flips = R(1, 2.2);
    const dur = R(6000, 8400) / (0.65 + 0.35 * k);
    const im = new Image(Math.round(s * 1.15), Math.round(s));
    im.src = src(1 + ((Math.random() * PETAL_N) | 0)); im.alt = ''; im.decoding = 'async'; im.className = 'res-petal';
    im.style.opacity = (0.62 + 0.38 * k).toFixed(2);
    layer.append(im);
    const frames = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12, x = x0 + drift * t + sway * Math.sin(ph + t * 8.2), y = y0 + (y1 - y0) * t;
      const sx = Math.cos(ph + t * 6.28 * flips);
      frames.push({ transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${(r0 + spin * t).toFixed(1)}deg) scaleX(${(Math.sign(sx) * Math.max(0.18, Math.abs(sx))).toFixed(2)})` });
    }
    im.animate(frames, { duration: dur, easing: 'linear', delay: pre ? -R(0.1, 0.85) * dur : 0, fill: 'backwards' })
      .finished.then(() => im.remove(), () => im.remove());
  };
  let timer = 0;
  const loop = () => {
    if (!host.isConnected) { layer.querySelectorAll('.res-petal').forEach((im) => im.getAnimations().forEach((a) => a.cancel())); return; }
    if (!isIdle() && !document.hidden && host.getBoundingClientRect().bottom > 0) petal(false);
    timer = setTimeout(loop, R(lite ? 1500 : 750, lite ? 2600 : 1400));
  };
  for (let i = 0; i < (lite ? 2 : 4); i++) petal(true);
  timer = setTimeout(loop, 600);
  return () => clearTimeout(timer);
}
export function levelUp({ from, to, perks = [] }) {
  sfx('levelup');
  if (reduced) return Promise.resolve();
  const el = document.createElement('div');
  el.className = 'lv-wrap lv-new';
  el.innerHTML = `
    <div class="lv-bg" aria-hidden="true"><img src="/visuals/levelup/bg.webp?v=${LV_BG_V}" alt="" width="1080" height="1920" decoding="async"></div>
    <i class="rv-ring" aria-hidden="true"></i><i class="rv-ring two" aria-hidden="true"></i>
    <div class="lv-badge">
      <img class="lv-star" src="/visuals/icons/level-lg.webp?v=2" alt="" width="600" height="600">
      <i class="lv-flash" aria-hidden="true"></i>
      <span class="lv-num old d${String(from).length}" aria-hidden="true">${from}</span><span class="lv-num new d${String(to).length}">${to}</span>
      <i class="lv-spark s1"></i><i class="lv-spark s2"></i><i class="lv-spark s3"></i><i class="lv-spark s4"></i>
    </div>
    <div class="lv-label">${$t('Новый уровень')}</div>
    <div class="lv-sub">${$t('Уровень {0} → {1}', from, to)}</div>
    ${perks.length ? `<div class="lv-perks">${perks.map((p, k) => (p.startsWith('<span class="lv-got">') ? p.replace('<span class="lv-got">', `<span class="lv-got" style="--k:${k}">`) : `<span style="--k:${k}">${p}</span>`)).join('')}</div>` : ''}
    <img class="lv-guide" src="/visuals/mascot-show.webp?v=2" alt="" width="512" height="468">
    <div class="rv-tap"><span class="blink">${$t('Нажми, чтобы продолжить')}</span></div>
    <canvas class="fx-layer"></canvas>`;
  document.body.append(el);
  const skyStop = lvSky(el.querySelector('.lv-bg'));
  split(el.querySelector('.lv-label'), 'chars');
  haptic('medium');
  setTimeout(() => {
    haptic('heavy');
    notifyHaptic('success');
    const r = el.querySelector('.lv-badge').getBoundingClientRect();
    burst(el.querySelector('canvas'), { x: r.left + r.width / 2, y: r.top + r.height * 0.43, color: '#f2b3ff', count: lite ? 60 : 130, power: 1.4, gold: true, petals: true });
  }, 720);
  return tapToClose(el, skyStop);
}

// ---------------------------------------------------------------- новый остров
// Облака расходятся в стороны, за ними — арт острова наплывом; путь по островам загорается
// до нового узла, имя по буквам, ниже награда за прибытие и что открылось. Двигаются только transform и opacity.
// Перелёт между аренами (15.11.2026, хозяин игры: «переходы между аренами»): если для нового острова есть ролик
// (battle/fly/<id нового острова>.mp4 — Kling 4.0 по двум картинкам арен боя, 9:16, 5 с), сцена начинается с него:
// камера взлетает с арены прежнего острова, проходит сквозь завесу и опускается на арену нового. Завеса — стихия самих
// островов («делай переход по стилю: сначала пургу, потом песчаную бурю»): лепестки → морская пена, неоновый дождь →
// лепестки сакуры, пурга → песчаная буря, облака → золотая дымка с лепестками роз. Перелёты с лепестками сакуры (на пляж и
// на лёд) пересняты дважды: воронка из лепестков — «иишно», сплошная розовая стена лепестков — тоже; теперь камера идёт через
// то, что у двух арен общее: с новичков — над закатным морем к пляжу, с сакуры — вверх в ночное небо, где загорается
// сияние, и вниз на лёд; лепестков немного (Seedance 2.5 на ту же задачу — хуже, «попробуй ещё раз килингом»). Ролик идёт один раз и
// остаётся на последнем кадре; название, путь и награда появляются, когда из облаков показалась новая арена (FLY_AT):
// все задержки сцены сдвинуты на --ia-d (theme.css). Нажатие во время полёта перематывает его к этому моменту.
// В лёгком режиме, при экономии трафика, или если ролик не успел загрузиться за 2,5 с, — прежняя сцена с облаками.
// Сменил картинку арены — пересними оба её перелёта (в неё и из неё) или убери остров из FLY_ARENAS.
// Ролики — после SVFI, 60 к/с, CRF 20, 720 px, 3,6–7 МБ («перелёты между аренами тоже очень сильно сжаты»: было CRF 29,
// 576 px, 24 к/с); пересобрал — подними ?v= в islandArrive (сейчас 2).
// Перелёты на острова 9–13 (26.11.2026, хозяин игры: «и … переходы между островами которых не хватает»): Олимп → Инферно,
// Инферно → Атлантида, Атлантида → Драконий пик, Драконий пик → Зазеркалье, Зазеркалье → Звёздный трон — тем же рецептом
// (tools/prompts/arena-fly.md); стена кленовых листьев на пути к Зазеркалью переснята так, как сакура → лёд.
export const FLY_ARENAS = new Set(['beach', 'neon', 'sakura', 'ice', 'oasis', 'sky', 'olympus', 'inferno', 'atlantis', 'dragon', 'mirror', 'throne']);
// с какой секунды ролика из завесы уже показалась новая арена (число печатает tools/arena-fly.py, здесь — на треть секунды раньше:
// подписи выходят, пока завеса расходится)
const FLY_AT = { beach: 3.75, neon: 3.2, sakura: 3.7, ice: 3.15, oasis: 3.0, sky: 3.3, olympus: 3.55, inferno: 2.65, atlantis: 3.15, dragon: 2.45, mirror: 2.25, throne: 3.45 };
let flyV = null; // { src, v } — ролик, взятый заранее: итог боя уже знает про новый остров, пока идёт сундук — грузится
export function islandFlyWarm(index) {
  const id = islandScene(index).id;
  if (!FLY_ARENAS.has(id) || reduced || loopOff()) return null;
  const src = `/battle/fly/${id}.mp4?v=2`;
  if (flyV?.src === src) return flyV.v;
  const v = document.createElement('video');
  v.muted = true; v.defaultMuted = true; v.playsInline = true; v.preload = 'auto'; v.disablePictureInPicture = true;
  for (const at of ['muted', 'playsinline', 'webkit-playsinline']) v.setAttribute(at, '');
  v.setAttribute('aria-hidden', 'true'); v.tabIndex = -1;
  v.src = src; v.load();
  flyV = { src, v };
  return v;
}
export async function islandArrive({ index = 0, total = 8, name = '', art = '', reward = '', perks = [], again = false }) {
  if (reduced) return;
  const fv = islandFlyWarm(index);
  const fly = !!fv && await Promise.race([
    new Promise((r) => { if (fv.readyState >= 3) r(true); else { fv.addEventListener('canplay', () => r(true), { once: true }); fv.addEventListener('error', () => r(false), { once: true }); } }),
    new Promise((r) => setTimeout(() => r(false), 2500))]);
  // облака и арт должны быть готовы до старта, иначе проявятся посреди анимации
  const load = (src) => { const im = new Image(); im.src = src; return im.decode().catch(() => {}); };
  if (!fly) await Promise.race([Promise.all([load('/visuals/island-clouds.webp'), load(art)]), new Promise((r) => setTimeout(r, 1200))]);
  const sc = islandScene(index);
  const flyAt = fly ? FLY_AT[sc.id] ?? 3 : 0, flyMs = flyAt * 1000;
  const el = document.createElement('div');
  el.className = fly ? 'ia-wrap ia-fly' : 'ia-wrap';
  if (fly) el.style.setProperty('--ia-d', `${flyAt}s`);
  el.dataset.scene = sc.id;
  el.style.setProperty('--rc', sc.light);
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', `${$t('Новый остров: {0}', name)}`);
  const path = Array.from({ length: total }, (_, i) =>
    `<i class="ia-node ${i < index ? 'done' : i === index ? 'cur' : ''}" style="--k:${i}"></i>${i < total - 1 ? `<i class="ia-link ${i < index - 1 ? 'done' : i === index - 1 ? 'fill' : ''}"></i>` : ''}`).join('');
  el.innerHTML = `
    <div class="ia-art" aria-hidden="true">${fly ? '' : `<img src="${art}" alt="" width="960" height="540" decoding="async">`}</div>
    <div class="ia-shade" aria-hidden="true"></div>
    <div class="ia-sweep" aria-hidden="true"></div>
    <div class="ia-cloud l" aria-hidden="true"></div><div class="ia-cloud r" aria-hidden="true"></div>
    <div class="ia-body">
      <span class="ia-idx">${$t('Остров {0} из {1}', index + 1, total)}</span>
      <div class="ia-label">${again ? $t('Снова на острове') : $t('Новый остров')}</div>
      <div class="ia-name">${name}</div>
      <div class="ia-path" aria-hidden="true">${path}</div>
      ${reward ? `<div class="ia-gift"><small>${$t('Награда за прибытие')}</small>${reward}</div>` : ''}
      ${perks.length ? `<div class="ia-perks">${perks.map((p, k) => `<span style="--k:${k}">${p}</span>`).join('')}</div>` : ''}
    </div>
    <div class="rv-tap"><span class="blink">${$t('Нажми, чтобы продолжить')}</span></div>
    <canvas class="fx-layer"></canvas>`;
  if (fly) { el.querySelector('.ia-art').append(fv); try { fv.currentTime = 0; } catch {} fv.play().catch(() => {}); }
  document.body.append(el);
  split(el.querySelector('.ia-name'), 'chars');
  holdBackdrop(true);
  haptic('medium');
  const boom = () => {
    if (!el.isConnected) return;
    haptic('heavy');
    notifyHaptic('success');
    const r = el.querySelector('.ia-name').getBoundingClientRect();
    burst(el.querySelector('canvas'), { x: r.left + r.width / 2, y: r.top + r.height / 2, color: sc.light, count: lite ? 50 : 110, power: 1.2, gold: true, petals: sc.id === 'sakura' });
  };
  let boomT = setTimeout(boom, 1250 + flyMs);
  const t0 = performance.now();
  let skipped = 0; // на сколько полёт перемотан нажатием
  return new Promise((resolve) => {
    let done = false;
    el.addEventListener('click', () => {
      if (done) return;
      const t = performance.now() - t0 + skipped;
      if (t < flyMs - 300) { // нажали во время полёта — сразу к новой арене: ролик и все подписи сдвигаются на остаток
        const left = flyMs - t;
        for (const a of el.getAnimations?.({ subtree: true }) || []) { try { a.currentTime = (Number(a.currentTime) || 0) + left; } catch {} }
        try { fv.currentTime = Math.min((fv.duration || 5) - 0.3, fv.currentTime + left / 1000); } catch {}
        clearTimeout(boomT); boomT = setTimeout(boom, 1250);
        skipped += left;
        return;
      }
      if (t < flyMs + 900) return;
      done = true;
      el.classList.add('out');
      setTimeout(() => {
        el.remove();
        if (fly) { fv.pause(); fv.removeAttribute('src'); fv.load(); if (flyV?.v === fv) flyV = null; } // ролик держит декодер
        resolve();
      }, 320);
    });
  }).then(() => holdBackdrop(false));
}

// ---------------------------------------------------------------- новый титул
// Эмблема-венок падает сверху, под ней разворачивается лента с названием. «Надеть» — ответ 'wear'.
// 16.11.2026 (хозяин игры: «титул тоже давай перерисуем в новую красивую сцену в новом стиле в нано банане»): вместо фиолетовых
// вращающихся лучей — фон visuals/title/bg.webp (терраса славы над морем на закате, Nano Banana Pro в рисовке островов),
// венок перерисован в той же рисовке (title-big.webp, тот же силуэт и окно под аватар), надписи — тушью (класс tu-new, skin.css).
const TU_V = 2;
export function titleUnlock({ name = '', sub = '', avatar = '', reward = '', tl = '' }) {
  sfx('reward');
  if (reduced) return Promise.resolve(null);
  const el = document.createElement('div');
  el.className = 'tu-wrap tu-new';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', `${$t('Новый титул: {0}', name)}`);
  el.innerHTML = `
    <div class="tu-bg" aria-hidden="true"><img src="/visuals/title/bg.webp?v=${TU_V}" alt="" width="1080" height="1920" decoding="async"></div>
    <i class="rv-ring" aria-hidden="true"></i>
    <div class="tu-emblem">${avatar ? `<div class="tu-ava">${avatar}</div>` : ''}<img src="/visuals/profile/title-big.webp?v=${TU_V}" alt="" width="400" height="405"></div>
    <div class="tu-label">${$t('Новый титул')}</div>
    <div class="tu-ribbon${tl ? ' tl' : ''}"${tl ? ` style="${tl}"` : ''}><span class="tu-name">${name}</span></div>
    ${sub ? `<div class="tu-sub">${sub}</div>` : ''}
    ${reward ? `<div class="tu-reward"><small>${$t('Награда')}</small><div class="tu-pills">${reward}</div></div>` : ''}
    <div class="tu-btns"><button class="btn" data-tu="later">${$t('Позже')}</button><button class="btn primary" data-tu="wear">${$t('Надеть')}</button></div>
    <canvas class="fx-layer"></canvas>`;
  document.body.append(el);
  split(el.querySelector('.tu-name'), 'chars');
  holdBackdrop(true);
  haptic('medium');
  setTimeout(() => {
    haptic('heavy');
    notifyHaptic('success');
    const r = el.querySelector('.tu-ribbon').getBoundingClientRect();
    burst(el.querySelector('canvas'), { x: r.left + r.width / 2, y: r.top + r.height / 2, color: '#ffd27a', count: lite ? 50 : 110, power: 1.2, gold: true });
  }, 900);
  return new Promise((resolve) => {
    let done = false;
    const close = (ans) => {
      if (done) return;
      done = true;
      el.classList.add('out');
      holdBackdrop(false);
      setTimeout(() => { el.remove(); resolve(ans); }, 320);
    };
    setTimeout(() => el.addEventListener('click', (e) => close(e.target.closest('[data-tu]')?.dataset.tu === 'wear' ? 'wear' : null)), 900);
  });
}

// ---------------------------------------------------------------- выпал Mythic: кинематографичный показ
// 1) темнота и два удара сердца; 2) экран рвётся помехами (розовый и голубой каналы);
// 3) по стеклу бегут трещины; 4) экран осыпается — за ним космос, звёзды летят навстречу,
// вращается кольцо иероглифов, с неба бьёт столб света, и в нём, вращаясь, падает карта рубашкой вверх;
// 5) рубашка трескается светом — переворот, ударные волны, лучи, лепестки и искры, тряска;
// 6) имя по буквам. Нажатие во время показа сразу ведёт к перевороту.
const KANJI = ['美', '華', '輝', '魅', '夢', '星', '愛', '光', '姫', '神', '桜', '月'];
export function mythicReveal({ cardHtml, label = 'Mythic', name = '', sub = '' }) {
  if (reduced) return bigReveal({ cardHtml, rarity: 'mythic', label, name, sub });
  const el = document.createElement('div');
  el.className = 'my-wrap';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', `${label}: ${name}`);
  const cracks = Array.from({ length: 9 }, (_, k) => {
    const a = (k / 9) * Math.PI * 2 + 0.3;
    let x = 50, y = 50, d = `M50 50`;
    for (let s = 1; s <= 4; s++) {
      x += Math.cos(a + (Math.random() - 0.5) * 0.9) * 16;
      y += Math.sin(a + (Math.random() - 0.5) * 0.9) * 16;
      d += ` L${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    return `<path d="${d}" style="--k:${k}"/>`;
  }).join('');
  el.innerHTML = `
    <div class="my-void"></div>
    <canvas class="my-warp"></canvas>
    <div class="my-ring" aria-hidden="true">${KANJI.map((ch, k) => `<span style="--k:${k}">${ch}</span>`).join('')}</div>
    <div class="my-ring two" aria-hidden="true">${KANJI.slice().reverse().map((ch, k) => `<span style="--k:${k}">${ch}</span>`).join('')}</div>
    <div class="my-rays" aria-hidden="true"></div>
    <div class="my-pillar" aria-hidden="true"></div>
    <div class="my-stage">
      <div class="my-card"><div class="my-flip">
        <div class="my-back"><img src="/visuals/logo-mark.webp" alt="UWU" width="800" height="228"><svg viewBox="0 0 100 150" aria-hidden="true"><path d="M50 75L30 40L18 22M50 75L72 34L86 12M50 75L20 96L8 128M50 75L80 104L94 140M50 75L52 120L46 150"/></svg></div>
        <div class="my-front">${cardHtml}</div>
      </div></div>
    </div>
    <i class="my-shock"></i><i class="my-shock two"></i><i class="my-shock three"></i>
    <div class="my-label">${label}</div>
    <div class="my-name">${name}</div>
    ${sub ? `<div class="my-sub">${sub}</div>` : ''}
    <div class="rv-tap"><span class="blink">${$t('Нажми, чтобы продолжить')}</span></div>
    <div class="my-heart" aria-hidden="true"></div>
    <div class="my-glitch" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
    <svg class="my-cracks" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${cracks}</svg>
    <div class="my-flashout" aria-hidden="true"></div>
    <canvas class="fx-layer"></canvas>`;
  document.body.append(el);
  split(el.querySelector('.my-label'), 'chars');
  split(el.querySelector('.my-name'));
  const app = document.querySelector('#app');
  app.inert = true;

  // космос: звёзды летят из центра, сначала на огромной скорости, потом плывут
  const cv = el.querySelector('.my-warp');
  const ctx = cv.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cx = innerWidth / 2, cy = innerHeight * 0.44;
  const stars = Array.from({ length: lite ? 70 : 140 }, () => ({ a: Math.random() * Math.PI * 2, r: Math.random() * 40, v: 0.5 + Math.random() * 2, c: Math.random() < 0.5 ? '255,120,190' : Math.random() < 0.5 ? '120,230,255' : '255,240,250' }));
  let warp = 0, raf = 0, running = true;
  const loop = () => {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    ctx.fillStyle = `rgba(6,3,12,${warp > 3 ? 0.25 : 0.4})`;
    ctx.fillRect(0, 0, innerWidth, innerHeight);
    const speed = warp;
    for (const s of stars) {
      const r0 = s.r;
      s.r += s.v * speed * (1 + s.r / 120);
      if (s.r > Math.hypot(innerWidth, innerHeight) / 1.6) { s.r = Math.random() * 20; s.a = Math.random() * Math.PI * 2; }
      const x0 = cx + Math.cos(s.a) * r0, y0 = cy + Math.sin(s.a) * r0;
      const x1 = cx + Math.cos(s.a) * s.r, y1 = cy + Math.sin(s.a) * s.r;
      ctx.strokeStyle = `rgba(${s.c},${Math.min(1, 0.25 + s.r / 300)})`;
      ctx.lineWidth = Math.min(2.6, 0.6 + s.r / 220);
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
    warp += ((el.classList.contains('p5') ? 0.35 : el.classList.contains('p4') ? 7 : 0) - warp) * 0.06;
  };

  const timers = [];
  const at = (ms, fn) => timers.push(setTimeout(fn, ms));
  const phase = (p) => el.classList.add(p);
  const notify = (t) => { notifyHaptic(t); };
  let flipped = false;
  const flip = () => {
    if (flipped) return;
    flipped = true;
    timers.forEach(clearTimeout);
    if (!el.classList.contains('land')) phase('fast');
    ['p1', 'p2', 'p3', 'p4'].forEach(phase);
    phase('p5');
    sfx('reveal', 'mythic');
    haptic('heavy');
    notify('success');
    setTimeout(() => haptic('heavy'), 160);
    setTimeout(() => {
      const r = el.querySelector('.my-card').getBoundingClientRect();
      const fl = el.querySelector('.fx-layer');
      burst(fl, { x: r.left + r.width / 2, y: r.top + r.height / 2, color: '#df2eff', count: 170, power: 1.7, petals: true });
      setTimeout(() => {
        const fl2 = document.createElement('canvas');
        fl2.className = 'fx-layer';
        el.append(fl2);
        burst(fl2, { x: r.left + r.width / 2, y: r.top + r.height / 2, color: '#ff3fd9', count: 110, power: 1.3, gold: true });
      }, 140);
      rollNumber(el.querySelector('.my-front .bt'), undefined, { delay: 300 });
    }, 260);
    setTimeout(() => el.classList.add('done'), 1500);
  };

  // сценарий
  haptic('heavy');
  at(480, () => haptic('heavy'));
  at(900, () => { phase('p2'); haptic('medium'); });
  at(1150, () => haptic('medium'));
  at(1350, () => { phase('p3'); haptic('rigid'); });
  at(1720, () => { phase('p4'); haptic('heavy'); notify('warning'); loop(); });
  at(2350, () => haptic('light'));
  at(2700, () => haptic('medium'));
  at(3050, () => { phase('land'); haptic('heavy'); });
  at(3650, flip);

  return new Promise((resolve) => {
    let done = false;
    const close = () => {
      if (done) return;
      if (!flipped) {
        if (el.classList.contains('p4')) flip();
        else { timers.forEach(clearTimeout); phase('fast'); phase('p4'); loop(); setTimeout(flip, 420); }
        return;
      }
      if (!el.classList.contains('done')) return;
      done = true;
      el.classList.add('out');
      setTimeout(() => {
        running = false;
        cancelAnimationFrame(raf);
        app.inert = false;
        el.remove();
        resolve();
      }, 380);
    };
    setTimeout(() => el.addEventListener('click', close), 600);
  });
}

// ---------------------------------------------------------------- лёгкий режим для слабых телефонов
// В первые секунды меряем частоту кадров. Если телефон не тянет (медиана кадра > 24 мс, то есть меньше
// ~40 кадров в секунду, или каждый десятый кадр дольше 50 мс), включаем класс .lite на <html>:
// фон без лент и падающих звёзд и реже, без частиц на островах и карточках, без размытия стекла.
// Решение запоминается; игрок может переключить сам в профиле (setLite).
export let lite = false;
const PERF_KEY = 'uwuFx';
function applyLite(on) {
  lite = !!on;
  document.documentElement.classList.toggle('lite', lite);
  if (loopsReady) liveLoops(); // лёгкий режим включили — роликов нет, выключили — появятся
  BG.call?.('lite', lite);
  resizeBackdrop();
  kickBackdrop(300);
}
export function setLite(on) {
  applyLite(on);
  try { localStorage.setItem(PERF_KEY, on ? 'lite' : 'full'); } catch {}
}
export function probePerf() {
  let saved = null;
  try { saved = localStorage.getItem(PERF_KEY); } catch {}
  if (saved === 'lite' || saved === 'auto-lite') return applyLite(true);
  if (saved === 'full') return applyLite(false);
  const weak = (navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2);
  if (weak) return applyLite(true);
  if (reduced) return;
  setTimeout(() => {
    const dts = [];
    let last = 0;
    const decide = () => {
      if (dts.length < 40) return; // вкладка была скрыта — не судим
      dts.sort((a, b) => a - b);
      const med = dts[dts.length >> 1];
      const p90 = dts[Math.floor(dts.length * 0.9)];
      if (med > 24 || p90 > 50) {
        applyLite(true);
        try { localStorage.setItem(PERF_KEY, 'auto-lite'); } catch {}
      }
    };
    const tick = (t) => {
      if (document.hidden) return;
      if (last) dts.push(t - last);
      last = t;
      if (dts.length < 100) requestAnimationFrame(tick); else decide();
    };
    requestAnimationFrame(tick);
  }, 1800);
}

// ---------------------------------------------------------------- выпала Legendary: страница манги
// Сначала — белая страница с тремя кадрами: золотая рубашка дрожит на линиях скорости, глаза героини крупным
// планом, внизу — героиня целиком проступает из золотого света (без арта — просто золотые лучи). Потом страница рвётся: кадры разлетаются, на чёрном — золотые лучи-«ёж» (вспышка из
// манги) и взрыв-облачко, карта бьёт в центр, на угол падает корона, выезжает
// табличка редкости, сыплются искры. Нажатие до разрыва — сразу к карте. Всё рисуется в коде (canvas и SVG)
// один раз при старте, двигаются только transform и opacity. art — картинка карты для кадра с глазами.
const LG_CROWN = `<span class="lg-crown" aria-hidden="true"><svg viewBox="-6 -6 132 98">
  <path d="M14 66L7 24L36 46L60 10L84 46L113 24L106 66Z" fill="#ffc53d"/>
  <path d="M60 10L84 46L113 24L106 66H60Z" fill="#eaa21c"/>
  <path d="M19 60L14 35" stroke="#fff3c4" stroke-width="4" stroke-linecap="round"/>
  <path d="M14 66L7 24L36 46L60 10L84 46L113 24L106 66Z" fill="none" stroke="#160b2a" stroke-width="5" stroke-linejoin="round"/>
  <rect x="11" y="62" width="98" height="19" rx="4" fill="#ffd27a" stroke="#160b2a" stroke-width="5"/>
  <path d="M60 64.5L67.5 71.5L60 78.5L52.5 71.5Z" fill="#ff5fa8" stroke="#160b2a" stroke-width="3"/>
  <circle cx="33" cy="71.5" r="4.6" fill="#b46ce4" stroke="#160b2a" stroke-width="2.6"/><circle cx="87" cy="71.5" r="4.6" fill="#b46ce4" stroke="#160b2a" stroke-width="2.6"/>
  <circle cx="7" cy="24" r="6.5" fill="#fff3c4" stroke="#160b2a" stroke-width="4"/><circle cx="60" cy="10" r="7.5" fill="#fff3c4" stroke="#160b2a" stroke-width="4"/><circle cx="113" cy="24" r="6.5" fill="#fff3c4" stroke="#160b2a" stroke-width="4"/>
</svg></span>`;
// «Новая!» / «Открыта!» на карте — выкрик манги: белый рваный баллон с контуром тушью и печатной тенью, буквы тушью
// (16.11.2026, хозяин игры про прежнюю розовую наклейку: «сделаем дизайн получше вписывающийся»). Баллон растягивается
// под надпись (preserveAspectRatio none, контур не толстеет — vector-effect в CSS); пики неровные, но всегда одни и те же.
const LG_SHOUT = (() => {
  const peaks = [1, 0.86, 0.97, 0.9, 1, 0.84, 0.95, 0.92, 1, 0.87, 0.98, 0.9, 0.96, 0.85];
  const d = [];
  for (let i = 0; i < peaks.length * 2; i++) {
    const a = (i / (peaks.length * 2)) * Math.PI * 2 + 0.11, k = i % 2 ? 0.74 : peaks[i / 2];
    d.push(`${(70 + Math.cos(a) * 68 * k).toFixed(1)},${(45 + Math.sin(a) * 43 * k).toFixed(1)}`);
  }
  return `M${d.join('L')}Z`;
})();
const lgShout = (text) => `<b class="lg-new"><svg viewBox="0 0 140 90" preserveAspectRatio="none" aria-hidden="true"><path class="sh" transform="translate(4 5)" d="${LG_SHOUT}"/><path class="bg" d="${LG_SHOUT}"/></svg><span>${text}</span></b>`;
// «Рви!» — косая табличка тушью с золотом, как табличка редкости после разрыва; шевроны по бокам расходятся — «разорви»
const LG_CHEV = '<svg viewBox="0 0 12 20" aria-hidden="true"><path d="M10 2L2.5 10L10 18"/></svg>';
// взрыв-облачко за картой: зубчатая звезда золотом в два тона, контур тушью, «печатная» тень и белая середина
function lgBurst() {
  const pts = [];
  const N = 22;
  for (let i = 0; i < N * 2; i++) {
    const a = (i / (N * 2)) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 ? 68 + Math.random() * 9 : 90 + Math.random() * 12;
    pts.push(`${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r * 1.16).toFixed(1)}`);
  }
  const p = pts.join(' ');
  return `<svg class="lg-burst" viewBox="-112 -134 224 268" aria-hidden="true">
    <defs><linearGradient id="lgBurstCel" x1="0" y1="0" x2="0" y2="1"><stop offset=".5" stop-color="#ffe7a0"/><stop offset=".5" stop-color="#ffc53d"/></linearGradient></defs>
    <polygon points="${p}" transform="translate(8 9)" fill="#120821"/>
    <polygon points="${p}" fill="url(#lgBurstCel)" stroke="#120821" stroke-width="5" stroke-linejoin="miter"/>
    <polygon points="${p}" transform="scale(.7)" fill="#fff8e6" stroke="#120821" stroke-width="3.5" stroke-linejoin="miter"/>
  </svg>`;
}
// холст под размер элемента (не больше 1,5 пикселя на точку — рисунок крупный и мягкий)
function sizeCanvas(cv, w, h, cap = 1.5) {
  const dpr = Math.min(window.devicePixelRatio || 1, cap);
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return g;
}
// линии скорости: горизонтальные росчерки, утончённые к концам
function speedLines(cv, color = '#ffd27a') {
  const w = cv.clientWidth || 320, h = cv.clientHeight || 200;
  const g = sizeCanvas(cv, w, h);
  for (let i = 0; i < 64; i++) {
    const y = Math.random() * h, len = w * (0.3 + Math.random() * 0.8), x = Math.random() * w * 1.1 - len * 0.4, t = 0.8 + Math.random() * 2.6;
    g.globalAlpha = 0.25 + Math.random() * 0.6;
    g.fillStyle = i % 5 ? color : '#fff6dc';
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + len * 0.55, y - t / 2); g.lineTo(x + len, y); g.lineTo(x + len * 0.55, y + t / 2); g.closePath(); g.fill();
  }
}
// «ёж» лучей: тонкие клинья от края к центру, в середине — мягкое золотое свечение
function spikes(g, cx, cy, { r0 = [0.2, 0.4], R, n = 150, w = [0.22, 1.07], a = [0.4, 1], colors = ['#ffd27a', '#ffd27a', '#ffe9b0', '#ffffff', '#c98bff'], glow = 0.34 }) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * ((Math.PI * 2) / n);
    const r = R * (r0[0] + Math.random() * (r0[1] - r0[0]));
    const dw = ((w[0] + Math.random() * (w[1] - w[0])) * Math.PI) / 180;
    g.globalAlpha = a[0] + Math.random() * (a[1] - a[0]);
    g.fillStyle = colors[(Math.random() * colors.length) | 0];
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    g.lineTo(cx + Math.cos(a - dw) * R, cy + Math.sin(a - dw) * R);
    g.lineTo(cx + Math.cos(a + dw) * R, cy + Math.sin(a + dw) * R);
    g.closePath(); g.fill();
  }
  g.globalAlpha = 1;
  if (!glow) return;
  const gr = g.createRadialGradient(cx, cy, 0, cx, cy, R * glow);
  gr.addColorStop(0, 'rgba(255,248,225,.95)'); gr.addColorStop(0.45, 'rgba(255,210,122,.42)'); gr.addColorStop(1, 'rgba(255,210,122,0)');
  g.fillStyle = gr; g.fillRect(cx - R * glow, cy - R * glow, R * glow * 2, R * glow * 2);
}
// искра, как значок искр в игре: четыре луча с вогнутыми краями, контур тушью, золото с бликом
function sparkSprite(px = 44) {
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d');
  const m = px / 2, R = px * 0.42, r = px * 0.1;
  const path = () => {
    g.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 - Math.PI / 2, b = a + Math.PI / 2;
      if (!i) g.moveTo(m + Math.cos(a) * R, m + Math.sin(a) * R);
      g.quadraticCurveTo(m + Math.cos(a + Math.PI / 4) * r, m + Math.sin(a + Math.PI / 4) * r, m + Math.cos(b) * R, m + Math.sin(b) * R);
    }
    g.closePath();
  };
  path(); g.lineJoin = 'round'; g.lineWidth = px * 0.1; g.strokeStyle = '#160b2a'; g.stroke();
  path(); g.fillStyle = '#ffc53d'; g.fill();
  g.save(); path(); g.clip(); g.fillStyle = '#fff1bd'; g.fillRect(0, 0, m, m); g.restore();
  return c;
}
// сцена непрозрачная: интерфейс и живой фон под ней не рисуем, пока она открыта
// Счётчик: сцены бывают вложенные (выпадение Legendary внутри открытия пака) — страница возвращается,
// когда закрылась последняя. Пока она скрыта, браузер не пересчитывает её стили и раскладку на каждое
// изменение в сцене (на среднем телефоне это давало рывки по 30–40 мс на показе каждой карты).
let coverN = 0, uncovered = null;
export function onUncover(fn) { uncovered = fn; } // сцена ушла, окно под ней снова на экране (app.js: sheetUnder)
export function sceneCover(on) {
  coverN = Math.max(0, coverN + (on ? 1 : -1));
  document.documentElement.classList.toggle('scene-on', coverN > 0);
  loopSync();
  holdBackdrop(coverN > 0);
  if (!coverN) uncovered?.();
}

// look — вид по её аниме (scenes.legendLook): цвета фона и второй цвет лучей, значок и цвет «погоды»; без него — как раньше
// badge — выкрик на карте после посадки: «Новая!» / «Открыта!» (16.11.2026, разбор: «Новая» терялась мелким серым в строке
// с версом; потом розовая наклейка — «дизайн получше вписывающийся» — стала белым баллоном манги, lgShout); тогда в sub её нет.
export function legendReveal({ cardHtml, label = 'Legendary', name = '', sub = '', art = '', back = '/visuals/back-legendary.webp', look = null, badge = '' }) {
  if (reduced) return bigReveal({ cardHtml, rarity: 'legendary', label, name, sub: [sub, badge].filter(Boolean).join(' · ') });
  const el = document.createElement('div');
  el.className = 'lg-wrap lg-m';
  if (look) el.style.cssText = `--lg0:${look.bg[0]};--lg1:${look.bg[1]}`;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', `${label}: ${name}`);
  // лист — бумага и кадры одним слоем: при разрыве он делится пополам по рваной линии (tear)
  el.innerHTML = `
    <div class="lg-sheet" aria-hidden="true">
      <div class="lg-paper"></div>
      <div class="lg-page">
        <div class="lg-p p1"><canvas class="lg-speed"></canvas><div class="lg-shake"><img src="${back}" alt="" width="400" height="600"></div></div>
        <div class="lg-p p2">${art ? `<div class="lg-zoom"><img src="${art}" alt=""></div>` : '<canvas class="lg-speed"></canvas>'}</div>
        <div class="lg-p p3">${art ? `<div class="lg-glimpse"><img src="${art}" alt=""></div><i class="lg-glow3"></i>` : ''}<canvas class="lg-p3${art ? ' edge' : ''}"></canvas></div>
      </div>
      <div class="lg-rip"><i class="lg-rip-a l">${LG_CHEV}</i><span><b>${$t('Рви!')}</b><small>${$t('проведи по странице или нажми')}</small></span><i class="lg-rip-a r">${LG_CHEV}</i></div>
    </div>
    <div class="lg-uni" aria-hidden="true"><canvas></canvas></div>
    <div class="lg-rain" aria-hidden="true"></div>
    <div class="lg-stage">
      ${lgBurst()}
      <div class="lg-card">${cardHtml}${LG_CROWN}${badge ? lgShout(badge) : ''}</div>
    </div>
    <div class="lg-title"><div class="lg-label">${label}</div></div>
    <div class="lg-name">${name}</div>
    ${sub ? `<div class="lg-sub">${sub}</div>` : ''}
    <div class="rv-tap"><span class="blink">${$t('Нажми, чтобы продолжить')}</span></div>
    <i class="lg-flash" aria-hidden="true"></i>
    <canvas class="fx-layer"></canvas>`;
  document.body.append(el);
  const q = (s) => el.querySelector(s);
  const app = document.querySelector('#app');
  if (app) app.inert = true;
  sceneCover(true);
  duck(true); // музыка уступает сцене (вне пакета тоже — после «Пропустить»), вернётся при закрытии
  // рисунки — один раз: линии скорости в кадрах, вспышка в третьем кадре, «ёж» за картой
  for (const cv of el.querySelectorAll('.lg-speed')) speedLines(cv);
  const p3 = q('.lg-p3');
  // с артом лучи — только линии фокуса по краям (середину закрывает маска в CSS), без свечения: в середине героиня
  { const w = p3.clientWidth || 340, h = p3.clientHeight || 260; spikes(sizeCanvas(p3, w, h), w / 2, h / 2, { R: Math.hypot(w, h) / 2, n: 120, r0: [0.16, 0.34], glow: art ? 0 : 0.42 }); }
  const uniBox = q('.lg-uni'), uni = q('.lg-uni canvas');
  const D = Math.ceil(Math.hypot(innerWidth, innerHeight) * 1.05);
  uniBox.style.width = uniBox.style.height = `${D}px`;
  uniBox.style.margin = `${-D / 2}px 0 0 ${-D / 2}px`;
  { const r = q('.lg-card').getBoundingClientRect(); uniBox.style.left = `${(r.left + r.width / 2).toFixed(1)}px`; uniBox.style.top = `${(r.top + r.height / 2).toFixed(1)}px`; } // лучи — из центра карты
  spikes(sizeCanvas(uni, D, D, 1.25), D / 2, D / 2, { R: D / 2, n: lite ? 100 : 150, r0: [0.2, 0.38], w: [0.1, 0.42], a: [0.22, 0.72], colors: look ? ['#ffd27a', look.ray, '#ffc53d', look.ray, '#fff6dc'] : ['#ffd27a', '#ffd27a', '#ffc53d', '#ffe9b0', '#fff6dc'], glow: 0.3 });
  const anims = new Set();
  // конечное состояние — сразу в style: анимация не держит «застывший» последний кадр
  const play = (node, frames, opt = {}) => {
    if (!node) return Promise.resolve();
    const last = frames[frames.length - 1];
    for (const [k, v] of Object.entries(last)) if (k !== 'offset' && k !== 'easing') node.style[k] = v;
    const a = node.animate(frames, opt);
    anims.add(a);
    return a.finished.then(() => anims.delete(a), () => anims.delete(a));
  };
  let phase = 'page';
  const timers = [];
  const at = (ms, fn) => timers.push(setTimeout(fn, ms));
  const shake = () => play(q('.lg-page'), [{ transform: 'none' }, { transform: 'translate(-5px, 3px)' }, { transform: 'translate(4px, -2px)' }, { transform: 'none' }], { duration: 170 });
  const slam = (p, dir) => (sfx('slam'), play(p, [{ opacity: 0, transform: `scale(1.24) rotate(${dir * 3}deg)` }, { opacity: 1, transform: 'scale(.97)', offset: 0.7 }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2, .9, .3, 1)' }));
  let tremble = null;
  // Кадры — реже, третий держится (16.11.2026, разбор: страница шла 1,1 с, героиня в золотом свете — главный кадр — была на
  // экране ~0,4 с, её свет и наезд обрывал разрыв). Рвёт страницу игрок — нажатием или движением пальца по странице
  // (подсказка «Рви!» после третьего кадра); не тронул — порвётся сама через 3 с.
  at(70, () => {
    slam(q('.p1'), -1); shake(); haptic('light');
    if (!lite) tremble = q('.lg-shake').animate([{ transform: 'none' }, { transform: 'translate(-2px, 1px) rotate(-1deg)' }, { transform: 'translate(2px, -1px) rotate(1deg)' }, { transform: 'none' }], { duration: 150, iterations: Infinity });
  });
  at(450, () => { slam(q('.p2'), 1); shake(); haptic('medium'); play(q('.lg-zoom'), [{ transform: 'scale(1.2)' }, { transform: 'none' }], { duration: 1000, easing: 'cubic-bezier(.2, .7, .3, 1)' }); });
  at(850, () => { slam(q('.p3'), -1); shake(); haptic('medium'); play(p3, [{ transform: 'scale(.55)', opacity: 0.4 }, { transform: 'scale(1.08)', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.3, .7, .3, 1)' });
    // героиня в золотом свете: свет гаснет — она проступает, кадр медленно наезжает
    play(q('.lg-glow3'), [{ opacity: 1 }, { opacity: 0.22 }], { duration: 700, easing: 'cubic-bezier(.3, .6, .3, 1)' });
    play(q('.lg-glimpse img'), [{ transform: 'scale(1.16)' }, { transform: 'none' }], { duration: 900, easing: 'cubic-bezier(.2, .7, .3, 1)' });
  });
  // «Рви!» встаёт на страницу, как кадры (slam), — косой табличкой; шевроны дважды расходятся (класс on, CSS)
  at(1500, () => {
    const rip = q('.lg-rip');
    play(rip, [{ opacity: 0, transform: 'scale(1.3) rotate(-7deg) skewX(-10deg)' }, { opacity: 1, transform: 'scale(.96) rotate(-1.5deg) skewX(-10deg)', offset: 0.7 }, { opacity: 1, transform: 'rotate(-2.5deg) skewX(-10deg)' }], { duration: 300, easing: 'cubic-bezier(.2, .9, .3, 1)' });
    rip.classList.add('on');
  });
  at(3000, () => tear());
  // золотые искры падают и мерцают — отдельными элементами: их движение анимирует видеочип без участия страницы
  // (холстом это была бы отрисовка кодом каждый кадр — так было, ~500 мс работы в секунду на среднем телефоне)
  const startRain = () => {
    if (!el.isConnected || lite) return;
    const rain = q('.lg-rain');
    rain.style.setProperty('--spark', `url(${sparkSprite(44).toDataURL()})`);
    // с «погодой» её мира золотых искр нет (16.11.2026, разбор: шесть слоёв движения разом — лишний один)
    const sparks = Array.from({ length: look ? 0 : 16 }, () => `<i style="left:${(Math.random() * 96).toFixed(1)}%;--s:${(10 + Math.random() * 16).toFixed(0)}px;--d:${(5 + Math.random() * 6).toFixed(1)}s;--t:${(-Math.random() * 9).toFixed(1)}s;--r:${(Math.random() * 160 - 80).toFixed(0)}deg"></i>`).join('');
    // «погода» её мира: значки падают медленнее искр и сносит их вбок (море — брызги, Наруто — листья, Блич — бабочки…)
    const wx = look ? Array.from({ length: 12 }, () => `<b class="lg-wx" style="left:${(Math.random() * 94).toFixed(1)}%;--s:${(17 + Math.random() * 14).toFixed(0)}px;--d:${(7 + Math.random() * 6).toFixed(1)}s;--t:${(-Math.random() * 12).toFixed(1)}s;--r:${(Math.random() * 300 - 150).toFixed(0)}deg;--x:${(Math.random() * 90 - 45).toFixed(0)}px;color:${look.c}">${look.svg}</b>`).join('') : '';
    rain.innerHTML = sparks + wx;
  };
  // Страница рвётся пополам по рваной линии сверху вниз: половины разъезжаются в стороны, карта выходит из щели — ничего не
  // пролетает поверх неё (16.11.2026, разбор: три кадра разлетались прямо через карту). Правая половина — копия листа, её
  // холсты (линии скорости, лучи) переносятся копированием картинки; у половин вырезка неподвижная, едут они сами.
  const tear = () => {
    if (phase !== 'page') return;
    phase = 'reveal';
    for (const t of timers) clearTimeout(t);
    for (const a of [...anims]) { try { a.finish(); } catch {} }
    tremble?.cancel();
    haptic('heavy');
    notifyHaptic('success');
    sfx('reveal', 'legendary');
    const left = q('.lg-sheet');
    left.querySelector('.lg-rip').style.visibility = 'hidden';
    const right = left.cloneNode(true);
    const was = left.querySelectorAll('canvas'), copy = right.querySelectorAll('canvas');
    was.forEach((c, i) => { const d = copy[i]; if (!d || !c.width) return; d.width = c.width; d.height = c.height; d.getContext('2d').drawImage(c, 0, 0); });
    left.after(right);
    const rip = ripLine();
    left.style.clipPath = `polygon(0 0, ${rip}, 0 100%)`;
    right.style.clipPath = `polygon(${rip}, 100% 100%, 100% 0)`;
    const apart = { duration: 600, easing: 'cubic-bezier(.45, 0, .7, .55)', fill: 'forwards' };
    play(left, [{ transform: 'none', opacity: 1 }, { transform: 'translateX(-56vw) rotate(-7deg)', opacity: 1, offset: 0.7 }, { transform: 'translateX(-76vw) rotate(-9deg)', opacity: 0 }], apart);
    play(right, [{ transform: 'none', opacity: 1 }, { transform: 'translateX(56vw) rotate(7deg)', opacity: 1, offset: 0.7 }, { transform: 'translateX(76vw) rotate(9deg)', opacity: 0 }], apart);
    play(q('.lg-flash'), [{ opacity: 0 }, { opacity: 0.5, offset: 0.25 }, { opacity: 0 }], { duration: 420, easing: 'ease-out' });
    const card = q('.lg-card');
    const pop = { easing: 'cubic-bezier(.2, .9, .3, 1)', fill: 'backwards' };
    play(uni, [{ opacity: 0, transform: 'scale(1.4)' }, { opacity: 1, transform: 'none' }], { duration: 700, easing: 'cubic-bezier(.2, .8, .3, 1)' });
    play(q('.lg-burst'), [{ opacity: 0, transform: 'scale(.2) rotate(-35deg)' }, { opacity: 1, transform: 'scale(1.1) rotate(5deg)', offset: 0.6 }, { opacity: 1, transform: 'none' }], { duration: 520, delay: 60, ...pop });
    play(card, [{ opacity: 0, transform: 'scale(.72)' }, { opacity: 1, transform: 'scale(1.05)', offset: 0.6 }, { opacity: 1, transform: 'none' }], { duration: 560, delay: 90, ...pop });
    // число Красоты — когда карта встала: «рулетка» с первого кадра прилёта читалась мусором
    const bt = q('.lg-card .bt');
    if (bt) bt.style.opacity = '0';
    setTimeout(() => { if (el.isConnected && bt) { bt.style.opacity = ''; rollNumber(bt); } }, 700);
    // выкрик «Новая!» — вырастает из угла карты с перехлёстом, как баллон в манге
    play(q('.lg-new'), [{ opacity: 0, transform: 'scale(.2) rotate(-24deg)' }, { opacity: 1, transform: 'scale(1.14) rotate(3deg)', offset: 0.6 }, { opacity: 1, transform: 'rotate(-5deg)' }], { duration: 380, delay: 820, ...pop });
    play(q('.lg-crown'), [{ opacity: 0, transform: 'translateY(-62vh) rotate(-60deg)' }, { opacity: 1, transform: 'translateY(8px) rotate(4deg)', offset: 0.72 }, { opacity: 1, transform: 'none' }], { duration: 620, delay: 360, ...pop });
    play(q('.lg-title'), [{ opacity: 0, transform: 'translateX(-110vw)' }, { opacity: 1, transform: 'translateX(12px)', offset: 0.75 }, { opacity: 1, transform: 'none' }], { duration: 480, delay: 440, ...pop });
    play(q('.lg-name'), [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay: 640, ...pop });
    play(q('.lg-sub'), [{ opacity: 0 }, { opacity: 1 }], { duration: 380, delay: 780, fill: 'backwards' });
    setTimeout(() => {
      if (!el.isConnected) return;
      const r = card.getBoundingClientRect();
      burst(q('.fx-layer'), { x: r.left + r.width / 2, y: r.top + r.height * 0.35, color: '#ffd27a', count: lite ? 60 : 120, power: 1.4, gold: true });
      haptic('heavy');
    }, 180);
    setTimeout(startRain, 360);
    setTimeout(() => { phase = 'done'; el.classList.add('done'); }, 1000);
  };
  return new Promise((resolve) => {
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      el.classList.add('out');
      duck(false);
      setTimeout(() => { sceneCover(false); if (app) app.inert = false; el.remove(); resolve(); }, 340);
    };
    el.addEventListener('click', () => { if (phase === 'page') tear(); else if (phase === 'done') close(); });
    // «Рви!» — провести пальцем по странице в любую сторону (нажатие тоже рвёт — click выше)
    let p0 = null;
    el.addEventListener('pointerdown', (e) => { if (phase === 'page') p0 = [e.clientX, e.clientY]; });
    el.addEventListener('pointermove', (e) => { if (p0 && phase === 'page' && Math.hypot(e.clientX - p0[0], e.clientY - p0[1]) > 36) { p0 = null; tear(); } });
    el.addEventListener('pointerup', () => { p0 = null; });
  });
}
// рваная линия разрыва листа сверху вниз — точки многоугольника в процентах: зубцы попеременно ±2,5…5 % вокруг середины
function ripLine() {
  const pts = [];
  for (let y = 0, i = 0; y < 100; y += 4 + Math.random() * 5, i++) pts.push(`${(50 + (Math.random() * 2 - 1) * (i % 2 ? 5 : 2.5)).toFixed(1)}% ${y.toFixed(1)}%`);
  pts.push(`${(50 + (Math.random() * 2 - 1) * 3).toFixed(1)}% 100%`);
  return pts.join(', ');
}

// ---------------------------------------------------------------- наклон карты от гироскопа
// Карта в карточке наклоняется вслед за телефоном. Через Telegram.WebApp.DeviceOrientation (Bot API 8.0),
// а вне Telegram — через событие deviceorientation. Нулевое положение — как держали телефон при открытии.
// Датчик работает, только пока такая карта на экране и игра не в покое: раньше он, запустившись однажды,
// слал события ~16 раз в секунду до закрытия игры — на любом экране, и телефон грелся.
const GYRO = { card: null, base: null, on: false, tg: false, bound: false, set: null, last: null };
// карта на спрятанной странице листания вкладок (app.js, [data-pv]: с неё ушли свайпом или нажатием) — не на экране: датчик
// не нужен (09.12.2026, перекрёстная проверка: после ухода с «Круток» он слал события до закрытия игры)
const gyroLive = (c) => !!c?.isConnected && !c.closest('[data-pv]');
export function gyroWake() { startGyro(); } // страница с такой картой снова на экране (app.js pvAfter)
function onOrientation(beta, gamma) {
  const card = GYRO.card;
  if (!gyroLive(card)) { stopGyro(); return; }
  if (beta == null || gamma == null || card.dataset.touch) return; // палец важнее
  if (!GYRO.base) GYRO.base = [beta, gamma];
  const x = Math.max(0, Math.min(1, 0.5 + (gamma - GYRO.base[1]) / 36));
  const y = Math.max(0, Math.min(1, 0.5 + (beta - GYRO.base[0]) / 36));
  // мёртвая зона: дрожь руки (меньше ~0,4°) карту не трогает — меньше пересчётов, когда телефон почти неподвижен
  if (GYRO.last && Math.abs(x - GYRO.last[0]) < 0.012 && Math.abs(y - GYRO.last[1]) < 0.012) return;
  GYRO.last = [x, y];
  card.classList.remove('idle');
  GYRO.set?.(x, y);
}
const onTgOrientation = () => {
  const d = window.Telegram?.WebApp?.DeviceOrientation;
  if (d) onOrientation(d.beta * (180 / Math.PI), d.gamma * (180 / Math.PI)); // Telegram отдаёт радианы
};
const onDomOrientation = (e) => onOrientation(e.beta, e.gamma);
function startGyro() {
  if (GYRO.on || BG.idle || !gyroLive(GYRO.card)) return;
  GYRO.on = true;
  const tg = window.Telegram?.WebApp;
  try {
    if (tg?.DeviceOrientation && tg.isVersionAtLeast?.('8.0')) {
      if (!GYRO.bound) { tg.onEvent('deviceOrientationChanged', onTgOrientation); GYRO.bound = true; }
      tg.DeviceOrientation.start({ refresh_rate: 60 }); // раз в 60 мс
      GYRO.tg = true;
      return;
    }
  } catch {}
  addEventListener('deviceorientation', onDomOrientation);
}
function stopGyro() {
  if (!GYRO.on) return;
  GYRO.on = false;
  try { if (GYRO.tg) window.Telegram.WebApp.DeviceOrientation.stop(); } catch {}
  removeEventListener('deviceorientation', onDomOrientation);
}

// ---------------------------------------------------------------- финальный удар и решение жюри
// Последний удар боя: поле приближается к цели, сверху и снизу — киношные полосы, удар идёт медленно.
export function finalBlow(target) {
  const root = document.getElementById('battle');
  if (!root || !target || reduced) return;
  const r = target.getBoundingClientRect();
  root.style.setProperty('--fx', `${r.left + r.width / 2}px`);
  root.style.setProperty('--fy', `${r.top + r.height / 2}px`);
  root.classList.add('finale');
  haptic('heavy');
}
export function endFinale() {
  document.getElementById('battle')?.classList.remove('finale');
}
// Две шкалы наполняются до процентов жюри, у победителя шкала вспыхивает.
export function juryBars(a, b) {
  if (reduced) return;
  const el = document.createElement('div');
  el.className = 'jury';
  el.setAttribute('aria-hidden', 'true');
  const win = a >= b ? 'a' : 'b';
  el.innerHTML = `<div class="jury-title">${$t('Решение жюри')}</div>
    <div class="jury-row a ${win === 'a' ? 'win' : ''}" style="--v:${a}"><span>${$t('Ты')}</span><div class="jury-bar"><i></i></div><b>0%</b></div>
    <div class="jury-row b ${win === 'b' ? 'win' : ''}" style="--v:${b}"><span>${$t('Соперник')}</span><div class="jury-bar"><i></i></div><b>0%</b></div>`;
  document.body.append(el);
  const nums = el.querySelectorAll('.jury-row b');
  const start = performance.now() + 350;
  const tick = (t) => {
    const k = Math.max(0, Math.min(1, (t - start) / 1100));
    const e = 1 - (1 - k) ** 3;
    nums[0].textContent = `${Math.round(a * e)}%`;
    nums[1].textContent = `${Math.round(b * e)}%`;
    if (k < 1 && el.isConnected) requestAnimationFrame(tick);
    else if (el.isConnected) { el.classList.add('done'); haptic('heavy'); }
  };
  requestAnimationFrame(tick);
  setTimeout(() => el.classList.add('out'), 2100);
  setTimeout(() => el.remove(), 2450);
}

// ---------------------------------------------------------------- верс собран целиком
// Все карты верса выстраиваются по кругу одна за другой, круг медленно вращается, в центре — название
// и новый титул, искры цвета верса.
// «Верс собран»: фон — сцена верса (verses/<id>.webp), лучи, кольцо из всех тянок верса, в центре медаль «Знаток»
// (visuals/verse/medal.webp) и лента с надписью, сверху падают лепестки сакуры.
export function verseComplete({ id = '', name, color = '#ec8fff', cards = [], title = '' }) {
  const el = document.createElement('div');
  el.className = 'vc-wrap';
  el.style.setProperty('--vc', color);
  el.style.setProperty('--n', cards.length);
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', `${$t('Верс собран: {0}', name)}`);
  el.innerHTML = `
    ${id ? `<img class="vc-bg" src="/verses/${id}.webp?v=2" alt="" aria-hidden="true">` : ''}
    <div class="lg-rays vc-rays" aria-hidden="true"><img src="/visuals/legend/rays.webp" alt=""></div>
    <canvas class="vc-petals" aria-hidden="true"></canvas>
    <div class="vc-ring" aria-hidden="true">${cards.map((html, k) => `<div class="vc-slot" style="--k:${k}"><div class="vc-card">${html}</div></div>`).join('')}</div>
    <div class="vc-center">
      <img class="vc-medal" src="/visuals/verse/medal.webp" alt="" aria-hidden="true">
      <div class="vc-band"><img class="vc-ribbon" src="/visuals/legend/ribbon.webp" alt="" aria-hidden="true"><div class="vc-label">${$t('Верс собран!')}</div></div>
      <div class="vc-name">${name}</div>
      ${title ? `<div class="vc-title">${$t('Новый титул: {0}', title)}</div>` : ''}
    </div>
    <div class="rv-tap"><span class="blink">${$t('Нажми, чтобы продолжить')}</span></div>
    <canvas class="fx-layer"></canvas>`;
  document.body.append(el);
  split(el.querySelector('.vc-label'), 'chars');
  const app = document.querySelector('#app');
  app.inert = true;
  // лепестки сакуры: падают, покачиваются и вращаются (картинка одна, рисуется в canvas)
  let running = !reduced;
  if (running) {
    const cv = el.querySelector('.vc-petals');
    const ctx = cv.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    cv.width = innerWidth * dpr; cv.height = innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const petal = new Image(); petal.src = '/visuals/verse/petal.webp';
    const ps = Array.from({ length: lite ? 18 : 40 }, () => ({ x: Math.random() * innerWidth, y: -Math.random() * innerHeight, v: 0.7 + Math.random() * 1.4, r: 7 + Math.random() * 9, ph: Math.random() * 6, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.05 }));
    const tick = () => {
      if (!running) return;
      requestAnimationFrame(tick);
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      for (const p of ps) {
        p.y += p.v; p.ph += 0.03; p.rot += p.vr; p.x += Math.sin(p.ph) * 0.6;
        if (p.y > innerHeight + 20) { p.y = -20; p.x = Math.random() * innerWidth; }
        if (!petal.complete || !petal.naturalWidth) continue;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.scale(1, 0.55 + 0.45 * Math.abs(Math.cos(p.ph * 1.7)));
        ctx.drawImage(petal, -p.r, -p.r, p.r * 2, p.r * 2); ctx.restore();
      }
    };
    setTimeout(tick, 400);
  }
  if (!reduced) {
    cards.forEach((_, k) => setTimeout(() => haptic(k === cards.length - 1 ? 'heavy' : 'soft'), 200 + k * 90));
    setTimeout(() => {
      notifyHaptic('success');
      burst(el.querySelector('.fx-layer'), { x: innerWidth / 2, y: innerHeight * 0.45, color, count: 150, power: 1.5, gold: true, petals: true });
    }, 250 + cards.length * 90);
  }
  return new Promise((resolve) => {
    let done = false;
    const close = () => {
      if (done) return;
      done = true;
      el.classList.add('out');
      setTimeout(() => { running = false; app.inert = false; el.remove(); resolve(); }, 340);
    };
    setTimeout(() => el.addEventListener('click', close), 1200);
  });
}

// ---------------------------------------------------------------- покупка за Stars
// Картинка пака вылетает в центр на лучах, вспыхивает и «раскрывается», искры летят из неё в счётчик искр
// в шапке (target — его прямоугольник), снизу название и «+N искр». Нажатие — закрыть.
// Искра по сумме (17.11.2026, хозяин игры про ценники Лавки: «а здесь тройную искру сделай а одиночную ставь везде где меньше
// 200»): меньше SPARK_BIG — одна блёстка visuals/icons/iskra.webp, от SPARK_BIG — россыпь из трёх visuals/icons/iskry.webp.
// В app.js — ICON.sparkN(n) (строчный значок) и RWS(n) (значок наград), в phase2.js — RWS(n)
export const SPARK_BIG = 200;
export const sparkKey = (n) => ((Number(n) || 0) >= SPARK_BIG ? 'iskry' : 'iskra');
export const sparkSrc = (n) => `/visuals/icons/${sparkKey(n)}.webp?v=1`;

export function purchaseScene({ img = '', title = '', sub = '', iskry = 0, target = null }) {
  if (reduced) { sfx('reward'); return Promise.resolve(); }
  const el = document.createElement('div');
  el.className = 'pz-wrap';
  el.innerHTML = `
    <div class="lg-rays pz-rays" aria-hidden="true"><img src="/visuals/legend/rays.webp" alt=""></div>
    <div class="lg-rays pz-rays two" aria-hidden="true"><img src="/visuals/legend/rays.webp" alt=""></div>
    <i class="pz-glow" aria-hidden="true"></i>
    <div class="pz-motes" aria-hidden="true">${Array.from({ length: lite ? 6 : 14 }, (_, k) => `<i style="--x:${(k * 37 + 11) % 100}%;--d:${((k * 0.53) % 4).toFixed(2)}s;--t:${(4.5 + (k % 4) * 0.9).toFixed(1)}s;--s:${(0.55 + ((k * 7) % 5) * 0.12).toFixed(2)};--w:${(k % 2 ? 1 : -1) * (14 + (k % 3) * 8)}px"></i>`).join('')}</div>
    <div class="pz-pack"><div class="pz-bob"><img src="${img}" alt="" aria-hidden="true">
      <div class="pz-shine" style="-webkit-mask-image:url('${img}');mask-image:url('${img}')"><i></i></div></div>
      <i class="pz-tw a"></i><i class="pz-tw b"></i><i class="pz-tw c"></i><i class="pz-tw d"></i></div>
    <div class="pz-title">${title}</div>
    ${iskry ? `<div class="pz-gain">+<b>0</b><img src="${sparkSrc(iskry)}" alt="" aria-hidden="true"></div>` : ''}
    ${sub ? `<div class="pz-sub">${sub}</div>` : ''}
    <div class="rv-tap"><span class="blink">${$t('Нажми, чтобы продолжить')}</span></div>
    <canvas class="fx-layer"></canvas>`;
  document.body.append(el);
  const app = document.querySelector('#app');
  app.inert = true;
  haptic('heavy');
  setTimeout(() => {
    notifyHaptic('success');
    el.classList.add('pop');
    sfx('chestOpen');
    const r = el.querySelector('.pz-pack').getBoundingClientRect();
    burst(el.querySelector('.fx-layer'), { x: r.left + r.width / 2, y: r.top + r.height / 2, color: '#ffd27a', count: lite ? 50 : 110, power: 1.3, gold: true });
    // счётчик «+N» набегает
    const b = el.querySelector('.pz-gain b');
    if (b) { const t0 = performance.now(); const step = (t) => { const k = Math.min(1, (t - t0) / 900); b.textContent = Math.round(iskry * (1 - (1 - k) ** 3)).toLocaleString(locale()); if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); }
    // искры летят в счётчик в шапке
    if (target && iskry) {
      const tx = target.left + target.width / 2, ty = target.top + target.height / 2;
      for (let k = 0; k < (lite ? 6 : 12); k++) {
        const s = document.createElement('img');
        s.src = sparkSrc(0); s.className = 'pz-fly'; s.alt = '';
        const x0 = r.left + r.width * (0.3 + Math.random() * 0.4), y0 = r.top + r.height * (0.3 + Math.random() * 0.4);
        s.style.left = `${x0}px`; s.style.top = `${y0}px`;
        document.body.append(s);
        const mx = (x0 + tx) / 2 + (Math.random() - 0.5) * 160, my = Math.min(y0, ty) - 60 - Math.random() * 80;
        s.animate([
          { transform: 'translate(-50%, -50%) scale(.4)', opacity: 0 },
          { transform: `translate(calc(${mx - x0}px - 50%), calc(${my - y0}px - 50%)) scale(1)`, opacity: 1, offset: 0.45 },
          { transform: `translate(calc(${tx - x0}px - 50%), calc(${ty - y0}px - 50%)) scale(.5)`, opacity: 0.9 },
        ], { duration: 900 + k * 60, delay: 250 + k * 70, easing: 'cubic-bezier(.4, 0, .6, 1)', fill: 'both' }).finished.then(() => { s.remove(); sfx('coin', k); });
      }
    }
  }, 650);
  return new Promise((resolve) => {
    let done = false;
    const close = () => {
      if (done) return;
      done = true;
      el.classList.add('out');
      setTimeout(() => { app.inert = false; el.remove(); resolve(); }, 340);
    };
    setTimeout(() => el.addEventListener('click', close), 900);
    setTimeout(close, 4200);
  });
}

// ---------------------------------------------------------------- подарок отправлен
// Подарок за звёзды (20.11.2026, public/star-gift.js): товар появляется в центре, снизу подъезжает коробка с бантом
// (icons/gift.webp) и товар опускается в неё; коробка подпрыгивает, вокруг — искры; потом коробка дугой улетает к аватарке
// получателя наверху, кольцо вокруг неё вспыхивает и встаёт галочка; «Подарок отправлен» и кто его заберёт. Всё разовое
// (transform и opacity; лучи — один медленный оборот за всю сцену), вечных анимаций нет. В лёгком режиме — меньше искр,
// без второго слоя лучей; «меньше движения» — сцены нет (star-gift.js показывает то же окном).
// ava — разметка аватарки получателя (app.js playerAva), nick — его ник (уже экранирован).
export function giftSentScene({ img = '', ava = '', nick = '', title = '', sub = '' }) {
  if (reduced) return Promise.resolve();
  const el = document.createElement('div');
  el.className = 'gz-wrap';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', title);
  el.innerHTML = `
    <div class="lg-rays gz-rays" aria-hidden="true"><img src="/visuals/legend/rays.webp" alt=""></div>
    ${lite ? '' : '<div class="lg-rays gz-rays two" aria-hidden="true"><img src="/visuals/legend/rays.webp" alt=""></div>'}
    <i class="gz-glow" aria-hidden="true"></i>
    <div class="gz-to"><span class="gz-ring"><span class="gz-ava">${ava}</span><i class="gz-ok" aria-hidden="true"><svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" d="M5.5 12.5l4.5 4.5 8.5-9.5"/></svg></i></span>
      <span class="gz-for">${$t('для')} <b>${nick}</b></span></div>
    <div class="gz-stage"><div class="gz-pack" aria-hidden="true"><img src="${img}" alt=""></div><div class="gz-box" aria-hidden="true"><img src="/visuals/icons/gift.webp?v=2" alt=""></div>
      <div class="gz-msg"><div class="gz-title">${title}</div>${sub ? `<div class="gz-sub">${sub}</div>` : ''}</div></div>
    <div class="gz-tap">${$t('Нажми, чтобы продолжить')}</div>
    <canvas class="fx-layer"></canvas>`;
  document.body.append(el);
  const app = document.querySelector('#app');
  app.inert = true;
  haptic('medium');
  const timers = [];
  const at = (t, fn) => timers.push(setTimeout(fn, t));
  const box = el.querySelector('.gz-box');
  const pack = el.querySelector('.gz-pack');
  const cv = el.querySelector('.fx-layer');
  // товар — в коробку: опускается и уменьшается, коробка приседает и подпрыгивает
  at(720, () => {
    pack.animate([{ transform: 'translateY(0) scale(1)', opacity: 1 }, { transform: 'translateY(34%) scale(.42)', opacity: 0 }],
      { duration: 430, easing: 'cubic-bezier(.5, 0, .75, .4)', fill: 'forwards' });
  });
  at(1120, () => {
    el.classList.add('packed');
    sfx('gift');
    haptic('heavy');
    const r = box.getBoundingClientRect();
    burst(cv, { x: r.left + r.width / 2, y: r.top + r.height * 0.4, color: '#ff8fc8', count: lite ? 40 : 90, power: 1.1, gold: true });
  });
  // коробка дугой летит к аватарке получателя; долетела — кольцо вспыхивает, галочка
  at(1650, () => {
    const a = el.querySelector('.gz-ring').getBoundingClientRect();
    const b = box.getBoundingClientRect();
    const dx = a.left + a.width / 2 - (b.left + b.width / 2), dy = a.top + a.height / 2 - (b.top + b.height / 2);
    box.animate([
      { transform: 'translate(0, 0) scale(1) rotate(0deg)' },
      { transform: `translate(${dx * 0.42}px, ${dy * 0.55 - 40}px) scale(.8) rotate(-8deg)`, offset: 0.45 },
      { transform: `translate(${dx}px, ${dy}px) scale(.3) rotate(6deg)`, opacity: 0.2 },
    ], { duration: 640, easing: 'cubic-bezier(.45, 0, .55, 1)', fill: 'forwards' });
  });
  at(2290, () => {
    el.classList.add('sent');
    notifyHaptic('success');
    sfx('reward');
    const a = el.querySelector('.gz-ring').getBoundingClientRect();
    burst(cv, { x: a.left + a.width / 2, y: a.top + a.height / 2, color: '#ffd27a', count: lite ? 24 : 50, power: 0.8, gold: true });
  });
  return new Promise((resolve) => {
    let done = false;
    const close = () => {
      if (done) return;
      done = true;
      timers.forEach(clearTimeout);
      el.classList.add('out');
      setTimeout(() => {
        // анимации из скрипта не оставлять бежать на удалённом элементе (CLAUDE.md, «Нагрев»)
        for (const an of el.getAnimations({ subtree: true })) an.cancel();
        app.inert = false;
        el.remove();
        resolve();
      }, 340);
    };
    setTimeout(() => el.addEventListener('click', close), 900);
    setTimeout(close, 6200);
  });
}

// ---------------------------------------------------------------- сундук дня
export const CHEST_ART = `<span class="reward-art chest" aria-hidden="true">
  <img class="reward-closed" src="/visuals/reward-chest.webp" alt="" width="512" height="512">
  <img class="reward-open" src="/visuals/reward-chest-open.webp" alt="" width="512" height="512">
</span>`;
// Сундук падает и приседает, трижды вздрагивает всё сильнее (из щели под крышкой пробивается свет),
// потом вспышка: крышка откидывается, бьёт столб света, летят монеты, награда поднимается из сундука.
// Нажатие до открытия — открыть сразу; после — закрыть.
// art — разметка закрытого и открытого сундука (по умолчанию сундук дня; шкатулка магазина гильдии — своя пара, 19.11.2026)
export function chestOpen({ icon = '', text = '', label = $t('Сундук дня'), cheer = '', art = CHEST_ART }) {
  if (reduced) return Promise.resolve();
  const el = document.createElement('div');
  el.className = 'ch-wrap';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', `${label}: ${text}`);
  el.innerHTML = `
    <div class="lg-rays pz-rays ch-rays" aria-hidden="true"><img src="/visuals/legend/rays.webp" alt=""></div>
    <div class="lg-rays pz-rays two ch-rays" aria-hidden="true"><img src="/visuals/legend/rays.webp" alt=""></div>
    <i class="pz-glow ch-glow2" aria-hidden="true"></i>
    <div class="pz-motes ch-motes2" aria-hidden="true">${Array.from({ length: lite ? 6 : 14 }, (_, k) => `<i style="--x:${(k * 37 + 11) % 100}%;--d:${((k * 0.53) % 4).toFixed(2)}s;--t:${(4.5 + (k % 4) * 0.9).toFixed(1)}s;--s:${(0.55 + ((k * 7) % 5) * 0.12).toFixed(2)};--w:${(k % 2 ? 1 : -1) * (14 + (k % 3) * 8)}px"></i>`).join('')}</div>
    <div class="ch-beam" aria-hidden="true"></div>
    <div class="ch-flash" aria-hidden="true"></div>
    <div class="ch-prize"><span class="ch-halo" aria-hidden="true"></span><span class="ch-icon">${icon}</span><b>${text}</b></div>
    <div class="ch-box">${art}<div class="ch-motes" aria-hidden="true">${'<i></i>'.repeat(10)}</div></div>
    <div class="ch-label">${label}</div>
    <div class="ch-guide2"><img src="/visuals/mascot-happy.webp?v=2" alt="" width="512" height="468">${cheer ? `<span>${cheer}</span>` : ''}</div>
    <div class="rv-tap"><span class="blink">${$t('Нажми, чтобы забрать')}</span></div>
    <canvas class="fx-layer"></canvas>`;
  document.body.append(el);
  const app = document.querySelector('#app');
  app.inert = true;
  const timers = [];
  const at = (t, fn) => timers.push(setTimeout(fn, t));
  let opened = false;
  let openedAt = 0;
  const open = () => {
    if (opened) return;
    opened = true;
    openedAt = Date.now();
    timers.forEach(clearTimeout);
    el.dataset.charge = '3';
    el.classList.remove('jolt');
    el.classList.add('open');
    haptic('heavy');
    notifyHaptic('success');
    sfx('chestOpen');
    const r = el.querySelector('.ch-box').getBoundingClientRect();
    const layer = el.querySelector('.fx-layer');
    burst(layer, { x: r.left + r.width / 2, y: r.top + r.height * 0.42, color: '#ffd27a', count: lite ? 60 : 130, power: 1.45, gold: true, petals: true });
    setTimeout(() => burst(layer, { x: r.left + r.width / 2, y: r.top + r.height * 0.3, color: '#ec8fff', count: lite ? 20 : 45, power: .8 }), 180);
  };
  at(560, () => { el.classList.add('landed'); sfx('chestLand'); });
  [700, 1020, 1320].forEach((t, k) => at(t, () => {
    haptic(k === 2 ? 'heavy' : k ? 'medium' : 'light');
    sfx('chestJolt', k);
    el.dataset.charge = String(k + 1);
    el.style.setProperty('--j', String(1 + k * 0.35));
    el.classList.remove('jolt'); void el.offsetWidth; el.classList.add('jolt');
  }));
  at(1650, open);
  return new Promise((resolve) => {
    let done = false;
    const close = () => {
      if (done) return;
      done = true;
      el.classList.add('out');
      setTimeout(() => { app.inert = false; el.remove(); resolve(); }, 320);
    };
    // до открытия нажатие открывает сразу (после приземления), после — закрывает
    el.addEventListener('click', () => {
      if (!opened) { if (el.classList.contains('landed')) open(); return; }
      if (Date.now() - openedAt > 450) close();
    });
  });
}

// Перековка: осколки слетаются по спирали в горн, три удара молота с искрами, вспышка —
// и из пламени выходит новый осколок цвета редкости, за ним карта.
// Живой фон сцен наград (как у покупки и сундука): два слоя лучей навстречу, дышащее свечение, всплывающие искры
// и проводница с репликой. Проявляется, когда у корня сцены появляется класс открытия (CSS .lv-bg-*).
const MOTES = (n) => Array.from({ length: n }, (_, k) => `<i style="--x:${(k * 37 + 11) % 100}%;--d:${((k * 0.53) % 4).toFixed(2)}s;--t:${(4.5 + (k % 4) * 0.9).toFixed(1)}s;--s:${(0.55 + ((k * 7) % 5) * 0.12).toFixed(2)};--w:${(k % 2 ? 1 : -1) * (14 + (k % 3) * 8)}px"></i>`).join('');
function liveBg({ motes = '', cheer = '' } = {}) {
  return `<div class="lg-rays pz-rays lb-rays" aria-hidden="true"><img src="/visuals/legend/rays.webp" alt=""></div>
    <div class="lg-rays pz-rays two lb-rays" aria-hidden="true"><img src="/visuals/legend/rays.webp" alt=""></div>
    <i class="pz-glow lb-glow" aria-hidden="true"></i>
    <div class="pz-motes lb-motes ${motes}" aria-hidden="true">${MOTES(lite ? 6 : 14)}</div>
    ${cheer ? `<div class="ch-guide2 lb-guide"><img src="/visuals/mascot-happy.webp?v=2" alt="" width="512" height="468"><span>${cheer}</span></div>` : ''}`;
}

// shardIn / shardOut — готовые значки осколков (картинки набора shard-*.webp, 16.11.2026); без них — SVG shard в цвет from / to
export function forgeScene({ count = 2, from = '#b9c1cc', to = '#b9c1cc', shard = '', shardIn = '', shardOut = '', cardHtml = '', title = $t('+1 осколок'), name = '', sub = '', cheer = $t('Вот это перековка!') }) {
  if (reduced) return Promise.resolve();
  const n = Math.max(2, Math.min(count, 6));
  const el = document.createElement('div');
  el.className = 'fg-wrap lb-wrap';
  el.style.setProperty('--fc', from);
  el.style.setProperty('--tc', to);
  el.innerHTML = `
    ${liveBg({ motes: 'dots', cheer })}
    <div class="fg-core" aria-hidden="true"><i></i></div>
    <div class="fg-ring" aria-hidden="true"></div>
    <div class="fg-orbit" aria-hidden="true">${Array.from({ length: n }, (_, k) => `<i style="--a:${(360 / n) * k}deg;--k:${k}">${shardIn || shard.replace('<svg', `<svg style="fill:${from}"`)}</i>`).join('')}</div>
    <div class="fg-out" aria-hidden="true">${shardOut || shard.replace('<svg', `<svg style="fill:${to}"`)}</div>
    <div class="fg-card">${cardHtml}</div>
    <div class="fg-label">${title}</div>
    <div class="fg-name">${name}${sub ? `<small>${sub}</small>` : ''}</div>
    <div class="rv-tap"><span class="blink">${$t('Нажми, чтобы продолжить')}</span></div>
    <canvas class="fx-layer"></canvas>`;
  document.body.append(el);
  const app = document.querySelector('#app');
  app.inert = true;
  const layer = el.querySelector('canvas');
  const cx = () => innerWidth / 2, cy = () => innerHeight * 0.4;
  haptic('light');
  [900, 1150, 1400].forEach((t, k) => setTimeout(() => {
    if (!el.isConnected) return;
    el.classList.remove('hit'); void el.offsetWidth; el.classList.add('hit');
    haptic(k === 2 ? 'heavy' : 'medium');
    burst(layer, { x: cx(), y: cy(), color: k === 2 ? to : '#ffd27a', count: lite ? 18 : 36, power: .7 + k * .2, gold: true });
  }, t));
  setTimeout(() => {
    if (!el.isConnected) return;
    el.classList.add('done');
    notifyHaptic('success');
    burst(layer, { x: cx(), y: cy(), color: to, count: lite ? 60 : 120, power: 1.35, gold: true, petals: true });
  }, 1700);
  return new Promise((resolve) => {
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      el.classList.add('out');
      setTimeout(() => { app.inert = false; el.remove(); resolve(); }, 300);
    };
    setTimeout(() => el.addEventListener('click', close), 1900);
  });
}

// Подарки от друзей: конверт влетает, печать-сердце лопается, клапан открывается,
// (конверт — пара картинок в рисовке набора visuals/icons, Nano Banana Pro, 17.11.2026: «Да, перерисуй»)
// из конверта поднимается записка с суммой, вокруг — сердечки.
export function giftOpen({ count = 1, text = '', cheer = $t('Друзья о тебе помнят!') }) {
  if (reduced) return Promise.resolve();
  const el = document.createElement('div');
  el.className = 'gf-wrap lb-wrap';
  el.innerHTML = `
    ${liveBg({ cheer })}
    <div class="gf-hearts" aria-hidden="true">${'<i></i>'.repeat(10)}</div>
    <div class="gf-env">
      <span class="reward-art" aria-hidden="true">
        <img class="reward-closed" src="/visuals/reward-envelope.webp?v=2" alt="" width="512" height="512">
        <img class="reward-open" src="/visuals/reward-envelope-open.webp?v=2" alt="" width="512" height="512">
      </span>
      ${count > 1 ? `<span class="gf-count">×${count}</span>` : ''}
    </div>
    <div class="gf-text">${text}</div>
    <div class="gf-sub">${$t('Подарки от друзей')}</div>
    <div class="rv-tap"><span class="blink">${$t('Нажми, чтобы забрать')}</span></div>
    <canvas class="fx-layer"></canvas>`;
  document.body.append(el);
  const app = document.querySelector('#app');
  app.inert = true;
  setTimeout(() => {
    if (!el.isConnected) return;
    el.classList.add('open');
    haptic('medium');
    notifyHaptic('success');
    sfx('gift');
    const r = el.querySelector('.gf-env').getBoundingClientRect();
    burst(el.querySelector('canvas'), { x: r.left + r.width / 2, y: r.top + r.height * 0.4, color: '#ec8fff', count: lite ? 50 : 100, power: 1.2, petals: true });
  }, 850);
  return new Promise((resolve) => {
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      el.classList.add('out');
      setTimeout(() => { app.inert = false; el.remove(); resolve(); }, 300);
    };
    setTimeout(() => el.addEventListener('click', close), 1300);
  });
}

// Конец сезона: карта-аватар игрока на подиуме, место в топе, трофеи пересчитываются вниз,
// награды выскакивают по одной, новый титул — лентой. Кнопка «Новый сезон!» закрывает.
// Трофеи — «было → стало», докручивается «стало» (26.11.2026, хозяин игры: «Да, поправь»: прежде докручивалось «было», и после
// пересчёта в плитке стояло «2 660 → 2 660»); не изменились — одно число. «Было» приглушено (.se-tro-b в блоке SEASONEND26 skin.css).
export function seasonEnd({ season = 1, avatarHtml = '', place = 0, islandName = '', islandArt = '', before = 0, after = 0, startName = '', rewards = '', title = '', shareable = false }) {
  const num = (v) => Number(v).toLocaleString(locale());
  const same = Math.round(before) === Math.round(after);
  const el = document.createElement('div');
  el.className = 'se-wrap';
  el.setAttribute('role', 'dialog');
  el.innerHTML = `
    <div class="ul-rays" aria-hidden="true"></div>
    ${islandArt ? `<div class="se-bg" aria-hidden="true" style="background-image:url('${islandArt}')"></div>` : ''}
    <div class="se-kicker">${$t('Сезон {0} завершён', season)}</div>
    <div class="se-podium">
      <div class="se-ava">${avatarHtml}</div>
      <div class="se-step"><b>${place ? `#${place}` : islandName}</b><small>${place ? $t('место в топе') : $t('лучший остров')}</small></div>
    </div>
    <div class="se-stats">
      ${place ? `<div><small>${$t('Лучший остров')}</small><b>${islandName}</b></div>` : ''}
      <div><small>${$t('Трофеи')}</small><b>${same ? `<span class="se-tro">${num(after)}</span>` : `<span class="se-tro-b">${num(before)}</span> → <span class="se-tro">${num(after)}</span>`}</b></div>
    </div>
    ${startName ? `<div class="se-start"><b>${$t('Старт сезона — «{0}»', startName)}</b><small>${$t('по силе твоей лучшей команды')}</small></div>` : same ? `<div class="se-start"><b>${$t('Трофеи остаются с тобой')}</b></div>` : ''}
    <div class="se-rewards">${rewards}</div>
    ${title ? `<div class="se-title"><small>${$t('Новый титул')}</small><b>«${title}»</b></div>` : ''}
    <button class="btn primary se-go" data-se="go">${$t('Новый сезон!')}</button>
    ${shareable ? $t('<button class="btn se-share" data-se="share">Поделиться итогами</button>') : ''}
    <canvas class="fx-layer"></canvas>`;
  document.body.append(el);
  const app = document.querySelector('#app');
  app.inert = true;
  if (!reduced) {
    setTimeout(() => {
      notifyHaptic('success');
      const r = el.querySelector('.se-ava').getBoundingClientRect();
      burst(el.querySelector('canvas'), { x: r.left + r.width / 2, y: r.top + r.height / 2, color: '#ffd27a', count: lite ? 60 : 140, power: 1.4, gold: true, petals: true });
    }, 700);
    if (!same) rollNumber(el.querySelector('.se-tro'), after, { from: before, delay: 1100 });
  }
  return new Promise((resolve) => {
    const close = (action) => {
      if (el.classList.contains('out')) return;
      el.classList.add('out');
      setTimeout(() => { app.inert = false; el.remove(); resolve(action); }, 300);
    };
    el.querySelectorAll('[data-se]').forEach((button) => {
      button.addEventListener('click', () => close(button.dataset.se));
    });
  });
}

// Сундук подиума (каждые N наградных побед): моделька падает, трижды вздрагивает со
// свечением, вспышка — крышка открыта, карты вылетают из сундука, искры сверху.
// 16.11.2026, разбор сцены: «Две карты выглядят совсем крошечными на фоне огромного сундука», «главным элементом —
// карты, сундук — декоративной частью», «короткая вспышка изнутри сундука, разлетающиеся искры и небольшой импульс
// света, но без бесконечного хаоса». Карты стоят над сундуком (в разметке — до него) крупно, симметрично, с наклоном в
// разные стороны и свечением цвета редкости за каждой; до открытия сундук поднят в середину экрана (--lift), при открытии
// уменьшается на 18% и отходит вниз, а карты вылетают из его пасти (--fx/--fy — от места карты до пасти, считаются в open).
// Вспышка изнутри (.pc-burst), кольцо света (.pc-ring) и столб света (.pc-beam) — один раз; вечными остались прежние лучи
// и четыре искорки.
// Вторая часть разбора («последовательность открытия · около 2 секунд»): сундук проступает из темноты; напряжение — два
// толчка, замок вспыхивает золотом, из щели под крышкой — фиолетовый свет (.pc-lockfx, .pc-seam); крышка (OPEN) — вспышка,
// лучи, искры; карты вылетают рубашкой к игроку и переворачиваются лицом (.pc-flip), у каждой редкости своё раскрытие:
// Common и Rare — мягкая вспышка, Epic — фиолетовый взрыв света и частицы, Legendary — золотые лучи и пауза перед
// раскрытием, Mythic — розово-золотые лучи и толчок карты; в конце «+N искр» — число ненадолго растёт, искры разлетаются и
// летят в счётчик в углу (wallet: { to } — баланс уже с наградой), лучи гаснут, карты чуть покачиваются, «Продолжить».
// Нажатие до конца — сразу итог, следующее — закрыть: награда начислена сервером до сцены, сцена её только показывает.
export function podiumChest({ iskry = 0, iskryIcon = '', sparkIcon = iskryIcon, loot = [], wallet = null }) {
  if (reduced) { sfx('reward'); return Promise.resolve(); }
  const el = document.createElement('div');
  const n = loot.length;
  el.className = `pc-wrap pc-n${Math.min(n, 4)}`;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', $t('Сундук подиума'));
  const tilt = n === 2 ? 12 : n === 3 ? 8 : 6; // две карты — ±6°, три — −8° 0 8°
  // время — от открытия крышки: вылет каждой карты, приземление, переворот (Legendary и Mythic — после паузы), итог
  const rar = loot.map((x) => (RARITY_COLOR[x.rarity] ? x.rarity : 'rare'));
  const PAUSE = { legendary: 380, mythic: 480 };
  const fly = loot.map((_, k) => 130 + k * 120), land = fly.map((t) => t + 560), turn = [];
  rar.forEach((r, k) => { turn[k] = Math.max(land[k], k ? turn[k - 1] + 170 : 0) + (PAUSE[r] || 0); });
  const FINAL = n ? turn[n - 1] + (rar[n - 1] === 'mythic' ? 660 : 520) : 600; // переворот доигрывает до итога
  const sec = (v) => `${(v / 1000).toFixed(2)}s`;
  const num = (v) => Math.round(v).toLocaleString(locale());
  const wTo = wallet && Number.isFinite(wallet.to) ? wallet.to : null;
  el.innerHTML = `
    <div class="ul-rays" aria-hidden="true"></div>
    <div class="pc-kicker">${$t('Сундук подиума')}</div>
    <div class="pc-sub"><span>${$t('Награда за победы на арене')}</span>${wTo !== null && iskry ? `<span class="pc-wallet">${sparkIcon}<b>${num(wTo - iskry)}</b></span>` : ''}</div>
    ${n ? `<div class="pc-loot">${loot.map((x, k) => `<div class="r-${rar[k]}" style="--k:${k};--r:${((k - (n - 1) / 2) * tilt).toFixed(1)}deg;--rc:${RARITY_COLOR[rar[k]]};--fd:${sec(fly[k])};--ld:${sec(land[k])};--vd:${sec(turn[k])}">
        <i class="pc-rg" aria-hidden="true"></i>${rar[k] === 'legendary' || rar[k] === 'mythic' ? '<i class="pc-lr" aria-hidden="true"></i>' : ''}
        <div class="pc-flip"><div class="pc-face">${x.html}</div><img class="pc-back" src="${backSrc(rar[k], x.verse || '', 240)}" alt="" width="240" height="360" decoding="async"></div>
        <i class="pc-pop" aria-hidden="true"></i><small>${x.text}</small></div>`).join('')}</div>` : ''}
    <div class="pc-stage">
      <i class="pc-glow" aria-hidden="true"></i><i class="pc-shadow" aria-hidden="true"></i><i class="pc-beam" aria-hidden="true"></i>
      <div class="pc-box"><img class="pc-closed" src="/visuals/podium-chest.webp" alt="" width="590" height="640"><img class="pc-open" src="/visuals/podium-chest-open.webp" alt="" width="590" height="640"><i class="pc-seam" aria-hidden="true"></i><i class="pc-lockfx" aria-hidden="true"></i></div>
      <i class="pc-burst" aria-hidden="true"></i><i class="pc-ring" aria-hidden="true"></i>
      <div class="pc-sparks" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    </div>
    ${iskry ? `<div class="pc-iskry"><span>${iskryIcon}+${iskry}</span></div>` : ''}
    <button class="btn primary pc-go" type="button">${$t('Продолжить')}</button>
    <div class="pc-flash" aria-hidden="true"></div>
    <canvas class="fx-layer"></canvas>`;
  el.style.setProperty('--fin', sec(FINAL));
  if (el.querySelector('.pc-wallet')) el.classList.add('has-wallet'); // счётчик встаёт на место подзаголовка в итоге
  document.body.append(el);
  const app = document.querySelector('#app');
  app.inert = true;
  const timers = [];
  let opened = false, openedAt = 0, doneAt = 0;
  const cv = el.querySelector('canvas');
  const center = (node) => { const b = node.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; };
  // раскрытие карты k: звук, отклик и частицы по редкости (сами вспышка и лучи — в CSS по --vd)
  const reveal = (k) => {
    const r = rar[k], it = el.querySelectorAll('.pc-loot > div')[k];
    sfx('flip');
    if (r === 'common' || r === 'rare') { haptic('light'); return; }
    sfx('reveal', r);
    haptic(r === 'epic' ? 'medium' : 'heavy');
    if (!it) return;
    const c = center(it);
    burst(cv, r === 'epic' ? { x: c.x, y: c.y, color: '#b45cff', count: lite ? 24 : 46, power: 0.8 }
      : r === 'legendary' ? { x: c.x, y: c.y, color: '#ffd27a', count: lite ? 30 : 60, power: 0.95, gold: true }
        : { x: c.x, y: c.y, color: '#ff7ac0', count: lite ? 36 : 80, power: 1.1, gold: true, petals: true });
  };
  // итог: «+N» растёт и бросает искры — сначала в стороны, потом в счётчик; лучи гаснут, «Продолжить»
  const finish = (fast) => {
    if (doneAt) return;
    doneAt = Date.now();
    el.classList.add('done');
    const pill = el.querySelector('.pc-iskry'), wal = el.querySelector('.pc-wallet');
    if (!iskry || !pill) return;
    sfx('coins');
    const roll = () => { const b = wal?.querySelector('b'); if (b) rollNumber(b, wTo, { from: wTo - iskry }); };
    if (fast || !wal) { roll(); return; }
    const p = center(pill), w = center(wal), N = lite ? 4 : 7;
    for (let k = 0; k < N; k++) {
      const s = document.createElement('i');
      s.className = 'pc-fly'; s.innerHTML = sparkIcon;
      s.style.left = `${p.x}px`; s.style.top = `${p.y}px`;
      el.append(s);
      const a = (k / N) * Math.PI * 2 + 0.4, rr = 46 + (k % 3) * 14;
      const anim = s.animate([
        { transform: 'translate(-50%, -50%) scale(.3)', opacity: 0 },
        { transform: `translate(calc(-50% + ${Math.round(Math.cos(a) * rr)}px), calc(-50% + ${Math.round(Math.sin(a) * rr)}px)) scale(1)`, opacity: 1, offset: 0.32 },
        { transform: `translate(calc(-50% + ${Math.round(w.x - p.x)}px), calc(-50% + ${Math.round(w.y - p.y)}px)) scale(.55)`, opacity: 1, offset: 0.94 },
        { transform: `translate(calc(-50% + ${Math.round(w.x - p.x)}px), calc(-50% + ${Math.round(w.y - p.y)}px)) scale(.3)`, opacity: 0 },
      ], { duration: 950, delay: 120 + k * 45, easing: 'cubic-bezier(.45, .05, .35, 1)', fill: 'backwards' });
      anim.finished.then(() => s.remove(), () => s.remove());
      timers.push(setTimeout(() => {
        sfx('coin', k);
        wal.classList.remove('hit'); void wal.offsetWidth; wal.classList.add('hit');
        if (k === N - 1) roll();
      }, 120 + k * 45 + 890));
    }
  };
  const open = () => {
    if (opened) return;
    opened = true; openedAt = Date.now();
    timers.forEach(clearTimeout); timers.length = 0;
    // пасть сундука — там, где он стоит сейчас (до открытия он поднят в середину экрана); от неё летят карты и искры
    const r = el.querySelector('.pc-stage').getBoundingClientRect();
    const mx = r.left + r.width / 2, my = r.top + r.height * 0.42;
    el.querySelectorAll('.pc-loot > div').forEach((it) => {
      const b = it.getBoundingClientRect();
      it.style.setProperty('--fx', `${Math.round(mx - (b.left + b.width / 2))}px`);
      it.style.setProperty('--fy', `${Math.round(my - (b.top + b.height / 2))}px`);
    });
    el.style.setProperty('--mx', `${Math.round(mx)}px`); el.style.setProperty('--my', `${Math.round(my)}px`);
    el.dataset.charge = '3';
    el.classList.remove('jolt');
    el.classList.add('open');
    haptic('heavy'); notifyHaptic('success');
    sfx('chestOpen');
    burst(cv, { x: mx, y: my, color: '#ec8fff', count: lite ? 50 : 110, power: 1.25, gold: true, petals: true });
    // карты: вылет (CSS --fd), шорох у приземления, раскрытие по одной (--vd), потом итог (--fin)
    loot.forEach((_, k) => timers.push(setTimeout(() => sfx('loot', k), fly[k] + 380)));
    rar.forEach((_, k) => timers.push(setTimeout(() => reveal(k), turn[k])));
    timers.push(setTimeout(() => finish(false), FINAL));
  };
  // напряжение: два толчка — замок вспыхивает золотом, щель под крышкой светится всё сильнее (CSS по data-charge и .jolt)
  [700, 900].forEach((t, k) => timers.push(setTimeout(() => {
    haptic(k ? 'heavy' : 'medium');
    sfx('chestJolt', k);
    el.dataset.charge = String(k + 1);
    el.style.setProperty('--j', String(1 + k * 0.5));
    el.classList.remove('jolt'); void el.offsetWidth; el.classList.add('jolt');
  }, t)));
  timers.push(setTimeout(() => sfx('chestLand'), 470)); // сундук встал (CSS pcRise)
  timers.push(setTimeout(open, 1050));
  // нажатие до итога — сразу итог (карты уже лицом, без полёта искр), после — закрыть
  const skip = () => {
    timers.forEach(clearTimeout); timers.length = 0;
    open();
    timers.forEach(clearTimeout); timers.length = 0;
    el.classList.add('skip');
    finish(true);
  };
  return new Promise((resolve) => {
    el.addEventListener('click', () => {
      if (!doneAt) { skip(); return; }
      if (Date.now() - doneAt < 350) return;
      timers.forEach(clearTimeout);
      el.querySelectorAll('.pc-fly').forEach((s) => s.getAnimations().forEach((a) => a.cancel())); // не удалять с бегущей анимацией
      el.classList.add('out');
      setTimeout(() => { app.inert = false; el.remove(); resolve(); }, 300);
    });
  });
}
