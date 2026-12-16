# Заставка загрузки — новый арт (19.11.2026)

Хозяин игры прислал снимок заставки (`#splash` в index.html): «перегень этот экран в нано банане сделай стилевее и красивее чтоб вминало пользователей».

Что на экране кодом и не меняется: логотип (`visuals/logo.webp`, у английской — `logo-mark.webp`), подпись, полоса загрузки, рамка, лепестки (`fx.css`, блок «заставка загрузки»). Меняется арт `visuals/splash/art.webp`; волосы на нём шевелит `public/splash.js` (WebGL) по зонам `HAIR` в долях картинки — после замены перемерить.

Генерация — Nano Banana Pro на higgsfield.ai (Unlimited, 2K), 9:16: на телефоне прежний 2:3 срезался по бокам на 15% с каждой стороны, 9:16 — на 9%. Скрипты и заявки — `E:\uwu-trial\scenes\splash\prompts.py` (`--js` — строка очереди для `site-batch.js`).

Образцы:
1. прежний арт заставки — героиня: лицо, сиреневые волнистые волосы, большой фиолетовый цветок с золотыми кистями, золотые прямоугольные серьги, тёмное фиолетовое кимоно с золотыми цветами;
2. арена сакуры (`public/battle/sakura.webp`, рисовка островов 14.11: ровная тушь, плоский цвет, лёгкий скринтон) — только рисовка;
3. рубашка Mythic (`visuals/back-mythic.webp`) — как выглядят карты в кадре.

Героиня — та же, что у проводницы и у карты «Основательница»: взрослая, чувственно, без откровенного.

## Общие части заявки

```
HEROINE: Draw exactly the same woman as in reference 1: the same face and violet eyes, the same very long wavy lilac hair, the same big purple flower hair ornament with golden tassels, the same golden rectangular earrings, the same dark purple kimono with a golden flower pattern slipping off both bare shoulders, with the same deep neckline - elegant, sensual and adult, not explicit, no nudity. She is an adult woman in her mid-twenties, the hostess and the face of the card game. Skin: warm light skin tone with pink blush and violet-tinted screentone shadows, never paper-white or grey.

STYLE: Art style: a premium key visual for a mobile anime card game, drawn in the art style of reference 2: a detailed colored manga illustration with crisp even black ink linework, flat cel colors with soft two-tone shading and fine halftone screentone, rich but harmonious colors. Reference 2 is a style reference only: do not copy its place or its objects. Palette: a deep indigo and violet night with lilac, hot pink and warm gold accents. A dramatic, stylish, breathtaking composition with clear depth - a foreground, the heroine, a far background.

CARDS: Every playing card in the picture is seen from the back and looks like the card in reference 3: a hot pink card back with a thin gold border and a big gold four-point star inside a gold circle, no text on the cards.

LAYOUT: Vertical 9:16 full-screen loading screen for a phone. Her face and upper body are in the upper half of the picture, near the center; the lower 40% of the picture is a calm, darker and simple area (still night water, soft mist, reflections) with nothing important in it, because the game logo and a loading bar will be placed there. Keep her head, hands and the main shapes away from the left and right edges: the sides get cropped on narrow phones. No 3D render look, no glossy plastic shine, no lens flares, no bloom, no text, no letters, no logos, no watermark, no border, no frame.
```

Заявка = HEROINE + STYLE + сцена + CARDS + LAYOUT, одним абзацем.

## Сцены (первый заход — четыре варианта)

- `splash-recline` — как было, но богаче: полулёжа на складках кимоно, подбородок на руке, луна во всё небо, пагода и водопад справа, две карты на шёлке, озеро с лунной дорожкой.
- `splash-wind` — по пояс на фоне огромной луны, оборачивается через плечо; ветер слева раздувает волосы и рукава, шесть карт и лепестки — спиралью вокруг неё; внизу озеро, крыши пагод.
- `splash-fan` — крупно, чуть снизу: веер из пяти карт у губ, взгляд поверх карт; луна с веткой сакуры; ниже пояса — складки кимоно и ночное озеро.
- `splash-torii` — сидит на верхней балке огромных тории в озере, нога на ногу, разрез кимоно; карта у губ, подмигивает; карты и лепестки падают мимо ворот; фонарики на воде.

Итог первого захода: в рисовке арены всё вышло мягче и холоднее прежнего (серо-синяя ночь), у прежней заставки удар сильнее; `splash-recline` почти повторил старый кадр.

## Второй заход: рубашка Ван-Писа и смелая рисовка

Хозяин игры по первому заходу: «дай ей эту обложку ток для эпика фиол» — карты у неё — наша рубашка Ван-Писа, эпическая (`visuals/back-onepiece-epic.webp`), как у проводницы ([guide-redraw.md](guide-redraw.md)).

Карты в заявке:

```
CARD_OP: Every playing card in the picture is seen from the back and must look exactly like the card in reference 2: a violet and cream picture of a pirate sailing ship on a rough sea under huge clouds, a violet frame with a wavy lower edge and a tiny handwritten sign in the upper left corner. Copy that card design faithfully; it is the only place where lettering is allowed.
```

Правка готовой картинки (образец 1 — картинка первого захода, 2 — рубашка) — меняются только карты:

```
Edit reference 1. Keep everything else exactly as it is: the woman, her face, expression, pose and hands, her hair, the kimono, the moon, the background, the colors, the composition and the art style. Change only the playing cards: every playing card in the picture must now show the card back from reference 2 instead of the pink card back - a violet and cream picture of a pirate sailing ship on a rough sea under huge clouds, a violet frame with a wavy lower edge and a tiny handwritten sign in the upper left corner. Copy that card design faithfully on every card, drawn in the same manga style as the rest of the picture. Keep each card in the same place, size and angle. No other text, no letters, no logos, no watermark.
```

