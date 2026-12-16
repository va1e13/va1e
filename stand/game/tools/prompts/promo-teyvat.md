# Акция «Дары Тейвата» — картинки (03.12.2026)

Хозяин игры: «давай сделаем новую акцию под выход баннера и вселенной геншина». Nano Banana Pro на higgsfield.ai (безлимит, 2K).
Исходники — `E:\uwu-trial\scenes\promo-teyvat\raw`, нарезка значка — `E:\uwu-trial\scenes\promo-teyvat\cut.py` (как у
`promo-snow/cut.py`: ключ по фону листа, чистка зелёной каймы `green_band.clean`, `exact=True`; ещё и выкидывает куски, которые
задевают край клетки — между клетками листа висели лишние снежинка и звезда).

| Файл в игре | Исходник | Что |
| --- | --- | --- |
| `visuals/stars/teyvat-hero.webp` (1200×509, q78) | `raw/hero-1.png` (21:9, заявка А) | шапка карточки акции: та же сцена, что у «Сокровищницы первого снега»; справа на золотом пьедестале бело-золотой сундук в духе сундуков Тейвата, полный Камней Истока, из него — три карты с гербами стихий (Электро, Крио, Пиро — Райдэн, Царица, Арлекино), над ним Переплетённая судьба, по небу — золотая звезда молитвы; слева тёмная сцена под название |
| `visuals/stars/teyvat.webp` (256 px) | `raw/sheet-1.png`, клетка 0 (2×2 на зелёном) | значок набора — тот же сундук с шаром Переплетённой судьбы (магазин, «Как оплатить?», подарок, письмо, сцена покупки) |

Запасные: `E:\uwu-trial\scenes\promo-teyvat\teyvat-hero-v2.webp` — шапка по заявке Б (три карты веером без сундука; у шара
Переплетённой судьбы вышли кошачьи уши — брать, только перерисовав шар); значок `cand/icon-2.webp` (клетка 2 — сундук с Камнями
Истока у подножия, без шара). Клетки 1 и 3 не годятся: к сундуку прилип кусок лишней снежинки / звезды.

## Шапка (21:9)

Образец: 1 — `visuals/stars/snow-hero.webp` (сцена, рисовка и раскладка прошлой акции недели).

Заявка А (взята):

```
Use reference image 1 as the exact template for the drawing style, the stage and the composition: the same colour shoujo manga style with confident hand-inked near-black indigo #160b2a linework of varying weight, flat colours with light screentone shading, the same theatre stage (purple velvet curtains with gold tassels, warm round marquee bulbs, dark wooden stage floor) and the same layout: a calm, dark, empty left part for the title and the hero object on a round gold pedestal on the right. Redraw it as the header of a limited one-week offer that celebrates the arrival of Genshin Impact in the game: replace the winter chest and all the snow with Genshin Impact things. On the round gold pedestal on the right stands an ornate open treasure chest in the Genshin Impact style (white and gold with teal-blue trim, like the precious chests of Teyvat), overflowing with Primogems (the Genshin Impact premium currency: pale-blue and white four-pointed star-shaped crystals framed in gold). Rising from the chest, three tall playing cards are fanned out; their backs show the official Genshin Impact elemental emblems: the purple Electro emblem on the left card, the pale ice-blue Cryo emblem on the middle card and the red-orange Pyro emblem on the right card. Above the chest floats one Intertwined Fate (the pink-and-violet Genshin Impact wish orb wrapped in a thin gold ring with a small star). Behind the curtains the night sky is full of stars, and a single golden shooting star of a five-star wish streaks diagonally across it with a long golden trail. A few pink Sacred Sakura petals from Inazuma and a few small Primogems lie on the stage floor near the pedestal, and thin purple Electro sparks crackle around the Electro card. Keep the left 40% of the image dark, calm and empty (curtain and stage floor in shadow, a few faint stars) for the offer title. No people, no characters, no faces, no animals, no text, no letters, no numbers, no logos, no watermark, no coins, no glossy 3D render: a flat 2D manga illustration exactly like reference 1.
```

Заявка Б (запасная, `hero-2.png`):

