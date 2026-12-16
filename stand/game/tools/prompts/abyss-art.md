# Бездна: картинки (04.12.2026)

## Сундук этажа

Хозяин игры: «и сундук этажа анимации открытия нету» → «давай перерисуем сундук этажа сделаем подходящим» → из четырёх
вариантов выбрал «цепи с замком».

Где стоит:
- `public/visuals/abyss-chest.webp` и `abyss-chest-open.webp`, 512×512. Их показывает сцена сундука дня (`fx.chestOpen`):
  её зовёт `chestScene` (public/abyss.js) перед итогом боя, в котором взят сундук этажа.
- Значок `public/visuals/icons/chest-abyss.webp`, 160×160 — строка сундука на листе этажа.
- Версия картинок — `CHEST_V` в public/abyss.js; перерисовал — подними её.

Как рисовали: Nano Banana Pro на higgsfield.ai, Unlimited, 2K, формат 16:9.
- Образец один — `E:/uwu-trial/scenes/abyss-chest/ref-podium.jpg`: сундук подиума (`podium-chest*.webp`) закрытым и открытым
  на зелёном. Он задаёт рисовку, ракурс и размер.
- Заявка = S + D + E, одним абзацем.
- Взят лист `raw/v2/hf_20261204_132456_ed89f8b3-95e9-4fdc-9ece-9b0adbfd5904.png`. Остальные листы и заявки трёх других
  вариантов (луна на крышке, звёзды и бант, луны у замка) — там же, в `E:/uwu-trial/scenes/abyss-chest/` (`raw/v2`,
  `prompts-v2.md`).

