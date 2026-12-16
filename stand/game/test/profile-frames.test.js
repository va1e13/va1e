// Рамки профиля из Nano Banana Pro (18.11.2026, хозяин игры: «и все рамки давай перерисуем в нано банане в подходящем стиле»):
// у каждой рамки, которую можно надеть (LOOKS из cosmetics.js, прежние дружеская, неоновая, сезонная и гильдейская), — своя картинка
// visuals/frames/<ключ>.webp, уменьшенная копия sm/<ключ>.webp и строка в блоке FRAMES-ART в конце skin.css (fs — размер
// слоя рамки к карте). Новая рамка без картинки — нарисуй её так же (tools/prompts/profile-frames.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LOOKS, SEASON_LOOKS } from '../public/cosmetics.js';

// рамки сезонов за 20-й уровень премиума (SEASON_LOOKS, 26.11.2026): «Сезонная» и со 2-го сезона look-season-N
const FRAME_IDS = [...new Set([...LOOKS.map((l) => l.id), 'friend', 'anim', 'guild', ...SEASON_LOOKS.map((s) => s.frame)])];

const css = fs.readFileSync(new URL('../public/skin.css', import.meta.url), 'utf8');
const block = css.slice(css.indexOf('/* FRAMES-ART:begin'), css.indexOf('/* FRAMES-ART:end'));

test('рамки профиля: у каждой своя картинка, превью и размер слоя', () => {
  assert.ok(block.length > 100, 'в skin.css нет блока FRAMES-ART');
  for (const id of FRAME_IDS) {
    const line = block.split('\n').find((s) => s.includes(`/visuals/frames/${id}.webp`));
    assert.ok(line, `нет рамки ${id} в skin.css`);
    assert.match(line, new RegExp(`/visuals/frames/sm/${id}\\.webp`), `${id}: нет превью`);
    const fs1 = Number(/--fs: ([\d.]+)/.exec(line)?.[1]);
    assert.ok(fs1 >= 1 && fs1 <= 1.45, `${id}: размер слоя ${fs1}`);
    for (const f of [`${id}.webp`, `sm/${id}.webp`]) assert.ok(fs.existsSync(new URL(`../public/visuals/frames/${f}`, import.meta.url)), `нет файла visuals/frames/${f}`);
  }
});

// Анимация рамок (18.11.2026, «сделай сам всем рамкам небольшую анимацию»): у каждой рамки — вид движения и частица в FRAME_FX
// (app.js), файл частицы есть, вид движения описан в блоке FRAMES-FX в skin.css
test('рамки профиля: у каждой своя анимация', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const m = /const FRAME_FX = (\{[^}]*\});/.exec(app);
  assert.ok(m, 'в app.js нет FRAME_FX');
  const FX = Function(`return (${m[1]})`)();
  const fxCss = css.slice(css.indexOf('/* FRAMES-FX:begin'), css.indexOf('/* FRAMES-FX:end'));
  for (const id of FRAME_IDS) {
    assert.ok(FX[id], `нет анимации у рамки ${id}`);
    const [kind, shape] = FX[id];
    assert.ok(fxCss.includes(`.k-${kind}`), `${id}: вид движения ${kind} не описан`);
    assert.ok(fs.existsSync(new URL(`../public/visuals/frames/fx/${shape}.svg`, import.meta.url)), `${id}: нет частицы ${shape}.svg`);
  }
});
