// Листание вкладок пальцем (08.12.2026, хозяин игры прислал запись Clash Royale: «сделай чтобы у нас в боте были такие же
// плавные свайпы между экранами»). Расчёты — public/swipe.js, жест и соседние страницы — app.js («листание вкладок»).
// Здесь: доезд повторяет запись (шаг за кадр 60 Гц ×0,8, встаёт за ~300–350 мс), куда листать после отпускания, порог
// направления без мёртвой зоны, упор на краю меню, когда листать нельзя; и что app.js собран так, как описано.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  SNAP_DECAY, SNAP_TAU, SNAP_MS, SNAP_EASE, snapAt, snapFrames, lockDir, SLOPE, rubber, dragOffset, velocity, pickTarget, canStart, stillOk, neighbours, txOf, EDGE,
  prebuildOrder, buildWait, BUILD_AFTER, BUILD_FAR, BUILD_GAP, liveCount,
} from '../public/swipe.js';

const read = (f) => fs.readFileSync(fileURLToPath(new URL(`../public/${f}`, import.meta.url)), 'utf8');

// 10.12.2026, хозяин игры после проверки на iPhone: «плавности нет и скорости отклика, как будто какая то задержка». Замер с
// его телефона: первый кадр свайпа — 0,25–0,35 с (спрятанная страница рисовалась в момент касания), страницы не успевали
// собраться за секунды после входа; трасса стенда: смена класса у страницы при отпускании — пересчёт стилей 360–546 элементов
// (в стилях есть правила по атрибуту class). Здесь — что это не вернётся.
test('спрятанная страница нарисована заранее: сколько их держать (liveCount)', () => {
  assert.equal(liveCount({ ios: true, n: 5 }), 5, 'iPhone — все: его движок рисует на главном потоке');
  assert.equal(liveCount({ ios: true, cv: false, n: 1 }), 1, 'старый iPhone — та одна, что собрана');
  assert.equal(liveCount({ mem: 8, n: 5 }), 2, 'быстрый Android — две ближние');
  assert.equal(liveCount({ mem: 8, n: 1 }), 1);
  assert.equal(liveCount({ mem: 4, n: 5 }), 0, 'Android слабее — как до 10.12: все спят');
  assert.equal(liveCount({ mem: 0, n: 5 }), 0);
  assert.equal(liveCount({ touch: false, ios: true, n: 5 }), 0, 'без касаний свайпов нет');
});

