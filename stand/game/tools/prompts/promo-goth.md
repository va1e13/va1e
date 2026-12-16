# Акция «Сладкая тьма» — картинки и живые эмодзи (26.11.2026)

Хозяин игры: «давай сделаем новую акцию в которую будут входить новая рамка профиля, титул, фон профиля, витрина в профиле и
анимированные эмодзи, все в стиле готик куроми блек крестики черепки и такой стиль». Взято только настроение и мотивы: чёрный с
розовым, черепки с бантами, кресты, летучие мыши, кружево, луны и звёзды. Не Куроми и не её черты (колпак с черепом, мордочка —
это Sanrio), образцы хозяина генератору не давались. Эмодзи и шапки — проводница игры (взрослая) в готическом платье.

Nano Banana Pro на higgsfield.ai (безлимит, 2K) в Chrome хозяина, живые эмодзи — Kling 4.0 за кредиты (с его слова). Исходники и
скрипты — `E:\uwu-trial\scenes\promo-goth` (`raw/`, `cut_*.py`, `samples.json`, `emotes.json`, листы образцов
`goth-samples.jpg`, `goth-emotes.jpg`), ролики эмодзи — `E:\uwu-trial\scenes\emo\goth` (`prompts.json`, `in-*.png`, `clips/`).

| Файл в игре | Исходник (`raw/`) | Что |
| --- | --- | --- |
| `visuals/frames/look-goth.webp` + `sm/` | `frames-1.png` (16:9, три рамки; хозяин выбрал 1 — левую) | рамка: белый черепок с розовым бантом, крылья летучей мыши, розовое кружево, серебряные заклёпки. Нарезка — `cut_frames_goth.py` (→ `frames-out/goth-a.webp`), зелёная кайма — `despill_frame.py`; `--fs: 1.315` (skin.css, `.pf-look-goth`), частицы — `FRAME_FX` «drift» с `frames/fx/bat.svg` (нарисована руками) |
| `visuals/titles/goth.webp` | `x-051528.png` (1:1, пять плашек столбиком; хозяин выбрал 1 — верхнюю) | плашка титула «Милая тьма»: черепок с бантом и крылом, кружевная кайма. `cut_titles_goth.py`, потом середина заменена гладкой (медианный столбец гладкой части 141…556) — иначе длинное имя резалось «Милая…»; `TITLE_ART['goth'] = [150, 150, 132, 6, 128]` |
| `visuals/profile/goth/pass.webp` (900×1200) | `r-045500.png` (3:4) | фон паспорта в профиле (`--ppbg`): чёрный бархат, лампочки-сердечки, луна, кружевные шторы с бантами, черепки по углам |
| `visuals/profile/goth/pass-sq.webp` (900×900) | `x-051546.png` (1:1) | тот же фон для квадратного паспорта (`--ppbg-sq`) |
| `visuals/profile/goth/stage.webp` (1100×738) | `r-045602.png` (3:2) | сцена витрины (`--pvst`): арка из кованого железа, три пьедестала на прежних местах (карты витрины стоят по `--x/--y`) |
| `visuals/stars/goth-hero.webp` (1200×509) | `hero-1.png` (21:9) | шапка карточки акции в магазине: проводница на луне с рамкой набора |
| `visuals/stars/goth.webp` (256) | `icon-1.png` (2×2 на зелёном, клетка 1) | значок набора: шкатулка-сердце с черепком (магазин, «Как оплатить?», подарок, письмо) |
| `visuals/emotes/goth-*.webp` (256) | `emo-hi-1.png` (hi), `e-050648` (giggle), `e-050658` (heart), `e-050742` (boo), `e-050755` (tears), `e-050824` (pout) | статичные стикеры, `cut_emotes.py` (ключ по зелёному, фигура в 256 с полем 4, низ к низу) |
| `visuals/emotes/anim/goth-*.avif` (352×380) | Kling 4.0 по `in-goth-*.png` | живые стикеры (ниже) |
| `visuals/emotes-hero.webp` (1200×509) | `emo-hero-1.png` (21:9) | шапка вкладки «Эмодзи» в «Коллекции»: доска со стикерами, проводница прикалывает ещё один |

