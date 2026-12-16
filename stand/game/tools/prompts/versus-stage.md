# Фон заставки «vs» — театр (Nano Banana Pro)

16.11.2026, хозяин игры: «и сам фон можно сделать стилистически красивым в нано банане подходящий сгень».
Файлы: `public/visuals/versus-stage-wide.webp` (компьютер, 1600×893, q80) и `versus-stage-tall.webp` (телефон,
900×1612, q80); в `fx.js` (`vsIntro`) — `?v=2`, пересобрал — подними.

## Как делали

Higgsfield, сайт, Nano Banana Pro, Unlimited (памятка: память `higgsfield-site-unlimited`).

1. **Широкий, 16:9.** Образец 1 — арена сакуры (рисовка: богатая цветная манга, как острова и арены), образец 2 —
   прежняя сцена «vs» (композиция). Текст:

   > Redraw the theater stage from reference 2 as a richer, more beautiful background in exactly the art style of
   > reference 1: a detailed colored manga illustration with crisp black ink lines, fine halftone screentone and soft
   > cel shading, rich but harmonious colors. Keep the composition of reference 2: seen straight from the front, heavy
   > velvet curtains framing both sides, ornate theater architecture with golden railings and filigree, a polished
   > stage floor at the bottom. It is the stage of a beauty duel: the left half glows in a warm rose-pink spotlight,
   > the right half in a cool sky-blue spotlight, and the two lights blend softly into a lilac haze in the middle — no
   > hard line between them. Crystal chandeliers high above, a starry violet night sky seen through a tall arched
   > opening at the back, a few floating sakura petals and tiny four-point sparkles in the air. Keep the middle and
   > the places for the two cards calm and uncluttered, with soft dark areas: big cards and a VS emblem will be placed
   > on top. No people, no characters, no text, no letters, no logos, no emblems.

2. **Высокий, 9:16** — по выбранному широкому (образец 1 — он сам):

   > Recompose the theater stage from reference 1 into a tall vertical background, keeping exactly the same place, art
   > style and details: a detailed colored manga illustration with crisp black ink lines, fine halftone screentone and
   > soft cel shading; purple velvet curtains with golden tassels framing both sides, golden balconies and boxes with
   > filigree, crystal chandeliers high above, a tall arched opening at the back showing a starry violet night sky, a
   > polished wooden stage floor at the bottom. Lighting tells a duel: the upper half is lit by a cool sky-blue
   > spotlight falling from above, the lower half by a warm rose-pink spotlight on the stage floor, and the two lights
   > blend softly into a lilac haze in the middle — no hard line between them. A few floating sakura petals and tiny
   > four-point sparkles. Keep the middle and the places for two big cards (upper right and lower left) calm and
   > uncluttered: cards and a VS emblem will be placed on top. No people, no characters, no text, no letters, no
   > logos, no emblems.

   Забракован вариант с буквами «VS» на полу — на фоне не должно быть ни букв, ни знаков.

## Прожекторы кодом поверх нарисованных

В `fx.js` — `VS_BEAMS`: где на картинке нарисованы лучи. До удара зал тёмный, лучи кодом ведут влетающие карты и к
удару садятся ровно на нарисованные, потом гаснут (skin.css, «3. прожекторы»). На телефоне нарисованные лучи высокого фона
сходятся над аркой, мимо карт, — там луч кодом садится на карту своей стороны и остаётся на ней (`.on-card`), от `VS_BEAMS`
берётся только вершина. Новый фон — перемерь:

- уменьшить картинку (широкую до 1200 px, высокую до 600 px), по строкам яркости (среднее RGB, сглаживание в 9 px)
  найти левую и правую границы светлой полосы левого луча на нескольких высотах;
- границы — две прямые; их пересечение — вершина конуса (`x`, `y` — доли ширины и высоты, выше края — `y < 0`);
- `a` — угол оси от вертикали (среднее углов границ), `spread` — раствор (разность), `len` — от вершины до пола в
  высотах картинки. Правый луч считается зеркальным.

Замер 16.11.2026: широкий — вершина (0,16; −0,40), ось 23,5°, раствор 21°; высокий — (0,053; −0,169), 18°, 22°.
