# Акция «Собери свою акцию» — картинки (10.12.2026)

Хозяин игры прислал ролик-макет акции-конструктора: «давай сделаем новую акцию такого формата только оформи красиво погень в нано
банане про на анлимитед». Nano Banana Pro на higgsfield.ai (безлимит, 2K). Исходники — `E:\uwu-trial\scenes\promo-build\raw`,
нарезка — `E:\uwu-trial\scenes\promo-build\cut.py` (ключ по фону листа, чистка зелёной каймы `green_band.clean`, `exact=True`;
мелкие звёздочки у предмета остаются).

| Файл в игре | Исходник | Что |
| --- | --- | --- |
| `visuals/stars/build-hero.webp` (1200×509, q78) | `raw/hero-d.png` (21:9; заявка — `hero-b.png`, потом правки ниже) | шапка карточки: сцена игры, справа на подставке с розовым бантом четыре приза на бархатных подушках под стеклянными колпаками — сердце-самоцвет с короной, золотые кристаллы, розовые билеты, рубиновые кристаллы; первый колпак поднят; слева тёмная сцена под название |
| `visuals/stars/build.webp` (256 px) | `raw/icon-4.png` (клетка 2 листа `icon-2.png`, потом правки ниже) | значок набора — та же подставка с четырьмя призами, без колпаков (магазин, «Как оплатить?», подарок, письмо, сцена покупки) |
| `visuals/stars/build-m.webp`, `build-i.webp`, `build-t.webp`, `build-e.webp` (320 px) | `raw/tiles-3.png`, клетки 0–3 (заявка — `tiles-1.png`, потом правки ниже) | награды на картах карточки: каждая на своей подушке — два сердца-самоцвета с коронами (Mythic на выбор), золотые кристаллы (искры), веер билетов (крутки баннера), рубиновые кристаллы (эссенция). Имя файла — `build-<id части>` (`parts` набора в `server/config.js`) |

Отвергнуто: `raw/hero-a.png` — открытый футляр с четырьмя отделениями (хорош, но это снова «сундук», как у прошлых акций;
колпаки точнее говорят «выбери, что оставить»); `raw/icon-1.png` — лист значка с колпаками: модель не уложила четыре варианта в
клетки (нижний вышел во весь лист), а стекло на зелёном не вырезается.

## Шапка (21:9)

Образец: 1 — `visuals/stars/snow-hero.webp` (сцена, рисовка и раскладка прошлых акций недели).

Общее начало и конец заявок:

```
Use reference image 1 as the exact template for the drawing style, the stage and the composition: the same colour shoujo manga style with confident hand-inked near-black indigo #160b2a linework of varying weight, flat colours with light screentone shading, the same theatre stage (purple velvet curtains with gold tassels, warm round marquee bulbs, dark wooden stage floor) and the same layout: a calm, dark, empty left part for the title and the hero object on a round gold pedestal on the right. Redraw it as the header of a limited one-week shop offer called "build your own set", where the buyer decides which prizes stay in the set: remove the winter chest, the small gift boxes, the tickets on the floor, the chandelier and all the snow and snowflakes. <середина> Two soft crossing spotlight beams fall on it and a few golden four-pointed sparkles twinkle around. Keep the left 40% of the image dark, calm and empty (curtain and stage floor in shadow) for the offer title. No people, no characters, no hands, no faces, no animals, no text, no letters, no numbers, no logos, no watermark, no coins, no glossy 3D render: a flat 2D manga illustration exactly like reference 1.
```

Середина Б (взята, `hero-b.png`):

```
On the round gold pedestal on the right stands an elegant gold-and-lilac boutique display stand with four small round violet velvet cushions arranged in a gentle arc, each cushion under its own crystal-clear glass dome with a small gold heart knob on top: under the first dome, a large pink heart-shaped faceted gem topped with a tiny gold crown; under the second, a heap of golden four-pointed sparkle crystals; under the third, a fan of pale pink admission tickets with a pink heart printed in the middle; under the fourth, a cluster of deep ruby-red faceted crystals. The first glass dome is lifted and floats tilted above its cushion with tiny golden sparkles around it, as if someone has just chosen that prize. A hot pink #ff5aa5 satin ribbon with a big bow is tied around the base of the stand.
```

Середина А (запасная, `hero-a.png`):

```
On the round gold pedestal on the right stands a large luxurious boutique gift case, wide open and seen from a three-quarter view from above: lilac and violet enamel with gold filigree corners, a gold heart-shaped clasp, the hinged lid lined with deep violet velvet, and an untied hot pink #ff5aa5 satin ribbon lying loosely around the case. Inside, the case is clearly divided by gold partitions into four separate velvet compartments, and each compartment holds one kind of prize: in the first, two large pink heart-shaped faceted gems, each topped with a tiny gold crown; in the second, a heap of golden four-pointed sparkle crystals; in the third, a neat stack of pale pink admission tickets with a pink heart printed in the middle; in the fourth, a cluster of deep ruby-red faceted crystals. One crowned pink heart gem and one pink ticket float weightlessly a little above their compartments, lifted by tiny golden sparkles, as if someone is deciding what to keep in the case.
```

## Награды на плитках (1:1, лист 2×2 на зелёном)

Образцы: 1 — подставка, вырезанная с шапки (`refs/stand-crop.jpg`, квадрат 1344 px из `hero-b.png`), 2 — набор значков игры
`E:\uwu-trial\scenes\title\up\icons-family-green.png`.

