# Акция недели «Сокровищница первого снега» — картинки (20.11.2026)

Хозяин игры: «создай какую-то новую приятную акцию которая будет действовать всего неделю и будет 10х по выгоде нарисуй в нано
банане и напиши что она будет давать», потом «сделай прям биг акцию она будет стоить 3к звезд» и «сделай лучше картинку для этого».
Nano Banana Pro на higgsfield.ai (безлимит, 2K). Исходники — `E:\uwu-trial\scenes\promo-snow\raw`, нарезка значка —
`E:\uwu-trial\scenes\promo-snow\cut.py` (ключ по фону листа, снежинки — отдельными кусками, потом чистка зелёной каймы
`green_band.clean` и `exact=True`).

| Файл в игре | Исходник | Что |
| --- | --- | --- |
| `visuals/stars/snow-hero.webp` (1200×509, q78) | `raw/hero-2.png` (21:9) | шапка карточки акции: сцена игры зимней ночью, справа на пьедестале королевский сундук с короной, бантом, снежной шапкой, веером из пяти карт и золотыми кристаллами; слева тёмная сцена под название |
| `visuals/stars/snow.webp` (256 px) | `raw/sheet-3.png`, клетка 1 (2×2 на зелёном) | значок набора — тот же сундук отдельно (магазин, «Как оплатить?», подарок, письмо, сцена покупки) |

Отвергнуто: `raw/sheet-1.png` и `raw/hero-1.png` — маленький ларец для первой версии акции (299 звёзд), для «биг» за 3 000 —
слишком скромно; `raw/sheet-2.png` — сундуки пустоваты внутри и не совпадали с шапкой, поэтому значок рисовался заново по самой
шапке (вырезанный с неё сундук — образцом 1).

## Шапка (21:9)

Образцы: 1 — `visuals/trade-board.webp` (композиция: слева тёмная сцена, предмет справа), 2 — `visuals/items-hero.webp` (рисовка шапок).

```
A wide 21:9 header illustration for the biggest limited one-week winter offer in the shop of an anime card game, drawn in exactly the same colour shoujo manga style and on the same theatre stage as reference 1 and reference 2 (purple velvet curtains with gold tassels, warm round marquee bulbs, a dark wooden stage floor): confident hand-inked near-black indigo #160b2a linework with natural line-weight variation, manga screentone dots and fine hatching for shading, flat colours, no airbrush, no glow blobs, no bloom, no 3D render look. Composition like reference 1: the left 45 percent of the picture is calm and darker (curtain and stage floor in shadow, only a few snowflakes) so that a title can be placed over it later; the treasure stands in the right half and is big and spectacular. Scene: the stage on a magical snowy winter night - snow-dusted purple velvet curtains, garlands of warm round bulbs with little caps of snow, a frosted crystal chandelier at the top right, large gentle six-armed snowflakes falling, two crossing spotlight beams. In the right half on a low gold pedestal stands the First Snow Treasury: a large ornate royal treasure chest of pale lilac and violet enamel with heavy gold filigree corners, a gold heart-shaped lock, a small gold crown with a pink heart gem on the lid, a wide hot pink #ff5aa5 satin ribbon with a big bow, a thick cap of white snow and little icicles along the lid; the lid thrown wide open with a fountain of golden four-pointed sparkle crystals bursting upward and a fan of five lilac cards with pink heart emblems rising out of it inside an inked halo of light rays; around the pedestal a snowdrift, heaps of golden four-pointed sparkles, a few small pink gift boxes with gold ribbons and a scatter of lilac pull tickets. Palette: deep indigo #160b2a and #240c54, violet #6c3c9c, lilac #b46ce4, pale lilac #fce4fc, snow white, hot pink #ff5aa5, gold #f4b03c. Every sparkle is FOUR-pointed - no five-pointed stars anywhere. No people, no characters, no text, no letters, no numbers, no logos, no watermark, no frame, no border.
```

## Значок (1:1, лист 2×2 на зелёном)

Образцы: 1 — сундук, вырезанный с шапки (`raw/hero-2.png`, квадрат 1200 px вокруг сундука), 2 — набор значков
`E:\uwu-trial\scenes\title\up\icons-family-green.png`, 3 — прежние паки магазина на зелёном (`scenes/shop-icons/shop-2.png`).

```
A sprite sheet of four separate variants of one game shop item icon, arranged in a 2x2 grid on a flat solid pure green (#00FF00) background, each variant centered in its own quarter with wide empty green margins, nothing touching the edges or each other. The item is exactly the treasure chest from reference 1, redrawn as a standalone icon without the stage, curtains, lights, pedestal and background: the same large lilac royal treasure chest with gold filigree corners, the gold heart-shaped lock, the small gold crown with pink heart gems on top, the big hot pink #ff5aa5 satin bow with a heart knot on the lid, the thick cap of white snow with icicles, the lid wide open with a fountain of golden four-pointed sparkle crystals and five lilac cards with pink hearts fanned out rising from inside. Draw it in the icon style of reference 2 (icons from the same game set) and matching the shop items of reference 3: colour shoujo manga style, confident hand-inked near-black indigo #160b2a outlines with natural line-weight variation, manga screentone dots for shading, flat colours, no airbrush gradients, no glow blobs, no glossy plastic shine, no 3D render look; bold readable shapes because it is also shown small. Variant 1 (top left): exactly as in reference 1, three-quarter view, with a few six-armed snowflakes around. Variant 2 (top right): the same chest seen from the front. Variant 3 (bottom left): the same chest with two small pink gift boxes and a heap of golden four-pointed sparkles at its base. Variant 4 (bottom right): the same chest slightly simplified for small sizes, bolder outlines, fewer small details. Every sparkle is FOUR-pointed, no five-pointed stars anywhere. No people, no text, no letters, no numbers, no logos, no watermark, no shadow plate under the items. The whole background is bright pure green #00FF00, not white.
```

Взята клетка 1 (с кристаллами и снежинками). Клетка 4 вышла пустым сундуком без крышки-шапки — не годится.

Следующая акция: новый id в `STARS_PACKS`, картинки `visuals/stars/<id>.webp` и `<id>-hero.webp` (на шапке левая часть — тёмная,
под название).
