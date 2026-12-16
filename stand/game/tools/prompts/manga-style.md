# Стиль картинок: манга

С 07.11.2026 все картинки интерфейса (`public/visuals`, `banners`, `islands`, `verses`) нарисованы в одном стиле — цветная манга: контур тушью разной толщины, тени скринтоном (точки и штриховка), плоские цвета. Это заменило прежний глянцевый «ИИ-стиль» (сакура, бантики и камни на каждом предмете). Новые картинки делать так же, иначе они будут выделяться.

Генерация — Codex (`codex exec ... --image`), скрипт `tools/art-restyle.py` (описание в его начале). Три режима:

- **заново** (`fresh`) — иконки, предметы, эффекты: картинку-источник НЕ прикладывать (модель тащит из неё весь старый мусор), приложить только образец стиля и описать предмет простыми словами. Готовое вписывается в холст старой картинки по прозрачности;
- **по старой картинке** — сцены и фоны, у которых вёрстка привязана к позициям (лавка, подиум команды, рамки сторис, пакеты с обжимом `PACK_CUT`): источник прикладывается, композиция сохраняется, меняется только манера;
- **проводница** — по старой картинке (поза, наряд, прежний образ) + образец рисовки вторым изображением. Макушку не срезать: у старых картинок голова у самого края холста, генератор дорисовывает её выше — `art-restyle.py` для `character` сам сдвигает кадр вверх (08.11 срез был виден в облачке обучения).

Образцы стиля (прикладываются вторым изображением): иконки — `visuals/rewards/medal-1.webp` и соседи, сцены — `visuals/bot/friend.jpg`, проводница — `visuals/mascot-welcome.webp`.

## Общий блок стиля

```
STYLE — colour shoujo manga illustration: confident hand-inked linework in near-black indigo #160b2a with natural line-weight variation (bold outer contours, fine inner lines); shading drawn with manga screentone dots and fine hatching, never airbrushed; flat colours only from this palette: deep indigo #160b2a and #240c54, violet #6c3c9c, lilac #b46ce4, pale lilac #fce4fc, one hot pink accent #ff5fa8, warm gold #ffd27a for gold and metal, paper-white highlights. It must look hand-drawn by a professional manga artist and printed in colour, clean and readable.
AVOID (these make it look AI-generated): airbrush gradients, glow blobs, bloom, lens flares, glossy plastic shine, 3D-render look, bevels, sparkle and particle spam, sakura blossoms stuck on everything, bows, extra hearts and gems that are not part of the object, symmetrical filigree, over-detailed noise. No text, no letters, no numbers, no logos, no watermark.
```

Острова (`public/islands`) — в естественных цветах своего места: море бирюзовое, песок, зелень, снег и лёд голубые, небо синее или закатное (09.11.2026: в общей сиреневой палитре все восемь вышли одинаково фиолетовыми, «сделай с норм цветами»). Они перекрашены из манга-версий режимом `recolor` (рисунок и скринтон те же, меняются только цвета), задания с палитрой каждого — `tools/prompts/islands-colors.json`.

Пакеты, баннеры и фоны версов держат СВОЮ гамму (AoT — охра, CSM — красный, Наруто — оранжевый, SxF — зелёный): строку про палитру заменить на `flat colours taken from the source image's own colour scheme - keep its main hues, accent colour and mood exactly, do not turn it purple`.

## Дополнения

- Иконка мельче 40 px (статы, настройки, замок): `It is shown very small (24-40 px on screen): one bold simple silhouette, thick ink outline, flat colours, almost no screentone, no fine details.`
- Прозрачный фон: `The background must be FULLY TRANSPARENT (PNG with alpha): only the object itself, no backdrop, no floor, no shadow plate.`
- Проводница: `Skin: warm light skin tone #fde3d8 with pink blush #ffb3c7 and violet-tinted screentone shadows - never paper-white or grey.` (без этого кожа выходит белой) + `a clearly adult woman in her mid-twenties with long wavy lilac hair, a violet flower ornament, a dark purple kimono with a gold flower pattern and a gold obi, the same deep neckline as in the source (tasteful and adult, not explicit)`.
- Фоны сцен: `Simplify into a clean manga backdrop: flat indigo and violet areas, screentone gradients, inked spotlight beams or speed lines. Remove cherry blossom branches, flying petals, bokeh, sparkles and glow.`
- Пара «закрыто/открыто» (сундуки, конверт): сначала закрытый заново, потом открытый по старой открытой картинке, а новый закрытый — вторым изображением как образец дизайна.

## Без скринтона

Что показывают очень мелко и в движении, — рубашки карт (веер при открытии пака, 40–60 px): точки скринтона там превращаются в зерно и муар, пока карта уменьшена. Рубашки — тушь + гладкая заливка поля (`style_override` в задании: «NO screentone, NO halftone dots, NO hatching ... smooth clean colour»). То же для всего, что будет мельче ~60 px.

## Чего не перерисовывали генератором

- Атласы рамок профиля `frames-*-cards.svg`, щит и аура навыков (`skills/icon-shield.svg`, `skills/aura-halo.svg`), след атаки `attack-bold.svg` — их форма служит маской или стоит точно вокруг карты, а генератор сдвигал края. С 08.11.2026 они нарисованы в коде векторами в той же манере (тушь, плоский цвет): `python tools/vector-art.py`. Лента рамки лежит точно по краю карты — геометрия в `frame_tile()`.
- Паки искр за Stars (`visuals/stars/p*.webp`): на них искры игры — четырёхлучевые блёстки, а не звёзды. Генератор по слову «Stars» рисует звёзды — писать в задании «golden four-pointed sparkle crystals» и «No five-pointed stars anywhere».
- Логотип: `logo-mark.webp` нарисован заново, `logo.webp` = он же + подпись «карточная игра» шрифтом Unbounded (собрано в браузере, не генератором — буквы генератора кривые).
- Заставка: сменил `visuals/splash/art.webp` — перемерь пряди волос `HAIR` в `public/splash.js`.

Вес: скринтон сжимается хуже мягкого градиента. Большие непрозрачные фоны сохранять webp q60–75, фоны версов (всегда под затемнением) — с размытием 0,6 px перед сжатием.
