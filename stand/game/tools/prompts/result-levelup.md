# Итог боя и «Новый уровень»

15.11.2026, хозяин игры про итог боя: «экран победы и поражения надо полностью перерисовать в новом стиле, сделать лучше анимацию через килинг, убрать статичное свечение, оформить приятно»; про сцену нового уровня: «и это тоже привести к новому стилю, оформить лучше и красивее, анимацию с фона сделать лучше, приятнее, если нужно — использовать хайгсфилд».

## Что в игре

- Шапка итога боя (`resultHero` в app.js): `visuals/result-victory|defeat.webp` (1280×720) и поверх ролик-петля `.mp4` (`data-loop`, `liveLoops` в fx.js). Победа — проводница в рисовке островов прыгает и машет на празднике у моря, в руке маленькая карта с нашей рубашкой; поражение — сидит на краю сцены в сумерках, прижимает карту, храбро улыбается. Вращающиеся лучи и свечение за надписью «Победа» убраны (`.rs.win .result-art::after`, `.result:has(.big.win)::before`, свечение `.result .big.win`), надпись и причина итога — на тёмной плашке (конец skin.css).
- «Новый уровень» (`levelUp` в fx.js, класс `lv-new`): во весь экран фон `visuals/levelup/bg.webp` (вечер над морем, облака, звёзды, острова внизу, середина пустая под значок), поверх — салюты и небесные фонарики (`lvSky`, ниже); прежние фиолетовые лучи `.ul-rays` и аура `.lv-aura` сняты, звезда, число и подписи — с контуром тушью. Версии — `LV_BG_V` (фон) и `LV_SKY_V` (салюты и фонарики). При «меньше движения» сцены нет вовсе (`reduced`).
- Значок уровня — звезда с крыльями (`visuals/profile/level-big.webp` 440×412 и `level.webp` 192×180, `?v=2`; стоит ещё в карточке тянки, окне уровня и сезоне). Хозяин игры: «сам значок звездочки с крыльями перерисуй в нано банане». Nano Banana Pro по прежнему значку (тот же силуэт: крылья в стороны, значок чуть шире высоты) на зелёном, вырезан и вписан в ту же рамку, что прежний (92% ширины, 71,6% высоты, по центру), — раскладка нигде не сдвинулась. Число в сцене: «цифру в звезде ниже опусти», потом «ты ниже сделал и можно чуть меньше цифру саму» — центр звезды на 53% высоты значка, число `top: 50%` (середина строки; закрашенная часть цифр садится ниже), размер `clamp(40px, 12.5vw, 54px)`; в карточке тянки — `margin-top: 20%`.
- 16.11.2026 вечером («перерисуй в нано банане на что-то получше и центрируй цифру внутри», «Да, везде», «можно побольше цифру сделать») звезда с крыльями заменена медальоном набора — `visuals/icons/level-lg.webp` (сцена, окно «Твой уровень») и `level.webp` (мелкие места): лист `card-b` в `scenes/title/prompts.py`, вырезка `cut_ui.py level` — середина пустой площадки в центре картинки; число — M PLUS Rounded 1c 900, кегль по числу знаков (skin.css, «Число уровня в медальоне»).

## Картинки

Nano Banana Pro на сайте Higgsfield (безлимит), 2K. Образцы: проводница в новой рисовке (`guide-redraw.md`), наша рубашка карты Ван-Писа и одна арена острова (только рисовка). Победа и поражение — 16:9, проводница справа, левые 55% спокойные (там надпись); уровень — 9:16.

Карта в руке у победы: в первой картинке она была почти с голову — хозяин игры: «большая карта у нее получилась»; во второй заявке размер сказан отдельной фразой («about as big as her palm — much smaller than her face»), но карта осталась крупной. Помогает только правка готовой картинки: «оставь всё как есть, измени одну карту» — сначала вдвое (высота с ладонь), потом, после «карту можно ещё поменьше», ещё до 60%: меньше открытой ладони. Руки после каждой правки — проверить вблизи (пять пальцев, карта лежит в пальцах).

