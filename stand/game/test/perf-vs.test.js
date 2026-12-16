// Нагрев, заставка «vs» и картинки вставок навыков (20.11.2026, docs/perf-2026-11-20.md). Тесты читают исходники клиента:
// то, что найдено замером и легко сломать следующей правкой, не заметив.
// 1. Прожектор заставки — одна анимация на элемент: две анимации одного свойства (ход и угасание обе трогали opacity) на
//    видеочип не уходят. Доли ключей общей анимации — прежние отметки времени, пересчитанные на её длину.
// 2. «Дыхание» медальона записано свойством scale: на transform у него уже стоит появление.
// 3. В vsIntro сначала все замеры, потом все записи: запись переменной на корень заставки между замерами — это лишний
//    пересчёт стилей всей заставки в задаче открытия боя.
// 4. Шесть картинок вставок навыков не рисуются таймером посреди заставки первого боя.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const PUB = path.join(import.meta.dirname, '..', 'public');
const read = (f) => fs.readFileSync(path.join(PUB, f), 'utf8');
// тело правила @keyframes: от «@keyframes имя {» до парной скобки
function keyframes(css, name) {
  const from = css.indexOf(`@keyframes ${name} {`);
  assert.ok(from >= 0, `нет @keyframes ${name}`);
  let depth = 0;
  for (let i = css.indexOf('{', from); i < css.length; i++) {
    if (css[i] === '{') depth++;
    if (css[i] === '}' && --depth === 0) return css.slice(css.indexOf('{', from) + 1, i);
  }
  assert.fail(`@keyframes ${name}: нет конца`);
}