Образцы стиля: паспорт и витрина — нынешние `passport-2` и `stage-2` (`tools/prompts/profile-art.md`, генерации
`633e5bdd-c5d7-4bff-bb26-948d4b4439cd` и `e58ae7c4-e82f-49e0-8f4c-077c92e48df3`); рамки — раскладка прежних рамок и плашки
титулов; стикеры — портрет проводницы (загрузка `c8a95b48-1a3a-459d-9b25-0932903c065a`), остальные пять — по готовому «Привет»
(генерация `bccf270b-9dc3-4000-85d0-40aea03e7b4a`).

## Рамка (16:9, три варианта)

```
Use reference image 1 only for the layout of each frame: a band that hugs a portrait card window, a themed emblem at the top center and small ornaments at the four corners. Use reference image 2 for the art style: manga-style cel illustration with bold dark ink outlines, flat colors, soft screentone dots and crisp glossy highlights, like these ornate nameplates. Draw a sprite sheet of three separate ornate portrait card frames standing side by side with wide empty gaps between them, on a perfectly flat pure green (#00FF00) background; nothing touches the image edges and nothing overlaps. Each frame surrounds an empty portrait window of exactly 2:3 proportions (width to height) with slightly rounded corners; the window is completely empty and filled with the same flat pure green as the background. The frame band is slim, about one twelfth of the window width, and runs evenly along all four sides; the top emblem and the corner ornaments stay close to the band and stick out only a little, at most one tenth of the window width. Each frame is seen straight on, perfectly upright and symmetric left to right. No text, letters, numbers, people or faces. Do not use any green color on the frames. All three frames are variants of one limited gothic-cute profile frame called Midnight Sweetness, in the same pastel goth look: glossy jet-black lacquer with hot pink and soft baby pink accents and a little bright silver, cute and spooky at the same time. Left frame: black band edged on both sides with a fine baby-pink frilly lace trim and a row of tiny silver studs, little black bat wings with pink inner membranes at the four corners, and at the top center a cute round white skull with big friendly eye holes wearing a large hot-pink satin bow. Middle frame: black band with a thin hot-pink pinstripe and short rounded silver spikes along the outer edge, tiny silver gothic crosses with pink gems at the four corners, and at the top center a glossy black heart with a pink crescent moon and two black bat wings spreading from it. Right frame: band wrapped in a black-and-white striped ribbon with pink edges like a gift ribbon, small pastel pink five-point stars and crescent moons at the four corners, and at the top center a big black satin bow with pink polka dots and a tiny silver cross charm hanging from its knot.
```

## Плашки титула (1:1, пять вариантов)

```
Draw a sprite sheet of five separate horizontal title nameplates stacked one under another, all the same width and centered, on a perfectly flat pure green (#00FF00) background with wide empty green gaps between them; nothing touches the image edges and nothing overlaps. Each nameplate is a straight horizontal plaque seen straight on, about five and a half times wider than tall: a dark enamel center band inside a thin metal frame, and at each of the two ends a bold themed emblem that is taller than the band and sticks out a little above and below it; the right emblem is a mirror image of the left one. Each emblem takes at most one fifth of the plaque width, and the whole long middle part between the emblems is plain: a flat dark band with a thin frame line along its top and bottom edge, exactly the same from left to right, with no ornaments, no gradient along the length, no highlights or stripes, so it can be stretched. No text, letters, numbers or writing-like marks anywhere, no people, no faces. Do not use any green color on the plaques. All five plaques are variants of one gothic-cute title called Sweet Darkness, in a pastel goth look: glossy jet black and hot pink with soft baby pink and a little bright silver. First plaque (top): black lacquer frame with a fine baby-pink lace edge, emblems are a cute round white skull wearing a big hot-pink satin bow with a small black bat wing behind it, center band deep black-plum. Second plaque: silver frame with tiny studs, emblems are a glossy black heart with a pink crescent moon and two small black bat wings, center band deep black-violet. Third plaque: hot-pink frame, emblems are a black satin bow with pink polka dots and a tiny silver cross charm, center band deep black. Fourth plaque: black frame with silver trim, emblems are a pale pink crescent moon with a tiny black bat sitting on it and two little pink stars, center band deep midnight plum. Fifth plaque (bottom): black-and-pink striped frame, emblems are a small silver gothic cross with a pink heart gem in its center and a tiny pink bow, center band deep black-raspberry.
```

## Фон паспорта (3:4) и витрина (3:2)

Паспорт — по `passport-2`; квадратный вариант (1:1) — тот же текст по готовому вертикальному.