### Победа

```
Wide 16:9 banner illustration for the victory screen of a mobile card game. On the right side the woman from the first reference image celebrates a win: she jumps with joy, one arm raised high in a cheerful wave, the other hand holding the playing card at shoulder height, a big happy open smile and bright happy eyes. The card is a normal small playing card, about as big as her palm - much smaller than her face. She is drawn from the hips up and takes the right 40% of the picture. Behind her: a sunny festive stage by the sea - a red-and-gold striped stage curtain at the far right edge, a bright blue sky with soft white outlined clouds, a string of small colorful bunting flags across the top, confetti and golden streamers falling. The left 55% of the picture is calm and uncluttered - open sky with a few flags and confetti - a title will be placed there. She must stay exactly the same person as in the first reference image: the same face, the same very long wavy lilac hair, the same big purple flower hair ornament with golden tassels, the same golden earrings, the same purple kimono with a golden flower pattern worn off the shoulders. The playing card in her hand is shown with its back to the viewer and must look exactly like the card in the second reference image: a violet and cream picture of a pirate sailing ship on a rough sea under huge clouds, a violet frame, a wavy lower edge and a tiny handwritten sign in the upper left corner. Copy that card design faithfully; it is the only place where lettering is allowed. Her hands are drawn carefully and anatomically correct: exactly five fingers on each hand, clearly separated fingers with clean ink outlines, no blurred, smudged, merged, missing or extra fingers. The card really rests in her hand - her fingers hold it, it does not float. Art style of the third reference image: clean modern colored manga illustration with crisp even black ink outlines, flat cel colors with simple two-tone shading and fine halftone screentone dots, vivid natural colors, richly detailed but neat. The third image is a style reference only: do not copy its scenery or objects. No glow, no light rays, no spotlights, no lens flares, no sparkle halos, no text, no letters, no logos, no UI, no border, no frame. Elegant and tasteful; she is an adult woman.
```

### Поражение

```
Wide 16:9 banner illustration for the defeat screen of a mobile card game. On the right side the woman from the first reference image sits on the edge of an empty wooden stage, hugging the playing card to her chest with both hands, a little pout and slightly teary eyes but a brave small smile, as if saying that next time we will win. She is drawn from the knees up and takes the right 40% of the picture. Behind her: a calm evening by the sea - a soft dusk sky in blue and violet with the first stars and a thin crescent moon, a lowered dark-red stage curtain at the far right edge, a few cherry blossom petals drifting. The left 55% of the picture is calm and uncluttered - open dusk sky - a title will be placed there. She must stay exactly the same person as in the first reference image: the same face, the same very long wavy lilac hair, the same big purple flower hair ornament with golden tassels, the same golden earrings, the same purple kimono with a golden flower pattern worn off the shoulders. The playing card in her hand is shown with its back to the viewer and must look exactly like the card in the second reference image: a violet and cream picture of a pirate sailing ship on a rough sea under huge clouds, a violet frame, a wavy lower edge and a tiny handwritten sign in the upper left corner. Copy that card design faithfully; it is the only place where lettering is allowed. Her hands are drawn carefully and anatomically correct: exactly five fingers on each hand, clearly separated fingers with clean ink outlines, no blurred, smudged, merged, missing or extra fingers. The card really rests in her hand - her fingers hold it, it does not float. Art style of the third reference image: clean modern colored manga illustration with crisp even black ink outlines, flat cel colors with simple two-tone shading and fine halftone screentone dots, vivid natural colors, richly detailed but neat. The third image is a style reference only: do not copy its scenery or objects. No glow, no light rays, no spotlights, no lens flares, no sparkle halos, no text, no letters, no logos, no UI, no border, no frame. Elegant and tasteful; she is an adult woman.
```

### Новый уровень