test('заставка «vs»: у прожектора одна анимация, доли её ключей — прежние отметки хода и угасания', () => {
  const css = read('skin.css');
  for (const [sel, name, end] of [['.vs-duo .vs-beam.l, .vs-duo .vs-beam.r {', 'uxVsBeamGo', '0'], ['.vs-duo .vs-beam.on-card {', 'uxVsBeamStay', '.55']]) {
    const at = css.indexOf(sel);
    assert.ok(at >= 0, `нет правила «${sel}»`);
    const rule = css.slice(at, css.indexOf('}', at));
    const anim = rule.match(/animation:\s*([^;]+);/);
    assert.ok(anim, `${sel} без animation`);
    assert.ok(!anim[1].includes(','), `${sel} — анимация одна (две анимации opacity на одном элементе не уходят на видеочип): ${anim[1]}`);
    assert.match(anim[1], new RegExp(`^${name} 1\\.17s linear both$`), `${sel}: ${anim[1]}`);
    const body = keyframes(css, name);
    const stops = [...body.matchAll(/([\d.]+)%\s*\{([^}]*)\}/g)].map((m) => [Number(m[1]), m[2]]);
    // ход луча 0,62 с: прозрачность 0 → 25% (0,155 с), поворот 0 → 68% (0,4216 с) → 100% (0,62 с); угасание — с 0,72 с, 0,45 с
    const want = [0, 0.155, 0.4216, 0.62, 0.72, 1.17].map((t) => (t / 1.17) * 100);
    assert.equal(stops.length, want.length, `${name}: ключей ${stops.length}`);
    stops.forEach(([pct], i) => assert.ok(Math.abs(pct - want[i]) < 0.001, `${name}: ключ ${i} на ${pct}%, а нужен ${want[i].toFixed(4)}%`));
    assert.match(stops[0][1], /opacity: 0;.*rotate\(var\(--a0.*cubic-bezier\(\.45, 0, \.3, 1\)/);
    assert.match(stops[1][1], /opacity: \.78/);
    assert.match(stops[2][1], /rotate\(var\(--a2.*cubic-bezier\(\.45, 0, \.3, 1\)/);
    assert.match(stops[3][1], /rotate\(var\(--ba/);
    assert.match(stops[4][1], /opacity: \.78;.*ease-in/);
    assert.match(stops[5][1], new RegExp(`opacity: ${end.replace('.', '\\.')};.*rotate\\(var\\(--ba`));
  }
  assert.ok(!/@keyframes uxVsBeam(Off|Dim)? \{|animation:[^;{}]*\buxVsBeam(Off|Dim)?[ ,;]/.test(css), 'прежние пары анимаций луча убраны');
});

test('заставка «vs»: «дыхание» медальона — свойством scale, блик — полосой с transform', () => {
  const css = read('skin.css');
  assert.match(css, /@supports \(scale: 1\) \{ \.vs-duo \.vs-mid, \.vs-duo\.out \.vs-mid \{ animation-name: uxVsMidPop, uxVsBreath; \} \}/);
  assert.match(keyframes(css, 'uxVsBreath'), /^\s*50% \{ scale: 1\.05; \}\s*$/);
  assert.match(keyframes(css, 'uxVsMidPop'), /transform: scale/); // появление — на transform: поэтому «дыхание» на scale
  assert.match(keyframes(css, 'uxVsShine'), /^\s*to \{ transform: translateX\(36%\); \}\s*$/);
  assert.match(css, /\.vs-duo \.vs-shine b \{[^}]*width: 250%;[^}]*transform: translateX\(-90%\);[^}]*animation: uxVsShine \.9s ease-in-out 1\.55s both;/);
  assert.match(css, /\.vs-duo \.vs-mid:has\(> \.vs-shine\)::after \{ content: none; animation: none; \}/);
  assert.match(read('fx.js'), /<div class="vs-mid"><img [^>]*><i class="vs-shine" aria-hidden="true"><b><\/b><\/i><\/div>/);
});

test('заставка «vs»: в vsIntro замеры раскладки идут до записей стилей', () => {
  const js = read('fx.js');
  const from = js.indexOf('export function vsIntro(');
  const to = js.indexOf('let gone = false, started = false', from);
  assert.ok(from >= 0 && to > from, 'vsIntro не найдена');
  const body = js.slice(js.indexOf('document.body.append(el);', from), to).split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  const firstWrite = Math.min(...['style.setProperty(', 'style.cssText', 'classList.add(', 'style.fontSize'].map((k) => body.indexOf(k)).filter((i) => i >= 0));
  assert.ok(Number.isFinite(firstWrite), 'записи стилей не найдены');
  const after = body.slice(firstWrite);
  for (const readProp of ['getBoundingClientRect', 'offsetWidth', 'offsetHeight', 'offsetLeft', 'offsetTop', 'clientWidth', 'clientHeight', 'getComputedStyle']) {
    assert.ok(!after.includes(readProp), `после первой записи стилей в vsIntro есть замер ${readProp}: он заставит пересчитать стили всей заставки ещё раз`);
  }
});

test('бой: картинки вставок навыков рисуются по одной в свободное время, а не таймером посреди заставки', () => {
  const js = read('battle-fx.js');
  const at = js.indexOf('export function attach(');
  const attach = js.slice(at, js.indexOf('\n}', at));
  assert.ok(!/cutStrip\(|cutM\(/.test(attach), 'attach не рисует вставки сам');
  assert.match(attach, /setTimeout\(prepareCuts, CUTS_AFTER_MS\)/);
  const ms = Number(js.match(/const CUTS_AFTER_MS = (\d+);/)?.[1]);
  const fx = read('fx.js');
  const vsOut = Number(fx.match(/export const VS_OUT = (\d+);/)?.[1]);
  assert.ok(ms >= vsOut + 1300, `вставки — после заставки (${vsOut} мс) и выхода бойцов (1300 мс), а не через ${ms} мс`);
  assert.match(js, /const CUT_JOBS = \[\(\) => cutStrip\('legendary'\), \(\) => cutStrip\('mythic'\), \(\) => cutM\('rays'\), \(\) => cutM\('speed'\), \(\) => cutM\('ring'\), \(\) => cutM\('rise'\)\];/);
  // очередь спрайтов ждёт конца сцены по сигналу, а не опросом раз в полсекунды весь бой
  assert.match(js, /if \(fx\.sceneOn\(\)\) \{ if \(fx\.onSceneEnd\) fx\.onSceneEnd\(\(\) => idle\(step\)\);/);
  assert.match(fx, /export function onSceneEnd\(fn\)/);
});