S:
> Reference image: two treasure chests from our anime card game, closed on the left and opened on the right. Use it only for
> the drawing style, the camera angle, the size and the layout. Draw a NEW chest in exactly that style: flat 2D manga sticker
> art with a clean dark ink outline (#160b2a) of varying weight, flat colours, light dot screentone and fine ink hatching for
> shading, no gradients. Same layout: the closed chest on the left and the very same chest opened on the right (lid swung
> back, the inside visible), both in the same three-quarter view and the same size, standing on a plain flat chroma-key green
> background (#00b140) with no cast shadow, no floor and nothing else in the picture. This is the reward chest of the Abyss,
> a dark spiral tower under the moon where players climb floors and earn stars; it must look rarer and more mysterious than
> the reference chest, yet stay minimal, elegant and feminine.

D («Цепи с замком»):
> Design: a dark indigo wooden chest with gold corner caps and a domed lid, wrapped in two thin gold chains that cross on the
> front and meet at a round gold padlock shaped like a crescent moon with a heart-shaped keyhole; one thin hot-pink stripe runs
> along the lid; on the opened chest the padlock hangs unlocked and the chains hang loose down the front; the opened chest
> shows a dark violet velvet lining inside, empty.

E:
> Colours: deep night indigo and dark violet for the body, warm gold for all metal, exactly one hot-pink accent. The closed and
> the opened chest must be the same object with identical body, proportions and details; only the lid position differs.
> Strictly no coins, no sparkles, no glow, no light rays, no gloss, no 3D render look, no text, no letters, no numbers, no
> extra objects around the chests.

Резка — `python -I E:/uwu-trial/scenes/abyss-chest/cut_chest.py <лист> <public/visuals> abyss-chest`.
- Скрипт снимает зелёный фон и делит лист пополам.
- У обеих картинок общее дно и середина корпуса: в сцене закрытый гаснет, открытый проявляется на том же месте, и сундук не
  прыгает.

Значок — тот же закрытый сундук:
- обрезан по непрозрачному;
- большая сторона — 152 px, дно — на 152-й строке, по середине клетки 160×160;
- так же заполнен значок `icons/chest-legendary.webp`.

## Фон плитки на арене

Хозяин игры: «давай нарисуем фон для бездны подходящий под стиль в нано банане». Первые четыре фона (колодец с луной, ступени
и месяц, золотая спираль, розовая лестница) он забраковал: «бездну ты сделал очень иишно сделай прям настоящую бездну но в
рисовке нашего бота». Из второго захода взял два: «два первых этажа остров с провалом третьи и четвертные этаж провал на плато».

При переоформлении раздела (тоже 04.12.2026) он заметил, что это два разных мира: «у нас эти два экрана отличаются давай
поменяем», «типо слева нет деревьев а справа есть и тд». На первой перерисовке — «у тебя сверху мост ведет в пещеру а снизу на
вершину». Ему показан лист из двух вариантов: 1 — мост ведёт в пещеру, III–IV — тот же провал изнутри острова; 2 — мост ведёт
на вершину. Он выбрал «вариант 1» (лист — `E:/uwu-trial/scenes/abyss-plate/choose-bridge-v5.jpg`).

Где стоит:
- `public/visuals/abyss-plate-isle.webp` — остров с провалом: этажи I–II и закрытая Бездна (там серым).
- `public/visuals/abyss-plate-pit.webp` (`?v=2`) — тот же провал изнутри острова, за пещерой, куда ведёт мост: этажи III–IV и
  «все звёзды недели». До перерисовки (`?v=1`) здесь был «провал на плато» (сосны, охра, полная луна — другой мир).
- Этаж — тот, что написан на плитке: `plate` в public/abyss.js ставит класс `deep`. Не этаж, до которого игрок дошёл:
  надпись и фон совпадают — выбор хозяина игры 04.12.2026 из двух вариантов («Вариант 2»).
- Раскладка — блок ABYSS03 в конце skin.css, как у арта босса на плитке Испытаний:
  - рисунок в правых 70%;
  - слева гаснет под текст, снизу тень под «смена через»;
  - перерисовал — подними там же `?v=`.

Как рисовали: Nano Banana Pro на higgsfield.ai, Unlimited, 2K, 16:9 — так же, как острова 9–13 (`islands-2026-11-26.md`).
- Образцы — картинки островов игры: Инферно, Лёд и Неон (`E:/uwu-trial/scenes/abyss-plate/refs`). От них берётся только
  рисовка: их предметы и раскладку не повторять.
- Бездна — место, поэтому цвета природные, ночь. Сиреневая палитра — только для интерфейса.
- Главное (провал) — в правой половине рисунка: слева он гаснет под текст.
- Две картинки Бездны — один мир: тот же базальт, тот же месяц, тот же водопад, те же фонари. Без деревьев, охры и полной луны.
- Заявка острова = H + C + T, одним абзацем.
- Листы, все заявки и невзятые варианты — `E:/uwu-trial/scenes/abyss-plate/`:
  - `raw/v3` и `prompts-v3.md` — ущелье с мостом, шахта с цепями;
  - `raw/v5` — изнутри острова `cave-1…3`, «мост на вершину» `top-1…4`.

H:
> Wide 16:9 key art for a mobile card game: {место}. Draw it in the art style of the reference images; they are style
> references only: do not copy their objects or their composition.

T:
> It must feel truly bottomless, vast and a little frightening, yet beautiful: real natural geography, not a fantasy portal, no
> magic glow, no glowing runes, no purple haze, no neon. Style: clean modern colored manga background illustration, crisp black
> ink outlines, flat cel colors with simple two-tone shading, fine halftone screentone dots, natural colors of a moonlit night.
> Richly detailed but clean and readable, no heavy cross-hatching, no noise. No people, no characters, no statues of people, no
> animals, no text, no logos, no UI, no border, no frame.

C «Остров с провалом» (образцы: Неон, Лёд). На листе водопад вышел наружу, в море, а не в провал; хозяин игры взял его таким.
> the Abyss, a giant hole in a lonely island in the night sea. Composition: on the right half a rugged island of dark basalt
> cliffs rises from a deep blue night sea; its whole center is a vast round hole that falls into endless black depth, ringed by
> broken cliffs; a stone stair is carved into the inner wall and winds down until the darkness swallows it; seawater spills
> over a low gap in the rim and falls into the hole as a long waterfall that turns to spray and mist; white foam and waves
> crash against the island; from the lower left a long weathered stone causeway with old iron lamp posts crosses the water
> towards the island; wet rocks with seaweed frame the lower corners; a night sky with a big crescent moon, scattered stars
> and drifting clouds, a moonlit path on the waves. The hole is the only truly black area in the picture.

«Изнутри острова» — III–IV. Образец один — сам «остров с провалом»: лист острова целиком, `refs/abyss-isle-wide.jpg` в
`E:/uwu-trial/scenes/abyss-ui`. Заявка целиком, без H и T:
> Wide 16:9 key art for a mobile card game: the second picture of a pair. Reference 1 is the first picture of the pair: the
> Abyss, a giant round hole in the top of a lonely dark basalt island in the night sea; a long stone causeway with old iron lamp
> posts crosses the water to the foot of the island and runs into a cave in its base. The second picture shows the same Abyss
> deeper in: we have walked along that causeway, through the cave and into the heart of the island, and now stand at the inner
> end of the cave tunnel, on a wide stone ledge inside the great round shaft of the hole, far below its rim, and look across and
> down into it. It must look like the same world as reference 1: the same dark grey-black basalt rock with the same cracks and
> broken columns, the same deep blue night palette and cool moonlight, the same old iron lamp posts with small warm lanterns,
> the same drawing style, line weight and level of detail. Only bare stone, water and sky: no trees, no pines, no ferns, no
> grass, no greenery, no moss, no stone archway, no stone lanterns, no torches, no ochre, yellow or brown rock, no full moon, no
> lava, no crystals. Composition: the right two thirds of the picture are the vast round shaft seen from inside: its sheer
> curved walls of dark layered basalt rise all around us; high above, the round mouth of the hole frames a circle of deep blue
> night sky with scattered stars, drifting clouds and the same big crescent moon, and cool moonlight falls in from above and
> lights the upper walls; below our ledge the shaft drops straight down into endless pitch-black darkness, the bottom is never
> visible; on the far wall the same seawater waterfall from reference 1 pours in through a gap high up in the rim and falls the
> whole height of the shaft past us into the dark, turning to mist; a narrow ancient stone staircase carved into the inner wall
> spirals down from the rim, past our ledge and further down, marked by small warm lanterns that shrink to tiny dots and
> disappear; heavy rusty iron chains hang from the rim down into the darkness; pale mist drifts in thin layers deep in the
> shaft; on the left third, the rough dark mouth of the cave tunnel we came through, with the worn stone path of the causeway
> and two old iron lamp posts with small warm lanterns at the cave mouth; wet black rocks in the lower corners. The depth below
> is the only truly black area in the picture. It must feel truly bottomless, vast and a little frightening, yet beautiful: real
> natural geography, not a fantasy portal, no magic glow, no glowing runes, no purple haze, no neon. Style: clean modern colored
> manga background illustration, crisp black ink outlines, flat cel colors with simple two-tone shading, fine halftone
> screentone dots, natural colors of a moonlit night. Richly detailed but clean and readable, no heavy cross-hatching, no noise.
> No people, no characters, no statues of people, no animals, no text, no logos, no UI, no border, no frame.

Прежняя C «Провал на плато» (образцы: Инферно, Лёд), до 04.12.2026:
> the Abyss, a bottomless pit in a rocky plateau at night. Composition: seen from above at a steep angle, an enormous round
> sinkhole opens in a rocky plateau on the right half of the picture; its sheer walls of layered grey and ochre rock drop
> straight down and vanish into pitch-black darkness, the bottom is never visible; a narrow ancient stone staircase clings to
> the inner wall and spirals down into the dark, marked by small warm torches that shrink to tiny dots and then disappear; two
> thin waterfalls pour over the rim and dissolve into mist on the way down; pale fog drifts in layers inside the pit; from the
> lower left a cracked flagstone path with old stone lanterns leads to a crumbling stone archway at the edge of the hole; heavy
> rusty iron chains are anchored to the rim and hang down into the darkness; dark pines, ferns and tall grass frame the lower
> corners; a deep blue night sky with a large pale full moon and thin clouds, cool moonlight on the rim and long shadows.

Кадр — `python -I E:/uwu-trial/scenes/abyss-plate/cut_t.py <лист> <isle|pit> x0 x1 [y0 y1]`.
- Координаты — по листу 2752×1536. Кусок сводится к высоте 540, webp q80.
- Остров: лист `raw/v3/hf_20261204_134354_10e92c24-c784-4908-9678-a0bf2d6fe1e5.png`, x 1150–2500.
- Изнутри острова: лист `raw/v5/cave-3.png` (hf_20261204_153618_5bc5b96e-c0b9-4cce-958f-5d0848f08612), x 1100–2500.
- Прежний провал на плато: лист `raw/v3/hf_20261204_134158_43d477e4-8fb3-4b9e-9536-551e58f930b0.png`, x 1200–2400, y 200–1536.

## Шапка листа

Хозяин игры: «оформи этот раздел под стиль бота но сделай упор на зловещую темную энергию чтобы было красиво и читаемо не
выглядило ииишно и не выделялось на фоне остального, можешь перерисовывать и ставить что хочешь на свой вкус».

- `public/visuals/abyss-hero-isle.webp` и `abyss-hero-pit.webp` — 1200×600. Это те же два рисунка, что у плитки, кадром шире.
- Шапка показывает этаж, выбранный в листе: I–II — остров, III–IV — изнутри острова.
- Номер — `HERO_V` в public/abyss.js (с 04.12.2026 картинка — `img.ab-art-im` внутри `.ab-art`, фоном в skin.css её нет):
  перерисовал — подними его и пересобери живую шапку (ниже, «Живые арены и шапки»).
- Остров: лист `raw/v3/hf_20261204_134354_…png`, кусок (0, 40, 2752, 1416) → 1200×600, webp q78.
- Изнутри острова: `raw/v5/cave-3.png`, кусок (0, 0, 2752, 1376) → 1200×600, webp q80. С y0 = 80 срезался месяц.

## Арены и подиумы

`public/battle/abyss-isle.webp` и `abyss-pit.webp`, подиумы — `abyss-isle-base.webp` и `abyss-pit-base.webp`.
- Бой зала идёт на арене своего этажа (`ABYSS_STAGES` в app.js): I–II — край провала на острове, III–IV — площадка в той же
  шахте изнутри острова.
- Во весь кадр, без ролика: в правиле «шире сцены на 21%» (battle.css) они среди исключений, как арена Тартальи.
- Эффект хода — `stageTurn` в battle-fx.js. У края провала — звёзды и лунная пыль с неба, в шахте — пыль поднимается из
  темноты у краёв.
- Номера — `STAGE_V` (app.js) и правила в battle.css с теми же `?v=`.

Nano Banana Pro, 2:3. Образцы — арены Олимпа и Сакуры (`E:/uwu-trial/scenes/abyss-ui/refs`). Дальний край пола — не ниже трети
высоты (правило арен игры), в заявке он задан прямо: «at only 25%».

Сборка:
- `arena-isle-4c.png` — лист `raw/arena-isle-4.png` без верхних 16% и по центру 2:3, 1024×1536.
- `python tools/island-art.py stage abyss-isle E:/uwu-trial/scenes/abyss-ui/raw/arena-isle-4c.png`
- `python tools/island-art.py stage abyss-pit E:/uwu-trial/scenes/abyss-ui/raw/v2/apit-2.png`
- `python tools/stage-base.py abyss-isle E:/uwu-trial/scenes/abyss-ui/raw/base-isle-1.png --wide=3.4 --full`
- `python tools/stage-base.py abyss-pit E:/uwu-trial/scenes/abyss-ui/raw/base-pit-1.png --wide=3.4 --full`

Арена I–II:
> Vertical 2:3 battle stage background for a mobile card game. References 1 and 2 are two battle stage backgrounds from the same
> game: copy their composition, high viewpoint, perspective, level of detail and drawing style exactly, but draw a completely
> new place at night as described - do not copy their objects or their daylight colors. Strict layout: the far edge of the floor
> is a straight horizontal line at only 25% of the picture height from the top, exactly like the far edge of the floor in
> reference 1. Above that line, in the top quarter only, is the distant background: the Abyss on a lonely island in the night
> sea - the far edge of the floor is the broken stone rim of a vast round hole in the island that falls away into endless
> pitch-black depth; across the hole rises its far wall of layered dark basalt cliffs with a narrow ancient stone staircase
> carved into it, winding down into darkness; on the left a long white waterfall of seawater pours over the far rim into the
> hole and turns to mist; heavy rusty iron chains hang from stone posts on the rim into the dark; above the far cliffs a strip
> of deep blue night sea and a night sky with a big crescent moon, scattered stars and thin clouds; it is small and far away,
> like a backdrop. From that line down to the bottom edge (three quarters of the picture) there is only one big flat empty floor
> seen from a high viewpoint: a wide flat ledge of dark grey weathered basalt flagstones with thin seams and a few cracks, in
> cool moonlight; its middle is completely clear, because the game puts two rows of cards there, one row right below the far
> edge and one lower, and nothing crosses the floor (no river, no stairs, no railing, no water, no hole, no chasm, no cliff edge
> on the floor). Props stand only along the far left and right edges of the floor and in the two bottom corners: broken basalt
> columns and old iron lamp posts with small warm lanterns, thick rusty iron chains coiled on the ground, wet rocks with dark
> seaweed and tufts of dry grass. Style: clean modern colored manga background illustration, crisp black ink outlines, flat cel
> colors with simple two-tone shading, fine halftone screentone dots, natural colors of a moonlit night. Richly detailed but
> clean and readable, no heavy cross-hatching, no noise. Every object is drawn whole and makes physical sense, with consistent
> perspective. It must feel bottomless and a little frightening, yet beautiful: real natural geography, not a fantasy portal, no
> magic glow, no glowing runes, no purple haze, no neon, no lava. No people, no characters, no faces, no statues of people, no
> skeletons, no animals, no text, no letters, no numbers, no logos, no UI, no border, no frame, no vignette. The whole picture
> is one single continuous scene.

Арена III–IV перерисована вслед за плиткой («вариант 1»), чтобы бой шёл в той же шахте.
- Образцы — прежняя арена III–IV (`refs/arena-pit-now.jpg`) и картинка «изнутри острова» (`refs/pit-cave3.jpg`).
- Из трёх листов (`raw/v2/apit-1…3`, сравнение — `apit-sheet.jpg`) взят второй.
- Прежняя (`?v=1`, `raw/arena-pit-4c.png`) была шахтой в рыжем камне с факелами — из мира «провала на плато».

Заявка:
> Vertical 2:3 battle stage background for a mobile card game. Reference 1 is the current battle stage of this place: copy its
> composition exactly - the same camera, slightly raised viewpoint and perspective, the same wide flat EMPTY stone landing that
> fills the lower two thirds of the picture, its far edge at the same height, props only along the left and right edges and in
> the bottom corners, full-bleed picture, no vignette, no dark borders. Reference 2 shows the place itself: the inside of the
> great round shaft of the Abyss, deep inside a lonely dark basalt island at night, reached through a cave tunnel. Redraw
> reference 1 as a landing inside that shaft, in the world of reference 2: the same dark grey-black basalt walls with layered
> cracks, the same deep blue night palette and cool moonlight, the same small warm lanterns, the same drawing style, line weight
> and level of detail. Top third: beyond the broken far edge of the landing the shaft falls away into endless pitch-black depth,
> its bottom never visible; across the void rises the curved far wall of the shaft; the same seawater waterfall as in reference
> 2 pours down that wall into the darkness and turns to mist; a narrow ancient stone staircase with tiny warm lanterns spirals
> down the wall until the darkness swallows it; heavy rusty iron chains hang from far above into the dark; high above, the round
> mouth of the shaft frames deep blue night sky with stars and the same big crescent moon; pale mist drifts in thin layers below
> the far edge. Floor: a wide flat landing of old dark grey basalt flagstones with thin seams and a few cracks, cool moonlight
> from above and warm lantern light from the sides - completely empty and calm in the middle. Along the edges only: the rough
> basalt wall of the shaft, old iron lamp posts with small warm lanterns on the left and right edges (the same lamp posts as in
> reference 2), coils of rusty chain and a huge old iron padlock in the bottom corners, wet black rocks. Only bare stone, water
> and sky: no trees, no ferns, no grass, no moss, no greenery, no ochre, yellow or brown rock bands, no torches with open
> flames, no full moon. Style: clean modern colored manga background illustration, crisp black ink outlines, flat cel colors
> with simple two-tone shading, fine halftone screentone dots, natural colors of a moonlit night. Richly detailed but clean and
> readable, no heavy cross-hatching, no noise. Every object is drawn whole and makes physical sense, with consistent
> perspective. It must feel deeper, darker and more frightening than the surface, yet beautiful: real natural geography, not a
> fantasy portal, no magic glow, no glowing runes, no purple haze, no neon, no lava. No people, no characters, no faces, no
> statues of people, no skeletons, no animals, no text, no letters, no numbers, no logos, no UI, no border, no frame. The whole
> picture is one single continuous scene.

Подиумы (образец — подиумы островов, `refs/bases-sheet.jpg`):
> Wide game prop sprite for a mobile card game: Reference 1 shows eight podiums from the same game: copy their drawing style,
> shape and proportions exactly (a flat round podium seen from the front at a low angle, about four times wider than its height,
> the top surface visible as a flat ellipse), but draw a NEW podium: {X}. It is the spot where a playing card stands - nothing
> stands on top of it. Exactly one single object centered on a flat solid pure green (#00FF00) background, filling about 85% of
> the image width; the background is perfectly uniform pure green: no shadow, no glow, no gradient, no floor, no other objects.
> No green anywhere on the object itself. Style: clean colored manga illustration, crisp black ink outline around the whole
> object, flat cel colors with simple two-tone shading, fine halftone screentone dots. No text, no people.
- isle: a round flat slab of dark grey weathered basalt with thin seams and a few cracks, a short piece of rusty iron chain
  lying on its edge
- pit: a round low dais of old dark grey flagstones with thin seams, a heavy rusty iron ring with a few chain links fixed to its
  front edge

## Значки приёмов главаря

`public/visuals/icons/cb-<приём>.webp` — 12 значков приёмов (`ABYSS.cb`): полоса приёмов в бою и плашка `abyssTip`. Номер —
`CB_V` в public/abyss.js.
- Nano Banana Pro, 4:3. Два листа 4×3 по одной заявке, с каждого взяты лучшие: `raw/icons-1.png`, `raw/icons-2.png`.
- Образцы — значки игры (`refs/icons-family-green.jpg`) и сундук этажа (`refs/dark-chest-green.jpg`).
- Вырезка — `E:/uwu-trial/scenes/title/cut_ui.py` с `UI_PUB=E:/uwu-trial/wt-abyss/public/visuals`:
  - `python -I cut_ui.py sheet raw/icons-1.png 4 3 "-,cb-theft,cb-guards,cb-barrier,-,cb-pest,-,cb-mirror,-,cb-shift,cb-thrall,-" 160 1 0.0012`
  - `python -I cut_ui.py sheet raw/icons-2.png 4 3 "cb-brand,-,-,-,cb-charge,-,cb-doom,-,cb-bond,-,-,cb-thirst" 160 1 0.0012`

Заявка:
> A sprite sheet of twelve separate small game icons arranged in a neat 4x3 grid (four columns, three rows), each icon centered
> in its own equal cell with wide empty green space around it, on a flat solid pure green (#00FF00) background. Reference 1
> shows icons from the same game set: match their line weight, flat 2D manga sticker style, crisp dark ink outline (#160b2a) of
> varying weight, flat cel colors with simple two-tone shading and light halftone screentone dots exactly. Reference 2 shows the
> reward chest of the Abyss from the same game: these twelve icons belong to the Abyss too, so they use its darker palette -
> deep night indigo, dark violet and near-black for the main shapes, warm gold for metal and trims, and exactly one deep
> crimson-pink accent (raspberry red) in each icon - while staying clean, elegant, feminine and readable even when very small.
> They are the tricks of the villain who guards the Abyss. Row 1, left to right: 1) a branding iron with a dark handle and a
> gold collar, its round tip shows a bold X and is crimson red-hot; 2) a dark indigo clawed hand snatching a small gold magic
> wand with a four-pointed star on its tip; 3) a dark indigo knight shield with a gold rim and a gold cross, two crossed dark
> spears with small crimson pennants behind it; 4) a faceted hexagonal crystal shield of dark violet glass with a thick gold rim
> and one crimson gem in the center. Row 2: 5) a heavy round dark indigo orb held in a gold claw mount with a jagged crimson
> lightning bolt across it; 6) a corked round potion flask of dark glass filled with dark violet poison, a small gold label with
> a tiny skull, two crimson bubbles above it; 7) an executioner's axe with a dark crescent steel blade and a gold-bound dark
> handle, a thin crimson stripe along the blade edge; 8) a dark steel breastplate armor whose chest is a polished oval mirror in
> a gold frame, with a crimson gem at the neck. Row 3: 9) two thick interlocked gold chain links with a small crimson padlock
> hanging from them; 10) a masquerade mask split down the middle, left half crimson and right half dark violet, with gold trims
> and a gold handle stick; 11) a dark wooden marionette control cross with gold tips and thin strings hanging down, a small
> crimson heart dangling on one string; 12) an elegant dark goblet with a gold rim and stem, filled with crimson liquid, one
> crimson drop falling into it. Every icon is one single compact object drawn whole, filling about two thirds of its cell,
> clearly separated from its neighbours - no scenes, no backgrounds, no frames, no circles or badges behind them. The background
> is perfectly uniform pure green everywhere: no shadow, no glow, no gradient, no floor. No green anywhere on the icons. No
> sparkles, no light rays, no gloss, no 3D render look. No text, no letters, no numbers, no people, no animals.