```
Redraw reference image 1 as a gothic-cute version of the same vertical profile card background, keeping its layout exactly: a row of small round lights along the very top edge and another row along the very bottom edge, draped curtain swags in both top corners, a soft burst of light from the upper left corner, a thin ornate frame line around the whole picture with decorative corners, small stars and sparkles only near the edges, and a calm dark middle with no objects at all, left empty for a card and text. Keep the same manga-style cel illustration with dark ink outlines, flat colors and soft screentone. Change only the theme and colors to a pastel goth midnight: the backdrop becomes deep black-violet velvet with a faint scattered pattern of tiny stars and crescent moons; the round lights become small glowing baby-pink heart-shaped bulbs; the curtains become black velvet with frilly baby-pink lace edges, gathered with hot-pink satin bows instead of tassels; the burst of light becomes pale pink moonlight from a big glowing crescent moon peeking in at the upper left corner; the frame line becomes thin silver with tiny silver gothic crosses at the four corners; near the top corners three or four tiny cute pastel-pink bats fly; in the two bottom corners sit tiny cute white skulls wearing small pink bows; the sparkles become pastel pink stars and crescent moons. Colors: jet black, deep violet, hot pink, baby pink and silver. No people, no characters, no text, no letters, no numbers, no logos.
```

Витрина — по `stage-2` (пьедесталы должны остаться на тех же местах: на них стоят карты):

```
Repeat reference image 1 exactly: the same theater stage with the arch, the side curtains, the night sky backdrop with the glowing crescent moon, three spotlights, the same three pedestals in exactly the same places and sizes, the bouquets and petals at the front, the same manga-style cel illustration with dark ink outlines and screentone, the same composition. Change only the colors and decorations to a gothic-cute midnight mood: the arch becomes black wrought iron with silver filigree, little black bats and a small white skull wearing a pink bow at its top center; the curtains become black velvet with frilly baby-pink lace edges tied with hot-pink satin bows; the sky becomes deep violet-black with pastel pink stars, the crescent moon glows pale pink and two tiny pink bats fly near it; the two side pedestals become round black lacquer pedestals with baby-pink lace trim and tiny silver crosses; the center pedestal becomes a glossy black pedestal with a hot-pink heart band and silver trim; the spotlights become soft pink light; the bouquets become black and pink roses tied with ribbons and the petals become pink and black rose petals. Colors: jet black, deep violet, hot pink, baby pink and silver. No people, no characters, no text, no letters.
```

## Шапка акции (21:9) и значок (2×2 на зелёном)

Образцы шапки: 1 — проводница в готическом платье («Привет»), 2 — витрина набора, 3 — лист рамок.

```
A wide 21:9 header illustration for a limited one-week gothic-cute cosmetics offer called Sweet Darkness in the shop of an anime card game, drawn in the same colour manga style as reference image 2: confident hand-inked dark outlines with natural line-weight variation, manga screentone dots, flat colours, no airbrush, no glow blobs, no 3D render look. Composition: the left 45 percent of the picture is calm and darker, a black velvet curtain with baby-pink lace in shadow and only a few tiny pastel pink stars, so that a title can be placed over it later; the right half is the spectacle. Scene: the same gothic midnight stage as reference image 2, a black wrought-iron arch with silver filigree and a little white skull wearing a pink bow, black lace curtains tied with hot-pink satin bows, a big glowing pale-pink crescent moon in a deep violet-black starry sky, little black bats with pink inner wings flying. In the right half sits the game's guide from reference image 1: the same adult woman with long wavy lilac hair, the violet flower, the black lace headdress with the hot-pink bow and tiny white skull charm, the black bat-wing hair clip, the silver cross earrings and the black gothic lolita dress with the white and baby-pink frilly collar, drawn in normal elegant adult proportions, not chibi. She sits gracefully on the crescent moon, smiling with a playful wink, and holds up beside her face the ornate black profile frame from the left of reference image 3: black lacquer band with baby-pink lace and silver studs, black bat wings with pink membranes at the corners and a white skull with a big hot-pink bow on top; a tiny cute black bat with pink wings sits on her shoulder; around her float a small pink heart with bat wings, little white skulls with pink bows, pastel pink stars and crescent moons. She is clearly an adult woman with a modest closed collar and a warm light skin tone. Palette: jet black, deep violet, hot pink, baby pink, lilac and silver. No text, no letters, no numbers, no logos, no watermark, no frame around the picture, no border.
```