```
A sprite sheet of four different game reward icons arranged in a 2x2 grid on a flat solid pure green (#00FF00) background, each icon centered in its own quarter with wide empty green margins, nothing touching the edges or each other. Each icon is one prize from reference 1 resting on its own small round violet velvet cushion with gold rope trim, exactly like the cushions in reference 1 but without the glass dome, the stand, the stage and the background. Top left: two large pink heart-shaped faceted gems, each topped with a tiny gold crown, one slightly behind the other. Top right: a generous heap of golden four-pointed sparkle crystals of different sizes. Bottom left: a fan of three pale pink admission tickets with a pink heart printed in the middle and scalloped edges. Bottom right: a cluster of deep ruby-red faceted crystals. Draw all four in the icon style of reference 2 (icons from the same game set): colour shoujo manga style, confident hand-inked near-black indigo #160b2a outlines with natural line-weight variation, manga screentone dots for shading, flat colours, no airbrush gradients, no glow blobs, no glossy plastic shine, no 3D render look; bold readable shapes because it is also shown small; a few small golden four-pointed sparkles near each prize. All four icons are the same size and seen from the same three-quarter view. No people, no text, no letters, no numbers, no logos, no watermark, no shadow plate under the items. The whole background is bright pure green #00FF00, not white.
```

Нарезка: `python -I cut.py raw/tiles-1.png <клетка 0..3> out/build-<m|i|t|e>.webp 320`.

## Значок (1:1, лист 2×2 на зелёном)

Образцы: 1 — та же подставка с шапки (`refs/stand-crop.jpg`), 2 — прежние паки магазина на зелёном
(`E:\uwu-trial\scenes\shop-icons\shop-2.png`). Без стекла: колпаки на зелёном фоне не вырезаются.

```
A sprite sheet of four separate variants of one game shop item icon, arranged in a strict 2x2 grid on a flat solid pure green (#00FF00) background. Each variant is small, fits entirely inside its own quarter of the image and is centered there with wide empty green margins on all sides; the variants never overlap and never touch each other or the image edges. The item: a round gold-and-lilac boutique display stand like the one in reference 1, with a hot pink #ff5aa5 satin ribbon and a big pink bow tied around its base, and on it four small round violet velvet cushions with gold rope trim, each holding one prize: a large pink heart-shaped faceted gem with a tiny gold crown, a heap of golden four-pointed sparkle crystals, a fan of pale pink tickets with a pink heart in the middle, and a cluster of deep ruby-red faceted crystals. There are no glass domes and no glass at all: the four prizes stand in the open on their cushions. Without the stage, curtains, lights, floor and background. Draw it in the icon style of reference 2 (shop items from the same game): colour shoujo manga style, confident hand-inked near-black indigo #160b2a outlines with natural line-weight variation, manga screentone dots for shading, flat colours, no airbrush gradients, no glow blobs, no glossy plastic shine, no 3D render look; bold readable shapes because it is also shown small. Variant 1 (top left): three-quarter view from the front, the cushions in a gentle arc, a few golden four-pointed sparkles above the prizes. Variant 2 (top right): the same stand seen straight from the front. Variant 3 (bottom left): the same stand simplified for small sizes: bolder outlines, bigger prizes, fewer small details. Variant 4 (bottom right): a compact version: the four prizes on their cushions arranged two in front and two behind on a smaller round stand with the pink bow. No people, no text, no letters, no numbers, no logos, no watermark, no shadow plate under the items. The whole background is bright pure green #00FF00, not white.
```

Взята клетка 2 (упрощённая: читается и в 48 px): `python -I cut.py raw/icon-2.png 2 out/build.webp 256`.

## Правки того же вечера: призы — как значки игры

Хозяин игры: «искры в желтые кристалы превратились», потом «эти карты с сердцем это не крутки». В игре искры — золотые четырёхконечные звёзды (`visuals/icons/iskry.webp`), крутки — билет баннера (`ticket-verse.webp`: розовый билет шире своей высоты, с золотой каймой, полукруглыми вырезами по бокам и сердцем), эссенция — вытянутый малиновый кристалл (`essence.webp`). Шапка, лист наград и значок перерисованы правкой готовых картинок: образец 1 — сама картинка, дальше — значки игры (увеличены до 560 px на тёмно-фиолетовом, `refs2/ref-sparks.png`, `ref-essence.png`, `refs3/ref-ticket.png`). Заявка — «Edit reference image 1 and keep everything else exactly as it is: …» с перечислением всего, что остаётся, и «Make only one (two) change(s)»; искры — «a cluster of golden four-pointed star sparkles exactly like reference 2 (the sparks currency icon of this game: plump golden four-pointed stars with concave curved sides, a dark ink outline and a pale yellow highlight)», эссенция — «elongated faceted crimson gems exactly like reference 3 (the essence icon of this game: a tall hexagonal crimson crystal with flat facets, a small white glint and a dark ink outline)», билеты — «banner tickets exactly like reference 2 (… a horizontal pale pink ticket that is wider than it is tall, with a gold rim, a gentle wave, rounded notches cut into its left and right ends, and a pink heart with a gold outline in the middle) — real tickets, wider than tall, not tall playing cards». Итог: шапка — `raw/hero-d.png` (после `hero-c.png`: сначала искры и эссенция, потом билеты), лист наград — `raw/tiles-3.png` (после `tiles-2.png`), значок — `raw/icon-4.png` (после `icon-3.png`; правился один предмет, режется как лист 1×1).

Следующая акция такого вида: новый id в `STARS_PACKS` (покупки помнятся по id), картинки `visuals/stars/<id>.webp`,
`<id>-hero.webp` и по картинке на часть — `<id>-<id части>.webp`.