## Дары Бездны (05.12.2026)

Хозяин игры: «нарисуй картинки для даров и сделай сразу после победы их выбор». `public/visuals/icons/gift-<дар>.webp` — шесть
картинок Даров Бездны (`ABYSS.run.gifts`: `charm`, `crit`, `shield`, `energy`, `heal`, `revive`), 192×192: карточки выбора в
итоге победы и на листе (`giftCards` в public/abyss.js), медальоны взятых даров на листе (`giftsHtml`). Номер — `GIFT_V`, дары
с картинкой — `GIFT_ART` (новый дар без картинки показывается молнией `ICON.bolt`).
- Nano Banana Pro, 4:3. Два листа 4×3 по одной заявке, каждый дар — в двух рисунках рядом; взяты первые рисунки: с
  `raw/gifts-1.png` — щит под вуалью, каменная чаша, бабочка из кокона; с `raw/gifts-2.png` — флакон духов, глаз, кристалл с
  крыльями (папка `E:/uwu-trial/scenes/abyss-ui`, уменьшенные листы — `raw/gifts-*-prev.jpg`).
- Образцы — те же, что у значков приёмов: `refs/icons-family-green.jpg` и `refs/dark-chest-green.jpg`. Дар — милость Бездны,
  а не угроза: палитра сундука и ярко-розовый акцент (у приёмов главаря — малиновый).