test('app.js: показ спрятанной страницы и переход не трогают её класс и не рисуют', () => {
  const app = read('app.js');
  const cut = (a, b) => app.slice(app.indexOf(a), app.indexOf(b, app.indexOf(a)));
  // показ — только сдвиг и непрозрачность в стиле элемента (класс pv-hide снимается лишь у спящей — там отрисовка и так нужна)
  const side = cut('function pvSide(k) {', 'function pvStart(dir) {');
  assert.match(side, /el\.style\.transform = `translateX\(\$\{\(PV\.off \+ k \* PV\.w\)\.toFixed\(1\)\}px\)`;\n  el\.style\.opacity = '1';/);
  assert.doesNotMatch(side, /classList\.(add|toggle|replace)|setAttribute|dataset\./);
  assert.match(side, /if \(el\.classList\.contains\('pv-hide'\)\) el\.classList\.remove\('pv-hide'\);/, 'класс снимается только у спящей');
  // переход: отметка «не главная» — атрибут data-pv; класс страницы не меняется (иначе — пересчёт стилей сотен её элементов)
  const commit = cut('function pvCommit(to, tap = false) {', 'function pvAfter() {');
  assert.match(commit, /\n  cur\.removeAttribute\('id'\);\n  pvIds\(cur, true\);\n  cur\.dataset\.pv = from;/);
  // в момент перехода стили страниц не меняются совсем (замер с iPhone хозяина игры, 155 переходов: смена слоя страницы —
  // её перерисовка, ~94 мс без кадров после отпускания): в самом pvCommit — ни стиля элемента, ни отметки «спрятана»
  assert.doesNotMatch(cut('function pvCommit(to, tap = false) {', '\n}\n').replace(/\/\/[^\n]*/g, ''), /\.style\b|data-pvh|z-?index/i);
  assert.match(commit, /el\.removeAttribute\('data-pv'\);\n  if \(\['pv-hide', 'pv-warm', 'pv-cold'\]\.some\(\(k\) => el\.classList\.contains\(k\)\)\) el\.classList\.remove\('pv-hide', 'pv-warm', 'pv-cold'\);/);
  assert.match(commit, /if \(cur\.classList\.contains\('enter'\)\) cur\.classList\.remove\('enter', 'dir-r', 'dir-l'\);/);
  assert.doesNotMatch(commit, /classList\.(add|toggle)\('pv|className/);
  assert.doesNotMatch(commit, /setProperty\('--(to|from)'/, 'переменные меню — после доезда (pvSnapEnd): они наследуются всем меню');
  assert.match(app, /if \(committed\) \{ const navEl = \$\('#app > \.nav'\); if \(navEl\) \{ navEl\.style\.setProperty\('--to', PV\.ti\); navEl\.style\.setProperty\('--from', PV\.ti\); \} \}[^\n]*\n  if \(PV\.ind\) \{ PV\.ind\.style\.transform = PV\.ind\.style\.willChange = ''; PV\.ind = null; \}/);
  // спрятать — пауза вечных анимаций и стоп роликов один раз (флаг), дальше — только убрать сдвиг и непрозрачность
  assert.match(app, /function pvHide\(el\) \{\n  if \(!el\.isConnected\) return;\n  if \(!el\._pvOff\) \{ el\._pvOff = true; pvFreeze\(el\); pvStow\(el, false\); fx\.pageOff\(el\); \}\n  if \(!el\.hasAttribute\('data-pvh'\)\) el\.setAttribute\('data-pvh', ''\);\n  el\.style\.transform = el\.style\.willChange = el\.style\.opacity = '';\n/);
  // отметка «спрятана в покое» (data-pvh, по ней стили) ставится, когда страница встала или собрана, и снимается у приехавшей
  // после доезда — не в момент перехода
  assert.match(app, /if \(k\) \{ pvHide\(el\); continue; \}\n    if \(el\.hasAttribute\('data-pvh'\)\) el\.removeAttribute\('data-pvh'\);/);
  assert.match(cut('function pvMake(t, deep = false) {', 'function pvWarm(p) {'), /el\.setAttribute\('data-pvh', ''\);/);
  // памяти мало — ушедшая страница засыпает сразу, а не ждёт очереди (страница под открытым окном не держит растр)
  assert.match(app, /if \(i < 0 \|\| i >= pvLive\(want\.length\)\) \{ pvStow\(el, true\); el\.classList\.add\('pv-hide'\); \}/);
  // курсор из поля спрятанной страницы снимается: иначе листание стояло бы на всех вкладках (canStart: typing)
  assert.match(app, /const a = document\.activeElement;\n  if \(a && a !== document\.body && el\.contains\(a\)\) a\.blur\?\.\(\);\n/);
  assert.match(app, /document\.addEventListener\('focusin', \(e\) => \{ if \(e\.target\?\.closest\?\.\('\.pages > \[data-pv\]'\)\) e\.target\.blur\?\.\(\); \}, true\);/);
  // стала главной — наблюдатели видимости спрашиваются заново (сами они молчат: место элементов не менялось)
  assert.match(cut('function pvAfter() {', 'function pvAbort() {'), /pvThaw\(c\);\n  fx\.pageOn\(c\);/);
  const fx = read('fx.js');
  assert.match(fx, /function offPage\(el\) \{ return !!el\.closest\?\.\('\[data-pv\]'\); \}/);
  assert.match(fx, /img\._loopIn = e\.isIntersecting && !offPage\(img\);/);
  assert.match(fx, /v\._inView = e\.isIntersecting && !offPage\(v\);/);
  assert.match(fx, /export function pageOff\(root\) \{[\s\S]*?v\._inView = false; v\.pause\(\);[\s\S]*?img\._loopIn = false;\n  loopSync\(\);/);
  assert.match(fx, /export function pageOn\(root\) \{[\s\S]*?vio\.unobserve\(v\); vio\.observe\(v\);[\s\S]*?loopIO\.unobserve\(img\); loopIO\.observe\(img\);/);
  // страницы — сразу после входа в игру, под уходящей заставкой
  assert.match(app, /  render\(\);\n  fx\.hideSplash\(\);\n  pvSoon\(150\);/);
  // у спящей вечные анимации сняты, у нарисованной — на паузе; сон — только там, где так решил pvLive
  assert.match(app, /function pvStow\(el, deep\) \{\n  if \(deep\) for \(const a of el\._pvAnims \|\| \[\]\) if \(a\.playState === 'paused'\) \{ a\._pvT = a\.currentTime; a\.cancel\(\); \}/);
  assert.match(app, /const live = pvLive\(want\.length\);/);
  assert.match(app, /const pvLive = \(n\) => \(PV_LIVE_ASK >= 0 \? Math\.min\(n, PV_LIVE_ASK\) : liveCount\(\{ cv: PV_CV, ios: PV_IOS, touch: PV_TOUCH, mem: navigator\.deviceMemory \|\| 0, n \}\)\);/);
});

// cubic-bezier(x1, y1, x2, y2) — как считает браузер
function bezier(x1, y1, x2, y2) {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const X = (t) => ((ax * t + bx) * t + cx) * t, Y = (t) => ((ay * t + by) * t + cy) * t;
  return (u) => { let lo = 0, hi = 1, t = u; for (let i = 0; i < 60; i++) { t = (lo + hi) / 2; if (X(t) < u) lo = t; else hi = t; } return Y(t); };
}

test('доезд — как на записи: шаг за кадр уменьшается в 0,8 раза, встаёт за 300–350 мс', () => {
  assert.ok(Math.abs(SNAP_TAU - 74.7) < 0.2, 'постоянная ~75 мс');
  const f = snapFrames(0, 393); // целая страница шириной с экран записи
  const steps = f.slice(1).map((x, i) => x - f[i]);
  for (let i = 1; i < 12; i++) assert.ok(Math.abs(steps[i] / steps[i - 1] - SNAP_DECAY) < 0.01, `кадр ${i}: ${steps[i] / steps[i - 1]}`);
  assert.ok(steps[0] > 70 && steps[0] < 130, `первый кадр ${steps[0].toFixed(1)} точек`);
  const settle = steps.findIndex((s) => s < 1) * (1000 / 60);
  assert.ok(settle >= 280 && settle <= 350, `шаг меньше точки через ${settle.toFixed(0)} мс`);
  assert.equal(f[f.length - 1], 393, 'доезжает ровно до места');
  assert.ok(SNAP_MS > 380 && SNAP_MS < 440);
});

test('кривая браузера (cubic-bezier) совпадает с экспонентой: ошибка меньше 0,5 %', () => {
  const m = /^cubic-bezier\(([\d.]+), ([\d.]+), ([\d.]+), ([\d.]+)\)$/.exec(SNAP_EASE);
  assert.ok(m, SNAP_EASE);
  const f = bezier(...m.slice(1).map(Number));
  let worst = 0;
  for (let i = 0; i <= 200; i++) worst = Math.max(worst, Math.abs(f(i / 200) - snapAt(i / 200)));
  assert.ok(worst < 0.005, `ошибка ${worst}`);
});

test('направление: положе ~38,7° — листание, круче — прокрутка; ни мёртвой зоны, ни «и то и другое»', () => {
  assert.equal(lockDir(5, 1), '');
  assert.equal(lockDir(12, 2), 'h');
  assert.equal(lockDir(-12, 8), 'h'); // ~34° — прежде мёртвая зона (ни прокрутки, ни листания)
  assert.equal(lockDir(12.5, 9.6), 'h'); // ~37,5°: Chrome здесь сам не прокручивает (замер на стенде: до 38°)
  assert.equal(lockDir(10, 8.4), '', 'на 40° вбок 10 точек, вверх-вниз ещё нет — ждём');
  assert.equal(lockDir(12, 10), 'v'); // ~40° — прокрутка страницы: Chrome прокручивает её сам, листание поверх шло бы вместе с ней
  assert.equal(lockDir(10, 10), 'v'); // 45°
  assert.equal(lockDir(2, -11), 'v');
  for (let deg = 1; deg < 89; deg++) { // на любом угле решение одно и наступает, как только палец ушёл на 10 точек
    const d = lockDir(20 * Math.cos(deg * Math.PI / 180), 20 * Math.sin(deg * Math.PI / 180));
    assert.equal(d, Math.tan(deg * Math.PI / 180) < SLOPE ? 'h' : 'v', `${deg}°`);
  }
  assert.equal(lockDir(5, 1, 4), 'h', 'посреди доезда — подхват с 4 точек');
  assert.equal(lockDir(1, 5, 4), '', 'а вверх-вниз — всё так же с 10');
});

test('за пальцем один в один; где соседней нет — упор, не дальше 56 точек', () => {
  const w = 390;
  assert.equal(dragOffset(-120, { canPrev: true, canNext: true, width: w }), -120);
  assert.equal(dragOffset(500, { canPrev: true, canNext: true, width: w }), 390);
  const r = dragOffset(200, { canPrev: false, canNext: true, width: w });
  assert.ok(r > 0 && r < 56 && r < rubber(400), `упор ${r}`);
  assert.ok(dragOffset(-60, { canPrev: true, canNext: false, width: w }) > -56);
  assert.ok(Math.abs(rubber(10)) < 10, 'упор с первых точек мягче пальца');
});

test('скорость пальца — по последним 100 мс', () => {
  const pts = [{ t: 0, x: 300 }, { t: 200, x: 290 }, { t: 250, x: 250 }, { t: 300, x: 200 }];
  assert.equal(velocity(pts, 300), (200 - 290) / 100);
  assert.equal(velocity([{ t: 0, x: 0 }], 10), 0);
});

test('куда листать: дальше 22 % ширины или рывком; рывок назад отменяет; края меню', () => {
  const w = 390;
  assert.equal(pickTarget({ off: -90, v: 0, width: w }), 1, 'дальше 22 % влево — следующая');
  assert.equal(pickTarget({ off: 90, v: 0, width: w }), -1, 'вправо — прошлая');
  assert.equal(pickTarget({ off: -60, v: 0, width: w }), 0, 'ближе — на место');
  assert.equal(pickTarget({ off: -30, v: -0.8, width: w }), 1, 'короткий рывок листает');
  assert.equal(pickTarget({ off: -15, v: -2, width: w }), 0, 'дрожь пальца — нет');
  assert.equal(pickTarget({ off: -200, v: 0.9, moved: -150, width: w }), 0, 'рванул обратно — остаёмся');
  assert.equal(pickTarget({ off: 110, v: -1.2, moved: -110, width: w }), 1, 'рывок посреди доезда прошлой страницы — листает дальше');
  assert.equal(pickTarget({ off: 110, v: 0, moved: -110, width: w }), -1, 'без рывка — по расстоянию, как обычно');
  // подхватил посреди доезда и отпустил без рывка — к ближайшей странице: не дальше половины — та, к которой ехала
  assert.equal(pickTarget({ off: 260, v: 0, moved: 0, width: w, caught: true }), -1, 'подхват на двух третях пути — к прошлой');
  assert.equal(pickTarget({ off: 150, v: 0, moved: -20, width: w, caught: true }), 0, 'подхват на трети пути — доехать, куда ехала');
  assert.equal(pickTarget({ off: 260, v: -1.6, moved: -110, width: w, caught: true }), 1, 'подхват и рывок дальше — следующая');
  assert.equal(pickTarget({ off: -60, v: -1, moved: -60, width: w, canNext: false }), 0, 'рывок у последней вкладки');
  assert.equal(pickTarget({ off: -200, v: 0, width: w, canNext: false }), 0, 'последняя вкладка');
  assert.equal(pickTarget({ off: 200, v: 0, width: w, canPrev: false }), 0, 'первая вкладка');
  assert.equal(pickTarget({ off: 0, v: -3, width: w }), 0);
});

test('когда листать нельзя — прежние запреты на месте, и ещё открытая клавиатура', () => {
  const ok = { touches: 1, inContent: true, x: 200, width: 390 };
  assert.equal(canStart(ok), true);
  for (const k of ['battle', 'openingPack', 'tutorial', 'sheet', 'gate', 'scene', 'drag', 'blocked', 'reduced', 'typing']) assert.equal(canStart({ ...ok, [k]: true }), false, k);
  assert.equal(canStart({ ...ok, touches: 2 }), false, 'два пальца');
  assert.equal(canStart({ ...ok, inContent: false }), false, 'не на странице (шапка, меню)');
  assert.equal(canStart({ ...ok, x: EDGE - 1 }), false, 'у левого края — системный «назад»');
  assert.equal(canStart({ ...ok, x: 390 - EDGE + 1 }), false, 'у правого края');
  assert.equal(stillOk({}), true);
  for (const k of ['battle', 'openingPack', 'tutorial', 'sheet', 'gate', 'scene']) assert.equal(stillOk({ [k]: true }), false, k);
});

test('соседи по меню и сдвиг из вычисленного стиля', () => {
  const order = ['arena', 'gacha', 'collection', 'guild', 'shop', 'profile'];
  assert.deepEqual(neighbours(order, 'arena'), { prev: null, next: 'gacha', i: 0 });
  assert.deepEqual(neighbours(order, 'collection'), { prev: 'gacha', next: 'guild', i: 2 });
  assert.deepEqual(neighbours(order, 'profile'), { prev: 'shop', next: null, i: 5 });
  assert.equal(txOf('matrix(1, 0, 0, 1, -123.5, 0)'), -123.5);
  assert.equal(txOf('matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 42, 0, 0, 1)'), 42);
  assert.equal(txOf('translateX(-7.5px)'), -7.5);
  assert.equal(txOf('none'), 0);
});

test('app.js: соседние страницы без последствий, переход без сборки экрана, только transform', () => {
  const app = read('app.js'), css = read('style.css');
  // соседняя страница собирается с S.pv: загрузки, «прочитано» и карусели ждут, пока её откроют
  assert.match(app, /function pvHtml\(t\) \{\n  const was = S\.tab;\n  S\.tab = t; S\.pv = true;\n  try \{ return page\(\); \} finally \{ S\.tab = was; S\.pv = false; \}/);
  for (const g of ["if (!S.shop) { if (!S.pv) loadShop(); return skel('cards'); }", "if (tab === 'verse' && !S.pv) setTimeout(bannerRot, 0);",
    "if (!S.pv) localStorage.setItem('uwuNbDay'", '!S.pv && S.gbSwap', 'road.badge(!S.pv &&']) assert.ok(app.includes(g), g);
  // место в лидерах и ссылку для друзей соседняя страница запрашивает заранее: их ответ перерисовывает только открытую вкладку, тихо
  assert.match(read('phase2.js'), /\.finally\(\(\) => \{ S\.rankLoading = false; if \(S\.tab === 'arena' && !S\.battle\) render\(false, true\); \}\)/);
  assert.match(app, /\.finally\(\(\) => \{ S\.rankLoading = false; if \(S\.tab === 'profile' && [^\n]*render\(false, true\); \}\);/);
  assert.match(app, /const el = S\.tab === 'profile' \? \$\('#content \.inv2'\) : null;/);
  assert.match(read('phase2.js'), /if \(!S\.forge\) \{ if \(!S\.pv\) loadForge\(\);/);
  assert.match(read('guild.js'), /if \(!S\.guild\) \{ if \(!S\.pv\) load\(\); return skel\('rows'\); \}\n    if \(S\.gStale && !S\.pv\) \{/);
  // переход: без render, «нарезки кадра» и входа страницы; звук, отклик, порыв фона и события обучения — как у нажатия
  const commit = app.slice(app.indexOf('function pvCommit(to, tap = false)'), app.indexOf('function pvAfter()'));
  assert.doesNotMatch(commit, /\brender\(|tabCut|enterPage|alignEntry|pullTenIn|closeSheet/);
  assert.match(commit, /ENTER = null;/);
  assert.match(commit, /haptic\('soft'\); snd\.sfx\('tab'\);/);
  assert.match(commit, /tut\.emit\('tab:' \+ t\); if \(!tap\) tut\.emit\('swipe'\);/);
  assert.match(commit, /fx\.gust\(to, 0\.35\);/);
  // верх и меню — на месте (точки на вкладках, кошелёк), подпись экрана — такая, какую соберёт render
  assert.match(commit, /classList\.toggle\('dot', !!dots\[k\]\)/);
  assert.match(commit, /appKey = same \? appHtml\(who, wallet, '', PV\.html, nav\)\.replace\(DRIFT_T, ''\) : '';/);
  // пока палец ведёт и пока страницы доезжают — экран не собирается заново, перерисовка ждёт конца доезда
  assert.match(app, /function render\(softEnter = false, quiet = false\) \{\n(?:  \/\/[^\n]*\n)*  if \(PV\.drag \|\| PV\.snap \|\| PV\.moving\.length\) \{ PV\.queued = /);
  // нажатие на меню, окно, бой и любое нажатие с data-a — страницы сразу на место, а не ждут доезда
  assert.match(app, /  tab: \(d, el\) => \{\n    const menu = [^\n]*\n(?:    (?:\/\/[^\n]*|if \(menu && prev === d\.t && PV\.snap\) return;)\n)*    if \(menu && prev !== d\.t && PV\.snap && pvGo\(d\.t, false\)\) return;\n    pvFinish\(\);/);
  assert.match(app, /function openSheet\(html, verse = ''\) \{\n  pvFinish\(\);/);
  assert.match(app, /async function openBattle\(data, intro = false\) \{\n  pvFinish\(\);/);
  assert.match(app, /if \(!el \|\| el\.closest\('\[data-pv\]'\)\) return;[^\n]*\n(?:  \/\/[^\n]*\n)*  if \(!\(el\.dataset\.a === 'tab' && el\.matches\('\.nav button\[data-t\]'\)\)\) pvFinish\(\);/);
  // движется только transform; доезд — одна анимация на страницу, от текущего места
  const block = app.slice(app.indexOf('// ---------- листание вкладок ----------'), app.indexOf("document.addEventListener('touchcancel', swEnd"));
  // (и непрозрачность спрятанной страницы, которую показывают: 1 или пусто — то и другое ведёт видеочип, 10.12.2026)
  assert.doesNotMatch(block, /style\.(left|width|filter|clipPath)\b|setProperty\('--p/);
  for (const m of block.matchAll(/style\.opacity = ([^;]+);/g)) assert.ok(m[1] === "'1'" || m[1] === "''", `непрозрачность страницы — только 1 или пусто: ${m[0]}`);
  assert.match(block, /el\.animate\(\[\{ transform: `translateX\(\$\{a\}\)` \}, \{ transform: `translateX\(\$\{b\}\)` \}\], \{ duration: SNAP_MS, easing: SNAP_EASE \}\)/);
  assert.match(block, /if \(s\) for \(const a of s\.anims\) a\.cancel\(\);/);
  // касание: пассивно, и на самом элементе под пальцем (его могут убрать посреди жеста), одно событие — один раз
  assert.match(block, /e\.target\.addEventListener\('touchmove', swMove, \{ passive: true \}\);/);
  assert.match(block, /if \(!SW\.on \|\| e === SW\.ev\) return;/);
  assert.doesNotMatch(block, /passive: false/);
  // скорость рывка — по времени касаний, а не обработки; второй палец посреди листания — страница на место
  assert.match(block, /velocity\(SW\.pts, evT\(e\)\)/);
  assert.match(block, /if \(PV\.drag\) pvAbort\(\);/);
  // пока листают — карта не наклоняется, украшения коллекции стоят, карусель баннера ждёт
  assert.match(block, /fx\.setSwiping\(true\)/);
  assert.match(block, /fx\.setSwiping\(false\)/);
  assert.match(block, /if \(S\.tab === 'collection'\) \{ clearTimeout\(liveT\); liveT = 0; liveOff\(\); \}/);
  // вечные анимации ведомой страницы — на паузе с начала жеста, оживают, когда страница встала
  assert.match(block, /function pvStart\(dir\) \{[\s\S]*?pvFreeze\(cur\);/);
  assert.match(block, /if \(committed\) pvAfter\(\); else \{ const c = \$\('#content'\); if \(c\) pvThaw\(c\);/);
  assert.match(app, /if \(fx\.isIdle\(\) \|\| fx\.underSheet\(box\) \|\| PV\.drag \|\| PV\.snap\) return;/);
  assert.match(read('fx.js'), /const move = \(e\) => \{\n    if \(swiping\) return;/);
  // вечные анимации спрятанной страницы оживают только через animResume (fx.resumeAnims)
  assert.match(block, /fx\.resumeAnims\(list\)/);
  assert.match(read('fx.js'), /export function resumeAnims\(list\) \{ list\.forEach\(animResume\); \}/);
  // «меньше движения» — как раньше: смена вкладки нажатием
  assert.match(block, /if \(\(far \|\| flick\) && Math\.abs\(dx\) > Math\.abs\(dy\) \* 1\.2 && next && stillOk\(pvBusy\(\)\)\) \{ H\.tab\(\{ t: next \}\); tut\.emit\('swipe'\); \}/);
  // стопка страниц: спрятанная нарисована заранее и лежит на своём месте невидимой (10.12.2026: показ — сдвиг готового слоя);
  // слой во время перехода не меняется (движок iPhone на смену слоя перерисовывает страницу целиком): у главной 1, у спрятанной
  // в покое 0 — меняется только вместе с data-pvh, когда страницы стоят (13.12.2026: ролик спрятанной страницы выше главной
  // забирал на iPhone жест прокрутки — pointer-events его не выключает); меню — выше главной; нажатия
  // сквозь спрятанную — pointer-events (и у вложенного: там есть свои pointer-events: auto); спящая (памяти мало) не рисуется
  // и стоит за краем, пока собирается — без отрисовки
  assert.match(css, /\.pages > \.content \{ position: absolute; top: 0; left: 0; width: 100%; height: 100%; z-index: 1; \}/);
  assert.match(css, /\.pages > \[data-pvh\] \{ opacity: 0; will-change: opacity; z-index: 0; \}/);
  assert.match(css, /#app > \.nav \{ z-index: 2; \}/, 'меню — над главной страницей (слой 1)');
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /\[data-pv\][^{,]*\{[^}]*z-index/, 'слой по data-pv (меняется в момент смены вкладки) не задаётся');
  assert.match(css, /\.pages > \[data-pvh\], \.pages > \[data-pvh\] \* \{ pointer-events: none !important; \}/);
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /\.pages > [^{]*\{[^}]*z-index: -/, 'слой страницы не меняется: отрицательного z-index у страниц нет');
  assert.match(css, /\.pages > \.pv-cold \{ visibility: hidden; \}/);
  assert.match(css, /\.pages > \.pv-hide \{ visibility: hidden; content-visibility: hidden; transform: translateX\(-300%\); \}/);
  assert.ok(css.indexOf('.pages > [data-pvh] {') < css.indexOf('.pages > .pv-hide {'), 'правило спящей — после общего: вес у них один');
  assert.match(read('fx.css'), /#app \{ position: relative; z-index: 1; \}/, '#app — свой контекст наложения: страницы (слои 0 и 1) остаются над живым фоном');
  // обучение подсвечивает только то, что на экране, и во время обучения спрятанных страниц нет
  assert.match(read('tutorial.js'), /const onScreen = \(sel\) => \{ for \(const el of document\.querySelectorAll\(sel\)\) if \(!el\.closest\('\[data-pv\]'\)\) return el; return null; \};/);
  assert.match(block, /if \(b\.tutorial && PV\.pages\.size\) pvDrop\(\);/);
  assert.match(read('index.html'), /<link rel="modulepreload" href="\/swipe\.js">/);
});

test('отставшие тексты страницы — на месте: сравниваются две чистые разметки, на странице — тот же узел с прежним текстом', () => {
  const app = read('app.js');
  const fn = app.slice(app.indexOf('function pvPatch(root, was, now)'), app.indexOf('function pvMake(t, deep = false)'));
  assert.ok(fn.length > 400, 'нет pvPatch');
  // разные атрибуты (кроме фазы дрейфа --t), теги или число детей — не на месте, а сборкой
  assert.match(fn, /v\.replace\(DRIFT_T, ''\) !== at\.value\.replace\(DRIFT_T, ''\)/);
  assert.match(fn, /if \(an\.length !== bn\.length \|\| ln\.length < an\.length\) return false;/);
  assert.match(fn, /if \(z\.data !== x\.data\) return false; edits\.push\(\[z, y\.data\]\);/);
  // правки — только когда сошлось всё
  assert.ok(fn.indexOf('if (!walk(a.content, b.content, root)) return false;') < fn.indexOf('for (const [n, t] of edits) n.data = t;'));
  // спрятанная соседняя страница тоже обновляется на месте, если отстали тексты
  assert.match(app, /if \(had && had\.el\.isConnected && pvPatch\(had\.el, had\.html, html\)\) \{ had\.html = html; had\.fresh = true; return had; \}/);
});

// Всё, что в стилях листается само (overflow auto/scroll) и бывает на страницах вкладок, — на спрятанной странице не листается
// (11.12.2026, хозяин игры с основного: «во вкладках арена и гильдия я не могу пальцем листать страницу вверх вниз
// свободно»): на iPhone у такого элемента своя прокрутка движка, и она ловит жест даже у прозрачной страницы без нажатий,
// а с 10.12 спрятанные страницы лежат в стопке выше главной (один слой у всех — z-index: 0)
const NO_SCROLL = ['.ux-g-msgs', '.ux-g-qcs', '.ux-g-rqg', '.ux-g-say .field', '.tabs', '.shop-nav', '.vr-row', '.vb-grid', '.pv-vr', '.fu-row', '.fgs-row', '.fs-row', '.tm-slots', '.qt-slots', '.pick-quick', '.ab-bar', '.lb-kinds', '.tr-rar', '.adm-err pre', '.sk-row'];
test('спрятанная страница ничего не прокручивает: ни сама, ни её ленты и ряды (жест на iPhone — главной)', () => {
  const css = read('style.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(css, /\.pages > \[data-pvh\] \{ overflow: hidden !important; \}/);
  const list = NO_SCROLL.map((c) => `.pages > [data-pvh] ${c}`).join(', ');
  const rule = [...css.matchAll(/^([^{}\n/][^{}]*)\{([^}]*)\}/gm)].find((m) => m[1].trim().replace(/\s+/g, ' ') === list);
  assert.ok(rule && /overflow: hidden !important/.test(rule[2]), 'правило для лент и рядов спрятанной страницы');
  // всё, что листается само на страницах вкладок, — в списке (окна, бой, путь наград и чат мира — не на страницах)
  const NOT_PAGE = ['.content', '.battle', '.sheet', '.rd', '.rd-', '.se-wrap', '.ux-wc-', '.ux-g-dp-field'];
  // все файлы стилей (11.12.2026: сначала смотрели три — ряды «Лидеров» и редкостей обмена из theme.css пропустили)
  for (const f of fs.readdirSync(fileURLToPath(new URL('../public/', import.meta.url))).filter((x) => x.endsWith('.css'))) {
    const all = read(f).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of all.matchAll(/^([^{}\n/@][^{}]*)\{([^}]*)\}/gm)) {
      if (!/overflow(-x|-y)?:\s*(auto|scroll|hidden auto|auto hidden)/.test(m[2])) continue;
      for (const sel of m[1].split(',').map((x) => x.trim())) {
        if (!sel || sel.includes('[data-pvh]') || NOT_PAGE.some((k) => sel.startsWith(k))) continue;
        const last = sel.split(/\s+/).slice(-2).join(' ');
        assert.ok(NO_SCROLL.some((c) => sel.endsWith(c) || last.endsWith(c) || sel.includes(c)), `${f}: «${sel}» листается само — добавь его в NO_SCROLL и в правило спрятанной страницы (style.css)`);
      }
    }
  }
});

test('правила страницы — для всех страниц стопки (#app .pages > .content), а не для одной #content', () => {
  // соседняя страница должна выглядеть так же, как будет выглядеть на месте #content, а переход (она становится #content) не
  // должен перестраивать стили: правил, которые смотрят на #content или на состояние страницы (.pv-page), в стилях нет — только
  // вход страницы (#content.enter …), он бывает лишь у собранной render
  let pages = 0;
  const PVH_RULES = ['.pages > [data-pvh]', '.pages > [data-pvh], .pages > [data-pvh] *', '.pages > [data-pvh] .ux-gm-art.gif'];
  // и прокрутка: спрятанная страница и всё, что на ней листается само, ничего не прокручивают (11.12.2026 — iPhone отдавал жест
  // вверх-вниз прозрачной странице, лежащей в стопке выше главной)
  PVH_RULES.push(NO_SCROLL.map((c) => `.pages > [data-pvh] ${c}`).join(', '));
  for (const f of fs.readdirSync(fileURLToPath(new URL('../public/', import.meta.url))).filter((x) => x.endsWith('.css'))) {
    const css = read(f).replace(/\/\*[\s\S]*?\*\//g, '');
    const sels = [...css.matchAll(/^([^{}\n/][^{}]*)\{/gm)].map((m) => m[1]);
    for (const sel of sels) {
      // «#content» в стилях нет совсем (10.12.2026): id страницы меняет переход вкладки, а движок iPhone на смену id, который
      // стоит в любом правиле перед вложенным элементом («#content.enter .tabs …»), пересчитывает стили всего, что внутри
      // элемента, — у двух страниц сразу, в момент отпускания пальца или нажатия (hq/tools/perf/swipe-v3/wk-id.mjs)
      assert.ok(!/#content\b(?![\w-])/.test(sel), `${f}: ${sel.trim()} — пиши #app .pages > .content`);
      // состояние страницы: data-pv («не главная») в стилях нет совсем — его меняет сам переход; data-pvh («спрятана в покое»,
      // меняется, только когда страницы стоят) — у самой страницы и в двух правилах для вложенного: нажатия сквозь спрятанную
      // и гифка шапки гильдии
      assert.ok(!/\[data-pv(?!h)[^\]]*\]/.test(sel), `${f}: ${sel.trim()} — data-pv в стилях быть не должно: его меняет переход`);
      if (sel.includes('[data-pvh')) assert.ok(PVH_RULES.includes(sel.trim().replace(/\s+/g, ' ')), `${f}: ${sel.trim()} — новое правило по состоянию спрятанной страницы`);
      assert.ok(!/\.pv-page\b/.test(sel), `${f}: ${sel.trim()} — класса pv-page больше нет: отметка — атрибут data-pv`);
    }
    pages += sels.filter((sel) => sel.includes('#app .pages > .content')).length;
  }
  assert.ok(pages >= 8, `правил страницы ${pages}`);
});

// 08.12.2026, хозяин игры после первой версии: «а можно плавнее сделать?» — свайп вскоре после прошлого собирал следующую
// страницу под пальцем (80–100 мс стояния на стенде при ×1), нажатие на вкладку выбрасывало все собранные заранее
test('заранее собраны все вкладки, ближние первыми; без content-visibility — одна соседняя и не коллекция', () => {
  const order = ['arena', 'gacha', 'collection', 'guild', 'shop', 'profile'];
  assert.deepEqual(prebuildOrder(order, 'gacha', 1, true), ['collection', 'arena', 'guild', 'shop', 'profile']);
  assert.deepEqual(prebuildOrder(order, 'gacha', -1, true), ['arena', 'collection', 'guild', 'shop', 'profile']);
  assert.deepEqual(prebuildOrder(order, 'guild', 1, true), ['shop', 'collection', 'profile', 'gacha', 'arena']);
  assert.deepEqual(prebuildOrder(order, 'arena', -1, true), ['gacha', 'collection', 'guild', 'shop', 'profile']);
  assert.deepEqual(prebuildOrder(order, 'gacha', 1, false), ['arena']); // следующая — коллекция: без content-visibility её нет
  assert.deepEqual(prebuildOrder(order, 'gacha', -1, false), ['arena']);
  assert.deepEqual(prebuildOrder(order, 'guild', 1, false), ['shop']);
  assert.deepEqual(prebuildOrder(order, 'profile', 1, false), ['shop']);
});

test('сборка заранее не мешает пальцу: пока палец на экране и сразу после — ждёт, сверка собранного — после 1,5 с без касаний', () => {
  assert.ok(BUILD_AFTER <= 250 && BUILD_GAP <= 100, 'недостающая страница собирается сразу: первый свайп бывает через секунду после входа');
  assert.equal(buildWait({ since: 10, down: true }), 400);
  assert.equal(buildWait({ since: 6000, down: true }), 0, 'потерянное касание не держит сборку');
  assert.equal(buildWait({ since: 100 }), BUILD_AFTER - 100 + 30);
  assert.equal(buildWait({ since: BUILD_AFTER }), 0);
  assert.equal(buildWait({ since: 400, far: true }), BUILD_FAR - 400 + 30);
  assert.equal(buildWait({ since: BUILD_FAR, far: true }), 0);
});

test('app.js: сборка экрана не выбрасывает страницы, собранные заранее (pvKeep)', () => {
  const app = read('app.js'), fx = read('fx.js');
  assert.match(app, /if \(!pvKeep\(app, html, entering \? prevTab : null, oldHtml, !entering && !softEnter && !cont\)\) app\.innerHTML = html;/);
  const at = app.indexOf('function pvKeep('), keep = app.slice(at, app.indexOf('\n}\n', at));
  assert.ok(at > 0 && !/tpl\.content\.querySelector\(':scope/.test(keep), ':scope у заготовки (DocumentFragment) ничего не находит');
  assert.match(keep, /for \(const n of \[\.\.\.app\.childNodes\]\) if \(n !== pages\) n\.remove\(\);/);
  assert.match(keep, /pvHide\(cur\);\n    PV\.pages\.set\(prevTab, \{ el: cur, html: oldHtml, warm: true, fresh: false, t: prevTab \}\);/);
  assert.match(keep, /if \(prevTab === 'gacha'\) clearInterval\(S\.bhTimer\);/);
  assert.match(fx, /if \(el\.closest\('\[data-pv\]'\)\) return;/, 'числа спрятанных страниц не докручиваются');
  assert.match(app, /const want = prebuildOrder\(order, S\.tab, PV\.side, PV_CV\);/);
  // чего нет — собирается сразу, как палец ушёл; сверка собранного с данными — не срочно (far)
  assert.match(app, /const wait = buildWait\(\{ since, down: PV\.down \}\); \/\/ палец на экране или только что отпустил — позже\n    if \(wait\) \{ next\(wait\); return; \}\n    pvData\(t\);\n    const np = pvMake\(t, deep\);/);
  assert.match(app, /const wait = buildWait\(\{ since, down: PV\.down, far: true \}\);/);
  assert.match(app, /const pvTouch = \(e\) => \{\n  PV\.down = e\.touches\.length > 0; PV\.touchAt = performance\.now\(\);/);
});

// 13.12.2026, хозяин игры с основного: «друзья профиль лидеры не прокручиваются вверх только вниз». Замер с его iPhone:
// три рывка вниз по «Профилю» подряд, без касаний между ними, и каждый начинался с прокрутки 0, а соседняя «Гильдия» в это
// время пересобиралась — её вынимали из стопки и клали новую в конец. Теперь стопка в покое не меняет состава: отставшая
// спрятанная страница собирается заново в своём же элементе, а сборка экрана на той же вкладке без входа страницы оставляет
// прежний #content (меняется только содержимое) — прокрутка и инерция пальца не теряются
test('app.js: стопка страниц в покое не меняет состава, главная страница при сборке экрана — та же (прокрутка на iPhone)', () => {
  const app = read('app.js');
  const at = app.indexOf('function pvMake('), make = app.slice(at, app.indexOf('\n}\n', at));
  const inPlace = make.indexOf("if (had && had.el.isConnected && had.el.id !== 'content' && !PV.moving.some((m) => m.el === had.el)) {");
  assert.ok(at > 0 && inPlace > 0, 'отставшая спрятанная страница — в своём элементе');
  assert.ok(inPlace < make.indexOf('if (had) had.el.remove();'), 'новый элемент — только если прежнего нет на странице');
  const block = make.slice(inPlace, make.indexOf('return p;', inPlace));
  assert.ok(!/\.remove\(\)|append\(|prepend\(|before\(|after\(/.test(block), 'на месте: ни вынуть, ни вставить');
  assert.match(block, /el\._pvAnims = null;/);
  assert.match(block, /el\.innerHTML = html;\n    pvIds\(el, true\);\n    pvRot\(el\);/);
  assert.match(block, /warm: false/, 'прокрутку, ролики и паузу анимаций ставит pvWarm, как у новой');
  const k = app.indexOf('function pvKeep('), keep = app.slice(k, app.indexOf('\n}\n', k));
  assert.match(keep, /function pvKeep\(app, html, prevTab, oldHtml, same = false\) \{/);
  assert.match(keep, /\} else if \(same && !prevTab\) \{\n    cur\.className = nc\.className;[^\n]*\n    cur\.replaceChildren\(\.\.\.nc\.childNodes\);\n  \} else cur\.replaceWith\(nc\);/);
  assert.match(app, /if \(c && c !== prev && S\.scroll\[S\.tab\]\) c\.scrollTop = S\.scroll\[S\.tab\];/, 'та же страница — прокрутку не трогать');
});

// 09.12.2026, перекрёстная проверка «плавнее»: страницы, которые render теперь бережёт, нельзя беречь всегда
test('app.js: страницы, собранные заранее, не переживают того, что их портит', () => {
  const app = read('app.js'), fx = read('fx.js');
  const at = app.indexOf('function pvKeep('), keep = app.slice(at, app.indexOf('\n}\n', at));
  // украшения карт коллекции снимаются до pvHide — иначе pvStow запомнит их, а после листания назад они оживут «ничьими»
  const live = keep.indexOf("if (prevTab === 'collection') { clearTimeout(liveT); liveT = 0; liveOff(); }"), hide = keep.indexOf('pvHide(cur);');
  assert.ok(live > 0 && live < hide, 'liveOff — до pvHide');
  // оживляется только то, что стили всё ещё назначают и у чего нет двойника
  const un = app.slice(app.indexOf('function pvUnstow('), app.indexOf('function pvThaw('));
  assert.match(un, /getComputedStyle\(t, ps\)\.animationName/);
  assert.match(un, /if \(twin \|\| !names\.includes\(a\.animationName\)\) \{ a\._pvT = null; continue; \}/);
  // #app был display: none (бой, сцена) — анимации спрятанных страниц начались бы заново: страницы собираются заново
  assert.match(app, /  syncBack\(\);\n  pvDrop\(\);[^\n]*\n  render\(\);\n\}/);
  assert.match(app, /fx\.onUncover\(\(\) => \{ pvDrop\(\); pvSoon\(\);/);
  // общий вид сменился (арты 1 ↔ 2, «лёгкие эффекты») — собранные по-старому показывать нельзя
  assert.match(app, /const look = `\$\{S\.artSig\}\|\$\{fx\.lite \? 1 : 0\}`;\n  if \(look !== PV\.look\) \{ PV\.look = look; pvDrop\(\); \}/);
  // без content-visibility лишние спрятанные страницы уходят сразу
  assert.match(keep, /if \(!PV_CV\) \{[^\n]*\n    const want = prebuildOrder\(pvOrder\(\), S\.tab, PV\.side, false\);/);
  // палец подхватил страницы посреди доезда и не повёл: render ждёт, нажатие на меню ставит их на место, потерянное касание — доезд
  assert.match(app, /function pvFinish\(\) \{\n  if \(!PV\.drag && !PV\.snap && !PV\.moving\.length\) return;/);
  assert.match(app, /if \(!PV\.down && !SW\.on && PV\.moving\.length && !PV\.drag && !PV\.snap\) \{ PV\.drag = true; pvAbort\(\); \}/);
  // датчик наклона карты стоит, пока её страница спрятана; ссылка для друзей — один запрос за раз
  assert.match(fx, /const gyroLive = \(c\) => !!c\?\.isConnected && !c\.closest\('\[data-pv\]'\);/);
  assert.match(fx, /if \(GYRO\.on \|\| BG\.idle \|\| !gyroLive\(GYRO\.card\)\) return;/);
  assert.match(app, /pvThaw\(c\);\n  fx\.pageOn\(c\);[^\n]*\n  fx\.gyroWake\(\);/);
  assert.match(app, /if \(S\.refBusy \|\| \(silent && Date\.now\(\) - \(PV\.ask\.ref \|\| 0\) < 60000\)\) return;/);
});

test('app.js: после листания отложенная перерисовка тихая — приехавшая страница не собирается заново', () => {
  const app = read('app.js');
  assert.match(app, /if \(committed\) render\(false, true\); else render\(q\.soft, q\.quiet\);/);
  assert.match(app, /PV\.queued = \{ soft: !committed && !!q\?\.soft, quiet: committed \|\| \(q \? q\.quiet : true\) \};/);
});

// 10.12.2026, хозяин игры: «свайпы стали плавные, а вот нажатия на крутки, арена и т. д. с какой-то задержкой» — нажатие на
// вкладку собирало экран заново (сборка, раскладка, отрисовка), хотя страница этой вкладки уже лежала собранной и нарисованной
test('app.js: нажатие на вкладку — к готовой странице, как листание, без сборки экрана (pvGo)', () => {
  const app = read('app.js');
  const at = app.indexOf('function pvGo(t, check) {'), go = app.slice(at, app.indexOf('\n}\n', at));
  assert.ok(at > 0);
  // когда нельзя — false, и H.tab собирает экран, как раньше: «меньше движения», бой, пак, окно, сцена, обучение, палец ведёт
  // страницы, страницы вкладки нет или она не готова
  assert.match(go, /if \(!pvOn\(\) \|\| !stillOk\(pvBusy\(\)\) \|\| PV\.drag\) return false;/);
  assert.match(go, /const mid = !!PV\.snap;[^\n]*\n  if \(!mid && PV\.moving\.length\) return false;/);
  assert.match(go, /if \(from < 0 \|\| to < 0 \|\| from === to \|\| !cur \|\| !p \|\| !p\.warm \|\| !p\.el\.isConnected\) return false;/);
  // не кнопка меню — разметка сверяется (другая и не правится на месте — сборка экрана)
  assert.match(go, /if \(check\) \{\n    const html = pvHtml\(t\);\n    if \(html !== p\.html && !pvPatch\(p\.el, p\.html, html\)\) return false;\n    p\.html = html;\n  \}/);
  // сам переход — те же шаги, что у листания: показать соседней, сменить роли, доезд; экран не собирается
  assert.match(go, /pvStart\(dir\);\n  PV\.drag = false;\n  if \(!pvCommit\(dir, true\)\) \{ pvSnapEnd\(true\); return false; \}\n  PV\.indFrom = i0;\n  pvSnap\(\);\n  return true;/);
  // вкладка может быть не соседней по меню: номер вкладки переход берёт из меню, а не «плюс-минус один»; полоска — оттуда,
  // где она сейчас. И листание, начатое посреди доезда после такого нажатия, едет к той странице, которую видно сбоку
  assert.match(app, /PV\.indFrom = pvIndX\(PV\.off\);\n  PV\.off \+= to \* PV\.w;\n  PV\.ti = Math\.max\(0, pvOrder\(\)\.indexOf\(t\)\); PV\.side = to;/);
  assert.doesNotMatch(app, /PV\.ti \+= /);
  assert.match(app, /if \(snapping\) pvCatch\(\);\n  let \{ prev, next, i \} = neighbours\(pvOrder\(\), S\.tab\);\n(?:  \/\/[^\n]*\n)*  for \(const m of PV\.moving\) \{ const t = m\.el\.dataset\.pv; if \(t && m\.k === -1\) prev = t; else if \(t && m\.k === 1\) next = t; \}/);
  assert.doesNotMatch(go, /\brender\(|tabCut|innerHTML|pvFinish/);
  // нажимают подряд, пока страницы едут: подхват на ходу (как пальцем), полоска меню — оттуда, где она сейчас; страница,
  // которая ещё уезжает с той стороны, откуда приедет новая, уступает ей место
  assert.match(go, /if \(mid\) \{\n    pvCatch\(\);\n    const ind = \$\('#app > \.nav \.nav-ind'\), iw = ind\?\.offsetWidth;\n    if \(iw\) i0 = \(txOf\(ind\.style\.transform\) \/ iw\) \* 100;[^\n]*\n(?:    \/\/[^\n]*\n)*    const j = PV\.moving\.findIndex\(\(m\) => m\.k === dir && m\.el !== p\.el\);\n    if \(j >= 0\) pvHide\(PV\.moving\.splice\(j, 1\)\[0\]\.el\);\n  \} else PV\.w = cur\.clientWidth \|\| innerWidth;/);
  // полоска меню едет от прежней вкладки, даже через несколько
  assert.match(app, /const i0 = PV\.indFrom \?\? pvIndX\(from\);[^\n]*\n  PV\.indFrom = null;\n  if \(PV\.ind\) go\(PV\.ind, `\$\{i0\.toFixed\(2\)\}%`, `\$\{PV\.ti \* 100\}%`\);/);
  // В момент касания кнопки меню у страниц ничего не меняется (10.12.2026: страницу готовили к показу на pointerdown —
  // непрозрачность 0 → 0,0004, — и iPhone, увидев за время касания «спрятанное стало видимым», считал касание наведением и
  // нажатие не слал: хозяин игры — «почти не работают, приходится несколько раз нажимать», на записи 3–5 касаний на вкладку)
  assert.doesNotMatch(app, /pvArm|pvDisarm|PV\.arm\b|\.0004/);
  for (const m of app.matchAll(/addEventListener\('(pointerdown|touchstart|mousemove|mouseover)',[^\n]*/g)) assert.doesNotMatch(m[0], /style\.opacity|classList\.(add|remove|toggle)\('pv-|removeAttribute\('data-pvh'\)/, `обработчик касания не показывает спрятанное: ${m[0].slice(0, 80)}`);
  // нажали на вкладку, которая уже едет на своё место, — ничего не делаем (сборка экрана остановила бы страницу посреди доезда)
  assert.match(app, /const menu = !d\.col && !!el\?\.matches\?\.\('\.nav button\[data-t\]'\), prev = S\.tab;\n(?:    \/\/[^\n]*\n)*    if \(menu && prev === d\.t && PV\.snap\) return;/);
  // H.tab: быстрый путь — до сброса данных вкладки (S.shop = null показал бы «скелет»); без сверки — только сама кнопка меню
  const t0 = app.indexOf('  tab: (d, el) => {'), tab = app.slice(t0, app.indexOf('\n  },\n', t0));
  assert.match(tab, /const menu = !d\.col && !!el\?\.matches\?\.\('\.nav button\[data-t\]'\), prev = S\.tab;/);
  assert.match(tab, /if \(prev !== d\.t && pvGo\(d\.t, !menu\)\) return;\n    S\.tab = d\.t; if \(d\.t === 'shop'\) S\.shop = null;/);
  assert.ok(tab.indexOf('closeSheet();') > 0 && tab.indexOf('closeSheet();') < tab.indexOf('pvGo(d.t, !menu)'), 'окно закрывается до перехода');
  // посреди доезда — подхват раньше pvFinish (иначе страницы встали бы на место и отработало бы «страница доехала»)
  assert.ok(tab.indexOf('PV.snap && pvGo(d.t, false)') > 0 && tab.indexOf('PV.snap && pvGo(d.t, false)') < tab.indexOf('pvFinish();'));
  // после перехода — то же, что делало нажатие: гильдия, магазин и профиль сверяются с сервером, но тихо
  const after = app.slice(app.indexOf('function pvAfter() {'), app.indexOf('function pvAbort() {'));
  // гильдия — тихо и с данными открытой вкладки на экране (11.12.2026: reset ставил заготовку на «Магазин», «Битву», «Обмен»)
  assert.match(after, /if \(S\.tab === 'guild'\) gd\.again\(\);/);
  assert.doesNotMatch(after, /gd\.reset\(\)/);
  const gw = read('guild-war.js'), gb = read('guild-board.js'), gm = read('guild.js');
  assert.match(gm, /again: \(\) => \{ S\.gStale = true; S\.gFound = null; S\.gq = ''; const t = tabNow\(\); board\.again\(t\); war\.again\(t\); \},/);
  assert.match(gw, /if \(t === 'war'\) \{ if \(S\.gwV && !S\.gwV\.err\) loadWar\(true\); else S\.gwV = null; \}/, 'открытая «Битва» — данные остаются, сверка тихая');
  assert.match(gw, /if \(t === 'shop'\) \{\n\s*if \(S\.gwLoot && !S\.gwLoot\.err\) \{/, 'открытый «Магазин» — данные остаются');
  assert.match(gw, /if \(JSON\.stringify\(r\) !== was\) show\(onShop, false\);/, 'перерисовка — только если пришло другое');
  assert.match(gb, /again: \(t\) => \{ if \(t === 'board' && fresh\(\)\?\.ads\) load\(\); \}/, 'доска другой вкладки не выбрасывается');
  // переключение вкладок гильдии «Битва» ↔ «Магазин» — тоже без заготовки (11.12.2026: «пофиксить прогрузку эту»): данные
  // вкладки остаются и сверяются тихо, данные другой не выбрасываются; повторное нажатие на «Гильдию» в меню — так же
  assert.match(gm, /if \(d\.t === 'war' \|\| d\.t === 'shop'\) war\.again\(d\.t\);\n\s*render\(true\);/);
  assert.doesNotMatch(gm.slice(gm.indexOf('gdTab: (d) => {'), gm.indexOf('gSay: async')), /war\.reset\(\)/);
  assert.match(app, /if \(d\.t === 'guild'\) gd\.again\(\); render\(\);/);
  assert.doesNotMatch(app, /gd\.reset\(\)/);
  assert.match(after, /if \(S\.tab === 'shop' && S\.shop\) api\('shop', \{\}, \{ silent: true \}\)/);
  // событие обучения «листали» — только у листания
  assert.match(app, /tut\.emit\('tab:' \+ t\); if \(!tap\) tut\.emit\('swipe'\);/);
});