```
A sprite sheet of four separate variants of one game shop item icon, arranged in a 2x2 grid on a flat solid pure green (#00FF00) background, each variant centered in its own quarter with wide empty green margins, nothing touching the edges or each other. The item is the Sweet Darkness gothic treasure casket for a limited cosmetics offer: a heart-shaped glossy jet-black lacquer jewelry box with a frilly baby-pink lace trim and tiny silver studs, small black bat wings with pink inner membranes on both sides, a cute round white skull wearing a big hot-pink satin bow on the lid exactly like the skull emblem on the frame in reference image 2, the lid opened a little with a soft pink glow inside and a tiny folded black profile frame and two little pastel pink stars peeking out. Draw it in the same colour manga style as reference image 1: confident hand-inked dark outlines with natural line-weight variation, manga screentone dots for shading, flat colours, crisp glossy highlights, no airbrush gradients, no glow blobs, no 3D render look; bold readable shapes because it is also shown small. Variant 1 (top left): three-quarter view. Variant 2 (top right): the same casket seen from the front. Variant 3 (bottom left): the same casket with a tiny pastel pink crescent moon and two little black bats around it. Variant 4 (bottom right): the same casket slightly simplified for small sizes, bolder outlines, fewer small details. No people, no text, no letters, no numbers, no logos, no watermark, no shadow plate under the items. Do not use any green on the item. The whole background is bright pure green #00FF00.
```

## Эмодзи (1:1, по одному на лист)

Первый — «Привет» по портрету проводницы (текст целиком — `samples.json`, ключ `emote-hi`), остальные пять — по готовому «Привет»:
общая часть + своя поза (`emotes.json`).

```
Draw the same character as reference image 1 as a new emote sticker of the same set: the same woman with the same long wavy lilac hair, the same violet flower, the same black lace headdress with the hot-pink bow and tiny white skull charm, the same black bat-wing hair clip, black ribbons, silver cross earrings and the same black gothic lolita dress with the white and baby-pink frilly collar and hot-pink neck bow; the same sticker style with a white die-cut sticker border and a dark ink outline, flat cel colors and soft screentone, the same size and framing: head and shoulders, centered with a wide margin. Skin: warm light skin tone #fde3d8 with pink blush #ffb3c7. She is clearly an adult woman. Perfectly flat pure green (#00FF00) background; no green on the character. No text, no letters, no speech bubble. Expression and pose: <поза>
```

- `goth-giggle` «Хи-хи»: she giggles mischievously behind a small black lace hand fan held up to cover her mouth, her eyes curved in a sly happy smile and her shoulders raised; the tiny cute black bat with pink inner wings on her shoulder giggles too.
- `goth-heart` «Сердечко»: she makes a heart shape with both hands in front of her chest and smiles sweetly with a playful wink, and a small glossy hot-pink heart with tiny black bat wings floats up from her hands.
- `goth-boo` «Бу!»: she playfully jump-scares the viewer saying boo: both hands raised beside her face with fingers curled like little claws, a mischievous open-mouthed grin and raised eyebrows; the tiny cute black bat behind her shoulder spreads its wings wide.
- `goth-tears` «Слёзки»: she cries dramatically with big glossy teary eyes, two streams of tears and a little black mascara running down her cheeks, a wobbly pouting mouth, both hands clutching a small black lace handkerchief to her chin.
- `goth-pout` «Обида»: she pouts in a huff with puffed-out cheeks, a little red anger mark on her forehead, eyes squeezed shut, arms crossed and her head turned slightly to the side; the tiny cute black bat on her shoulder crosses its little wings too.

Голоса — прежние (`EMO_VOICE_OF` в app.js: hi → hi, giggle → clown, heart → kiss, boo → dislike, tears → cry, pout → angry), начало
голоса под движение — `EMO_VOICE_AT`.

## Живые эмодзи (Kling 4.0)

`image-to-video`, 720p, 3 с, 1:1, первый кадр — `in-goth-<id>.png` (стикер на зелёном 1024×1024; загрузки — `media.json`),
заявка — `head` + своё действие + `tail` из `E:\uwu-trial\scenes\emo\goth\prompts.json` (та же рамка, что у прежних живых
эмодзи, `tools/prompts/emotes-anim.md`). Дальше как у прежних: повторы кадров — `cadence.py`, у Kling они «через два», поэтому
каждый ролик — через SVFI D3 (`svfi_run.py <ролик> svfi input_fps=24 target_fps=24 rife_exp=1 remove_dup_mode=4
is_save_audio=false`, `clips/svfi/`), потом `python tools/emote-anim.py --clip <mov> --id goth-<id> --sec 2.6` (AVIF 352×380,
первый кадр ложится на статичный стикер). «Обида» снята дважды: в первом дубле 47% стоящих кадров и зелёные «облачка» пара, во
втором 50%; после SVFI у обоих ≤8% — взят первый (облачка ушли с ключом). Всего 7 роликов.