```
Vertical 9:16 full-screen celebration background for the level-up scene of a mobile card game. A festive evening sky over a calm sea with a small archipelago of green islands at the very bottom: big colorful fireworks bloom in the upper part of the sky in pink, gold and cyan, drawn as clean ink-outlined bursts of dots and petals; dozens of warm-lit paper sky lanterns rise from the islands into the sky at different distances; soft outlined clouds and the first stars. The middle of the picture, from 30% to 65% of its height, is calm open sky with only a few small distant lanterns - a big badge and a title will be placed there. Colors: warm sunset orange and pink near the horizon turning into deep violet and blue at the top. Art style of the reference images: clean modern colored manga background illustration, crisp black ink outlines, flat cel colors with simple two-tone shading, fine halftone screentone dots; they are style references only, do not copy their objects. No glow halos, no light rays, no lens flares, no people, no characters, no animals, no text, no letters, no logos, no border, no frame.
```

Последняя правка победы (образец — предыдущая картинка):

```
Edit the reference image. Keep the whole picture exactly the same - the woman, her pose, face, hair, kimono, hands, the curtain, the flags, the confetti, the sky, the composition, the colors and the drawing style - and change only the playing card in her hand: make it smaller again, about 60 percent of its current height and width, so it is clearly smaller than her open hand - a small playing card held between her thumb and fingers. The card keeps the same design: a violet frame and a picture of a sailing ship on a rough sea. Her fingers still hold it naturally, exactly five fingers. Do not change anything else and do not add anything.
```

## Ролики

Kling 4.0, image-to-video по картинке, 720p, 5 с. У победы и поражения первый и последний кадр — та же картинка (`start_image` = `end_image`): петля проводницы замыкается сама, без наплыва (наплыв на прыгающей фигуре дал бы двойника). Повторы кадров Kling (у победы 80 из 120) убирает SVFI (D3, ×8), из него 30 к/с; петля в игру — `tools/motion-raw.py` по всему кадру: победа `--crf 24 --fade 12` (1,8 МБ: конфетти по всему кадру), поражение 24 к/с без SVFI (повторов мало; с 16.11.2026 — кольцо из 40 настоящих поз и `--even`, ниже), уровень `--crf 23 --fade 30` (фонарики к концу ролика выше, чем в начале: короткий наплыв читался бы рывком). Сменил картинку — подними `?v=` у неё и у ролика (`resultHero` в app.js, `LV_BG_V` в fx.js).

Фон уровня, вторая сборка (хозяин игры: «у фона на левел апе качество хуйня», «у тебя есть топаз»): ролик был 720×1280 и на экране телефона растягивался. Теперь после SVFI — Topaz Video из командной строки (`hq/topaz_up.py` у Claude: ffmpeg Топаза, `tvai_up`, модель Gaia HQ `ghq-5` — из трёх опробованных (ещё Proteus `prob-4` и Artemis HQ `ahq-12`) у неё самые чистые линии туши, Proteus смазывал скринтон). Topaz отдаёт ×2 (1440×2560) — уменьшено до 1080×1920, картинка под роликом — тоже 1080×1920 из исходника 2K (webp q90). Петля `--crf 23 --fade 30`: 2,4 МБ (CRF 21 — 3,2 МБ, на глаз не отличить). `LV_BG_V = 2`.

### Победа

