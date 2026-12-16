# Шапка «Кузня осколков» (вкладка «Перековка»)

17.11.2026, хозяин игры: «сгень в банане сюда новую» — про шапку перековки. До этого шапка показывала полосу из
`visuals/forge-smithy.webp` (2:3, плоская манга 07.11) — она осталась фоном сцены перековки (`.fg-wrap` в visuals.css).

## Как снято

Nano Banana Pro на higgsfield.ai (Unlimited), 21:9, 2K, четыре варианта. Образцы по порядку:

1. театр «vs» широкой полосой (`ref-theater-wide.jpg`) — рисовка и палитра («наш новый стиль»);
2. прежняя кузня (`forge-smithy.webp`) — что в ней стоит.

Выбран вариант с дворцом театра (`hero-b1`). Исходники, все варианты и скрипты — `E:\uwu-trial\scenes\forge-hero`
(`prep.py` — лист сравнения с обрезкой под шапку, `export.py` — в игру).

```
Reference 1 is the STYLE: draw exactly in the colour-manga style of this theater stage - confident hand-inked linework in dark indigo, rich detail, flat colours with soft screentone shading, royal purple and gold palette with pink and cyan accent light, warm magical atmosphere. Reference 2 is the CONTENT: our crystal smithy - wooden shelves with glass jars full of coloured crystal shards, a black iron anvil with a big faceted pink crystal on it, an arched stone forge with fire, a hammer and tongs on the wall, a black cauldron with glowing teal liquid. Redraw this smithy as a NEW wide panoramic interior in the style of reference 1 (do not copy the flat look of reference 2). Composition - a wide header banner; the game prints a white title over the LEFT side and along the BOTTOM edge. Left 40%: calm and darker - purple stone wall with gold-trimmed wooden shelves holding glass jars of crystal shards in five colours (silver-white, blue, violet, gold, pink); no bright light and no big objects there. Centre-right: the hero - a heavy black iron anvil with gold trim; on it a large faceted pink crystal shard glowing softly, a few small inked sparks and tiny crystal splinters flying up; behind it an arched stone forge with warm orange fire. Far right: a black iron cauldron with bubbling glowing teal liquid on a stone block, hammer and tongs hanging above it. Keep every important object inside the middle band of the picture; the top 15% is dark vaulted ceiling, the bottom 20% is dark stone floor in shadow. The smithy belongs to the same palace as our theater: purple velvet drapes with gold tassels pulled aside at the far left and far right edges, gold filigree on the forge arch and shelves, a warm chandelier glow high above. Lighting: warm orange glow from the forge, pink glow from the crystal, cyan glow from the cauldron, deep purple shadows. No people, no characters, no text, no letters, no numbers, no logos, no watermark. Avoid 3D-render look, glossy plastic, airbrushed blur, lens flares, sparkle spam, sakura petals.
```

Без фразы про дворец (без штор и люстры) — вариант `hero-a1`: та же кузня без театра, тоже годится.

## Уроки

- «Keep every important object inside the middle band» генератор в двух вариантах из четырёх понял буквально:
  нарисовал светлую полосу поперёк кадра с тёмными полосами сверху и снизу (края видны в шапке). В следующий раз эту
  фразу не писать — середину выбирать обрезкой.
- Переносы строк в заявке скрипт очереди на сайте не пропускает: поле считает их иначе, сверка длины не сходится
  («NOT STARTED»). Заявка — одним абзацем.

## В игре

`python -I export.py hero-b1 0.10 0.95 1200 76`: срезаны потолок и пол, 1200 px (шапка на телефоне ×3 — до 1 206 px),
webp q76, 82 КБ. Шапка (visuals.css `.forge-hero`): картинка `center 55% / cover`, затемнение слева (текст) и снизу;
подзаголовок — две короткие строки (`max-width: 12.5em` в skin.css), чтобы кристалл на наковальне не уходил под текст
ни на 360 px, ни на компьютере. Перерисовал картинку — проверь, где кристалл, на 360, 390, 430 и в окне компьютера.

## Шапка окна 2 → 1 и фон сцены (второй разбор «Перековки», 17.11.2026)

Хозяин игры выбрал «Все пункты», среди них — перерисовать в том же дворце картинку окна 2 → 1 (`visuals/forge-sheet.webp`,
котёл: два осколка внутрь, один наружу) и фон сцены перековки (`visuals/forge-smithy.webp`, 2:3, `.fg-wrap`). Образец —
выбранная шапка `hero-b1` (рисовка и место); у окна вторым образцом — старая картинка с котлом (сама идея). Варианты —
`sheet-1/2`, `scene-1/2` в `E:\uwu-trial\scenes\forge-hero`; выбраны `sheet-1` (у `sheet-2` слева нарисована рамка — с текстом
не совпала бы) и `scene-1`.

Окно, 21:9 → 1200 px, webp q78, `forge-sheet.webp?v=3`, кадр `72% 28%` (на компьютере окно шире — кристалл срезался):

```
Reference 1 is the STYLE and the place: our crystal smithy inside the theater palace - colour-manga linework in dark indigo, screentone shading, royal purple and gold palette with pink and cyan accent light, velvet drapes with gold tassels, gold filigree, purple stone. Reference 2 is the IDEA of this picture: a cauldron where two shards go in and one shard comes out. Draw a NEW wide banner for the header of the forge window in the style of reference 1 (do not copy the flat look of reference 2): a black iron cauldron with gold trim on a stone hearth with warm orange fire under it, bubbling glowing teal liquid; two small grey-lilac crystal shards falling INTO the cauldron from the upper left; one larger glowing pink faceted crystal rising OUT of the cauldron to the upper right, with a few small inked sparks - clearly two shards in, one shard out. Place the cauldron and the crystals in the RIGHT half of the picture; the LEFT half is a calm darker purple stone wall with a little gold filigree, because white title text sits there. A purple velvet drape with gold tassels at the far right edge, hammer and tongs hanging on the wall. No people, no characters, no text, no letters, no numbers, no logos, no watermark. Avoid 3D-render look, glossy plastic, airbrushed blur, lens flares, sparkle spam, sakura petals.
```

Сцена, 2:3 → 960 px, webp q72, `forge-smithy.webp?v=3` (сцена сильно затемнена — середину закрывает карта):

```
Reference 1 is our smithy banner - the STYLE and the place: the purple-stone crystal smithy inside the theater palace with velvet drapes and gold tassels, gold filigree, glass jars of coloured crystal shards on shelves, a heavy black anvil with a glowing pink crystal, an arched stone forge with fire, a black cauldron with glowing teal liquid, hammer and tongs, colour-manga linework in dark indigo, screentone shading, royal purple and gold palette with pink and cyan accent light. Draw the SAME smithy in the style of reference 1 as a tall vertical full-screen background for a reward scene. Composition: the arched stone forge with warm orange fire stands in the centre of the picture, framed by gold filigree, and the centre stays open and calm because a big card will be shown over it; tall shelves with crystal jars run up the left and right walls; purple velvet drapes with gold tassels hang at the top left and top right corners; the anvil with the pink crystal stands at the lower left, the cauldron with glowing teal liquid at the lower right; a dark stone floor at the bottom and a dark vaulted ceiling with a warm chandelier glow at the top. No people, no characters, no text, no letters, no numbers, no logos, no watermark. Avoid 3D-render look, glossy plastic, airbrushed blur, lens flares, sparkle spam, sakura petals.
```

Урок: образец, загруженный за 40 минут до заявки и с тех пор не использованный, из окна загрузок уже выпал (старая кузня —
«missing»); сцена ушла с одним образцом — шапки `hero-b1` хватило.