```
Use reference image 1 as the exact template for the drawing style, the stage and the composition: the same colour shoujo manga style with confident hand-inked near-black indigo #160b2a linework of varying weight, flat colours with light screentone shading, the same theatre stage (purple velvet curtains with gold tassels, warm round marquee bulbs, dark wooden stage floor) and the same layout: a calm, dark, empty left part for the title and the hero object on a round gold pedestal on the right. Redraw it as the header of a limited one-week offer that celebrates the arrival of Genshin Impact in the game: remove the chest, the gifts and all the snow. On the round gold pedestal on the right, three tall playing cards stand upright in a fan, like a winning hand, each in an ornate gold frame; their backs show the official Genshin Impact elemental emblems, big and clear: the purple Electro emblem on the left card, the pale ice-blue Cryo emblem on the middle card and the red-orange Pyro emblem on the right card. Behind the cards rises a large Intertwined Fate (the pink-and-violet Genshin Impact wish orb wrapped in a thin gold ring with a small star), and a ring of Primogems (the Genshin Impact premium currency: pale-blue and white four-pointed star-shaped crystals framed in gold) circles the pedestal. Behind the curtains the night sky is full of stars, and three shooting stars of a wish streak down toward the pedestal, the middle one golden like a five-star wish. A branch of pink Sacred Sakura from Inazuma hangs from the top right corner, a few sakura petals and small Primogems lie on the stage floor. Keep the left 40% of the image dark, calm and empty (curtain and stage floor in shadow, a few faint stars) for the offer title. No people, no characters, no faces, no animals, no text, no letters, no numbers, no logos, no watermark, no coins, no glossy 3D render: a flat 2D manga illustration exactly like reference 1.
```

## Значок (1:1, лист 2×2 на зелёном)

Образцы: 1 — сундук, вырезанный с шапки (`raw/chest-crop.jpg`, квадрат 1300 px вокруг сундука из `hero-1.png`), 2 — прежние
паки магазина на зелёном (`E:\uwu-trial\scenes\shop-icons\shop-2.png`).

```
A sprite sheet of four separate variants of one game shop item icon, arranged in a 2x2 grid on a flat solid pure green (#00FF00) background, each variant centered in its own quarter with wide empty green margins, nothing touching the edges or each other. The item is exactly the treasure chest from reference 1, redrawn as a standalone icon without the stage, curtains, lights, pedestal, petals and background: the same white-and-gold Genshin Impact style treasure chest with teal-blue trim and gold filigree, the gold keyhole plate, the lid wide open, overflowing with Primogems (pale-blue and white four-pointed star-shaped crystals framed in gold), and three cards rising from inside with the Genshin Impact elemental emblems on their backs: purple Electro on the left, pale ice-blue Cryo in the middle, red-orange Pyro on the right. Draw it in the icon style of reference 2 (shop items from the same game): colour shoujo manga style, confident hand-inked near-black indigo #160b2a outlines with natural line-weight variation, manga screentone dots for shading, flat colours, no airbrush gradients, no glow blobs, no glossy plastic shine, no 3D render look; bold readable shapes because it is also shown small. Variant 1 (top left): exactly as in reference 1, three-quarter view, with the small pink-and-violet Intertwined Fate orb with its thin gold ring floating above the chest. Variant 2 (top right): the same chest seen from the front, without the orb. Variant 3 (bottom left): the same chest with a few loose Primogems at its base. Variant 4 (bottom right): the same chest slightly simplified for small sizes, bolder outlines, fewer small details, with the three cards clearly visible. No people, no text, no letters, no numbers, no logos, no watermark, no shadow plate under the items. The whole background is bright pure green #00FF00, not white.
```

Взята клетка 0: `python -I cut.py raw/sheet-1.png 0` (сундук и шар — два куска).

## Набор украшений и стикеры (04.12.2026)

Хозяин игры: «давай сделаем за 4000 звезд добавим 1 случайную золотую вещь для тянки…», «сделай еще 6 стикеров рамку титул фон
профиля и подиума в стилистике геншина только не иишно», «анимируй стикеры через килинг и озвучь через фиш аудио», «давай рамку с
инадзумой которая получилась». Nano Banana Pro на higgsfield.ai (безлимит, 2K), раскладка — как у «Сладкой тьмы»
(`tools/prompts/promo-goth.md`): образец 1 — то же у готики (только раскладка; черепки, кресты и розовое — мимо), образец 2 —
шапка этой акции `raw/hero-1.png` (рисовка и цвета Тейвата). Загруженные образцы — `E:\uwu-trial\scenes\promo-teyvat\up`.
«Не иишно» — в каждой заявке: тушь разной толщины, плоские цвета, скринтон, без пятен свечения, глянца, 3D и каши мелких деталей.
Готовое в игру кладёт `E:\uwu-trial\scenes\promo-teyvat\put_assets.py`.

