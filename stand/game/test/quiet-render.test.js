// «Тихая перерисовка» (public/app.js render(false, true), 20.11.2026): раз в 30 с на арене и в «Крутках» и после
// обновления места в лидерах экран собирается заново, только если его разметка поменялась. Не сравнивается только фаза
// дрейфа фона (--t, driftT). Проверка — по исходникам: кто зовёт тихо, условие пропуска и что из него выходит на
// настоящих кусках разметки.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const p2 = fs.readFileSync(new URL('../public/phase2.js', import.meta.url), 'utf8');
const grab = (name) => {
  const m = new RegExp(`const ${name} = (/.+/[a-z]*);`).exec(app);
  assert.ok(m, `нет ${name} в app.js`);
  return (0, eval)(m[1]);
};

test('тихо зовут только тик раз в 30 с и место в лидерах; входы на вкладки и действия — как раньше', () => {
  assert.match(app, /function render\(softEnter = false, quiet = false\)/);
  assert.match(app, /\(S\.tab === 'gacha' \|\| S\.tab === 'arena'\)\) render\(false, true\); \}, 30000\);/);
  assert.match(p2, /if \(S\.tab === 'arena' && !S\.battle\) render\(false, true\);/);
  assert.match(app, /render: \(soft, quiet\) => render\(soft, quiet\)/, 'phase2 должен получать и второй аргумент');
  // магазин, открытый листанием (08.12.2026): страница уже на экране, свежие данные с сервера — тихо (pvAfter)
  assert.match(app, /if \(S\.tab === 'shop' && S\.shop\) api\('shop', \{\}, \{ silent: true \}\)\.then\(\(r\) => \{ if \(r\) S\.shop = r; if \(S\.tab === 'shop'\) render\(false, true\); \}\)/);
  // место в лидерах в профиле (08.12.2026, листание вкладок): ответ пересобирает экран, только если место другое — иначе после
  // листания на профиль заново играли бы анимации появления его плиток
  assert.match(app, /S\.rankLoading = false; if \(S\.tab === 'profile' && S\.profTab !== 'friends' && S\.profTab !== 'leaders' && !S\.battle\) render\(false, true\); \}\);/);
  // друзья в профиле, открытом листанием (перекрёстная проверка 08.12.2026): как нажатие на вкладку — сверка с сервером, тихо (pvAfter)
  assert.match(app, /const fresh = \(k, r\) => \{ if \(r\) S\[k\] = r; if \(S\.tab === 'profile'\) render\(false, true\); \};/);
  assert.match(app, /api\('ref', \{\}, \{ silent: true \}\)\.then\(\(r\) => fresh\('ref', r\)\)/);
  assert.match(app, /if \(S\.profTab === 'friends'\) api\('friends', \{\}, \{ silent: true \}\)\.then\(\(r\) => fresh\('friends', r\)\)/);
  // отложенная перерисовка после листания на другую вкладку (09.12.2026): тихо, даже если просили обычную — её просили для
  // экрана, с которого ушли; вернулись на ту же страницу — как просили
  assert.match(app, /if \(committed\) render\(false, true\); else render\(q\.soft, q\.quiet\);/);
  // других тихих вызовов нет: всё остальное собирает экран всегда
  const calls = [...app.matchAll(/render\(false, true\);/g)].length + [...p2.matchAll(/render\(false, true\);/g)].length;
  assert.equal(calls, 6);
});

