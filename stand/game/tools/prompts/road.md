# Путь наград — картинки (26.11.2026)

Хозяин игры: «давай путь наград стилистически красивно оформим задизайним как надо и нарисуем в нано банане где это надо»;
по ходу — «на получено можем другой значок сделать и подставку давай кастомную к каждому острову», «и рамки острова и наград
кастомные для каждой арены», «давай сначала для 9-12 островов новые сделаем с грамотным промтом под наш стиль в нано банане»
(острова 9–13 — `islands-2026-11-26.md`).

Всё — Nano Banana Pro на higgsfield.ai с Unlimited, 2K, по одной заявке-абзацу. Образцы — только то, что уже лежит на сайте
(вкладки Uploads и Generations окна References): новая загрузка открывает окно соглашения, его без слова хозяина игры не
подтверждаем. Исходники, листы и нарезка — `E:\uwu-trial\scenes\road` (`raw/`, `islands/`, `out/`, скрипты `cut_*.py`,
`make_*.py`). В игре — `public/visuals/road/*.webp`, стили — блок ROAD27 в конце `public/skin.css`.

## Общие куски (лист рам, 16:9)

Образцы: табло битвы гильдий (`war-board`, рисовка золота и бархата) и лист плашек титулов на зелёном (вид вырезки).