| Файл в игре | Исходник | Что |
| --- | --- | --- |
| `visuals/frames/look-teyvat.webp` и `frames/sm/` | `raw/frames-1.png`, левая рамка (`cut_frames.py` → `frames-out/teyvat-a.webp`, кайму снимает `despill_frame.py`) | Инадзума: фиолетовый лак, золотая решётка, сакура по углам, медальон Электро. Из трёх рамок листа (Инадзума, белое золото с Камнями Истока, Снежная) хозяин игры взял Инадзуму. В игре — `.pf-look-teyvat` (FRAMES-ART в skin.css; `?v=2`: картинка заменена по тому же адресу), частицы — `FRAME_FX['look-teyvat']` (лепестки) |
| `visuals/titles/teyvat.webp` | `raw/titles-1.png`, верхняя плашка (`cut_titles.py` → `titles-out/t-a.webp`) | слоновая кость и золото, компас-звезда с Камнем Истока; срезы border-image — `TITLE_ART.teyvat` (app.js) |
| `visuals/profile/teyvat/pass.webp` (900×1200), `pass-sq.webp` (900×900) | `raw/pass-1.png`, `raw/pass-sq-1.png` | фон паспорта: ночь Тейвата с созвездиями, шёлк Инадзумы, ветки сакуры, след звезды молитвы |
| `visuals/profile/teyvat/stage.webp` (1100×738) | `raw/stage-1.png` | витрина: мраморная арка с компасом, шёлк Инадзумы, Переплетённая судьба вместо луны, три постамента |
| `visuals/emotes/teyvat-*.webp` (256 px) | `raw/emo-*.png` (`cut_emotes.py`; «Хи-хи» — `emo-giggle-2`) | статичные стикеры |
| `visuals/emotes/anim/teyvat-*.avif` (352×380) | Kling 4.0 → `tools/emote-anim.py` | живые стикеры (ниже) |
| `sounds/emotes/teyvat-*.mp3` | Fish Audio | голоса — `tools/prompts/emote-voices.md`, раздел «Набор «Дары Тейвата»» |

### Рамка (лист из трёх)

```
Use reference image 1 only for the layout of each frame: a band that hugs a portrait card window, a themed emblem at the top center and small ornaments at the four corners; ignore its black, pink, skull and bat motifs completely. Use reference image 2 for the art style and the palette: colour shoujo manga style with confident hand-inked near-black indigo #160b2a outlines of varying weight, flat colours, light screentone shading and small crisp highlights, like a hand-drawn game UI ornament; no airbrush gradients, no glow blobs, no glossy plastic or 3D render look, no noisy over-detailing. Draw a sprite sheet of three separate ornate portrait card frames standing side by side with wide empty gaps between them, on a perfectly flat pure green (#00FF00) background; nothing touches the image edges and nothing overlaps. Each frame surrounds an empty portrait window of exactly 2:3 proportions (width to height) with slightly rounded corners; the window is completely empty and filled with the same flat pure green as the background. The frame band is slim, about one twelfth of the window width, and runs evenly along all four sides; the top emblem and the corner ornaments stay close to the band and stick out only a little, at most one tenth of the window width. Each frame is seen straight on, perfectly upright and symmetric left to right. No text, letters, numbers, people or faces. Do not use any green color on the frames. All three frames are variants of one limited Genshin Impact themed profile frame called Gifts of Teyvat, in the spirit of the ornaments of Genshin Impact. Left frame, Inazuma style: a deep violet lacquer band with thin gold edging and a fine gold lattice pattern, small pink Sacred Sakura blossoms with gold centres at the four corners, and at the top centre a round gold medallion with the Electro emblem (three curved blades swirling around a small circle) over a violet gem, with two tiny gold lightning bolts beside it. Middle frame, celestial white and gold: an ivory band with gold filigree and a thin teal-blue inner line, small Primogems (pale-blue and white four-pointed star crystals in gold settings) at the four corners, and at the top centre a gold eight-pointed star compass with a pale-blue gem in its middle. Right frame, Snezhnaya style: a dark navy band with silver frost filigree and a thin crimson inner line, small silver snowflakes at the four corners, and at the top centre a silver six-armed snowflake emblem crossed by a small crimson crescent moon.
```