test('экран не собирается, только если тихо, не вход на вкладку и не его продолжение, разметка та же и на экране то, что собрал render', () => {
  // dealBadgeSync (04.12.2026): «+N» новой акции на «Магазине» ставится поверх разметки, в подпись экрана не входит —
  // и на пропуске сборки его надо сверить (акция могла начаться, пока игрок на арене)
  // worldChat.dotSync (13.12.2026) — точка на значке общего чата: тоже поверх разметки, тоже сверяется на пропуске
  // pvSoon (08.12.2026) — соседние страницы листания собираются, если их ещё нет; разметка та же — заново их не собираем (тик раз
  // в 30 с иначе пересобирал обе соседние: перекрёстная проверка 08.12.2026); PV.html — разметка страницы на экране
  assert.match(app, /if \(quiet && !entering && !softEnter && !cont && sig === appKey && appTop\?\.parentNode === app\) \{ PV\.html = pageHtml; dealBadgeSync\(\); worldChat\.dotSync\(\); tut\.refresh\(\); chanGate\(\); if \(!PV\.pages\.size\) pvSoon\(\); return; \}/);
  assert.match(app, /app\.innerHTML = html;\n\s*appKey = sig; appTop = app\.firstElementChild; PV\.who = who; PV\.wallet = wallet; PV\.shell = shell; PV\.adopted = false;/);
  assert.match(app, /const sig = html\.replace\(DRIFT_T, ''\), shell = \(who \+ wallet \+ nav\)\.replace\(DRIFT_T, ''\);/);
  // страница, пришедшая листанием (PV.adopted), собрана заранее и могла отстать одними текстами («через N мин») — они меняются на
  // месте (pvPatch), без пересборки экрана; верх и меню при этом те же, что на экране (PV.shell). Сборка экрана снимает отметку
  assert.match(app, /if \(quiet && PV\.adopted && !entering && !softEnter && !cont && shell === PV\.shell && appTop\?\.parentNode === app && pvPatch\(\$\('#content'\), PV\.html, pageHtml\)\) \{ appKey = sig; PV\.html = pageHtml; dealBadgeSync\(\); worldChat\.dotSync\(\); tut\.refresh\(\); chanGate\(\); pvSoon\(\); return; \}/);
  assert.match(app, /PV\.who = who; PV\.wallet = wallet; PV\.shell = shell; PV\.adopted = false;/);
});

test('ключ: фаза дрейфа не в счёт, всё остальное — в счёт', () => {
  const DRIFT_T = grab('DRIFT_T');
  const key = (h) => h.replace(DRIFT_T, '');
  // фаза дрейфа острова и обложки баннера (driftT: секунды по модулю 60, одна цифра после точки)
  assert.equal(key('<div class="panel island" data-scene="sky" style="--scene-light:#d2ecff;--t:53.1">'), key('<div class="panel island" data-scene="sky" style="--scene-light:#d2ecff;--t:23.1">'));
  assert.equal(key('<div class="gacha-cover" data-banner="bleach" style="--t:0.0">'), key('<div class="gacha-cover" data-banner="bleach" style="--t:59.9">'));
  // а вот это — разные экраны
  assert.notEqual(key('<div class="nav moved ux-nav6" style="--to:1;--from:0">'), key('<div class="nav  ux-nav6" style="--to:1;--from:1">'), 'переход в меню — в счёт: первая сборка после него как раньше');
  assert.notEqual(key('<span class="t">ещё 9 д 2 ч</span>'), key('<span class="t">ещё 9 д 8 ч</span>'), 'таймер');
  assert.notEqual(key('<span class="nav-icon dot">'), key('<span class="nav-icon">'), 'точка на вкладке');
  assert.notEqual(key('<div class="panel island" data-scene="sky" style="--t:1.0">'), key('<div class="panel island" data-scene="neon" style="--t:1.0">'), 'другой остров');
  // переменные, которые только начинаются на --t, не трогаются
  assert.notEqual(key('<i style="--tx:5px">'), key('<i style="--tx:9px">'));
  assert.notEqual(key('<div class="nav" style="--to:1">'), key('<div class="nav" style="--to:2">'));
});

test('пропуск не мешает тому, что render делает и без новой разметки', () => {
  // проводница и экран подписки на канал зависят не от разметки — их render зовёт и тогда, когда экран не собирается
  const start = app.indexOf('function render(softEnter = false, quiet = false)');
  const body = app.slice(start, app.indexOf('\n}\n', start));
  assert.ok(body.length > 1000, 'не нашёл тело render');
  const skip = body.indexOf('tut.refresh(); chanGate(); pvSoon(); return;');
  assert.ok(skip > 0 && skip < body.indexOf('app.innerHTML = html;'), 'пропуск — до сборки экрана');
  for (const after of ['fx.countUps(', 'fx.enterPage(', 'fx.liveLoops()', 'gd.afterRender()', 'kbSync()', 'albumLive()']) assert.ok(body.indexOf(after) > skip, `${after} — после пропуска: без новой разметки ему нечего делать`);
});