```
Animate this illustration as a looping victory banner for an anime card game. Preserve the illustration exactly: the same character, face, hair, kimono, the same card design, the same clean ink linework, flat cel colors, halftone tones and composition.

CAMERA - ABSOLUTELY STATIC: locked in place, a fixed tripod shot. No zoom, no pan, no tilt, no shake; the frame and every outline of the background stay in the same place in every frame.

LIGHT AND COLOR - UNCHANGED from the first frame to the last.

ANIMATION:
- The woman bounces happily on the spot in a light joyful rhythm and waves her raised hand from side to side; she keeps her big happy open smile with joyfully closed eyes the whole time.
- Her long lilac hair, the sleeves of her kimono and the golden tassels swing with every bounce.
- Confetti and golden streamers keep falling and twirling through the air the whole time.
- The bunting flags flutter in the breeze; the clouds drift slowly.

FEEL: smooth, fluid motion at the full frame rate - everything that moves moves a little in every single frame, like smooth digital animation; no held drawings, no animating on twos or threes, no freeze frames, no stutter.

STRICT RULES: no new objects, characters, text or effects; no 3D look, no photorealism, no glow, no light rays, no lens flares; no morphing, warping or melting details; her hands keep exactly five fingers and keep holding the card.

SEAMLESS LOOP: the motion is cyclic and the last frame returns to the same pose as the first, so the clip can loop.
```

### Поражение

```
Animate this illustration as a looping defeat banner for an anime card game. Preserve the illustration exactly: the same character, face, hair, kimono, the same card design, the same clean ink linework, flat cel colors, halftone tones and composition.

CAMERA - ABSOLUTELY STATIC: locked in place, a fixed tripod shot. No zoom, no pan, no tilt, no shake; the frame and every outline of the background stay in the same place in every frame.

LIGHT AND COLOR - UNCHANGED from the first frame to the last.

ANIMATION:
- The woman breathes calmly and sighs softly, her shoulders rise and fall; she blinks slowly and her small brave smile stays.
- She hugs the card a little closer to her chest and then relaxes.
- Her long lilac hair and the golden tassels sway gently in the evening breeze.
- Cherry blossom petals drift slowly through the air; the stars twinkle softly; the curtain sways slightly.

FEEL: smooth, fluid motion at the full frame rate - everything that moves moves a little in every single frame, like smooth digital animation; no held drawings, no animating on twos or threes, no freeze frames, no stutter.

STRICT RULES: no new objects, characters, text or effects; no 3D look, no photorealism, no glow, no light rays, no lens flares; no morphing, warping or melting details; her hands keep exactly five fingers and keep holding the card.

SEAMLESS LOOP: the motion is cyclic and the last frame returns to the same pose as the first, so the clip can loop.
```

### Новый уровень (ролик снят 16.11.2026)

```
Animate this illustration as a looping full-screen celebration background for an anime card game. Preserve the illustration exactly: the same clean ink linework, flat cel colors, halftone tones and composition.

CAMERA - ABSOLUTELY STATIC: locked in place, a fixed tripod shot. No zoom, no pan, no tilt, no shake; the frame and every outline of the background stay in the same place in every frame.

LIGHT AND COLOR - UNCHANGED from the first frame to the last.

ANIMATION:
- Fireworks keep blooming in the upper part of the sky the whole time: new bursts of pink, gold and cyan dots and petals open, sparkle and fade one after another at different places.
- The paper sky lanterns rise slowly and sway a little.
- The clouds drift slowly; the stars twinkle; the sea at the bottom shimmers with small waves.
- The calm open sky in the middle of the picture stays calm: only a few distant lanterns drift there.

FEEL: smooth, fluid motion at the full frame rate - everything that moves moves a little in every single frame, like smooth digital animation; no held drawings, no animating on twos or threes, no freeze frames, no stutter.

STRICT RULES: no new objects, characters, text or effects; no 3D look, no photorealism, no glow, no light rays, no lens flares; no morphing, warping or melting details.

SEAMLESS LOOP: the motion is cyclic and the last frame looks like the first, so the clip can loop.
```

## Салюты и фонарики кодом (16.11.2026)