### Плашка титула (лист из пяти, взята верхняя)

```
Use reference image 1 only for the layout: five separate horizontal title nameplates stacked one under another; ignore its black, pink, skull and bat motifs completely. Use reference image 2 for the art style and the palette: colour shoujo manga style with confident hand-inked near-black indigo #160b2a outlines of varying weight, flat colours, light screentone shading and small crisp highlights, like a hand-drawn game UI ornament; no airbrush gradients, no glow blobs, no glossy plastic or 3D render look. Draw a sprite sheet of five separate horizontal title nameplates stacked one under another, all the same width and centered, on a perfectly flat pure green (#00FF00) background with wide empty green gaps between them; nothing touches the image edges and nothing overlaps. Each nameplate is a straight horizontal plaque seen straight on, about five and a half times wider than tall: a dark enamel center band inside a thin metal frame, and at each of the two ends a bold themed emblem that is taller than the band and sticks out a little above and below it; the right emblem is a mirror image of the left one. Each emblem takes at most one fifth of the plaque width, and the whole long middle part between the emblems is plain: a flat dark band with a thin frame line along its top and bottom edge, exactly the same from left to right, with no ornaments, no gradient along the length, no highlights or stripes, so it can be stretched. No text, letters, numbers or writing-like marks anywhere, no people, no faces. Do not use any green color on the plaques. All five plaques are variants of one Genshin Impact themed title called Traveler of Teyvat. First plaque (top): ivory and gold frame with a thin teal-blue line, emblems are a gold eight-pointed star compass with a pale-blue Primogem crystal in its center, center band deep teal-navy. Second plaque: violet lacquer frame with gold edging, emblems are a pink Sacred Sakura blossom in front of a round gold Electro emblem (three curved blades swirling around a small circle), center band deep violet. Third plaque: gold frame, emblems are an Intertwined Fate wish orb (a pink-and-violet glass orb wrapped in a thin gold ring with a tiny star), center band deep indigo. Fourth plaque: silver frame with frost filigree, emblems are a silver six-armed snowflake crossed by a small crimson crescent moon, center band deep navy. Fifth plaque (bottom): gold frame with tiny studs, emblems are a gold Vision: a round gold gem case with small leaf-like gold flourishes holding a violet Electro gem, center band deep plum.
```

### Фон паспорта (образец 1 — фон паспорта «Сладкой тьмы»)

Квадратный — по готовому вертикальному (образец 1 — `raw/pass-1.png`, 1:1): «Redraw reference image 1 as a square 1:1 version of
the same profile background, keeping its style, colours, the rows of primogem lights at the top and bottom, the violet curtains
with sakura in the top corners, the golden wish-star trail, the gold frame with star-compass corners and the calm dark middle; no
text, no people».

Вертикальный:

```
Use reference image 2 only for the colour palette and the drawing style of Teyvat, do not copy any of its objects. Change only the theme and colors to a starry night of Teyvat for the Gifts of Teyvat offer: the backdrop becomes a deep midnight-blue and indigo night sky with a faint scattered pattern of tiny stars, and near the edges a few thin gold constellation lines like the Genshin Impact constellation charts; the round lights become small glowing pale-blue four-pointed Primogem crystals framed in gold; the curtains become deep violet Inazuma silk with gold trim, gathered with gold cords and tassels, and a small branch of pink Sacred Sakura blossoms hangs over each top corner; the burst of light becomes the soft golden trail of a five-star wish shooting star coming in from the upper left corner; the frame line becomes thin gold with tiny eight-pointed gold star compass ornaments at the four corners; the sparkles become small gold stars, a few pale-blue Primogem glints and a few pink sakura petals near the edges. Colors: deep midnight blue, indigo, violet, gold, pale blue and sakura pink. No people, no characters, no text, no letters, no numbers, no logos.
```

### Витрина (образец 1 — сцена витрины «Сладкой тьмы»)

