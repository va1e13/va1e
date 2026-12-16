// Свёрнутая игра и голограмма карт (07.12.2026, хозяин игры: «карта после того как разворачиваю какого то радужного цвета»).
// Telegram на iPhone через ~0,45 с после сворачивания снимает страницу картинкой и при развороте ~0,7 с держит её поверх живой;
// наложение color-dodge голограммы (.card .holo) в этом снимке выжжено (запись экрана 07.12: застывшие кадры — насыщенность
// ×2–3 и 65–80 % точек карты с каналом ≥ 250, живая страница до и после — чистая). Код берётся из public/fx.js как есть и
// выполняется с подставной страницей: то, что легко сломать следующей правкой, не заметив.
// 1. Свернули («deactivated» → sleepNow) — класс tg-min на <html> раньше сна, даже если игра уже спала от покоя. Сам покой
//    (20 с без касаний, экран на глазах у игрока) голограмму не прячет.
// 2. Вернули — «activated» (wakeNow), касание или снова видимая страница; прокрутка только будит (бывает и без человека).
// 3. fx.css прячет ровно то, что смешивается color-dodge, и через visibility: анимации голограммы те же, ничего не пересоздаётся.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const PUB = path.join(import.meta.dirname, '..', 'public');
const read = (f) => fs.readFileSync(path.join(PUB, f), 'utf8').replace(/\r\n/g, '\n');
const FX = read('fx.js'), CSS = read('fx.css'), APP = read('app.js');
const END = '\n}\n'; // конец функции верхнего уровня
const cut = (src, from, to) => { const a = src.indexOf(from); assert.ok(a >= 0, `нет «${from}»`); const b = src.indexOf(to, a); assert.ok(b > a, `нет «${to}» после «${from}»`); return src.slice(a, b); };

// «свернули — развернули» из fx.js: <html> с классами; сон, будильник и таймер покоя — подставные, пишут в журнал
const makeMin = () => {
  const src = cut(FX, '// Игру свернули в Telegram', '\n// Смена вкладки').replaceAll('export ', '');
  const log = [], cls = new Set();
  const document = { documentElement: { classList: {
    add: (c) => { log.push(`+${c}`); cls.add(c); },
    remove: (c) => { log.push(`-${c}`); cls.delete(c); },
  } } };
  const env = new Function('T', 'document', `let idleTimer = 7;
    const clearTimeout = () => T.log.push('clear'), setIdle = (on) => T.log.push(on ? 'sleep' : 'wake'), poke = () => T.log.push('poke');
    ${src}
    return { sleepNow, wakeNow };`);
  return { log, cls, ...env({ log }, document) };
};

test('свернули: класс tg-min на <html> раньше сна; повторное «deactivated» его не снимает; покой голограмму не прячет', () => {
  const E = makeMin();
  E.sleepNow();
  assert.deepEqual(E.log, ['clear', '+tg-min', 'sleep'], 'класс — до сна, в той же задаче');
  assert.ok(E.cls.has('tg-min'));
  E.sleepNow(); // второй «deactivated» или игра уже спала от покоя (setIdle(true) тогда ничего не делает)
  assert.ok(E.cls.has('tg-min'));
  // класс ставит и снимает только «свернули — развернули»: сон от покоя (setIdle) и будильник (poke — прокрутка, таймер)
  // его не трогают — в покое экран на глазах у игрока
  assert.ok(!cut(FX, 'function setIdle(on) {', '\nfunction poke()').includes('tg-min'));
  assert.ok(!cut(FX, 'function poke() {', END).includes('tg-min'));
});

test('развернули («activated») или коснулись — класс снят один раз, потом игра просыпается; без сворачивания класс не трогаем', () => {
  const E = makeMin();
  E.sleepNow();
  E.log.length = 0;
  E.wakeNow();
  assert.deepEqual(E.log, ['-tg-min', 'poke']);
  assert.ok(!E.cls.has('tg-min'));
  E.log.length = 0;
  E.wakeNow(); // касание после разворота, второй «activated»
  assert.deepEqual(E.log, ['poke'], 'обычное касание классы <html> не трогает');
  const F = makeMin();
  F.wakeNow();
  assert.deepEqual(F.log, ['poke']);
});

test('обвязка: «deactivated» → sleepNow, «activated» → wakeNow; касание и снова видимая страница — wakeNow; прокрутка — только poke', () => {
  assert.match(APP, /tg\?\.onEvent\?\.\('deactivated', \(\) => fx\.sleepNow\(\)\);/);
  assert.match(APP, /tg\?\.onEvent\?\.\('activated', \(\) => fx\.wakeNow\(\)\);/);
  assert.ok(FX.includes("for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(ev, wakeNow, { passive: true, capture: true });"),
    'Telegram на iPhone бывает не присылает «activated» — голограмму вернёт первое касание');
  // прокрутка спрятанной соседней страницы листания вкладок (08.12.2026, app.js pvWarm) — не будит вовсе
  assert.ok(FX.includes("addEventListener('scroll', (e) => { if (!e.target?.closest?.('[data-pv]')) poke(); }, { passive: true, capture: true });"), 'прокрутка бывает и без человека — только будит');
  const vis = cut(FX, "document.addEventListener('visibilitychange'", '\n');
  assert.ok(vis.includes('if (!document.hidden) { wakeNow();'), 'страница снова видна — голограмма на месте');
  assert.ok(!/addEventListener\('scroll', wakeNow/.test(FX));
});

test('fx.css: у свёрнутой игры не видно ровно то, что смешивается color-dodge; через visibility, анимации те же', () => {
  assert.ok(CSS.includes('\nhtml.tg-min .card .holo { visibility: hidden; }\n'));
  assert.match(CSS, /\n\.card \.holo \{[^}]*mix-blend-mode: color-dodge;/, 'тот же селектор, что у наложения');
  const sheets = fs.readdirSync(PUB).filter((f) => f.endsWith('.css'));
  const other = [], frames = [];
  for (const f of sheets) {
    const css = read(f).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of css.matchAll(/([^{}]*\.holo\b[^{}]*)\{([^{}]*)\}/g)) {
      if (/\b(visibility|display)\s*:/.test(m[2]) && m[1].trim() !== 'html.tg-min .card .holo') other.push(`${f}: ${m[1].trim()}`);
    }
    for (const m of css.matchAll(/@keyframes holoIdle \{([\s\S]*?)\}\s*\}/g)) frames.push(`${f}: ${m[1]}`);
  }
  assert.deepEqual(other, [], 'других правил видимости у голограммы нет — класс ничто не перебивает');
  assert.ok(frames.length >= 1 && frames.every((k) => !/visibility|display/.test(k)), 'holoIdle видимость не анимирует');
  // голограмму ставит tilt: <i class="holo"> в карту — её и ловят оба правила, в том числе у карт, собранных во сне
  const tilt = cut(FX, 'export function tilt(el) {', END);
  assert.ok(tilt.includes(`card.insertAdjacentHTML('beforeend', '<i class="holo"></i>')`));
});
