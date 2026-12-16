// Сцены выпадения Mythic Геншина (30.11.2026, docs/genshin-vypadenie-brif.md): Raiden Shogun, Tsaritsa, Arlecchino. Код и
// стили — отдельными файлами, которые грузятся, только когда такая карта выпала. Тест читает исходники клиента: у каждого
// id есть сцена и её картинки, отметки сцены идут по порядку и укладываются в бриф, движение — только transform, opacity и
// короткие линии SVG (остальное браузер перерисовывает каждый кадр), а в стилях нет правил, из-за которых смена класса
// сцены пересчитывала бы всё, что внутри карты.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CARD, CARDS } from '../server/cards.js';

const read = (f) => fs.readFileSync(new URL(`../public/${f}`, import.meta.url), 'utf8');
const scenes = read('scenes.js'), mod = read('scenes-genshin.js'), css = read('scenes-genshin.css'), app = read('app.js');
const table = (name) => { const m = new RegExp(`const ${name} = \\{([^\\n]*)\\};`).exec(scenes); assert.ok(m, `таблица ${name}`); return m[1]; };
const ids = (src) => [...src.matchAll(/'([a-z]+-\d+)':/g)].map((m) => m[1]);

test('сцены Геншина: у каждого id — своя сцена, картинки и карта для показа', () => {
  const lazy = table('LAZY'), names = [...lazy.matchAll(/: '([a-z]+)'/g)].map((m) => m[1]);
  assert.deepEqual(names, ['raiden', 'tsaritsa', 'arlecchino']);
  assert.deepEqual(ids(table('DRAFT')), ids(lazy));
  const ret = mod.slice(mod.lastIndexOf('return { scenes:'));
  for (const n of names) {
    assert.ok(mod.includes(`function ${n}({ cardHtml`), `${n}: сцена`);
    assert.ok(new RegExp(`art: \\{[^}]*\\b${n}: ${n}Art`).test(ret), `${n}: картинки`);
    assert.ok(css.includes(`.sc-${n} {`), `${n}: стили`);
  }
  // показ без карты — только по ?scene=, и только если карты ещё нет в ростере
  assert.ok(app.includes('const draft = sceneId && !S.CARDS[sceneId] ? scenes.draft(sceneId) : null;'));
});

// Карты Геншина — в ростере (верс «Геншин Импакт», 30.11.2026): Райдэн, Царица, Арлекино. Номер или имя поменялись — сцена
// молча не сыграет (будет общая Mythic): тогда поправить ключи и имена LAZY и DRAFT в scenes.js.
test('сцены Геншина: карта с этим именем в ростере стоит под тем id, что в LAZY и DRAFT', () => {
  const lazy = table('LAZY'), draft = table('DRAFT');
  const byName = Object.fromEntries([...draft.matchAll(/'([a-z]+-\d+)': \{ name: '([^']+)'/g)].map((m) => [m[2], m[1]]));
  assert.deepEqual(Object.keys(byName), ['Райдэн', 'Царица', 'Арлекино']);
  for (const c of CARDS) if (byName[c.name]) assert.equal(c.id, byName[c.name], `${c.name}: в ростере ${c.id}, в LAZY и DRAFT (public/scenes.js) — ${byName[c.name]}`);
  // и наоборот: под этим id — она, а не чужая тянка
  for (const [name, id] of Object.entries(byName)) assert.equal(CARD[id]?.name, name, `${id}: сцена нарисована для ${name}`);
  assert.ok(lazy.includes(`'${byName['Райдэн']}': 'raiden'`));
});

test('сцены Геншина: модуль и стили грузятся лениво, с версией; не скачались — общая сцена Mythic', () => {
  assert.ok(!/^import .*scenes-genshin/m.test(scenes), 'статического импорта нет');
  assert.ok(scenes.includes("import('/scenes-genshin.js')"));
  assert.ok(scenes.includes("`/scenes-genshin.css?v=${v}`"));
  assert.ok(scenes.includes('if (!m) return await fx.mythicReveal(opts);'));
  assert.ok(scenes.includes('link.onerror = () => { link.remove(); reject('), 'не скачались стили — тоже общая сцена');
  assert.ok(scenes.includes('await Promise.race([loadLazy(), new Promise((r) => setTimeout(r, LAZY_WAIT, null))])'), 'загрузка висит — не ждём дольше LAZY_WAIT');
});

test('сцены Геншина: отметки по порядку, раскрытие — 2,9–3,3 с', () => {
  const runs = [...mod.matchAll(/return run\(el, \{\s*boomAt: (\d+),\s*cues: \[([\s\S]*?)\n {6}\],/g)];
  assert.equal(runs.length, 3);
  for (const [, boom, body] of runs) {
    const at = [...body.matchAll(/^\s*\[(\d+),/gm)].map((m) => Number(m[1]));
    assert.ok(at.length >= 8);
    assert.deepEqual(at, [...at].sort((a, b) => a - b), 'по возрастанию');
    assert.ok(at.at(-1) < Number(boom), 'последняя отметка — до раскрытия');
    assert.ok(Number(boom) >= 2900 && Number(boom) <= 3300, `раскрытие ${boom} мс`);
    for (const cls of ['landed', 'crack']) assert.ok(body.includes(`'${cls}'`), `отметка ${cls}`);
  }
});

// 30.11.2026, хозяин игры про первую сборку: «ластовая анимация норм , у первых двух есть стоп кадр какой то пофикси это» —
// перед ударом всё вставало на паузу. Остановка (hold) осталась только у Арлекино.
test('сцены Геншина: у Raiden и Tsaritsa картинка не встаёт на паузу', () => {
  const cut = (name) => { const i = mod.indexOf(`function ${name}({ cardHtml`); return mod.slice(i, mod.indexOf('\n  }\n', i)); };
  for (const n of ['raiden', 'tsaritsa']) {
    assert.ok(!/'hold'/.test(cut(n)), `${n}: отметки hold нет`);
    assert.ok(!new RegExp(`\\.sc-${n}[^{]*\\{[^}]*animation-play-state`).test(css), `${n}: паузы в стилях нет`);
  }
  assert.ok(/'hold'/.test(cut('arlecchino')));
});

test('сцены Геншина: в движении — только transform, opacity и линии SVG', () => {
  const bad = [];
  for (const m of css.matchAll(/@keyframes (\w+) \{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)) {
    for (const p of m[2].matchAll(/([a-z-]+)\s*:/g)) if (!['transform', 'opacity', 'stroke-dashoffset'].includes(p[1])) bad.push(`${m[1]}: ${p[1]}`);
  }
  assert.deepEqual(bad, []);
  assert.ok([...css.matchAll(/@keyframes/g)].length > 40, 'ключевые кадры найдены');
  assert.ok(!/filter\s*:|mix-blend-mode|backdrop-filter/.test(css), 'без фильтров и режимов смешивания');
  assert.ok(!/[\s,>(]\*[\s,{)]/.test(css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/calc\([^;{}]*\)/g, '')), 'без правил по всему сразу (*)');
});