- Вырезка — `cut_ui.py` из `E:/uwu-trial/scenes/title` с `UI_PUB=E:/uwu-trial/wt-abyss/public/visuals`:
  - `python -I cut_ui.py sheet ../abyss-ui/raw/gifts-1.png 4 3 "-,-,-,-,gift-shield,-,-,-,gift-heal,-,gift-revive,-" 192 1 0.0012`
  - `python -I cut_ui.py sheet ../abyss-ui/raw/gifts-2.png 4 3 "gift-charm,-,gift-crit,-,-,-,gift-energy,-,-,-,-,-" 192 1 0.0012`
- Рисунки тёмные (палитра сундука), поэтому в игре стоят на светлом медальоне с золотым кольцом (`.ab-ga`, блок ABYSS08 в
  конце skin.css); взятый дар на листе — тот же медальон, мельче (`.ab-ga.sm`).

Заявка:
> A sprite sheet of twelve separate small game icons arranged in a neat 4x3 grid (four columns, three rows), each icon centered
> in its own equal cell with wide empty green space around it, on a flat solid pure green (#00FF00) background. Reference 1
> shows icons from the same game set: match their line weight, flat 2D manga sticker style, crisp dark ink outline (#160b2a) of
> varying weight, flat cel colors with simple two-tone shading and light halftone screentone dots exactly. Reference 2 shows the
> reward chest of the Abyss from the same game: these twelve icons are the gifts of the Abyss - blessings the Abyss grants to
> the player's team after a won battle - so they use the chest's palette: deep night indigo and dark violet for the main shapes,
> warm gold for metal and trims, a little pale moonlight lilac for highlights, and exactly one hot-pink accent in each icon.
> They must look precious, elegant, feminine and a little mysterious, never menacing, and stay clean and readable even when very
> small. There are six gifts, each drawn in two different designs side by side. Row 1, left to right: 1) a gift that makes the
> team more charming: an elegant perfume bottle of dark violet glass with a gold crescent-moon stopper and a gold atomizer bulb,
> a small hot-pink heart on its gold label; 2) the same gift in another design: a single dark indigo rose with gold leaves and a
> gold ring on its stem, one hot-pink heart-shaped dewdrop on a petal; 3) a gift that makes dazzling critical hits more
> frequent: one elegant feminine eye with long dark lashes inside a gold almond-shaped frame, a dark violet iris with a small
> four-pointed hot-pink star as the pupil; 4) the same gift in another design: an elegant gold lorgnette (folding opera glasses
> on a handle) with dark violet lenses, a small four-pointed hot-pink star gleaming in one lens. Row 2: 5) a gift that gives a
> shield at the start of every battle: a round dark indigo shield with a gold rim and a hot-pink heart in its center, half
> covered by a sheer dark violet lace veil; 6) the same gift in another design: an open dark violet lace parasol with a gold
> frame, gold tips and a gold handle, a hot-pink bow tied on the handle; 7) a gift that gives one extra Inspiration on the first
> turn: a hot-pink faceted rhombus crystal with two small gold wings, three curved dark violet wind streaks sweeping past it; 8)
> the same gift in another design: a gold lightning bolt wrapped in a swirling dark violet gust of wind, a small hot-pink
> rhombus crystal at its tip. Row 3: 9) a gift that heals the survivors at once: a small round basin of dark basalt stone
> brimming with clear moonlit blue water that spills over the rim in a thin stream, a hot-pink heart-shaped drop leaping above
> it; 10) the same gift in another design: a dark violet crystal ewer with a gold handle and gold rim pouring a thin stream of
> clear moonlit blue water, one hot-pink heart-shaped drop in the stream; 11) a gift that brings the strongest fallen girl back:
> an elegant dark violet butterfly with gold wing veins and two small hot-pink heart spots, rising from a cracked dark cocoon;
> 12) the same gift in another design: a dark violet feather with a gold quill tied with a thin hot-pink ribbon, curving upward.
> Every icon is one single compact object drawn whole, filling about two thirds of its cell, clearly separated from its
> neighbours - no scenes, no backgrounds, no frames, no circles or badges behind them. The background is perfectly uniform pure
> green everywhere: no shadow, no glow, no gradient, no floor. No green anywhere on the icons. No sparkles, no light rays, no
> gloss, no 3D render look. No text, no letters, no numbers, no people, and no animals except the butterfly.