Смелая рисовка (образец 1 — прежняя заставка и для героини, и для рисовки; 2 — рубашка) — вместо STYLE:

```
STYLE2: Art style: exactly the art style of reference 1, but even more striking and refined: a bold flat 2D manga illustration with confident crisp black ink linework, dense fine halftone screentone and a rich duotone night palette of deep violet, magenta and hot pink with warm gold accents; strong contrast and a dramatic backlight from the moon that rims her hair and shoulders with pale pink light. A breathtaking, stylish key visual for a mobile anime card game.
```

- `splash-wind2-op` — как `splash-wind`, но смотрит прямо на зрителя, карт четыре, без завихрений (`No swirl lines, no motion trails, no speed-line effects around the cards.`);
- `splash-fan2-op` — веер у подбородка, губы видны, лукавая улыбка;
- `splash-fan1-op`, `splash-wind1-op`, `splash-torii1-op` — правки картинок первого захода.

Готовые файлы — `E:\uwu-trial\scenes\splash\raw\`, сравнение на макете телефона (`mock.py`: логотип, подпись, полоса, затемнение — как в fx.css) — `mock-r2.jpg`.

## Третий заход: в веере Ван-Пис и «Пила»

Хозяин игры: «сделай 2 карты ванписа и 2 пилы которые мы сделали тоже эпика» — в веер `splash-fan2-op` (вариант 2) две рубашки Ван-Писа и две рубашки «Человека-бензопилы» (`E:\uwu-trial\scenes\csm-cover\back-csm-epic.png`, 19.11.2026, в игре её ещё нет). Образцы: 1 — картинка с веером, 2 — рубашка Ван-Писа, 3 — рубашка «Пилы».

Фильтр Higgsfield: заявка, где рубашка «Пилы» описана словами («парень с бензопилой на перилах, женщина с поднятыми руками, ещё одна вниз головой»), трижды вернулась `nsfw` (плитка молча пропадает; статус — MCP `jobs_wait`). Та же правка, где карта только «как на образце», прошла с первого раза:

```
Edit reference 1. Keep everything else exactly as it is: the woman, her face, expression, pose and hands, her hair, the kimono, the moon, the background, the colors, the composition and the art style. Change only the four playing cards in her fan: they are four card backs of two different designs. Counting from left to right, the 1st and the 3rd card look exactly like the card in reference 2, and the 2nd and the 4th card (the 4th is the front card on top of the fan) look exactly like the card in reference 3. Copy both card designs faithfully, in the same violet duotone, drawn in the same manga style as the rest of the picture. Keep each card in the same place, size and angle. No other text, no letters, no logos, no watermark.
```

## Четвёртый заход: Ван-Пис, Наруто, Магическая битва и «Пила» (20.11.2026)

Хозяин игры: «дай основательнице с экрана загрузки обложки карт ван писа наруто магической битвы и пилы эпики». Рубашки — эпические: Ван-Пис из игры, Наруто, Магическая битва и «Пила» — новые со своими обводками (`E:\uwu-trial\scenes\verse-backs`, `tools/prompts/verse-backs.md`).

- Правка с четырьмя рубашками сразу (образцы: заставка + 4 рубашки) — оба прогона `nsfw`: образец «Пилы» рядом с героиней фильтр не пропускает, даже без описания словами.
- «Оставь переднюю карту, поменяй три остальные» (без образца «Пилы») — генератор менял все четыре: спереди вставала Магическая битва или смесь Резе с храмом.
- Сработало: основа — прежний веер (Ван-Пис, «Пила», Ван-Пис, «Пила» спереди), «крайние карты не трогать, две средние — как образцы 2 и 3» (Наруто, Магическая битва). Из двух прогонов «Пила» спереди осталась в одном — `raw/splash-mid2-1.png`; он и стоит (`?v=3`).
- Точечная замена одной второй карты на Наруто (чтобы лучше читались лица Хокаге) портила третью — обе становились Наруто; не взято.
- Правка Nano Banana перерисовывает картинку целиком, линии сдвигаются на несколько пикселей — вклеить карту из прежнего варианта без шва нельзя.

## Что стоит в игре

- `visuals/splash/art.webp` — `raw/splash-mid2-1.png` (1536×2752; до 20.11 — `splash-fan2-mix2-1.png`), уменьшен до 1152×2064, webp q80 — 190 КБ (прежний 2:3 — 423 КБ: плавная заливка жмётся лучше плотного скринтона). Адрес с `?v=3` — в index.html (preload и `<img>`, размеры 1152×2064) и в fx.css (размытый фон широкого окна): новая картинка — новый `?v=` во всех трёх местах, без версии она лежит в кэше до недели.
- `HAIR` в `splash.js` перемерены: длинные пряди слева ниже плеча и край волос справа от лица; лицо и карты не шевелятся (замер двух кадров).
- Широкое окно (`min-aspect-ratio: 4/5`, fx.css): арт — столбец во всю высоту с растворёнными краями, по бокам тот же арт размыт и притушен (`#splash::before`, кусок с луной — `50% 0%`). Раньше 9:16 раздувался по ширине окна, и логотип ложился ей на губы. Холст живого арта берёт свой размер (`cv.getBoundingClientRect()`), а не всей заставки.
- Снимки — `E:\uwu-trial\scenes\splash\splash-phone-ru-en.jpg`, `splash-wide.jpg` (проверочный сервер 8806 с пустой базой, Edge headless, app.js не грузится — заставка не уходит: `scratchpad/splash/shot_splash.py`).