Хозяин игры про ролик выше: «и салюты зацикленны иишно выглядят я бы поменял» — салюты в ролике Kling замирали, а на стыке петли (наплыв 30 кадров) у фонариков проступали полупрозрачные двойники. Ролик `bg.mp4` снят. Фон — та же картинка без салютов и фонариков (правка Nano Banana прежней картинки, заявка `lv-clean` ниже), а салюты и фонарики — отдельные картинки в той же рисовке на зелёном: лист из четырёх салютов 2×2 (розовый, золотой, бирюзовый, фиолетовый с искорками) и три фонарика в ряд. Вырезает `scenes/title/cut_sprites.py` у Claude: `fw-1…4.webp` 512×512 по середине вспышки, `lantern-1…3.webp` 192×256, тёплое свечение фонарика вшито в саму картинку — CSS-фильтр на движущемся элементе считался бы каждый кадр. Генератор дорисовал над фонариками обрезанные верхушки — скрипт берёт только целые (по высоте).

Пускает их `lvSky` в fx.js: салют каждые 0,6–1,4 с — случайные место в верхних 40% экрана, размер, наклон и цвет, вспышка раскрывается за полсекунды и гаснет, чуть опускаясь; фонарики — каждые 1,6–2,5 с снизу вверх, у каждого своя глубина (дальний меньше, бледнее и медленнее) и покачивание; в начале сцены пять фонариков уже в небе. Повторов нет: ничего не зациклено. Один элемент на салют или фонарик, только `transform` и `opacity`; доигравший элемент убирается, в покое (`isIdle`) новые не идут, в лёгком режиме их вдвое меньше, при закрытии бегущие анимации отменяются до удаления сцены (`tapToClose(el, beforeRemove)`). Замер на стенде при ×4 CPU (`perf/local_check.py sky` у Claude): одновременно 1–3 салюта и 7–8 фонариков, главный поток 109 мс/с; после этого фонариков стало реже (5 в начале, раз в 1,6–2,5 с).

### Фон без салютов и фонариков (правка, 9:16, образец — прежний фон)

```
Edit the reference image. Remove every firework burst and every paper sky lantern from the sky and from the sea, and fill those places with the same evening sky, the same soft clouds and a few small stars, so that nobody could tell anything was there. Keep everything else exactly the same: the sea, the islands, the clouds, the colors and the color gradient of the sky, the composition and the drawing style. Do not add anything.
```

### Лист салютов (1:1, образец — прежний фон)

```
A sprite sheet of four separate fireworks bursts for a mobile game, arranged in a 2x2 grid on a flat solid pure green (#00FF00) background; the background is perfectly uniform pure green: no shadow, no glow, no gradient, no floor, no other objects; no green anywhere on the objects themselves, with wide empty green gaps between the bursts: top left a pink burst, top right a golden burst, bottom left a cyan burst, bottom right a violet burst with a few small white star sparkles. Each burst is a round explosion of many long thin petal-shaped streaks radiating from its center, with small round dots at their tips, drawn exactly in the style of the fireworks in the reference image: a crisp black ink outline around every streak and dot, flat colors, no glow, no gradients, no smoke and no falling trails. Every burst is complete and round and fits fully inside its quarter with green all around it. No sky, no text.
```

### Фонарики (1:1, образец — прежний фон)

```
Three separate paper sky lanterns for a mobile game, standing side by side in one row on a flat solid pure green (#00FF00) background; the background is perfectly uniform pure green: no shadow, no glow, no gradient, no floor, no other objects; no green anywhere on the objects themselves, with wide empty green gaps between them: tall rounded paper sky lanterns lit warmly from inside in orange and yellow, a small flame at the open bottom and a thin wire ring around the opening, slightly different sizes. Drawn exactly like the lanterns in the reference image: clean black ink outline, flat cel colors with simple two-tone shading, fine halftone screentone dots. No glow or halo around them, no strings, no sky, no text.
```

## Новый титул (16.11.2026)