## Картинка победы

`public/visuals/abyss-victory.webp` — шапка итога победы в Бездне (`resultHero` в app.js): та же героиня, что на картинке победы
игры, на краю провала ночью.
- Nano Banana Pro, 16:9. Образцы — картинка победы игры и «остров с провалом».
- Лист `E:/uwu-trial/scenes/abyss-ui/raw/res-win-1.png` → кадр 1280×720 по центру (cover), webp q82.

Заявка:
> Reference 1 is the victory picture from our mobile card game: keep the girl exactly as she is - the same face and happy
> expression, the same long lilac hair with the purple flower and gold tassel ornament, the same purple kimono with gold flowers
> and the gold obi, the same pose (one arm raised high and waving, the other hand holding up a playing card), the same size and
> position on the right side of the picture, the same drawing style. Change only the place around her: she now stands at night
> on the old stone rim at the brink of the Abyss from reference 2 - behind her the dark basalt island in the night sea with its
> vast round hole falling into pitch-black depth, a long white waterfall pouring into the hole and turning to mist, heavy rusty
> iron chains hanging from stone posts on the rim, a deep blue night sky with a big crescent moon, scattered stars and thin
> clouds. Remove the festival: no bunting, no flags, no confetti, no ribbons, no stage curtain. Cool blue moonlight on her and a
> little warm light from an old iron lantern beside her. The left half of the picture is calm open night sky and sea, a little
> darker, with nothing important in it (a big title will be placed there). Same 16:9 framing as reference 1. Style: clean modern
> colored manga illustration, crisp black ink outlines, flat cel colors with simple two-tone shading, fine halftone screentone
> dots, natural colors of a moonlit night. Everything drawn whole and with consistent perspective. No glow effects, no sparkles,
> no magic, no neon. No other people, no text, no letters, no logos, no frame, no border.

