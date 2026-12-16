// Плашки титулов (18.11.2026, хозяин игры: «давай сгеним титулы для каждого свой на нано банане про»): у каждого титула из
// TITLES, у «Знатока» каждого верса, у сезонных и запасной — своя картинка visuals/titles/<ключ>.webp и числа среза в
// TITLE_ART (app.js). Новый титул или верс без картинки получит запасную плашку, но тест напомнит нарисовать свою
// (tools/prompts/title-plates.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { TITLES } from '../server/config.js';
import { VERSE_IDS } from '../server/cards.js';

const src = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const m = /const TITLE_ART = (\{[^}]*\});/.exec(src);
const ART = m ? Function(`return (${m[1]})`)() : {};

test('плашки титулов: у каждого титула своя картинка, файлы и числа на месте', () => {
  assert.ok(m, 'в app.js нет TITLE_ART');
  // ступени «Покорившей Бездну» (abyss2…, 06.12.2026) — её плашка (titleArtKey в app.js): название ступени и так на ней
  const own = (k) => ART[k] || (/^abyss\d+$/.test(k) && ART.abyss);
  for (const k of Object.keys(TITLES)) assert.ok(own(k), `нет плашки у титула ${k} (${TITLES[k]})`);
  for (const v of VERSE_IDS) assert.ok(ART[`verse_${v}`], `нет плашки у «Знатока» верса ${v}`);
  for (const k of ['season-top10', 'season-top100', 'default']) assert.ok(ART[k], `нет плашки ${k}`);
  for (const [k, [l, r, h, ft, fb]] of Object.entries(ART)) {
    assert.ok(fs.existsSync(new URL(`../public/visuals/titles/${k}.webp`, import.meta.url)), `нет файла visuals/titles/${k}.webp`);
    assert.ok(l > 0 && r > 0 && h > 0, `${k}: срез концов`);
    assert.ok(ft >= 0 && fb > ft && fb < h, `${k}: рамка по высоте`);
  }
});