```
Use reference image 2 only for the colour palette and the drawing style of Teyvat, do not copy any of its objects. Change only the colors and decorations to the Genshin Impact Gifts of Teyvat theme: the arch becomes white marble with gold filigree and, at its top center, a gold eight-pointed star compass with a pale-blue Primogem crystal in its middle; the curtains become deep violet Inazuma silk with gold trim, tied with gold cords and tassels; the sky becomes the deep midnight-blue night of Teyvat full of stars with a few thin gold constellation lines, and instead of the crescent moon a pink-and-violet Intertwined Fate wish orb wrapped in a thin gold ring with a small star glows in the sky; the two side pedestals become round white marble pedestals with gold rims and a thin teal-blue band; the center pedestal becomes a gold pedestal with a white marble top and a row of small pale-blue Primogem crystals around its band; the spotlights become soft golden light; the bouquets become bouquets of white cecilia flowers and pink sakura tied with gold ribbons, and the petals become pink sakura petals with a few tiny Primogems. Colors: midnight blue, deep violet, white marble, gold, pale blue and sakura pink. No people, no characters, no text, no letters, no numbers, no logos.
```

### Стикеры (по одному, 1:1; образец 1 — стикер «Сладкой тьмы», только формат)

```
Use reference image 1 only for the sticker format: one emote sticker of a single character, head and shoulders, centered with a wide empty margin, with a white die-cut sticker border around the whole figure and a dark ink outline, flat cel colours and soft screentone, the same cute sticker look and the same size and framing; ignore the character, the outfit, the colours and the bat of reference image 1 completely. Draw {NAME} from Genshin Impact as an emote sticker in this format, instantly recognisable even when small: {LOOK}. Expression and pose: {POSE}. She is clearly an adult woman with adult facial proportions and a modest closed neckline, not a child. Both arms come naturally from her shoulders and every visible hand has five fingers. Perfectly flat pure green (#00FF00) background; no green on the character. No text, no letters, no speech bubble, no watermark, no logos.
```

| Стикер | {NAME} | {LOOK} | {POSE} |
| --- | --- | --- | --- |
| `hi` «Привет» | Raiden Shogun (Raiden Ei) | long dark violet hair with a long loose braid over her shoulder, a purple flower hair ornament with a small gold pin on the right side of her head, calm violet eyes with a small beauty mark under the right eye, a deep violet kimono with a pattern of small pale-violet crests, a lavender sash and a modest closed collar | she waves hello at the viewer with her right hand raised beside her face, palm open and fingers spread, with a calm gentle smile and soft pink blush; two or three tiny purple Electro sparks crackle near her hand |
| `giggle` «Хи-хи» | Yae Miko | long pink hair, pink fox ears with white tips, violet eyes with a red eyeliner flick, a gold hair ornament with small hanging tassels, a white and red shrine maiden outfit with long wide white sleeves and a modest closed collar | she giggles mischievously behind her long white sleeve held up in front of her mouth, her eyes narrowed in a sly playful smile, one fox ear tilted; a few tiny pink sakura petals around her |
| `heart` «Сердечко» | Mavuika | long wavy fiery red hair fading to golden orange at the tips, dark sunglasses pushed up on top of her head, warm amber eyes, a black and red biker jacket with gold details, zipped up to a high collar | she makes a heart shape with both hands in front of her chest and gives a confident wink with a big grin; a few tiny orange flame sparks and a small red heart float near her hands |
| `boo` «Бу!» | Arlecchino (the Knave) | short white hair with black streaks, dark eyes with striking red X-shaped pupils, a black formal coat over a white shirt with a high collar, black gloves | a sinister but playful boo pose: both hands raised beside her face with fingers curled like claws, a menacing teasing smirk with one eyebrow raised; a few small crimson flame wisps curl around her fingers |
| `tears` «Слёзы» | Navia | long golden blonde hair in big soft curls, a large black wide-brimmed hat decorated with blue and white flowers and a big ribbon, blue eyes, a blue, white and gold dress with a frilly high collar | she cries dramatically with big comical streams of tears running down her cheeks, dabbing her eyes with a small white lace handkerchief, her mouth in a wobbly frown |
| `pout` «Дуется» | Clorinde | dark navy-blue hair with a long ponytail, violet eyes, a dark wide-brimmed hat with a purple feather, a dark blue and purple duelist uniform with gold trim, a short cape and a high collar | she pouts with puffed cheeks and a sulky frown, arms crossed in front of her chest, looking away to the side; a tiny angry vein mark near her temple |