## Живые арены и шапки (Kling, 04.12.2026)

Разбор Бездны, пункт 15 — хозяин игры выбрал его вместе с остальными («2 3 5 6 7 10 11 12 13 14 15»), кредиты Kling — этим же
словом. Четыре ролика поверх тех же картинок; в лёгком режиме, при «меньше движения» и экономии трафика — картинка.

| Ролик | Куда | Номер |
| --- | --- | --- |
| `public/battle/abyss-isle.mp4` | арена I–II (`#battle > .stage-video`, `stageLoop` в fx.js) | `ABYSS_LOOP_V` в fx.js |
| `public/battle/abyss-pit.mp4` | арена III–IV | `ABYSS_LOOP_V` |
| `public/visuals/abyss-hero-isle.mp4` | шапка листа и заставки недели, I–II (`data-loop` у `img.ab-art-im`) | `HERO_LOOP_V` в public/abyss.js |
| `public/visuals/abyss-hero-pit.mp4` | шапка листа, III–IV | `HERO_LOOP_V` |

Как сняты (заявки и сборка — `E:/uwu-trial/scenes/abyss-live/prompts.py`; шапка заявки и правила — как у арен 9–13,
`tools/prompts/kling-loops.md`):
- Kling 4.0, image-to-video, картинка — первым и последним кадром: всё, что движется, к концу возвращается на место.
- Арены — кадр 9:16, арена 2:3 целиком с чёрными полосами (как арены 9–13); из ролика — кусок `crop=1080:1620:0:150` →
  1024×1536, crf 8.