Хозяин игры: «титул тоже давай перерисуем в новую красивую сцену в новом стиле в нано банане». Было: фиолетовый градиент, вращающиеся лучи `.ul-rays`, венок с сиреневыми тенями и свечением. Стало (`titleUnlock` в fx.js, класс `tu-new`, конец skin.css): фон `visuals/title/bg.webp` — терраса славы над морем на закате (мраморные колонны, малиновые знамёна с венком, ковёр к пустому пьедесталу), середина свободна под венок, ленту и кнопки; венок `visuals/profile/title-big.webp` перерисован по прежнему (тот же силуэт, золото без сиреневого, малиновая лента снизу), вписан в прежнюю рамку 400×405 (`scenes/title/cut_icons.py emblem`), окно под аватар перемерено — самый большой пустой круг внутри венка: середина 49,8% / 47,9%, диаметр 46,3% ширины (`.tu-new .tu-ava`). Свечения нет: у венка печатная тень тушью, лента плоская в два тона с контуром тушью, подписи тушью. Версия картинок — `TU_V`. Просмотр — `?scene=title-connoisseur`.

### Фон (9:16, образцы — арена Олимпа и фон уровня, только рисовка)

```
Vertical 9:16 full-screen background for the 'new title earned' celebration scene of a mobile card game: a hall of glory on a white marble temple terrace high above the sea in warm golden-hour light. Tall white marble columns with golden capitals frame the left and right edges; between them hang long crimson banners with a golden laurel wreath emblem and no letters. A wide red carpet runs from the bottom of the picture up a few low marble steps to an empty round marble pedestal. Behind the terrace: a warm sunset sky in gold, peach and soft violet with outlined clouds, the calm sea and small green islands far below. A few red rose petals drift in the air near the edges. The middle of the picture, from 22% to 72% of its height, is calm and uncluttered - soft open sky above the empty pedestal - a big emblem, a title ribbon and two buttons will be placed there. Art style of the reference images: clean modern colored manga background illustration, clean black ink outline, flat cel colors with simple two-tone shading, fine halftone screentone dots, vivid natural colors; they are style references only, do not copy their objects. No light rays, no glow halos, no lens flares, no people, no characters, no statues, no text, no letters, no logos, no border, no frame.
```

### Венок (1:1, образец — прежний венок на зелёном)

```
Redraw the emblem from the reference image in a new style. Keep exactly the same silhouette, layout and size within the frame: a round laurel wreath of two branches that meet at the bottom, a five-pointed star on top, and an empty round window in the middle. New look: polished gold leaves with natural warm gold shading - no purple and no lilac tints - a small crimson ribbon tying the two branches together at the bottom, clean black ink outline, flat cel colors with simple two-tone shading, fine halftone screentone dots, one small white highlight on the star. The round window in the middle stays empty and shows the green background. The whole emblem stands on a flat solid pure green (#00FF00) background; the background is perfectly uniform pure green: no shadow, no glow, no gradient, no floor, no other objects; no green anywhere on the objects themselves. No text.
```

## Корона босса дня (16.11.2026)

Хозяин игры: «и корону у босса тоже». Была плоская иконка `ICON.crown` над картой босса в листе Испытаний, над кружком на плашке и в полосе босса в бою; теперь картинка `visuals/bosses/crown.webp` (128×97, `BOSS_CROWN` в app.js, размеры — skin.css, «корона босса»): золотая корона с пятью зубцами, рубин посередине, два розовых камня, контур тушью — читается и в 22 точки. Вырезает `scenes/title/cut_icons.py crown`.

```
A single small royal crown icon for the boss of the day in a mobile card game: a bold golden crown with five sharp points, a big deep-red ruby in the center of the band and two smaller pink gems, small gold balls on the tips of the points; a chunky simple shape that stays readable at a tiny size. clean black ink outline, flat cel colors with simple two-tone shading, fine halftone screentone dots, one small white highlight. Seen from the front. One single object centered on a flat solid pure green (#00FF00) background; the background is perfectly uniform pure green: no shadow, no glow, no gradient, no floor, no other objects; no green anywhere on the objects themselves, filling about 80% of the image width. No text.
```

## 16.11.2026 — карта у поражения меньше