### Живые стикеры (Kling 4.0)

Kling 4.0 `image-to-video` по статичному стикеру на зелёном (вход — `in-teyvat-*.png`, `make_kin.py`), 1:1, 720p, 3 с, за
кредиты (по 7,5; слово хозяина игры — «анимируй стикеры через килинг»). Всё — в `E:\uwu-trial\scenes\emo\teyvat`: заявки —
`req.json`, задания — `jobs.json`, ролики — `clips`. Kling держал кадры «через два» у «Хи-хи», «Бу!», «Слёз» и «Дуется» — они
прогнаны через SVFI (D3, 24 к/с, `clips/svfi`); у «Привета» и «Сердечка» — ролик как есть. Выкинуть повторы кадров (`--even`)
пробовали — движение двоится, не взято (сравнение — `try`). Сборка — из wt-gdeal:
`python tools/emote-anim.py --clip <ролик> --id teyvat-<id> --sec 2.6` (AVIF 352×380, первый кадр совпадает со статичным;
`--frames <папка>` — кадры, по ним выбран миг голоса `EMO_VOICE_AT`).

Заявка «Привет» (у остальных — своё действие в начале, хвост тот же):

```
A cute chibi sticker animation on a flat solid pure green background. The young woman greets the viewer with a warm, graceful hello: she leans in a little toward the viewer and waves her raised hand widely from side to side, her head tilts with a gentle closed-eye smile, the small purple electric sparks beside her hand crackle and flicker with every wave, then she eases back into the starting pose. Her long purple braid, her hair and the kimono sleeve swing; the purple flower stays in her hair. She keeps moving the whole time. Everything else stays exactly as drawn: the same character, the same outfit, the same proportions, the same white sticker outline around her, the same crisp black ink outlines and flat cel colors. The background stays perfectly uniform pure green (#00FF00) the whole time: no shadow, no glow, no gradient, no particles, no extra objects. The character stays in place at the same size and never leaves the frame; the camera does not move. One lively expressive moment with clear facial expression, not a repeated bounce in place; it ends in the same pose as it started. Fluid motion at the full frame rate: she moves a little in every single frame, like smooth digital animation; no held drawings, no animating on twos or threes, no freeze frames, no stutter, no duplicated frames, no morphing, no text.
```

Действие у остальных: «Хи-хи» — The young fox-eared woman giggles slyly behind her hand: she snickers in four quick little giggles,
her shoulders and head bounce up with each giggle, her eyes squint with mischief above her fingers, her fox ears twitch and flick,
the few small sakura petals beside her flutter in place… Her long pink hair and her gold earrings swing. «Сердечко» — The young
woman sends the viewer a heart: she leans in toward the viewer with a playful wink and pushes her heart-shaped hands forward, the
small red heart between her hands beats and glows like a heartbeat, the small orange flames beside her flicker, she flashes a
confident grin… Her long fiery red-orange hair waves like flames; the sunglasses stay on top of her head. «Бу!» — The young woman
playfully spooks the viewer: she leans in toward the viewer and wiggles her black-gloved clawed fingers like a little monster while
saying a long spooky boo with her lips pushed forward into a round shape, her red X-shaped pupils glint, her eyebrows wiggle, the
small dark-red flames beside her hands flare up, then she bursts into a mischievous grin… Her white hair with the black streak
swings. «Слёзы» — The young woman bursts into tears: her face crumples, she sobs hard with her shoulders heaving, big streams of
tears pour down her cheeks, she dabs her eyes with the white lace handkerchief and wails, her lower lip trembles… Her long golden
curls bounce and the flowers on her wide black hat shake; the hat stays on her head. «Дуется» — The young woman throws a cute
little tantrum: she shakes her whole upper body in a sulky huff, turns her head sharply away with an indignant hmph so her long dark
ponytail whips around, then swings her head back and glares at the viewer from the corner of her eye while her puffed cheeks swell
and the red anger mark beside her hat throbs, her crossed arms tighten… The purple feather on her hat bobs and her cape sways; the
hat stays on her head.

Следующая акция: новый id в `STARS_PACKS`, картинки `visuals/stars/<id>.webp` и `<id>-hero.webp` (на шапке левая часть — тёмная,
под название).