- Шапки — кадр 16:9, весь лист Nano Banana (2752×1536, сжат до 1920×1080); из ролика — кусок шапки (тот же, что у картинки)
  → 1200×600.
- Сборка — `python tools/motion-raw.py --still <картинка игры> --clip <кусок> --out <ролик> [--even] --fade 6`: ролик целиком,
  совмещён с картинкой, тон подогнан, петля 115 кадров, 24 к/с, стык наплывом 6 кадров.
- Ровность — по самой подвижной части кадра: Kling в image-to-video держит кадры «через два-три», а замер по всему кадру
  этого не видит (CLAUDE.md, строка островов: «Ровность роликов мерить…»).
  Итог: живых шагов 114 из 114 у арены III–IV, держанных — 5%.

Что движется:
- арена I–II — водопад за дальним краем провала, пена о камни и водоросли внизу слева, фонари, трава, цепи, туман в провале;
- арена III–IV — водопад морской воды посреди дальней стены, слои тумана под краем площадки, фонари на лестнице и столбах,
  цепи сверху, звёзды и края облаков;
- шапка I–II — водопад из провала в море, волны и пена у острова и опор моста, блики луны, фонари моста, водоросли;
- шапка III–IV — водопад в шахте, туман, фонари в туннеле и на лестнице, две цепи, звёзды.

Забраковано: первый дубль арены III–IV (`stage-pit`) — шевелился только далёкий водопад (средний шаг 0,02 из 255): строка
возврата «moves only a little around its own place» держала всё на месте. Второй дубль (`stage-pit2`, он в игре) — движения
крупнее, строка возврата — «keeps moving the whole time and is back exactly where it is». Первая сборка второго дубля держала
кадры (76 из 120 шагов почти стояли) — собрана заново с `--even` (промежуточные кадры по движению).

Звук арен — свой (`AMB['abyss-isle']`, `AMB['abyss-pit']` в public/sound.js, пункт 13): I–II — ночное море и ветер у края,
низкий гул из провала, изредка лязг цепей или колокол из глубины; III–IV — шум водопада, гул шахты, чаще цепи, реже колокол
или глухой удар снизу.