> A sprite sheet of four separate decorative interface pieces for a mobile anime card game, laid out on a flat solid pure
> green (#00FF00) background; the whole background is bright green, not white, and the empty opening inside the big frame is
> the same bright green. Reference image 1 shows this game's palace-theatre art: match its rendering exactly - hand-inked dark
> violet outlines with varying line weight, flat colours, light screentone dot shading, warm polished gold with simple engraved
> scrolls, plum velvet. … Top half: one wide landscape picture frame … four ornate corner pieces (small curled scrolls and one
> tiny pink heart-shaped gem in each corner); between the corners the four sides are perfectly straight plain gold moulding of
> even thickness with no ornaments in the middle, so the sides can be stretched … Bottom row: one small upright frame … inside
> filled with flat deep plum velvet …; one long horizontal empty name plaque of polished gold … completely blank; one short
> hot-pink satin ribbon banner … completely blank. … No text, no letters, no numbers, no people.

Взят первый лист. Из него: `plate.webp` — табличка с номером и названием острова (border-image, концы не тянутся),
`ribbon.webp` — лента «Ты здесь», `frame.webp` и `card.webp` — общие рама и рамка награды (остров без своего набора).
Нарезка — `cut_frames.py`, размеры и печатная тень тушью (запечена в картинку: фильтр на 90 плитках дороже) — `make_web.py`.

## Ламбрекен и огни (21:9)

Первая заявка — «шесть складок во всю ширину» — дала четыре глубокие складки и сцену из второго образца внизу: на телефоне
или крошечные огни, или занавес на полэкрана. Вторая (образцы: табло битвы, лист плашек) — «a long thin … valance strip …
its total height is only one quarter of the picture height … a thin straight dark plum beam with one row of eighteen small
round warm marquee light bulbs … exactly three wide shallow swags … one small gold tassel at each meeting point» — снова со
сценой внизу (отрезана). Из неё: `swags.webp` — три складки (висят над вершиной пути) и брус с огнями (ровно 16 шагов огней, стоял под шапкой и
над полосой кнопок; хозяин игры: «и ленту убери» — убран вместе с картинкой). Нарезка — `cut_valance.py`.

## Медальон «Ты здесь» (1:1)

Лист из четырёх: кольцо с завитками и сердцем, с бантом, с короной, с лавром — у всех острие вправо, середина пустая
(«the empty round middle of every medallion is the same bright green»). Взят первый (завитки и сердце — как у рам).
`me.webp`, ава ложится в середину кольца (доли — в комментарии `cut_valance.py`).

## «Получено» — общая печать (1:1)

Розетку заданий (`icons/task-done`) хозяин игры попросил заменить. Лист из четырёх: сургучная печать с сердцем и галочкой,
открытая пустая коробка-подарок, золотое сердце с галочкой, надорванный театральный билет. Взята печать (`got.webp`) — к
ней подходит отклик «штампом»; остальные — `scenes/road/out/got-*.png`, заменить — `cut_got.py box|heart|ticket`.

## Наборы островов (16:9, на каждый остров свой лист)

Рама картинки острова, рамка награды и подставка плитки — в природных цветах острова. Описание острова — словами
(`__ISL` в скрипте страницы: место, цвета, материал багета, украшения углов, середина рамки награды, подставка). Образец —
набор Острова новичков (раскладка листа). Заявка:

> A sprite sheet of three separate decorative interface pieces for one island of a mobile anime card game … Reference image
> 1 shows the pieces of the same set made for another island: match exactly their layout on the sheet, sizes, proportions and
> straight-on front view (but the stand must be one solid block), and change materials, colours and decorations to this
> island. This set is for {остров}: {место}. Use the island's own natural colours ({цвета}), not violet and not plain gold.
> Top half … one wide landscape picture frame about four times as wide as tall, made of {багет}; its four corner pieces are
> decorated with {углы}; between the corners the four sides are perfectly straight plain moulding … Bottom row, left: one small
> upright frame … its inside filled with {середина} … Bottom row, right: one low wide display stand (a podium) … made of
> {подставка}; it is one solid block: its top is a solid flat surface of the same material, plain and uncluttered (not a hole,
> nothing green inside the stand) … Style: clean modern colored manga game art, crisp dark ink outlines with varying line weight,
> flat cel colours with simple two-tone shading, fine halftone screentone dots, vivid natural colours … No text, no letters, no
> numbers, no people.

Забраковано:
- первая подставка новичков — плита-рамка с дырой («flat top surface is clear and empty» генератор понял как «пустая»); в
  заявке теперь «one solid block … not a hole»;
- картинка острова образцом (пляж, сакура): генератор рисует сам остров внутри рамы — даже с «IMPORTANT: the inside of the big
  frame stays completely empty». Острова без образца-картинки, мотивы — словами.

Нарезка — `cut_set.py <остров> <лист>`, сборка — `make_sets.py [острова]`: у всех рам просвет начинается на 54 точках
картинки (масштаб под толщину багета), срез border-image — по размеру угла (у каждого острова свой), из рамы остаются углы и
короткие прямые участки; рамка награды — 242 × 291 + печатная тень; подставка — вписана в 720 × 176 по нижнему краю. Скрипт
сам пишет правила в кусок ROAD27-SETS skin.css (рама, рамка награды, тёмный текст у светлых рамок) и список островов с
подставками в `road.js` (`STANDS`).

## «Получено» и замки у каждого острова (1:1)

Хозяин игры: «и значок получения тоже для каждого свой», «и замочки». Четыре листа: «получено» и замки для островов 1–9 (3x3),
потом для 10–13 (2x2, образец — лист 1–9 из Generations). Каждая печать — в материале и мотивах острова с крупной белой
галочкой в тонком контуре; каждый замок — закрытая дужка и скважина-сердечко, как у прежнего `icons/lock.webp`.

> A sprite sheet of nine separate small game icons arranged in a 3x3 grid on a flat solid pure green (#00FF00) background …
> Every icon is a 'reward received' badge for one island of the game, in that island's own natural colours and motifs, and
> every badge has one bold white check mark with a thin dark outline in its middle, clearly readable at a small size …
> Row 1, left to right: Rookie Island - a round badge of warm honey wood with a pink wildflower and two green leaves; Beach - a
> pink-and-cream scallop seashell; Neon City - a dark chrome badge with a glowing hot-pink neon rim. Row 2: Sakura - a
> vermilion-red round hanko seal shaped like a five-petal sakura blossom; Ice Palace - a pale blue ice crystal medallion …;
> Desert Oasis - a carved sandstone medallion with a gold geometric rim and a small turquoise gem. Row 3: Sky Island - a soft
> white cloud badge with two small white feathered wings …; Olympus of Beauty - a white marble medallion inside a small gold
> laurel wreath with a red rose; Inferno - a black obsidian seal with glowing orange lava cracks and two small curved bone horns.

Замки — так же («Every icon is a closed padlock that means 'this reward is still locked' … a closed rounded shackle and a
heart-shaped keyhole …»), мотивы те же. Листы 10–13 генератор оба раза разложил сеткой 3x3 с повторами и копиями образца —
нужные клетки выбраны в `cut_marks.py` (`SHEETS`). Кусок у края клетки — из соседней клетки листа (кончик крыла облачка
заходил к Олимпу) — отбрасывается. В игре: `<остров>-got.webp` и `<остров>-lock.webp` (160 px), список островов — `MARKS` в
road.js (его пишет `cut_marks.py`).