## Шапка вкладки «Эмодзи» (21:9)

Образцы: 1 — портрет проводницы, 2 — «Привет» набора, 3 — шапка «Вещей» (`visuals/items-hero.webp`).

```
A wide 21:9 header illustration for the Emotes tab of an anime card game, drawn in the same colour manga style as reference image 3: confident hand-inked dark outlines with natural line-weight variation, manga screentone dots, flat colours, no airbrush, no glow blobs, no 3D render look. Composition: the left 45 percent of the picture is calm and darker, a plum velvet curtain in soft shadow with a few tiny pastel stars, so that a title can be placed over it later; the right half is the scene. Scene: a cosy backstage dressing room wall in the game's lilac and violet palette with warm round marquee bulbs, and pinned all over a big cork board: eight chibi emote stickers of the game's guide, each a separate die-cut sticker with a white border, showing different emotions: waving hello, laughing, crying, blowing a kiss, thumbs up, pouting, and two of her in a black gothic lolita dress with a pink skull bow like reference image 2 (one giggling behind a lace fan, one making a heart with her hands). In front of the board the game's guide from reference image 1 herself, the same adult woman with long wavy lilac hair and the violet flower ornament in her violet kimono with gold flowers, drawn in normal elegant adult proportions, smiling and pinning one more sticker onto the board. She is clearly an adult woman with a warm light skin tone. Palette: deep plum, violet, lilac, hot pink, warm gold and cream. No text, no letters, no numbers, no logos, no watermark, no frame around the picture, no border.
```

## «Привет» перерисован (26.11.2026)

Хозяин игры про стикер в бою: «этот переделай тут второй руки нету будто» — в первом «Привете» она махала одной рукой, а на
месте второй сидела летучая мышь. Новый — по прежнему «Привету» образцом (Nano Banana Pro, 1:1, генерация
`bccf270b-9dc3-4000-85d0-40aea03e7b4a`), меняются только руки; из трёх вариантов (`raw/hi2/`, лист `raw/hi2/hi-sheet-1.jpg`) хозяин
выбрал 2 — машет одной рукой, ладонь другой у щеки (`raw/hi2/b-071339.png`). Нарезка и первый кадр для Kling — `cut_hi2.py`.

```
Redraw reference image 1 as the same emote sticker with the same woman: the same long wavy lilac hair, the same violet flower, the same black lace headdress with the hot-pink bow and tiny white skull charm, the same black bat-wing hair clip, black ribbons and silver cross earrings, the same black gothic lolita dress with the white and baby-pink frilly collar and hot-pink neck bow, the same happy closed-eye smile with pink blush; the same sticker style with a white die-cut sticker border and a dark ink outline, flat cel colors and soft screentone, the same size, centered with a wide margin. Change only the arms and hands: she waves hello at the viewer with her right hand raised beside her face, palm open and fingers spread, and her left hand is clearly visible too, lightly touching her left cheek in a cute happy pose; the tiny cute black bat with pink inner wings still sits on her shoulder and waves one little wing. Both arms are complete and come naturally from her shoulders, both hands are fully visible with five fingers each, nothing is cut off. Skin: warm light skin tone #fde3d8 with pink blush #ffb3c7. She is clearly an adult woman. Perfectly flat pure green (#00FF00) background; no green on the character. No text, no letters, no speech bubble.
```

Живой — Kling 4.0 (задание `b6991c9e-ced5-477f-b1a2-e97eed192d8d`, действие — `goth-hi` в `E:/uwu-trial/scenes/emo/goth/prompts.json`,
прежнее — `goth-hi-old`). Стоящих шагов у ролика 8% (cadence.py), после SVFI — 12%: взят ролик без SVFI (`clips/goth-hi-b.mp4`).
Прежний «Привет» — `old-hi/`. Картинки с `?v=` кэшируются навсегда, поэтому у «Привета» своя версия — `EMOTE_V` в cosmetics.js
(адрес статичной — `emoteSrc`, живой — `emoAnimSrc` в app.js): перерисовал стикер — подними его версию там.