«а чо у нее огромная карта сгень такую же как в победе»: в картинке поражения проводница прижимала к груди карту размером с лицо
(в заявке размер карты не был задан; у победы — «about as big as her palm — much smaller than her face»). Правка Nano Banana Pro
на сайте (безлимит, 2K, 16:9): образцы — прежняя картинка поражения (`scenes/result/raw/defeat-1.png`, правится она) и картинка
победы (карта как у неё); заявка — «Edit the first reference image and keep it exactly as it is … Change only one thing: the playing
card she holds is far too big. Make it a normal small playing card, about as big as her palm and much smaller than her face — exactly
the same size and the same design as the card the woman holds in the second reference image … She holds this small card gently against
her chest with both hands …». Итог — `scenes/result/raw/defeat-2.png`, в игре `visuals/result-defeat.webp?v=4`. Ролик поражения снят
заново в Kling 4.0 (за кредиты, по слову хозяина игры: «трать на килинг»): image-to-video, `start_image` = `end_image` = новая
картинка, 720p, 5 с, заявка прежняя (`kling.py defeat`) плюс «the card stays the same small size — about as big as her palm — in
every frame»; `?v=4` у ролика.

## 16.11.2026 — поражение: сакура «из неё», петля без лепестков

Хозяин игры оставил картинку `scenes/result/raw/defeat-5a.png` («ладно оставь эту уже»: карта на коленях в обеих руках). Первый
ролик Kling по ней (start = end, заявка с «cherry blossom petals drift slowly through the air») забракован: «почему из нее сакура
спавнится и вылетает». Причина: дерева в кадре нет, лепестки нарисованы в воздухе у её волос, а петля «последний кадр = первый»
требует вернуть их на место к концу ролика — генератор выпускает новые лепестки оттуда же, двумя струйками от цветка в волосах и от
края волос справа. Заморозить эти полосы мало: лепестки рождаются на самом силуэте и мигали бы у его края.

Что сделано:
- лепестки в воздухе сняты с картинки (`scenes/result/petal_inpaint.py` → `raw/defeat-5a-np.png`; лежащие на сцене остались), в
  игре `visuals/result-defeat.webp?v=7`;
- ролик снят заново по этой картинке (Kling 4.0, start = end, 720p, 5 с, за кредиты — «трать на килинг»), в заявке вместо лепестков
  «NO PETALS: there are no flying or falling petals, leaves, flowers or particles anywhere in this clip. Nothing appears out of the
  woman, her hair, the flower in her hair, her kimono or the sky…»;
- Kling дорисовал в море слева всплеск капли с кругами (в петле раз в 5 с — «зацикленно»): море левее неё взято неподвижным из
  первого кадра (`scenes/result/sea_freeze.py`, по цвету воды);
- Kling держит позу «через три» (40 настоящих поз на 120 кадров). SVFI D3 этого не видит: звёзды и занавес меняются каждый кадр,
  кадр целиком не повтор — движение после него «пульсирует» (поток: шаги ×0,4…×2 от соседних). Поэтому кольцо: 40 поз (кадры 2, 5 …
  119) по три раза + первая в конце, `tools/motion-raw.py --even --fade 1` — промежутки по потоку, ровно (×0,6…×1,25), стык — шаг как
  все; 120 кадров, 24 к/с, 379 КБ, `visuals/result-defeat.mp4?v=7`;
- падающая сакура — код (`petalFall` в fx.js, `data-petals` у шапки поражения в `resultHero`): пять лепестков, вырезанных из той же
  картинки (`scenes/result/petals.py` → `visuals/petals/petal-1…5.webp`, 96 точек, по ~4 КБ), летят сверху из-за кадра справа
  налево, качаются и кувыркаются (scaleX), уходят за нижний край; один элемент на лепесток, только transform; в покое и вне экрана
  новые не идут, в лёгком режиме реже, при «меньше движения» их нет. Идёт и там, где ролика нет (лёгкий режим, экономия трафика).

